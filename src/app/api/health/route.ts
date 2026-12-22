import { count } from "drizzle-orm";
import { dishes } from "@/server/db/schema";
import { respond } from "@/server/route";

export const dynamic = "force-dynamic";

/** Also called by a daily cron, which keeps a free-tier database from being paused. */
export function GET() {
  return respond(async (db) => {
    const [row] = await db.select({ n: count() }).from(dishes);
    return { ok: true, dishes: row?.n ?? 0 };
  });
}
