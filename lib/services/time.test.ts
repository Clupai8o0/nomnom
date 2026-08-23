import { describe, expect, it } from "vitest";
import { addDays, daysBetween, eachDay, localDateOf, localTimeOf } from "./time";

const MELBOURNE = "Australia/Melbourne";

describe("localDateOf", () => {
  it("puts a 1:30am snack on the night before", () => {
    // 2026-08-22T01:30 Melbourne (+10) = 2026-08-21T15:30Z
    const instant = new Date("2026-08-21T15:30:00Z");
    expect(localDateOf(instant, MELBOURNE, 4)).toBe("2026-08-21");
  });

  it("rolls over at 4am, not midnight", () => {
    const justAfter = new Date("2026-08-21T18:05:00Z"); // 04:05 on the 22nd
    expect(localDateOf(justAfter, MELBOURNE, 4)).toBe("2026-08-22");
  });

  it("respects the zone, not the server", () => {
    const instant = new Date("2026-08-22T02:00:00Z"); // noon in Melbourne
    expect(localDateOf(instant, MELBOURNE, 4)).toBe("2026-08-22");
    expect(localDateOf(instant, "UTC", 4)).toBe("2026-08-21");
  });

  it("handles the daylight-saving jump", () => {
    // Melbourne goes +10 -> +11 at 2026-10-04 02:00 local
    const before = new Date("2026-10-03T20:00:00Z"); // 06:00 on the 4th, +10
    expect(localDateOf(before, MELBOURNE, 4)).toBe("2026-10-04");
  });
});

describe("localTimeOf", () => {
  it("reads wall-clock time in the zone", () => {
    expect(localTimeOf(new Date("2026-08-22T09:30:00Z"), MELBOURNE)).toBe("19:30");
  });
});

describe("date arithmetic", () => {
  it("adds and subtracts days across a month edge", () => {
    expect(addDays("2026-08-31", 1)).toBe("2026-09-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("counts days between", () => {
    expect(daysBetween("2026-08-01", "2026-08-08")).toBe(7);
  });

  it("lists a range inclusively", () => {
    expect(eachDay("2026-08-20", "2026-08-22")).toEqual(["2026-08-20", "2026-08-21", "2026-08-22"]);
  });
});
