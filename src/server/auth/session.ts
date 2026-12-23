import { getDb } from "../db/client";
import { DomainError } from "../errors";
import { type AuthedUser, findTokenUser, issueToken } from "./tokens";

const SESSION_COOKIE = "twiggy_session";

export function readCookie(req: Request, wanted: string): string | null {
  const cookies = req.headers.get("cookie") ?? "";
  for (const part of cookies.split(";")) {
    const [name, ...value] = part.trim().split("=");
    if (name === wanted) return value.join("=");
  }
  return null;
}

/** HttpOnly keeps scripts away from the cookie; SameSite=Lax blocks cross-site form posts. */
export function secretCookie(name: string, value: string, path: string, maxAgeSeconds: number): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${name}=${value}; Path=${path}; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`;
}

export function readSessionCookie(req: Request): string | null {
  return readCookie(req, SESSION_COOKIE);
}

export function sessionCookie(value: string, maxAgeSeconds: number): string {
  return secretCookie(SESSION_COOKIE, value, "/", maxAgeSeconds);
}

export async function startSession(userId: string): Promise<string> {
  const { token, expiresAt } = await issueToken(await getDb(), userId, "session", "web");
  return sessionCookie(token, Math.floor((expiresAt.getTime() - Date.now()) / 1000));
}

export async function requireUser(req: Request): Promise<AuthedUser> {
  const secret = readSessionCookie(req);
  const user = secret ? await findTokenUser(await getDb(), secret, "session") : null;
  if (!user) throw new DomainError("UNAUTHORIZED", "Please log in first.");
  return user;
}
