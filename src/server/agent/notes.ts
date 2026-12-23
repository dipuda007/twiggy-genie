/** Short notes about rules and limits. They are said whatever engine answers, because silence would sound like a promise. */
import { combineRules } from "../domain/guards";
import type { CartView } from "../mcp/schemas";
import { UNLISTED_INGREDIENTS } from "./reader/vocabulary";
import type { Beyond } from "./reader/beyond";
import type { Parsed } from "./reader/understand";
import type { Stated } from "./state";
import { rupees } from "./summaries";

export function describeAllergens(allergens: string[], joint: "and" | "or"): string {
  return allergens.map((allergen) => allergen.replaceAll("_", " ")).join(` ${joint} `);
}

export function describeLimits(stated: Stated): string {
  const parts: string[] = [];
  if (stated.diet) parts.push(`${stated.diet} only`);
  if (stated.allergens.length > 0) parts.push(`no ${describeAllergens(stated.allergens, "and")}`);
  if (stated.maxTotal !== null) parts.push(`at most ${rupees(stated.maxTotal)}`);
  if (stated.maxEta !== null) parts.push(`within ${stated.maxEta} minutes`);
  return parts.join(", ");
}

/** Says which rule was read from the message and how to take it back, in case it was read wrongly. */
function newRuleNote({ stated }: Parsed, { applied_rules: known }: CartView): string | null {
  const rulesNow = combineRules(known, stated);
  const allergens = rulesNow.allergens.filter((allergen) => !known.allergens.includes(allergen));
  const diet = rulesNow.diet === known.diet ? null : rulesNow.diet;
  return !diet && allergens.length === 0 ? null : describeNewRules(diet, allergens);
}

/** Somebody who mentions an allergy wants to hear that it counts, even when the profile has it. */
function knownAllergyNote({ stated }: Parsed, { applied_rules: known }: CartView): string | null {
  const again = stated.allergens.filter((allergen) => known.allergens.includes(allergen));
  return again.length > 0 ? `I already leave out ${describeAllergens(again, "and")}.` : null;
}

function describeNewRules(diet: Stated["diet"], allergens: string[]): string {
  const rules = [...(diet ? [`pick only ${diet} food`] : []), ...(allergens.length > 0 ? [`leave out ${describeAllergens(allergens, "and")}`] : [])];
  const undo = allergens.length > 0 ? `I am not allergic to ${describeAllergens(allergens, "or")}` : `I am not ${diet}`;
  return `In this chat I will ${rules.join(" and ")}. If that is wrong, say "${undo}".`;
}

/** Rules that only the model noticed. */
export function adoptedNote({ diet, allergens, maxTotal }: Stated): string {
  const rules = diet || allergens.length > 0 ? describeNewRules(diet, allergens) : "";
  const limit = maxTotal === null ? "" : `I keep this order under ${rupees(maxTotal)}. Say "start over" to drop that.`;
  return [rules, limit].filter(Boolean).join(" ");
}

function cannotCheckNote({ request }: Parsed): string | null {
  const unlisted = request.avoid.filter((word) => UNLISTED_INGREDIENTS.has(word));
  return unlisted.length > 0 ? `The menus do not list ${unlisted.join(" or ")}, so I cannot check for that.` : null;
}

/** Limits only get stricter during an order. Say so when the user names a higher one. */
function keptLimitNote({ stated }: Parsed, kept: Stated): string | null {
  if (kept.maxTotal === null || stated.maxTotal === null || stated.maxTotal <= kept.maxTotal) return null;
  return `I am still using your earlier limit of ${rupees(kept.maxTotal)}. Say "start over" to drop it.`;
}

/** "I am not vegetarian" cannot change a profile that says otherwise. */
function profileRuleNote({ denied, intent }: Parsed, { applied_rules: rules }: CartView): string | null {
  if (intent === "drop_rules") return null;
  const kept = [
    ...(denied.diet && rules.diet !== "nonveg" ? [rules.diet] : []),
    ...denied.allergens.filter((allergen) => rules.allergens.includes(allergen)).map((allergen) => `no ${allergen.replaceAll("_", " ")}`),
  ];
  return kept.length > 0 ? `Your profile says ${kept.join(" and ")}, and I follow it. You can change it on the profile page.` : null;
}

const BEYOND: Record<Beyond, string> = {
  later: "I cannot plan an order for later, so this one comes as soon as the kitchen is ready.",
  coupon: "I have no coupons or offers. You pay the price on the menu.",
  elsewhere: "I deliver only to the address in your profile. You can change it on the profile page.",
  alcohol: "No menu here has alcohol.",
};

/** `kept` holds the limits in force. `cart` is the one from before this message. */
export function notesFor(parsed: Parsed, kept: Stated, cart: CartView): string {
  return [
    newRuleNote(parsed, cart),
    knownAllergyNote(parsed, cart),
    profileRuleNote(parsed, cart),
    cannotCheckNote(parsed),
    keptLimitNote(parsed, kept),
    ...parsed.beyond.map((wish) => BEYOND[wish]),
  ]
    .filter(Boolean)
    .join(" ");
}
