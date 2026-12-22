/** Small keyword matcher for a catalogue with about 45 dish names. No search engine needed. */

const STOPWORDS = new Set(
  (
    "a an the some something any i me my we us want need get give order please for from with and or of in on to at " +
    "food foods dish dishes item items meal lunch dinner breakfast restaurant near nearby best good nice tasty special " +
    "favourite favorite combo large regular"
  ).split(" "),
);

const SYNONYMS: Record<string, string> = {
  biriyani: "biryani",
  briyani: "biryani",
  dessert: "desserts",
  sweet: "desserts",
  meetha: "desserts",
  indochinese: "chinese",
  shrimp: "prawn",
  anda: "egg",
  murgh: "chicken",
  chawal: "rice",
  noodle: "noodles",
  dosai: "dosa",
  roll: "roll",
  vegetable: "veg",
  veggie: "veg",
  vegetarian: "veg",
};

function stem(word: string): string {
  const direct = SYNONYMS[word];
  if (direct) return direct;
  const singular = word.length > 3 && word.endsWith("s") ? word.slice(0, -1) : word;
  return SYNONYMS[singular] ?? singular;
}

export function words(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map(stem);
}

export function queryWords(query: string): string[] {
  return [...new Set(words(query).filter((w) => !STOPWORDS.has(w)))];
}

/** Share of the query words found in the text, 0 to 1. */
export function coverage(query: readonly string[], text: string): number {
  if (query.length === 0) return 1;
  const found = new Set(words(text));
  return query.filter((w) => found.has(w)).length / query.length;
}

/**
 * True when the query names this restaurant: either its whole name appears in the query,
 * or the query is two or more words of the name ("biryani hub" for "Biryani Hub 70").
 */
export function namesRestaurant(query: readonly string[], restaurantName: string): boolean {
  const name = words(restaurantName);
  const wholeName = name.every((w) => query.includes(w));
  const partOfName = query.length >= 2 && query.every((w) => name.includes(w));
  return wholeName || partOfName;
}

/** Closest existing names, for "Spice House 7" when there is no such place. */
export function similarNames(query: readonly string[], names: readonly string[], limit = 3): string[] {
  return names
    .map((name) => ({ name, shared: words(name).filter((w) => query.includes(w)).length }))
    .filter((x) => x.shared > 0)
    .sort((a, b) => b.shared - a.shared)
    .slice(0, limit)
    .map((x) => x.name);
}
