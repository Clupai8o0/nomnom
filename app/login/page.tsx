"use client";

/**
 * The only sign-in there is. Reached two ways: straight, to read your numbers,
 * or mid-OAuth, when Claude's connector needs to know who you are. In the
 * second case the authorization query rides along in the URL and has to be
 * handed back untouched — it is signed.
 */

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import styles from "../auth.module.css";

function LoginForm()
{
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const oauth = params.get("client_id") !== null;

  async function submit(event: React.FormEvent)
  {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const { error: failure } = await authClient.signIn.email({ email, password });
    if (failure) {
      setError(failure.message ?? "That didn't work.");
      setBusy(false);
      return;
    }
    if (oauth) {
      // A full navigation, not a router push: the destination is an API route
      // that answers with a redirect the browser has to follow itself.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = `/api/auth/oauth2/authorize?${params.toString()}`;
      return;
    }
    router.push("/today");
  }

  return (
    <form className={styles.card} onSubmit={submit}>
      <div>
        <div className={styles.mark}>nomnom</div>
        <p className={styles.lede}>
          {oauth ? "Sign in to connect Claude to your food log." : "Sign in to see your numbers."}
        </p>
      </div>

      <div className={styles.field}>
        <label className={styles.label} htmlFor="email">Email</label>
        <input
          id="email"
          className={styles.input}
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>

      <div className={styles.field}>
        <label className={styles.label} htmlFor="password">Password</label>
        <input
          id="password"
          className={styles.input}
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>

      {error ? <p className={styles.error} role="alert">{error}</p> : null}

      <button className={styles.primary} type="submit" disabled={busy}>
        {busy ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}

export default function Login()
{
  return (
    <main className={styles.screen}>
      <Suspense fallback={null}>
        <LoginForm />
      </Suspense>
    </main>
  );
}
