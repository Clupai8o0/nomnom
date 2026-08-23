/**
 * Targets are effective-dated. Yesterday is judged against the target that was
 * live yesterday, not the one you set this morning.
 */

import { db } from "@/lib/db";
import { fromDateColumn, todayFor, toDateColumn } from "./time";
import { invalid } from "./errors";
import type { Actor, IsoDate, TargetSnapshot } from "./types";

function toSnapshot(row: {
  effectiveFrom: Date;
  energyKcal: number;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
}): TargetSnapshot
{
  return {
    effectiveFrom: fromDateColumn(row.effectiveFrom),
    energyKcal: row.energyKcal,
    protein: row.protein,
    carbs: row.carbs,
    fat: row.fat,
  };
}

export async function getTargets(actor: Actor, on?: IsoDate): Promise<TargetSnapshot | null>
{
  const date = on ?? todayFor(actor);
  const row = await db.target.findFirst({
    where: { userId: actor.userId, effectiveFrom: { lte: toDateColumn(date) } },
    orderBy: { effectiveFrom: "desc" },
  });
  return row ? toSnapshot(row) : null;
}

export async function setTargets(
  actor: Actor,
  input: {
    energyKcal: number;
    protein?: number;
    carbs?: number;
    fat?: number;
    effectiveFrom?: IsoDate;
  },
): Promise<TargetSnapshot>
{
  if (!Number.isFinite(input.energyKcal) || input.energyKcal <= 0) {
    throw invalid("energyKcal must be a positive number");
  }
  const effectiveFrom = toDateColumn(input.effectiveFrom ?? todayFor(actor));
  const values = {
    energyKcal: Math.round(input.energyKcal),
    protein: input.protein === undefined ? null : Math.round(input.protein),
    carbs: input.carbs === undefined ? null : Math.round(input.carbs),
    fat: input.fat === undefined ? null : Math.round(input.fat),
  };
  const row = await db.target.upsert({
    where: { userId_effectiveFrom: { userId: actor.userId, effectiveFrom } },
    create: { userId: actor.userId, effectiveFrom, ...values },
    update: values,
  });
  return toSnapshot(row);
}
