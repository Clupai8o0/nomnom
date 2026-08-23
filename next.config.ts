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

const nextConfig: NextConfig = {
  async rewrites()
  {
    return [
      { source: "/.well-known/oauth-protected-resource", destination: `${AUTH}/.well-known/oauth-protected-resource` },
      { source: "/.well-known/oauth-protected-resource/:path*", destination: `${AUTH}/.well-known/oauth-protected-resource` },
    ];
  },

  async redirects()
  {
    // Both spellings: RFC 8414 inserts the issuer's path after the document
    // name, OIDC Discovery appends the document name to the issuer. Clients
    // try one or the other, and which one is not worth guessing about.
    const documents = ["oauth-authorization-server", "openid-configuration"];
    return documents.flatMap((document) => [
      { source: `/.well-known/${document}`, destination: `${AUTH}/.well-known/${document}`, permanent: false },
      { source: `/.well-known/${document}/:path*`, destination: `${AUTH}/.well-known/${document}`, permanent: false },
    ]);
  },
};

export default nextConfig;
