/**
 * The landing page's only write, and the only service function with no Actor —
 * there is no account behind it and never will be.
 *
 * Two rules the front door must not have to know about:
 *
 *   - Signing up twice is not an error. The page says the same sentence either
 *     way, so nobody can use the form to find out who is already on the list.
 *   - The address is normalised here, not at the door, so `Me@Example.COM ` and
 *     `me@example.com` are one row however they arrive.
 */

import { db } from "@/lib/db";
import { invalid } from "./errors";

/** Deliberately loose: the only real test of an address is sending mail to it. */
const SHAPE = /^[^\s@]+@[^\s@.]+\.[^\s@]+$/;

const MAX_LENGTH = 254; // RFC 5321 — longer than this cannot be delivered anyway

export async function joinWaitlist(input: { email: string }): Promise<{ email: string }>
{
  const email = input.email.trim().toLowerCase();
  if (email.length === 0) {
    throw invalid("an email address, please");
  }
  if (email.length > MAX_LENGTH || !SHAPE.test(email)) {
    throw invalid("that doesn't look like an email address");
  }

  await db.waitlistSignup.upsert({
    where: { email },
    create: { email },
    // Nothing to change on a second visit; the row's createdAt is when they
    // first asked, which is the only thing the list is being kept to know.
    update: {},
  });

  return { email };
}

/** For the owner, from the command line. There is no screen for this. */
export async function countWaitlist(): Promise<number>
{
  return db.waitlistSignup.count();
}
