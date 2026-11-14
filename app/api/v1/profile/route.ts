import { SaveProfileRequest } from "@/lib/contract";
import { jsonRoute } from "@/lib/server/http";
import { getProfile, saveProfile } from "@/lib/services/profile";

export const GET = jsonRoute(null, (actor) => getProfile(actor));
export const PUT = jsonRoute(SaveProfileRequest, (actor, input) => saveProfile(actor, input));
