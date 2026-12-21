"use client";

/**
 * The only sign-in there is. Reached two ways: straight, to read your numbers,
 * or mid-OAuth, when Claude's connector needs to know who you are. In the
 * second case the authorization query rides along in the URL and has to be
 * handed back untouched — it is signed.
 *
 * Google leaves the page and comes back, so it is told both places up front:
 * where to land when it works, and this same URL (query and all) when it does
 * not. Better Auth appends `error=` to the second, which is how a refused
 * Google account turns into a line on this card.
 */

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import styles from "../auth.module.css";

/** What Better Auth's OAuth callback can send back, in words. */
const GOOGLE_ERRORS: Record<string, string> = {
  signup_disabled: "That Google account isn't the one on this nomnom.",
  account_not_linked: "That Google account can't be linked to this nomnom.",
  access_denied: "Google sign-in was cancelled.",
};

export function LoginForm({ google }: { google: boolean })
{
  const router = useRouter();
  const params = useSearchParams();

  // The signed authorization query, without whatever Google's round trip
  // added to it. The signature covers named parameters only, so stray ones
  // would not break it — but they have no business at the authorize endpoint.
  const query = new URLSearchParams(params);
  const returned = query.get("error");
  query.delete("error");
  query.delete("error_description");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(
    returned ? (GOOGLE_ERRORS[returned] ?? "Google sign-in didn't work.") : null,
  );
  const [busy, setBusy] = useState(false);

  const oauth = query.get("client_id") !== null;
  const authorize = `/api/auth/oauth2/authorize?${query.toString()}`;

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
      window.location.href = authorize;
      return;
    }
    router.push("/today");
  }

  async function withGoogle()
  {
    setBusy(true);
    setError(null);
    const here = query.size > 0 ? `/login?${query.toString()}` : "/login";
    const { error: failure } = await authClient.signIn.social({
      provider: "google",
      callbackURL: oauth ? authorize : "/today",
      errorCallbackURL: here,
    });
    // On success the browser is already leaving for Google.
    if (failure) {
      setError(failure.message ?? "Google sign-in didn't work.");
      setBusy(false);
    }
  }

  return (
    <form className={styles.card} onSubmit={submit}>
      <div>
        <div className={styles.mark}>nomnom</div>
        <p className={styles.lede}>
          {oauth ? "Sign in to connect Claude to your food log." : "Sign in to see your numbers."}
        </p>
      </div>

      {google ? (
        <>
          <button className={styles.google} type="button" onClick={withGoogle} disabled={busy}>
            <GoogleMark />
            Continue with Google
          </button>
          <p className={styles.or}>or with your password</p>
        </>
      ) : null}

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

/** Google's "G", in its own colours — their brand rules ask for it unaltered. */
function GoogleMark()
{
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}
