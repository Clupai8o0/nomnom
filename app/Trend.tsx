/**
 * Fourteen days at a glance. Bars are what you ate; the line is the seven-day
 * rolling average, which is the only part worth reacting to — a single day is
 * mostly water and timing.
 *
 * Server-rendered SVG. No chart library, no client JavaScript.
 */

import type { RangeSummary, TargetSnapshot } from "@/lib/services";
import styles from "./app.module.css";

const W = 320;
const H = 96;
const PAD = 4;
const BAR_GAP = 3;

function path(points: Array<[number, number]>): string
{
  return points.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
}

export function Trend({ range, target, timezone }: {
  range: RangeSummary;
  target: TargetSnapshot | null;
  timezone: string;
})
{
  const days = range.days;
  if (days.length === 0) {
    return null;
  }

  const ceiling = Math.max(
    ...days.map((d) => d.totals.energyKcal),
    ...days.map((d) => d.rolling7Kcal ?? 0),
    target?.energyKcal ?? 0,
    1,
  ) * 1.1;

  const barWidth = (W - PAD * 2 - BAR_GAP * (days.length - 1)) / days.length;
  const y = (kcal: number) => H - PAD - (kcal / ceiling) * (H - PAD * 2);
  const centre = (i: number) => PAD + i * (barWidth + BAR_GAP) + barWidth / 2;

  const average = days
    .map((d, i) => (d.rolling7Kcal === null ? null : [centre(i), y(d.rolling7Kcal)] as [number, number]))
    .filter((p): p is [number, number] => p !== null);

  const dayName = (date: string) => new Intl.DateTimeFormat("en-AU", {
    timeZone: timezone, weekday: "narrow",
  }).format(new Date(`${date}T12:00:00Z`));

  const logged = days.filter((d) => d.entryCount > 0).length;
  const summary = `${days.length} days, ${logged} logged, averaging ${Math.round(range.averages.energyKcal)} kcal`;

  return (
    <section>
      <h2 className={styles.sectionLabel}>Last {days.length} days</h2>
      <div className={`${styles.card} ${styles.trend}`}>
        <svg viewBox={`0 0 ${W} ${H}`} className={styles.chart} role="img" aria-label={summary}>
          {target && target.energyKcal < ceiling && (
            <line
              x1={PAD} x2={W - PAD} y1={y(target.energyKcal)} y2={y(target.energyKcal)}
              className={styles.chartTarget}
            />
          )}
          {days.map((d, i) => {
            const top = y(d.totals.energyKcal);
            return (
              <rect
                key={d.date}
                x={PAD + i * (barWidth + BAR_GAP)}
                y={Math.min(top, H - PAD - 2)}
                width={barWidth}
                height={Math.max(H - PAD - top, d.entryCount > 0 ? 2 : 0)}
                rx={Math.min(barWidth / 2, 4)}
                className={styles.chartBar}
              />
            );
          })}
          {average.length > 1 && <path d={path(average)} className={styles.chartLine} />}
        </svg>

        <div className={styles.chartAxis} aria-hidden="true">
          {days.map((d) => <span key={d.date}>{dayName(d.date)}</span>)}
        </div>

        <p className={`${styles.trendNote} tnum`}>
          {/* The average is over the days you logged, so with nothing logged there
              is no average — and "0 kcal a day" would be a claim about your eating. */}
          {logged === 0
            ? "Nothing logged in this fortnight yet."
            : `${Math.round(range.averages.energyKcal).toLocaleString("en-AU")} kcal a day on average`}
          {logged > 0 && target && ` · target ${target.energyKcal.toLocaleString("en-AU")}`}
        </p>
      </div>
    </section>
  );
}
