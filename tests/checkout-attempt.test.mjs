import { test } from "node:test";
import assert from "node:assert/strict";

import {
  createAttemptStore,
  orderFingerprint,
  ATTEMPT_TTL_MS,
} from "../app/component/Home/CommandePage/checkoutAttempt.js";

const memoryStorage = () => {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
};

const payload = (over = {}) => ({
  customer: { name: "Ali", phone: "0555 12 34 56" },
  fulfillment: "delivery",
  delivery: { municipalityId: "m1", municipality: "Alger", address: "12 rue A" },
  notes: "",
  expectedSubtotal: 1200,
  items: [
    { productId: "p1", quantity: 2, options: [{ groupId: "g2", optionIds: ["b", "a"] }, { groupId: "g1", optionIds: ["x"] }] },
    { productId: "p2", quantity: 1, options: [] },
  ],
  ...over,
});

let seq = 0;
const store = (storage = memoryStorage(), now = () => 1_000) =>
  createAttemptStore({ storage, makeKey: () => `key-${++seq}`, now });

test("same order -> same key (double click, Enter key, retry)", () => {
  const s = store();
  const k1 = s.keyFor(payload());
  assert.equal(s.keyFor(payload()), k1);
  assert.equal(s.keyFor(payload()), k1);
});

test("volatile fields do not change the key (push token, expected subtotal)", () => {
  const s = store();
  const k1 = s.keyFor(payload());
  assert.equal(s.keyFor({ ...payload(), fcmToken: "tok", expectedSubtotal: 999 }), k1);
});

test("order of items / options / phone formatting does not change the key", () => {
  const a = payload();
  const b = payload({
    customer: { name: " Ali ", phone: "0555-12-34-56" },
    items: [
      { productId: "p2", quantity: 1, options: [] },
      { productId: "p1", quantity: 2, options: [{ groupId: "g1", optionIds: ["x"] }, { groupId: "g2", optionIds: ["a", "b"] }] },
    ],
  });
  assert.equal(orderFingerprint(a), orderFingerprint(b));
});

test("key survives closing/reopening the checkout or a reload (shared storage)", () => {
  const storage = memoryStorage();
  const k1 = store(storage).keyFor(payload());
  assert.equal(store(storage).keyFor(payload()), k1);
});

test("changed order content -> new key (it is a different order)", () => {
  const s = store();
  const k1 = s.keyFor(payload());
  assert.notEqual(s.keyFor(payload({ notes: "sans oignon" })), k1);
  assert.notEqual(s.keyFor(payload({ fulfillment: "pickup" })), k1);
});

test("after success the next identical order gets a new key (legit re-order)", () => {
  const s = store();
  const k1 = s.keyFor(payload());
  s.clear();
  assert.notEqual(s.keyFor(payload()), k1);
});

test("abandoned attempt expires", () => {
  let t = 1_000;
  const s = store(memoryStorage(), () => t);
  const k1 = s.keyFor(payload());
  t += ATTEMPT_TTL_MS + 1;
  assert.notEqual(s.keyFor(payload()), k1);
});

test("works without storage (private mode) using memory", () => {
  const s = createAttemptStore({ storage: null, makeKey: () => `m-${++seq}`, now: () => 1 });
  assert.equal(s.keyFor(payload()), s.keyFor(payload()));
});
