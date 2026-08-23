/**
 * The two numbers you set rather than log: what you are aiming at, and what
 * the scale said. Everything else in this app arrives from Claude.
 */

import { redirect } from "next/navigation";
import Link from "next/link";
import { resolveActor } from "@/lib/server/actor";
import { addDays, getTargets, getWeightRange, todayFor, ServiceError } from "@/lib/services";
import { Footer } from "../Footer";
import { TargetForm } from "./TargetForm";
import { WeightForm } from "./WeightForm";
import styles from "../app.module.css";

export const dynamic = "force-dynamic";

/** An ISO date is a storage format, not something to show someone. */
function sinceLabel(date: string, timezone: string, today: string): string
{
  if (date === today) {
    return "today";
  }
  return new Intl.DateTimeFormat("en-AU", {
    timeZone: timezone, day: "numeric", month: "long", year: "numeric",
  }).format(new Date(`${date}T12:00:00Z`));
}

export default async function Settings()
{
  const actor = await resolveActor().catch((error) => {
    if (error instanceof ServiceError && error.code === "UNAUTHORIZED") {
      redirect("/login");
    }
    throw error;
  });
  const today = todayFor(actor);
  const [target, weight] = await Promise.all([
    getTargets(actor),
    getWeightRange(actor, addDays(today, -90), today),
  ]);

  return (
    <main className={styles.shell}>
      <header className={styles.masthead}>
        <Link className={styles.wordmark} href="/today">nomnom</Link>
        <span className={styles.date}>Settings</span>
      </header>

      <TargetForm
        target={target}
        since={target ? sinceLabel(target.effectiveFrom, actor.timezone, today) : ""}
      />
      <WeightForm points={weight.points} changeKg={weight.changeKg} />

      <Footer />
    </main>
  );
}
