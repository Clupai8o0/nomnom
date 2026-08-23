import { redirect } from "next/navigation";
import { resolveActor } from "@/lib/server/actor";
import { addDays, getDay, getRange, todayFor, ServiceError } from "@/lib/services";
import { Trend } from "../Trend";
import { EntryList } from "../EntryList";
import { Footer } from "../Footer";
import styles from "../app.module.css";

export const dynamic = "force-dynamic";

export default async function Today()
{
  const actor = await resolveActor().catch((error) => {
    if (error instanceof ServiceError && error.code === "UNAUTHORIZED") {
      redirect("/login");
    }
    throw error;
  });
  const date = todayFor(actor);
  const [day, range] = await Promise.all([
    getDay(actor, date),
    getRange(actor, addDays(date, -13), date),
  ]);

  const target = day.target?.energyKcal ?? null;
  const eaten = Math.round(day.totals.energyKcal);
  const pct = target ? Math.min((eaten / target) * 100, 100) : 0;
  const over = target !== null && eaten > target;

  const heading = new Intl.DateTimeFormat("en-AU", {
    timeZone: actor.timezone,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(`${date}T12:00:00Z`));

  return (
    <main className={styles.shell}>
      <header className={styles.masthead}>
        <span className={styles.wordmark}>nomnom</span>
        <span className={styles.date}>{heading}</span>
      </header>

      <section className={`${styles.card} ${styles.hero}`}>
        <div>
          <span className={`${styles.total} tnum`}>{eaten.toLocaleString("en-AU")}</span>
          <span className={styles.unit}>kcal</span>
        </div>
        {target !== null && (
          <>
            <div className={styles.meter} role="img" aria-label={`${eaten} of ${target} kcal`}>
              <div
                className={`${styles.meterFill} ${over ? styles.meterFillOver : ""}`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <p className={`${styles.remaining} tnum`}>
              {over
                ? `${(eaten - target).toLocaleString("en-AU")} over ${target.toLocaleString("en-AU")} today`
                : `${(target - eaten).toLocaleString("en-AU")} left of ${target.toLocaleString("en-AU")} today`}
              {day.rolling7Kcal !== null && ` · ${day.rolling7Kcal.toLocaleString("en-AU")} average this week`}
            </p>
          </>
        )}
      </section>

      <section className={styles.macros}>
        {([
          ["Protein", day.totals.protein],
          ["Carbs", day.totals.carbs],
          ["Fat", day.totals.fat],
        ] as const).map(([label, value]) => (
          <div key={label} className={styles.macro}>
            <span className={styles.macroLabel}>{label}</span>
            <span className={`${styles.macroValue} tnum`}>{Math.round(value)} g</span>
          </div>
        ))}
      </section>

      <section>
        <h2 className={styles.sectionLabel}>Today</h2>
        {day.entries.length === 0 ? (
          <div className={`${styles.card} ${styles.empty}`}>
            Nothing logged yet. Send Claude a photo of your next meal.
          </div>
        ) : (
          <EntryList entries={day.entries} timezone={actor.timezone} />
        )}
      </section>

      <Trend range={range} target={day.target} timezone={actor.timezone} />

      <section className={styles.momentum}>
        <p className={styles.identity}>{day.momentum.identityLine}</p>
        <p className={`${styles.votes} tnum`}>
          {day.momentum.votesCast.toLocaleString("en-AU")} meals logged
          {day.momentum.streakDays > 0 && ` · ${day.momentum.streakDays} day streak`}
        </p>
        <div className={styles.pips} aria-hidden="true">
          {day.momentum.last30.map((d) => (
            <span key={d.date} className={`${styles.pip} ${d.logged ? "" : styles.pipOff}`} />
          ))}
        </div>
      </section>

      <Footer needsALook={day.needsALookCount} />
    </main>
  );
}
