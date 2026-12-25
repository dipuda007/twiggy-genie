import { and, asc, eq, gte, lte } from "drizzle-orm";
import type { Db } from "../db/client";
import { carts, dishes, restaurants } from "../db/schema";
import { checkDish, combineRules, type FoodRules } from "../domain/guards";
import { DomainError } from "../errors";
import type { DishView, MenuInput, MenuOutput, SearchInput, SearchOutput } from "../mcp/schemas";
import { saveStated } from "./cart";
import { getProfile, type ProfileRow } from "./profile";
import { readQuery } from "./query";
import { coverage, namesRestaurant, queryWords, similarNames, words } from "./text-match";
import { allergenNotes, type DishRow, type RestaurantRow, rupees, toDishView, toRestaurantView } from "./views";

const DISHES_PER_RESTAURANT = 4;
const ALTERNATIVES = 5;
/** Prices are whole rupees in an integer column, so 299.99 means 299 and "no limit" values are capped. */
const toPriceLimit = (rupees: number) => Math.min(Math.floor(rupees), 1_000_000);

interface Candidate {
  dish: DishRow;
  restaurant: RestaurantRow;
  match: number;
  view: DishView;
}

/** Profile limits, plus what the user stated for the current cart, plus what this call states. */
async function limitsFor(db: Db, profile: ProfileRow, input: SearchInput = {}): Promise<{ rules: FoodRules; budget: number }> {
  const [cart] = await db.select().from(carts).where(eq(carts.userId, profile.userId));
  const rules = combineRules(
    profile,
    { diet: cart?.extraDiet, allergens: cart?.extraAllergens },
    { diet: input.diet, allergens: input.exclude_allergens },
    { diet: input.veg_only ? "veg" : null },
  );
  return { rules, budget: Math.min(profile.budget ?? Infinity, cart?.extraMaxTotal ?? Infinity) };
}

/** The budget does not forbid a dish, but it takes a second yes. An assistant should know that before it picks one. */
function budgetNotes(budget: number, shown: DishView[]): string[] {
  if (shown.every((dish) => !dish.orderable || dish.price <= budget)) return [];
  return [`The user's budget is ${rupees(budget)}. Prefer dishes within it, because an order above it needs a second yes.`];
}

/** Dishes within the budget come first, whatever the order. */
function sortCandidates(list: Candidate[], sortBy: SearchInput["sort_by"], budget: number): Candidate[] {
  const isOver = (c: Candidate) => Number(c.dish.price > budget);
  const quality = (c: Candidate) => c.dish.rating + c.restaurant.rating;
  const byKey: Record<NonNullable<SearchInput["sort_by"]>, (a: Candidate, b: Candidate) => number> = {
    best_match: (a, b) => b.match - a.match || quality(b) - quality(a),
    price: (a, b) => a.dish.price - b.dish.price,
    rating: (a, b) => b.restaurant.rating - a.restaurant.rating || b.dish.rating - a.dish.rating,
    eta: (a, b) => a.view.eta_minutes - b.view.eta_minutes,
  };
  return [...list].sort((a, b) => isOver(a) - isOver(b) || byKey[sortBy ?? "best_match"](a, b) || a.dish.id.localeCompare(b.dish.id));
}

/**
 * What to offer when the rules forbid every match: first the dishes that share a word with the
 * request, then the same cuisine, then the best rated, each time those within the budget first.
 * A dessert only replaces a dessert, and whoever asked for a vegetarian dish is not offered crab.
 */
function nearestAllowed(open: Candidate[], blocked: Candidate[], budget: number): SearchOutput["alternatives"] {
  const cuisines = new Set(blocked.map((c) => c.restaurant.cuisine));
  const isNear = (c: Candidate) => Number(cuisines.has(c.restaurant.cuisine));
  const wantedVeg = blocked.length > 0 && blocked.every((c) => c.dish.vegType === "veg");
  const fitting = open.filter((c) => (isNear(c) || c.restaurant.cuisine !== "Desserts") && (!wantedVeg || c.dish.vegType === "veg"));
  const names = new Set<string>();
  return sortCandidates(fitting, "best_match", budget)
    .sort((a, b) => b.match - a.match || isNear(b) - isNear(a))
    .filter((c) => !names.has(c.dish.name) && names.add(c.dish.name))
    .slice(0, ALTERNATIVES)
    .map((c) => ({ ...c.view, restaurant_id: c.restaurant.id, restaurant_name: c.restaurant.name }));
}

