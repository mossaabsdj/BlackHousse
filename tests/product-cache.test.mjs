import test from "node:test";
import assert from "node:assert/strict";
import { createProductCache } from "../lib/product-cache.js";

function fixture(ttl = 600) {
  const data = new Map();
  const client = {
    async mget(...keys) {
      return keys.map(key => data.get(key) ?? null);
    },
    async set(key, value, options) {
      if (options?.nx && data.has(key)) return null;
      if (options?.ex) {
        assert.equal(options.ex, ttl);
        setTimeout(() => data.delete(key), ttl * 1000).unref();
      }
      data.set(key, value);
      return "OK";
    },
    multi() {
      const commands = [];
      return {
        set(key, value) { commands.push(() => data.set(key, value)); return this; },
        del(key) { commands.push(() => data.delete(key)); return this; },
        async exec() { commands.forEach(run => run()); },
      };
    },
  };
  return { client, data, cache: createProductCache(client, ttl) };
}

const request = { url: "https://example.org/api/products" };

test("creation, update and deletion invalidate lists and details", async () => {
  const { cache, data } = fixture();
  let row = null;
  let loads = 0;
  const menu = () => cache.list("menu", request, () => row ? [row] : []);
  const detail = () => cache.product("a", () => { loads++; return row; });
  assert.deepEqual(await menu(), []);
  row = { price: 10 };
  await cache.invalidate("a");
  assert.deepEqual(await menu(), [row]);
  assert.equal(await detail(), row);
  assert.ok(data.has("product:a"));
  assert.equal(await detail(), row);
  assert.equal(loads, 1);
  row = { price: 20 };
  await cache.invalidate("a");
  assert.ok(!data.has("product:a"));
  assert.equal(await detail(), row);
  assert.deepEqual(await menu(), [row]);
  row = null;
  await cache.invalidate("a");
  assert.equal(await detail(), null);
  assert.deepEqual(await menu(), []);
  assert.equal(loads, 3);
});

test("list keys isolate scope, parameters, repeated filters and admin identities", async () => {
  const { cache } = fixture();
  let calls = 0;
  const get = (query, id = 1, scope = "admin") =>
    cache.list(scope, { url: request.url + "?" + query }, () => ++calls, id);
  assert.equal(await get("page=1&sort=name"), 1);
  assert.equal(await get("sort=name&page=1"), 1);
  assert.equal(await get("page=2&sort=name"), 2);
  assert.equal(await get("page=2&sort=name", 2), 3);
  assert.equal(await get("page=2&sort=name", 2, "menu"), 4);
  assert.equal(await get("category=a&category=b"), 5);
  assert.equal(await get("category=b&category=a"), 6);
});

test("expiry and a late fill after bulk invalidation both force fresh reads", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { cache } = fixture(2);
  const get = value => cache.product("a", () => value);
  assert.equal(await get(1), 1);
  assert.equal(await get(2), 1);
  t.mock.timers.tick(2000);
  assert.equal(await get(3), 3);
  await cache.product("b", async () => {
    await cache.invalidate();
    return "old";
  });
  assert.equal(await cache.product("b", () => "new"), "new");
  assert.equal(await get(4), 4);
});

test("missing Redis, read/write errors and failed invalidation fall back safely", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: 100 });
  const { client, cache } = fixture();
  assert.equal(await createProductCache(null).product("a", () => 1), 1);
  await cache.product("a", () => 1);
  const multi = client.multi;
  client.multi = () => { throw Error("offline"); };
  await cache.invalidate("a");
  assert.equal(await cache.product("a", () => 2), 2);
  client.multi = multi;
  t.mock.timers.tick(5001);
  assert.equal(await cache.product("a", () => 3), 3);
  assert.equal(await cache.product("a", () => 4), 4);
  client.set = async () => { throw Error("write failed"); };
  assert.equal(await cache.product("b", () => 5), 5);
  client.mget = async () => { throw Error("offline"); };
  assert.equal(await createProductCache(client).product("a", () => 6), 6);
  await assert.rejects(cache.product("a", () => { throw Error("database"); }), /database/);
});

test("100 concurrent misses share a fill, even offline, and errors release it", async () => {
  for (const cache of [fixture().cache, createProductCache(null)]) {
    let count = 0;
    const results = await Promise.all(Array.from({ length: 100 }, () =>
      cache.product("a", async () => ++count)));
    assert.deepEqual(results, Array(100).fill(1));
    await assert.rejects(cache.product("b", async () => { throw Error("db"); }));
    assert.equal(await cache.product("b", () => 42), 42);
  }
});

test("a post-commit read never joins a stale in-flight request", async () => {
  const { cache } = fixture();
  const started = Promise.withResolvers();
  const delayed = Promise.withResolvers();
  const old = cache.product("a", () => { started.resolve(); return delayed.promise; });
  await started.promise;
  await cache.invalidate("a");
  assert.equal(await cache.product("a", () => 2), 2);
  delayed.resolve(1);
  await old;
  assert.equal(await cache.product("a", () => 2), 2);
});
