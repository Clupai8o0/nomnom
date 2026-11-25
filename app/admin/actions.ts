"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { grantComp, revokeComp, setRole } from "@/lib/services/admin";
import type { Role } from "@/lib/services/admin-types";
import { ServiceError } from "@/lib/services/errors";
import { resolveAdmin } from "@/lib/server/admin";

const roleSchema = z.enum(["USER", "ADMIN"]);

const grantSchema = z.object({
  userId: z.string().min(1),
  note: z.string().min(1).max(2000),
  expiresAt: z
    .string()
    .optional()
    .transform((value) => (value && value.length > 0 ? value : undefined)),
});

/**
 * The date field gives `YYYY-MM-DD`. Plus should last through that whole day
 * wherever the person is, so it ends when the day is over at UTC-12, the last
 * zone to finish it. `new Date("2026-12-01")` would end it at UTC midnight,
 * which is mid-morning in Melbourne and the day before in the Americas.
 */
function endOfDayEverywhere(date: string): Date
{
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return new Date(Number.NaN);
  }
  return new Date(`${date}T23:59:59.999-12:00`);
}

async function adminFromRequest(): Promise<Awaited<ReturnType<typeof resolveAdmin>>>
{
  return resolveAdmin(await headers());
}

export async function grantCompAction(formData: FormData): Promise<void>
{
  const parsed = grantSchema.safeParse({
    userId: formData.get("userId"),
    note: formData.get("note"),
    expiresAt: formData.get("expiresAt") ?? undefined,
  });
  if (!parsed.success) {
    throw new Error("Check the note and end date.");
  }
  const admin = await adminFromRequest();
  const expiresAt = parsed.data.expiresAt ? endOfDayEverywhere(parsed.data.expiresAt) : null;
  if (expiresAt && Number.isNaN(expiresAt.getTime())) {
    throw new Error("End date is not valid.");
  }
  await grantComp(admin, parsed.data.userId, parsed.data.note, expiresAt);
  revalidatePath(`/admin/users/${parsed.data.userId}`);
  revalidatePath("/admin/users");
  revalidatePath("/admin");
}

export async function revokeCompAction(formData: FormData): Promise<void>
{
  const userId = String(formData.get("userId") ?? "");
  if (!userId) {
    throw new Error("Missing user.");
  }
  const admin = await adminFromRequest();
  await revokeComp(admin, userId);
  revalidatePath(`/admin/users/${userId}`);
  revalidatePath("/admin/users");
  revalidatePath("/admin");
}

export async function setRoleAction(formData: FormData): Promise<void>
{
  const userId = String(formData.get("userId") ?? "");
  const roleRaw = formData.get("role");
  const roleParsed = roleSchema.safeParse(roleRaw);
  if (!userId || !roleParsed.success) {
    throw new Error("Pick a role.");
  }
  const admin = await adminFromRequest();
  try {
    await setRole(admin, userId, roleParsed.data as Role);
  } catch (e) {
    if (e instanceof ServiceError && e.code === "CONFLICT") {
      throw new Error(e.message);
    }
    throw e;
  }
  revalidatePath(`/admin/users/${userId}`);
  revalidatePath("/admin/users");
}