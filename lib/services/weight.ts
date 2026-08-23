/**
 * Weight is noisy day to day — water, salt, time of day. The raw number is
 * stored, but the line you read is an exponential moving average, which is the
 * only version of this data that says anything.
 */

import { db } from "@/lib/db";
import { fromDateColumn, localDateFor, toDateColumn } from "./time";
import { invalid } from "./errors";
import type { Actor, IsoDate, IsoDateTime, WeightPoint } from "./types";

const ALPHA = 0.15;

function withTrend(points: Array<{ date: IsoDate; kg: number }>): WeightPoint[]
{
  let ema: number | null = null;
  return points.map((p) => {
    ema = ema === null ? p.kg : ema + ALPHA * (p.kg - ema);
    return { date: p.date, kg: p.kg, trendKg: Math.round(ema * 100) / 100 };
  });
}

export async function logWeight(
  actor: Actor,
  input: { kg: number; measuredAt?: IsoDateTime; note?: string },
): Promise<WeightPoint>
{
  if (!Number.isFinite(input.kg) || input.kg <= 0) {
    throw invalid("kg must be a positive number");
  }
  const measuredAt = input.measuredAt ? new Date(input.measuredAt) : new Date();
  const localDate = localDateFor(actor, measuredAt);

  await db.weightLog.create({
    data: {
      userId: actor.userId,
      measuredAt,
      localDate: toDateColumn(localDate),
      kg: input.kg,
      note: input.note ?? null,
    },
  });

  const history = await db.weightLog.findMany({
    where: { userId: actor.userId },
    orderBy: { measuredAt: "asc" },
    select: { localDate: true, kg: true },
  });
  const trend = withTrend(history.map((h) => ({ date: fromDateColumn(h.localDate), kg: h.kg })));
  return trend[trend.length - 1];
}

export async function getWeightRange(
  actor: Actor,
  from: IsoDate,
  to: IsoDate,
): Promise<{ points: WeightPoint[]; changeKg: number | null }>
{
  // Seed the EMA from everything before the window, so the first point in the
  // chart is already a trend rather than a single noisy reading.
  const history = await db.weightLog.findMany({
    where: { userId: actor.userId, localDate: { lte: toDateColumn(to) } },
    orderBy: { measuredAt: "asc" },
    select: { localDate: true, kg: true },
  });
  const all = withTrend(history.map((h) => ({ date: fromDateColumn(h.localDate), kg: h.kg })));
  const points = all.filter((p) => p.date >= from && p.date <= to);
  const changeKg =
    points.length >= 2
      ? Math.round((points[points.length - 1].trendKg - points[0].trendKg) * 100) / 100
      : null;
  return { points, changeKg };
}
