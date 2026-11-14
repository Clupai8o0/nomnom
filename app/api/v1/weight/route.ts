import { LogWeightRequest } from "@/lib/contract";
import { jsonRoute } from "@/lib/server/http";
import { logWeight } from "@/lib/services/weight";

export const POST = jsonRoute(LogWeightRequest, logWeight, { glowupFlush: true });
