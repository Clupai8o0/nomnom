/**
 * Which model and photo size are enough? Runs the app's real meal prompt over
 * Nutrition5k dishes (calories measured by weighing) and prints error, speed
 * and cost per setup. Usage: tsx scripts/meal-eval.ts <data dir> [out.json]
 * The data dir holds sample.csv and jpg640/, jpg512/, jpg384/.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { MEAL_PROMPT, RawMeal } from "@/lib/services/ai";

type Setup = { name: string; model: string; size: number; thinking: boolean; price: [number, number]; prompt?: string };

/** Same shape as RawMeal plus grams per item, for prompts that weigh before they count. */
const GramsMeal = RawMeal.extend({ items: z.array(z.object({ name: z.string(), grams: z.number(), kcal: z.number() })) });

const SETUPS: Setup[] = [
  { name: "haiku-640-nothink (app today)", model: "claude-haiku-5-5", size: 640, thinking: false, price: [0.1, 0.5] },
  { name: "haiku-512-nothink", model: "claude-haiku-5-5", size: 512, thinking: false, price: [0.1, 0.5] },
  { name: "haiku-384-nothink", model: "claude-haiku-5-5", size: 384, thinking: false, price: [0.1, 0.5] },
  { name: "haiku-640-think", model: "claude-haiku-5-5", size: 640, thinking: true, price: [0.1, 0.5] },
  { name: "sonnet-640", model: "claude-sonnet-5-5", size: 640, thinking: true, price: [2, 10] },
  { name: "opus-640", model: "claude-opus-5-5", size: 640, thinking: true, price: [4, 20] },
];

type Row = { setup: string; dish: string; truth: number; guess: number | null; ms: number; usd: number; questions: number; error?: string };

const client = new Anthropic({ timeout: 60_000, maxRetries: 2 });

async function run(setup: Setup, dir: string, dish: string, truth: number): Promise<Row>
{
  const data = readFileSync(`${dir}/jpg${setup.size}/${dish}.jpg`).toString("base64");
  const started = Date.now();
  try {
    const response = await client.beta.messages.parse({
      model: setup.model,
      max_tokens: 4000,
      ...(setup.thinking ? {} : { thinking: { type: "disabled" as const } }),
      output_config: { effort: "low", format: zodOutputFormat(setup.name.includes("grams") ? GramsMeal : RawMeal) },
      messages: [{ role: "user", content: [
        { type: "image", source: { type: "base64", media_type: "image/jpeg", data } },
        { type: "text", text: setup.prompt ?? MEAL_PROMPT },
      ] }],
    });
    const ms = Date.now() - started;
    const u = response.usage;
    const usd = (u.input_tokens * setup.price[0] + u.output_tokens * setup.price[1]) / 1e6;
    const meal = response.parsed_output;
    if (!meal) {
      return { setup: setup.name, dish, truth, guess: null, ms, usd, questions: 0, error: response.stop_reason ?? "no output" };
    }
    return { setup: setup.name, dish, truth, guess: meal.estimateKcal, ms, usd, questions: meal.questions.length };
  } catch (error) {
    return { setup: setup.name, dish, truth, guess: null, ms: Date.now() - started, usd: 0, questions: 0, error: String(error).slice(0, 200) };
  }
}

async function pool<T>(jobs: (() => Promise<T>)[], width: number): Promise<T[]>
{
  const out: T[] = [];
  let next = 0;
  async function worker(): Promise<void>
  {
    while (next < jobs.length) {
      const i = next++;
      out[i] = await jobs[i]();
    }
  }
  await Promise.all(Array.from({ length: width }, worker));
  return out;
}

function median(xs: number[]): number
{
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) {
    return NaN;
  }
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

async function main(): Promise<void>
{
  const dir = process.argv[2];
  const outFile = process.argv[3] ?? `${dir}/results.json`;
  const dishes = readFileSync(`${dir}/sample.csv`, "utf8").trim().split("\n").slice(1)
    .map((line) => line.split(","))
    .map(([dish, kcal]) => ({ dish, truth: Number(kcal) }));
  const width = Number(process.env.WIDTH ?? 6);
  if (!Number.isInteger(width) || width < 1 || dishes.some((d) => !(d.truth > 0))) {
    throw new Error("WIDTH must be a positive integer and every kcal must be positive");
  }
  const only = process.env.SETUPS?.split(",");
  // PROMPTS_DIR: one Haiku setup per .txt prompt file, at the app's settings.
  const promptsDir = process.env.PROMPTS_DIR;
  const all = promptsDir
    ? readdirSync(promptsDir).filter((f) => f.endsWith(".txt")).sort().map((f): Setup => ({
      name: f.replace(/\.txt$/, ""), model: "claude-haiku-5-5", size: 640, thinking: false, price: [0.1, 0.5],
      prompt: readFileSync(`${promptsDir}/${f}`, "utf8").trim(),
    }))
    : SETUPS;
  const setups = only ? all.filter((s) => only.some((o) => s.name.startsWith(o))) : all;
  const reps = Number(process.env.REPS ?? 1);
  const jobs = setups.flatMap((s) => dishes.flatMap((d) => Array.from({ length: reps }, () => () => run(s, dir, d.dish, d.truth))));
  const rows = await pool(jobs, width);
  writeFileSync(outFile, JSON.stringify(rows, null, 2));

  console.log("setup | median err % | mean err % | within 20% | within 30% | bias % | median s | $ per 1000 photos | failed | questions");
  for (const s of setups) {
    const mine = rows.filter((r) => r.setup === s.name);
    const ok = mine.filter((r) => r.guess !== null);
    const errs = ok.map((r) => Math.abs((r.guess as number) - r.truth) / r.truth * 100);
    const bias = ok.map((r) => ((r.guess as number) - r.truth) / r.truth * 100);
    const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
    console.log([
      s.name,
      median(errs).toFixed(0),
      mean(errs).toFixed(0),
      `${errs.filter((e) => e <= 20).length}/${ok.length}`,
      `${errs.filter((e) => e <= 30).length}/${ok.length}`,
      mean(bias).toFixed(0),
      (median(mine.map((r) => r.ms)) / 1000).toFixed(1),
      (mean(mine.map((r) => r.usd)) * 1000).toFixed(2),
      mine.length - ok.length,
      mean(ok.map((r) => r.questions)).toFixed(1),
    ].join(" | "));
  }
}

main();
