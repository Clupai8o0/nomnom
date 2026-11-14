import { describe, expect, it } from "vitest";
import { allowedPaces, estimateBurn, FLOOR_KCAL, recommendTarget } from "./recommend";
import type { Profile } from "./recommend";

const base: Profile = {
  sex: "FEMALE", age: 30, heightCm: 165, weightKg: 65, activity: 1, goal: "LOSE",
};

describe("worked examples", () => {
  it.each<[Profile, number, number, number]>([
    [{ ...base, sex: "MALE", heightCm: 178, weightKg: 80, goal: "KEEP" }, 2713, 2700, 95],
    [base, 2080, 1550, 90],
    [{ ...base, sex: "MALE", age: 45, heightCm: 175, weightKg: 95, activity: 2, pace: "FASTER" }, 2966, 2150, 105],
    [{ ...base, age: 62, heightCm: 150, weightKg: 62 }, 1734, 1200, 80],
    [{ ...base, age: 70, heightCm: 155, weightKg: 75, pace: "GENTLE" }, 1859, 1600, 85],
    [{ ...base, sex: "MALE", age: 22, heightCm: 183, weightKg: 68, activity: 3, goal: "GAIN" }, 3042, 3300, 110],
    [{ ...base, sex: "AVERAGE", age: 35, heightCm: 170, weightKg: 72, goal: "KEEP" }, 2325, 2300, 85],
    [{ ...base, age: 50, heightCm: 160, weightKg: 110 }, 2438, 1900, 90],
  ])("matches %j", (profile, burn, target, protein) => {
    expect(Math.round(estimateBurn(profile))).toBe(burn);
    expect(recommendTarget(profile)).toMatchObject({
      kind: "TARGET", targetKcal: target, proteinG: protein,
    });
  });

  it("converts the first target to kJ", () => {
    expect(recommendTarget({ ...base, sex: "MALE", heightCm: 178, weightKg: 80, goal: "KEEP" }))
      .toMatchObject({ targetKj: 11300, paceKgPerWeek: null });
  });
});

describe("estimateBurn", () => {
  it.each([
    [1, 2713.17, 2329.56], [2, 2929.17, 2511.47],
    [3, 3113.28, 2651.27], [4, 3464.60, 2920.79],
  ] as const)("uses both equations at activity %i without rounding", (activity, male, female) => {
    const profile = { ...base, heightCm: 178, weightKg: 80, activity };
    expect(estimateBurn({ ...profile, sex: "MALE" })).toBeCloseTo(male, 8);
    expect(estimateBurn(profile)).toBeCloseTo(female, 8);
    expect(estimateBurn({ ...profile, sex: "AVERAGE" })).toBeCloseTo((male + female) / 2, 8);
  });
});

