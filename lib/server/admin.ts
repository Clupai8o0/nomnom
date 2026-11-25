import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { isAdmin } from "@/lib/services/plans";
import { ServiceError, unauthorized } from "@/lib/services/errors";
import type { AdminActor } from "@/lib/services/admin-types";

export async function resolveAdmin(headers: Headers): Promise<AdminActor>
{
  const session = await auth.api.getSession({ headers });
  if (!session?.user) {
    throw unauthorized();
  }
  const user = await db.user.findUnique({ where: { id: session.user.id } });
  if (!user) {
    throw unauthorized();
  }
  // Both the session and the row must say verified: a squatter's session that
  // started before the owner's reset must not act as admin mid-request.
  if (!isAdmin({ ...user, emailVerified: session.user.emailVerified === true && user.emailVerified })) {
    throw new ServiceError("FORBIDDEN", "This account isn't an admin.");
  }
  return { userId: user.id, email: user.email };
}
