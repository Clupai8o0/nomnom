/**
 * The app's whole client state: the last `today` the server sent, and a reward
 * waiting to be played on the home screen. Kept tiny on purpose — the server
 * is the source of truth and `today` is one call.
 */

import { useSyncExternalStore } from "react";
import { ApiFailure, api, type Meal, type Reward, type TodayView, type WeighIn } from "./api";
import type { MeView } from "./launch";
import { getMe } from "./launch";
import { purchasesLogIn, purchasesLogOut } from "./purchases";

interface State {
  today: TodayView | null;
  me: MeView | null;
  /** Set when the last /me refresh failed while signed in. */
  meFailed: boolean;
  reward: Reward | null;
  /** Bumps whenever a photo is filed, so rows re-read their thumbnail. */
  photoVersion: number;
}

let state: State = { today: null, me: null, meFailed: false, reward: null, photoVersion: 0 };
/**
 * A refresh writes unless a newer one already has, so a failed newer refresh
 * can't hide an older good answer. Signing out bumps `epoch` so nothing in
 * flight lands after it.
 */
let latest = 0;
let written = 0;
let epoch = 0;
const listeners = new Set<() => void>();

function set(patch: Partial<State>): void
{
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void
{
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAppState(): State
{
  return useSyncExternalStore(subscribe, () => state);
}

export async function refreshToday(): Promise<TodayView>
{
  const mine = ++latest;
  const myEpoch = epoch;
  const today = await api.today();
  if (mine > written && myEpoch === epoch) {
    written = mine;
    set({ today });
  }
  return today;
}

let meLatest = 0;
let meWritten = 0;

// Set by session.ts (which imports this file), so a 401 here signs out without an import loop.
let unauthorized: (() => void) | null = null;

export function whenUnauthorized(handler: () => void): void
{
  unauthorized = handler;
}

/** Same rule as `refreshToday`: an older answer, good or failed, never lands over a newer one. */
export async function refreshMe(): Promise<MeView | null>
{
  const mine = ++meLatest;
  const myEpoch = epoch;
  try {
    const me = await getMe();
    if (myEpoch !== epoch || mine < meWritten) {
      return null;
    }
    meWritten = mine;
    set({ me, meFailed: false });
    // Best effort here; purchase and restore log in again and stop if it fails.
    purchasesLogIn(me.user.id).catch(() => undefined);
    return me;
  } catch (error) {
    if (myEpoch === epoch && error instanceof ApiFailure && error.status === 401) {
      unauthorized?.();
      return null;
    }
    if (myEpoch === epoch && mine > meWritten) {
      meWritten = mine;
      set({ meFailed: true });
    }
    return null;
  }
}

/**
 * Called after a log: play the reward and fold the new log into today at once,
 * so home is already right when you land on it. The refresh after only confirms.
 */
export function celebrate(reward: Reward, logged: { meal?: Meal; weighIn?: WeighIn } = {}): void
{
  let today = state.today;
  if (today) {
    today = { ...today, progress: reward.progress };
    const { meal, weighIn } = logged;
    if (meal && meal.localDate === today.date && !today.meals.some((m) => m.id === meal.id)) {
      today.meals = [meal, ...today.meals];
      today.kcal += meal.kcal;
    }
    if (weighIn && weighIn.localDate === today.date) {
      today.weighIn = weighIn;
    }
  }
  set({ reward, today });
}

/** An edit the server confirmed, shown at once; the refresh after reconciles XP. */
export function mealChanged(meal: Meal): void
{
  const today = state.today;
  const old = today?.meals.find((m) => m.id === meal.id);
  if (!today || !old) {
    return;
  }
  set({
    today: {
      ...today,
      meals: today.meals.map((m) => (m.id === meal.id ? meal : m)),
      kcal: today.kcal - old.kcal + meal.kcal,
    },
  });
}

export function mealRemoved(id: string): void
{
  const today = state.today;
  const old = today?.meals.find((m) => m.id === id);
  if (!today || !old) {
    return;
  }
  set({ today: { ...today, meals: today.meals.filter((m) => m.id !== id), kcal: today.kcal - old.kcal } });
}

export function rewardShown(): void
{
  set({ reward: null });
}

export function photoFiled(): void
{
  set({ photoVersion: state.photoVersion + 1 });
}

/**
 * Whether home should still check for a missing profile this session. Set only
 * after a check succeeds, and reset on sign-out so the next account gets one.
 */
let onboardingChecked = false;

/** A token for this sign-in, or null when the check already ran. */
export function onboardingCheckDue(): number | null
{
  return onboardingChecked ? null : epoch;
}

/** Ignored when the token is from before a sign-out. */
export function onboardingCheckDone(token: number): void
{
  if (token === epoch) {
    onboardingChecked = true;
  }
}

/** A token for the current sign-in; check it with `sameSession` after an await. */
export function sessionToken(): number
{
  return epoch;
}

/** True while no sign-out has happened since the token was taken. */
export function sameSession(token: number): boolean
{
  return token === epoch;
}

export function signedOut(): void
{
  epoch += 1;
  void purchasesLogOut();
  onboardingChecked = false;
  set({ today: null, me: null, meFailed: false, reward: null });
}

/** Fold waitlist join state into me without a full refetch. */
export function meWaitlistJoined(joined: string[]): void
{
  const me = state.me;
  if (!me) {
    return;
  }
  const keys = new Set(joined);
  // A /me refresh already in flight was read before this join; drop it.
  meWritten = ++meLatest;
  set({
    me: {
      ...me,
      features: me.features.map((f) => (f.status === "waitlist" ? { ...f, joined: keys.has(f.key) } : f)),
    },
  });
}
