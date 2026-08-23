-- CreateEnum
CREATE TYPE "EnergyUnit" AS ENUM ('KCAL', 'KJ');

-- CreateEnum
CREATE TYPE "FoodSource" AS ENUM ('USDA_FOUNDATION', 'USDA_SR_LEGACY', 'USDA_BRANDED', 'OFF', 'USER');

-- CreateEnum
CREATE TYPE "MealType" AS ENUM ('BREAKFAST', 'LUNCH', 'DINNER', 'SNACK');

-- CreateEnum
CREATE TYPE "ItemSource" AS ENUM ('BARCODE', 'SEARCH', 'USUAL', 'MANUAL', 'VISION');

-- CreateEnum
CREATE TYPE "Confidence" AS ENUM ('EXACT', 'HIGH', 'MEDIUM', 'LOW');

-- CreateEnum
CREATE TYPE "Unit" AS ENUM ('G', 'ML', 'SERVING', 'PIECE', 'CUP', 'TBSP', 'TSP', 'OZ');

-- CreateEnum
CREATE TYPE "ConversionSource" AS ENUM ('DIRECT_G', 'DENSITY', 'SERVING', 'PORTION', 'PERSONAL_MEDIAN', 'FALLBACK', 'UNRESOLVED');

-- CreateEnum
CREATE TYPE "ImportStatus" AS ENUM ('RUNNING', 'SUCCEEDED', 'FAILED');

-- CreateTable
CREATE TABLE "user" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "emailVerified" BOOLEAN NOT NULL DEFAULT false,
    "name" TEXT,
    "image" TEXT,
    "timezone" TEXT NOT NULL DEFAULT 'Australia/Melbourne',
    "dayRolloverHour" INTEGER NOT NULL DEFAULT 4,
    "energyUnit" "EnergyUnit" NOT NULL DEFAULT 'KCAL',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food" (
    "id" TEXT NOT NULL,
    "source" "FoodSource" NOT NULL,
    "externalId" TEXT NOT NULL,
    "version" TEXT,
    "name" TEXT NOT NULL,
    "brand" TEXT,
    "barcode" TEXT,
    "searchText" TEXT NOT NULL,
    "isWholeFood" BOOLEAN NOT NULL DEFAULT false,
    "energyKcal" DOUBLE PRECISION NOT NULL,
    "protein" DOUBLE PRECISION NOT NULL,
    "carbs" DOUBLE PRECISION NOT NULL,
    "fat" DOUBLE PRECISION NOT NULL,
    "fiber" DOUBLE PRECISION,
    "nutrients" JSONB,
    "densityGPerMl" DOUBLE PRECISION,
    "servingGrams" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT,

    CONSTRAINT "food_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_portion" (
    "id" TEXT NOT NULL,
    "foodId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "grams" DOUBLE PRECISION NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "food_portion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "entry" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "occurredAt" TIMESTAMPTZ(3) NOT NULL,
    "localDate" DATE NOT NULL,
    "mealType" "MealType",
    "rawInput" TEXT NOT NULL,
    "photoNote" TEXT,
    "parserVersion" TEXT,
    "source" "ItemSource" NOT NULL,
    "confidence" "Confidence" NOT NULL,
    "clientRequestId" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "entry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "entry_item" (
    "id" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "foodId" TEXT,
    "freeText" TEXT,
    "quantityInput" DOUBLE PRECISION NOT NULL,
    "unitInput" "Unit" NOT NULL,
    "grams" DOUBLE PRECISION,
    "conversionSource" "ConversionSource" NOT NULL,
    "needsResolution" BOOLEAN NOT NULL DEFAULT false,
    "source" "ItemSource" NOT NULL,
    "confidence" "Confidence" NOT NULL,
    "energyKcal" DOUBLE PRECISION NOT NULL,
    "protein" DOUBLE PRECISION NOT NULL,
    "carbs" DOUBLE PRECISION NOT NULL,
    "fat" DOUBLE PRECISION NOT NULL,
    "fiber" DOUBLE PRECISION,
    "nutrients" JSONB,

    CONSTRAINT "entry_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "target" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "energyKcal" INTEGER NOT NULL,
    "protein" INTEGER,
    "carbs" INTEGER,
    "fat" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "target_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "weight_log" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "measuredAt" TIMESTAMPTZ(3) NOT NULL,
    "localDate" DATE NOT NULL,
    "kg" DOUBLE PRECISION NOT NULL,
    "note" TEXT,

    CONSTRAINT "weight_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_run" (
    "id" TEXT NOT NULL,
    "source" "FoodSource" NOT NULL,
    "version" TEXT NOT NULL,
    "status" "ImportStatus" NOT NULL DEFAULT 'RUNNING',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "rowsSeen" INTEGER NOT NULL DEFAULT 0,
    "rowsUpserted" INTEGER NOT NULL DEFAULT 0,
    "rowsSkipped" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,

    CONSTRAINT "import_run_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "user_email_key" ON "user"("email");

-- CreateIndex
CREATE INDEX "food_barcode_idx" ON "food"("barcode");

-- CreateIndex
CREATE INDEX "food_createdById_idx" ON "food"("createdById");

-- CreateIndex
CREATE UNIQUE INDEX "food_source_externalId_key" ON "food"("source", "externalId");

-- CreateIndex
CREATE INDEX "food_portion_foodId_idx" ON "food_portion"("foodId");

-- CreateIndex
CREATE UNIQUE INDEX "entry_clientRequestId_key" ON "entry"("clientRequestId");

-- CreateIndex
CREATE INDEX "entry_userId_localDate_idx" ON "entry"("userId", "localDate");

-- CreateIndex
CREATE INDEX "entry_userId_occurredAt_idx" ON "entry"("userId", "occurredAt");

-- CreateIndex
CREATE INDEX "entry_item_entryId_idx" ON "entry_item"("entryId");

-- CreateIndex
CREATE INDEX "entry_item_foodId_idx" ON "entry_item"("foodId");

-- CreateIndex
CREATE UNIQUE INDEX "target_userId_effectiveFrom_key" ON "target"("userId", "effectiveFrom");

-- CreateIndex
CREATE INDEX "weight_log_userId_localDate_idx" ON "weight_log"("userId", "localDate");

-- CreateIndex
CREATE INDEX "import_run_source_startedAt_idx" ON "import_run"("source", "startedAt");

-- AddForeignKey
ALTER TABLE "food" ADD CONSTRAINT "food_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_portion" ADD CONSTRAINT "food_portion_foodId_fkey" FOREIGN KEY ("foodId") REFERENCES "food"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entry" ADD CONSTRAINT "entry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entry_item" ADD CONSTRAINT "entry_item_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "entry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entry_item" ADD CONSTRAINT "entry_item_foodId_fkey" FOREIGN KEY ("foodId") REFERENCES "food"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "target" ADD CONSTRAINT "target_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weight_log" ADD CONSTRAINT "weight_log_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
