/** Rules engine: turning a food request into one dish in the cart, or into an honest "no". */
import { MAX_QTY_PER_DISH } from "../../domain/guards";
import { titleCase } from "../cart-lines";
import { type Choice, hasAll } from "../dish-choice";
import type { ToolGate } from "../gate";
import { describeLimits } from "../notes";
import type { FoodRequest, RequestedItem } from "../reader/food-request";
import { cuisineOf } from "../reader/vocabulary";
import { type Reply, STARTERS, reply } from "../replies";
import { rupees } from "../summaries";
import { addChoice, addFromSameRestaurant } from "./add";
import { checkRestaurant } from "./restaurant";
import { find, whyBlocked } from "./search";

export const TOO_MANY = `One order can have at most ${MAX_QTY_PER_DISH} of a dish. Please ask again with a smaller number.`;

export async function orderFood(gate: ToolGate, request: FoodRequest, mayAsk: boolean): Promise<Reply> {
  const [first, ...rest] = request.items;
  const others = rest.map((item) => ({ ...item, quantity: item.quantity ?? request.quantity }));
  const words = first?.words ?? [];
  const quantity = first?.quantity ?? request.quantity ?? 1;
  if ([quantity, ...others.map((item) => item.quantity ?? 1)].some((n) => n > MAX_QTY_PER_DISH)) return reply(TOO_MANY);

  if (request.restaurant) {
    const problem = await checkRestaurant(gate, request.restaurant);
    if (problem && mayAsk) return reply(`${problem.fact} ${problem.question}`, problem.quickReplies);
    if (problem) return withLead(problem.fact, await orderFood(gate, { ...request, restaurant: null }, mayAsk));
  }
  if (request.addition && !request.restaurant && gate.cart?.restaurant) return addFromSameRestaurant(gate, request);

  const found = await find(gate, request, words, { quantity });
  const exact = found.choices.filter((choice) => hasAll(choice, words));
  if (exact.length > 0) return addChoice(gate, await pickPlace(gate, request, exact, others), quantity, others);

  // Not found within the limits. Look again without them, so "too expensive" is not told as "does not exist".
  const { maxTotal, maxEta } = gate.state.stated;
  const hasLimits = maxTotal !== null || maxEta !== null;
  const anyPrice = hasLimits ? await find(gate, request, words, { ignoreLimits: true }) : found;
  const beyond = anyPrice.choices.filter((choice) => hasAll(choice, words));
  if (beyond.length > 0) return offerOverLimit(gate, beyond, quantity);

  const refusal = whyBlocked(anyPrice.result, words);
  if (refusal) return orderAlternative(gate, request, refusal, quantity);
  const [closest] = found.choices;
  if (closest) {
    return withLead(`I found no ${words.join(" ")} near you, so this is the closest match.`, await addChoice(gate, closest, quantity, others));
  }
  // Some cities have no healthy restaurant. A mild dish is the next best answer to "something light".
  if (request.cuisine === "Healthy" && words.length === 0) {
    const mild = await orderFood(gate, { ...request, cuisine: null, spice: "mild" }, mayAsk);
    return withLead("I found no healthy restaurant near you, so I looked for something mild.", mild);
  }
  return nothingFits(gate, request, words, quantity, words.length > 0 && anyPrice.choices.length === 0);
}

function withLead(lead: string, rest: Reply): Reply {
  return { ...rest, text: `${lead} ${rest.text}` };
}

/** One order covers one restaurant, so a place that has everything wins, then the one the cart is at. */
async function pickPlace(gate: ToolGate, request: FoodRequest, choices: Choice[], others: RequestedItem[]): Promise<Choice> {
  if (request.sort) return choices[0]!;
  let pool = choices;
  for (const { words } of others) {
    const { choices: also } = await find(gate, request, words);
    const places = new Set(also.filter((c) => hasAll(c, words)).map((c) => c.restaurant.restaurant_id));
    const both = pool.filter((c) => places.has(c.restaurant.restaurant_id));
    if (both.length > 0) pool = both;
  }
  const here = request.items.length > 0 ? gate.cart?.restaurant?.restaurant_id : undefined;
  return pool.find((c) => c.restaurant.restaurant_id === here) ?? pool[0]!;
}

