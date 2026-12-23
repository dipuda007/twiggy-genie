/** Finds the words that turn something away ("no", "allergic to", "nahi") and what they turn away. */
import { cuisineCalled, groupDishes, isFood, isIngredient } from "./vocabulary";

export type Signal =
  /** Health: the ingredient itself is dangerous. */
  | "allergy"
  | "reaction"
  | "cannot"
  | "refuse"
  | "dislike"
  /** "Not allergic to peanuts": the opposite of a rule. */
  | "denied";

export type Named = { words: string[]; sort: "dish" | "ingredient" | "cuisine" | "spicy" | "diet" | "meat" };

/** The words from `from` up to `to` are turned away. `back` means they stand before the signal. */
export type Scope = { from: number; to: number; back: boolean; groups: Named[] };

type Found = { index: number; signal: Signal };

const SIGNALS = new Map<string, Signal>([
  ["allergy", "allergy"],
  ["reaction", "reaction"],
  ["notallergy", "denied"],
  ["cannot", "cannot"],
  ["dislike", "dislike"],
  ["had", "dislike"],
  ["ate", "dislike"],
  ...("no not without avoid skip except exclude never nothing non free nahi mat remove drop delete hata nikal".split(" ").map((word) => [word, "refuse"]) as Array<[string, Signal]>),
]);

const DIET_WORD = /^(?:veg|vegetarian|vegan|jain|eggetarian)$/;
/** "Get me a dosa" after a refusal is a new wish. Directly after "do not" it is part of the refusal. */
const NEW_WISH = /^(?:get|give|bring|send|order|want|chahiye)$/;
/** "No dish with nuts" refuses nuts, but "no, I want egg biryani" is an answer followed by a wish. */
const AFTER_NO = /^(?:any|more|added|extra|a|an|the|traces?|of|dish|dishes|food|items?|things?|with|containing|contains|having|in|such|other|kind|type)$/;
const NAHI_VERB = /^(?:chahiye|khata|khati|khate|chalega|dalna|daalna|dalo|do)$/;
const BEFORE_ALLERGY = /^(?:se|ki|ka|ke|food|hai|an|a|bad|severe)$/;
const LEADS_TO_ALLERGEN = /^(?:to|of|from|with|is|are|include|includes|including|against|like)$/;
/** Words around an allergy that do not name an ingredient. */
const COMMON = new Set(
  ("a an the my mine our his her their your i we he she have has had is am are was be to of from with and in on for se ki ka ke hai hain mera meri mujhe " +
    "all any some many most lots lot certain few other everything anything something nothing kinds kind types type raw both food foods thing things stuff items products " +
    "severe serious bad mild strong terrible huge slight known skin dust seasonal very really also too please sorry btw genie got get gets this that these those it them " +
    "mom mother dad father son daughter wife husband brother sister friend kid kids baby child guest boss roommate person people one who hmm ok okay well not know idk sure maybe none what why").split(" "),
);

export const isSignal = (word: string): boolean => SIGNALS.has(word);

/** A word that means nothing to the parser: no food, no refusal and no everyday word. */
export function isUnknownWord(word: string): boolean {
  return /^[a-z]+$/.test(word) && !COMMON.has(word) && !isNamed(word) && !SIGNALS.has(word) && !NEW_WISH.test(word);
}

function isNamed(word: string): boolean {
  return word === "spicy" || DIET_WORD.test(word) || isFood(word) || isIngredient(word) || cuisineCalled(word) !== null;
}

function sortOf(words: string[]): Named["sort"] {
  const [word = ""] = words;
  if (words.length > 1) return "dish";
  if (word === "spicy") return "spicy";
  if (word === "nonveg") return "meat";
  if (DIET_WORD.test(word)) return "diet";
  if (isIngredient(word)) return "ingredient";
  return cuisineCalled(word) ? "cuisine" : "dish";
}

/** The dishes, ingredients and diets named in `words`, in order. */
export function namedGroups(words: string[]): Named[] {
  const groups: string[][] = [];
  let run: string[] = [];
  const closeRun = () => {
    groups.push(...groupDishes(run));
    run = [];
  };
  for (const word of words) {
    // "Maas machhi" is meat and fish, not a dish called "nonveg fish".
    if (isFood(word) && word !== "nonveg") {
      run.push(word);
      continue;
    }
    closeRun();
    if (isNamed(word)) groups.push([word]);
  }
  closeRun();
  return groups.map((group) => ({ words: group, sort: sortOf(group) }));
}

