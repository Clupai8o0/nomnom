import { jsonRoute } from "@/lib/server/http";
import { getMe } from "@/lib/services/account";

export const GET = jsonRoute(null, getMe);
