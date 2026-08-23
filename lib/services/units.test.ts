import { describe, expect, it } from "vitest";
import { Confidence, ConversionSource, ItemSource, Unit } from "@/lib/generated/prisma/enums";
import { computeNutrients, deriveConfidence, resolveGrams } from "./units";
import type { FoodCandidate, Nutrients } from "./types";

const per100g: Nutrients = { energyKcal: 165, protein: 31, carbs: 0, fat: 3.6, fiber: 0 };

function food(overrides: Partial<FoodCandidate> = {}): FoodCandidate
{
  return {
    foodId: "f1",
    name: "Chicken, breast, raw",
    brand: null,
    isWholeFood: true,
    per100g,
    servingGrams: null,
    densityGPerMl: null,
    portions: [],
    yourTypicalGrams: null,
    score: 1,
    ...overrides,
  };
}

describe("resolveGrams", () => {
  it("takes grams straight through", () => {
    expect(resolveGrams({ food: food(), quantity: 180, unit: Unit.G }))
      .toEqual({ grams: 180, via: ConversionSource.DIRECT_G });
  });

  it("converts ounces without needing the food", () => {
    const out = resolveGrams({ food: null, quantity: 3, unit: Unit.OZ });
    expect(out.grams).toBeCloseTo(85.05, 2);
  });

  it("prefers density for volume", () => {
    const out = resolveGrams({ food: food({ densityGPerMl: 1.03 }), quantity: 1, unit: Unit.CUP });
    expect(out.via).toBe(ConversionSource.DENSITY);
    expect(out.grams).toBeCloseTo(243.7, 1);
  });

  it("falls back to water density, and says so", () => {
    const out = resolveGrams({ food: food(), quantity: 250, unit: Unit.ML });
    expect(out).toEqual({ grams: 250, via: ConversionSource.FALLBACK });
  });

  it("uses a labelled portion for a piece", () => {
    const out = resolveGrams({
      food: food({ portions: [{ label: "1 medium", grams: 118 }] }),
      quantity: 2,
      unit: Unit.PIECE,
    });
    expect(out).toEqual({ grams: 236, via: ConversionSource.PORTION });
  });

  it("treats an unrecognised countable label as a piece", () => {
    const out = resolveGrams({
      food: food({ portions: [{ label: "3 oz", grams: 85 }, { label: "1 steak", grams: 461 }] }),
      quantity: 1,
      unit: Unit.PIECE,
    });
    expect(out).toEqual({ grams: 461, via: ConversionSource.PORTION });
  });

  it("uses your own median before giving up", () => {
    const out = resolveGrams({ food: food(), quantity: 1, unit: Unit.SERVING, personalMedianGrams: 190 });
    expect(out).toEqual({ grams: 190, via: ConversionSource.PERSONAL_MEDIAN });
  });

  it("fails loudly rather than guessing", () => {
    const out = resolveGrams({ food: food(), quantity: 1, unit: Unit.SERVING });
    expect(out.grams).toBeNull();
    expect(out.via).toBe("UNRESOLVED");
  });
});

describe("computeNutrients", () => {
  it("scales per-100 g values", () => {
    expect(computeNutrients(per100g, 180)).toEqual({
      energyKcal: 297,
      protein: 55.8,
      carbs: 0,
      fat: 6.48,
      fiber: 0,
    });
  });
});

describe("deriveConfidence", () => {
  it("trusts a barcode weighed in grams exactly", () => {
    expect(deriveConfidence({ source: ItemSource.BARCODE, via: ConversionSource.DIRECT_G }))
      .toBe(Confidence.EXACT);
  });

  it("does not let a hint raise confidence", () => {
    expect(deriveConfidence({
      source: ItemSource.VISION,
      via: ConversionSource.FALLBACK,
      hint: Confidence.EXACT,
    })).toBe(Confidence.LOW);
  });

  it("lets a hint lower it", () => {
    expect(deriveConfidence({
      source: ItemSource.SEARCH,
      via: ConversionSource.DIRECT_G,
      hint: Confidence.LOW,
    })).toBe(Confidence.LOW);
  });

  it("charges nothing for your own median", () => {
    expect(deriveConfidence({ source: ItemSource.USUAL, via: ConversionSource.PERSONAL_MEDIAN }))
      .toBe(Confidence.HIGH);
  });
});
