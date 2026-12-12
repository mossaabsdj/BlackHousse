import { test } from "node:test";
import assert from "node:assert/strict";

import { createEventDedupe } from "../lib/realtime/dedupe.js";
import {
  customerStatusMessage,
  newOrderMessage,
  orderCancelledMessage,
  pickLocalized,
  statusLabel,
  toLocalizedData,
  normalizePushLocale,
} from "../lib/realtime/push-messages.js";
import { buildOrderDoc, buildOrderEventPayload, buildStatusEventPayload } from "../lib/realtime/payloads.js";
import { businessDayKey, businessDayRange, getDailyNumber, getDailyNumbers } from "../lib/ordering/daily-number.js";
import { canonicalPhone, isValidPhone, generateReference } from "../lib/ordering/security.js";

/* ------------------------------- dedupe ------------------------------- */

const memoryStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
};

test("dedupe: claim returns true once per id", () => {
  const d = createEventDedupe("t1", { storage: null });
  assert.equal(d.claim("a"), true);
  assert.equal(d.claim("a"), false);
  assert.equal(d.claim("b"), true);
});

test("dedupe: namespaces are independent (push must not swallow the Firestore event)", () => {
  const storage = memoryStorage();
  const fcm = createEventDedupe("fcm-foreground", { storage });
  const orders = createEventDedupe("admin-orders", { storage });
  assert.equal(fcm.claim("evt_order_created_BH-1"), true);
  assert.equal(orders.claim("evt_order_created_BH-1"), true);
});

test("dedupe: bounded size evicts oldest", () => {
  const d = createEventDedupe("t2", { storage: null, max: 3 });
  ["a", "b", "c", "d"].forEach((id) => d.mark(id));
  assert.equal(d.size(), 3);
  assert.equal(d.has("a"), false);
  assert.equal(d.has("d"), true);
});

test("dedupe: survives reload through storage", () => {
  const storage = memoryStorage();
  createEventDedupe("t3", { storage }).mark("x");
  assert.equal(createEventDedupe("t3", { storage }).has("x"), true);
});

/* ---------------------------- push messages ---------------------------- */

test("push: every status has fr/en/ar title and body", () => {
  for (const s of ["CONFIRMED", "PREPARING", "READY", "OUT_FOR_DELIVERY", "COMPLETED", "CANCELLED", "PENDING"]) {
    for (const isDelivery of [true, false]) {
      const m = customerStatusMessage("BH-1", s, { isDelivery });
      for (const loc of ["fr", "en", "ar"]) {
        assert.ok(m[loc].title, `${s} ${loc} title`);
        assert.ok(m[loc].body, `${s} ${loc} body`);
      }
    }
  }
});

test("push: fallback bodies use translated labels, not raw enums", () => {
  const m = customerStatusMessage("BH-1", "PENDING");
  assert.ok(!m.ar.body.includes("PENDING"));
  assert.ok(!m.en.body.includes("PENDING"));
  assert.equal(statusLabel("PENDING", "ar"), "قيد الانتظار");
});

test("push: READY differs for delivery vs pickup", () => {
  assert.notEqual(
    customerStatusMessage("BH-1", "READY", { isDelivery: true }).fr.title,
    customerStatusMessage("BH-1", "READY", { isDelivery: false }).fr.title
  );
});

