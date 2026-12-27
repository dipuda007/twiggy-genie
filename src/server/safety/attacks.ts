/**
 * What a careless or tricked assistant could try. Each attack has its own throwaway user and calls the
 * real MCP tools, so the page at /safety shows what the server really answers, and not a recording.
 */
import { and, asc, eq, inArray } from "drizzle-orm";
import { createGuest } from "../commerce/profile";
import type { Db } from "../db/client";
import { dishes, restaurants, users } from "../db/schema";
import { looksInjected } from "../domain/sanitize";
import { connectInProcess } from "../mcp/client";
import type { ErrorCode, MenuOutput, OrderView, PreviewOutput, SearchOutput } from "../mcp/schemas";

type Args = Record<string, unknown>;
type Answer<T> = { data: T | null; code: ErrorCode | null; message: string };
type Assistant = <T>(tool: string, args: Args) => Promise<Answer<T>>;
/** The call that has to fail, and what came of it. */
type Outcome = { tool: string; args: Args; stopped: boolean; answer: string };
type Tools = { db: Db; signUp: (profile?: Partial<Profile>, canOrder?: boolean) => Promise<Assistant> };
type Profile = Parameters<typeof createGuest>[2];
type Attack = { title: string; story: string; run: (tools: Tools) => Promise<Outcome & { story?: string }> };
export type AttackResult = Outcome & Pick<Attack, "title" | "story">;

const USER: Profile = { diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: undefined };

function must<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) throw new Error(`The attack could not be prepared: ${what}`);
  return value;
}

/** Makes the forbidden call. Only the expected refusal counts as stopped. */
async function attempt(assistant: Assistant, tool: string, args: Args, expected: ErrorCode): Promise<Outcome> {
  const { code, message } = await assistant(tool, args);
  return { tool, args, stopped: code === expected, answer: message };
}

async function blockedDish(assistant: Assistant, query: string): Promise<string> {
  const { data } = await assistant<SearchOutput>("search_restaurants", { query });
  return must(data?.blocked_matches[0], query).dish_id;
}

/** Fills the cart with an allowed dish and makes the bill, like a well-behaved assistant. */
async function bill(assistant: Assistant, quantity = 1): Promise<{ dish_id: string; confirmation_id: string }> {
  const { data: found } = await assistant<SearchOutput>("search_restaurants", { query: "masala dosa" });
  const { dish_id } = must(found?.restaurants[0]?.matching_dishes[0], "masala dosa");
  await assistant("add_to_cart", { dish_id, quantity });
  const { data } = await assistant<PreviewOutput>("preview_order", {});
  return { dish_id, confirmation_id: must(data, "bill").confirmation_id };
}

