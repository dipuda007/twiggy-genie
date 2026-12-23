/** Maps the many ways people write a word to the one the parser looks for. English and Hinglish. */
import { isFood, isIngredient } from "./vocabulary";

/** One spelling on the left, what people type on the right. Plurals need no entry. */
const SAME_WORD: Record<string, string> = {
  biryani: "biriyani briyani biriani biryaani",
  dosa: "dosai dhosa dosha",
  idli: "idly idlies",
  vada: "wada vadai vade",
  paneer: "panner paner",
  egg: "anda ande",
  chicken: "murgh murg chiken chikn chickn",
  mutton: "lamb keema",
  nonveg: "meat maas mans gosht nonvegetarian",
  rice: "chawal",
  noodles: "noodle chowmein",
  prawn: "shrimp jhinga jheenga",
  fish: "machhi machli machhli machi",
  crab: "kekda",
  dal: "daal dhal",
  aloo: "alu potato potatoes",
  paratha: "parantha parata prantha",
  chole: "chhole chola chana",
  kadai: "karahi kadhai kadahi",
  schezwan: "szechuan schezuan sichuan shezwan szechwan",
  kathi: "kaati kati frankie",
  sprouts: "sprout",
  onion: "pyaaz pyaz kanda",
  garlic: "lahsun lehsun lasun",
  dairy: "doodh",
  jain: "jains",
  veg: "vegetable",
  dessert: "sweets mithai meetha meethi",
  healthy: "light halka",
  northindian: "punjabi",
  vegetarian: "veggie shakahari shakahaari sakahari",
  spicy: "teekha tikha teekhi tikhi mirch mirchi masaledar",
  mild: "bland pheeka phika",
  nahi: "nahin nhi nai",
  no: "zero",
  without: "minus bina",
  allergy: "intolerant intolerance anaphylactic anaphylaxis",
  reaction: "sick ill vomit vomiting rash rashes hives swell swelling swollen itch itching itchy throat bloated cramp kill die hospital",
  dislike: "hate",
  double: "dugna twice",
  only: "sirf",
  minute: "min",
  hour: "hr ghanta ghante",
  plate: "portion serving",
};
const SPELLINGS = new Map(Object.entries(SAME_WORD).flatMap(([word, others]) => others.split(" ").map((other) => [other, word] as const)));

/** Typos that follow a pattern, so nobody has to list them all. */
const TYPOS: Array<[RegExp, string]> = [
  [/^v[ae]g[aei]?t[aeiou]*r[aeiou]*ns?$/, "vegetarian"],
  [/^egg?[aei]?t[aeiou]*r[aeiou]*ns?$/, "eggetarian"],
  // No diet here allows fish without meat, so this one gets the stricter diet and never meat.
  [/^pesc[aeo]t[a-z]*$/, "eggetarian"],
  [/^allergens?$/, "allergen"],
  [/^al+er[gj][a-z]*$|^alleg[a-z]*$/, "allergy"],
];

/** "Spice House 7" and "Sweet Corner 85" are restaurants, not wishes. */
const NOT_A_PLACE = "(?! (?:hub|express|point|corner|junction|house|cafe|darbar|kitchen|co)\\b)";
const SPICY = "(?:spicy|spice|teekha|tikha|teekhi|mirch)";
const NO_MEAT = "(?:no|not|not eat|never eat) (?:any )?(?:meat|non ?veg)";
const VEGETARIAN = `(?:veg|shakahari|veg(?!an\\b)[a-z]*n|${NO_MEAT})`;
/** What may stand between "vegetarian" and "egg is fine". A "no" or "not" there means the opposite. */
const GLUE = "(?: (?:[,.]|but|and|i|we|am|is|are|for|also|can|do|who|though|lekin|par|hoon|hu|hain|hai))*";

