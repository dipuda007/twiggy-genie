/** One short line per tool call for the visible trace. */
import type { CartView, MenuOutput, OrderView, PreviewOutput, ProfileOutput, SearchOutput, ShareOutput } from "../mcp/schemas";

/** What each tool returns when it succeeds. */
export type ToolOutputs = {
  search_restaurants: SearchOutput;
  get_menu: MenuOutput;
  add_to_cart: CartView;
  update_cart_item: CartView;
  clear_cart: CartView;
  view_cart: CartView;
  share_cart: ShareOutput;
  preview_order: PreviewOutput;
  place_order: OrderView;
  track_order: OrderView;
  cancel_order: OrderView;
  get_profile: ProfileOutput;
};
export type ToolName = keyof ToolOutputs;

export function rupees(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

/** Error messages start with what did not happen. In a reply, the sentence before already says that. */
export function reasonOnly(message: string): string {
  return message.replace(/^Not (?:added|placed)(?: yet)?\. /, "");
}

/** Two errors tell a model what to do next. The trace says it for the person who reads it. */
const ERROR_SUMMARIES: Record<string, string> = {
  SECOND_CONFIRMATION_REQUIRED: "Not placed yet: this total needs a second yes",
  DIFFERENT_RESTAURANT: "Not added: the cart has dishes from another restaurant",
};

export function summariseError(error: { code: string; message: string }): string {
  return ERROR_SUMMARIES[error.code] ?? reasonOnly(error.message);
}

function cartSummary(cart: CartView): string {
  if (!cart.restaurant) return "The cart is empty";
  const own = cart.items.map((i) => `${i.quantity} x ${i.name}`);
  const friends = (cart.group?.friends ?? []).filter((f) => f.items.length > 0).map((f) => `${f.name}'s dishes`);
  return `Cart: ${[...own, ...friends].join(", ")} from ${cart.restaurant.name}, ${rupees(cart.total)}`;
}

function searchSummary(result: SearchOutput): string {
  const top = result.restaurants[0];
  const dish = top?.matching_dishes[0];
  if (top && dish) {
    const places = `${result.total_restaurants} restaurant${result.total_restaurants === 1 ? "" : "s"}`;
    return `${places} matched. Top: ${dish.name} at ${top.name}, ${rupees(dish.price)}`;
  }
  const blocked = result.blocked_matches[0];
  return blocked ? `Nothing you can have. ${blocked.reason}` : "Nothing matched";
}

const SUMMARIES: { [T in ToolName]: (output: ToolOutputs[T]) => string } = {
  search_restaurants: searchSummary,
  get_menu: (menu) =>
    `${menu.restaurant.name}: ${menu.dishes.filter((d) => d.orderable).length} dishes you can order`,
  add_to_cart: cartSummary,
  update_cart_item: cartSummary,
  clear_cart: cartSummary,
  view_cart: cartSummary,
  share_cart: () => "Link for friends is ready",
  preview_order: (preview) => `Preview ready: ${rupees(preview.total)}, about ${preview.eta_minutes} min. Waiting for a yes`,
  place_order: (order) => `Order placed with ${order.restaurant.name}, ${rupees(order.total)}`,
  track_order: (order) => `Order is ${order.status.toLowerCase().replaceAll("_", " ")}`,
  cancel_order: () => "Order cancelled",
  get_profile: (profile) => `Profile read: ${profile.diet}, ${profile.usual_dishes.length} usual dishes`,
};

export function summarise<T extends ToolName>(tool: T, output: ToolOutputs[T]): string {
  return SUMMARIES[tool](output);
}
