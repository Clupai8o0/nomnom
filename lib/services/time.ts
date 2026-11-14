/**
 * Every date in nomnom is a *local* date with a rollover hour.
 * A 1:30am snack belongs to the night before, which is when you ate it.
 *
 * No date library: Intl already knows every IANA zone, and the only arithmetic
 * we do is on plain "YYYY-MM-DD" strings.
 */

import type { Actor, IsoDate } from "./types";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

function partsIn(instant: Date, timezone: string)
{
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const out: Record<string, string> = {};
  for (const part of fmt.formatToParts(instant)) {
    out[part.type] = part.value;
  }
  return out;
}

/** The day this instant belongs to, after the rollover shift. */
export function localDateOf(instant: Date, timezone: string, rolloverHour: number): IsoDate
{
  // Subtract a calendar day, not elapsed hours: DST can change the offset
  // between midnight and 4am.
  const p = partsIn(instant, timezone);
  const date = `${p.year}-${p.month}-${p.day}`;
  return Number(p.hour) < rolloverHour ? addDays(date, -1) : date;
}

/** Wall-clock "HH:MM" in the actor's zone. Used for "you usually eat this at". */
export function localTimeOf(instant: Date, timezone: string): string
{
  const p = partsIn(instant, timezone);
  return `${p.hour}:${p.minute}`;
}

export function todayFor(actor: Actor, now: Date = new Date()): IsoDate
{
  return localDateOf(now, actor.timezone, actor.dayRolloverHour);
}

export function localDateFor(actor: Actor, instant: Date): IsoDate
{
  return localDateOf(instant, actor.timezone, actor.dayRolloverHour);
}

export function assertIsoDate(value: string): IsoDate
{
  if (!ISO_DATE.test(value)) {
    throw new Error(`Expected a YYYY-MM-DD date, got "${value}"`);
  }
  return value;
}

/** Postgres `date` columns round-trip as UTC midnight. */
export function toDateColumn(date: IsoDate): Date
{
  return new Date(`${assertIsoDate(date)}T00:00:00.000Z`);
}

export function fromDateColumn(value: Date): IsoDate
{
  return value.toISOString().slice(0, 10);
}

export function addDays(date: IsoDate, days: number): IsoDate
{
  const shifted = new Date(toDateColumn(date).getTime() + days * DAY_MS);
  return shifted.toISOString().slice(0, 10);
}

export function daysBetween(from: IsoDate, to: IsoDate): number
{
  return Math.round((toDateColumn(to).getTime() - toDateColumn(from).getTime()) / DAY_MS);
}

/** Clamp future phone times to now so clock drift cannot cross the day rollover. */
export function notAhead(instant: Date, now: Date = new Date()): Date
{
  return instant.getTime() > now.getTime() ? now : instant;
}

/** Inclusive list of dates, oldest first. */
export function eachDay(from: IsoDate, to: IsoDate): IsoDate[]
{
  const out: IsoDate[] = [];
  for (let d = assertIsoDate(from); daysBetween(d, to) >= 0; d = addDays(d, 1)) {
    out.push(d);
  }
  return out;
}
