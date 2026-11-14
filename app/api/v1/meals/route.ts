import { LogMealRequest } from "@/lib/contract";
import { jsonRoute } from "@/lib/server/http";
import { logMeal } from "@/lib/services/meals";

export const POST = jsonRoute(LogMealRequest, logMeal, { glowupFlush: true });
