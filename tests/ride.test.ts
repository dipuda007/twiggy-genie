/** The delivery map: where the ride starts and ends, how far the rider is, and the scale. */
import { describe, expect, it } from "vitest";
import { mapView } from "@/lib/client/map";
import { addToCart } from "@/server/commerce/cart";
import { placeOrder, previewOrder } from "@/server/commerce/checkout";
import { updateProfile } from "@/server/commerce/profile";
import { getRide } from "@/server/commerce/ride";
import { AREAS, CITIES } from "@/server/domain/cities";
import { type Point, haversineKm } from "@/server/domain/eta";
import { type OrderStatus, rideProgress } from "@/server/domain/lifecycle";
import restaurants from "../data/restaurants.json";
import { codeOf, newUser } from "./helpers";

describe("ride", () => {
  it("goes from the restaurant to the area of the order, also after the user moved", async () => {
    const { db, userId } = await newUser();
    await addToCart(db, userId, { dish_id: "D0001", quantity: 1 });
    const { order_id } = await placeOrder(db, userId, (await previewOrder(db, userId)).confirmation_id);
    const ride = await getRide(db, userId, order_id);
    expect(ride.to).toEqual(AREAS.Bengaluru[0]);
    expect(ride.km).toBeGreaterThan(0);
    await updateProfile(db, userId, { city: "Pune", area: AREAS.Pune[0].name });
    expect(await getRide(db, userId, order_id)).toEqual(ride);
    expect(await codeOf(getRide(db, (await newUser()).userId, order_id))).toBe("NOT_FOUND");
  });

  it("moves the rider with time, and only the server can say that they arrived", () => {
    const start = Date.parse("2026-12-27T12:00:00Z");
    const order = (status: OrderStatus) => ({ status, timeline: [{ status: "OUT_FOR_DELIVERY" as const, at: new Date(start).toISOString() }] });
    expect(rideProgress({ status: "PREPARING", timeline: [] }, start)).toBe(0);
    expect(rideProgress(order("OUT_FOR_DELIVERY"), start - 5000)).toBe(0);
    expect(rideProgress(order("OUT_FOR_DELIVERY"), start + 60_000)).toBe(0.5);
    expect(rideProgress(order("OUT_FOR_DELIVERY"), start + 900_000)).toBeLessThan(1);
    expect(rideProgress(order("DELIVERED"), start)).toBe(1);
  });
});

describe("map", () => {
  it("is true to scale in every direction", () => {
    const [mgRoad, indiranagar, , jayanagar] = AREAS.Bengaluru;
    const { place, square, squareKm } = mapView(mgRoad, indiranagar!, 400, 150, 36);
    const km = (a: Point, b: Point) => (Math.hypot(place(a).x - place(b).x, place(a).y - place(b).y) / square) * squareKm;
    expect(km(mgRoad, indiranagar!)).toBeCloseTo(haversineKm(mgRoad, indiranagar!), 2);
    expect(km(mgRoad, jayanagar!)).toBeCloseTo(haversineKm(mgRoad, jayanagar!), 2);
    expect(place(indiranagar!).x).toBeGreaterThan(place(mgRoad).x);
    expect(place(jayanagar!).y).toBeGreaterThan(place(mgRoad).y);
  });

  it("shows both ends of every possible ride", () => {
    for (const city of CITIES) {
      for (const kitchen of restaurants.filter((r) => r.city === city)) {
        for (const area of AREAS[city]) {
          const { place, square } = mapView(kitchen, area, 400, 150, 36);
          for (const { x, y } of [place(kitchen), place(area)]) {
            expect(Math.abs(x - 200)).toBeLessThanOrEqual(164.01);
            expect(Math.abs(y - 75)).toBeLessThanOrEqual(39.01);
          }
          expect(square).toBeGreaterThanOrEqual(24);
        }
      }
    }
  });
});