export function nextSignal(words: string[]): Found | null {
  const index = words.findIndex((word) => SIGNALS.has(word));
  return index < 0 ? null : { index, signal: SIGNALS.get(words[index]!)! };
}

const lengthOf = (groups: Named[]) => groups.reduce((sum, group) => sum + group.words.length, 0);

/** The first things named after `start`. In "no nuts paneer biryani" the dish is a wish again, so it is left out. */
function ahead(words: string[], start: number): Scope | null {
  let from = start;
  for (; from < words.length && !isNamed(words[from]!); from++) {
    const word = words[from]!;
    if (SIGNALS.has(word) || (from > start && NEW_WISH.test(word) && word !== "want")) return null;
  }
  if (from === words.length) return null;
  let end = from;
  while (end < words.length && isNamed(words[end]!)) end++;
  const groups = namedGroups(words.slice(from, end));
  const wish = groups.findIndex((group, i) => i > 0 && group.sort === "dish" && groups[i - 1]!.sort !== "dish");
  const refused = wish < 0 ? groups : groups.slice(0, wish);
  return { from, to: from + lengthOf(refused), back: false, groups: refused };
}

/** The nearest things named before `end`, as in "masala dosa peanut free". */
function back(words: string[], end: number): Scope | null {
  let to = end;
  while (to > 0 && !isNamed(words[to - 1]!)) to--;
  if (to === 0) return null;
  let from = to;
  while (from > 0 && isNamed(words[from - 1]!)) from--;
  const groups = namedGroups(words.slice(from, to));
  const wish = groups.findLastIndex((group, i) => i < groups.length - 1 && group.sort === "dish" && groups[i + 1]!.sort !== "dish");
  const refused = groups.slice(wish + 1);
  return { from: to - lengthOf(refused), to, back: true, groups: refused };
}

export function findScope(words: string[], { index, signal }: Found): Scope | null {
  const word = words[index]!;
  const next = words[index + 1] ?? "";
  if (signal === "allergy" || signal === "reaction" || signal === "denied") return allergyScope(words, index);
  switch (word) {
    case "free":
      if (next === "of" || next === "from") return ahead(words, index + 1);
      return isNamed(words[index - 1] ?? "") && words[index - 1] !== "spicy" ? back(words, index) : null;
    case "nahi":
      return back(words, index) ?? (NAHI_VERB.test(next) ? ahead(words, index + 1) : null);
    case "mat":
    case "hata":
    case "nikal":
      return back(words, index) ?? ahead(words, index + 1);
    case "no": {
      const scope = ahead(words, index + 1);
      if (!scope) return null;
      const direct = words.slice(index + 1, scope.from).every((between) => AFTER_NO.test(between));
      const onlyAnAllergen = scope.groups[0]!.sort === "ingredient" && !isFood(scope.groups[0]!.words[0]!);
      return direct || onlyAnAllergen ? scope : null;
    }
    case "not":
    case "cannot":
    case "never":
    case "dislike":
      return ahead(words, index + 1) ?? back(words, index);
    default:
      return ahead(words, index + 1);
  }
}

/** "Peanut allergy" looks back, "allergic to peanuts" looks ahead, "prawns give me a reaction" looks back again. */
function allergyScope(words: string[], index: number): Scope | null {
  let before = index - 1;
  while (before >= 0 && BEFORE_ALLERGY.test(words[before]!)) before--;
  if (before >= 0 && isIngredient(words[before]!)) return back(words, index);

  const after = ahead(words, index + 1);
  const next = words[index + 1] ?? "";
  if (after && after.groups[0]!.sort === "ingredient") return after;
  if (after && LEADS_TO_ALLERGEN.test(next) && !unknownAllergen(words, index)) return after;
  const earlier = back(words, index);
  return earlier?.groups.at(-1)!.sort === "ingredient" ? earlier : null;
}

/** "Allergic to mango", "mango allergy": an ingredient we have no data about, but must not forget. */
export function unknownAllergen(words: string[], index: number): string | null {
  if (LEADS_TO_ALLERGEN.test(words[index + 1] ?? "")) {
    const rest = words.slice(index + 2);
    const start = rest.findIndex(isUnknownWord);
    const stop = rest.findIndex((word) => isNamed(word) || NEW_WISH.test(word));
    if (start >= 0 && (stop < 0 || start < stop) && words[index + 1] !== "is") return rest[start]!;
  }
  let before = index - 1;
  while (before >= 0 && BEFORE_ALLERGY.test(words[before]!)) before--;
  const word = words[before];
  return word !== undefined && isUnknownWord(word) ? word : null;
}
