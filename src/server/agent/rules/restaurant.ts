/** Rules engine: what to say when a named restaurant is closed or does not exist. */
import { nameWords, titleCase } from "../cart-lines";
import type { ToolGate } from "../gate";

type RestaurantProblem = { fact: string; question: string; quickReplies: string[] };

/** Null when the restaurant exists and takes orders. */
export async function checkRestaurant(gate: ToolGate, name: string): Promise<RestaurantProblem | null> {
  const response = await gate.searchWithoutLimits({ query: name, include_closed: true, limit: 20 });
  if (!response.ok) throw new Error(response.error.message);
  const wanted = nameWords(name);
  const number = /\d+/.exec(name)?.[0];
  const place = response.data.restaurants.find(
    (r) => wanted.every((word) => nameWords(r.name).includes(word)) && (!number || r.name.endsWith(` ${number}`)),
  );
  if (place?.is_open) return null;
  if (place) return { fact: `${place.name} is closed right now.`, question: "What else would you like?", quickReplies: [] };

  const { name_suggestions: similar, blocked_matches: blocked } = response.data;
  if (blocked[0] && similar.length === 0) {
    const fact = `Nothing at that restaurant fits your rules. ${blocked[0].reason}`;
    return { fact, question: "What else would you like?", quickReplies: [] };
  }
  return {
    fact: `I could not find a restaurant called "${titleCase(name)}" that delivers to you.`,
    question: similar.length > 0 ? `Which one did you mean: ${similar.join(", ")}?` : "What else would you like?",
    quickReplies: similar.map((option) => `Order from ${option}`),
  };
}
