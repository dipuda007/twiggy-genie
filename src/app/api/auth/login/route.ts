import { z } from "zod";
import { startSession } from "@/server/auth/session";
import { logIn } from "@/server/commerce/profile";
import { clientIp, rateLimit } from "@/server/rate-limit";
import { respond } from "@/server/route";

const input = z.object({ email: z.string().max(200).trim().toLowerCase(), password: z.string().max(200) });

export function POST(req: Request) {
  return respond(async (db) => {
    const { email, password } = input.parse(await req.json());
    const ip = clientIp(req);
    rateLimit(`login:${ip}`, 30, 10 * 60_000);
    // Per account and address together, so nobody can lock another person out by guessing.
    rateLimit(`login:${ip}:${email}`, 10, 10 * 60_000);
    const user = await logIn(db, email, password);
    return Response.json({ user }, { headers: { "Set-Cookie": await startSession(user.id) } });
  });
}
