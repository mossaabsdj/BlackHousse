import crypto from "node:crypto";
import { prisma } from "./prisma.js";
import {
  COLLECTIONS,
  EVENT_TYPES,
  EVENTS_PRUNE_BATCH,
  EVENTS_PRUNE_INTERVAL_MS,
  EVENTS_RETENTION_HOURS,
  LEGACY_EVENT_DOC_IDS,
  PUSH,
} from "./realtime/config.js";
import {
  customerStatusMessage,
  newOrderMessage,
  orderCancelledMessage,
  testMessage,
  toLocalizedData,
} from "./realtime/push-messages.js";
import { buildOrderDoc, buildOrderEventPayload, buildStatusEventPayload } from "./realtime/payloads.js";

/* -------------------------------------------------------------------------- */
/*                               CONFIGURATION                                */
/* -------------------------------------------------------------------------- */

let _config = null;

/** Reads credentials from env vars only. Fails loudly (lazily) if one is missing. */
function getConfig() {
  if (_config) return _config;

  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  let privateKey = process.env.FIREBASE_PRIVATE_KEY;

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error(
      "Missing Firebase env vars: FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY"
    );
  }

  // Handle keys pasted with surrounding quotes and escaped newlines
  privateKey = privateKey.replace(/^"|"$/g, "").replace(/\\n/g, "\n");

  _config = { projectId, clientEmail, privateKey };
  return _config;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* -------------------------------------------------------------------------- */
/*                         GOOGLE OAUTH ACCESS TOKEN                          */
/* -------------------------------------------------------------------------- */

let cachedToken = null;
let tokenExpiresAt = 0; // milliseconds
let tokenInFlight = null;

function base64url(str) {
  return Buffer.from(str)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

async function requestNewToken() {
  const { clientEmail, privateKey } = getConfig();
  const now = Math.floor(Date.now() / 1000);

  const header = { alg: "RS256", typ: "JWT" };
  const payload = {
    iss: clientEmail,
    sub: clientEmail,
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
    scope:
      "https://www.googleapis.com/auth/cloud-platform https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging",
  };

  const toSign = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(payload))}`;
  const sign = crypto.createSign("RSA-SHA256");
  sign.update(toSign);
  const jwt = `${toSign}.${sign.sign(privateKey, "base64url")}`;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
    signal: AbortSignal.timeout(8000),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(
      data.error_description || data.error || `Token exchange failed (HTTP ${res.status})`
    );
  }

  cachedToken = data.access_token;
  tokenExpiresAt = Date.now() + (data.expires_in || 3600) * 1000;
  return cachedToken;
}

/**
 * Returns a valid Google OAuth2 access token.
 * Concurrent callers share ONE in-flight request (no stampede).
 */
export async function getAccessToken(force = false) {
  if (!force && cachedToken && Date.now() < tokenExpiresAt - 60_000) {
    return cachedToken;
  }
  if (!tokenInFlight) {
    tokenInFlight = requestNewToken().finally(() => {
      tokenInFlight = null;
    });
  }
  return tokenInFlight;
}

/* -------------------------------------------------------------------------- */
/*                            FIRESTORE REST HELPERS                          */
/* -------------------------------------------------------------------------- */

export function toFirestoreValue(val) {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === "boolean") return { booleanValue: val };
  if (typeof val === "number") {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === "string") return { stringValue: val };
  if (val instanceof Date) return { timestampValue: val.toISOString() };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(toFirestoreValue) } };
  }
  if (typeof val === "object") {
    const fields = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function toFirestoreFields(obj) {
  const fields = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) fields[k] = toFirestoreValue(v);
  }
  return { fields };
}

async function firestoreRequest(method, url, body) {
  const token = await getAccessToken();
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body,
    signal: AbortSignal.timeout(8000),
  });

  const text = await res.text();
  let json = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = {};
  }

  if (!res.ok || json?.error) {
    throw new Error(json?.error?.message || `Firestore HTTP ${res.status}`);
  }
  return json;
}

const documentsBase = () =>
  `https://firestore.googleapis.com/v1/projects/${getConfig().projectId}/databases/(default)/documents`;

const docUrl = (collectionPath, docId) =>
  `${documentsBase()}/${collectionPath}/${encodeURIComponent(docId)}`;

/**
 * Writes a document.
 * merge:false -> replaces the whole document (drops any old field, e.g. legacy PII)
 * merge:true  -> updates ONLY the given fields (keeps the rest)
 */
