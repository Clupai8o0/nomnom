import type { AiCallKind } from "@/lib/generated/prisma/client";
import { isAdmin } from "./plans";
import { ServiceError, unauthorized } from "./errors";
import { todayFor, toDateColumn } from "./time";
import type { Actor } from "./types";

const DAY_MS = 86_400_000;

function usageWindow(userId: string, now = new Date())
{
  return { userId, createdAt: { gte: new Date(now.getTime() - DAY_MS) } };
}

export function aiDailyLimit(): number
{
  const value = Number(process.env.NOMNOM_AI_DAILY_LIMIT ?? 60);
  return Number.isSafeInteger(value) && value > 0 ? value : 60;
}

export async function aiUsageToday(actor: Actor, admin: boolean): Promise<{ used: number; limit: number | null }>
{
  const { db } = await import("@/lib/db");
  const used = await db.aiCall.count({ where: usageWindow(actor.userId) });
  return { used, limit: admin ? null : aiDailyLimit() };
}

/** Reserve atomically, then release the transaction before the network call. */
export async function withAiUsage<T>(actor: Actor, kind: AiCallKind, call: () => Promise<T>): Promise<T>
{
  const { db } = await import("@/lib/db");
  const row = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "user" WHERE "id" = ${actor.userId} FOR UPDATE`;
    const user = await tx.user.findUnique({ where: { id: actor.userId } });
    if (!user) {
      throw unauthorized();
    }
    const now = new Date();
    const localDate = toDateColumn(todayFor(actor));
    const used = await tx.aiCall.count({ where: usageWindow(actor.userId, now) });
    const limit = aiDailyLimit();
    if (!isAdmin(user) && used >= limit) {
      throw new ServiceError("RATE_LIMITED", `You've hit the limit of ${limit} AI reads in 24 hours. Try again when an earlier read is more than 24 hours old.`);
    }
    return tx.aiCall.create({ data: { userId: actor.userId, kind, ok: false, localDate, createdAt: now } });
  });
  // On rejection the reservation stays ok:false; failed reads consume the cap.
  const result = await call();
  // updateMany: the account may have been deleted (and the row with it) during the call.
  await db.aiCall.updateMany({ where: { id: row.id }, data: { ok: true } });
  return result;
}
