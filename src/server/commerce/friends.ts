/** The part of a cart that friends filled in through a group link. */
import { and, asc, eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { dishes, groupFriends, groupItems, groups } from "../db/schema";
import type { FoodRules } from "../domain/guards";
import type { DishRow } from "./views";

export type Line = { dish: DishRow; quantity: number };

/** `rules` are the friend's own. Each dish is checked against the person who will eat it. */
export type Friend = { id: string; name: string; rules: FoodRules; lines: Line[] };
export type OpenGroup = { code: string; friends: Friend[] };

export async function loadFriends(db: Db, code: string): Promise<Friend[]> {
  const rows = await db
    .select({ friend: groupFriends, quantity: groupItems.quantity, dish: dishes })
    .from(groupFriends)
    .leftJoin(groupItems, eq(groupItems.friendId, groupFriends.id))
    .leftJoin(dishes, eq(dishes.id, groupItems.dishId))
    .where(eq(groupFriends.groupCode, code))
    .orderBy(asc(groupFriends.joinedAt), asc(groupFriends.id), asc(groupItems.addedAt), asc(groupItems.dishId));
  const friends = new Map<string, Friend>();
  for (const { friend, quantity, dish } of rows) {
    const { id, name, diet, allergens } = friend;
    const known = friends.get(id) ?? { id, name, rules: { diet, allergens }, lines: [] };
    if (dish && quantity !== null) known.lines.push({ dish, quantity });
    friends.set(id, known);
  }
  return [...friends.values()];
}

export async function loadOpenGroup(db: Db, hostId: string): Promise<OpenGroup | null> {
  const [group] = await db
    .select({ code: groups.code })
    .from(groups)
    .where(and(eq(groups.hostId, hostId), eq(groups.status, "open")));
  return group ? { code: group.code, friends: await loadFriends(db, group.code) } : null;
}

/** With an order the friends can follow it. Without one the host has stopped sharing, and their dishes are gone. */
export async function endGroup(tx: Db, hostId: string, orderId: string | null): Promise<void> {
  await tx
    .update(groups)
    .set({ status: orderId ? "ordered" : "closed", orderId })
    .where(and(eq(groups.hostId, hostId), eq(groups.status, "open")));
}
