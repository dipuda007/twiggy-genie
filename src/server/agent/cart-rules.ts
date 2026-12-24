/** Checks dishes against the rules stated in chat, with the same check the server uses. */
import { findAllergens } from "../domain/allergens";
import { type FoodRules, checkDish, combineRules } from "../domain/guards";
import type { DishView } from "../mcp/schemas";
import type { ToolGate } from "./gate";
import type { Stated } from "./state";

function reasonAgainst(dish: DishView, rules: FoodRules): string | null {
  const { dish_id: id, name, veg_type: vegType, jain_friendly: jainFriendly, allergens } = dish;
  return checkDish({ id, name, vegType, jainFriendly, allergens }, rules)[0]?.message ?? null;
}

export function whyForbidden(dish: DishView, stated: Stated): string | null {
  return reasonAgainst(dish, combineRules({ diet: "nonveg", allergens: [] }, stated));
}

/** "Egg fried rice" for someone who must avoid egg. Where no restaurant has the dish, no tool names that reason. */
export function whyNotAsAsked({ cart, state }: ToolGate, wish: string): string | null {
  const { allergens } = combineRules(cart?.applied_rules ?? { diet: "nonveg", allergens: [] }, state.stated);
  const named = findAllergens(wish).filter((allergen) => allergens.includes(allergen));
  return named.length > 0 ? `You asked for ${wish}, but this order must avoid ${named.join(", ")}.` : null;
}

/**
 * "By the way, I am allergic to shellfish" can come after the prawns are in the cart, and a rule
 * can be added on the profile page in another tab. Runs before every turn, and returns what to
 * tell the user when something was removed.
 */
export async function removeForbidden(gate: ToolGate): Promise<string | null> {
  const { cart } = gate;
  if (!cart?.restaurant) return null;
  const known = cart.applied_rules;
  const rules = combineRules(known, gate.state.stated);
  const nothingNew = rules.diet === known.diet && rules.allergens.length === known.allergens.length;
  // The server warns about a dish in the cart that breaks a rule it already knows.
  if (nothingNew && cart.warnings.length === 0) return null;

  const menu = await gate.call("get_menu", { restaurant_id: cart.restaurant.restaurant_id });
  if (!menu.ok) throw new Error(menu.error.message);
  const reasons: string[] = [];
  for (const { dish_id } of cart.items) {
    const dish = menu.data.dishes.find((d) => d.dish_id === dish_id);
    const reason = dish && reasonAgainst(dish, rules);
    if (!reason) continue;
    const removed = await gate.call("update_cart_item", { dish_id, quantity: 0 });
    if (!removed.ok) throw new Error(removed.error.message);
    reasons.push(reason);
  }
  if (reasons.length === 0) return null;
  return `${reasons.join(" ")} I took ${reasons.length === 1 ? "it" : "them"} out of your cart.`;
}
