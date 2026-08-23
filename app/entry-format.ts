/**
 * Presentation shared by the Today list, the review queue and the edit sheet.
 * Formatting only — anything that decides a number belongs in lib/services.
 */

import { ItemSource, Unit } from "@/lib/generated/prisma/enums";
import type { EntryDetail } from "@/lib/services";

/** Words, never colour alone — the same reason the meter has a label. */
export const SOURCE_LABEL: Record<ItemSource, string> = {
  [ItemSource.BARCODE]: "Scanned",
  [ItemSource.SEARCH]: "Matched",
  [ItemSource.USUAL]: "Usual",
  [ItemSource.MANUAL]: "Entered",
  [ItemSource.VISION]: "Estimated",
};

export const UNIT_LABEL: Record<Unit, string> = {
  [Unit.G]: "g",
  [Unit.ML]: "ml",
  [Unit.SERVING]: "serving",
  [Unit.PIECE]: "piece",
  [Unit.CUP]: "cup",
  [Unit.TBSP]: "tbsp",
  [Unit.TSP]: "tsp",
  [Unit.OZ]: "oz",
};

export function titleOf(entry: EntryDetail): string
{
  const names = entry.items.map((item) => item.name);
  if (names.length <= 2) {
    return names.join(" and ");
  }
  return `${names.slice(0, 2).join(", ")} +${names.length - 2}`;
}

export function timeOf(iso: string, timezone: string): string
{
  return new Intl.DateTimeFormat("en-AU", {
    timeZone: timezone,
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function dayOf(date: string, timezone: string): string
{
  return new Intl.DateTimeFormat("en-AU", {
    timeZone: timezone,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(`${date}T12:00:00Z`));
}
