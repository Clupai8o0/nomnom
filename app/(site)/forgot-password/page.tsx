import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { mailEnabled } from "@/lib/services/mail";
import { ForgotPasswordForm } from "./forgot-password-form";
import styles from "../site.module.css";

export const metadata: Metadata = {
  title: "Forgot password",
};

const EMAIL = "hello@nomnom.clupai.com";

export default async function ForgotPasswordPage()
{
  // Read the mail settings per request, not once at build time.
  await connection();
  const on = mailEnabled();

  return (
    <>
      <h1 className={styles.pageTitle}>Forgot password</h1>
      {on ? (
        <ForgotPasswordForm />
      ) : (
        <div className={styles.prose}>
          <p>
            Password reset isn&apos;t switched on yet. Email{" "}
            <a href={`mailto:${EMAIL}`}>{EMAIL}</a> and we&apos;ll sort it out.
          </p>
          <p>
            <Link href="/">Back to nomnom</Link>
          </p>
        </div>
      )}
    </>
  );
}