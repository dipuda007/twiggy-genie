/**
 * Reads what must not be in the food: allergies, a diet, spice, and dishes the user does not
 * want. It fails closed: an allergen whose meaning is unclear is avoided, never searched for.
 */
import { findAllergens, normalizeAllergens } from "../../domain/allergens";
import { DIETS, type Diet } from "../../domain/guards";
import type { Clause } from "./clauses";
import { correctAllergenTypos } from "./doubts";
import { type Named, type Scope, type Signal, findScope, namedGroups, nextSignal, unknownAllergen } from "./refusals";
import { BARE_ALLERGENS, MEATS, cuisineCalled, isFood, isIngredient, isMenuWord } from "./vocabulary";

/** An allergy to something the menus do not list, or, with null, to something the user did not name. */
export type AllergyDoubt = { unlisted: string | null } | null;

export type FoodRules = {
  diet: Diet | null;
  allergens: string[];
  /** Dishes and ingredients to leave out by name, such as "biryani" or "onion". */
  avoid: string[];
  mild: boolean;
  /** What the user says does not apply: "not allergic to peanuts", "not a vegetarian". */
  denied: { diet: boolean; allergens: string[] };
  /** Genie has to ask about an allergy before anything is ordered. */
  allergyDoubt: AllergyDoubt;
  /** The clauses without everything that was understood here. */
  rest: Clause[];
};

/** Allergies that have nothing to do with a meal. */
export const NOT_FOOD = /^(?:dust|pollen|latex|perfume|smoke|cats?|dogs?|pets?|sun|seasonal)$/;
const PERSON = /^(?:am|are|main|hum)$/;
const STRICT: Signal[] = ["allergy", "reaction", "cannot"];
/** Words that make "veg" a statement about a person or a whole meal, next to it on either side. */
const BEFORE_VEG = /^(?:am|are|is|be|pure|only|strict|strictly|eat|main|hum|log|all|proper)$/;
const AFTER_VEG = /^(?:only|hoon|hain|hai|hu|ho|food|meal|dinner|lunch|breakfast|khana|khata|khati|khate|people|person|family|diet)$/;
/** "Soy" and "all other nuts" go on with a list. "Soy please" and "paneer tikka" do not. */
const LIST_FILLER = /^(?:the|a|any|all|both|other|some|of|raw|types?|kinds?|products?|items?|also|too|bhi|sab|last|years?|months?|weeks?|days?|ago|since|now|long|anymore)$/;

class RuleReader {
  readonly rules: FoodRules = {
    diet: null,
    allergens: [],
    avoid: [],
    mild: false,
    denied: { diet: false, allergens: [] },
    allergyDoubt: null,
    rest: [],
  };
  /** Set while a list of refused ingredients may go on in the next clause. */
  private openList: Signal | null = null;

  read({ words: written, joined }: Clause): void {
    const given = correctAllergenTypos(written);
    if (joined && this.openList && isPlainList(given)) return this.refuse(namedGroups(given), this.openList);
    this.openList = null;

    let words = given;
    for (let found = nextSignal(words); found; found = nextSignal(words)) {
      const { index, signal } = found;
      const scope = findScope(words, found);
      if (scope) this.applyScope(scope, signal, joined);
      else if (signal === "allergy") this.readUnknownAllergy(words, index);
      // "Prawns and I are enemies"
      else if (signal === "reaction" && joined) this.refuseListBefore(signal);
      const from = Math.min(index, scope?.from ?? index);
      const to = Math.max(index + 1, scope?.to ?? 0);
      words = [...words.slice(0, from), ...words.slice(to)];
    }
    words = this.readDiets(this.avoidLooseAllergens(words));
    if (words.length > 0) this.rules.rest.push({ words, joined });
  }

  private applyScope(scope: Scope, signal: Signal, joined: boolean): void {
    if (signal === "denied") {
      this.rules.denied.allergens.push(...scope.groups.flatMap((group) => group.words.flatMap(findAllergens)));
      return;
    }
    this.refuse(scope.groups, signal);
    const { sort, words } = scope.groups.at(-1)!;
    // "I left chicken and mutton". But "no chicken, mutton" may ask for mutton instead.
    const isMeat = sort === "meat" || (STRICT.includes(signal) && MEATS.has(words[0]!));
    if (!scope.back && (sort === "ingredient" || isMeat)) this.openList = signal;
    if (scope.back && scope.from === 0 && joined) this.refuseListBefore(signal);
  }