describe("safety and paces", () => {
  it("returns NONE reasons in priority order", () => {
    expect(recommendTarget({ ...base, noAutoTarget: true, goal: "TRACK", age: 18 }))
      .toEqual({ kind: "NONE", reason: "UNDER_19" });
    expect(recommendTarget({ ...base, goal: "TRACK", age: 18 }))
      .toEqual({ kind: "NONE", reason: "UNDER_19" });
    expect(recommendTarget({ ...base, noAutoTarget: true, goal: "TRACK" }))
      .toEqual({ kind: "NONE", reason: "NO_AUTO_TARGET" });
    expect(recommendTarget({ ...base, goal: "TRACK" })).toEqual({ kind: "NONE", reason: "JUST_TRACK" });
    expect(recommendTarget({ ...base, age: 18 })).toEqual({ kind: "NONE", reason: "UNDER_19" });
  });

  it("disallows loss below BMI 18.5", () => {
    const profile = { ...base, heightCm: 200, weightKg: 73 };
    expect(allowedPaces(profile)).toEqual({ canLose: false, lose: [], gain: ["LEAN", "FASTER"] });
    expect(() => recommendTarget(profile)).toThrow(RangeError);
    expect(allowedPaces({ ...profile, weightKg: 74 }).canLose).toBe(true);
  });

  it("allows only gentle loss at 65+, starting at BMI 30", () => {
    const profile = { ...base, age: 65, heightCm: 150, weightKg: 67.5 };
    expect(allowedPaces(profile).lose).toEqual(["GENTLE"]);
    expect(allowedPaces({ ...profile, weightKg: 67 }).canLose).toBe(false);
    expect(() => recommendTarget({ ...profile, weightKg: 67 })).toThrow(RangeError);
    expect(() => recommendTarget({ ...profile, pace: "STEADY" })).toThrow(RangeError);
    expect(recommendTarget(profile)).toEqual(recommendTarget({ ...profile, pace: "GENTLE" }));
  });

  it("removes faster loss at activity 4", () => {
    expect(allowedPaces(base).lose).toEqual(["GENTLE", "STEADY", "FASTER"]);
    expect(allowedPaces({ ...base, activity: 4 }).lose).toEqual(["GENTLE", "STEADY"]);
    expect(() => recommendTarget({ ...base, activity: 4, pace: "FASTER" })).toThrow(RangeError);
    expect(() => recommendTarget({ ...base, pace: "LEAN" })).toThrow(RangeError);
    expect(() => recommendTarget({ ...base, goal: "GAIN", pace: "STEADY" })).toThrow(RangeError);
  });

  it("applies the floor after rounding up", () => {
    expect(FLOOR_KCAL).toEqual({ FEMALE: 1200, MALE: 1500, AVERAGE: 1350 });
    expect(recommendTarget({ ...base, age: 62, heightCm: 150, weightKg: 62 }))
      .toMatchObject({ targetKcal: 1200, floorApplied: true, capApplied: false, paceKgPerWeek: 0.49 });
  });

  it("caps the deficit at 11 kcal per kg and reports the rounded pace", () => {
    expect(recommendTarget({ ...base, weightKg: 52, pace: "FASTER" }))
      .toMatchObject({ targetKcal: 1400, capApplied: true, floorApplied: false, paceKgPerWeek: 0.48 });
    expect(recommendTarget(base)).toMatchObject({ capApplied: false, floorApplied: false });
  });

  it("offers no loss when burn is at or under the floor", () => {
    const small: Profile = { ...base, sex: "MALE", age: 64, heightCm: 120, weightKg: 36 };
    expect(estimateBurn(small)).toBeLessThan(FLOOR_KCAL.MALE);
    expect(allowedPaces(small)).toMatchObject({ canLose: false, lose: [] });
    expect(() => recommendTarget(small)).toThrow(RangeError);
    expect(recommendTarget({ ...small, goal: "KEEP" })).toMatchObject({ targetKcal: 1350 });
  });

  it("supports both gain paces without reporting a loss pace", () => {
    expect(recommendTarget({ ...base, goal: "GAIN" }))
      .toMatchObject({ targetKcal: 2350, paceKgPerWeek: null, proteinG: 105 });
    expect(recommendTarget({ ...base, goal: "GAIN", pace: "FASTER" }))
      .toMatchObject({ targetKcal: 2600, paceKgPerWeek: null });
  });
});

describe("input ranges", () => {
  for (const [field, values] of Object.entries({
    age: [-1, 121, NaN, Infinity, -Infinity],
    heightCm: [99, 251, NaN, Infinity, -Infinity],
    weightKg: [24, 351, NaN, Infinity, -Infinity],
    activity: [0, 5, 1.5, NaN, Infinity],
  })) {
    it.each(values)(`rejects ${field} = %s`, (value) => {
      const profile = { ...base, [field]: value };
      expect(() => estimateBurn(profile)).toThrow(RangeError);
      expect(() => allowedPaces(profile)).toThrow(RangeError);
      expect(() => recommendTarget(profile)).toThrow(RangeError);
    });
  }

  it.each([19, 120])("accepts age boundary %i", (age) => {
    expect(() => estimateBurn({ ...base, age })).not.toThrow();
  });

  it.each([0, 18])("keeps the adult equations away from age %i", (age) => {
    expect(() => estimateBurn({ ...base, age })).toThrow(RangeError);
    expect(allowedPaces({ ...base, age })).toMatchObject({ canLose: false, lose: [] });
    expect(recommendTarget({ ...base, age })).toEqual({ kind: "NONE", reason: "UNDER_19" });
  });

  it.each([100, 250])("accepts height boundary %i", (heightCm) => {
    expect(() => estimateBurn({ ...base, heightCm })).not.toThrow();
  });

  it.each([25, 350])("accepts weight boundary %i", (weightKg) => {
    expect(() => estimateBurn({ ...base, weightKg })).not.toThrow();
  });
});
