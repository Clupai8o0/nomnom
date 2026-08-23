"use client";

/**
 * Point the camera at a packet. The lookup checks our own database first and
 * falls back to Open Food Facts once, so the second time you scan the same
 * thing it resolves instantly.
 *
 * A barcode either resolves or it doesn't — there is deliberately no "closest
 * match", because silently logging a similar product is how you end up trusting
 * a number that was never yours.
 */

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { ItemSource, Unit } from "@/lib/generated/prisma/enums";
import type { BarcodeResult, FoodCandidate } from "@/lib/services";
import { trpc } from "@/lib/trpc";
import { useBarcodeScanner } from "./useBarcodeScanner";
import styles from "../app.module.css";
import scan from "./scan.module.css";

const NOT_FOUND: Record<string, string> = {
  invalid_checksum: "That isn't a valid barcode — the check digit doesn't add up.",
  not_in_database: "Nobody has catalogued this one yet. Search for it by name instead.",
  no_nutrition: "This product is catalogued but carries no nutrition information.",
};

function Found({ food, onLogged }: { food: FoodCandidate; onLogged: () => void })
{
  const router = useRouter();
  const suggested = food.yourTypicalGrams ?? food.servingGrams ?? 100;
  const [grams, setGrams] = useState(String(Math.round(suggested)));

  const log = trpc.entries.log.useMutation({
    onSuccess: () => {
      router.refresh();
      onLogged();
    },
  });

  const amount = Number(grams);
  const kcal = Number.isFinite(amount) ? Math.round((food.per100g.energyKcal * amount) / 100) : 0;

  return (
    <div className={`${styles.card} ${scan.found}`}>
      <div>
        <h2 className={scan.name}>{food.name}</h2>
        <p className={scan.brand}>
          {food.brand ?? "No brand listed"} · {Math.round(food.per100g.energyKcal)} kcal / 100 g
        </p>
      </div>

      <form
        className={scan.amount}
        onSubmit={(event) => {
          event.preventDefault();
          if (!Number.isFinite(amount) || amount <= 0) {
            return;
          }
          log.mutate({
            items: [{ foodId: food.foodId, quantity: amount, unit: Unit.G, source: ItemSource.BARCODE }],
            rawInput: `Scanned ${food.name}`,
          });
        }}
      >
        <label className={scan.field}>
          <span className={scan.label}>Amount</span>
          <input
            className={`${scan.input} tnum`}
            type="number"
            inputMode="decimal"
            min="1"
            step="any"
            autoFocus
            value={grams}
            onChange={(e) => setGrams(e.target.value)}
          />
        </label>
        <span className={scan.unitHint}>grams</span>
        <button className={scan.primary} type="submit" disabled={log.isPending}>
          {log.isPending ? "Logging…" : `Log ${kcal} kcal`}
        </button>
      </form>

      {food.yourTypicalGrams !== null && (
        <p className={scan.hint}>You usually have {Math.round(food.yourTypicalGrams)} g of this.</p>
      )}
      {log.error && <p className={scan.error} role="alert">{log.error.message}</p>}
    </div>
  );
}

export function Scanner()
{
  const utils = trpc.useUtils();
  const [result, setResult] = useState<BarcodeResult | null>(null);
  const [looking, setLooking] = useState(false);
  const [typed, setTyped] = useState("");

  const lookup = useCallback(async (code: string) => {
    setLooking(true);
    try {
      setResult(await utils.foods.barcode.fetch({ code }));
    } finally {
      setLooking(false);
    }
  }, [utils]);

  // The hook turns the camera off before calling back, so one barcode is one
  // lookup no matter how many frames it appears in.
  const { video, state, message, start, halt } = useBarcodeScanner(lookup);

  if (result?.found) {
    return (
      <Found
        food={result.food}
        onLogged={() => {
          setResult(null);
          setTyped("");
        }}
      />
    );
  }

  return (
    <section className={`${styles.card} ${scan.card}`}>
      <div className={scan.stage}>
        <video ref={video} className={scan.video} playsInline muted />
        {state !== "scanning" && (
          <div className={scan.overlay}>
            <button className={scan.primary} onClick={() => void start()} disabled={state === "starting"}>
              {state === "starting" ? "Starting camera…" : "Use the camera"}
            </button>
          </div>
        )}
      </div>

      {message && <p className={scan.hint}>{message}</p>}
      {looking && <p className={scan.hint}>Looking it up…</p>}
      {result && !result.found && (
        <p className={scan.error} role="alert">{NOT_FOUND[result.reason] ?? "Couldn't find that one."}</p>
      )}

      <form
        className={scan.manual}
        onSubmit={(event) => {
          event.preventDefault();
          const digits = typed.replace(/\D/g, "");
          if (digits.length >= 8) {
            halt();
            void lookup(digits);
          }
        }}
      >
        <label className={scan.field}>
          <span className={scan.label}>Or type the number</span>
          <input
            className={`${scan.input} tnum`}
            inputMode="numeric"
            pattern="[0-9 ]*"
            placeholder="9300675024235"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
        </label>
        <button className={scan.secondary} type="submit" disabled={looking}>Look up</button>
      </form>
    </section>
  );
}
