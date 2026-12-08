import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AnalyzeMealRequest, LogMealRequest, UpdateMealRequest } from "@/lib/contract";
import type { Meal as MealRow } from "@/lib/generated/prisma/client";
import { estimateMeal } from "./ai";
import { analyzeMeal, itemsSum, loggedKcal, mealKcal, normalizeMealDraft, toMeal, updatedKcal } from "./meals";

vi.mock("./ai", () => ({ estimateMeal: vi.fn() }));
vi.mock("./usage", () => ({ withAiUsage: (_actor: unknown, _kind: string, call: () => Promise<unknown>) => call() }));

const raw = {
  isFood: true, title: " Chicken bowl ", estimateKcal: 720,
  items: [{ name: "Chicken", kcal: 200 }],
  questions: [{ text: "Any extra sauce?", options: [
    { label: "As pictured", kcalDelta: 0 }, { label: "Extra sauce", kcalDelta: 100 },
  ] }],
};

const photo = { imageBase64: "a".repeat(100), mediaType: "image/jpeg" as const };
const draft = { ...raw, questions: [{ ...raw.questions[0], id: "q1", defaultIndex: 0 }] };
const logRequest: LogMealRequest = {
  draft, choices: [1], kcalOverride: null,
  occurredAt: "2026-12-08T01:00:00Z", clientRequestId: "meal-request-1",
};
const storedMeal: MealRow = {
  id: "meal-1", userId: "user-1", title: "Chicken bowl", kcal: 820, estimateKcal: 720,
  occurredAt: new Date(logRequest.occurredAt), localDate: new Date("2026-12-08T00:00:00Z"),
  answers: [{ question: "Any extra sauce?", answer: "Extra sauce", kcalDelta: 100 }],
  items: [{ name: "Chicken", kcal: 200 }], source: "PHOTO", clientRequestId: logRequest.clientRequestId,
  deletedAt: null, createdAt: new Date(logRequest.occurredAt), updatedAt: new Date(logRequest.occurredAt),
};

describe.each([
  { name: "LogMealRequest", schema: LogMealRequest, base: logRequest },
  { name: "UpdateMealRequest", schema: UpdateMealRequest, base: {} },
])("$name items", ({ schema, base }) => {
  it("trims names and accepts zero and 5000 kcal", () => {
    expect(schema.parse({ ...base, items: [{ name: "  Water  ", kcal: 0 }, { name: "Cake", kcal: 5000 }] }).items)
      .toEqual([{ name: "Water", kcal: 0 }, { name: "Cake", kcal: 5000 }]);
  });

  it.each([
    { name: "empty names", items: [{ name: "", kcal: 100 }] },
    { name: "whitespace-only names", items: [{ name: " \n\t ", kcal: 100 }] },
    { name: "over 5000 kcal", items: [{ name: "Cake", kcal: 5001 }] },
    { name: "negative kcal", items: [{ name: "Cake", kcal: -1 }] },
    { name: "fractional kcal", items: [{ name: "Cake", kcal: 1.5 }] },
    { name: "more than 12 items", items: Array.from({ length: 13 }, () => ({ name: "Rice", kcal: 100 })) },
  ])("rejects $name", ({ items }) => {
    expect(schema.safeParse({ ...base, items }).success).toBe(false);
  });

  it("accepts omitted, empty and 12-item breakdowns", () => {
    expect(schema.safeParse(base).success).toBe(true);
    expect(schema.parse({ ...base, items: [] }).items).toEqual([]);
    expect(schema.parse({ ...base, items: Array.from({ length: 12 }, () => ({ name: "Rice", kcal: 100 })) }).items)
      .toHaveLength(12);
  });
});

describe("UpdateMealRequest answers", () => {
  it("accepts replacement and empty answers, dropping private deltas", () => {
    expect(UpdateMealRequest.parse({ answers: storedMeal.answers })).toEqual({
      answers: [{ question: "Any extra sauce?", answer: "Extra sauce" }],
    });
    expect(UpdateMealRequest.parse({ answers: [] })).toEqual({ answers: [] });
  });
});

describe("itemsSum", () => {
  it("sums every line and treats an empty breakdown as zero", () => {
    expect(itemsSum([])).toBe(0);
    expect(itemsSum([{ kcal: 180 }, { kcal: 0 }, { kcal: 220 }])).toBe(400);
  });
});

