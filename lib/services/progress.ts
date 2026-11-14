import type { Progress, Reward, IsoDate } from "@/lib/contract";
import type { Prisma } from "@/lib/generated/prisma/client";
import type { Actor } from "./types";
import { addDays, daysBetween, eachDay, fromDateColumn, todayFor, toDateColumn } from "./time";

export interface ProgressDay {
  date: IsoDate;
  meals: number;
  weighed: boolean;
}

/** Only logging counts enter this function. It cannot read calories or weight. */
export function calculateProgress(input: readonly ProgressDay[], today: IsoDate): Progress
{
  const days = new Map<IsoDate, ProgressDay>();
  for (const day of input) {
    if (day.date > today) {
      continue;
    }
    const previous = days.get(day.date);
    days.set(day.date, {
      date: day.date, meals: (previous?.meals ?? 0) + day.meals,
      weighed: (previous?.weighed ?? false) || day.weighed,
    });
  }
  const counted = [...days.values()].filter((d) => d.meals > 0 || d.weighed)
    .sort((a, b) => a.date.localeCompare(b.date));
  let totalXp = 0;
  let run = 0;
  let bestStreak = 0;
  let previous: IsoDate | undefined;
  for (const day of counted) {
    totalXp += 10 * Math.min(day.meals, 5) + (day.weighed ? 10 : 0) + (day.meals >= 1 && day.weighed ? 10 : 0);
    run = previous && daysBetween(previous, day.date) <= 2 ? run + 1 : 1;
    bestStreak = Math.max(bestStreak, run);
    previous = day.date;
  }
  const gap = previous ? daysBetween(previous, today) : null;
  const streakState = gap === null ? "UNSTARTED" : gap <= 1 ? "ACTIVE" : gap === 2 ? "AT_RISK" : "BROKEN";
  const level = Math.floor((1 + Math.sqrt(1 + 4 * totalXp / 25)) / 2);
  return {
    totalXp, level, xpIntoLevel: totalXp - 25 * level * (level - 1), xpForLevel: 50 * level,
    streakState, streakDays: gap !== null && gap <= 2 ? run : 0, bestStreak,
    last7: eachDay(addDays(today, -6), today).map((date) => days.get(date) ?? { date, meals: 0, weighed: false }),
  };
}

export function rewardFor(before: Progress, after: Progress, xpGained: number): Reward
{
  const leveledUp = xpGained > 0 && after.level > before.level;
  const streakExtended = xpGained > 0 && after.streakDays > before.streakDays;
  const changed = after.last7.find((d) => {
    const old = before.last7.find((b) => b.date === d.date);
    return d.meals !== (old?.meals ?? 0) || d.weighed !== (old?.weighed ?? false);
  });
  const old = before.last7.find((d) => d.date === changed?.date);
  const weighIn = changed?.weighed && !old?.weighed;
  let line = "Logged.";
  if (leveledUp) {
    line = `Level ${after.level}.`;
  } else if (before.totalXp === 0 && xpGained > 0) {
    line = "First one. That's how it starts.";
  } else if (streakExtended && after.streakDays >= 2) {
    line = `${after.streakDays} days in a row.`;
  } else if (weighIn) {
    line = "Weighed in.";
  } else if (changed) {
    line = `Logged. ${changed.meals} ${changed.meals === 1 ? "meal" : "meals"} today.`;
  }
  return { xpGained, leveledUp, streakExtended, line, progress: after };
}

type ProgressDb = Pick<Prisma.TransactionClient, "meal" | "weightLog">;

/** Same loader inside and outside a logging transaction, with no calorie columns. */
export async function loadProgress(actor: Actor, client: ProgressDb, asOf: IsoDate): Promise<Progress>
{
  const where = { userId: actor.userId, deletedAt: null, localDate: { lte: toDateColumn(asOf) } };
  const [meals, weights] = await Promise.all([
    client.meal.groupBy({ by: ["localDate"], where, _count: { _all: true } }),
    client.weightLog.groupBy({ by: ["localDate"], where }),
  ]);
  return calculateProgress([
    ...meals.map((row) => ({ date: fromDateColumn(row.localDate), meals: row._count._all, weighed: false })),
    ...weights.map((row) => ({ date: fromDateColumn(row.localDate), meals: 0, weighed: true })),
  ], asOf);
}

export async function getProgress(actor: Actor, asOf = todayFor(actor)): Promise<Progress>
{
  const { db } = await import("@/lib/db");
  return loadProgress(actor, db, asOf);
}
