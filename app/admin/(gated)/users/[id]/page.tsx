import Link from "next/link";
import { notFound } from "next/navigation";
import { getUser } from "@/lib/services/admin";
import { ServiceError } from "@/lib/services/errors";
import { FEATURES } from "@/lib/services/plans";
import { grantCompAction, revokeCompAction, setRoleAction } from "../../../actions";
import { formatNumber, formatWhen } from "../../../format";
import { PlanBadge } from "../../../plan-badge";
import styles from "../../../admin.module.css";
import { ForbiddenGate } from "../../../forbidden-gate";
import { pageAdmin } from "../../../page-admin";

type Props = {
  params: Promise<{ id: string }>;
};

export default async function AdminUserDetailPage({ params }: Props)
{
  const { id } = await params;
  const admin = await pageAdmin();
  if (!admin) {
    return <ForbiddenGate />;
  }

  let user: Awaited<ReturnType<typeof getUser>>;
  try {
    user = await getUser(admin, id);
  } catch (e) {
    if (e instanceof ServiceError && e.code === "NOT_FOUND") {
      notFound();
    }
    throw e;
  }

  return (
    <>
      <p className={styles.muted}>
        <Link href="/admin/users">← Users</Link>
      </p>
      <h1 className={styles.h1}>{user.email}</h1>

      <section className={styles.card} aria-labelledby="profile-heading">
        <h2 id="profile-heading" className={styles.h2}>
          Profile
        </h2>
        {user.profile ? (
          <dl className={styles.dl}>
            <dt>Name</dt>
            <dd>{user.name ?? "—"}</dd>
            <dt>Sex</dt>
            <dd>{user.profile.sex}</dd>
            <dt>Birth year</dt>
            <dd>{user.profile.birthYear}</dd>
            <dt>Height</dt>
            <dd>{user.profile.heightCm} cm</dd>
            <dt>Weight</dt>
            <dd>{user.profile.weightKg} kg</dd>
            <dt>Goal</dt>
            <dd>{user.profile.goal}</dd>
          </dl>
        ) : (
          <p className={styles.muted}>No profile yet.</p>
        )}
        <p className={styles.muted}>
          Target: {user.targetKcal != null ? `${formatNumber(user.targetKcal)} kcal` : "—"}
        </p>
        <p className={styles.muted}>
          Joined {formatWhen(user.createdAt)} · Last log {formatWhen(user.lastLogAt)}
        </p>
      </section>

      <section className={styles.card} aria-labelledby="meals-heading">
        <h2 id="meals-heading" className={styles.h2}>
          Recent meals
        </h2>
        {user.recentMeals.length === 0 ? (
          <p className={styles.muted}>No meals logged.</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">When</th>
                  <th scope="col">Title</th>
                  <th scope="col">kcal</th>
                </tr>
              </thead>
              <tbody>
                {user.recentMeals.map((meal) => (
                  <tr key={meal.id}>
                    <td>{formatWhen(meal.occurredAt)}</td>
                    <td>{meal.title}</td>
                    <td>{formatNumber(meal.kcal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={styles.card} aria-labelledby="plan-heading">
        <h2 id="plan-heading" className={styles.h2}>
          Plan
        </h2>
        <p style={{ marginBottom: "1rem" }}>
          <PlanBadge plan={user.plan} />
          {user.plan.expiresAt ? (
            <span className={styles.muted}> · expires {formatWhen(user.plan.expiresAt)}</span>
          ) : null}
        </p>

        <form action={grantCompAction}>
          <h3 className={styles.h2}>Give Plus free</h3>
          <input type="hidden" name="userId" value={user.id} />
          <div className={styles.field}>
            <label htmlFor="note">Note</label>
            <textarea
              id="note"
              name="note"
              className={styles.textarea}
              required
              placeholder="Why comp access?"
            />
          </div>
          <div className={styles.field}>
            <label htmlFor="expiresAt">End date (optional)</label>
            <input id="expiresAt" name="expiresAt" type="date" className={styles.input} />
          </div>
          <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`}>
            Grant Plus
          </button>
        </form>

        <form action={revokeCompAction} style={{ marginTop: "1rem" }}>
          <input type="hidden" name="userId" value={user.id} />
          <button type="submit" className={`${styles.btn} ${styles.btnDanger}`}>
            Take it back
          </button>
        </form>
      </section>

      <section className={styles.card} aria-labelledby="entitlements-heading">
        <h2 id="entitlements-heading" className={styles.h2}>
          Entitlements
        </h2>
        {user.entitlements.length === 0 ? (
          <p className={styles.muted}>No entitlement rows.</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Source</th>
                  <th scope="col">Store</th>
                  <th scope="col">Product</th>
                  <th scope="col">Expires</th>
                  <th scope="col">Revoked</th>
                  <th scope="col">Note</th>
                </tr>
              </thead>
              <tbody>
                {user.entitlements.map((row) => (
                  <tr key={row.id}>
                    <td>{row.source}</td>
                    <td>{row.store ?? "—"}</td>
                    <td>{row.productId ?? "—"}</td>
                    <td>{formatWhen(row.expiresAt)}</td>
                    <td>{formatWhen(row.revokedAt)}</td>
                    <td>{row.note ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={styles.card} aria-labelledby="waitlist-heading">
        <h2 id="waitlist-heading" className={styles.h2}>
          Waitlist
        </h2>
        {user.waitlist.length === 0 ? (
          <p className={styles.muted}>Not on any waitlists.</p>
        ) : (
          <ul>
            {user.waitlist.map((feature) => (
              <li key={feature}>
                {FEATURES[feature as keyof typeof FEATURES]?.title ?? feature}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={styles.card} aria-labelledby="role-heading">
        <h2 id="role-heading" className={styles.h2}>
          Role
        </h2>
        <form action={setRoleAction} className={styles.btnRow}>
          <input type="hidden" name="userId" value={user.id} />
          <label className={styles.muted} htmlFor="role">
            Account role
          </label>
          <select id="role" name="role" className={styles.select} defaultValue={user.role}>
            <option value="USER">User</option>
            <option value="ADMIN">Admin</option>
          </select>
          <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`}>
            Save role
          </button>
        </form>
      </section>
    </>
  );
}