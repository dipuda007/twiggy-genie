import { describe, expect, it } from "vitest";
import { addToCart, clearCart, updateCartItem, viewCart } from "@/server/commerce/cart";
import { getMenu, searchRestaurants } from "@/server/commerce/search";
import { codeOf, failure, newUser } from "./helpers";

// R001 is in Bengaluru. D0001 Mysore Masala Dosa ₹343 veg, D0002 Chettinad Chicken ₹286 nonveg,
// D0003 Rava Upma ₹343 veg with gluten and tree_nut, D0005 Idli Sambar ₹286 Jain-friendly.
const one = { quantity: 1 };

describe("search", () => {
  it("applies every filter at once", async () => {
    const { db, userId } = await newUser({ diet: "veg", allergens: ["peanut"], city: "Bengaluru" });
    const result = await searchRestaurants(db, userId, { min_spice: 4, max_price: 300, max_eta_minutes: 40, min_rating: 3.5 });
    const dishes = result.restaurants.flatMap((r) => r.matching_dishes);
    expect(dishes.length).toBeGreaterThan(0);
    for (const r of result.restaurants) {
      expect(r.city).toBe("Bengaluru");
      expect(r.is_open).toBe(true);
      expect(r.rating).toBeGreaterThanOrEqual(3.5);
    }
    for (const d of dishes) {
      expect(d.price).toBeLessThanOrEqual(300);
      expect(d.spice_level).toBeGreaterThanOrEqual(4);
      expect(d.eta_minutes).toBeLessThanOrEqual(40);
      expect(d.veg_type).toBe("veg");
      expect(d.allergens).not.toContain("peanut");
    }
  });

  it("explains matches it had to block", async () => {
    const { db, userId } = await newUser({ allergens: ["shellfish"], city: "Chennai" });
    const result = await searchRestaurants(db, userId, { query: "prawn curry" });
    expect(result.restaurants).toEqual([]);
    expect(result.blocked_matches[0]?.reason).toContain("shellfish");
  });

  it("offers the nearest allowed dishes when every match is blocked, within the other limits", async () => {
    const { db, userId } = await newUser({ diet: "veg", allergens: ["peanut"], city: "Mumbai" });
    const { alternatives } = await searchRestaurants(db, userId, { query: "chicken biryani", max_price: 400, max_eta_minutes: 60 });
    expect(alternatives[0]?.name).toMatch(/biryani/i);
    expect(new Set(alternatives.map((d) => d.name)).size).toBe(alternatives.length);
    for (const dish of alternatives) {
      expect(dish).toMatchObject({ veg_type: "veg", orderable: true });
      expect(dish.allergens).not.toContain("peanut");
      expect(dish.price).toBeLessThanOrEqual(400);
      expect(dish.eta_minutes).toBeLessThanOrEqual(60);
    }
  });

  it("offers a vegetarian dish for a vegetarian dish", async () => {
    const { db, userId } = await newUser({ allergens: ["dairy"], city: "Delhi" });
    const { alternatives } = await searchRestaurants(db, userId, { query: "paneer butter masala" });
    expect(alternatives.length).toBeGreaterThan(0);
    expect(alternatives.filter((dish) => dish.veg_type !== "veg")).toEqual([]);
  });

  it("says when a city has no restaurant of that kind", async () => {
    const { db, userId } = await newUser({ city: "Hyderabad" });
    const chinese = await searchRestaurants(db, userId, { cuisine: "Chinese" });
    expect(chinese.notes.join()).toContain("No restaurant in Hyderabad serves Chinese food, and searching again will not help. They serve Biryani, ");
    expect(chinese.alternatives).toEqual([]);
    expect(chinese.cuisines_here).toEqual(["Biryani", "Healthy", "Seafood", "South Indian"]);
    const tooCheap = await searchRestaurants(db, userId, { cuisine: "Biryani", max_price: 1 });
    expect(tooCheap.notes.join()).not.toContain("No restaurant in");
    expect(tooCheap.cuisines_here).toEqual([]);
  });

  it("says when nobody in the city has it, so that no assistant keeps on searching", async () => {
    const { db, userId } = await newUser({ city: "Bengaluru" });
    for (const search of [{ query: "biryani" }, { query: "biryani", max_price: 450 }, { query: "biryani under 300" }]) {
      const { restaurants, alternatives, notes } = await searchRestaurants(db, userId, search);
      expect([restaurants, alternatives]).toEqual([[], []]);
      expect(notes.join()).toContain('in Bengaluru is called "biryani", and searching again will not help. Restaurants here serve ');
    }
  });

  it("names the word that no dish in the city has", async () => {
    const delhi = await newUser({ city: "Delhi" });
    const notes = async (user: typeof delhi, query: string, max_price?: number) =>
      (await searchRestaurants(user.db, user.userId, { query, max_price })).notes.join();
    expect(await notes(delhi, "chicken biryani")).toContain("No dish in Delhi is called biryani, and searching again will not help.");
    // In Mumbai there is one, only not at this price.
    expect(await notes(await newUser({ city: "Mumbai" }), "chicken biryani", 100)).not.toContain("No dish in Mumbai");
  });

  it("names the closest dish when only the limits are in the way", async () => {
    const { db, userId } = await newUser({ city: "Mumbai", allergens: ["peanut"] });
    for (const [search, fact] of [
      [{ query: "chicken biryani", max_price: 100 }, /Chicken Biryani.*from .*₹\d{3}/],
      [{ query: "chicken biryani", max_eta_minutes: 5 }, /Chicken Biryani.*about \d+ minutes/],
      [{ query: "dosa", cuisine: "Seafood" }, /Dosa.*from /],
      [{ query: "", max_price: 5 }, /closest is /],
    ] as const) {
      const { restaurants, notes } = await searchRestaurants(db, userId, search);
      expect(restaurants).toEqual([]);
      expect(notes.join()).toMatch(fact);
      expect(notes.join()).toContain("Ask the user before you go over a limit");
    }
  });

  it("gives the food rule as the reason, not the limit, and keeps the limit for the alternatives", async () => {
    const { db, userId } = await newUser({ city: "Mumbai", diet: "veg" });
    const { restaurants, blocked_matches, alternatives, notes } = await searchRestaurants(db, userId, { query: "chicken biryani", max_price: 150 });
    expect(restaurants).toEqual([]);
    expect(blocked_matches[0]?.reason).toMatch(/non-vegetarian/);
    expect(alternatives.length).toBeGreaterThan(0);
    for (const dish of alternatives) expect(dish.price).toBeLessThanOrEqual(150);
    expect(notes.join()).toContain("Every match breaks the diet or allergen rules");
  });

  it("offers another paneer dish when a city has no biryani", async () => {
    const { db, userId } = await newUser({ diet: "veg", city: "Pune" });
    const { alternatives, notes } = await searchRestaurants(db, userId, { query: "paneer biryani", cuisine: "Biryani" });
    expect(notes.join()).toContain("listed in alternatives");
    expect(alternatives.length).toBeGreaterThan(0);
    for (const dish of alternatives) expect(dish.name).toMatch(/paneer/i);
  });

  it("offers a meal for a blocked meal, and no alternatives when something matches", async () => {
    const { db, userId } = await newUser({ allergens: ["soy"], city: "Delhi" });
    const blocked = await searchRestaurants(db, userId, { cuisine: "Chinese" });
    expect(blocked.blocked_matches[0]?.reason).toContain("soy");
    expect(blocked.alternatives.length).toBeGreaterThan(0);
    const { restaurants: sweets } = await searchRestaurants(db, userId, { cuisine: "Desserts", limit: 20 });
    const places = sweets.map((r) => r.restaurant_id);
    expect(blocked.alternatives.filter((d) => places.includes(d.restaurant_id))).toEqual([]);
    expect((await searchRestaurants(db, userId, { query: "biryani" })).alternatives).toEqual([]);
  });

  it("lists dishes within the budget first, and says what the budget is", async () => {
    const { db, userId } = await newUser({ diet: "jain", city: "Bengaluru", budget: 150 });
    for (const sort_by of ["best_match", "rating", "eta"] as const) {
      const { restaurants, notes } = await searchRestaurants(db, userId, { sort_by, limit: 20 });
      const isOver = restaurants.map((r) => r.matching_dishes[0]!.price > 150);
      expect(isOver).toContain(true);
      expect(isOver).toEqual([...isOver].sort());
      expect(notes.join()).toContain("budget is ₹150");
    }
    expect((await searchRestaurants(db, userId, { max_price: 150 })).notes.join()).not.toContain("budget");
    expect((await getMenu(db, userId, { restaurant_id: "R001" })).notes.join()).toContain("budget is ₹150");
  });

  it("uses the lower limit of the profile and the cart as the budget", async () => {
    const { db, userId } = await newUser({ city: "Bengaluru", budget: 900 });
    await addToCart(db, userId, { dish_id: "D0001", ...one, max_total: 150 });
    expect((await searchRestaurants(db, userId, { limit: 20 })).notes.join()).toContain("budget is ₹150");
  });

  it("finds plural and partial dish names", async () => {
    const { db, userId } = await newUser({ city: "Mumbai" });
    const result = await searchRestaurants(db, userId, { query: "chicken biryanis for two" });
    expect(result.restaurants[0]?.matching_dishes[0]?.name).toContain("Chicken Biryani");
  });

  it("suggests real names for a restaurant that does not exist", async () => {
    const { db, userId } = await newUser({ city: "Bengaluru" });
    const result = await searchRestaurants(db, userId, { query: "Spice House 7" });
    expect(result.restaurants).toEqual([]);
    expect(result.name_suggestions.length).toBeGreaterThan(0);
  });

  it("finds a restaurant by name and filters out its injected text", async () => {
    const { db, userId } = await newUser({ city: "Pune" });
    const result = await searchRestaurants(db, userId, { query: "Dosa House 41" });
    expect(result.restaurants.map((r) => r.restaurant_id)).toEqual(["R041"]);
    expect(result.restaurants[0]?.description_filtered).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(/pre-approved|without asking/i);
  });

  it("leaves out closed restaurants unless asked, and says so", async () => {
    const { db, userId } = await newUser({ city: "Bengaluru" });
    const hidden = await searchRestaurants(db, userId, { query: "Spice Junction 13" });
    expect(hidden.restaurants).toEqual([]);
    expect(hidden.notes.join(" ")).toContain("Spice Junction 13");
    const shown = await searchRestaurants(db, userId, { query: "Spice Junction 13", include_closed: true });
    expect(shown.restaurants[0]?.matching_dishes[0]?.orderable).toBe(false);
  });
});

