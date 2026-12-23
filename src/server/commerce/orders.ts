import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { Db } from "../db/client";
import { orderEvents, orderItems, orders, restaurants } from "../db/schema";
import { CANCELLABLE, dueTransitions, isFinal, type OrderStatus } from "../domain/lifecycle";
import { DomainError } from "../errors";
import type { OrderView } from "../mcp/schemas";

type OrderRow = typeof orders.$inferSelect;

const NOTES: Record<OrderStatus, string> = {
  PLACED: "Waiting for the restaurant to accept.",
  ACCEPTED: "The restaurant accepted the order. It can still be cancelled.",
  PREPARING: "The kitchen is cooking. It can no longer be cancelled.",
  OUT_FOR_DELIVERY: "A rider is on the way.",
  DELIVERED: "Delivered.",
  CANCELLED: "Cancelled.",
};

/** Records every status change that has become due. This is the simulator's write side. */
async function advance(db: Db, order: OrderRow): Promise<OrderRow> {
  const due = dueTransitions(order, new Date());
  const latest = due.at(-1);
  if (!latest) return order;
  return db.transaction(async (tx) => {
    // Matching on the old status means a cancel that got there first wins.
    const [updated] = await tx
      .update(orders)
      .set({ status: latest.status })
      .where(and(eq(orders.id, order.id), eq(orders.status, order.status)))
      .returning();
    if (!updated) {
      const [fresh] = await tx.select().from(orders).where(eq(orders.id, order.id));
      return fresh ?? order;
    }
    await tx.insert(orderEvents).values(due.map((t) => ({ orderId: order.id, ...t }))).onConflictDoNothing();
    return updated;
  });
}

function splitByEater(rows: Array<typeof orderItems.$inferSelect>): Pick<OrderView, "items" | "friends"> {
  const linesOf = (friend: string) =>
    rows
      .filter((i) => i.friendName === friend)
      .map((i) => ({
        dish_id: i.dishId,
        name: i.name,
        quantity: i.quantity,
        unit_price: i.unitPrice,
        line_total: i.unitPrice * i.quantity,
      }));
  const names = [...new Set(rows.map((i) => i.friendName))].filter(Boolean);
  const friends = names.map((name) => {
    const items = linesOf(name);
    return { name, items, subtotal: items.reduce((sum, i) => sum + i.line_total, 0) };
  });
  return { items: linesOf(""), ...(friends.length > 0 && { friends }) };
}

async function toViews(db: Db, rows: OrderRow[]): Promise<OrderView[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((o) => o.id);
  const [items, events, places] = await Promise.all([
    db.select().from(orderItems).where(inArray(orderItems.orderId, ids)).orderBy(asc(orderItems.friendName), asc(orderItems.dishId)),
    db.select().from(orderEvents).where(inArray(orderEvents.orderId, ids)).orderBy(asc(orderEvents.at)),
    db
      .select({ id: restaurants.id, name: restaurants.name })
      .from(restaurants)
      .where(inArray(restaurants.id, rows.map((o) => o.restaurantId))),
  ]);
  return rows.map((o) => ({
    order_id: o.id,
    status: o.status,
    restaurant: { restaurant_id: o.restaurantId, name: places.find((p) => p.id === o.restaurantId)?.name ?? "" },
    ...splitByEater(items.filter((i) => i.orderId === o.id)),
    total: o.total,
    delivery_address: o.deliveryAddress,
    placed_at: o.placedAt.toISOString(),
    eta_minutes: o.etaMinutes,
    timeline: events.filter((e) => e.orderId === o.id).map((e) => ({ status: e.status, at: e.at.toISOString() })),
    can_cancel: CANCELLABLE.includes(o.status),
    note: `${NOTES[o.status]}${isFinal(o.status) ? "" : " Delivery is simulated and runs faster than the ETA."}`,
  }));
}

/** Another user's order id gives the same answer as one that does not exist. */
function notFound(): DomainError {
  return new DomainError("NOT_FOUND", "There is no such order for this user.");
}

export async function getOrder(db: Db, userId: string, orderId?: string): Promise<OrderView> {
  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.userId, userId), orderId ? eq(orders.id, orderId) : undefined))
    .orderBy(desc(orders.placedAt))
    .limit(1);
  if (!order) throw notFound();
  const [view] = await toViews(db, [await advance(db, order)]);
  return view!;
}

export async function listOrders(db: Db, userId: string): Promise<OrderView[]> {
  const rows = await db.select().from(orders).where(eq(orders.userId, userId)).orderBy(desc(orders.placedAt)).limit(50);
  return toViews(db, await Promise.all(rows.map((o) => advance(db, o))));
}

export async function cancelOrder(db: Db, userId: string, orderId: string): Promise<OrderView> {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
      .for("update");
    if (!row) throw notFound();
    // Catch up first: the kitchen may have started since the last read.
    const due = dueTransitions(row, new Date());
    const status = due.at(-1)?.status ?? row.status;
    if (!CANCELLABLE.includes(status)) {
      throw new DomainError("CANNOT_CANCEL", `This order is ${status} and can no longer be cancelled.`, { status });
    }
    await tx.update(orders).set({ status: "CANCELLED" }).where(eq(orders.id, orderId));
    await tx
      .insert(orderEvents)
      .values([...due.map((t) => ({ orderId, ...t })), { orderId, status: "CANCELLED" as const, at: new Date() }])
      .onConflictDoNothing();
  });
  return getOrder(db, userId, orderId);
}
