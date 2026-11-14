/**
 * Keep a screen in place while it saves. A save that finishes after you've
 * left would otherwise navigate back from whatever screen you're on now.
 * Pair with `<Stack.Screen options={{ gestureEnabled: !saving }} />` for the
 * iOS swipe, and check `alive.current` before navigating when a save ends.
 */

import { useEffect, useRef } from "react";
import { BackHandler } from "react-native";

export function useHoldWhile(saving: boolean): { readonly current: boolean }
{
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    if (!saving) {
      return;
    }
    const sub = BackHandler.addEventListener("hardwareBackPress", () => true);
    return () => sub.remove();
  }, [saving]);

  return alive;
}

/**
 * A log either failed for sure (the server said no) or maybe went through
 * (no answer). Only in the first case may the next try send different values.
 */
export function rejectedForSure(status: number): boolean
{
  return status >= 400 && status < 500 && status !== 408 && status !== 429;
}
