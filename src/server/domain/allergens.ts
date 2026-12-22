/**
 * Allergen vocabulary and matching.
 *
 * The dataset uses seven labels. Users (and test profiles) write allergens in many
 * ways ("peanuts", "nuts", "lactose"), so every allergen that enters the system goes
 * through `normalizeAllergens` first. Anything we do not recognise is kept, never
 * dropped: silently ignoring an allergy is the worst possible failure here.
 */

export const DATASET_ALLERGENS = [
  "peanut",
  "tree_nut",
  "dairy",
  "gluten",
  "soy",
  "egg",
  "shellfish",
] as const;

/** `fish` is not labelled in the dataset, so it is inferred from dish names. */
export const KNOWN_ALLERGENS = [...DATASET_ALLERGENS, "fish"] as const;
export type KnownAllergen = (typeof KNOWN_ALLERGENS)[number];

const SYNONYMS: Record<string, KnownAllergen[]> = {
  peanut: ["peanut"],
  groundnut: ["peanut"],
  moongfali: ["peanut"],
  mungfali: ["peanut"],
  nut: ["peanut", "tree_nut"],
  tree_nut: ["tree_nut"],
  treenut: ["tree_nut"],
  cashew: ["tree_nut"],
  kaju: ["tree_nut"],
  almond: ["tree_nut"],
  badam: ["tree_nut"],
  walnut: ["tree_nut"],
  pistachio: ["tree_nut"],
  pista: ["tree_nut"],
  dairy: ["dairy"],
  milk: ["dairy"],
  lactose: ["dairy"],
  cheese: ["dairy"],
  paneer: ["dairy"],
  butter: ["dairy"],
  ghee: ["dairy"],
  curd: ["dairy"],
  cream: ["dairy"],
  gluten: ["gluten"],
  wheat: ["gluten"],
  maida: ["gluten"],
  soy: ["soy"],
  soya: ["soy"],
  soybean: ["soy"],
  egg: ["egg"],
  anda: ["egg"],
  shellfish: ["shellfish"],
  shell_fish: ["shellfish"],
  crustacean: ["shellfish"],
  prawn: ["shellfish"],
  shrimp: ["shellfish"],
  crab: ["shellfish"],
  lobster: ["shellfish"],
  seafood: ["shellfish", "fish"],
  fish: ["fish"],
};

function canonicalKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_")
    .replace(/[^a-z_]/g, "");
}

function lookup(key: string): KnownAllergen[] | undefined {
  return SYNONYMS[key] ?? SYNONYMS[key.replace(/s$/, "")] ?? SYNONYMS[key.replace(/es$/, "")];
}

/** Maps free-form allergen words to canonical labels. Unknown words are kept as-is. */
export function normalizeAllergens(raw: readonly string[]): string[] {
  const out = new Set<string>();
  for (const item of raw) {
    const key = canonicalKey(item);
    if (!key || key === "none") continue;
    const hit = lookup(key);
    if (hit) hit.forEach((a) => out.add(a));
    else out.add(key);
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
