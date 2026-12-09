import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis;

/** One PrismaClient per server instance (avoids exhausting database connections). */
export const prisma = (globalForPrisma.prisma ??= new PrismaClient());
