-- Server-side push dedupe table (model SentEvent). It existed in schema.prisma
-- but no migration created it. IF NOT EXISTS keeps this safe on databases where
-- it was already created with `prisma db push`.
CREATE TABLE IF NOT EXISTS "SentEvent" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SentEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "SentEvent_createdAt_idx" ON "SentEvent"("createdAt");
