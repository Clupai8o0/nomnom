/**
 * Your own history, which beats every external source for the two things a
 * photo cannot tell you: what you actually eat, and how much of it.
 */

import { db } from "@/lib/db";
import { addDays, localTimeOf, todayFor, toDateColumn } from "./time";
import { toCandidate, type FoodRow } from "./mappers";
import { sumNutrients } from "./units";
import type { Actor, FoodCandidate, Nutrients, UsualEntry } from "./types";
import { Unit } from "@/lib/generated/prisma/enums";

/** Median grams per food across everything you have logged. */
export async function personalMedians(
  actor: Actor,
  foodIds: string[],
): Promise<Map<string, { medianGrams: number; sampleSize: number }>>
{
  const out = new Map<string, { medianGrams: number; sampleSize: number }>();
  if (foodIds.length === 0) {
    return out;
  }
  const rows = await db.$queryRaw<Array<{ foodId: string; median: number; n: bigint }>>`
    SELECT ei."foodId"                                              AS "foodId",
           percentile_cont(0.5) WITHIN GROUP (ORDER BY ei.grams)    AS median,
           count(*)                                                 AS n
    FROM entry_item ei
    JOIN entry e ON e.id = ei."entryId"
    WHERE e."userId" = ${actor.userId}
      AND e."deletedAt" IS NULL
      AND ei.grams IS NOT NULL
      AND ei."foodId" = ANY(${foodIds}::text[])
    GROUP BY ei."foodId"
  `;
  for (const row of rows) {
    out.set(row.foodId, { medianGrams: row.median, sampleSize: Number(row.n) });
  }
  return out;
}

export async function getPersonalPortion(
  actor: Actor,
  foodId: string,
): Promise<{ medianGrams: number; sampleSize: number } | null>
{
  const medians = await personalMedians(actor, [foodId]);
  return medians.get(foodId) ?? null;
}

export async function getRecentFoods(
  actor: Actor,
  input: { limit?: number } = {},
): Promise<FoodCandidate[]>
{
  const limit = Math.min(input.limit ?? 20, 50);
  const rows = await db.$queryRaw<Array<{ foodId: string }>>`
    SELECT ei."foodId" AS "foodId", max(e."occurredAt") AS last_at
    FROM entry_item ei
    JOIN entry e ON e.id = ei."entryId"
    WHERE e."userId" = ${actor.userId}
      AND e."deletedAt" IS NULL
      AND ei."foodId" IS NOT NULL
    GROUP BY ei."foodId"
    ORDER BY last_at DESC
    LIMIT ${limit}
  `;
  const ids = rows.map((r) => r.foodId);
  if (ids.length === 0) {
    return [];
  }
  const [foods, medians] = await Promise.all([
    db.food.findMany({ where: { id: { in: ids } }, include: { portions: true } }),
    personalMedians(actor, ids),
  ]);
  const byId = new Map(foods.map((f) => [f.id, f as FoodRow]));
  return ids
    .map((id) => byId.get(id))
    .filter((f): f is FoodRow => Boolean(f))
    .map((f) => toCandidate(f, { yourTypicalGrams: medians.get(f.id)?.medianGrams ?? null }));
}

// ─── usuals ─────────────────────────────────────────────────────────────────
//
// A usual is a past *entry*, not a past food. "Chicken thigh, rice, broccoli"
// comes back as one template you can re-log in a single call, which is what
// eating the same twenty meals actually looks like.

type UsualRow = {
  templateId: string;
  times: bigint;
  lastAt: Date;
  latestEntryId: string;
  occurredAts: Date[];
};

function medianTimeOfDay(instants: Date[], timezone: string): string
{
  const minutes = instants
    .map((d) => {
      const [h, m] = localTimeOf(d, timezone).split(":").map(Number);
      // Shift so late-night entries sit next to each other rather than wrapping.
      const raw = h * 60 + m;
      return raw < 4 * 60 ? raw + 24 * 60 : raw;
    })
    .sort((a, b) => a - b);
  const mid = minutes[Math.floor(minutes.length / 2)] % (24 * 60);
  return `${String(Math.floor(mid / 60)).padStart(2, "0")}:${String(mid % 60).padStart(2, "0")}`;
}

