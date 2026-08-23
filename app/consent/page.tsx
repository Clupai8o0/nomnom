"use client";

/**
 * The OAuth consent screen. Shown once, when Claude's connector first asks for
 * access. It exists because the spec requires it, so its job is to be honest
 * and short: say what the connector will be able to do, in food terms.
 */

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import styles from "../auth.module.css";

type Grant = { name: string; why: string };

/**
 * Scope names are protocol jargon. These are the same permissions in food
 * terms — and grouped, because a six-item list on a screen you see once gets
 * scrolled past rather than read.
 */
const MEANING: Record<string, Grant[]> = {
  food: [
    { name: "Log and correct meals", why: "Add entries, fix portions, delete mistakes." },
    { name: "Read your days and trends", why: "Totals, targets, weight, streak." },
  ],
  openid: [{ name: "Know who you are", why: "Your name and email address. Signs you in." }],
  offline_access: [{ name: "Stay connected", why: "So you don't sign in again every day." }],
};

function grantsFor(scopes: string[]): Grant[]
{
  const seen = new Set<string>();
  return scopes.flatMap((scope) => MEANING[scope] ?? []).filter((grant) => {
    if (seen.has(grant.name)) {
      return false;
    }
    seen.add(grant.name);
    return true;
  });
}

function ConsentForm()
{
  const params = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"accept" | "deny" | null>(null);

  const client = params.get("client_name") ?? params.get("client_id") ?? "An application";
  const scopes = (params.get("scope") ?? "").split(" ").filter(Boolean);

  async function decide(accept: boolean)
  {
    setBusy(accept ? "accept" : "deny");
    setError(null);
    const response = await fetch("/api/auth/oauth2/consent", {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ accept, oauth_query: window.location.search }),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok || !body?.redirect_uri) {
      setError(body?.error_description ?? "Couldn't complete that. Try connecting again.");
      setBusy(null);
      return;
    }
    window.location.href = body.redirect_uri;
  }

  return (
    <div className={styles.card}>
      <div>
        <div className={styles.mark}>nomnom</div>
        <p className={styles.lede}>{client} wants to read and write your food log.</p>
      </div>

      <ul className={styles.scopes}>
        {grantsFor(scopes).map((grant) => (
          <li key={grant.name}>
            <span className={styles.scopeName}>{grant.name}</span>
            <span className={styles.scopeWhy}>{grant.why}</span>
          </li>
        ))}
      </ul>

      {error ? <p className={styles.error} role="alert">{error}</p> : null}

      <div className={styles.row}>
        <button className={styles.primary} onClick={() => decide(true)} disabled={busy !== null}>
          {busy === "accept" ? "Connecting…" : "Connect"}
        </button>
        <button className={styles.secondary} onClick={() => decide(false)} disabled={busy !== null}>
          Cancel
        </button>
      </div>
    </div>
  );
}

export default function Consent()
{
  return (
    <main className={styles.screen}>
      <Suspense fallback={null}>
        <ConsentForm />
      </Suspense>
    </main>
  );
}
