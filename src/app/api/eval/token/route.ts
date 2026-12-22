import { issueToken } from "@/server/auth/tokens";
import { createGuest, evalProfileInput } from "@/server/commerce/profile";
import { clientIp, rateLimit } from "@/server/rate-limit";
import { respond } from "@/server/route";

/** Creates a fresh user with the given profile. Public by design: the brief's tests call it. */
export function POST(req: Request) {
  return respond(async (db) => {
    rateLimit(`eval:${clientIp(req)}`, 120, 60_000);
    const profile = evalProfileInput.parse(await req.json());
    const userId = await createGuest(db, "Test user", profile);
    const { token } = await issueToken(db, userId, "mcp", "eval");
    return { token };
  });
}
