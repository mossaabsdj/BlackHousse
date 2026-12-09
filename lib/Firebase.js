"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { initializeApp, getApps, getApp } from "firebase/app";
import { getFirestore, doc, collection, query, orderBy, limit, onSnapshot } from "firebase/firestore";
import {
  COLLECTIONS,
  CUSTOMER_TRACKING,
  EVENTS_LISTEN_LIMIT,
  EVENT_TYPES,
  LEGACY_EVENT_DOC_IDS,
  PUSH,
  PUSH_STORAGE,
} from "./realtime/config.js";
import { getEventDedupe } from "./realtime/dedupe.js";
import { pickLocalized } from "./realtime/push-messages.js";

/* -------------------------------------------------------------------------- */
/*                              FIREBASE CONFIG                               */
/* -------------------------------------------------------------------------- */

export const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

const LOCALE_STORAGE_KEY = "blackhousse:locale";

export function getFirebaseApp() {
  if (typeof window === "undefined") return null;
  try {
    return getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  } catch (error) {
    console.error("[firebase] Initialization error:", error instanceof Error ? error.message : error);
    return null;
  }
}

export function getFirestoreDb() {
  const app = getFirebaseApp();
  if (!app) return null;
  try {
    return getFirestore(app);
  } catch (error) {
    console.error("[firebase] Firestore initialization error:", error instanceof Error ? error.message : error);
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/*                      CONNECTION STATE (shared helper)                      */
/* -------------------------------------------------------------------------- */

/**
 * Tracks "live" = online + last snapshot came from the server + no listener error.
 * Calls onReconnect when the connection comes back after an interruption.
 */
function createConnectionTracker(setConnected, onReconnect) {
  let isOnline = typeof navigator !== "undefined" ? navigator.onLine : true;
  let fromServer = false;
  let hasError = false;
  let wasLive = false;
  let everLive = false;
  let active = true;

  const update = () => {
    if (!active) return;
    const live = isOnline && fromServer && !hasError;
    setConnected(live);
    if (live && !wasLive && everLive) onReconnect?.();
    if (live) everLive = true;
    wasLive = live;
  };

  const handleOnline = () => {
    isOnline = true;
    update();
  };
  const handleOffline = () => {
    isOnline = false;
    fromServer = false;
    update();
  };

  window.addEventListener("online", handleOnline);
  window.addEventListener("offline", handleOffline);

  return {
    snapshot(fromCache) {
      hasError = false;
      fromServer = !fromCache;
      update();
    },
    error() {
      hasError = true;
      fromServer = false;
      update();
    },
    stop() {
      active = false;
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    },
  };
}

/* -------------------------------------------------------------------------- */
/*                         EVENT STREAM (shared helper)                       */
/* -------------------------------------------------------------------------- */

/**
 * Listens to the latest events of one collection and calls onEvent(type, payload)
 * once per NEW event.
 *
 * Baseline: events already present when the listener starts are not "new". The
 * baseline is taken from the first snapshot confirmed by the SERVER; a first
 * snapshot served from an empty cache (offline start) must not turn every recent
 * event into a fake "new order" burst later.
 */
function useEventStream(collectionName, namespace, { onEvent, onReconnect }) {
  const [connected, setConnected] = useState(false);
  const handlersRef = useRef({ onEvent, onReconnect });

  useEffect(() => {
    handlersRef.current = { onEvent, onReconnect };
  }, [onEvent, onReconnect]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const db = getFirestoreDb();
    if (!db) {
      setConnected(false);
      return;
    }

    const dedupe = getEventDedupe(namespace);
    const tracker = createConnectionTracker(setConnected, () => handlersRef.current.onReconnect?.());
    let baselineDone = false;
    let mounted = true;

    const eventIdOf = (docSnap) => docSnap.data().eventId || docSnap.id;

    const unsubscribe = onSnapshot(
      query(collection(db, collectionName), orderBy("createdAt", "desc"), limit(EVENTS_LISTEN_LIMIT)),
      { includeMetadataChanges: true },
      (snapshot) => {
        if (!mounted) return;
        tracker.snapshot(snapshot.metadata.fromCache);

        if (!baselineDone) {
          snapshot.docs.forEach((d) => dedupe.mark(eventIdOf(d)));
          if (!snapshot.metadata.fromCache) baselineDone = true;
          return;
        }

        // Oldest first, so consecutive changes apply in order
        const added = snapshot
          .docChanges()
          .filter((c) => c.type === "added")
          .reverse();

        for (const change of added) {
          const id = eventIdOf(change.doc);
          if (LEGACY_EVENT_DOC_IDS.includes(id) || !dedupe.claim(id)) continue;
          const data = change.doc.data();
          handlersRef.current.onEvent?.(data.type, data.payload || {});
        }
      },
      (error) => {
        if (!mounted) return;
        console.error(`[firebase] ${collectionName} listener error:`, error.message);
        tracker.error();
      }
    );

    return () => {
      mounted = false;
      tracker.stop();
      unsubscribe();
    };
  }, [collectionName, namespace]);

  return { connected };
}

/* -------------------------------------------------------------------------- */
/*                            REALTIME ADMIN ORDERS                           */
/* -------------------------------------------------------------------------- */

/**
 * Admin dashboard order events.
 * - onNewOrder(payload): a CUSTOMER placed an order (chime / print / auto-confirm)
 * - onStatusChange(payload): any status change (incl. CANCELLED)
 * - onSilentChange(payload): order typed in by staff -> refresh only
 * - onReconnect(): refresh authoritative data after a connection drop
 */
export function useRealtimeAdminOrders({ onNewOrder, onStatusChange, onSilentChange, onReconnect } = {}) {
  const [lastEvent, setLastEvent] = useState(null);
  const cbRef = useRef({ onNewOrder, onStatusChange, onSilentChange });
  useEffect(() => {
    cbRef.current = { onNewOrder, onStatusChange, onSilentChange };
  }, [onNewOrder, onStatusChange, onSilentChange]);

  const onEvent = useCallback((type, payload) => {
    if (type === EVENT_TYPES.NEW_ORDER) {
      setLastEvent(payload);
      cbRef.current.onNewOrder?.(payload);
    } else if (type === EVENT_TYPES.ORDER_STATUS_CHANGE || type === "STATUS_CHANGE") {
      setLastEvent(payload);
      cbRef.current.onStatusChange?.(payload);
    } else if (type === EVENT_TYPES.ADMIN_ORDER_CREATED) {
      cbRef.current.onSilentChange?.(payload);
    }
  }, []);

  const { connected } = useEventStream(COLLECTIONS.orderEvents, "admin-orders", { onEvent, onReconnect });
  return { lastEvent, connected };
}

/* -------------------------------------------------------------------------- */
/*                            REALTIME FEEDBACK                               */
/* -------------------------------------------------------------------------- */

export function useRealtimeFeedback({ onNewFeedback, onFeedbackStatusChange, onReconnect } = {}) {
  const cbRef = useRef({ onNewFeedback, onFeedbackStatusChange });
  useEffect(() => {
    cbRef.current = { onNewFeedback, onFeedbackStatusChange };
  }, [onNewFeedback, onFeedbackStatusChange]);

  const onEvent = useCallback((type, payload) => {
    if (type === EVENT_TYPES.NEW_FEEDBACK) cbRef.current.onNewFeedback?.(payload);
    else if (type === EVENT_TYPES.FEEDBACK_STATUS_CHANGE) cbRef.current.onFeedbackStatusChange?.(payload);
  }, []);

  return useEventStream(COLLECTIONS.feedbackEvents, "feedback", { onEvent, onReconnect });
}

/* -------------------------------------------------------------------------- */
/*                            REALTIME CUSTOMER ORDER                         */
/* -------------------------------------------------------------------------- */

async function fetchTrackedStatus(reference, phone, signal) {
  const res = await fetch("/api/orders/track", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reference, phone }),
    signal,
  });
  if (!res.ok) return null;
  const data = await res.json().catch(() => null);
  const o = (data?.orders || []).find((x) => x.reference === reference);
  return o ? { id: o.reference, status: o.status, statusLabel: o.statusLabel, updatedAt: o.updatedAt } : null;
}

