/** Eyeball search quality. Usage: pnpm tsx scripts/search-check.ts "rice white cooked" */
import "dotenv/config";
import { db } from "../lib/db";
import { resolveActor } from "../lib/server/actor";
import { searchFoods } from "../lib/services";

const QUERIES = [
  "chicken breast raw",
  "rice white cooked",
  "egg",
  "greek yoghurt",
  "banana",
  "olive oil",
  "protein shake",
  "broccoli steamed",
];

async function main()
{
  const actor = await resolveActor();
  const queries = process.argv.length > 2 ? process.argv.slice(2) : QUERIES;
  for (const query of queries) {
    const started = Date.now();
    const results = await searchFoods(actor, { query, limit: 3 });
    console.log(`\n"${query}"  (${Date.now() - started} ms)`);
    for (const r of results) {
      console.log(`  ${r.score.toFixed(3)}  ${r.name} — ${r.per100g.energyKcal} kcal, ${r.portions[0]?.label ?? "no portions"}`);
    }
  }
}

main().catch(console.error).finally(() => db.$disconnect());
