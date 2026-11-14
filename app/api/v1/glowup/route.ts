import { ConnectGlowupRequest } from "@/lib/contract";
import { jsonRoute } from "@/lib/server/http";
import { connectGlowup, disconnectGlowup, getGlowupStatus } from "@/lib/services/glowup";

export const POST = jsonRoute(ConnectGlowupRequest, (actor, input) => connectGlowup(actor, input), { glowupFlush: true });
export const GET = jsonRoute(null, (actor) => getGlowupStatus(actor));
export const DELETE = jsonRoute(null, (actor) => disconnectGlowup(actor));