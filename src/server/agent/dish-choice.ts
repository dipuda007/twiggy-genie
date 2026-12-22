/** Picking one dish out of search results, the same way every time. */
import type { DishView, MenuOutput, RestaurantView, SearchOutput } from "../mcp/schemas";
import type { FoodRequest } from "./food-request";
import { singular } from "./vocabulary";

export type Choice = { dish: DishView; restaurant: RestaurantView };

export function nameWords(name: string): string[] {
  return (name.toLowerCase().match(/[a-z]+/g) ?? []).map(singular);
}

/** "Paneer Biryani (Large)" and "Paneer Biryani" are the same dish in two sizes. */
export function baseName(name: string): string {
  return name.replace(/ \((combo|large|regular|special)\)/gi, "");
}

export function choicesFromSearch(result: SearchOutput): Choice[] {
  return result.restaurants.flatMap((restaurant) => restaurant.matching_dishes.map((dish) => ({ dish, restaurant })));
}

export function choicesFromMenu(menu: MenuOutput): Choice[] {
  return menu.dishes.map((dish) => ({ dish, restaurant: menu.restaurant }));
}

/**
 * How close a dish name is to the wanted words, 0 to 1.5. The last word says what the dish is,
 * so for "paneer biryani" another biryani is closer than another paneer dish.
 */
export function similarity(wanted: string[], name: string): number {
  const have = nameWords(baseName(name));
  const shared = wanted.filter((word) => have.includes(word)).length;
  const sameKind = have.includes(wanted.at(-1) ?? "") ? 0.5 : 0;
  return shared / Math.max(wanted.length, have.length, 1) + sameKind;
}

/** Best first. The name match counts more than ratings, so "masala dosa" beats "Mysore Masala Dosa". */
export function rank(choices: Choice[], words: string[], request: FoodRequest): Choice[] {
  const score = ({ dish, restaurant }: Choice) => similarity(words, dish.name) * 5 + dish.rating + restaurant.rating;
  return choices
    .filter(({ dish, restaurant }) => dish.orderable && restaurant.is_open)
    .filter(({ dish }) => !request.avoid.some((word) => nameWords(dish.name).includes(word)))
    .sort((a, b) => {
      if (request.sort === "eta") return a.dish.eta_minutes - b.dish.eta_minutes;
      if (request.sort === "price") return a.dish.price - b.dish.price;
      return score(b) - score(a);
    });
}
