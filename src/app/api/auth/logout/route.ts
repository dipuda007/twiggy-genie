import { readSessionCookie, sessionCookie } from "@/server/auth/session";
import { revokeSession } from "@/server/auth/tokens";
import { respond } from "@/server/route";

export function POST(req: Request) {
  return respond(async (db) => {
    const secret = readSessionCookie(req);
    if (secret) await revokeSession(db, secret);
    return Response.json({ ok: true }, { headers: { "Set-Cookie": sessionCookie("", 0) } });
  });
}
