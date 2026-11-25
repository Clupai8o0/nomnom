/**
 * Home. One huge Snap button first, because that is the app. Weigh-in under
 * it, then the streak and level, today's numbers and today's meals.
 * Everything else is one tap away or not in the app at all.
 */

import * as SecureStore from "expo-secure-store";
import { router, useFocusEffect, useNavigation } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { AppState, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MealRow } from "@/components/MealRow";
import { ProgressCard } from "@/components/ProgressCard";
import { RewardMoment } from "@/components/RewardMoment";
import { Icon } from "@/components/Icon";
import { Button, Card, IconButton, PressScale, T, XpPill } from "@/components/ui";
import { ApiFailure, api, type TodayView } from "@/lib/api";
import { FeatureGlyph } from "@/components/FeatureGlyph";
import { waitlistFeatures } from "@/lib/launch";
import { onboardingCheckDone, onboardingCheckDue, refreshMe, refreshToday, sameSession, useAppState } from "@/lib/store";
import { lift, radius, space, usePalette } from "@/lib/theme";
import { nextMealXp, nextWeighXp } from "@/lib/xp";
import { leaveToSignIn } from "@/lib/session";

/** The day turns over at 4am (see lib/services/time.ts); refresh just after. */
const ROLLOVER_HOUR = 4;
const ONBOARDING_SKIP_KEY = "nomnom_onboarding_skipped";

/** The sign-in a check is in flight for; a new sign-in may start its own. Completion lives in the store. */
let onboardingChecking: number | null = null;

function msUntilRollover(now = new Date()): number
{
  const next = new Date(now);
  next.setHours(ROLLOVER_HOUR, 0, 30, 0);
  if (next <= now) {
    next.setDate(next.getDate() + 1);
  }
  return next.getTime() - now.getTime();
}

function kgText(kg: number): string
{
  return `${kg.toFixed(1)}`;
}

function changeText(change: number | null): string | null
{
  if (change === null) {
    return null;
  }
  const rounded = Math.round(change * 10) / 10;
  if (rounded === 0) {
    return "Same as last week";
  }
  return `${rounded > 0 ? "+" : "−"}${Math.abs(rounded).toFixed(1)} this week`;
}

/**
 * The button that is the app. Big, first, and it says what the next meal is
 * worth, so the reward is visible before the tap.
 */
function SnapHero({ xp }: { xp: number })
{
  const p = usePalette();
  return (
    <PressScale
      onPress={() => router.push({ pathname: "/snap", params: { mode: "meal" } })}
      accessibilityLabel={xp > 0 ? `Snap a meal, plus ${xp} XP` : "Snap a meal"}
      style={[styles.hero, { backgroundColor: p.accent }, lift(p, 2)]}
      testID="snap-meal"
    >
      <View style={styles.heroTop}>
        <View style={[styles.heroIcon, { backgroundColor: "rgba(255,255,255,0.18)" }]}>
          <Icon name="camera" size={36} color={p.onAccent} />
        </View>
        {xp > 0 ? <XpPill xp={xp} testID="snap-xp" /> : null}
      </View>
      <View>
        <T variant="display" color={p.onAccent}>Snap a meal</T>
        <T variant="label" color={p.onAccent} style={{ marginTop: space(1) }}>Photo in, calories out</T>
      </View>
    </PressScale>
  );
}

/** Weigh-in and today's weight are one thing, so they are one row. */
function WeighRow({ today }: { today: TodayView | null })
{
  const p = usePalette();
  const weighIn = today?.weighIn ?? null;
  const xp = nextWeighXp(today);
  const change = weighIn ? changeText(today?.weekChangeKg ?? null) : null;
  return (
    <PressScale
      onPress={() => router.push({ pathname: "/snap", params: { mode: "scale" } })}
      accessibilityLabel={weighIn ? `Weighed today, ${kgText(weighIn.kg)} kilos. Weigh again` : "Weigh in"}
      style={[styles.weigh, { backgroundColor: weighIn ? p.sunk : p.surface }, weighIn ? null : lift(p, 1)]}
      testID="weigh-in"
    >
      <Icon name={weighIn ? "check" : "scale"} size={22} color={p.ink} />
      {weighIn ? (
        <View style={styles.weighText}>
          <T variant="label" numeric style={{ fontSize: 17, flexShrink: 1 }} testID="weight">{kgText(weighIn.kg)} kg</T>
          {change ? <T variant="small" muted numeric style={{ flexShrink: 1 }}>{change}</T> : null}
        </View>
      ) : (
        <View style={styles.weighText}>
          <T variant="label" style={{ fontSize: 17, flexShrink: 1 }}>Weigh in</T>
          {xp > 0 && today ? <XpPill xp={xp} testID="weigh-xp" /> : null}
        </View>
      )}
    </PressScale>
  );
}

