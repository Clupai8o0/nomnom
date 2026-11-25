import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const { session, user } = vi.hoisted(() => ({ session: vi.fn(), user: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: session } } }));
vi.mock("@/lib/db", () => ({ db: { user: { findUnique: user } } }));
import { resolveAdmin } from "./admin";
beforeEach(() => { vi.resetAllMocks(); session.mockResolvedValue({ user: { id: "a", emailVerified: true } }); });
afterEach(() => vi.unstubAllEnvs());
describe("admin resolver", () => {
  it("refuses an unverified bootstrap email", async () => {
    vi.stubEnv("NOMNOM_ADMIN_EMAILS", "owner@example.com");
    user.mockResolvedValue({ id: "a", email: "owner@example.com", role: "USER", emailVerified: false });
    await expect(resolveAdmin(new Headers())).rejects.toMatchObject({ code: "FORBIDDEN" });
    user.mockResolvedValue({ id: "a", email: "owner@example.com", role: "USER", emailVerified: true });
    expect(await resolveAdmin(new Headers())).toEqual({ userId: "a", email: "owner@example.com" });
  });
  it("refuses a bootstrap email when the session predates verification", async () => {
    vi.stubEnv("NOMNOM_ADMIN_EMAILS", "owner@example.com");
    session.mockResolvedValue({ user: { id: "a", emailVerified: false } });
    user.mockResolvedValue({ id: "a", email: "owner@example.com", role: "USER", emailVerified: true });
    await expect(resolveAdmin(new Headers())).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("requires a session", async () => {
    session.mockResolvedValue(null);
    await expect(resolveAdmin(new Headers())).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
  it("refuses non-admin accounts", async () => {
    user.mockResolvedValue({ id: "a", email: "not-admin@example.com", role: "USER" });
    await expect(resolveAdmin(new Headers())).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("returns only the admin identity", async () => {
    user.mockResolvedValue({ id: "a", email: "admin@example.com", role: "ADMIN" });
    expect(await resolveAdmin(new Headers())).toEqual({ userId: "a", email: "admin@example.com" });
  });
});
