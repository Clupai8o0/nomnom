import { AboutYou, Profile, SaveProfileRequest, type Goal, type Pace, type ProfileView, type TargetOption, type TargetOptions } from "@/lib/contract";
import { invalid, ServiceError } from "./errors";
import { allowedPaces, estimateBurn, recommendTarget, type ActivityLevel } from "./recommend";
import { applySuggestedTarget, clinicianTargetLive, withUserLock } from "./targets";
import { localDateOf } from "./time";
import type { Actor } from "./types";

/**
 * `clinicianTarget`: the live target was set by a doctor or dietitian, which
 * suppresses suggestions like a screening "yes" does.
 */
export function buildOptions(about: AboutYou, todayYear: number, clinicianTarget = false): TargetOptions
{
  const answers = AboutYou.parse(about);
  const age = todayYear - answers.birthYear;
  // Checked before the early returns, so a bad year is never saved.
  if (age < 0 || age > 120) {
    throw invalid(`Birth year must be between ${todayYear - 120} and ${todayYear}.`);
  }
  // Under 19 first: a screened teen should see the teen message, not a box
  // for a clinician's number.
  const none = age - 1 < 19 ? "UNDER_19" : answers.noAutoTarget || clinicianTarget ? "NO_AUTO_TARGET" : null;
  if (none) {
    return { none, burnKcal: null, options: [], defaultLosePace: null };
  }
  try {
    const body = { ...answers, age, activity: answers.activity as ActivityLevel };
    const paces = allowedPaces({ ...body, goal: "KEEP" });
    const choices: Pick<TargetOption, "goal" | "pace">[] = [
      { goal: "KEEP", pace: null },
      ...paces.lose.map((pace) => ({ goal: "LOSE" as const, pace })),
      ...paces.gain.map((pace) => ({ goal: "GAIN" as const, pace })),
    ];
    const options: TargetOption[] = choices.map(({ goal, pace }) => {
      const result = recommendTarget({ ...body, goal, pace: pace ?? undefined });
      if (result.kind !== "TARGET") {
        throw new Error("Expected an adult target recommendation");
      }
      const { targetKcal, targetKj, proteinG, floorApplied, capApplied, paceKgPerWeek } = result;
      return { goal, pace, targetKcal, targetKj, proteinG, floorApplied, capApplied, kgPerWeek: paceKgPerWeek };
    });
    return { none: null, burnKcal: Math.round(estimateBurn(body)), options, defaultLosePace: paces.lose.length === 0 ? null : age >= 65 ? "GENTLE" : "STEADY" };
  } catch (error) {
    if (error instanceof RangeError) {
      throw invalid(error.message);
    }
    throw error;
  }
}

/**
 * The calendar year, not the 4am-rollover day: on 1 January before 4am the
 * rollover date is still last year, which would make everyone a year younger.
 */
function calendarYear(actor: Actor): number
{
  return Number(localDateOf(new Date(), actor.timezone, 0).slice(0, 4));
}

export async function suggestTargets(actor: Actor, about: AboutYou): Promise<TargetOptions>
{
  return buildOptions(about, calendarYear(actor), await clinicianTargetLive(actor));
}

export function resolvePace(goal: Goal, pace: Pace | null, options: TargetOptions): Pace | null
{
  if ((goal === "LOSE" && pace === "LEAN")
    || (goal === "GAIN" && pace !== null && pace !== "LEAN" && pace !== "FASTER")
    || ((goal === "KEEP" || goal === "TRACK") && pace !== null)) {
    throw invalid("This pace does not go with this goal.");
  }
  // With no numbers at all (screened, under 19, clinician target) a loss pace
  // means nothing, so none is stored.
  const resolved = goal === "LOSE" ? (options.none === null ? pace ?? options.defaultLosePace : null)
    : goal === "GAIN" ? pace ?? "LEAN" : null;
  if (goal === "LOSE" && options.none === null) {
    const lose = options.options.filter((option) => option.goal === "LOSE");
    if (lose.length === 0) {
      throw invalid("Losing weight isn't suggested for this body; pick keep, gain or just track.");
    }
    if (!lose.some((option) => option.pace === resolved)) {
      throw invalid("This loss pace isn't suggested for this body.");
    }
  }
  return resolved;
}

function matchingSuggestion(profile: Profile, options: TargetOptions): TargetOption | null
{
  const pace = profile.goal === "LOSE" ? profile.pace ?? options.defaultLosePace : profile.pace;
  return options.options.find((option) => option.goal === profile.goal && option.pace === pace) ?? null;
}

export async function getProfile(actor: Actor): Promise<ProfileView>
{
  const { db } = await import("@/lib/db");
  const [row, latest] = await Promise.all([
    db.profile.findUnique({ where: { userId: actor.userId } }),
    db.weightLog.findFirst({ where: { userId: actor.userId, deletedAt: null }, orderBy: [{ measuredAt: "desc" }, { id: "desc" }] }),
  ]);
  const latestWeightKg = latest?.kg ?? null;
  if (!row) {
    return { profile: null, options: null, suggestion: null, latestWeightKg };
  }
  const profile = Profile.parse(row);
  let options: TargetOptions | null = null;
  try {
    options = await suggestTargets(actor, profile);
  } catch (error) {
    // Answers that have aged out of range (a birth year now over 120) must
    // still be readable, so the person can fix them. Anything else is real.
    if (!(error instanceof ServiceError && error.code === "INVALID_INPUT")) {
      throw error;
    }
  }
  return { profile, options, suggestion: options ? matchingSuggestion(profile, options) : null, latestWeightKg };
}

export async function saveProfile(actor: Actor, req: SaveProfileRequest): Promise<ProfileView>
{
  const { applyTarget, ...answers } = SaveProfileRequest.parse(req);
  // One locked transaction from reading the clinician flag to writing the
  // target, so a second save landing mid-way waits instead of having this
  // one's suggestion applied on top of its answers.
  await withUserLock(actor.userId, async (tx) => {
    const options = buildOptions(answers, calendarYear(actor), await clinicianTargetLive(actor, tx));
    const profile = { ...answers, pace: resolvePace(answers.goal, answers.pace, options) };
    await tx.profile.upsert({ where: { userId: actor.userId }, create: { userId: actor.userId, ...profile }, update: profile });
    const suggestion = matchingSuggestion(profile, options);
    if (applyTarget && suggestion) {
      await applySuggestedTarget(tx, actor, suggestion.targetKcal);
    }
  });
  return getProfile(actor);
}
