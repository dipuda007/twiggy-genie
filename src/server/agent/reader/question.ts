/**
 * Tells a question from a request. A question is answered and changes nothing: asking "does it
 * have peanuts?" must neither add a peanut dish nor set a peanut rule.
 */
import { cuisineCalled, dishPhrases, isFood, isIngredient } from "./vocabulary";

type Topic =
  | "allergens"
  | "diet"
  | "spice"
  /** "What is in it?", "is it good?": everything the menu says about the dish. */
  | "everything"
  | "price"
  | "restaurant"
  /** Something no menu says, such as "halal" or how big a portion is. */
  | "not_listed"
  /** Total and arrival time of the cart, which the bill shows. */
  | "bill"
  | "order"
  | "cancelling"
  | "unknown";

export type Question = {
  topic: Topic;
  /** The dishes asked about. Empty means "it". */
  dishes: string[];
  /** The ingredients asked about, for "does it have peanuts?" */
  ingredients: string[];
  /** What the menus do not say, such as "halal". */
  notListed: string | null;
};

const OPENING = /^(?:(?:please|hi|hello|hey|so|ok|okay|and|but|also|btw|wait|genie|just|sorry|actually|bhai|yaar|haan|yes) )+/;
/** "Can you tell me if ..." asks for a fact, although it starts like a request. */
const TELL_ME = /^(?:(?:can|could) you )?(?:tell|check|confirm if|let me know|i want to know|do you know|batao)\b(?: me)?(?: (?:if|whether))?\b/;
const REQUEST = /^(?:(?:can|could|will|would) (?:you|u|we|i)|may i|shall we|how about|what about|make|add|remove|get|give|order|swap|replace|change|do not)\b/;
/** "What did I have?" asks. "What I had last time" is an order. */
const QUESTION_WORD = /^(?:is|are|was|does|do(?! not)|did|has|how|when|where|why|who|what(?! i\b)|which|kya|kab|kahan|kitna|kitne|kaisa|will|can|could|should|would(?! like)|any)\b|\bkya\b|\b(?:kitne|kitna|kitni) (?:ki|ka|ke|mein|hai|hoga|lagega|time|der)\b/;
/** "Yeh veg hai ya nonveg", "anda to nahi hai isme", "nuts nahi hain na": Hindi questions need no question mark. */
const ASKS_WITHOUT_MARK =
  /\b(?:hai|hain|hoga|hogi) (?:ya|or)\b|\bto(?:h)? nahi (?:hai|hain|hoga|honge|hota)\b|\b(?:hai|hain|nahi) na\b|^(?:is it )?(?:veg|spicy|jain) (?:or|ya) (?:not|nahi|no|nonveg|mild)$/;
const LIST_REQUEST = /^(?:(?:please|hi|hello|hey|so|ok|can you|could you) )*(?:show|list|suggest|recommend)\b/;
/** Asks what there is to order, which is answered with a list. */
const WHAT_IS_THERE =
  /\b(?:do you have|you got|is there (?:any|anything|something|a)|are there|any (?:other|good|restaurants?|places?)|which|options?|menu|what (?:can|should|do|could) (?:i|we|you)|what else|what is (?:good|best|popular|available|new|open)|recommend|suggest|milega)\b/;
const IT = /\b(?:it|this|that|these|those|they|them|isme|usme|iska|ye|yeh|my (?:order|food|cart|dish))\b/;

const ORDER =
  /\b(?:where|kahan|kidhar|track|status)\b|\b(?:when|kab)\b.*\b(?:food|order|khana|delivery|it|come|arrive|reach|aayega|ayega)\b|\b(?:go through|went through|delivered|on (?:its|the) way)\b|\b(?:did|has|is|was) (?:my|the) (?:order|food|kitchen|restaurant|rider)\b(?! (?:good|open|closed|any))/;
const BILL =
  /\b(?:how long|how soon|how much (?:longer|time)|kitna time|kitni der|kitna hua|total|bill|eta|what (?:all )?(?:is|do i have) (?:all )?in (?:the |my )?cart)\b|\bhow much (?:is|does|will) (?:it|this|that|everything|my|the (?:order|cart))\b/;

/** Questions people ask that the menus cannot answer. */
const UNLISTED_FACT = /\b(?:halal|kosher|organic|calories?|kcal|protein|carbs?|fat|msg|preservatives?|enough|serves?|portion size|how big|how many people)\b/;