/**
 * Live status of one order: Firestore orders/{reference} (status only, no personal data).
 * If Firestore can't be reached (blocked, offline...), falls back to polling the
 * tracking API with the customer's phone.
 */
export function useRealtimeOrder(reference, { phone } = {}) {
  const [liveOrder, setLiveOrder] = useState(null);
  const [loading, setLoading] = useState(Boolean(reference));
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!reference || typeof window === "undefined") {
      setLiveOrder(null);
      setLoading(false);
      setConnected(false);
      return;
    }

    let mounted = true;
    setLoading(true);
    setConnected(false);
    setLiveOrder(null);

    const db = getFirestoreDb();
    const tracker = createConnectionTracker((v) => mounted && setConnected(v));
    let unsubscribe = () => {};

    if (db) {
      unsubscribe = onSnapshot(
        doc(db, COLLECTIONS.orders, reference),
        { includeMetadataChanges: true },
        (snapshot) => {
          if (!mounted) return;
          tracker.snapshot(snapshot.metadata.fromCache);
          setLoading(false);
          if (snapshot.exists()) setLiveOrder({ id: snapshot.id, ...snapshot.data() });
        },
        (error) => {
          if (!mounted) return;
          console.warn("[firebase] Customer order listener:", error.message);
          tracker.error();
          setLoading(false);
        }
      );
    }

    return () => {
      mounted = false;
      tracker.stop();
      unsubscribe();
    };
  }, [reference]);

  // Polling fallback while Firestore is not live.
  useEffect(() => {
    if (!reference || !phone || connected) return;
    const ctrl = new AbortController();
    let timer = null;

    const poll = async () => {
      try {
        const status = await fetchTrackedStatus(reference, phone, ctrl.signal);
        if (status) setLiveOrder((prev) => ({ ...(prev || {}), ...status }));
      } catch {}
      setLoading(false);
      timer = setTimeout(poll, CUSTOMER_TRACKING.fallbackPollMs);
    };

    timer = setTimeout(poll, CUSTOMER_TRACKING.fallbackAfterMs);
    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [reference, phone, connected]);

  return { liveOrder, loading, connected };
}

