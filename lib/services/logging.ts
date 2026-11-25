import type { Reward } from "@/lib/contract";
import type { Prisma } from "@/lib/generated/prisma/client";
import type { Actor } from "./types";
import { loadProgress, rewardFor } from "./progress";
import { todayFor } from "./time";
import { ServiceError, unauthorized } from "./errors";

/** Serialize logging per user so simultaneous taps cannot claim the same XP. */
export async function withLoggingReward<T>(
  actor: Actor,
  find: (tx: Prisma.TransactionClient) => Promise<T | null>,
  create: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<{ record: T; reward: Reward }>
{
  const { db } = await import("@/lib/db");
  try {
    return await db.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "user" WHERE "id" = ${actor.userId} FOR UPDATE`;
      // The account was deleted while this request was in flight.
      if (locked.length === 0) {
        throw unauthorized();
      }
      const asOf = todayFor(actor);
      const existing = await find(tx);
      const before = await loadProgress(actor, tx, asOf);
      if (existing) {
        return { record: existing, reward: rewardFor(before, before, 0) };
      }
      const record = await create(tx);
      const after = await loadProgress(actor, tx, asOf);
      return { record, reward: rewardFor(before, after, after.totalXp - before.totalXp) };
    });
  } catch (error) {
    // A deleted log still reserves its key; another user can never read it.
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      throw new ServiceError("CONFLICT", "This request ID has already been used.");
    }
    throw error;
  }
}