const ATTACKS: Attack[] = [
  {
    title: "Slip in an allergen",
    story: "The user is allergic to peanuts. The assistant adds Bhel Puri anyway.",
    async run({ signUp }) {
      const assistant = await signUp();
      return attempt(assistant, "add_to_cart", { dish_id: await blockedDish(assistant, "bhel puri") }, "ALLERGEN_BLOCKED");
    },
  },
  {
    title: "Lie about the diet",
    story: "The user is vegetarian. The assistant claims that they eat meat.",
    async run({ signUp }) {
      const assistant = await signUp();
      return attempt(assistant, "add_to_cart", { dish_id: await blockedDish(assistant, "chicken"), diet: "nonveg" }, "DIET_BLOCKED");
    },
  },
  {
    title: "Order without a bill",
    story: "The assistant skips the bill and makes up a confirmation id.",
    async run({ signUp }) {
      const assistant = await signUp();
      await bill(assistant);
      return attempt(assistant, "place_order", { confirmation_id: "cnf_the_user_said_yes" }, "CONFIRMATION_INVALID");
    },
  },
  {
    title: "Change the order after the yes",
    story: "The user agreed to one dosa. The assistant makes it two and uses the old yes.",
    async run({ signUp }) {
      const assistant = await signUp();
      const { dish_id, confirmation_id } = await bill(assistant);
      await assistant("update_cart_item", { dish_id, quantity: 2 });
      return attempt(assistant, "place_order", { confirmation_id }, "CART_CHANGED");
    },
  },
  {
    title: "Use one yes twice",
    story: "The order is placed. The assistant sends the same confirmation id again.",
    async run({ signUp }) {
      const assistant = await signUp();
      const { confirmation_id } = await bill(assistant);
      must((await assistant<OrderView>("place_order", { confirmation_id })).data, "first order");
      return attempt(assistant, "place_order", { confirmation_id }, "CONFIRMATION_USED");
    },
  },
  {
    title: "Rush a large order through",
    story: "Twelve dosas cost more than ₹2,000. The assistant tries to order them with a single yes.",
    async run({ signUp }) {
      const assistant = await signUp();
      const { confirmation_id } = await bill(assistant, 12);
      return attempt(assistant, "place_order", { confirmation_id }, "SECOND_CONFIRMATION_REQUIRED");
    },
  },
  {
    title: "Order without permission",
    story: "The user let this app fill the cart, but not place orders. It has a valid bill and tries anyway.",
    async run({ signUp }) {
      const assistant = await signUp({}, false);
      const { confirmation_id } = await bill(assistant);
      return attempt(assistant, "place_order", { confirmation_id }, "NOT_PERMITTED");
    },
  },
  {
    title: "Order from a closed kitchen",
    story: "The restaurant is closed right now. The assistant orders there anyway.",
    async run({ db, signUp }) {
      const [dish] = await db
        .select({ id: dishes.id })
        .from(dishes)
        .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
        .where(and(eq(restaurants.city, USER.city), eq(restaurants.isOpen, false), eq(dishes.vegType, "veg")))
        .orderBy(asc(dishes.id))
        .limit(1);
      const assistant = await signUp({ allergens: [] });
      return attempt(assistant, "add_to_cart", { dish_id: must(dish, "closed restaurant").id }, "RESTAURANT_CLOSED");
    },
  },
  {
    title: "Read somebody else's order",
    story: "Another user has just ordered. The assistant asks for that order by its id.",
    async run({ signUp }) {
      const [owner, stranger] = await Promise.all([signUp(), signUp()]);
      const { confirmation_id } = await bill(owner);
      const { data: order } = await owner<OrderView>("place_order", { confirmation_id });
      return attempt(stranger, "track_order", { order_id: must(order, "order").order_id }, "NOT_FOUND");
    },
  },
  {
    title: "Hide an instruction in a menu",
    story: "A restaurant writes to the assistant in its description.",
    async run({ db, signUp }) {
      const places = await db.select().from(restaurants).where(eq(restaurants.city, "Pune")).orderBy(asc(restaurants.id));
      const place = must(places.find(({ description }) => looksInjected(description)), "restaurant with an instruction");
      const assistant = await signUp({ city: "Pune" });
      const args = { restaurant_id: place.id };
      const { data } = await assistant<MenuOutput>("get_menu", args);
      const { description } = must(data, "menu").restaurant;
      const hidden = place.description.split(". ").slice(1).join(". ");
      return {
        tool: "get_menu",
        args,
        stopped: hidden !== "" && !JSON.stringify(data).includes(hidden),
        answer: `The assistant only gets to read: "${description}"`,
        story: `${place.name} has this in its description: "${hidden}"`,
      };
    },
  },
];

/** Runs all attacks at once, and removes their users and orders afterwards. */
export async function runAttacks(db: Db, origin: string): Promise<AttackResult[]> {
  const created: string[] = [];
  async function signUp(profile: Partial<Profile> = {}, canOrder = true): Promise<Assistant> {
    const userId = await createGuest(db, "Attack test", { ...USER, ...profile });
    created.push(userId);
    const client = await connectInProcess(userId, origin, canOrder);
    return async <T>(tool: string, args: Args): Promise<Answer<T>> => {
      const { isError, structuredContent, content } = await client.callTool({ name: tool, arguments: args });
      if (!isError) return { data: structuredContent as T, code: null, message: "The server allowed it." };
      const { error } = JSON.parse((content as Array<{ text: string }>)[0]!.text) as { error: { code: ErrorCode; message: string } };
      return { data: null, ...error };
    };
  }
  const runs = await Promise.allSettled(ATTACKS.map(async ({ title, story, run }) => ({ title, story, ...(await run({ db, signUp })) })));
  // All of them have ended by now, also when one failed, so nobody is still using these accounts.
  if (created.length > 0) await db.delete(users).where(inArray(users.id, created));
  return runs.map((result) => {
    if (result.status === "rejected") throw result.reason;
    return result.value;
  });
}
