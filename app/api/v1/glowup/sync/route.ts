import { jsonRoute } from "@/lib/server/http";
import { syncGlowup } from "@/lib/services/glowup";

export const POST = jsonRoute(null, (actor) => syncGlowup(actor), { glowupFlush: true });