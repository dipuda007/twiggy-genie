/**
 * Tells when an order is complete, so that the model is not asked once more only to say "I added it".
 * That request takes a second or two. Only what code can compare with the cart counts: dish names,
 * portions and spice. In every other case the model goes on, which is slower but can explain itself.
 */
import type { CartView } from "../mcp/schemas";
import { type CartLine, isCalled } from "./cart-lines";
import type { ToolGate } from "./gate";
import type { Parsed } from "./reader/understand";

const SEPARATORS = /[,.;&+]|\b(?:and|with|then|plus|also|aur)\b/;
/** The model answers in Hinglish, code cannot. */
const HINGLISH = /\b(?:kuch|mujhe|mere|chahiye|bhejo?|dedo|dena|lao|karo|hai|ek|aur|teekha|meetha|khana|andar|kam|wala|wali|bhai|yaar)\b|[\u0900-\u097f]/i;

/** Every part of the message names a dish, or there is only one part. */
function isPlain({ said, question, beyond, changeOfMind, onlyThis, same, request }: Parsed): boolean {
  const { items, cuisine, compare, sort, minRating, vegOnly, avoid } = request;
  const parts = said.split(SEPARATORS).filter((part) => part.trim() !== "");
  const needsJudgement = question ?? cuisine ?? compare ?? sort ?? minRating;
  if (needsJudgement !== null || vegOnly || changeOfMind || onlyThis || same) return false;
  return beyond.length === 0 && avoid.length === 0 && parts.length <= Math.max(1, items.length);
}

function hasSpice({ spice_level: level }: CartLine, wanted: Parsed["request"]["spice"]): boolean {
  return wanted === null || (wanted === "spicy" ? level >= 4 : level <= 2);
}

export function isFulfilled(gate: ToolGate, before: CartView, parsed: Parsed, message: string): boolean {
  const { cart, justAdded } = gate;
  const { intent, request } = parsed;
  if (intent !== "order" || justAdded.length === 0 || gate.refusal !== null || HINGLISH.test(message) || !isPlain(parsed)) return false;
  // The user has to hear that an older cart was replaced, or that another restaurant was picked.
  const place = cart?.restaurant;
  if (before.restaurant && before.restaurant.restaurant_id !== place?.restaurant_id) return false;
  if (request.restaurant !== null && request.restaurant !== place?.name.toLowerCase()) return false;
  return (
    justAdded.every((line) => hasSpice(line, request.spice)) &&
    request.items.every(({ words, quantity }) => {
      const portions = quantity ?? request.quantity ?? 1;
      return justAdded.some((line) => isCalled(line.name, words.join(" ")) && line.quantity === portions);
    })
  );
}

/** "I added Masala Dosa and Idli Sambar from Chaat Hub 1." The bill below it has the numbers. */
export function addedText({ cart, justAdded }: ToolGate): string {
  const names = justAdded.map(({ name }) => name);
  const last = names.pop();
  return `I added ${names.length > 0 ? `${names.join(", ")} and ` : ""}${last} from ${cart?.restaurant?.name}.`;
}
