/**
 * The picture tour before the questions: five riso prints that come alive once
 * each, as in design/onboarding.html (approved 14 Nov 2026). Swipe or tap Next;
 * Skip goes straight to the questions. Tour slides change nothing, so leaving
 * at any point is safe.
 */

import { useEffect, useRef, useState } from "react";
import {
  BackHandler,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import Animated, {
  Easing,
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, IconButton, PressScale, T } from "@/components/ui";
import { font, space, usePalette } from "@/lib/theme";
import { Dots, Tile, TileRow, useCount } from "./parts";
import { PrintCard } from "./PrintCard";

interface Slide {
  key: string;
  video: number;
  poster: number;
  tilt: number;
  title: string;
  body: string;
  label?: { at: number; title: string; value: number; decimals?: number; unit: string };
}

const SLIDES: Slide[] = [
  {
    key: "bowl", tilt: -2,
    video: require("../../../assets/onboarding/bowl.mp4"), poster: require("../../../assets/onboarding/bowl.jpg"),
    title: "Snap it. That’s the log.", body: "nomnom counts calories from a photo of your plate.",
  },
  {
    key: "snap", tilt: 2,
    video: require("../../../assets/onboarding/snap.mp4"), poster: require("../../../assets/onboarding/snap.jpg"),
    title: "Photo in, calories out", body: "Claude reads the plate in a few seconds.",
    // Timed to the clip's shutter flash.
    label: { at: 1500, title: "Noodle bowl", value: 640, unit: "kcal" },
  },
  {
    key: "ask", tilt: -1.5,
    video: require("../../../assets/onboarding/ask.mp4"), poster: require("../../../assets/onboarding/ask.jpg"),
    title: "A tap, not a form", body: "If something’s hidden, it asks.",
  },
  {
    key: "weigh", tilt: 2,
    video: require("../../../assets/onboarding/weigh.mp4"), poster: require("../../../assets/onboarding/weigh.jpg"),
    title: "Step on, snap, save", body: "Each morning, photo the scale. It reads the number for you.",
    // Timed to the needle settling.
    label: { at: 2300, title: "Read from photo", value: 78.3, decimals: 1, unit: "kg" },
  },
  {
    key: "stack", tilt: -2,
    video: require("../../../assets/onboarding/stack.mp4"), poster: require("../../../assets/onboarding/stack.jpg"),
    title: "Logging keeps the streak", body: "Big day? Still counts. The streak only asks that you logged it.",
  },
];

const OIL = [
  { label: "None", kcal: 640 },
  { label: "A little", kcal: 680 },
  { label: "Lots", kcal: 760 },
];

/** The blob's drawn size; it is scaled to fit each slide. */
const BLOB = 330;

/** Corner radii as fractions of the blob's size: a different soft lump per slide. */
const BLOBS = [
  [0.46, 0.54, 0.52, 0.48],
  [0.38, 0.62, 0.44, 0.56],
  [0.6, 0.4, 0.55, 0.45],
  [0.5, 0.42, 0.58, 0.48],
  [0.44, 0.56, 0.6, 0.4],
];

/** The words under a print rise in once, the first time their slide shows. */
function Copy({ active, children }: { active: boolean; children: React.ReactNode })
{
  const reduced = useReducedMotion();
  const seen = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    if (active) {
      seen.set(withDelay(180, withTiming(1, { duration: 560, easing: Easing.bezier(0.23, 1, 0.32, 1) })));
    }
  }, [active, seen]);
  const style = useAnimatedStyle(() => ({
    opacity: seen.get(),
    transform: [{ translateY: (1 - seen.get()) * 14 }],
  }));
  return <Animated.View style={[styles.copy, style]}>{children}</Animated.View>;
}

