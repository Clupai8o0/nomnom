/**
 * USDA FoodData Central -> our own Postgres.
 *
 * We import rather than call their API because a request-time lookup would put
 * a third party in the path of every meal you log. Re-runnable: rows are keyed
 * on (source, externalId) and upserted, so running it twice is a no-op.
 *
 * Foundation + SR Legacy are the two whole-food sets. SR Legacy is frozen in
 * 2018 and still the best household-portion table in existence — "1 medium"
 * = 118 g is exactly what a photo of dinner needs.
 */

import { createReadStream } from "node:fs";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { db } from "@/lib/db";
import { FoodSource, ImportStatus } from "@/lib/generated/prisma/enums";
import { Prisma } from "@/lib/generated/prisma/client";
import { normaliseSearchText } from "./foods";
import type { ImportReport } from "./types";

export type UsdaDataset = "foundation" | "sr_legacy" | "branded";

const DATASETS: Record<UsdaDataset, { key: string; match: RegExp; source: FoodSource }> = {
  foundation: {
    key: "FoundationFoods",
    match: /foundation_food_json_([\d-]+)\.json$/,
    source: FoodSource.USDA_FOUNDATION,
  },
  sr_legacy: {
    key: "SRLegacyFoods",
    match: /sr_legacy_food_json_([\d-]+)\.json$/,
    source: FoodSource.USDA_SR_LEGACY,
  },
  branded: {
    key: "BrandedFoods",
    match: /branded_food_json_([\d-]+)\.json$/,
    source: FoodSource.USDA_BRANDED,
  },
};

// FDC nutrient ids. Energy has three spellings depending on the dataset.
const ENERGY_KCAL = [1008, 2048, 2047];
const ENERGY_KJ = 1062;
const CORE = { protein: 1003, fat: 1004, carbs: 1005, fiber: 1079 };
const EXTRA: Record<string, number> = {
  sodiumMg: 1093,
  sugarsG: 2000,
  saturatedFatG: 1258,
  cholesterolMg: 1253,
  calciumMg: 1087,
  ironMg: 1089,
  potassiumMg: 1092,
};

const ML_PER_CUP = 236.588;
const ML_PER_TBSP = 14.7868;
const ML_PER_TSP = 4.92892;

type FdcNutrient = { nutrient?: { id?: number; unitName?: string }; amount?: number };
type FdcPortion = {
  amount?: number;
  value?: number;
  gramWeight?: number;
  sequenceNumber?: number;
  modifier?: string;
  measureUnit?: { name?: string; abbreviation?: string };
};
type FdcFood = {
  fdcId: number;
  description: string;
  dataType?: string;
  brandOwner?: string;
  brandName?: string;
  gtinUpc?: string;
  servingSize?: number;
  servingSizeUnit?: string;
  foodNutrients?: FdcNutrient[];
  foodPortions?: FdcPortion[];
  labelNutrients?: Record<string, { value?: number }>;
};

/**
 * The SR Legacy file is 200 MB. JSON.parse would hold the whole thing plus its
 * object graph in memory at once, so we walk the top-level array instead and
 * hand back one record at a time.
 */
async function* streamRecords(file: string, key: string): AsyncGenerator<FdcFood>
{
  const stream = createReadStream(file, { encoding: "utf8", highWaterMark: 1 << 20 });
  let buffer = "";
  let started = false;

  for await (const chunk of stream) {
    buffer += chunk;
    if (!started) {
      const at = buffer.indexOf(`"${key}"`);
      if (at === -1) {
        continue;
      }
      const bracket = buffer.indexOf("[", at);
      if (bracket === -1) {
        continue;
      }
      buffer = buffer.slice(bracket + 1);
      started = true;
    }

    // Scan state is rebuilt per chunk and the unconsumed tail is re-scanned, so
    // a record split across a chunk boundary is never counted twice.
    let consumed = 0;
    let depth = 0;
    let start = -1;
    let inString = false;
    let escaped = false;

    for (let i = 0; i < buffer.length; i += 1) {
      const ch = buffer[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === "\\") {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === "{") {
        if (depth === 0) {
          start = i;
        }
        depth += 1;
      } else if (ch === "}") {
        depth -= 1;
        if (depth === 0 && start >= 0) {
          yield JSON.parse(buffer.slice(start, i + 1)) as FdcFood;
          consumed = i + 1;
          start = -1;
        }
      }
    }
    buffer = buffer.slice(consumed);
  }
}

function amountOf(nutrients: FdcNutrient[], id: number): number | null
{
  const hit = nutrients.find((n) => n.nutrient?.id === id && typeof n.amount === "number");
  return hit?.amount ?? null;
}

