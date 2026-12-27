import { clientIp, rateLimit } from "@/server/rate-limit";
import { respond } from "@/server/route";
import { runAttacks } from "@/server/safety/attacks";

/** Public, so that anyone can check the claims on /safety. One run makes about ten throwaway users and removes them. */
export function POST(req: Request) {
  return respond(async (db) => {
    rateLimit(`safety:${clientIp(req)}`, 10, 10 * 60_000);
    return { results: await runAttacks(db, new URL(req.url).origin) };
  });
}
