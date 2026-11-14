/**
 * Riso print card: muted clip plays once when the slide is active, holds the
 * last frame, and replays the whole sequence on tap. Only the active card holds
 * a video player; the others show their poster (the clip's first frame).
 */

import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { font, lift, usePalette } from "@/lib/theme";

const PAPER = "#F9F5EB";

const dealSpring = { damping: 13, stiffness: 140 } as const;
const labelSpring = { damping: 16, stiffness: 200 } as const;

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

function easeOutCubic(t: number): number
{
  return 1 - Math.pow(1 - t, 3);
}

function formatLabelValue(value: number, decimals: number, unit: string): string
{
  return `${value.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })} ${unit}`;
}

export function PrintCard({
  video,
  poster,
  active,
  width,
  tilt,
  replayKey,
  label,
  testID,
}: {
  video: number;
  poster: number;
  active: boolean;
  width: number;
  tilt: number;
  replayKey?: number;
  label?: { at: number; title: string; value: number; decimals?: number; unit: string };
  testID?: string;
})
{
  const p = usePalette();
  const reduceMotion = useReducedMotion();
  const height = width * 1.25;
  const decimals = label?.decimals ?? 0;

  // Bumped to (re)start the clip; the player lives in <Clip>, mounted while active.
  const [playToken, setPlayToken] = useState(0);
  const opacity = useSharedValue(reduceMotion ? 1 : 0);
  const translateY = useSharedValue(reduceMotion ? 0 : 36);
  const dealRotate = useSharedValue(reduceMotion ? 0 : 6);
  const scale = useSharedValue(reduceMotion ? 1 : 0.92);
  const floatY = useSharedValue(0);
  const pressScale = useSharedValue(1);
  const labelOpacity = useSharedValue(0);
  const labelTranslateY = useSharedValue(14);
  const labelScale = useSharedValue(0.92);

  const [labelText, setLabelText] = useState("");
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const raf = useRef(0);
  const replayKeyRef = useRef(replayKey);
  const activeRef = useRef(active);

  const clearTimers = useCallback(() => {
    for (const id of timers.current) {
      clearTimeout(id);
    }
    timers.current = [];
    cancelAnimationFrame(raf.current);
    raf.current = 0;
  }, []);

  const stopFloat = useCallback(() => {
    cancelAnimation(floatY);
    floatY.set(0);
  }, [floatY]);

  const hideLabelInstant = useCallback(() => {
    cancelAnimation(labelOpacity);
    cancelAnimation(labelTranslateY);
    cancelAnimation(labelScale);
    labelOpacity.set(0);
    labelTranslateY.set(14);
    labelScale.set(0.92);
  }, [labelOpacity, labelScale, labelTranslateY]);

  const animateLabelIn = useCallback(() => {
    labelOpacity.set(withSpring(1, labelSpring));
    labelTranslateY.set(withSpring(0, labelSpring));
    labelScale.set(withSpring(1, labelSpring));
  }, [labelOpacity, labelScale, labelTranslateY]);

  const runCount = useCallback(() => {
    if (!label || reduceMotion) {
      return;
    }
    const target = label.value;
    const start = Date.now();
    cancelAnimationFrame(raf.current);
    const tick = () => {
      if (!activeRef.current) {
        return;
      }
      const elapsed = Date.now() - start;
      const t = Math.min(1, elapsed / 900);
      const current = target * easeOutCubic(t);
      const rounded = Number(current.toFixed(decimals));
      setLabelText(formatLabelValue(rounded, decimals, label.unit));
      if (t < 1) {
        raf.current = requestAnimationFrame(tick);
      }
    };
    raf.current = requestAnimationFrame(tick);
  }, [decimals, label, reduceMotion]);

  const scheduleLabel = useCallback(
    (delayMs: number) => {
      if (!label) {
        return;
      }
      if (reduceMotion) {
        setLabelText(formatLabelValue(label.value, decimals, label.unit));
        labelOpacity.set(1);
        labelTranslateY.set(0);
        labelScale.set(1);
        return;
      }
      const id = setTimeout(() => {
        if (!activeRef.current) {
          return;
        }
        setLabelText(formatLabelValue(0, decimals, label.unit));
        animateLabelIn();
        runCount();
      }, delayMs);
      timers.current.push(id);
    },
    [animateLabelIn, decimals, label, labelOpacity, labelScale, labelTranslateY, reduceMotion, runCount],
  );

  const playFromStart = useCallback(() => {
    if (reduceMotion) {
      return;
    }
    setPlayToken((n) => n + 1);
  }, [reduceMotion]);

  const startFloat = useCallback(() => {
    if (reduceMotion) {
      return;
    }
    floatY.set(
      withRepeat(
        withTiming(-5, { duration: 3000, easing: Easing.inOut(Easing.sin) }),
        -1,
        true,
      ),
    );
  }, [floatY, reduceMotion]);

  const runDealIn = useCallback(() => {
    if (reduceMotion) {
      opacity.set(1);
      translateY.set(0);
      dealRotate.set(0);
      scale.set(1);
      return;
    }
    opacity.set(0);
    translateY.set(36);
    dealRotate.set(6);
    scale.set(0.92);
    opacity.set(withSpring(1, dealSpring));
    translateY.set(withSpring(0, dealSpring));
    dealRotate.set(withSpring(0, dealSpring));
    scale.set(withSpring(1, dealSpring));
  }, [dealRotate, opacity, reduceMotion, scale, translateY]);

  const startActiveSequence = useCallback(
    (withDeal: boolean) => {
      clearTimers();
      stopFloat();
      if (withDeal) {
        runDealIn();
      }
      const playId = setTimeout(() => {
        if (activeRef.current) {
          playFromStart();
        }
      }, 260);
      timers.current.push(playId);

      if (label) {
        // `at` counts from the start of this sequence, which plays after 260 ms.
        scheduleLabel(label.at);
      }

      if (!reduceMotion) {
        const floatId = setTimeout(() => {
          if (activeRef.current) {
            startFloat();
          }
        }, 4400);
        timers.current.push(floatId);
      }
    },
    [clearTimers, label, playFromStart, reduceMotion, runDealIn, scheduleLabel, startFloat, stopFloat],
  );

  const deactivate = useCallback(() => {
    clearTimers();
    stopFloat();
    hideLabelInstant();
    setLabelText("");
  }, [clearTimers, hideLabelInstant, stopFloat]);

  useEffect(() => {
    activeRef.current = active;
    if (active) {
      // Orchestration timers + label count when a slide becomes visible.
      // eslint-disable-next-line react-hooks/set-state-in-effect -- deferred via timeouts / rAF
      startActiveSequence(true);
    }
    else {
      deactivate();
    }
    // Only re-run when the slide becomes active/inactive.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  useEffect(() => {
    if (!active || replayKey === undefined) {
      replayKeyRef.current = replayKey;
      return;
    }
    if (replayKeyRef.current !== replayKey) {
      replayKeyRef.current = replayKey;
      playFromStart();
    }
  }, [active, playFromStart, replayKey]);

  useEffect(() => {
    return () => {
      clearTimers();
      stopFloat();
    };
  }, [clearTimers, stopFloat]);

  const cardMotion = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [
      { translateY: translateY.value + floatY.value },
      { rotate: `${tilt + dealRotate.value}deg` },
      { scale: scale.value * pressScale.value },
    ],
  }));

  const labelMotion = useAnimatedStyle(() => ({
    opacity: labelOpacity.value,
    transform: [
      { translateY: labelTranslateY.value },
      { scale: labelScale.value },
      { rotate: `${-1.6 * tilt}deg` },
    ],
  }));

  const onReplayPress = () => {
    if (!active) {
      return;
    }
    // Start over from a clean slate: the old play, label and float timers go.
    hideLabelInstant();
    startActiveSequence(false);
  };

  return (
    <View style={{ width, height }} testID={testID}>
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityLabel="Play the picture again"
        onPress={onReplayPress}
        onPressIn={() => {
          pressScale.set(withTiming(0.98, { duration: 90 }));
        }}
        onPressOut={() => {
          pressScale.set(withSpring(1, { damping: 14, stiffness: 260 }));
        }}
        style={[styles.cardShell, { width, height, borderRadius: 26 }, lift(p, 2), cardMotion]}
      >
        <View style={[styles.clip, { borderRadius: 26, backgroundColor: PAPER }]}>
          <Image source={poster} style={StyleSheet.absoluteFill} contentFit="cover" />
          {active && !reduceMotion ? <Clip video={video} playToken={playToken} /> : null}
        </View>
      </AnimatedPressable>

      {label ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.readTag,
            { backgroundColor: p.surface },
            lift(p, 1),
            labelMotion,
          ]}
        >
          <Text style={[styles.tagTitle, { color: p.inkMuted }]}>{label.title}</Text>
          <Text style={[styles.tagValue, { color: p.accent }]}>{labelText}</Text>
        </Animated.View>
      ) : null}
    </View>
  );
}

