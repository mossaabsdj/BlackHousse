import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

import { createOrder } from "../app/component/Home/CommandePage/api.js";

const orderBody = (ref) => ({ order: { reference: ref, status: "PENDING", items: [], total: 100 } });
const json = (status, body, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });

let calls;
beforeEach(() => {
  calls = [];
});

test("double click: concurrent calls with the same key send ONE request and get the same order", async () => {
  globalThis.fetch = async (url, init) => {
    calls.push(init.headers["Idempotency-Key"]);
    await new Promise((r) => setTimeout(r, 50));
    return json(201, orderBody("BH-1"));
  };
  const [a, b, c] = await Promise.all([
    createOrder({}, "k-double"),
    createOrder({}, "k-double"),
    createOrder({}, "k-double"),
  ]);
  assert.equal(calls.length, 1);
  assert.equal(a.reference, "BH-1");
  assert.equal(b.reference, "BH-1");
  assert.equal(c.reference, "BH-1");
});

test("network failure is retried with the SAME key", async () => {
  let n = 0;
  globalThis.fetch = async (url, init) => {
    calls.push(init.headers["Idempotency-Key"]);
    if (n++ === 0) throw new TypeError("Failed to fetch");
    return json(200, orderBody("BH-2"), { "Idempotency-Replayed": "true" });
  };
  const order = await createOrder({}, "k-net");
  assert.equal(order.reference, "BH-2");
  assert.deepEqual(calls, ["k-net", "k-net"]);
});

test("ORDER_PROCESSING (simultaneous request on the server) waits and retries with the same key", async () => {
  let n = 0;
  globalThis.fetch = async (url, init) => {
    calls.push(init.headers["Idempotency-Key"]);
    if (n++ === 0) return json(409, { code: "ORDER_PROCESSING", retryAfter: 1 });
    return json(200, orderBody("BH-3"));
  };
  const order = await createOrder({}, "k-busy");
  assert.equal(order.reference, "BH-3");
  assert.deepEqual(calls, ["k-busy", "k-busy"]);
});

test("persistent network failure ends with a NETWORK error (button re-enabled), key kept", async () => {
  globalThis.fetch = async (url, init) => {
    calls.push(init.headers["Idempotency-Key"]);
    throw new TypeError("Failed to fetch");
  };
  await assert.rejects(createOrder({}, "k-down"), (e) => e.code === "NETWORK");
  assert.ok(calls.length >= 2 && calls.every((k) => k === "k-down"));
});

test("validation errors are not retried", async () => {
  globalThis.fetch = async () => {
    calls.push(1);
    return json(422, { code: "VALIDATION_ERROR", fields: { phone: "invalid" } });
  };
  await assert.rejects(createOrder({}, "k-422"), (e) => e.code === "VALIDATION_ERROR" && e.fields.phone === "invalid");
  assert.equal(calls.length, 1);
});

test("after a request finishes, a new call starts a new request (retry after an error)", async () => {
  let n = 0;
  globalThis.fetch = async () => {
    calls.push(1);
    return n++ === 0 ? json(500, { code: "SERVER_ERROR" }) : json(200, orderBody("BH-4"));
  };
  await assert.rejects(createOrder({}, "k-again"));
  assert.equal((await createOrder({}, "k-again")).reference, "BH-4");
  assert.equal(calls.length, 2);
});
