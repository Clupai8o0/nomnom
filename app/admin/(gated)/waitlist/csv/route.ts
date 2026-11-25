import { waitlistCsv } from "@/lib/services/admin";
import { resolveAdmin } from "@/lib/server/admin";
import { ServiceError } from "@/lib/services/errors";

export async function GET(request: Request)
{
  let admin;
  try {
    admin = await resolveAdmin(request.headers);
  } catch (e) {
    if (e instanceof ServiceError && e.code === "UNAUTHORIZED") {
      return new Response("Unauthorized", { status: 401 });
    }
    if (e instanceof ServiceError && String(e.code) === "FORBIDDEN") {
      return new Response("Forbidden", { status: 403 });
    }
    throw e;
  }

  const { searchParams } = new URL(request.url);
  const feature = searchParams.get("feature") ?? undefined;
  const csv = await waitlistCsv(admin, feature);

  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="waitlist.csv"',
      // Email addresses: never cached by the browser or anything in between.
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}