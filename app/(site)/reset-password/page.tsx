import type { Metadata } from "next";
import Link from "next/link";
import { ResetPasswordForm } from "./reset-password-form";
import styles from "../site.module.css";

export const metadata: Metadata = {
  title: "Reset password",
};

type Props = {
  searchParams: Promise<{ token?: string; error?: string }>;
};

export default async function ResetPasswordPage({ searchParams }: Props)
{
  const { token, error } = await searchParams;
  const bad = Boolean(error) || !token?.trim();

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
        <ResetPasswordForm token={token!.trim()} />
      )}
    </>
  );
}