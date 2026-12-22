/**
 * Turns a user message into plain data without a model. Both engines use it: the rules
 * engine acts on all of it, and the model engine takes its limits and its "yes" from here,
 * so those never depend on what a model decided to notice.
 */
import { type FoodRequest, dishWords, readRequest } from "./food-request";
import { normalise } from "./normalise";
import type { Stated } from "./state";
import { readStated } from "./stated";
import { readReply } from "./yes-no";

export type Intent =
  | "order"
  | "browse"
  | "set_quantity"
  | "swap"
  | "remove"
  | "clear_cart"
  | "show_cart"
  | "track_order"
  | "cancel_order"
  | "usual";

export type Parsed = {
  reply: "yes" | "no" | null;
  intent: Intent;
  stated: Stated;
  request: FoodRequest;
  /** Words naming the cart line to change. Empty means "it". */
  target: string[];
  /** For set_quantity: an exact number ("make it two") or a step ("one more"). */
  change: { to: number } | { by: number } | null;
  /** The message asks for food at all, as opposed to only stating a rule. */
  wantsFood: boolean;
  /** "hi", "thanks": nothing to act on. */
  smallTalk: boolean;
};

type Edit = Pick<Parsed, "intent" | "target" | "change"> & { requestText: string };

function readQuantityEdit(text: string): Edit | null {
  const step = /\b(\d{1,2}) more\b ?(.*)/.exec(text) ?? /\b(\d{1,2}) aur\b()/.exec(text) ?? /\banother (1)\b()/.exec(text);
  if (step) {
    return { intent: "set_quantity", target: dishWords(step[2]), change: { by: Number(step[1]) }, requestText: "" };
  }
  const exact =
    /\bmake (?!me\b)(.*?) ?(?:to )?(\d{1,2})$/.exec(text) ??
    /\b(?:change|increase|reduce|set|update) (.*?) ?to (\d{1,2})\b/.exec(text) ??
    /^(.*?) ?(\d{1,2})(?: plates?)? (?:kar do|kardo|karo|kar dena)\b/.exec(text) ??
    /()\b(\d{1,2}) (?:instead|of (?:them|those|it))\b/.exec(text);
  if (!exact) return null;
  return { intent: "set_quantity", target: dishWords(exact[1]), change: { to: Number(exact[2]) }, requestText: "" };
}

function readSwap(text: string): Edit | null {
  const swap =
    /\b(?:swap|replace|change|switch|exchange)(?: out)? (.+?) (?:for|with|to|by) (.+)$/.exec(text) ??
    /\binstead of (.+?),? (?:get|give|add|order|i want) (.+)$/.exec(text) ??
    /^(.+?) (?:ki|ke) (?:jagah|badle|bajay)(?: par| pe)? (.+)$/.exec(text);
  if (swap) return { intent: "swap", target: dishWords(swap[1]), change: null, requestText: swap[2] ?? "" };

  // "make it less spicy" has no new dish: it asks for a different version of what is in the cart.
  const wish = readRequest(text);
  const comparing = wish.compare !== null || /\bmake it\b/.test(text);
  return comparing && wish.items.length === 0 ? { intent: "swap", target: [], change: null, requestText: text } : null;
}

function readRemoval(text: string): Edit | null {
  const removal =
    /\b(?:remove|delete|drop|take out|take off|cancel) (.+)$/.exec(text) ?? /^(.*?) ?(?:hata|nikal) (?:do|de)\b/.exec(text);
  if (!removal) return null;
  const everything = /\b(everything|all|sab)\b/.test(removal[1] ?? "");
  return { intent: everything ? "clear_cart" : "remove", target: dishWords(removal[1]), change: null, requestText: "" };
}

const SIMPLE_INTENTS: Array<[RegExp, Intent]> = [
  [/\bcancel\b.*\border\b|\border\b.*\bcancel\b|^cancel( it| that)?$/, "cancel_order"],
  [/\b(clear|empty|reset)\b.*\bcart\b|\bstart over\b|\bcart khali\b/, "clear_cart"],
  [/\b(my|the) (usual|regular)\b|\busual (order|wala)\b|\bsame as (last time|before|always)\b|\breorder\b|\brepeat\b.*\border\b|\bhamesha wala\b/, "usual"],
  [/\btrack\b|\bstatus\b|\bwhere\b.*\b(order|food|delivery)\b|\b(order|khana)\b.*\bkahan\b|\bkab (tak )?(aayega|ayega)\b/, "track_order"],
  [/\bcheck ?out\b|\bplace (it|(the |my )?order)\b|\b(show|view|see|what is in)\b.*\bcart\b|\bcart (dikhao|mein)\b/, "show_cart"],
  // The bill answers these: it has the total and the arrival time.
  [/\b(what is|how much is) (it|this|(the |my )?(total|bill|eta))\b|\bhow long\b|\bkitna (time|hua|paisa)\b|\b(total|bill) (kitna|batao|dikhao)\b/, "show_cart"],
];
const SMALL_TALK = /^((hi|hello|hey|hii|namaste|thanks|thank you|ok|okay|cool|great|bye|good (morning|afternoon|evening|night))[ ,]*)+$/;
const BROWSE =
  /^(?:(?:please|hi|hello|hey|so|ok|can you|could you)[ ,]+)*(?:show|list|suggest|recommend|which|what|any|do you have|is there|are there|how much|kya|kaunsa)\b|\b(?:options|menu)\b/;
const ADDITION = /\b(also|add|too|as well|along with|bhi|aur)\b/;
const WANTS_FOOD =
  /\b(food|meal|dinner|lunch|breakfast|snacks?|eat|hungry|order|want|get|give|something|anything|craving|khana|khane|kuch|chahiye|mangwa|mangao|bhej|bhejo)\b/;

export function understand(message: string): Parsed {
  const text = normalise(message);
  const { stated, avoid, vegOnly, rest } = readStated(text);

  const simple = SIMPLE_INTENTS.find(([pattern]) => pattern.test(text))?.[1];
  const edit: Edit | null = simple
    ? { intent: simple, target: [], change: null, requestText: "" }
    : (readQuantityEdit(rest) ?? readSwap(rest) ?? readRemoval(rest));

  return {
    reply: readReply(message),
    intent: edit?.intent ?? (BROWSE.test(rest) ? "browse" : "order"),
    stated,
    request: { ...readRequest(edit ? edit.requestText : rest), avoid, vegOnly, addition: ADDITION.test(rest) },
    target: edit?.target ?? [],
    change: edit?.change ?? null,
    wantsFood: WANTS_FOOD.test(rest),
    smallTalk: SMALL_TALK.test(text),
  };
}

/** True when there is something to search for, so the agent can act without asking. */
export function isSpecific(parsed: Parsed): boolean {
  const { request, stated } = parsed;
  if (request.items.length > 0 || request.cuisine || request.restaurant || request.spice || request.sort) return true;
  if (request.vegOnly || stated.maxTotal !== null || stated.maxEta !== null) return true;
  // "I am vegetarian" on its own is a rule to remember. "vegetarian dinner" is a request.
  return parsed.wantsFood && (stated.diet !== null || stated.allergens.length > 0);
}