/* -------------------------------------------------------------------------- */
/*                            REALTIME PRODUCTS                               */
/* -------------------------------------------------------------------------- */

/**
 * Product changes in real time. onProductChange(id, data | null) is called only
 * for changes AFTER the listener started: the initial snapshot is the current
 * state (already loaded from the API), and replaying it would apply stale
 * Firestore values and trigger one reload per product.
 */
export function useRealtimeProducts(onProductChange) {
  const [productMap, setProductMap] = useState({});
  const [connected, setConnected] = useState(false);
  const callbackRef = useRef(onProductChange);

  useEffect(() => {
    callbackRef.current = onProductChange;
  }, [onProductChange]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const db = getFirestoreDb();
    if (!db) return;

    let mounted = true;
    let baselineDone = false;
    const tracker = createConnectionTracker((v) => mounted && setConnected(v));

    const unsubscribe = onSnapshot(
      collection(db, COLLECTIONS.products),
      { includeMetadataChanges: true },
      (snapshot) => {
        if (!mounted) return;
        tracker.snapshot(snapshot.metadata.fromCache);
        const changes = snapshot.docChanges();

        setProductMap((prev) => {
          const next = { ...prev };
          for (const c of changes) {
            if (c.type === "removed") delete next[c.doc.id];
            else next[c.doc.id] = { id: c.doc.id, ...c.doc.data() };
          }
          return next;
        });

        if (!baselineDone) {
          if (!snapshot.metadata.fromCache) baselineDone = true;
          return;
        }

        for (const c of changes) {
          callbackRef.current?.(c.doc.id, c.type === "removed" ? null : { id: c.doc.id, ...c.doc.data() });
        }
      },
      (error) => {
        if (!mounted) return;
        console.error("[firebase] Products listener:", error.message);
        tracker.error();
      }
    );

    return () => {
      mounted = false;
      tracker.stop();
      unsubscribe();
    };
  }, []);

  return { productMap, connected };
}

