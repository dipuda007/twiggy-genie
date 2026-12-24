/**
 * Allergen vocabulary and matching.
 *
 * The dataset uses seven labels. People write allergens in many ways ("peanut allergy",
 * "lactose intolerant", "मूंगफली"), so all text about allergens goes through `findAllergens`.
 * Words we do not recognise are kept, never dropped: silently ignoring an allergy is the
 * worst possible failure here.
 */

/** `fish` is not labelled in the dataset, so it is inferred from dish names. */
export const KNOWN_ALLERGENS = ["peanut", "tree_nut", "dairy", "gluten", "soy", "egg", "shellfish", "fish"] as const;
export type KnownAllergen = (typeof KNOWN_ALLERGENS)[number];

/** Single words and joined pairs ("tree nut" is looked up as "treenut"). */
const WORDS: Record<KnownAllergen, string> = {
  peanut:
    "peanut penut peenut pnut groundnut monkeynut peanutbutter moongfali mungfali moongphali mungphali singdana shengdana " +
    "मूंगफली मूँगफली मुंगफली शेंगदाणा",
  tree_nut:
    "treenut dryfruit cashew cashue cashewnut kaju kajoo almond almondmilk badam badaam walnut chestnut akhrot pistachio pista hazelnut pecan macadamia macadamianut " +
    "pinenut brazilnut काजू बादाम अखरोट पिस्ता",
  dairy:
    "dairy diary milk mlik lactose casein whey cheese cheez paneer panir butter ghee curd dahi yogurt yoghurt cream malai makhan makkhan doodh dudh " +
    "khoya mawa buttermilk दूध दही पनीर मक्खन घी मलाई डेयरी",
  gluten:
    "gluten wheat maida atta suji sooji rava semolina barley rye seitan celiac coeliac gehu gehun gehoon गेहूं गेहूँ मैदा आटा सूजी ग्लूटेन",
  soy: "soy soi soya soiya soybean soyabean soymilk soyamilk soysauce tofu edamame miso सोया",
  egg: "egg eggz anda ande andey anday eggwhite eggyolk mayonnaise mayo अंडा अंडे अण्डा अण्डे",
  shellfish:
    "shellfish seafood crustacean prawn shrimp crab lobster crayfish squid oyster clam mussel scallop jhinga jheenga kekda " +
    "झींगा झींगे केकड़ा",
  fish: "fish seafood machli machhli machhi machi मछली",
};

const LOOKUP = new Map<string, KnownAllergen[]>();
for (const label of KNOWN_ALLERGENS) {
  for (const word of WORDS[label].split(" ")) LOOKUP.set(word, [...(LOOKUP.get(word) ?? []), label]);
}
// A bare "nuts" may mean either kind, so it counts as both.
for (const word of ["nut", "nuts", "nutz", "नट्स", "मेवा"]) LOOKUP.set(word, ["peanut", "tree_nut"]);

/** Words around an allergen that say nothing about which one it is. */
const FILLER = new Set(
  ("no none nil na not any known severe mild allergy allergies allergic alergy alergic allergen allergens intolerance intolerant " +
    "free from to of the a i am have product products food foods item items and or")
    .split(" "),
);

function tokens(text: string): string[] {
  return text.normalize("NFKC").toLowerCase().split(/[^\p{L}\p{M}]+/u).filter(Boolean);
}

function lookup(word: string): KnownAllergen[] | undefined {
  return LOOKUP.get(word) ?? LOOKUP.get(word.replace(/s$/, "")) ?? LOOKUP.get(word.replace(/es$/, ""));
}

/** "milkk" and "shelfish" only differ in how often a letter is repeated. */
const squeeze = (word: string) => word.replace(/(.)\1+/g, "$1");

/** Letters to add, drop, change or swap with their neighbour to get from one word to the other. */
function typosBetween(a: string, b: string): number {
  const rows = [...Array(a.length + 1)].map((_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) rows[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(rows[i - 1]![j]! + 1, rows[i]![j - 1]! + 1, rows[i - 1]![j - 1]! + same);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) best = Math.min(best, rows[i - 2]![j - 2]! + 1);
      rows[i]![j] = best;
    }
  }
  return rows[a.length]![b.length]!;
}

