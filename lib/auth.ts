/**
 * Better Auth is the front door's lock, not the app's logic.
 *
 * It serves two audiences from one config:
 *   - the PWA, which signs in with a password and gets a session cookie;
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
import { baseUrl } from "@/lib/site";

/** The RFC 8707 resource identifier. Access tokens are audience-bound to it. */
export const MCP_RESOURCE = `${baseUrl()}/api/mcp`;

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