/** Whole phrases, applied in this order, before single words. */
const PHRASES: Array<[RegExp, string]> = [
  [/\b(?:golgappa|gol gappa|panipuri)s?\b/g, "pani puri"],
  [/\bbhelpuri\b/g, "bhel puri"],
  [/\bvada pao\b/g, "vada pav"],
  [/\bpa[ov] ?bhaji\b/g, "pav bhaji"],
  [/\bras malai\b/g, "rasmalai"],
  [/\bgulabjamuns?\b/g, "gulab jamun"],
  [/\bchow mein\b/g, "noodles"],
  [/\bice creams?\b/g, "icecream"],
  [/\bsea food\b/g, "seafood"],
  [/\bshell fish\b/g, "shellfish"],
  [new RegExp(`\\bspices?\\b${NOT_A_PLACE}`, "g"), "spicy"],
  [new RegExp(`\\bsweet(?: dish(?:es)?)?\\b${NOT_A_PLACE}`, "g"), "dessert"],
  [/\bsouth indian\b/g, "southindian"],
  [/\bnorth indian\b/g, "northindian"],
  [/\bindo chinese\b/g, "chinese"],
  [/\bstreet food\b/g, "streetfood"],
  // One allergen, two words. Joined, so that "peanut butter" is not read as butter.
  [/\b(tree|pine|brazil|macadamia|monkey|ground|cashew|hazel|wal) nuts?\b/g, "$1nut"],
  [/\b(soya?|almond) (milk|sauce)\b/g, "$1$2"],
  [/\bpeanut butter\b/g, "peanutbutter"],
  [/\begg (?:white|yolk)s?\b/g, "egg"],
  [/\bco?eliac\b/g, "gluten allergy"],
  [/\b(egg|nut|peanut|dairy|gluten|meat)less\b/g, "without $1"],

  // "Vegetarian but egg is fine" is a diet of its own.
  [new RegExp(`\\b${VEGETARIAN}\\b${GLUE} (?:eggs?|anda|ande)(?: (?:is|are|also|bhi|toh))* (?:fine|ok|okay|allowed|good|cool|chalega|chalta|chalte)\\b`, "g"), "eggetarian"],
  [new RegExp(`\\b${VEGETARIAN}\\b${GLUE} (?:eats?|have|has|take|includ[a-z]*|except|except for) eggs?\\b(?! (?:biryani|fried|rice))`, "g"), "eggetarian"],
  [new RegExp(`\\beats? eggs?${GLUE} ${NO_MEAT}\\b`, "g"), "eggetarian"],
  [/\bnon (?:veg|veg[a-z]*n)s?\b/g, "nonveg"],

  // Two words with one meaning that would be read wrongly one by one.
  [new RegExp(`\\b(?:less|kam) ${SPICY}\\b|\\b${SPICY} kam\\b`, "g"), "milder"],
  [new RegExp(`\\bso (?=${SPICY}|expensive|costly|much|many|hungry|hot)`, "g"), ""],
  [new RegExp(`\\b(?:rs \\d+ )?(?:(?:is|that|it) )*(?:too|very|bahut) (?:much(?! ${SPICY})|expensive|costly|pricey|mehnga|mehenga)\\b`, "g"), "cheaper"],
  // "Do not go above 300" is a limit. "Not over spicy" is not.
  [new RegExp(`\\b(?:do )?(?:no|not|nothing|never)(?: (?:go|spend|pay|costing|priced))? (?:more than|longer than|later than|over|above|beyond|exceeding)\\b(?! ${SPICY})`, "g"), "under"],
  [/\b(?:any|every|some)thing (?:but|other than|apart from|besides)\b|\b(?:other than|apart from|instead of)\b/g, "except"],
  [/\b(?:ki jagah|ke badle|ki bajay)\b(?: par| pe| mein)?/g, "nahi ,"],
  [/\bke bina\b/g, "nahi"],
  [/\b(?:bored|tired|sick|fed up) (?:of|with)\b/g, "dislike"],
  [/\b(?:do|does) not (?:really )?(?:like|love|enjoy|fancy)\b|\bnot (?:a|an|much of a) (?:big )?fan of\b/g, "dislike"],
  // "I get dizzy when I eat eggs": the symptom can be any word, the form of the sentence says enough.
  [/\b(?:if|when|whenever|after) (?:i|we|he|she|they|my [a-z]+) (?:eats?|have|has|takes?|touch(?:es)?)\b/g, "reaction to"],
  [/\bkuch bhi\b/g, "anything"],

  [/\b(?:stop|abort|call off) (?=(?:my|the|this) order\b)/g, "cancel "],

  // Everyday sayings with a "no" or "not" that refuse nothing.
  [/\bno wait\b/g, "actually"],
  [/\b(?:no|not) (?:worries|problems?|rush|hurry|issues?|idea|doubt|thanks|thank you|sure|bad|kidding|joking)\b/g, ","],
  [/\bcannot (?:wait(?: for| to)?|decide)\b|\bwhy not\b|\b(?:do|does) not (?:know|mind|care|worry)\b/g, ","],
];

function sameWord(word: string): string {
  const known = SPELLINGS.get(word) ?? TYPOS.find(([pattern]) => pattern.test(word))?.[1];
  if (known) return known;
  if (isFood(word) || !word.endsWith("s")) return word;
  // Plurals, but only of words we know, so that "this" and "does" stay as they are.
  const one = word.slice(0, -1);
  return SPELLINGS.get(one) ?? (isFood(one) || isIngredient(one) || one in SAME_WORD ? one : word);
}

/** Read after single words, when every spelling of "allergic" is the same word. */
const NOT_ALLERGIC =
  /\b(?:no|not|never|nobody|without)(?: (?:any|known|food|really|longer|one|have|has|having|a|an|is|are|here|special|other|that))* allergy\b|\ballergy (?:(?:hai )?nahi|none)\b/g;

export function applySpellings(text: string): string {
  let result = text;
  for (const [pattern, word] of PHRASES) result = result.replace(pattern, word);
  return result.replace(/[a-z]+/g, sameWord).replace(NOT_ALLERGIC, "notallergy");
}
