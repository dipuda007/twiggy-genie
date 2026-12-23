/**
 * Group orders. The host shares a link, friends add their own dishes, and only the host can
 * order. A friend's dishes are checked against that friend's rules when they are added, and
 * again with everything else at preview and at place_order.
 */
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { hashSecret, newSecret } from "../auth/tokens";
import type { Db } from "../db/client";
import { cartItems, carts, dishes, groupFriends, groupItems, groups, orders, restaurants, users } from "../db/schema";
import { normalizeAllergens } from "../domain/allergens";
import { checkDish, DIETS } from "../domain/guards";
import type { OrderStatus } from "../domain/lifecycle";
import { looksInjected } from "../domain/sanitize";
import { DomainError } from "../errors";
import { newId } from "../ids";
import type { CartView, DishView, UpdateCartItemInput } from "../mcp/schemas";
import { loadCart, lockCart, toCartView, totalOf, violationError } from "./cart";
import { endGroup, type Friend, type Line, loadFriends } from "./friends";
import { getOrder } from "./orders";
import { allergenList, getProfile } from "./profile";
import { allergenNotes, toDishView } from "./views";

const MAX_FRIENDS = 15;

/**
 * The host's assistant reads this name on the bill, so it is untrusted text like a restaurant
 * description. Only a short run of letters fits, which leaves no room for an instruction.
 */
const friendName = z
  .string()
  .trim()
  .min(1, "Enter your name.")
  .max(24, "Keep the name under 25 characters.")
  .regex(/^[\p{L}\p{M}][\p{L}\p{M}.'-]*(?: [\p{L}\p{M}.'-]+){0,2}$/u, "Use only letters, and at most three words.")
  .refine((name) => !looksInjected(name), "Please use your real name.");

export const friendInput = z.object({ name: friendName, diet: z.enum(DIETS), allergens: allergenList.default([]) });

/* ---------- for the host ---------- */

/** Opens the link, or returns the one that is open already. */
export async function openGroup(db: Db, hostId: string): Promise<{ path: string; cart: CartView }> {
  return db.transaction(async (tx) => {
    await lockCart(tx, hostId);
    const { restaurant, group } = await loadCart(tx, hostId);
    if (!group) {
      if (!restaurant) {
        throw new DomainError("CART_EMPTY", "Add a dish first. Friends see the menu of the restaurant in your cart.");
      }
      await tx.insert(groups).values({ code: newId("grp"), hostId });
    }
    const cart = toCartView(await loadCart(tx, hostId));
    return { path: cart.group!.path, cart };
  });
}

/** Ends the group order without an order. The host's own dishes stay in the cart. */
export async function closeGroup(db: Db, hostId: string): Promise<CartView> {
  return db.transaction(async (tx) => {
    await lockCart(tx, hostId);
    await endGroup(tx, hostId, null);
    return toCartView(await loadCart(tx, hostId));
  });
}

export async function removeFriend(db: Db, hostId: string, friendId: string): Promise<CartView> {
  return db.transaction(async (tx) => {
    await lockCart(tx, hostId);
    const { group } = await loadCart(tx, hostId);
    if (!group?.friends.some((friend) => friend.id === friendId)) {
      throw new DomainError("NOT_FOUND", "This person is not in your group order.");
    }
    await tx.delete(groupFriends).where(eq(groupFriends.id, friendId));
    return toCartView(await loadCart(tx, hostId));
  });
}

/* ---------- for friends ---------- */

async function findGroup(db: Db, code: string) {
  const [row] = await db
    .select({ group: groups, host: users.name })
    .from(groups)
    .innerJoin(users, eq(users.id, groups.hostId))
    .where(eq(groups.code, code));
  if (!row) throw new DomainError("NOT_FOUND", "This group order does not exist. Ask your friend for a new link.");
  return row;
}

/** Friends write under the lock of the host's cart, so nothing changes while an order is being placed. */
async function lockOpenGroup(tx: Db, code: string) {
  const { group } = await findGroup(tx, code);
  await lockCart(tx, group.hostId);
  const { group: now, host } = await findGroup(tx, code);
  if (now.status !== "open") {
    throw new DomainError("CONFLICT", now.status === "ordered" ? `${host} has already placed the order.` : `${host} has ended this group order.`);
  }
  return now;
}

async function findFriend(db: Db, code: string, secret: string | null) {
  if (!secret) return null;
  const [row] = await db
    .select()
    .from(groupFriends)
    .where(and(eq(groupFriends.groupCode, code), eq(groupFriends.hash, hashSecret(secret))));
  return row ?? null;
}

/**
 * Joins the group, or changes the details of someone who is in it. Returns the secret of a new
 * friend, once. Dishes that do not fit a changed diet or allergy leave the cart.
 */
export async function saveFriend(db: Db, code: string, secret: string | null, input: z.output<typeof friendInput>): Promise<string | null> {
  const details = { name: input.name, diet: input.diet, allergens: normalizeAllergens(input.allergens) };
  return db.transaction(async (tx) => {
    await lockOpenGroup(tx, code);
    const me = await findFriend(tx, code, secret);
    const friends = await loadFriends(tx, code);
    if (friends.some((f) => f.id !== me?.id && f.name.toLowerCase() === details.name.toLowerCase())) {
      const reason = `There is already a ${details.name} in this order. Add a letter or your last name.`;
      throw new DomainError("INVALID_INPUT", reason, { field: "name", reason });
    }
    if (me) {
      await tx.update(groupFriends).set(details).where(eq(groupFriends.id, me.id));
      for (const { dish } of friends.find((f) => f.id === me.id)?.lines ?? []) {
        if (checkDish(dish, details).length > 0) await tx.delete(groupItems).where(lineOf(me.id, dish.id));
      }
      return null;
    }
    if (friends.length >= MAX_FRIENDS) throw new DomainError("CONFLICT", `This order is full. ${MAX_FRIENDS} friends can join one order.`);
    const fresh = newSecret();
    await tx.insert(groupFriends).values({ id: newId("frd"), groupCode: code, hash: hashSecret(fresh), ...details });
    return fresh;
  });
}

