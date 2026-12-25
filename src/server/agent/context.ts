/**
 * Settles what a message means next to the last question and the cart. "Masala dosa" after "two of
 * what?" is two dosas, and "under 900 please" with a full cart is about that cart, not a new order.
 */
import { KNOWN_ALLERGENS, normalizeAllergens } from "../domain/allergens";
import type { CartView } from "../mcp/schemas";
import { type CartLine, isCalled, matchingLines } from "./cart-lines";
import { type FoodRequest, namesFood } from "./reader/food-request";
import { pickOffered } from "./reader/pick-offered";
import { NOT_FOOD } from "./reader/food-rules";
import { clean } from "./reader/normalise";
import { type Intent, type Parsed, understand } from "./reader/understand";
import type { AgentState } from "./state";

export const EDITS: Intent[] = ["set_quantity", "swap", "remove"];

const NO_ALLERGY = /\b(?:none|nothing|no one|nobody|not food|no allerg[a-z]*|not allergic|never mind|koi nahi|go on|without checking|skip|ignore)\b/;
const LEAVE_OUT = /\b(?:leave|avoid|skip|out|without|remove|mat|nahi|nahin|not|never|cannot)\b/;
const STARTS_WITH_NO = /^(?:no|nope|nah|nahi|nahin|na|mat|rehne|leave|never mind)\b/;
const FINE = /^(?:(?:ok|okay|fine|alright|chalega|chalo|(?:theek|thik|teek) (?:hai|h)|add it|add|it|haan|ha|yes|please|daal do|dal do|do it|bhai|ji|then|toh)(?: |$))+$/;

/** Reads a message as the answer to what Genie said last. */
export function readMessage(message: string, state: AgentState): Parsed {
  const { open, options, question, pending, allergyDoubt } = state;
  const parsed = understand(pickOffered(message, options));
  const text = clean(message).replace(/[.,? ]+/g, " ").trim();
  if (allergyDoubt) return aboutAllergy(message, text, parsed, allergyDoubt);
  if (open?.unclearFood && !question && parsed.request.items.length === 0 && !parsed.question) {
    if (parsed.reply === "yes") return { ...parsed, reply: null, unclearFood: open.unclearFood };
    if (parsed.reply === "no" || LEAVE_OUT.test(text)) return understand(`no ${open.unclearFood}`);
  }
  if (question && !pending && !parsed.reply) {
    // Adding a dish to the cart spends nothing yet, so a plain "fine" is enough.
    if (question.kind === "add_dish" && FINE.test(text)) return { ...parsed, reply: "yes" };
    if (parsed.request.items.length === 0 && STARTS_WITH_NO.test(text)) return { ...parsed, reply: "no" };
  }
  return parsed;
}

/** "Peanuts" after "which food are you allergic to?" is an allergy, not a wish. The question stays open until it is settled. */
function aboutAllergy(message: string, text: string, parsed: Parsed, doubt: Parsed["allergyDoubt"]): Parsed {
  if (parsed.question) return { ...parsed, allergyDoubt: doubt };
  const known: readonly string[] = KNOWN_ALLERGENS;
  const named = normalizeAllergens([text]).filter((allergen) => known.includes(allergen));
  if (named.length > 0) {
    const answer = understand(`allergic to ${message}`);
    const allergens = [...new Set([...answer.stated.allergens, ...named])].sort();
    return { ...answer, reply: null, stated: { ...answer.stated, allergens }, allergyDoubt: null };
  }
  const isNone = parsed.reply === "no" || NO_ALLERGY.test(text) || text.split(" ").some((word) => NOT_FOOD.test(word));
  if (isNone) return { ...parsed, reply: null, allergyDoubt: null };
  return { ...parsed, allergyDoubt: parsed.allergyDoubt ?? doubt };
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
    items: namesDish || givesUpDish || open.unclearFood ? next.items : old.items,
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
  // "Cancel the biryani" can only mean the order that was placed.
  if (intent === "remove" && /\bcancel\b/.test(parsed.said)) return { ...parsed, intent: "ask_cancelling" };
  if (parsed.same && !namesFood(request)) return { ...parsed, intent: "usual" };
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
  if (parsed.same && !namesFood(parsed.request)) return { ...parsed, intent: "show_cart" };
  const { request, stated, denied } = parsed;
  const names = request.items.map((item) => item.words.join(" "));

  // "I don't want the idli" takes it out. "Dosa nahi, idli do" also says what comes instead.
  const unwanted = request.avoid.filter((phrase) => matchingLines(cart, phrase).length > 0);
  if (unwanted.length > 0) {
    return { ...parsed, intent: names.length > 0 || parsed.changeOfMind ? "swap" : "remove", targets: unwanted };
  }
  const { vegOnly, addition, cuisine, restaurant } = request;
  // "Non veg" or "veg one" after a bill is about what is on it.
  const onlyKind = (names.length === 1 && names[0] === "nonveg") || (names.length === 0 && vegOnly);
  if (onlyKind && !addition && cuisine === null && restaurant === null) return { ...parsed, intent: "swap", targets: [lastLine(cart)] };
  if (repeatsTheCart(parsed, names, cart)) {
    const others = cart.items.filter((line) => !names.some((name) => isCalled(line.name, name)));
    if (parsed.onlyThis && others.length > 0) return { ...parsed, intent: "remove", targets: others.map(phraseFor), request: { ...request, items: [] } };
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

const phraseFor = (line: CartLine) => line.name.toLowerCase().replace(/[^a-z ]/g, "").trim();
const lastLine = (cart: CartView) => phraseFor(cart.items.at(-1)!);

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
