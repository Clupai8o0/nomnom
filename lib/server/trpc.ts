/**
 * tRPC is a front door, not a place logic lives. Every procedure in
 * lib/server/routers validates its input and calls one service function.
 */

import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { ServiceError } from "@/lib/services";
import { resolveActor } from "./actor";
import type { Actor } from "@/lib/services";

export type Context = { actor: Actor };

export async function createContext(opts: { req: Request }): Promise<Context>
{
  return { actor: await resolveActor(opts.req) };
}

const STATUS: Record<string, TRPCError["code"]> = {
  UNAUTHORIZED: "UNAUTHORIZED",
  NOT_FOUND: "NOT_FOUND",
  FORBIDDEN: "FORBIDDEN",
  INVALID_INPUT: "BAD_REQUEST",
  UNRESOLVABLE_PORTION: "BAD_REQUEST",
  CONFLICT: "CONFLICT",
};

const t = initTRPC.context<Context>().create({
  transformer: superjson,
  errorFormatter({ shape, error })
  {
    const cause = error.cause;
    if (cause instanceof ServiceError) {
      return { ...shape, data: { ...shape.data, code: STATUS[cause.code] ?? "BAD_REQUEST" } };
    }
    return shape;
  },
});

export const router = t.router;
export const procedure = t.procedure.use(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error instanceof ServiceError) {
      throw new TRPCError({ code: STATUS[error.code] ?? "BAD_REQUEST", message: error.message, cause: error });
    }
    throw error;
  }
});
