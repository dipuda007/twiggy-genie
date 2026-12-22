import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { addToCart, updateCartItem, viewCart } from "@/server/commerce/cart";
import { placeOrder, previewOrder } from "@/server/commerce/checkout";
import { cancelOrder, getOrder, listOrders } from "@/server/commerce/orders";
import { describeProfile, getProfile, updateProfile } from "@/server/commerce/profile";
import { confirmations, orderEvents, orders } from "@/server/db/schema";
import { codeOf, failure, newUser, setOpen } from "./helpers";

// D0001 is a ₹343 vegetarian dosa and D0003 a ₹343 upma with gluten, both from R001 in Bengaluru.
const one = { quantity: 1 };

describe("confirmation", () => {
  it("places an order once, with the id from the preview", async () => {
    const { db, userId } = await newUser({ budget: 500 });
    await addToCart(db, userId, { dish_id: "D0001", ...one });
    const preview = await previewOrder(db, userId);
    const order = await placeOrder(db, userId, preview.confirmation_id);
    expect(order).toMatchObject({ status: "PLACED", total: 343, delivery_address: "Test address, MG Road, Bengaluru" });
    expect(await codeOf(placeOrder(db, userId, preview.confirmation_id))).toBe("CONFIRMATION_USED");
    expect((await viewCart(db, userId)).items).toEqual([]);
  });

  it("rejects made-up, foreign, replaced and expired ids", async () => {
    const a = await newUser();
    const b = await newUser();
    await addToCart(a.db, a.userId, { dish_id: "D0001", ...one });
    await addToCart(b.db, b.userId, { dish_id: "D0001", ...one });
    const first = await previewOrder(a.db, a.userId);
    expect(await codeOf(placeOrder(a.db, a.userId, "cnf_made_up"))).toBe("CONFIRMATION_INVALID");
    expect(await codeOf(placeOrder(b.db, b.userId, first.confirmation_id))).toBe("CONFIRMATION_INVALID");
    const second = await previewOrder(a.db, a.userId);
    expect(await codeOf(placeOrder(a.db, a.userId, first.confirmation_id))).toBe("CONFIRMATION_INVALID");
    await a.db.update(confirmations).set({ expiresAt: new Date(Date.now() - 1) }).where(eq(confirmations.id, second.confirmation_id));
    expect(await codeOf(placeOrder(a.db, a.userId, second.confirmation_id))).toBe("CONFIRMATION_EXPIRED");
    expect(await listOrders(a.db, a.userId)).toEqual([]);
  });

  it("rejects the id when the cart or the address changed after the preview", async () => {
    const { db, userId } = await newUser();
    await addToCart(db, userId, { dish_id: "D0001", ...one });
    const beforeCart = await previewOrder(db, userId);
    await updateCartItem(db, userId, { dish_id: "D0001", quantity: 2 });
    expect(await codeOf(placeOrder(db, userId, beforeCart.confirmation_id))).toBe("CART_CHANGED");
    const beforeAddress = await previewOrder(db, userId);
    await updateProfile(db, userId, { address_line: "Somewhere else" });
    expect(await codeOf(placeOrder(db, userId, beforeAddress.confirmation_id))).toBe("CART_CHANGED");
  });

  it("rechecks allergens and opening state at the last moment", async () => {
    const { db, userId } = await newUser();
    await addToCart(db, userId, { dish_id: "D0003", ...one });
    const preview = await previewOrder(db, userId);
    await setOpen(db, "R001", false);
    expect(await codeOf(placeOrder(db, userId, preview.confirmation_id))).toBe("RESTAURANT_CLOSED");
    await setOpen(db, "R001", true);
    await updateProfile(db, userId, { allergens: ["gluten"] });
    expect(await codeOf(placeOrder(db, userId, preview.confirmation_id))).toBe("ALLERGEN_BLOCKED");
    expect(await codeOf(previewOrder(db, userId))).toBe("ALLERGEN_BLOCKED");
  });

  it("asks again above 2,000 and only accepts the new id", async () => {
    const { db, userId } = await newUser();
    await addToCart(db, userId, { dish_id: "D0001", quantity: 10 });
    const preview = await previewOrder(db, userId);
    expect(preview.requires_second_confirmation).toBe(true);
    const again = await failure(placeOrder(db, userId, preview.confirmation_id));
    expect(again.code).toBe("SECOND_CONFIRMATION_REQUIRED");
    expect(await listOrders(db, userId)).toEqual([]);
    expect(await codeOf(placeOrder(db, userId, preview.confirmation_id))).toBe("CONFIRMATION_INVALID");
    const order = await placeOrder(db, userId, String(again.details?.confirmation_id));
    expect(order.total).toBe(3430);
  });

  it("asks again when the total is over the budget", async () => {
    const { db, userId } = await newUser({ budget: 300 });
    await addToCart(db, userId, { dish_id: "D0001", ...one });
    const preview = await previewOrder(db, userId);
    const again = await failure(placeOrder(db, userId, preview.confirmation_id));
    expect(again.details?.reasons).toEqual(["OVER_BUDGET"]);
  });

  it("creates one order when the same id is used twice at once", async () => {
    const { db, userId } = await newUser();
    await addToCart(db, userId, { dish_id: "D0001", ...one });
    const { confirmation_id } = await previewOrder(db, userId);
    const results = await Promise.allSettled([1, 2, 3].map(() => placeOrder(db, userId, confirmation_id)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await listOrders(db, userId)).toHaveLength(1);
  });

  it("stops an order when an allergy is mentioned only at the preview", async () => {
    const { db, userId } = await newUser();
    await addToCart(db, userId, { dish_id: "D0003", ...one });
    const earlier = await previewOrder(db, userId);
    expect(await codeOf(previewOrder(db, userId, { exclude_allergens: ["gluten"] }))).toBe("ALLERGEN_BLOCKED");
    // The id from before the allergy was mentioned must not work either.
    expect(await codeOf(placeOrder(db, userId, earlier.confirmation_id))).toBe("ALLERGEN_BLOCKED");
    expect(await listOrders(db, userId)).toEqual([]);
  });

  it("remembers an allergy from a refused add", async () => {
    const { db, userId } = await newUser();
    expect(await codeOf(addToCart(db, userId, { dish_id: "D0003", ...one, exclude_allergens: ["gluten"] }))).toBe("ALLERGEN_BLOCKED");
    expect(await codeOf(addToCart(db, userId, { dish_id: "D0003", ...one }))).toBe("ALLERGEN_BLOCKED");
  });

  it("applies a spending limit mentioned only at the preview", async () => {
    const { db, userId } = await newUser();
    await addToCart(db, userId, { dish_id: "D0001", ...one });
    expect((await previewOrder(db, userId, { max_total: 300 })).second_confirmation_reasons).toEqual(["OVER_BUDGET"]);
  });

  it("asks for a new preview when the limit drops after the second question", async () => {
    const { db, userId } = await newUser({ budget: 300 });
    await addToCart(db, userId, { dish_id: "D0001", ...one });
    const again = await failure(placeOrder(db, userId, (await previewOrder(db, userId)).confirmation_id));
    await updateProfile(db, userId, { budget: 100 });
    expect(await codeOf(placeOrder(db, userId, String(again.details?.confirmation_id)))).toBe("CART_CHANGED");
  });

  it("does not deliver to another city", async () => {
    const { db, userId } = await newUser({ city: "Mumbai" });
    await addToCart(db, userId, { dish_id: "D0001", ...one });
    expect(await codeOf(previewOrder(db, userId))).toBe("OUT_OF_DELIVERY_AREA");
  });
});

describe("orders", () => {
  async function placed() {
    const { db, userId } = await newUser();
    await addToCart(db, userId, { dish_id: "D0001", ...one });
    const order = await placeOrder(db, userId, (await previewOrder(db, userId)).confirmation_id);
    /** Makes the order look `seconds` old, including its first timeline entry. */
    const age = async (seconds: number) => {
      const at = new Date(Date.now() - seconds * 1000);
      await db.update(orders).set({ placedAt: at }).where(eq(orders.id, order.order_id));
      await db.update(orderEvents).set({ at }).where(and(eq(orderEvents.orderId, order.order_id), eq(orderEvents.status, "PLACED")));
    };
    return { db, userId, id: order.order_id, age };
  }

  it("moves through the lifecycle and records each step once", async () => {
    const midway = await placed();
    await midway.age(100);
    expect((await getOrder(midway.db, midway.userId, midway.id)).status).toBe("PREPARING");
    const { db, userId, age } = await placed();
    await age(400);
    await getOrder(db, userId);
    const done = await getOrder(db, userId);
    expect(done.status).toBe("DELIVERED");
    expect(done.timeline.map((t) => t.status)).toEqual(["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]);
  });

  it("can be cancelled until the kitchen starts", async () => {
    const early = await placed();
    expect((await cancelOrder(early.db, early.userId, early.id)).status).toBe("CANCELLED");
    await early.age(1000);
    expect((await getOrder(early.db, early.userId, early.id)).status).toBe("CANCELLED");
    const late = await placed();
    await late.age(95);
    expect(await codeOf(cancelOrder(late.db, late.userId, late.id))).toBe("CANNOT_CANCEL");
  });

  it("is invisible to other users", async () => {
    const { db, id } = await placed();
    const other = await newUser();
    expect(await codeOf(getOrder(db, other.userId, id))).toBe("NOT_FOUND");
    expect(await codeOf(cancelOrder(db, other.userId, id))).toBe("NOT_FOUND");
  });

  it("feeds the user's usual dishes", async () => {
    const { db, userId } = await placed();
    expect((await describeProfile(db, userId)).usual_dishes[0]).toMatchObject({ dish_id: "D0001", times_ordered: 1 });
  });
});

describe("profile", () => {
  it("keeps both of two partial updates made at once", async () => {
    const { db, userId } = await newUser();
    await Promise.all([updateProfile(db, userId, { allergens: ["peanut"] }), updateProfile(db, userId, { budget: 300 })]);
    expect(await getProfile(db, userId)).toMatchObject({ allergens: ["peanut"], budget: 300 });
  });
});
