BEGIN;

CREATE TYPE "MealSource" AS ENUM ('PHOTO', 'MANUAL', 'LEGACY');
CREATE TYPE "WeighSource" AS ENUM ('PHOTO', 'MANUAL');

CREATE TABLE "meal" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "occurredAt" TIMESTAMPTZ(3) NOT NULL,
    "localDate" DATE NOT NULL,
    "title" TEXT NOT NULL,
    "kcal" INTEGER NOT NULL,
    "estimateKcal" INTEGER NOT NULL,
    "answers" JSONB NOT NULL DEFAULT '[]',
    "source" "MealSource" NOT NULL,
    "clientRequestId" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "meal_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "meal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "meal_clientRequestId_key" ON "meal"("clientRequestId");
CREATE INDEX "meal_userId_localDate_idx" ON "meal"("userId", "localDate");

-- Snapshot the old ledger before removing any source tables, including deleted entries.
INSERT INTO "meal" (
    "id", "userId", "occurredAt", "localDate", "title", "kcal", "estimateKcal",
    "source", "clientRequestId", "deletedAt", "createdAt", "updatedAt"
)
-- Items that never matched a food carry no calories, so their meal is marked
-- for a second look rather than silently counting as less.
SELECT e."id", e."userId", e."occurredAt", e."localDate",
       CASE WHEN bool_or(i."needsResolution")
            THEN left(coalesce(nullif(e."photoNote", ''), e."rawInput"), 107) || ' (check kcal)'
            ELSE left(coalesce(nullif(e."photoNote", ''), e."rawInput"), 120) END,
       round(coalesce(sum(i."energyKcal"), 0))::integer,
       round(coalesce(sum(i."energyKcal"), 0))::integer,
       'LEGACY'::"MealSource", e."clientRequestId", e."deletedAt", e."createdAt", e."updatedAt"
FROM "entry" e LEFT JOIN "entry_item" i ON i."entryId" = e."id"
GROUP BY e."id";

ALTER TABLE "weight_log"
    ADD COLUMN "source" "WeighSource" NOT NULL DEFAULT 'MANUAL',
    ADD COLUMN "clientRequestId" TEXT,
    ADD COLUMN "deletedAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "weight_log_clientRequestId_key" ON "weight_log"("clientRequestId");
ALTER TABLE "target" DROP COLUMN "protein", DROP COLUMN "carbs", DROP COLUMN "fat";
ALTER TABLE "user" DROP COLUMN "energyUnit";

DROP TABLE "entry_item";
DROP TABLE "entry";
DROP TABLE "food_portion";
DROP INDEX "food_search_text_trgm_idx";
DROP TABLE "food";
DROP TABLE "import_run";
DROP TABLE "waitlist_signup";
DROP TABLE "oauth_access_token";
DROP TABLE "oauth_refresh_token";
DROP TABLE "oauth_consent";
DROP TABLE "oauth_client_resource";
DROP TABLE "oauth_client_assertion";
DROP TABLE "oauth_resource";
DROP TABLE "oauth_client";
DROP TABLE "jwks";
DROP TYPE "EnergyUnit", "FoodSource", "MealType", "ItemSource", "Confidence", "Unit", "ConversionSource", "ImportStatus";
DROP EXTENSION IF EXISTS pg_trgm;

COMMIT;
