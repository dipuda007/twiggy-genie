import { registerClient } from "@/server/oauth/clients";
import { allowCors, oauthRespond } from "@/server/oauth/http";
import { clientIp, rateLimit } from "@/server/rate-limit";

export function POST(req: Request) {
  return oauthRespond(async (db) => {
    // Hosted assistants register from a few shared addresses, so this cannot be tight.
    rateLimit(`oauth-register:${clientIp(req)}`, 120, 60 * 60_000);
    return registerClient(db, await req.json());
  }, 201);
}
export const OPTIONS = allowCors;
