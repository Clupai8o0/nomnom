import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth-db", () => ({ authDb: {} }));
vi.mock("better-auth/adapters/prisma", () => ({ prismaAdapter: () => ({}) }));
vi.mock("@better-auth/expo", () => ({ expo: () => ({ id: "expo" }) }));
vi.mock("better-auth", () => ({ betterAuth: (options: unknown) => ({ options }) }));

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("GOOGLE_CLIENT_ID", "client");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "secret");
  vi.stubEnv("APPLE_SIGN_IN", "1");
  vi.stubEnv("RESEND_API_KEY", "resend-key");
  vi.stubEnv("MAIL_FROM", "nomnom <hello@example.com>");
});
afterEach(() => vi.unstubAllEnvs());

describe("open sign-up", () => {
  it("allows email, Google and Apple sign-up without a user-create restriction", async () => {
    const { auth } = await import("./auth");
    const options = auth.options;
    expect(options.emailAndPassword).toMatchObject({ enabled: true, minPasswordLength: 12, resetPasswordTokenExpiresIn: 3600, revokeSessionsOnPasswordReset: true });
    expect(options.socialProviders?.google).not.toHaveProperty("disableSignUp");
    expect(options.socialProviders?.apple).toMatchObject({ clientId: "com.clupai.nomnom", appBundleIdentifier: "com.clupai.nomnom" });
    expect(options.socialProviders?.apple).not.toHaveProperty("disableSignUp");
    expect(options.databaseHooks).not.toHaveProperty("user.create.before");
    expect(options.trustedOrigins).toEqual(["nomnom://"]);
  });
  it("links trusted providers to unverified accounts and runs the recovery hook", async () => {
    const { auth } = await import("./auth");
    const { guardPasswordChange, secureProviderAccount, securePasswordSession, validateProviderUser, verifiedProviderProfile } = await import("./services/auth");
    expect(auth.options.account?.accountLinking).toEqual({
      enabled: true, trustedProviders: ["google", "apple"], requireLocalEmailVerified: false,
    });
    expect(auth.options.databaseHooks?.account?.create?.after).toBe(secureProviderAccount);
    expect(auth.options.databaseHooks?.session?.create?.after).toBe(securePasswordSession);
    expect(auth.options.databaseHooks?.account?.update?.before).toBe(guardPasswordChange);
    expect(auth.options.user?.validateUserInfo).toBe(validateProviderUser);
    expect(auth.options.socialProviders?.google?.mapProfileToUser).toBe(verifiedProviderProfile);
    expect(auth.options.socialProviders?.apple?.mapProfileToUser).toBe(verifiedProviderProfile);
  });
  it("persists rate limits with the requested endpoint rules", async () => {
    const { auth } = await import("./auth");
    expect(auth.options.rateLimit).toEqual({
      enabled: true, storage: "database", window: 60, max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 3600, max: 5 },
        "/sign-in/social": { window: 60, max: 10 },
        "/request-password-reset": { window: 3600, max: 5 },
        "/send-verification-email": { window: 3600, max: 5 },
        "/reset-password": { window: 60, max: 10 },
      },
    });
  });
  it("wires mail and reset hooks without requiring verification for sign-in", async () => {
    const { auth } = await import("./auth");
    const hooks = await import("./services/auth");
    expect(auth.options.emailVerification).toMatchObject({ sendOnSignUp: true, sendOnSignIn: false, autoSignInAfterVerification: false, sendVerificationEmail: hooks.sendVerificationEmail });
    expect(auth.options.emailAndPassword).not.toHaveProperty("requireEmailVerification", true);
    expect(auth.options.emailAndPassword?.sendResetPassword).toBe(hooks.sendResetPassword);
    expect(auth.options.emailAndPassword?.onPasswordReset).toBe(hooks.onPasswordReset);
  });
  it("disables sign-up verification email when mail is not configured", async () => {
    vi.stubEnv("MAIL_FROM", "  ");
    const { auth } = await import("./auth");
    expect(auth.options.emailVerification?.sendOnSignUp).toBe(false);
  });
});
