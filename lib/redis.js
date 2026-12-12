import { Redis } from "@upstash/redis";

/** True when Upstash credentials are configured. */
const configured = Boolean(
  (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) ||
    (process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN)
);

const globalForRedis = globalThis;

/** Single shared client per server instance (null when Redis is not configured). */
function getRedis() {
  if (!configured) return null;
  try {
    return (globalForRedis.__bhRedis ??= Redis.fromEnv({ retry: false, signal: () => AbortSignal.timeout(1500) }));
  } catch {
    console.warn("[redis] Invalid configuration, Redis disabled");
    return null;
  }
}

export const redis = getRedis();
export const hasRedis = Boolean(redis);
