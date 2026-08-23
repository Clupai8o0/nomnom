"use client";

/**
 * The raw reading is stored; the number shown is the trend. Day-to-day weight
 * is mostly water and timing, and reacting to it is how people quit — so the
 * headline is the smoothed line and the reading you just typed is the footnote.
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { WeightPoint } from "@/lib/services";
import { trpc } from "@/lib/trpc";
import { authClient } from "@/lib/auth-client";
import styles from "../app.module.css";
import form from "./form.module.css";

function Sparkline({ points }: { points: WeightPoint[] })
{
  if (points.length < 2) {
    return null;
  }
  const W = 320;
  const H = 60;
  const values = points.map((p) => p.trendKg);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const x = (i: number) => (i / (points.length - 1)) * (W - 4) + 2;
  const y = (kg: number) => H - 4 - ((kg - min) / span) * (H - 8);

  const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)} ${y(p.trendKg).toFixed(1)}`).join(" ");

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className={form.spark}
      role="img"
      aria-label={`Trend from ${values[0].toFixed(1)} to ${values[values.length - 1].toFixed(1)} kg`}
    >
      <path d={line} className={form.sparkLine} />
      <circle cx={x(points.length - 1)} cy={y(values[values.length - 1])} r="3" className={form.sparkEnd} />
    </svg>
  );
}

export function WeightForm({ points, changeKg }: { points: WeightPoint[]; changeKg: number | null })
{
  const router = useRouter();
  const [kg, setKg] = useState("");
  const latest = points[points.length - 1] ?? null;

  const log = trpc.weight.log.useMutation({
    onSuccess: () => {
      setKg("");
      router.refresh();
    },
  });

  return (
    <>
      <section className={`${styles.card} ${form.card}`}>
        <div>
          <h2 className={form.heading}>Weight</h2>
          {latest ? (
            <p className={`${form.lede} tnum`}>
              Trend {latest.trendKg.toFixed(1)} kg
              {changeKg !== null && ` · ${changeKg > 0 ? "+" : ""}${changeKg.toFixed(1)} kg over 90 days`}
              {" · "}last reading {latest.kg.toFixed(1)} kg
            </p>
          ) : (
            <p className={form.lede}>No readings yet. One a week is plenty.</p>
          )}
        </div>

        <Sparkline points={points} />

        <form
          className={form.inline}
          onSubmit={(event) => {
            event.preventDefault();
            const value = Number(kg);
            if (Number.isFinite(value) && value > 0) {
              log.mutate({ kg: value });
            }
          }}
        >
          <label className={form.field}>
            <span className={form.label}>Today&rsquo;s reading</span>
            <input
              className={`${form.input} tnum`}
              type="number"
              inputMode="decimal"
              step="0.1"
              min="1"
              placeholder="kg"
              required
              value={kg}
              onChange={(e) => setKg(e.target.value)}
            />
          </label>
          <button className={form.primary} type="submit" disabled={log.isPending}>
            {log.isPending ? "Saving…" : "Log it"}
          </button>
          {log.error && <span className={form.error} role="alert">{log.error.message}</span>}
        </form>
      </section>

      <button
        className={form.signOut}
        onClick={async () => {
          await authClient.signOut();
          router.push("/login");
        }}
      >
        Sign out
      </button>
    </>
  );
}
