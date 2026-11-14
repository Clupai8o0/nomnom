import { SetTargetRequest, type IsoDate, type Sex } from "@/lib/contract";
import type { Prisma } from "@/lib/generated/prisma/client";
import { invalid } from "./errors";
import { FLOOR_KCAL } from "./recommend";
import { localDateOf, todayFor, toDateColumn } from "./time";
import type { Actor } from "./types";

export async function getTargetFor(actor: Actor, date: IsoDate): Promise<number | null>
{
  const { db } = await import("@/lib/db");
  const target = await db.target.findFirst({
    where: { userId: actor.userId, effectiveFrom: { lte: toDateColumn(date) } },
    orderBy: { effectiveFrom: "desc" },
  });
  return target?.energyKcal ?? null;
}

export function checkTargetFloor(kcal: number, sex: Sex | null, setByClinician = false): void
{
  const floor = FLOOR_KCAL[sex ?? "AVERAGE"];
  if (kcal < floor && !setByClinician) {
    throw invalid(`That's below the safe minimum of ${floor.toLocaleString("en-US")} kcal. Did a doctor or dietitian set it?`);
  }
}

export async function setTarget(actor: Actor, kcal: number, setByClinician = false): Promise<{ targetKcal: number }>
{
  const req = SetTargetRequest.parse({ kcal, setByClinician });
  // Under the user's lock, so a profile saved at the same moment (say, a birth
  // year that makes them under 19) can't slip between this check and the write.
  return withUserLock(actor.userId, async (tx) => {
    const profile = await tx.profile.findUnique({ where: { userId: actor.userId }, select: { sex: true, birthYear: true } });
    checkTargetFloor(req.kcal, profile?.sex ?? null, req.setByClinician);
    // The adult equations and floors start at 19; a teen's number comes from
    // their doctor or dietitian. Birth year is uncertain by one, so be cautious.
    const year = Number(localDateOf(new Date(), actor.timezone, 0).slice(0, 4));
    if (profile && year - profile.birthYear - 1 < 19 && !req.setByClinician) {
      throw invalid("nomnom doesn't set a daily number under 19 unless a doctor or dietitian gave you one.");
    }
    return writeTarget(tx, actor, req.kcal, req.setByClinician ?? false);
  });
}

/**
 * Runs `fn` in a transaction holding a per-user lock. Every write to a user's
 * profile or target takes it, so two saves from the same person run one after
 * the other: each reads what the last one committed, and a suggestion is never
 * worked out from answers another request has just replaced.
 */
export async function withUserLock<T>(userId: string, fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T>
{
  const { db } = await import("@/lib/db");
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${userId}))`;
    return fn(tx);
  });
}

/** True while the live target is one a doctor or dietitian set. */
export async function clinicianTargetLive(actor: Actor, client?: Prisma.TransactionClient): Promise<boolean>
{
  const db = client ?? (await import("@/lib/db")).db;
  const target = await db.target.findFirst({
    where: { userId: actor.userId, effectiveFrom: { lte: toDateColumn(todayFor(actor)) } },
    orderBy: { effectiveFrom: "desc" },
    select: { setByClinician: true },
  });
  return target?.setByClinician ?? false;
}

/**
 * Writes a suggestion as today's target, unless a clinician's number is live.
 * Call it inside `withUserLock`, so a clinician target saved at the same moment
 * can't be overwritten. Suggestions may be below the manual floor (a small
 * body's KEEP), so there is no floor check.
 */
export async function applySuggestedTarget(tx: Prisma.TransactionClient, actor: Actor, kcal: number): Promise<void>
{
  if (await clinicianTargetLive(actor, tx)) {
    return;
  }
  const effectiveFrom = toDateColumn(todayFor(actor));
  await tx.target.upsert({
    where: { userId_effectiveFrom: { userId: actor.userId, effectiveFrom } },
    create: { userId: actor.userId, effectiveFrom, energyKcal: kcal },
    update: { energyKcal: kcal, setByClinician: false },
  });
}

/** The plain upsert behind a manual target. */
async function writeTarget(tx: Prisma.TransactionClient, actor: Actor, kcal: number, setByClinician: boolean): Promise<{ targetKcal: number }>
{
  const effectiveFrom = toDateColumn(todayFor(actor));
  const target = await tx.target.upsert({
    where: { userId_effectiveFrom: { userId: actor.userId, effectiveFrom } },
    create: { userId: actor.userId, effectiveFrom, energyKcal: kcal, setByClinician },
    update: { energyKcal: kcal, setByClinician },
  });
  return { targetKcal: target.energyKcal };
}
