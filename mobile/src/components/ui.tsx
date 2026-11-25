/**
 * The four building blocks every screen uses: text, a button, a chip, a card.
 * Press feedback is a quick scale on the UI thread plus a light haptic, so
 * every tap answers even before the network does.
 */

import * as Haptics from "expo-haptics";
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { font, lift, radius, space, usePalette } from "@/lib/theme";
import { Icon, type IconName } from "./Icon";

/** One element, so layout styles like `flex: 1` size the thing you tap. */
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type Variant = "display" | "title" | "body" | "label" | "small";

/**
 * Big type grows with the system text size, but only so far: a 56 pt number
 * doubled would push the screen sideways.
 */
const maxScale: Record<Variant, number> = { display: 1.2, title: 1.35, body: 1.6, label: 1.6, small: 1.6 };

const sizes: Record<Variant, TextStyle> = {
  display: { fontFamily: font.display, fontSize: 56, lineHeight: 60, letterSpacing: -1.4 },
  title: { fontFamily: font.display, fontSize: 26, lineHeight: 30, letterSpacing: -0.4 },
  body: { fontFamily: font.body, fontSize: 17, lineHeight: 24 },
  label: { fontFamily: font.bodySemi, fontSize: 15, lineHeight: 20 },
  small: { fontFamily: font.bodySemi, fontSize: 13, lineHeight: 18 },
};

export function T({
  children, variant = "body", muted, color, numeric, style, numberOfLines, testID,
}: {
  children: ReactNode;
  variant?: Variant;
  muted?: boolean;
  color?: string;
  /** Even-width digits, so numbers don't wobble as they change. */
  numeric?: boolean;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  testID?: string;
})
{
  const p = usePalette();
  return (
    <Text
      testID={testID}
      numberOfLines={numberOfLines}
      maxFontSizeMultiplier={maxScale[variant]}
      style={[
        sizes[variant],
        { color: color ?? (muted ? p.inkMuted : p.ink) },
        numeric ? styles.numeric : null,
        style,
      ]}
    >
      {children}
    </Text>
  );
}

export function PressScale({
  children, onPress, disabled, style, haptic = true, accessibilityLabel, selected, testID, dim = true,
}: {
  children: ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  haptic?: boolean;
  accessibilityLabel?: string;
  /** For choices: read out as selected or not. */
  selected?: boolean;
  testID?: string;
  /** Fade when disabled. Off for controls that draw their own solid disabled look. */
  dim?: boolean;
})
{
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <AnimatedPressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: Boolean(disabled), selected }}
      disabled={disabled}
      onPressIn={() => {
        scale.set(withTiming(0.96, { duration: 90 }));
      }}
      onPressOut={() => {
        scale.set(withSpring(1, { damping: 14, stiffness: 260 }));
      }}
      onPress={() => {
        if (haptic) {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }
        onPress?.();
      }}
      style={[style, animated, disabled && dim ? { opacity: 0.45 } : null]}
    >
      {children}
    </AnimatedPressable>
  );
}

export function Button({
  label, onPress, icon, kind = "primary", loading, disabled, style, testID,
}: {
  label: string;
  onPress: () => void;
  icon?: IconName;
  kind?: "primary" | "soft" | "ghost" | "danger";
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
})
{
  const p = usePalette();
  // Disabled is solid grey with muted ink, never a faded orange (owner, 14 Nov 2026).
  const off = Boolean(disabled) && !loading;
  const filled = kind === "primary" || kind === "soft" || kind === "danger";
  const bg = off
    ? (filled ? p.sunk : "transparent")
    : kind === "primary"
      ? p.accent
      : kind === "soft"
        ? p.accentSoft
        : kind === "danger"
          ? p.danger
          : "transparent";
  // onAccent is white on light red and near-black on dark mode's pale red, so both pass contrast.
  const fg = off ? p.inkMuted : kind === "primary" || kind === "danger" ? p.onAccent : p.accent;
  return (
    <PressScale
      testID={testID}
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled || loading}
      dim={false}
      style={[
        styles.button,
        { backgroundColor: bg },
        kind === "primary" && !off ? lift(p, 1) : null,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : icon ? (
        <View style={styles.buttonInner}>
          <Icon name={icon} size={22} color={fg} />
          <T variant="label" color={fg} style={{ fontSize: 17 }}>{label}</T>
        </View>
      ) : (
        // Full width and centred, not sized to the text: Android measured some
        // labels a hair narrow and dropped the last word ("Join the waitlist").
        <T variant="label" color={fg} style={styles.buttonLabel}>{label}</T>
      )}
    </PressScale>
  );
}

export function Chip({
  label, selected, onPress, disabled, testID,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
})
{
  const p = usePalette();
  return (
    <PressScale
      testID={testID}
      accessibilityLabel={label}
      selected={selected}
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.chip,
        { backgroundColor: selected ? p.accent : p.sunk },
      ]}
    >
      <T variant="label" color={selected ? p.onAccent : p.ink}>{label}</T>
    </PressScale>
  );
}

export function Card({ children, tone = "surface", style }: {
  children: ReactNode;
  tone?: "surface" | "gold" | "accent";
  style?: StyleProp<ViewStyle>;
})
{
  const p = usePalette();
  const bg = tone === "gold" ? p.goldSoft : tone === "accent" ? p.accentSoft : p.surface;
  return (
    <View style={[styles.card, { backgroundColor: bg }, tone === "surface" ? lift(p, 1) : null, style]}>
      {children}
    </View>
  );
}

/** The game's one badge: what the next log is worth. Gold, because gold is the game. */
export function XpPill({ xp, testID }: { xp: number; testID?: string })
{
  const p = usePalette();
  return (
    <View style={[styles.xp, { backgroundColor: p.gold }]} testID={testID}>
      <T variant="small" color="#1F1B17" numeric style={{ fontFamily: font.bodyBold }}>+{xp} XP</T>
    </View>
  );
}

export function IconButton({ name, onPress, label, tone = "plain", testID }: {
  name: IconName;
  onPress: () => void;
  label: string;
  tone?: "plain" | "dark";
  testID?: string;
})
{
  const p = usePalette();
  const dark = tone === "dark";
  return (
    <PressScale
      testID={testID}
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.iconButton, { backgroundColor: dark ? "rgba(0,0,0,0.38)" : p.sunk }]}
    >
      <Icon name={name} size={22} color={dark ? "#FFFFFF" : p.ink} />
    </PressScale>
  );
}

const styles = StyleSheet.create({
  numeric: { fontVariant: ["tabular-nums"] },
  xp: { borderRadius: radius.tag, paddingHorizontal: space(3), paddingVertical: space(1) },
  button: {
    minHeight: 60,
    borderRadius: radius.chip,
    paddingHorizontal: space(6),
    alignItems: "center",
    justifyContent: "center",
  },
  buttonInner: { flexDirection: "row", alignItems: "center", gap: space(2) },
  buttonLabel: { fontSize: 17, alignSelf: "stretch", textAlign: "center" },
  chip: {
    minHeight: 44,
    paddingHorizontal: space(4),
    borderRadius: radius.chip,
    justifyContent: "center",
  },
  card: { borderRadius: radius.card, padding: space(5) },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
});
