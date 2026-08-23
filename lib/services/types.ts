/**
 * nomnom — service layer contracts.
 *
 * The service layer is the product. tRPC and /api/mcp are thin clients:
 * an MCP tool handler validates input and calls one function from here.
 * Nothing below imports anything from either front door.
 *
 * This file is types only. Implementations live beside it, one file per domain,
 * and are re-exported from ./index.
 */

import type {
  Confidence, ConversionSource, EnergyUnit, ItemSource, MealType, Unit,
} from "@/lib/generated/prisma/enums";

// ─── shared ─────────────────────────────────────────────────────────────────

/** Resolved once per request by resolveActor(); every service takes it first. */
export interface Actor {
  userId: string;
  timezone: string;        // IANA, e.g. "Australia/Melbourne"
  dayRolloverHour: number; // 4 => 01:30 belongs to yesterday
  energyUnit: EnergyUnit;
}

export type IsoDate = string;      // "2026-08-22"
export type IsoDateTime = string;  // "2026-08-22T19:40:00+10:00"

export interface Nutrients {
  energyKcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number | null;
  extra?: Record<string, number>;
}

// ─── foods ──────────────────────────────────────────────────────────────────

export interface FoodCandidate {
  foodId: string;
  name: string;
  brand: string | null;
  isWholeFood: boolean;
  per100g: Nutrients;
  servingGrams: number | null;
  densityGPerMl: number | null;
  portions: Array<{ label: string; grams: number }>;
  /** Your own median grams for this food, when you have history. */
  yourTypicalGrams: number | null;
  score: number;
}

export type BarcodeResult =
  | { found: true; food: FoodCandidate }
  | {
      found: false;
      code: string;
      /** `no_nutrition`: the product exists upstream but carries no macros. */
      reason: "not_in_database" | "invalid_checksum" | "no_nutrition";
    };

// ─── history — the highest-value surface ────────────────────────────────────

/** A past entry, replayable as a template. Not a food: a whole meal. */
export interface UsualEntry {
  templateId: string;      // hash of the item set; stable across logs
  label: string;           // "Chicken thigh, rice, broccoli"
  timesLogged: number;
  lastLoggedAt: IsoDateTime;
  typicalTimeOfDay: string;
  totals: Nutrients;
  items: Array<{
    foodId: string | null;
    name: string;
    grams: number;         // your median, not the last value
    unitInput: Unit;
    quantityInput: number;
  }>;
}

// ─── units — the only place grams are ever derived ──────────────────────────

export type GramResolution =
  | { grams: number; via: ConversionSource }
  | { grams: null; via: "UNRESOLVED"; reason: string };

// ─── entries ────────────────────────────────────────────────────────────────

export interface LogItemInput {
  foodId?: string;
  freeText?: string;   // used when nothing resolved; item is flagged needsResolution
  quantity: number;
  unit: Unit;
  source: ItemSource;
}

export interface LogMealInput {
  items: LogItemInput[];
  rawInput: string;            // verbatim, required
  occurredAt?: IsoDateTime;    // defaults to now
  mealType?: MealType | null;
  photoNote?: string;
  confidenceHint?: Confidence; // downgrade-only
  clientRequestId?: string;    // idempotency
}

export interface EntryItemDetail {
  id: string;
  foodId: string | null;
  name: string;
  quantityInput: number;
  unitInput: Unit;
  grams: number | null;
  conversionSource: ConversionSource;
  needsResolution: boolean;
  source: ItemSource;
  confidence: Confidence;
  nutrients: Nutrients;
}

export interface EntryDetail {
  id: string;
  occurredAt: IsoDateTime;
  localDate: IsoDate;
  mealType: MealType | null;
  rawInput: string;
  photoNote: string | null;
  source: ItemSource;
  confidence: Confidence;
  totals: Nutrients;
  items: EntryItemDetail[];
}

/** Returns the day alongside the entry so one MCP round trip can report progress. */
export interface LogMealResult {
  entry: EntryDetail;
  day: DaySummary;
  /** Returned so the reward lands in Claude, where the logging actually happens. */
  momentum: Momentum;
  warnings: string[];  // unresolved units, missing foods, downgraded confidence
}

export interface EntryPatch {
  occurredAt?: IsoDateTime;
  mealType?: MealType | null;
  items?: Array<
    | { op: "update"; itemId: string; foodId?: string; quantity?: number; unit?: Unit }
    | { op: "add"; item: LogItemInput }
    | { op: "remove"; itemId: string }
  >;
}

// ─── day + range ────────────────────────────────────────────────────────────

export interface DaySummary {
  date: IsoDate;
  totals: Nutrients;
  target: TargetSnapshot | null;
  remaining: Nutrients | null;
  rolling7Kcal: number | null;
  entries: EntryDetail[];
  /** Items with no grams — the ones the review queue lists. */
  needsALookCount: number;
  momentum: Momentum;
}

export interface RangeSummary {
  from: IsoDate;
  to: IsoDate;
  days: Array<{
    date: IsoDate;
    totals: Nutrients;
    rolling7Kcal: number | null;
    targetKcal: number | null;
    entryCount: number;
  }>;
  averages: Nutrients;
}

// ─── targets + weight ───────────────────────────────────────────────────────

export interface TargetSnapshot {
  effectiveFrom: IsoDate;
  energyKcal: number;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
}

export interface WeightPoint {
  date: IsoDate;
  kg: number;
  trendKg: number;  // EMA — the readable line
}

// ─── momentum — the gamified loop ───────────────────────────────────────────
//
// Gamifies LOGGING, never eating. Streaks on hitting a calorie target punish
// you for a big day, which is the wrong reward loop for a food app.
// Mechanics come from Atomic Habits + identity priming:
//   votes    — every entry is "a vote for the type of person you wish to become";
//              lifetime, monotonic, never decreases
//   streak   — "never miss twice": one missed day sets AT_RISK, two resets
//   identity — the headline is a sentence about who you are, not a score
// Derived entirely from Entry.localDate. Adds no tables.

export type StreakState = "ACTIVE" | "AT_RISK" | "BROKEN" | "UNSTARTED";

export interface Momentum {
  votesCast: number;          // lifetime entries logged; monotonic
  streakDays: number;
  streakState: StreakState;
  daysLoggedLast30: number;
  /** Oldest first, one entry per day, ending today. Lets a UI show real dates. */
  last30: Array<{ date: IsoDate; logged: boolean }>;
  /** Identity sentence, e.g. "You've logged 34 of the last 40 days." */
  identityLine: string;
  /** Only set when a threshold was crossed by this action. */
  milestone: { kind: "VOTES" | "STREAK" | "DAYS"; value: number; line: string } | null;
  /** Coefficient of variation of daily kcal over the window. Lower = steadier. */
  steadiness: number | null;
  /** Consistent logging, flat weight: name it rather than show a discouraging line. */
  inPlateau: boolean;
}

// ─── import pipeline ────────────────────────────────────────────────────────

export interface ImportReport {
  runId: string;
  source: string;
  rowsSeen: number;
  rowsUpserted: number;
  rowsSkipped: number;
  durationMs: number;
  errors: string[];
}
