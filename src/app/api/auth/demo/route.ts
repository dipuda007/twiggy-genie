import { startSession } from "@/server/auth/session";
import { createGuest } from "@/server/commerce/profile";
import { clientIp, rateLimit } from "@/server/rate-limit";
import { respond } from "@/server/route";

/** Every visitor gets an account of their own, so two people trying the demo never share a cart. */
export function POST(req: Request) {
  return respond(async (db) => {
    rateLimit(`demo:${clientIp(req)}`, 30, 60 * 60_000);
    const userId = await createGuest(db, "Demo user", { diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 });
    return Response.json({ ok: true }, { status: 201, headers: { "Set-Cookie": await startSession(userId) } });
  });
}
