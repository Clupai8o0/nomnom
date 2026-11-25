-- Reviewed against the schema-to-schema Prisma diff. No data is deleted.
CREATE TYPE "UserRole" AS ENUM ('USER', 'ADMIN');
CREATE TYPE "EntitlementSource" AS ENUM ('STORE', 'COMP');
CREATE TYPE "AiCallKind" AS ENUM ('MEAL_PHOTO', 'MEAL_TEXT', 'SCALE');

DROP INDEX "meal_clientRequestId_key";
DROP INDEX "weight_log_clientRequestId_key";
ALTER TABLE "user" ADD COLUMN "role" "UserRole" NOT NULL DEFAULT 'USER';

CREATE TABLE "entitlement" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "source" "EntitlementSource" NOT NULL,
    "store" TEXT,
    "productId" TEXT,
    "expiresAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "note" TEXT,
    "grantedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "entitlement_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "billing_event" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "type" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "payload" JSONB NOT NULL,
    CONSTRAINT "billing_event_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "waitlist_entry" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "email" TEXT NOT NULL,
    "feature" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "waitlist_entry_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ai_call" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "AiCallKind" NOT NULL,
    "ok" BOOLEAN NOT NULL,
    "localDate" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ai_call_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "rate_limit" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "lastRequest" BIGINT NOT NULL,
    CONSTRAINT "rate_limit_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "entitlement_userId_key_source_key" ON "entitlement"("userId", "key", "source");
CREATE UNIQUE INDEX "waitlist_entry_email_feature_key" ON "waitlist_entry"("email", "feature");
CREATE INDEX "ai_call_userId_localDate_idx" ON "ai_call"("userId", "localDate");
CREATE INDEX "ai_call_userId_createdAt_idx" ON "ai_call"("userId", "createdAt");
CREATE UNIQUE INDEX "rate_limit_key_key" ON "rate_limit"("key");
CREATE UNIQUE INDEX "meal_userId_clientRequestId_key" ON "meal"("userId", "clientRequestId");
CREATE UNIQUE INDEX "weight_log_userId_clientRequestId_key" ON "weight_log"("userId", "clientRequestId");

ALTER TABLE "entitlement" ADD CONSTRAINT "entitlement_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "waitlist_entry" ADD CONSTRAINT "waitlist_entry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_call" ADD CONSTRAINT "ai_call_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