async function writeDocument(collectionPath, docId, data, { merge = false } = {}) {
  const payload = toFirestoreFields(data);
  const mask = merge
    ? "?" +
      Object.keys(payload.fields)
        .map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`)
        .join("&")
    : "";
  return firestoreRequest("PATCH", docUrl(collectionPath, docId) + mask, JSON.stringify(payload));
}

async function deleteDocument(collectionPath, docId) {
  return firestoreRequest("DELETE", docUrl(collectionPath, docId));
}

async function writeEvent(collection, { eventId, type, entityId, createdAt, payload }) {
  await writeDocument(collection, eventId, { eventId, type, entityId, createdAt, payload });
}

/* ----------------------------- Event pruning ----------------------------- */

let lastPruneTime = 0;

/** Deletes expired events (both event collections) + legacy singleton docs. */
export async function pruneOldEvents(retentionHours = EVENTS_RETENTION_HOURS) {
  const now = Date.now();
  if (now - lastPruneTime < EVENTS_PRUNE_INTERVAL_MS) return;
  lastPruneTime = now;

  const cutoff = new Date(now - retentionHours * 3600 * 1000).toISOString();

  for (const collectionId of [COLLECTIONS.orderEvents, COLLECTIONS.feedbackEvents]) {
    try {
      const rows = await firestoreRequest(
        "POST",
        `${documentsBase()}:runQuery`,
        JSON.stringify({
          structuredQuery: {
            from: [{ collectionId }],
            where: {
              fieldFilter: {
                field: { fieldPath: "createdAt" },
                op: "LESS_THAN",
                value: { stringValue: cutoff },
              },
            },
            limit: EVENTS_PRUNE_BATCH,
          },
        })
      );

      const ids = (Array.isArray(rows) ? rows : [])
        .map((r) => r.document?.name?.split("/").pop())
        .filter(Boolean);

      await Promise.allSettled(ids.map((id) => deleteDocument(collectionId, id)));
      if (ids.length) console.log(`[firebase-admin] Pruned ${ids.length} expired event(s) from ${collectionId}`);
    } catch (err) {
      console.warn(`[firebase-admin] Event pruning (${collectionId}) note:`, err.message);
    }
  }

  // Old versions stored customer names / comments in these public singleton docs.
  await Promise.allSettled(
    LEGACY_EVENT_DOC_IDS.map((id) => deleteDocument(COLLECTIONS.orderEvents, id))
  );
}

/* -------------------------------------------------------------------------- */
/*                               FIRESTORE SYNC                               */
/* -------------------------------------------------------------------------- */

const iso = (d) => (d instanceof Date ? d.toISOString() : d || new Date().toISOString());

/**
 * New order -> orders/{reference} (public status doc, NO personal data) + one event.
 * `source: "admin"` -> ADMIN_ORDER_CREATED event: dashboards refresh silently
 * (no chime, no auto-print, no auto-confirm, no push).
 */
export async function syncOrderCreated(order, { eventId, source = "customer" } = {}) {
  try {
    const type = source === "admin" ? EVENT_TYPES.ADMIN_ORDER_CREATED : EVENT_TYPES.NEW_ORDER;
    const id = eventId || `evt_order_created_${order.reference}`;
    const createdAt = iso(order.createdAt);

    await writeDocument(COLLECTIONS.orders, order.reference, buildOrderDoc(order));
    await writeEvent(COLLECTIONS.orderEvents, {
      eventId: id,
      type,
      entityId: order.reference,
      createdAt,
      payload: buildOrderEventPayload(order),
    });

    console.log(`[firebase-admin] Synced ${type} ${id}`);
    await pruneOldEvents();
  } catch (err) {
    console.warn(`[firebase-admin] Note: Firestore order sync skipped (${err.message})`);
  }
}

/** Status change -> orders/{reference} (merge) + one event. */
export async function syncOrderStatus(reference, newStatus, statusLabel = "", { eventId, fulfillment } = {}) {
  try {
    const id = eventId || `evt_order_status_${reference}_${newStatus}_${Date.now()}`;
    const updatedAt = new Date().toISOString();

    await writeDocument(
      COLLECTIONS.orders,
      reference,
      { status: newStatus, statusLabel: statusLabel || newStatus, updatedAt },
      { merge: true }
    );

    await writeEvent(COLLECTIONS.orderEvents, {
      eventId: id,
      type: EVENT_TYPES.ORDER_STATUS_CHANGE,
      entityId: reference,
      createdAt: updatedAt,
      payload: buildStatusEventPayload({ reference, status: newStatus, statusLabel, fulfillment }),
    });

    console.log(`[firebase-admin] Synced status event ${id} (${newStatus})`);
  } catch (err) {
    console.warn(`[firebase-admin] Note: Firestore status sync skipped (${err.message})`);
  }
}

/** Product availability / price changes (partial update -> merge) */
export async function syncProductChange(productId, { available, isActive, price, name }) {
  try {
    const updateData = { id: productId, updatedAt: new Date().toISOString() };

    if (available !== undefined) updateData.available = Boolean(available);
    if (isActive !== undefined) updateData.isActive = Boolean(isActive);
    if (price !== undefined) updateData.price = Number(price);
    if (name !== undefined) updateData.name = String(name);

    await writeDocument(COLLECTIONS.products, productId, updateData, { merge: true });
    console.log(`[firebase-admin] Synced product ${productId} to Firestore`);
  } catch (err) {
    console.warn(`[firebase-admin] Note: Firestore product sync skipped (${err.message})`);
  }
}

export async function syncProductDelete(productId) {
  try {
    await deleteDocument(COLLECTIONS.products, productId);
    console.log(`[firebase-admin] Deleted product ${productId} from Firestore`);
  } catch (err) {
    console.warn(`[firebase-admin] Note: Firestore product delete skipped (${err.message})`);
  }
}

/** New feedback -> feedback_events (separate from order events). */
export async function syncFeedbackCreated(feedback, { eventId } = {}) {
  try {
    const id = eventId || `evt_feedback_created_${feedback.id}`;
    await writeEvent(COLLECTIONS.feedbackEvents, {
      eventId: id,
      type: EVENT_TYPES.NEW_FEEDBACK,
      entityId: feedback.id,
      createdAt: iso(feedback.createdAt),
      payload: {
        id: feedback.id,
        rating: feedback.rating,
        status: feedback.status || "PENDING",
      },
    });
    console.log(`[firebase-admin] Synced new feedback event ${id}`);
    await pruneOldEvents();
  } catch (err) {
    console.warn(`[firebase-admin] Note: Firestore feedback sync skipped (${err.message})`);
  }
}

/** Feedback approval / rejection */
export async function syncFeedbackStatus(id, newStatus, { eventId } = {}) {
  try {
    const evtId = eventId || `evt_feedback_status_${id}_${newStatus}_${Date.now()}`;
    await writeEvent(COLLECTIONS.feedbackEvents, {
      eventId: evtId,
      type: EVENT_TYPES.FEEDBACK_STATUS_CHANGE,
      entityId: id,
      createdAt: new Date().toISOString(),
      payload: { id, status: newStatus },
    });
    console.log(`[firebase-admin] Synced feedback status ${evtId}`);
  } catch (err) {
    console.warn(`[firebase-admin] Note: Firestore feedback status sync skipped (${err.message})`);
  }
}

/* -------------------------------------------------------------------------- */
/*                        FIREBASE CLOUD MESSAGING (FCM)                      */
/* -------------------------------------------------------------------------- */

const RETRYABLE_HTTP = new Set([429, 500, 502, 503, 504]);

// A token is dead ONLY when FCM explicitly says so (never on a plain 404)
function isDeadTokenError(errObj) {
  const details = Array.isArray(errObj?.details) ? errObj.details : [];
  if (details.some((d) => d?.errorCode === "UNREGISTERED")) return true;
  return errObj?.status === "INVALID_ARGUMENT" && /registration token/i.test(errObj?.message || "");
}

/* ---------- Dedupe backed by the database (works across Vercel instances) ---------- */

/** Returns true if this caller is the first to claim the key, false if already claimed. */
async function claimEvent(key) {
  try {
    await prisma.sentEvent.create({ data: { id: key } });
    return true;
  } catch (e) {
    if (e?.code === "P2002") return false; // already claimed
    // If the dedupe table itself fails, prefer sending over silently dropping
    console.warn("[FCM Server] claimEvent error:", e?.message);
    return true;
  }
}

async function releaseEvent(key) {
  await prisma.sentEvent.delete({ where: { id: key } }).catch(() => {});
}

let lastDedupeCleanup = 0;
async function cleanupOldEvents() {
  const now = Date.now();
  if (now - lastDedupeCleanup < 60 * 60 * 1000) return; // at most hourly per instance
  lastDedupeCleanup = now;
  await prisma.sentEvent
    .deleteMany({ where: { createdAt: { lt: new Date(now - PUSH.dedupeRetentionMs) } } })
    .catch(() => {});
}

/**
 * Builds a DATA-ONLY web push message.
 * No `notification` block: otherwise the browser shows FCM's automatic (French-only)
 * notification AND the service worker shows its own -> duplicates. The service worker
 * renders the notification itself in the device's language.
 */
export function buildFcmMessage({ token, message, url = "/", data = {} }) {
  const eventId = data.eventId || `evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const tag = data.tag || (data.reference ? `bh-order-${data.reference}` : "blackhousse-alert");

  const payloadData = {
    ...Object.fromEntries(Object.entries(data).map(([k, v]) => [k, String(v ?? "")])),
    ...toLocalizedData(message),
    url: String(url),
    eventId: String(eventId),
    tag: String(tag),
    icon: PUSH.icon,
    badge: PUSH.badge,
  };

  return {
    eventId,
    body: {
      message: {
        token,
        data: payloadData,
        webpush: {
          headers: { Urgency: "high", TTL: String(PUSH.ttlSeconds) },
        },
      },
    },
  };
}