describe("toMeal items", () => {
  it("returns only public item and answer fields", () => {
    expect(toMeal({ ...storedMeal, items: [{ name: "Chicken", kcal: 200, private: "ignored" }] })).toEqual({
      id: storedMeal.id, title: storedMeal.title, kcal: 820, occurredAt: logRequest.occurredAt.replace("Z", ".000Z"),
      localDate: "2026-12-08", answers: [{ question: "Any extra sauce?", answer: "Extra sauce" }],
      items: [{ name: "Chicken", kcal: 200 }],
    });
  });

  it.each([
    { name: "legacy empty arrays", items: [] },
    { name: "null", items: null },
    { name: "a string", items: "junk" },
    { name: "a number", items: 42 },
    { name: "a boolean", items: false },
    { name: "a non-array object", items: { name: "Chicken", kcal: 200 } },
    { name: "only junk entries", items: [null, false, 42, "junk", [], {}, { name: "Chicken" }, { kcal: 200 }] },
  ])("returns an empty breakdown for $name", ({ items }) => {
    expect(toMeal({ ...storedMeal, items }).items).toEqual([]);
  });

  it("keeps valid entries and rejects non-numeric or non-finite kcal", () => {
    expect(toMeal({ ...storedMeal, items: [
      null, { name: 123, kcal: 200 }, { name: "Chicken", kcal: "200" },
      { name: "Rice", kcal: Number.NaN }, { name: "Sauce", kcal: Number.POSITIVE_INFINITY },
      { name: "Oil", kcal: Number.NEGATIVE_INFINITY }, { name: "Chicken", kcal: 200 }, { name: "Water", kcal: 0 },
    ] }).items).toEqual([{ name: "Chicken", kcal: 200 }, { name: "Water", kcal: 0 }]);
  });
});

describe("loggedKcal", () => {
  it("keeps question deltas when items are omitted or unchanged", () => {
    expect(loggedKcal(logRequest)).toBe(820);
    expect(loggedKcal({ ...logRequest, items: draft.items })).toBe(820);
  });

  it("moves the total by the breakdown delta, including removing every item", () => {
    expect(loggedKcal({ ...logRequest, items: [{ name: "Chicken", kcal: 350 }, { name: "Rice", kcal: 100 }] })).toBe(1070);
    expect(loggedKcal({ ...logRequest, items: [] })).toBe(620);
  });

  it.each([0, 450])("lets override %i win over edited items", (kcalOverride) => {
    expect(loggedKcal({ ...logRequest, items: [{ name: "Chicken", kcal: 1000 }], kcalOverride })).toBe(kcalOverride);
  });

  it("rounds and clamps the adjusted total", () => {
    expect(loggedKcal({ ...logRequest, items: [{ name: "Chicken", kcal: 200.6 }] })).toBe(821);
    expect(loggedKcal({ ...logRequest, items: [{ name: "Chicken", kcal: 5000 }, { name: "Rice", kcal: 5000 }] })).toBe(10_000);
    expect(loggedKcal({ ...logRequest, draft: { ...draft, estimateKcal: 0 }, choices: [0], items: [] })).toBe(0);
  });

  it("applies item edits after the existing mealKcal bounds", () => {
    expect(loggedKcal({ ...logRequest, draft: { ...draft, estimateKcal: 20_000 }, items: [] })).toBe(9800);
  });

  it("still validates choices and non-food drafts without an override", () => {
    expect(() => loggedKcal({ ...logRequest, choices: [], items: [] }))
      .toThrow(expect.objectContaining({ code: "INVALID_INPUT" }));
    expect(() => loggedKcal({ ...logRequest, draft: { ...draft, isFood: false }, items: [] }))
      .toThrow(expect.objectContaining({ code: "INVALID_INPUT" }));
  });
});

