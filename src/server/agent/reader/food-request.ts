/** Reads what the user wants to eat: dishes, amounts, cuisine, restaurant, spice and what matters most. */
import { exactAmount } from "./cart-edit";
import { type Clause, joinClauses, splitClauses } from "./clauses";
import { cuisineCalled, groupDishes, isFood } from "./vocabulary";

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
  /** "Fastest", "cheapest", "top rated": this decides, not the best match. */
  sort: "eta" | "price" | "rating" | null;
  minRating: number | null;
  /** "Something veg", without a dish that is veg. */
  vegOnly: boolean;
  /** Dishes and ingredients to leave out by name. */
  avoid: string[];
  /** "Also add": goes into the current cart instead of starting a new one. */
  addition: boolean;
};

const PLACE = "(?:hub|express|point|corner|junction|house|cafe|darbar|kitchen|co)";
const NUMBERED_PLACE = new RegExp(`\\b[a-z]+ ${PLACE} \\d{1,3}\\b`);
const KNOWN_PLACE = new RegExp(`\\b(?:chaat|dosa|royal|tadka|sweet|dragon|tiffin|desi|spice|urban|masala|green|biryani|grill|coastal) ${PLACE}\\b`);
const FROM_PLACE = /\bfrom (?:the |a |an )?([a-z][a-z ]*?)(?= *(?:,|$)| (?:whatever|under|for|in|with|please|and|that|which|near)\b)/;
/** "From the same place" and "from a restaurant nearby" name no restaurant. */
const NO_NAME = /\b(?:place|places|restaurant|restaurants|shop|outlet|hotel|dhaba|home|here|there|nearby|somewhere|anywhere|menu|cart|list|same|my)\b/;

const CHEAPEST = /\b(?:cheap|cheapest|affordable|inexpensive|sabse sast[aei]|lowest price|least expensive)\b/;
const CHEAPER = /\b(?:cheaper|less expensive|sast[aei])\b/;
const FAST = /\b(?:fast|fastest|quick|quickly|quickest|asap|jaldi|soon)\b/;
const TOP_RATED = /\b(?:top|best|highest|well) rated\b/;
const PEOPLE = /\b(?:(?:we are|hum) (\d{1,2})\b(?: hain)?|for (\d{1,2})\b(?! plate)(?: (?:people|persons?|of us|log))?|(\d{1,2}) (?:log|logon|people|persons?|of us)(?: ke liye)?)\b/;
const ADDITION = /\b(?:also|add|as well|along with|bhi|plus)\b|\btoo$/;

/** "Chicken 65" is the name of a dish. */
const MAX_AFTER_DISH = 20;

type Wishes = Omit<FoodRequest, "avoid" | "addition" | "minRating">;

export function readRequest(clauses: Clause[], given: { avoid: string[]; mild: boolean; minRating: number | null }): FoodRequest {
  const wishes = readWishes(joinClauses(clauses));
  return {
    ...wishes,
    spice: given.mild ? "mild" : wishes.spice,
    avoid: given.avoid,
    minRating: given.minRating,
    addition: clauses.some(({ words }) => ADDITION.test(words.join(" "))),
  };
}

function readWishes(text: string): Wishes {
  let rest = text;
  const take = (pattern: RegExp): RegExpExecArray | null => {
    const match = pattern.exec(rest);
    if (match) rest = rest.replace(match[0], " ");
    return match;
  };

  const place = take(NUMBERED_PLACE)?.[0] ?? take(KNOWN_PLACE)?.[0] ?? take(FROM_PLACE)?.[1] ?? null;
  const topRated = take(TOP_RATED) !== null;
  const cheapest = take(CHEAPEST) !== null;
  const cheaper = take(CHEAPER) !== null;
  const fast = take(FAST) !== null;
  const people = take(PEOPLE);
  const each = take(/\beach\b/) !== null;
  const milder = take(/\bmilder\b/) !== null;
  const mild = take(/\bmild\b/) !== null;
  const spicy = take(/\bspicy\b/) !== null;
  const cuisineWord = rest.split(" ").find((word) => cuisineCalled(word));
  const amount = cuisineWord ? take(new RegExp(`(?:\\b(\\d{1,2}) )?\\b${cuisineWord}\\b`))?.[1] : undefined;
  const { items, loose } = readItems(splitClauses(rest));
  const quantity = people ? Number(people[1] ?? people[2] ?? people[3]) : (loose ?? (amount ? Number(amount) : null));
  const dishes = items
    .filter(({ words }) => words.join(" ") !== "veg")
    // "We are 3, one pav bhaji each"
    .map((item) => (each && people && quantity ? { ...item, quantity: (item.quantity ?? 1) * quantity } : item));

  return {
    items: dishes,
    quantity,
    cuisine: cuisineWord ? cuisineCalled(cuisineWord) : null,
    restaurant: place && !NO_NAME.test(place) ? place : null,
    spice: mild || milder ? "mild" : spicy ? "spicy" : null,
    compare: milder ? "milder" : cheaper ? "cheaper" : null,
    sort: topRated ? "rating" : cheapest || cheaper ? "price" : fast ? "eta" : null,
    vegOnly: dishes.length < items.length,
  };
}

/**
 * A number is an amount before a dish ("2 masala dosa"), before a unit ("3 plates") or, when it is
 * small, right after a dish ("vada pav 2").
 * Any other number, as in "chicken 65", is ignored. `loose` is an amount in a clause of its own: "gulab jamun, 2 plates".
 */
function readItems(clauses: Clause[]): { items: RequestedItem[]; loose: number | null } {
  const items: RequestedItem[] = [];
  let loose: number | null = null;
  for (const { words } of clauses) {
    let dish: string[] = [];
    let quantity: number | null = null;
    const closeItem = () => {
      groupDishes(dish).forEach((group, i) => items.push({ words: group, quantity: i === 0 ? quantity : null }));
      dish = [];
      quantity = null;
    };
    words.forEach((word, i) => {
      if (isFood(word)) dish.push(word);
      if (!/^\d{1,2}$/.test(word)) return;
      const next = words.slice(i + 1).find((w) => !/^(?:plate|of|the|full|x)$/.test(w)) ?? "";
      if (isFood(next)) {
        closeItem();
        quantity = Number(word);
      } else if (dish.length > 0 && (words[i + 1] === "plate" || (i === words.length - 1 && Number(word) <= MAX_AFTER_DISH))) {
        quantity ??= Number(word);
      }
    });
    if (!words.some(isFood)) loose = exactAmount(words.join(" ")) ?? loose;
    closeItem();
  }
  return { items, loose };
}

/** True when the request says anything about food, apart from an amount. */
export function namesFood(request: FoodRequest): boolean {
  const { items, cuisine, restaurant, spice, compare, sort, minRating, vegOnly } = request;
  return items.length > 0 || vegOnly || [cuisine, restaurant, spice, compare, sort, minRating].some((wish) => wish !== null);
}
