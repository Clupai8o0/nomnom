import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { expo } from "@better-auth/expo";
import { authDb } from "@/lib/auth-db";
import { baseUrl } from "@/lib/site";

/**
 * Google is a second key to the same door. It signs in the account
 * `pnpm db:seed` made (linked by email on first use; the seed marks that email
 * verified) and never makes a new one. Off unless both halves of the client are
 * set, so local dev without a Google project still works.
 */
export function googleEnabled(): boolean
{
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export const auth = betterAuth({
  baseURL: baseUrl(),
  secret: process.env.BETTER_AUTH_SECRET,
  database: prismaAdapter(authDb, { provider: "postgresql", transaction: true }),
  trustedOrigins: ["nomnom://", ...(process.env.NODE_ENV !== "production" ? ["exp://", "exp://**"] : [])],
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: 12,
  },
  socialProviders: googleEnabled()
    ? {
        google: {
          clientId: process.env.GOOGLE_CLIENT_ID!,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
          disableSignUp: true,
          // Phones often hold more than one Google account; without this
          // Google silently picks whichever was used last.
          prompt: "select_account",
        },
      }
    : {},
  // The lock behind `disableSignUp`. Better Auth honours that flag on the
  // redirect flow, but its ID-token path reads it from the wrong place for
  // Google. The seed writes the one user through Prisma, so refusing every
  // create through Better Auth costs nothing.
  databaseHooks: {
    user: {
      create: {
        before: async () => false,
      },
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 90,
    updateAge: 60 * 60 * 24,
  },
  user: {
    additionalFields: {
      timezone: { type: "string", input: false },
      dayRolloverHour: { type: "number", input: false },
    },
  },
  plugins: [expo()],
});

export type Session = typeof auth.$Infer.Session;
