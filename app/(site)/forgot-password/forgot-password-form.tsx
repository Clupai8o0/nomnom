"use client";

import { createAuthClient } from "better-auth/react";
import { useState } from "react";
import styles from "../site.module.css";

const authClient = createAuthClient({
  baseURL: typeof window !== "undefined" ? window.location.origin : "",
});


export function ForgotPasswordForm()
{
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>)
  {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      const { error } = await authClient.requestPasswordReset({
        email: email.trim(),
        redirectTo: "/reset-password",
      });
      if (error?.status === 429) {
        setProblem("Too many tries. Wait a little and try again.");
      } else if (error && (!error.status || error.status >= 500)) {
        setProblem("Couldn't send it. Check your connection and try again.");
      } else {
        // Same answer whether or not the email has an account.
        setSent(true);
      }
    } catch {
      setProblem("Couldn't send it. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <p className={styles.success}>
        If that email has a nomnom account, a reset link is on its way. It works for one hour.
      </p>
    );
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)}>
      {problem ? <p className={styles.error} role="alert">{problem}</p> : null}
      <p className={styles.notice}>We&apos;ll email you a link to choose a new password.</p>
      <div className={styles.field}>
        <label htmlFor="email">Email</label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          className={styles.input}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </div>
      <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`} disabled={busy}>
        {busy ? "Sending…" : "Send reset link"}
      </button>
    </form>
  );
}