function ComingTeaser()
{
  const p = usePalette();
  const { me, meFailed } = useAppState();
  if (meFailed || !me) {
    return null;
  }
  const list = waitlistFeatures(me).filter((f) => !f.joined);
  if (list.length === 0) {
    return null;
  }
  const show = list.slice(0, 3);
  const titles = list.map((f) => f.title).join(", ");
  return (
    <PressScale
      onPress={() => router.push("/soon")}
      accessibilityLabel="Coming to nomnom"
      testID="home-soon-teaser"
      style={[styles.teaser, { backgroundColor: p.surface }, lift(p, 1)]}
    >
      <View style={styles.teaserGlyphs}>
        {show.map((f, index) => (
          <View
            key={f.key}
            style={[styles.teaserGlyph, { marginLeft: index === 0 ? 0 : -8, borderColor: p.surface }]}
          >
            <FeatureGlyph featureKey={f.key} size={36} />
          </View>
        ))}
      </View>
      <View style={{ flex: 1, gap: space(0.5) }}>
        <T variant="label">Coming to nomnom</T>
        <T variant="small" muted numberOfLines={2}>{titles}</T>
      </View>
      <Icon name="chev" size={20} color={p.inkMuted} />
    </PressScale>
  );
}

/** Today's meals, headed by what they add up to. The list is the receipt for the number. */
function Meals({ today, photoVersion }: { today: TodayView; photoVersion: number })
{
  const p = usePalette();
  const target = today.targetKcal;
  const fill = target ? Math.min(1, today.kcal / target) : 0;
  const left = target ? target - today.kcal : null;
  const count = today.meals.length;

  return (
    <View style={{ marginTop: space(3) }}>
      <View style={styles.mealsHead}>
        <T variant="label">{count === 0 ? "Meals" : count === 1 ? "1 meal" : `${count} meals`}</T>
        <T variant="label" numeric testID="kcal">{today.kcal.toLocaleString()} kcal</T>
      </View>
      {target ? (
        <>
          <View style={[styles.track, { backgroundColor: p.sunk }]}>
            <View style={[styles.trackFill, { width: `${Math.max(2, fill * 100)}%`, backgroundColor: p.ink }]} />
          </View>
          <T variant="small" muted numeric>
            {left !== null && left >= 0
              ? `${left.toLocaleString()} left of ${target.toLocaleString()}`
              : `${Math.abs(left ?? 0).toLocaleString()} over ${target.toLocaleString()}`}
          </T>
        </>
      ) : today.justTracking ? null : (
        <PressScale
          onPress={() => router.push("/settings")}
          haptic={false}
          style={{ alignSelf: "flex-start", minHeight: 44, justifyContent: "center" }}
        >
          <T variant="small" color={p.accent}>Set a daily target</T>
        </PressScale>
      )}

      <View style={{ marginTop: space(3) }}>
        {count === 0 ? (
          <T variant="body" muted>Nothing yet today. Snap whatever you eat next.</T>
        ) : (
          today.meals.map((meal) => (
            <MealRow
              key={meal.id}
              meal={meal}
              photoVersion={photoVersion}
              onPress={() => router.push({ pathname: "/edit/[id]", params: { id: meal.id } })}
            />
          ))
        )}
      </View>
      <ComingTeaser />
    </View>
  );
}

