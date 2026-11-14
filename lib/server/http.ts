import { z } from "zod";
import type { ApiError } from "@/lib/contract";
import type { Actor } from "@/lib/services/types";
import { ServiceError } from "@/lib/services/errors";
import { resolveActor } from "./actor";

const STATUS = { UNAUTHORIZED: 401, NOT_FOUND: 404, INVALID_INPUT: 400, CONFLICT: 409, AI_UNAVAILABLE: 503 } as const;
type Context = { params: Promise<{ id?: string }> };
type Handler = (req: Request, context: Context) => Promise<Response>;
type RouteOptions = { glowupFlush?: boolean };

function failure(error: unknown): Response
{
  let status = 500;
  // The fixed wire enum has no INTERNAL_ERROR. Use its availability code for
  // an unexpected server failure, preserving HTTP 500 and a generic message.
  let body: ApiError = { error: { code: "AI_UNAVAILABLE", message: "Something went wrong. Please try again." } };
  if (error instanceof ServiceError) {
    status = STATUS[error.code];
    body = { error: { code: error.code, message: error.message } };
  } else if (error instanceof z.ZodError) {
    status = 400;
    body = { error: { code: "INVALID_INPUT", message: "Invalid request body." } };
  } else {
    console.error("API request failed", error);
  }
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** Authentication, wire validation and error translation only; logic stays in services. */
export function jsonRoute<T>(schema: z.ZodType<T>, service: (actor: Actor, input: T, id: string) => Promise<unknown>, options?: RouteOptions): Handler;
export function jsonRoute(schema: null, service: (actor: Actor, input: undefined, id: string) => Promise<unknown>, options?: RouteOptions): Handler;
export function jsonRoute<T>(schema: z.ZodType<T> | null, service: (actor: Actor, input: T, id: string) => Promise<unknown>, options?: RouteOptions): Handler
{
  return async (req, context) => {
    try {
      const actor = await resolveActor(req);
      let input: T;
      if (schema) {
        let json: unknown;
        try {
          json = await req.json();
        } catch {
          throw new ServiceError("INVALID_INPUT", "Expected a JSON request body.");
        }
        input = schema.parse(json);
      } else {
        input = undefined as T;
      }
      const params = context?.params ? await context.params : undefined;
      const result = await service(actor, input, params?.id ?? "");
      if (options?.glowupFlush) {
        const { after } = await import("next/server");
        const { flushGlowup } = await import("@/lib/services/glowup");
        const userId = actor.userId;
        after(() => flushGlowup(userId));
      }
      return Response.json(result, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      return failure(error);
    }
  };
}
