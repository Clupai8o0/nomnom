export type { Actor, IsoDate } from "./types";
export { ServiceError } from "./errors";
export { analyzeMeal, logMeal, updateMeal, deleteMeal, mealKcal, normalizeMealDraft } from "./meals";
export { readWeight, logWeight } from "./weight";
export { getToday } from "./today";
export { getProgress } from "./progress";
export { getTargetFor, setTarget } from "./targets";
export { suggestTargets, getProfile, saveProfile } from "./profile";
