/**
 * A server shell around the form, so the form can be told whether Google is
 * configured without the client id leaving the server.
 */

import { Suspense } from "react";
import { googleEnabled } from "@/lib/auth";
import { LoginForm } from "./LoginForm";
import styles from "../auth.module.css";

export default function Login()
{
  return (
    <main className={styles.screen}>
      <Suspense fallback={null}>
        <LoginForm google={googleEnabled()} />
      </Suspense>
    </main>
  );
}
