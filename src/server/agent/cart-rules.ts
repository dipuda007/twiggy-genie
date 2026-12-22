import { checkDish, combineRules } from "../domain/guards";
import type { ToolGate } from "./gate";
import { forUser } from "./summaries";

/**
 * "By the way, I am allergic to shellfish" can come after the prawns are in the cart. The server
 * learns rules from chat only when a dish is added, so without this check it would still accept
 * that cart. Runs before the engines, and returns what to tell the user when something was removed.
 */
export async function removeForbidden(gate: ToolGate): Promise<string | null> {
  const { cart } = gate;
  if (!cart?.restaurant) return null;
  const known = cart.applied_rules;
  const rules = combineRules(known, gate.state.stated);
  if (rules.diet === known.diet && rules.allergens.every((a) => known.allergens.includes(a))) return null;

  const menu = await gate.call("get_menu", { restaurant_id: cart.restaurant.restaurant_id });
  if (!menu.ok) throw new Error(menu.error.message);
  const reasons: string[] = [];
  for (const dish of menu.data.dishes.filter((d) => cart.items.some((line) => line.dish_id === d.dish_id))) {
    const [violation] = checkDish(
      { id: dish.dish_id, name: dish.name, vegType: dish.veg_type, jainFriendly: dish.jain_friendly, allergens: dish.allergens },
      rules,
    );
    if (!violation) continue;
    const removed = await gate.call("update_cart_item", { dish_id: dish.dish_id, quantity: 0 });
    if (!removed.ok) throw new Error(removed.error.message);
    reasons.push(forUser(violation.message));
  }
  if (reasons.length === 0) return null;
  return `${reasons.join(" ")} I took ${reasons.length === 1 ? "it" : "them"} out of your cart.`;
}
