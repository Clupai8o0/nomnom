/**
 * Leaving the signed-in app, by sign-out, account deletion or any 401.
 * Drops the stored session, the cached `today`/`me` and RevenueCat's user,
 * then lands on sign-in with nothing underneath, so Back can't return to a
 * signed-out Home.
 */

import { router } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { authClient, forgetSession } from "./auth";
import { purchasesLogOut } from "./purchases";
import { signedOut, whenUnauthorized } from "./store";

let leaving: Promise<void> | null = null;

whenUnauthorized(() => {
  void leaveToSignIn();
});

/** `endServerSession` asks the server to end it too; a 401 means it already has. */
export function leaveToSignIn(options: { endServerSession?: boolean } = {}): Promise<void>
{
  if (!leaving) {
    leaving = leave(options.endServerSession === true).finally(() => {
      leaving = null;
    });
  }
  return leaving;
}

async function leave(endServerSession: boolean): Promise<void>
{
  if (endServerSession) {
    try {
      await authClient.signOut();
    } catch {
      // Offline: the server session ends on its own; forget it here regardless.
    }
  }
  await purchasesLogOut();
  await forgetSession();
  await SecureStore.deleteItemAsync("nomnom_onboarding_skipped").catch(() => undefined);
  signedOut();
  if (router.canDismiss()) {
    router.dismissAll();
  }
  router.replace("/sign-in");
}
