import { describe, expect, it } from "vitest";
import { nearestWeekBefore } from "./today";

const row = (date: string, kg: number) => ({ localDate: new Date(`${date}T00:00:00Z`), kg });

describe("nearestWeekBefore", () => {
  it("picks the weigh-in closest to seven days back, not the most recent", () => {
    const rows = [row("2026-08-17", 71), row("2026-08-15", 72), row("2026-08-14", 73)];
    expect(nearestWeekBefore("2026-08-22", rows)?.kg).toBe(72);
  });

  it("takes the first row of the best day, which is the day's last weigh-in", () => {
    const rows = [row("2026-08-15", 72.4), row("2026-08-15", 72.9)];
    expect(nearestWeekBefore("2026-08-22", rows)?.kg).toBe(72.4);
  });

  it("returns null without rows", () => {
    expect(nearestWeekBefore("2026-08-22", [])).toBeNull();
  });
});
