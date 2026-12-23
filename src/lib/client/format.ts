import type { Diet } from "@/server/domain/guards";
import type { OrderStatus } from "@/server/domain/lifecycle";

const rupeeFormat = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

export function rupees(amount: number): string {
  return rupeeFormat.format(amount);
}

export function clockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}

export function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

/** The server gives no time when the restaurant is in another city than the address. */
export function etaText(minutes: number | null): string {
  return minutes === null ? "Does not deliver to your address" : `about ${minutes} min`;
}

/** Names what writes a reply: a language model, or the rules built into the app. */
export function engineName(engine: string): string {
  return engine === "rules" ? "built-in rules" : engine;
}

export const DIET_LABELS: Record<Diet, string> = {
  veg: "Vegetarian",
  jain: "Jain",
  eggetarian: "Eggetarian",
  nonveg: "Non-vegetarian",
};

export const STATUS_LABELS: Record<OrderStatus, string> = {
  PLACED: "Placed",
  ACCEPTED: "Accepted",
  PREPARING: "Cooking",
  OUT_FOR_DELIVERY: "On the way",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

/** One line for the chat when an order moves on. */
export function statusSentence(status: OrderStatus, restaurant: string): string {
  switch (status) {
    case "PLACED":
      return `Your order is with ${restaurant}.`;
    case "ACCEPTED":
      return `${restaurant} accepted your order.`;
    case "PREPARING":
      return `${restaurant} is cooking your order. It can no longer be cancelled.`;
    case "OUT_FOR_DELIVERY":
      return `Your order from ${restaurant} is on the way.`;
    case "DELIVERED":
      return `Your order from ${restaurant} was delivered.`;
    case "CANCELLED":
      return `Your order from ${restaurant} was cancelled.`;
  }
}

/** Labels are stored like `tree_nut`. */
export function allergenLabel(allergen: string): string {
  return allergen.replaceAll("_", " ");
}

/** The diet and allergies that someone's dishes were checked against. */
export function rulesText({ diet, allergens }: { diet: Diet; allergens: string[] }): string {
  const rules = allergens.map((allergen) => `no ${allergenLabel(allergen)}`);
  if (diet !== "nonveg") rules.unshift(DIET_LABELS[diet]);
  return rules.length > 0 ? rules.join(", ") : "No diet or allergy limits";
}
