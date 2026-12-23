import { friendInput, saveFriend, viewGroup } from "@/server/commerce/group";
import { friendCookie, readFriendCookie } from "@/server/friend-cookie";
import { clientIp, rateLimit } from "@/server/rate-limit";
import { respond } from "@/server/route";

/** Joins the group order, or changes the name, diet and allergies of a friend who is in it. */
export function PUT(req: Request, ctx: { params: Promise<{ code: string }> }) {
  return respond(async (db) => {
    rateLimit(`group-join:${clientIp(req)}`, 60, 60 * 60_000);
    const { code } = await ctx.params;
    const known = readFriendCookie(req);
    const fresh = await saveFriend(db, code, known, friendInput.parse(await req.json()));
    const view = await viewGroup(db, code, fresh ?? known);
    return Response.json(view, fresh ? { status: 201, headers: { "Set-Cookie": friendCookie(code, fresh) } } : {});
  });
}
