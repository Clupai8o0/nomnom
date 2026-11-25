import { z } from "zod";
import type { Prisma } from "@/lib/generated/prisma/client";

const RevenueCatPayload = z.object({
  event: z.object({
    id: z.string().min(1),
    type: z.string().min(1),
    app_user_id: z.string().optional(),
    original_app_user_id: z.string().optional(),
    aliases: z.array(z.string()).optional(),
    transferred_from: z.array(z.string()).optional(),
    transferred_to: z.array(z.string()).optional(),
  }).passthrough(),
}).passthrough();

const DateString = z.string().refine((value) => Number.isFinite(Date.parse(value)));
const Purchase = z.object({ store: z.string().nullish(), purchase_date: DateString.nullish() });
const PlusEntitlement = z.object({
  expires_date: DateString.nullable(),
  grace_period_expires_date: DateString.nullish(),
  product_identifier: z.string(),
  purchase_date: DateString.nullish(),
});
const SubscriberResponse = z.object({
  subscriber: z.object({
    // Only `plus` decides access. Other or future entitlements (promos without
    // a product id, say) pass through unchecked so they cannot block Plus.
    entitlements: z.object({ plus: PlusEntitlement.optional() }).passthrough(),
    subscriptions: z.record(z.string(), Purchase).optional(),
    non_subscriptions: z.record(z.string(), z.array(Purchase)).optional(),
  }),
});

function userIdentities(event: z.infer<typeof RevenueCatPayload>["event"]): string[]
{
  return [...new Set([
    event.app_user_id, event.original_app_user_id, ...(event.aliases ?? []),
    ...(event.transferred_from ?? []), ...(event.transferred_to ?? []),
  ].filter((id): id is string => typeof id === "string" && id.length > 0 && !id.startsWith("$RCAnonymousID:")))];
}

/**
 * Serialises billing work per user, not globally: a slow RevenueCat call for
 * one person must not queue every other webhook and account deletion behind it.
 * Callers in one transaction lock users in sorted order so two of them cannot
 * deadlock.
 */
export async function lockBillingFor(tx: Prisma.TransactionClient, userIds: string[]): Promise<void>
{
  for (const id of [...new Set(userIds)].sort()) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`nomnom:billing:user:${id}`}))`;
  }
}

async function fetchSubscriber(userId: string, apiKey: string)
{
  const response = await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(userId)}`, {
    headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(8_000), cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(`RevenueCat subscriber request failed (${response.status}).`);
  }
  const parsed = SubscriberResponse.safeParse(await response.json());
  if (!parsed.success) {
    // A malformed upstream response must be retried, not treated as bad webhook JSON.
    throw new Error("Invalid RevenueCat subscriber response.");
  }
  return parsed.data.subscriber;
}

async function reconcileSubscriber(tx: Prisma.TransactionClient, userId: string, subscriber: z.infer<typeof SubscriberResponse>["subscriber"], now: Date): Promise<void>
{
  const plus = subscriber.entitlements.plus;
  const expiresAt = plus?.expires_date == null ? null : new Date(Math.max(
    Date.parse(plus.expires_date), plus.grace_period_expires_date ? Date.parse(plus.grace_period_expires_date) : 0,
  ));
  const where = { userId, key: "plus", source: "STORE" as const };
  if (!plus || (expiresAt !== null && expiresAt <= now)) {
    await tx.entitlement.updateMany({ where, data: { revokedAt: now } });
    return;
  }
  const purchases = subscriber.non_subscriptions?.[plus.product_identifier] ?? [];
  purchases.sort((a, b) => Date.parse(b.purchase_date ?? "") - Date.parse(a.purchase_date ?? ""));
  const store = subscriber.subscriptions?.[plus.product_identifier]?.store ?? purchases[0]?.store ?? null;
  const data = { expiresAt, revokedAt: null, productId: plus.product_identifier, store };
  await tx.entitlement.upsert({
    where: { userId_key_source: where }, create: { ...where, ...data }, update: data,
  });
}

export async function applyRevenueCatEvent(payload: unknown): Promise<void>
{
  const parsed = RevenueCatPayload.parse(payload);
  const { event } = parsed;
  const apiKey = process.env.REVENUECAT_API_KEY;
  if (!apiKey) {
    throw new Error("REVENUECAT_API_KEY is not set.");
  }
  const { db } = await import("@/lib/db");
  await db.$transaction(async (tx) => {
    const identities = userIdentities(event);
    // Fetch under per-event and per-user locks (shared with account deletion)
    // so concurrent deliveries cannot commit an older subscriber snapshot
    // after a newer one, and a duplicate delivery waits and then sees the first.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`nomnom:billing:event:${event.id}`}))`;
    await lockBillingFor(tx, identities);
    if (await tx.billingEvent.findUnique({ where: { id: event.id } })) {
      return;
    }
    const users = await tx.user.findMany({ where: { id: { in: identities } }, select: { id: true } });
    const subscribers = await Promise.all(users.map(async ({ id }) => ({ id, subscriber: await fetchSubscriber(id, apiKey) })));
    const now = new Date();
    for (const { id, subscriber } of subscribers) {
      await reconcileSubscriber(tx, id, subscriber, now);
    }
    const known = new Set(users.map(({ id }) => id));
    const auditIds = event.type === "TRANSFER" ? [...(event.transferred_to ?? []), ...identities] : identities;
    await tx.billingEvent.create({ data: {
      id: event.id, userId: auditIds.find((id) => known.has(id)) ?? null, type: event.type, payload: parsed as Prisma.InputJsonValue,
    } });
  }, { timeout: 30_000 });
}