  private refuse(groups: Named[], signal: Signal): void {
    const { rules } = this;
    const strict = STRICT.includes(signal);
    for (const { words, sort } of groups) {
      const name = words.join(" ");
      const allergens = words.flatMap(findAllergens);
      if (sort === "spicy") rules.mild = true;
      else if (sort === "diet") rules.denied.diet = true;
      else if (sort === "meat") this.setDiet("veg");
      else if (sort === "cuisine") rules.avoid.push(cuisineCalled(name)!.toLowerCase());
      else if (sort === "dish") {
        rules.avoid.push(name);
        if (strict || words.some((word) => BARE_ALLERGENS.has(word))) rules.allergens.push(...allergens);
      } else if (allergens.length === 0 || (!strict && canAvoidByName(name, signal))) rules.avoid.push(name);
      else rules.allergens.push(...allergens);
    }
  }

  /** The server keeps an allergen it does not know, but no menu can confirm it, so Genie asks as well. */
  private readUnknownAllergy(words: string[], index: number): void {
    if (words.some((word) => NOT_FOOD.test(word))) return;
    const unlisted = unknownAllergen(words, index);
    if (unlisted) this.rules.allergens.push(...normalizeAllergens([unlisted]));
    this.rules.allergyDoubt = { unlisted };
  }

  /** "Egg and milk make me sick": the first half was read before its meaning was clear. */
  private refuseListBefore(signal: Signal): void {
    const before = this.rules.rest.at(-1);
    if (!before || !isPlainList(before.words)) return;
    this.rules.rest.pop();
    this.refuse(namedGroups(before.words), signal);
  }

  /** An allergen nobody refused is a wish only as part of a dish from a menu, such as "peanut chikki". */
  private avoidLooseAllergens(words: string[]): string[] {
    const singles = new Set(namedGroups(words).filter((g) => g.sort === "ingredient").map((g) => g.words[0]!));
    return words.filter((word, i) => {
      if (!singles.has(word) || (isMenuWord(word) && !BARE_ALLERGENS.has(word))) return true;
      // "Cheese pizza" is a dish we do not have. "Peanut curry" could mean either, so peanut is avoided.
      const describesDish = !BARE_ALLERGENS.has(word) && isFood(words[i + 1] ?? "");
      if (!describesDish) this.rules.allergens.push(...findAllergens(word));
      return false;
    });
  }

  /** "We are vegetarian" is a diet. "One veg biryani" is a dish, so "veg" stays with it. */
  private readDiets(words: string[]): string[] {
    return words.flatMap((word, i) => {
      const next = words[i + 1] ?? "";
      if (word === "eggetarian" || word === "jain") return this.setDiet(word);
      if (word === "vegan") {
        this.rules.allergens.push("dairy", "egg");
        return this.setDiet("veg");
      }
      if (word === "vegetarian") return isMenuWord(next) ? ["veg"] : this.setDiet("veg");
      // "I am non vegetarian" is no wish for meat.
      if (word === "nonveg" && PERSON.test(words[i - 1] ?? "")) return [];
      const aboutPerson = BEFORE_VEG.test(words[i - 1] ?? "") || AFTER_VEG.test(next);
      return word === "veg" && aboutPerson && !isMenuWord(next) ? this.setDiet("veg") : [word];
    });
  }

  private setDiet(diet: Diet): [] {
    this.rules.diet = DIETS.find((d) => d === diet || d === this.rules.diet) ?? diet;
    return [];
  }
}

/**
 * Every paneer dish says so in its name, so "no paneer" can be kept by name. A dairy ban would
 * also take away the butter chicken. A mere dislike works by name for every word on the menus.
 */
function canAvoidByName(word: string, signal: Signal): boolean {
  return word === "paneer" || (signal === "dislike" && isMenuWord(word) && !BARE_ALLERGENS.has(word));
}

function isPlainList(words: string[]): boolean {
  const canBeListed = (word: string) => isIngredient(word) || word === "nonveg" || MEATS.has(word);
  return words.some(canBeListed) && words.every((word) => canBeListed(word) || LIST_FILLER.test(word));
}

/** `asked` holds the questions. They set no rule unless they mention an allergy: "is it safe for my nut allergy?" */
export function readFoodRules(told: Clause[], asked: Clause[]): FoodRules {
  const reader = new RuleReader();
  told.forEach((clause) => reader.read(clause));
  const { rules } = reader;
  const questionWords = asked.flatMap((clause) => clause.words);
  // "Does it have peanuts? I am allergic." names the allergen in the other sentence.
  const unnamed = rules.allergyDoubt?.unlisted === null;
  if (unnamed || questionWords.includes("allergy")) rules.allergens.push(...questionWords.flatMap(findAllergens));
  if (unnamed && rules.allergens.length > 0) rules.allergyDoubt = null;
  // "No chicken, no mutton" is about meat, not about two dishes.
  if (["chicken", "mutton", "fish"].filter((meat) => rules.avoid.includes(meat)).length > 1) rules.diet ??= "eggetarian";
  rules.allergens = [...new Set(rules.allergens)].sort();
  return rules;
}