/** Never throws. Always returns { success, error?, deadToken? }. */
export async function sendFcmMessage({ token, message, url = "/", data = {} }) {
  if (!token) return { success: false, error: "Missing token" };

  let projectId;
  try {
    projectId = getConfig().projectId;
  } catch (err) {
    return { success: false, error: err.message };
  }

  const { eventId, body } = buildFcmMessage({ token, message, url, data });
  const endpoint = `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`;
  let lastError = "Unknown error";
  let refreshedAuth = false;

  for (let attempt = 1; attempt <= PUSH.maxAttempts; attempt++) {
    try {
      const accessToken = await getAccessToken();

      const resRaw = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(PUSH.requestTimeoutMs),
      });

      const res = await resRaw.json().catch(() => ({}));

      if (resRaw.ok && !res.error) {
        return { success: true, name: res.name, eventId, attempts: attempt };
      }

      const errObj = res.error || { message: `HTTP ${resRaw.status}` };
      lastError = errObj.message || `HTTP ${resRaw.status}`;

      if (isDeadTokenError(errObj)) {
        await prisma.pushSubscription.deleteMany({ where: { token } }).catch(() => {});
        console.log(`[FCM Server] Removed dead token ${token.slice(0, 10)}...`);
        return { success: false, error: lastError, deadToken: true };
      }

      if ((resRaw.status === 401 || resRaw.status === 403) && !refreshedAuth) {
        refreshedAuth = true;
        await getAccessToken(true).catch(() => {});
        continue;
      }

      if (RETRYABLE_HTTP.has(resRaw.status) && attempt < PUSH.maxAttempts) {
        const retryAfter = Number(resRaw.headers.get("retry-after"));
        const wait = retryAfter > 0 ? Math.min(retryAfter * 1000, 4000) : 500 * 2 ** (attempt - 1);
        await sleep(wait);
        continue;
      }

      console.warn(`[FCM Server] Permanent error for ${token.slice(0, 10)}...: ${lastError}`);
      return { success: false, error: lastError };
    } catch (err) {
      lastError = err?.name === "TimeoutError" ? "FCM request timed out" : err?.message || String(err);
      if (attempt < PUSH.maxAttempts) {
        await sleep(500 * 2 ** (attempt - 1));
        continue;
      }
    }
  }

  return { success: false, error: lastError, attempts: PUSH.maxAttempts };
}

