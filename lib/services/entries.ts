/**
 * The ledger. Everything here is written once and only ever corrected — never
 * silently recomputed, because a food diary is an accounting record.
 *
 * The macro numbers are SNAPSHOT onto each item at log time. Re-running the
 * USDA or Open Food Facts import must never rewrite a day you already logged.
 */

import { db } from "@/lib/db";
import { Confidence, ItemSource, Prisma } from "@/lib/generated/prisma/client";
import { invalid, notFound } from "./errors";
import { toCandidate, toEntryDetail, type EntryRow, type FoodRow } from "./mappers";
import { personalMedians } from "./history";
import { computeNutrients, deriveConfidence, resolveGrams, worseOf } from "./units";
import { localDateFor, toDateColumn } from "./time";
import { getDay } from "./day";
import type {
  Actor,
  EntryDetail,
  EntryPatch,
  IsoDate,
  LogItemInput,
  LogMealInput,
  LogMealResult,
} from "./types";

/** Stamped on every entry so a future parser can find and re-read old rows. */
export const PARSER_VERSION = "v1";

/** Most- to least-trusted; an entry inherits its weakest item. */
const TRUST: ItemSource[] = [
  ItemSource.BARCODE,
  ItemSource.SEARCH,
  ItemSource.USUAL,
  ItemSource.MANUAL,
  ItemSource.VISION,
];

type PreparedItem = {
  existingId?: string;
  data: Omit<Prisma.EntryItemUncheckedCreateInput, "entryId">;
};

async function prepareItems(
  actor: Actor,
  items: LogItemInput[],
  hint: Confidence | undefined,
  carryIds: Array<string | undefined> = [],
): Promise<{ prepared: PreparedItem[]; warnings: string[] }>
{
  if (items.length === 0) {
    throw invalid("an entry needs at least one item");
  }

  const foodIds = [...new Set(items.map((i) => i.foodId).filter((id): id is string => Boolean(id)))];
  const [foods, medians] = await Promise.all([
    foodIds.length > 0
      ? db.food.findMany({ where: { id: { in: foodIds } }, include: { portions: true } })
      : Promise.resolve([]),
    personalMedians(actor, foodIds),
  ]);
  const byId = new Map(foods.map((f) => [f.id, toCandidate(f as FoodRow)]));

  const warnings: string[] = [];
  const prepared = items.map((item, position) => {
    if (!item.foodId && !item.freeText) {
      throw invalid("each item needs either a foodId or freeText");
    }
    const food = item.foodId ? byId.get(item.foodId) ?? null : null;
    if (item.foodId && !food) {
      throw notFound(`food ${item.foodId}`);
    }

    const median = item.foodId ? medians.get(item.foodId)?.medianGrams ?? null : null;
    const resolution = resolveGrams({
      food,
      quantity: item.quantity,
      unit: item.unit,
      personalMedianGrams: median,
    });

    const label = food?.name ?? item.freeText ?? "item";
    if (resolution.grams === null) {
      warnings.push(`${label}: ${resolution.reason} — logged with no weight, fix it when you can`);
    }
    if (!food) {
      warnings.push(`${label}: no matching food, so it contributes no calories yet`);
    }

    const grams = resolution.grams;
    const nutrients = food && grams !== null ? computeNutrients(food.per100g, grams) : null;
    const confidence = deriveConfidence({ source: item.source, via: resolution.via, hint });

    return {
      existingId: carryIds[position],
      data: {
        position,
        foodId: item.foodId ?? null,
        freeText: item.freeText ?? null,
        quantityInput: item.quantity,
        unitInput: item.unit,
        grams,
        conversionSource: resolution.via === "UNRESOLVED" ? "UNRESOLVED" : resolution.via,
        needsResolution: grams === null || !food,
        source: item.source,
        confidence: grams === null || !food ? Confidence.LOW : confidence,
        energyKcal: nutrients?.energyKcal ?? 0,
        protein: nutrients?.protein ?? 0,
        carbs: nutrients?.carbs ?? 0,
        fat: nutrients?.fat ?? 0,
        fiber: nutrients?.fiber ?? null,
        nutrients: nutrients?.extra ? (nutrients.extra as Prisma.InputJsonValue) : Prisma.JsonNull,
      },
    } satisfies PreparedItem;
  });

  return { prepared, warnings };
}

function entryLevel(prepared: PreparedItem[], hint?: Confidence)
{
  const source = prepared
    .map((p) => p.data.source as ItemSource)
    .reduce((worst, s) => (TRUST.indexOf(s) > TRUST.indexOf(worst) ? s : worst), TRUST[0]);
  let confidence = prepared
    .map((p) => p.data.confidence as Confidence)
    .reduce((worst, c) => worseOf(worst, c), Confidence.EXACT);
  if (hint) {
    confidence = worseOf(confidence, hint);
  }
  return { source, confidence };
}

async function result(actor: Actor, entryId: string, date: IsoDate, warnings: string[]): Promise<LogMealResult>
{
  const [entry, day] = await Promise.all([getEntry(actor, entryId), getDay(actor, date)]);
  if (!entry) {
    throw notFound("entry");
  }
  return { entry, day, momentum: day.momentum, warnings };
}

