/**
 * Finds what the parser is not sure about, so that Genie asks instead of guessing. Guessing wrong
 * here would put an allergen on somebody's plate.
 */
import { closestAllergenWord } from "../../domain/allergens";
import type { Clause } from "./clauses";
import type { FoodRequest } from "./food-request";
import { isSignal, isUnknownWord } from "./refusals";
import { BARE_ALLERGENS, isIngredient } from "./vocabulary";

/** Ordinary words that are one letter away from an allergen, such as "daily" and "dairy". */
const LOOKALIKES = new Set("better bitter batter barely cheat daily dream fairy khaya makan andar".split(" "));

/** "No peanats": next to a refusal, a word we do not know is compared with the allergens. */
export function correctAllergenTypos(words: string[]): string[] {
  if (!words.some(isSignal)) return words;
  return words.map((word) => (isUnknownWord(word) && !LOOKALIKES.has(word) ? (closestAllergenWord(word) ?? word) : word));
}

/** Words that go with wanting food. Any other word next to "meat" or "egg" may well turn it down. */
const WISHING = new Set(
  ("want wants wanna need needs would could can like love prefer crave craving cravings feel feeling fancy mood try having eat eating please pls plz kindly " +
    "give get bring send order ordering add show find suggest recommend looking look search make deliver mangwa mangao mangwao mangwana khana khani khane " +
    "khaana khilao khilado lao lado la do de dena dedo bhejo bhej chahiye chahie dikhao batao kar karo milega hoga something anything some kuch koi any " +
    "dish dishes item items meal lunch dinner breakfast brunch snack snacks starter starters curry curries gravy dry main course fried grilled roasted roast " +
    "tandoori boiled hot fresh tasty yummy delicious good nice best great favourite favorite heavy filling light healthy high protein rich lean based " +
    "type style option options variety combo full half small large big extra regular single double plate plates portion piece pieces quick quickly fast fastest " +
    "jaldi cheap cheapest cheaper sasta spicy mild milder veg nearby near around city restaurant place today tonight now aaj abhi raat dopahar shaam " +
    "morning evening afternoon night office home family friends party kids people person log thoda bahut accha acha achha badhiya mast ek hi hello hey haan yes yeah lekin nahin " +
    "genie bhai yaar ji sir madam wala wali wale mein me par pe tak liye under within budget rs minute hour less than about just only also too bhi toh").split(" "),
);
const isUnread = (word: string) => /[^a-z\d]/.test(word);
/** Meat words that are also parts of dish names. */
const MEAT = new Set(["chicken", "mutton", "nonveg", "seafood"]);

/**
 * "I gave up meat", "prawns and I are enemies". A message that names only an ingredient, next to
 * words that have nothing to do with wanting it, could mean yes or no. Returns that ingredient.
 */
export function unclearFood(rest: Clause[], { items }: FoodRequest): string | null {
  const isBare = (words: string[]) => words.length === 1 && !BARE_ALLERGENS.has(words[0]!) && (MEAT.has(words[0]!) || isIngredient(words[0]!));
  if (items.length === 0 || !items.every((item) => isBare(item.words))) return null;
  const others = rest.flatMap((clause) => clause.words).filter((word) => isUnread(word) || (isUnknownWord(word) && !WISHING.has(word)));
  return others.length > 0 ? items[0]!.words[0]! : null;
}
