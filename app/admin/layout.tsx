import type { Metadata } from "next";
import styles from "./admin.module.css";

export const metadata: Metadata = {
  title: { default: "Admin", template: "%s · nomnom admin" },
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: React.ReactNode })
{
  return (
    <div className={styles.shell}>
      <div className={styles.inner}>{children}</div>
    </div>
  );
}
