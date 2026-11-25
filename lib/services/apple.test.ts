import { generateKeyPairSync, verify } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ accounts: vi.fn(), save: vi.fn(), fetch: vi.fn(), userLock: vi.fn() }));
vi.mock("@/lib/db", () => {
  const tx = { $queryRaw: m.userLock, account: { update: m.save } };
  return { db: { account: { findMany: m.accounts }, $transaction: (fn: (client: typeof tx) => unknown) => fn(tx) } };
});
import { APPLE_BUNDLE_ID, appleRefreshTokens, appleRevokeEnabled, revokeAppleTokens, storeAppleToken } from "./apple";
import { AppleTokenRequest } from "@/lib/contract";

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const actor = { userId: "u1", timezone: "UTC", dayRolloverHour: 4 };

function token(sub: string): string
{
  return `header.${Buffer.from(JSON.stringify({ sub })).toString("base64url")}.signature`;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", m.fetch);
  vi.stubEnv("APPLE_TEAM_ID", "team");
  vi.stubEnv("APPLE_KEY_ID", "key-id");
  vi.stubEnv("APPLE_PRIVATE_KEY", pem.replace(/\n/g, "\\n"));
  m.accounts.mockReset().mockResolvedValue([{ id: "a1", accountId: "apple-owner", refreshToken: "refresh-secret" }]);
  m.userLock.mockReset().mockResolvedValue([{ id: "u1" }]);
  m.fetch.mockResolvedValue(Response.json({ refresh_token: "refresh-secret", id_token: token("apple-owner") }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("Apple token storage", () => {
  it.each(["APPLE_TEAM_ID", "APPLE_KEY_ID", "APPLE_PRIVATE_KEY"])("does nothing with blank %s", async (key) => {
    vi.stubEnv(key, "  ");
    expect(appleRevokeEnabled()).toBe(false);
    expect(await storeAppleToken(actor, { authorizationCode: "code" })).toEqual({ ok: true, stored: false });
    expect(m.accounts).not.toHaveBeenCalled();
    expect(m.fetch).not.toHaveBeenCalled();
  });

  it("does nothing for an account without Apple sign-in", async () => {
    m.accounts.mockResolvedValue([]);
    expect(await storeAppleToken(actor, { authorizationCode: "code" })).toEqual({ ok: true, stored: false });
    expect(m.accounts).toHaveBeenCalledWith({ where: { userId: "u1", providerId: "apple" }, select: { id: true, accountId: true } });
    expect(m.fetch).not.toHaveBeenCalled();
  });

  it("exchanges the code with a valid ES256 client secret and stores the refresh token", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const now = Math.floor(Date.now() / 1000);
    expect(appleRevokeEnabled()).toBe(true);
    expect(await storeAppleToken(actor, { authorizationCode: "one-time-code" })).toEqual({ ok: true, stored: true });
    const [url, request] = m.fetch.mock.calls[0];
    expect(url).toBe("https://appleid.apple.com/auth/token");
    expect(request).toMatchObject({ method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, signal: expect.any(AbortSignal) });
    const form = new URLSearchParams(request.body);
    expect(Object.fromEntries(form)).toMatchObject({ client_id: APPLE_BUNDLE_ID, code: "one-time-code", grant_type: "authorization_code" });
    const jwt = form.get("client_secret")!;
    const [header, claims, signature] = jwt.split(".");
    expect(JSON.parse(Buffer.from(header, "base64url").toString())).toEqual({ alg: "ES256", kid: "key-id" });
    const payload = JSON.parse(Buffer.from(claims, "base64url").toString());
    expect(payload).toEqual({ iss: "team", iat: expect.any(Number), exp: payload.iat + 300, aud: "https://appleid.apple.com", sub: APPLE_BUNDLE_ID });
    expect(payload.iat).toBeGreaterThanOrEqual(now);
    expect(payload.iat).toBeLessThanOrEqual(Math.floor(Date.now() / 1000));
    expect(verify("sha256", Buffer.from(`${header}.${claims}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url"))).toBe(true);
    expect(timeout).toHaveBeenCalledWith(10_000);
    expect(m.save).toHaveBeenCalledExactlyOnceWith({ where: { id: "a1" }, data: { refreshToken: "refresh-secret" } });
    expect(m.userLock.mock.invocationCallOrder[0]).toBeLessThan(m.save.mock.invocationCallOrder[0]);
  });

  it("revokes the fresh token when the account was deleted during the exchange", async () => {
    m.userLock.mockResolvedValue([]);
    m.fetch.mockResolvedValueOnce(Response.json({ refresh_token: "fresh-secret", id_token: token("apple-owner") })).mockResolvedValueOnce(new Response(null, { status: 200 }));
    expect(await storeAppleToken(actor, { authorizationCode: "code" })).toEqual({ ok: true, stored: false });
    expect(m.save).not.toHaveBeenCalled();
    const [url, request] = m.fetch.mock.calls[1];
    expect(url).toBe("https://appleid.apple.com/auth/revoke");
    expect(new URLSearchParams(request.body).get("token")).toBe("fresh-secret");
  });

  it("rejects another Apple's subject without saving a token", async () => {
    m.fetch.mockResolvedValue(Response.json({ refresh_token: "other-refresh", id_token: token("someone-else") }));
    await expect(storeAppleToken(actor, { authorizationCode: "code" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(m.save).not.toHaveBeenCalled();
  });

  it("stores the token on the matching identity when multiple Apple accounts are linked", async () => {
    m.accounts.mockResolvedValueOnce([{ id: "a1", accountId: "another-owner" }, { id: "a2", accountId: "apple-owner" }]);
    await storeAppleToken(actor, { authorizationCode: "code" });
    expect(m.save).toHaveBeenCalledExactlyOnceWith({ where: { id: "a2" }, data: { refreshToken: "refresh-secret" } });
  });

  it.each([
    () => new Response("private Apple error", { status: 400 }),
    () => Response.json({ error: "invalid_grant" }),
    () => Response.json({ id_token: token("apple-owner") }),
    () => Response.json({ refresh_token: "refresh-secret", id_token: "bad-token" }),
    () => new Response("bad-json"),
  ])("rejects Apple errors or incomplete responses safely", async (response) => {
    m.fetch.mockResolvedValue(response());
    await expect(storeAppleToken(actor, { authorizationCode: "code" })).rejects.toMatchObject({ code: "INVALID_INPUT" });
    expect(m.save).not.toHaveBeenCalled();
  });

  it("maps a network failure to a safe service error", async () => {
    m.fetch.mockRejectedValue(new Error("private token or URL"));
    await expect(storeAppleToken(actor, { authorizationCode: "code" })).rejects.toMatchObject({ code: "INVALID_INPUT" });
    expect(m.save).not.toHaveBeenCalled();
  });

  it("keeps token-bearing database errors out of API logging", async () => {
    m.save.mockRejectedValueOnce(new Error("refresh-secret"));
    await expect(storeAppleToken(actor, { authorizationCode: "code" })).rejects.toMatchObject({ message: "Apple sign-in could not be saved." });
  });

  it("validates and trims authorization codes", () => {
    expect(AppleTokenRequest.parse({ authorizationCode: " code " })).toEqual({ authorizationCode: "code" });
    for (const authorizationCode of [" ", "x".repeat(4097)]) {
      expect(AppleTokenRequest.safeParse({ authorizationCode }).success).toBe(false);
    }
  });
});

describe("Apple revocation", () => {
  it("skips revocation while disabled", async () => {
    vi.stubEnv("APPLE_KEY_ID", "");
    await revokeAppleTokens(["first"]);
    expect(m.fetch).not.toHaveBeenCalled();
  });

  it("reads only stored Apple refresh tokens through the caller's transaction", async () => {
    const findMany = vi.fn().mockResolvedValue([{ refreshToken: "first" }, { refreshToken: null }, { refreshToken: "second" }]);
    expect(await appleRefreshTokens({ account: { findMany } } as never, "u1")).toEqual(["first", "second"]);
    expect(findMany).toHaveBeenCalledWith({ where: { userId: "u1", providerId: "apple", refreshToken: { not: null } }, select: { refreshToken: true } });
  });

  it("revokes each refresh token with a five-second deadline", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    await revokeAppleTokens(["first", "second"]);
    expect(m.fetch).toHaveBeenCalledTimes(2);
    for (const [index, secret] of ["first", "second"].entries()) {
      const [url, request] = m.fetch.mock.calls[index];
      expect(url).toBe("https://appleid.apple.com/auth/revoke");
      expect(request).toMatchObject({ method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, signal: expect.any(AbortSignal) });
      expect(Object.fromEntries(new URLSearchParams(request.body))).toMatchObject({ client_id: APPLE_BUNDLE_ID, token: secret, token_type_hint: "refresh_token", client_secret: expect.any(String) });
    }
    expect(timeout).toHaveBeenNthCalledWith(1, 5_000);
    expect(timeout).toHaveBeenNthCalledWith(2, 5_000);
  });

  it("continues after HTTP and network errors without logging secrets", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    m.fetch.mockResolvedValueOnce(new Response("private-body", { status: 400 })).mockRejectedValueOnce(new Error("private-token"));
    await expect(revokeAppleTokens(["first", "second", "third"])).resolves.toBeUndefined();
    expect(m.fetch).toHaveBeenCalledTimes(3);
    expect(log.mock.calls).toEqual([["Apple token revocation failed."], ["Apple token revocation failed."]]);
  });

  it("swallows signing failures", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("APPLE_PRIVATE_KEY", "bad-key");
    await expect(revokeAppleTokens(["first"])).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledOnce();
  });
});
