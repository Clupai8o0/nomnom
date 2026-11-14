import { AnalyzeMealRequest } from "@/lib/contract";
import { jsonRoute } from "@/lib/server/http";
import { analyzeMeal } from "@/lib/services/meals";

export const maxDuration = 60;
export const POST = jsonRoute(AnalyzeMealRequest, analyzeMeal);
