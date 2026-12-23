/**
 * Messages that code answers, whatever engine is on: the bill, facts from the menu, orders that
 * were placed, and rules the user takes back.
 */
import type { CartView } from "../../mcp/schemas";
import type { ToolGate } from "../gate";
import { describeAllergens } from "../notes";
import type { Parsed } from "../reader/understand";
import { STARTERS, type Reply, reply } from "../replies";
import { type Stated, forgetOrderLimits } from "../state";
import { reasonOnly, rupees } from "../summaries";
import { answerAboutDish } from "./dish-facts";
import { askToCancel, cancelLatestOrder, keepOrder, trackOrder } from "./orders";

export async function answerByCode(gate: ToolGate, cart: CartView, parsed: Parsed): Promise<Reply> {
  if (parsed.intent === "ask_dish" && parsed.question) return answerAboutDish(gate, cart, parsed.question);
  switch (parsed.intent) {
    case "clear_cart":
      return startOver(gate);
    case "share_cart":
      return shareCart(gate);
    case "track_order":
      return trackOrder(gate);
    case "cancel_order":
      return cancelLatestOrder(gate, cart);
    case "ask_cancelling":
      return askToCancel(gate);
    case "keep_order":
      return keepOrder(gate);
    case "change_address":
      return explainAddress(gate);
    case "drop_rules":
      return askToDropRules(gate, parsed);
    default:
      return showCart(gate, cart, parsed);
  }
}

/** The bill itself is added at the end of the turn. This only says what is worth knowing about it. */
function showCart({ state }: ToolGate, cart: CartView, { request, stated }: Parsed): Reply {
  if (cart.item_count === 0) return reply("Your cart is empty. What would you like to eat?", STARTERS);
  const broken = brokenLimits(cart, state.stated);
  if (broken) return reply(broken);
  if (request.items.length > 0) return reply('That is already in your cart. Say "one more" to add another.');
  return reply(stated.maxTotal !== null || stated.maxEta !== null ? "Your cart fits that." : "Here is your cart.");
}

function brokenLimits({ total, eta_minutes: eta }: CartView, { maxTotal, maxEta }: Stated): string {
  const facts: string[] = [];
  if (maxTotal !== null && total > maxTotal) facts.push(`Your cart is ${rupees(total)}, above your limit of ${rupees(maxTotal)}. Say "something cheaper" to swap it.`);
  if (maxEta !== null && eta !== null && eta > maxEta) facts.push(`It takes about ${eta} minutes, longer than your ${maxEta}. Name another dish if that is too slow.`);
  return facts.join(" ");
}

/** The link is made by code, because a model could write a wrong one. */
async function shareCart(gate: ToolGate): Promise<Reply> {
  const shared = await gate.call("share_cart");
  if (shared.ok) {
    return reply(
      `Send this link to your friends: ${shared.data.link}\n` +
        "They add their own dishes, and I check each one against that friend's diet and allergies. When everyone is done, say \"check out\".",
      ["Check out"],
    );
  }
  if (shared.error.code !== "CART_EMPTY") return reply(reasonOnly(shared.error.message));
  return reply("Yes, friends can add their own dishes through a link. It shows the menu of one restaurant, so pick your own dish first. What would you like?", STARTERS);
}

async function startOver(gate: ToolGate): Promise<Reply> {
  const cleared = await gate.call("clear_cart");
  if (!cleared.ok) return reply(reasonOnly(cleared.error.message));
  gate.state.stated = forgetOrderLimits(gate.state.stated);
  return reply("Your cart is empty and the price and time limits are gone. What would you like?", STARTERS);
}

async function explainAddress(gate: ToolGate): Promise<Reply> {
  const profile = await gate.call("get_profile");
  const now = profile.ok ? ` It is ${profile.data.delivery_address} now.` : "";
  return reply(`I deliver to the address in your profile.${now} You can change it on the profile page.`);
}

/** Forgetting an allergy by mistake is dangerous, so taking back a rule needs a yes. */
function askToDropRules({ state, cart }: ToolGate, { denied }: Parsed): Reply {
  const { diet, allergens } = state.stated;
  const dropped = denied.allergens.filter((allergen) => allergens.includes(allergen));
  const rules = [...(denied.diet && diet ? [`only ${diet} food`] : []), ...(dropped.length > 0 ? [`no ${describeAllergens(dropped, "and")}`] : [])];
  state.pending = null;
  state.question = { kind: "drop_rules", diet: denied.diet, allergens: dropped };
  const price = cart?.restaurant ? " and empty the cart" : "";
  return reply(`I noted "${rules.join(" and ")}" for this chat. Should I drop that${price}?`, ["Yes", "No"]);
}
