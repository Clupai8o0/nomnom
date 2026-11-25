/**
 * RevenueCat on the phone. No SDK calls when the public key for this platform
 * is missing (local dev, unfinished build).
 *
 * The server grants Plus to the RevenueCat app user id, so a purchase must run
 * as the signed-in account: purchase and restore log in as `userId` first and
 * refuse to go on if that fails. Identity changes run one at a time, so a late
 * log-in for the old account can't land after a sign-out.
 */

import { Platform } from "react-native";
import Purchases, { type PurchasesOffering, type PurchasesPackage } from "react-native-purchases";

const RC_KEY = Platform.select({
  ios: process.env.EXPO_PUBLIC_RC_IOS_KEY ?? "",
  android: process.env.EXPO_PUBLIC_RC_ANDROID_KEY ?? "",
  default: "",
});

let configured = false;
/** The account RevenueCat is logged in as, null when anonymous. */
let current: string | null = null;
let queue: Promise<unknown> = Promise.resolve();

function serial<T>(op: () => Promise<T>): Promise<T>
{
  const next = queue.then(op, op);
  queue = next.catch(() => undefined);
  return next;
}

export function revenueCatEnabled(): boolean
{
  return RC_KEY.length > 0;
}

export async function configurePurchases(): Promise<void>
{
  if (!revenueCatEnabled() || configured) {
    return;
  }
  Purchases.configure({ apiKey: RC_KEY });
  configured = true;
}

/** Idempotent; throws when RevenueCat can't switch to this account. */
export function purchasesLogIn(userId: string): Promise<void>
{
  if (!revenueCatEnabled()) {
    return Promise.resolve();
  }
  return serial(async () => {
    if (current === userId) {
      return;
    }
    await configurePurchases();
    await Purchases.logIn(userId);
    current = userId;
  });
}

export function purchasesLogOut(): Promise<void>
{
  if (!revenueCatEnabled()) {
    return Promise.resolve();
  }
  return serial(async () => {
    current = null;
    if (!configured) {
      return;
    }
    try {
      await Purchases.logOut();
    } catch {
      // Already anonymous.
    }
  });
}

export async function fetchPlusOffering(): Promise<PurchasesOffering | null>
{
  if (!revenueCatEnabled()) {
    return null;
  }
  await configurePurchases();
  const offerings = await Purchases.getOfferings();
  return offerings.current;
}

function wasCancelled(error: unknown): boolean
{
  return typeof error === "object" && error !== null && (error as { userCancelled?: boolean }).userCancelled === true;
}

/** "cancelled" when the person closed the store sheet; throws on a real failure. */
export async function purchasePackage(pkg: PurchasesPackage, userId: string): Promise<"bought" | "cancelled">
{
  if (!revenueCatEnabled()) {
    return "cancelled";
  }
  await purchasesLogIn(userId);
  try {
    await Purchases.purchasePackage(pkg);
    return "bought";
  } catch (error) {
    if (wasCancelled(error)) {
      return "cancelled";
    }
    throw error;
  }
}

export async function restorePurchases(userId: string): Promise<void>
{
  if (!revenueCatEnabled()) {
    return;
  }
  await purchasesLogIn(userId);
  await Purchases.restorePurchases();
}

/** Where the store lets people cancel or change a subscription. */
export function manageSubscriptionsUrl(): string
{
  return Platform.OS === "ios"
    ? "https://apps.apple.com/account/subscriptions"
    : "https://play.google.com/store/account/subscriptions";
}
