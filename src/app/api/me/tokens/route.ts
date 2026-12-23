import { z } from "zod";
import { issueToken, listMcpTokens } from "@/server/auth/tokens";
import { rateLimit } from "@/server/rate-limit";
import { respondAs } from "@/server/route";

export function GET(req: Request) {
  return respondAs(req, async (db, user) => {
    const rows = await listMcpTokens(db, user.id);
    return {
      tokens: rows.map((t) => ({ id: t.id, label: t.label, is_app: t.isApp, created_at: t.createdAt, expires_at: t.expiresAt })),
    };
  });
}

const input = z.object({ label: z.string().trim().min(1).max(60) });

export function POST(req: Request) {
  return respondAs(req, async (db, user) => {
    rateLimit(`tokens:${user.id}`, 20, 60 * 60_000);
    const { label } = input.parse(await req.json());
    const issued = await issueToken(db, user.id, "mcp", label);
    return { id: issued.id, label, token: issued.token, expires_at: issued.expiresAt };
  }, { status: 201 });
}
