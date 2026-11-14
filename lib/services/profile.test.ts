import { describe, expect, it } from "vitest";
import type { AboutYou, Goal, Pace } from "@/lib/contract";
import { buildOptions, resolvePace } from "./profile";
import { checkTargetFloor } from "./targets";

const year = 2026;
const about: AboutYou = { sex: "FEMALE", birthYear: year - 30, heightCm: 165, weightKg: 65, activity: 1, noAutoTarget: false };

describe("profile options", () => {
  it("matches the worked example", () => {
    const result = buildOptions(about, year);
    expect(result.defaultLosePace).toBe("STEADY");
    for (const [goal, pace, targetKcal] of [["KEEP", null, 2100], ["LOSE", "STEADY", 1550], ["GAIN", "LEAN", 2350]] as const) {
      expect(result.options.find((o) => o.goal === goal && o.pace === pace)?.targetKcal).toBe(targetKcal);
    }
  });
  it("screens conservatively and gives screening priority", () => {
    expect(buildOptions({ ...about, birthYear: year - 19 }, year)).toEqual({ none: "UNDER_19", burnKcal: null, options: [], defaultLosePace: null });
    expect(buildOptions({ ...about, birthYear: year, noAutoTarget: true }, year).none).toBe("UNDER_19");
    expect(buildOptions({ ...about, noAutoTarget: true }, year).none).toBe("NO_AUTO_TARGET");
  });
  it("limits loss by age, BMI and activity", () => {
    const older = buildOptions({ ...about, birthYear: year - 65, weightKg: 90 }, year);
    expect(older.options.filter((o) => o.goal === "LOSE").map((o) => o.pace)).toEqual(["GENTLE"]);
    expect(older.defaultLosePace).toBe("GENTLE");
    expect(buildOptions({ ...about, weightKg: 45 }, year).defaultLosePace).toBeNull();
    expect(buildOptions({ ...about, weightKg: 45 }, year).options.some((o) => o.goal === "LOSE")).toBe(false);
    expect(buildOptions({ ...about, activity: 4 }, year).options.some((o) => o.goal === "LOSE" && o.pace === "FASTER")).toBe(false);
  });
  it("lets a clinician-set target suppress suggestions", () => {
    expect(buildOptions(about, year, true)).toEqual({ none: "NO_AUTO_TARGET", burnKcal: null, options: [], defaultLosePace: null });
  });
  it("refuses a birth year in the future or over 120 years ago, even when screened out", () => {
    for (const birthYear of [year + 1, year - 121]) {
      expect(() => buildOptions({ ...about, birthYear }, year)).toThrow(expect.objectContaining({ code: "INVALID_INPUT" }));
      expect(() => buildOptions({ ...about, birthYear, noAutoTarget: true }, year)).toThrow(expect.objectContaining({ code: "INVALID_INPUT" }));
    }
    expect(buildOptions({ ...about, birthYear: year }, year).none).toBe("UNDER_19");
  });
  it("translates maths range errors", () => {
    expect(() => buildOptions({ ...about, birthYear: 1900 }, year)).toThrow(expect.objectContaining({ code: "INVALID_INPUT" }));
  });
});

describe("pace resolution", () => {
  const options = buildOptions(about, year);
  it.each<[Goal, Pace]>([["LOSE", "LEAN"], ["GAIN", "STEADY"], ["GAIN", "GENTLE"], ["KEEP", "FASTER"], ["TRACK", "LEAN"]])("rejects %s with %s", (goal, pace) => {
    expect(() => resolvePace(goal, pace, options)).toThrow();
  });
  it("resolves null paces", () => {
    expect(resolvePace("LOSE", null, options)).toBe("STEADY");
    expect(resolvePace("GAIN", null, options)).toBe("LEAN");
    expect(resolvePace("KEEP", null, options)).toBeNull();
    expect(resolvePace("TRACK", null, options)).toBeNull();
  });
  it("rejects unavailable loss paces and bodies", () => {
    expect(() => resolvePace("LOSE", "FASTER", buildOptions({ ...about, activity: 4 }, year))).toThrow();
    expect(() => resolvePace("LOSE", null, buildOptions({ ...about, weightKg: 45 }, year))).toThrow("Losing weight isn't suggested");
    expect(resolvePace("LOSE", null, buildOptions({ ...about, noAutoTarget: true }, year))).toBeNull();
  });
});

describe("manual target floor", () => {
  it("checks the sex-specific floor and clinician override", () => {
    expect(() => checkTargetFloor(1199, "FEMALE")).toThrow("That's below the safe minimum of 1,200 kcal. Did a doctor or dietitian set it?");
    expect(() => checkTargetFloor(1200, "FEMALE")).not.toThrow();
    expect(() => checkTargetFloor(1349, null)).toThrow();
    expect(() => checkTargetFloor(1350, null)).not.toThrow();
    expect(() => checkTargetFloor(1199, "FEMALE", true)).not.toThrow();
  });
});
