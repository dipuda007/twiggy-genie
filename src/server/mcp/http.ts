import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { findTokenUser } from "../auth/tokens";
import { getDb } from "../db/client";
import { DomainError, errorBody, httpStatus, toDomainError } from "../errors";
import { originOf, resourceMetadataUrl } from "../oauth/metadata";
import { rateLimit } from "../rate-limit";
import { createMcpServer } from "./server";

/** Browser clients such as MCP Inspector need CORS. This is safe because auth is a header, not a cookie. */
export const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, Mcp-Protocol-Version, Mcp-Session-Id, Last-Event-ID",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, WWW-Authenticate",
};

function withCors(response: Response): Response {
  for (const [name, value] of Object.entries(CORS_HEADERS)) response.headers.set(name, value);
  return response;
}

/** Points clients to the address where they learn how to sign the user in. */
function howToSignIn(req: Request): string {
  const reason = req.headers.has("authorization") ? 'error="invalid_token", ' : "";
  return `Bearer ${reason}resource_metadata="${resourceMetadataUrl(originOf(req.headers, req.url))}"`;
}

function rejected(error: unknown, req: Request): Response {
  const known = toDomainError(error);
  const status = httpStatus(known);
  return withCors(
    Response.json(
      { jsonrpc: "2.0", id: null, error: { code: -32000, message: known.message, data: errorBody(known).error } },
      { status, headers: status === 401 ? { "WWW-Authenticate": howToSignIn(req) } : {} },
    ),
  );
}

/**
 * Streamable HTTP without sessions: every request carries the token and gets a fresh server
 * bound to that user, so any serverless instance can answer any request.
 */
export async function handleMcpPost(req: Request): Promise<Response> {
  try {
    const token = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1]?.trim();
    const user = token ? await findTokenUser(await getDb(), token, "mcp") : null;
    if (!user) {
      throw new DomainError("UNAUTHORIZED", "Sign in through OAuth, or send a token as 'Authorization: Bearer <token>'. See the README.");
    }
    const body: unknown = await req.json();
    const messages = Array.isArray(body) ? body : [body];
    rateLimit(`mcp:${user.id}`, 240, 60_000, messages.length);
    // The protocol wants an object here, but some clients send null for "no arguments".
    for (const message of messages) if (message?.params?.arguments === null) delete message.params.arguments;

    // The SDK insists on both types in Accept, which plain HTTP clients often leave out.
    const headers = new Headers(req.headers);
    headers.set("accept", "application/json, text/event-stream");
    headers.set("content-type", "application/json");

    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    await createMcpServer(user.id, new URL(req.url).origin, user.canOrder).connect(transport);
    return withCors(await transport.handleRequest(new Request(req.url, { method: "POST", headers }), { parsedBody: body }));
  } catch (error) {
    return rejected(error, req);
  }
}
