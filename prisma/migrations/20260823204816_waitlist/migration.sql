-- The landing page's waitlist. Two columns: an address and when it arrived.
--
-- Generated with `pnpm db:diff`. The generator's opening DROP INDEX on
-- food_search_text_trgm_idx is removed by hand every time: Prisma cannot
-- model a gin_trgm_ops index, so it proposes dropping one it did not create.

-- CreateTable
CREATE TABLE "waitlist_signup" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "waitlist_signup_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "waitlist_signup_email_key" ON "waitlist_signup"("email");
