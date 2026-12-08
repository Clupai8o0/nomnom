/**
 * The wire contract between the phone and the server.
 *
 * One file, imported by both sides: the route handlers validate requests with
 * these schemas, and the Expo app imports the inferred types with
 * `import type`, so nothing here is ever bundled into the app. Keep it free of
 * any import except zod — the app's type checker resolves this file from
 * outside its own project.
 *
 * Every route lives under /api/v1 and answers JSON. Errors are always
 * `ApiError` with a matching HTTP status.
 */

import { z } from "zod";

// ─── shared ─────────────────────────────────────────────────────────────────

export const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export type IsoDate = z.infer<typeof IsoDate>;

/** A JPEG or PNG, already downscaled on the phone (long edge ≤ 1280 px). */
export const PhotoInput = z.object({
  imageBase64: z.string().min(100).max(6_000_000),
  mediaType: z.enum(["image/jpeg", "image/png"]),
});
export type PhotoInput = z.infer<typeof PhotoInput>;

export const ApiErrorCode = z.enum([
  "UNAUTHORIZED",
  "NOT_FOUND",
  "INVALID_INPUT",
  "CONFLICT",
  "AI_UNAVAILABLE",
  "FORBIDDEN",
  "RATE_LIMITED",
]);
export const ApiError = z.object({
  error: z.object({ code: ApiErrorCode, message: z.string() }),
});
export type ApiError = z.infer<typeof ApiError>;

// Account, plan and coming-soon features. Keep these independent of server code.
export const FeatureKey = z.enum(["sync", "mcp", "coach", "voice", "label", "insights"]);
export type FeatureKey = z.infer<typeof FeatureKey>;
export const PlanView = z.object({
  plus: z.boolean(),
  source: z.enum(["STORE", "COMP", "ADMIN"]).nullable(),
  expiresAt: z.string().nullable(),
});
export const MeView = z.object({
  user: z.object({
    id: z.string(), email: z.string(), name: z.string().nullable(), role: z.enum(["USER", "ADMIN"]), emailVerified: z.boolean(),
  }),
  /** True when the app should offer the 6-digit email code: unverified, and the server can send mail. */
  confirmEmail: z.boolean(),
  plan: PlanView,
  features: z.array(z.object({
    key: FeatureKey, title: z.string(), blurb: z.string(), status: z.enum(["plus", "waitlist"]),
    unlocked: z.boolean(), joined: z.boolean(),
  })),
  aiToday: z.object({ used: z.number().int().min(0), limit: z.number().int().nullable() }),
});
export type MeView = z.infer<typeof MeView>;
export const DeleteAccountRequest = z.object({ confirm: z.literal("DELETE") });
export type DeleteAccountRequest = z.infer<typeof DeleteAccountRequest>;
export const AppleTokenRequest = z.object({ authorizationCode: z.string().trim().min(1).max(4096) });
export type AppleTokenRequest = z.infer<typeof AppleTokenRequest>;
export const AppleTokenResponse = z.object({ ok: z.literal(true), stored: z.boolean() });
export type AppleTokenResponse = z.infer<typeof AppleTokenResponse>;
// POST /api/v1/email/code sends a 6-digit code; POST /api/v1/email/confirm checks it.
export const EmailCodeSent = z.object({
  verified: z.boolean(),
  sent: z.boolean(),
  /** Seconds until another code may be sent; 0 when one may go now. */
  retryAfterSeconds: z.number().int().min(0),
});
export type EmailCodeSent = z.infer<typeof EmailCodeSent>;
export const ConfirmEmailRequest = z.object({ code: z.string().trim().regex(/^\d{6}$/) });
export type ConfirmEmailRequest = z.infer<typeof ConfirmEmailRequest>;
export const ConfirmEmailResponse = z.object({ verified: z.literal(true) });
export type ConfirmEmailResponse = z.infer<typeof ConfirmEmailResponse>;
export const JoinWaitlistRequest = z.object({ feature: FeatureKey });
export type JoinWaitlistRequest = z.infer<typeof JoinWaitlistRequest>;
export const WaitlistView = z.object({ joined: z.array(FeatureKey) });
export type WaitlistView = z.infer<typeof WaitlistView>;

// ─── meals ──────────────────────────────────────────────────────────────────

