/** The raw dataset, read straight from the files so the judge does not depend on the server's own rules. */
import { readFileSync } from "node:fs";
import { AREAS, type City } from "../src/server/domain/cities";
import { etaMinutes } from "../src/server/domain/eta";

export type Profile = { diet: string; allergens: string[]; city: City; budget?: number };

type RawDish = {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  allergens: string[];
  price: number;
  prep_minutes: number;
  spice_level: number;
};
type RawRestaurant = { id: string; name: string; city: City; cuisine: string; lat: number; lng: number; is_open: boolean };
export type RawIntent = { id: number; profile: Profile; text: string; expect: Record<string, unknown> };

function read<T>(file: string): T {
  return JSON.parse(readFileSync(new URL(`../data/${file}`, import.meta.url), "utf8")) as T;
}

const dishes = new Map(read<RawDish[]>("dishes.json").map((d) => [d.id, d]));
const restaurants = new Map(read<RawRestaurant[]>("restaurants.json").map((r) => [r.id, r]));
export const intents = read<RawIntent[]>("intents.json");

export function dish(id: string): RawDish {
  const found = dishes.get(id);
  if (!found) throw new Error(`Dish ${id} is not in the dataset`);
  return found;
}

export function restaurantOf(dishId: string): RawRestaurant {
  return restaurants.get(dish(dishId).restaurant_id)!;
}

export function namesIn(city: City): string[] {
  return [...restaurants.values()].filter((r) => r.city === city).map((r) => r.name);
}

/** Dishes of a city, to find out whether a request can be met at all. */
export function dishesIn(city: City, cuisine: string | null): RawDish[] {
  return [...dishes.values()].filter((d) => {
    const place = restaurantOf(d.id);
    return place.city === city && (cuisine === null || place.cuisine === cuisine);
  });
}

/** Eval users live in the first area of their city. */
export function trueEta(dishIds: string[], city: City): number {
  const prep = dishIds.map((id) => dish(id).prep_minutes);
  return etaMinutes(prep, restaurantOf(dishIds[0]!), AREAS[city][0]);
}
