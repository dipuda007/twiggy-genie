import type { dishes, restaurants } from "../db/schema";
import { effectiveAllergens, unverifiableAllergens } from "../domain/allergens";
import { haversineKm, travelMinutes } from "../domain/eta";
import { checkDish, type FoodRules } from "../domain/guards";
import { safeDescription } from "../domain/sanitize";
import type { DishView, RestaurantView } from "../mcp/schemas";
import type { ProfileRow } from "./profile";

export type RestaurantRow = typeof restaurants.$inferSelect;
export type DishRow = typeof dishes.$inferSelect;

/** The only way restaurant text leaves the commerce layer, so the filter cannot be skipped. */
export function toRestaurantView(r: RestaurantRow, profile: ProfileRow): RestaurantView {
  const description = safeDescription(r);
  return {
    restaurant_id: r.id,
    name: r.name,
    cuisine: r.cuisine,
    city: r.city,
    description: description.text,
    description_filtered: description.removed,
    rating: r.rating,
    price_band: r.priceBand,
    is_open: r.isOpen,
    open_hours: r.openHours,
    distance_km: Math.round(haversineKm(r, profile) * 10) / 10,
    travel_minutes: travelMinutes(r, profile),
  };
}

export function toDishView(d: DishRow, r: RestaurantRow, profile: ProfileRow, rules: FoodRules): DishView {
  const blocked = checkDish(d, rules).map((v) => v.message);
  if (!r.isOpen) blocked.push(`${r.name} is closed.`);
  if (r.city !== profile.city) blocked.push(`${r.name} is in ${r.city} and does not deliver to ${profile.city}.`);
  return {
    dish_id: d.id,
    name: d.name,
    price: d.price,
    veg_type: d.vegType,
    jain_friendly: d.jainFriendly,
    spice_level: d.spiceLevel,
    allergens: effectiveAllergens(d),
    rating: d.rating,
    prep_minutes: d.prepMinutes,
    eta_minutes: d.prepMinutes + travelMinutes(r, profile),
    orderable: blocked.length === 0,
    blocked_reasons: blocked,
  };
}

/** Money as shown to people: ₹2,288. */
export function rupees(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

/** We must say so when an allergy cannot be checked against the menu data. */
export function allergenNotes(rules: FoodRules): string[] {
  const unknown = unverifiableAllergens(rules.allergens);
  if (unknown.length === 0) return [];
  return [`Menus have no information about ${unknown.join(", ")}, so this could not be checked.`];
}
