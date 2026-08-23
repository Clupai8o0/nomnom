/**
 * The MCP endpoint. Verify the bearer, turn its subject into an Actor, build a
 * server whose tools are bound to that Actor, serve one request.
 *
 * Better Auth verifies the token against its own JWKS and answers an
 * unauthenticated request with the RFC 9728 challenge that starts the OAuth
 * flow — which is how the connector bootstraps itself from a phone with
 * nowhere to paste a key.
 */

import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { requireMcpAuth } from "@better-auth/mcp";
import { auth, FOOD_SCOPE, MCP_RESOURCE } from "@/lib/auth";
import { actorForUser } from "@/lib/server/actor";
import { registerTools, SERVER_INSTRUCTIONS } from "@/lib/server/mcp";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const handler = requireMcpAuth(
  auth,
  async (request, claims) => {
    const actor = await actorForUser(String(claims.sub));
    const mcp = createMcpHandler(() => {
      const server = new McpServer(
        { name: "nomnom", version: "0.1.0" },
        { instructions: SERVER_INSTRUCTIONS },
      );
      registerTools(server, actor);
      return server;
    });
    return mcp.fetch(request);
  },
  { resource: MCP_RESOURCE, requiredScopes: [FOOD_SCOPE] },
);

export { handler as GET, handler as POST, handler as DELETE };
