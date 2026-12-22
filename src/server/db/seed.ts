import { readFile } from "node:fs/promises";
import { count, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "./client";
import { dishes, restaurants } from "./schema";

const restaurantRow = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  cuisine: z.string(),
  description: z.string(),
  lat: z.number(),
  lng: z.number(),
  rating: z.number(),
  open_hours: z.string(),
  is_open: z.boolean(),
  price_band: z.number(),
});

const dishRow = z.object({
  id: z.string(),
  restaurant_id: z.string(),
  name: z.string(),
  veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(),
  spice_level: z.number(),
  allergens: z.array(z.string()),
  price: z.number(),
  prep_minutes: z.number(),
  rating: z.number(),
});

async function readJson(path: string): Promise<unknown> {
  return JSON.parse(await readFile(path, "utf8"));
}

/** Loads the dataset once, keeping its ids. Does nothing if restaurants already exist. */
export async function seedCatalogue(db: Db): Promise<{ inserted: boolean }> {
  const [existing] = await db.select({ n: count() }).from(restaurants);
  if (existing && existing.n > 0) return { inserted: false };

  const restaurantRows = z.array(restaurantRow).parse(await readJson("data/restaurants.json"));
  const dishRows = z.array(dishRow).parse(await readJson("data/dishes.json"));

  await db.transaction(async (tx) => {
    await tx.insert(restaurants).values(
      restaurantRows.map((r) => ({
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        description: r.description,
        lat: r.lat,
        lng: r.lng,
        rating: r.rating,
        openHours: r.open_hours,
        isOpen: r.is_open,
        priceBand: r.price_band,
      })),
    );
    // Postgres allows 65,535 parameters per statement, so dishes go in batches.
    for (let i = 0; i < dishRows.length; i += 1000) {
      await tx.insert(dishes).values(
        dishRows.slice(i, i + 1000).map((d) => ({
          id: d.id,
          restaurantId: d.restaurant_id,
          name: d.name,
          vegType: d.veg_type,
          jainFriendly: d.jain_friendly,
          spiceLevel: d.spice_level,
          allergens: d.allergens,
          price: d.price,
          prepMinutes: d.prep_minutes,
          rating: d.rating,
        })),
      );
    }
  });
  await db.execute(sql`analyze`);
  return { inserted: true };
}
