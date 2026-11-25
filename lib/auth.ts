import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { expo } from "@better-auth/expo";
import { authDb } from "@/lib/auth-db";
import { baseUrl } from "@/lib/site";
import { guardPasswordChange, securePasswordSession, secureProviderAccount, validateProviderUser, verifiedProviderProfile } from "@/lib/services/auth";

/**
 * Google can create accounts or sign in existing users. Off unless both
 * halves of the client are set, so local dev without Google still works.
 */
export function googleEnabled(): boolean
{
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

/** The iPhone app's bundle ID: the audience of tokens from native Apple sign-in. */
const APPLE_BUNDLE_ID = "com.clupai.nomnom";

/**
 * Apple can create accounts, including Hide My Email private-relay addresses.
 * The iPhone app sends Apple's ID token
 * straight to `sign-in/social`, which needs no Services ID or secret key; only
 * Apple's web flow would. Needs the paid Apple team, so it stays off until
 * APPLE_SIGN_IN=1.
 */
export function appleEnabled(): boolean
{
  return process.env.APPLE_SIGN_IN === "1";
}

export const auth = betterAuth({
  baseURL: baseUrl(),
  secret: process.env.BETTER_AUTH_SECRET,
  database: prismaAdapter(authDb, { provider: "postgresql", transaction: true }),
  trustedOrigins: ["nomnom://"],
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 12,
  },
  account: {
    accountLinking: {
      enabled: true,
      trustedProviders: ["google", "apple"],
      requireLocalEmailVerified: false,
    },
  },
  databaseHooks: {
    account: { create: { after: secureProviderAccount }, update: { before: guardPasswordChange } },
    session: { create: { after: securePasswordSession } },
  },
  socialProviders: {
    ...(googleEnabled()
      ? {
          google: {
            clientId: process.env.GOOGLE_CLIENT_ID!,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
            mapProfileToUser: verifiedProviderProfile,
            // Phones often hold more than one Google account; without this
            // Google silently picks whichever was used last.
            prompt: "select_account",
          },
        }
      : {}),
    ...(appleEnabled()
      ? {
          apple: {
            // Tokens from the iPhone's native sheet are minted for the
            // bundle ID. No secret: the ID-token path never uses it.
            clientId: APPLE_BUNDLE_ID,
            appBundleIdentifier: APPLE_BUNDLE_ID,
            mapProfileToUser: verifiedProviderProfile,
          },
        }
      : {}),
  },
  rateLimit: {
    enabled: true,
    storage: "database",
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 3600, max: 5 },
      "/sign-in/social": { window: 60, max: 10 },
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 90,
    updateAge: 60 * 60 * 24,
  },
  user: {
    validateUserInfo: validateProviderUser,
    additionalFields: {
      timezone: { type: "string", input: false },
      dayRolloverHour: { type: "number", input: false },
    },
  },
  plugins: [expo()],
});

export type Session = typeof auth.$Infer.Session;
