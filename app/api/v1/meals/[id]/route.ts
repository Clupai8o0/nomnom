import { UpdateMealRequest } from "@/lib/contract";
import { jsonRoute } from "@/lib/server/http";
import { deleteMeal, updateMeal } from "@/lib/services/meals";

export const PATCH = jsonRoute(UpdateMealRequest, (actor, input, id) => updateMeal(actor, id, input), { glowupFlush: true });
export const DELETE = jsonRoute(null, (actor, _input, id) => deleteMeal(actor, id), { glowupFlush: true });
