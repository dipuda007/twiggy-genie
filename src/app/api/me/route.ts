import { listOrders } from "@/server/commerce/orders";
import { getProfile, profileView } from "@/server/commerce/profile";
import { respondAs } from "@/server/route";

export function GET(req: Request) {
  return respondAs(req, async (db, user) => {
    const [profile, orders] = await Promise.all([getProfile(db, user.id), listOrders(db, user.id)]);
    return { user: { id: user.id, name: user.name, email: user.email }, profile: profileView(profile), has_orders: orders.length > 0 };
  });
}
