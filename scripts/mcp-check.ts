/**
 * Proves the MCP front door end to end, the way Claude's connector does it:
 * register a client, sign in, authorize, consent, swap the code for a token,
 * then call a tool. Nothing here is a shortcut — if this passes, a phone can
 * connect.
 *
 *   pnpm mcp:check                 # against BETTER_AUTH_URL
 *   pnpm mcp:check http://host:3100
 */

import "dotenv/config";
import { createHash, randomBytes } from "node:crypto";

const base = (process.argv[2] ?? process.env.BETTER_AUTH_URL ?? "http://localhost:3000").replace(/\/$/, "");
const REDIRECT_URI = "http://127.0.0.1:9999/callback";
const RESOURCE = `${(process.env.API_URL ?? base).replace(/\/$/, "")}/mcp`;

const b64url = (buffer: Buffer) => buffer.toString("base64url");

function step(name: string): void
{
  process.stdout.write(`\n── ${name}\n`);
}

async function main()
{
  const email = process.env.NOMNOM_USER_EMAIL;
  const password = process.env.NOMNOM_PASSWORD;
  if (!email || !password) {
    throw new Error("Set NOMNOM_USER_EMAIL and NOMNOM_PASSWORD to run this check.");
  }

  step("register a client (what the connector does on first connect)");
  const registration = await fetch(`${base}/api/auth/oauth2/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_name: "mcp-check",
      // Claude's connector is a "web" client with an https redirect. This check
      // runs on loopback, which the spec only permits for native clients.
      application_type: "native",
      redirect_uris: [REDIRECT_URI],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      scope: "openid profile email offline_access food",
    }),
  });
  const client = await registration.json();
  if (!registration.ok) {
    throw new Error(`registration failed: ${JSON.stringify(client)}`);
  }
  console.log(`client_id ${client.client_id}`);

  step("sign in");
  const signIn = await fetch(`${base}/api/auth/sign-in/email`, {
    method: "POST",
    // Better Auth checks Origin on cookie-setting routes; a browser always sends one.
    headers: { "content-type": "application/json", origin: base },
    body: JSON.stringify({ email, password }),
  });
  if (!signIn.ok) {
    throw new Error(`sign-in failed: ${await signIn.text()}`);
  }
  const cookie = signIn.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  console.log("session cookie held");

  step("authorize");
  const verifier = b64url(randomBytes(32));
  const challenge = b64url(createHash("sha256").update(verifier).digest());
  const authorizeQuery = new URLSearchParams({
    response_type: "code",
    client_id: client.client_id,
    redirect_uri: REDIRECT_URI,
    scope: "openid profile email offline_access food",
    state: b64url(randomBytes(8)),
    code_challenge: challenge,
    code_challenge_method: "S256",
    resource: RESOURCE,
  });
  const authorize = await fetch(`${base}/api/auth/oauth2/authorize?${authorizeQuery}`, {
    headers: { cookie },
    redirect: "manual",
  });
  // A browser gets a 302; a fetch without an HTML Accept header gets the same
  // destination as JSON. Handle both so this check does not depend on headers.
  const location = authorize.headers.get("location")
    ?? (await authorize.clone().json().catch(() => null))?.url;
  if (!location) {
    throw new Error(`authorize did not redirect: ${authorize.status} ${await authorize.text()}`);
  }
  console.log(`→ ${location.split("?")[0]}`);

  let code: string | null = new URL(location, base).searchParams.get("code");
  if (location.startsWith("/consent") || location.includes("/consent?")) {
    step("consent");
    const consent = await fetch(`${base}/api/auth/oauth2/consent`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie, origin: base },
      body: JSON.stringify({ accept: true, oauth_query: `?${location.split("?")[1]}` }),
    });
    const body = await consent.json();
    if (!consent.ok) {
      throw new Error(`consent failed: ${JSON.stringify(body)}`);
    }
    const destination = body.redirect_uri ?? body.url;
    if (!destination) {
      throw new Error(`consent returned no redirect: ${JSON.stringify(body)}`);
    }
    code = new URL(destination).searchParams.get("code");
    console.log("consented");
  }
  if (!code) {
    throw new Error(`no authorization code came back from ${location}`);
  }

  step("swap the code for an access token");
  const token = await fetch(`${base}/api/auth/oauth2/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: REDIRECT_URI,
      client_id: client.client_id,
      code_verifier: verifier,
      resource: RESOURCE,
    }),
  });
  const tokens = await token.json();
  if (!token.ok) {
    throw new Error(`token exchange failed: ${JSON.stringify(tokens)}`);
  }
  console.log(`access token, ${tokens.expires_in}s, scopes: ${tokens.scope}`);

  const rpc = async (method: string, params?: unknown) => {
    const response = await fetch(RESOURCE, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        authorization: `Bearer ${tokens.access_token}`,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    const text = await response.text();
    const line = text.split("\n").find((l) => l.startsWith("data: ")) ?? text;
    const payload = JSON.parse(line.replace(/^data: /, ""));
    if (payload.error) {
      throw new Error(`${method}: ${JSON.stringify(payload.error)}`);
    }
    return payload.result;
  };

  step("initialize");
  const init = await rpc("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "mcp-check", version: "0" },
  });
  console.log(`${init.serverInfo.name} ${init.serverInfo.version}`);

  step("tools/list");
  const list = await rpc("tools/list");
  console.log(list.tools.map((t: { name: string }) => t.name).join(", "));

  step("tools/call search_foods");
  const called = await rpc("tools/call", { name: "search_foods", arguments: { query: "chicken breast", limit: 2 } });
  const found = JSON.parse(called.content[0].text);
  console.log(found.map((f: { name: string }) => f.name).join(" | "));

  step("tools/call log_meal");
  const logged = await rpc("tools/call", {
    name: "log_meal",
    arguments: {
      items: [{ food_id: found[0].foodId, quantity: 150, unit: "G", source: "SEARCH" }],
      raw_input: "connection check — not a real meal",
      client_request_id: "mcp-check",
    },
  });
  console.log(logged.content[0].text);

  step("tools/call get_day");
  const day = await rpc("tools/call", { name: "get_day", arguments: {} });
  const parsed = JSON.parse(day.content[0].text);
  console.log(`${parsed.date}: ${Math.round(parsed.totals.energyKcal)} kcal, ${parsed.entries.length} entries`);

  step("tools/call delete_entry (leave no trace)");
  const check = parsed.entries.find((e: { rawInput: string }) => e.rawInput.startsWith("connection check"));
  if (check) {
    await rpc("tools/call", { name: "delete_entry", arguments: { entry_id: check.id } });
    console.log("removed");
  }

  console.log("\nMCP front door works.");
}

main().catch((error) => {
  console.error(`\n${error.message}`);
  process.exit(1);
});
