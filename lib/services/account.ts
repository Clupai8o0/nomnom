import { DeleteAccountRequest, type MeView } from "@/lib/contract";
import { appleRefreshTokens, revokeAppleTokens } from "./apple";
import { lockBillingFor } from "./billing";
import { notFound } from "./errors";
import { mailEnabled } from "./mail";
import { FEATURES, isAdmin, planForUser, type FeatureKey } from "./plans";
import { getWaitlist } from "./waitlist";
import { aiUsageToday } from "./usage";
import type { Actor } from "./types";

export async function getMe(actor: Actor): Promise<MeView>
{
  const { db } = await import("@/lib/db");
  const user = await db.user.findUnique({ where: { id: actor.userId }, include: { entitlements: true } });
  if (!user) {
    throw notFound("User");
  }
  const plan = planForUser(user);
  const [{ joined }, aiToday] = await Promise.all([getWaitlist(actor), aiUsageToday(actor, isAdmin(user))]);
  return {
    user: { id: user.id, email: user.email, name: user.name, role: user.role, emailVerified: user.emailVerified },
    confirmEmail: !user.emailVerified && mailEnabled(),
    plan,
    features: (Object.keys(FEATURES) as FeatureKey[]).map((key) => ({
      key, ...FEATURES[key], unlocked: FEATURES[key].status === "plus" && plan.plus, joined: joined.includes(key),
    })),
    aiToday,
  };
}

export async function deleteAccount(actor: Actor, input: DeleteAccountRequest): Promise<{ ok: true }>
{
  DeleteAccountRequest.parse(input);
  const { db } = await import("@/lib/db");
  const appleTokens = await db.$transaction(async (tx) => {
    // Same per-user lock as the RevenueCat webhook, so a renewal cannot
    // recreate Plus for an account mid-deletion.
    await lockBillingFor(tx, [actor.userId]);
    const locked = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "user" WHERE "id" = ${actor.userId} FOR UPDATE`;
    // A second tap, or another device, already deleted it: the outcome is the same.
    if (locked.length === 0) {
      return [];
    }
    // Read under the lock, so a token saved at the same moment is not missed.
    const tokens = await appleRefreshTokens(tx, actor.userId);
    // BillingEvent has a scalar userId in the fixed schema, so clear it explicitly.
    await tx.billingEvent.deleteMany({ where: { userId: actor.userId } });
    // Verification has no user foreign key to cascade on deletion.
    await tx.verification.deleteMany({ where: { identifier: `nomnom-email-code:${actor.userId}` } });
    await tx.user.deleteMany({ where: { id: actor.userId } });
    return tokens;
  }, { timeout: 30_000 });
  // Apple asks apps to revoke on deletion. Network stays outside the lock.
  try {
    await revokeAppleTokens(appleTokens);
  } catch {
    console.error("Apple token revocation failed.");
  }
  return { ok: true };
}
