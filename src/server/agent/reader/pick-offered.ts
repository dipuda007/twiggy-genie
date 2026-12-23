import { clean } from "./normalise";

/** Something Genie offered in its last message. Price and time are known when it was a dish. */
export type Option = { label: string; price: number | null; eta: number | null };

const POSITIONS = [/\b(?:first|1st|1|pehla|pehli)\b/, /\b(?:second|2nd|2|doosra|dusra|doosri)\b/, /\b(?:third|3rd|3|teesra|teesri)\b/];
const CHEAPEST = /\b(?:cheapest|cheaper|sasta|sabse sasta)\b/;
const FASTEST = /\b(?:fastest|quickest)\b/;
const AMOUNT = /\b(\d{1,2}) (?:plates?|portions?|of (?:it|them|those))\b|\bfor (\d{1,2})\b/;
/** With only these words around it, a position is a choice and not part of another request. */
const CHOOSING = /\b(?:the|i|want|will|take|have|give|get|me|ok|okay|yes|please|pls|option|number|add|order|one|wala|wali|do|de|go|with|for|and)\b|[.,]/g;

function lowest(options: Option[], value: (option: Option) => number | null): Option | undefined {
  return [...options].sort((a, b) => (value(a) ?? Infinity) - (value(b) ?? Infinity))[0];
}

/**
 * "The second one" and "the cheapest, 2 plates" only mean something next to the last list. This
 * turns them into the option they stand for, so the parser reads "Order Dabeli from Urban Junction 109".
 */
export function pickOffered(message: string, options: Option[]): string {
  if (options.length === 0 || message.includes("?")) return message;
  const text = clean(message);
  const amount = AMOUNT.exec(text);
  const choice = text.replace(AMOUNT, " ").replace(CHOOSING, " ").trim();
  if (!/^[a-z0-9]+$/.test(choice) && choice !== "sabse sasta") return message;

  const position = POSITIONS.findIndex((pattern) => pattern.test(choice));
  const picked = CHEAPEST.test(choice)
    ? lowest(options, (o) => o.price)
    : FASTEST.test(choice)
      ? lowest(options, (o) => o.eta)
      : options[position];
  if (!picked) return message;
  return amount ? `${picked.label}, ${amount[1] ?? amount[2]} plates` : picked.label;
}
