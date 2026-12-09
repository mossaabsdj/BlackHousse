/**
 * What is written to Firestore. Firestore is readable by the browser, so these
 * builders are the single place deciding which order fields become public.
 * NEVER add customer name, phone, address or notes here.
 */

const iso = (d) => (d instanceof Date ? d.toISOString() : d || new Date().toISOString());

/** orders/{reference}: what the customer's live tracking needs, nothing more. */
export function buildOrderDoc(order) {
  return {
    reference: order.reference,
    status: order.status,
    statusLabel: order.statusLabel || order.status,
    fulfillment: order.fulfillment === "DELIVERY" ? "DELIVERY" : "PICKUP",
    createdAt: iso(order.createdAt),
    updatedAt: iso(order.updatedAt),
  };
}

/** events/{id} payload for a new order (dashboard refresh / chime / auto-print). */
export function buildOrderEventPayload(order) {
  return {
    reference: order.reference,
    dailyNumber: order.dailyNumber ?? null,
    fulfillment: order.fulfillment === "DELIVERY" ? "DELIVERY" : "PICKUP",
    itemsCount: order.items?.length || order.itemsCount || 0,
  };
}

/** events/{id} payload for a status change. */
export function buildStatusEventPayload({ reference, status, statusLabel, fulfillment }) {
  return {
    reference,
    status,
    statusLabel: statusLabel || status,
    fulfillment: fulfillment || null,
  };
}
