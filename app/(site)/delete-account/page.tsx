import type { Metadata } from "next";
import styles from "../site.module.css";

export const metadata: Metadata = {
  title: "Delete account",
};

const EMAIL = "hello@nomnom.clupai.com";

export default function DeleteAccountPage()
{
  return (
    <>
      <h1 className={styles.pageTitle}>Delete your account</h1>
      <div className={styles.prose}>
        <h2>In the app</h2>
        <ol>
          <li>Open Settings</li>
          <li>Under Account, tap Delete account</li>
          <li>Type DELETE and tap Delete for good</li>
        </ol>
        <p>It happens straight away. Every meal, weigh-in, target, setup answer and waitlist spot is deleted, and copies in our backups are gone within 30 days.</p>

        <h2>By email</h2>
        <p>If you no longer have the app, email <a href={`mailto:${EMAIL}`}>{EMAIL}</a> from the address on your account and ask us to delete it. We&apos;ll do it within 7 days and reply when it&apos;s done.</p>

        <h2>Subscriptions</h2>
        <p>Deleting your account doesn&apos;t cancel nomnom Plus. Cancel it in your App Store or Google Play account so you aren&apos;t charged again.</p>
      </div>
    </>
  );
}
