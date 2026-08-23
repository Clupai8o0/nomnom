/**
 * The gamified loop. It rewards LOGGING, never eating.
 *
 * A streak that breaks when you go over your calories attaches a punishment to
 * a big dinner, which is exactly the wrong thing to teach in a food app. So the
 * only thing counted here is whether you showed up.
 *
 * Derived entirely from entry.localDate. No extra tables.
 */

import { db } from "@/lib/db";
import { addDays, daysBetween, eachDay, fromDateColumn, todayFor, toDateColumn } from "./time";
import type { Actor, IsoDate, Momentum, StreakState } from "./types";

const VOTE_MILESTONES = [1, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000];
const STREAK_MILESTONES = [3, 7, 14, 21, 30, 60, 100, 200, 365];
const DAYS_MILESTONES = [30, 100, 200, 365];

/** "1 meals logged" is the kind of detail that makes a reward feel automated. */
function plural(n: number, word: string): string
{
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function milestoneFor(kind: "VOTES" | "STREAK" | "DAYS", value: number, table: number[])
{
  return table.includes(value) ? value : null;
}

function streakFrom(days: Set<IsoDate>, today: IsoDate): { length: number; state: StreakState }
{
  if (days.size === 0) {
    return { length: 0, state: "UNSTARTED" };
  }
  const loggedToday = days.has(today);
  const loggedYesterday = days.has(addDays(today, -1));

  // "Never miss twice": one blank day is a warning, not a reset.
  if (!loggedToday && !loggedYesterday) {
    return { length: 0, state: "BROKEN" };
  }

  let cursor = loggedToday ? today : addDays(today, -1);
  let length = 0;
  while (days.has(cursor)) {
    length += 1;
    cursor = addDays(cursor, -1);
  }
  return { length, state: loggedToday ? "ACTIVE" : "AT_RISK" };
}

function identityLine(input: {
  state: StreakState;
  streakDays: number;
  daysLoggedLast30: number;
  votesCast: number;
}): string
{
  const { state, streakDays, daysLoggedLast30, votesCast } = input;
  if (state === "UNSTARTED") {
    return "First one. This is the vote that starts it.";
  }
  if (state === "BROKEN") {
    return `${votesCast} meals logged so far. Missing two days is the only real break — start again today.`;
  }
  if (state === "AT_RISK") {
    return `You logged ${daysLoggedLast30} of the last 30 days. Log something today and the run holds.`;
  }
  if (streakDays >= 7) {
    return `${streakDays} days straight. You're someone who tracks what they eat.`;
  }
  return `You logged ${daysLoggedLast30} of the last 30 days.`;
}

function coefficientOfVariation(values: number[]): number | null
{
  if (values.length < 4) {
    return null;
  }
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  if (mean <= 0) {
    return null;
  }
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length;
  return Math.round((Math.sqrt(variance) / mean) * 1000) / 1000;
}

export async function getMomentum(
  actor: Actor,
  input: { asOf?: IsoDate } = {},
): Promise<Momentum>
{
  const today = input.asOf ?? todayFor(actor);
  const since = toDateColumn(addDays(today, -365));

  const [votesCast, dayRows, kcalRows, weightRows] = await Promise.all([
    db.entry.count({ where: { userId: actor.userId, deletedAt: null } }),
    db.$queryRaw<Array<{ day: Date }>>`
      SELECT DISTINCT "localDate" AS day
      FROM entry
      WHERE "userId" = ${actor.userId} AND "deletedAt" IS NULL AND "localDate" >= ${since}
      ORDER BY day DESC
    `,
    db.$queryRaw<Array<{ day: Date; kcal: number }>>`
      SELECT e."localDate" AS day, sum(ei."energyKcal") AS kcal
      FROM entry e
      JOIN entry_item ei ON ei."entryId" = e.id
      WHERE e."userId" = ${actor.userId}
        AND e."deletedAt" IS NULL
        AND e."localDate" > ${toDateColumn(addDays(today, -14))}
        AND e."localDate" <= ${toDateColumn(today)}
      GROUP BY e."localDate"
    `,
    db.weightLog.findMany({
      where: { userId: actor.userId, localDate: { gte: toDateColumn(addDays(today, -21)) } },
      orderBy: { measuredAt: "asc" },
      select: { kg: true },
    }),
  ]);

  const days = new Set(dayRows.map((r) => fromDateColumn(r.day)));
  const { length: streakDays, state: streakState } = streakFrom(days, today);

  const last30 = eachDay(addDays(today, -29), today).map((date) => ({ date, logged: days.has(date) }));
  const daysLoggedLast30 = last30.filter((d) => d.logged).length;

  const steadiness = coefficientOfVariation(kcalRows.map((r) => Number(r.kcal)));

  // Logging consistently but the scale hasn't moved: name it rather than let it
  // read as failure. Atomic Habits calls this the Plateau of Latent Potential.
  const consistent = [...days].filter((d) => {
    const delta = daysBetween(d, today);
    return delta >= 0 && delta < 21;
  }).length >= 17;
  const inPlateau =
    consistent &&
    weightRows.length >= 4 &&
    Math.abs(weightRows[weightRows.length - 1].kg - weightRows[0].kg) < 0.4;

  const voteHit = milestoneFor("VOTES", votesCast, VOTE_MILESTONES);
  const streakHit = milestoneFor("STREAK", streakDays, STREAK_MILESTONES);
  const daysHit = milestoneFor("DAYS", daysLoggedLast30, DAYS_MILESTONES);

  let milestone: Momentum["milestone"] = null;
  if (streakState === "ACTIVE" && streakHit) {
    milestone = { kind: "STREAK", value: streakHit, line: `${plural(streakHit, "day")} in a row.` };
  } else if (voteHit) {
    milestone = {
      kind: "VOTES",
      value: voteHit,
      line: voteHit === 1 ? "First one logged." : `${plural(voteHit, "meal")} logged.`,
    };
  } else if (daysHit) {
    milestone = { kind: "DAYS", value: daysHit, line: `${plural(daysHit, "day")} logged.` };
  }

  return {
    votesCast,
    streakDays,
    streakState,
    daysLoggedLast30,
    last30,
    identityLine: identityLine({ state: streakState, streakDays, daysLoggedLast30, votesCast }),
    milestone,
    steadiness,
    inPlateau,
  };
}