export async function logMeal(actor: Actor, input: LogMealInput): Promise<LogMealResult>
{
  if (!input.rawInput?.trim()) {
    throw invalid("rawInput is required — it is what makes an entry re-parseable later");
  }

  if (input.clientRequestId) {
    const existing = await db.entry.findUnique({ where: { clientRequestId: input.clientRequestId } });
    if (existing && existing.userId === actor.userId) {
      return result(actor, existing.id, existing.localDate.toISOString().slice(0, 10), []);
    }
  }

  const occurredAt = input.occurredAt ? new Date(input.occurredAt) : new Date();
  if (Number.isNaN(occurredAt.getTime())) {
    throw invalid("occurredAt is not a valid timestamp");
  }
  const localDate = localDateFor(actor, occurredAt);

  const { prepared, warnings } = await prepareItems(actor, input.items, input.confidenceHint);
  const { source, confidence } = entryLevel(prepared, input.confidenceHint);

  const entry = await db.entry.create({
    data: {
      userId: actor.userId,
      occurredAt,
      localDate: toDateColumn(localDate),
      mealType: input.mealType ?? null,
      rawInput: input.rawInput,
      photoNote: input.photoNote ?? null,
      parserVersion: PARSER_VERSION,
      source,
      confidence,
      clientRequestId: input.clientRequestId ?? null,
      items: { create: prepared.map((p) => p.data) },
    },
  });

  return result(actor, entry.id, localDate, warnings);
}

export async function getEntry(actor: Actor, entryId: string): Promise<EntryDetail | null>
{
  const entry = await db.entry.findFirst({
    where: { id: entryId, userId: actor.userId, deletedAt: null },
    include: { items: { include: { food: true } } },
  });
  return entry ? toEntryDetail(entry as EntryRow) : null;
}

export async function correctEntry(
  actor: Actor,
  entryId: string,
  patch: EntryPatch,
): Promise<LogMealResult>
{
  const entry = await db.entry.findFirst({
    where: { id: entryId, userId: actor.userId, deletedAt: null },
    include: { items: { orderBy: { position: "asc" } } },
  });
  if (!entry) {
    throw notFound("entry");
  }

  const removed = new Set(
    (patch.items ?? []).filter((op) => op.op === "remove").map((op) => op.itemId),
  );
  const updates = new Map(
    (patch.items ?? [])
      .filter((op): op is Extract<typeof op, { op: "update" }> => op.op === "update")
      .map((op) => [op.itemId, op]),
  );
  const added = (patch.items ?? [])
    .filter((op): op is Extract<typeof op, { op: "add" }> => op.op === "add")
    .map((op) => op.item);

  const kept = entry.items.filter((item) => !removed.has(item.id));
  const inputs: LogItemInput[] = kept.map((item) => {
    const change = updates.get(item.id);
    return {
      foodId: change?.foodId ?? item.foodId ?? undefined,
      freeText: item.freeText ?? undefined,
      quantity: change?.quantity ?? item.quantityInput,
      unit: change?.unit ?? item.unitInput,
      // A correction is a hand-made statement, so it is sourced as one.
      source: change ? ItemSource.MANUAL : item.source,
    };
  });
  const carryIds: Array<string | undefined> = kept.map((item) => item.id);

  for (const item of added) {
    inputs.push(item);
    carryIds.push(undefined);
  }

  const { prepared, warnings } = await prepareItems(actor, inputs, undefined, carryIds);
  const { source, confidence } = entryLevel(prepared);

  const occurredAt = patch.occurredAt ? new Date(patch.occurredAt) : entry.occurredAt;
  if (Number.isNaN(occurredAt.getTime())) {
    throw invalid("occurredAt is not a valid timestamp");
  }
  const localDate = localDateFor(actor, occurredAt);

  await db.$transaction(async (tx) => {
    if (removed.size > 0) {
      await tx.entryItem.deleteMany({ where: { entryId, id: { in: [...removed] } } });
    }
    for (const item of prepared) {
      if (item.existingId) {
        await tx.entryItem.update({ where: { id: item.existingId }, data: item.data });
      } else {
        await tx.entryItem.create({ data: { ...item.data, entryId } });
      }
    }
    await tx.entry.update({
      where: { id: entryId },
      data: {
        occurredAt,
        localDate: toDateColumn(localDate),
        mealType: patch.mealType === undefined ? undefined : patch.mealType,
        source,
        confidence,
      },
    });
  });

  return result(actor, entryId, localDate, warnings);
}

export async function deleteEntry(
  actor: Actor,
  entryId: string,
): Promise<{ deleted: true; entryId: string }>
{
  const { count } = await db.entry.updateMany({
    where: { id: entryId, userId: actor.userId, deletedAt: null },
    data: { deletedAt: new Date() },
  });
  if (count === 0) {
    throw notFound("entry");
  }
  return { deleted: true, entryId };
}

/** Everything logged on a guess — the queue the PWA offers you to clean up. */
export async function listLowConfidence(
  actor: Actor,
  input: { limit?: number; since?: IsoDate; maxConfidence?: Confidence } = {},
): Promise<EntryDetail[]>
{
  const limit = Math.min(input.limit ?? 20, 100);

  // By default: only items the log could not work out. Confidence is not a
  // queue — a photo estimate is MEDIUM by construction and drops to LOW the
  // moment a household unit needs converting, so filtering on it would put the
  // whole log in here and teach you to ignore the badge. There is nothing to
  // *do* about a soft number; there is something to do about a missing one.
  // Pass maxConfidence to widen it when you actually want to audit.
  const soft: Confidence[] =
    input.maxConfidence === Confidence.MEDIUM
      ? [Confidence.MEDIUM, Confidence.LOW]
      : [Confidence.LOW];

  const entries = await db.entry.findMany({
    where: {
      userId: actor.userId,
      deletedAt: null,
      ...(input.since ? { localDate: { gte: toDateColumn(input.since) } } : {}),
      items: input.maxConfidence
        ? { some: { OR: [{ confidence: { in: soft } }, { needsResolution: true }] } }
        : { some: { needsResolution: true } },
    },
    orderBy: { occurredAt: "desc" },
    take: limit,
    include: { items: { include: { food: true } } },
  });
  return (entries as EntryRow[]).map(toEntryDetail);
}
