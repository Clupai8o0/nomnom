"use server";

/**
 * The landing page's door onto the service layer, and it obeys the same rule as
 * the other two: validate the input, call one service function, translate the
 * error. No logic lives here.
 *
 * A server action rather than a tRPC procedure because tRPC's context resolves
 * an Actor and this is the one write on the site made by a stranger — and
 * because a form that posts to the server works before any JavaScript arrives.
 */

import { z } from "zod";
import { joinWaitlist, ServiceError } from "@/lib/services";

export type WaitlistState =
  | { status: "idle" }
  | { status: "done"; email: string }
  | { status: "error"; message: string };

const input = z.object({
  email: z.string().min(1, "an email address, please").max(254),
  // A field no human can see or tab into. Bots fill every input they find, so
  // anything in here means the submission is not a person.
  website: z.string().max(0).optional(),
});

export async function join(_previous: WaitlistState, form: FormData): Promise<WaitlistState>
{
  const parsed = input.safeParse({
    email: form.get("email") ?? "",
    website: form.get("website") ?? "",
  });
  if (!parsed.success) {
    // The honeypot's failure is silent on purpose: telling a bot it was caught
    // only teaches whoever wrote it to stop filling that field.
    const email = String(form.get("email") ?? "").trim();
    return parsed.error.issues.some((i) => i.path[0] === "website")
      ? { status: "done", email }
      : { status: "error", message: parsed.error.issues[0].message };
  }
  if (parsed.data.website) {
    return { status: "done", email: parsed.data.email.trim() };
  }

  try {
    const { email } = await joinWaitlist({ email: parsed.data.email });
    return { status: "done", email };
  } catch (error) {
    if (error instanceof ServiceError) {
      return { status: "error", message: error.message };
    }
    return { status: "error", message: "Something broke at my end. Try again in a minute." };
  }
}
