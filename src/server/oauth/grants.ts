/** What an app gets for a one-time code, and later for a refresh token. */
import { createHash } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { hashSecret, newSecret } from "../auth/tokens";
import type { Db } from "../db/client";
import { oauthClients, oauthCodes, tokens } from "../db/schema";
import { newId } from "../ids";
import { OAuthError } from "./http";
import { isForThisServer, mcpUrl } from "./metadata";

const ACCESS_SECONDS = 60 * 60;
/** Counted from the last refresh, so an app in use stays connected. */
const REFRESH_DAYS = 60;

function newPair() {
  const access = newSecret();
  const refresh = newSecret();
  return {
    row: {
      hash: hashSecret(access),
      expiresAt: new Date(Date.now() + ACCESS_SECONDS * 1000),
      refreshHash: hashSecret(refresh),
      refreshExpiresAt: new Date(Date.now() + REFRESH_DAYS * 86_400_000),
    },
    answer: { access_token: access, token_type: "Bearer", expires_in: ACCESS_SECONDS, refresh_token: refresh },
  };
}

const invalid = (description: string) => new OAuthError("invalid_grant", description);

async function useCode(db: Db, form: URLSearchParams) {
  // Deleting first makes the code work once, even if two requests arrive together or the next checks fail.
  const [code] = await db.delete(oauthCodes).where(eq(oauthCodes.hash, hashSecret(form.get("code") ?? ""))).returning();
  if (!code || code.expiresAt < new Date()) throw invalid("The code is wrong, used or expired.");
  if (code.clientId !== form.get("client_id")) throw invalid("The code was issued to another app.");
  if (code.redirectUri !== (form.get("redirect_uri") ?? code.redirectUri)) throw invalid("The redirect address differs from the first request.");
  const proof = createHash("sha256").update(form.get("code_verifier") ?? "").digest("base64url");
  if (proof !== code.challenge) throw invalid("The code_verifier does not fit the code_challenge.");

  const [client] = await db.select({ name: oauthClients.name }).from(oauthClients).where(eq(oauthClients.id, code.clientId));
  const { row, answer } = newPair();
  await db.insert(tokens).values({ ...row, id: newId("tok"), userId: code.userId, kind: "mcp", label: client!.name, clientId: code.clientId, canOrder: code.canOrder });
  return answer;
}

async function useRefreshToken(db: Db, form: URLSearchParams) {
  const old = hashSecret(form.get("refresh_token") ?? "");
  const { row, answer } = newPair();
  // One statement, so of two requests with the same token only one can win.
  const renewed = await db
    .update(tokens)
    .set({ ...row, usedRefreshHash: old })
    .where(and(eq(tokens.refreshHash, old), eq(tokens.clientId, form.get("client_id") ?? ""), gt(tokens.refreshExpiresAt, new Date())))
    .returning({ id: tokens.id });
  if (renewed.length > 0) return answer;
  // A token that was already used has two owners now. Nobody can tell which is the thief, so both lose access.
  await db.delete(tokens).where(eq(tokens.usedRefreshHash, old));
  throw invalid("The refresh token is wrong, used or expired. Please connect again.");
}

export async function grantTokens(db: Db, form: URLSearchParams, origin: string) {
  if (!isForThisServer(form.get("resource"), origin)) {
    throw new OAuthError("invalid_target", `Tokens from here only work for ${mcpUrl(origin)}.`);
  }
  switch (form.get("grant_type")) {
    case "authorization_code":
      return useCode(db, form);
    case "refresh_token":
      return useRefreshToken(db, form);
    default:
      throw new OAuthError("unsupported_grant_type", "Use authorization_code or refresh_token.");
  }
}
