import { SignOutButton } from "./sign-out-button";
import styles from "./admin.module.css";

export function ForbiddenGate()
{
  return (
    <div className={styles.inner}>
      <div className={styles.gate}>
        <p>This account isn&apos;t an admin.</p>
        <SignOutButton className={`${styles.btn} ${styles.btnPrimary}`} />
      </div>
    </div>
  );
}
