import type { Metadata } from "next";
import styles from "../site.module.css";

export const metadata: Metadata = {
  title: "Terms",
};

const EMAIL = "hello@nomnom.clupai.com";

export default function TermsPage()
{
  return (
    <>
      <h1 className={styles.pageTitle}>Terms</h1>
      <div className={styles.prose}>
        <p>Last updated 25 November 2026. By making an account you agree to these terms.</p>

        <h2>The service</h2>
        <p>nomnom helps you log what you eat and what you weigh. It reads photos with AI and gives an estimate of the calories. You must be 16 or over to use it.</p>

        <h2>Not medical advice</h2>
        <p>Calorie numbers in nomnom are estimates, and they can be wrong. A suggested target is a starting point worked out from general formulas, not a plan made for you. Talk to a doctor or dietitian before changing how you eat, especially if you are pregnant, have a medical condition, or have had an eating disorder. If you&apos;re struggling with food, in Australia you can call the Butterfly Foundation on 1800 33 4673.</p>

        <h2>Subscriptions</h2>
        <p>nomnom Plus is sold through the App Store or Google Play. It renews automatically until you cancel in your store account at least 24 hours before the renewal date. Refunds follow Apple&apos;s or Google&apos;s policy. If we stop offering a Plus feature you paid for, we&apos;ll tell you and offer a pro-rata refund for the unused time.</p>

        <h2>Your account</h2>
        <p>Keep your sign-in safe; you&apos;re responsible for what happens under your account. Don&apos;t misuse the service: no automated uploads, no attempts to get around the daily photo limit, no trying to break or copy the app.</p>

        <h2>Ending</h2>
        <p>You can delete your account at any time in the app. We may suspend an account that breaks these terms, and we&apos;ll tell you why unless the law stops us.</p>

        <h2>The legal part</h2>
        <p>Nothing in these terms limits your rights under the Australian Consumer Law. Beyond those rights, nomnom is provided as it is, and we aren&apos;t liable for decisions made from its estimates. These terms are governed by the law of Victoria, Australia. If we change them in a way that matters, we&apos;ll tell you in the app first.</p>

        <h2>Contact</h2>
        <p><a href={`mailto:${EMAIL}`}>{EMAIL}</a></p>
      </div>
    </>
  );
}
