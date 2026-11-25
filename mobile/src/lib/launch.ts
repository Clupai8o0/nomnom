/**
 * Launch wire types and /api/v1 account endpoints. Shapes match
 * docs/launch/contract.md until they land in lib/contract.ts.
 */

import type { ConfirmEmailResponse, EmailCodeSent } from "../../../lib/contract";
import { v1Call } from "./api";

export type UserRole = "USER" | "ADMIN";
export type EntitlementSource = "STORE" | "COMP" | "ADMIN";
export type FeatureStatus = "plus" | "waitlist";

export interface MeView {
  user: { id: string; email: string; name: string | null; role: UserRole; emailVerified: boolean };
  confirmEmail: boolean;
  plan: { plus: boolean; source: EntitlementSource | null; expiresAt: string | null };
  features: {
    key: string;
    title: string;
    blurb: string;
    status: FeatureStatus;
    unlocked: boolean;
    joined: boolean;
  }[];
  aiToday: { used: number; limit: number | null };
}

export function getMe(): Promise<MeView>
{
  return v1Call<MeView>("GET", "/me");
}

export function sendEmailCode(): Promise<EmailCodeSent>
{
  return v1Call<EmailCodeSent>("POST", "/email/code");
}

export function confirmEmail(code: string): Promise<ConfirmEmailResponse>
{
  return v1Call<ConfirmEmailResponse>("POST", "/email/confirm", { code });
}

export function deleteAccount(): Promise<{ ok: true }>
{
  return v1Call<{ ok: true }>("DELETE", "/account", { confirm: "DELETE" });
}

export function getWaitlist(): Promise<{ joined: string[] }>
{
  return v1Call<{ joined: string[] }>("GET", "/waitlist");
}

export function joinWaitlist(feature: string): Promise<{ joined: string[] }>
{
  return v1Call<{ joined: string[] }>("POST", "/waitlist", { feature });
}

export function waitlistFeatures(me: MeView | null): MeView["features"]
{
  return me?.features.filter((f) => f.status === "waitlist") ?? [];
}

export function plusFeatures(me: MeView | null): MeView["features"]
{
  return me?.features.filter((f) => f.status === "plus") ?? [];
}