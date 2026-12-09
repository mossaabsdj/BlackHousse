import { test } from "node:test";
import assert from "node:assert/strict";

// No Redis / Firebase credentials in tests: everything must degrade gracefully.
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;
delete process.env.KV_REST_API_URL;
delete process.env.KV_REST_API_TOKEN;

const { memoryLimit, rateLimit } = await import("../lib/rate-limit.js");
const { buildFcmMessage, toFirestoreValue } = await import("../lib/firebase-admin.js");
const { customerStatusMessage } = await import("../lib/realtime/push-messages.js");

test("rate limit: memory window blocks after the limit and reports reset", () => {
  const now = 1_000_000;
  for (let i = 0; i < 3; i++) assert.equal(memoryLimit("k", 3, 60_000, now + i).success, true);
  const blocked = memoryLimit("k", 3, 60_000, now + 10);
  assert.equal(blocked.success, false);
  assert.equal(blocked.reset, now + 60_000);
  assert.equal(memoryLimit("k", 3, 60_000, now + 60_001).success, true);
});

test("rate limit: works without Redis (never throws, gives retryAfter)", async () => {
  const opts = { limit: 2, windowMs: 60_000 };
  assert.equal((await rateLimit("t", "ip1", opts)).success, true);
  assert.equal((await rateLimit("t", "ip1", opts)).success, true);
  const r = await rateLimit("t", "ip1", opts);
  assert.equal(r.success, false);
  assert.ok(r.retryAfter >= 1);
  assert.equal((await rateLimit("t", "ip2", opts)).success, true);
});

test("fcm: data-only message (no auto notification -> no duplicates) with all languages", () => {
  const { body, eventId } = buildFcmMessage({
    token: "tok",
    message: customerStatusMessage("BH-1", "READY", { isDelivery: true }),
    url: "/Commande?track=BH-1",
    data: { reference: "BH-1", eventId: "evt_1", dailyNumber: 4 },
  });
  const m = body.message;
  assert.equal(eventId, "evt_1");
  assert.equal(m.notification, undefined);
  assert.equal(m.webpush.notification, undefined);
  for (const k of ["title_fr", "body_fr", "title_en", "body_en", "title_ar", "body_ar", "url", "tag", "eventId"]) {
    assert.equal(typeof m.data[k], "string", k);
    assert.ok(m.data[k].length > 0, k);
  }
  assert.equal(m.data.dailyNumber, "4"); // FCM data values must be strings
  assert.equal(m.data.tag, "bh-order-BH-1");
});

test("firestore: value encoding", () => {
  assert.deepEqual(toFirestoreValue(3), { integerValue: "3" });
  assert.deepEqual(toFirestoreValue(1.5), { doubleValue: 1.5 });
  assert.deepEqual(toFirestoreValue(null), { nullValue: null });
  assert.deepEqual(toFirestoreValue({ a: "x", b: undefined }), { mapValue: { fields: { a: { stringValue: "x" } } } });
});
