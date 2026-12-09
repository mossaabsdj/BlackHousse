/**
 * Central settings for real-time sync (Firestore) and push notifications (FCM).
 * Pure module: no Next.js / "@/..." imports, so it can be used from the server,
 * the browser and the unit tests alike.
 */

/* ------------------------------- Firestore ------------------------------- */

export const COLLECTIONS = {
  /** Public, PII-free order status documents (doc id = order reference, get-only). */
  orders: "orders",
  /** Order events for the admin dashboard (no customer name / phone / address). */
  orderEvents: "events",
  /** Feedback events (public feedback wall + admin moderation). */
  feedbackEvents: "feedback_events",
  /** Product availability / price changes. */
  products: "products",
};

/** Old singleton documents written by previous versions. Never treated as events. */
export const LEGACY_EVENT_DOC_IDS = [
  "latest_order",
  "status_change",
  "latest_feedback",
  "feedback_status",
];

export const EVENT_TYPES = {
  NEW_ORDER: "NEW_ORDER",
  /** Order typed in by staff from the dashboard: refreshes lists, never rings/prints/notifies. */
  ADMIN_ORDER_CREATED: "ADMIN_ORDER_CREATED",
  ORDER_STATUS_CHANGE: "ORDER_STATUS_CHANGE",
  NEW_FEEDBACK: "NEW_FEEDBACK",
  FEEDBACK_STATUS_CHANGE: "FEEDBACK_STATUS_CHANGE",
};

/** How many recent events the dashboard listener keeps in its window. */
export const EVENTS_LISTEN_LIMIT = 30;
/** Events older than this are pruned from Firestore. */
export const EVENTS_RETENTION_HOURS = 48;
/** Prune at most this often per server instance. */
export const EVENTS_PRUNE_INTERVAL_MS = 6 * 60 * 60 * 1000;
/** Max documents deleted per prune pass. */
export const EVENTS_PRUNE_BATCH = 200;

/* --------------------------------- Push --------------------------------- */

export const PUSH = {
  icon: "/icons/icon-192x192.png",
  badge: "/icons/icon-72x72.png",
  /** How long FCM keeps an undelivered push (seconds). */
  ttlSeconds: 6 * 60 * 60,
  requestTimeoutMs: 6000,
  maxAttempts: 3,
  /** Tokens sent to in parallel per batch. */
  sendConcurrency: 20,
  /** Server-side dedupe rows older than this are deleted. */
  dedupeRetentionMs: 24 * 60 * 60 * 1000,
};

/** localStorage keys used by the browser push hook. */
export const PUSH_STORAGE = {
  token: "bh_fcm_token",
  adminFlag: "bh_push_admin",
  clientFlag: "bh_push_client",
};

/* ------------------------------ Dashboard ------------------------------ */

export const DASHBOARD = {
  /** Polling interval used only while the Firestore listener is down. */
  fallbackPollMs: 45_000,
  /** Toast visibility for real-time alerts. */
  toastMs: 6_000,
  /** Highlight duration for freshly arrived orders. */
  highlightMs: 10_000,
  /** Never auto-print orders older than this (protects against bursts after reconnects). */
  autoPrintMaxAgeMs: 10 * 60 * 1000,
};

/** Customer tracking: poll the API when Firestore is unreachable for this long. */
export const CUSTOMER_TRACKING = {
  fallbackAfterMs: 8_000,
  fallbackPollMs: 20_000,
};

/* ------------------------------ Business day ------------------------------ */

/**
 * Restaurant time zone (Algeria = UTC+1, no DST). The "order of the day" number
 * resets at local midnight, not UTC midnight. Override with BUSINESS_UTC_OFFSET.
 */
export const BUSINESS_UTC_OFFSET =
  (typeof process !== "undefined" && process.env?.BUSINESS_UTC_OFFSET) || "+01:00";
