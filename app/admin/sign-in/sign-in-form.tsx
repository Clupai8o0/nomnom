"use client";

import { createAuthClient } from "better-auth/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import styles from "../admin.module.css";

const authClient = createAuthClient({
  baseURL: typeof window !== "undefined" ? window.location.origin : "",
});

/**
 * Google is offered because an admin-by-email (`NOMNOM_ADMIN_EMAILS`) needs a
 * verified address, and only Google or Apple verifies one. Such an account
 * may have no password at all.
 */
export function AdminSignInForm({ google, failed }: { google: boolean; failed: boolean })
{
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(failed ? "Google sign-in didn't finish. Try again." : null);
  const [busy, setBusy] = useState(false);

  async function withGoogle()
  {
    setError(null);
    setBusy(true);
    await authClient.signIn.social(
      { provider: "google", callbackURL: "/admin", errorCallbackURL: "/admin/sign-in?failed=1" },
      {
        onError: (ctx) => {
          setError(ctx.error.message ?? "Could not start Google sign-in.");
          setBusy(false);
        },
      },
    );
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>)
  {
    event.preventDefault();
    setError(null);
    setBusy(true);
    await authClient.signIn.email(
      { email, password },
      {
        onSuccess: () => {
          router.push("/admin");
          router.refresh();
        },
        onError: (ctx) => {
          setError(ctx.error.message ?? "Could not sign in.");
          setBusy(false);
        },
      },
    );
  }

  return (
    <div className={styles.signInCard}>
      <h1 className={styles.h1}>Admin sign in</h1>
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      {google ? (
        <div className={styles.field}>
          <button type="button" className={`${styles.btn} ${styles.btnPrimary}`} disabled={busy} onClick={() => void withGoogle()}>
            Continue with Google
          </button>
        </div>
      ) : null}
      <form onSubmit={(e) => void onSubmit(e)}>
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
        <div className={styles.field}>
          <label htmlFor="password">Password</label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            className={styles.input}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>
        <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`} disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </div>
  );
}