/** How an MCP client finds out where to send its user. RFC 9728 for the resource, RFC 8414 for the sign-in server. */

/** The address the client really used. Behind a proxy, req.url may hold an internal one. */
export function originOf(headers: Headers, fallback = "http://localhost"): string {
  const host = headers.get("x-forwarded-host") ?? headers.get("host");
  return host ? `${headers.get("x-forwarded-proto")?.split(",")[0] ?? "http"}://${host}` : new URL(fallback).origin;
}

export const mcpUrl = (origin: string) => `${origin}/mcp`;

/**
 * False when a client wants a token for some other server. That server could have named this one as
 * its sign-in page, and a token for us must never end up there. Old clients name no server at all.
 */
export function isForThisServer(resource: string | null, origin: string): boolean {
  return !resource || [mcpUrl(origin), origin].includes(resource.replace(/\/$/, ""));
}

export const resourceMetadataUrl = (origin: string) => `${origin}/.well-known/oauth-protected-resource/mcp`;

export function resourceMetadata(origin: string) {
  return {
    resource: mcpUrl(origin),
    resource_name: "Twiggy Genie",
    authorization_servers: [origin],
    bearer_methods_supported: ["header"],
  };
}

export function serverMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/oauth/token`,
    registration_endpoint: `${origin}/oauth/register`,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    // Apps on a user's device cannot keep a secret, so there is none. PKCE protects the code instead.
    token_endpoint_auth_methods_supported: ["none"],
    code_challenge_methods_supported: ["S256"],
    authorization_response_iss_parameter_supported: true,
  };
}
