/**
 * Everything Better Auth serves — sign-in, the OAuth authorize/token/register
 * endpoints, JWKS, the well-known documents — hangs off this one route.
 */

import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth";

export const { GET, POST } = toNextJsHandler(auth);
