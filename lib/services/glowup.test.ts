import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  transaction, glowupLink, glowupOutbox, meal, weightLog, queryRaw,
} = vi.hoisted(() => ({
  transaction: vi.fn(),
  queryRaw: vi.fn().mockResolvedValue([]),
  glowupLink: {
    findUnique: vi.fn(), upsert: vi.fn(), update: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn(),
  },
  glowupOutbox: {
    create: vi.fn(), createMany: vi.fn(), count: vi.fn(), findMany: vi.fn(), update: vi.fn(), updateMany: vi.fn(),
    deleteMany: vi.fn(),
  },
  meal: { findMany: vi.fn() },
  weightLog: { findMany: vi.fn() },
}));

vi.mock("@/lib/db", () => ({
  db: {
    $transaction: transaction,
    glowupLink,
    glowupOutbox,
    meal,
    weightLog,
  },
}));

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

import {
  connectGlowup, decryptToken, disconnectGlowup, encryptToken, enqueueMealDelete, enqueueMealUpsert,
  flushGlowup, FLUSH_BUDGET_MS, resetGlowupClockForTests, setGlowupClockForTests,
} from "./glowup";

const actor = { userId: "user-a", timezone: "Australia/Melbourne", dayRolloverHour: 4 };
const tokenKey = Buffer.alloc(32, 7).toString("base64");

function txClient()
{
  return { glowupLink, glowupOutbox, meal, weightLog, $queryRaw: queryRaw };
}

const linkRow = (generation: number, brokenAt: Date | null = null) => ({
  userId: actor.userId,
  tokenCiphertext: encryptToken("glu_secret_token_abc"),
  brokenAt,
  memberLabel: "Alex",
  generation,
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("GLOWUP_TOKEN_KEY", tokenKey);
  vi.stubEnv("GLOWUP_URL", "https://glowup.example");
  transaction.mockImplementation(async (fn: (tx: ReturnType<typeof txClient>) => unknown) => fn(txClient()));
  glowupLink.upsert.mockResolvedValue({});
  glowupOutbox.count.mockResolvedValue(0);
  glowupLink.findUnique.mockResolvedValue(linkRow(1));
  meal.findMany.mockResolvedValue([]);
  weightLog.findMany.mockResolvedValue([]);
  glowupOutbox.findMany.mockResolvedValue([]);
});

afterEach(() => {
  vi.unstubAllEnvs();
  resetGlowupClockForTests();
});

describe("token encryption", () => {
  it("stores ciphertext, not the plain token", () => {
    const plain = "glu_plain_token_value";
    const stored = encryptToken(plain);
    expect(stored).not.toContain(plain);
    expect(decryptToken(stored)).toBe(plain);
  });
});

describe("enqueue helpers", () => {
  it("queues a meal upsert with wire fields", async () => {
    glowupLink.findUnique.mockResolvedValue(linkRow(1));
    const mealRow = {
      id: "meal-1",
      userId: actor.userId,
      title: "Salad",
      kcal: 450,
      occurredAt: new Date("2026-01-15T08:00:00.000Z"),
    };
    await enqueueMealUpsert(txClient() as never, actor.userId, mealRow as never);
    expect(glowupOutbox.create).toHaveBeenCalledOnce();
    const data = glowupOutbox.create.mock.calls[0][0].data;
    expect(data.generation).toBe(1);
    const payload = data.event;
    expect(payload).toMatchObject({
      type: "meal.upsert",
      external_id: "meal-1",
      data: { description: "Salad", kcal: 450 },
    });
    expect(payload.updated_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("queues a meal delete tombstone", async () => {
    glowupLink.findUnique.mockResolvedValue(linkRow(2));
    await enqueueMealDelete(txClient() as never, actor.userId, "meal-9");
    expect(glowupOutbox.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        generation: 2,
        event: expect.objectContaining({ type: "meal.delete", external_id: "meal-9" }),
      }),
    }));
  });

  it("enqueues while the link is broken", async () => {
    glowupLink.findUnique.mockResolvedValue(linkRow(1, new Date()));
    await enqueueMealDelete(txClient() as never, actor.userId, "meal-broken");
    expect(glowupOutbox.create).toHaveBeenCalledOnce();
  });

  it("no-ops without an encryption key", async () => {
    vi.stubEnv("GLOWUP_TOKEN_KEY", "");
    glowupLink.findUnique.mockResolvedValue({ userId: actor.userId, generation: 1, brokenAt: null });
    await enqueueMealDelete(txClient() as never, actor.userId, "meal-9");
    expect(glowupOutbox.create).not.toHaveBeenCalled();
  });
});

