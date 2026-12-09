/**
 * One Idempotency-Key per checkout attempt.
 *
 * The key must survive everything that can make a customer submit the SAME order
 * twice: double clicks, Enter key, closing/reopening the checkout, a page reload,
 * a network error after the server already saved the order... so it is kept in
 * sessionStorage, not in component state.
 *
 * It changes only when the order itself changes (items, customer, fulfillment,
 * delivery, notes) or after a successful order. Volatile fields (push token,
 * expected subtotal) are NOT part of the fingerprint, otherwise a retry could
 * get a new key and create a second order.
 *
 * Pure module (storage is injectable) so it can be unit-tested.
 */

export const ATTEMPT_STORAGE_KEY = "bh_checkout_attempt";
export const ATTEMPT_TTL_MS = 30 * 60 * 1000; // an abandoned attempt expires after 30 min

/** JSON with sorted object keys, so equal content always gives the same string. */
function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .filter((k) => value[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

/** Order identity, mirroring the server's requestHash fields. */
export function orderFingerprint(payload = {}) {
  const items = (payload.items || [])
    .map((it) => ({
      productId: String(it.productId),
      quantity: Number(it.quantity),
      options: (it.options || [])
        .map((o) => ({ groupId: String(o.groupId), optionIds: [...(o.optionIds || [])].map(String).sort() }))
        .sort((a, b) => a.groupId.localeCompare(b.groupId)),
    }))
    .sort((a, b) => stableStringify(a).localeCompare(stableStringify(b)));

  return stableStringify({
    customer: {
      name: String(payload.customer?.name || "").trim(),
      phone: String(payload.customer?.phone || "").replace(/[\s.\-()]/g, ""),
    },
    fulfillment: payload.fulfillment || null,
    delivery: payload.fulfillment === "delivery" ? payload.delivery || null : null,
    notes: String(payload.notes || "").trim(),
    items,
  });
}

const defaultKey = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;

function defaultStorage() {
  try {
    return typeof window !== "undefined" ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

export function createAttemptStore({ storage = defaultStorage(), makeKey = defaultKey, now = () => Date.now() } = {}) {
  let memory = null; // fallback when storage is unavailable (private mode...)

  const load = () => {
    try {
      const raw = storage?.getItem(ATTEMPT_STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {}
    return memory;
  };

  const save = (attempt) => {
    memory = attempt;
    try {
      storage?.setItem(ATTEMPT_STORAGE_KEY, JSON.stringify(attempt));
    } catch {}
  };

  return {
    /** Same order content -> same key (until success or expiry). */
    keyFor(payload) {
      const fingerprint = orderFingerprint(payload);
      const current = load();
      if (
        current?.key &&
        current.fingerprint === fingerprint &&
        now() - Number(current.createdAt || 0) < ATTEMPT_TTL_MS
      ) {
        return current.key;
      }
      const attempt = { key: makeKey(), fingerprint, createdAt: now() };
      save(attempt);
      return attempt.key;
    },
    /** Call after a successful order: the next order is a new attempt. */
    clear() {
      memory = null;
      try {
        storage?.removeItem(ATTEMPT_STORAGE_KEY);
      } catch {}
    },
  };
}