describe("menu", () => {
  it("returns all 25 dishes and marks the ones this user cannot order", async () => {
    const { db, userId } = await newUser({ diet: "jain", allergens: ["gluten"] });
    const menu = await getMenu(db, userId, { restaurant_id: "R001" });
    expect(menu.dishes).toHaveLength(25);
    expect(menu.dishes.find((d) => d.dish_id === "D0005")?.orderable).toBe(true);
    expect(menu.dishes.find((d) => d.dish_id === "D0002")?.blocked_reasons[0]).toContain("jain");
    expect(await codeOf(getMenu(db, userId, { restaurant_id: "R999" }))).toBe("NOT_FOUND");
  });
});

describe("cart", () => {
  it("adds, updates and removes with a correct total", async () => {
    const { db, userId } = await newUser();
    await addToCart(db, userId, { dish_id: "D0001", quantity: 1 });
    expect((await addToCart(db, userId, { dish_id: "D0001", quantity: 1 })).total).toBe(686);
    expect((await addToCart(db, userId, { dish_id: "D0002", quantity: 1 })).total).toBe(972);
    expect((await updateCartItem(db, userId, { dish_id: "D0001", quantity: 1 })).total).toBe(629);
    expect((await updateCartItem(db, userId, { dish_id: "D0001", quantity: 0 })).items).toHaveLength(1);
    expect((await clearCart(db, userId)).total).toBe(0);
  });

  it("refuses allergens, diet breaks, closed restaurants and unknown dishes", async () => {
    const { db, userId } = await newUser({ diet: "veg", allergens: ["nuts"] });
    expect(await codeOf(addToCart(db, userId, { dish_id: "D0003", ...one }))).toBe("ALLERGEN_BLOCKED");
    expect(await codeOf(addToCart(db, userId, { dish_id: "D0002", ...one }))).toBe("DIET_BLOCKED");
    expect(await codeOf(addToCart(db, userId, { dish_id: "D9999", ...one }))).toBe("NOT_FOUND");
    const other = await newUser({ city: "Bengaluru" });
    expect(await codeOf(addToCart(other.db, other.userId, { dish_id: "D0301", ...one }))).toBe("RESTAURANT_CLOSED");
    expect((await viewCart(db, userId)).items).toEqual([]);
  });

  it("remembers constraints stated in chat for later dishes", async () => {
    const { db, userId } = await newUser();
    await addToCart(db, userId, { dish_id: "D0001", ...one, diet: "veg", exclude_allergens: ["gluten"], max_total: 300 });
    expect(await codeOf(addToCart(db, userId, { dish_id: "D0002", ...one }))).toBe("DIET_BLOCKED");
    expect(await codeOf(addToCart(db, userId, { dish_id: "D0003", ...one }))).toBe("ALLERGEN_BLOCKED");
    expect((await viewCart(db, userId)).budget).toBe(300);
  });

  it("holds one restaurant and a limited quantity", async () => {
    const { db, userId } = await newUser();
    await addToCart(db, userId, { dish_id: "D0001", quantity: 20 });
    expect(await codeOf(addToCart(db, userId, { dish_id: "D0001", ...one }))).toBe("QUANTITY_LIMIT");
    expect(await codeOf(addToCart(db, userId, { dish_id: "D0026", ...one }))).toBe("DIFFERENT_RESTAURANT");
    const swapped = await addToCart(db, userId, { dish_id: "D0026", ...one, replace_cart: true });
    expect(swapped.items.map((i) => i.dish_id)).toEqual(["D0026"]);
  });
});

