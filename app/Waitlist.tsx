"use client";

/**
 * The only interactive thing on the public page. A plain form posting to a
 * server action, so it works before React has loaded and there is no query
 * client on a page that has nothing to query.
 */

import { useActionState } from "react";
import { join, type WaitlistState } from "./actions";
import styles from "./landing.module.css";

export function Waitlist()
{
  const [state, action, pending] = useActionState<WaitlistState, FormData>(join, { status: "idle" });

  if (state.status === "done") {
    return (
      <p className={styles.done} role="status">
        Noted. You will hear from me once, if at all.
      </p>
    );
  }

  return (
    <form className={styles.form} action={action}>
      <label className={styles.label} htmlFor="email">Email</label>
      <input
        id="email"
        name="email"
        className={styles.input}
        type="email"
        inputMode="email"
        autoComplete="email"
        placeholder="you@example.com"
        required
      />

      {/* No label, no tab stop, nothing to see. Anything in it came from a bot. */}
      <input className={styles.honey} type="text" name="website" tabIndex={-1} autoComplete="off" />

      {state.status === "error" ? (
        <p className={styles.error} role="alert">{state.message}</p>
      ) : null}

      <button className={styles.submit} type="submit" disabled={pending}>
        {pending ? "One moment…" : "Put me on the list"}
      </button>
    </form>
  );
}
