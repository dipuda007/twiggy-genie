/** What code adds to a tool call, and which calls it refuses, so a model cannot forget or break a limit. */
import { addToCartInput, type CartView, type DishView, previewInput, searchInput } from "../mcp/schemas";
import { isCalled } from "./cart-lines";
import { type Stated, tighten } from "./state";
import { type ToolName, rupees } from "./summaries";

export type Args = Record<string, unknown>;
export type ToolError = { code: string; message: string; details?: Record<string, unknown> };

/** Drops nulls and empty lists, which models like to send and the server does not accept. */
function withoutEmpty(args: Args): Args {
  return Object.fromEntries(
    Object.entries(args).filter(([, value]) => value !== null && value !== "" && !(Array.isArray(value) && value.length === 0)),
  );
}

/**
 * Adds the stated limits to a call. The stricter value wins, so a model can only tighten them.
 * Arguments that do not fit the schema go on unchanged: the server refuses them and says why.
 */
export function withStatedLimits(tool: ToolName, rawArgs: Args, stated: Stated): Args {
  const args = withoutEmpty(rawArgs);
  if (tool === "search_restaurants") {
    const { data: given } = searchInput.safeParse(args);
    if (!given) return args;
    const asked = { maxTotal: given.max_price ?? null, maxEta: given.max_eta_minutes ?? null };
    const limits = tighten(stated, { diet: given.diet ?? null, allergens: given.exclude_allergens ?? [], ...asked });
    return withoutEmpty({
      ...args,
      diet: limits.diet,
      exclude_allergens: limits.allergens,
      max_price: limits.maxTotal,
      max_eta_minutes: limits.maxEta,
    });
  }
  if (tool === "add_to_cart" || tool === "preview_order") {
    const { data: given } = (tool === "add_to_cart" ? addToCartInput : previewInput).safeParse(args);
    if (!given) return args;
    const asked = { maxTotal: given.max_total ?? null, maxEta: null };
    const limits = tighten(stated, { diet: given.diet ?? null, allergens: given.exclude_allergens ?? [], ...asked });
    return withoutEmpty({ ...args, diet: limits.diet, exclude_allergens: limits.allergens, max_total: limits.maxTotal });
  }
  return args;
}

type Turn = {
  stated: Stated;
  cart: CartView | null;
  /** Dishes looked up in this turn. */
  seen: Map<string, DishView>;
  /** Dishes added in this turn, and dishes whose amount was set in it. */
  added: Set<string>;
  updated: Set<string>;
  /** What the user wants to swap for something else. */
  unwanted: string[];
};

/** The server checks diet and allergens. Repeated changes, price and time are checked here. */
export function refuseChange(tool: ToolName, args: Args, { stated, cart, seen, added, updated, unwanted }: Turn): ToolError | null {
  const id = String(args.dish_id);
  if (tool === "update_cart_item" && updated.has(id)) {
    return { code: "ALREADY_CHANGED", message: "Not changed again. The amount of this dish was just set." };
  }
  if (tool !== "add_to_cart") return null;
  if (added.has(id)) {
    return { code: "ALREADY_ADDED", message: "Not added again. This dish was just added. Use update_cart_item to change how many." };
  }
  const dish = seen.get(id);
  const again = dish && unwanted.find((phrase) => isCalled(dish.name, phrase));
  if (again) return { code: "SAME_DISH", message: `Not added. The user wants something other than ${again}. Pick another dish.` };
  const { maxTotal, maxEta } = stated;
  if (maxTotal === null && maxEta === null) return null;
  if (!dish) return { code: "LOOK_UP_FIRST", message: "Not added. Find this dish with search_restaurants or get_menu first." };
  if (maxEta !== null && dish.eta_minutes > maxEta) {
    return { code: "TOO_SLOW", message: `Not added. ${dish.name} takes ${dish.eta_minutes} minutes and the limit is ${maxEta}.` };
  }
  const friendsPart = cart?.group?.friends.reduce((sum, friend) => sum + friend.subtotal, 0) ?? 0;
  const total = (args.replace_cart ? friendsPart : (cart?.total ?? 0)) + dish.price * Number(args.quantity ?? 1);
  if (maxTotal === null || total <= maxTotal) return null;
  return {
    code: "OVER_STATED_LIMIT",
    message: `Not added. The total would be ${rupees(total)} and the limit is ${rupees(maxTotal)}.`,
  };
}