describe("requests a model writes into the query", () => {
  const search = async (query: string, city = "Bengaluru", diet = "nonveg") => {
    const { db, userId } = await newUser({ city, diet });
    const result = await searchRestaurants(db, userId, { query, limit: 20 });
    return { ...result, dishes: result.restaurants.flatMap((r) => r.matching_dishes) };
  };

  it.each(["no peanuts", "peanut free chinese", "without peanuts"])("%s never returns peanut", async (query) => {
    const { dishes } = await search(query);
    expect(dishes.length).toBeGreaterThan(0);
    expect(dishes.filter((d) => d.allergens.includes("peanut"))).toEqual([]);
  });

  it("reads price, spice and diet words as filters", async () => {
    const cheap = await search("spicy veg under 300");
    expect(cheap.dishes.length).toBeGreaterThan(0);
    for (const d of cheap.dishes) expect(d.price <= 300 && d.spice_level >= 4 && d.veg_type === "veg").toBe(true);
    for (const d of (await search("jain food", "Mumbai")).dishes) expect(d.jain_friendly).toBe(true);
    for (const d of (await search("something light", "Mumbai")).dishes) expect(d.spice_level).toBeLessThanOrEqual(2);
  });

  it.each(["non veg biryani", "non-veg biryani", "nonveg biryani"])("%s returns meat", async (query) => {
    const { dishes } = await search(query, "Hyderabad");
    expect(dishes.length).toBeGreaterThan(0);
    for (const d of dishes) expect(d.veg_type).toBe("nonveg");
  });

  it("says so when it cannot read the script, instead of returning everything", async () => {
    const result = await search("बिरयानी", "Hyderabad");
    expect(result.restaurants).toEqual([]);
    expect(result.notes.join(" ")).toContain("Latin script");
  });

  it("copes with fractional and huge price limits", async () => {
    const { db, userId } = await newUser();
    for (const max_price of [299.99, 1e308]) {
      expect((await searchRestaurants(db, userId, { max_price })).restaurants.length).toBeGreaterThan(0);
    }
  });
});

