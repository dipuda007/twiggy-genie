import { getRide } from "@/server/commerce/ride";
import { respondAs } from "@/server/route";

/** For the map on the order card. It is not part of the MCP tools, because no assistant needs coordinates. */
export function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return respondAs(req, async (db, user) => getRide(db, user.id, (await ctx.params).id));
}
