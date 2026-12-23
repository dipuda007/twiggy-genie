/** Rules engine: putting dishes in the cart. */
import { type Choice, choicesFromMenu, hasAll, similarity } from "../dish-choice";
import type { ToolGate } from "../gate";
import type { FoodRequest, RequestedItem } from "../reader/food-request";
import { type Reply, reply } from "../replies";
import { reasonOnly } from "../summaries";
import { find } from "./search";

/** Adds the main dish, then any other requested dishes from the same restaurant. */
export async function addChoice(gate: ToolGate, choice: Choice, quantity: number, others: RequestedItem[] = []): Promise<Reply> {
  const { dish, restaurant } = choice;
  const { cart, state } = gate;
  const before = cart?.restaurant;
  const otherPlace = before && before.restaurant_id !== restaurant.restaurant_id;
  const line = otherPlace ? undefined : cart?.items.find((item) => item.dish_id === dish.dish_id);
  const { maxTotal } = state.stated;
  const overLimit = before && !line && maxTotal !== null && cart.total + dish.price * quantity > maxTotal;

  // Asking again for a dish that is there sets how many, so it is never doubled by accident.
  const added = line
    ? await gate.call("update_cart_item", { dish_id: dish.dish_id, quantity })
    : await gate.call("add_to_cart", { dish_id: dish.dish_id, quantity, replace_cart: otherPlace || overLimit || null });
  if (!added.ok) return reply(`I could not add ${dish.name}. ${reasonOnly(added.error.message)}`);

  const notes: string[] = [];
  if (otherPlace) notes.push(`It replaces your items from ${before.name}, because one order covers one restaurant.`);
  else if (overLimit) notes.push("It replaces your earlier items, to stay within your limit.");
  else if (before && !line) notes.push("It goes with what you already have in the cart.");
  if (others.length > 0) notes.push(await addOthers(gate, restaurant.restaurant_id, others));
  return reply([`I picked ${dish.name} from ${restaurant.name}, rated ${dish.rating}.`, ...notes].join(" "));
}

/** Returns what to tell the user about each dish. */
export async function addOthers(gate: ToolGate, restaurantId: string, items: RequestedItem[]): Promise<string> {
  const menu = await gate.call("get_menu", { restaurant_id: restaurantId });
  if (!menu.ok) return reasonOnly(menu.error.message);
  const place = menu.data.restaurant.name;
  const notes: string[] = [];
  for (const { words, quantity } of items) {
    const name = words.join(" ");
    const matches = choicesFromMenu(menu.data)
      .filter((choice) => hasAll(choice, words))
      .sort((a, b) => similarity(words, b.dish.name) - similarity(words, a.dish.name) || b.dish.rating - a.dish.rating);
    const match = matches.find(({ dish }) => dish.orderable);
    if (!match) {
      const reason = matches[0]?.dish.blocked_reasons[0];
      notes.push(reason ? `${reason} So I left it out.` : `${place} has no ${name} on its menu, so I left it out.`);
      continue;
    }
    const added = await gate.call("add_to_cart", { dish_id: match.dish.dish_id, quantity: quantity ?? 1 });
    notes.push(added.ok ? `Added ${match.dish.name}.` : `I could not add ${match.dish.name}. ${reasonOnly(added.error.message)}`);
  }
  return notes.join(" ");
}

/** "Also add a vada": from the restaurant the cart is already at. */
export async function addFromSameRestaurant(gate: ToolGate, request: FoodRequest): Promise<Reply> {
  const place = gate.cart!.restaurant!;
  if (request.items.length > 0) {
    const items = request.items.map((item) => ({ ...item, quantity: item.quantity ?? request.quantity }));
    return reply(await addOthers(gate, place.restaurant_id, items));
  }
  const { choices } = await find(gate, { ...request, restaurant: place.name }, []);
  const best = choices.find(({ dish }) => gate.cart!.items.every((line) => line.dish_id !== dish.dish_id));
  if (!best) return reply(`${place.name} has nothing like that. One order covers one restaurant, so I left your cart as it was.`);
  return addChoice(gate, best, request.quantity ?? 1);
}
