import type { NextConfig } from "next";

/**
 * MCP clients discover authorization by fetching well-known documents at the
 * site root (RFC 8414 / RFC 9728). Better Auth serves them under its own base
 * path, so the root URLs have to be pointed at it. Without that the connector
 * hits a 404 during discovery and reports only "couldn't connect".
 *
 * Two mechanisms, because only one of them works for each document:
 *
 *   The protected-resource document is *rewritten*, because Better Auth
 *   registers that endpoint at the site root rather than under its base path,
 *   and a rewrite leaves the request URL alone, which is what it matches on.
 *
 *   The authorization-server and OIDC documents are *redirected*, because those
 *   endpoints live under the base path and a rewrite would leave Better Auth
 *   looking at the original root URL and answering 404 — which is exactly what
 *   the rewrites here used to do, silently.
 */
const AUTH = "/api/auth";

/**
 * In production the MCP resource lives on its own host. When it does, that host
 * should not also serve a second copy of the landing page, so everything on it
 * except the endpoint and its discovery documents goes back to the app.
 */
const apiHost = process.env.API_URL ? new URL(process.env.API_URL).host : null;
const appOrigin = process.env.BETTER_AUTH_URL
  ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : null);

const nextConfig: NextConfig = {
  async rewrites()
  {
    return [
      { source: "/.well-known/oauth-protected-resource", destination: `${AUTH}/.well-known/oauth-protected-resource` },
      { source: "/.well-known/oauth-protected-resource/:path*", destination: `${AUTH}/.well-known/oauth-protected-resource` },

      // The connector is handed `/mcp`; the handler lives at app/api/mcp. A
      // public interface should not have to spell out where the file sits.
      { source: "/mcp", destination: "/api/mcp" },
    ];
  },

  async redirects()
  {
    // Both spellings: RFC 8414 inserts the issuer's path after the document
    // name, OIDC Discovery appends the document name to the issuer. Clients
    // try one or the other, and which one is not worth guessing about.
    const documents = ["oauth-authorization-server", "openid-configuration"];
    const wellKnown = documents.flatMap((document) => [
      { source: `/.well-known/${document}`, destination: `${AUTH}/.well-known/${document}`, permanent: false },
      { source: `/.well-known/${document}/:path*`, destination: `${AUTH}/.well-known/${document}`, permanent: false },
    ]);

    if (!apiHost || !appOrigin) {
      return wellKnown;
    }
    return [
      ...wellKnown,
      // Not permanent: which host serves what is a deployment decision, and a
      // 308 cached in every browser on earth is a hard thing to take back.
      { source: "/", has: [{ type: "host", value: apiHost }], destination: appOrigin, permanent: false },
    ];
  },
};

export default nextConfig;
