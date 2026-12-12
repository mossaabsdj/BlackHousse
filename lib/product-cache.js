import { createHash, randomUUID } from "node:crypto";
import { redis } from "./redis.js";

const generationKey = "catalog:v1:generation";
const seconds = Number(process.env.PRODUCT_CACHE_TTL_SECONDS);
const defaultTTL = Number.isSafeInteger(seconds) && seconds > 0 ? seconds : 600;

async function bounded(operation) {
  let timer;
  try {
    return await Promise.race([
      operation,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("Redis timeout")), 800);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export function createProductCache(client, ttl = defaultTTL) {
  const flights = new Map();
  let pending = null;
  let retryAt = 0;

  // Rotate one shared generation for every projection, including nested options.
  // A concurrent fill with the old generation cannot become a valid hit.
  async function invalidate(id) {
    flights.clear();
    if (!client) return;
    const attempt = randomUUID();
    pending = attempt;
    try {
      const transaction = client.multi().set(generationKey, attempt);
      if (id != null) transaction.del(`product:${id}`);
      await bounded(transaction.exec());
      if (pending === attempt) pending = null;
      retryAt = 0;
    } catch {
      retryAt = Date.now() + 5000;
      console.warn("[product-cache] Invalidation failed, bypassing cache until recovery");
    }
  }

  // Share one lookup per projection within this worker, even during outages.
  // Invalidating detaches older readers without letting them remove newer fills.
  function read(key, load) {
    if (flights.has(key)) return flights.get(key);
    const result = lookup(key, load).finally(() => {
      if (flights.get(key) === result) flights.delete(key);
    });
    flights.set(key, result);
    return result;
  }

  async function lookup(key, load) {
    if (!client || Date.now() < retryAt) return load();
    if (pending) {
      await invalidate();
      return load();
    }
    let generation;
    try {
      const [version, entry] = await bounded(client.mget(generationKey, key));
      generation = version;
      if (version && entry?.generation === version && entry.value != null) return entry.value;
      // A missing generation (first use or eviction) must never revive old entries.
      if (!generation) {
        generation = randomUUID();
        if (!(await bounded(client.set(generationKey, generation, { nx: true })))) return load();
      }
    } catch {
      retryAt = Date.now() + 5000;
      return load();
    }

    const value = await load();
    if (value != null) {
      try {
        await bounded(client.set(key, { generation, value }, { ex: ttl }));
      } catch {
        retryAt = Date.now() + 5000;
      }
    }
    return value;
  }

  return {
    invalidate,
    product: (id, load) => read(`product:${id}`, load),
    list(scope, request, load, userId = null) {
      const params = new URL(request.url).searchParams;
      params.sort();
      const hash = createHash("sha256").update(JSON.stringify([userId, params.toString()])).digest("hex");
      return read(`catalog:v1:${scope}:${hash}`, load);
    },
  };
}

export const productCache = (globalThis.__bhProductCache ??= createProductCache(redis));
