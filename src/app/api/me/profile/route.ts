import { profileInput, profileView, updateProfile } from "@/server/commerce/profile";
import { respondAs } from "@/server/route";

export function PATCH(req: Request) {
  return respondAs(req, async (db, user) => {
    const patch = profileInput.partial().parse(await req.json());
    return { profile: profileView(await updateProfile(db, user.id, patch)) };
  });
}
