/**
 * The only navigation. Three places you occasionally need, kept out of the way
 * of the one number you came for. The review count only appears when there is
 * something to review — a permanent "0" is a nag.
 */

import Link from "next/link";
import styles from "./app.module.css";

export function Footer({ needsALook = 0 }: { needsALook?: number })
{
  return (
    <nav className={styles.footer}>
      <Link className={styles.footerLink} href="/review">
        Review{needsALook > 0 && <span className={styles.badge}>{needsALook}</span>}
      </Link>
      <Link className={styles.footerLink} href="/scan">Scan</Link>
      <Link className={styles.footerLink} href="/settings">Settings</Link>
    </nav>
  );
}
