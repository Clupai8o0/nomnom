import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { resolveAdmin } from "@/lib/server/admin";
import type { AdminActor } from "@/lib/services/admin-types";
import { ServiceError } from "@/lib/services/errors";

/**
 * The admin for a page or layout. Signed out goes to sign-in; signed in but not
 * an admin gives null, so the caller shows the forbidden gate. Layouts don't
 * re-run on client navigation, so every page calls this itself.
 */
export async function pageAdmin(): Promise<AdminActor | null>
{
  try {
    return await resolveAdmin(await headers());
  } catch (error) {
    if (error instanceof ServiceError && error.code === "UNAUTHORIZED") {
      redirect("/admin/sign-in");
    }
    if (error instanceof ServiceError && error.code === "FORBIDDEN") {
      return null;
    }
    throw error;
  }
}