/** The dish exists, but costs more or takes longer than the user allowed. Only the user can accept that. */
function offerOverLimit(gate: ToolGate, choices: Choice[], quantity: number): Reply {
  const { maxTotal, maxEta } = gate.state.stated;
  const lowest = (value: (c: Choice) => number) => choices.reduce((a, b) => (value(b) < value(a) ? b : a));
  const cheapest = lowest((c) => c.dish.price);
  const tooExpensive = maxTotal !== null && cheapest.dish.price * quantity > maxTotal;
  const { dish, restaurant } = tooExpensive ? cheapest : lowest((c) => c.dish.eta_minutes);

  const total = dish.price * quantity;
  const facts: string[] = [];
  if (maxTotal !== null && total > maxTotal) facts.push(`costs ${rupees(total)}, above your limit of ${rupees(maxTotal)}`);
  if (maxEta !== null && dish.eta_minutes > maxEta) facts.push(`takes about ${dish.eta_minutes} minutes, longer than your ${maxEta}`);
  gate.state.question = { kind: "add_dish", dish_id: dish.dish_id, restaurant_id: restaurant.restaurant_id, quantity };
  const amount = quantity > 1 ? `${quantity} x ` : "";
  return reply(`The closest I found is ${amount}${dish.name} from ${restaurant.name}. It ${facts.join(" and ")}. Should I add it anyway?`, ["Yes", "No"]);
}

/** The dish asked for is not allowed, so look for the nearest one that is. */
async function orderAlternative(gate: ToolGate, request: FoodRequest, why: string, quantity: number): Promise<Reply> {
  const words = request.items[0]?.words ?? [];
  const home = cuisineOf(words);
  const attempts: Array<{ words: string[]; cuisine: string | null }> = [];
  if (words.length > 1) attempts.push({ words: words.slice(1), cuisine: null }, { words: words.slice(0, -1), cuisine: null });
  if (home) attempts.push({ words: [], cuisine: home });
  attempts.push({ words: [], cuisine: null });

  for (const attempt of attempts) {
    const { choices } = await find(gate, { ...request, cuisine: attempt.cuisine, restaurant: null }, attempt.words, { quantity });
    const best = choices[0];
    if (!best) continue;
    const added = await addChoice(gate, best, quantity);
    const none = request.cuisine && words.length === 0 ? `No ${request.cuisine} dish near you fits your rules. ` : "";
    return reply(`${none}${why} So I looked for an alternative. ${added.text}`);
  }
  return reply(`${why} I found no alternative that fits your other limits. What else would you like?`);
}

/** `atAnyPrice` when a search without the limits found nothing either, so that dropping them would not help. */
export function nothingFits(gate: ToolGate, request: FoodRequest, words: string[], quantity: number, atAnyPrice = false): Reply {
  const { stated } = gate.state;
  const kind = request.cuisine === "Desserts" ? "desserts" : `${request.cuisine ?? ""} food`.trim();
  const spice = request.spice ? `${request.spice} ` : "";
  const what = words.length > 0 ? `nothing for "${spice}${words.join(" ")}"` : `no ${spice}${kind}`;
  const portions = quantity > 1 ? ` for ${quantity} portions` : "";
  if (words.length === 0 && gate.isNowhere(request.cuisine)) {
    const others = gate.cuisinesHere;
    return reply(`No restaurant near you serves ${kind}. What you can get here: ${others.join(", ")}. What would you like?`, others.slice(0, 4));
  }
  const where = request.restaurant ? `at ${titleCase(request.restaurant)}` : "near you";
  if (atAnyPrice) return reply(`I found ${what} ${where}, at any price. What else would you like?`, STARTERS);
  // The limits may not be the reason: some cities have no such place at all. So state both facts.
  const limits = describeLimits(stated);
  const fact = `I found ${what} ${where}${portions}.${limits && ` I searched with your limits: ${limits}.`}`;
  if (stated.maxTotal === null && stated.maxEta === null) return reply(`${fact} What else would you like?`, STARTERS);
  return reply(`${fact} What else would you like? Say "start over" to drop the price and time limits.`, ["Start over"]);
}
