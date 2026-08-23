/**
 * Service errors carry a machine code so both front doors can translate them:
 * tRPC into an HTTP status, MCP into a sentence the model can act on.
 */

export type ServiceErrorCode =
  | "UNAUTHORIZED"
  | "NOT_FOUND"
  | "FORBIDDEN"
  | "INVALID_INPUT"
  | "UNRESOLVABLE_PORTION"
  | "CONFLICT";

export class ServiceError extends Error {
  readonly code: ServiceErrorCode;

  constructor(code: ServiceErrorCode, message: string)
  {
    super(message);
    this.name = "ServiceError";
    this.code = code;
  }
}

export function notFound(what: string): ServiceError
{
  return new ServiceError("NOT_FOUND", `${what} not found`);
}

export function invalid(message: string): ServiceError
{
  return new ServiceError("INVALID_INPUT", message);
}

export function unauthorized(message = "not signed in"): ServiceError
{
  return new ServiceError("UNAUTHORIZED", message);
}
