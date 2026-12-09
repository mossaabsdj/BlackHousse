import { Ratelimit } from "@upstash/ratelimit";
import { redis, hasRedis } from "./redis.js";

/**
 * Shared rate limiting.
 * - Uses Upstash Redis when configured (works across serverless instances).
 * - Falls back to an in-memory sliding window when Redis is missing OR down,
 *   so a Redis outage never blocks customers from ordering.
 */

const memoryBuckets = new Map();

export function memoryLimit(identifier, limit, windowMs, now = Date.now()) {
  if (memoryBuckets.size > 10_000) {
    for (const [k, list] of memoryBuckets) {
      if (!list.length || list[list.length - 1] <= now - windowMs) memoryBuckets.delete(k);
    }
  }
  const timestamps = (memoryBuckets.get(identifier) || []).filter((ts) => ts > now - windowMs);
  if (timestamps.length >= limit) {
    memoryBuckets.set(identifier, timestamps);
    return { success: false, limit, remaining: 0, reset: timestamps[0] + windowMs };
  }
  timestamps.push(now);
  memoryBuckets.set(identifier, timestamps);
  return { success: true, limit, remaining: limit - timestamps.length, reset: now + windowMs };
}

const limiters = new Map();

function redisLimiter(name, limit, windowSeconds) {
  if (!hasRedis) return null;
  const key = `${name}:${limit}:${windowSeconds}`;
  if (!limiters.has(key)) {
    limiters.set(
      key,
      new Ratelimit({
        redis,
        limiter: Ratelimit.slidingWindow(limit, `${windowSeconds} s`),
        prefix: `blackhousse:ratelimit:${name}`,
      })
    );
  }
  return limiters.get(key);
}

/**
 * Returns { success, limit, remaining, reset, retryAfter }.
 * Never throws.
 */
export async function rateLimit(name, identifier, { limit, windowMs }) {
  const id = `${name}:${identifier}`;
  const limiter = redisLimiter(name, limit, Math.max(1, Math.round(windowMs / 1000)));
  let result = null;

  if (limiter) {
    try {
      result = await limiter.limit(id);
    } catch (err) {
      console.warn(`[rate-limit] Redis unavailable for "${name}", using memory fallback:`, err?.message);
    }
  }
  if (!result) result = memoryLimit(id, limit, windowMs);

  return {
    ...result,
    retryAfter: Math.max(1, Math.ceil((Number(result.reset) - Date.now()) / 1000)),
  };
}
