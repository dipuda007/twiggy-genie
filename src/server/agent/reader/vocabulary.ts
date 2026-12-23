/**
 * The food words the parser knows. Everything else in a message is ignored, so "hi genie" is
 * never searched as a dish. A test compares MENU with data/dishes.json, so the two cannot drift apart.
 */
import { findAllergens } from "../../domain/allergens";

/** Every dish on the menus, by cuisine, without what stands in brackets: "Veg Thali (Coastal) (Combo)". */
export const MENU: Record<string, string[]> = {
  "South Indian": ["Mysore Masala Dosa", "Chettinad Chicken", "Rava Upma", "Idli Sambar", "Medu Vada", "Masala Dosa", "Lemon Rice"],
  "North Indian": [
    "Jeera Rice", "Chole Bhature", "Dal Makhani", "Aloo Paratha", "Rogan Josh", "Butter Chicken", "Paneer Butter Masala", "Kadai Paneer",
  ],
  Chinese: ["Veg Manchurian", "Kung Pao Chicken", "Chilli Paneer", "Schezwan Fried Rice", "Egg Fried Rice", "Veg Hakka Noodles"],
  Biryani: ["Paneer Biryani", "Egg Biryani", "Veg Dum Biryani", "Mutton Biryani", "Hyderabadi Chicken Biryani"],
  "Street Food": ["Pav Bhaji", "Vada Pav", "Pani Puri", "Dabeli", "Bhel Puri", "Chicken Kathi Roll"],
  Healthy: ["Sprouts Chaat", "Paneer Tikka Salad", "Millet Khichdi", "Grilled Chicken Bowl", "Quinoa Salad"],
  Seafood: ["Veg Thali", "Fish Fry", "Crab Masala", "Prawn Curry"],
  Desserts: ["Rasmalai", "Fruit Custard", "Peanut Chikki", "Gulab Jamun", "Chocolate Brownie"],
};

const DISHES = Object.values(MENU).flat().map((name) => name.toLowerCase());
const DISH_WORDS = DISHES.map((name) => name.split(" "));
/** "nonveg" and "seafood" are not dish names, but people order them and the search knows them. */
const MENU_WORDS = new Set([...DISH_WORDS.flat(), "nonveg", "seafood"]);

/** Dishes people ask for that no menu has. Knowing them lets Genie say so instead of ignoring the wish. */
const OTHER_FOODS = new Set(
  ("pizza burger naan roti chapati pasta sandwich samosa momo kofta raita lassi coffee tea chai juice coke pepsi cola soda water drink soup sushi taco pulao " +
    "korma kebab shawarma haleem uttapam pongal poha maggi fries cake icecream kheer halwa jalebi ladoo smoothie wrap steak").split(" "),
);

/** Ingredients people leave out that the menus do not list, so nobody can check them. */
export const UNLISTED_INGREDIENTS = new Set(["onion", "garlic", "mushroom", "aloo", "sugar", "coriander", "tomato", "capsicum", "beef", "pork"]);

/** Allergens nobody orders on their own. Alone they are always something to avoid. */
export const BARE_ALLERGENS = new Set(["peanut", "nut", "treenut", "gluten", "soy", "dairy", "lactose", "shellfish"]);

/** "Chicken mutton" is two kinds of meat, not one dish. */
export const MEATS = new Set(["chicken", "mutton", "fish", "prawn", "crab"]);
const areBothMeats = (group: string[], word: string) => MEATS.has(word) && group.every((other) => MEATS.has(other));

/** Words that mostly describe another dish: after "chicken" the name goes on, after "dosa" it is complete. */
const DESCRIBING = new Set(["chicken", "paneer", "masala", "egg"]);
const KINDS_OF_DISH = new Set(
  [...DISH_WORDS.map((words) => words.at(-1)!), "idli", "dal", "chole"].filter((word) => !DESCRIBING.has(word)),
);

export function isMenuWord(word: string): boolean {
  return MENU_WORDS.has(word);
}

export function isFood(word: string): boolean {
  return MENU_WORDS.has(word) || OTHER_FOODS.has(word);
}

/** Something a user can refuse or be allergic to, as opposed to a whole dish. */
export function isIngredient(word: string): boolean {
  return UNLISTED_INGREDIENTS.has(word) || findAllergens(word).length > 0;
}

/** The cuisine to look in when the dish itself is not allowed: the one with the dish that shares most words. */
export function cuisineOf(words: string[]): string | null {
  const shared = (name: string) => name.toLowerCase().split(" ").filter((word) => words.includes(word)).length;
  const closest = Object.entries(MENU)
    .map(([cuisine, names]) => ({ cuisine, score: Math.max(...names.map(shared)) }))
    .reduce((best, next) => (next.score > best.score ? next : best));
  return closest.score > 0 ? closest.cuisine : null;
}

function onOneDish(words: string[]): boolean {
  return DISH_WORDS.some((dish) => words.every((word) => dish.includes(word)));
}

function isComplete(words: string[]): boolean {
  const last = words.at(-1)!;
  return DISHES.includes(words.join(" ")) || KINDS_OF_DISH.has(last) || OTHER_FOODS.has(last) || BARE_ALLERGENS.has(last);
}

/**
 * Splits food words into dishes: "masala dosa idli" is two. A word joins the dish before it when
 * some real dish has both, or when that dish is not complete yet ("mutton" + "noodles").
 */
export function groupDishes(words: string[]): string[][] {
  const groups: string[][] = [];
  for (const word of words) {
    const group = groups.at(-1);
    if (group && !areBothMeats(group, word) && (onOneDish([...group, word]) || (!isComplete(group) && !BARE_ALLERGENS.has(word)))) group.push(word);
    else groups.push([word]);
  }
  return groups;
}

/** Dish names in a piece of text, each as one phrase. */
export function dishPhrases(words: string[]): string[] {
  return groupDishes(words.filter(isFood)).map((group) => group.join(" "));
}

const LONGEST_FIRST = [...DISHES].sort((a, b) => b.length - a.length);

/** Dish names a text mentions in full. "Mysore Masala Dosa" does not also count as "Masala Dosa". */
export function dishesNamedIn(text: string): string[] {
  let rest = text.toLowerCase();
  return LONGEST_FIRST.filter((name) => {
    const found = rest.includes(name);
    rest = rest.replaceAll(name, " ");
    return found;
  });
}

/** One word for each cuisine. spellings.ts joins "south indian" and turns "something sweet" into "dessert". */
const CUISINES: Record<string, string> = {
  southindian: "South Indian",
  northindian: "North Indian",
  chinese: "Chinese",
  streetfood: "Street Food",
  healthy: "Healthy",
  seafood: "Seafood",
  dessert: "Desserts",
};

export function cuisineCalled(word: string): string | null {
  return CUISINES[word] ?? null;
}
