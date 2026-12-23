/** Finding the cart lines a user talks about. */
import type { CartView } from "../mcp/schemas";

export type CartLine = CartView["items"][number];

export function nameWords(name: string): string[] {
  return name.toLowerCase().match(/[a-z]+/g) ?? [];
}

/** Names are read in lower case and shown as the restaurants write them. */
export function titleCase(name: string): string {
  return name.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

/** True when every word of the phrase is in the dish name: "chicken biryani" is "Hyderabadi Chicken Biryani (Large)". */
export function isCalled(name: string, phrase: string): boolean {
  const have = nameWords(name);
  return phrase.split(" ").every((word) => have.includes(word));
}

export function matchingLines(cart: CartView, phrase: string): CartLine[] {
  return cart.items.filter((line) => isCalled(line.name, phrase));
}
