import type { Plan } from "@/lib/services/admin-types";
import styles from "./admin.module.css";

export function PlanBadge({ plan }: { plan: Plan })
{
  if (plan.plus) {
    const source = plan.source ?? "COMP";
    return (
      <span className={`${styles.badge} ${styles.badgePlus}`} title={plan.expiresAt ?? undefined}>
        Plus · {source}
      </span>
    );
  }
  return <span className={styles.badge}>Free</span>;
}