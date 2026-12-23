/** Picking one dish out of search results, the same way every time. */
import type { DishView, MenuOutput, RestaurantView, SearchOutput } from "../mcp/schemas";
import { isCalled, nameWords } from "./cart-lines";
import type { FoodRequest } from "./reader/food-request";

export type Choice = { dish: DishView; restaurant: RestaurantView };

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
 * True when the dish has every wanted word, in its name or in what else the menu says about it.
 * The restaurant name does not count, or a paneer dish from "Dosa Junction" would pass as a dosa.
 */
export function hasAll({ dish, restaurant }: Choice, words: string[]): boolean {
  return words.length === 0 || isCalled(`${dish.name} ${restaurant.cuisine} ${dish.veg_type}`, words.join(" "));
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
export function rank(choices: Choice[], words: string[], sort: FoodRequest["sort"], disliked: string[]): Choice[] {
  const score = ({ dish, restaurant }: Choice) => similarity(words, dish.name) * 5 + dish.rating + restaurant.rating;
  return choices
    .filter(({ dish, restaurant }) => dish.orderable && restaurant.is_open)
    .filter(({ dish, restaurant }) => !disliked.some((phrase) => isCalled(dish.name, phrase) || phrase === restaurant.cuisine.toLowerCase()))
    .sort((a, b) => {
      if (sort === "eta") return a.dish.eta_minutes - b.dish.eta_minutes;
      if (sort === "price") return a.dish.price - b.dish.price;
      if (sort === "rating") return b.restaurant.rating - a.restaurant.rating || b.dish.rating - a.dish.rating;
      return score(b) - score(a);
    });
}
