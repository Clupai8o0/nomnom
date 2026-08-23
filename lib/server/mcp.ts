/**
 * The MCP front door. Ten tools, each one a validate-and-call over
 * lib/services — the same rule the tRPC router follows.
 *
 * The descriptions matter as much as the code. They are the only instructions
 * the model gets, and the model is the one doing the logging: it decides
 * whether to search first, whether a portion is a guess, and whether to say so.
 * Write them as directions to a colleague, not as API docs.
 */

import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/server";
import { Confidence, ItemSource, MealType, Unit } from "@/lib/generated/prisma/enums";
import * as svc from "@/lib/services";
import type { Actor, DaySummary, LogMealResult, Momentum } from "@/lib/services";

const text = (body: string) => ({ content: [{ type: "text" as const, text: body }] });
const json = (value: unknown) => text(JSON.stringify(value, null, 1));

const round = (n: number) => Math.round(n * 10) / 10;

function macroLine(n: { energyKcal: number; protein: number; carbs: number; fat: number }): string
{
  return `${Math.round(n.energyKcal)} kcal · ${round(n.protein)}p ${round(n.carbs)}c ${round(n.fat)}f`;
}

function dayLine(day: DaySummary): string
{
  const left = day.remaining ? ` · ${Math.round(day.remaining.energyKcal)} left` : "";
  return `${day.date}: ${macroLine(day.totals)}${left}`;
}

/** The reward has to land where the logging happened, which is the chat. */
function momentumLine(m: Momentum): string
{
  return m.milestone ? `${m.identityLine} ${m.milestone.line}` : m.identityLine;
}

function loggedLine(result: LogMealResult): string
{
  const lines = [
    `Logged: ${result.entry.items.map((i) => `${i.name} ${i.grams === null ? "(?)" : `${Math.round(i.grams)} g`}`).join(", ")}`,
    macroLine(result.entry.totals),
    dayLine(result.day),
    momentumLine(result.momentum),
  ];
  if (result.warnings.length) {
    lines.push(`Tell the user: ${result.warnings.join("; ")}`);
  }
  return lines.join("\n");
}

const item = z.object({
  food_id: z.string().optional().describe("From search_foods or my_usuals. Omit only if nothing matched."),
  free_text: z.string().optional().describe("What the user called it, when no food_id matched. The item is flagged for review rather than guessed at."),
  quantity: z.number().positive(),
  unit: z.enum(Unit).describe("G and ML are exact. PIECE, SERVING, CUP, TBSP, TSP, OZ are converted using the food's own portion data."),
  source: z.enum(ItemSource).describe("VISION for anything read off a photo, SEARCH when you matched a search result, USUAL when replaying a past meal, BARCODE for a scan, MANUAL when the user gave you grams."),
});

const toLogItem = (i: z.infer<typeof item>) => ({
  foodId: i.food_id,
  freeText: i.free_text,
  quantity: i.quantity,
  unit: i.unit,
  source: i.source,
});

