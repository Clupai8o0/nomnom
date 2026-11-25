import { beforeEach, describe, expect, it, vi } from "vitest";

const { remove, events, lock, transaction, revoke, appleTokens } = vi.hoisted(() => ({ remove: vi.fn(), events: vi.fn(), lock: vi.fn(), transaction: vi.fn(), revoke: vi.fn(), appleTokens: vi.fn() }));
vi.mock("./apple", () => ({ revokeAppleTokens: revoke, appleRefreshTokens: appleTokens }));
vi.mock("@/lib/db", () => {
  const tx = { user: { deleteMany: remove }, billingEvent: { deleteMany: events }, $queryRaw: lock, $executeRaw: vi.fn() };
  return { db: { $transaction: transaction.mockImplementation((fn: (client: typeof tx) => unknown) => fn(tx)) } };
});
import { deleteAccount } from "./account";
const actor = { userId: "u1", timezone: "UTC", dayRolloverHour: 4 };
beforeEach(() => {
  vi.clearAllMocks();
  revoke.mockReset().mockResolvedValue(undefined);
  appleTokens.mockReset().mockResolvedValue([]);
  lock.mockResolvedValue([{ id: "u1" }]);
});
describe("deleteAccount", () => {
  it("requires exact DELETE confirmation before touching data", async () => {
    await expect(deleteAccount(actor, { confirm: "delete" } as never)).rejects.toThrow();
    expect(remove).not.toHaveBeenCalled();
    expect(revoke).not.toHaveBeenCalled();
  });
  it("hard deletes the signed-in user and their billing audit rows", async () => {
    expect(await deleteAccount(actor, { confirm: "DELETE" })).toEqual({ ok: true });
    expect(remove).toHaveBeenCalledWith({ where: { id: "u1" } });
    expect(events).toHaveBeenCalledWith({ where: { userId: "u1" } });
    expect(lock).toHaveBeenCalledOnce();
    expect(lock.mock.invocationCallOrder[0]).toBeLessThan(events.mock.invocationCallOrder[0]);
    expect(transaction).toHaveBeenCalledWith(expect.any(Function), { timeout: 30_000 });
  });
  it("treats an account already deleted by another request as done", async () => {
    lock.mockResolvedValue([]);
    expect(await deleteAccount(actor, { confirm: "DELETE" })).toEqual({ ok: true });
    expect(remove).not.toHaveBeenCalled();
    expect(events).not.toHaveBeenCalled();
  });
  it("reads Apple tokens under the user lock and revokes them after the delete commits", async () => {
    appleTokens.mockResolvedValue(["refresh-1"]);
    await deleteAccount(actor, { confirm: "DELETE" });
    expect(appleTokens).toHaveBeenCalledExactlyOnceWith(expect.anything(), "u1");
    expect(lock.mock.invocationCallOrder[0]).toBeLessThan(appleTokens.mock.invocationCallOrder[0]);
    expect(appleTokens.mock.invocationCallOrder[0]).toBeLessThan(remove.mock.invocationCallOrder[0]);
    expect(revoke).toHaveBeenCalledExactlyOnceWith(["refresh-1"]);
    expect(remove.mock.invocationCallOrder[0]).toBeLessThan(revoke.mock.invocationCallOrder[0]);
  });
  it("still deletes when revocation unexpectedly rejects", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    revoke.mockRejectedValueOnce(new Error("private-token"));
    await expect(deleteAccount(actor, { confirm: "DELETE" })).resolves.toEqual({ ok: true });
    expect(remove).toHaveBeenCalledOnce();
    expect(log).toHaveBeenCalledExactlyOnceWith("Apple token revocation failed.");
    log.mockRestore();
  });
});
