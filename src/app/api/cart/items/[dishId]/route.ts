import { updateCartItem } from "@/server/commerce/cart";
import { updateCartItemInput } from "@/server/mcp/schemas";
import { respondAs } from "@/server/route";

export function PATCH(req: Request, ctx: { params: Promise<{ dishId: string }> }) {
  return respondAs(req, async (db, user) => {
    const { dishId } = await ctx.params;
    const { quantity } = updateCartItemInput.pick({ quantity: true }).parse(await req.json());
    return updateCartItem(db, user.id, updateCartItemInput.parse({ dish_id: dishId, quantity }));
  });
}