function energyKcalOf(nutrients: FdcNutrient[]): number | null
{
  for (const id of ENERGY_KCAL) {
    const hit = nutrients.find(
      (n) => n.nutrient?.id === id && typeof n.amount === "number" && n.nutrient?.unitName?.toLowerCase() === "kcal",
    );
    if (hit?.amount !== undefined) {
      return hit.amount;
    }
  }
  const kj = amountOf(nutrients, ENERGY_KJ);
  return kj === null ? null : kj / 4.184;
}

function portionLabel(portion: FdcPortion): string | null
{
  const amount = portion.amount ?? portion.value ?? 1;
  const unit = portion.measureUnit?.name;
  const modifier = portion.modifier?.trim();
  const named = unit && unit !== "undetermined" ? unit : null;
  const tail = [named, modifier].filter(Boolean).join(", ");
  if (!tail) {
    return null;
  }
  return `${amount} ${tail}`;
}

/**
 * A cup that weighs 240 g tells us the density, which is how ml becomes grams.
 * SR Legacy leaves measureUnit as "undetermined" and puts the real unit in the
 * modifier ("cup, chopped"), so the built label is what we parse.
 */
const VOLUME_LABEL = /^([\d.]+)\s+(cup|tbsp|tablespoon|tsp|teaspoon|fl oz|ml|milliliter)\b/i;
const ML_PER_UNIT: Record<string, number> = {
  cup: ML_PER_CUP,
  tbsp: ML_PER_TBSP,
  tablespoon: ML_PER_TBSP,
  tsp: ML_PER_TSP,
  teaspoon: ML_PER_TSP,
  "fl oz": 29.5735,
  ml: 1,
  milliliter: 1,
};

function densityOf(portions: Array<{ label: string; grams: number }>): number | null
{
  for (const portion of portions) {
    const m = portion.label.match(VOLUME_LABEL);
    if (!m) {
      continue;
    }
    const ml = Number(m[1]) * ML_PER_UNIT[m[2].toLowerCase()];
    if (ml > 0 && portion.grams > 0) {
      return Math.round((portion.grams / ml) * 1000) / 1000;
    }
  }
  return null;
}

function servingGramsOf(portions: FdcPortion[], food: FdcFood): number | null
{
  const racc = portions.find((p) => p.measureUnit?.name === "RACC" && p.gramWeight);
  if (racc?.gramWeight) {
    return racc.gramWeight;
  }
  if (food.servingSize && food.servingSizeUnit?.toLowerCase() === "g") {
    return food.servingSize;
  }
  return null;
}

type Mapped = {
  food: Prisma.FoodUncheckedCreateInput;
  portions: Array<{ label: string; grams: number; isDefault: boolean }>;
};

function mapFood(food: FdcFood, source: FoodSource, version: string): Mapped | null
{
  const nutrients = food.foodNutrients ?? [];
  const energyKcal = energyKcalOf(nutrients);
  const protein = amountOf(nutrients, CORE.protein);
  const carbs = amountOf(nutrients, CORE.carbs);
  const fat = amountOf(nutrients, CORE.fat);

  // A row with no macros is not a food, it is a lab record. Skip it rather than
  // let it turn up in search and log as zero calories.
  if (energyKcal === null || protein === null || carbs === null || fat === null) {
    return null;
  }

  const extra: Record<string, number> = {};
  for (const [key, id] of Object.entries(EXTRA)) {
    const value = amountOf(nutrients, id);
    if (value !== null) {
      extra[key] = value;
    }
  }

  const rawPortions = (food.foodPortions ?? []).filter((p) => (p.gramWeight ?? 0) > 0);
  const portions = rawPortions
    .map((p) => ({ label: portionLabel(p), grams: p.gramWeight!, seq: p.sequenceNumber ?? 99 }))
    .filter((p): p is { label: string; grams: number; seq: number } => p.label !== null)
    .sort((a, b) => a.seq - b.seq)
    .map((p, i) => ({ label: p.label, grams: p.grams, isDefault: i === 0 }));

  const brand = food.brandOwner ?? food.brandName ?? null;

  return {
    food: {
      source,
      externalId: String(food.fdcId),
      version,
      name: food.description,
      brand,
      barcode: food.gtinUpc ?? null,
      searchText: normaliseSearchText(food.description, brand),
      isWholeFood: !brand,
      energyKcal: Math.round(energyKcal * 10) / 10,
      protein,
      carbs,
      fat,
      fiber: amountOf(nutrients, CORE.fiber),
      nutrients: Object.keys(extra).length > 0 ? (extra as Prisma.InputJsonValue) : Prisma.JsonNull,
      densityGPerMl: densityOf(portions),
      servingGrams: servingGramsOf(rawPortions, food),
    },
    portions,
  };
}

