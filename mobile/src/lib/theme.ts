/**
 * Warm and plain. A warm paper ground, near-black ink, one leaf-green accent
 * for the thing you tap, and lemon gold for the game (the app icon's colours). Food photos bring their
 * own colour, so the app stays quiet around them.
 *
 * Shape language matters more than hue: soft, rounded, sans-only, no
 * borders, space instead of dividers, faint warm shadows.
 *
 * Colour has one job each: accent is only for what you tap, gold is only for
 * the game (streak, level, XP), ink carries information.
 */

import * as SecureStore from "expo-secure-store";
import { useSyncExternalStore } from "react";
import { Appearance, useColorScheme } from "react-native";

export interface Palette {
  ground: string;
  surface: string;
  sunk: string;
  ink: string;
  inkMuted: string;
  accent: string;
  accentSoft: string;
  onAccent: string;
  danger: string;
  gold: string;
  goldSoft: string;
  shadow: string;
  scrim: string;
}

const light: Palette = {
  ground: "#FAF7F3",
  surface: "#FFFFFF",
  sunk: "#F0EBE4",
  ink: "#1F1B17",
  inkMuted: "#6F675F",
  accent: "#3B7529",
  accentSoft: "#E4EEDA",
  onAccent: "#FFFFFF",
  danger: "#C7313A",
  gold: "#F2C63D",
  goldSoft: "#FBF1DC",
  shadow: "#3D3A1F",
  scrim: "rgba(31, 27, 23, 0.45)",
};

const dark: Palette = {
  ground: "#151311",
  surface: "#201C19",
  sunk: "#0E0C0A",
  ink: "#F6F1EB",
  inkMuted: "#9B928A",
  accent: "#86C26B",
  // Dark soft tones are plain raised greys, never a faded tint: a see-through
  // yellow or orange on near-black reads as mud (owner, 14 Nov 2026). Colour
  // in dark mode comes only from solid accent and gold marks.
  accentSoft: "#38312C",
  onAccent: "#0E1A09",
  danger: "#FF8C86",
  gold: "#F6C766",
  goldSoft: "#332D28",
  shadow: "#000000",
  scrim: "rgba(0, 0, 0, 0.6)",
};

export const font = {
  display: "Fredoka_600SemiBold",
  displayMedium: "Fredoka_500Medium",
  body: "NunitoSans_400Regular",
  bodySemi: "NunitoSans_600SemiBold",
  bodyBold: "NunitoSans_700Bold",
} as const;

/**
 * No capsules anywhere (owner, 14 Nov 2026): buttons and chips (44+ tall) use
 * `chip`, small tags and hints use `tag`, so neither rounds into a capsule. All soft
 * rounded rectangles. `chip` keeps its name so every caller follows; round
 * things are drawn as circles on purpose (width === height), never with it.
 */
export const radius = { chip: 16, tag: 9, row: 16, card: 24, sheet: 32 } as const;

/** 4-pt scale. */
export const space = (n: number): number => n * 4;

/** Light or dark, picked in settings. Light until the user picks; "system" follows the phone. */
export type ThemeChoice = "system" | "light" | "dark";

const THEME_KEY = "nomnom_theme";
let choice: ThemeChoice = "light";
let loading: Promise<void> | null = null;
let picked = false;
let writes: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void
{
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function apply(next: ThemeChoice): void
{
  choice = next;
  // Native views (keyboard, switches, system bars) follow the same choice.
  Appearance.setColorScheme(next === "system" ? "unspecified" : next);
  listeners.forEach((listener) => listener());
}

/** Reads the saved choice once at start-up. Every caller waits on the same read; it never rejects. */
export function loadThemeChoice(): Promise<void>
{
  loading ??= SecureStore.getItemAsync(THEME_KEY).catch(() => null).then((saved) => {
    // A pick made while the read was in flight wins over the stored one.
    // Nothing saved means light; "system" is only ever an explicit pick.
    if (!picked) {
      apply(saved === "system" || saved === "dark" ? saved : "light");
    }
  });
  return loading;
}

export function setThemeChoice(next: ThemeChoice): void
{
  picked = true;
  apply(next);
  // One write at a time, in tap order, so the last chip tapped is what's saved.
  writes = writes.then(() => SecureStore.setItemAsync(THEME_KEY, next)).catch(() => undefined);
}

export function useThemeChoice(): ThemeChoice
{
  return useSyncExternalStore(subscribe, () => choice);
}

export function useScheme(): "light" | "dark"
{
  const system = useColorScheme();
  const picked = useThemeChoice();
  if (picked !== "system") {
    return picked;
  }
  return system === "dark" ? "dark" : "light";
}

export function usePalette(): Palette
{
  return useScheme() === "dark" ? dark : light;
}

/** A soft, tinted, barely-there lift. If you notice the shadow first, it's wrong. */
export function lift(p: Palette, level: 1 | 2 = 1)
{
  return {
    shadowColor: p.shadow,
    shadowOpacity: level === 1 ? 0.07 : 0.12,
    shadowRadius: level === 1 ? 16 : 24,
    shadowOffset: { width: 0, height: level === 1 ? 6 : 10 },
    elevation: level === 1 ? 2 : 4,
  };
}
