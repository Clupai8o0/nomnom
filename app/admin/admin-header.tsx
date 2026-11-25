"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SignOutButton } from "./sign-out-button";
import styles from "./admin.module.css";

const links = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/users", label: "Users" },
  { href: "/admin/waitlist", label: "Waitlist" },
];

export function AdminHeader({ email }: { email: string })
{
  const pathname = usePathname();

  return (
    <header className={styles.header}>
      <Link href="/admin" className={styles.brand}>
        nomnom admin
      </Link>
      <nav className={styles.nav} aria-label="Admin">
        {links.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            aria-current={pathname === link.href ? "page" : undefined}
          >
            {link.label}
          </Link>
        ))}
      </nav>
      <div className={styles.session}>
        <span>{email}</span>
        <SignOutButton />
      </div>
    </header>
  );
}