const TOPICS: Array<[RegExp, Topic]> = [
  [UNLISTED_FACT, "not_listed"],
  [/\b(?:this|the|that|ye|yeh) (?:restaurant|place|hotel)\b/, "restaurant"],
  [/\b(?:spicy|mild|hot)\b/, "spice"],
  [/\b(?:allergen|allergy|ingredients?)\b/, "allergens"],
  [/\b(?:veg|vegetarian|vegan|nonveg|jain|eggetarian|chicken|mutton)\b/, "diet"],
  [/\b(?:kitne|kitna|price|cost|costs|rate|how much(?! time| longer))\b/, "price"],
];

/** Null for requests, and for questions about what there is to order. */
export function readQuestion(sentence: string): Question | null {
  const marked = sentence.endsWith("?");
  const opened = sentence.replace(/ ?\?$/, "").replace(OPENING, "");
  const text = opened.replace(TELL_ME, "").trim();
  const toldToTell = text !== opened;
  if (!marked && !toldToTell && !QUESTION_WORD.test(text) && !ASKS_WITHOUT_MARK.test(text)) return null;
  // "Yes?" is an unsure answer, not a question about food.
  if (/^(?:yes|no|ok|okay|sure|haan|confirm)$/.test(text)) return null;

  const about = (topic: Topic): Question => ({ topic, dishes: [], ingredients: [], notListed: null });
  // "Is my order cancelled?" asks about the order. "Can it be cancelled?" asks how that works.
  if (/(?<!\bbe )\bcancelled\b/.test(text)) return about("order");
  if (/\bcancel/.test(text)) return about("cancelling");
  const words = text.split(" ");
  if (!toldToTell && REQUEST.test(text) && !isWhatAboutAllergen(words)) return null;
  if (ORDER.test(text)) return about("order");

  const phrases = dishRuns(words);
  const ingredients = [...new Set(words)].filter((word) => isIngredient(word) && (phrases.includes(word) || !isFood(word)));
  const dishes = phrases.filter((phrase) => !ingredients.includes(phrase));
  if (dishes.length === 0 && BILL.test(text)) return about("bill");
  if (WHAT_IS_THERE.test(text) && !IT.test(text)) return null;

  const topic = ingredients.length > 0 ? "allergens" : TOPICS.find(([pattern]) => pattern.test(text))?.[1];
  const notListed = UNLISTED_FACT.exec(text)?.[0] ?? null;
  const aboutADish = IT.test(text) || notListed !== null || ingredients.length > 0 || (dishes.length > 0 && topic !== undefined);
  if (!aboutADish) return namesFood(text) ? null : about("unknown");
  // "Is there chicken in it?" is about the diet, and chicken is not the dish.
  const asked = topic === "diet" ? dishes.filter((dish) => !/^(?:chicken|mutton|veg|nonveg)$/.test(dish)) : dishes;
  return { topic: topic ?? "everything", dishes: asked, ingredients, notListed };
}

/** "What about dairy?" after a bill asks for a fact. "What about a dosa?" orders one. */
function isWhatAboutAllergen(words: string[]): boolean {
  return /^(?:what|how)$/.test(words[0]!) && words.some((word) => isIngredient(word) && !isFood(word));
}

function namesFood(text: string): boolean {
  return /\b(?:spicy|mild|rs|food|eat|khana)\b/.test(text) || text.split(" ").some((word) => isFood(word) || cuisineCalled(word));
}

/** Dish names that stand together. "Does the biryani contain egg" has two names, not "biryani egg". */
function dishRuns(words: string[]): string[] {
  const runs: string[][] = [[]];
  for (const word of words) {
    if (isFood(word)) runs.at(-1)!.push(word);
    else runs.push([]);
  }
  return runs.flatMap(dishPhrases);
}

/** True when the answer is a list of options. Asked only about sentences that `readQuestion` left over. */
export function asksForOptions(sentence: string): boolean {
  if (LIST_REQUEST.test(sentence) || /\b(?:options?|choices|dikhao|dikhaiye|dikha do)\b/.test(sentence)) return true;
  const text = sentence.replace(/ ?\?$/, "").replace(OPENING, "");
  if (REQUEST.test(text) || /^(?:yes|no|ok|okay|sure|haan|confirm)\b/.test(text)) return false;
  return sentence.endsWith("?") || QUESTION_WORD.test(text);
}
