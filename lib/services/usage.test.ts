import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ user: vi.fn(), count: vi.fn(), create: vi.fn(), update: vi.fn(), lock: vi.fn(), release: vi.fn() }));
vi.mock("@/lib/db", () => {
  const tx = { user: { findUnique: mocks.user }, aiCall: { count: mocks.count, create: mocks.create, updateMany: mocks.update }, $queryRaw: mocks.lock };
  return { db: { ...tx, $transaction: async (fn: (client: typeof tx) => unknown) => {
    try {
      return await fn(tx);
    } finally {
      mocks.release();
    }
  } } };
});
import { aiUsageToday, withAiUsage } from "./usage";
vi.mock("./ai", () => ({
  estimateMeal: vi.fn().mockResolvedValue({ isFood: false, title: "", estimateKcal: 0, items: [], questions: [] }),
  readScale: vi.fn().mockResolvedValue({ value: 78, unit: "kg", shownAs: "78 kg" }),
}));
import { analyzeMeal } from "./meals";
import { readWeight } from "./weight";
import { estimateMeal, readScale } from "./ai";

const actor = { userId: "u1", timezone: "Australia/Melbourne", dayRolloverHour: 4 };
beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-25T16:30:00Z")); // 3:30am Melbourne: still the 25th.
  vi.stubEnv("NOMNOM_AI_DAILY_LIMIT", "2");
  vi.stubEnv("NOMNOM_ADMIN_EMAILS", "");
  mocks.user.mockResolvedValue({ role: "USER", email: "a@example.com" });
  mocks.count.mockResolvedValue(1);
  mocks.create.mockResolvedValue({ id: "call1" });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe("AI daily cap", () => {
  it("reserves under the cap and logs a successful call on the rollover date", async () => {
    const call = vi.fn().mockResolvedValue("result");
    expect(await withAiUsage(actor, "MEAL_TEXT", call)).toBe("result");
    expect(mocks.lock).toHaveBeenCalledOnce();
    expect(mocks.create).toHaveBeenCalledWith({ data: { userId: "u1", kind: "MEAL_TEXT", ok: false, localDate: new Date("2026-11-25"), createdAt: new Date() } });
    expect(mocks.update).toHaveBeenCalledWith({ where: { id: "call1" }, data: { ok: true } });
  });
  it("rejects at the cap before calling Claude", async () => {
    mocks.count.mockResolvedValue(2);
    const call = vi.fn();
    await expect(withAiUsage(actor, "MEAL_PHOTO", call)).rejects.toMatchObject({
      code: "RATE_LIMITED", message: "You've hit the limit of 2 AI reads in 24 hours. Try again when an earlier read is more than 24 hours old.",
    });
    expect(call).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("counts a rolling window for reservations and /me regardless of timezone", async () => {
    const where = { userId: "u1", createdAt: { gte: new Date("2026-11-24T16:30:00Z") } };
    await withAiUsage(actor, "SCALE", async () => 78);
    expect(mocks.count).toHaveBeenLastCalledWith({ where });
    await withAiUsage({ ...actor, timezone: "Pacific/Honolulu" }, "SCALE", async () => 78);
    expect(mocks.count).toHaveBeenLastCalledWith({ where });
    expect(await aiUsageToday(actor, false)).toEqual({ used: 1, limit: 2 });
    expect(mocks.count).toHaveBeenLastCalledWith({ where });
    await aiUsageToday({ ...actor, timezone: "Pacific/Kiritimati" }, false);
    expect(mocks.count).toHaveBeenLastCalledWith({ where });
  });

  it("allows only one of two concurrent reservations for the last slot", async () => {
    let tail = Promise.resolve();
    const releases: Array<() => void> = [];
    mocks.lock.mockImplementation(async () => {
      const previous = tail;
      let release!: () => void;
      tail = new Promise<void>((resolve) => { release = resolve; });
      await previous;
      releases.push(release);
    });
    mocks.release.mockImplementation(() => releases.shift()?.());
    let used = 1;
    let entered!: () => void;
    let resume!: () => void;
    const counting = new Promise<void>((resolve) => { entered = resolve; });
    const pause = new Promise<void>((resolve) => { resume = resolve; });
    mocks.count.mockImplementation(async () => { entered(); await pause; return used; });
    mocks.create.mockImplementation(async () => { used++; return { id: "call1" }; });
    const call = vi.fn().mockResolvedValue(78);
    const first = withAiUsage(actor, "SCALE", call);
    await counting;
    const second = withAiUsage(actor, "SCALE", call);
    resume();
    const results = await Promise.allSettled([first, second]);
    for (const result of results) {
      if (result.status === "rejected" && result.reason.code !== "RATE_LIMITED") {
        throw result.reason;
      }
    }
    expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(results.find((result) => result.status === "rejected")).toMatchObject({ reason: { code: "RATE_LIMITED" } });
    expect(call).toHaveBeenCalledOnce();
    expect(mocks.lock).toHaveBeenCalledTimes(2);
  });

  it("counts reads across local dates but lets reads older than 24 hours fall out", async () => {
    const rows = [new Date("2026-11-24T16:29:59Z"), new Date("2026-11-24T17:00:00Z"), new Date("2026-11-25T00:00:00Z")];
    mocks.count.mockImplementation(async ({ where }) => rows.filter((time) => time >= where.createdAt.gte).length);
    await expect(withAiUsage({ ...actor, timezone: "Pacific/Kiritimati" }, "SCALE", async () => 78)).rejects.toMatchObject({ code: "RATE_LIMITED" });
    vi.setSystemTime(new Date("2026-11-25T17:00:01Z"));
    expect(await withAiUsage(actor, "SCALE", async () => 78)).toBe(78);
  });
  it("exempts admins but still records their calls", async () => {
    mocks.user.mockResolvedValue({ role: "ADMIN", email: "a@example.com" });
    mocks.count.mockResolvedValue(1000);
    expect(await withAiUsage(actor, "SCALE", async () => 78)).toBe(78);
    expect(mocks.create).toHaveBeenCalledOnce();
  });
  it("leaves a failed call counted with ok false", async () => {
    const error = new Error("provider failed");
    await expect(withAiUsage(actor, "SCALE", async () => { throw error; })).rejects.toBe(error);
    expect(mocks.create).toHaveBeenCalledOnce();
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it.each([
    { input: { note: "Toast" }, kind: "MEAL_TEXT" },
    { input: { imageBase64: "a".repeat(100), mediaType: "image/jpeg" as const }, kind: "MEAL_PHOTO" },
  ])("records $kind from the real meal service", async ({ input, kind }) => {
    vi.mocked(estimateMeal).mockResolvedValue({ isFood: false, title: "", estimateKcal: 0, items: [], questions: [] });
    await analyzeMeal(actor, input);
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ kind }) }));
  });
  it("records SCALE from the real weight service", async () => {
    vi.mocked(readScale).mockResolvedValue({ value: 78, unit: "kg", shownAs: "78 kg" });
    expect(await readWeight(actor, { imageBase64: "a".repeat(100), mediaType: "image/jpeg" })).toEqual({ kg: 78, shownAs: "78 kg" });
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ kind: "SCALE" }) }));
  });
});
