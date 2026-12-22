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
    "peanut penut peenut groundnut monkeynut peanutbutter moongfali mungfali moongphali mungphali singdana shengdana " +
    "मूंगफली मूँगफली मुंगफली शेंगदाणा",
  tree_nut:
    "treenut cashew cashewnut kaju almond almondmilk badam walnut akhrot pistachio pista hazelnut pecan macadamia macadamianut " +
    "pinenut brazilnut काजू बादाम अखरोट पिस्ता",
  dairy:
    "dairy diary milk lactose casein whey cheese paneer butter ghee curd dahi yogurt yoghurt cream malai makhan makkhan doodh " +
    "khoya mawa buttermilk दूध दही पनीर मक्खन घी मलाई डेयरी",
  gluten:
    "gluten wheat maida atta suji sooji rava semolina barley rye seitan celiac coeliac gehu gehun गेहूं गेहूँ मैदा आटा सूजी ग्लूटेन",
  soy: "soy soya soybean soyabean soymilk soyamilk soysauce tofu edamame miso सोया",
  egg: "egg anda ande eggwhite eggyolk mayonnaise mayo अंडा अंडे अण्डा अण्डे",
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
for (const word of ["nut", "nuts", "नट्स", "मेवा"]) LOOKUP.set(word, ["peanut", "tree_nut"]);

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

/** Every known allergen named anywhere in the text. */
export function findAllergens(text: string): KnownAllergen[] {
  const words = tokens(text);
  const found = new Set<KnownAllergen>();
  for (let i = 0; i < words.length; i++) {
    const pair = lookup(`${words[i]}${words[i + 1] ?? ""}`);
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
    const known = findAllergens(part);
    known.forEach((a) => out.add(a));
    const rest = tokens(part).filter((w) => !FILLER.has(w));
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
];

/**
 * Labelled allergens plus anything the dish name gives away. In dataset v1 the only
 * addition is `fish`; the rest is a safety net for a mislabelled menu item.
 */
export function effectiveAllergens(dish: { name: string; allergens: readonly string[] }): string[] {
  const out = new Set<string>(dish.allergens);
  for (const [pattern, allergen] of NAME_HINTS) if (pattern.test(dish.name)) out.add(allergen);
  return [...out].sort();
}