/** Sends one message to many tokens (bounded concurrency) and logs the real outcome. */
async function sendToAll(tokens, message, label) {
  const results = [];
  for (let i = 0; i < tokens.length; i += PUSH.sendConcurrency) {
    const batch = tokens.slice(i, i + PUSH.sendConcurrency);
    results.push(...(await Promise.all(batch.map((token) => sendFcmMessage({ ...message, token })))));
  }

  const sent = results.filter((r) => r.success).length;
  const failed = results.filter((r) => !r.success);

  if (failed.length) {
    console.warn(`[FCM Server] ${failed.length}/${tokens.length} pushes failed for ${label}:`, failed.map((f) => f.error));
  }
  console.log(`[FCM Server] ${sent}/${tokens.length} pushes sent for ${label}`);

  // Release the dedupe claim when nothing was delivered AND it was not only dead tokens
  const shouldRelease = sent === 0 && !(failed.length > 0 && failed.every((f) => f.deadToken));
  return { sent, failed, shouldRelease };
}

/** Claims a dedupe key, loads tokens, sends, and releases the claim on total failure. */
async function dispatchOnce(dedupeKey, loadTokens, message, label) {
  if (!(await claimEvent(dedupeKey))) {
    console.log(`[FCM Server] Suppressed duplicate push (${dedupeKey})`);
    return;
  }

  try {
    const tokens = [...new Set(await loadTokens())];
    if (!tokens.length) {
      console.log(`[FCM Server] No device registered for ${label}`);
      await releaseEvent(dedupeKey);
      return;
    }

    const { shouldRelease } = await sendToAll(tokens, message, label);
    if (shouldRelease) await releaseEvent(dedupeKey);
    await cleanupOldEvents();
  } catch (err) {
    console.warn(`[FCM Server] ${label} error:`, err?.message);
    await releaseEvent(dedupeKey);
  }
}

