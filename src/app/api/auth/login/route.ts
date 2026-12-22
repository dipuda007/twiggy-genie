import { z } from "zod";
import { startSession } from "@/server/auth/session";
import { logIn } from "@/server/commerce/profile";
import { clientIp, rateLimit } from "@/server/rate-limit";
import { respond } from "@/server/route";

const input = z.object({ email: z.string().max(200), password: z.string().max(200) });

export function POST(req: Request) {
  return respond(async (db) => {
    const { email, password } = input.parse(await req.json());
    rateLimit(`login:${clientIp(req)}`, 30, 10 * 60_000);
    rateLimit(`login:${email.toLowerCase()}`, 10, 10 * 60_000);
    const user = await logIn(db, email, password);
    return Response.json({ user }, { headers: { "Set-Cookie": await startSession(user.id) } });
  });
}
