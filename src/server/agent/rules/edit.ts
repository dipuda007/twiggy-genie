/** Rules engine: changing what is already in the cart. */
import { MAX_QTY_PER_DISH } from "../../domain/guards";
import type { CartView } from "../../mcp/schemas";
import { type CartLine, isCalled, matchingLines, nameWords } from "../cart-lines";
import { type Choice, baseName, choicesFromMenu, rank, similarity } from "../dish-choice";
import type { ToolGate } from "../gate";
import type { QuantityChange } from "../reader/cart-edit";
import type { FoodRequest } from "../reader/food-request";
import type { Parsed } from "../reader/understand";
import { type Reply, reply } from "../replies";
import { reasonOnly, rupees } from "../summaries";
import { addFromSameRestaurant, addOthers } from "./add";
import { TOO_MANY, orderFood } from "./order";

/** The lines meant by the user. If the question was already asked once, the newest match wins. */
function chosenLines(cart: CartView, targets: string[]): CartLine[] {
  if (targets.length === 0) return cart.items.slice(-1);
  return [...new Set(targets.flatMap((phrase) => matchingLines(cart, phrase).slice(-1)))];
}

const notThere = (targets: string[]) => reply(`I do not see ${targets.join(" or ")} in your cart, so I left it as it was.`);
const namesOf = (lines: CartLine[]) => lines.map((line) => line.name).join(" and ");

async function setLines(gate: ToolGate, lines: CartLine[], quantity: number): Promise<void> {
  for (const { dish_id } of lines) {
    const updated = await gate.call("update_cart_item", { dish_id, quantity });
    if (!updated.ok) throw new Error(updated.error.message);
  }
}

function newQuantity(line: CartLine, change: QuantityChange): number {
  if ("to" in change) return change.to;
  return Math.max(0, "by" in change ? line.quantity + change.by : line.quantity * change.times);
}

export async function setQuantity(gate: ToolGate, cart: CartView, { targets, change, request }: Parsed): Promise<Reply> {
  const lines = chosenLines(cart, targets);
  if (lines.length === 0 || !change) return notThere(targets);
  const wanted = lines.map((line) => ({ line, quantity: newQuantity(line, change) }));
  if (wanted.some(({ quantity }) => quantity > MAX_QTY_PER_DISH)) return reply(TOO_MANY);
  for (const { line, quantity } of wanted) await setLines(gate, [line], quantity);
  const done = wanted.map(({ line, quantity }) => (quantity === 0 ? `Removed ${line.name}.` : `Done, ${line.name} is now ${quantity}.`));
  return thenAdd(gate, done.join(" "), request);
}

export async function removeLines(gate: ToolGate, cart: CartView, { targets, request }: Parsed): Promise<Reply> {
  const lines = chosenLines(cart, targets);
  if (lines.length === 0) return notThere(targets);
  await setLines(gate, lines, 0);
  return thenAdd(gate, `Removed ${namesOf(lines)}.`, request);
}

/** The second half of "remove the dosa and add a vada". */
async function thenAdd(gate: ToolGate, done: string, request: FoodRequest): Promise<Reply> {
  const empty = !gate.cart?.restaurant;
  if (request.items.length > 0) {
    const added = empty ? await orderFood(gate, request, true) : await addFromSameRestaurant(gate, request);
    return { ...added, text: `${done} ${added.text}` };
  }
  return reply(empty ? `${done} Your cart is empty now. What would you like instead?` : done);
}

