"use client";

/**
 * The browser's handle on the same router the RSC pages call directly.
 * Reads are still server-rendered; this exists for the writes.
 */

import { createTRPCReact } from "@trpc/react-query";
import type { AppRouter } from "@/lib/server/routers/_app";

export const trpc = createTRPCReact<AppRouter>();
