/**
 * The rules engine: turns a parsed message into MCP calls without a language model. It runs
 * when no model is configured or every provider fails, so ordering never depends on one.
 */
import type { CartView } from "../../mcp/schemas";
import type { ToolGate } from "../gate";
import type { Parsed } from "../reader/understand";
import { STARTERS, type Reply, UNREADABLE, reply } from "../replies";
import { reasonOnly } from "../summaries";
import { browse } from "./browse";
import { removeLines, setQuantity, swapLines } from "./edit";
import { orderFood } from "./order";

export async function runRules(gate: ToolGate, cart: CartView, parsed: Parsed, mayAsk: boolean): Promise<Reply> {
  // Reached when a model was meant to read the message and failed.
  if (parsed.unread) return reply(UNREADABLE);
  const { intent, request, change } = parsed;
  if (cart.items.length > 0) {
    if (intent === "set_quantity") return setQuantity(gate, cart, parsed);
    if (intent === "swap") return swapLines(gate, cart, parsed);
    if (intent === "remove") return removeLines(gate, cart, parsed);
  }
  if (intent === "browse") return browse(gate, request);
  if (intent === "usual") return orderUsual(gate, request.quantity ?? 1);
  if (intent === "ask_other") {
    return reply("I can only help with food: finding dishes, ordering them and following your order. What would you like to eat?", STARTERS);
  }
  // "Make it two" on an empty cart, when Genie already asked "two of what?"
  const quantity = request.quantity ?? (change && "to" in change ? change.to : null);
  return orderFood(gate, { ...request, quantity }, mayAsk);
}

async function orderUsual(gate: ToolGate, quantity: number): Promise<Reply> {
  const profile = await gate.call("get_profile");
  const usual = profile.ok ? profile.data.usual_dishes[0] : undefined;
  if (!usual) return reply("I do not know your usual yet, because you have no past orders. What would you like?", STARTERS);
  const menu = await gate.call("get_menu", { restaurant_id: usual.restaurant_id });
  const dish = menu.ok ? menu.data.dishes.find((d) => d.dish_id === usual.dish_id) : undefined;
  if (!dish?.orderable) {
    const why = dish?.blocked_reasons[0] ?? "It is not on the menu right now.";
    return reply(`Your usual is ${usual.name} from ${usual.restaurant_name}, but I cannot order it. ${why} What else would you like?`);
  }
  const elsewhere = gate.cart?.restaurant && gate.cart.restaurant.restaurant_id !== usual.restaurant_id;
  const added = await gate.call("add_to_cart", { dish_id: usual.dish_id, quantity, replace_cart: elsewhere || null });
  if (!added.ok) return reply(`I could not add your usual, ${usual.name}. ${reasonOnly(added.error.message)}`);
  return reply(`Your usual, ${usual.name} from ${usual.restaurant_name}.`);
}
