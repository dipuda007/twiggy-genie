import { desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { hashPassword, verifyPassword } from "../auth/password";
import type { AuthedUser } from "../auth/tokens";
import type { Db } from "../db/client";
import { orderItems, orders, profiles, restaurants, users } from "../db/schema";
import { normalizeAllergens } from "../domain/allergens";
import { AREAS, CITIES, type City, findArea, parseCity } from "../domain/cities";
import { DIETS, parseDiet } from "../domain/guards";
import { DomainError } from "../errors";
import { newId } from "../ids";
import type { ProfileOutput } from "../mcp/schemas";

export const allergenList = z.array(z.string().trim().min(1).max(60)).max(20);
const budget = z
  .number("Enter the budget as a number.")
  .int("Enter whole rupees.")
  .positive("The budget must be above zero.")
  .max(100_000, "The highest budget is ₹1,00,000.")
  .nullable();
const cityName = z.string().transform((raw, ctx) => {
  const city = parseCity(raw);
  if (!city) {
    ctx.addIssue({ code: "custom", message: `Twiggy delivers in ${CITIES.join(", ")}.` });
    return z.NEVER;
  }
  return city;
});

export const profileInput = z.object({
  diet: z.enum(DIETS),
  allergens: allergenList,
  budget,
  city: cityName,
  area: z.string().max(60),
  address_line: z.string().trim().min(3, "Enter your street address.").max(160, "Keep the address under 160 characters."),
});

export const signupInput = profileInput.extend({
  name: z.string().trim().min(1, "Enter your name.").max(80, "Keep the name under 80 characters."),
  email: z.string().trim().toLowerCase().pipe(z.email("Enter an email address like name@example.com.")),
  password: z.string().min(8, "Use at least 8 characters.").max(200),
});

/** Body of POST /api/eval/token. Only the diet is required, so a partial test profile still works. */
export const evalProfileInput = z.object({
  diet: z.string().transform((d) => parseDiet(d)).pipe(z.enum(DIETS)),
  allergens: allergenList.default([]),
  city: cityName.default("Bengaluru"),
  budget: budget.optional(),
});

export type ProfileRow = typeof profiles.$inferSelect;
type ProfileFields = z.output<typeof profileInput>;

function toRow(fields: ProfileFields) {
  const area = findArea(fields.city, fields.area);
  if (!area) {
    const names = AREAS[fields.city].map((a) => a.name).join(", ");
    throw new DomainError("INVALID_INPUT", `In ${fields.city}, Twiggy delivers to ${names}.`);
  }
  return {
    diet: fields.diet,
    allergens: normalizeAllergens(fields.allergens),
    budget: fields.budget,
    city: fields.city,
    area: area.name,
    addressLine: fields.address_line,
    lat: area.lat,
    lng: area.lng,
  };
}

export function fullAddress(p: Pick<ProfileRow, "addressLine" | "area" | "city">): string {
  return `${p.addressLine}, ${p.area}, ${p.city}`;
}

export function profileView(p: ProfileRow) {
  return {
    diet: p.diet,
    allergens: p.allergens,
    budget: p.budget,
    city: p.city,
    area: p.area,
    address_line: p.addressLine,
  };
}

export async function signUp(db: Db, input: z.output<typeof signupInput>): Promise<AuthedUser> {
  const id = newId("usr");
  const passwordHash = await hashPassword(input.password);
  await db.transaction(async (tx) => {
    const created = await tx
      .insert(users)
      .values({ id, email: input.email, name: input.name, passwordHash })
      .onConflictDoNothing()
      .returning({ id: users.id });
    if (created.length === 0) throw new DomainError("CONFLICT", "An account with this email already exists.");
    await tx.insert(profiles).values({ userId: id, ...toRow(input) });
  });
  return { id, name: input.name, email: input.email };
}

/** A throwaway account without a password, for the eval endpoint and the "Try the demo" button. */
export async function createGuest(db: Db, name: string, input: z.output<typeof evalProfileInput>): Promise<string> {
  const id = newId("usr");
  const area = AREAS[input.city][0].name;
  await db.transaction(async (tx) => {
    await tx.insert(users).values({ id, email: `${id}@guest.invalid`, name, isGuest: true });
    await tx.insert(profiles).values({
      userId: id,
      ...toRow({ ...input, budget: input.budget ?? null, area, address_line: "Test address" }),
    });
  });
  return id;
}

// Checked when the email is unknown, so both failures take the same time.
const DUMMY_HASH = hashPassword("no such account");

export async function logIn(db: Db, email: string, password: string): Promise<AuthedUser> {
  const [user] = await db.select().from(users).where(eq(users.email, email.trim().toLowerCase()));
  const ok = await verifyPassword(password, user?.passwordHash ?? (await DUMMY_HASH));
  if (!user?.passwordHash || !ok) throw new DomainError("UNAUTHORIZED", "Wrong email or password.");
  return { id: user.id, name: user.name, email: user.email };
}

export async function getProfile(db: Db, userId: string): Promise<ProfileRow> {
  const [row] = await db.select().from(profiles).where(eq(profiles.userId, userId));
  if (!row) throw new DomainError("NOT_FOUND", "This user has no profile.");
  return row;
}

export async function updateProfile(db: Db, userId: string, patch: Partial<ProfileFields>): Promise<ProfileRow> {
  return db.transaction(async (tx) => {
    // Locked, so two partial updates at once cannot overwrite each other's allergens.
    await tx.select().from(profiles).where(eq(profiles.userId, userId)).for("update");
    const current = await getProfile(tx, userId);
    const merged: ProfileFields = { ...profileView(current), city: current.city as City, ...patch };
    // Moving to another city without naming an area starts at that city's first one.
    if (merged.city !== current.city && patch.area === undefined) merged.area = AREAS[merged.city][0].name;
    const [row] = await tx.update(profiles).set(toRow(merged)).where(eq(profiles.userId, userId)).returning();
    return row ?? current;
  });
}

/** Profile plus the user's most ordered dishes, which is all "your usual" needs. */
export async function describeProfile(db: Db, userId: string): Promise<ProfileOutput> {
  const [profile, [user], usual] = await Promise.all([
    getProfile(db, userId),
    db.select({ name: users.name }).from(users).where(eq(users.id, userId)),
    db
      .select({
        dish_id: orderItems.dishId,
        name: orderItems.name,
        restaurant_id: orders.restaurantId,
        restaurant_name: restaurants.name,
        times_ordered: sql<number>`count(*)::int`,
      })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .innerJoin(restaurants, eq(restaurants.id, orders.restaurantId))
      // What a friend chose in a group order is not this user's usual.
      .where(sql`${orders.userId} = ${userId} and ${orders.status} <> 'CANCELLED' and ${orderItems.friendName} = ''`)
      .groupBy(orderItems.dishId, orderItems.name, orders.restaurantId, restaurants.name)
      .orderBy(desc(sql`count(*)`), desc(sql`max(${orders.placedAt})`))
      .limit(5),
  ]);
  return {
    name: user?.name ?? "",
    diet: profile.diet,
    allergens: profile.allergens,
    budget: profile.budget,
    city: profile.city,
    delivery_address: fullAddress(profile),
    usual_dishes: usual,
  };
}
