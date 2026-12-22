/** Word lists for the message parser. English first, then the Hinglish people actually type. */

/** Common spellings mapped to the words the menus use. */
export const SPELLINGS: Array<[RegExp, string]> = [
  [/\b(biriyani|briyani|biriani|biryaani)/g, "biryani"],
  [/\bpanner\b/g, "paneer"],
  [/\b(golgappa|gol gappa|panipuri)s?\b/g, "pani puri"],
  [/\bpav ?bhaji\b/g, "pav bhaji"],
  [/\bdosai\b/g, "dosa"],
  [/\btree nuts?\b/g, "treenut"],
  [/\bsea food\b/g, "seafood"],
  [/\bnon ?veg(etarian)?\b/g, "nonveg"],
  // Said with "spicy" in it but meaning the opposite, so these must not survive as "spicy".
  [/\b(less|kam) (spicy|spice|teekha|tikha|teekhi|mirch)\b/g, "milder"],
  [/\b(not|no|non|nothing|without|bina)( (too|very|so|that|really|want|like|eat|any|anything|something|it|to|be|much))* (spicy|spice|teekha|tikha|teekhi|mirch)\b( at all)?/g, "mild"],
  [/\b(spicy|teekha|tikha|teekhi|mirch) (nahin?|mat)\b/g, "mild"],
];

export const NUMBER_WORDS: Record<string, number> = {
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, dozen: 12,
  ek: 1, teen: 3, chaar: 4, char: 4, paanch: 5, panch: 5, chhe: 6, saat: 7, aath: 8, das: 10,
};

/** Dish words from the menus, with the cuisine to look in when that exact dish is not allowed. */
export const DISH_CUISINE: Record<string, string> = {
  biryani: "Biryani",
  dosa: "South Indian", idli: "South Indian", vada: "South Indian", upma: "South Indian", chettinad: "South Indian",
  noodles: "Chinese", manchurian: "Chinese", schezwan: "Chinese", chilli: "Chinese", fried: "Chinese", kung: "Chinese",
  pav: "Street Food", puri: "Street Food", dabeli: "Street Food", bhel: "Street Food", roll: "Street Food",
  salad: "Healthy", khichdi: "Healthy", bowl: "Healthy", sprouts: "Healthy", quinoa: "Healthy",
  rasmalai: "Desserts", custard: "Desserts", chikki: "Desserts", jamun: "Desserts", brownie: "Desserts",
  chole: "North Indian", dal: "North Indian", paratha: "North Indian", rogan: "North Indian", butter: "North Indian",
  kadai: "North Indian", jeera: "North Indian",
  prawn: "Seafood", crab: "Seafood", fish: "Seafood", thali: "Seafood",
};

/** Food words that do not point at one cuisine. */
const OTHER_FOOD_WORDS = ["paneer", "chicken", "mutton", "egg", "rice", "masala", "chaat", "curry", "tikka", "veg"];

/** Ingredients people ask to leave out that the menus do not list, so we have to say we cannot check. */
export const UNLISTED_INGREDIENTS = ["onion", "garlic", "mushroom", "potato", "sugar", "coriander"];

/** "biryanis" becomes "biryani". Menu words that end in s keep it. */
export function singular(word: string): string {
  return /^(noodles|sprouts)$/.test(word) || word.length < 4 ? word : word.replace(/s$/, "");
}

export function isFoodWord(word: string): boolean {
  const one = singular(word);
  return one in DISH_CUISINE || OTHER_FOOD_WORDS.includes(one);
}

export const CUISINES: Array<[RegExp, string]> = [
  [/\bsouth indian\b/, "South Indian"],
  [/\b(north indian|punjabi)\b/, "North Indian"],
  [/\b(indo )?chinese\b/, "Chinese"],
  [/\bstreet food\b/, "Street Food"],
  [/\b(healthy|light|halka)\b/, "Healthy"],
  [/\bseafood\b/, "Seafood"],
  [/\b(desserts?|sweet dish|sweets?|meetha|mithai)\b/, "Desserts"],
];

/** Words that never name a dish. Whatever is left after removing these is what the user wants to eat. */
export const FILLER = new Set(
  `a an all the this that these those it its i im ive me my mine we our us you your they them their he she and or of for to
  from at in on with by as is are was be am been do does did can could would should will may shall let lets go so but if
  then than too also please pls plz thanks thank hi hello hey ok okay yes no not just now today tonight right again
  first second third last here there way btw actually some something anything any kind type sort thing things nice good tasty great best top yummy delicious fine favourite
  favorite whatever everything recommend recommended suggest suggestion surprise choose pick show list find search tell
  which what whats who where when how much many options option menu menus restaurant restaurants place places open closed near nearby
  food foods meal meals dinner lunch breakfast brunch snack snacks supper dish dishes eat eating hungry feel feeling
  mood like want wants wanted need craving order orders ordering get give bring send have having had deliver delivered
  delivery arrives arrive arriving reach reaches come comes make add put cart office home team people person persons
  friend friends family party guests everyone both one ones plate plates portion portions serving servings more extra
  only free rs price budget max total cost instead different else other another really very bit little
  hot yet ahead without ya spend
  kuch kuchh khana khane khaana ka ki ke ko mein me main se hai hain ho hu hoon chahiye chahie mujhe hume humein mera meri
  mere aur bhi thoda zyada accha achha acha badhiya mast wala wali wale liye kar karo kardo karna dedo de dena dijiye bhej bhejo
  mangwa mangwao mangao manga khilao bhai yaar ji aaj abhi jaldi zara phir na toh log logon koi sab haan nahi dikhao
  allergy allergic allergies severe diet eater`.split(/\s+/),
);
