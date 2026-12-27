import { ZodError } from "zod";
import type { ErrorCode } from "./mcp/schemas";

/** An expected failure with a stable code. The message is safe to show to users and models. */
export class DomainError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

/** Postgres codes for values it cannot store: a null byte, bad text for a type, a number out of range. */
const BAD_VALUE = ["22021", "22P02", "22003"];

const HTTP_STATUS: Partial<Record<ErrorCode, number>> = {
  UNAUTHORIZED: 401,
  NOT_PERMITTED: 403,
  NOT_FOUND: 404,
  INVALID_INPUT: 400,
  RATE_LIMITED: 429,
  INTERNAL: 500,
};

/** Turns anything thrown into a DomainError. Unknown errors are logged and hidden. */
export function toDomainError(error: unknown): DomainError {
  if (error instanceof DomainError) return error;
  if (error instanceof ZodError) {
    const first = error.issues[0];
    const field = first?.path.join(".") ?? "";
    const reason = first?.message ?? "Invalid input";
    return new DomainError("INVALID_INPUT", field ? `${field}: ${reason}` : reason, { field, reason });
  }
  if (error instanceof SyntaxError) return new DomainError("INVALID_INPUT", "The request body is not valid JSON.");
  const cause = (error as { cause?: { code?: string } } | null)?.cause;
  if (cause?.code && BAD_VALUE.includes(cause.code)) {
    return new DomainError("INVALID_INPUT", "A value contains characters or numbers we cannot store.");
  }
  console.error(error);
  return new DomainError("INTERNAL", "Something went wrong on our side. Please try again.");
}

export function errorBody(error: DomainError) {
  return { error: { code: error.code, message: error.message, ...(error.details && { details: error.details }) } };
}

/** Everything else is a request that conflicts with the state of the cart or order. */
export function httpStatus(error: DomainError): number {
  return HTTP_STATUS[error.code] ?? 409;
}

export function errorResponse(error: unknown): Response {
  const known = toDomainError(error);
  return Response.json(errorBody(known), { status: httpStatus(known) });
}
