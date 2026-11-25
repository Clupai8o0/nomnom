"use client";

import { createAuthClient } from "better-auth/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import styles from "./admin.module.css";

const authClient = createAuthClient({
  baseURL: typeof window !== "undefined" ? window.location.origin : "",
});

export function SignOutButton({ className }: { className?: string })
{
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function onSignOut()
  {
    setBusy(true);
    await authClient.signOut();
    router.push("/admin/sign-in");
    router.refresh();
  }

  return (
    <button
      type="button"
      className={className ?? styles.btn}
      onClick={() => void onSignOut()}
      disabled={busy}
    >
      {busy ? "Signing out…" : "Sign out"}
    </button>
  );
}