export async function getMyUsuals(
  actor: Actor,
  input: { limit?: number; windowDays?: number; atTimeOfDay?: string } = {},
): Promise<UsualEntry[]>
{
  const limit = Math.min(input.limit ?? 10, 25);
  const windowDays = input.windowDays ?? 90;
  const since = toDateColumn(addDays(todayFor(actor), -windowDays));

  const rows = await db.$queryRaw<UsualRow[]>`
    WITH signed AS (
      SELECT e.id,
             e."occurredAt",
             md5(string_agg(
               coalesce(ei."foodId", lower(ei."freeText"), '?'),
               '|' ORDER BY coalesce(ei."foodId", lower(ei."freeText"), '?')
             )) AS template_id
      FROM entry e
      JOIN entry_item ei ON ei."entryId" = e.id
      WHERE e."userId" = ${actor.userId}
        AND e."deletedAt" IS NULL
        AND e."localDate" >= ${since}
      GROUP BY e.id, e."occurredAt"
    )
    SELECT template_id                                              AS "templateId",
           count(*)                                                 AS times,
           max("occurredAt")                                        AS "lastAt",
           (array_agg(id ORDER BY "occurredAt" DESC))[1]            AS "latestEntryId",
           array_agg("occurredAt")                                  AS "occurredAts"
    FROM signed
    GROUP BY template_id
    ORDER BY count(*) DESC, max("occurredAt") DESC
    LIMIT ${limit}
  `;
  if (rows.length === 0) {
    return [];
  }

  const entries = await db.entry.findMany({
    where: { id: { in: rows.map((r) => r.latestEntryId) } },
    include: { items: { orderBy: { position: "asc" }, include: { food: true } } },
  });
  const byId = new Map(entries.map((e) => [e.id, e]));

  const foodIds = [
    ...new Set(entries.flatMap((e) => e.items.map((i) => i.foodId).filter((id): id is string => Boolean(id)))),
  ];
  const medians = await personalMedians(actor, foodIds);

  const usuals: UsualEntry[] = [];
  for (const row of rows) {
    const entry = byId.get(row.latestEntryId);
    if (!entry) {
      continue;
    }
    const items = entry.items.map((item) => {
      const median = item.foodId ? medians.get(item.foodId)?.medianGrams ?? null : null;
      const grams = median ?? item.grams ?? 0;
      return {
        foodId: item.foodId,
        name: item.food?.name ?? item.freeText ?? "unknown",
        grams,
        unitInput: Unit.G,
        quantityInput: grams,
        // scale the snapshot to the median portion so the total is honest
        scale: item.grams && item.grams > 0 ? grams / item.grams : 1,
        snapshot: {
          energyKcal: item.energyKcal,
          protein: item.protein,
          carbs: item.carbs,
          fat: item.fat,
          fiber: item.fiber,
        } satisfies Nutrients,
      };
    });

    usuals.push({
      templateId: row.templateId,
      label: items.map((i) => i.name).slice(0, 3).join(", "),
      timesLogged: Number(row.times),
      lastLoggedAt: row.lastAt.toISOString(),
      typicalTimeOfDay: medianTimeOfDay(row.occurredAts, actor.timezone),
      totals: sumNutrients(
        items.map((i) => ({
          energyKcal: i.snapshot.energyKcal * i.scale,
          protein: i.snapshot.protein * i.scale,
          carbs: i.snapshot.carbs * i.scale,
          fat: i.snapshot.fat * i.scale,
          fiber: i.snapshot.fiber === null ? null : i.snapshot.fiber * i.scale,
        })),
      ),
      items: items.map(({ foodId, name, grams, unitInput, quantityInput }) => ({
        foodId,
        name,
        grams,
        unitInput,
        quantityInput,
      })),
    });
  }

  if (input.atTimeOfDay) {
    const target = Number(input.atTimeOfDay.slice(0, 2)) * 60 + Number(input.atTimeOfDay.slice(3, 5));
    usuals.sort((a, b) => {
      const da = Math.abs(Number(a.typicalTimeOfDay.slice(0, 2)) * 60 + Number(a.typicalTimeOfDay.slice(3, 5)) - target);
      const dbb = Math.abs(Number(b.typicalTimeOfDay.slice(0, 2)) * 60 + Number(b.typicalTimeOfDay.slice(3, 5)) - target);
      return da - dbb;
    });
  }
  return usuals;
}
