import { getMenu } from "@/server/commerce/search";
import { menuInput } from "@/server/mcp/schemas";
import { respondAs } from "@/server/route";

export function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return respondAs(req, async (db, user) => {
    const { id } = await ctx.params;
    return getMenu(db, user.id, menuInput.parse({ restaurant_id: id }));
  });
}
