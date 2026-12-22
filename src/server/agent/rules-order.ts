/** Rules engine: finding dishes and putting them in the cart. */
import { MAX_QTY_PER_DISH } from "../domain/guards";
import type { SearchOutput } from "../mcp/schemas";
import { type Choice, baseName, choicesFromMenu, choicesFromSearch, nameWords, rank, similarity } from "./dish-choice";
import type { FoodRequest, RequestedItem } from "./food-request";
import type { ToolGate } from "./gate";
import { type Reply, STARTERS, describeLimits, reply } from "./replies";
import { forUser, rupees } from "./summaries";
import { DISH_CUISINE, isFoodWord } from "./vocabulary";

type Found = { choices: Choice[]; result: SearchOutput };

/** One search for `words`, with everything else the user asked for as filters. */
async function find(gate: ToolGate, request: FoodRequest, words: string[], quantity: number): Promise<Found> {
  const query = [request.restaurant, ...words].filter(Boolean).join(" ");
  const { maxTotal } = gate.state.stated;
  const response = await gate.call("search_restaurants", {
    query,
    cuisine: request.cuisine,
    veg_only: request.vegOnly || null,
    min_spice: request.spice === "spicy" ? 4 : null,
    max_spice: request.spice === "mild" ? 2 : null,
    // The limit is for the whole order, so two portions get half of it each.
    max_price: maxTotal === null ? null : Math.floor(maxTotal / quantity),
    sort_by: request.sort,
    limit: 20,
  });
  if (!response.ok) throw new Error(response.error.message);
  const choices = rank(choicesFromSearch(response.data), words, request);
  // Nobody means a brownie when they ask for dinner.
  const anyMeal = query === "" && request.cuisine === null;
  return {
    choices: waryOfNuts(anyMeal ? choices.filter((c) => c.restaurant.cuisine !== "Desserts") : choices, response.data),
    result: response.data,
  };
}

/** Someone who avoids tree nuts is allowed peanuts, and the other way round, but those dishes go last. */
function waryOfNuts(choices: Choice[], { applied_rules }: SearchOutput): Choice[] {
  const isNut = (allergen: string) => allergen === "peanut" || allergen === "tree_nut";
  if (!applied_rules.allergens.some(isNut)) return choices;
  const hasNuts = (c: Choice) => Number(c.dish.allergens.some(isNut));
  return [...choices].sort((a, b) => hasNuts(a) - hasNuts(b));
}

export async function orderFood(gate: ToolGate, request: FoodRequest, mayAsk: boolean): Promise<Reply> {
  const [first, ...others] = request.items;
  const words = first?.words ?? [];
  const quantity = first?.quantity ?? request.quantity ?? 1;
  if (quantity > MAX_QTY_PER_DISH) {
    return reply(`One order can have at most ${MAX_QTY_PER_DISH} of a dish. Please ask again with a smaller number.`);
  }

  if (request.restaurant) {
    const problem = await checkRestaurant(gate, request.restaurant);
    if (problem && mayAsk) return reply(`${problem.fact} ${problem.question}`, problem.quickReplies);
    if (problem) return withLead(problem.fact, await orderFood(gate, { ...request, restaurant: null }, mayAsk));
  }
  if (request.addition && gate.cart?.restaurant) return addFromSameRestaurant(gate, request);

  const { choices, result } = await find(gate, request, words, quantity);
  const best = choices[0];
  if (best) {
    const missing = words.filter((word) => !matches(best, word));
    const lead = missing.length > 0 ? `I found no ${words.join(" ")} near you, so this is the closest match.` : null;
    return withLead(lead, await addChoice(gate, best, quantity, others));
  }
  const refusal = whyBlocked(result, words);
  if (refusal) return orderAlternative(gate, request, refusal, quantity);

  // Some cities have no healthy restaurant. A mild dish is the next best answer to "something light".
  if (request.cuisine === "Healthy" && words.length === 0) {
    const mild = await orderFood(gate, { ...request, cuisine: null, spice: "mild" }, mayAsk);
    return withLead("I found no healthy restaurant near you, so I looked for something mild.", mild);
  }
  // "spicy but not oily" leaves the word "oily". Drop words that name no food and look again.
  const hasOtherWishes = request.cuisine !== null || request.spice !== null || request.vegOnly;
  if (words.length > 0 && !words.some(isFoodWord) && hasOtherWishes) {
    return orderFood(gate, { ...request, items: others }, mayAsk);
  }
  return nothingFits(gate, request, words, quantity);
}

