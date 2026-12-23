import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { confirmations, orderEvents, orderItems, orders } from "../db/schema";
import { HIGH_VALUE_LIMIT, type SecondConfirmationReason, secondConfirmationReasons } from "../domain/guards";
import { DomainError } from "../errors";
import { newId } from "../ids";
import type { OrderView, PreviewInput, PreviewOutput } from "../mcp/schemas";
import { cartBlockers, cartEta, type LoadedCart, loadCart, lockCart, resetCart, saveStated, toCartView } from "./cart";
import type { Line } from "./friends";
import { getOrder } from "./orders";
import { fullAddress } from "./profile";
import { rupees } from "./views";

const CONFIRMATION_TTL_MS = 10 * 60_000;

/** Hash of exactly what the user agreed to. Any change to it makes the confirmation useless. */
function fingerprint(cart: LoadedCart): string {
  const priced = (lines: Line[]) => lines.map((l) => [l.dish.id, l.quantity, l.dish.price]).sort();
  const friends = (cart.group?.friends ?? []).filter((f) => f.lines.length > 0).map((f) => [f.name, priced(f.lines)]);
  return createHash("sha256")
    .update(JSON.stringify([cart.row.restaurantId, priced(cart.lines), friends, fullAddress(cart.profile), cart.budget]))
    .digest("hex");
}

function assertOrderable(cart: LoadedCart): void {
  const [blocker] = cartBlockers(cart);
  if (blocker) throw blocker;
}

/** Replaces any live confirmation for this user with a new one. */
async function issueConfirmation(tx: Db, cart: LoadedCart, step: 1 | 2, reasons: SecondConfirmationReason[]) {
  const userId = cart.profile.userId;
  await tx
    .update(confirmations)
    .set({ status: "superseded" })
    .where(and(eq(confirmations.userId, userId), eq(confirmations.status, "pending")));
  const id = newId("cnf");
  const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_MS);
  await tx
    .insert(confirmations)
    .values({ id, userId, fingerprint: fingerprint(cart), step, reasons, expiresAt });
  return { id, expiresAt };
}

export async function previewOrder(db: Db, userId: string, stated: PreviewInput = {}): Promise<PreviewOutput> {
  // An allergy mentioned after the dish was added must still stop the order.
  await saveStated(db, userId, stated);
  return db.transaction(async (tx) => {
    await lockCart(tx, userId);
    const cart = await loadCart(tx, userId);
    assertOrderable(cart);
    const reasons = secondConfirmationReasons(cart.total, cart.budget);
    const confirmation = await issueConfirmation(tx, cart, 1, []);
    return {
      confirmation_id: confirmation.id,
      expires_at: confirmation.expiresAt.toISOString(),
      cart: toCartView(cart),
      total: cart.total,
      eta_minutes: cartEta(cart) ?? 0,
      delivery_address: fullAddress(cart.profile),
      requires_second_confirmation: reasons.length > 0,
      second_confirmation_reasons: reasons,
      next_step:
        "Show this preview to the user and stop. Call place_order with the confirmation_id only after the user says yes." +
        (reasons.length > 0 ? " The first place_order will ask for a second yes because of the total." : ""),
    };
  });
}

function describeReasons(reasons: SecondConfirmationReason[], cart: LoadedCart): string {
  const parts: string[] = [];
  if (reasons.includes("ABOVE_2000")) parts.push(`above ${rupees(HIGH_VALUE_LIMIT)}`);
  if (reasons.includes("OVER_BUDGET")) parts.push(`over the ${rupees(cart.budget ?? 0)} limit`);
  return parts.join(" and ");
}

type PlaceResult =
  | { placed: true; orderId: string }
  | { placed: false; confirmationId: string; expiresAt: Date; total: number; reasons: SecondConfirmationReason[]; message: string };

/**
 * The only function that creates orders. It cannot succeed without an id that preview_order
 * issued to this user, that is unexpired and unused, and that matches the cart as it is now.
 */
export async function placeOrder(db: Db, userId: string, confirmationId: string): Promise<OrderView> {
  const result = await db.transaction(async (tx): Promise<PlaceResult> => {
    await lockCart(tx, userId);
    const [confirmation] = await tx
      .select()
      .from(confirmations)
      .where(and(eq(confirmations.id, confirmationId), eq(confirmations.userId, userId)));

    if (!confirmation || confirmation.status === "superseded") {
      throw new DomainError("CONFIRMATION_INVALID", "Not placed. This confirmation is not valid any more. A new preview is needed.");
    }
    if (confirmation.status === "used") {
      throw new DomainError("CONFIRMATION_USED", "Not placed. This confirmation was already used for an order.", {
        order_id: confirmation.orderId,
      });
    }
    if (confirmation.expiresAt.getTime() <= Date.now()) {
      throw new DomainError("CONFIRMATION_EXPIRED", "Not placed. This confirmation has expired. A new preview is needed.");
    }

    const cart = await loadCart(tx, userId);
    if (fingerprint(cart) !== confirmation.fingerprint) {
      throw new DomainError("CART_CHANGED", "Not placed. The order changed after the preview, so a new preview is needed.");
    }
    assertOrderable(cart);

    const reasons = secondConfirmationReasons(cart.total, cart.budget);
    const unacknowledged = reasons.filter((r) => confirmation.step === 1 || !confirmation.reasons.includes(r));
    if (unacknowledged.length > 0) {
      const next = await issueConfirmation(tx, cart, 2, reasons);
      const message =
        `Not placed yet. The total of ${rupees(cart.total)} is ${describeReasons(reasons, cart)}. ` +
        "Ask the user to confirm once more, then call place_order with the new confirmation_id.";
      // Returned, not thrown: throwing would roll back the confirmation just issued.
      return { placed: false, confirmationId: next.id, expiresAt: next.expiresAt, total: cart.total, reasons, message };
    }

    const orderId = newId("ord");
    const placedAt = new Date();
    await tx.insert(orders).values({
      id: orderId,
      userId,
      restaurantId: cart.restaurant!.id,
      status: "PLACED",
      total: cart.total,
      etaMinutes: cartEta(cart)!,
      deliveryAddress: fullAddress(cart.profile),
      placedAt,
    });
    const eaters = [{ name: "", lines: cart.lines }, ...(cart.group?.friends ?? [])];
    await tx.insert(orderItems).values(
      eaters.flatMap(({ name: friendName, lines }) =>
        lines.map(({ dish, quantity }) => ({
          orderId,
          friendName,
          dishId: dish.id,
          name: dish.name,
          unitPrice: dish.price,
          quantity,
        })),
      ),
    );
    await tx.insert(orderEvents).values({ orderId, status: "PLACED", at: placedAt });
    await tx.update(confirmations).set({ status: "used", orderId }).where(eq(confirmations.id, confirmation.id));
    await resetCart(tx, userId, orderId);
    return { placed: true, orderId };
  });

  if (!result.placed) {
    throw new DomainError("SECOND_CONFIRMATION_REQUIRED", result.message, {
      confirmation_id: result.confirmationId,
      expires_at: result.expiresAt.toISOString(),
      total: result.total,
      reasons: result.reasons,
    });
  }
  return getOrder(db, userId, result.orderId);
}
