import { addToCart } from "@/server/commerce/cart";
import { addToCartInput } from "@/server/mcp/schemas";
import { respondAs } from "@/server/route";

export function POST(req: Request) {
  return respondAs(req, async (db, user) => addToCart(db, user.id, addToCartInput.parse(await req.json())));
}
