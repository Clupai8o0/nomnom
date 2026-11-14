import { db } from "@/lib/db";
import { auth } from "@/lib/auth";
import { ServiceError } from "@/lib/services/errors";
import { syncTimezone } from "@/lib/services/timezone";
import type { Actor } from "@/lib/services/types";

function toActor(user: { id: string; timezone: string; dayRolloverHour: number }): Actor
{
  return { userId: user.id, timezone: user.timezone, dayRolloverHour: user.dayRolloverHour };
}

export async function actorForEmail(email = process.env.NOMNOM_USER_EMAIL): Promise<Actor>
{
  if (!email) {
    throw new ServiceError("UNAUTHORIZED", "NOMNOM_USER_EMAIL is not set");
  }
  const user = await db.user.findUnique({ where: { email } });
  if (!user) {
    throw new ServiceError("UNAUTHORIZED", "Account not found. Run pnpm db:seed.");
  }
  return toActor(user);
}

export async function resolveActor(req: Request): Promise<Actor>
{
  const session = await auth.api.getSession({ headers: req.headers });
  if (session?.user) {
    const user = await db.user.findUnique({ where: { id: session.user.id } });
    if (user) {
      return syncTimezone(toActor(user), req.headers.get("X-Timezone"));
    }
  }
  if (process.env.NODE_ENV !== "production" && process.env.NOMNOM_DEV_ACTOR === "1") {
    return syncTimezone(await actorForEmail(), req.headers.get("X-Timezone"));
  }
  throw new ServiceError("UNAUTHORIZED", "Not signed in.");
}