export async function searchRestaurants(db: Db, userId: string, given: SearchInput): Promise<SearchOutput> {
  const read = readQuery(given.query ?? "");
  const input: SearchInput = {
    ...read.filters,
    ...given,
    exclude_allergens: [...(given.exclude_allergens ?? []), ...read.allergens],
  };
  // An allergy mentioned while searching must still count when a dish is added later.
  await saveStated(db, userId, { diet: given.diet, exclude_allergens: input.exclude_allergens });

  const profile = await getProfile(db, userId);
  const { rules, budget } = await limitsFor(db, profile, input);
  const notes = allergenNotes(rules);
  const understood = Object.entries({ ...read.filters, ...(read.allergens.length > 0 && { exclude_allergens: read.allergens }) });
  if (understood.length > 0) notes.push(`Read from the query: ${understood.map(([k, v]) => `${k} ${v}`).join(", ")}.`);

  // SQL applies the plain column filters; text match, ETA and food rules need code.
  const rows = await db
    .select({ dish: dishes, restaurant: restaurants })
    .from(dishes)
    .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
    .where(
      and(
        eq(restaurants.city, profile.city),
        input.min_rating === undefined ? undefined : gte(restaurants.rating, input.min_rating),
        input.max_price === undefined ? undefined : lte(dishes.price, toPriceLimit(input.max_price)),
        input.min_spice === undefined ? undefined : gte(dishes.spiceLevel, input.min_spice),
        input.max_spice === undefined ? undefined : lte(dishes.spiceLevel, input.max_spice),
      ),
    );

  const query = queryWords(read.text);
  const unreadable = /\p{L}/u.test(read.text) && !/[a-z]/.test(read.text);
  if (unreadable) notes.push("Search only knows names in Latin script. Try again with the English spelling of the dish.");
  const cuisine = input.cuisine ? words(input.cuisine).join(" ") : null;
  const named = query.length > 0 && rows.some((r) => namesRestaurant(query, r.restaurant.name));

  let candidates: Candidate[] = [];
  const allowed: Candidate[] = [];
  for (const { dish, restaurant } of unreadable ? [] : rows) {
    const view = toDishView(dish, restaurant, profile, rules);
    if (input.max_eta_minutes !== undefined && view.eta_minutes > input.max_eta_minutes) continue;
    if (view.orderable) allowed.push({ dish, restaurant, match: coverage(query, dish.name), view });

    if (cuisine && words(restaurant.cuisine).join(" ") !== cuisine) continue;
    let dishQuery = query;
    if (named) {
      if (!namesRestaurant(query, restaurant.name)) continue;
      const nameWords = words(restaurant.name);
      dishQuery = query.filter((w) => !nameWords.includes(w));
    }
    const match = coverage(dishQuery, `${dish.name} ${restaurant.cuisine} ${dish.vegType}`);
    if (match > 0) candidates.push({ dish, restaurant, match, view });
  }

  const best = Math.max(0, ...candidates.map((c) => c.match));
  candidates = candidates.filter((c) => c.match === best);
  if (candidates.length > 0 && best < 1) {
    const missing = await unknownWords(db, profile.city, query);
    if (missing.length > 0) notes.push(`No dish in ${profile.city} is called ${missing.join(" or ")}, and searching again will not help.`);
    notes.push(`Nothing matches all of "${input.query}". These are the closest dishes; say so to the user.`);
  }

  const closed = new Map<string, string>();
  const blocked = new Map<string, { dish_id: string; name: string; reason: string }>();
  const byRestaurant = new Map<string, { row: RestaurantRow; matches: DishView[] }>();

  for (const c of sortCandidates(candidates, input.sort_by, budget)) {
    const [violation] = checkDish(c.dish, rules);
    if (violation) {
      if (blocked.size < 5 && !blocked.has(c.dish.name)) {
        blocked.set(c.dish.name, { dish_id: c.dish.id, name: c.dish.name, reason: violation.message });
      }
      continue;
    }
    if (!c.restaurant.isOpen) {
      closed.set(c.restaurant.id, c.restaurant.name);
      if (!input.include_closed) continue;
    }
    const group = byRestaurant.get(c.restaurant.id) ?? { row: c.restaurant, matches: [] };
    if (group.matches.length < DISHES_PER_RESTAURANT) group.matches.push(c.view);
    byRestaurant.set(c.restaurant.id, group);
  }

  if (closed.size > 0) notes.push(`Closed right now and not taking orders: ${[...closed.values()].slice(0, 3).join(", ")}.`);
  let blockedMatches = [...blocked.values()];
  let cuisinesHere: string[] = [];
  const findsNothing = byRestaurant.size === 0 && blocked.size === 0 && closed.size === 0;
  const served = cuisine ? await cuisinesIn(db, profile.city) : [];
  const hasCuisine = !cuisine || served.some((name) => words(name).join(" ") === cuisine);
  if (findsNothing && hasCuisine && !unreadable) {
    const reason = await whyNothing(db, userId, { ...input, query: read.text }, profile.city);
    notes.push(...reason.notes.filter((note) => !notes.includes(note)));
    blockedMatches = reason.blocked;
    cuisinesHere = reason.served;
  }
  let alternatives: SearchOutput["alternatives"] = [];
  if (byRestaurant.size === 0 && blockedMatches.length > 0) {
    alternatives = nearestAllowed(allowed, candidates, budget);
    notes.push("Every match breaks the diet or allergen rules. Explain why and offer one of the alternatives.");
  } else if (candidates.length === 0 && !hasCuisine) {
    // "Paneer biryani" without a biryani place can still be another paneer dish. Plain "Chinese" is a question for the user.
    alternatives = query.length > 0 ? nearestAllowed(allowed.filter((c) => c.match > 0), [], budget) : [];
    cuisinesHere = served;
    notes.push(`No restaurant in ${profile.city} serves ${input.cuisine} food, and searching again will not help. They serve ${served.join(", ")}.`);
    if (alternatives.length > 0) notes.push("The closest dishes are listed in alternatives.");
  }

  const suggestions = named || best === 1 ? [] : await suggestNames(db, profile.city, query);
  const listed = [...byRestaurant.values()].slice(0, input.limit ?? 5);
  notes.push(...budgetNotes(budget, [...listed.flatMap((g) => g.matches), ...alternatives]));
  return {
    applied_rules: rules,
    restaurants: listed.map((g) => ({ ...toRestaurantView(g.row, profile), matching_dishes: g.matches })),
    total_restaurants: byRestaurant.size,
    blocked_matches: blockedMatches,
    alternatives,
    name_suggestions: suggestions,
    cuisines_here: cuisinesHere,
    notes,
  };
}

