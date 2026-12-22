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

const HTTP_STATUS: Partial<Record<ErrorCode, number>> = {
  UNAUTHORIZED: 401,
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
    const where = first?.path.join(".");
    return new DomainError("INVALID_INPUT", `${where ? `${where}: ` : ""}${first?.message ?? "Invalid input"}`);
  }
  if (error instanceof SyntaxError) return new DomainError("INVALID_INPUT", "The request body is not valid JSON.");
  console.error(error);
  return new DomainError("INTERNAL", "Something went wrong on our side. Please try again.");
}

export function errorBody(error: DomainError) {
  return { error: { code: error.code, message: error.message, ...(error.details && { details: error.details }) } };
}

export function errorResponse(error: unknown): Response {
  const known = toDomainError(error);
  return Response.json(errorBody(known), { status: HTTP_STATUS[known.code] ?? 409 });
}
