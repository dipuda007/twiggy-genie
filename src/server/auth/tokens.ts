import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, isNotNull, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { tokens, users } from "../db/schema";
import { newId } from "../ids";

type TokenKind = "session" | "mcp";
const LIFETIME_DAYS: Record<TokenKind, number> = { session: 14, mcp: 60 };

export interface AuthedUser {
  id: string;
  name: string;
  email: string;
}

/** Tokens are 256-bit random values, so a fast hash is enough; there is nothing to brute-force. */
export function hashSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

export function newSecret(): string {
  return `twg_${randomBytes(32).toString("base64url")}`;
}

/** Returns the secret once. Only its hash is stored. */
export async function issueToken(db: Db, userId: string, kind: TokenKind, label: string, canOrder = true) {
  const token = newSecret();
  const id = newId("tok");
  const expiresAt = new Date(Date.now() + LIFETIME_DAYS[kind] * 86_400_000);
  await db.insert(tokens).values({ id, userId, kind, label, hash: hashSecret(token), canOrder, expiresAt });
  return { id, label, token, expiresAt };
}

/** `kind` is part of the lookup, so a web session cookie never works as an MCP token or the reverse. */
export async function findTokenUser(db: Db, secret: string, kind: TokenKind): Promise<(AuthedUser & { canOrder: boolean }) | null> {
  const [row] = await db
    .select({ id: users.id, name: users.name, email: users.email, canOrder: tokens.canOrder })
    .from(tokens)
    .innerJoin(users, eq(users.id, tokens.userId))
    .where(and(eq(tokens.hash, hashSecret(secret)), eq(tokens.kind, kind), gt(tokens.expiresAt, new Date())));
  return row ?? null;
}

export async function listMcpTokens(db: Db, userId: string) {
  return db
    .select({
      id: tokens.id,
      label: tokens.label,
      createdAt: tokens.createdAt,
      isApp: isNotNull(tokens.clientId),
      canOrder: tokens.canOrder,
      // The short-lived access token of an app renews itself until this date.
      expiresAt: sql<Date>`coalesce(${tokens.refreshExpiresAt}, ${tokens.expiresAt})`.mapWith(tokens.expiresAt),
    })
    .from(tokens)
    .where(and(eq(tokens.userId, userId), eq(tokens.kind, "mcp")))
    .orderBy(desc(tokens.createdAt));
}

export async function revokeMcpToken(db: Db, userId: string, tokenId: string): Promise<boolean> {
  const gone = await db
    .delete(tokens)
    .where(and(eq(tokens.id, tokenId), eq(tokens.userId, userId), eq(tokens.kind, "mcp")))
    .returning({ id: tokens.id });
  return gone.length > 0;
}

export async function revokeSession(db: Db, secret: string): Promise<void> {
  await db.delete(tokens).where(and(eq(tokens.hash, hashSecret(secret)), eq(tokens.kind, "session")));
}
