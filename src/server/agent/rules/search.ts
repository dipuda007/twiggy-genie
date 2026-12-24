/** Rules engine: searching, and making sense of what came back. */
import type { SearchOutput } from "../../mcp/schemas";
import { type Choice, choicesFromSearch, rank, similarity } from "../dish-choice";
import { isCalled } from "../cart-lines";
import type { ToolGate } from "../gate";
import type { FoodRequest } from "../reader/food-request";

export type Found = { choices: Choice[]; result: SearchOutput };

type Options = {
  /** The price limit is for the whole order, so two portions get half of it each. */
  quantity?: number;
  /** To find out whether a dish exists at all. */
  ignoreLimits?: boolean;
};

/** One search for `words`, with everything else the user asked for as filters. */
export async function find(gate: ToolGate, request: FoodRequest, words: string[], options: Options = {}): Promise<Found> {
  const { quantity = 1, ignoreLimits = false } = options;
  const { stated, disliked } = gate.state;
  const query = [request.restaurant, ...words].filter(Boolean).join(" ");
  const args = {
    query,
    cuisine: request.cuisine,
    veg_only: request.vegOnly || null,
    min_spice: request.spice === "spicy" ? 4 : null,
    max_spice: request.spice === "mild" ? 2 : null,
    min_rating: request.minRating,
    max_price: ignoreLimits || stated.maxTotal === null ? null : Math.floor(stated.maxTotal / quantity),
    sort_by: request.sort,
    limit: 20,
  };
  const response = ignoreLimits ? await gate.searchWithoutLimits(args) : await gate.call("search_restaurants", args);
  if (!response.ok) throw new Error(response.error.message);
  const choices = rank(choicesFromSearch(response.data), words, request.sort, disliked);
  // Nobody means a brownie when they ask for dinner.
  const anyMeal = query === "" && request.cuisine === null;
  const meals = anyMeal ? choices.filter((c) => c.restaurant.cuisine !== "Desserts") : choices;
  const affordable = affordableFirst(meals, words, (gate.cart?.budget ?? Infinity) / quantity);
  return { choices: waryOfNuts(affordable, response.data), result: response.data };
}

/** Going over the saved budget takes a second yes. So of dishes that fit the words equally well, those within it come first. */
function affordableFirst(choices: Choice[], words: string[], budget: number): Choice[] {
  const closeness = ({ dish }: Choice) => similarity(words, dish.name);
  const isGood = (c: Choice) => c.dish.price <= budget && closeness(c) >= closeness(choices[0]!);
  return [...choices].sort((a, b) => Number(isGood(b)) - Number(isGood(a)));
}

/** Someone who avoids tree nuts is allowed peanuts, and the other way round, but those dishes go last. */
function waryOfNuts(choices: Choice[], { applied_rules }: SearchOutput): Choice[] {
  const isNut = (allergen: string) => allergen === "peanut" || allergen === "tree_nut";
  if (!applied_rules.allergens.some(isNut)) return choices;
  const hasNuts = (c: Choice) => Number(c.dish.allergens.some(isNut));
  return [...choices].sort((a, b) => hasNuts(a) - hasNuts(b));
}

/** Explains the refused dish that is closest to what was asked, or null when nothing was refused. */
export function whyBlocked({ blocked_matches }: SearchOutput, words: string[]): string | null {
  const [blocked] = [...blocked_matches].sort((a, b) => similarity(words, b.name) - similarity(words, a.name));
  if (!blocked) return null;
  const isTheDish = words.length === 0 || isCalled(blocked.name, words.join(" "));
  const lead = isTheDish ? "" : `I found no ${words.join(" ")} near you, and the closest dish is not for you: `;
  return `${lead}${blocked.reason}`;
}
