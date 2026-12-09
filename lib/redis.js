import { Redis } from "@upstash/redis";

/** True when Upstash credentials are configured. */
export const hasRedis = Boolean(
  (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) ||
    (process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN)
);

const globalForRedis = globalThis;

/** Single shared client per server instance (null when Redis is not configured). */
export const redis = hasRedis ? (globalForRedis.__bhRedis ??= Redis.fromEnv()) : null;
