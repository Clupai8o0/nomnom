import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "better-auth";

const m = vi.hoisted(() => ({
  data: { user: [], account: [], session: [], verification: [] } as Record<string, Record<string, unknown>[]>,
  update: vi.fn(), credential: vi.fn(), sessions: vi.fn(), fetch: vi.fn(),
}));
vi.mock("@/lib/auth-db", () => ({ authDb: {} }));
vi.mock("better-auth/adapters/prisma", async () => {
  const { memoryAdapter } = await import("better-auth/adapters/memory");
  return { prismaAdapter: () => memoryAdapter(m.data) };
});
vi.mock("@better-auth/expo", () => ({ expo: () => ({ id: "expo" }) }));
vi.mock("@/lib/db", () => {
  const tx = {
    $queryRaw: vi.fn(), account: { findFirst: m.credential }, session: { deleteMany: m.sessions }, user: { update: m.update },
  };
  return { db: { $transaction: (fn: (client: typeof tx) => unknown) => fn(tx) } };
});

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  for (const table of Object.keys(m.data)) {
    m.data[table] = [];
  }
  vi.stubEnv("BETTER_AUTH_SECRET", "a-long-test-secret-for-nomnom-reset-flow-12345");
  vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
  vi.stubEnv("RESEND_API_KEY", "resend-key");
  vi.stubEnv("MAIL_FROM", "nomnom <hello@example.com>");
  vi.stubEnv("GOOGLE_CLIENT_ID", "");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "");
  vi.stubEnv("APPLE_SIGN_IN", "0");
  vi.stubGlobal("fetch", m.fetch);
  m.fetch.mockReset().mockResolvedValue(new Response(null, { status: 200 }));
  m.update.mockImplementation(async ({ where, data }) => {
    const user = m.data.user.find((row) => row.id === where.id);
    if (!user) {
      throw new Error("User missing");
    }
    return Object.assign(user, data);
  });
  m.credential.mockImplementation(async ({ where }) => m.data.account.find((row) => Object.entries(where).every(([key, value]) => row[key] === value)));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Better Auth password reset", () => {
  it("disables the reset request endpoint before creating a token when mail is off", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("MAIL_FROM", "");
    const { auth } = await import("@/lib/auth");
    const context = await auth.$context;
    await context.adapter.create<User>({ model: "user", data: { email: "owner@example.com", name: "Owner", emailVerified: false, createdAt: new Date(), updatedAt: new Date() } });
    await expect(auth.api.requestPasswordReset({ body: { email: "owner@example.com", redirectTo: "/reset-password" } })).rejects.toMatchObject({ body: { code: "RESET_PASSWORD_DISABLED" } });
    expect(m.data.verification).toHaveLength(0);
    expect(m.fetch).not.toHaveBeenCalled();
  });

  it.each(["google", "apple"])("creates a usable local password for a %s-only user and verifies the mailbox", async (providerId) => {
    const { auth } = await import("@/lib/auth");
    const context = await auth.$context;
    const user = await context.adapter.create<User>({ model: "user", data: { email: "owner@example.com", name: "Owner", emailVerified: false, createdAt: new Date(), updatedAt: new Date() } });
    await context.adapter.create({ model: "account", data: { userId: user.id, providerId, issuer: "https://provider.example", accountId: "provider-owner", createdAt: new Date(), updatedAt: new Date() } });
    await context.internalAdapter.createSession(user.id);
    expect(m.data.account.some((row) => row.providerId === "credential")).toBe(false);
    await auth.api.requestPasswordReset({ body: { email: user.email, redirectTo: "/reset-password" } });
    const message = JSON.parse(m.fetch.mock.calls[0][1].body);
    const url = new URL(message.text.split("\n\n")[1]);
    const resetToken = url.pathname.split("/").at(-1)!;
    const password = "a-new-password-12345";
    expect(await auth.api.resetPassword({ body: { token: resetToken, newPassword: password } })).toEqual({ status: true });
    expect(m.data.user[0].emailVerified).toBe(true);
    expect(m.update).toHaveBeenCalledExactlyOnceWith({ where: { id: user.id }, data: { emailVerified: true } });
    // Sessions are cut before the account turns verified.
    expect(m.sessions).toHaveBeenCalledExactlyOnceWith({ where: { userId: user.id } });
    expect(m.sessions.mock.invocationCallOrder[0]).toBeLessThan(m.update.mock.invocationCallOrder[0]);
    m.sessions.mockClear();
    expect(m.data.account.find((row) => row.providerId === "credential")).toMatchObject({ userId: user.id, accountId: user.id, issuer: "local:credential", password: expect.any(String) });
    expect(m.data.session).toHaveLength(0);
    const signedIn = await auth.api.signInEmail({ body: { email: user.email, password } });
    expect(signedIn.user.id).toBe(user.id);
    expect(signedIn.user.emailVerified).toBe(true);
    expect(signedIn.token).toEqual(expect.any(String));
    expect(m.credential).toHaveBeenCalledWith({ where: { userId: user.id, accountId: user.id, providerId: "credential", issuer: "local:credential" }, select: { password: true } });
    expect(m.sessions).not.toHaveBeenCalled();
    await expect(auth.api.resetPassword({ body: { token: resetToken, newPassword: password } })).rejects.toMatchObject({ status: "BAD_REQUEST" });
  });

  it("sends no confirm link on sign-up and refuses to send one later", async () => {
    const { auth } = await import("@/lib/auth");
    const signedUp = await auth.api.signUpEmail({ body: { email: "new@example.com", name: "New", password: "a-safe-password-12345" } });
    expect(signedUp.user.emailVerified).toBe(false);
    expect(signedUp.token).toEqual(expect.any(String));
    await expect(auth.api.sendVerificationEmail({ body: { email: "new@example.com" } })).rejects.toMatchObject({ body: { code: "VERIFICATION_EMAIL_NOT_ENABLED" } });
    expect(m.fetch).not.toHaveBeenCalled();
  });

  it("answers 404 to email-link verification, even for a validly signed token", async () => {
    const { auth } = await import("@/lib/auth");
    const context = await auth.$context;
    await context.adapter.create<User>({ model: "user", data: { email: "squat@example.com", name: "Squat", emailVerified: false, createdAt: new Date(), updatedAt: new Date() } });
    const { createEmailVerificationToken } = await import("better-auth/api");
    const token = await createEmailVerificationToken(context.secret, "squat@example.com");
    for (const path of [`/verify-email?token=${token}`, "/send-verification-email"]) {
      const response = await auth.handler(new Request(`http://localhost:3000/api/auth${path}`, path.startsWith("/send") ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "squat@example.com" }) } : {}));
      expect(response.status).toBe(404);
    }
    expect(m.data.user.find((row) => row.email === "squat@example.com")?.emailVerified).toBe(false);
  });
});
