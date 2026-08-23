/**
 * Reference data lookup. Search never calls an external API — the whole point
 * of importing USDA into our own Postgres is that a query is a local index
 * scan. A barcode miss is the one exception, and it calls out exactly once
 * before caching the result locally; see ./off.ts for why.
 */

import { db } from "@/lib/db";
import { Prisma } from "@/lib/generated/prisma/client";
import { personalMedians } from "./history";
import { importBarcode } from "./off";
import { toCandidate, type FoodRow } from "./mappers";
import type { Actor, BarcodeResult, FoodCandidate } from "./types";

/** Same normalisation the importer applies, so query and index agree. */
export function normaliseSearchText(...parts: Array<string | null | undefined>): string
{
  return parts
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Australian and British names for American food. USDA is a US database, so
 * without this half of a normal shopping list simply does not match.
 */
const LOCAL_SYNONYMS: Record<string, string> = {
  yoghurt: "yogurt",
  courgette: "zucchini",
  aubergine: "eggplant",
  capsicum: "peppers sweet",
  rocket: "arugula",
  coriander: "cilantro",
  prawn: "shrimp",
  prawns: "shrimp",
  mince: "ground",
  chickpeas: "chickpeas garbanzo",
  biscuit: "cookie",
  chips: "fries",
  crisps: "chips",
  jam: "jelly",
  swede: "rutabaga",
  silverbeet: "chard",
  snowpea: "snow pea",
  weetbix: "wheat biscuit cereal",
  mandarin: "tangerine",
  rockmelon: "cantaloupe",
  capsicums: "peppers sweet",
  sultanas: "raisins",
};

function expandQuery(query: string): string
{
  return query
    .split(" ")
    .map((token) => LOCAL_SYNONYMS[token] ?? token)
    .join(" ");
}

/**
 * Trigram gets us a candidate pool cheaply; the ranking that decides what the
 * model actually sees happens here, in code we can read and change.
 *
 * word_similarity alone is not enough: it scores the best-matching run of words,
 * so "rice white cooked" matches "Fish, sucker, white, cooked" perfectly. What
 * separates a good hit from a bad one is how much of the query is covered, how
 * early in the name those words appear, and whether you have eaten it before.
 */
const CANDIDATE_POOL = 120;

const PROCESSED = /\b(dried|dehydrated|powder|powdered|substitute|freeze|instant|imitation|concentrate)\b/;

function rank(input: {
  query: string;
  searchText: string;
  trigram: number;
  isWholeFood: boolean;
  eatenBefore: boolean;
}): number
{
  const { query, searchText, trigram } = input;
  const tokens = query.split(" ").filter(Boolean);
  const words = new Set(searchText.split(" "));

  const hits = tokens.filter((t) => words.has(t) || searchText.includes(t));
  const coverage = tokens.length > 0 ? hits.length / tokens.length : 0;

  // USDA names read "primary, qualifier, qualifier". Words near the front say
  // what the food *is*; "Mayonnaise ... with olive oil" is not olive oil.
  const positions = hits.map((t) => searchText.indexOf(t) / Math.max(searchText.length, 1));
  const earliness = positions.length > 0 ? 1 - positions.reduce((a, b) => a + b, 0) / positions.length : 0;

  const phrase = searchText.includes(query) ? 1 : 0;
  // Nobody logs egg-white powder as often as they log an egg. If the query did
  // not ask for a processed form, do not hand one back first.
  const processed = PROCESSED.test(searchText) && !PROCESSED.test(query) ? 1 : 0;
  // A name carrying a lot of words the query never asked for is a worse answer
  // than a short one that says the same thing.
  const noise = Math.min(searchText.split(" ").length / 12, 1);

  return (
    coverage * 0.42 +
    earliness * 0.22 +
    trigram * 0.16 +
    phrase * 0.05 +
    (1 - noise) * 0.06 +
    (input.eatenBefore ? 0.08 : 0) +
    (input.isWholeFood ? 0.02 : 0) -
    processed * 0.06
  );
}

export async function searchFoods(
  actor: Actor,
  input: { query: string; limit?: number; wholeFoodsOnly?: boolean },
): Promise<FoodCandidate[]>
{
  const query = expandQuery(normaliseSearchText(input.query));
  if (query.length < 2) {
    return [];
  }
  const limit = Math.min(input.limit ?? 10, 50);
  const wholeOnly = input.wholeFoodsOnly ? Prisma.sql`AND "isWholeFood" = true` : Prisma.empty;

  const hits = await db.$queryRaw<
    Array<{ id: string; name: string; searchText: string; isWholeFood: boolean; trigram: number }>
  >`
    SELECT id,
           name,
           "searchText",
           "isWholeFood",
           greatest(word_similarity(${query}, "searchText"), similarity(${query}, "searchText")) AS trigram
    FROM food
    WHERE (${query} <% "searchText" OR "searchText" % ${query})
    ${wholeOnly}
    ORDER BY trigram DESC
    LIMIT ${CANDIDATE_POOL}
  `;
  if (hits.length === 0) {
    return [];
  }

  const medians = await personalMedians(actor, hits.map((h) => h.id));

  const ranked = hits
    .map((hit) => ({
      id: hit.id,
      name: hit.name,
      score: rank({
        query,
        searchText: hit.searchText,
        trigram: hit.trigram,
        isWholeFood: hit.isWholeFood,
        eatenBefore: medians.has(hit.id),
      }),
    }))
    .sort((a, b) => b.score - a.score);

  // Foundation and SR Legacy both carry "Broccoli, raw". One slot, not two.
  const seen = new Set<string>();
  const top = ranked
    .filter((hit) => {
      const key = hit.name.toLowerCase();
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    })
    .slice(0, limit);

  const ids = top.map((r) => r.id);
  const foods = await db.food.findMany({ where: { id: { in: ids } }, include: { portions: true } });
  const byId = new Map(foods.map((f) => [f.id, f as FoodRow]));

  return top
    .map((hit) => {
      const food = byId.get(hit.id);
      return food
        ? toCandidate(food, {
            score: Math.round(hit.score * 1000) / 1000,
            yourTypicalGrams: medians.get(food.id)?.medianGrams ?? null,
          })
        : null;
    })
    .filter((c): c is FoodCandidate => c !== null);
}

/**
 * A barcode either resolves or it does not. No fuzzy fallback: a photo-derived
 * digit string that silently becomes "something similar" is how you log the
 * wrong product and never notice.
 */
export async function lookupBarcode(actor: Actor, code: string): Promise<BarcodeResult>
{
  const digits = code.replace(/\D/g, "");
  if (!isValidBarcode(digits)) {
    return { found: false, code, reason: "invalid_checksum" };
  }
  let food = await db.food.findFirst({
    where: { barcode: digits },
    include: { portions: true },
  });

  // Not seen before: ask Open Food Facts once, then read it back locally so
  // there is one code path from here on.
  if (!food) {
    const imported = await importBarcode(digits);
    if (!imported.imported) {
      return {
        found: false,
        code: digits,
        reason: imported.reason === "no_nutrition" ? "no_nutrition" : "not_in_database",
      };
    }
    food = await db.food.findUnique({
      where: { id: imported.foodId },
      include: { portions: true },
    });
  }
  if (!food) {
    return { found: false, code: digits, reason: "not_in_database" };
  }
  const medians = await personalMedians(actor, [food.id]);
  return {
    found: true,
    food: toCandidate(food as FoodRow, {
      score: 1,
      yourTypicalGrams: medians.get(food.id)?.medianGrams ?? null,
    }),
  };
}

/** EAN-8 / UPC-A / EAN-13 mod-10 check digit. */
export function isValidBarcode(digits: string): boolean
{
  if (![8, 12, 13, 14].includes(digits.length)) {
    return false;
  }
  const body = digits.slice(0, -1).split("").reverse().map(Number);
  const check = Number(digits.slice(-1));
  const sum = body.reduce((acc, d, i) => acc + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

export async function getFood(actor: Actor, foodId: string): Promise<FoodCandidate | null>
{
  const food = await db.food.findUnique({ where: { id: foodId }, include: { portions: true } });
  if (!food) {
    return null;
  }
  const medians = await personalMedians(actor, [foodId]);
  return toCandidate(food as FoodRow, {
    score: 1,
    yourTypicalGrams: medians.get(foodId)?.medianGrams ?? null,
  });
}
