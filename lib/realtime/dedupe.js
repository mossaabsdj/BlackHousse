/**
 * Bounded "already handled" sets for real-time events.
 *
 * Every consumer gets its OWN namespace (admin orders listener, feedback listener,
 * foreground push handler...). Sharing one set made consumers swallow each
 * other's events: e.g. a foreground push marked the new-order event as handled,
 * so the Firestore listener skipped the chime / auto-print / auto-confirm.
 */

const stores = new Map();

function sessionStore() {
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return null;
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function createEventDedupe(namespace, { max = 1000, persist = 200, storage } = {}) {
  const storageKey = `bh_processed_events:${namespace}`;
  const store = storage === undefined ? sessionStore() : storage;
  const ids = new Set();
  const queue = [];

  if (store) {
    try {
      const parsed = JSON.parse(store.getItem(storageKey) || "[]");
      if (Array.isArray(parsed)) {
        for (const id of parsed) {
          if (typeof id === "string" && !ids.has(id)) {
            ids.add(id);
            queue.push(id);
          }
        }
      }
    } catch {}
  }

  const save = () => {
    if (!store) return;
    try {
      store.setItem(storageKey, JSON.stringify(queue.slice(-persist)));
    } catch {}
  };

  const has = (id) => typeof id === "string" && id !== "" && ids.has(id);

  const mark = (id) => {
    if (typeof id !== "string" || !id || ids.has(id)) return;
    if (queue.length >= max) ids.delete(queue.shift());
    ids.add(id);
    queue.push(id);
    save();
  };

  /** Returns true the first time an id is seen, false afterwards. */
  const claim = (id) => {
    if (!id) return true;
    if (has(id)) return false;
    mark(id);
    return true;
  };

  return { has, mark, claim, size: () => ids.size };
}

/** One shared instance per namespace within the page. */
export function getEventDedupe(namespace) {
  if (!stores.has(namespace)) stores.set(namespace, createEventDedupe(namespace));
  return stores.get(namespace);
}