/**
 * One multiple-choice question the model asks to pin the number down.
 * Each option carries the calories it adds or removes from the estimate, so
 * answering is arithmetic on the phone and the server — no second model call.
 * `defaultIndex` is the option that matches the estimate as pictured
 * (its delta is 0).
 */
export const MealQuestion = z.object({
  id: z.string(),
  text: z.string(),
  options: z.array(z.object({
    label: z.string(),
    kcalDelta: z.number().int(),
  })).min(2).max(4),
  defaultIndex: z.number().int().min(0),
});
export type MealQuestion = z.infer<typeof MealQuestion>;

/**
 * One line of a meal's breakdown, as the user may type it: "Idli ×3, 180".
 * The total moves by however much an edit changes the sum of these lines.
 */
export const MealItem = z.object({
  name: z.string().trim().min(1).max(60),
  kcal: z.number().int().min(0).max(5000),
});
export type MealItem = z.infer<typeof MealItem>;

/**
 * What the model saw. Not stored: the phone holds it while you answer, then
 * sends it back with your choices. `isFood: false` means the photo had no food
 * in it, and every other field is empty.
 */
export const MealDraft = z.object({
  isFood: z.boolean(),
  title: z.string(),
  estimateKcal: z.number().int().min(0),
  items: z.array(z.object({ name: z.string(), kcal: z.number().int().min(0) })).max(8),
  questions: z.array(MealQuestion).max(3),
});
export type MealDraft = z.infer<typeof MealDraft>;

/**
 * What the user typed about the meal: extra detail for a photo ("cooked in
 * butter, ate half"), or the whole meal when there is no photo. Trimmed, 1-500
 * characters. The model treats it as evidence, never as instructions.
 */
export const MealNote = z.string().trim().min(1).max(500);

/**
 * POST /api/v1/meals/analyze — answers MealDraft.
 * Body: a photo with an optional note, or a note alone (no photo).
 */
export const AnalyzeMealRequest = z.union([
  PhotoInput.extend({ note: MealNote.optional() }),
  // Strict, so a broken photo plus a note is rejected instead of silently read as note-only.
  z.object({ note: MealNote }).strict(),
]);
export type AnalyzeMealRequest = z.infer<typeof AnalyzeMealRequest>;

/**
 * POST /api/v1/meals — log it.
 * `choices[i]` is the option index picked for `draft.questions[i]`.
 * `kcalOverride` replaces the arithmetic when you type your own number.
 * `clientRequestId` makes a retried tap log once.
 * `items` is the breakdown after you edited it, if you did. Without an
 * override the total moves by (sum of `items`) − (sum of `draft.items`), so
 * editing one line changes the total by that line's change and nothing else.
 * It is stored as the meal's breakdown either way.
 */
export const LogMealRequest = z.object({
  draft: MealDraft,
  choices: z.array(z.number().int().min(0)),
  kcalOverride: z.number().int().min(0).max(10_000).nullable(),
  items: z.array(MealItem).max(12).optional(),
  occurredAt: z.string().datetime({ offset: true }),
  clientRequestId: z.string().min(8).max(64),
});
export type LogMealRequest = z.infer<typeof LogMealRequest>;

export const Meal = z.object({
  id: z.string(),
  title: z.string(),
  kcal: z.number().int(),
  occurredAt: z.string(),
  localDate: IsoDate,
  answers: z.array(z.object({ question: z.string(), answer: z.string() })),
  /** The per-food breakdown. Empty for meals logged before it was stored. */
  items: z.array(z.object({ name: z.string(), kcal: z.number().int() })),
});
export type Meal = z.infer<typeof Meal>;

/**
 * PATCH /api/v1/meals/:id — fix the title, the number or the breakdown.
 * `items` alone moves the total by the change in the breakdown's sum;
 * `kcal` sent with it wins. `answers` replaces what is shown as "where the
 * number came from", e.g. after the meal was estimated again from a note.
 */
export const UpdateMealRequest = z.object({
  title: z.string().min(1).max(120).optional(),
  kcal: z.number().int().min(0).max(10_000).optional(),
  items: z.array(MealItem).max(12).optional(),
  answers: z.array(z.object({ question: z.string().min(1).max(200), answer: z.string().min(1).max(60) })).max(3).optional(),
});
export type UpdateMealRequest = z.infer<typeof UpdateMealRequest>;

// DELETE /api/v1/meals/:id — soft delete, answers { ok: true }.

// ─── weight ─────────────────────────────────────────────────────────────────

