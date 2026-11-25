import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ user: vi.fn(), users: vi.fn(), role: vi.fn(), grant: vi.fn(), revoke: vi.fn(), waitlist: vi.fn(), counts: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: {
  user: { findUnique: m.user, findMany: m.users, update: m.role },
  entitlement: { upsert: m.grant, updateMany: m.revoke },
  waitlistEntry: { findMany: m.waitlist, groupBy: m.counts },
} }));
import { getUser, grantComp, listUsers, listWaitlist, revokeComp, setRole, waitlistCsv } from "./admin";
const admin = { userId: "admin", email: "admin@example.com" };
beforeEach(() => {
  vi.resetAllMocks();
  m.user.mockImplementation(async ({ where }) => where.id === "admin" ? { id: "admin", role: "ADMIN", email: admin.email } : null);
  m.waitlist.mockResolvedValue([]);
  m.counts.mockResolvedValue([]);
});
describe("admin mutations", () => {
  it("prevents self-demotion", async () => {
    await expect(setRole(admin, "admin", "USER")).rejects.toMatchObject({ code: "CONFLICT" });
    expect(m.role).not.toHaveBeenCalled();
  });
  it("stores a COMP grant with its admin, note and expiry", async () => {
    const expiry = new Date("2027-01-01");
    await grantComp(admin, "u1", "beta tester", expiry);
    expect(m.grant).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId_key_source: { userId: "u1", key: "plus", source: "COMP" } },
      update: { note: "beta tester", expiresAt: expiry, revokedAt: null, grantedById: "admin" },
    }));
  });
  it("revokes only COMP access", async () => {
    await revokeComp(admin, "u1");
    expect(m.revoke).toHaveBeenCalledWith({ where: { userId: "u1", key: "plus", source: "COMP" }, data: { revokedAt: expect.any(Date) } });
  });
  it("returns NOT_FOUND for missing user detail", async () => {
    await expect(getUser(admin, "missing")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
describe("admin queries", () => {
  it("clamps page size and searches email/name with stable newest-first ordering", async () => {
    m.users.mockResolvedValue([]);
    expect(await listUsers(admin, { q: " beta ", take: 300 })).toEqual({ users: [], nextCursor: null });
    expect(m.users).toHaveBeenCalledWith(expect.objectContaining({ take: 201,
      where: { OR: [{ email: { contains: "beta", mode: "insensitive" } }, { name: { contains: "beta", mode: "insensitive" } }] },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    }));
  });
  it("includes zero counts for every coming-soon feature", async () => {
    expect((await listWaitlist(admin, {})).counts).toEqual({ coach: 0, voice: 0, label: 0, insights: 0 });
  });
  it("escapes CSV quotes and neutralizes spreadsheet formulas", async () => {
    m.waitlist.mockResolvedValue([{ id: "w1", userId: null, email: '=HYPERLINK("x")@example.com', feature: "coach", createdAt: new Date("2026-11-25") }]);
    const csv = await waitlistCsv(admin, "coach");
    expect(csv).toContain("email,feature,joined_at\r\n");
    expect(csv).toContain('"\'=HYPERLINK(""x"")@example.com"');
  });
});
