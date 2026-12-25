/** What a plain yes or no does. No model is involved. */
import type { CartView } from "../../mcp/schemas";
import type { ToolGate } from "../gate";
import { type Reply, billText, nothingOrdered, orderPlacedText, reply } from "../replies";
import { addChoice } from "../rules/add";
import { type OpenQuestion, forgetOrderLimits } from "../state";
import { reasonOnly } from "../summaries";
import { cancelOrder } from "./orders";

const STALE_CONFIRMATION = ["CART_CHANGED", "CONFIRMATION_EXPIRED", "CONFIRMATION_INVALID", "CONFIRMATION_USED"];

/** Runs after the policy saw a plain yes to the bill from an earlier turn. */
export async function confirmOrder(gate: ToolGate, cart: CartView): Promise<Reply> {
  const placed = await gate.placePendingOrder();
  if (placed.ok) {
    gate.state.stated = forgetOrderLimits(gate.state.stated);
    return reply(orderPlacedText(placed.data), ["Track my order", "Cancel my order"]);
  }
  if (gate.state.pending) return reply(billText(gate.state.pending));
  if (STALE_CONFIRMATION.includes(placed.error.code) && cart.item_count > 0) return showNewBill(gate, true);
  return reply(`I did not place the order. ${reasonOnly(placed.error.message)}`);
}

/** A yes that does not belong to the bill as it is now never places anything. */
export async function showNewBill(gate: ToolGate, billChanged: boolean): Promise<Reply> {
  const preview = await gate.call("preview_order");
  if (!preview.ok || !gate.state.pending) {
    return reply(`Nothing was ordered. ${preview.ok ? "" : reasonOnly(preview.error.message)}`.trim());
  }
  const lead = billChanged
    ? "Not ordered yet, because the bill has changed. Here is the current one."
    : "Nothing was waiting for a yes, so here is your bill again.";
  return reply(`${lead}\n\n${billText(gate.state.pending)}`);
}

/** Yes to something Genie asked. */
export async function acceptQuestion(gate: ToolGate, question: OpenQuestion): Promise<Reply> {
  switch (question.kind) {
    case "cancel_order":
      return cancelOrder(gate, question.order_id);
    case "drop_rules": {
      const { stated } = gate.state;
      const allergens = stated.allergens.filter((allergen) => !question.allergens.includes(allergen));
      gate.state.stated = { ...stated, diet: question.diet ? null : stated.diet, allergens };
      // The server keeps the rule with the cart, so the cart has to go too.
      const cleared = await gate.call("clear_cart");
      if (!cleared.ok) return reply(reasonOnly(cleared.error.message));
      const { applied_rules: rules } = cleared.data;
      const inProfile = (question.diet && rules.diet !== "nonveg") || question.allergens.some((a) => rules.allergens.includes(a));
      const but = inProfile ? " Your profile has it too, so I still follow it until you change it there." : "";
      return reply(`Okay, I dropped that rule for this chat.${but} What would you like?`);
    }
    case "add_dish":
      return addOffered(gate, question);
  }
}

async function addOffered(gate: ToolGate, question: Extract<OpenQuestion, { kind: "add_dish" }>): Promise<Reply> {
  const menu = await gate.call("get_menu", { restaurant_id: question.restaurant_id });
  const dish = menu.ok ? menu.data.dishes.find((d) => d.dish_id === question.dish_id) : undefined;
  if (!menu.ok || !dish) return reply("That dish is not on the menu any more. What else would you like?");
  const { stated } = gate.state;
  // The user has just accepted this price and this time, even above the limits stated before.
  gate.state.stated = {
    ...stated,
    maxTotal: stated.maxTotal && Math.max(stated.maxTotal, dish.price * question.quantity),
    maxEta: stated.maxEta && Math.max(stated.maxEta, dish.eta_minutes),
  };
  return addChoice(gate, { dish, restaurant: menu.data.restaurant }, question.quantity);
}

const KEPT: Record<OpenQuestion["kind"], string> = {
  cancel_order: "Okay, I did not cancel anything.",
  drop_rules: "Okay, I keep that rule.",
  add_dish: "Okay, I left it out. What would you like instead?",
};

export function decline({ state }: ToolGate, question: OpenQuestion | null, cart: CartView): Reply {
  state.pending = null;
  return question ? reply(KEPT[question.kind]) : nothingOrdered(cart);
}
