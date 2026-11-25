import type { Metadata } from "next";
import Link from "next/link";
import { ResetPasswordForm } from "./reset-password-form";
import styles from "../site.module.css";

export const metadata: Metadata = {
  title: "Reset password",
  // The reset token is in this page's address; never send it on in a Referer.
  referrer: "no-referrer",
};

type Props = {
  searchParams: Promise<{ token?: string | string[]; error?: string | string[] }>;
};

export default async function ResetPasswordPage({ searchParams }: Props)
{
  const { token: raw, error } = await searchParams;
  const token = typeof raw === "string" ? raw.trim() : "";
  const bad = Boolean(error) || !token;

  return (
    <>
      <h1 className={styles.pageTitle}>Reset password</h1>
      {bad ? (
        <div className={styles.prose}>
          <p>That link has expired or was already used.</p>
          <p>
            <Link href="/forgot-password">Get a new link</Link>
          </p>
        </div>
      ) : (
        <ResetPasswordForm token={token} />
      )}
    </>
  );
}