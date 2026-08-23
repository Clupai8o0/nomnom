/**
 * Everything the log is unsure about, oldest problem first. Two kinds land
 * here: an item with no grams at all, and an item the service marked MEDIUM or
 * LOW because it came from a photo rather than a scale.
 *
 * The queue is the honest consequence of "an unresolvable portion fails
 * loudly" — a guessed number would never have shown up anywhere.
 */

import { redirect } from "next/navigation";
import Link from "next/link";
import { resolveActor } from "@/lib/server/actor";
import { listLowConfidence, ServiceError } from "@/lib/services";
import { EntryList } from "../EntryList";
import { Footer } from "../Footer";
import styles from "../app.module.css";

export const dynamic = "force-dynamic";

export default async function Review()
{
  const actor = await resolveActor().catch((error) => {
    if (error instanceof ServiceError && error.code === "UNAUTHORIZED") {
      redirect("/login");
    }
    throw error;
  });
  const entries = await listLowConfidence(actor, { limit: 30 });
  const items = entries.reduce((acc, e) => acc + e.items.filter((i) => i.needsResolution).length, 0);

  return (
    <main className={styles.shell}>
      <header className={styles.masthead}>
        <Link className={styles.wordmark} href="/today">nomnom</Link>
        <span className={styles.date}>Review</span>
      </header>

      <section>
        <h2 className={styles.sectionLabel}>
          {entries.length === 0 ? "Nothing to look at" : `${items} to work out`}
        </h2>

        {entries.length === 0 ? (
          <div className={`${styles.card} ${styles.empty}`}>
            Every item has a weight behind it. Nothing to work out.
          </div>
        ) : (
          <>
            <p className={styles.reviewNote}>
              These items have no weight behind them — the portion could not be worked out,
              so nothing was guessed and nothing was counted. Tap one and give it a number,
              or swap it for a food the database knows.
            </p>
            <EntryList entries={entries} timezone={actor.timezone} showDate />
          </>
        )}
      </section>

      <Footer />
    </main>
  );
}
