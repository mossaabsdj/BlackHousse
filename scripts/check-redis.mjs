import { redis } from "../lib/redis.js";

try {
  if (!redis) throw new Error("unconfigured");
  if (await redis.ping() !== "PONG") throw new Error("unexpected reply");
  console.log("Redis PING succeeded");
} catch (error) {
  console.error("Redis PING failed", redis ? error.cause?.code ?? error.name : "not configured");
  process.exitCode = 1;
}
