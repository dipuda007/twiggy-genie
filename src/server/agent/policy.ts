/**
 * Decides what a turn is allowed to do before any model runs. Keeping this in code means
 * "ask or act" and "was that a yes" have one answer that can be tested.
 */
import type { CartView } from "../mcp/schemas";
import type { FoodRequest } from "./food-request";
import type { AgentState } from "./state";
import { type Intent, type Parsed, isSpecific } from "./understand";

export type AskReason = "nothing_specific" | "empty_cart" | "which_item" | "not_in_cart";

export type Decision =
  | { kind: "confirm" }
  | { kind: "decline" }
  | { kind: "ask"; reason: AskReason }
  | { kind: "act" };

export type CartLine = CartView["items"][number];

const EDITS: Intent[] = ["set_quantity", "swap", "remove"];

/** Cart lines whose name contains every target word. No target words means "it": any line. */
export function matchingLines(cart: CartView, target: string[]): CartLine[] {
  return cart.items.filter((line) => target.every((word) => line.name.toLowerCase().includes(word)));
}

function doubtAboutEdit(parsed: Parsed, cart: CartView): AskReason | null {
  if (cart.items.length === 0) {
    // "something less spicy" with an empty cart is an ordinary request.
    return parsed.intent === "swap" && parsed.target.length === 0 && isSpecific(parsed) ? null : "empty_cart";
  }
  const matches = matchingLines(cart, parsed.target).length;
  if (matches === 0) return "not_in_cart";
  return matches > 1 ? "which_item" : null;
}

/**
 * `state` is what was saved after the previous turn, so a pending confirmation found here was
 * always shown to the user in an earlier message.
 */
export function decideTurn(parsed: Parsed, state: AgentState, cart: CartView): Decision {
  const calledOff = parsed.reply === "no" || parsed.intent === "cancel_order";
  if (state.pending && parsed.reply === "yes") return { kind: "confirm" };
  if (state.pending && calledOff) return { kind: "decline" };
  if (parsed.intent === "cancel_order") return { kind: "act" };
  if (parsed.reply === "no") return { kind: "decline" };
  // A yes with nothing pending shows the cart again instead of ordering it.
  if (parsed.reply === "yes" && cart.items.length > 0) return { kind: "act" };

  const doubt = findDoubt(parsed, cart);
  // One question is enough. After that the agent picks something and shows a preview.
  if (doubt === null || (state.asked && !parsed.smallTalk)) return { kind: "act" };
  return { kind: "ask", reason: doubt };
}

function findDoubt(parsed: Parsed, cart: CartView): AskReason | null {
  if (EDITS.includes(parsed.intent)) return doubtAboutEdit(parsed, cart);
  return parsed.intent === "order" && !isSpecific(parsed) ? "nothing_specific" : null;
}

/** Joins an answer to the question before it: "make it two", "two of what?", "masala dosa". */
export function completeRequest(open: Parsed | null, answer: Parsed, cart: CartView): Parsed {
  if (!open || answer.intent !== "order" || answer.reply) return answer;
  const [named] = answer.request.items;
  if (EDITS.includes(open.intent) && cart.items.length > 0) {
    const namesLine = named && named.quantity === null && matchingLines(cart, named.words).length > 0;
    return namesLine ? { ...open, stated: answer.stated, target: named.words } : answer;
  }
  const wanted = open.change && "to" in open.change ? open.change.to : open.request.quantity;
  return { ...answer, request: mergeRequests({ ...open.request, quantity: wanted }, answer.request) };
}

function mergeRequests(old: FoodRequest, next: FoodRequest): FoodRequest {
  return {
    ...next,
    items: next.items.length > 0 ? next.items : old.items,
    quantity: next.quantity ?? old.quantity,
    cuisine: next.cuisine ?? old.cuisine,
    restaurant: next.restaurant ?? old.restaurant,
    spice: next.spice ?? old.spice,
    sort: next.sort ?? old.sort,
    vegOnly: next.vegOnly || old.vegOnly,
    avoid: [...old.avoid, ...next.avoid],
  };
}
