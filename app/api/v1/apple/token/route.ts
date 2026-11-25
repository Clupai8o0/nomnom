import { AppleTokenRequest } from "@/lib/contract";
import { jsonRoute } from "@/lib/server/http";
import { storeAppleToken } from "@/lib/services/apple";

export const POST = jsonRoute(AppleTokenRequest, storeAppleToken);
