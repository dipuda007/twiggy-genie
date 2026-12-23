/** Answers questions about a dish from the menu. Nothing here changes the cart or a rule. */
import { effectiveAllergens, findAllergens } from "../../domain/allergens";
import type { CartView, DishView } from "../../mcp/schemas";
import { matchingLines } from "../cart-lines";
import { baseName, choicesFromSearch, rank } from "../dish-choice";
import type { ToolGate } from "../gate";
import { describeAllergens } from "../notes";
import type { Question } from "../reader/question";
import { type Reply, reply } from "../replies";
import { reasonOnly, rupees } from "../summaries";

const VEG_TYPE: Record<DishView["veg_type"], string> = { veg: "is vegetarian", egg: "contains egg", nonveg: "is non-vegetarian" };
const PORTION = /enough|serve|portion|big|people/;
const HEAT = ["not spicy", "very mild", "mild", "medium spicy", "spicy", "very spicy"];

export async function answerAboutDish(gate: ToolGate, cart: CartView, question: Question): Promise<Reply> {
  if (question.topic === "restaurant" && cart.restaurant) return aboutRestaurant(gate, cart.restaurant.restaurant_id);
  const dishes = await dishesAskedAbout(gate, cart, question.dishes);
  if (dishes.length === 0) {
    const name = question.dishes.join(" or ");
    return reply(name ? `I found no ${name} near you.` : 'Tell me the dish too, as in "how spicy is the chicken biryani".');
  }
  const facts = dishes.map((dish) => describe(dish, question)).join(" ");
  const asksForSafety = question.topic === "allergens" || question.topic === "everything";
  return reply(asksForSafety ? `${facts} Only the restaurant can tell you about traces.` : facts);
}

async function aboutRestaurant(gate: ToolGate, restaurantId: string): Promise<Reply> {
  const menu = await gate.call("get_menu", { restaurant_id: restaurantId });
  if (!menu.ok) return reply(reasonOnly(menu.error.message));
  const { name, rating, cuisine, distance_km: distance } = menu.data.restaurant;
  return reply(`${name} is rated ${rating} of 5. It is a ${cuisine} restaurant, ${distance} km away.`);
}

/** "It" is what is in the cart, or else what was ordered last. A dish that is in neither is looked up. */
async function dishesAskedAbout(gate: ToolGate, cart: CartView, names: string[]): Promise<DishView[]> {
  const inCart = names.length === 0 ? cart.items : names.flatMap((name) => matchingLines(cart, name));
  if (cart.restaurant && inCart.length > 0) return fromMenu(gate, cart.restaurant.restaurant_id, inCart);
  if (names.length === 0) {
    const order = await gate.call("track_order");
    return order.ok ? fromMenu(gate, order.data.restaurant.restaurant_id, order.data.items) : [];
  }
  const found: DishView[] = [];
  for (const name of names) {
    const result = await gate.searchWithoutLimits({ query: name, limit: 20 });
    const [best] = result.ok ? rank(choicesFromSearch(result.data), name.split(" "), null, []) : [];
    if (best) found.push(best.dish);
  }
  return found;
}

async function fromMenu(gate: ToolGate, restaurantId: string, lines: Array<{ dish_id: string }>): Promise<DishView[]> {
  const menu = await gate.call("get_menu", { restaurant_id: restaurantId });
  return menu.ok ? menu.data.dishes.filter((dish) => lines.some((line) => line.dish_id === dish.dish_id)) : [];
}

function describe(dish: DishView, { topic, ingredients, notListed }: Question): string {
  const name = baseName(dish.name);
  const diet = `${name} ${VEG_TYPE[dish.veg_type]}${dish.jain_friendly ? " and Jain-friendly" : ", and not Jain-friendly"}.`;
  const spice = `${name} is ${HEAT[dish.spice_level]}: level ${dish.spice_level} of 5.`;
  if (notListed && PORTION.test(notListed)) return `The menu does not say how big a portion of ${name} is, so I cannot tell.`;
  if (topic === "not_listed") return `The menu does not say anything about "${notListed}" for ${name}. Please ask the restaurant.`;
  if (topic === "price") return `${dish.name} costs ${rupees(dish.price)}.`;
  if (topic === "diet") return diet;
  if (topic === "spice") return spice;
  if (topic === "allergens") return describeContents(dish, ingredients);
  return `${diet} ${spice} ${describeContents(dish, [])} It costs ${rupees(dish.price)} and takes about ${dish.eta_minutes} minutes.`;
}

function describeContents(dish: DishView, ingredients: string[]): string {
  const name = baseName(dish.name);
  const listed = effectiveAllergens(dish);
  const all = listed.length > 0 ? `The menu lists ${describeAllergens(listed, "and")} for ${name}.` : `The menu lists no allergens for ${name}.`;
  if (ingredients.length === 0) return all;
  const answers = ingredients.map((ingredient) => {
    const allergens = findAllergens(ingredient);
    if (allergens.length === 0) return `The menus do not list ${ingredient}, so I cannot check for that.`;
    const inside = allergens.filter((allergen) => listed.includes(allergen));
    if (inside.length > 0) return `Yes, the menu lists ${describeAllergens(inside, "and")} for ${name}.`;
    return `The menu lists no ${describeAllergens(allergens, "or")} for ${name}.`;
  });
  return answers.join(" ");
}
