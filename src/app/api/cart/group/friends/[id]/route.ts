import { removeFriend } from "@/server/commerce/group";
import { respondAs } from "@/server/route";

export function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return respondAs(req, async (db, user) => removeFriend(db, user.id, (await ctx.params).id));
}