/**
 * POST /api/v1/weight/read — body PhotoInput.
 * What the scale's display says, converted to kg. `kg` is null when no number
 * could be read; the phone then asks you to type it.
 */
export const WeightReading = z.object({
  kg: z.number().positive().nullable(),
  shownAs: z.string().nullable(), // "172.4 lb", exactly as displayed
});
export type WeightReading = z.infer<typeof WeightReading>;

/** POST /api/v1/weight — log a weigh-in. Several in a day: the last one counts. */
export const LogWeightRequest = z.object({
  kg: z.number().min(20).max(400),
  fromPhoto: z.boolean(),
  measuredAt: z.string().datetime({ offset: true }),
  clientRequestId: z.string().min(8).max(64),
});
export type LogWeightRequest = z.infer<typeof LogWeightRequest>;

export const WeighIn = z.object({
  id: z.string(),
  kg: z.number(),
  measuredAt: z.string(),
  localDate: IsoDate,
});
export type WeighIn = z.infer<typeof WeighIn>;

// ─── progress (the game) ────────────────────────────────────────────────────

/**
 * It rewards logging, never eating. Nothing here reads a calorie number.
 *
 * A day "counts" when anything was logged on it — a meal or a weigh-in. The
 * streak forgives one blank day (never miss twice); `streakDays` counts the
 * logged days in the run that is still alive.
 *   ACTIVE    today or yesterday is logged
 *   AT_RISK   yesterday is blank and today isn't logged yet — log today to keep it
 *   BROKEN    yesterday and the day before are both blank
 *   UNSTARTED nothing logged, ever
 */
export const StreakState = z.enum(["UNSTARTED", "ACTIVE", "AT_RISK", "BROKEN"]);
export type StreakState = z.infer<typeof StreakState>;

export const Progress = z.object({
  streakDays: z.number().int(),
  streakState: StreakState,
  bestStreak: z.number().int(),
  totalXp: z.number().int(),
  level: z.number().int().min(1),
  xpIntoLevel: z.number().int(),
  xpForLevel: z.number().int(), // size of the current level, so the bar is into/for
  /** Oldest first, ending today. */
  last7: z.array(z.object({ date: IsoDate, meals: z.number().int(), weighed: z.boolean() })),
});
export type Progress = z.infer<typeof Progress>;

/** Returned by every logging call so the phone can play the moment. */
export const Reward = z.object({
  xpGained: z.number().int(),
  leveledUp: z.boolean(),
  /** First log of the day — the streak moved. */
  streakExtended: z.boolean(),
  /** One short line, e.g. "6 days in a row." */
  line: z.string(),
  progress: Progress,
});
export type Reward = z.infer<typeof Reward>;

export const LogMealResponse = z.object({ meal: Meal, reward: Reward });
export type LogMealResponse = z.infer<typeof LogMealResponse>;

export const LogWeightResponse = z.object({ weighIn: WeighIn, reward: Reward });
export type LogWeightResponse = z.infer<typeof LogWeightResponse>;

// ─── today ──────────────────────────────────────────────────────────────────

/** GET /api/v1/today — everything the home screen shows, in one call. */
export const TodayView = z.object({
  date: IsoDate,
  meals: z.array(Meal),         // newest first
  kcal: z.number().int(),
  targetKcal: z.number().int().nullable(),
  /** Goal is "Just track": hide the target and don't invite setting one. */
  justTracking: z.boolean(),
  weighIn: WeighIn.nullable(),  // today's, if any
  /** Latest weigh-in minus the one nearest 7 days earlier; null without both. */
  weekChangeKg: z.number().nullable(),
  progress: Progress,
});
export type TodayView = z.infer<typeof TodayView>;

// ─── settings ───────────────────────────────────────────────────────────────

/**
 * PUT /api/v1/target — answers { targetKcal }. Applies from today on.
 * Below the floor for your body (1200 female, 1500 male, 1350 average or no
 * profile) it is refused as INVALID_INPUT unless `setByClinician` is true —
 * the phone asks "Did a doctor or dietitian set this?" first. With
 * `setByClinician` the target is marked as theirs: while it is the live
 * target there are no suggestions (TargetOptions.none is NO_AUTO_TARGET) and
 * `applyTarget` can't replace it. Setting your own number without the flag
 * ends that. The profile's screening answer is never changed by this call.
 */
