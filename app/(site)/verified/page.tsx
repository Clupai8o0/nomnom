import type { Metadata } from "next";
import styles from "../site.module.css";

export const metadata: Metadata = {
  title: "Email confirmed",
};

type Props = {
  searchParams: Promise<{ error?: string }>;
};

export default async function VerifiedPage({ searchParams }: Props)
{
  const { error } = await searchParams;

  return (
    <>
      {error ? (
        <>
          <h1 className={styles.pageTitle}>Email confirmation</h1>
          <p className={styles.notice}>That link has expired or was already used.</p>
        </>
      ) : (
        <>
          <h1 className={styles.pageTitle}>Email confirmed</h1>
          <p className={styles.notice}>You can go back to nomnom now.</p>
        </>
      )}
    </>
  );
}