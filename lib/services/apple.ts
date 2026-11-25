import { sign } from "node:crypto";
import { z } from "zod";
import type { AppleTokenRequest, AppleTokenResponse } from "@/lib/contract";
import type { Prisma } from "@/lib/generated/prisma/client";
import { ServiceError } from "./errors";
import type { Actor } from "./types";

export const APPLE_BUNDLE_ID = "com.clupai.nomnom";

export function appleRevokeEnabled(): boolean
{
  return Boolean(process.env.APPLE_TEAM_ID?.trim() && process.env.APPLE_KEY_ID?.trim() && process.env.APPLE_PRIVATE_KEY?.trim());
}

function clientSecret(): string
{
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "ES256", kid: process.env.APPLE_KEY_ID!.trim() })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({
    iss: process.env.APPLE_TEAM_ID!.trim(), iat: now, exp: now + 300,
    aud: "https://appleid.apple.com", sub: APPLE_BUNDLE_ID,
  })).toString("base64url");
  const body = `${header}.${payload}`;
  const signature = sign("sha256", Buffer.from(body), {
    key: process.env.APPLE_PRIVATE_KEY!.trim().replace(/\\n/g, "\n"), dsaEncoding: "ieee-p1363",
  });
  return `${body}.${signature.toString("base64url")}`;
}

export async function storeAppleToken(actor: Actor, input: AppleTokenRequest): Promise<AppleTokenResponse>
{
  if (!appleRevokeEnabled()) {
    return { ok: true, stored: false };
  }
  const { db } = await import("@/lib/db");
  const accounts = await db.account.findMany({ where: { userId: actor.userId, providerId: "apple" }, select: { id: true, accountId: true } });
  if (accounts.length === 0) {
    return { ok: true, stored: false };
  }
  let tokens: { refresh_token: string; id_token: string };
  let account: (typeof accounts)[number] | undefined;
  try {
    const response = await fetch("https://appleid.apple.com/auth/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: APPLE_BUNDLE_ID, client_secret: clientSecret(), code: input.authorizationCode, grant_type: "authorization_code" }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      throw new Error("Apple exchange failed.");
    }
    tokens = z.object({ refresh_token: z.string().min(1), id_token: z.string().min(1) }).parse(await response.json());
    // Apple returned this token directly over TLS; bind it to the signed-in account.
    const claims = z.object({ sub: z.string().min(1) }).parse(JSON.parse(Buffer.from(tokens.id_token.split(".")[1], "base64url").toString()));
    account = accounts.find((row) => row.accountId === claims.sub);
    if (!account) {
      throw new ServiceError("FORBIDDEN", "This Apple sign-in belongs to another account.");
    }
  } catch (error) {
    if (error instanceof ServiceError) {
      throw error;
    }
    throw new ServiceError("INVALID_INPUT", "Apple sign-in code could not be exchanged.");
  }
  // Save under the user lock that account deletion takes: either deletion
  // sees this token and revokes it, or the user is already gone and we do.
  let saved = false;
  try {
    saved = await db.$transaction(async (tx) => {
      const user = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "user" WHERE "id" = ${actor.userId} FOR UPDATE`;
      if (user.length === 0) {
        return false;
      }
      await tx.account.update({ where: { id: account.id }, data: { refreshToken: tokens.refresh_token } });
      return true;
    });
  } catch {
    // Prisma errors can include arguments containing the refresh token.
    throw new Error("Apple sign-in could not be saved.");
  }
  if (!saved) {
    await revokeAppleTokens([tokens.refresh_token]);
    return { ok: true, stored: false };
  }
  return { ok: true, stored: true };
}

/** The user's Apple refresh tokens; call under the user lock before deleting them. */
export async function appleRefreshTokens(tx: Prisma.TransactionClient, userId: string): Promise<string[]>
{
  const accounts = await tx.account.findMany({ where: { userId, providerId: "apple", refreshToken: { not: null } }, select: { refreshToken: true } });
  return accounts.flatMap((row) => (row.refreshToken ? [row.refreshToken] : []));
}

/** Best effort: logs a short line per failure and never throws. */
export async function revokeAppleTokens(refreshTokens: string[]): Promise<void>
{
  if (!appleRevokeEnabled()) {
    return;
  }
  for (const refreshToken of refreshTokens) {
    try {
      const response = await fetch("https://appleid.apple.com/auth/revoke", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: APPLE_BUNDLE_ID, client_secret: clientSecret(), token: refreshToken, token_type_hint: "refresh_token" }),
        signal: AbortSignal.timeout(5_000),
      });
      if (!response.ok) {
        throw new Error("Apple revocation failed.");
      }
    } catch {
      console.error("Apple token revocation failed.");
    }
  }
}
