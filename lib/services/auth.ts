import { APIError } from "@better-auth/core/error";
import type { ValidateUserInfoSource, ValidateUserInfoResult } from "better-auth";
import { resetMail, sendMail } from "./mail";

export async function sendResetPassword({ user, url }: { user: { email: string }; url: string }): Promise<void>
{
  // The token only ever goes to our web page: a nomnom:// redirect could be
  // caught by another app that claims the scheme.
  const link = new URL(url);
  link.searchParams.set("callbackURL", "/reset-password");
  await sendMail({ to: user.email, ...resetMail(link.toString()) });
}

/**
 * The reset link proved the mailbox, so the email counts as verified. Sessions
 * go first, under the user lock, so a squatter's session never sees the
 * verified (possibly admin) account.
 */
export async function onPasswordReset({ user }: { user: { id: string } }): Promise<void>
{
  const { db } = await import("@/lib/db");
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "user" WHERE "id" = ${user.id} FOR UPDATE`;
    await tx.session.deleteMany({ where: { userId: user.id } });
    await tx.user.update({ where: { id: user.id }, data: { emailVerified: true } });
  });
}

export function verifiedProviderProfile(profile: { email_verified?: unknown }): { emailVerified: true }
{
  if (profile.email_verified !== true && profile.email_verified !== "true") {
    throw new APIError("FORBIDDEN", { code: "email_not_verified", message: "The provider must verify your email first." });
  }
  return { emailVerified: true };
}

export async function validateProviderUser({ user, source }: {
  user: { id?: string; email?: string; emailVerified?: boolean };
  source: ValidateUserInfoSource;
}): Promise<void | ValidateUserInfoResult>
{
  const providerId = source.oauth?.providerId;
  if (source.method !== "oauth" || (providerId !== "google" && providerId !== "apple")) {
    return;
  }
  if (user.emailVerified !== true) {
    return { error: "email_not_verified", errorDescription: "The provider must verify your email first." };
  }
  // A previous link may have committed before its cleanup failed. Retry before
  // Better Auth's returning-user path can mark the local email verified.
  if (source.action === "sign-in" && user.id && user.email) {
    await secureProviderAccount({ providerId, userId: user.id, email: user.email });
  }
}

export async function secureProviderAccount(account: { providerId: string; userId: string; email?: string }): Promise<void>
{
  if (account.providerId !== "google" && account.providerId !== "apple") {
    return;
  }
  const { db } = await import("@/lib/db");
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "user" WHERE "id" = ${account.userId} FOR UPDATE`;
    const user = await tx.user.findUnique({ where: { id: account.userId }, select: { email: true, emailVerified: true } });
    if (!user || user.emailVerified) {
      return;
    }
    if (account.email && account.email.toLowerCase() !== user.email.toLowerCase()) {
      throw new APIError("FORBIDDEN", { code: "email_does_not_match", message: "The provider email does not match this account." });
    }
    // A squatter may have registered this email first; the provider proves
    // ownership, so remove their password and sessions before issuing the new one.
    await tx.account.deleteMany({ where: { userId: account.userId, providerId: "credential" } });
    await tx.session.deleteMany({ where: { userId: account.userId } });
    await tx.user.update({ where: { id: account.userId }, data: { emailVerified: true } });
  });
}

type PasswordSessionContext = {
  path?: string;
  body?: unknown;
  context: { password: { verify: (input: { hash: string; password: string }) => Promise<boolean> } };
};

export async function guardPasswordChange(_account: unknown, context: {
  path?: string;
  body?: unknown;
  context: { session?: { user: { emailVerified: boolean } } | null };
} | null): Promise<void>
{
  // An unverified account may belong to a squatter. Its session snapshot stays
  // unverified even if the owner proves the email mid-request, so refusing here
  // stops a squatter's change from landing after the owner's reset or social
  // recovery. Unverified owners use "Forgot password?" instead; the apps never
  // call change-password.
  if (context?.path === "/change-password" && context.context.session?.user.emailVerified !== true) {
    throw new APIError("FORBIDDEN", { code: "email_not_verified", message: "Confirm your email first: reset your password, or sign in with Google or Apple." });
  }
}

export async function securePasswordSession(session: { id: string; userId: string }, context: PasswordSessionContext | null): Promise<void>
{
  if (context?.path !== "/sign-in/email" && context?.path !== "/change-password") {
    return;
  }
  const body = context.body as { password?: unknown; newPassword?: unknown } | undefined;
  const password = context.path === "/change-password" ? body?.newPassword : body?.password;
  const { db } = await import("@/lib/db");
  const valid = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "user" WHERE "id" = ${session.userId} FOR UPDATE`;
    const credential = await tx.account.findFirst({
      where: { userId: session.userId, accountId: session.userId, providerId: "credential", issuer: "local:credential" }, select: { password: true },
    });
    if (credential?.password && typeof password === "string"
      && await context.context.password.verify({ hash: credential.password, password })) {
      return true;
    }
    // Password verification can have started before provider recovery removed it.
    // Commit removal of the late session before rejecting the sign-in.
    await tx.session.deleteMany({ where: { id: session.id } });
    return false;
  });
  if (!valid) {
    throw new APIError("UNAUTHORIZED", { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" });
  }
}