/** Explains the refused dish that is closest to what was asked, or null when nothing was refused. */
function whyBlocked({ blocked_matches }: SearchOutput, words: string[]): string | null {
  const [blocked] = [...blocked_matches].sort((a, b) => similarity(words, b.name) - similarity(words, a.name));
  if (!blocked) return null;
  const isTheDish = words.every((word) => nameWords(blocked.name).includes(word));
  const lead = isTheDish ? "" : `I found no ${words.join(" ")} near you, and the closest dish is not for you: `;
  return `${lead}${forUser(blocked.reason)}`;
}

function matches({ dish, restaurant }: Choice, word: string): boolean {
  return nameWords(`${dish.name} ${restaurant.cuisine} ${restaurant.name} ${dish.veg_type}`).includes(word);
}

function withLead(lead: string | null, rest: Reply): Reply {
  return lead ? { ...rest, text: `${lead} ${rest.text}`.trim() } : rest;
}

type RestaurantProblem = { fact: string; question: string; quickReplies: string[] };

/** Null when the restaurant exists and takes orders. */
async function checkRestaurant(gate: ToolGate, name: string): Promise<RestaurantProblem | null> {
  const response = await gate.call("search_restaurants", { query: name, include_closed: true, limit: 20 });
  if (!response.ok) throw new Error(response.error.message);
  const wanted = nameWords(name);
  const number = /\d+/.exec(name)?.[0];
  const place = response.data.restaurants.find(
    (r) => wanted.every((word) => nameWords(r.name).includes(word)) && (!number || r.name.endsWith(` ${number}`)),
  );
  if (place?.is_open) return null;
  if (place) {
    return { fact: `${place.name} is closed right now.`, question: "What else would you like?", quickReplies: [] };
  }
  const { name_suggestions: similar, blocked_matches: blocked } = response.data;
  if (blocked[0] && similar.length === 0) {
    const fact = `Nothing at that restaurant fits your rules. ${forUser(blocked[0].reason)}`;
    return { fact, question: "What else would you like?", quickReplies: [] };
  }
  return {
    fact: `I could not find a restaurant called "${name}" that delivers to you.`,
    question: similar.length > 0 ? `Which one did you mean: ${similar.join(", ")}?` : "What else would you like?",
    quickReplies: similar.map((option) => `Order from ${option}`),
  };
}

/** Adds the main dish, then any other requested dishes from the same restaurant. */
async function addChoice(gate: ToolGate, choice: Choice, quantity: number, others: RequestedItem[]): Promise<Reply> {
  const { dish, restaurant } = choice;
  const { cart, state } = gate;
  const { maxTotal } = state.stated;
  const before = cart?.restaurant;
  const otherPlace = before && before.restaurant_id !== restaurant.restaurant_id;
  const overLimit = before && maxTotal !== null && cart.total + dish.price * quantity > maxTotal;
  const replace = Boolean(otherPlace || overLimit);

  const added = await gate.call("add_to_cart", { dish_id: dish.dish_id, quantity, replace_cart: replace || null });
  if (!added.ok) return reply(`I could not add ${dish.name}. ${forUser(added.error.message)}`);

  const notes: string[] = [];
  if (otherPlace) notes.push(`It replaces your items from ${before.name}, because one order covers one restaurant.`);
  else if (overLimit) notes.push("It replaces your earlier items, to stay within your limit.");
  if (others.length > 0) notes.push(await addOthers(gate, restaurant.restaurant_id, others));
  return reply([`I picked ${dish.name} from ${restaurant.name}, rated ${dish.rating}.`, ...notes].join(" "));
}

async function addOthers(gate: ToolGate, restaurantId: string, items: RequestedItem[]): Promise<string> {
  const menu = await gate.call("get_menu", { restaurant_id: restaurantId, only_orderable: true });
  if (!menu.ok) return forUser(menu.error.message);
  const notes: string[] = [];
  for (const { words, quantity } of items) {
    const match = choicesFromMenu(menu.data)
      .filter((c) => words.every((word) => matches(c, word)))
      .sort((a, b) => similarity(words, b.dish.name) - similarity(words, a.dish.name) || b.dish.rating - a.dish.rating)[0];
    if (!match) {
      notes.push(`${menu.data.restaurant.name} has no ${words.join(" ")} that fits your rules, so I left it out.`);
      continue;
    }
    const added = await gate.call("add_to_cart", { dish_id: match.dish.dish_id, quantity: quantity ?? 1 });
    notes.push(added.ok ? `Added ${match.dish.name}.` : `I could not add ${match.dish.name}. ${forUser(added.error.message)}`);
  }
  return notes.join(" ");
}

