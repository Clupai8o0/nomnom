import type { ApiError } from "@/lib/contract";

export type ServiceErrorCode = ApiError["error"]["code"];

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
