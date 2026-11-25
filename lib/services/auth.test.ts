import { beforeEach, describe, expect, it, vi } from "vitest";
import { APIError } from "@better-auth/core/error";

const m = vi.hoisted(() => ({ transaction: vi.fn(), lock: vi.fn(), user: vi.fn(), credentials: vi.fn(), credential: vi.fn(), sessions: vi.fn(), verify: vi.fn() }));
vi.mock("@/lib/db", () => {
  const tx = {
    $queryRaw: m.lock, user: { findUnique: m.user, update: m.verify },
    account: { deleteMany: m.credentials, findFirst: m.credential }, session: { deleteMany: m.sessions },
  };
  return { db: { $transaction: m.transaction.mockImplementation((fn: (client: typeof tx) => unknown) => fn(tx)) } };
});
import { guardPasswordChange, securePasswordSession, secureProviderAccount, validateProviderUser, verifiedProviderProfile } from "./auth";

beforeEach(() => {
  vi.clearAllMocks();
  m.user.mockResolvedValue({ email: "owner@example.com", emailVerified: false });
  m.credential.mockResolvedValue({ password: "current-hash" });
});

describe("provider account recovery", () => {
  it.each(["google", "apple"])("removes the squatter's password and sessions before verifying a %s account", async (providerId) => {
    await secureProviderAccount({ providerId, userId: "u1" });
    expect(m.transaction).toHaveBeenCalledOnce();
    expect(m.lock).toHaveBeenCalledOnce();
    expect(m.user).toHaveBeenCalledWith({ where: { id: "u1" }, select: { email: true, emailVerified: true } });
    expect(m.credentials).toHaveBeenCalledExactlyOnceWith({ where: { userId: "u1", providerId: "credential" } });
    expect(m.sessions).toHaveBeenCalledExactlyOnceWith({ where: { userId: "u1" } });
    expect(m.verify).toHaveBeenCalledExactlyOnceWith({ where: { id: "u1" }, data: { emailVerified: true } });
    expect(m.lock.mock.invocationCallOrder[0]).toBeLessThan(m.user.mock.invocationCallOrder[0]);
    expect(m.sessions.mock.invocationCallOrder[0]).toBeLessThan(m.verify.mock.invocationCallOrder[0]);
  });

  it.each(["credential", "other"])("does not trust %s accounts to verify an email", async (providerId) => {
    await secureProviderAccount({ providerId, userId: "u1" });
    expect(m.transaction).not.toHaveBeenCalled();
  });

  it.each([{ emailVerified: true }, null])("leaves verified or missing users alone (%s)", async (user) => {
    m.user.mockResolvedValue(user);
    await secureProviderAccount({ providerId: "apple", userId: "u1" });
    expect(m.credentials).not.toHaveBeenCalled();
    expect(m.sessions).not.toHaveBeenCalled();
    expect(m.verify).not.toHaveBeenCalled();
  });

  it("propagates cleanup failures without marking the email verified", async () => {
    m.sessions.mockRejectedValueOnce(new Error("failed"));
    await expect(secureProviderAccount({ providerId: "google", userId: "u1" })).rejects.toThrow("failed");
    expect(m.verify).not.toHaveBeenCalled();
  });

  it("retries failed cleanup before an already-linked provider can mark the email verified", async () => {
    m.sessions.mockRejectedValueOnce(new Error("failed"));
    await expect(secureProviderAccount({ providerId: "google", userId: "u1" })).rejects.toThrow("failed");
    expect(m.verify).not.toHaveBeenCalled();
    await validateProviderUser({ user: { id: "u1", email: "owner@example.com", emailVerified: true }, source: {
      method: "oauth", action: "sign-in", oauth: { providerId: "google" },
    } });
    expect(m.credentials).toHaveBeenCalledTimes(2);
    expect(m.verify).toHaveBeenCalledOnce();
  });

  it("does not verify the old local email if an existing provider now presents another address", async () => {
    await expect(validateProviderUser({ user: { id: "u1", email: "different@example.com", emailVerified: true }, source: {
      method: "oauth", action: "sign-in", oauth: { providerId: "google" },
    } })).rejects.toThrow();
    expect(m.credentials).not.toHaveBeenCalled();
    expect(m.verify).not.toHaveBeenCalled();
  });

  it.each(["link-account", "create-user"] as const)("does not mutate an identity before %s binding has been checked", async (action) => {
    await validateProviderUser({ user: { id: "u1", email: "owner@example.com", emailVerified: true }, source: {
      method: "oauth", action, oauth: { providerId: "google" },
    } });
    expect(m.transaction).not.toHaveBeenCalled();
  });
});

