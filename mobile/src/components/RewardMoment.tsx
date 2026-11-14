/**
 * The beat after a log. A small toast for XP; a bigger, still-quiet card when
 * the level goes up. It celebrates the act of logging, so it plays the same
 * whatever the calorie number was.
 */

import * as Haptics from "expo-haptics";
import { useEffect } from "react";
import { Modal, StyleSheet, View } from "react-native";
import Animated, {
  FadeIn,
  FadeOut,
  SlideInDown,
  SlideOutDown,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import type { Reward } from "@/lib/api";
import { rewardShown } from "@/lib/store";
import { lift, radius, space, usePalette } from "@/lib/theme";
import { Mark } from "./Icon";
import { Button, T } from "./ui";

const TOAST_MS = 2600;

/** Grows in from just under full size, never from nothing. */
function popIn()
{
  "worklet";
  return {
    initialValues: { opacity: 0, transform: [{ scale: 0.92 }] },
    animations: {
      opacity: withTiming(1, { duration: 180 }),
      transform: [{ scale: withSpring(1, { damping: 18, stiffness: 240 }) }],
    },
  };
}

export function RewardMoment({ reward, bottomOffset }: { reward: Reward | null; bottomOffset: number })
{
  const p = usePalette();

  useEffect(() => {
    if (!reward) {
      return;
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (reward.leveledUp) {
      return;
    }
    const timer = setTimeout(rewardShown, TOAST_MS);
    return () => clearTimeout(timer);
  }, [reward]);

  if (!reward) {
    return null;
  }

  if (reward.leveledUp) {
    return (
      <Modal transparent animationType="none" onRequestClose={rewardShown} statusBarTranslucent>
        <Animated.View entering={FadeIn.duration(180)} style={[styles.scrim, { backgroundColor: p.scrim }]}>
          <Animated.View
            entering={popIn}
            style={[styles.levelCard, { backgroundColor: p.goldSoft }, lift(p, 2)]}
            testID="level-up"
          >
            <View style={[styles.badge, { backgroundColor: p.gold }]}>
              <Mark size={34} color={p.ink} />
            </View>
            <T variant="display" numeric style={{ marginTop: space(4) }}>Level {reward.progress.level}</T>
            <T variant="label" muted numeric>Up from level {reward.progress.level - 1}</T>
            <T variant="body" muted style={{ textAlign: "center", marginTop: space(2) }}>
              {reward.line}
            </T>
            <Button label="Nice" onPress={rewardShown} style={{ alignSelf: "stretch", marginTop: space(6) }} testID="level-up-ok" />
          </Animated.View>
        </Animated.View>
      </Modal>
    );
  }

  return (
    <Animated.View
      entering={SlideInDown.springify().damping(18)}
      exiting={SlideOutDown.duration(200)}
      style={[styles.toastWrap, { bottom: bottomOffset }]}
      pointerEvents="none"
    >
      <Animated.View
        exiting={FadeOut.duration(160)}
        style={[styles.toast, { backgroundColor: p.ink }, lift(p, 2)]}
        testID="reward-toast"
      >
        {reward.xpGained > 0 ? (
          <View style={[styles.xp, { backgroundColor: p.gold }]}>
            <T variant="label" color="#1F1B17" numeric>+{reward.xpGained} XP</T>
          </View>
        ) : null}
        <T variant="label" color={p.ground} style={{ flex: 1 }} numberOfLines={2}>
          {reward.line}
        </T>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, alignItems: "center", justifyContent: "center", padding: space(8) },
  levelCard: {
    width: "100%",
    maxWidth: 360,
    borderRadius: radius.sheet,
    padding: space(7),
    alignItems: "center",
  },
  badge: { width: 72, height: 72, borderRadius: 36, alignItems: "center", justifyContent: "center" },
  toastWrap: { position: "absolute", left: space(5), right: space(5) },
  toast: {
    flexDirection: "row",
    alignItems: "center",
    gap: space(3),
    borderRadius: radius.card,
    paddingVertical: space(3),
    paddingLeft: space(3),
    paddingRight: space(5),
  },
  xp: { borderRadius: radius.tag, paddingHorizontal: space(3), paddingVertical: space(1.5) },
});
