import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ user: vi.fn(), entries: vi.fn(), join: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { user: { findUnique: m.user }, waitlistEntry: { findMany: m.entries, upsert: m.join } } }));
import { getWaitlist, joinWaitlist } from "./waitlist";
const actor = { userId: "u1", timezone: "UTC", dayRolloverHour: 4 };
beforeEach(() => {
  vi.resetAllMocks();
  m.user.mockResolvedValue({ email: "Relay@privaterelay.appleid.com" });
  m.entries.mockResolvedValue([{ feature: "coach" }]);
});
describe("feature waitlists", () => {
  it("joins with the account email, including Apple's private relay", async () => {
    expect(await joinWaitlist(actor, { feature: "coach" })).toEqual({ joined: ["coach"] });
    expect(m.join).toHaveBeenCalledWith({
      where: { email_feature: { email: "relay@privaterelay.appleid.com", feature: "coach" } },
      create: { email: "relay@privaterelay.appleid.com", feature: "coach", userId: "u1" }, update: { userId: "u1" },
    });
  });
  it("lists only recognized features for the authenticated user", async () => {
    m.entries.mockResolvedValue([{ feature: "coach" }, { feature: "old-feature" }]);
    expect(await getWaitlist(actor)).toEqual({ joined: ["coach"] });
    expect(m.entries).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: "u1" } }));
  });
});
