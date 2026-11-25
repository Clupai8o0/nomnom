import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MeView } from "@/lib/contract";
const m = vi.hoisted(() => ({ user: vi.fn(), entries: vi.fn(), count: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: {
  user: { findUnique: m.user }, waitlistEntry: { findMany: m.entries }, aiCall: { count: m.count },
} }));
import { getMe } from "./account";
const actor = { userId: "u1", timezone: "UTC", dayRolloverHour: 4 };
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NOMNOM_ADMIN_EMAILS", "owner@example.com");
  vi.stubEnv("RESEND_API_KEY", "resend-key");
  vi.stubEnv("MAIL_FROM", "nomnom <hello@example.com>");
  m.user.mockResolvedValue({ id: "u1", email: "owner@example.com", emailVerified: true, name: null, role: "USER", entitlements: [] });
  m.entries.mockResolvedValue([{ feature: "coach" }]);
  m.count.mockResolvedValue(7);
});
afterEach(() => vi.unstubAllEnvs());
describe("account view", () => {
  it("gives an unverified bootstrap email neither Plus nor an unlimited AI allowance", async () => {
    m.user.mockResolvedValue({ id: "u1", email: "owner@example.com", emailVerified: false, name: null, role: "USER", entitlements: [] });
    const view = await getMe(actor);
    expect(view.plan.plus).toBe(false);
    expect(view.aiToday.limit).toBe(60);
  });
  it("returns the stored role and the effective plan for a bootstrap admin", async () => {
    const view = MeView.parse(await getMe(actor));
    expect(view.user.role).toBe("USER");
    expect(view.user.emailVerified).toBe(true);
    expect(view.confirmEmail).toBe(false);
    expect(view.plan).toEqual({ plus: true, source: "ADMIN", expiresAt: null });
    expect(view.aiToday).toEqual({ used: 7, limit: null });
    expect(view.features.find((f) => f.key === "sync")).toMatchObject({ unlocked: true, joined: false });
    expect(view.features.find((f) => f.key === "coach")).toMatchObject({ unlocked: false, joined: true });
  });
  it.each([true, false])("offers email confirmation for an unverified account only when mail is enabled (%s)", async (enabled) => {
    m.user.mockResolvedValue({ id: "u1", email: "owner@example.com", emailVerified: false, name: null, role: "USER", entitlements: [] });
    vi.stubEnv("MAIL_FROM", enabled ? "nomnom <hello@example.com>" : "");
    const view = MeView.parse(await getMe(actor));
    expect(view.user.emailVerified).toBe(false);
    expect(view.confirmEmail).toBe(enabled);
  });
  it("reports usage from the last 24 hours for the phone API", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-25T12:00:00Z"));
    try {
      await getMe({ ...actor, timezone: "Pacific/Kiritimati" });
      expect(m.count).toHaveBeenCalledExactlyOnceWith({ where: { userId: "u1", createdAt: { gte: new Date("2026-11-24T12:00:00Z") } } });
    } finally {
      vi.useRealTimers();
    }
  });
});