describe("connect snapshot", () => {
  it("enqueues only the last 30 days of meals and weights", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ token: "glu_backfill", member_label: "Sam" }), { status: 201 }));
    meal.findMany.mockImplementation((args: { where: { deletedAt: unknown } }) => {
      if (args.where.deletedAt === null) {
        return Promise.resolve([{
          id: "m1", title: "Rice", kcal: 500, occurredAt: new Date("2026-01-01T12:00:00.000Z"), userId: actor.userId,
        }]);
      }
      return Promise.resolve([]);
    });
    weightLog.findMany.mockResolvedValue([]);
    glowupLink.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValue(null);
    await connectGlowup(actor, { code: "ABCD-EFGH" });
    const generation = glowupLink.upsert.mock.calls[0][0].create.generation as number;
    expect(Number.isInteger(generation) && generation > 0).toBe(true);
    expect(glowupOutbox.deleteMany).toHaveBeenCalledWith({ where: { userId: actor.userId, sentAt: null } });
    expect(queryRaw).toHaveBeenCalled();
    const liveMealQuery = meal.findMany.mock.calls.find((c) => c[0].where.deletedAt === null);
    const since = liveMealQuery?.[0].where.OR[0].occurredAt.gte as Date;
    expect(liveMealQuery?.[0].where.OR[1]).toEqual({ updatedAt: { gte: since } });
    const ageDays = (Date.now() - since.getTime()) / 86_400_000;
    expect(ageDays).toBeGreaterThan(29.5);
    expect(ageDays).toBeLessThan(30.5);
    expect(glowupOutbox.createMany).toHaveBeenCalledOnce();
    const queued = glowupOutbox.createMany.mock.calls[0][0].data;
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({ generation, event: { type: "meal.upsert", external_id: "m1", data: { kcal: 500 } } });
    const ingestCalls = fetchMock.mock.calls.filter((c) => String(c[0]).includes("/ingest"));
    expect(ingestCalls).toHaveLength(0);
  });

  it("queues tombstones for recently deleted logs on reconnect", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ token: "glu_relink", member_label: null }), { status: 201 }));
    meal.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: "m-del", occurredAt: new Date("2026-01-10T12:00:00.000Z") }]);
    weightLog.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: "w-del", measuredAt: new Date("2026-01-11T08:00:00.000Z") }]);
    glowupLink.findUnique
      .mockResolvedValueOnce(linkRow(3))
      .mockResolvedValue(linkRow(4));
    await connectGlowup(actor, { code: "WXYZ-1234" });
    const generation = glowupLink.upsert.mock.calls[0][0].update.generation as number;
    expect(generation).not.toBe(3);
    expect(glowupOutbox.deleteMany).toHaveBeenCalled();
    const queued = glowupOutbox.createMany.mock.calls[0][0].data as { generation: number; event: { type: string; external_id: string } }[];
    expect(queued.every((r) => r.generation === generation)).toBe(true);
    expect(queued).toEqual(expect.arrayContaining([
      expect.objectContaining({ event: expect.objectContaining({ type: "meal.delete", external_id: "m-del" }) }),
      expect.objectContaining({ event: expect.objectContaining({ type: "weight.delete", external_id: "w-del" }) }),
    ]));
  });
});

