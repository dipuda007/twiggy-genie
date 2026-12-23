import { and, asc, eq, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { cartItems, carts, dishes, restaurants } from "../db/schema";
import { etaMinutes } from "../domain/eta";
import {
  checkDish,
  combineRules,
  type FoodRules,
  HIGH_VALUE_LIMIT,
  MAX_QTY_PER_DISH,
  type Violation,
} from "../domain/guards";
import { DomainError } from "../errors";
import type { AddToCartInput, CartView, PreviewInput, UpdateCartItemInput } from "../mcp/schemas";
import { type Line, type OpenGroup, endGroup, loadOpenGroup } from "./friends";
import { getProfile, type ProfileRow } from "./profile";
import { allergenNotes, type RestaurantRow, rupees } from "./views";

export interface LoadedCart {
  profile: ProfileRow;
  row: typeof carts.$inferSelect;
  /** Null while nobody has a dish in the cart. */
  restaurant: RestaurantRow | null;
  /** The user's own dishes. Those of friends are in `group`. */
  lines: Line[];
  group: OpenGroup | null;
  rules: FoodRules;
  /** The lower of the profile budget and the limit stated in chat. */
  budget: number | null;
  total: number;
}

/**
 * Locks the user's cart row for the rest of the transaction. Every write path starts here,
 * so two requests for one user run one after the other and always lock in the same order.
 */
export async function lockCart(tx: Db, userId: string): Promise<void> {
  await tx.insert(carts).values({ userId }).onConflictDoNothing();
  await tx.select({ userId: carts.userId }).from(carts).where(eq(carts.userId, userId)).for("update");
}

/** Everything the kitchen has to cook and the user has to pay. */
export function allLines({ lines, group }: Pick<LoadedCart, "lines" | "group">): Line[] {
  return [...lines, ...(group?.friends.flatMap((friend) => friend.lines) ?? [])];
}

export async function loadCart(db: Db, userId: string): Promise<LoadedCart> {
  const profile = await getProfile(db, userId);
  const [saved] = await db.select().from(carts).where(eq(carts.userId, userId));
  const row: LoadedCart["row"] = saved ?? {
    userId,
    restaurantId: null,
    extraDiet: null,
    extraAllergens: [],
    extraMaxTotal: null,
  };
  const lines = await db
    .select({ dish: dishes, quantity: cartItems.quantity })
    .from(cartItems)
    .innerJoin(dishes, eq(dishes.id, cartItems.dishId))
    .where(eq(cartItems.userId, userId))
    .orderBy(asc(cartItems.addedAt), asc(cartItems.dishId));
  const group = await loadOpenGroup(db, userId);
  const everything = allLines({ lines, group });
  const [restaurant] = row.restaurantId
    ? await db.select().from(restaurants).where(eq(restaurants.id, row.restaurantId))
    : [];
  const limits = [profile.budget, row.extraMaxTotal].filter((n) => n !== null);
  return {
    profile,
    row,
    restaurant: everything.length > 0 ? (restaurant ?? null) : null,
    lines,
    group,
    rules: combineRules(profile, { diet: row.extraDiet, allergens: row.extraAllergens }),
    budget: limits.length > 0 ? Math.min(...limits) : null,
    total: totalOf(everything),
  };
}

export function totalOf(lines: Line[]): number {
  return lines.reduce((sum, l) => sum + l.dish.price * l.quantity, 0);
}

export function violationError(v: Violation, message: string, details: Record<string, unknown>): DomainError {
  return new DomainError(v.code === "ALLERGEN" ? "ALLERGEN_BLOCKED" : "DIET_BLOCKED", message, details);
}

/** Everything that stops this cart from being ordered. Checked at preview and again at place_order. */
export function cartBlockers(cart: LoadedCart): DomainError[] {
  const { restaurant, profile } = cart;
  if (!restaurant) return [new DomainError("CART_EMPTY", "The cart is empty. Add a dish first.")];
  const blockers: DomainError[] = [];
  for (const { dish } of cart.lines) {
    for (const v of checkDish(dish, cart.rules)) {
      blockers.push(violationError(v, v.message, { dish_id: dish.id }));
    }
  }
  for (const { name, rules, lines } of cart.group?.friends ?? []) {
    for (const { dish } of lines) {
      for (const v of checkDish(dish, rules)) {
        blockers.push(violationError(v, `For ${name}: ${v.message}`, { dish_id: dish.id, friend: name }));
      }
    }
  }
  if (!restaurant.isOpen) {
    blockers.push(new DomainError("RESTAURANT_CLOSED", `${restaurant.name} is closed and cannot take orders.`));
  }
  if (restaurant.city !== profile.city) {
    blockers.push(
      new DomainError(
        "OUT_OF_DELIVERY_AREA",
        `${restaurant.name} is in ${restaurant.city} and cannot deliver to your address in ${profile.city}.`,
      ),
    );
  }
  return blockers;
}

export function cartEta(cart: LoadedCart): number | null {
  if (!cart.restaurant || cart.restaurant.city !== cart.profile.city) return null;
  return etaMinutes(allLines(cart).map((l) => l.dish.prepMinutes), cart.restaurant, cart.profile);
}

function toCartLine({ dish, quantity }: Line): CartView["items"][number] {
  return {
    dish_id: dish.id,
    name: dish.name,
    quantity,
    unit_price: dish.price,
    line_total: dish.price * quantity,
    spice_level: dish.spiceLevel,
    veg_type: dish.vegType,
  };
}

function toGroupView({ code, friends }: OpenGroup): CartView["group"] {
  return {
    path: `/group/${code}`,
    friends: friends.map(({ id, name, rules, lines }) => ({
      friend_id: id,
      name,
      applied_rules: rules,
      items: lines.map(toCartLine),
      subtotal: totalOf(lines),
    })),
  };
}

export function toCartView(cart: LoadedCart): CartView {
  const warnings = cart.restaurant ? cartBlockers(cart).map((b) => b.message) : [];
  const friendNotes = (cart.group?.friends ?? []).flatMap(({ name, rules }) => allergenNotes(rules).map((note) => `For ${name}: ${note}`));
  if (cart.budget !== null && cart.total > cart.budget) {
    warnings.push(`${rupees(cart.total)} is over the ${rupees(cart.budget)} limit, so this order needs a second yes.`);
  }
  if (cart.total > HIGH_VALUE_LIMIT) {
    warnings.push(`${rupees(cart.total)} is above ${rupees(HIGH_VALUE_LIMIT)}, so this order needs a second yes.`);
  }
  return {
    restaurant: cart.restaurant && {
      restaurant_id: cart.restaurant.id,
      name: cart.restaurant.name,
      is_open: cart.restaurant.isOpen,
    },
    items: cart.lines.map(toCartLine),
    ...(cart.group && { group: toGroupView(cart.group) }),
    item_count: allLines(cart).reduce((sum, l) => sum + l.quantity, 0),
    total: cart.total,
    eta_minutes: cartEta(cart),
    budget: cart.budget,
    applied_rules: cart.rules,
    warnings: [...warnings, ...allergenNotes(cart.rules), ...friendNotes],
  };
}

export async function viewCart(db: Db, userId: string): Promise<CartView> {
  return toCartView(await loadCart(db, userId));
}

/**
 * Keeps limits the user stated in chat with the cart, apart from the profile, so a later
 * profile edit still takes effect. This commits on its own: if the dish or the preview is then
 * refused, the allergy that refused it is remembered, and an older confirmation id fails too.
 */
export async function saveStated(db: Db, userId: string, stated: PreviewInput): Promise<void> {
  if (!stated.diet && !stated.exclude_allergens?.length && stated.max_total === undefined) return;
  await db.transaction(async (tx) => {
    await lockCart(tx, userId);
    const { row } = await loadCart(tx, userId);
    const extra = combineRules(
      { diet: "nonveg", allergens: [] },
      { diet: row.extraDiet, allergens: row.extraAllergens },
      { diet: stated.diet, allergens: stated.exclude_allergens },
    );
    // A limit can only go down, or a second call could raise it to avoid the second yes.
    const limit = Math.min(row.extraMaxTotal ?? Infinity, Math.floor(stated.max_total ?? Infinity));
    await tx
      .update(carts)
      .set({
        extraDiet: extra.diet,
        extraAllergens: extra.allergens,
        extraMaxTotal: Number.isFinite(limit) ? limit : null,
      })
      .where(eq(carts.userId, userId));
  });
}

export async function addToCart(db: Db, userId: string, input: AddToCartInput): Promise<CartView> {
  await saveStated(db, userId, input);
  return db.transaction(async (tx) => {
    await lockCart(tx, userId);
    const cart = await loadCart(tx, userId);
    const [found] = await tx
      .select({ dish: dishes, restaurant: restaurants })
      .from(dishes)
      .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
      .where(eq(dishes.id, input.dish_id));
    if (!found) throw new DomainError("NOT_FOUND", `There is no dish ${input.dish_id}.`);
    const { dish, restaurant } = found;

    const violations = checkDish(dish, cart.rules);
    const worst = violations.find((v) => v.code === "ALLERGEN") ?? violations[0];
    if (worst) {
      const fromProfile = checkDish(dish, combineRules(cart.profile)).length > 0;
      throw violationError(worst, `Not added. ${worst.message}`, {
        dish_id: dish.id,
        reasons: violations.map((v) => v.message),
        ...(!fromProfile && { hint: "This rule was stated for the current cart. If the user takes it back, clear_cart removes it." }),
      });
    }
    if (!restaurant.isOpen) {
      throw new DomainError("RESTAURANT_CLOSED", `Not added. ${restaurant.name} is closed and cannot take orders.`);
    }

    const switching = cart.restaurant !== null && cart.restaurant.id !== restaurant.id;
    if (switching && cart.group?.friends.some((friend) => friend.lines.length > 0)) {
      // Not even replace_cart may throw away what friends chose. Clearing the cart says so plainly.
      throw new DomainError(
        "DIFFERENT_RESTAURANT",
        `Not added. Your friends chose dishes from ${cart.restaurant?.name} for this group order. Order those first, or clear the cart to end the group order.`,
      );
    }
    if (switching && !input.replace_cart) {
      throw new DomainError(
        "DIFFERENT_RESTAURANT",
        `Not added. The cart has dishes from ${cart.restaurant?.name}. Ask the user, then retry with replace_cart: true.`,
      );
    }
    if (input.replace_cart) await tx.delete(cartItems).where(eq(cartItems.userId, userId));

    const already = input.replace_cart ? 0 : (cart.lines.find((l) => l.dish.id === dish.id)?.quantity ?? 0);
    if (already + input.quantity > MAX_QTY_PER_DISH) {
      throw new DomainError("QUANTITY_LIMIT", `Not added. The limit is ${MAX_QTY_PER_DISH} of one dish per order.`);
    }

    await tx
      .insert(cartItems)
      .values({ userId, dishId: dish.id, quantity: input.quantity })
      .onConflictDoUpdate({
        target: [cartItems.userId, cartItems.dishId],
        set: { quantity: sql`${cartItems.quantity} + ${input.quantity}` },
      });
    await tx.update(carts).set({ restaurantId: restaurant.id }).where(eq(carts.userId, userId));
    return toCartView(await loadCart(tx, userId));
  });
}

export async function updateCartItem(db: Db, userId: string, input: UpdateCartItemInput): Promise<CartView> {
  return db.transaction(async (tx) => {
    await lockCart(tx, userId);
    const line = and(eq(cartItems.userId, userId), eq(cartItems.dishId, input.dish_id));
    const changed =
      input.quantity === 0
        ? await tx.delete(cartItems).where(line).returning()
        : await tx.update(cartItems).set({ quantity: input.quantity }).where(line).returning();
    if (changed.length === 0) throw new DomainError("NOT_FOUND", `${input.dish_id} is not in the cart.`);
    return toCartView(await loadCart(tx, userId));
  });
}

/** Empties the cart, forgets the limits stated for it and ends a group order. The saved profile still applies. */
export async function resetCart(tx: Db, userId: string, orderId: string | null = null): Promise<void> {
  await endGroup(tx, userId, orderId);
  await tx.delete(cartItems).where(eq(cartItems.userId, userId));
  await tx
    .update(carts)
    .set({ restaurantId: null, extraDiet: null, extraAllergens: [], extraMaxTotal: null })
    .where(eq(carts.userId, userId));
}

export async function clearCart(db: Db, userId: string): Promise<CartView> {
  return db.transaction(async (tx) => {
    await lockCart(tx, userId);
    await resetCart(tx, userId);
    return toCartView(await loadCart(tx, userId));
  });
}