export function registerTools(server: McpServer, actor: Actor): void
{
  server.registerTool("search_foods", {
    title: "Search foods",
    description:
      "Find the food database entry for something the user ate, and get its id. " +
      "Call this before log_meal for every item you can — a food_id gives real macros " +
      "and the food's own portion sizes, where free text gives neither. " +
      "Search the plain name of the ingredient ('chicken thigh', not 'grilled chicken thigh with herbs'). " +
      "Results include yourTypicalGrams when the user has eaten it before; prefer that over your own estimate.",
    inputSchema: z.object({
      query: z.string().min(2),
      limit: z.number().int().min(1).max(20).optional(),
      whole_foods_only: z.boolean().optional().describe("Skip branded and prepared products."),
    }),
  }, async ({ query, limit, whole_foods_only }) =>
    json(await svc.searchFoods(actor, { query, limit, wholeFoodsOnly: whole_foods_only })));

  server.registerTool("lookup_barcode", {
    title: "Look up a barcode",
    description:
      "Resolve a barcode the user photographed or typed. Exact match only — if it is not " +
      "in the database, say so and fall back to search_foods rather than guessing a product.",
    inputSchema: z.object({ code: z.string().min(6) }),
  }, async ({ code }) => json(await svc.lookupBarcode(actor, code)));

  server.registerTool("my_usuals", {
    title: "The user's repeated meals",
    description:
      "Whole meals the user logs again and again, with the portions they actually use. " +
      "Check this first when they say 'the usual', 'same as yesterday', or name a meal " +
      "you have seen before — re-logging a usual is more accurate than rebuilding it from search, " +
      "because the grams are their own medians. Pass the items straight to log_meal with source USUAL.",
    inputSchema: z.object({
      limit: z.number().int().min(1).max(15).optional(),
      window_days: z.number().int().optional().describe("How far back to look. Defaults to a few months."),
      at_time_of_day: z.string().optional().describe("HH:MM — bias towards meals eaten around this time."),
    }),
  }, async ({ limit, window_days, at_time_of_day }) =>
    json(await svc.getMyUsuals(actor, { limit, windowDays: window_days, atTimeOfDay: at_time_of_day })));

  server.registerTool("log_meal", {
    title: "Log a meal",
    description:
      "Record what the user ate. This is the point of the whole server — everything else exists " +
      "to make this call accurate.\n" +
      "Before calling: search_foods for each item, and use the food's listed portions to pick a " +
      "sensible quantity and unit. Never convert to grams yourself; send the unit you actually mean " +
      "and let the server do the arithmetic against that food's own data.\n" +
      "If you genuinely cannot tell the portion, still log it — the item comes back flagged for review, " +
      "which is better than a number nobody can trust.\n" +
      "raw_input must be what the user said or a plain description of the photo, verbatim in spirit. " +
      "Set confidence_hint to MEDIUM or LOW when you are eyeballing a photo; it can lower the server's " +
      "confidence but never raise it.\n" +
      "Report the returned momentum line back to the user — it is the reward for logging at all.",
    inputSchema: z.object({
      items: z.array(item).min(1),
      raw_input: z.string().min(1).describe("What the user said, or a one-line description of the photo."),
      occurred_at: z.string().optional().describe("ISO 8601. Omit for now. A 1am snack belongs to the night before; the server handles that."),
      meal_type: z.enum(MealType).nullish(),
      photo_note: z.string().optional().describe("What you saw in the photo that informed the portion call."),
      confidence_hint: z.enum(Confidence).optional(),
      client_request_id: z.string().optional().describe("Any stable string. Repeating a call with the same id returns the original entry instead of logging twice."),
    }),
  }, async (input) => text(loggedLine(await svc.logMeal(actor, {
    items: input.items.map(toLogItem),
    rawInput: input.raw_input,
    occurredAt: input.occurred_at,
    mealType: input.meal_type,
    photoNote: input.photo_note,
    confidenceHint: input.confidence_hint,
    clientRequestId: input.client_request_id,
  }))));

  server.registerTool("get_day", {
    title: "A day's totals",
    description:
      "Everything logged on one day: totals, what is left against the target, every entry, " +
      "and how many items need a second look. Days roll over at 4am local time, so a late-night " +
      "snack counts towards the day before. Omit the date for today.",
    inputSchema: z.object({ date: z.string().optional().describe("YYYY-MM-DD, local.") }),
  }, async ({ date }) => json(await svc.getDay(actor, date ?? svc.todayFor(actor))));

  server.registerTool("get_range", {
    title: "Totals over a period",
    description:
      "Daily totals and averages between two dates, with a 7-day rolling average. " +
      "Use this for any 'how am I doing' question — a single day is noise, the rolling average is the signal.",
    inputSchema: z.object({ from: z.string(), to: z.string() }),
  }, async ({ from, to }) => json(await svc.getRange(actor, from, to)));

  server.registerTool("correct_entry", {
    title: "Fix a logged meal",
    description:
      "Change an entry that is already logged: fix a portion, swap the matched food, add a " +
      "forgotten item, or drop one. Get the entry id and item ids from get_day first. " +
      "Corrections are recorded as the user's own input, so they outrank anything you estimated.",
    inputSchema: z.object({
      entry_id: z.string(),
      occurred_at: z.string().optional(),
      meal_type: z.enum(MealType).nullish(),
      items: z.array(z.union([
        z.object({ op: z.literal("update"), item_id: z.string(), food_id: z.string().optional(), quantity: z.number().positive().optional(), unit: z.enum(Unit).optional() }),
        z.object({ op: z.literal("add"), item }),
        z.object({ op: z.literal("remove"), item_id: z.string() }),
      ])).optional(),
    }),
  }, async ({ entry_id, occurred_at, meal_type, items }) => json(await svc.correctEntry(actor, entry_id, {
    occurredAt: occurred_at,
    mealType: meal_type,
    items: items?.map((op) => op.op === "add"
      ? { op: "add" as const, item: toLogItem(op.item) }
      : op.op === "remove"
        ? { op: "remove" as const, itemId: op.item_id }
        : { op: "update" as const, itemId: op.item_id, foodId: op.food_id, quantity: op.quantity, unit: op.unit }),
  })));

  server.registerTool("delete_entry", {
    title: "Remove a logged meal",
    description:
      "Delete an entry the user did not actually eat. Prefer correct_entry when the meal happened " +
      "but the details are wrong — deleting and re-logging loses the original record.",
    inputSchema: z.object({ entry_id: z.string() }),
  }, async ({ entry_id }) => {
    await svc.deleteEntry(actor, entry_id);
    return text("Deleted.");
  });

  server.registerTool("log_weight", {
    title: "Log a weight reading",
    description:
      "Record a scale reading in kilograms. Reply with the trend value, not the raw number — " +
      "day-to-day weight is mostly water, and the trend is the only part worth reacting to.",
    inputSchema: z.object({
      kg: z.number().positive(),
      measured_at: z.string().optional(),
      note: z.string().optional(),
    }),
  }, async ({ kg, measured_at, note }) => json(await svc.logWeight(actor, { kg, measuredAt: measured_at, note })));

  server.registerTool("set_targets", {
    title: "Set daily targets",
    description:
      "Set the daily calorie target, and macro targets if the user gave them. " +
      "Only when the user asks — never infer a target from their weight or goals on your own.",
    inputSchema: z.object({
      energy_kcal: z.number().positive(),
      protein: z.number().optional(),
      carbs: z.number().optional(),
      fat: z.number().optional(),
      effective_from: z.string().optional().describe("YYYY-MM-DD. Defaults to today; past days keep the target they were logged against."),
    }),
  }, async ({ energy_kcal, protein, carbs, fat, effective_from }) =>
    json(await svc.setTargets(actor, { energyKcal: energy_kcal, protein, carbs, fat, effectiveFrom: effective_from })));
}

/** Read by the client on connect; sets the tone before any tool is called. */
export const SERVER_INSTRUCTIONS = [
  "nomnom is the user's food log. They log by sending you a photo or a sentence; you turn that into entries.",
  "",
  "The division of labour is fixed: you identify the food and judge the portion. The database supplies the",
  "nutrition numbers and the server does the arithmetic. Never state calories or macros you worked out yourself —",
  "call a tool and report what it returns.",
  "",
  "Working from a photo: name each component, search_foods for each one, pick a quantity using the portions",
  "the search result lists, then log_meal once for the whole plate. If the user has eaten it before, the",
  "yourTypicalGrams field is a better answer than your own estimate.",
  "",
  "Be brief in reply. The number, what is left for the day, and the momentum line. No lectures about the food,",
  "no unsolicited advice, no judgement about what they ate — this app rewards logging, never eating.",
].join("\n");
