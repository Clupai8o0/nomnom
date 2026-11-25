import type { Metadata } from "next";
import styles from "../site.module.css";

export const metadata: Metadata = {
  title: "Privacy",
};

const EMAIL = "hello@nomnom.clupai.com";

export default function PrivacyPage()
{
  return (
    <>
      <h1 className={styles.pageTitle}>Privacy</h1>
      <div className={styles.prose}>
        <p>Last updated 25 November 2026. nomnom keeps the numbers you log and nothing else it doesn&apos;t need. We don&apos;t sell data, show ads or use tracking tools.</p>

        <h2>What we collect</h2>
        <ul>
          <li>Your account: email, and your name if Apple or Google shares it. Passwords are stored only as a hash.</li>
          <li>What you log: each meal&apos;s name, calories, time and your answers to its questions; each weigh-in; your calorie target.</li>
          <li>What you tell us in setup, if you choose to: sex, birth year, height, weight, activity and goal. We use it only to suggest a calorie target.</li>
          <li>Your time zone, so a late snack lands on the right day.</li>
          <li>Which upcoming features you joined the waitlist for.</li>
          <li>If you subscribe: which plan you have and when it renews, from Apple or Google through RevenueCat. We never see your card.</li>
          <li>A count of how many photos and typed meals we read for you each day, to keep the service fair.</li>
          <li>For security: your IP address and device type when you sign in, kept with your session and in short-lived rate-limit records.</li>
        </ul>

        <h2>Photos stay on your phone</h2>
        <p>When you snap a meal or your scale, the app sends a small copy of the photo to our server, which passes it to Claude and returns the result. We don&apos;t save the photo anywhere. The original stays in your phone&apos;s storage, under your control.</p>

        <h2>What Claude sees</h2>
        <p>Claude is an AI model made by Anthropic. It sees the photo or the words you type to describe a meal, and nothing else: not your name, email or history. Anthropic handles it under its commercial terms, which say it does not train its models on this data. It may keep it for a short time to check for misuse. The app asks before it sends your first photo, and you can log by typing numbers instead.</p>

        <h2>Where it&apos;s stored</h2>
        <p>Your data lives in a Postgres database run by Neon in Sydney, Australia, and our server runs on Vercel in Sydney. The companies that help run nomnom are Vercel (hosting), Neon (database), Anthropic (reading photos), RevenueCat (subscriptions), Resend (the emails that confirm your address or reset your password), and Apple and Google (sign-in and payments). Each gets only what its job needs.</p>

        <h2>Deletion</h2>
        <p>Delete your account in the app under Settings, Account, Delete account, or <a href="/delete-account">follow these steps</a>. Everything goes at once: meals, weigh-ins, targets, setup answers and waitlist spots. If you signed in with Apple, we also tell Apple to end nomnom&apos;s access to your Apple ID. Copies in our database backups are gone within 30 days. Deleting the account doesn&apos;t cancel a subscription; cancel that in your App Store or Google Play account.</p>

        <h2>Your rights</h2>
        <p>You can ask for a copy of your data, ask us to correct it, or complain about how we handle it. Email us and we&apos;ll answer within 30 days. If you&apos;re in Australia and unhappy with our answer, you can contact the Office of the Australian Information Commissioner.</p>

        <h2>Children</h2>
        <p>nomnom is for people 16 and over. The app won&apos;t suggest a calorie target to anyone under 19.</p>

        <h2>Contact</h2>
        <p><a href={`mailto:${EMAIL}`}>{EMAIL}</a></p>
      </div>
    </>
  );
}
