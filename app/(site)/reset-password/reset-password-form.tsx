"use client";

import { createAuthClient } from "better-auth/react";
import Link from "next/link";
import { useEffect, useState } from "react";
import styles from "../site.module.css";

const authClient = createAuthClient({
  baseURL: typeof window !== "undefined" ? window.location.origin : "",
});

type Phase = "form" | "success" | "expired";

export function ResetPasswordForm({ token }: { token: string })
{
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [phase, setPhase] = useState<Phase>("form");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // Drop the token from the address bar and history once the page has it.
  useEffect(() => {
    window.history.replaceState(null, "", "/reset-password");
  }, []);

  const need = Math.max(0, 12 - password.length);
  const ready = password.length >= 12 && password.length <= 128;

  async function onSubmit(event: React.FormEvent<HTMLFormElement>)
  {
    event.preventDefault();
    if (!ready) {
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const { error } = await authClient.resetPassword({ newPassword: password, token });
      if (!error) {
        setPhase("success");
      } else if (error.status === 429) {
        setProblem("Too many tries. Wait a little and try again.");
      } else if (error.code === "PASSWORD_TOO_SHORT" || error.code === "PASSWORD_TOO_LONG") {
        setProblem("Use 12 to 128 characters.");
      } else if (!error.status || error.status >= 500) {
        setProblem("Couldn't change it. Check your connection and try again.");
      } else {
        setPhase("expired");
      }
    } catch {
      setProblem("Couldn't change it. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (phase === "success") {
    return (
      <p className={styles.success}>Password changed. Open nomnom and sign in with it.</p>
    );
  }

  if (phase === "expired") {
    return (
      <div className={styles.prose}>
        <p>That link has expired or was already used.</p>
        <p>
          <Link href="/forgot-password">Get a new link</Link>
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)}>
      {problem ? <p className={styles.error} role="alert">{problem}</p> : null}
      <div className={styles.field}>
        <label htmlFor="password">New password</label>
        <div className={styles.passwordWrap}>
          <input
            id="password"
            name="password"
            type={show ? "text" : "password"}
            autoComplete="new-password"
            className={styles.input}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={12}
            maxLength={128}
          />
          <button type="button" className={styles.textBtn} onClick={() => setShow((on) => !on)}>
            {show ? "Hide" : "Show"}
          </button>
        </div>
        <p className={styles.hint}>
          {password.length >= 12 ? "At least 12 characters." : `At least 12 characters. ${need} to go.`}
        </p>
      </div>
      <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`} disabled={busy || !ready}>
        {busy ? "Saving…" : "Change password"}
      </button>
    </form>
  );
}