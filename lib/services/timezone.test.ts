import { afterEach, describe, expect, it, vi } from "vitest";
import { isValidTimezone } from "./timezone";

afterEach(() => vi.restoreAllMocks());

describe("timezone validation", () => {
  it.each(["UTC", "Australia/Melbourne", "Asia/Kathmandu"])("accepts %s", (timezone) => {
    expect(isValidTimezone(timezone)).toBe(true);
  });

  it.each([null, "", "Not/AZone", "Asia/Kathmandu,UTC"])("rejects %s", (timezone) => {
    expect(isValidTimezone(timezone)).toBe(false);
  });

  it("rejects more than 64 characters before invoking Intl", () => {
    const format = vi.spyOn(Intl, "DateTimeFormat");
    expect(isValidTimezone("x".repeat(65))).toBe(false);
    expect(format).not.toHaveBeenCalled();
  });
});