/* -------------------------------------------------------------------------- */
/*                        FIREBASE CLOUD MESSAGING (CLIENT)                   */
/* -------------------------------------------------------------------------- */

/** Error with a stable `code` the UI translates (no hardcoded language here). */
export class PushError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = "PushError";
    this.code = code;
  }
}

let messagingPromise = null;

/** Firebase Messaging instance, or null when unsupported (browser / insecure context). */
export function getFirebaseMessaging() {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (!messagingPromise) {
    messagingPromise = (async () => {
      const app = getFirebaseApp();
      if (!app) return null;
      try {
        const { getMessaging, isSupported } = await import("firebase/messaging");
        if (!(await isSupported().catch(() => false))) return null;
        return getMessaging(app);
      } catch (e) {
        console.warn("[FCM] Messaging init warning:", e?.message ?? e);
        return null;
      }
    })();
  }
  return messagingPromise;
}

async function registerMessagingWorker() {
  if (!("serviceWorker" in navigator)) return null;
  try {
    const reg = await navigator.serviceWorker.register("/firebase-messaging-sw.js", { scope: "/" });
    await navigator.serviceWorker.ready;
    return reg;
  } catch (err) {
    console.warn("[FCM] Service worker registration error:", err);
    return navigator.serviceWorker.getRegistration("/").catch(() => null);
  }
}

async function readToken() {
  const messaging = await getFirebaseMessaging();
  if (!messaging) throw new PushError("UNSUPPORTED");
  const { getToken } = await import("firebase/messaging");
  const token = await getToken(messaging, {
    vapidKey: process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY || undefined,
    serviceWorkerRegistration: (await registerMessagingWorker()) || undefined,
  });
  if (!token) throw new PushError("NO_TOKEN");
  return token;
}

/**
 * Asks for notification permission (if needed) and returns the FCM token.
 * Throws PushError with code UNSUPPORTED | DENIED | DISMISSED | NO_TOKEN.
 */
export async function requestPushToken() {
  if (typeof window === "undefined" || !("Notification" in window)) throw new PushError("UNSUPPORTED");
  const permission =
    Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (permission !== "granted") throw new PushError(permission === "denied" ? "DENIED" : "DISMISSED");
  return readToken();
}

