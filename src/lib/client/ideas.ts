/** Things to tap instead of typing, chosen so that each one works for this user. */
import type { KnownAllergen } from "@/server/domain/allergens";
import type { City } from "@/server/domain/cities";
import type { Profile } from "./types";

type Cuisine = "South Indian" | "North Indian" | "Street Food" | "Chinese" | "Biryani" | "Seafood" | "Healthy" | "Desserts";

/**
 * Cuisines with an open restaurant in the sample data. A test compares this with data/restaurants.json.
 * Open restaurants: Bengaluru, Mumbai and Delhi 18 each, Hyderabad, Chennai and Pune 19 each.
 */
export const CITY_CUISINES: Record<City, Cuisine[]> = {
  Bengaluru: ["Chinese", "Desserts", "North Indian", "South Indian", "Street Food"],
  Mumbai: ["Biryani", "Chinese", "Healthy", "Seafood", "South Indian", "Street Food"],
  Delhi: ["Chinese", "Desserts", "Healthy", "North Indian", "Seafood", "Street Food"],
  Hyderabad: ["Biryani", "Healthy", "Seafood", "South Indian"],
  Chennai: ["Biryani", "Chinese", "Healthy", "Seafood", "South Indian"],
  Pune: ["Chinese", "Desserts", "North Indian", "South Indian", "Street Food"],
};

type Dish = {
  name: string;
  cuisine: Cuisine;
  /** At least one open restaurant in every city with this cuisine sells it for less. */
  under: number;
  contains: KnownAllergen[];
  jain: boolean;
};

/** All vegetarian, so they fit every diet except Jain, which needs its own mark. */
export const DISHES = {
  dosa: { name: "Masala dosa", cuisine: "South Indian", under: 300, contains: [], jain: false },
  idli: { name: "Idli sambar", cuisine: "South Indian", under: 300, contains: [], jain: true },
  vada: { name: "Medu vada", cuisine: "South Indian", under: 300, contains: [], jain: true },
  upma: { name: "Rava upma", cuisine: "South Indian", under: 250, contains: ["gluten", "tree_nut"], jain: true },
  paratha: { name: "Aloo paratha", cuisine: "North Indian", under: 300, contains: ["gluten", "dairy"], jain: false },
  paneer: { name: "Paneer butter masala", cuisine: "North Indian", under: 300, contains: ["dairy"], jain: true },
  jeeraRice: { name: "Jeera rice", cuisine: "North Indian", under: 250, contains: [], jain: true },
  pavBhaji: { name: "Pav bhaji", cuisine: "Street Food", under: 200, contains: ["gluten", "dairy"], jain: false },
  paniPuri: { name: "Pani puri", cuisine: "Street Food", under: 150, contains: ["gluten"], jain: false },
  noodles: { name: "Veg hakka noodles", cuisine: "Chinese", under: 300, contains: ["gluten", "soy"], jain: false },
  friedRice: { name: "Schezwan fried rice", cuisine: "Chinese", under: 300, contains: ["soy"], jain: false },
  biryani: { name: "Veg dum biryani", cuisine: "Biryani", under: 300, contains: ["tree_nut"], jain: false },
  thali: { name: "Veg thali", cuisine: "Seafood", under: 400, contains: ["dairy"], jain: false },
  khichdi: { name: "Millet khichdi", cuisine: "Healthy", under: 300, contains: [], jain: true },
  sprouts: { name: "Sprouts chaat", cuisine: "Healthy", under: 350, contains: [], jain: true },
  gulabJamun: { name: "Gulab jamun", cuisine: "Desserts", under: 150, contains: ["dairy", "gluten"], jain: false },
} satisfies Record<string, Dish>;

type DishKey = keyof typeof DISHES;
type Slot = { from: number; name: string; dishes: DishKey[] };

/** Ordered by start hour, and inside a slot by how well the dish fits it. */
export const SLOTS: Slot[] = [
  { from: 5, name: "Breakfast", dishes: ["dosa", "idli", "upma", "paratha", "pavBhaji", "sprouts", "khichdi", "jeeraRice"] },
  { from: 11, name: "Lunch", dishes: ["biryani", "jeeraRice", "noodles", "khichdi", "thali", "idli"] },
  { from: 16, name: "Evening snack", dishes: ["paniPuri", "pavBhaji", "gulabJamun", "vada", "sprouts", "idli"] },
  { from: 19, name: "Dinner", dishes: ["paneer", "biryani", "thali", "friedRice", "khichdi", "dosa", "idli"] },
  { from: 23, name: "Late night", dishes: ["gulabJamun", "noodles", "biryani", "idli", "khichdi"] },
];

/** The dishes from `keys` that this user can order in their city, best first. */
function dishesFor(profile: Profile, keys: DishKey[]): Dish[] {
  return keys
    .map((key): Dish => DISHES[key])
    .filter((dish) => CITY_CUISINES[profile.city].includes(dish.cuisine))
    .filter((dish) => profile.diet !== "jain" || dish.jain)
    .filter((dish) => !dish.contains.some((allergen) => profile.allergens.includes(allergen)));
}

/** Three ideas for the time of day. Before 5 am the last slot still applies. */
export function ideasAt(hour: number, profile: Profile): { name: string; ideas: string[] } {
  const slot = SLOTS.findLast(({ from }) => hour >= from) ?? SLOTS.at(-1)!;
  const dishes = dishesFor(profile, slot.dishes).slice(0, 3);
  return { name: slot.name, ideas: dishes.map((dish) => `${dish.name} under ₹${dish.under}`) };
}

export type Example = { text: string; shows: string };

/** First messages that show, one each, a normal order, a blocked allergen and the second yes. */
export function examplesFor(profile: Profile, hasOrders: boolean): Example[] {
  // Every city has one of these for every diet and allergy: idli and jeera rice are free of both limits.
  const dish = dishesFor(profile, ["dosa", "paneer", "idli", "jeeraRice"])[0]!.name;
  const peanutDish = CITY_CUISINES[profile.city].includes("Street Food") ? "Bhel puri" : "Lemon rice";
  const known = profile.allergens.includes("peanut");
  const examples = [
    { text: dish, shows: "A normal order: check the bill, then say yes." },
    {
      text: known ? peanutDish : `${peanutDish}, but I am allergic to peanuts`,
      shows: `It contains peanut, which ${known ? "your profile avoids" : "you just ruled out"}, so it is blocked.`,
    },
    // The cheapest plate costs ₹184, so twelve are always above the limit for one yes.
    { text: `12 plates of ${dish.toLowerCase()}`, shows: "Above ₹2,000 you have to say yes twice." },
  ];
  return hasOrders ? [...examples, { text: "My usual", shows: "What you order most often." }] : examples;
}