describe("provider email proof", () => {
  it.each([true, "true"])("accepts a verified claim (%s)", (email_verified) => {
    expect(verifiedProviderProfile({ email_verified })).toEqual({ emailVerified: true });
  });
  it.each([false, "false", undefined, null])("rejects an unverified provider profile before native or redirect linking (%s)", (email_verified) => {
    expect(() => verifiedProviderProfile({ email_verified })).toThrow(APIError);
  });
  it("also rejects mapped unverified user data and leaves password sign-ups open", async () => {
    expect(await validateProviderUser({ user: { emailVerified: false }, source: {
      method: "oauth", action: "sign-in", oauth: { providerId: "apple" },
    } })).toMatchObject({ error: "email_not_verified" });
    expect(await validateProviderUser({ user: { emailVerified: false }, source: { method: "email-password", action: "create-user" } })).toBeUndefined();
    expect(m.transaction).not.toHaveBeenCalled();
  });
});

describe("password sessions crossing provider recovery", () => {
  const session = { id: "s1", userId: "u1" };
  const verify = vi.fn();
  const context = { path: "/sign-in/email", body: { password: "supplied-password" }, context: { password: { verify } } };
  beforeEach(() => { verify.mockReset(); verify.mockResolvedValue(true); });

  it("rechecks the current credential while holding the recovery lock", async () => {
    await securePasswordSession(session, context);
    expect(m.lock).toHaveBeenCalledOnce();
    expect(m.credential).toHaveBeenCalledWith({ where: { userId: "u1", accountId: "u1", providerId: "credential", issuer: "local:credential" }, select: { password: true } });
    expect(verify).toHaveBeenCalledWith({ hash: "current-hash", password: "supplied-password" });
    expect(m.lock.mock.invocationCallOrder[0]).toBeLessThan(m.credential.mock.invocationCallOrder[0]);
    expect(m.sessions).not.toHaveBeenCalled();
  });

  it.each([null, { password: "replacement-hash" }])("removes and rejects a stale password session after recovery (%s)", async (credential) => {
    m.credential.mockResolvedValue(credential);
    verify.mockResolvedValue(false);
    await expect(securePasswordSession(session, context)).rejects.toMatchObject({ status: "UNAUTHORIZED" });
    expect(m.sessions).toHaveBeenCalledWith({ where: { id: "s1" } });
    await expect(m.transaction.mock.results[0].value).resolves.toBe(false);
  });

  it("leaves the new social session alone", async () => {
    await securePasswordSession(session, { ...context, path: "/sign-in/social" });
    expect(m.transaction).not.toHaveBeenCalled();
  });

  it("checks replacement sessions from password changes against the new password", async () => {
    await securePasswordSession(session, { ...context, path: "/change-password", body: { newPassword: "new-password" } });
    expect(verify).toHaveBeenCalledWith({ hash: "current-hash", password: "new-password" });
    m.credential.mockResolvedValue(null);
    await expect(securePasswordSession(session, { ...context, path: "/change-password", body: { newPassword: "new-password" } })).rejects.toMatchObject({ status: "UNAUTHORIZED" });
  });
});

describe("password changes", () => {
  it("blocks an unverified session before password updates or session revocation", async () => {
    const context = { path: "/change-password", body: { revokeOtherSessions: true }, context: { session: { user: { emailVerified: false } } } };
    await expect(guardPasswordChange({}, context)).rejects.toMatchObject({ status: "FORBIDDEN", body: { message: "Confirm your email first." } });
    expect(m.transaction).not.toHaveBeenCalled();
  });

  it("allows verified accounts to change passwords and unverified accounts to sign in", async () => {
    await expect(guardPasswordChange({}, { path: "/change-password", body: { revokeOtherSessions: true }, context: { session: { user: { emailVerified: true } } } })).resolves.toBeUndefined();
    await expect(guardPasswordChange({}, { path: "/sign-in/email", context: { session: null } })).resolves.toBeUndefined();
  });

  it("refuses any unverified password change, so a squatter's cannot land after the owner's reset", async () => {
    await expect(guardPasswordChange({}, { path: "/change-password", context: { session: { user: { emailVerified: false } } } })).rejects.toMatchObject({ status: "FORBIDDEN" });
    await expect(guardPasswordChange({}, { path: "/change-password", body: { revokeOtherSessions: false }, context: { session: { user: { emailVerified: false } } } })).rejects.toMatchObject({ status: "FORBIDDEN" });
  });
});
