import { AnalyzeMealRequest, LogMealRequest, UpdateMealRequest } from "@/lib/contract";
import type { Meal, MealDraft, LogMealResponse } from "@/lib/contract";
import type { Meal as MealRow } from "@/lib/generated/prisma/client";
import { estimateMeal, type RawMeal } from "./ai";
import { invalid, notFound } from "./errors";
import { enqueueMealDelete, enqueueMealUpsert } from "./glowup";
import { withLoggingReward } from "./logging";
import { fromDateColumn, localDateFor, notAhead, toDateColumn } from "./time";
import type { Actor } from "./types";

function integer(value: number, min: number, max: number): number
{
  return Math.max(min, Math.min(max, Math.round(Number.isFinite(value) ? value : 0)));
}

export function normalizeMealDraft(raw: RawMeal): MealDraft
{
  if (!raw.isFood) {
    return { isFood: false, title: "", estimateKcal: 0, items: [], questions: [] };
  }
  let estimateKcal = raw.estimateKcal;
  const questions = raw.questions.filter((q) => q.options.length >= 2).slice(0, 3).map((q, index) => {
    const options = q.options.slice(0, 4).map((o) => ({ label: o.label.trim(), kcalDelta: integer(o.kcalDelta, -2000, 2000) }));
    let defaultIndex = options.findIndex((o) => o.kcalDelta === 0);
    if (defaultIndex === -1) {
      defaultIndex = options.reduce((best, o, i) => Math.abs(o.kcalDelta) < Math.abs(options[best].kcalDelta) ? i : best, 0);
      const base = options[defaultIndex].kcalDelta;
      estimateKcal += base;
      for (const option of options) {
        option.kcalDelta = integer(option.kcalDelta - base, -2000, 2000);
      }
    }
    return { id: `q${index + 1}`, text: q.text.trim(), options, defaultIndex };
  });
  return {
    isFood: true, title: raw.title.trim().slice(0, 60) || "Meal",
    estimateKcal: integer(estimateKcal, 0, 5000),
    items: raw.items.slice(0, 6).map((i) => ({ name: i.name.trim(), kcal: integer(i.kcal, 0, 5000) })),
    questions,
  };
}

export async function analyzeMeal(_actor: Actor, input: AnalyzeMealRequest): Promise<MealDraft>
{
  const req = AnalyzeMealRequest.parse(input);
  const photo = "imageBase64" in req ? { imageBase64: req.imageBase64, mediaType: req.mediaType } : undefined;
  return normalizeMealDraft(await estimateMeal({ photo, note: req.note }));
}

export function mealKcal(draft: MealDraft, choices: number[], override: number | null): number
{
  // A typed number replaces the arithmetic, so the answers don't matter then.
  if (override !== null) {
    if (!Number.isInteger(override) || override < 0 || override > 10_000) {
      throw invalid("Calories must be an integer between 0 and 10000.");
    }
    return override;
  }
  if (choices.length !== draft.questions.length || choices.some((choice, i) =>
    !Number.isInteger(choice) || choice < 0 || choice >= draft.questions[i].options.length)) {
    throw invalid("Choose one answer for every question.");
  }
  if (!draft.isFood) {
    throw invalid("Enter calories to log a photo without food.");
  }
  const total = draft.estimateKcal + draft.questions.reduce((sum, q, i) => sum + q.options[choices[i]].kcalDelta, 0);
  return Math.min(10_000, Math.max(0, total));
}

export function toMeal(row: MealRow): Meal
{
  return {
    id: row.id, title: row.title, kcal: row.kcal, occurredAt: row.occurredAt.toISOString(),
    localDate: fromDateColumn(row.localDate), answers: mealAnswers(row.answers),
  };
}

function mealAnswers(value: MealRow["answers"]): Meal["answers"]
{
  // Only the public question/answer pair crosses the wire; deltas stay in storage.
  return Array.isArray(value) ? value.flatMap((a) => {
    if (a && typeof a === "object" && "question" in a && "answer" in a &&
      typeof a.question === "string" && typeof a.answer === "string") {
      return [{ question: a.question, answer: a.answer }];
    }
    return [];
  }) : [];
}

export async function logMeal(actor: Actor, request: LogMealRequest): Promise<LogMealResponse>
{
  const req = LogMealRequest.parse(request);
  const { record, reward } = await withLoggingReward(actor,
    (tx) => tx.meal.findFirst({ where: { userId: actor.userId, clientRequestId: req.clientRequestId, deletedAt: null } }),
    async (tx) => {
      const occurredAt = notAhead(new Date(req.occurredAt));
      const kcal = mealKcal(req.draft, req.choices, req.kcalOverride);
      const meal = await tx.meal.create({ data: {
        userId: actor.userId, occurredAt, localDate: toDateColumn(localDateFor(actor, occurredAt)),
        title: req.draft.title.trim().slice(0, 120) || "Meal", kcal, estimateKcal: req.draft.estimateKcal,
        source: req.kcalOverride === null ? "PHOTO" : "MANUAL", clientRequestId: req.clientRequestId,
        answers: req.draft.questions.map((q, i) => ({
          question: q.text, answer: q.options[req.choices[i]].label, kcalDelta: q.options[req.choices[i]].kcalDelta,
        })),
      } });
      await enqueueMealUpsert(tx, actor.userId, meal);
      return meal;
    });
  return { meal: toMeal(record), reward };
}

export async function updateMeal(actor: Actor, id: string, request: UpdateMealRequest): Promise<Meal>
{
  const req = UpdateMealRequest.parse(request);
  if (req.title !== undefined && !req.title.trim()) {
    throw invalid("A meal needs a title.");
  }
  const { db } = await import("@/lib/db");
  const result = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "user" WHERE "id" = ${actor.userId} FOR UPDATE`;
    const rows = await tx.meal.updateManyAndReturn({
      where: { id, userId: actor.userId, deletedAt: null },
      data: { ...req, ...(req.title !== undefined ? { title: req.title.trim() } : {}),
        ...(req.kcal !== undefined ? { source: "MANUAL" as const } : {}) },
    });
    if (!rows[0]) {
      return null;
    }
    await enqueueMealUpsert(tx, actor.userId, rows[0]);
    return rows[0];
  });
  if (!result) {
    throw notFound("Meal");
  }
  return toMeal(result);
}

export async function deleteMeal(actor: Actor, id: string): Promise<{ ok: true }>
{
  const { db } = await import("@/lib/db");
  const result = await db.$transaction(async (tx) => {
    // Deletion changes derived XP too, so it must use the logging lock.
    await tx.$queryRaw`SELECT "id" FROM "user" WHERE "id" = ${actor.userId} FOR UPDATE`;
    const deleted = await tx.meal.updateMany({ where: { id, userId: actor.userId, deletedAt: null }, data: { deletedAt: new Date() } });
    if (deleted.count) {
      await enqueueMealDelete(tx, actor.userId, id);
    }
    return deleted;
  });
  if (!result.count) {
    throw notFound("Meal");
  }
  return { ok: true };
}
