// Node 24. Run only against a disposable, schema-initialized local PostgreSQL.
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const url = new URL(process.env.CHECKOUT_TEST_URL);
assert.equal(url.hostname, "127.0.0.1");
assert.equal(url.pathname, "/bh_test");
assert.equal(url.search, "");
process.env.DATABASE_URL = url.href;
for (const key of ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "KV_REST_API_URL", "KV_REST_API_TOKEN"]) {
  process.env[key] = "";
}

// Resolve Next aliases and suppress all after-response network work.
registerHooks({
  resolve(name, context, next) {
    if (name.includes("firebase-admin")) {
      return {
        shortCircuit: true,
        url: "data:text/javascript,export async function syncOrderStatus(){};export function notifyCustomerOrderStatus(){};export function syncOrderCreated(){};export function notifyAdminsNewOrder(){}",
      };
    }
    if (name.includes("after-response")) {
      return { shortCircuit: true, url: "data:text/javascript,export function runAfterResponse(){}" };
    }
    if (name.startsWith("@/")) {
      const ext = name === "@/lib/client-ip" ? ".ts" : ".js";
      return next(new URL("../" + name.slice(2) + ext, import.meta.url).href, context);
    }
    return next(name === "next/server" ? "next/server.js" : name, context);
  },
});
const { POST } = await import("../app/api/orders/route.js");
const { prisma } = await import("../lib/prisma.js");
const { changeOrderStatus, OrderStatusConflictError } = await import("../lib/ordering/orders.js");
const { getDailyNumber, getDailyNumbers } = await import("../lib/ordering/daily-number.js");
const id = randomUUID();
let ip = 0;
function submit(key, subtotal = 100) {
  return POST(new Request("http://localhost/api/orders", {
    method: "POST",
    headers: { "idempotency-key": key, "x-forwarded-for": "192.0.2." + ++ip },
    body: JSON.stringify({
      customer: { name: "Local Test", phone: "0555555555" },
      fulfillment: "pickup", expectedSubtotal: subtotal,
      items: [{ productId: id, quantity: 1 }],
    }),
  }));
}

try {
  await prisma.category.create({ data: {
    id, name: id, products: { create: { id, name: id, price: 100 } },
  } });
  const repeats = await Promise.all(Array.from({ length: 10 }, () => submit(id)));
  assert.equal(repeats.filter(r => r.status === 201).length, 1);
  assert.equal(repeats.filter(r => r.status === 200).length, 9);
  const references = await Promise.all(repeats.map(async r => (await r.json()).order.reference));
  assert.equal(new Set(references).size, 1);
  const batch = await Promise.all(Array.from({ length: 100 }, () => submit(randomUUID())));
  assert.deepEqual([...new Set(batch.map(r => r.status))], [201]);
  const where = { items: { some: { productId: id } } };
  const rows = await prisma.order.findMany({ where });
  assert.equal(rows.length, 101);
  const ranked = await getDailyNumbers(prisma, rows);
  for (const row of rows) assert.equal(await getDailyNumber(prisma, row), ranked.get(row.id));
  const changes = await Promise.allSettled(["CONFIRMED", "PREPARING"].map(status =>
    changeOrderStatus(references[0], status, { expectedStatus: "PENDING" })));
  assert.equal(changes.filter(c => c.status === "fulfilled").length, 1);
  assert.ok(changes.some(c => c.reason instanceof OrderStatusConflictError));
  await prisma.product.update({ where: { id }, data: { price: 120 } });
  assert.equal((await (await submit(randomUUID())).json()).code, "PRICE_CHANGED");
  await prisma.product.update({ where: { id }, data: { available: false } });
  assert.equal((await submit(randomUUID(), 120)).status, 409);
  assert.equal(await prisma.order.count({ where }), 101);
  console.log("Passed: 100 independent orders, 10 retries, daily ranks, conflicting admin updates, price and availability checks");
} finally {
  await prisma.$disconnect();
}
