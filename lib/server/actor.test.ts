import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getSession, findUnique, update } = vi.hoisted(() => ({
  getSession: vi.fn(), findUnique: vi.fn(), update: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession } } }));
vi.mock("@/lib/db", () => ({ db: { user: { findUnique, update } } }));
import { resolveActor } from "./actor";

const user = { id: "test", timezone: "Australia/Melbourne", dayRolloverHour: 4 };

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NODE_ENV", "test");
  getSession.mockResolvedValue({ user: { id: user.id } });
  findUnique.mockResolvedValue(user);
  update.mockResolvedValue({ ...user, timezone: "Asia/Kathmandu" });
});
afterEach(() => vi.unstubAllEnvs());

describe("device timezone sync", () => {
  it("updates and returns the timezone for the signed-in user", async () => {
    const actor = await resolveActor(new Request("http://localhost", { headers: { "X-Timezone": "Asia/Kathmandu" } }));
    expect(update).toHaveBeenCalledExactlyOnceWith({ where: { id: user.id }, data: { timezone: "Asia/Kathmandu" } });
    expect(actor).toEqual({ userId: user.id, timezone: "Asia/Kathmandu", dayRolloverHour: 4 });
  });

  it("requires a real session outside production too", async () => {
    getSession.mockResolvedValue(null);
    await expect(resolveActor(new Request("http://localhost"))).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(findUnique).not.toHaveBeenCalled();
  });

  it.each([null, "Not/AZone", user.timezone])("keeps the current timezone without writing for %s", async (timezone) => {
    const headers: Record<string, string> = timezone === null ? {} : { "X-Timezone": timezone };
    const actor = await resolveActor(new Request("http://localhost", { headers }));
    expect(actor.timezone).toBe(user.timezone);
    expect(update).not.toHaveBeenCalled();
  });
});