describe("reconnect with unsent rows", () => {
  it("rebuilds dropped rows from current state, whatever their age", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ token: "glu_back", member_label: null }), { status: 201 }));
    glowupOutbox.findMany.mockResolvedValueOnce([
      { event: { type: "meal.upsert", external_id: "old-m", updated_at: "2025-01-01T00:00:00.000Z" } },
      { event: { type: "weight.upsert", external_id: "gone-w", updated_at: "2025-01-01T00:00:00.000Z" } },
    ]);
    meal.findMany.mockImplementation((args: { where: { deletedAt: unknown } }) => Promise.resolve(
      args.where.deletedAt === null ? [] : [{ id: "old-m", occurredAt: new Date("2025-01-01T12:00:00.000Z") }],
    ));
    weightLog.findMany.mockResolvedValue([]);
    glowupLink.findUnique.mockResolvedValue(null);
    await connectGlowup(actor, { code: "ABCD-EFGH" });
    expect(glowupOutbox.deleteMany).toHaveBeenCalledWith({ where: { userId: actor.userId, sentAt: null } });
    const mealQuery = meal.findMany.mock.calls[0][0];
    expect(mealQuery.where.OR).toContainEqual({ id: { in: ["old-m"] } });
    const queued = glowupOutbox.createMany.mock.calls[0][0].data as { event: { type: string; external_id: string } }[];
    expect(queued.map((r) => r.event)).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: "meal.delete", external_id: "old-m" }),
      expect.objectContaining({ type: "weight.delete", external_id: "gone-w" }),
    ]));
    expect(queued.some((r) => r.event.type === "meal.upsert")).toBe(false);
  });
});

describe("disconnect", () => {
  it("removes the link but keeps unsent rows for the next connect", async () => {
    await disconnectGlowup(actor);
    expect(glowupLink.deleteMany).toHaveBeenCalledWith({ where: { userId: actor.userId } });
    expect(glowupOutbox.deleteMany).not.toHaveBeenCalled();
  });

  it("never reuses a generation after disconnect and reconnect", async () => {
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ token: "glu_again", member_label: null }), { status: 201 }));
    meal.findMany.mockResolvedValue([]);
    weightLog.findMany.mockResolvedValue([]);
    glowupLink.findUnique.mockResolvedValue(null);
    const seen = new Set<number>();
    for (let i = 0; i < 5; i++) {
      await connectGlowup(actor, { code: "ABCD-EFGH" });
      seen.add(glowupLink.upsert.mock.calls[i][0].create.generation as number);
    }
    expect(seen.size).toBe(5);
    expect(seen.has(1)).toBe(false);
  });
});

