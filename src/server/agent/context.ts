/**
 * Settles what a message means next to the last question and the cart. "Masala dosa" after "two of
 * what?" is two dosas, and "under 900 please" with a full cart is about that cart, not a new order.
 */
import type { CartView } from "../mcp/schemas";
import { isCalled, matchingLines } from "./cart-lines";
import { type FoodRequest, namesFood } from "./reader/food-request";
import { pickOffered } from "./reader/pick-offered";
import { type Intent, type Parsed, understand } from "./reader/understand";
import type { AgentState } from "./state";

export const EDITS: Intent[] = ["set_quantity", "swap", "remove"];

/** Reads a message as the answer to what Genie said last. */
export function readMessage(message: string, { open, options }: AgentState): Parsed {
  const parsed = understand(pickOffered(message, options));
  // "Peanuts" after "what are you allergic to?" is an allergy, not a wish.
  const namesAllergy = open?.unclearAllergy && !parsed.reply && !parsed.question;
  return namesAllergy ? understand(`allergic to ${message}`) : parsed;
}

export function settle(parsed: Parsed, { open, stated }: AgentState, cart: CartView): Parsed {
  const { denied } = parsed;
  const takesBack = (denied.diet && stated.diet !== null) || denied.allergens.some((a) => stated.allergens.includes(a));
  if (takesBack) return { ...parsed, intent: "drop_rules" };
  if (cart.items.length === 0) return joinRequests(open, forEmptyCart(parsed));
  return whichLine(parsed, open, cart) ?? forFullCart(joinRequests(open, parsed), cart);
}

/** "The dosa" after "which one do you mean?" finishes the edit that was asked about. */
function whichLine(answer: Parsed, open: Parsed | null, cart: CartView): Parsed | null {
  const [named] = answer.request.items;
  if (!open || !EDITS.includes(open.intent) || answer.intent !== "order" || !named || named.quantity !== null) return null;
  const phrase = named.words.join(" ");
  return matchingLines(cart, phrase).length > 0 ? { ...open, stated: answer.stated, targets: [phrase] } : null;
}

/** A dish, cuisine or restaurant named now replaces the ones from before. Everything else adds up. */
function joinRequests(open: Parsed | null, answer: Parsed): Parsed {
  if (!open || answer.reply || (answer.intent !== "order" && answer.intent !== "browse")) return answer;
  const { request: old, change } = open;
  const { request: next } = answer;
  const namesPlace = next.cuisine !== null || next.restaurant !== null;
  const namesDish = next.items.length > 0;
  // "Something cheaper" gives up the dish.
  const givesUpDish = next.compare !== null || next.cuisine !== null;
  const wanted = change && "to" in change ? change.to : (old.quantity ?? (old.items.length === 1 ? old.items[0]!.quantity : null));
  const request: FoodRequest = {
    ...next,
    items: namesDish || givesUpDish ? next.items : old.items,
    cuisine: namesDish || namesPlace ? next.cuisine : old.cuisine,
    restaurant: namesDish || namesPlace ? next.restaurant : old.restaurant,
    quantity: next.quantity ?? wanted,
    spice: next.spice ?? (namesDish ? null : old.spice),
    sort: next.sort ?? (namesDish ? null : old.sort),
    minRating: next.minRating ?? old.minRating,
    vegOnly: next.vegOnly || (old.vegOnly && !namesDish),
  };
  return { ...answer, request };
}

const asItems = (phrases: string[], quantity: number | null) => phrases.map((phrase) => ({ words: phrase.split(" "), quantity }));

function forEmptyCart(parsed: Parsed): Parsed {
  const { intent, request, targets, change, question } = parsed;
  // "How long will it take?" with nothing in the cart is about the order on its way.
  if (intent === "show_cart" && question) return { ...parsed, intent: "track_order" };
  if (intent === "set_quantity" && targets.length > 0 && change) {
    const wanted = "to" in change ? change.to : "by" in change ? Math.max(1, change.by) : null;
    return { ...parsed, intent: "order", request: { ...request, items: asItems(targets, wanted) } };
  }
  const editsNothing = (intent === "swap" || intent === "remove") && namesFood(request);
  return editsNothing ? { ...parsed, intent: "order" } : parsed;
}

function forFullCart(parsed: Parsed, cart: CartView): Parsed {
  if (parsed.intent === "set_quantity") return quantityOfNewDish(parsed, cart);
  if (parsed.intent === "swap" && parsed.changeOfMind && parsed.targets.length === 0) return { ...parsed, targets: [lastLine(cart)] };
  if (parsed.intent !== "order") return parsed;
  const { request, stated, denied } = parsed;
  const names = request.items.map((item) => item.words.join(" "));

  // "I don't want the idli" takes it out. "Dosa nahi, idli do" also says what comes instead.
  const unwanted = request.avoid.filter((phrase) => matchingLines(cart, phrase).length > 0);
  if (unwanted.length > 0) {
    return { ...parsed, intent: names.length > 0 || parsed.changeOfMind ? "swap" : "remove", targets: unwanted };
  }
  if (repeatsTheCart(parsed, names, cart)) {
    const quantity = request.items[0]!.quantity ?? request.quantity;
    if (quantity === null) return { ...parsed, intent: "show_cart" };
    if (names.length === 1) return { ...parsed, intent: "set_quantity", targets: names, change: { to: quantity } };
  }
  if (parsed.changeOfMind && names.length > 0 && !request.addition) {
    return { ...parsed, intent: "swap", targets: [lastLine(cart)] };
  }
  if (namesFood(request)) return parsed;
  if (request.quantity !== null) return { ...parsed, intent: "set_quantity", targets: [], change: { to: request.quantity } };
  // A rule or a limit alone is checked against the cart, which stays if it fits.
  const rules = [stated.diet, stated.maxTotal, stated.maxEta].some((rule) => rule !== null);
  const isAboutCart = rules || stated.allergens.length + request.avoid.length + denied.allergens.length > 0 || denied.diet;
  return isAboutCart ? { ...parsed, intent: "show_cart" } : parsed;
}

const lastLine = (cart: CartView) => cart.items.at(-1)!.name.toLowerCase().replace(/[^a-z ]/g, "");

/** "Masala dosa" when it is already there is no wish for a second one, unless something new is said about it. */
function repeatsTheCart({ request, stated }: Parsed, names: string[], cart: CartView): boolean {
  const { cuisine, restaurant, spice, sort, minRating, vegOnly, addition } = request;
  const saysMore = [cuisine, restaurant, spice, sort, minRating, stated.maxTotal, stated.maxEta].some((wish) => wish !== null);
  if (names.length === 0 || addition || vegOnly || saysMore) return false;
  return names.every((name) => cart.items.some((line) => isCalled(line.name, name)));
}

/** "One more vada" and "make it two idlis" can name a dish that is not in the cart yet. */
function quantityOfNewDish(parsed: Parsed, cart: CartView): Parsed {
  const { targets, change, request } = parsed;
  if (targets.length === 0 || !change || targets.some((phrase) => matchingLines(cart, phrase).length > 0)) return parsed;
  if ("by" in change && change.by > 0) {
    return { ...parsed, intent: "order", request: { ...request, items: asItems(targets, change.by), addition: true } };
  }
  if ("to" in change && cart.items.length === 1) {
    return { ...parsed, intent: "swap", targets: [], request: { ...request, items: asItems(targets, change.to) } };
  }
  return parsed;
}
