import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import type { ConfirmEmailRequest, ConfirmEmailResponse, EmailCodeSent } from "@/lib/contract";
import type { Prisma } from "@/lib/generated/prisma/client";
import { baseUrl } from "@/lib/site";
import { invalid, ServiceError, unauthorized } from "./errors";
import { codeMail, mailEnabled, sendMail } from "./mail";
import type { Actor } from "./types";

const DAY_MS = 86_400_000;
const CODE_MS = 600_000;
const COOLDOWN_MS = 60_000;
type CodeState = { hash: string; codeExpiresAt: string; attempts: number; sends: string[] };

function identifierFor(userId: string): string
{
  return `nomnom-email-code:${userId}`;
}

function hashCode(userId: string, code: string): Buffer
{
  return createHmac("sha256", process.env.BETTER_AUTH_SECRET!).update(`${userId}:${code}`).digest();
}

async function lockUser(tx: Prisma.TransactionClient, userId: string)
{
  await tx.$queryRaw`SELECT "id" FROM "user" WHERE "id" = ${userId} FOR UPDATE`;
  const user = await tx.user.findUnique({ where: { id: userId }, select: { email: true, emailVerified: true } });
  if (!user) {
    throw unauthorized();
  }
  return user;
}

export async function sendEmailCode(actor: Actor): Promise<EmailCodeSent>
{
  const { db } = await import("@/lib/db");
  const result = await db.$transaction<EmailCodeSent | { email: string; code: string }>(async (tx) => {
    const user = await lockUser(tx, actor.userId);
    if (user.emailVerified) {
      return { verified: true, sent: false, retryAfterSeconds: 0 };
    }
    if (!mailEnabled()) {
      throw new ServiceError("FORBIDDEN", "Email codes are off on this server.");
    }
    const now = new Date();
    const identifier = identifierFor(actor.userId);
    const row = await tx.verification.findFirst({ where: { identifier } });
    const state: CodeState | null = row && row.expiresAt > now ? JSON.parse(row.value) : null;
    const sends = state?.sends.filter((sent) => Date.parse(sent) > now.getTime() - DAY_MS) ?? [];
    const lastSend = sends.at(-1);
    const remaining = lastSend ? Date.parse(lastSend) + COOLDOWN_MS - now.getTime() : 0;
    if (remaining > 0) {
      return { verified: false, sent: false, retryAfterSeconds: Math.ceil(remaining / 1000) };
    }
    if (sends.length >= 5) {
      throw new ServiceError("RATE_LIMITED", "Too many codes today. Try again tomorrow.");
    }
    const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
    const next: CodeState = {
      hash: hashCode(actor.userId, code).toString("hex"), codeExpiresAt: new Date(now.getTime() + CODE_MS).toISOString(),
      attempts: 0, sends: [...sends, now.toISOString()],
    };
    await tx.verification.deleteMany({ where: { identifier } });
    await tx.verification.create({ data: {
      identifier, value: JSON.stringify(next), expiresAt: new Date(now.getTime() + DAY_MS), createdAt: now, updatedAt: now,
    } });
    return { email: user.email, code };
  });
  if (!("code" in result)) {
    return result;
  }
  // Delivery stays outside the lock; failed sends still count toward the limits.
  try {
    await sendMail({ to: result.email, ...codeMail(result.code, `${baseUrl()}/forgot-password`) });
  } catch {
    throw new ServiceError("AI_UNAVAILABLE", "Couldn't send the email. Try again in a minute.");
  }
  return { verified: false, sent: true, retryAfterSeconds: 60 };
}

export async function confirmEmailCode(actor: Actor, input: ConfirmEmailRequest): Promise<ConfirmEmailResponse>
{
  const { db } = await import("@/lib/db");
  const error = await db.$transaction(async (tx) => {
    const user = await lockUser(tx, actor.userId);
    if (user.emailVerified) {
      return null;
    }
    const now = new Date();
    const identifier = identifierFor(actor.userId);
    const row = await tx.verification.findFirst({ where: { identifier } });
    const state: CodeState | null = row && row.expiresAt > now ? JSON.parse(row.value) : null;
    if (!state || Date.parse(state.codeExpiresAt) <= now.getTime() || state.attempts >= 5) {
      return invalid("That code has expired. Send a new one.");
    }
    const expected = Buffer.from(state.hash, "hex");
    const actual = hashCode(actor.userId, input.code);
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      state.attempts++;
      // Keep sends even when the code is burned, so it cannot reset the cap.
      await tx.verification.update({ where: { id: row!.id }, data: { value: JSON.stringify(state), updatedAt: now } });
      if (state.attempts >= 5) {
        return new ServiceError("RATE_LIMITED", "Too many tries. Send a new code.");
      }
      return invalid(`That code isn't right. ${5 - state.attempts} tries left.`);
    }
    await tx.user.update({ where: { id: actor.userId }, data: { emailVerified: true } });
    await tx.verification.deleteMany({ where: { identifier } });
    return null;
  });
  // Throw after commit so wrong guesses keep their attempt count.
  if (error) {
    throw error;
  }
  return { verified: true };
}