export default function Home()
{
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const { today, reward, photoVersion } = useAppState();
  const [failure, setFailure] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const navigation = useNavigation();
  const load = useCallback(async () => {
    try {
      await Promise.all([refreshToday(), refreshMe().catch(() => undefined)]);
      setFailure(null);
      const token = onboardingCheckDue();
      if (token !== null && onboardingChecking !== token) {
        onboardingChecking = token;
        void (async () => {
          try {
            const skipped = await SecureStore.getItemAsync(ONBOARDING_SKIP_KEY);
            if (skipped !== "1") {
              const view = await api.profile();
              if (!sameSession(token)) {
                return;
              }
              if (view.profile === null) {
                // Not over a screen the user has since opened; the next home load retries.
                if (!navigation.isFocused()) {
                  return;
                }
                router.push("/onboarding");
              }
            }
            onboardingCheckDone(token);
          } catch {
            // Silent: home still works without a profile; the next load retries.
          } finally {
            if (onboardingChecking === token) {
              onboardingChecking = null;
            }
          }
        })();
      }
    } catch (error) {
      if (error instanceof ApiFailure && error.status === 401) {
        void leaveToSignIn();
        return;
      }
      setFailure(error instanceof Error ? error.message : "Something went wrong.");
    }
  }, [navigation]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  // Coming back to the app, or sitting open past 4am, shows the new day.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") {
        void load();
      }
    });
    return () => sub.remove();
  }, [load]);

  // Re-armed after every 4am attempt, so a failed one still gets a next.
  const day = today?.date;
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
      setTick((n) => n + 1);
    }, msUntilRollover());
    return () => clearTimeout(timer);
  }, [load, day, tick]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  return (
    <View style={{ flex: 1, backgroundColor: p.ground }}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + space(3),
          paddingHorizontal: space(5),
          paddingBottom: insets.bottom + space(10),
          gap: space(4),
        }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={p.accent} colors={[p.accent]} />}
      >
        <View style={styles.header}>
          <T variant="title">Today</T>
          <IconButton name="settings" label="Settings" onPress={() => router.push("/settings")} testID="open-settings" />
        </View>

        {failure && today ? (
          <PressScale onPress={() => void load()} haptic={false} accessibilityLabel="Couldn't refresh. Tap to retry">
            <T variant="small" muted>Couldn’t refresh, showing the last copy. Tap to retry.</T>
          </PressScale>
        ) : null}

        <SnapHero xp={nextMealXp(today)} />
        <WeighRow today={today} />

        {failure && !today ? (
          <Card>
            <T variant="label">{failure}</T>
            <Button label="Try again" kind="soft" onPress={() => void load()} style={{ marginTop: space(4) }} />
          </Card>
        ) : null}

        {today ? (
          <>
            <ProgressCard progress={today.progress} />
            <Meals today={today} photoVersion={photoVersion} />
          </>
        ) : failure ? null : (
          <View style={{ gap: space(4) }} accessibilityLabel="Loading today">
            <View style={[styles.ghost, { height: 188, backgroundColor: p.goldSoft }]} />
            <View style={[styles.ghost, { height: 20, width: "100%", backgroundColor: p.sunk }]} />
            <View style={[styles.ghost, { height: 56, backgroundColor: p.sunk }]} />
          </View>
        )}
      </ScrollView>

      <RewardMoment reward={reward} bottomOffset={insets.bottom + space(4)} />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: space(1) },
  mealsHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" },
  track: { height: 6, borderRadius: 3, overflow: "hidden", marginTop: space(3), marginBottom: space(2) },
  trackFill: { height: 6, borderRadius: 3 },
  ghost: { borderRadius: radius.card, opacity: 0.7 },
  hero: {
    minHeight: 232,
    borderRadius: radius.sheet,
    justifyContent: "space-between",
    padding: space(6),
  },
  heroTop: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" },
  heroIcon: { width: 72, height: 72, borderRadius: 36, alignItems: "center", justifyContent: "center" },
  weigh: {
    minHeight: 64,
    borderRadius: radius.chip,
    flexDirection: "row",
    alignItems: "center",
    gap: space(3),
    paddingHorizontal: space(6),
  },
  teaser: {
    marginTop: space(3),
    borderRadius: radius.card,
    flexDirection: "row",
    alignItems: "center",
    gap: space(3.5),
    padding: space(5),
    minHeight: 84,
  },
  teaserGlyphs: { flexDirection: "row", alignItems: "center" },
  teaserGlyph: { borderWidth: 3, borderRadius: 11, overflow: "hidden" },
  weighText: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: space(3),
    rowGap: space(1),
    paddingVertical: space(2),
  },
});
