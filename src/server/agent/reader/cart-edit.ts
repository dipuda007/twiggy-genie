/** Reads changes to what is already in the cart: "make it two", "one less", "remove the idli", "swap the dosa for a vada". */
import { type Clause, splitClauses } from "./clauses";
import { BARE_ALLERGENS, dishPhrases, isFood, isIngredient } from "./vocabulary";

/** An exact number ("make it two"), a step ("one more") or a factor ("double it"). */
export type QuantityChange = { to: number } | { by: number } | { times: number };

export type CartEdit = {
  intent: "set_quantity" | "swap" | "remove" | "clear_cart";
  /** Dishes naming the cart lines to change. Empty means "it". */
  targets: string[];
  change: QuantityChange | null;
  /** What the message says besides the edit, for example "and add a vada". */
  rest: Clause[];
};

const REMOVE = /\b(?:remove|delete|drop|cancel|take out|take off|get rid of|hata|nikal)\b/;
const EVERYTHING = /\b(?:everything|all|both|sab|dono|cart)\b/;
const IT = /\b(?:it|this|that|them|last)\b/;
const POLITE = "(?:actually|please|ok|okay|no|yes|sorry|just|only|sirf|make|it|that|now|then|and|ji|bhai)";

const LESS = [/\b(\d{1,2}) (?:less|fewer|kam)\b/, /\b(?:remove|cancel|drop|delete|take out|take off) (\d{1,2})\b/, /\b(\d{1,2}) (?:hata|nikal)\b/, /\b(?:reduce|decrease)\b.* by (\d{1,2})\b/];
const MORE = [/\b(\d{1,2}) (?:more|extra)\b(?! (?:thing|item|dish|minute))/, /\b(?:increase|add)\b.* by (\d{1,2})\b/, /\banother( 1)?$/];
const EXACT = [
  /\bmake (?!me\b|an?\b)(?:(?!order|from)[a-z]+ )*(\d{1,2})\b/,
  /\b(?:change|increase|reduce|decrease|set|update|bring|cut)\b.* to (\d{1,2})\b/,
  /\b(\d{1,2})(?: plate)? (?:kar do|kardo|karo|kar dena|kar dijiye)\b/,
  // "Ek hi kaafi hai", "5 chahiye", "2 is enough"
  /\b(\d{1,2})(?: hi)?(?: plate)?(?: is| are)? (?:kaafi|enough|chahiye|bas|will do)\b/,
  /\b(?:just|only) (\d{1,2})\b/,
  /\b(\d{1,2}) (?:instead|of (?:them|those|these|it|that))\b/,
  // "2 plates please" and nothing else.
  new RegExp(`^(?:${POLITE} )*(\\d{1,2})(?: plate)?(?: ${POLITE})*$`),
];

function numberIn(text: string, patterns: RegExp[]): number | null {
  for (const pattern of patterns) {
    const match = pattern.exec(text);
    if (match) return Number(match[1] ?? 1);
  }
  return null;
}

function readQuantity(text: string): QuantityChange | null {
  // "Double it", but not "double cheese pizza".
  const factor = /\b(double|triple)(?= (?:it|that|them|this|the|my|everything|kar|please)\b|$)/.exec(text)?.[1];
  if (factor) return { times: factor === "double" ? 2 : 3 };
  const less = numberIn(text, LESS);
  if (less !== null) return { by: -less };
  const more = numberIn(text, MORE);
  if (more !== null) return { by: more };
  const exact = numberIn(text, EXACT);
  return exact === null ? null : { to: exact };
}

/** The number in "make it 2" or "2 plates", when that is all a clause says. */
export function exactAmount(text: string): number | null {
  const change = readQuantity(text);
  return change && "to" in change ? change.to : null;
}

/** "Swap X for Y", or "make it a paneer biryani", which swaps whatever is there. */
function readSwap(text: string): { from: string; to: string } | null {
  const named = /\b(?:swap|replace|exchange|switch|change)(?: out)? (.+?) (?:for|with|to|by) (.+)$/.exec(text);
  // "Swap out anything with peanuts" is a rule about every dish, and food-rules.ts reads it.
  if (named && /^(?:any|every|all|whatever)/.test(named[1]!)) return null;
  if (named) return { from: named[1]!, to: named[2]! };
  const it = /\bmake (?:it|that|this)\b (.+)$/.exec(text)?.[1];
  // "Make it quick" wishes for nothing that a different dish could give.
  return it && /\b(?:spicy|mild|milder|cheaper)\b/.test(it) || it?.split(" ").some(isFood) ? { from: "", to: it } : null;
}

/** "Remove the peanuts" names no dish. It is a rule, and food-rules.ts reads it. */
const dishesIn = (words: string[]) => dishPhrases(words).filter((phrase) => !BARE_ALLERGENS.has(phrase));

/** "Remove the dosa and the idli": the idli is also on the list, but "and add a vada" is not. */
function namesOnlyDishes({ words, joined }: Clause): boolean {
  return joined && words.some(isFood) && words.every((word) => isFood(word) || /^(?:the|my|a|both|also)$/.test(word));
}

export function readCartEdit(text: string): CartEdit | null {
  const clauses = splitClauses(text);
  for (const [i, { words }] of clauses.entries()) {
    const said = words.join(" ");
    const others = [...clauses.slice(0, i), ...clauses.slice(i + 1)];
    const targets = dishesIn(words);

    const change = readQuantity(said);
    // "Gulab jamun, 2 plates" orders two of the dish just named. It is no edit, and food-request.ts reads it.
    const namedBefore = clauses.slice(0, i).some((clause) => dishesIn(clause.words).length > 0);
    if (change && "to" in change && targets.length === 0 && namedBefore) return null;
    if (change) return { intent: "set_quantity", targets, change, rest: others };

    if (REMOVE.test(said)) {
      const next = clauses.slice(i + 1);
      const listEnd = next.findIndex((clause) => !namesOnlyDishes(clause));
      const listed = listEnd < 0 ? next : next.slice(0, listEnd);
      const all = [...targets, ...listed.flatMap((clause) => dishesIn(clause.words))];
      const rest = others.filter((clause) => !listed.includes(clause));
      if (all.length === 0 && EVERYTHING.test(said)) return { intent: "clear_cart", targets: [], change: null, rest };
      if (all.length > 0 || (IT.test(said) && !words.some(isIngredient))) return { intent: "remove", targets: all, change: null, rest };
    }

    const swap = readSwap(said);
    if (swap) {
      const wish: Clause = { words: swap.to.split(" "), joined: false };
      return { intent: "swap", targets: dishesIn(swap.from.split(" ")), change: null, rest: [...others, wish] };
    }
  }
  return null;
}
