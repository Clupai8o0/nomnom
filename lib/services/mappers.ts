/** Row -> service shape. Kept apart so foods and history can both use it. */

import type { Prisma } from "@/lib/generated/prisma/client";
import { sumNutrients } from "./units";
import type { EntryDetail, EntryItemDetail, FoodCandidate, Nutrients } from "./types";

export type FoodRow = Prisma.FoodModel & { portions?: Prisma.FoodPortionModel[] };

function extraOf(value: Prisma.JsonValue | null | undefined): Record<string, number> | undefined
{
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  const out: Record<string, number> = {};
  for (const [key, v] of Object.entries(value)) {
    if (typeof v === "number") {
      out[key] = v;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function per100gOf(food: FoodRow): Nutrients
{
  const extra = extraOf(food.nutrients);
  return {
    energyKcal: food.energyKcal,
    protein: food.protein,
    carbs: food.carbs,
    fat: food.fat,
    fiber: food.fiber,
    ...(extra ? { extra } : {}),
  };
}

export function toCandidate(
  food: FoodRow,
  opts: { score?: number; yourTypicalGrams?: number | null } = {},
): FoodCandidate
{
  return {
    foodId: food.id,
    name: food.name,
    brand: food.brand,
    isWholeFood: food.isWholeFood,
    per100g: per100gOf(food),
    servingGrams: food.servingGrams,
    densityGPerMl: food.densityGPerMl,
    portions: (food.portions ?? [])
      .slice()
      .sort((a, b) => Number(b.isDefault) - Number(a.isDefault))
      .map((p) => ({ label: p.label, grams: p.grams })),
    yourTypicalGrams: opts.yourTypicalGrams ?? null,
    score: opts.score ?? 0,
  };
}

// ─── ledger rows ────────────────────────────────────────────────────────────

export type EntryItemRow = Prisma.EntryItemModel & { food?: Prisma.FoodModel | null };
export type EntryRow = Prisma.EntryModel & { items: EntryItemRow[] };

export function nutrientsOfItem(item: EntryItemRow): Nutrients
{
  const extra = extraOf(item.nutrients);
  return {
    energyKcal: item.energyKcal,
    protein: item.protein,
    carbs: item.carbs,
    fat: item.fat,
    fiber: item.fiber,
    ...(extra ? { extra } : {}),
  };
}

export function toEntryDetail(entry: EntryRow): EntryDetail
{
  const items: EntryItemDetail[] = entry.items
    .slice()
    .sort((a, b) => a.position - b.position)
    .map((item) => ({
      id: item.id,
      foodId: item.foodId,
      name: item.food?.name ?? item.freeText ?? "unknown",
      quantityInput: item.quantityInput,
      unitInput: item.unitInput,
      grams: item.grams,
      conversionSource: item.conversionSource,
      needsResolution: item.needsResolution,
      source: item.source,
      confidence: item.confidence,
      nutrients: nutrientsOfItem(item),
    }));

  return {
    id: entry.id,
    occurredAt: entry.occurredAt.toISOString(),
    localDate: entry.localDate.toISOString().slice(0, 10),
    mealType: entry.mealType,
    rawInput: entry.rawInput,
    photoNote: entry.photoNote,
    source: entry.source,
    confidence: entry.confidence,
    totals: sumNutrients(items.map((i) => i.nutrients)),
    items,
  };
}
