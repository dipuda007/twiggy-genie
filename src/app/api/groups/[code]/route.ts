import { viewGroup } from "@/server/commerce/group";
import { readFriendCookie } from "@/server/friend-cookie";
import { respond } from "@/server/route";

/** What a friend sees behind the link. Needs no login. */
export function GET(req: Request, ctx: { params: Promise<{ code: string }> }) {
  return respond(async (db) => viewGroup(db, (await ctx.params).code, readFriendCookie(req)));
}