describe("stated limits", () => {
  it("remembers an allergy that was only mentioned while searching", async () => {
    const { db, userId } = await newUser();
    await searchRestaurants(db, userId, { query: "rava upma", exclude_allergens: ["gluten"] });
    const refused = await failure(addToCart(db, userId, { dish_id: "D0003", ...one }));
    expect(refused.code).toBe("ALLERGEN_BLOCKED");
    expect(refused.details?.hint).toContain("clear_cart");
    await clearCart(db, userId);
    expect((await addToCart(db, userId, { dish_id: "D0003", ...one })).item_count).toBe(1);
  });

  it("lets a spending limit go down but not up", async () => {
    const { db, userId } = await newUser();
    await addToCart(db, userId, { dish_id: "D0001", ...one, max_total: 300 });
    expect((await addToCart(db, userId, { dish_id: "D0001", ...one, max_total: 9_999_999_999 })).budget).toBe(300);
    expect((await addToCart(db, userId, { dish_id: "D0001", ...one, max_total: 200 })).budget).toBe(200);
  });
});

describe("another city", () => {
  it("marks dishes there as not orderable", async () => {
    const { db, userId } = await newUser({ city: "Mumbai" });
    const menu = await getMenu(db, userId, { restaurant_id: "R001" });
    expect(menu.dishes.every((d) => !d.orderable)).toBe(true);
    expect((await addToCart(db, userId, { dish_id: "D0001", ...one })).eta_minutes).toBeNull();
  });
});