describe("updatedKcal", () => {
  it("preserves stored question deltas and subtracts the previous breakdown", () => {
    expect(updatedKcal(storedMeal, { items: [{ name: "Chicken", kcal: 350 }, { name: "Rice", kcal: 100 }] })).toBe(1070);
    expect(updatedKcal(storedMeal, { items: [] })).toBe(620);
    expect(updatedKcal(storedMeal, { items: draft.items })).toBe(820);
  });

  it("leaves the total alone for title, answers or empty updates", () => {
    expect(updatedKcal(storedMeal, { title: "Lunch" })).toBe(820);
    expect(updatedKcal(storedMeal, { answers: [] })).toBe(820);
    expect(updatedKcal(storedMeal, {})).toBe(820);
  });

  it.each([0, 450])("lets explicit kcal %i win over the breakdown delta", (kcal) => {
    expect(updatedKcal(storedMeal, { kcal, items: [{ name: "Chicken", kcal: 5000 }] })).toBe(kcal);
    expect(updatedKcal(storedMeal, { kcal })).toBe(kcal);
  });

  it("treats legacy or junk stored items as an empty breakdown", () => {
    const items = [{ name: "Rice", kcal: 100 }];
    expect(updatedKcal({ ...storedMeal, items: [] }, { items })).toBe(920);
    expect(updatedKcal({ ...storedMeal, items: { unexpected: true } }, { items })).toBe(920);
    expect(updatedKcal({ ...storedMeal, items: [{ name: "Chicken", kcal: 200 }, { name: "Oil", kcal: "500" }] }, { items })).toBe(720);
  });

  it("clamps the total between zero and 10000", () => {
    expect(updatedKcal({ ...storedMeal, kcal: 50 }, { items: [] })).toBe(0);
    expect(updatedKcal(storedMeal, { items: [{ name: "Chicken", kcal: 5000 }, { name: "Rice", kcal: 5000 }] })).toBe(10_000);
  });
});

describe("AnalyzeMealRequest", () => {
  it.each([
    { name: "photo", input: photo },
    { name: "photo and note", input: { ...photo, note: "Cooked in butter" } },
    { name: "note only", input: { note: "Toast with butter" } },
    { name: "500-character note", input: { note: "a".repeat(500) } },
  ])("accepts $name", ({ input }) => {
    expect(AnalyzeMealRequest.safeParse(input).success).toBe(true);
  });

  it.each([
    { name: "empty input", input: {} },
    { name: "whitespace-only note", input: { note: " \n\t " } },
    { name: "501-character note", input: { note: "a".repeat(501) } },
    { name: "photo with a whitespace-only note", input: { ...photo, note: " " } },
    { name: "photo with a 501-character note", input: { ...photo, note: "a".repeat(501) } },
    { name: "a broken photo with a note", input: { imageBase64: "", mediaType: "image/jpeg", note: "Toast" } },
    { name: "a note with an unknown photo type", input: { ...photo, mediaType: "image/gif", note: "Toast" } },
  ])("rejects $name", ({ input }) => {
    expect(AnalyzeMealRequest.safeParse(input).success).toBe(false);
  });
});

describe("analyzeMeal", () => {
  const actor = { userId: "user-1", timezone: "Australia/Melbourne", dayRolloverHour: 4 };

  beforeEach(() => {
    vi.mocked(estimateMeal).mockReset().mockResolvedValue(raw);
  });

  it.each([
    { name: "photo", input: photo, expected: { photo, note: undefined } },
    { name: "photo and trimmed note", input: { ...photo, note: "  Cooked in butter  " },
      expected: { photo, note: "Cooked in butter" } },
    { name: "trimmed note alone", input: { note: "  Toast with butter  " },
      expected: { photo: undefined, note: "Toast with butter" } },
  ])("estimates and normalizes a $name", async ({ input, expected }) => {
    expect(await analyzeMeal(actor, input)).toEqual(normalizeMealDraft(raw));
    expect(estimateMeal).toHaveBeenCalledExactlyOnceWith(expected);
  });

  it.each([
    { name: "empty input", input: {} },
    { name: "whitespace-only note", input: { note: " \n\t " } },
    { name: "501-character note", input: { note: "a".repeat(501) } },
  ])("validates $name before asking AI", async ({ input }) => {
    await expect(analyzeMeal(actor, input as AnalyzeMealRequest)).rejects.toBeInstanceOf(z.ZodError);
    expect(estimateMeal).not.toHaveBeenCalled();
  });
});

