import Link from "next/link";
import { FEATURES } from "@/lib/services/plans";
import styles from "./site.module.css";

const waitlistFeatures = Object.entries(FEATURES).filter(([, meta]) => meta.status === "waitlist");

export default function HomePage()
{
  return (
    <>
      <header className={styles.header}>
        <h1 className={styles.logo}>nomnom</h1>
        <p className={styles.pitch}>Snap your meal. Get the calories. Keep the streak.</p>
      </header>

      <div className={styles.storeRow}>
        <a href="#" className={styles.storeBadge}>
          Coming soon to the App Store
        </a>
        <a href="#" className={styles.storeBadge}>
          Coming soon to Google Play
        </a>
      </div>

      <section aria-labelledby="whats-next">
        <h2 id="whats-next" className={styles.sectionTitle}>
          What&apos;s next
        </h2>
        <ul className={styles.featureList}>
          {waitlistFeatures.map(([key, meta]) => (
            <li key={key}>
              <article className={styles.featureCard}>
                <h3>{meta.title}</h3>
                <p>{meta.blurb}</p>
                <span className={styles.featureTag}>Waitlist</span>
              </article>
            </li>
          ))}
        </ul>
      </section>

      <p className={styles.footer} style={{ marginTop: "2rem" }}>
        <Link href="/privacy">Privacy</Link>
        {" · "}
        <Link href="/support">Support</Link>
      </p>
    </>
  );
}