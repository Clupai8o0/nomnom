/**
 * Onboarding answer controls: tiles, check rows, fields, and pager dots.
 */

import { Image, type ImageSource } from "expo-image";
import type { ReactNode } from "react";
import { Children, useEffect, useRef, useState } from "react";
import {
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { PressScale } from "@/components/ui";
import { font, lift, usePalette, useScheme } from "@/lib/theme";

/** Counts a number toward `to`, ease-out, on the JS thread (it is one label). */
export function useCount(to: number, ms = 520): number
{
  const [shown, setShown] = useState(to);
  const from = useRef(to);
  const reduced = useReducedMotion();
  useEffect(() => {
    if (reduced) {
      from.current = to;
      return;
    }
    const start = from.current;
    const t0 = Date.now();
    let frame = 0;
    const step = () => {
      const t = Math.min(1, (Date.now() - t0) / ms);
      const v = Math.round(start + (to - start) * (1 - Math.pow(1 - t, 4)));
      from.current = v;
      setShown(v);
      if (t < 1) {
        frame = requestAnimationFrame(step);
      }
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [to, ms, reduced]);
  return reduced ? to : shown;
}

export function Tile({
  label,
  sub,
  selected,
  onPress,
  disabled,
  align = "center",
  big,
  art,
  testID,
  accessibilityLabel,
  style,
}: {
  label: string;
  sub?: string;
  /** A riso print shown above the label, on its own paper. */
  art?: ImageSource | number;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  align?: "center" | "start";
  big?: boolean;
  testID?: string;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
})
{
  const p = usePalette();
  const shadow = selected || disabled ? null : lift(p, 1);

  if (art !== undefined) {
    return (
      <PressScale
        testID={testID}
        accessibilityLabel={accessibilityLabel ?? label}
        selected={selected}
        onPress={onPress}
        disabled={disabled}
        style={[styles.tile, styles.tileArt, { backgroundColor: selected ? p.accent : p.surface }, shadow, style]}
      >
        <TilePrint art={art} selected={selected} />
        <View style={styles.tileArtText}>
          <Text style={[styles.tileLabelBig, { color: selected ? p.onAccent : p.ink }]}>{label}</Text>
          {sub ? (
            <Text style={[styles.tileSub, { color: selected ? p.onAccent : p.inkMuted, opacity: selected ? 0.8 : 1 }]}>
              {sub}
            </Text>
          ) : null}
        </View>
      </PressScale>
    );
  }

  return (
    <PressScale
      testID={testID}
      accessibilityLabel={accessibilityLabel ?? label}
      selected={selected}
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.tile,
        big ? styles.tileBig : null,
        { alignItems: align === "start" ? "flex-start" : "center", backgroundColor: selected ? p.accent : p.surface },
        shadow,
        style,
      ]}
    >
      <Text
        style={[
          big ? styles.tileLabelBig : styles.tileLabel,
          { color: selected ? p.onAccent : p.ink },
        ]}
      >
        {label}
      </Text>
      {sub ? (
        <Text
          style={[
            styles.tileSub,
            { color: selected ? p.onAccent : p.inkMuted, opacity: selected ? 0.8 : 1 },
          ]}
        >
          {sub}
        </Text>
      ) : null}
    </PressScale>
  );
}

/** The print on an art tile: it tips and lifts a little when picked. */
function TilePrint({ art, selected }: { art: ImageSource | number; selected: boolean })
{
  const reduced = useReducedMotion();
  const tip = useSharedValue(selected ? 1 : 0);
  useEffect(() => {
    const to = selected ? 1 : 0;
    tip.set(reduced ? to : withSpring(to, { damping: 12, stiffness: 220 }));
  }, [selected, reduced, tip]);
  const motion = useAnimatedStyle(() => ({
    transform: [{ rotate: `${-2.5 * tip.value}deg` }, { scale: 1 + 0.04 * tip.value }],
  }));
  return (
    <Animated.View style={[styles.tilePrint, motion]}>
      <Image source={art} style={StyleSheet.absoluteFill} contentFit="cover" />
    </Animated.View>
  );
}

export function TileRow({ children, columns = 1 }: { children: ReactNode; columns?: number })
{
  const count = Children.count(children);
  if (columns === 2) {
    return (
      <View style={styles.tileGrid}>
        {Children.map(children, (child, i) => (
          <View key={i} style={styles.tileGridCell}>
            {child}
          </View>
        ))}
      </View>
    );
  }
  return (
    <View style={styles.tileRow}>
      {Children.map(children, (child, i) => (
        <View key={i} style={{ flex: count > 0 ? 1 : undefined }}>
          {child}
        </View>
      ))}
    </View>
  );
}

export function CheckRow({
  label,
  checked,
  onPress,
  testID,
}: {
  label: string;
  checked: boolean;
  onPress: () => void;
  testID?: string;
})
{
  const p = usePalette();
  const tickScale = useSharedValue(checked ? 1 : 0.5);
  const tickOpacity = useSharedValue(checked ? 1 : 0);

  useEffect(() => {
    if (checked) {
      tickScale.set(withSpring(1, { damping: 14, stiffness: 280 }));
      tickOpacity.set(withTiming(1, { duration: 160 }));
    }
    else {
      tickScale.set(0.5);
      tickOpacity.set(0);
    }
  }, [checked, tickOpacity, tickScale]);

  const tickStyle = useAnimatedStyle(() => ({
    opacity: tickOpacity.value,
    transform: [{ scale: tickScale.value }],
  }));

  return (
    <PressScale
      testID={testID}
      accessibilityLabel={label}
      selected={checked}
      onPress={onPress}
      style={[styles.checkRow, { backgroundColor: p.surface }, lift(p, 1)]}
    >
      <Text style={[styles.checkLabel, { color: p.ink, flex: 1 }]}>{label}</Text>
      <View style={[styles.checkBox, { backgroundColor: checked ? p.accent : p.sunk }]}>
        <Animated.View style={tickStyle}>
          <Svg width={14} height={14} viewBox="0 0 24 24">
            <Path
              d="M5 12.5l4.5 4.5L19 7.5"
              stroke={p.onAccent}
              strokeWidth={3.2}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </Svg>
        </Animated.View>
      </View>
    </PressScale>
  );
}

export function Field({
  label,
  children,
  unit,
}: {
  label: string;
  children: ReactNode;
  unit?: { text: string; onPress?: () => void; label?: string; testID?: string };
})
{
  const p = usePalette();
  return (
    <View style={[styles.field, { backgroundColor: p.surface }, lift(p, 1)]}>
      <Text style={[styles.fieldLabel, { color: p.inkMuted }]}>{label}</Text>
      {children}
      {unit ? (
        unit.onPress ? (
          <PressScale
            testID={unit.testID}
            accessibilityLabel={unit.label ?? unit.text}
            onPress={unit.onPress}
            style={[styles.unitTap, { backgroundColor: p.sunk }]}
          >
            <Text style={[styles.unitText, { color: p.ink }]}>{unit.text}</Text>
          </PressScale>
        ) : (
          <Text style={[styles.unitPlain, { color: p.inkMuted }]}>{unit.text}</Text>
        )
      ) : null}
    </View>
  );
}

export const fieldInput: TextStyle = {
  fontFamily: font.display,
  fontSize: 22,
  textAlign: "right",
  minWidth: 72,
  paddingVertical: 8,
  paddingHorizontal: 6,
  fontVariant: ["tabular-nums"],
};

export function Dots({
  count,
  index,
  testID,
  accessibilityLabel,
}: {
  count: number;
  index: number;
  testID?: string;
  accessibilityLabel?: string;
})
{
  const p = usePalette();
  const scheme = useScheme();
  const future = scheme === "dark" ? "#3a342f" : p.sunk;
  // Done steps are a solid muted ink, never a see-through accent (faded orange reads as mud on dark).
  const done = p.inkMuted;

  return (
    <View
      testID={testID}
      accessibilityRole="text"
      accessibilityLabel={accessibilityLabel}
      style={styles.dotsRow}
    >
      {Array.from({ length: count }, (_, i) => (
        <Dot
          key={i}
          accent={p.accent}
          past={i < index}
          current={i === index}
          futureColor={future}
          doneColor={done}
        />
      ))}
    </View>
  );
}

function Dot({
  past,
  current,
  accent,
  futureColor,
  doneColor,
}: {
  past: boolean;
  current: boolean;
  accent: string;
  futureColor: string;
  doneColor: string;
})
{
  const scale = useSharedValue(current ? 1.5 : 1);
  useEffect(() => {
    scale.set(withTiming(current ? 1.5 : 1, { duration: 360 }));
  }, [current, scale]);

  const style = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    backgroundColor: current ? accent : past ? doneColor : futureColor,
  }));

  return <Animated.View style={[styles.dot, style]} />;
}

