/**
 * What the next log is worth, so the buttons can say so before you tap.
 * Mirrors the day rule in lib/services/progress.ts: 10 per meal up to five,
 * 10 for a weigh-in, and 10 more on a day with both. The server stays the
 * judge; this is only the preview, and it is 0 when a log would earn nothing.
 */

import type { TodayView } from "./api";

const MEALS_THAT_COUNT = 5;

function todayCounts(today: TodayView | null): { meals: number; weighed: boolean }
{
  const day = today?.progress.last7[today.progress.last7.length - 1];
  return { meals: day?.meals ?? 0, weighed: day?.weighed ?? false };
}

export function nextMealXp(today: TodayView | null): number
{
  const { meals, weighed } = todayCounts(today);
  if (meals >= MEALS_THAT_COUNT) {
    return 0;
  }
  return 10 + (meals === 0 && weighed ? 10 : 0);
}

export function nextWeighXp(today: TodayView | null): number
{
  const { meals, weighed } = todayCounts(today);
  if (weighed) {
    return 0;
  }
  return 10 + (meals >= 1 ? 10 : 0);
}
