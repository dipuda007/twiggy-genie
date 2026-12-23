/** What happens to a placed order. Cancelling cannot be undone, so no model takes part in it. */
import type { CartView } from "../../mcp/schemas";
import type { ToolGate } from "../gate";
import { STARTERS, type Reply, nothingOrdered, orderStatusText, reply } from "../replies";
import { reasonOnly } from "../summaries";

export async function trackOrder(gate: ToolGate): Promise<Reply> {
  const order = await gate.call("track_order");
  if (!order.ok) return reply("You have not ordered anything yet.", STARTERS);
  return reply(orderStatusText(order.data), order.data.can_cancel ? ["Cancel my order"] : []);
}

export async function cancelOrder(gate: ToolGate, orderId: string): Promise<Reply> {
  const cancelled = await gate.call("cancel_order", { order_id: orderId });
  if (!cancelled.ok) return reply(reasonOnly(cancelled.error.message));
  return reply(`Your order from ${cancelled.data.restaurant.name} is cancelled.`);
}

/** "Cancel my order", said plainly. */
export async function cancelLatestOrder(gate: ToolGate, cart: CartView): Promise<Reply> {
  const latest = await gate.call("track_order");
  if (gate.state.pending) {
    // "My order" may mean the open bill, so an order that was placed needs its own yes.
    if (latest.ok && latest.data.can_cancel) return askToCancel(gate);
    gate.state.pending = null;
    return nothingOrdered(cart);
  }
  if (!latest.ok) return reply("You have no order to cancel.");
  if (latest.data.status === "CANCELLED") return reply("Your last order is already cancelled.");
  if (!latest.data.can_cancel) return reply(`${orderStatusText(latest.data)} It can no longer be cancelled.`);
  return cancelOrder(gate, latest.data.order_id);
}

/** "How do I cancel?" and "can you cancel it?" are questions, so they get an answer and need a yes. */
export async function askToCancel(gate: ToolGate): Promise<Reply> {
  const latest = await gate.call("track_order");
  const rule = "An order can be cancelled until the kitchen starts cooking.";
  if (!latest.ok) return reply(`${rule} You have not ordered anything yet, so there is nothing to cancel.`);
  const status = orderStatusText(latest.data);
  if (!latest.data.can_cancel) return reply(`${rule} ${status}`);
  // One yes must not mean two things, so an open bill has to be asked for again.
  gate.state.pending = null;
  gate.state.question = { kind: "cancel_order", order_id: latest.data.order_id };
  return reply(`${rule} ${status} Should I cancel it now?`, ["Yes", "No"]);
}

/** "Please don't cancel my order" */
export async function keepOrder(gate: ToolGate): Promise<Reply> {
  const { text, quickReplies } = await trackOrder(gate);
  return reply(`Nothing was cancelled. ${text}`, quickReplies);
}
