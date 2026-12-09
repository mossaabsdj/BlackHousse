/**
 * Firebase Cloud Messaging & PWA Service Worker for BlackHousse.
 * Handles caching/offline (via /sw.js) and background push notifications.
 *
 * - Firebase web config comes from env vars through /sw-firebase-config.js
 *   (no hardcoded project keys here).
 * - The server sends DATA-ONLY messages with every language inside
 *   (title_fr/body_fr, title_en/body_en, title_ar/body_ar); this worker shows
 *   exactly ONE notification, in the device's chosen language.
 */

/* eslint-disable no-undef */
try {
  importScripts("/sw.js");
} catch (err) {
  console.warn("[firebase-messaging-sw] /sw.js could not be loaded:", err);
}

// Keep in sync with the `firebase` npm package version used by the pages.
const FIREBASE_VERSION = "13.0.0";

importScripts(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-app-compat.js`);
importScripts(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-messaging-compat.js`);

try {
  importScripts("/sw-firebase-config.js");
} catch (err) {
  console.warn("[firebase-messaging-sw] Firebase config could not be loaded:", err);
}

const PUSH_LOCALES = ["fr", "en", "ar"];
const DEFAULT_LOCALE = "fr";
const FALLBACK_TEXT = {
  fr: { title: "BlackHousse", body: "Nouvelle mise à jour de commande." },
  en: { title: "BlackHousse", body: "New order update." },
  ar: { title: "BlackHousse", body: "تحديث جديد بخصوص طلبك." },
};
const DEFAULT_ICON = "/icons/icon-192x192.png";
const DEFAULT_BADGE = "/icons/icon-72x72.png";

/* ------------------------- duplicate protection ------------------------- */

const MAX_SW_EVENTS = 500;
const processedSwEvents = new Set();
const swEventQueue = [];

function isDuplicatePush(eventId) {
  if (!eventId) return false;
  if (processedSwEvents.has(eventId)) return true;
  if (swEventQueue.length >= MAX_SW_EVENTS) processedSwEvents.delete(swEventQueue.shift());
  processedSwEvents.add(eventId);
  swEventQueue.push(eventId);
  return false;
}

/* ------------------------------- locale ------------------------------- */

// The page (I18nContext) stores the chosen locale in Cache Storage for us.
async function getStoredLocale() {
  try {
    const cache = await caches.open("blackhousse-locale");
    const match = await cache.match("/locale");
    if (match) {
      const stored = (await match.text()).trim().slice(0, 2);
      if (PUSH_LOCALES.includes(stored)) return stored;
    }
  } catch (_) {}

  const nav = (self.navigator && self.navigator.language ? self.navigator.language : "").toLowerCase();
  if (nav.startsWith("ar")) return "ar";
  if (nav.startsWith("en")) return "en";
  return DEFAULT_LOCALE;
}

function pickLocalized(data, locale) {
  const fb = FALLBACK_TEXT[locale] || FALLBACK_TEXT[DEFAULT_LOCALE];
  return {
    title: data["title_" + locale] || data["title_" + DEFAULT_LOCALE] || data.title || fb.title,
    body: data["body_" + locale] || data["body_" + DEFAULT_LOCALE] || data.body || fb.body,
  };
}

async function showLocalizedNotification(data) {
  data = data || {};
  const eventId = data.eventId || (data.reference ? "ref_" + data.reference + "_" + (data.status || data.type || "update") : null);
  if (eventId && isDuplicatePush(eventId)) return;

  const locale = await getStoredLocale();
  const { title, body } = pickLocalized(data, locale);
  const tag = data.tag || (data.reference ? "bh-order-" + data.reference : "blackhousse-alert");

  return self.registration.showNotification(title, {
    body,
    icon: data.icon || DEFAULT_ICON,
    badge: data.badge || DEFAULT_BADGE,
    vibrate: [200, 100, 200],
    tag,
    renotify: true, // a NEW status on the same order should alert again
    dir: locale === "ar" ? "rtl" : "ltr",
    lang: locale,
    data: { ...data, url: data.url || "/" },
  });
}

/* ------------------------------- FCM ------------------------------- */

let messaging = null;
try {
  if (self.BH_FIREBASE_CONFIG && self.BH_FIREBASE_CONFIG.apiKey) {
    firebase.initializeApp(self.BH_FIREBASE_CONFIG);
    messaging = firebase.messaging();
  } else {
    console.warn("[firebase-messaging-sw] Missing Firebase config, push disabled.");
  }
} catch (err) {
  console.warn("[firebase-messaging-sw] Firebase init error:", err);
}

if (messaging) {
  // Data-only messages always arrive here when no page of the site is focused.
  messaging.onBackgroundMessage((payload) => showLocalizedNotification(payload.data));
}

// Non-FCM pushes only (FCM payloads are handled by onBackgroundMessage above).
self.addEventListener("push", (event) => {
  if (!event.data) return;
  let raw = null;
  try {
    raw = event.data.json();
  } catch (_) {
    event.waitUntil(
      self.registration.showNotification("BlackHousse", {
        body: event.data.text(),
        icon: DEFAULT_ICON,
        tag: "blackhousse-text",
      })
    );
    return;
  }

  const isFcm =
    raw.from ||
    raw.fcmMessageId ||
    raw["google.c.sender.id"] ||
    (raw.data && (raw.data["google.c.sender.id"] || raw.data.eventId));
  if (isFcm && messaging) return;

  event.waitUntil(showLocalizedNotification(raw.data || raw));
});

/* --------------------------- notification click --------------------------- */

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin);

  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (list) => {
      const sameOrigin = list.filter((c) => c.url && c.url.startsWith(self.location.origin));

      // 1. A tab already on the target page (e.g. /Admin): reuse it.
      const samePage = sameOrigin.find((c) => new URL(c.url).pathname === target.pathname);
      if (samePage) {
        if ("navigate" in samePage && samePage.url !== target.href) {
          await samePage.navigate(target.href).catch(() => {});
        }
        return samePage.focus();
      }

      // 2. Otherwise open a new tab, so we never navigate away from a page
      //    the user is busy with (e.g. a checkout form).
      if (clients.openWindow) return clients.openWindow(target.href);
    })
  );
});
