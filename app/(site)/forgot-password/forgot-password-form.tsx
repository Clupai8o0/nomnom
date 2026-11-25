"use client";

import { createAuthClient } from "better-auth/react";
import { useState } from "react";
import styles from "../site.module.css";

const authClient = createAuthClient({
  baseURL: typeof window !== "undefined" ? window.location.origin : "",
});

type Phase = "form" | "sent" | "rate" | "network";

export function ForgotPasswordForm()
{
  const [email, setEmail] = useState("");
  const [phase, setPhase] = useState<Phase>("form");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>)
  {
    event.preventDefault();
    setBusy(true);
    try {
      const { error } = await authClient.requestPasswordReset({
        email: email.trim(),
        redirectTo: "/reset-password",
      });
      if (error?.status === 429) {
        setPhase("rate");
      } else if (error && (!error.status || error.status >= 500)) {
        setPhase("network");
      } else {
        // Same answer whether or not the email has an account.
        setPhase("sent");
      }
    } catch {
      setPhase("network");
    } finally {
      setBusy(false);
    }
  }

  if (phase === "sent") {
    return (
      <p className={styles.success}>
        If that email has a nomnom account, a reset link is on its way. It works for one hour.
      </p>
    );
  }

  if (phase === "rate") {
    return (
      <p className={styles.error} role="alert">
        Too many tries. Wait a little and try again.
      </p>
    );
  }

  if (phase === "network") {
    return (
      <p className={styles.error} role="alert">
        Couldn&apos;t send it. Check your connection and try again.
      </p>
    );
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)}>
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