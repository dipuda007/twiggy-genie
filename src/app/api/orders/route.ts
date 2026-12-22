import { placeOrder } from "@/server/commerce/checkout";
import { listOrders } from "@/server/commerce/orders";
import { placeOrderInput } from "@/server/mcp/schemas";
import { respondAs } from "@/server/route";

export function GET(req: Request) {
  return respondAs(req, async (db, user) => ({ orders: await listOrders(db, user.id) }));
}

export function POST(req: Request) {
  return respondAs(req, async (db, user) => {
    const { confirmation_id } = placeOrderInput.parse(await req.json());
    return placeOrder(db, user.id, confirmation_id);
  });
}
