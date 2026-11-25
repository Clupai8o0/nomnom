import { createHmac, timingSafeEqual } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmEmailResponse, EmailCodeSent } from "@/lib/contract";

type CodeState = { hash: string; codeExpiresAt: string; attempts: number; sends: string[] };
type Row = { id: string; identifier: string; value: string; expiresAt: Date; createdAt: Date; updatedAt: Date };
const m = vi.hoisted(() => ({
  transaction: vi.fn(), commit: vi.fn(), lock: vi.fn(), user: vi.fn(), verify: vi.fn(),
  find: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn(), send: vi.fn(), random: vi.fn(),
  actor: vi.fn(), rows: [] as Row[], verified: false,
}));
vi.mock("node:crypto", async (original) => {
  const crypto = await original<typeof import("node:crypto")>();
  return { ...crypto, randomInt: m.random, timingSafeEqual: vi.fn(crypto.timingSafeEqual) };
});
vi.mock("./mail", async (original) => ({ ...await original<typeof import("./mail")>(), sendMail: m.send }));
vi.mock("@/lib/server/actor", () => ({ resolveActor: m.actor }));
vi.mock("@/lib/db", () => {
  const tx = {
    $queryRaw: m.lock, user: { findUnique: m.user, update: m.verify },
    verification: { findFirst: m.find, create: m.create, update: m.update, deleteMany: m.remove },
  };
  return { db: { $transaction: m.transaction.mockImplementation(async (fn: (client: typeof tx) => unknown) => {
    const rows = m.rows.map((row) => ({ ...row }));
    const verified = m.verified;
    try {
      const result = await fn(tx);
      m.commit();
      return result;
    } catch (error) {
      m.rows = rows;
      m.verified = verified;
      throw error;
    }
  }) } };
});
import { confirmEmailCode, sendEmailCode } from "./email-code";
import { POST as sendCodeRoute } from "@/app/api/v1/email/code/route";
import { POST as confirmCodeRoute } from "@/app/api/v1/email/confirm/route";
import { unauthorized } from "./errors";

const actor = { userId: "u1", timezone: "UTC", dayRolloverHour: 4 };
const now = new Date("2026-11-26T12:00:00Z");
const identifier = "nomnom-email-code:u1";
const secret = "test-email-code-secret";

function state(): CodeState
{
  return JSON.parse(m.rows.find((row) => row.identifier === identifier)!.value);
}

