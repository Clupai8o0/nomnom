import { SuggestRequest } from "@/lib/contract";
import { jsonRoute } from "@/lib/server/http";
import { suggestTargets } from "@/lib/services/profile";

export const POST = jsonRoute(SuggestRequest, (actor, input) => suggestTargets(actor, input));
