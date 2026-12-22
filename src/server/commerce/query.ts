import { findAllergens } from "../domain/allergens";
import type { SearchInput } from "../mcp/schemas";

type Filters = Pick<SearchInput, "diet" | "max_price" | "max_eta_minutes" | "min_spice" | "max_spice" | "sort_by">;

/** Checked in order: "less spicy" has to be read before "spicy". */
const DESCRIBING_WORDS: Array<[RegExp, Filters]> = [
  [/\b(less|not|non|not too)[\s-]+spicy\b|\bmild\b|\blight\b/g, { max_spice: 2 }],
  [/\b(spicy|teekha|tikha)\b/g, { min_spice: 4 }],
  [/\b(cheap|cheapest|sasta)\b/g, { sort_by: "price" }],
  [/\b(fast|fastest|quick|quickest)\b/g, { sort_by: "eta" }],
  [/\b(top|best|highest)[\s-]+rated\b/g, { sort_by: "rating" }],
  [/\bjain\b/g, { diet: "jain" }],
];

const EXCLUSIONS = [
  /\b(?:no|without|non|minus|bina)[\s-]+(\p{L}+(?:\s+nuts?)?)/gu,
  /\b(\p{L}+(?:\s+nuts?)?)[\s-]+free\b/gu,
  /\b(egg)less\b/gu,
];

/**
 * Models often put a whole request into `query` ("spicy chinese under 300, no peanuts"). The
 * matcher only knows names, so limits are taken out of the text first. Without this, "no
 * peanuts" would search for peanuts.
 */
export function readQuery(raw: string): { text: string; filters: Filters; allergens: string[] } {
  let text = raw.toLowerCase().replace(/\bnon[\s-]*veg(etarian)?\b/g, "nonveg");
  const filters: Filters = {};
  const allergens = new Set<string>();

  text = text.replace(/\b(?:in|within|under)\s*(\d+)\s*min(?:ute)?s?\b/g, (_, minutes: string) => {
    filters.max_eta_minutes = Number(minutes);
    return " ";
  });
  text = text.replace(/\b(?:under|below|less than|up ?to|within|max)\s*(?:rs\.?|inr|₹)?\s*(\d+)\b/g, (_, rupees: string) => {
    filters.max_price = Number(rupees);
    return " ";
  });
  for (const pattern of EXCLUSIONS) {
    text = text.replace(pattern, (whole: string, word: string) => {
      const found = findAllergens(word);
      found.forEach((a) => allergens.add(a));
      return found.length > 0 ? " " : whole;
    });
  }
  for (const [pattern, meaning] of DESCRIBING_WORDS) {
    text = text.replace(pattern, () => {
      Object.assign(filters, meaning);
      return " ";
    });
  }
  return { text: text.trim(), filters, allergens: [...allergens] };
}