/**
 * One decoder at a time: five players at once can run a phone out of hardware
 * decoders. Ignores the token it mounted with, so it plays on the next bump.
 */
function Clip({ video, playToken }: { video: number; playToken: number })
{
  const player = useVideoPlayer(video, (pl) => {
    pl.muted = true;
    pl.loop = false;
  });
  const mountToken = useRef(playToken);
  const played = useRef(false);
  useEffect(() => {
    if (playToken === mountToken.current) {
      return;
    }
    if (played.current) {
      player.replay();
    } else {
      played.current = true;
      player.play();
    }
  }, [playToken, player]);
  return (
    <VideoView
      player={player}
      style={StyleSheet.absoluteFill}
      contentFit="cover"
      nativeControls={false}
      surfaceType="textureView"
    />
  );
}

const styles = StyleSheet.create({
  // No overflow clip here: it would cut off the shadow on iOS. The inner view clips.
  cardShell: {
    backgroundColor: PAPER,
  },
  clip: {
    ...StyleSheet.absoluteFill,
    overflow: "hidden",
  },
  readTag: {
    position: "absolute",
    right: -18,
    bottom: -22,
    borderRadius: 14,
    paddingHorizontal: 15,
    paddingTop: 10,
    paddingBottom: 12,
  },
  tagTitle: {
    fontFamily: font.bodyBold,
    fontSize: 12,
  },
  tagValue: {
    fontFamily: font.display,
    fontSize: 24,
    lineHeight: 26,
    fontVariant: ["tabular-nums"],
  },
});