async function findFile(dataDir: string, match: RegExp): Promise<{ file: string; version: string } | null>
{
  const names = await readdir(dataDir);
  const hits = names
    .map((name) => ({ name, m: name.match(match) }))
    .filter((h): h is { name: string; m: RegExpMatchArray } => h.m !== null)
    .sort((a, b) => a.m[1].localeCompare(b.m[1]));
  const latest = hits[hits.length - 1];
  return latest ? { file: path.join(dataDir, latest.name), version: latest.m[1] } : null;
}

async function flush(batch: Mapped[]): Promise<number>
{
  if (batch.length === 0) {
    return 0;
  }
  await db.$transaction(
    batch.flatMap((row) => [
      db.food.upsert({
        where: { source_externalId: { source: row.food.source, externalId: row.food.externalId } },
        create: row.food,
        update: row.food,
      }),
    ]),
  );

  // Portions are replaced wholesale: the dataset is the authority on them.
  const ids = await db.food.findMany({
    where: {
      OR: batch.map((row) => ({ source: row.food.source, externalId: row.food.externalId })),
    },
    select: { id: true, source: true, externalId: true },
  });
  const byKey = new Map(ids.map((f) => [`${f.source}:${f.externalId}`, f.id]));

  const wanted = batch.flatMap((row) => {
    const foodId = byKey.get(`${row.food.source}:${row.food.externalId}`);
    return foodId ? row.portions.map((p) => ({ foodId, ...p })) : [];
  });
  const foodIds = [...new Set(wanted.map((p) => p.foodId))];
  if (foodIds.length > 0) {
    await db.$transaction([
      db.foodPortion.deleteMany({ where: { foodId: { in: foodIds } } }),
      db.foodPortion.createMany({ data: wanted }),
    ]);
  }
  return batch.length;
}

export async function importUsda(input: {
  datasets: UsdaDataset[];
  dataDir: string;
  dryRun?: boolean;
  batchSize?: number;
  onProgress?: (seen: number) => void;
}): Promise<ImportReport>
{
  const started = Date.now();
  const batchSize = input.batchSize ?? 200;
  const errors: string[] = [];
  let rowsSeen = 0;
  let rowsUpserted = 0;
  let rowsSkipped = 0;
  let runId = "dry-run";

  for (const dataset of input.datasets) {
    const spec = DATASETS[dataset];
    const found = await findFile(input.dataDir, spec.match);
    if (!found) {
      errors.push(`no ${dataset} file in ${input.dataDir} — run scripts/fetch-usda.sh`);
      continue;
    }

    const run = input.dryRun
      ? null
      : await db.importRun.create({ data: { source: spec.source, version: found.version } });
    if (run) {
      runId = run.id;
    }

    let batch: Mapped[] = [];
    let seenHere = 0;
    let upsertedHere = 0;
    let skippedHere = 0;

    try {
      for await (const record of streamRecords(found.file, spec.key)) {
        seenHere += 1;
        rowsSeen += 1;
        const mapped = mapFood(record, spec.source, found.version);
        if (!mapped) {
          skippedHere += 1;
          rowsSkipped += 1;
          continue;
        }
        batch.push(mapped);
        if (batch.length >= batchSize) {
          if (!input.dryRun) {
            await flush(batch);
          }
          upsertedHere += batch.length;
          rowsUpserted += batch.length;
          batch = [];
          input.onProgress?.(rowsSeen);
        }
      }
      if (batch.length > 0) {
        if (!input.dryRun) {
          await flush(batch);
        }
        upsertedHere += batch.length;
        rowsUpserted += batch.length;
      }
      if (run) {
        await db.importRun.update({
          where: { id: run.id },
          data: {
            status: ImportStatus.SUCCEEDED,
            finishedAt: new Date(),
            rowsSeen: seenHere,
            rowsUpserted: upsertedHere,
            rowsSkipped: skippedHere,
          },
        });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      errors.push(`${dataset}: ${message}`);
      if (run) {
        await db.importRun.update({
          where: { id: run.id },
          data: { status: ImportStatus.FAILED, finishedAt: new Date(), error: message },
        });
      }
    }
  }

  return {
    runId,
    source: input.datasets.join("+"),
    rowsSeen,
    rowsUpserted,
    rowsSkipped,
    durationMs: Date.now() - started,
    errors,
  };
}
