import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis;

// Budget connections per server process in addition to the hosted pooler.
export function pooledUrl(raw, limit = process.env.PRISMA_CONNECTION_LIMIT) {
  if (!raw) return raw;
  const url = new URL(raw);
  if (!url.searchParams.has("connection_limit")) {
    url.searchParams.set("connection_limit", /^[1-9]\d{0,3}$/.test(limit) ? limit : "5");
  }
  return url.toString();
}

const datasourceUrl = pooledUrl(process.env.DATABASE_URL);

/** One PrismaClient per server instance (avoids exhausting database connections). */
export const prisma = (globalForPrisma.prisma ??= new PrismaClient(datasourceUrl ? { datasourceUrl } : {}));
