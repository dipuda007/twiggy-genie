/**
 * Decides what a turn is allowed to do before any model runs. Keeping this in code means
 * "ask or act" and "was that a yes" have one answer that can be tested.
 */
import type { CartView } from "../mcp/schemas";
import { matchingLines } from "./cart-lines";
import { EDITS } from "./context";
import { namesFood } from "./reader/food-request";
import type { Intent, Parsed } from "./reader/understand";
import type { AgentState } from "./state";

export type AskReason = "nothing_specific" | "empty_cart" | "which_item" | "not_in_cart" | "which_allergen" | "wish_or_avoid";

export type Decision =
  /** Place the order of the bill the user has just seen. */
  | { kind: "confirm" }
  /** A yes, but not to the bill that is waiting on the server. Shows a fresh one. */
  | { kind: "new_bill" }
  /** A yes to a question, such as "should I cancel your order?" */
  | { kind: "accept" }
  | { kind: "decline" }
  /** Nothing understood while a bill waits: show it again and keep it. */
  | { kind: "repeat_bill" }
  | { kind: "unreadable" }
  /** Facts, the bill and what cannot be undone are answered by code, whatever engine is on. */
  | { kind: "by_code" }
  | { kind: "ask"; reason: AskReason }
  | { kind: "act" };

const BY_CODE: Intent[] = [
  "show_cart", "share_cart", "clear_cart", "track_order", "ask_dish", "ask_cancelling", "cancel_order", "keep_order", "change_address", "drop_rules",
];

/** What may still be done while it is unclear what the user is allergic to: nothing that leads to an order. */
const NO_FOOD: Intent[] = ["share_cart", "clear_cart", "track_order", "ask_dish", "ask_cancelling", "cancel_order", "keep_order", "change_address"];

type Turn = {
  parsed: Parsed;
  /** What was saved after the previous turn, so a bill found here was shown in an earlier message. */
  state: AgentState;
  cart: CartView;
  /** The bill on the user's screen when the message was sent. */
  confirmationId: string | null;
  hasModel: boolean;
};

export function decideTurn({ parsed, state, cart, confirmationId, hasModel }: Turn): Decision {
  const { pending, question } = state;
  if (parsed.reply === "yes") {
    // Two open tabs can show two bills. A yes only counts for the one on the screen it came from.
    if (pending && pending.confirmation_id === confirmationId) return { kind: "confirm" };
    if (!pending && question && !confirmationId) return { kind: "accept" };
    if (parsed.allergyDoubt) return { kind: "ask", reason: "which_allergen" };
    return cart.item_count > 0 ? { kind: "new_bill" } : { kind: "ask", reason: "nothing_specific" };
  }
  if (parsed.intent === "cancel_order" && question?.kind === "cancel_order") return { kind: "accept" };
  // "Cancel it" with nothing open means the order that was placed.
  const meansPlacedOrder = parsed.intent === "cancel_order" && !pending && !question;
  if (parsed.reply === "no" && !meansPlacedOrder) return { kind: "decline" };
  if (parsed.unread && !hasModel) return parsed.unclearFood ? { kind: "ask", reason: "wish_or_avoid" } : { kind: "unreadable" };
  // Ordering while these are unclear is never right, so they are asked again until they are settled.
  if (parsed.allergyDoubt && !NO_FOOD.includes(parsed.intent)) return { kind: "ask", reason: "which_allergen" };
  if (parsed.unclearFood && parsed.intent === "order") return { kind: "ask", reason: "wish_or_avoid" };
  if (BY_CODE.includes(parsed.intent)) return { kind: "by_code" };

  const doubt = findDoubt(parsed, cart);
  if (doubt === "nothing_specific" && pending) return { kind: "repeat_bill" };
  if (doubt === null) return { kind: "act" };
  if (!state.asked || parsed.smallTalk) return { kind: "ask", reason: doubt };
  if (doubt !== "nothing_specific") return { kind: "act" };
  // One question is enough. After "anything" the agent picks something, unless there is a cart to go on with.
  // Words it does not understand are no reason to put a dish in the cart.
  if (!parsed.handsOver) return { kind: "ask", reason: doubt };
  return cart.item_count > 0 ? { kind: "new_bill" } : { kind: "act" };
}

function findDoubt(parsed: Parsed, cart: CartView): AskReason | null {
  if (parsed.intent === "order") return isSpecific(parsed) ? null : "nothing_specific";
  if (!EDITS.includes(parsed.intent)) return null;
  if (cart.items.length === 0) return "empty_cart";
  if (parsed.targets.length === 0) return cart.items.length > 1 ? "which_item" : null;
  const matches = parsed.targets.map((phrase) => matchingLines(cart, phrase).length);
  if (matches.some((count) => count === 0)) return "not_in_cart";
  return matches.some((count) => count > 1) ? "which_item" : null;
}

const SWAP_COMMAND = /^(?:(?:please|can you|could you|ok|okay|now|then) )*(?:make|change|swap|replace|switch)\b|\b(?:karo|kardo|kar do)$/;
/** A second wish, more than one dish, or another menu. */
const MORE_TO_IT = /[,;&+]|\b(?:and|but|both|all|from|restaurants?|places?)\b/;

/**
 * "Make it less spicy" and "swap the dosa for something cheaper" compare numbers on one menu, so code does it even
 * when there is a model. A model may search instead of reading the menu, and then say that nothing milder exists.
 */
export function isPlainComparison({ intent, said, question, beyond, unread, request }: Parsed): boolean {
  const { compare, items, cuisine, restaurant, sort, minRating, vegOnly, avoid } = request;
  if (intent !== "swap" || compare === null || question || unread || items.length > 0 || vegOnly) return false;
  if (cuisine !== null || restaurant !== null || minRating !== null || avoid.length > 0 || beyond.length > 0) return false;
  if (sort !== null && compare !== "cheaper") return false;
  return SWAP_COMMAND.test(said) && !MORE_TO_IT.test(said);
}

/** True when there is something to search for, so the agent can act without asking. */
export function isSpecific({ request, stated, wantsMeal }: Parsed): boolean {
  if (namesFood(request) || request.quantity !== null || stated.maxTotal !== null || stated.maxEta !== null) return true;
  // "I am vegetarian" on its own is a rule to remember. "A vegetarian dinner" is a request.
  return wantsMeal && (stated.diet !== null || stated.allergens.length + request.avoid.length > 0);
}
