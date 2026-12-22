/** Rules engine: changing what is already in the cart. */
import { MAX_QTY_PER_DISH } from "../domain/guards";
import type { CartView } from "../mcp/schemas";
import { type Choice, baseName, choicesFromMenu, nameWords, rank, similarity } from "./dish-choice";
import type { ToolGate } from "./gate";
import { type CartLine, matchingLines } from "./policy";
import { type Reply, reply } from "./replies";
import { forUser, rupees } from "./summaries";
import { orderFood } from "./rules-order";
import type { Parsed } from "./understand";

/** The line meant by the user. If the question was already asked once, the newest match wins. */
function chosenLine(cart: CartView, target: string[]): CartLine | undefined {
  return matchingLines(cart, target).at(-1) ?? cart.items.at(-1);
}

export async function setQuantity(gate: ToolGate, cart: CartView, parsed: Parsed): Promise<Reply> {
  const line = chosenLine(cart, parsed.target);
  if (!line || !parsed.change) return reply("Your cart is empty.");
  const quantity = "to" in parsed.change ? parsed.change.to : line.quantity + parsed.change.by;
  if (quantity > MAX_QTY_PER_DISH) return reply(`One order can have at most ${MAX_QTY_PER_DISH} of a dish.`);
  const updated = await gate.call("update_cart_item", { dish_id: line.dish_id, quantity });
  if (!updated.ok) return reply(forUser(updated.error.message));
  return reply(quantity === 0 ? `Removed ${line.name}.` : `Done, ${line.name} is now ${quantity}.`);
}

export async function removeLine(gate: ToolGate, cart: CartView, parsed: Parsed): Promise<Reply> {
  const line = chosenLine(cart, parsed.target);
  if (!line) return reply("Your cart is already empty.");
  const updated = await gate.call("update_cart_item", { dish_id: line.dish_id, quantity: 0 });
  if (!updated.ok) return reply(forUser(updated.error.message));
  const empty = updated.data.items.length === 0;
  return reply(`Removed ${line.name}.${empty ? " Your cart is empty now. What would you like instead?" : ""}`);
}

/** Replaces one line with a similar dish from the same restaurant. */
export async function swapLine(gate: ToolGate, cart: CartView, parsed: Parsed): Promise<Reply> {
  const line = chosenLine(cart, parsed.target);
  const place = cart.restaurant;
  if (!line || !place) return reply("Your cart is empty, so there is nothing to swap.");
  const menu = await gate.call("get_menu", { restaurant_id: place.restaurant_id, only_orderable: true });
  if (!menu.ok) return reply(forUser(menu.error.message));

  const [replacement] = replacementsFor(line, choicesFromMenu(menu.data), parsed, gate, cart);
  if (!replacement) {
    // The new dish may exist elsewhere. With nothing else in the cart, moving restaurant loses nothing.
    if (parsed.request.items.length > 0 && cart.items.length === 1) return orderFood(gate, parsed.request, false);
    return reply(`${place.name} has nothing ${describeWish(parsed, line)}, so I left your cart as it was.`);
  }

  // Removing first keeps the total under a stated limit while both dishes would be too much.
  const removed = await gate.call("update_cart_item", { dish_id: line.dish_id, quantity: 0 });
  if (!removed.ok) return reply(forUser(removed.error.message));
  const { dish } = replacement;
  const added = await gate.call("add_to_cart", { dish_id: dish.dish_id, quantity: line.quantity });
  if (!added.ok) return reply(`I removed ${line.name} but could not add ${dish.name}. ${forUser(added.error.message)}`);
  const describe = (name: string, spice: number, price: number) => `${name} (spice ${spice}/5, ${rupees(price)})`;
  const before = describe(line.name, line.spice_level, line.unit_price);
  return reply(`Swapped ${before} for ${describe(dish.name, dish.spice_level, dish.price)}.`);
}

function describeWish({ request }: Parsed, line: CartLine): string {
  if (request.compare === "milder") return `milder than ${line.name} (spice ${line.spice_level}/5)`;
  if (request.compare === "cheaper") return `similar that is cheaper than ${line.name} (${rupees(line.unit_price)})`;
  return `to replace ${line.name}`;
}

function replacementsFor(line: CartLine, menu: Choice[], parsed: Parsed, gate: ToolGate, cart: CartView): Choice[] {
  const { request, target } = parsed;
  const wanted = request.items[0]?.words ?? [];
  const { maxTotal } = gate.state.stated;
  const spare = maxTotal === null ? Infinity : maxTotal - (cart.total - line.line_total);

  const fits = rank(menu, wanted, request).filter(({ dish }) => {
    if (cart.items.some((i) => i.dish_id === dish.dish_id)) return false;
    if (request.compare === "milder" && dish.spice_level >= line.spice_level) return false;
    if (request.compare === "cheaper" && dish.price >= line.unit_price) return false;
    if (request.spice === "spicy" && dish.spice_level < 4) return false;
    if (request.spice === "mild" && request.compare === null && dish.spice_level > 2) return false;
    return dish.price * line.quantity <= spare && wanted.every((word) => nameWords(dish.name).includes(word));
  });

  if (wanted.length > 0) return fits;
  // "Swap the paneer for something else" means no paneer. "Make it less spicy" means the same dish, milder.
  const different = fits.filter(({ dish }) => !target.every((word) => nameWords(dish.name).includes(word)));
  const pool = target.length > 0 ? different : fits;
  const likeness = ({ dish }: Choice) =>
    similarity(nameWords(baseName(line.name)), dish.name) + (dish.veg_type === line.veg_type ? 0.5 : 0);
  return pool.sort((a, b) => likeness(b) - likeness(a));
}
