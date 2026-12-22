import { getOrder } from "@/server/commerce/orders";
import { respondAs } from "@/server/route";

export function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return respondAs(req, async (db, user) => getOrder(db, user.id, (await ctx.params).id));
}
