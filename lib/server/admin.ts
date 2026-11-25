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
  if (!isAdmin(user)) {
    throw new ServiceError("FORBIDDEN", "This account isn't an admin.");
  }
  return { userId: user.id, email: user.email };
}