const styles = StyleSheet.create({
  tile: {
    minHeight: 52,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 12,
    justifyContent: "center",
  },
  tileBig: {
    minHeight: 84,
    paddingHorizontal: 16,
  },
  tileArt: {
    padding: 8,
    paddingBottom: 12,
    alignItems: "stretch",
  },
  tilePrint: {
    aspectRatio: 1.2,
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: "#F9F5EB",
  },
  tileArtText: {
    paddingHorizontal: 6,
    paddingTop: 10,
  },
  tileLabel: {
    fontFamily: font.bodyBold,
    fontSize: 15,
  },
  tileLabelBig: {
    fontFamily: font.display,
    fontSize: 20,
  },
  tileSub: {
    fontFamily: font.bodySemi,
    fontSize: 12,
    marginTop: 2,
  },
  tileRow: {
    flexDirection: "row",
    gap: 8,
  },
  tileGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  tileGridCell: {
    width: "48.5%",
  },
  checkRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 52,
    borderRadius: 14,
    paddingLeft: 16,
    paddingRight: 14,
    paddingVertical: 10,
  },
  checkLabel: {
    fontFamily: font.bodySemi,
    fontSize: 15,
  },
  checkBox: {
    width: 22,
    height: 22,
    borderRadius: 7,
    alignItems: "center",
    justifyContent: "center",
  },
  field: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 60,
    borderRadius: 14,
    paddingLeft: 16,
    paddingRight: 8,
  },
  fieldLabel: {
    fontFamily: font.bodyBold,
    fontSize: 15,
    flex: 1,
  },
  unitTap: {
    minHeight: 40,
    minWidth: 48,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  unitText: {
    fontFamily: font.bodyBold,
    fontSize: 13,
  },
  unitPlain: {
    fontFamily: font.bodyBold,
    fontSize: 13,
    marginLeft: 6,
  },
  dotsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
});