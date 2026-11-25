/**
 * Apple 5.1.2(i): one answer per device before photos go to Claude.
 */

import * as SecureStore from "expo-secure-store";
import { router } from "expo-router";

export const AI_CONSENT_KEY = "nomnom_ai_consent";

export type AiConsent = "allowed" | "denied" | null;

export async function readAiConsent(): Promise<AiConsent>
{
  const value = await SecureStore.getItemAsync(AI_CONSENT_KEY).catch(() => null);
  if (value === "1") {
    return "allowed";
  }
  if (value === "0") {
    return "denied";
  }
  return null;
}

export async function writeAiConsent(allowed: boolean): Promise<void>
{
  await SecureStore.setItemAsync(AI_CONSENT_KEY, allowed ? "1" : "0");
}

export function consentLabel(consent: AiConsent): string
{
  if (consent === "allowed") {
    return "Allowed";
  }
  if (consent === "denied") {
    return "Off";
  }
  return "Not set";
}

export type ConsentTarget = {
  pathname: "/meal" | "/weigh" | "/settings" | "/" | string;
  uri?: string;
  describe?: string;
  reason?: string;
};

export function consentRoute(target: ConsentTarget)
{
  return {
    pathname: "/consent",
    params: {
      pathname: target.pathname,
      ...(target.uri ? { uri: target.uri } : {}),
      ...(target.describe ? { describe: target.describe } : {}),
      ...(target.reason ? { reason: target.reason } : {}),
    },
  } as const;
}

/**
 * Opens the consent screen when the user has not answered yet; otherwise runs
 * the action. `replace` swaps out the calling screen (the camera, the share
 * landing) so backing out of the consent screen can't land on a dead screen.
 */
export async function withPhotoConsent(
  target: ConsentTarget,
  onAllowed: () => void,
  onDenied: () => void,
  options: { replace?: boolean } = {},
): Promise<void>
{
  const consent = await readAiConsent();
  if (consent === null) {
    if (options.replace) {
      router.replace(consentRoute(target));
    } else {
      router.push(consentRoute(target));
    }
    return;
  }
  if (consent === "denied") {
    onDenied();
    return;
  }
  onAllowed();
}

/**
 * The last check before anything goes to Claude, so a deep link straight to
 * /meal or /weigh can't skip the question. Not answered: swaps in the consent
 * screen and returns "asking"; the caller must leave navigation alone, or it
 * would replace the question it just opened. Declined: returns "denied" and
 * the caller falls back to typing.
 */
export async function aiAllowed(target: ConsentTarget): Promise<"allowed" | "denied" | "asking">
{
  const consent = await readAiConsent();
  if (consent === "allowed") {
    return "allowed";
  }
  if (consent === null) {
    router.replace(consentRoute(target));
    return "asking";
  }
  return "denied";
}
