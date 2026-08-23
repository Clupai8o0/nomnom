/**
 * Where this site lives, resolved in exactly one place.
 *
 * Three things depend on getting it right and each fails differently: OAuth
 * anchors its issuer, token audience and redirect allowlist to it and dies at
 * the last hop with an unhelpful error; the landing page's link previews point
 * at the wrong host; robots.txt advertises a sitemap nobody can fetch.
 */

export function baseUrl(): string
{
  const explicit = process.env.BETTER_AUTH_URL ?? process.env.NEXT_PUBLIC_APP_URL;
  if (explicit) {
    return explicit.replace(/\/$/, "");
  }
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL;
  if (vercel) {
    return `https://${vercel}`;
  }
  return "http://localhost:3000";
}

/**
 * Where the MCP resource server answers. It is a separate host from the app in
 * production, which is ordinary OAuth: the authorization server is one place,
 * the protected resource is another, and the protected-resource document names
 * the first from the second.
 *
 * Only the MCP endpoint can move. `/api/auth` and `/api/trpc` are authenticated
 * by a session cookie, and a cookie does not cross a subdomain boundary without
 * being widened to cover every host under it — a worse trade than a tidy URL is
 * worth. MCP is bearer-authenticated and has no such tie.
 */
export function apiUrl(): string
{
  const explicit = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL;
  return explicit ? explicit.replace(/\/$/, "") : baseUrl();
}
