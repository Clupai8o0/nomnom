import type { Entitlement } from "@/lib/generated/prisma/client";
import type { Plan } from "./admin-types";
import { notFound, ServiceError } from "./errors";

export const FEATURES = {
  sync: { status: "plus", title: "Sync", blurb: "Send meals and weights to Apple Health, Health Connect and Glow Up." },
  mcp: { status: "plus", title: "Connect to Claude", blurb: "Log and ask about your day from Claude or ChatGPT." },
  coach: { status: "waitlist", title: "Coach", blurb: "A weekly read of your trend and one thing to try." },
  voice: { status: "waitlist", title: "Say it", blurb: "Log a meal by talking." },
  label: { status: "waitlist", title: "Read the label", blurb: "Snap a nutrition panel or barcode for an exact number." },
  insights: { status: "waitlist", title: "Patterns", blurb: "Which days and meals move your weight." },
} as const;
export type FeatureKey = keyof typeof FEATURES;

export function adminEmails(): string[]
{
  return (process.env.NOMNOM_ADMIN_EMAILS ?? "").split(",").map((email) => email.trim().toLowerCase()).filter(Boolean);
}

export function isAdmin(user: { role: string; email: string; emailVerified: boolean }): boolean
{
  return user.role === "ADMIN" || (user.emailVerified === true && adminEmails().includes(user.email.toLowerCase()));
}

/** Shared by the account view and admin lists, with one plan per user. */
export function planForUser(user: { role: string; email: string; emailVerified: boolean; entitlements: Pick<Entitlement, "key" | "source" | "expiresAt" | "revokedAt">[] }, now = new Date()): Plan
{
  if (isAdmin(user)) {
    return { plus: true, source: "ADMIN", expiresAt: null };
  }
  const active = user.entitlements.filter((e) => e.key === "plus" && e.revokedAt === null
    && (e.expiresAt === null || e.expiresAt > now));
  // Prefer the longest grant so revoking or expiring another never hides access.
  active.sort((a, b) => (b.expiresAt?.getTime() ?? Infinity) - (a.expiresAt?.getTime() ?? Infinity)
    || a.source.localeCompare(b.source));
  const grant = active[0];
  return grant ? { plus: true, source: grant.source, expiresAt: grant.expiresAt?.toISOString() ?? null }
    : { plus: false, source: null, expiresAt: null };
}

export async function getPlan(userId: string): Promise<Plan>
{
  const { db } = await import("@/lib/db");
  const user = await db.user.findUnique({ where: { id: userId }, include: { entitlements: true } });
  if (!user) {
    throw notFound("User");
  }
  return planForUser(user);
}

export async function requirePlus(actor: { userId: string }): Promise<void>
{
  if (!(await getPlan(actor.userId)).plus) {
    throw new ServiceError("FORBIDDEN", "This is part of nomnom Plus.");
  }
}
