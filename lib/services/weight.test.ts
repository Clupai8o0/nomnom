import { describe, expect, it } from "vitest";
import { scaleToKg } from "./weight";

describe("scale readings", () => {
  it.each([
    { value: 172.4, unit: "lb" as const, shownAs: "172.4 lb", kg: 78.2 },
    { value: 12.3, unit: "st" as const, shownAs: "12.3 st", kg: 78.1 },
    { value: 78.36, unit: "kg" as const, shownAs: "78.36 kg", kg: 78.4 },
  ])("converts $shownAs in code", ({ value, unit, shownAs, kg }) => {
    expect(scaleToKg({ value, unit, shownAs })).toEqual({ kg, shownAs });
  });

  it("returns null for unreadable or nonpositive readings", () => {
    expect(scaleToKg({ value: null, unit: null, shownAs: null })).toEqual({ kg: null, shownAs: null });
    expect(scaleToKg({ value: 0, unit: "kg", shownAs: "0 kg" }).kg).toBeNull();
  });
});
