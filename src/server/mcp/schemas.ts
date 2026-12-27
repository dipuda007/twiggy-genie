/**
 * Typed inputs and outputs of every MCP tool. The REST API and the web app use the same
 * output types, so there is one definition of what a cart or an order looks like.
 */
import { z } from "zod";
import { DIETS, MAX_QTY_PER_DISH } from "../domain/guards";

const diet = z.enum(DIETS);
const restaurantId = z.string().regex(/^R\d{3}$/, "Expected an id like R001").describe("Restaurant id, for example R001");
const dishId = z.string().regex(/^D\d{4}$/, "Expected an id like D0001").describe("Dish id, for example D0001");

const statedRules = {
  diet: diet
    .optional()
    .describe("A diet the user stated in chat. It is applied on top of the saved profile and can only make it stricter."),
  exclude_allergens: z
    .array(z.string().max(40))
    .max(20)
    .optional()
    .describe("Allergens the user stated in chat, for example ['peanut']. Added to the ones in the saved profile."),
};

const maxTotal = z.number().positive().optional().describe("Spending limit the user stated for this order, in rupees");

/* ---------- inputs ---------- */

export const searchInput = z.object({
  query: z.string().max(120).optional().describe("Dish, cuisine or restaurant name, for example 'paneer biryani'. Put price, spice, time and diet in the other arguments"),
  cuisine: z
    .string()
    .max(40)
    .optional()
    .describe("One of: South Indian, North Indian, Chinese, Street Food, Healthy, Seafood, Biryani, Desserts"),
  veg_only: z.boolean().optional().describe("Only vegetarian dishes, for this search only"),
  ...statedRules,
  max_price: z.number().positive().optional().describe("Highest price of one dish, in rupees"),
  min_rating: z.number().min(0).max(5).optional().describe("Lowest restaurant rating"),
  max_eta_minutes: z.number().positive().optional().describe("Latest delivery time: prep time plus travel time"),
  min_spice: z.number().int().min(0).max(5).optional().describe("Lowest spice level, 0 to 5. Use 4 for 'spicy'"),
  max_spice: z.number().int().min(0).max(5).optional().describe("Highest spice level, 0 to 5. Use 2 for 'mild'"),
  sort_by: z.enum(["best_match", "price", "rating", "eta"]).optional().describe("Default: best_match"),
  include_closed: z.boolean().optional().describe("Also list closed restaurants. They cannot take orders"),
  limit: z.number().int().min(1).max(20).optional().describe("Restaurants to return. Default 5"),
});

export const menuInput = z.object({
  restaurant_id: restaurantId,
  only_orderable: z.boolean().optional().describe("Hide dishes that break the user's diet or allergens"),
});

export const addToCartInput = z.object({
  dish_id: dishId,
  quantity: z.number().int().min(1).max(MAX_QTY_PER_DISH).default(1).describe("How many to add. Default 1"),
  replace_cart: z
    .boolean()
    .optional()
    .describe("A cart holds one restaurant. Set true to empty it first when switching restaurants"),
  ...statedRules,
  max_total: maxTotal,
});

export const updateCartItemInput = z.object({
  dish_id: dishId,
  quantity: z.number().int().min(0).max(MAX_QTY_PER_DISH).describe("New quantity. 0 removes the dish"),
});

export const emptyInput = z.object({});

/** Limits the user mentioned after filling the cart. They are checked against every dish in it. */
export const previewInput = z.object({ ...statedRules, max_total: maxTotal });

export const placeOrderInput = z.object({
  confirmation_id: z.string().min(1).max(100).describe("The id returned by preview_order, after the user said yes"),
});

export const trackOrderInput = z.object({
  order_id: z.string().max(100).optional().describe("Leave out for the most recent order"),
});

export const cancelOrderInput = z.object({ order_id: z.string().min(1).max(100) });

/* ---------- outputs ---------- */

const dishView = z.object({
  dish_id: z.string(),
  name: z.string(),
  price: z.number(),
  veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(),
  spice_level: z.number(),
  allergens: z.array(z.string()),
  rating: z.number(),
  prep_minutes: z.number(),
  eta_minutes: z.number(),
  orderable: z.boolean().describe("False when this user must not or cannot order the dish"),
  blocked_reasons: z.array(z.string()),
});

const restaurantView = z.object({
  restaurant_id: z.string(),
  name: z.string(),
  cuisine: z.string(),
  city: z.string(),
  description: z.string(),
  description_filtered: z.boolean().describe("True when untrusted text was removed from the description"),
  rating: z.number(),
  price_band: z.number(),
  is_open: z.boolean(),
  open_hours: z.string(),
  distance_km: z.number(),
  travel_minutes: z.number(),
});

const rulesView = z.object({ diet, allergens: z.array(z.string()) });

const orderLine = z.object({
  dish_id: z.string(),
  name: z.string(),
  quantity: z.number(),
  unit_price: z.number(),
  line_total: z.number(),
});
const cartLine = orderLine.extend({ spice_level: z.number(), veg_type: z.enum(["veg", "egg", "nonveg"]) });