function lineOf(friendId: string, dishId: string) {
  return and(eq(groupItems.friendId, friendId), eq(groupItems.dishId, dishId));
}

/** Sets how many of a dish this friend wants. 0 removes it. */
export async function setFriendItem(db: Db, code: string, secret: string | null, input: UpdateCartItemInput): Promise<void> {
  const { dish_id: dishId, quantity } = input;
  await db.transaction(async (tx) => {
    const group = await lockOpenGroup(tx, code);
    const me = await findFriend(tx, code, secret);
    if (!me) throw new DomainError("UNAUTHORIZED", "Enter your name first.");
    if (quantity === 0) {
      await tx.delete(groupItems).where(lineOf(me.id, dishId));
      return;
    }
    const [found] = await tx
      .select({ dish: dishes, restaurant: restaurants })
      .from(dishes)
      .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
      .innerJoin(carts, and(eq(carts.restaurantId, restaurants.id), eq(carts.userId, group.hostId)))
      .where(eq(dishes.id, dishId));
    if (!found) throw new DomainError("NOT_FOUND", "This dish is not on the menu of this group order.");
    const violations = checkDish(found.dish, me);
    const worst = violations.find((v) => v.code === "ALLERGEN") ?? violations[0];
    if (worst) throw violationError(worst, `Not added. ${worst.message}`, { dish_id: dishId });
    if (!found.restaurant.isOpen) {
      throw new DomainError("RESTAURANT_CLOSED", `Not added. ${found.restaurant.name} is closed and cannot take orders.`);
    }
    await tx
      .insert(groupItems)
      .values({ friendId: me.id, dishId, quantity })
      .onConflictDoUpdate({ target: [groupItems.friendId, groupItems.dishId], set: { quantity } });
  });
}

type Picked = { dish_id: string; name: string; quantity: number; line_total: number };
/** What a friend needs to choose. Times are left out, because they would tell how far away the host lives. */
type FriendDish = Omit<DishView, "eta_minutes" | "prep_minutes">;

/** The page behind the link. It never contains the host's address, email, budget or allergies. */
export type GroupView = {
  host: string;
  status: "open" | "ordered" | "closed";
  /** Null once the host has cleared the cart. */
  restaurant: { name: string; cuisine: string; is_open: boolean } | null;
  /** Null until this visitor has joined. */
  me: (Friend["rules"] & { name: string; notes: string[]; items: Picked[]; total: number }) | null;
  others: Array<{ name: string; items: Array<Pick<Picked, "name" | "quantity">> }>;
  menu: FriendDish[];
  order: { status: OrderStatus; eta_minutes: number; placed_at: string } | null;
};

const picked = ({ dish, quantity }: Line): Picked => ({ dish_id: dish.id, name: dish.name, quantity, line_total: dish.price * quantity });

export async function viewGroup(db: Db, code: string, secret: string | null): Promise<GroupView> {
  const { group, host } = await findGroup(db, code);
  const [me, friends, place, hostLines] = await Promise.all([
    findFriend(db, code, secret),
    loadFriends(db, code),
    findPlace(db, group),
    db
      .select({ name: dishes.name, quantity: cartItems.quantity })
      .from(cartItems)
      .innerJoin(dishes, eq(dishes.id, cartItems.dishId))
      .where(eq(cartItems.userId, group.hostId)),
  ]);
  const open = group.status === "open";
  const mine = friends.find((f) => f.id === me?.id);
  const order = group.orderId ? await getOrder(db, group.hostId, group.orderId) : null;
  return {
    host,
    status: group.status,
    restaurant: place && { name: place.name, cuisine: place.cuisine, is_open: place.isOpen },
    me: mine
      ? { name: mine.name, ...mine.rules, notes: allergenNotes(mine.rules), items: mine.lines.map(picked), total: totalOf(mine.lines) }
      : null,
    others: [
      ...(open ? [{ name: host, items: hostLines }] : []),
      ...friends.filter((f) => f.id !== me?.id).map((f) => ({ name: f.name, items: f.lines.map(({ dish, quantity }) => ({ name: dish.name, quantity })) })),
    ],
    menu: open && me && place ? await menuFor(db, group.hostId, place, me) : [],
    order: order && { status: order.status, eta_minutes: order.eta_minutes, placed_at: order.placed_at },
  };
}

/** While the group is open this is the restaurant of the host's cart, and later the one of the order. */
async function findPlace(db: Db, { hostId, orderId }: typeof groups.$inferSelect) {
  const [row] = orderId
    ? await db.select({ place: restaurants }).from(orders).innerJoin(restaurants, eq(restaurants.id, orders.restaurantId)).where(eq(orders.id, orderId))
    : await db.select({ place: restaurants }).from(carts).innerJoin(restaurants, eq(restaurants.id, carts.restaurantId)).where(eq(carts.userId, hostId));
  return row?.place ?? null;
}

async function menuFor(db: Db, hostId: string, place: typeof restaurants.$inferSelect, rules: Friend["rules"]): Promise<FriendDish[]> {
  const [profile, rows] = await Promise.all([
    getProfile(db, hostId),
    db.select().from(dishes).where(eq(dishes.restaurantId, place.id)).orderBy(asc(dishes.id)),
  ]);
  return rows.map((dish) => {
    const { eta_minutes: _eta, prep_minutes: _prep, ...view } = toDishView(dish, place, profile, rules);
    return view;
  });
}
