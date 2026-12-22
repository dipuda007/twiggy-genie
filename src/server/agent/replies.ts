/** Texts that state facts about money, orders and rules. Code writes them so a model cannot get them wrong. */
import { unverifiableAllergens } from "../domain/allergens";
import { HIGH_VALUE_LIMIT } from "../domain/guards";
import type { CartView, OrderView, PreviewOutput } from "../mcp/schemas";
import type { PendingConfirmation } from "./events";
import type { AskReason, CartLine } from "./policy";
import type { Stated } from "./state";
import { rupees } from "./summaries";
import type { Parsed } from "./understand";
import { UNLISTED_INGREDIENTS } from "./vocabulary";

export type Reply = { text: string; quickReplies: string[] };

export const STARTERS = ["Something spicy under 300", "Something mild for dinner", "A dessert under 150"];

export function reply(text: string, quickReplies: string[] = []): Reply {
  return { text, quickReplies };
}

export function describeLimits(stated: Stated): string {
  const parts: string[] = [];
  if (stated.diet) parts.push(`${stated.diet} only`);
  if (stated.allergens.length > 0) parts.push(`no ${stated.allergens.join(", no ").replaceAll("_", " ")}`);
  if (stated.maxTotal !== null) parts.push(`at most ${rupees(stated.maxTotal)}`);
  if (stated.maxEta !== null) parts.push(`within ${stated.maxEta} minutes`);
  return parts.join(", ");
}

/** Said whatever engine answered, because silence would sound like a promise. */
export function cannotCheckNote(avoid: string[]): string | null {
  const unlisted = avoid.filter((word) => UNLISTED_INGREDIENTS.includes(word));
  if (unlisted.length === 0) return null;
  return `The menus do not list ${unlisted.join(" or ")}, so I cannot check for that.`;
}

/** Limits only get stricter during an order. Say so when the user names a higher one. */
export function keptLimitNote(kept: Stated, asked: Stated): string | null {
  if (kept.maxTotal === null || asked.maxTotal === null || asked.maxTotal <= kept.maxTotal) return null;
  return `I am still using your earlier limit of ${rupees(kept.maxTotal)}. Say "start over" to drop it.`;
}

function itemLines(items: Array<Pick<CartLine, "name" | "quantity" | "line_total">>): string {
  return items.map((i) => `- ${i.quantity} x ${i.name}: ${rupees(i.line_total)}`).join("\n");
}

export function previewText(preview: PreviewOutput): string {
  const { cart, second_confirmation_reasons: reasons } = preview;
  const twice: string[] = [];
  if (reasons.includes("ABOVE_2000")) twice.push(`above ${rupees(HIGH_VALUE_LIMIT)}`);
  if (reasons.includes("OVER_BUDGET")) twice.push(`over your ${rupees(cart.budget ?? 0)} limit`);
  const unchecked = unverifiableAllergens(cart.applied_rules.allergens);
  return [
    `**${cart.restaurant?.name}**`,
    itemLines(cart.items),
    "",
    `Total: **${rupees(preview.total)}**, arrives in about ${preview.eta_minutes} minutes`,
    `Deliver to: ${preview.delivery_address}`,
    ...(unchecked.length > 0
      ? [`Please check with the restaurant: the menus say nothing about ${unchecked.join(" or ")}.`]
      : []),
    "",
    twice.length > 0
      ? `This is ${twice.join(" and ")}, so I will ask you to confirm twice. Reply yes to continue.`
      : "Reply yes to order, or tell me what to change.",
  ].join("\n");
}

export function secondYesText(pending: PendingConfirmation, cart: CartView | null): string {
  const why: string[] = [];
  if (pending.reasons.includes("ABOVE_2000")) why.push(`above ${rupees(HIGH_VALUE_LIMIT)}`);
  if (pending.reasons.includes("OVER_BUDGET")) why.push(`over your ${rupees(cart?.budget ?? 0)} limit`);
  return `Not ordered yet. The total is **${rupees(pending.total)}**, which is ${why.join(" and ")}. Are you sure? Reply yes once more to place it.`;
}

export function orderPlacedText(order: OrderView): string {
  return [
    `Order placed with **${order.restaurant.name}**.`,
    itemLines(order.items),
    "",
    `Total: **${rupees(order.total)}**, arrives in about ${order.eta_minutes} minutes at ${order.delivery_address}.`,
    "You can cancel until the kitchen starts cooking.",
  ].join("\n");
}

const STATUS_TEXT: Record<OrderView["status"], string> = {
  PLACED: "is waiting for the restaurant to accept it",
  ACCEPTED: "was accepted by the restaurant",
  PREPARING: "is being cooked",
  OUT_FOR_DELIVERY: "is on the way",
  DELIVERED: "was delivered",
  CANCELLED: "was cancelled",
};

export function orderStatusText(order: OrderView): string {
  const items = order.items.map((i) => `${i.quantity} x ${i.name}`).join(", ");
  return `Your order from ${order.restaurant.name} (${items}, ${rupees(order.total)}) ${STATUS_TEXT[order.status]}.`;
}

/** The question itself, used by the rules engine and whenever the model has nothing to say. */
export function questionFor(reason: AskReason, parsed: Parsed, cart: CartView, stated: Stated): Reply {
  const names = cart.items.map((i) => i.name);
  switch (reason) {
    case "nothing_specific": {
      const limits = describeLimits(stated);
      const lead = parsed.reply === "yes" ? "Nothing is waiting for a yes. " : limits ? `Noted: ${limits}. ` : "";
      return reply(`${lead}What are you in the mood for? A dish, a cuisine or a price limit is enough.`, STARTERS);
    }
    case "empty_cart": {
      const count = parsed.change && "to" in parsed.change ? `${parsed.change.to} of what` : "What would you like to order";
      return reply(`Your cart is empty, so there is nothing to change yet. ${count}?`, STARTERS);
    }
    case "which_item":
      return reply(`Which one do you mean: ${names.join(" or ")}?`, names);
    case "not_in_cart":
      return reply(`I do not see ${parsed.target.join(" ")} in your cart. Which one do you mean: ${names.join(" or ")}?`, names);
  }
}