const adminTokens = async () =>
  (await prisma.pushSubscription.findMany({ where: { role: "ADMIN" }, select: { token: true } })).map(
    (s) => s.token
  );

/* ----------------------- Admin: new customer order ----------------------- */

export async function notifyAdminsNewOrder(order, { eventId } = {}) {
  if (!order?.reference) return;
  const id = eventId || `evt_order_created_${order.reference}`;

  await dispatchOnce(
    `admin_new_order_${id}`,
    adminTokens,
    {
      message: newOrderMessage(order),
      url: `/Admin?tab=orders&ref=${encodeURIComponent(order.reference)}`,
      data: {
        type: EVENT_TYPES.NEW_ORDER,
        reference: order.reference,
        dailyNumber: order.dailyNumber ?? "",
        eventId: id,
        tag: `bh-order-${order.reference}`,
      },
    },
    `new order #${order.reference}`
  );
}

/* -------------------- Admin: order cancelled by customer -------------------- */

export async function notifyAdminsOrderCancelled(order, { eventId } = {}) {
  if (!order?.reference) return;
  const id = eventId || `evt_order_cancelled_${order.reference}`;

  await dispatchOnce(
    `admin_cancel_${id}`,
    adminTokens,
    {
      message: orderCancelledMessage(order),
      url: `/Admin?tab=orders&ref=${encodeURIComponent(order.reference)}`,
      data: {
        type: "ORDER_CANCELLED",
        reference: order.reference,
        status: "CANCELLED",
        eventId: id,
        tag: `bh-order-${order.reference}`,
      },
    },
    `cancellation #${order.reference}`
  );
}

/* ------------------------ Customer: order status update ------------------------ */

export async function notifyCustomerOrderStatus(reference, newStatus, { eventId, fulfillment } = {}) {
  if (!reference || !newStatus) return;
  const id = eventId || `evt_order_status_${reference}_${newStatus}`;
  const isDelivery = String(fulfillment || "").toUpperCase() === "DELIVERY";

  await dispatchOnce(
    `customer_status_${id}`,
    async () => {
      // Phones are stored only after proving ownership of an order with that phone
      // (see /api/notifications/subscribe), so matching on it is safe and lets one
      // device follow several orders.
      const order = await prisma.order
        .findUnique({ where: { reference }, select: { customerPhone: true } })
        .catch(() => null);
      const subs = await prisma.pushSubscription.findMany({
        where: {
          OR: [
            { orderReference: reference },
            ...(order?.customerPhone ? [{ customerPhone: order.customerPhone }] : []),
          ],
        },
        select: { token: true },
      });
      return subs.map((s) => s.token);
    },
    {
      message: customerStatusMessage(reference, newStatus, { isDelivery }),
      url: `/Commande?track=${encodeURIComponent(reference)}`,
      data: {
        type: "STATUS_CHANGE",
        reference,
        status: newStatus,
        fulfillment: isDelivery ? "DELIVERY" : "PICKUP",
        eventId: id,
        tag: `bh-order-${reference}`,
      },
    },
    `status #${reference} -> ${newStatus}`
  );
}

/* ------------------------------- Test push ------------------------------- */

export async function sendTestNotification(token) {
  return sendFcmMessage({
    token,
    message: testMessage(),
    url: "/Admin",
    data: {
      type: "TEST_NOTIFICATION",
      eventId: `BH_TEST_${Date.now()}`,
      tag: "bh-test-notification",
    },
  });
}
