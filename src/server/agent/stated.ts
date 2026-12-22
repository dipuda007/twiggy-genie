import { KNOWN_ALLERGENS, normalizeAllergens } from "../domain/allergens";
import { NOTHING_STATED, type Stated } from "./state";
import { FILLER, UNLISTED_INGREDIENTS, isFoodWord, singular } from "./vocabulary";

export type Found = {
  stated: Stated;
  /** Unwanted foods that are not allergens, for example "no chicken" or "no onion". */
  avoid: string[];
  /** "veg biryani" asks for one vegetarian dish; it does not say the user is vegetarian. */
  vegOnly: boolean;
  /** The message without the phrases understood here, so "no peanuts" is not read as a wish for peanuts. */
  rest: string;
};

/**
 * One or more words: "peanuts", "soy and dairy", "peanuts, soy". After a bare comma a word only
 * counts if the list goes on or ends there, so "no nuts, paneer biryani" stops at "nuts".
 */
const LIST = "((?:all |any |the )?[a-z]+(?: ?, ?[a-z]+(?= ?,| and | or | aur | please|$)| ?,? ?\\b(?:and|or|aur|ya) [a-z]+)*)";

const NOT_ALLERGIC = new RegExp(`\\bnot allergic to ${LIST}`, "g");
const ALLERGIES = [new RegExp(`\\ballergic to ${LIST}`, "g"), /\b([a-z]+)(?: se)? allerg(?:y|ic)\b/g];
const UNWANTED = [
  new RegExp(`\\b(?:no|without|avoid|bina|(?:do not|cannot|never) (?:eat|have|take|like|want)) ${LIST}`, "g"),
  /\b([a-z]+?)(?:[ -]free|less)\b/g,
  /\b([a-z]+) nahin? (?:khata|khati|khate|chahiye)\b/g,
];

const TIME_LIMIT = /\b(?:in |within |under |less than )?(\d{1,3}) ?(?:minutes?|mins?)\b(?: mein| me| ke andar| tak)?/g;
const HALF_HOUR = /\b(?:in |within |under )?(?:half an hour|aadhe ghante)\b(?: mein)?/g;
const HOUR = /\b(?:in |within |under )?(?:an|1) (?:hour|ghante)\b(?: mein)?/g;
const PRICE_LIMITS = [
  /\b(?:under|below|within|less than|cheaper than|max|maximum|up ?to|at most|(?:no|not) more than|budget(?: is| of)?) (?:rs )?(\d{2,5})\b(?: rs)?/g,
  /\b(?:rs )?(\d{2,5})(?: rs)? (?:ke andar|se kam|tak|ke neeche|or less|max|mein)\b/g,
  // "for 200 rupees": any other amount of money is a limit too, except in "above 200 rupees".
  /(?<!\b(?:above|over|more than|at least) )\b(?:for |in |around |about )?rs (\d{2,5})\b/g,
  /(?<!\b(?:above|over|more than|at least) )\b(?:for |in |around |about )?(\d{2,5}) rs\b/g,
];

const VEGAN = /\bvegan\b/g;
const EGGETARIAN = /\begg[ei]tarian\b/g;
const JAIN = /\bjain\b/g;
const VEGETARIAN =
  /\b(?:pure |only )?(?:vegetarian|veggie|shakahari)\b|\b(?:pure|only|am|hu|hoon|main) veg\b|\bveg (?=food|meal|dinner|lunch|khana|hu|hoon)/g;

function isUnlisted(word: string): boolean {
  return UNLISTED_INGREDIENTS.includes(singular(word));
}

function isKnownAllergen(word: string): boolean {
  const known: readonly string[] = KNOWN_ALLERGENS;
  return normalizeAllergens([word]).every((a) => known.includes(a));
}

/**
 * "peanuts, soy and jain food" lists two allergens and then moves on. The first word always
 * belongs to the list; a later one only if `belongs` says so. The rest goes back to the sentence.
 */
function splitList(list: string, belongs: (word: string, afterComma: boolean) => boolean) {
  const listed: string[] = [];
  const left: string[] = [];
  list.split(",").forEach((part, i) => {
    for (const word of part.split(" ").filter((w) => w && !FILLER.has(w))) {
      (listed.length === 0 || belongs(word, i > 0) ? listed : left).push(word);
    }
  });
  return { listed, left: left.join(" ") };
}

/** Pulls diet, allergens, price limit and time limit out of a normalised message. */
export function readStated(text: string): Found {
  const stated: Stated = { ...NOTHING_STATED };
  const allergens: string[] = [];
  const avoid: string[] = [];
  let rest = text;

  /** Removes every match. `use` may return words that belong to the rest of the sentence. */
  const cut = (pattern: RegExp, use: (captured: string) => string | void) => {
    rest = rest.replace(pattern, (_match, captured) => ` ${use(String(captured)) ?? ""} `);
  };

  // Time goes first: "within 30 minutes" must not become a limit of Rs 30.
  cut(HALF_HOUR, () => void (stated.maxEta = 30));
  cut(HOUR, () => void (stated.maxEta = 60));
  cut(TIME_LIMIT, (n) => void (stated.maxEta = Number(n)));
  for (const pattern of PRICE_LIMITS) cut(pattern, (n) => void (stated.maxTotal = Number(n)));

  cut(NOT_ALLERGIC, () => undefined);
  for (const pattern of ALLERGIES) {
    cut(pattern, (list) => {
      // An allergy we do not recognise is still passed on: the server warns that it cannot check it.
      const { listed, left } = splitList(list, isKnownAllergen);
      allergens.push(...normalizeAllergens(listed));
      return left;
    });
  }
  for (const pattern of UNWANTED) {
    cut(pattern, (list) => {
      const { listed, left } = splitList(
        list,
        (word, afterComma) => isKnownAllergen(word) || isUnlisted(word) || (isFoodWord(word) && !afterComma),
      );
      for (const word of listed) {
        const one = singular(word);
        if (one === "meat" || one === "nonveg") stated.diet = "veg";
        else if (isKnownAllergen(one)) allergens.push(...normalizeAllergens([one]));
        else if (isFoodWord(one) || isUnlisted(one)) avoid.push(one);
      }
      return left;
    });
  }

  cut(VEGAN, () => {
    stated.diet = "veg";
    allergens.push("dairy", "egg");
  });
  cut(EGGETARIAN, () => void (stated.diet = "eggetarian"));
  cut(VEGETARIAN, () => void (stated.diet = "veg"));
  cut(JAIN, () => void (stated.diet = "jain"));

  stated.allergens = [...new Set(allergens)].sort();
  return { stated, avoid, vegOnly: /\bveg\b/.test(rest), rest: rest.replace(/\s+/g, " ").trim() };
}
