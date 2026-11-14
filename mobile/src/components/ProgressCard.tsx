/**
 * The game, on one card: the streak, the level, the week. Mechanics without
 * the costume — no badges, no flames, no confetti. Size and colour do the
 * talking: the streak number is the biggest thing on the home screen, and
 * logged days are gold because gold is the game. Accent is only the ring
 * around today while it still needs a log, the one thing to act on.
 */

import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, withTiming } from "react-native-reanimated";
import type { Progress } from "@/lib/api";
import { radius, space, usePalette } from "@/lib/theme";
import { T } from "./ui";

const DAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"];

function streakLine(progress: Progress): string
{
  switch (progress.streakState) {
    case "UNSTARTED":
      return "Snap your first meal to start.";
    case "BROKEN":
      return "Fresh start. Log anything today.";
    case "AT_RISK":
      return "Missed yesterday. Log today and it holds.";
    default:
      if (progress.streakDays >= progress.bestStreak) {
        return progress.streakDays > 2 ? "Your best run yet." : "Every day you log adds one.";
      }
      return `Best run: ${progress.bestStreak} days.`;
  }
}

export function ProgressCard({ progress }: { progress: Progress })
{
  const p = usePalette();
  const fill = progress.xpForLevel > 0 ? progress.xpIntoLevel / progress.xpForLevel : 0;
  const bar = useAnimatedStyle(() => ({
    width: withTiming(`${Math.max(4, Math.min(100, fill * 100))}%`, { duration: 600 }),
  }));
  const today = progress.last7[progress.last7.length - 1]?.date;

  return (
    <View style={[styles.card, { backgroundColor: p.goldSoft }]} testID="progress-card">
      <View style={styles.top}>
        <View style={{ flex: 1 }}>
          <T variant="display" numeric testID="streak-days">{progress.streakDays}</T>
          <T variant="label" muted>day streak</T>
        </View>
        <View style={styles.level}>
          <T variant="title" testID="level">Level {progress.level}</T>
          <View style={[styles.track, { backgroundColor: p.ink + "1A" }]}>
            <Animated.View style={[styles.trackFill, { backgroundColor: p.ink }, bar]} />
          </View>
          <T variant="small" muted numeric>
            {progress.xpForLevel - progress.xpIntoLevel} XP to {progress.level + 1}
          </T>
        </View>
      </View>

      <View style={styles.week}>
        {progress.last7.map((day) => {
          const logged = day.meals > 0 || day.weighed;
          const isToday = day.date === today;
          const weekday = new Date(`${day.date}T12:00:00`).getDay();
          return (
            <View
              key={day.date}
              style={styles.dayCol}
              accessible
              accessibilityLabel={`${isToday ? "Today" : day.date}: ${logged ? "logged" : "nothing logged"}${day.weighed ? ", weighed" : ""}`}
            >
              <View
                style={[
                  styles.dayPill,
                  { backgroundColor: logged ? p.gold : p.ink + "14" },
                  isToday && !logged ? { borderWidth: 2, borderColor: p.accent, backgroundColor: "transparent" } : null,
                ]}
              >
                {day.weighed ? <View style={[styles.weighDot, { backgroundColor: logged ? "#1F1B17" : p.inkMuted }]} /> : null}
              </View>
              <T variant="small" muted={!isToday} color={isToday ? p.ink : undefined}>
                {DAY_LETTERS[weekday]}
              </T>
            </View>
          );
        })}
      </View>

      <T variant="small" muted style={{ marginTop: space(3) }}>{streakLine(progress)}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.card, padding: space(5) },
  top: { flexDirection: "row", alignItems: "flex-start" },
  level: { width: 132, alignItems: "flex-end", gap: space(2), paddingTop: space(2) },
  track: { width: "100%", height: 8, borderRadius: 4, overflow: "hidden" },
  trackFill: { height: 8, borderRadius: 4 },
  week: { flexDirection: "row", justifyContent: "space-between", marginTop: space(5) },
  dayCol: { alignItems: "center", gap: space(1.5) },
  dayPill: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  weighDot: { width: 8, height: 8, borderRadius: 4 },
});
