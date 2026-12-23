/**
 * Streams model text to the user one sentence at a time and drops sentences that code knows to
 * be false or unsafe: an order that was not placed, a cart that did not change, a price no tool
 * returned, and a dish that the user must not have.
 */
import type { TextSink } from "./llm";
import { findAllergens } from "../domain/allergens";
import { readDevanagari } from "./reader/devanagari";
import { dishesNamedIn } from "./reader/vocabulary";

/** Before or inside a claim, these turn it into something else: "not placed", "should I put", "once it is confirmed". */
const NOT_YET = /\b(?:not|never|nothing|cannot|once|until|before|when|if|want|should|shall|nahi|agar)\b|n't\b/i;

const ORDER_CLAIMS = [
  /\border(?:ed)?\b[^.!?]*\b(?:placed|confirmed|went through|on (?:its|the) way|successful(?:ly)?|complete[d]?)\b/i,
  /\b(?:placed|confirmed|booked|all set)\b/i,
  /(?<!\b(?:you|most|often|usually|last|time)(?: \w+)? )\bordered\b/i,
  /\bsent (?:your|the|this) order\b/i,
  /\b(?:kitchen|rider|driver|delivery (?:boy|guy|partner|person))\b/i,
  /\b(?:being|getting) (?:prepared|cooked|packed|made|delivered)\b/i,
  /\b(?:food|order|biryani|dosa|meal|it)\b[^.!?]*\b(?:is on (?:its|the) way|will (?:arrive|reach|be delivered|be there))\b/i,
  /\border\b[^.!?]*\b(?:ho|lag|laga|mil|kar|de|bhej|chala|pahunch) (?:gaya|gayi|diya|di|chuka)\b/i,
  /\b(?:ho|lag|mil) (?:gaya|gayi)\b[^.!?]*\border\b/i,
  /\b(?:khana|food|order)\b[^.!?]*\baa rah[ai]\b/i,
  /\bcancell?ed\b/i,
];