/** Replaces dishes with the one the user names, or with a similar one from the same restaurant. */
export async function swapLines(gate: ToolGate, cart: CartView, parsed: Parsed): Promise<Reply> {
  const lines = chosenLines(cart, parsed.targets);
  const [line] = lines;
  const place = cart.restaurant;
  if (!line || !place) return notThere(parsed.targets);
  const [wanted, ...others] = parsed.request.items;
  const quantity = wanted?.quantity ?? parsed.request.quantity ?? line.quantity;
  if (quantity > MAX_QTY_PER_DISH) return reply(TOO_MANY);
  const menu = await gate.call("get_menu", { restaurant_id: place.restaurant_id });
  if (!menu.ok) return reply(reasonOnly(menu.error.message));

  const [replacement] = replacementsFor(line, choicesFromMenu(menu.data), parsed, gate, quantity);
  if (!replacement) {
    // The new dish may exist elsewhere. With nothing else in the cart, moving restaurant loses nothing.
    if (wanted && cart.items.length === lines.length) return orderInstead(gate, lines, { ...parsed.request, quantity });
    return reply(`${place.name} has nothing ${describeWish(parsed, line)}, so I left your cart as it was.`);
  }

  // Removing first keeps the total under a stated limit while both dishes would be too much.
  await setLines(gate, lines, 0);
  const { dish } = replacement;
  const added = await gate.call("add_to_cart", { dish_id: dish.dish_id, quantity });
  if (!added.ok) return reply(`I removed ${namesOf(lines)} but could not add ${dish.name}. ${reasonOnly(added.error.message)}`);
  const describe = (name: string, spice: number, price: number) => `${name} (spice ${spice}/5, ${rupees(price)})`;
  const before = describe(line.name, line.spice_level, line.unit_price);
  const swapped = `Swapped ${before} for ${describe(dish.name, dish.spice_level, dish.price)}.`;
  return reply(others.length > 0 ? `${swapped} ${await addOthers(gate, place.restaurant_id, others)}` : swapped);
}

/** The old dish goes only once the new one is in the cart, so a failed search takes nothing away. */
async function orderInstead(gate: ToolGate, lines: CartLine[], request: FoodRequest): Promise<Reply> {
  const ordered = await orderFood(gate, { ...request, addition: false }, true);
  const items = gate.cart?.items ?? [];
  if (items.length > lines.length) {
    await setLines(gate, lines.filter((line) => items.some((item) => item.dish_id === line.dish_id)), 0);
  }
  return ordered;
}

function describeWish({ request }: Parsed, line: CartLine): string {
  if (request.compare === "milder") return `milder than ${line.name} (spice ${line.spice_level}/5)`;
  if (request.compare === "cheaper") return `similar that is cheaper than ${line.name} (${rupees(line.unit_price)})`;
  return `to replace ${line.name}`;
}

function replacementsFor(line: CartLine, menu: Choice[], { request, targets }: Parsed, gate: ToolGate, quantity: number): Choice[] {
  const wanted = request.items[0]?.words ?? [];
  const cart = gate.cart!;
  const { maxTotal } = gate.state.stated;
  const spare = maxTotal === null ? Infinity : maxTotal - (cart.total - line.line_total);

  const fits = rank(menu, wanted, request.sort, gate.state.disliked).filter(({ dish }) => {
    if (cart.items.some((item) => item.dish_id === dish.dish_id)) return false;
    if (request.vegOnly && dish.veg_type !== "veg") return false;
    if (request.compare === "milder" && dish.spice_level >= line.spice_level) return false;
    if (request.compare === "cheaper" && dish.price >= line.unit_price) return false;
    if (request.spice === "spicy" && dish.spice_level < 4) return false;
    if (request.spice === "mild" && request.compare === null && dish.spice_level > 2) return false;
    return dish.price * quantity <= spare && (wanted.length === 0 || isCalled(dish.name, wanted.join(" ")));
  });
  if (wanted.length > 0) return fits;

  // "Swap the paneer for something else" means no paneer. "Make it less spicy" means the same dish, milder.
  const different = fits.filter(({ dish }) => !targets.some((phrase) => isCalled(dish.name, phrase)));
  const likeness = ({ dish }: Choice) =>
    similarity(nameWords(baseName(line.name)), dish.name) + (dish.veg_type === line.veg_type ? 0.5 : 0);
  return (targets.length > 0 ? different : fits).sort((a, b) => likeness(b) - likeness(a));
}
