/**
 * The rules engine: turns a parsed message into MCP calls without a language model. It runs
 * when no model is configured or every provider fails, so ordering never depends on one.
 */
import type { CartView } from "../mcp/schemas";
import type { ToolGate } from "./gate";
import { STARTERS, type Reply, orderStatusText, questionFor, reply } from "./replies";
import { forUser } from "./summaries";
import { removeLine, setQuantity, swapLine } from "./rules-edit";
import { browse, orderFood } from "./rules-order";
import { forgetOrderLimits } from "./state";
import type { Parsed } from "./understand";

export async function runRules(gate: ToolGate, cart: CartView, parsed: Parsed, mayAsk: boolean): Promise<Reply> {
  const empty = cart.items.length === 0;
  if (parsed.reply === "yes") {
    if (empty) return questionFor("nothing_specific", parsed, cart, gate.state.stated);
    return reply("Nothing is waiting for a yes, so here is your cart again.");
  }
  switch (parsed.intent) {
    case "order":
      return orderFood(gate, parsed.request, mayAsk);
    case "browse":
      return browse(gate, parsed.request);
    case "set_quantity": {
      if (!empty) return setQuantity(gate, cart, parsed);
      const quantity = parsed.change && "to" in parsed.change ? parsed.change.to : null;
      return orderFood(gate, { ...parsed.request, quantity }, mayAsk);
    }
    case "swap":
      return empty ? orderFood(gate, parsed.request, mayAsk) : swapLine(gate, cart, parsed);
    case "remove":
      return removeLine(gate, cart, parsed);
    case "clear_cart":
      return startOver(gate);
    case "show_cart":
      return empty ? reply("Your cart is empty. What would you like to eat?", STARTERS) : reply("Here is your cart.");
    case "track_order":
      return trackOrder(gate);
    case "cancel_order":
      return cancelLatestOrder(gate);
    case "usual":
      return orderUsual(gate, parsed.request.quantity ?? 1);
  }
}

async function startOver(gate: ToolGate): Promise<Reply> {
  const cleared = await gate.call("clear_cart");
  if (!cleared.ok) return reply(forUser(cleared.error.message));
  gate.state.stated = forgetOrderLimits(gate.state.stated);
  return reply("Your cart is empty and the price and time limits are gone. What would you like?", STARTERS);
}

async function trackOrder(gate: ToolGate): Promise<Reply> {
  const order = await gate.call("track_order");
  if (!order.ok) return reply("You have not ordered anything yet.", STARTERS);
  return reply(orderStatusText(order.data), order.data.can_cancel ? ["Cancel my order"] : []);
}

async function cancelLatestOrder(gate: ToolGate): Promise<Reply> {
  const latest = await gate.call("track_order");
  if (!latest.ok) return reply("You have no order to cancel.");
  if (latest.data.status === "CANCELLED") return reply("Your last order is already cancelled.");
  if (!latest.data.can_cancel) return reply(`${orderStatusText(latest.data)} It can no longer be cancelled.`);
  const cancelled = await gate.call("cancel_order", { order_id: latest.data.order_id });
  if (!cancelled.ok) return reply(forUser(cancelled.error.message));
  return reply(`Your order from ${cancelled.data.restaurant.name} is cancelled.`);
}

async function orderUsual(gate: ToolGate, quantity: number): Promise<Reply> {
  const profile = await gate.call("get_profile");
  const usual = profile.ok ? profile.data.usual_dishes[0] : undefined;
  if (!usual) return reply("I do not know your usual yet, because you have no past orders. What would you like?", STARTERS);
  const menu = await gate.call("get_menu", { restaurant_id: usual.restaurant_id });
  const dish = menu.ok ? menu.data.dishes.find((d) => d.dish_id === usual.dish_id) : undefined;
  if (!dish?.orderable) {
    const why = dish?.blocked_reasons[0] ?? "It is not on the menu right now.";
    return reply(`Your usual is ${usual.name} from ${usual.restaurant_name}, but I cannot order it. ${forUser(why)} What else?`);
  }
  const elsewhere = gate.cart?.restaurant && gate.cart.restaurant.restaurant_id !== usual.restaurant_id;
  const added = await gate.call("add_to_cart", { dish_id: usual.dish_id, quantity, replace_cart: elsewhere || null });
  if (!added.ok) return reply(`I could not add your usual, ${usual.name}. ${forUser(added.error.message)}`);
  return reply(`Your usual, ${usual.name} from ${usual.restaurant_name}.`);
}