function seed(overrides: Partial<CodeState> = {}, expiresAt = new Date(now.getTime() + 86_400_000)): void
{
  m.rows.push({
    id: "code-1", identifier, createdAt: now, updatedAt: now, expiresAt,
    value: JSON.stringify({
      hash: createHmac("sha256", secret).update("u1:000123").digest("hex"),
      codeExpiresAt: new Date(now.getTime() + 600_000).toISOString(), attempts: 0,
      sends: [new Date(now.getTime() - 60_000).toISOString()], ...overrides,
    }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(now);
  vi.stubEnv("BETTER_AUTH_SECRET", secret);
  vi.stubEnv("BETTER_AUTH_URL", "https://nomnom.example/");
  vi.stubEnv("RESEND_API_KEY", "resend-key");
  vi.stubEnv("MAIL_FROM", "nomnom <hello@example.com>");
  m.rows = [];
  m.verified = false;
  m.actor.mockResolvedValue(actor);
  m.random.mockReset().mockReturnValue(123);
  m.send.mockReset().mockResolvedValue(undefined);
  m.lock.mockResolvedValue([{ id: "u1" }]);
  m.user.mockImplementation(async () => ({ id: "u1", email: "owner@example.com", emailVerified: m.verified }));
  m.verify.mockImplementation(async () => { m.verified = true; });
  m.find.mockImplementation(async ({ where }) => m.rows.find((row) => row.identifier === where.identifier) ?? null);
  m.create.mockImplementation(async ({ data }) => {
    const row = { id: "new-code", ...data };
    m.rows.push(row);
    return row;
  });
  m.update.mockImplementation(async ({ where, data }) => Object.assign(m.rows.find((row) => row.id === where.id)!, data));
  m.remove.mockImplementation(async ({ where }) => {
    m.rows = m.rows.filter((row) => row.identifier !== where.identifier);
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("sendEmailCode", () => {
  it("short-circuits verified accounts even when mail is off", async () => {
    m.verified = true;
    vi.stubEnv("MAIL_FROM", "");
    expect(EmailCodeSent.parse(await sendEmailCode(actor))).toEqual({ verified: true, sent: false, retryAfterSeconds: 0 });
    expect(m.find).not.toHaveBeenCalled();
    expect(m.create).not.toHaveBeenCalled();
    expect(m.send).not.toHaveBeenCalled();
  });

  it("refuses sends when mail is off", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    await expect(sendEmailCode(actor)).rejects.toMatchObject({ code: "FORBIDDEN", message: "Email codes are off on this server." });
    expect(m.create).not.toHaveBeenCalled();
    expect(m.send).not.toHaveBeenCalled();
  });

  it("returns a rounded-up cooldown without replacing or sending", async () => {
    seed({ sends: [new Date(now.getTime() - 30_500).toISOString()] });
    expect(await sendEmailCode(actor)).toEqual({ verified: false, sent: false, retryAfterSeconds: 30 });
    expect(m.remove).not.toHaveBeenCalled();
    expect(m.create).not.toHaveBeenCalled();
    expect(m.send).not.toHaveBeenCalled();
  });

  it("sends the padded code only after commit and stores only its HMAC", async () => {
    expect(EmailCodeSent.parse(await sendEmailCode(actor))).toEqual({ verified: false, sent: true, retryAfterSeconds: 60 });
    expect(m.random).toHaveBeenCalledExactlyOnceWith(0, 1_000_000);
    expect(m.rows).toHaveLength(1);
    expect(m.rows[0]).toMatchObject({ identifier, expiresAt: new Date(now.getTime() + 86_400_000), createdAt: now, updatedAt: now });
    expect(state()).toEqual({
      hash: createHmac("sha256", secret).update("u1:000123").digest("hex"),
      codeExpiresAt: new Date(now.getTime() + 600_000).toISOString(), attempts: 0, sends: [now.toISOString()],
    });
    expect(m.rows[0].value).not.toContain("000123");
    expect(m.send).toHaveBeenCalledExactlyOnceWith({
      to: "owner@example.com", subject: "Your nomnom code: 000123", text: expect.stringContaining("https://nomnom.example/forgot-password"),
    });
    expect(m.create.mock.invocationCallOrder[0]).toBeLessThan(m.commit.mock.invocationCallOrder[0]);
    expect(m.commit.mock.invocationCallOrder[0]).toBeLessThan(m.send.mock.invocationCallOrder[0]);
  });

  it("allows the fifth send, then refuses a sixth within 24 hours", async () => {
    seed({ sends: [1, 2, 3, 4].map((hours) => new Date(now.getTime() - hours * 3_600_000).toISOString()) });
    expect(await sendEmailCode(actor)).toMatchObject({ sent: true });
    vi.setSystemTime(new Date(now.getTime() + 60_000));
    await expect(sendEmailCode(actor)).rejects.toMatchObject({ code: "RATE_LIMITED", message: "Too many codes today. Try again tomorrow." });
    expect(m.send).toHaveBeenCalledOnce();
  });

  it("ages sends out at 24 hours regardless of timezone", async () => {
    seed({ sends: [24, 4, 3, 2, 1].map((hours) => new Date(now.getTime() - hours * 3_600_000).toISOString()) });
    expect(await sendEmailCode({ ...actor, timezone: "Pacific/Kiritimati" })).toMatchObject({ sent: true });
    expect(state().sends).toHaveLength(5);
    expect(state().sends).not.toContain(new Date(now.getTime() - 86_400_000).toISOString());
  });

  it("replaces the old code at 60 seconds and resets guesses while retaining sends", async () => {
    seed({ attempts: 4 });
    m.random.mockReturnValue(456789);
    expect(await sendEmailCode(actor)).toMatchObject({ sent: true });
    expect(m.rows).toHaveLength(1);
    expect(state().attempts).toBe(0);
    expect(state().sends).toHaveLength(2);
    await expect(confirmEmailCode(actor, { code: "000123" })).rejects.toMatchObject({ message: "That code isn't right. 4 tries left." });
    expect(await confirmEmailCode(actor, { code: "456789" })).toEqual({ verified: true });
  });

  it("replaces an expired storage row without retaining old sends", async () => {
    seed({ sends: Array(5).fill(new Date(now.getTime() - 86_400_000).toISOString()) }, now);
    expect(await sendEmailCode(actor)).toMatchObject({ sent: true });
    expect(m.rows).toHaveLength(1);
    expect(state().sends).toEqual([now.toISOString()]);
  });

  it("reports mail failure while retaining the committed code and cooldown", async () => {
    m.send.mockRejectedValueOnce(new Error("private mail error"));
    await expect(sendEmailCode(actor)).rejects.toMatchObject({ code: "AI_UNAVAILABLE", message: "Couldn't send the email. Try again in a minute." });
    expect(state().sends).toEqual([now.toISOString()]);
    expect(await sendEmailCode(actor)).toEqual({ verified: false, sent: false, retryAfterSeconds: 60 });
    expect(m.send).toHaveBeenCalledOnce();
  });

  it("does not send when the transaction fails to commit", async () => {
    m.commit.mockImplementationOnce(() => { throw new Error("commit failed"); });
    await expect(sendEmailCode(actor)).rejects.toThrow("commit failed");
    expect(m.rows).toHaveLength(0);
    expect(m.send).not.toHaveBeenCalled();
  });
});

describe("confirmEmailCode", () => {
  it("short-circuits verified accounts", async () => {
    m.verified = true;
    expect(ConfirmEmailResponse.parse(await confirmEmailCode(actor, { code: "000123" }))).toEqual({ verified: true });
    expect(m.find).not.toHaveBeenCalled();
    expect(m.verify).not.toHaveBeenCalled();
  });

  it.each(["missing", "expired code", "expired row", "used up"])("rejects a %s code", async (kind) => {
    if (kind !== "missing") {
      seed({ codeExpiresAt: kind === "expired code" ? now.toISOString() : new Date(now.getTime() + 600_000).toISOString(), attempts: kind === "used up" ? 5 : 0 }, kind === "expired row" ? now : undefined);
    }
    await expect(confirmEmailCode(actor, { code: "000123" })).rejects.toMatchObject({ code: "INVALID_INPUT", message: "That code has expired. Send a new one." });
    expect(m.verify).not.toHaveBeenCalled();
  });

  it("commits wrong guesses, burns the fifth and keeps the send history", async () => {
    seed();
    for (let attempt = 1; attempt <= 5; attempt++) {
      await expect(confirmEmailCode(actor, { code: "999999" })).rejects.toMatchObject({
        code: attempt === 5 ? "RATE_LIMITED" : "INVALID_INPUT",
        message: attempt === 5 ? "Too many tries. Send a new code." : `That code isn't right. ${5 - attempt} tries left.`,
      });
      expect(state().attempts).toBe(attempt);
      expect(m.commit).toHaveBeenCalledTimes(attempt);
    }
    expect(state().sends).toHaveLength(1);
    await expect(confirmEmailCode(actor, { code: "000123" })).rejects.toMatchObject({ message: "That code has expired. Send a new one." });
    expect(m.verify).not.toHaveBeenCalled();
  });

  it("does not reset the daily cap when a code is burned", async () => {
    seed({ attempts: 4, sends: [5, 4, 3, 2, 1].map((hours) => new Date(now.getTime() - hours * 3_600_000).toISOString()) });
    await expect(confirmEmailCode(actor, { code: "999999" })).rejects.toMatchObject({ code: "RATE_LIMITED" });
    await expect(sendEmailCode(actor)).rejects.toMatchObject({ message: "Too many codes today. Try again tomorrow." });
  });

  it("verifies the account with a constant-time comparison and deletes the code", async () => {
    seed({ attempts: 4 });
    expect(await confirmEmailCode(actor, { code: "000123" })).toEqual({ verified: true });
    expect(timingSafeEqual).toHaveBeenCalledExactlyOnceWith(expect.any(Buffer), expect.any(Buffer));
    expect(m.verify).toHaveBeenCalledExactlyOnceWith({ where: { id: "u1" }, data: { emailVerified: true } });
    expect(m.verified).toBe(true);
    expect(m.rows).toHaveLength(0);
    expect(m.remove).toHaveBeenCalledExactlyOnceWith({ where: { identifier } });
    expect(m.send).not.toHaveBeenCalled();
  });

  it("can confirm a delivered code after mail is turned off", async () => {
    seed();
    vi.stubEnv("MAIL_FROM", "");
    expect(await confirmEmailCode(actor, { code: "000123" })).toEqual({ verified: true });
  });

  it("rolls back verification if deleting the code fails", async () => {
    seed();
    m.remove.mockRejectedValueOnce(new Error("delete failed"));
    await expect(confirmEmailCode(actor, { code: "000123" })).rejects.toThrow("delete failed");
    expect(m.verified).toBe(false);
    expect(m.rows).toHaveLength(1);
  });
});

describe("email code routes", () => {
  const context = { params: Promise.resolve({}) };

  it("accepts a send request without a JSON body", async () => {
    const response = await sendCodeRoute(new Request("https://nomnom.example/api/v1/email/code", { method: "POST" }), context);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ verified: false, sent: true, retryAfterSeconds: 60 });
  });

  it.each([sendCodeRoute, confirmCodeRoute])("requires a signed-in account", async (route) => {
    m.actor.mockRejectedValueOnce(unauthorized());
    const response = await route(new Request("https://nomnom.example/api/v1/email", { method: "POST" }), context);
    expect(response.status).toBe(401);
    expect(m.transaction).not.toHaveBeenCalled();
  });

  it("rejects a malformed code before opening a transaction", async () => {
    const response = await confirmCodeRoute(new Request("https://nomnom.example/api/v1/email/confirm", {
      method: "POST", body: JSON.stringify({ code: "12345" }),
    }), context);
    expect(response.status).toBe(400);
    expect(m.transaction).not.toHaveBeenCalled();
  });

  it("confirms a valid code from the signed-in account", async () => {
    seed();
    const response = await confirmCodeRoute(new Request("https://nomnom.example/api/v1/email/confirm", {
      method: "POST", body: JSON.stringify({ code: "000123" }),
    }), context);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ verified: true });
    expect(m.verified).toBe(true);
  });

  it("translates mail delivery failure to HTTP 503 with the specified message", async () => {
    m.send.mockRejectedValueOnce(new Error("private mail error"));
    const response = await sendCodeRoute(new Request("https://nomnom.example/api/v1/email/code", { method: "POST" }), context);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: { code: "AI_UNAVAILABLE", message: "Couldn't send the email. Try again in a minute." } });
  });
});

