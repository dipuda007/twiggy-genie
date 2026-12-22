import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { findTokenUser } from "../auth/tokens";
import { getDb } from "../db/client";
import { DomainError, errorBody, toDomainError } from "../errors";
import { rateLimit } from "../rate-limit";
import { createMcpServer } from "./server";

/** Browser clients such as MCP Inspector need CORS. This is safe because auth is a header, not a cookie. */
export const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, Mcp-Protocol-Version, Mcp-Session-Id, Last-Event-ID",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, WWW-Authenticate",
};

const ARGUMENT_ALIASES: Record<string, string> = { item_id: "dish_id", qty: "quantity" };

/** Accepts `dishId` as well as `dish_id`, since clients written by hand often guess the casing. */
function normalizeArguments(message: unknown): void {
  const params = (message as { method?: string; params?: { arguments?: unknown } } | null)?.params;
  if (!params?.arguments || typeof params.arguments !== "object") return;
  params.arguments = Object.fromEntries(
    Object.entries(params.arguments).map(([key, value]) => {
      const snake = key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
      return [ARGUMENT_ALIASES[snake] ?? snake, value];
    }),
  );
}

function withCors(response: Response): Response {
  for (const [name, value] of Object.entries(CORS_HEADERS)) response.headers.set(name, value);
  return response;
}

function rejected(error: unknown): Response {
  const known = toDomainError(error);
  const unauthorized = known.code === "UNAUTHORIZED";
  const status = unauthorized ? 401 : known.code === "RATE_LIMITED" ? 429 : known.code === "INVALID_INPUT" ? 400 : 500;
  return withCors(
    Response.json(
      { jsonrpc: "2.0", id: null, error: { code: -32000, message: known.message, data: errorBody(known).error } },
      { status, headers: unauthorized ? { "WWW-Authenticate": 'Bearer realm="twiggy"' } : {} },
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
      throw new DomainError("UNAUTHORIZED", "Send a valid MCP token as 'Authorization: Bearer <token>'. See the README.");
    }
    rateLimit(`mcp:${user.id}`, 240, 60_000);

    const body: unknown = await req.json();
    (Array.isArray(body) ? body : [body]).forEach(normalizeArguments);

    // The SDK insists on both types in Accept, which plain HTTP clients often leave out.
    const headers = new Headers(req.headers);
    headers.set("accept", "application/json, text/event-stream");
    headers.set("content-type", "application/json");

    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    await createMcpServer(user.id).connect(transport);
    return withCors(await transport.handleRequest(new Request(req.url, { method: "POST", headers }), { parsedBody: body }));
  } catch (error) {
    return rejected(error);
  }
}
