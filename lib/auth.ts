/**
 * Better Auth is the front door's lock, not the app's logic.
 *
 * It serves two audiences from one config:
 *   - the PWA, which signs in with a password or Google and gets a session
 *     cookie;
 *   - Claude's connector, which runs the OAuth 2.1 dance and gets a bearer
 *     token bound to the MCP resource.
 *
 * Both come out the far side as an `Actor` (lib/server/actor.ts). Nothing in
 * lib/services knows either mechanism exists.
 */

import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { jwt } from "better-auth/plugins";
import { mcp } from "@better-auth/mcp";
import { authDb } from "@/lib/auth-db";
import { apiUrl, baseUrl } from "@/lib/site";

/**
 * Google is a second key to the same door, not a second door. It signs in the
 * account `pnpm db:seed` made — linked by email on first use, which Better Auth
 * allows because Google vouches the address is verified and so did the seed —
 * and it never makes a new one: `disableSignUp` below, and the
 * `databaseHooks` guard behind it, are what stop any Google account on earth
 * signing up here and then authorising a connector.
 *
 * Off unless both halves of the client are set, so `pnpm dev` without a Google
 * project still works and the login page knows not to offer the button.
 */
export function googleEnabled(): boolean
{
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

/**
 * The RFC 8707 resource identifier. Access tokens are audience-bound to it, and
 * the RFC 9728 metadata URL a client fetches is derived from it — so this one
 * string decides both the connector's URL and where it looks for the rules.
 *
 * `/mcp` rather than `/api/mcp`: the route file lives under app/api, but the
 * path a connector is given is a public interface and does not have to leak
 * where the handler sits. next.config.ts rewrites one onto the other.
 */
export const MCP_RESOURCE = `${apiUrl()}/mcp`;

/**
 * One scope, because there is one thing to grant: the connector needs to read
 * and write the food log or it cannot do its job. Splitting it into read and
 * write would put a choice on the consent screen that neither answer survives.
 */
export const FOOD_SCOPE = "food";

export const auth = betterAuth({
  baseURL: baseUrl(),
  secret: process.env.BETTER_AUTH_SECRET,
  database: prismaAdapter(authDb, { provider: "postgresql", transaction: true }),

  // One account, made by `pnpm db:seed`. Nobody signs themselves up.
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
          // Phones tend to hold more than one Google account; without this
          // Google silently picks whichever was used last.
          prompt: "select_account",
        },
      }
    : {},

  // The lock behind both `disableSignUp`s. Better Auth honours the flag on the
  // redirect flow, but its ID-token sign-in path (`idToken` in the body of
  // /sign-in/social) reads it from the wrong place for Google and would make
  // an account for any verified Google address. The seed writes the one user
  // through Prisma, not through here, so refusing every create costs nothing.
  databaseHooks: {
    user: {
      create: {
        before: async () => false,
      },
    },
  },

  user: {
    additionalFields: {
      timezone: { type: "string", input: false },
      dayRolloverHour: { type: "number", input: false },
      energyUnit: { type: "string", input: false },
    },
  },

  plugins: [
    // Signs the access tokens and publishes /api/auth/jwks, which is how the
    // MCP route verifies a bearer without a database round trip.
    jwt(),

    mcp({
      loginPage: "/login",
      consentPage: "/consent",
      resource: MCP_RESOURCE,

      scopes: ["openid", "profile", "email", "offline_access", FOOD_SCOPE],
      resources: [{ identifier: MCP_RESOURCE, name: "nomnom", allowedScopes: [FOOD_SCOPE] }],
      // Config is the source of truth here; without this a changed scope list
      // would be ignored because the resource row already exists.
      resourceSeedMode: "merge",
      clientRegistrationDefaultResources: [MCP_RESOURCE],

      // Claude's connector registers itself on first connect; there is no
      // console anywhere to paste a client id into.
      allowDynamicClientRegistration: true,
      allowUnauthenticatedClientRegistration: true,

      // 30 days, because re-authorising a connector from a phone is a chore
      // and this is a single-user server.
      refreshTokenExpiresIn: 60 * 60 * 24 * 30,
    }),
  ],
});

export type Session = typeof auth.$Infer.Session;