/** Words of the query that are in no dish name of the city, whatever the price. */
async function unknownWords(db: Db, city: string, query: string[]): Promise<string[]> {
  const menu = await db
    .selectDistinct({ name: dishes.name, cuisine: restaurants.cuisine })
    .from(dishes)
    .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
    .where(eq(restaurants.city, city));
  return query.filter((word) => !menu.some(({ name, cuisine }) => coverage([word], `${name} ${cuisine}`) > 0));
}

async function cuisinesIn(db: Db, city: string): Promise<string[]> {
  const found = await db.selectDistinct({ cuisine: restaurants.cuisine }).from(restaurants).where(eq(restaurants.city, city));
  return found.map((r) => r.cuisine).sort();
}

/**
 * For a search without any result. "Too expensive", "not for you" and "nobody here has it" need different
 * answers, and an assistant that cannot tell them apart keeps on searching. So look again without the limits.
 */
async function whyNothing(db: Db, userId: string, input: SearchInput, city: string) {
  const { max_price, min_spice, max_spice, min_rating, max_eta_minutes, cuisine, ...wish } = input;
  const limits = [max_price, min_spice, max_spice, min_rating, max_eta_minutes, wish.query ? cuisine : undefined];
  if (limits.every((limit) => limit === undefined)) {
    const served = await cuisinesIn(db, city);
    const what = wish.query ? `No dish, cuisine or restaurant in ${city} is called "${wish.query}"` : `Nothing in ${city} matches`;
    return { notes: [`${what}, and searching again will not help. Restaurants here serve ${served.join(", ")}. Say so and ask what else the user would like.`], blocked: [], served };
  }
  const sort_by = max_price !== undefined ? "price" : max_eta_minutes !== undefined ? "eta" : undefined;
  const all = await searchRestaurants(db, userId, { ...wish, cuisine: wish.query ? undefined : cuisine, sort_by, limit: 1 });
  const [place] = all.restaurants;
  const dish = place?.matching_dishes[0];
  if (!place || !dish) return { notes: all.notes, blocked: all.blocked_matches, served: all.cuisines_here };
  const facts = `${rupees(dish.price)}, spice level ${dish.spice_level}, about ${dish.eta_minutes} minutes`;
  const note = `Nothing matches within the limits of this search. Without them the closest is ${dish.name} from ${place.name} (${place.cuisine}): ${facts}. Ask the user before you go over a limit.`;
  return { notes: [note], blocked: [], served: [] };
}

async function suggestNames(db: Db, city: string, query: string[]): Promise<string[]> {
  const open = await db
    .select({ name: restaurants.name })
    .from(restaurants)
    .where(and(eq(restaurants.city, city), eq(restaurants.isOpen, true)))
    .orderBy(asc(restaurants.id));
  return similarNames(query, open.map((r) => r.name));
}

export async function getMenu(db: Db, userId: string, input: MenuInput): Promise<MenuOutput> {
  const profile = await getProfile(db, userId);
  const [[restaurant], rows, { rules, budget }] = await Promise.all([
    db.select().from(restaurants).where(eq(restaurants.id, input.restaurant_id)),
    db.select().from(dishes).where(eq(dishes.restaurantId, input.restaurant_id)).orderBy(asc(dishes.id)),
    limitsFor(db, profile),
  ]);
  if (!restaurant) throw new DomainError("NOT_FOUND", `There is no restaurant ${input.restaurant_id}.`);

  const views = rows.map((d) => toDishView(d, restaurant, profile, rules));
  const notes = [...allergenNotes(rules), ...budgetNotes(budget, views)];
  if (!restaurant.isOpen) notes.push(`${restaurant.name} is closed and cannot take orders.`);
  if (restaurant.city !== profile.city) {
    notes.push(`${restaurant.name} is in ${restaurant.city} and cannot deliver to the user's address in ${profile.city}.`);
  }
  return {
    applied_rules: rules,
    restaurant: toRestaurantView(restaurant, profile),
    dishes: input.only_orderable ? views.filter((d) => d.orderable) : views,
    notes,
  };
}
