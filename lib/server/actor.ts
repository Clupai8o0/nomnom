/**
 * One seam, one file. Every request — a page render, a tRPC call, an MCP tool
 * — becomes an `Actor` here, and nothing downstream knows or cares which door
 * it came through.
 *
 * Two doors, two credentials:
 *   - the PWA sends a Better Auth session cookie;
 *   - Claude's connector sends a bearer token, already verified by the MCP
 *     route, which hands us the subject claim.
 */

import { headers as nextHeaders } from "next/headers";
import { db } from "@/lib/db";
import { auth } from "@/lib/auth";
import { ServiceError } from "@/lib/services";
import type { Actor } from "@/lib/services";
import type { EnergyUnit } from "@/lib/generated/prisma/enums";

function toActor(user: {
  id: string;
  timezone: string;
  dayRolloverHour: number;
  energyUnit: EnergyUnit;
}): Actor
{
  return {
    userId: user.id,
    timezone: user.timezone,
    dayRolloverHour: user.dayRolloverHour,
    energyUnit: user.energyUnit,
  };
}

/**
 * The door for command-line scripts, which have no session and no request.
 * Named by NOMNOM_USER_EMAIL.
 */
export async function actorForEmail(email = process.env.NOMNOM_USER_EMAIL): Promise<Actor>
{
  if (!email) {
    throw new ServiceError("UNAUTHORIZED", "NOMNOM_USER_EMAIL is not set");
  }
  const user = await db.user.findUnique({ where: { email } });
  if (!user) {
    throw new ServiceError("UNAUTHORIZED", `no account for ${email} — run \`pnpm db:seed\``);
  }
  return toActor(user);
}

/** Loads the settings the service layer needs. Used by both doors. */
export async function actorForUser(userId: string): Promise<Actor>
{
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new ServiceError("UNAUTHORIZED", "account no longer exists");
  }
  return toActor(user);
}

/**
 * The cookie door. `req` is optional because React Server Components read
 * headers from async context rather than passing a request around.
 */
export async function resolveActor(req?: Request): Promise<Actor>
{
  const headers = req?.headers ?? (await nextHeaders());
  const session = await auth.api.getSession({ headers });
  if (session?.user) {
    return actorForUser(session.user.id);
  }
  // Local convenience only: without it `pnpm dev` needs a browser session
  // before the Today page will render at all.
  if (process.env.NODE_ENV !== "production" && process.env.NOMNOM_DEV_ACTOR) {
    return actorForEmail();
  }
  throw new ServiceError("UNAUTHORIZED", "not signed in");
}
