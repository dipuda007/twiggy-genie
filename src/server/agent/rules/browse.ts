/** Rules engine: "what desserts do you have" gets a list, without touching the cart. */
import { baseName } from "../dish-choice";
import type { ToolGate } from "../gate";
import type { FoodRequest } from "../reader/food-request";
import type { Option } from "../reader/pick-offered";
import { type Reply, reply } from "../replies";
import { rupees } from "../summaries";
import { nothingFits } from "./order";
import { find, whyBlocked } from "./search";

const LISTED = 3;

export async function browse(gate: ToolGate, request: FoodRequest): Promise<Reply> {
  const words = request.items[0]?.words ?? [];
  const { choices, result } = await find(gate, request, words);
  const onePerPlace = choices.filter((c, i) => choices.findIndex((o) => o.restaurant.name === c.restaurant.name) === i);
  const top = onePerPlace.slice(0, LISTED);
  if (top.length === 0) {
    const refusal = whyBlocked(result, words);
    return refusal ? reply(`${refusal} What else would you like?`) : nothingFits(gate, request, words, 1);
  }
  const lines = top.map(
    ({ dish, restaurant }) =>
      `- ${dish.name}, ${rupees(dish.price)}, ${restaurant.name} (rated ${restaurant.rating}), about ${dish.eta_minutes} min`,
  );
  const options: Option[] = top.map(({ dish, restaurant }) => ({
    label: `Order ${baseName(dish.name)} from ${restaurant.name}`,
    price: dish.price,
    eta: dish.eta_minutes,
  }));
  return reply(
    `Here are good options that deliver to you:\n${lines.join("\n")}\n\nWhich one should I add?`,
    options.map((option) => option.label),
    options,
  );
}
