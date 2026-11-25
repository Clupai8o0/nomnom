import { adminStats } from "@/lib/services/admin";
import { FEATURES, type FeatureKey } from "@/lib/services/plans";
import { formatNumber } from "../format";
import styles from "../admin.module.css";
import { ForbiddenGate } from "../forbidden-gate";
import { pageAdmin } from "../page-admin";

export default async function AdminOverviewPage()
{
  const admin = await pageAdmin();
  if (!admin) {
    return <ForbiddenGate />;
  }
  const stats = await adminStats(admin);

  const waitlistFeatures = (Object.keys(FEATURES) as FeatureKey[]).filter((key) => FEATURES[key].status === "waitlist");

  return (
    <>
      <h1 className={styles.h1}>Overview</h1>

      <section className={styles.section} aria-labelledby="users-heading">
        <h2 id="users-heading" className={styles.h2}>
          Users
        </h2>
        <div className={styles.tileGrid}>
          <article className={styles.tile}>
            <p className={styles.tileLabel}>Total</p>
            <p className={styles.tileValue}>{formatNumber(stats.users.total)}</p>
          </article>
          <article className={styles.tile}>
            <p className={styles.tileLabel}>New (7d)</p>
            <p className={styles.tileValue}>{formatNumber(stats.users.new7d)}</p>
          </article>
          <article className={styles.tile}>
            <p className={styles.tileLabel}>Active (7d)</p>
            <p className={styles.tileValue}>{formatNumber(stats.users.active7d)}</p>
          </article>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="activity-heading">
        <h2 id="activity-heading" className={styles.h2}>
          Activity
        </h2>
        <div className={styles.tileGrid}>
          <article className={styles.tile}>
            <p className={styles.tileLabel}>Meals (7d)</p>
            <p className={styles.tileValue}>{formatNumber(stats.meals7d)}</p>
          </article>
          <article className={styles.tile}>
            <p className={styles.tileLabel}>Weigh-ins (7d)</p>
            <p className={styles.tileValue}>{formatNumber(stats.weighIns7d)}</p>
          </article>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="ai-heading">
        <h2 id="ai-heading" className={styles.h2}>
          AI calls
        </h2>
        <div className={styles.tileGrid}>
          <article className={styles.tile}>
            <p className={styles.tileLabel}>Today</p>
            <p className={styles.tileValue}>{formatNumber(stats.ai.today)}</p>
          </article>
          <article className={styles.tile}>
            <p className={styles.tileLabel}>Last 7d</p>
            <p className={styles.tileValue}>{formatNumber(stats.ai.last7d)}</p>
          </article>
          <article className={styles.tile}>
            <p className={styles.tileLabel}>Failed (7d)</p>
            <p className={styles.tileValue}>{formatNumber(stats.ai.failed7d)}</p>
          </article>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="plus-heading">
        <h2 id="plus-heading" className={styles.h2}>
          Plus by source
        </h2>
        <div className={styles.tileGrid}>
          <article className={styles.tile}>
            <p className={styles.tileLabel}>Store</p>
            <p className={styles.tileValue}>{formatNumber(stats.plus.store)}</p>
          </article>
          <article className={styles.tile}>
            <p className={styles.tileLabel}>Comp</p>
            <p className={styles.tileValue}>{formatNumber(stats.plus.comp)}</p>
          </article>
          <article className={styles.tile}>
            <p className={styles.tileLabel}>Admin</p>
            <p className={styles.tileValue}>{formatNumber(stats.plus.admin)}</p>
          </article>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="waitlist-heading">
        <h2 id="waitlist-heading" className={styles.h2}>
          Waitlist by feature
        </h2>
        <div className={styles.tileGrid}>
          {waitlistFeatures.map((key) => (
            <article key={key} className={styles.tile}>
              <p className={styles.tileLabel}>{FEATURES[key].title}</p>
              <p className={styles.tileValue}>{formatNumber(stats.waitlist[key] ?? 0)}</p>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}