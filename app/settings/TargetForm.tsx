"use client";

/**
 * Targets are effective-dated server-side: saving today never rewrites how
 * yesterday was judged. Macro targets are optional because most people only
 * ever care about the calorie number and one of protein.
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { TargetSnapshot } from "@/lib/services";
import { trpc } from "@/lib/trpc";
import styles from "../app.module.css";
import form from "./form.module.css";

const OPTIONAL = [
  { key: "protein", label: "Protein" },
  { key: "carbs", label: "Carbs" },
  { key: "fat", label: "Fat" },
] as const;

export function TargetForm({ target, since }: { target: TargetSnapshot | null; since: string })
{
  const router = useRouter();
  const [values, setValues] = useState({
    energyKcal: target?.energyKcal?.toString() ?? "",
    protein: target?.protein?.toString() ?? "",
    carbs: target?.carbs?.toString() ?? "",
    fat: target?.fat?.toString() ?? "",
  });
  const [saved, setSaved] = useState(false);

  const save = trpc.targets.set.useMutation({
    onSuccess: () => {
      setSaved(true);
      router.refresh();
    },
  });

  const optional = (raw: string) => {
    const n = Number(raw);
    return raw.trim() === "" || !Number.isFinite(n) ? undefined : n;
  };

  return (
    <section className={`${styles.card} ${form.card}`}>
      <div>
        <h2 className={form.heading}>Daily target</h2>
        <p className={form.lede}>
          {target
            ? `In effect since ${since}. Changing it applies from today onward — past days keep the target they were logged against.`
            : "Nothing set yet, so the Today screen shows a total without a target."}
        </p>
      </div>

      <form
        className={form.grid}
        onSubmit={(event) => {
          event.preventDefault();
          setSaved(false);
          const energyKcal = Number(values.energyKcal);
          if (!Number.isFinite(energyKcal) || energyKcal <= 0) {
            return;
          }
          save.mutate({
            energyKcal,
            protein: optional(values.protein),
            carbs: optional(values.carbs),
            fat: optional(values.fat),
          });
        }}
      >
        <label className={`${form.field} ${form.wide}`}>
          <span className={form.label}>Calories</span>
          <input
            className={`${form.input} tnum`}
            type="number"
            inputMode="numeric"
            min="1"
            required
            value={values.energyKcal}
            onChange={(e) => setValues({ ...values, energyKcal: e.target.value })}
          />
        </label>

        {OPTIONAL.map(({ key, label }) => (
          <label key={key} className={form.field}>
            <span className={form.label}>{label} <span className={form.optional}>g, optional</span></span>
            <input
              className={`${form.input} tnum`}
              type="number"
              inputMode="numeric"
              min="0"
              value={values[key]}
              onChange={(e) => setValues({ ...values, [key]: e.target.value })}
            />
          </label>
        ))}

        <div className={form.actions}>
          <button className={form.primary} type="submit" disabled={save.isPending}>
            {save.isPending ? "Saving…" : "Save target"}
          </button>
          {saved && <span className={form.ok}>Saved.</span>}
          {save.error && <span className={form.error} role="alert">{save.error.message}</span>}
        </div>
      </form>
    </section>
  );
}
