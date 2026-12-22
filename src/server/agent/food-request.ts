/** Reads what the user wants to eat: dishes, amounts, cuisine, restaurant, spice and what matters most. */
import { CUISINES, FILLER, isFoodWord, singular } from "./vocabulary";

export type RequestedItem = { words: string[]; quantity: number | null };

export type FoodRequest = {
  items: RequestedItem[];
  /** For the whole request, as in "for two". */
  quantity: number | null;
  cuisine: string | null;
  restaurant: string | null;
  spice: "spicy" | "mild" | null;
  /** Relative to what is in the cart. */
  compare: "milder" | "cheaper" | null;
  /** "fastest" or "cheapest": this decides, not the rating. */
  sort: "eta" | "price" | null;
  vegOnly: boolean;
  avoid: string[];
  /** "also add", "aur ek": goes into the current cart instead of starting a new one. */
  addition: boolean;
};

const RESTAURANT_WORDS = "hub|express|point|corner|junction|house|cafe|darbar|kitchen|co";
const NUMBERED_RESTAURANT = new RegExp(`\\b[a-z]+ (?:${RESTAURANT_WORDS}) \\d{1,3}\\b`);
const FROM_RESTAURANT =
  /\bfrom (?:the )?([a-z][a-z ]*?)(?= *(?:,|$)| (?:whatever|under|for|in|with|please|and|that|which)\b)/;

const SPICY = /\b(?:extra |very )?(?:spicy|teekha|tikha|teekhi|masaledar)\b/;
const MILD = /\bmild(?:er)?\b/;
const CHEAPEST = /\b(?:cheap|cheapest|affordable|inexpensive|sabse sast[aei]|lowest price|least expensive)\b/;
const CHEAPER = /\b(?:cheaper|less expensive|not (?:too |very |so )?(?:expensive|costly)|sast[aei])\b/;
const FAST = /\b(?:fast|fastest|quick|quickly|quickest|asap|jaldi|soon)\b/;
const FOR_PEOPLE = /\b(?:for (\d{1,2})(?: people| persons?| of us)?|(\d{1,2}) (?:log|logon|people)(?: ke liye)?)\b/;

export function dishWords(text: string | undefined): string[] {
  return (text?.match(/[a-z]+/g) ?? []).filter((w) => !FILLER.has(w)).map(singular);
}

/** Expects text that no longer contains stated limits, so "no peanuts" cannot become a wish for peanuts. */
export function readRequest(text: string): Omit<FoodRequest, "avoid" | "vegOnly" | "addition"> {
  let rest = text;
  const take = (pattern: RegExp): RegExpExecArray | null => {
    const match = pattern.exec(rest);
    if (match) rest = rest.replace(match[0], " ");
    return match;
  };

  const cheapest = take(CHEAPEST) !== null;
  const cheaper = take(CHEAPER) !== null;
  const fast = take(FAST) !== null;
  const restaurant = take(NUMBERED_RESTAURANT)?.[0] ?? take(FROM_RESTAURANT)?.[1] ?? null;
  const people = take(FOR_PEOPLE);
  const mild = take(MILD)?.[0];
  const spicy = take(SPICY) !== null;
  const cuisine = CUISINES.find(([pattern]) => take(pattern))?.[1] ?? null;

  let quantity = people ? Number(people[1] ?? people[2]) : null;
  const items: RequestedItem[] = [];
  // "I had a long day, get me a biryani": what comes before the first dish is only talk.
  const clauses = rest.split(",");
  const firstDish = clauses.findIndex((clause) => dishWords(clause).some(isFoodWord));
  for (const part of clauses.slice(Math.max(0, firstDish)).join(",").split(/,|\b(?:and|aur|plus|also)\b/)) {
    const number = /\b(\d{1,2})\b/.exec(part);
    const words = dishWords(part);
    const count = number ? Number(number[1]) : null;
    if (words.length > 0) items.push({ words, quantity: count });
    else quantity ??= count;
  }

  const isPlace = restaurant !== null && !restaurant.split(" ").every((w) => FILLER.has(w));
  return {
    items,
    quantity,
    cuisine,
    restaurant: isPlace ? restaurant : null,
    spice: mild ? "mild" : spicy ? "spicy" : null,
    compare: mild === "milder" ? "milder" : cheaper ? "cheaper" : null,
    sort: cheapest || cheaper ? "price" : fast ? "eta" : null,
  };
}