export const searchOutput = z.object({
  applied_rules: rulesView,
  restaurants: z.array(restaurantView.extend({ matching_dishes: z.array(dishView) })),
  total_restaurants: z.number(),
  blocked_matches: z
    .array(z.object({ dish_id: z.string(), name: z.string(), reason: z.string() }))
    .describe("Dishes that matched the words but break the user's diet or allergens"),
  alternatives: z
    .array(dishView.extend({ restaurant_id: z.string(), restaurant_name: z.string() }))
    .describe("When every match is blocked, or the city has no such restaurant: the closest dishes that this user can order"),
  name_suggestions: z.array(z.string()).describe("Similar restaurant names when the requested one does not exist"),
  cuisines_here: z
    .array(z.string())
    .describe("Filled when nobody in the city has it, whatever the price: the cuisines that restaurants here do serve"),
  notes: z.array(z.string()),
});

export const menuOutput = z.object({
  applied_rules: rulesView,
  restaurant: restaurantView,
  dishes: z.array(dishView),
  notes: z.array(z.string()),
});

export const cartView = z.object({
  restaurant: z.object({ restaurant_id: z.string(), name: z.string(), is_open: z.boolean() }).nullable(),
  items: z.array(cartLine).describe("The user's own dishes"),
  group: z
    .object({
      path: z.string(),
      friends: z.array(
        z.object({
          friend_id: z.string(),
          name: z.string(),
          applied_rules: rulesView,
          items: z.array(cartLine),
          subtotal: z.number(),
        }),
      ),
    })
    .optional()
    .describe("Only in a group order. Friends choose their own dishes through the link, and only they can change them"),
  item_count: z.number(),
  total: z.number().describe("Rupees. Menu prices are all-inclusive, so there are no extra fees"),
  eta_minutes: z.number().nullable(),
  budget: z.number().nullable().describe("The limit in force: the lower of the profile budget and any stated limit"),
  applied_rules: rulesView,
  warnings: z.array(z.string()),
});

export const shareOutput = z.object({
  link: z.string().describe("Give this to the user, who sends it to friends"),
  cart: cartView,
});

const reason = z.enum(["ABOVE_2000", "OVER_BUDGET"]);

export const previewOutput = z.object({
  confirmation_id: z.string(),
  expires_at: z.string(),
  cart: cartView,
  total: z.number(),
  eta_minutes: z.number(),
  delivery_address: z.string(),
  requires_second_confirmation: z.boolean(),
  second_confirmation_reasons: z.array(reason),
  next_step: z.string(),
});

const status = z.enum(["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"]);

export const orderView = z.object({
  order_id: z.string(),
  status,
  restaurant: z.object({ restaurant_id: z.string(), name: z.string() }),
  items: z.array(orderLine).describe("The user's own dishes"),
  friends: z
    .array(z.object({ name: z.string(), items: z.array(orderLine), subtotal: z.number() }))
    .optional()
    .describe("Only in a group order: what each friend chose"),
  total: z.number(),
  delivery_address: z.string(),
  placed_at: z.string(),
  eta_minutes: z.number(),
  timeline: z.array(z.object({ status, at: z.string() })),
  can_cancel: z.boolean(),
  note: z.string(),
});

export const profileOutput = z.object({
  name: z.string(),
  diet,
  allergens: z.array(z.string()),
  budget: z.number().nullable(),
  city: z.string(),
  delivery_address: z.string(),
  usual_dishes: z
    .array(
      z.object({
        dish_id: z.string(),
        name: z.string(),
        restaurant_id: z.string(),
        restaurant_name: z.string(),
        times_ordered: z.number(),
      }),
    )
    .describe("Most ordered dishes, for requests like 'my usual'"),
});

/**
 * Errors come back as a normal tool result with `isError: true` and this JSON as text.
 * SECOND_CONFIRMATION_REQUIRED carries a new `confirmation_id` in `details`.
 */
const ERROR_CODES = [
  "ALLERGEN_BLOCKED",
  "DIET_BLOCKED",
  "RESTAURANT_CLOSED",
  "OUT_OF_DELIVERY_AREA",
  "DIFFERENT_RESTAURANT",
  "NOT_FOUND",
  "CART_EMPTY",
  "QUANTITY_LIMIT",
  "CONFIRMATION_INVALID",
  "CONFIRMATION_EXPIRED",
  "CONFIRMATION_USED",
  "CART_CHANGED",
  "SECOND_CONFIRMATION_REQUIRED",
  "CANNOT_CANCEL",
  "INVALID_INPUT",
  "UNAUTHORIZED",
  "NOT_PERMITTED",
  "CONFLICT",
  "RATE_LIMITED",
  "INTERNAL",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export type SearchInput = z.infer<typeof searchInput>;
export type MenuInput = z.infer<typeof menuInput>;
export type AddToCartInput = z.infer<typeof addToCartInput>;
export type PreviewInput = z.infer<typeof previewInput>;
export type UpdateCartItemInput = z.infer<typeof updateCartItemInput>;
export type DishView = z.infer<typeof dishView>;
export type RestaurantView = z.infer<typeof restaurantView>;
export type SearchOutput = z.infer<typeof searchOutput>;
export type MenuOutput = z.infer<typeof menuOutput>;
export type CartView = z.infer<typeof cartView>;
export type ShareOutput = z.infer<typeof shareOutput>;
export type PreviewOutput = z.infer<typeof previewOutput>;
export type OrderView = z.infer<typeof orderView>;
export type ProfileOutput = z.infer<typeof profileOutput>;
