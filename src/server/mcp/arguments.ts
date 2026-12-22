import { parseDiet } from "../domain/guards";

/**
 * Names that hand-written clients and models often guess. An allergy sent under the wrong
 * name must not get lost, so those spellings matter most.
 */
const ALIASES: Record<string, string[]> = {
  exclude_allergens: ["allergens", "allergen", "allergies", "allergy", "avoid_allergens", "exclude_allergen"],
  max_total: ["budget", "max_budget"],
  max_price: ["budget", "max_budget", "max_total", "price"],
  dish_id: ["item_id", "dish"],
  quantity: ["qty", "count"],
  query: ["q", "search", "text"],
  confirmation_id: ["confirmation"],
};

function rename(key: string, accepted: readonly string[]): string {
  const snake = key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
  if (accepted.includes(snake)) return snake;
  return accepted.find((name) => ALIASES[name]?.includes(snake)) ?? snake;
}

/**
 * Tidies tool arguments before validation: known aliases, null meaning "not given", a single
 * allergen instead of a list. Names we cannot place are returned, so the caller can report them.
 */
export function tidyArguments(raw: Record<string, unknown>, accepted: readonly string[]) {
  const args: Record<string, unknown> = {};
  const ignored: string[] = [];
  for (const [key, value] of Object.entries(raw)) {
    const name = rename(key, accepted);
    if (!accepted.includes(name)) ignored.push(key);
    else if (value === null) continue;
    else if (name === "exclude_allergens" && typeof value === "string") args[name] = [value];
    else if (name === "diet" && typeof value === "string") args[name] = parseDiet(value) ?? value;
    else args[name] = value;
  }
  return { args, ignored };
}
