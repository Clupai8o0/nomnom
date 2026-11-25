import Link from "next/link";
import styles from "./site.module.css";

const legalLinks = [
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
  { href: "/support", label: "Support" },
  { href: "/delete-account", label: "Delete account" },
];

export default function SiteLayout({ children }: { children: React.ReactNode })
{
  return (
    <div className={styles.shell}>
      <div className={`${styles.wrap} ${styles.wrapWide}`}>
        {children}
        <footer className={styles.footer}>
          <nav aria-label="Legal and support">
            {legalLinks.map((link) => (
              <Link key={link.href} href={link.href}>
                {link.label}
              </Link>
            ))}
          </nav>
          <p>© nomnom</p>
        </footer>
      </div>
    </div>
  );
}