const storage = {
  get(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      if (value == null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch {}
  },
};

const roleFlagKey = (role) => (role === "ADMIN" ? PUSH_STORAGE.adminFlag : PUSH_STORAGE.clientFlag);

function currentLocale() {
  try {
    return storage.get(LOCALE_STORAGE_KEY) || document.documentElement?.lang || navigator?.language || "fr";
  } catch {
    return "fr";
  }
}

async function postSubscription(body) {
  const res = await fetch("/api/notifications/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new PushError(data.code || "SUBSCRIBE_FAILED", data.message);
  return data;
}

/** Links this browser's push token to a customer order (only if already allowed). */
export async function linkPushToOrder({ orderReference, customerPhone }) {
  if (typeof window === "undefined" || !("Notification" in window)) return false;
  if (Notification.permission !== "granted" || !orderReference || !customerPhone) return false;
  try {
    const token = storage.get(PUSH_STORAGE.token) || (await readToken());
    await postSubscription({ token, role: "CLIENT", orderReference, customerPhone });
    storage.set(PUSH_STORAGE.token, token);
    storage.set(PUSH_STORAGE.clientFlag, "1");
    return true;
  } catch {
    return false;
  }
}

/* One foreground handler per page, whatever the number of hook instances. */
let foregroundListenerStarted = false;
async function startForegroundListener() {
  if (foregroundListenerStarted || typeof window === "undefined") return;
  foregroundListenerStarted = true;

  const messaging = await getFirebaseMessaging();
  if (!messaging) return;
  const { onMessage } = await import("firebase/messaging");
  const dedupe = getEventDedupe("fcm-foreground");

  onMessage(messaging, async (payload) => {
    const data = payload.data || {};
    const eventId = data.eventId || payload.messageId;
    if (!dedupe.claim(eventId)) return;
    if (!("Notification" in window) || Notification.permission !== "granted") return;

    const { title, body } = pickLocalized(data, currentLocale());
    const options = {
      body,
      icon: data.icon || PUSH.icon,
      badge: data.badge || PUSH.badge,
      tag: data.tag || (data.reference ? `bh-order-${data.reference}` : "blackhousse-alert"),
      renotify: true,
      data: { ...data, url: data.url || "/" },
    };

    try {
      const reg = await navigator.serviceWorker?.getRegistration("/");
      if (reg?.showNotification) return void (await reg.showNotification(title, options));
    } catch {}
    try {
      const n = new Notification(title, options);
      n.onclick = () => {
        window.focus();
        if (options.data.url && options.data.url !== "/") window.location.href = options.data.url;
      };
    } catch {}
  });
}

/**
 * Push notification state for ONE role on this device.
 * The browser has a single FCM token, but "admin alerts" and "my order updates"
 * are tracked (and turned off) independently.
 */
export function usePushNotifications({ role = "CLIENT", orderReference = null, customerPhone = null } = {}) {
  const [isSupported, setIsSupported] = useState(false);
  const [permission, setPermission] = useState("default");
  const [token, setToken] = useState(null);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null); // error CODE (translate in the UI)

  useEffect(() => {
    if (typeof window === "undefined") return;
    const supported = "Notification" in window && "serviceWorker" in navigator && "PushManager" in window;
    setIsSupported(supported);
    if (!supported) return;

    setPermission(Notification.permission);
    const saved = storage.get(PUSH_STORAGE.token);
    const flagged = storage.get(roleFlagKey(role)) === "1";
    setToken(saved);
    setIsSubscribed(Boolean(saved) && flagged && Notification.permission === "granted");
    startForegroundListener().catch(() => {});

    // Token rotation: FCM may issue a new token; keep the admin registration current.
    if (role === "ADMIN" && flagged && Notification.permission === "granted") {
      readToken()
        .then(async (fresh) => {
          if (fresh && fresh !== saved) {
            await postSubscription({ token: fresh, role: "ADMIN" });
            storage.set(PUSH_STORAGE.token, fresh);
            setToken(fresh);
          }
        })
        .catch(() => {});
    }
  }, [role]);

  const subscribe = useCallback(
    async (overrides = {}) => {
      setLoading(true);
      setError(null);
      try {
        const fresh = await requestPushToken();
        setPermission("granted");
        const ref = overrides.orderReference !== undefined ? overrides.orderReference : orderReference;
        const phone = overrides.customerPhone !== undefined ? overrides.customerPhone : customerPhone;

        await postSubscription(
          role === "ADMIN"
            ? { token: fresh, role: "ADMIN" }
            : { token: fresh, role: "CLIENT", orderReference: ref, customerPhone: phone }
        );

        storage.set(PUSH_STORAGE.token, fresh);
        storage.set(roleFlagKey(role), "1");
        setToken(fresh);
        setIsSubscribed(true);
        return { success: true, token: fresh };
      } catch (err) {
        const code = err?.code || "UNKNOWN";
        if (code === "DENIED") setPermission("denied");
        setError(code);
        return { success: false, error: code };
      } finally {
        setLoading(false);
      }
    },
    [role, orderReference, customerPhone]
  );

  const unsubscribe = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const saved = token || storage.get(PUSH_STORAGE.token);
      if (saved) {
        await fetch("/api/notifications/unsubscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: saved, role }),
        }).catch(() => {});
      }
      storage.set(roleFlagKey(role), null);
      setIsSubscribed(false);
      return { success: true };
    } catch (err) {
      setError("UNKNOWN");
      return { success: false, error: "UNKNOWN" };
    } finally {
      setLoading(false);
    }
  }, [token, role]);

  return { isSupported, permission, isSubscribed, token, loading, error, subscribe, unsubscribe };
}
