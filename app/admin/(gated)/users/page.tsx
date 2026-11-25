import Link from "next/link";
import { listUsers } from "@/lib/services/admin";
import { formatNumber, formatWhen } from "../../format";
import { PlanBadge } from "../../plan-badge";
import styles from "../../admin.module.css";
import { ForbiddenGate } from "../../forbidden-gate";
import { pageAdmin } from "../../page-admin";

type Props = {
  searchParams: Promise<{ q?: string; cursor?: string }>;
};

export default async function AdminUsersPage({ searchParams }: Props)
{
  const { q, cursor } = await searchParams;
  const admin = await pageAdmin();
  if (!admin) {
    return <ForbiddenGate />;
  }
  const { users, nextCursor } = await listUsers(admin, { q, cursor, take: 50 });

  const nextHref = (() => {
    if (!nextCursor) {
      return null;
    }
    const params = new URLSearchParams();
    if (q) {
      params.set("q", q);
    }
    params.set("cursor", nextCursor);
    return `/admin/users?${params.toString()}`;
  })();

  return (
    <>
      <h1 className={styles.h1}>Users</h1>

      <form className={styles.searchRow} method="get" action="/admin/users">
        <div className={styles.field}>
          <label htmlFor="q">Search</label>
          <input
            id="q"
            name="q"
            type="search"
            className={styles.input}
            defaultValue={q ?? ""}
            placeholder="Email or name"
            autoComplete="off"
          />
        </div>
        <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`}>
          Search
        </button>
      </form>

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Email</th>
              <th scope="col">Name</th>
              <th scope="col">Role</th>
              <th scope="col">Joined</th>
              <th scope="col">Last log</th>
              <th scope="col">Meals 30d</th>
              <th scope="col">Plan</th>
            </tr>
          </thead>
          <tbody>
            {users.length === 0 ? (
              <tr>
                <td colSpan={7} className={styles.muted}>
                  No users match this search.
                </td>
              </tr>
            ) : (
              users.map((user) => (
                <tr key={user.id}>
                  <td>
                    <Link href={`/admin/users/${user.id}`}>{user.email}</Link>
                  </td>
                  <td>{user.name ?? "—"}</td>
                  <td>
                    {user.role === "ADMIN" ? (
                      <span className={`${styles.badge} ${styles.badgeAdmin}`}>Admin</span>
                    ) : (
                      "User"
                    )}
                  </td>
                  <td>{formatWhen(user.createdAt)}</td>
                  <td>{formatWhen(user.lastLogAt)}</td>
                  <td>{formatNumber(user.meals30d)}</td>
                  <td>
                    <PlanBadge plan={user.plan} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {nextHref ? (
        <p style={{ marginTop: "1.25rem" }}>
          <Link href={nextHref} className={`${styles.btn} ${styles.btnPrimary}`}>
            Load more
          </Link>
        </p>
      ) : null}
    </>
  );
}