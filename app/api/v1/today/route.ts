import { jsonRoute } from "@/lib/server/http";
import { getToday } from "@/lib/services/today";

export const GET = jsonRoute(null, getToday);
