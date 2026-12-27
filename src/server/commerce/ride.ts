import { and, eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { orders, restaurants } from "../db/schema";
import { AREAS, type City } from "../domain/cities";
import { type Point, roadKm } from "../domain/eta";
import { DomainError } from "../errors";

type Stop = Point & { name: string };
/** `areas` and `kitchens` are everything else in the city, so that the map is more than two dots. */
export type Ride = { from: Stop; to: Stop; km: number; areas: readonly Stop[]; kitchens: Point[] };

/** Where the rider starts and ends. The end is the delivery area, because we have no coordinates for a street. */
export async function getRide(db: Db, userId: string, orderId: string): Promise<Ride> {
  const [row] = await db
    .select({ address: orders.deliveryAddress, name: restaurants.name, city: restaurants.city, lat: restaurants.lat, lng: restaurants.lng })
    .from(orders)
    .innerJoin(restaurants, eq(restaurants.id, orders.restaurantId))
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)));
  const areas = row ? AREAS[row.city as City] : [];
  // Read from the order and not from the profile, which the user may have changed since.
  const to = areas.find(({ name }) => row!.address.endsWith(`, ${name}, ${row!.city}`));
  if (!row || !to) throw new DomainError("NOT_FOUND", "There is no such order for this user.");
  const from = { name: row.name, lat: row.lat, lng: row.lng };
  const kitchens = await db.select({ lat: restaurants.lat, lng: restaurants.lng }).from(restaurants).where(eq(restaurants.city, row.city));
  return { from, to, km: Math.round(roadKm(from, to) * 10) / 10, areas, kitchens };
}
