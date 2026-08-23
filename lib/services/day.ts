/**
 * The dashboard's whole data model: a day is a total and a rolling average.
 * No breakfast/lunch/dinner grid — a grid with an empty slot every day reads
 * as failure when it is just how you eat.
 */

import { db } from "@/lib/db";
import { addDays, assertIsoDate, eachDay, fromDateColumn, toDateColumn } from "./time";
import { toEntryDetail, type EntryRow } from "./mappers";
import { emptyNutrients, sumNutrients } from "./units";
import { getMomentum } from "./momentum";
import { getTargets } from "./targets";
import type { Actor, DaySummary, IsoDate, Nutrients, RangeSummary } from "./types";

/** Mean kcal over the logged days in the 7-day window ending on `date`. */
async function rolling7(actor: Actor, date: IsoDate): Promise<number | null>
{
  const rows = await db.$queryRaw<Array<{ kcal: number }>>`
    SELECT sum(ei."energyKcal") AS kcal
    FROM entry e
    JOIN entry_item ei ON ei."entryId" = e.id
    WHERE e."userId" = ${actor.userId}
      AND e."deletedAt" IS NULL
      AND e."localDate" > ${toDateColumn(addDays(date, -7))}
      AND e."localDate" <= ${toDateColumn(date)}
    GROUP BY e."localDate"
  `;
  if (rows.length === 0) {
    return null;
  }
  const total = rows.reduce((acc, r) => acc + Number(r.kcal), 0);
  return Math.round(total / rows.length);
}

function remainingOf(totals: Nutrients, target: { energyKcal: number; protein: number | null; carbs: number | null; fat: number | null } | null): Nutrients | null
{
  if (!target) {
    return null;
  }
  return {
    energyKcal: Math.round(target.energyKcal - totals.energyKcal),
    protein: target.protein === null ? 0 : Math.round(target.protein - totals.protein),
    carbs: target.carbs === null ? 0 : Math.round(target.carbs - totals.carbs),
    fat: target.fat === null ? 0 : Math.round(target.fat - totals.fat),
    fiber: null,
  };
}

export async function getDay(actor: Actor, date: IsoDate): Promise<DaySummary>
{
  assertIsoDate(date);
  const [rows, target, rolling, momentum] = await Promise.all([
    db.entry.findMany({
      where: { userId: actor.userId, localDate: toDateColumn(date), deletedAt: null },
      orderBy: { occurredAt: "asc" },
      include: { items: { include: { food: true } } },
    }),
    getTargets(actor, date),
    rolling7(actor, date),
    getMomentum(actor, { asOf: date }),
  ]);

  const entries = (rows as EntryRow[]).map(toEntryDetail);
  const totals = entries.length > 0 ? sumNutrients(entries.map((e) => e.totals)) : emptyNutrients();

  return {
    date,
    totals,
    target,
    remaining: remainingOf(totals, target),
    rolling7Kcal: rolling,
    entries,
    // Same definition as the review queue in ./entries.ts.
    needsALookCount: entries.reduce(
      (acc, e) => acc + e.items.filter((i) => i.needsResolution).length,
      0,
    ),
    momentum,
  };
}

export async function getRange(actor: Actor, from: IsoDate, to: IsoDate): Promise<RangeSummary>
{
  assertIsoDate(from);
  assertIsoDate(to);

  // Reach back an extra week so the first day's rolling average is real.
  const rows = await db.$queryRaw<
    Array<{
      day: Date;
      kcal: number;
      protein: number;
      carbs: number;
      fat: number;
      fiber: number | null;
      entries: bigint;
    }>
  >`
    SELECT e."localDate"                       AS day,
           sum(ei."energyKcal")                AS kcal,
           sum(ei.protein)                     AS protein,
           sum(ei.carbs)                       AS carbs,
           sum(ei.fat)                         AS fat,
           sum(ei.fiber)                       AS fiber,
           count(DISTINCT e.id)                AS entries
    FROM entry e
    JOIN entry_item ei ON ei."entryId" = e.id
    WHERE e."userId" = ${actor.userId}
      AND e."deletedAt" IS NULL
      AND e."localDate" >= ${toDateColumn(addDays(from, -7))}
      AND e."localDate" <= ${toDateColumn(to)}
    GROUP BY e."localDate"
    ORDER BY day ASC
  `;

  const byDate = new Map(
    rows.map((r) => [
      fromDateColumn(r.day),
      {
        totals: {
          energyKcal: Number(r.kcal),
          protein: Number(r.protein),
          carbs: Number(r.carbs),
          fat: Number(r.fat),
          fiber: r.fiber === null ? null : Number(r.fiber),
        } satisfies Nutrients,
        entryCount: Number(r.entries),
      },
    ]),
  );

  const targets = await db.target.findMany({
    where: { userId: actor.userId, effectiveFrom: { lte: toDateColumn(to) } },
    orderBy: { effectiveFrom: "asc" },
  });
  const targetOn = (date: IsoDate): number | null => {
    let current: number | null = null;
    for (const t of targets) {
      if (fromDateColumn(t.effectiveFrom) <= date) {
        current = t.energyKcal;
      }
    }
    return current;
  };

  const logged = [...byDate.keys()].sort();

  // Every date in the range, blank days included. A chart that quietly drops the
  // days you missed draws a straighter line than you actually walked.
  const days: RangeSummary["days"] = eachDay(from, to).map((date) => {
    const window = logged.filter((d) => d <= date && d > addDays(date, -7));
    const entry = byDate.get(date);
    return {
      date,
      totals: entry?.totals ?? emptyNutrients(),
      rolling7Kcal: window.length > 0
        ? Math.round(window.reduce((acc, d) => acc + byDate.get(d)!.totals.energyKcal, 0) / window.length)
        : null,
      targetKcal: targetOn(date),
      entryCount: entry?.entryCount ?? 0,
    };
  });

  // Averaged over the days you logged, not the days on the calendar — folding in
  // zeros for blank days would report an intake nobody had.
  const eaten = days.filter((d) => d.entryCount > 0);
  const mean = (pick: (d: RangeSummary["days"][number]) => number) =>
    Math.round(eaten.reduce((a, d) => a + pick(d), 0) / eaten.length);

  const averages = eaten.length > 0
    ? {
        energyKcal: mean((d) => d.totals.energyKcal),
        protein: mean((d) => d.totals.protein),
        carbs: mean((d) => d.totals.carbs),
        fat: mean((d) => d.totals.fat),
        fiber: mean((d) => d.totals.fiber ?? 0),
      }
    : emptyNutrients();

  return { from, to, days, averages };
}
