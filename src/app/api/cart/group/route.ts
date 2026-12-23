import { closeGroup, openGroup } from "@/server/commerce/group";
import { respondAs } from "@/server/route";

/** Opens the link for friends. Calling it again returns the same link. */
export function POST(req: Request) {
  return respondAs(req, async (db, user) => (await openGroup(db, user.id)).cart);
}

export function DELETE(req: Request) {
  return respondAs(req, (db, user) => closeGroup(db, user.id));
}
