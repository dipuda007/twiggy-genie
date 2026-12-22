import { previewOrder } from "@/server/commerce/checkout";
import { respondAs } from "@/server/route";

export function POST(req: Request) {
  return respondAs(req, (db, user) => previewOrder(db, user.id));
}
