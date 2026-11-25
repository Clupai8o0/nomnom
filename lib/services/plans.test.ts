import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { findUnique } = vi.hoisted(() => ({ findUnique: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { user: { findUnique } } }));
import { getPlan, isAdmin, requirePlus } from "./plans";

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-25T12:00:00Z"));
  vi.stubEnv("NOMNOM_ADMIN_EMAILS", "");
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe("plans", () => {
  it.each([
    { role: "ADMIN", grants: [], source: "ADMIN", plus: true },
    { role: "USER", grants: [{ source: "COMP", expiresAt: null }], source: "COMP", plus: true },
    { role: "USER", grants: [{ source: "STORE", expiresAt: new Date("2026-12-25") }], source: "STORE", plus: true },
    { role: "USER", grants: [{ source: "STORE", expiresAt: new Date("2026-11-24") }], source: null, plus: false },
    { role: "USER", grants: [{ source: "COMP", expiresAt: null, revokedAt: new Date() }], source: null, plus: false },
    { role: "USER", grants: [], source: null, plus: false },
  ])("resolves $role with $grants", async ({ role, grants, source, plus }) => {
    findUnique.mockResolvedValue({ role, email: "a@example.com", entitlements: grants.map((g) => ({ key: "plus", revokedAt: null, ...g })) });
    expect(await getPlan("u1")).toMatchObject({ plus, source });
  });

  it("bootstraps admins with trimmed, case-insensitive emails", async () => {
    vi.stubEnv("NOMNOM_ADMIN_EMAILS", " Owner@Example.com , other@example.com ");
    expect(isAdmin({ role: "USER", email: "OWNER@example.COM", emailVerified: true })).toBe(true);
    expect(isAdmin({ role: "USER", email: "stranger@example.com", emailVerified: true })).toBe(false);
    findUnique.mockResolvedValue({ role: "USER", email: "OWNER@example.COM", emailVerified: true, entitlements: [] });
    expect(await getPlan("u1")).toEqual({ plus: true, source: "ADMIN", expiresAt: null });
  });

  it("refuses Plus-only access with the contract error", async () => {
    findUnique.mockResolvedValue({ role: "USER", email: "a@example.com", entitlements: [] });
    await expect(requirePlus({ userId: "u1" })).rejects.toMatchObject({ code: "FORBIDDEN", message: "This is part of nomnom Plus." });
  });

  it("does not treat a blank email as a bootstrap admin", () => {
    expect(isAdmin({ role: "USER", email: "", emailVerified: true })).toBe(false);
  });

  it("requires verified email for bootstrap access, but not for an explicit admin role", async () => {
    vi.stubEnv("NOMNOM_ADMIN_EMAILS", "owner@example.com");
    const user = { role: "USER", email: "owner@example.com", emailVerified: false, entitlements: [] };
    expect(isAdmin(user)).toBe(false);
    expect(isAdmin({ ...user, role: "ADMIN" })).toBe(true);
    findUnique.mockResolvedValue(user);
    expect(await getPlan("u1")).toEqual({ plus: false, source: null, expiresAt: null });
  });

  it("keeps access from a second grant when the first one expired", async () => {
    findUnique.mockResolvedValue({ role: "USER", email: "a@example.com", entitlements: [
      { key: "plus", source: "STORE", expiresAt: new Date("2026-11-24"), revokedAt: null },
      { key: "plus", source: "COMP", expiresAt: null, revokedAt: null },
    ] });
    expect(await getPlan("u1")).toEqual({ plus: true, source: "COMP", expiresAt: null });
  });
});
