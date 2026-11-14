-- CreateTable
CREATE TABLE "glowup_link" (
    "userId" TEXT NOT NULL,
    "tokenCiphertext" TEXT NOT NULL,
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "brokenAt" TIMESTAMP(3),
    "memberLabel" TEXT,
    "generation" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "glowup_link_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "glowup_outbox" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "event" JSONB NOT NULL,
    "generation" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMPTZ(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,

    CONSTRAINT "glowup_outbox_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "glowup_outbox_userId_sentAt_idx" ON "glowup_outbox"("userId", "sentAt");

-- AddForeignKey
ALTER TABLE "glowup_link" ADD CONSTRAINT "glowup_link_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "glowup_outbox" ADD CONSTRAINT "glowup_outbox_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;