test("push: admin messages are localized with currency", () => {
  const n = newOrderMessage({ reference: "BH-1", dailyNumber: 7, customerName: "Ali", total: 1200, fulfillment: "DELIVERY" });
  assert.match(n.fr.title, /#7/);
  assert.match(n.fr.body, /1200 DA/);
  assert.match(n.ar.body, /د\.ج/);
  assert.match(n.en.body, /Delivery/);
  const c = orderCancelledMessage({ reference: "BH-2", total: 500 });
  assert.match(c.en.title, /#BH-2/);
});

test("push: pickLocalized picks the device language with fallbacks", () => {
  const data = toLocalizedData(customerStatusMessage("BH-1", "CONFIRMED"));
  assert.equal(pickLocalized(data, "ar").title, "✅ تم تأكيد الطلب");
  assert.equal(pickLocalized(data, "en-US").title, "✅ Order confirmed");
  assert.equal(pickLocalized(data, "de").title, "✅ Commande confirmée");
  assert.equal(pickLocalized({}, "ar").title, "BlackHousse");
  assert.equal(normalizePushLocale("AR"), "ar");
});

/* ------------------------- public Firestore data ------------------------- */

const order = {
  reference: "BH-261209-ABCDE",
  status: "PENDING",
  fulfillment: "DELIVERY",
  customerName: "Secret Name",
  customerPhone: "0555123456",
  address: "12 rue secrète",
  notes: "code porte 1234",
  total: 1500,
  dailyNumber: 3,
  items: [{}, {}],
  createdAt: new Date("2026-12-09T10:00:00Z"),
};

test("firestore: public docs never contain personal data", () => {
  const all = JSON.stringify([
    buildOrderDoc(order),
    buildOrderEventPayload(order),
    buildStatusEventPayload({ reference: order.reference, status: "CANCELLED", fulfillment: "DELIVERY" }),
  ]);
  for (const secret of ["Secret Name", "0555123456", "rue secrète", "code porte", "1500"]) {
    assert.ok(!all.includes(secret), `leaked: ${secret}`);
  }
  assert.equal(buildOrderEventPayload(order).itemsCount, 2);
  assert.equal(buildOrderDoc(order).createdAt, "2026-12-09T10:00:00.000Z");
});

/* ---------------------------- daily number ---------------------------- */

test("daily number: day boundary follows Algeria time (UTC+1), not UTC", () => {
  // 23:30 UTC on Dec 9 is already 00:30 on Dec 10 in Algiers
  assert.equal(businessDayKey(new Date("2026-12-09T23:30:00Z"), "+01:00"), "2026-12-10");
  assert.equal(businessDayKey(new Date("2026-12-09T22:59:00Z"), "+01:00"), "2026-12-09");
  const r = businessDayRange(new Date("2026-12-09T12:00:00Z"), "+01:00");
  assert.equal(r.start.toISOString(), "2026-12-08T23:00:00.000Z");
  assert.equal(r.end.toISOString(), "2026-12-09T22:59:59.999Z");
});

function fakePrisma(rows) {
  return {
    order: {
      async count({ where }) {
        return rows.filter(
          (r) => r.createdAt >= where.createdAt.gte && r.createdAt <= where.createdAt.lte && where.OR.some((c) => r.createdAt < c.createdAt?.lt || r.id < c.id?.lt)
        ).length;
      },
      async findMany({ where }) {
        return rows
          .filter((r) => where.OR.some((c) => r.createdAt >= c.createdAt.gte && r.createdAt <= c.createdAt.lte))
          .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
      },
    },
  };
}

test("daily number: rank within the local day, resets at local midnight", async () => {
  const rows = [
    { id: "a", createdAt: new Date("2026-12-09T08:00:00Z") },
    { id: "b", createdAt: new Date("2026-12-09T09:00:00Z") },
    { id: "c", createdAt: new Date("2026-12-09T23:10:00Z") }, // Dec 10 local
    { id: "d", createdAt: new Date("2026-12-10T01:00:00Z") }, // Dec 10 local
  ];
  const prisma = fakePrisma(rows);
  assert.equal(await getDailyNumber(prisma, rows[1]), 2);
  assert.equal(await getDailyNumber(prisma, rows[2]), 1);
  const map = await getDailyNumbers(prisma, rows);
  assert.deepEqual([...map.entries()], [["a", 1], ["b", 2], ["c", 1], ["d", 2]]);
});

/* ------------------------------- phones ------------------------------- */

test("phone: canonical form matches across formats", () => {
  for (const p of ["+213 555 12 34 56", "00213555123456", "213555123456", "0555-12-34-56"]) {
    assert.equal(canonicalPhone(p), "0555123456");
  }
  assert.equal(isValidPhone(""), false);
  assert.equal(isValidPhone("0555123456"), true);
  assert.match(generateReference(new Date("2026-12-09T10:00:00Z")), /^BH-261209-[A-Z2-9]{5}$/);
});

test("daily ranks break ties on order id", async () => {
  const rows = ["a", "b"].map(id => ({ id, createdAt: new Date("2026-12-10T12:00:00Z") }));
  const db = fakePrisma(rows);
  assert.equal(await getDailyNumber(db, rows[0]), 1);
  assert.equal(await getDailyNumber(db, rows[1]), 2);
});
