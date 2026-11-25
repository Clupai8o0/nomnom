import type { Metadata } from "next";
import styles from "../site.module.css";

export const metadata: Metadata = {
  title: "Support",
};

const EMAIL = "hello@nomnom.clupai.com";

export default function SupportPage()
{
  return (
    <>
      <h1 className={styles.pageTitle}>Support</h1>
      <div className={styles.prose}>
        <h2>Email us</h2>
        <p><a href={`mailto:${EMAIL}`}>{EMAIL}</a>. A real person answers, usually within two working days.</p>

        <h2>How accurate are the numbers?</h2>
        <p>They&apos;re estimates. Photos of plated food are often off by a third, and usually on the high side. What helps is the trend: the same habit of logging, day after day, shows which way you&apos;re going even when single meals are off. Answer the app&apos;s questions about oil and portions, or type the number from the label, when you want it closer.</p>

        <h2>I paid but don&apos;t have Plus</h2>
        <p>Open Settings, then nomnom Plus, then Restore purchases, signed in to the same App Store or Google Play account you paid with. If that doesn&apos;t fix it, email us your account email.</p>

        <h2>How do I cancel Plus?</h2>
        <p>In your phone&apos;s store settings: on iPhone, Settings, your name, Subscriptions; on Android, Google Play, Payments and subscriptions.</p>

        <h2>How do I delete my account?</h2>
        <p>In the app: Settings, Account, Delete account. Or <a href="/delete-account">see the other ways</a>.</p>
      </div>
    </>
  );
}
