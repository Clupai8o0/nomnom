/**
 * A starting estimate using the 2023 National Academies equations, which predict
 * total daily burn from measured energy expenditure; individual needs can differ.
 */
export type Sex = "FEMALE" | "MALE" | "AVERAGE";
export type ActivityLevel = 1 | 2 | 3 | 4;
export type Goal = "LOSE" | "KEEP" | "GAIN" | "TRACK";
export type LosePace = "GENTLE" | "STEADY" | "FASTER";
export type GainPace = "LEAN" | "FASTER";

export interface Profile {
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  activity: ActivityLevel;
  goal: Goal;
  pace?: LosePace | GainPace;
  noAutoTarget?: boolean;
}

export type Recommendation =
  | {
    kind: "TARGET";
    burnKcal: number;
    targetKcal: number;
    targetKj: number;
    paceKgPerWeek: number | null;
    proteinG: number;
    floorApplied: boolean;
    capApplied: boolean;
  }
  | { kind: "NONE"; reason: "NO_AUTO_TARGET" | "UNDER_19" | "JUST_TRACK" };

export const FLOOR_KCAL: Record<Sex, number> = { FEMALE: 1200, MALE: 1500, AVERAGE: 1350 };

type Body = Pick<Profile, "sex" | "age" | "heightCm" | "weightKg" | "activity">;

const equations = {
  MALE: [
    [753.07, -10.83, 6.50, 14.10],
    [581.47, -10.83, 8.30, 14.94],
    [1004.82, -10.83, 6.52, 15.91],
    [-517.88, -10.83, 15.61, 19.11],
  ],
  FEMALE: [
    [584.90, -7.01, 5.72, 11.71],
    [575.77, -7.01, 6.60, 12.14],
    [710.25, -7.01, 6.54, 12.34],
    [511.83, -7.01, 9.07, 12.56],
  ],
} as const;

function validate(p: Body): void
{
  for (const [name, value, min, max] of [
    ["age", p.age, 0, 120],
    ["heightCm", p.heightCm, 100, 250],
    ["weightKg", p.weightKg, 25, 350],
  ] as const) {
    if (!Number.isFinite(value) || value < min || value > max) {
      throw new RangeError(`${name} must be finite and between ${min} and ${max}`);
    }
  }
  if (!Number.isInteger(p.activity) || p.activity < 1 || p.activity > 4) {
    throw new RangeError("activity must be an integer between 1 and 4");
  }
  if (p.sex !== "FEMALE" && p.sex !== "MALE" && p.sex !== "AVERAGE") {
    throw new RangeError("Unknown sex");
  }
}

export function estimateBurn(p: Body): number
{
  validate(p);
  if (p.age < 19) {
    throw new RangeError("The adult equations start at age 19");
  }
  function calculate(sex: "MALE" | "FEMALE"): number
  {
    const [constant, age, height, weight] = equations[sex][p.activity - 1];
    return constant + age * p.age + height * p.heightCm + weight * p.weightKg;
  }
  return p.sex === "AVERAGE" ? (calculate("MALE") + calculate("FEMALE")) / 2 : calculate(p.sex);
}

export function allowedPaces(p: Profile): { lose: LosePace[]; gain: GainPace[]; canLose: boolean }
{
  validate(p);
  const bmi = p.weightKg / (p.heightCm / 100) ** 2;
  // No loss for teens, underweight, older adults below obesity, or a body that
  // already burns no more than the floor (any loss target would undercut it).
  const canLose = p.age >= 19 && bmi >= 18.5 && (p.age < 65 || bmi >= 30)
    && estimateBurn(p) > FLOOR_KCAL[p.sex];
  const lose: LosePace[] = !canLose ? [] : p.age >= 65 ? ["GENTLE"]
    : p.activity === 4 ? ["GENTLE", "STEADY"] : ["GENTLE", "STEADY", "FASTER"];
  return { lose, gain: ["LEAN", "FASTER"], canLose };
}

export function recommendTarget(p: Profile): Recommendation
{
  // Under 19 outranks screening and just-track: a teen sees the teen message.
  // A nonsense age is still an error, not a teen.
  if (!Number.isFinite(p.age) || p.age < 0 || p.age > 120) {
    throw new RangeError("age must be finite and between 0 and 120");
  }
  if (p.age < 19) {
    return { kind: "NONE", reason: "UNDER_19" };
  }
  if (p.noAutoTarget) {
    return { kind: "NONE", reason: "NO_AUTO_TARGET" };
  }
  if (p.goal === "TRACK") {
    return { kind: "NONE", reason: "JUST_TRACK" };
  }
  validate(p);

  const burnKcal = estimateBurn(p);
  let targetKcal: number;
  let floorApplied = false;
  let capApplied = false;
  let paceKgPerWeek: number | null = null;
  let factor: number;

  if (p.goal === "LOSE") {
    const pace = p.pace ?? (p.age >= 65 ? "GENTLE" : "STEADY");
    const allowed = allowedPaces(p);
    if (!allowed.canLose || !allowed.lose.some((option) => option === pace)) {
      throw new RangeError("Loss pace is not allowed for this profile");
    }
    const requested = { GENTLE: 0.25, STEADY: 0.5, FASTER: 0.75 }[pace as LosePace] * 1100;
    const cap = 11 * p.weightKg;
    capApplied = cap < requested;
    const rounded = Math.ceil((burnKcal - Math.min(requested, cap)) / 50) * 50;
    // Belt and braces: a loss target never goes above what keeps weight steady.
    targetKcal = Math.min(Math.max(rounded, FLOOR_KCAL[p.sex]), Math.floor(burnKcal / 50) * 50);
    // Include a floor reached by rounding up from below it (the worked example).
    floorApplied = burnKcal - Math.min(requested, cap) < FLOOR_KCAL[p.sex];
    paceKgPerWeek = Math.max(0, Math.round((burnKcal - targetKcal) * 7 / 7700 * 100) / 100);
    factor = 1.4;
  } else if (p.goal === "GAIN") {
    const pace = p.pace ?? "LEAN";
    if (!allowedPaces(p).gain.some((option) => option === pace)) {
      throw new RangeError("Unknown gain pace");
    }
    targetKcal = Math.round((burnKcal + (pace === "LEAN" ? 250 : 500)) / 50) * 50;
    factor = 1.6;
  } else if (p.goal === "KEEP") {
    targetKcal = Math.round(burnKcal / 50) * 50;
    factor = 1.2;
  } else {
    throw new RangeError("Unknown goal");
  }

  if (p.age >= 65) {
    factor = Math.max(factor, 1.2);
  }
  const referenceWeight = Math.min(p.weightKg, 25 * (p.heightCm / 100) ** 2);
  return {
    kind: "TARGET",
    burnKcal,
    targetKcal,
    targetKj: Math.round(targetKcal * 4.184 / 100) * 100,
    paceKgPerWeek,
    proteinG: Math.round(factor * referenceWeight / 5) * 5,
    floorApplied,
    capApplied,
  };
}
