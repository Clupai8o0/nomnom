"use client";

/**
 * Browser-side Better Auth. Only the two auth pages use it — every other
 * client call goes through tRPC.
 */

import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient();
