/**
 * Better Auth writes `null` for an unset array — `allowedScopes: input ?? null`
 * — but Postgres list columns in Prisma reject null outright, so every dynamic
 * client registration would fail at the last step with a validation error.
 *
 * This wraps the client Better Auth uses (and only that one) to turn those
 * nulls back into empty arrays. Nothing in the app touches these tables, so the
 * rewrite cannot reach anything we wrote ourselves.
 */

import { db } from "@/lib/db";

/** Every String[] column in the Better Auth block of prisma/schema.prisma. */
const LIST_FIELDS = new Set([
  "scopes",
  "clientCredentialsScopes",
  "allowedScopes",
  "contacts",
  "redirectUris",
  "postLogoutRedirectUris",
  "grantTypes",
  "responseTypes",
  "resources",
  "requestedUserInfoClaims",
]);

const AUTH_MODELS = new Set([
  "OauthClient",
  "OauthResource",
  "OauthClientResource",
  "OauthRefreshToken",
  "OauthAccessToken",
  "OauthConsent",
]);

function fill(value: unknown): unknown
{
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return value;
  }
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (record[key] === null && LIST_FIELDS.has(key)) {
      record[key] = [];
    }
  }
  return value;
}

export const authDb = db.$extends({
  name: "null-lists-to-empty",
  query: {
    $allModels: {
      $allOperations({ model, args, query })
      {
        if (!AUTH_MODELS.has(model)) {
          return query(args);
        }
        const shaped = args as Record<string, unknown>;
        for (const key of ["data", "create", "update"]) {
          const payload = shaped[key];
          if (Array.isArray(payload)) {
            payload.forEach(fill);
          } else {
            fill(payload);
          }
        }
        return query(args);
      },
    },
  },
});
