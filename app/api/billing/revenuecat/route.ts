import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { applyRevenueCatEvent } from "@/lib/services/billing";

export async function POST(req: Request): Promise<Response>
{
  const headers = { "Cache-Control": "no-store" };
  const secret = process.env.REVENUECAT_WEBHOOK_SECRET;
  if (!secret) {
    return Response.json({ ok: false }, { status: 503, headers });
  }
  const expected = Buffer.from(`Bearer ${secret}`);
  const provided = Buffer.from(req.headers.get("Authorization") ?? "");
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return Response.json({ ok: false }, { status: 401, headers });
  }
  if (process.env.NODE_ENV === "production" && !process.env.REVENUECAT_API_KEY) {
    return Response.json({ ok: false }, { status: 503, headers });
  }
  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return Response.json({ ok: false }, { status: 400, headers });
  }
  try {
    await applyRevenueCatEvent(payload);
    return Response.json({ ok: true }, { headers });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return Response.json({ ok: false }, { status: 400, headers });
    }
    console.error("Billing webhook failed", error);
    return Response.json({ ok: false }, { status: 500, headers });
  }
}
