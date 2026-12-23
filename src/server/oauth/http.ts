import { type Db, getDb } from "../db/client";
import { toDomainError } from "../errors";

/** A failure with one of the codes that OAuth clients know, for example "invalid_grant". */
export class OAuthError extends Error {
  constructor(
    readonly code: string,
    description: string,
    /** Set when the app itself should be told, by sending the user back to it. */
    readonly sendBackTo: string | null = null,
  ) {
    super(description);
  }
}

/** Browser clients such as MCP Inspector call these endpoints too. No cookie is involved. */
const HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Mcp-Protocol-Version",
  "Cache-Control": "no-store",
};

export function oauthJson(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: HEADERS });
}

export function allowCors(): Response {
  return new Response(null, { status: 204, headers: HEADERS });
}

export async function oauthRespond(run: (db: Db) => Promise<unknown>, status = 200): Promise<Response> {
  try {
    return oauthJson(await run(await getDb()), status);
  } catch (error) {
    if (error instanceof OAuthError) return oauthJson({ error: error.code, error_description: error.message }, 400);
    const { code, message } = toDomainError(error);
    if (code === "RATE_LIMITED") return oauthJson({ error: "temporarily_unavailable", error_description: message }, 429);
    const isOurs = code === "INTERNAL";
    return oauthJson({ error: isOurs ? "server_error" : "invalid_request", error_description: message }, isOurs ? 500 : 400);
  }
}
