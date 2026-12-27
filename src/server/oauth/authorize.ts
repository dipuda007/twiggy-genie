/** The step where the user decides whether an app may order food as them. */
import { lt } from "drizzle-orm";
import { hashSecret, newSecret } from "../auth/tokens";
import type { Db } from "../db/client";
import { oauthCodes } from "../db/schema";
import { type Client, findClient, isRegisteredRedirect } from "./clients";
import { OAuthError } from "./http";
import { isForThisServer, mcpUrl } from "./metadata";

const CODE_LIFETIME_MS = 5 * 60_000;

/** What an app sends along with the user. The consent form posts the same fields back. */
export const REQUEST_FIELDS = ["response_type", "client_id", "redirect_uri", "state", "code_challenge", "code_challenge_method", "resource"] as const;

export type AuthRequest = { client: Client; redirectUri: string; state: string | null; challenge: string };

/** Builds the address that takes the user back to the app. `iss` lets the app check who is answering (RFC 9207). */
function backTo(redirectUri: string, origin: string, answer: Record<string, string | null>): string {
  const url = new URL(redirectUri);
  for (const [name, value] of Object.entries({ ...answer, iss: origin })) if (value !== null) url.searchParams.set(name, value);
  return url.href;
}

/**
 * Checks everything the app sent. An unknown app or address is only reported on our own page: sending
 * the user to an unchecked address would turn this site into a tool for phishing.
 */
export async function readAuthRequest(db: Db, params: URLSearchParams, origin: string): Promise<AuthRequest> {
  const client = await findClient(db, params.get("client_id") ?? "");
  if (!client) throw new OAuthError("invalid_client", "This app is not registered here. Remove it in your client and add it again.");
  const redirectUri = params.get("redirect_uri") ?? (client.redirectUris.length === 1 ? client.redirectUris[0]! : "");
  if (!isRegisteredRedirect(client, redirectUri)) {
    throw new OAuthError("invalid_request", "The app asked to send you to an address that it has not registered.");
  }

  const state = params.get("state");
  const refuse = (error: string, description: string) =>
    new OAuthError(error, description, backTo(redirectUri, origin, { error, error_description: description, state }));
  if (params.get("response_type") !== "code") throw refuse("unsupported_response_type", "Only response_type=code is supported.");
  const challenge = params.get("code_challenge") ?? "";
  if (params.get("code_challenge_method") !== "S256" || !/^[\w-]{43}$/.test(challenge)) {
    throw refuse("invalid_request", "PKCE with code_challenge_method=S256 is required.");
  }
  if (!isForThisServer(params.get("resource"), origin)) {
    throw refuse("invalid_target", `This server only signs users in for ${mcpUrl(origin)}.`);
  }
  return { client, redirectUri, state, challenge };
}

/** The user pressed Allow. Returns the address that hands the app its one-time code. */
export async function allow(db: Db, userId: string, request: AuthRequest, canOrder: boolean, origin: string): Promise<string> {
  const { client, redirectUri, state, challenge } = request;
  const code = newSecret();
  const now = Date.now();
  await db.delete(oauthCodes).where(lt(oauthCodes.expiresAt, new Date(now)));
  await db.insert(oauthCodes).values({
    hash: hashSecret(code),
    clientId: client.id,
    userId,
    redirectUri,
    challenge,
    canOrder,
    expiresAt: new Date(now + CODE_LIFETIME_MS),
  });
  return backTo(redirectUri, origin, { code, state });
}

export function deny({ redirectUri, state }: AuthRequest, origin: string): string {
  return backTo(redirectUri, origin, { error: "access_denied", error_description: "The user did not allow access.", state });
}
