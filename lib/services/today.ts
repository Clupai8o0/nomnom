import type { IsoDate, TodayView } from "@/lib/contract";
import { toMeal } from "./meals";
import { getProgress } from "./progress";
import { getTargetFor } from "./targets";
import { addDays, daysBetween, fromDateColumn, todayFor, toDateColumn } from "./time";
import { toWeighIn } from "./weight";
import type { Actor } from "./types";

/** The weigh-in closest to a week before `latest`; on the same day, the last one. */
export function nearestWeekBefore<T extends { localDate: Date }>(latest: IsoDate, rows: T[]): T | null
{
  let best: T | null = null;
  let bestGap = Infinity;
  for (const row of rows) {
    const gap = Math.abs(daysBetween(fromDateColumn(row.localDate), latest) - 7);
    if (gap < bestGap) {
      best = row;
      bestGap = gap;
    }
  }
  return best;
}

export async function getToday(actor: Actor): Promise<TodayView>
{
  const { db } = await import("@/lib/db");
  const date = todayFor(actor);
  const where = { userId: actor.userId, deletedAt: null };
  const orderBy = [{ measuredAt: "desc" as const }, { id: "desc" as const }];
  const [meals, weight, latest, targetKcal, progress, profile] = await Promise.all([
    db.meal.findMany({ where: { ...where, localDate: toDateColumn(date) }, orderBy: [{ occurredAt: "desc" }, { id: "desc" }] }),
    db.weightLog.findFirst({ where: { ...where, localDate: toDateColumn(date) }, orderBy }),
    db.weightLog.findFirst({ where: { ...where, localDate: { lte: toDateColumn(date) } }, orderBy }),
    getTargetFor(actor, date), getProgress(actor, date),
    db.profile.findUnique({ where: { userId: actor.userId }, select: { goal: true } }),
  ]);
  let weekChangeKg: number | null = null;
  if (latest) {
    const latestDate = fromDateColumn(latest.localDate);
    const nearby = await db.weightLog.findMany({
      where: { ...where, localDate: { gte: toDateColumn(addDays(latestDate, -9)), lte: toDateColumn(addDays(latestDate, -5)) } },
      orderBy,
    });
    const baseline = nearestWeekBefore(latestDate, nearby);
    if (baseline) {
      weekChangeKg = Math.round((latest.kg - baseline.kg) * 10) / 10;
    }
  }
  return {
    date, meals: meals.map(toMeal), kcal: meals.reduce((sum, meal) => sum + meal.kcal, 0),
    targetKcal: profile?.goal === "TRACK" ? null : targetKcal, justTracking: profile?.goal === "TRACK", weighIn: weight ? toWeighIn(weight) : null, weekChangeKg, progress,
  };
}
