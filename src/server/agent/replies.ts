/** Texts that state facts about money and orders. Code writes them so a model cannot get them wrong. */
import { unverifiableAllergens } from "../domain/allergens";
import { HIGH_VALUE_LIMIT } from "../domain/guards";
import type { CartView, OrderView } from "../mcp/schemas";
import type { CartLine } from "./cart-lines";
import type { PendingConfirmation } from "./events";
import type { AskReason } from "./policy";
import type { Option } from "./reader/pick-offered";
import type { Parsed } from "./reader/understand";
import { rupees } from "./summaries";

/** `options` is what "the cheapest one" can refer to. Without it, the quick replies are the options. */
export type Reply = { text: string; quickReplies: string[]; options?: Option[] };

export const STARTERS = ["Something spicy under 300", "Something mild for dinner", "Something quick in 30 minutes"];

export function reply(text: string, quickReplies: string[] = [], options?: Option[]): Reply {
  return { text, quickReplies, options };
}

export const UNREADABLE = "I can only read English and Hinglish for now, so I changed nothing. Please write that again in Latin letters.";

function itemLines(items: Array<Pick<CartLine, "name" | "quantity" | "line_total">>): string {
  return items.map((i) => `- ${i.quantity} x ${i.name}: ${rupees(i.line_total)}`).join("\n");
}

type Friends = Array<{ name: string; items: Array<Pick<CartLine, "name" | "quantity" | "line_total">> }>;

/** Everyone's dishes. In a group order each part says who it is for. */
function dishLines(own: Parameters<typeof itemLines>[0], friends: Friends = []): string {
  const parts = friends.filter((friend) => friend.items.length > 0).map(({ name, items }) => `For ${name}:\n${itemLines(items)}`);
  if (parts.length > 0 && own.length > 0) parts.unshift(`For you:\n${itemLines(own)}`);
  return parts.length > 0 ? parts.join("\n") : itemLines(own);
}

/** "Above ₹2,000 and over your ₹500 limit", or nothing for an ordinary bill. */
function whyTwice({ reasons, cart }: PendingConfirmation): string {
  const parts: string[] = [];
  if (reasons.includes("ABOVE_2000")) parts.push(`above ${rupees(HIGH_VALUE_LIMIT)}`);
  if (reasons.includes("OVER_BUDGET")) parts.push(`over your ${rupees(cart.budget ?? 0)} limit`);
  return parts.join(" and ");
}

export function billText(pending: PendingConfirmation): string {
  const { cart, total, delivery_address: address, step } = pending;
  const why = whyTwice(pending);
  if (step === 2) {
    return `Not ordered yet. The total is **${rupees(total)}**, which is ${why}. Are you sure? Reply yes once more to place it.`;
  }
  const unchecked = unverifiableAllergens(cart.applied_rules.allergens);
  return [
    `**${cart.restaurant?.name}**`,
    dishLines(cart.items, cart.group?.friends),
    "",
    `Total: **${rupees(total)}**, arrives in about ${cart.eta_minutes} minutes`,
    `Deliver to: ${address}`,
    ...(unchecked.length > 0 ? [`Please check with the restaurant: the menus say nothing about ${unchecked.join(" or ")}.`] : []),
    "",
    why ? `This is ${why}, so I will ask you to confirm twice. Reply yes to continue.` : "Reply yes to order, or tell me what to change.",
  ].join("\n");
}

export function orderPlacedText(order: OrderView): string {
  return [
    `Order placed with **${order.restaurant.name}**.`,
    dishLines(order.items, order.friends),
    "",
    `Total: **${rupees(order.total)}**, arrives in about ${order.eta_minutes} minutes at ${order.delivery_address}.`,
    "You can cancel until the kitchen starts cooking.",
  ].join("\n");
}

/** After a no, or after "cancel" while a bill is open. */
export function nothingOrdered(cart: CartView): Reply {
  if (cart.item_count === 0) return reply("Okay. Tell me whenever you want something to eat.");
  return reply("Okay, nothing was ordered. Your cart is still there. What should I change?", ["Start over", "Show my cart"]);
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
  const lines = [...order.items, ...(order.friends ?? []).flatMap((friend) => friend.items)];
  const items = lines.map((i) => `${i.quantity} x ${i.name}`).join(", ");
  const status = `Your order from ${order.restaurant.name} (${items}, ${rupees(order.total)}) ${STATUS_TEXT[order.status]}.`;
  if (order.status === "DELIVERED" || order.status === "CANCELLED") return status;
  const minutesLeft = Math.ceil(order.eta_minutes - (Date.now() - Date.parse(order.placed_at)) / 60_000);
  return `${status} It should arrive ${minutesLeft > 0 ? `in about ${minutesLeft} minutes` : "any moment now"}.`;
}

/** The question itself, used by the rules engine and whenever the model has nothing to say. */
export function questionFor(reason: AskReason, parsed: Parsed, cart: CartView): Reply {
  const names = cart.items.map((i) => i.name);
  const { targets, change } = parsed;
  switch (reason) {
    case "nothing_specific": {
      const lead = parsed.reply === "yes" ? "Nothing is waiting for a yes. " : "";
      if (names.length > 0) return reply(`${lead}You have ${names.join(" and ")} in your cart. What should I change or add?`, ["Check out"]);
      return reply(`${lead}What are you in the mood for? A dish, a cuisine or a price limit is enough.`, STARTERS);
    }
    case "empty_cart": {
      const wanted = change && "to" in change ? `${change.to} of what` : "What would you like to order";
      return reply(`Your cart is empty, so there is nothing to change yet. ${wanted}?`, STARTERS);
    }
    case "which_item":
      return reply(`Which one do you mean: ${names.join(" or ")}?`, names);
    case "not_in_cart":
      return reply(`I do not see ${targets.join(" or ")} in your cart. Which one do you mean: ${names.join(" or ")}?`, names);
    case "which_allergen":
      return askWhichAllergen(parsed);
    case "wish_or_avoid": {
      const food = parsed.unclearFood === "nonveg" ? "meat" : parsed.unclearFood;
      return reply(`Do you want ${food}, or should I leave ${food} out?`, [`I want ${food}`, `No ${food}`]);
    }
  }
}

function askWhichAllergen({ allergyDoubt }: Parsed): Reply {
  const unlisted = allergyDoubt?.unlisted;
  if (!unlisted) return reply("Before I pick anything: which food are you allergic to?", ["Peanuts", "Dairy", "Gluten", "Shellfish", "No food allergy"]);
  return reply(
    `The menus do not list ${unlisted}, so I cannot check for it. They list peanut, tree nut, dairy, gluten, soy, egg and shellfish. ` +
      `Is it one of these? If not, say "go on" and please ask the restaurant about ${unlisted}.`,
    ["Go on", "Peanuts", "Dairy", "Gluten"],
  );
}
