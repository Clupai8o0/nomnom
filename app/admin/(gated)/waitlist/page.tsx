import Link from "next/link";
import { listWaitlist } from "@/lib/services/admin";
import { FEATURES, type FeatureKey } from "@/lib/services/plans";
import { formatNumber, formatWhen } from "../../format";
import styles from "../../admin.module.css";
import { ForbiddenGate } from "../../forbidden-gate";
import { pageAdmin } from "../../page-admin";

type Props = {
  searchParams: Promise<{ feature?: string }>;
};

export default async function AdminWaitlistPage({ searchParams }: Props)
{
  const { feature } = await searchParams;
  const admin = await pageAdmin();
  if (!admin) {
    return <ForbiddenGate />;
  }
  const { entries, counts } = await listWaitlist(admin, { feature });

  const featureKeys = (Object.keys(FEATURES) as FeatureKey[]).filter((key) => FEATURES[key].status === "waitlist");

  const csvHref = (() => {
    const params = new URLSearchParams();
    if (feature) {
      params.set("feature", feature);
    }
    const query = params.toString();
    return query ? `/admin/waitlist/csv?${query}` : "/admin/waitlist/csv";
  })();

  return (
    <>
      <h1 className={styles.h1}>Waitlist</h1>

      <div className={styles.tileGrid}>
        {featureKeys.map((key) => (
          <article key={key} className={styles.tile}>
            <p className={styles.tileLabel}>{FEATURES[key].title}</p>
            <p className={styles.tileValue}>{formatNumber(counts[key] ?? 0)}</p>
          </article>
        ))}
      </div>

      <div className={styles.filterChips} role="navigation" aria-label="Filter by feature">
        <Link href="/admin/waitlist" aria-current={feature ? undefined : "true"}>
          All
        </Link>
        {featureKeys.map((key) => (
          <Link
            key={key}
            href={`/admin/waitlist?feature=${encodeURIComponent(key)}`}
            aria-current={feature === key ? "true" : undefined}
          >
            {FEATURES[key].title}
          </Link>
        ))}
      </div>

      <p className={styles.btnRow} style={{ marginBottom: "1.25rem" }}>
        <a href={csvHref} className={`${styles.btn} ${styles.btnPrimary}`}>
          Download CSV
        </a>
      </p>

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Email</th>
              <th scope="col">Feature</th>
              <th scope="col">User</th>
              <th scope="col">Joined</th>
            </tr>
          </thead>
          <tbody>
            {entries.length === 0 ? (
              <tr>
                <td colSpan={4} className={styles.muted}>
                  No waitlist entries{feature ? " for this feature" : ""}.
                </td>
              </tr>
            ) : (
              entries.map((row) => (
                <tr key={row.id}>
                  <td>{row.email}</td>
                  <td>{FEATURES[row.feature as keyof typeof FEATURES]?.title ?? row.feature}</td>
                  <td>{row.userId ?? "—"}</td>
                  <td>{formatWhen(row.createdAt)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}