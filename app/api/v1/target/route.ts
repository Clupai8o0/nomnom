import { SetTargetRequest } from "@/lib/contract";
import { jsonRoute } from "@/lib/server/http";
import { setTarget } from "@/lib/services/targets";

export const PUT = jsonRoute(SetTargetRequest, (actor, input) => setTarget(actor, input.kcal, input.setByClinician));