describe("mealKcal", () => {
  const draft = { ...raw, questions: [{ ...raw.questions[0], id: "q1", defaultIndex: 0 }] };

  it("takes a typed number without the answers", () => {
    expect(mealKcal(draft, [], 450)).toBe(450);
  });

  it("adds chosen deltas and lets an explicit zero override win", () => {
    expect(mealKcal(draft, [1], null)).toBe(820);
    expect(mealKcal(draft, [1], 0)).toBe(0);
  });

  it("caps the total at 10000", () => {
    const huge = { ...draft, estimateKcal: 5000, questions: [{ ...draft.questions[0], options: [
      { label: "One", kcalDelta: 0 }, { label: "Three", kcalDelta: 10_000 },
    ] }] };
    expect(mealKcal(huge, [1], null)).toBe(10_000);
  });

  it("never returns a negative total", () => {
    const low = { ...draft, estimateKcal: 20, questions: [{ ...draft.questions[0], options: [
      { label: "All", kcalDelta: 0 }, { label: "None", kcalDelta: -100 },
    ] }] };
    expect(mealKcal(low, [1], null)).toBe(0);
  });

  it.each([[], [2], [-1], [0.5], [0, 0]].map((choices) => ({ choices })))("rejects invalid choices $choices", ({ choices }) => {
    expect(() => mealKcal(draft, choices, null)).toThrow(expect.objectContaining({ code: "INVALID_INPUT" }));
  });

  it("drops zero-kcal and unnamed padding items", () => {
    const d = normalizeMealDraft({ ...raw, items: [
      { name: "Toast", kcal: 200 }, { name: "Rounding margin", kcal: 0 }, { name: " ", kcal: 40 },
    ] });
    expect(d.items).toEqual([{ name: "Toast", kcal: 200 }]);
  });

  it("requires an override for a non-food draft", () => {
    const empty = normalizeMealDraft({ ...raw, isFood: false });
    expect(() => mealKcal(empty, [], null)).toThrow(expect.objectContaining({ code: "INVALID_INPUT" }));
    expect(mealKcal(empty, [], 400)).toBe(400);
  });
});

describe("draft normalization", () => {
  it("re-bases on the nearest option when none has zero delta", () => {
    const d = normalizeMealDraft({ ...raw, questions: [{ text: "Sauce?", options: [
      { label: "Less", kcalDelta: -30 }, { label: "More", kcalDelta: 80 },
    ] }] });
    expect(d.questions[0]).toMatchObject({ id: "q1", defaultIndex: 0 });
    expect(d.questions[0].options.map((o) => o.kcalDelta)).toEqual([0, 110]);
    expect(d.estimateKcal).toBe(690);
    expect(mealKcal(d, [0], null)).toBe(690);
    expect(mealKcal(d, [1], null)).toBe(800);
  });

  it("adds every question's base to the estimate", () => {
    const d = normalizeMealDraft({ ...raw, questions: [
      { text: "Sauce?", options: [{ label: "Less", kcalDelta: -30 }, { label: "More", kcalDelta: 80 }] },
      { text: "Oil?", options: [{ label: "Some", kcalDelta: 40 }, { label: "More", kcalDelta: 120 }] },
      raw.questions[0],
    ] });
    expect(d.estimateKcal).toBe(730);
    expect(mealKcal(d, [0, 0, 0], null)).toBe(730);
    expect(mealKcal(d, [1, 1, 1], null)).toBe(1020);
  });

  it.each([
    [4900, 200, 5000], [10, -100, 0], [6000, -1500, 4500], [-100, 200, 100],
  ])("clamps estimate %i after adding base %i to %i", (estimateKcal, base, expected) => {
    const d = normalizeMealDraft({ ...raw, estimateKcal, questions: [{ text: "Portion?", options: [
      { label: "One", kcalDelta: base }, { label: "Two", kcalDelta: base * 2 },
    ] }] });
    expect(d.estimateKcal).toBe(expected);
  });

  it("limits questions, trims titles, rounds and clamps numbers", () => {
    const question = { ...raw.questions[0], options: [
      { label: "As pictured", kcalDelta: 0 }, { label: "More", kcalDelta: 9000 },
      { label: "Less", kcalDelta: -9000 },
    ] };
    const d = normalizeMealDraft({ ...raw, title: ` ${"x".repeat(80)} `,
      estimateKcal: 9000.8, questions: Array(6).fill(question), items: [{ name: "Rice", kcal: -5 }, { name: "Cake", kcal: 9000 }] });
    expect(d.title).toHaveLength(60);
    expect(d.estimateKcal).toBe(5000);
    // A negative item clamps to zero and is then dropped as padding.
    expect(d.items).toEqual([{ name: "Cake", kcal: 5000 }]);
    expect(d.questions.map((q) => q.id)).toEqual(["q1", "q2", "q3"]);
    expect(d.questions[0].options.map((o) => o.kcalDelta)).toEqual([0, 2000, -2000]);
    expect(normalizeMealDraft({ ...raw, estimateKcal: 720.6 }).estimateKcal).toBe(721);
  });

  it("empties all fields when there is no food", () => {
    expect(normalizeMealDraft({ ...raw, isFood: false })).toEqual({
      isFood: false, title: "", estimateKcal: 0, items: [], questions: [],
    });
  });
});