describe("email code account lock", () => {
  it.each(["send", "confirm"])("locks the signed-in user before any %s read or write", async (action) => {
    seed();
    if (action === "send") {
      await sendEmailCode(actor);
    } else {
      await confirmEmailCode(actor, { code: "000123" });
    }
    expect(m.transaction).toHaveBeenCalledOnce();
    expect(m.lock).toHaveBeenCalledOnce();
    const [sql, userId] = m.lock.mock.calls[0];
    expect(sql.join("?")).toMatch(/SELECT .* FROM "user" WHERE "id" = \? FOR UPDATE/);
    expect(userId).toBe("u1");
    expect(m.lock.mock.invocationCallOrder[0]).toBeLessThan(m.user.mock.invocationCallOrder[0]);
    expect(m.user.mock.invocationCallOrder[0]).toBeLessThan(m.find.mock.invocationCallOrder[0]);
    expect(m.user).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "u1" } }));
    expect(m.find).toHaveBeenCalledWith(expect.objectContaining({ where: { identifier } }));
  });

  it.each(["send", "confirm"])("rejects a deleted account during %s", async (action) => {
    m.user.mockResolvedValueOnce(null);
    const call = action === "send" ? sendEmailCode(actor) : confirmEmailCode(actor, { code: "000123" });
    await expect(call).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(m.find).not.toHaveBeenCalled();
    expect(m.send).not.toHaveBeenCalled();
  });
});