export function Tour({ onDone }: { onDone: () => void })
{
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const reduced = useReducedMotion();
  const pager = useRef<ScrollViewInstance>(null);
  const [index, setIndex] = useState(0);
  // Each slide measures its own picture area: the oil slide has less room.
  const [stages, setStages] = useState<{ w: number; h: number; y: number }[]>(() => SLIDES.map(() => ({ w: 0, h: 0, y: 0 })));
  const stage = stages[index];
  const [oil, setOil] = useState(0);
  const [pour, setPour] = useState(0);
  const oilKcal = useCount(OIL[oil].kcal);

  // The blob behind the print: soft gold or soft tangerine, slowly turning.
  const tone = useSharedValue(0);
  const turn = useSharedValue(0);
  const corners = useSharedValue(BLOBS[0]);
  useEffect(() => {
    if (!reduced) {
      turn.set(withRepeat(withTiming(1, { duration: 3500, easing: Easing.inOut(Easing.sin) }), -1, true));
    }
  }, [reduced, turn]);
  useEffect(() => {
    const ease = { duration: 700, easing: Easing.bezier(0.32, 0.72, 0, 1) };
    tone.set(withTiming(index % 2, ease));
    corners.set(withTiming(BLOBS[index], ease));
  }, [index, tone, corners]);

  // Drawn at one size and scaled, so moving to a slide with less room eases
  // the blob smaller instead of snapping it.
  const blobSize = Math.min(BLOB, stage.w * 0.95, stage.h * 0.95);
  const centerY = insets.top + 56 + stage.y + stage.h / 2;
  const size = useSharedValue(0);
  const cy = useSharedValue(0);
  useEffect(() => {
    if (stage.w === 0) {
      return;
    }
    if (size.get() === 0 || reduced) {
      size.set(blobSize);
      cy.set(centerY);
      return;
    }
    const ease = { duration: 700, easing: Easing.bezier(0.32, 0.72, 0, 1) };
    size.set(withTiming(blobSize, ease));
    cy.set(withTiming(centerY, ease));
  }, [blobSize, centerY, stage.w, reduced, size, cy]);

  const blob = useAnimatedStyle(() => {
    const [a, b, c, d] = corners.get();
    return {
      backgroundColor: interpolateColor(tone.get(), [0, 1], [p.accentSoft, p.goldSoft]),
      borderTopLeftRadius: a * BLOB,
      borderTopRightRadius: b * BLOB,
      borderBottomRightRadius: c * BLOB,
      borderBottomLeftRadius: d * BLOB,
      transform: [
        { translateY: cy.get() - BLOB / 2 },
        { rotate: `${turn.get() * 8}deg` },
        { scale: size.get() / BLOB },
      ],
    };
  });

  function cardWidth(i: number): number
  {
    const st = stages[i];
    return Math.min(290, st.w * 0.78, st.h * 0.88 * 0.8);
  }

  // Android back goes back a picture, and leaves only from the first.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (index > 0) {
        go(index - 1);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  });

  function go(i: number): void
  {
    const next = Math.max(0, Math.min(SLIDES.length - 1, i));
    pager.current?.scrollTo({ x: next * width, animated: !reduced });
    setIndex(next);
  }

  // The page counts once the pager rests on it, however it got there: a fling,
  // a slow drag that snaps (no momentum event on Android), or Next mid-fling.
  function onScroll(e: NativeSyntheticEvent<NativeScrollEvent>): void
  {
    const { contentOffset, layoutMeasurement } = e.nativeEvent;
    const w = layoutMeasurement.width || width;
    const page = Math.round(contentOffset.x / w);
    if (Math.abs(contentOffset.x - page * w) < 1) {
      setIndex(Math.max(0, Math.min(SLIDES.length - 1, page)));
    }
  }

  function onStage(i: number, e: LayoutChangeEvent): void
  {
    const { width: w, height: h, y } = e.nativeEvent.layout;
    setStages((all) => {
      const old = all[i];
      if (old.w === w && old.h === h && old.y === y) {
        return all;
      }
      const next = [...all];
      next[i] = { w, h, y };
      return next;
    });
  }

  function pickOil(i: number): void
  {
    setOil(i);
    // Oil goes in: the print pours again.
    if (i > 0) {
      setPour((n) => n + 1);
    }
  }

  const last = index === SLIDES.length - 1;

  return (
    <View style={[styles.root, { backgroundColor: p.ground, paddingTop: insets.top }]}>
      {stage.w > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.blob,
            blob,
            { width: BLOB, height: BLOB, left: (width - BLOB) / 2, top: 0 },
          ]}
        />
      ) : null}

      <View style={styles.top}>
        <View style={{ width: 44, opacity: index === 0 ? 0 : 1 }} pointerEvents={index === 0 ? "none" : "auto"}>
          <IconButton name="back" label="Back" onPress={() => go(index - 1)} testID="tour-back" />
        </View>
        <Dots count={SLIDES.length} index={index} accessibilityLabel={`Picture ${index + 1} of ${SLIDES.length}`} testID="tour-dots" />
        <PressScale onPress={onDone} accessibilityLabel="Skip the pictures" testID="tour-skip" style={styles.skip}>
          <T variant="label" muted>Skip</T>
        </PressScale>
      </View>

      <ScrollView
        ref={pager}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={32}
        style={{ flex: 1 }}
      >
        {SLIDES.map((s, i) => (
          <View key={s.key} style={[styles.slide, { width }]}>
            <View style={styles.stage} onLayout={(e) => onStage(i, e)}>
              {cardWidth(i) > 0 ? (
                <PrintCard
                  video={s.video}
                  poster={s.poster}
                  active={index === i}
                  width={cardWidth(i)}
                  tilt={s.tilt}
                  label={s.label}
                  replayKey={s.key === "ask" ? pour : undefined}
                  testID={`tour-card-${s.key}`}
                />
              ) : null}
            </View>
            <Copy active={index === i}>
              <Text style={[styles.title, { color: p.ink }]} maxFontSizeMultiplier={1.3}>{s.title}</Text>
              <Text style={[styles.body, { color: p.inkMuted }]} maxFontSizeMultiplier={1.5}>{s.body}</Text>
              {s.key === "ask" ? (
                <View style={styles.ask}>
                  <T variant="small" muted style={styles.askLabel} numeric>
                    {"Any oil or butter? · "}
                    <Text style={{ color: p.ink, fontFamily: font.display }}>{oilKcal}</Text>
                    {" kcal"}
                  </T>
                  <TileRow>
                    {OIL.map((o, k) => (
                      <Tile
                        key={o.label}
                        label={o.label}
                        selected={oil === k}
                        onPress={() => pickOil(k)}
                        testID={`tour-oil-${k}`}
                      />
                    ))}
                  </TileRow>
                </View>
              ) : null}
            </Copy>
          </View>
        ))}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom + space(4), space(8)) }]}>
        <Button
          label={index === 0 ? "Let’s go" : "Next"}
          onPress={() => (last ? onDone() : go(index + 1))}
          testID="tour-next"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  blob: { position: "absolute" },
  top: {
    height: 56,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: space(4),
  },
  skip: { minWidth: 44, height: 44, paddingHorizontal: space(2), alignItems: "center", justifyContent: "center", borderRadius: 12 },
  slide: { flex: 1, paddingHorizontal: space(7) },
  stage: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: space(4) },
  copy: { minHeight: 150, paddingTop: space(4), alignItems: "center" },
  title: { fontFamily: font.display, fontSize: 32, lineHeight: 35, letterSpacing: -0.3, textAlign: "center" },
  body: { fontFamily: font.body, fontSize: 17, lineHeight: 24, textAlign: "center", marginTop: space(2.5), maxWidth: 300 },
  ask: { alignSelf: "stretch", marginTop: space(4), gap: space(2.5) },
  askLabel: { textAlign: "center", fontFamily: font.bodyBold },
  footer: { paddingHorizontal: space(6), paddingTop: space(3) },
});
