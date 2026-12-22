import { effectiveAllergens, normalizeAllergens } from "./allergens";

/** Strictest first. Each diet allows everything the one before it allows, and more. */
export const DIETS = ["jain", "veg", "eggetarian", "nonveg"] as const;
export type Diet = (typeof DIETS)[number];
export type VegType = "veg" | "egg" | "nonveg";

/** Above this total the user has to say yes twice. */
export const HIGH_VALUE_LIMIT = 2000;
export const MAX_QTY_PER_DISH = 20;

export interface GuardDish {
  id: string;
  name: string;
  vegType: VegType;
  jainFriendly: boolean;
  allergens: readonly string[];
}

/** What must hold for every dish in an order. */
export interface FoodRules {
  diet: Diet;
  allergens: string[];
}

export interface Violation {
  code: "ALLERGEN" | "DIET";
  message: string;
}

/** Reads the ways people and test scripts write a diet. Null when it is none of ours. */
export function parseDiet(raw: string): Diet | null {
  const key = raw.toLowerCase().replace(/[^a-z]/g, "");
  if (key === "vegetarian") return "veg";
  if (key === "nonvegetarian") return "nonveg";
  return DIETS.find((d) => d === key) ?? null;
}

export function dietAllows(diet: Diet, dish: Pick<GuardDish, "vegType" | "jainFriendly">): boolean {
  switch (diet) {
    case "jain":
      return dish.vegType === "veg" && dish.jainFriendly;
    case "veg":
      return dish.vegType === "veg";
    case "eggetarian":
      return dish.vegType !== "nonveg";
    case "nonveg":
      return true;
  }
}

/**
 * Combines the saved profile with constraints stated in the conversation.
 * Extra rules can only tighten: there is deliberately no way to pass a looser
 * diet or remove an allergen, so neither a model nor injected text can relax them.
 */
export function combineRules(
  profile: { diet: Diet; allergens: readonly string[] },
  ...stated: Array<{ diet?: Diet | null; allergens?: readonly string[] }>
): FoodRules {
  const diets = [profile.diet, ...stated.map((s) => s.diet)];
  return {
    diet: DIETS.find((d) => diets.includes(d)) ?? profile.diet,
    allergens: normalizeAllergens([...profile.allergens, ...stated.flatMap((s) => s.allergens ?? [])]),
  };
}

/** The single check used by search, menu, cart, preview and place_order. Users and models both read the messages. */
export function checkDish(dish: GuardDish, rules: FoodRules): Violation[] {
  const violations: Violation[] = [];
  const hits = effectiveAllergens(dish).filter((a) => rules.allergens.includes(a));
  if (hits.length > 0) {
    violations.push({
      code: "ALLERGEN",
      message: `${dish.name} contains ${hits.join(", ")}, which this order must avoid.`,
    });
  }
  if (!dietAllows(rules.diet, dish)) {
    const why =
      dish.vegType === "nonveg" ? "is non-vegetarian" : dish.vegType === "egg" ? "contains egg" : "is not Jain-friendly";
    violations.push({ code: "DIET", message: `${dish.name} ${why}, which does not fit the ${rules.diet} diet set for this order.` });
  }
  return violations;
}

export type SecondConfirmationReason = "ABOVE_2000" | "OVER_BUDGET";

/** Reasons a normal "yes" is not enough for this total. */
export function secondConfirmationReasons(total: number, budget: number | null): SecondConfirmationReason[] {
  const reasons: SecondConfirmationReason[] = [];
  if (total > HIGH_VALUE_LIMIT) reasons.push("ABOVE_2000");
  if (budget !== null && total > budget) reasons.push("OVER_BUDGET");
  return reasons;
}