async function addFromSameRestaurant(gate: ToolGate, request: FoodRequest): Promise<Reply> {
  const place = gate.cart!.restaurant!;
  if (request.items.length > 0) {
    const items = request.items.map((i) => ({ ...i, quantity: i.quantity ?? request.quantity }));
    return reply(await addOthers(gate, place.restaurant_id, items));
  }
  const { choices } = await find(gate, { ...request, restaurant: place.name }, [], request.quantity ?? 1);
  const best = choices[0];
  if (!best) return reply(`${place.name} has nothing like that. One order covers one restaurant, so I left your cart as it was.`);
  return addChoice(gate, best, request.quantity ?? 1, []);
}

/** The dish asked for is not allowed, so look for the nearest one that is. */
async function orderAlternative(gate: ToolGate, request: FoodRequest, why: string, quantity: number): Promise<Reply> {
  const words = request.items[0]?.words ?? [];
  const home = words.map((word) => DISH_CUISINE[word]).find(Boolean) ?? null;
  const attempts: Array<{ words: string[]; cuisine: string | null }> = [];
  if (words.length > 1) attempts.push({ words: words.slice(1), cuisine: null }, { words: words.slice(0, -1), cuisine: null });
  if (home) attempts.push({ words: [], cuisine: home });
  attempts.push({ words: [], cuisine: null });

  for (const attempt of attempts) {
    const wider = { ...request, cuisine: attempt.cuisine, restaurant: null };
    const { choices } = await find(gate, wider, attempt.words, quantity);
    const best = choices[0];
    if (!best) continue;
    const added = await addChoice(gate, best, quantity, []);
    const none = request.cuisine && words.length === 0 ? `No ${request.cuisine} dish near you fits your rules. ` : "";
    return reply(`${none}${why} So I looked for an alternative. ${added.text}`);
  }
  return reply(`${why} I found no alternative that fits your other limits. What else would you like?`);
}

function nothingFits(gate: ToolGate, request: FoodRequest, words: string[], quantity: number): Reply {
  const { stated } = gate.state;
  const kind = request.cuisine === "Desserts" ? "desserts" : `${request.cuisine ?? ""} food`.trim();
  const spice = request.spice ? `${request.spice} ` : "";
  const what = words.length > 0 ? `nothing for "${spice}${words.join(" ")}"` : `no ${spice}${kind}`;
  const portions = quantity > 1 ? ` for ${quantity} portions` : "";
  // The limits may not be the reason: some cities have no such place at all. So state both facts.
  const limits = describeLimits(stated);
  const fact = `I found ${what} near you${portions}.${limits && ` I searched with your limits: ${limits}.`}`;
  if (stated.maxTotal === null && stated.maxEta === null) return reply(`${fact} What else would you like?`, STARTERS);
  return reply(`${fact} What else would you like? Say "start over" to drop the price and time limits.`, ["Start over"]);
}

/** "What desserts do you have": a list, without touching the cart. */
export async function browse(gate: ToolGate, request: FoodRequest): Promise<Reply> {
  const words = request.items[0]?.words ?? [];
  const { choices, result } = await find(gate, request, words, 1);
  const top = choices.filter((c, i) => choices.findIndex((o) => o.restaurant.name === c.restaurant.name) === i).slice(0, 3);
  if (top.length === 0) {
    const refusal = whyBlocked(result, words);
    if (refusal) return reply(`${refusal} What else would you like?`);
    return nothingFits(gate, request, words, 1);
  }
  const lines = top.map(
    ({ dish, restaurant }) =>
      `- ${dish.name}, ${rupees(dish.price)}, ${restaurant.name} (rated ${restaurant.rating}), about ${dish.eta_minutes} min`,
  );
  return reply(
    `Here are good options that deliver to you:\n${lines.join("\n")}\n\nWhich one should I add?`,
    top.map(({ dish, restaurant }) => `Order ${baseName(dish.name)} from ${restaurant.name}`),
  );
}