/**
 * The known word a misspelled one stands for: "peanats", "glutan". Only for text that is about
 * allergens, because "daily" is one letter away from "dairy". Short words are too easy to mix up.
 */
export function closestAllergenWord(word: string): string | null {
  const plain = word.toLowerCase().replace(/(?<=..)(?:e?s)+$/, "");
  const repeated = [...LOOKUP.keys()].find((known) => squeeze(known) === squeeze(plain) || squeeze(known) === squeeze(word));
  if (repeated) return repeated;
  if (plain.length < 5) return null;
  const close = [...LOOKUP.keys()]
    .filter((known) => known.length >= 5)
    .map((known) => ({ known, typos: Math.min(typosBetween(plain, known), typosBetween(word, known)) }))
    .filter(({ known, typos }) => typos === 1 || (typos === 2 && plain.length >= 7 && known[0] === plain[0]))
    .sort((a, b) => a.typos - b.typos);
  return close[0]?.known ?? null;
}

/** Never the second half of an allergen. Joined, "so I" would be soy and "and a" would be anda, an egg. */
const NEVER_JOINED = new Set(["a", "as", "i", "is"]);

/** Every known allergen named anywhere in the text. */
export function findAllergens(text: string): KnownAllergen[] {
  const words = tokens(text);
  const found = new Set<KnownAllergen>();
  for (let i = 0; i < words.length; i++) {
    const next = words[i + 1] ?? "";
    const pair = NEVER_JOINED.has(next) ? undefined : lookup(`${words[i]}${next}`);
    const single = lookup(words[i]!);
    if (pair && words[i + 1]) i++;
    for (const allergen of pair ?? single ?? []) found.add(allergen);
  }
  return [...found].sort();
}

/** Cleans a list of allergens, where each entry may be a phrase or even several allergens. */
export function normalizeAllergens(raw: readonly string[]): string[] {
  const out = new Set<string>();
  for (const part of raw.flatMap((item) => item.split(/[,;/&+]|\band\b|\bor\b|\baur\b/i))) {
    const rest = tokens(part).filter((w) => !FILLER.has(w));
    const exact = findAllergens(part);
    const known = exact.length > 0 ? exact : rest.flatMap((word) => lookup(closestAllergenWord(word) ?? "") ?? []);
    known.forEach((a) => out.add(a));
    if (known.length === 0 && rest.length > 0) out.add(rest.join("_"));
  }
  return [...out].sort();
}

/** Allergens we hold no dish data for, so we can warn but cannot check. */
export function unverifiableAllergens(allergens: readonly string[]): string[] {
  const known: readonly string[] = KNOWN_ALLERGENS;
  return allergens.filter((a) => !known.includes(a));
}

const NAME_HINTS: Array<[RegExp, KnownAllergen]> = [
  [/\bpeanut/i, "peanut"],
  [/\b(cashew|almond|badam|kaju|pista)/i, "tree_nut"],
  [/\b(paneer|cheese|butter|rasmalai|lassi)\b/i, "dairy"],
  [/\begg\b/i, "egg"],
  [/\b(prawn|crab|shrimp|lobster)/i, "shellfish"],
  [/\bfish\b/i, "fish"],
  // Puris are made of wheat, but only Pani Puri has the label. Bhel Puri does not.
  [/\bpuri\b/i, "gluten"],
];

/**
 * Labelled allergens plus anything the dish name gives away. In dataset v1 that adds `fish` to
 * Fish Fry and `gluten` to Bhel Puri. The rest is a safety net for a mislabelled menu item.
 */
export function effectiveAllergens(dish: { name: string; allergens: readonly string[] }): string[] {
  const out = new Set<string>(dish.allergens);
  for (const [pattern, allergen] of NAME_HINTS) if (pattern.test(dish.name)) out.add(allergen);
  return [...out].sort();
}