describe("flushGlowup", () => {
  const row = {
    id: "out-1",
    generation: 1,
    event: { type: "meal.delete", external_id: "x", updated_at: "2026-01-01T00:00:00.000Z" },
  };

  it("marks the batch sent on 200", async () => {
    glowupOutbox.findMany.mockResolvedValueOnce([row]).mockResolvedValueOnce([]);
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ applied: 1, skipped: 0 }), { status: 200 }));
    await flushGlowup(actor.userId);
    expect(glowupOutbox.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ generation: 1 }),
    }));
    expect(glowupOutbox.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ sentAt: expect.any(Date) }),
    }));
  });

  it("breaks only the flushed generation on 401", async () => {
    glowupOutbox.findMany.mockResolvedValue([row]);
    fetchMock.mockResolvedValue(new Response("unauthorized", { status: 401 }));
    await flushGlowup(actor.userId);
    expect(glowupLink.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: actor.userId, generation: 1 },
      data: { brokenAt: expect.any(Date) },
    }));
    expect(glowupLink.update).not.toHaveBeenCalled();
    expect(glowupOutbox.updateMany).not.toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ sentAt: expect.any(Date) }),
    }));
  });

  it("an old-generation flush cannot send new rows or break a newer link", async () => {
    const staleBatch = [row];
    glowupOutbox.findMany.mockResolvedValue(staleBatch);
    glowupLink.findUnique
      .mockResolvedValueOnce(linkRow(1))
      .mockResolvedValueOnce(linkRow(2));
    fetchMock.mockResolvedValue(new Response("unauthorized", { status: 401 }));
    await flushGlowup(actor.userId);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(glowupLink.updateMany).not.toHaveBeenCalled();
    expect(glowupOutbox.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ generation: 1 }),
    }));
  });

  it("increments attempts on 500 and keeps rows", async () => {
    glowupOutbox.findMany.mockResolvedValue([row]);
    fetchMock.mockResolvedValue(new Response("glu_secret_token_abc server blew up", { status: 500 }));
    await flushGlowup(actor.userId);
    expect(glowupOutbox.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ attempts: { increment: 1 }, lastError: expect.stringContaining("[token]") }),
    }));
    expect(glowupOutbox.updateMany.mock.calls[0][0].data.lastError).not.toContain("glu_");
  });

  it("drops only the event Glow Up rejects with 400 and sends the rest", async () => {
    const good = {
      id: "out-2",
      generation: 1,
      event: { type: "meal.delete", external_id: "y", updated_at: "2026-01-01T00:00:01.000Z" },
    };
    glowupOutbox.findMany.mockResolvedValueOnce([row, good]).mockResolvedValueOnce([good]).mockResolvedValueOnce([]);
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "bad event", index: 0 }), { status: 400 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ applied: 1, skipped: 0 }), { status: 200 }));
    await flushGlowup(actor.userId);
    expect(glowupOutbox.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: { in: ["out-1"] }, userId: actor.userId, generation: 1, sentAt: null },
      data: expect.objectContaining({ sentAt: expect.any(Date), lastError: expect.stringContaining("rejected") }),
    }));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(glowupOutbox.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: { in: ["out-2"] }, userId: actor.userId, generation: 1, sentAt: null },
    }));
  });

  it("marks sent only rows still on the flushed generation", async () => {
    glowupOutbox.findMany.mockResolvedValueOnce([row]).mockResolvedValueOnce([]);
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ applied: 1, skipped: 0 }), { status: 200 }));
    await flushGlowup(actor.userId);
    const ack = glowupOutbox.updateMany.mock.calls.find((c) => c[0].data.sentAt);
    expect(ack?.[0].where).toEqual({ id: { in: ["out-1"] }, userId: actor.userId, generation: 1, sentAt: null });
  });

  it("keeps the batch when a 400 names no event", async () => {
    glowupOutbox.findMany.mockResolvedValue([row]);
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: "too big" }), { status: 400 }));
    await flushGlowup(actor.userId);
    expect(glowupOutbox.update).not.toHaveBeenCalled();
    expect(glowupOutbox.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ attempts: { increment: 1 } }),
    }));
  });

  it("never throws when Glow Up is down", async () => {
    glowupOutbox.findMany.mockResolvedValue([row]);
    fetchMock.mockRejectedValue(new Error("network down glu_should_hide"));
    await expect(flushGlowup(actor.userId)).resolves.toBeUndefined();
    expect(glowupOutbox.updateMany).toHaveBeenCalled();
  });

  it("sends user A's batch with user A's token only", async () => {
    glowupLink.findUnique
      .mockResolvedValueOnce({
        userId: "user-a",
        tokenCiphertext: encryptToken("glu_user_a_token"),
        brokenAt: null,
        generation: 1,
      })
      .mockResolvedValueOnce({
        userId: "user-a",
        tokenCiphertext: encryptToken("glu_user_a_token"),
        brokenAt: null,
        generation: 1,
      })
      .mockResolvedValueOnce(null);
    glowupOutbox.findMany.mockResolvedValueOnce([{ ...row, id: "out-a" }]).mockResolvedValueOnce([]);
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ applied: 1, skipped: 0 }), { status: 200 }));
    await flushGlowup("user-a");
    const headers = fetchMock.mock.calls[0][1].headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer glu_user_a_token");
    await flushGlowup("user-b");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("stops looping after the total flush budget", async () => {
    let now = 1_000_000;
    setGlowupClockForTests(() => now);
    const batch = { ...row, id: "batch-loop" };
    glowupOutbox.findMany.mockResolvedValue([batch]);
    fetchMock.mockImplementation(async () => {
      now += FLUSH_BUDGET_MS;
      return new Response(JSON.stringify({ applied: 1, skipped: 0 }), { status: 200 });
    });
    await flushGlowup(actor.userId);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});