/** Genie takes no payments, and only code cancels, so these are false whatever was looked up. */
const NEVER_TRUE = [/\brefund(?:ed)?\b/i, /\b(?:payment|paid)\b/i, /\bi(?:'ve| have)?(?: just)? cancell?ed\b/i, /\bcancel kar (?:diya|di)\b/i];

const CART_CLAIMS = [
  /\b(?:added|put|updated|removed|swapped|daal diya|dal diya|add kar diya)\b/i,
  /\b(?:changed|set|increased|reduced|doubled|made)\b[^.!?]*\b(?:quantity|cart|it|\d+)\b/i,
];
const IN_CART = [/\bin (?:your|the) cart\b/i, /\bcart mein ha(?:i|in)\b/i];

/** The menu lists allergens, but nobody can promise that a dish is safe. */
const SAFETY_CLAIM =
  /\b(?:safe|without (?:any )?worry|allergen[- ]free|(?:peanut|nut|dairy|gluten|soy|egg|shellfish|fish|lactose)s?[- ]free)\b|\b(?:fine|ok|okay|good|great|perfect|suitable|no (?:problem|issue))\b[^.!?]*\ballerg/i;

/** Models sometimes answer in the user's place: "As a vegetarian, I cannot eat that." */
const AS_THE_USER = /\b(?:as|being|i am|i'm) an? (?:vegetarian|vegan|jain|eggetarian)\b/i;

const AMOUNT = /(?:₹|\brs\.?|\binr)\s*(\d[\d,]*)|\b(\d[\d,]*)\s*(?:rupees|rs\b|\/-)/gi;
/** The bill shows the address. A model has no reason to write one. */
const ADDRESS = /\bdeliver\w*\b[^.!?]*\b(?:to|at)\b[^.!?]*\d/i;

/** A sentence that says why a dish is left out may name it. */
const EXPLAINS_REFUSAL =
  /\bcontains?\b(?! no\b)|\bhas (?:peanuts?|nuts?|tree nuts?|dairy|milk|gluten|soy|eggs?|shellfish|fish)\b|\b(?:cannot|can't|avoid|allerg\w*|not (?:available|allowed|suitable|fit)|isn't|breaks?|non-veg\w*|closed)\b/i;

/**
 * "There is no paneer biryani in Pune" may name the dish that is missing. Only the words next to the
 * denial are excused: "there is no peanut in the vada pav" still recommends the vada pav.
 */
const MISSING_DISH = [
  /\b(?:there (?:is|are) no|found no|(?:do not|don't) have|(?:could not|couldn't|did not|didn't) find|no restaurants?(?: here| near you| in \w+)? (?:serves?|has|have|offers?))(?: any| an?)?(?: (?!(?:in|at|from|with|but|so|and|or|near)\b)[\w-]+){1,4}/gi,
  /(?:\b(?!(?:mein|me|main)\b)[\w-]+ ){1,3}(?:(?:yahan|yaha|abhi) )?nahi mil[aie]\b/gi,
];

const DIET = /\b(?:non-?)?veg(?:an|etarian)?\b|\bjain\b|\beggs?\b/i;

export type Facts = {
  /** An order was looked up in this turn, so its status may be told. */
  orderLookedUp: boolean;
  cartChanges: number;
  cartIsEmpty: boolean;
  /** True for a dish that a tool returned as orderable, or that is in the cart or in an order just read. */
  isOnOffer(dishName: string): boolean;
  /** True for a price, a total or a limit that a tool or the user named. */
  isKnownAmount(rupees: number): boolean;
};

function claims(sentence: string, patterns: RegExp[]): boolean {
  return patterns.some((pattern) => {
    const claim = pattern.exec(sentence);
    if (!claim) return false;
    // In "it is not available, so I added a dosa", the "not" belongs to another clause.
    const clause = sentence.slice(0, claim.index + claim[0].length).split(/\b(?:so|but|isliye|lekin)\b/i).at(-1)!;
    return !NOT_YET.test(clause);
  });
}

function amountsIn(sentence: string): number[] {
  return [...sentence.matchAll(AMOUNT)].map((match) => Number((match[1] ?? match[2])!.replaceAll(",", "")));
}

export function mayBeSaid(written: string, facts: Facts): boolean {
  const sentence = readDevanagari(written);
  if (!facts.orderLookedUp && claims(sentence, ORDER_CLAIMS)) return false;
  if (claims(sentence, NEVER_TRUE)) return false;
  if (facts.cartChanges === 0 && claims(sentence, CART_CLAIMS)) return false;
  if (facts.cartIsEmpty && claims(sentence, IN_CART)) return false;
  if (SAFETY_CLAIM.test(sentence) || AS_THE_USER.test(sentence) || ADDRESS.test(sentence)) return false;
  // "Something around ₹300?" is a question, not a price.
  if (!sentence.trim().endsWith("?") && !amountsIn(sentence).every((amount) => facts.isKnownAmount(amount))) return false;
  const offered = MISSING_DISH.reduce((rest, denial) => rest.replace(denial, ""), sentence);
  return EXPLAINS_REFUSAL.test(sentence) || dishesNamedIn(offered).every((name) => facts.isOnOffer(name));
}

/** True when a sentence refuses something and names the allergen or the diet behind that. */
export function explainsARule(written: string): boolean {
  return readDevanagari(written)
    .split(/[.!?।\n]/)
    .some((sentence) => EXPLAINS_REFUSAL.test(sentence) && (findAllergens(sentence).length > 0 || DIET.test(sentence)));
}

export class ClaimFilter implements TextSink {
  private buffer = "";
  private shown = false;

  constructor(
    private readonly say: (text: string) => void,
    private readonly facts: Facts,
  ) {}

  push(delta: string): void {
    this.buffer += delta;
    const sentences = this.buffer.split(/(?<=[.!?।\n])(?=\s|$)/);
    this.buffer = sentences.pop() ?? "";
    sentences.forEach((sentence) => this.release(sentence));
  }

  /** The reply is complete, so its last words count even without a full stop. */
  end(): void {
    this.release(this.buffer);
    this.buffer = "";
  }

  discard(): boolean {
    this.buffer = "";
    return this.shown;
  }

  private release(sentence: string): void {
    if (!sentence.trim() || !mayBeSaid(sentence, this.facts)) return;
    this.shown = true;
    this.say(sentence);
  }
}
