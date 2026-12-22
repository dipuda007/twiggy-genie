import { startSession } from "@/server/auth/session";
import { signUp, signupInput } from "@/server/commerce/profile";
import { clientIp, rateLimit } from "@/server/rate-limit";
import { respond } from "@/server/route";

export function POST(req: Request) {
  return respond(async (db) => {
    rateLimit(`signup:${clientIp(req)}`, 20, 60 * 60_000);
    const user = await signUp(db, signupInput.parse(await req.json()));
    return Response.json({ user }, { status: 201, headers: { "Set-Cookie": await startSession(user.id) } });
  });
}
