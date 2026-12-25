/**
 * What the language model gets to read. Search results are cut down to the fields it needs,
 * which saves tokens and leaves out restaurant descriptions, the place where the dataset
 * hides instructions. The confirmation id is left out too.
 */
import type { DishView } from "../mcp/schemas";
import type { ToolResult } from "./gate";
import type { ToolName, ToolOutputs } from "./summaries";

function shortDish(dish: DishView) {
  return {
    dish_id: dish.dish_id,
    name: dish.name,
    price: dish.price,
    spice: dish.spice_level,
    veg_type: dish.veg_type,
    jain_friendly: dish.jain_friendly,
    allergens: dish.allergens,
    rating: dish.rating,
    eta_minutes: dish.eta_minutes,
  };
}

const VIEWS: { [T in ToolName]?: (output: ToolOutputs[T]) => unknown } = {
  search_restaurants: (found) => ({
    // First, because a small model overlooks them behind twenty dishes.
    notes: found.notes,
    restaurants: found.restaurants.map((r) => ({
      restaurant_id: r.restaurant_id,
      name: r.name,
      cuisine: r.cuisine,
      rating: r.rating,
      dishes: r.matching_dishes.map(shortDish),
    })),
    blocked_matches: found.blocked_matches.map((b) => b.reason),
    alternatives: found.alternatives.map((dish) => ({ ...shortDish(dish), restaurant: dish.restaurant_name })),
    name_suggestions: found.name_suggestions,
  }),
  get_menu: (menu) => ({
    restaurant: { name: menu.restaurant.name, is_open: menu.restaurant.is_open },
    dishes: menu.dishes.filter((d) => d.orderable).map(shortDish),
    notes: menu.notes,
  }),
  preview_order: () => ({ shown_to_user: true, next_step: "Stop here and wait for the user." }),
};

export function forModel<T extends ToolName>(tool: T, result: ToolResult<ToolOutputs[T]>): string {
  if (!result.ok) return JSON.stringify({ error: { code: result.error.code, message: result.error.message } });
  const view = VIEWS[tool];
  return JSON.stringify(view ? view(result.data) : result.data);
}
