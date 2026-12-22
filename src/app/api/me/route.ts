import { getProfile, profileView } from "@/server/commerce/profile";
import { respondAs } from "@/server/route";

export function GET(req: Request) {
  return respondAs(req, async (db, user) => ({ user, profile: profileView(await getProfile(db, user.id)) }));
}
