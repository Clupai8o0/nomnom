import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ user: vi.fn(), users: vi.fn(), userCount: vi.fn(), meals: vi.fn(), weights: vi.fn(), mealCount: vi.fn(), weightCount: vi.fn(), aiCount: vi.fn(), waitlist: vi.fn(), sql: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: {
  user: { findUnique: m.user, findMany: m.users, count: m.userCount },
  meal: { findMany: m.meals, count: m.mealCount }, weightLog: { findMany: m.weights, count: m.weightCount },
  aiCall: { count: m.aiCount }, waitlistEntry: { groupBy: m.waitlist }, $queryRaw: m.sql,
} }));
import { adminStats } from "./admin";
const admin = { userId: "admin", email: "admin@example.com" };
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NOMNOM_ADMIN_EMAILS", "");
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-25T12:00:00Z"));
  m.user.mockResolvedValue({ id: "admin", email: admin.email, role: "ADMIN", emailVerified: false, timezone: "UTC", dayRolloverHour: 4 });
  m.userCount.mockResolvedValueOnce(5).mockResolvedValueOnce(2).mockResolvedValueOnce(3);
  m.mealCount.mockResolvedValue(4);
  m.weightCount.mockResolvedValue(2);
  m.aiCount.mockResolvedValueOnce(7).mockResolvedValueOnce(30).mockResolvedValueOnce(2);
  m.waitlist.mockResolvedValue([{ feature: "coach", _count: { _all: 2 } }]);
  m.sql.mockResolvedValue([{ admin: BigInt(1), comp: BigInt(1), store: BigInt(1) }]);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe("admin overview", () => {
  it("computes all counts without loading users, entitlements or logs into memory", async () => {
    expect(await adminStats(admin)).toEqual({
      users: { total: 5, new7d: 2, active7d: 3 }, meals7d: 4, weighIns7d: 2,
      ai: { today: 7, last7d: 30, failed7d: 2 }, plus: { admin: 1, comp: 1, store: 1 },
      waitlist: { coach: 2, voice: 0, label: 0, insights: 0 },
    });
    expect(m.users).not.toHaveBeenCalled();
    expect(m.meals).not.toHaveBeenCalled();
    expect(m.weights).not.toHaveBeenCalled();
    const since = new Date("2026-11-18T12:00:00Z");
    expect(m.userCount).toHaveBeenNthCalledWith(3, { where: { OR: [
      { meals: { some: { deletedAt: null, occurredAt: { gte: since } } } },
      { weights: { some: { deletedAt: null, measuredAt: { gte: since } } } },
    ] } });
    for (const query of [m.mealCount, m.weightCount]) {
      expect(query).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ deletedAt: null }) }));
    }
  });

  it("counts effective plans in SQL using verified bootstrap emails and the longest active grant", async () => {
    vi.stubEnv("NOMNOM_ADMIN_EMAILS", " OWNER@Example.com , second@example.com , ");
    await adminStats(admin);
    expect(m.sql).toHaveBeenCalledOnce();
    const [query] = m.sql.mock.calls[0];
    expect(query.sql).toContain('u."role" = \'ADMIN\'');
    expect(query.sql).toContain('u."emailVerified" = true');
    expect(query.sql).toContain('lower(u."email") IN');
    expect(query.values).toEqual(expect.arrayContaining(["owner@example.com", "second@example.com", new Date()]));
    expect(query.sql).toContain('e."key" = \'plus\' AND e."revokedAt" IS NULL');
    expect(query.sql).toContain('e."expiresAt" IS NULL OR e."expiresAt" >');
    expect(query.sql).toContain('ORDER BY e."expiresAt" DESC NULLS FIRST, e."source"::text COLLATE "C" ASC');
    expect(query.sql).toContain("count(*) FILTER");
  });

  it("refuses an unverified bootstrap email before any aggregate is read", async () => {
    vi.stubEnv("NOMNOM_ADMIN_EMAILS", admin.email);
    m.user.mockResolvedValue({ id: "admin", email: admin.email, role: "USER", emailVerified: false });
    await expect(adminStats(admin)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(m.userCount).not.toHaveBeenCalled();
    expect(m.sql).not.toHaveBeenCalled();
  });
});
