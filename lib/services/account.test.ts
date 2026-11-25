import { beforeEach, describe, expect, it, vi } from "vitest";

const { remove, events, lock, transaction } = vi.hoisted(() => ({ remove: vi.fn(), events: vi.fn(), lock: vi.fn(), transaction: vi.fn() }));
vi.mock("@/lib/db", () => {
  const tx = { user: { deleteMany: remove }, billingEvent: { deleteMany: events }, $queryRaw: lock, $executeRaw: vi.fn() };
  return { db: { $transaction: transaction.mockImplementation((fn: (client: typeof tx) => unknown) => fn(tx)) } };
});
import { deleteAccount } from "./account";
const actor = { userId: "u1", timezone: "UTC", dayRolloverHour: 4 };
beforeEach(() => {
  vi.clearAllMocks();
  lock.mockResolvedValue([{ id: "u1" }]);
});
describe("deleteAccount", () => {
  it("requires exact DELETE confirmation before touching data", async () => {
    await expect(deleteAccount(actor, { confirm: "delete" } as never)).rejects.toThrow();
    expect(remove).not.toHaveBeenCalled();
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
});
