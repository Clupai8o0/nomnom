import { redirect } from "next/navigation";
import Link from "next/link";
import { resolveActor } from "@/lib/server/actor";
import { ServiceError } from "@/lib/services";
import { Footer } from "../Footer";
import { Scanner } from "./Scanner";
import styles from "../app.module.css";

export const dynamic = "force-dynamic";

export default async function Scan()
{
  await resolveActor().catch((error) => {
    if (error instanceof ServiceError && error.code === "UNAUTHORIZED") {
      redirect("/login");
    }
    throw error;
  });

  return (
    <main className={styles.shell}>
      <header className={styles.masthead}>
        <Link className={styles.wordmark} href="/today">nomnom</Link>
        <span className={styles.date}>Scan</span>
      </header>

      <Scanner />

      <Footer />
    </main>
  );
}