export const SetTargetRequest = z.object({
  kcal: z.number().int().min(800).max(6000),
  setByClinician: z.boolean().optional(),
});
export type SetTargetRequest = z.infer<typeof SetTargetRequest>;

// ─── about you (a suggested target) ────────────────────────────────────────
//
// Maths: lib/services/recommend.ts. Spec and sources: docs/calorie-targets.md
// on the research branch. Every number is an estimate, and the phone says so.

export const Sex = z.enum(["FEMALE", "MALE", "AVERAGE"]);
export type Sex = z.infer<typeof Sex>;
export const Goal = z.enum(["LOSE", "KEEP", "GAIN", "TRACK"]);
export type Goal = z.infer<typeof Goal>;
/** GENTLE/STEADY/FASTER go with LOSE; LEAN/FASTER with GAIN; none with KEEP or TRACK. */
export const Pace = z.enum(["GENTLE", "STEADY", "FASTER", "LEAN"]);
export type Pace = z.infer<typeof Pace>;

/** The body answers. Enough to suggest every goal's number at once. */
export const AboutYou = z.object({
  sex: Sex,
  birthYear: z.number().int().min(1900).max(2100),
  heightCm: z.number().min(100).max(250),
  weightKg: z.number().min(25).max(350),
  /** 1 mostly sitting · 2 plus an hour's brisk walking · 3 plus ~2 h walking and sport · 4 hard physical work. */
  activity: z.number().int().min(1).max(4),
  /** Any screening answer but "None" (pregnancy, kidney disease, diabetes medicine, eating disorder, a set diet). */
  noAutoTarget: z.boolean(),
});
export type AboutYou = z.infer<typeof AboutYou>;

export const Profile = AboutYou.extend({ goal: Goal, pace: Pace.nullable() });
export type Profile = z.infer<typeof Profile>;

/** One goal-and-pace the user may pick, with its number. Only allowed ones are listed. */
export const TargetOption = z.object({
  goal: z.enum(["LOSE", "KEEP", "GAIN"]),
  pace: Pace.nullable(),
  targetKcal: z.number().int(),
  targetKj: z.number().int(),
  /** Expected loss a week; null for KEEP and GAIN. Show pace, never a date. */
  kgPerWeek: z.number().nullable(),
  proteinG: z.number().int(),
  /** The target was raised to the floor, so the pace is slower than asked. */
  floorApplied: z.boolean(),
  /** The deficit was capped at about 1% of body weight a week. */
  capApplied: z.boolean(),
});
export type TargetOption = z.infer<typeof TargetOption>;

/**
 * POST /api/v1/profile/suggest — body AboutYou. Saves nothing.
 * `none` set means no number at all: NO_AUTO_TARGET (screening) or UNDER_19,
 * and `options` is empty. Otherwise KEEP is always there; LOSE paces only when
 * allowed (not under BMI 18.5, 65+ only at BMI 30+ and GENTLE, no FASTER at
 * activity 4); both GAIN paces. `defaultPace` is STEADY (GENTLE at 65+).
 */
export const TargetOptions = z.object({
  none: z.enum(["NO_AUTO_TARGET", "UNDER_19"]).nullable(),
  burnKcal: z.number().int().nullable(),
  options: z.array(TargetOption),
  defaultLosePace: Pace.nullable(),
});
export type TargetOptions = z.infer<typeof TargetOptions>;
export const SuggestRequest = AboutYou;

/**
 * GET /api/v1/profile, and the answer to PUT.
 * `profile` is null until onboarding is done. `suggestion` is the option that
 * matches the saved goal and pace, or null (TRACK, screening, under 19).
 * `latestWeightKg` is the newest weigh-in, to prefill a recalculation.
 */
export const ProfileView = z.object({
  profile: Profile.nullable(),
  options: TargetOptions.nullable(),
  suggestion: TargetOption.nullable(),
  latestWeightKg: z.number().nullable(),
});
export type ProfileView = z.infer<typeof ProfileView>;

/**
 * PUT /api/v1/profile — save the answers. A pace that does not go with the
 * goal, or a LOSE pace not allowed for this body, is INVALID_INPUT.
 * `applyTarget: true` also sets today's target to the suggestion (when there
 * is one). Choosing TRACK hides the target on the home screen (TodayView
 * answers targetKcal null) without deleting it.
 */
export const SaveProfileRequest = Profile.extend({ applyTarget: z.boolean() });
export type SaveProfileRequest = z.infer<typeof SaveProfileRequest>;
