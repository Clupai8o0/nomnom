import { describe, expect, it } from "vitest";
import { calculateProgress, rewardFor } from "./progress";
import { localDateFor } from "./time";

const today = "2026-11-12";
const day = (date: string, meals = 1, weighed = false) => ({ date, meals, weighed });

describe("progress", () => {
  it("caps meal XP, awards weight once and adds the combined bonus", () => {
    expect(calculateProgress([day(today, 8, true)], today).totalXp).toBe(70);
    expect(calculateProgress([day(today, 0, true)], today).totalXp).toBe(10);
    expect(calculateProgress([day(today, 1, true)], today).totalXp).toBe(30);
  });

  it.each([[0, 1, 0, 50], [40, 1, 40, 50], [50, 2, 0, 100],
    [70, 2, 20, 100], [150, 3, 0, 150], [300, 4, 0, 200]])(
    "%i XP gives level %i, into %i, for %i", (xp, level, into, size) => {
      const days = Array.from({ length: xp / 10 }, (_, i) => day(`2026-10-${String(i + 1).padStart(2, "0")}`));
      expect(calculateProgress(days, today)).toMatchObject({ level, xpIntoLevel: into, xpForLevel: size });
    },
  );

  it("starts empty with seven dates oldest first", () => {
    const p = calculateProgress([], today);
    expect(p).toMatchObject({ streakState: "UNSTARTED", streakDays: 0, bestStreak: 0 });
    expect(p.last7.map((d) => d.date)).toEqual([
      "2026-11-06", "2026-11-07", "2026-11-08", "2026-11-09", "2026-11-10", "2026-11-11", today,
    ]);
  });

  it("is active today or yesterday, including weigh-ins", () => {
    expect(calculateProgress([day(today, 0, true)], today)).toMatchObject({ streakState: "ACTIVE", streakDays: 1 });
    expect(calculateProgress([day("2026-11-11")], today).streakState).toBe("ACTIVE");
  });

  it("forgives one blank day without counting it", () => {
    const days = [day("2026-11-08"), day("2026-11-10")];
    expect(calculateProgress(days, today)).toMatchObject({ streakState: "AT_RISK", streakDays: 2 });
    expect(calculateProgress([...days, day(today)], today)).toMatchObject({ streakState: "ACTIVE", streakDays: 3 });
  });

  it("two blank days break the run but preserve the best streak", () => {
    const days = [day("2026-11-06"), day("2026-11-08"), day("2026-11-09")];
    expect(calculateProgress(days, today)).toMatchObject({ streakState: "BROKEN", streakDays: 0, bestStreak: 3 });
    expect(calculateProgress([...days, day(today)], today)).toMatchObject({ streakDays: 1, bestStreak: 3 });
  });

  it("ignores future dates and aggregates multiple logs on one date", () => {
    const p = calculateProgress([day(today), day(today, 2, true), day("2026-11-13")], today);
    expect(p).toMatchObject({ totalXp: 50, streakDays: 1 });
    expect(p.last7[6]).toEqual(day(today, 3, true));
  });

  it("puts a 01:30 meal on the previous local day", () => {
    const date = localDateFor({ userId: "test", timezone: "Australia/Melbourne", dayRolloverHour: 4 },
      new Date("2026-11-12T01:30:00+11:00"));
    const p = calculateProgress([day(date)], today);
    expect(p.last7[5].meals).toBe(1);
    expect(p.last7[6].meals).toBe(0);
  });
});

describe("rewards", () => {
  it("welcomes the first log and gives retries no celebration", () => {
    const before = calculateProgress([], today);
    const after = calculateProgress([day(today)], today);
    expect(rewardFor(before, after, 10)).toMatchObject({ xpGained: 10, streakExtended: true, line: "First one. That's how it starts." });
    expect(rewardFor(after, after, 0)).toMatchObject({ xpGained: 0, streakExtended: false, leveledUp: false });
  });

  it("detects a weigh-in even when the combined bonus is earned", () => {
    const before = calculateProgress([day(today)], today);
    const after = calculateProgress([day(today, 1, true)], today);
    expect(rewardFor(before, after, 20).line).toBe("Weighed in.");
  });

  it("prioritizes level-ups and counts a capped first log on a new day", () => {
    const before = calculateProgress([day("2026-11-11", 4)], today);
    const after = calculateProgress([day("2026-11-11", 4), day(today)], today);
    expect(rewardFor(before, after, 10).line).toBe("Level 2.");
  });
});
