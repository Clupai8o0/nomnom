/**
 * Open Food Facts, reached only on a barcode miss.
 *
 * Search never leaves the machine — that is what importing USDA bought us. A
 * barcode is the exception: there is no local index to consult for a product
 * nobody has scanned yet, and the alternative is answering "unknown" for every
 * packaged thing in the cupboard. So we fetch once, write the food into our own
 * Postgres, and every scan after that is local again.
 *
 * The macros are community-contributed and sometimes wrong. That is fine — the
 * job of this database is to be *consistently* wrong, not accurate, because a
 * constant bias cancels out of every comparison you actually care about.
 */

import { FoodSource } from "@/lib/generated/prisma/enums";
import { db } from "@/lib/db";
import { normaliseSearchText } from "./foods";

const ENDPOINT = "https://world.openfoodfacts.org/api/v2/product";

/** OFF asks every client to identify itself; an anonymous one gets rate limited. */
const USER_AGENT = "nomnom/0.1 (personal calorie tracker; https://github.com/nomnom)";

const FIELDS = [
  "code", "product_name", "product_name_en", "brands", "quantity",
  "serving_quantity", "serving_size", "nutriments", "last_modified_t",
].join(",");

const TIMEOUT_MS = 4000;

type Nutriments = Record<string, number | string | undefined>;

interface OffProduct {
  code?: string;
  product_name?: string;
  product_name_en?: string;
  brands?: string;
  quantity?: string;
  serving_quantity?: number | string;
  serving_size?: string;
  nutriments?: Nutriments;
  last_modified_t?: number;
}

function num(value: number | string | undefined): number | null
{
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

/** OFF stores energy three ways depending on where the label came from. */
function energyKcalPer100g(n: Nutriments): number | null
{
  const kcal = num(n["energy-kcal_100g"]);
  if (kcal !== null) {
    return kcal;
  }
  const kj = num(n["energy-kj_100g"]) ?? num(n["energy_100g"]);
  return kj === null ? null : kj / 4.184;
}

/** Grams for "1 serving", when the label says. `serving_size` is free text. */
function servingGramsOf(product: OffProduct): number | null
{
  const declared = num(product.serving_quantity);
  if (declared !== null && declared > 0) {
    return declared;
  }
  const parsed = /^\s*([\d.]+)\s*(g|ml)\b/i.exec(product.serving_size ?? "");
  return parsed ? Number(parsed[1]) : null;
}

const EXTRA: Record<string, string> = {
  sodium: "sodium_100g",
  sugars: "sugars_100g",
  satfat: "saturated-fat_100g",
  salt: "salt_100g",
  calcium: "calcium_100g",
  iron: "iron_100g",
};

async function fetchProduct(code: string): Promise<OffProduct | null>
{
  const response = await fetch(`${ENDPOINT}/${code}.json?fields=${FIELDS}`, {
    headers: { "user-agent": USER_AGENT, accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    // Nutrition facts for a barcode do not change often; a day is plenty.
    next: { revalidate: 86_400 },
  }).catch(() => null);

  if (!response?.ok) {
    return null;
  }
  const body = await response.json().catch(() => null);
  return body?.status === 1 && body.product ? (body.product as OffProduct) : null;
}

export type OffImport =
  | { imported: true; foodId: string }
  | { imported: false; reason: "not_found" | "no_nutrition" };

/**
 * Fetches a barcode from Open Food Facts and stores it as a Food. Re-runnable:
 * upserts on (source, externalId), so a second scan refreshes rather than
 * duplicating. Entries already logged keep their snapshot either way.
 */
export async function importBarcode(code: string): Promise<OffImport>
{
  const product = await fetchProduct(code);
  if (!product) {
    return { imported: false, reason: "not_found" };
  }

  const nutriments = product.nutriments ?? {};
  const energyKcal = energyKcalPer100g(nutriments);
  const protein = num(nutriments.proteins_100g);
  const carbs = num(nutriments.carbohydrates_100g);
  const fat = num(nutriments.fat_100g);

  // Same rule the USDA importer applies: a row with no macros is not a food.
  if (energyKcal === null || protein === null || carbs === null || fat === null) {
    return { imported: false, reason: "no_nutrition" };
  }

  const name = (product.product_name_en || product.product_name || "").trim();
  if (!name) {
    return { imported: false, reason: "no_nutrition" };
  }
  const brand = (product.brands ?? "").split(",")[0]?.trim() || null;

  const extra: Record<string, number> = {};
  for (const [key, field] of Object.entries(EXTRA)) {
    const value = num(nutriments[field]);
    if (value !== null) {
      extra[key] = value;
    }
  }

  const values = {
    name,
    brand,
    barcode: code,
    searchText: normaliseSearchText(name, brand),
    isWholeFood: false,
    energyKcal: Math.round(energyKcal * 10) / 10,
    protein,
    carbs,
    fat,
    fiber: num(nutriments.fiber_100g),
    nutrients: Object.keys(extra).length ? extra : undefined,
    servingGrams: servingGramsOf(product),
    version: product.last_modified_t ? `off-${product.last_modified_t}` : "off",
  };

  const food = await db.food.upsert({
    where: { source_externalId: { source: FoodSource.OFF, externalId: code } },
    create: { source: FoodSource.OFF, externalId: code, ...values },
    update: values,
  });

  return { imported: true, foodId: food.id };
}
