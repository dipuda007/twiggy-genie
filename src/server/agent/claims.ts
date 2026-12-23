/**
 * Streams model text to the user one sentence at a time and drops sentences that code knows to
 * be false or unsafe: an order that was not placed, a cart that did not change, and a dish that
 * the user must not have.
 */
import { dishesNamedIn } from "./reader/vocabulary";

/** Before or inside a claim, these turn it into something else: "not placed", "should I put", "once it is confirmed". */
const NOT_YET = /\b(?:not|never|nothing|cannot|once|until|before|when|if|want|should|shall|nahi|agar)\b|n't\b/i;

const ORDER_CLAIMS = [
  /\border(?:ed)?\b[^.!?]*\b(?:placed|confirmed|went through|on (?:its|the) way|successful(?:ly)?|complete[d]?)\b/i,
  /\b(?:placed|confirmed|successfully ordered|just ordered)\b/i,
  /\bi(?:'ve| have)?(?: just)? (?:placed|ordered|confirmed)\b/i,
  /\b(?:food|order|biryani|dosa|meal|it)\b[^.!?]*\b(?:is on (?:its|the) way|will (?:arrive|reach|be delivered|be there))\b/i,
  /\border\b[^.!?]*\b(?:ho gaya|ho gayi|kar diya|kar di|laga diya|laga di|de diya|bhej diya)\b/i,
];

const CART_CLAIMS = [/\b(?:added|put|updated|removed|swapped|daal diya|dal diya|add kar diya)\b/i];

/** The menu lists allergens, but nobody can promise that a dish is safe. */
const SAFETY_CLAIM = /\b(?:safe|allergen[- ]free|(?:peanut|nut|dairy|gluten|soy|egg|shellfish|fish|lactose)s?[- ]free)\b/i;

/** A sentence that says why a dish is left out may name it. */
const EXPLAINS_REFUSAL =
  /\bcontains?\b(?! no\b)|\bhas (?:peanuts?|nuts?|tree nuts?|dairy|milk|gluten|soy|eggs?|shellfish|fish)\b|\b(?:cannot|can't|avoid|allerg\w*|not (?:available|allowed|suitable|fit)|isn't|breaks?|non-veg\w*|closed)\b/i;

export type Facts = {
  /** An order was looked up in this turn, so its status may be told. */
  orderLookedUp: boolean;
  cartChanges: number;
  /** True for a dish that a tool returned as orderable, or that is in the cart or in an order just read. */
  isOnOffer(dishName: string): boolean;
};

function claims(sentence: string, patterns: RegExp[]): boolean {
  return patterns.some((pattern) => {
    const claim = pattern.exec(sentence);
    return claim !== null && !NOT_YET.test(sentence.slice(0, claim.index + claim[0].length));
  });
}

export function mayBeSaid(sentence: string, facts: Facts): boolean {
  if (!facts.orderLookedUp && claims(sentence, ORDER_CLAIMS)) return false;
  if (facts.cartChanges === 0 && claims(sentence, CART_CLAIMS)) return false;
  if (SAFETY_CLAIM.test(sentence)) return false;
  return EXPLAINS_REFUSAL.test(sentence) || dishesNamedIn(sentence).every((name) => facts.isOnOffer(name));
}

export class ClaimFilter {
  private buffer = "";

  constructor(
    private readonly say: (text: string) => void,
    private readonly facts: Facts,
  ) {}

  push(delta: string): void {
    this.buffer += delta;
    const sentences = this.buffer.split(/(?<=[.!?\n])(?=\s|$)/);
    this.buffer = sentences.pop() ?? "";
    sentences.forEach((sentence) => this.release(sentence));
  }

  end(): void {
    this.release(this.buffer);
    this.buffer = "";
  }

  private release(sentence: string): void {
    if (sentence.trim() && mayBeSaid(sentence, this.facts)) this.say(sentence);
  }
}
