/**
 * The only place grams are ever derived, and the only place nutrients are ever
 * multiplied. Everything downstream reads EntryItem.grams and believes it.
 *
 * Chain: DIRECT_G -> DENSITY -> PORTION -> SERVING -> PERSONAL_MEDIAN -> fail.
 * Failing is a real outcome: an unresolvable portion is stored with grams = null
 * and needsResolution = true, never with a number someone made up.
 */

import { Confidence, ConversionSource, ItemSource, Unit } from "@/lib/generated/prisma/enums";
import type { FoodCandidate, GramResolution, Nutrients } from "./types";

const OZ_TO_G = 28.349523125;

/** Volume units in millilitres. */
const ML_PER: Partial<Record<Unit, number>> = {
  ML: 1,
  CUP: 236.588,
  TBSP: 14.7868,
  TSP: 4.92892,
};

/** Labels USDA uses for a whole item, matched when the unit is PIECE. */
const PIECE_LABEL = /\b(each|piece|whole|medium|item|unit|fruit|egg)\b/i;

/** "1 cup", "3 oz" — a measure, not a countable thing. */
const MEASURE_LABEL = /^[\d./\s]+(cup|tbsp|tablespoon|tsp|teaspoon|fl oz|ml|milliliter|g|gram|oz|ounce|lb|pound|serving)\b/i;

function portionFor(food: FoodCandidate | null, test: RegExp): number | null
{
  if (!food) {
    return null;
  }
  const hit = food.portions.find((p) => test.test(p.label));
  return hit ? hit.grams : null;
}

export function resolveGrams(input: {
  food: FoodCandidate | null;
  quantity: number;
  unit: Unit;
  personalMedianGrams?: number | null;
}): GramResolution
{
  const { food, quantity, unit } = input;
  const median = input.personalMedianGrams ?? null;

  if (!Number.isFinite(quantity) || quantity <= 0) {
    return { grams: null, via: "UNRESOLVED", reason: "quantity must be a positive number" };
  }

  if (unit === Unit.G) {
    return { grams: quantity, via: ConversionSource.DIRECT_G };
  }
  if (unit === Unit.OZ) {
    return { grams: quantity * OZ_TO_G, via: ConversionSource.DIRECT_G };
  }

  const ml = ML_PER[unit];
  if (ml !== undefined) {
    const volume = quantity * ml;
    if (food?.densityGPerMl) {
      return { grams: volume * food.densityGPerMl, via: ConversionSource.DENSITY };
    }
    const labelled = portionFor(food, new RegExp(unit === Unit.ML ? "\\bml\\b" : `\\b${unit}\\b`, "i"));
    if (labelled !== null) {
      return { grams: quantity * labelled, via: ConversionSource.PORTION };
    }
    // Water's density, applied to something that is not water. Cheap and wrong
    // by a few percent — flagged as FALLBACK so confidence drops a step.
    return { grams: volume, via: ConversionSource.FALLBACK };
  }

  if (unit === Unit.SERVING) {
    if (food?.servingGrams) {
      return { grams: quantity * food.servingGrams, via: ConversionSource.SERVING };
    }
    const preset = food?.portions[0]?.grams ?? null;
    if (preset !== null) {
      return { grams: quantity * preset, via: ConversionSource.PORTION };
    }
    if (median !== null) {
      return { grams: quantity * median, via: ConversionSource.PERSONAL_MEDIAN };
    }
    return { grams: null, via: "UNRESOLVED", reason: "no serving weight for this food" };
  }

  if (unit === Unit.PIECE) {
    // "1 medium", then anything countable ("1 steak", "1 pepper"), then habit.
    const piece =
      portionFor(food, PIECE_LABEL) ??
      food?.portions.find((p) => !MEASURE_LABEL.test(p.label))?.grams ??
      null;
    if (piece !== null) {
      return { grams: quantity * piece, via: ConversionSource.PORTION };
    }
    if (median !== null) {
      return { grams: quantity * median, via: ConversionSource.PERSONAL_MEDIAN };
    }
    if (food?.servingGrams) {
      return { grams: quantity * food.servingGrams, via: ConversionSource.SERVING };
    }
    return { grams: null, via: "UNRESOLVED", reason: "no weight for one piece of this food" };
  }

  return { grams: null, via: "UNRESOLVED", reason: `unsupported unit ${unit}` };
}

function round(value: number, dp = 2): number
{
  const f = 10 ** dp;
  return Math.round(value * f) / f;
}

export function computeNutrients(per100g: Nutrients, grams: number): Nutrients
{
  const k = grams / 100;
  const extra = per100g.extra
    ? Object.fromEntries(Object.entries(per100g.extra).map(([key, v]) => [key, round(v * k)]))
    : undefined;
  return {
    energyKcal: round(per100g.energyKcal * k, 1),
    protein: round(per100g.protein * k),
    carbs: round(per100g.carbs * k),
    fat: round(per100g.fat * k),
    fiber: per100g.fiber === null ? null : round(per100g.fiber * k),
    ...(extra ? { extra } : {}),
  };
}

export function emptyNutrients(): Nutrients
{
  return { energyKcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
}

export function addNutrients(a: Nutrients, b: Nutrients): Nutrients
{
  return {
    energyKcal: round(a.energyKcal + b.energyKcal, 1),
    protein: round(a.protein + b.protein),
    carbs: round(a.carbs + b.carbs),
    fat: round(a.fat + b.fat),
    fiber: a.fiber === null && b.fiber === null ? null : round((a.fiber ?? 0) + (b.fiber ?? 0)),
  };
}

export function sumNutrients(all: Nutrients[]): Nutrients
{
  return all.reduce(addNutrients, emptyNutrients());
}

// ─── confidence ─────────────────────────────────────────────────────────────
//
// Provenance decides. A vision guess never becomes EXACT because the model
// sounded sure; a barcode never becomes MEDIUM because it sounded unsure.

const RANK: Confidence[] = [Confidence.EXACT, Confidence.HIGH, Confidence.MEDIUM, Confidence.LOW];

const BASE: Record<ItemSource, Confidence> = {
  [ItemSource.BARCODE]: Confidence.EXACT,
  [ItemSource.SEARCH]: Confidence.HIGH,
  [ItemSource.USUAL]: Confidence.HIGH,
  [ItemSource.MANUAL]: Confidence.HIGH,
  [ItemSource.VISION]: Confidence.MEDIUM,
};

/** How many steps down the conversion route costs. */
const PENALTY: Record<ConversionSource | "UNRESOLVED", number> = {
  [ConversionSource.DIRECT_G]: 0,
  [ConversionSource.PERSONAL_MEDIAN]: 0,
  [ConversionSource.SERVING]: 1,
  [ConversionSource.PORTION]: 1,
  [ConversionSource.DENSITY]: 1,
  [ConversionSource.FALLBACK]: 2,
  [ConversionSource.UNRESOLVED]: 3,
};

export function worseOf(a: Confidence, b: Confidence): Confidence
{
  return RANK[Math.max(RANK.indexOf(a), RANK.indexOf(b))];
}

export function deriveConfidence(input: {
  source: ItemSource;
  via: ConversionSource | "UNRESOLVED";
  hint?: Confidence;
}): Confidence
{
  const base = RANK.indexOf(BASE[input.source]);
  const derived = RANK[Math.min(base + PENALTY[input.via], RANK.length - 1)];
  return input.hint ? worseOf(derived, input.hint) : derived;
}
