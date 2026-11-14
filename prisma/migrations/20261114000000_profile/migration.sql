-- CreateEnum
CREATE TYPE "Sex" AS ENUM ('FEMALE', 'MALE', 'AVERAGE');

-- CreateEnum
CREATE TYPE "Goal" AS ENUM ('LOSE', 'KEEP', 'GAIN', 'TRACK');

-- CreateEnum
CREATE TYPE "Pace" AS ENUM ('GENTLE', 'STEADY', 'FASTER', 'LEAN');

-- CreateTable
CREATE TABLE "profile" (
    "userId" TEXT NOT NULL,
    "sex" "Sex" NOT NULL,
    "birthYear" INTEGER NOT NULL,
    "heightCm" DOUBLE PRECISION NOT NULL,
    "weightKg" DOUBLE PRECISION NOT NULL,
    "activity" INTEGER NOT NULL,
    "goal" "Goal" NOT NULL,
    "pace" "Pace",
    "noAutoTarget" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "profile_pkey" PRIMARY KEY ("userId")
);

-- AddForeignKey
ALTER TABLE "profile" ADD CONSTRAINT "profile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

