import { setFriendItem, viewGroup } from "@/server/commerce/group";
import { readFriendCookie } from "@/server/friend-cookie";
import { updateCartItemInput } from "@/server/mcp/schemas";
import { rateLimit } from "@/server/rate-limit";
import { respond } from "@/server/route";

/** Sets how many of a dish this friend wants. 0 removes it. */
export function PUT(req: Request, ctx: { params: Promise<{ code: string; dishId: string }> }) {
  return respond(async (db) => {
    const { code, dishId } = await ctx.params;
    rateLimit(`group:${code}`, 240, 60_000);
    const { quantity } = updateCartItemInput.pick({ quantity: true }).parse(await req.json());
    const secret = readFriendCookie(req);
    await setFriendItem(db, code, secret, updateCartItemInput.parse({ dish_id: dishId, quantity }));
    return viewGroup(db, code, secret);
  });
}
