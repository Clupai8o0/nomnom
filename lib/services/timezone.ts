import type { Actor } from "./types";

export function isValidTimezone(timezone: string | null): timezone is string
{
  if (!timezone || timezone.length > 64) {
    return false;
  }
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

export async function syncTimezone(actor: Actor, timezone: string | null): Promise<Actor>
{
  if (!isValidTimezone(timezone) || timezone === actor.timezone) {
    return actor;
  }
  const { db } = await import("@/lib/db");
  await db.user.update({ where: { id: actor.userId }, data: { timezone } });
  return { ...actor, timezone };
}
