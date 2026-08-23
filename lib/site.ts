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
