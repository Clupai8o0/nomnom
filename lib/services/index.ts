/**
 * The service layer is the product.
 *
 * tRPC (`lib/server/routers`) and MCP (`app/api/mcp`) are both thin clients of
 * this module. A tool handler validates its input and calls one function from
 * here — if logic starts appearing in a handler, it belongs in this directory
 * instead, because the other front door needs it too.
 */

export * from "./types";
export { ServiceError } from "./errors";

export { searchFoods, lookupBarcode, getFood, isValidBarcode, normaliseSearchText } from "./foods";
export { getMyUsuals, getRecentFoods, getPersonalPortion } from "./history";
export { importBarcode } from "./off";
export { resolveGrams, computeNutrients, deriveConfidence } from "./units";
export { logMeal, correctEntry, deleteEntry, getEntry, listLowConfidence } from "./entries";
export { getDay, getRange } from "./day";
export { getTargets, setTargets } from "./targets";
export { logWeight, getWeightRange } from "./weight";
export { getMomentum } from "./momentum";
export { joinWaitlist, countWaitlist } from "./waitlist";
export { todayFor, localDateFor, addDays, eachDay } from "./time";
