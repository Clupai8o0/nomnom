import { JoinWaitlistRequest, type WaitlistView } from "@/lib/contract";
import { FEATURES, type FeatureKey } from "./plans";
import { invalid, notFound } from "./errors";
import type { Actor } from "./types";

export async function getWaitlist(actor: Actor): Promise<WaitlistView>
{
  const { db } = await import("@/lib/db");
  const entries = await db.waitlistEntry.findMany({ where: { userId: actor.userId }, orderBy: { createdAt: "asc" } });
  return { joined: entries.flatMap(({ feature }) => Object.hasOwn(FEATURES, feature) ? [feature as FeatureKey] : []) };
}

export async function joinWaitlist(actor: Actor, input: JoinWaitlistRequest): Promise<WaitlistView>
{
  const { feature } = JoinWaitlistRequest.parse(input);
  if (FEATURES[feature].status !== "waitlist") {
    throw invalid("This feature is already available with nomnom Plus.");
  }
  const { db } = await import("@/lib/db");
  const user = await db.user.findUnique({ where: { id: actor.userId } });
  if (!user) {
    throw notFound("User");
  }
  const email = user.email.toLowerCase();
  await db.waitlistEntry.upsert({
    where: { email_feature: { email, feature } },
    create: { email, feature, userId: actor.userId }, update: { userId: actor.userId },
  });
  return getWaitlist(actor);
}
