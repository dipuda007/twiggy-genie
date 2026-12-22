import { clearCart, viewCart } from "@/server/commerce/cart";
import { respondAs } from "@/server/route";

export function GET(req: Request) {
  return respondAs(req, (db, user) => viewCart(db, user.id));
}

export function DELETE(req: Request) {
  return respondAs(req, (db, user) => clearCart(db, user.id));
}
