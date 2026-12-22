import { cancelOrder } from "@/server/commerce/orders";
import { respondAs } from "@/server/route";

export function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return respondAs(req, async (db, user) => cancelOrder(db, user.id, (await ctx.params).id));
}
