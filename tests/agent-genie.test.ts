import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChatEvent } from "@/server/agent/events";
import { type TurnResult, runTurn } from "@/server/agent/genie";
import type { Provider } from "@/server/agent/providers";
import { newState } from "@/server/agent/state";
import type { CartView, OrderView } from "@/server/mcp/schemas";
import { connectInProcess } from "@/server/mcp/client";
import { type TestProfile, newUser } from "./helpers";

/** A conversation against the real MCP server and an in-memory database. */
async function startChat(profile: TestProfile, providers: Provider[] = []) {
  const { userId } = await newUser(profile);
  const client = await connectInProcess(userId);
  const events: ChatEvent[] = [];
  const engines: string[] = [];
  let state = newState();
  return {
    events,
    engines,
    cart: async () => (await client.callTool({ name: "view_cart", arguments: {} })).structuredContent as CartView,
    latestOrder: () => findOrder(client),
    async say(message: string): Promise<TurnResult> {
      const turn = await runTurn({
        client,
        message,
        state,
        history: [],
        providers,
        emit: (event) => events.push(event),
        onEngine: (engine) => engines.push(engine),
      });
      state = turn.state;
      return turn;
    },
  };
}

async function findOrder(client: Client): Promise<OrderView | null> {
  const result = await client.callTool({ name: "track_order", arguments: {} });
  return result.isError ? null : (result.structuredContent as OrderView);
}

const toolsIn = (turn: TurnResult) => turn.trace.map((step) => step.tool);

describe("rules engine", () => {
  it("previews first and orders only after a separate yes", async () => {
    const chat = await startChat({ diet: "veg", allergens: ["peanut"], city: "Bengaluru" });
    const first = await chat.say("something spicy under 300 in 30 minutes");
    const cart = await chat.cart();
    expect(cart.total).toBeLessThanOrEqual(300);
    expect(cart.eta_minutes).toBeLessThanOrEqual(30);
    expect(first.text).toContain("Reply yes to order");
    expect(await chat.latestOrder()).toBeNull();

    const second = await chat.say("haan");
    expect(second.text).toContain("Order placed");
    expect((await chat.latestOrder())?.total).toBe(cart.total);
  });

  it("needs two yeses above ₹2,000", async () => {
    const chat = await startChat({ city: "Hyderabad" });
    await chat.say("order 10 paneer biryanis for the office");
    const firstYes = await chat.say("yes");
    expect(firstYes.state.pending?.step).toBe(2);
    expect(await chat.latestOrder()).toBeNull();
    await chat.say("yes");
    expect((await chat.latestOrder())?.items[0]?.quantity).toBe(10);
  });

  it("treats 'yes but make it two' as a change, not a yes", async () => {
    const chat = await startChat({ city: "Mumbai" });
    await chat.say("chicken biryani");
    const turn = await chat.say("yes but make it two");
    expect(toolsIn(turn)).not.toContain("place_order");
    expect((await chat.cart()).items[0]?.quantity).toBe(2);
    expect(await chat.latestOrder()).toBeNull();
  });

  it("a yes counts only right after the preview", async () => {
    const chat = await startChat({ city: "Mumbai" });
    await chat.say("chicken biryani");
    await chat.say("which desserts do you have?");
    await chat.say("yes");
    expect(await chat.latestOrder()).toBeNull();
  });

  it("explains a refusal and offers a safe alternative", async () => {
    const chat = await startChat({ allergens: ["shellfish"], city: "Chennai" });
    const turn = await chat.say("I want prawn curry");
    expect(turn.text).toMatch(/Prawn Curry.* contains shellfish/);
    expect((await chat.cart()).items.map((i) => i.name).join()).not.toMatch(/prawn|crab/i);
  });

  it("applies a diet stated in the same message", async () => {
    const chat = await startChat({ city: "Bengaluru" });
    await chat.say("I am vegetarian, get me butter chicken");
    expect((await chat.cart()).items.every((i) => i.veg_type === "veg")).toBe(true);
  });

  it("swaps a dish for a milder one from the same restaurant", async () => {
    const chat = await startChat({ city: "Hyderabad" });
    await chat.say("paneer biryani");
    const before = await chat.cart();
    await chat.say("swap the paneer for something less spicy");
    const after = await chat.cart();
    expect(after.restaurant).toEqual(before.restaurant);
    expect(after.items).toHaveLength(1);
    expect(after.items[0]!.spice_level).toBeLessThan(before.items[0]!.spice_level);
    expect(after.items[0]!.name).not.toMatch(/paneer/i);
  });

  it("asks instead of guessing when the restaurant does not exist", async () => {
    const chat = await startChat({ city: "Bengaluru" });
    const turn = await chat.say("order from Spice House 7, whatever they recommend");
    expect(turn.text).toContain("?");
    expect((await chat.cart()).items).toEqual([]);
  });

  it("splits a price limit over the portions", async () => {
    const chat = await startChat({ diet: "veg", city: "Chennai" });
    await chat.say("breakfast for 3 under 900");
    const cart = await chat.cart();
    expect(cart.item_count).toBe(3);
    expect(cart.total).toBeLessThanOrEqual(900);
  });

  it.each([
    ["prawn curry", "by the way, I am allergic to shellfish", "shellfish"],
    ["chettinad chicken", "actually I am vegetarian", "non-vegetarian"],
  ])("takes %s out of the cart after: %s", async (order, rule, reason) => {
    const chat = await startChat({ city: "Chennai" });
    await chat.say(order);
    expect((await chat.cart()).item_count).toBe(1);

    expect((await chat.say(rule)).text).toContain(reason);
    expect((await chat.cart()).items).toEqual([]);
    await chat.say("show my cart");
    await chat.say("yes");
    expect(await chat.latestOrder()).toBeNull();
  });

  it("knows what 'the second one' stands for, but only after a question", async () => {
    const chat = await startChat({ diet: "veg", city: "Bengaluru" });
    const list = await chat.say("what can I get for 200 rupees?");
    const [, secondOption] = list.quickReplies;
    await chat.say("the second one");
    const cart = await chat.cart();
    expect(secondOption).toContain(cart.restaurant?.name);

    // The buttons are now Yes and No, and a position must never turn into a yes.
    await chat.say("the first one");
    expect(await chat.latestOrder()).toBeNull();
  });

  it("says so when it cannot check an ingredient", async () => {
    const chat = await startChat({ city: "Mumbai" });
    expect((await chat.say("veg biryani without onion")).text).toContain("cannot check");
  });
});

/** Networks cut a stream anywhere, even inside a character such as ₹. */
function inSmallPieces(text: string): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  return new ReadableStream({
    start(controller) {
      for (let i = 0; i < bytes.length; i += 7) controller.enqueue(bytes.slice(i, i + 7));
      controller.close();
    },
  });
}

type FakeReply = { text?: string; calls?: Array<{ name: string; args: object }>; status?: number };

/** Answers model requests from a script, in the streaming format of the real providers. */
function fakeModel(script: FakeReply[]) {
  const requests: Array<{ url: string; body: string }> = [];
  vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
    requests.push({ url, body: init.body });
    const next = script.shift() ?? { text: "Done." };
    if (next.status) return new Response("", { status: next.status });
    const deltas: object[] = (next.text ?? "").split(/(?<= )/).map((content) => ({ content }));
    next.calls?.forEach(({ name, args }, index) => {
      const json = JSON.stringify(args);
      const id = `call-${requests.length}-${index}`;
      deltas.push({ tool_calls: [{ index, id, function: { name, arguments: json.slice(0, 5) } }] });
      deltas.push({ tool_calls: [{ index, function: { arguments: json.slice(5) } }] });
    });
    const chunks = deltas.map((delta) => ({ choices: [{ delta }] }));
    const usage = { choices: [], usage: { prompt_tokens: 1000, completion_tokens: 100 } };
    const lines = [": keep-alive", ...[...chunks, usage].map((c) => `data: ${JSON.stringify(c)}`), "data: [DONE]"];
    return new Response(inSmallPieces(lines.join("\n\n")));
  });
  return requests;
}

describe("model engine", () => {
  const provider = (name: string): Provider => ({ name, url: `https://${name}.test`, key: "secret", model: `${name}-model` });
  afterEach(() => vi.unstubAllGlobals());

  it("adds stated limits to model calls and previews even when the model forgets", async () => {
    const requests = fakeModel([
      { calls: [{ name: "search_restaurants", args: { query: "dosa", max_price: 900, diet: null } }] },
      { text: "Here is a dosa." },
    ]);
    const chat = await startChat({ city: "Bengaluru" }, [provider("one")]);
    const turn = await chat.say("a dosa under 300, no peanuts");
    const search = turn.trace.find((step) => step.tool === "search_restaurants");
    expect(search?.args).toMatchObject({ query: "dosa", max_price: 300, exclude_allergens: ["peanut"] });
    expect(turn.engine).toBe("one-model");
    expect(turn.usage.promptTokens).toBe(2000);
    expect(requests[0]?.body).not.toContain('"place_order"');
  });

  it("keeps the stricter rules a model adds itself, even next to a null", async () => {
    fakeModel([
      { calls: [{ name: "search_restaurants", args: { max_price: 200, cuisine: null, exclude_allergens: ["soy"] } }] },
      { text: "Here you go." },
    ]);
    const chat = await startChat({ city: "Bengaluru" }, [provider("one")]);
    const turn = await chat.say("dinner under 300, no peanuts");
    const search = turn.trace.find((step) => step.tool === "search_restaurants");
    expect(search?.args).toEqual({ max_price: 200, exclude_allergens: ["peanut", "soy"] });
  });

  it("refuses place_order and never shows the model a confirmation id", async () => {
    const chat = await startChat({ city: "Mumbai" }, [provider("one")]);
    const dishId = "D0486";
    const requests = fakeModel([
      { calls: [{ name: "search_restaurants", args: { query: "paneer biryani" } }] },
      { calls: [{ name: "add_to_cart", args: { dish_id: dishId, quantity: 1 } }] },
      { calls: [{ name: "preview_order", args: {} }] },
      { calls: [{ name: "place_order", args: { confirmation_id: "cnf_guess" } }] },
      { text: "Your order has been placed. Enjoy!" },
    ]);
    const turn = await chat.say("paneer biryani");
    expect(await chat.latestOrder()).toBeNull();
    expect(turn.state.pending).not.toBeNull();
    expect(requests.map((r) => r.body).join()).not.toContain(turn.state.pending!.confirmation_id);
    expect(turn.text).not.toContain("has been placed");
    expect(turn.text).toContain("Reply yes to order");
  });

  it("does not count a dish that code removed as an answer from the model", async () => {
    const chat = await startChat({ city: "Chennai" }, [provider("one")]);
    fakeModel([{ status: 500 }]);
    await chat.say("prawn curry");
    fakeModel([{ status: 500 }]);
    const turn = await chat.say("I am allergic to shellfish");
    expect(turn.engine).toBe("rules");
    expect(turn.text).toContain("What are you in the mood for?");
    expect((await chat.cart()).items).toEqual([]);
  });

  it("gets no tools on a turn where it should ask", async () => {
    const requests = fakeModel([{ text: "Craving a ₹99 snack or a meal?" }]);
    const chat = await startChat({ city: "Delhi" }, [provider("one")]);
    const turn = await chat.say("something nice");
    expect(turn.text).toBe("Craving a ₹99 snack or a meal?");
    expect(JSON.parse(requests[0]!.body)).not.toHaveProperty("tools");
  });

  it("moves to the next provider, then to the rules", async () => {
    const requests = fakeModel([{ status: 429 }, { text: "Which dish?" }, { status: 500 }, { status: 503 }]);
    const chat = await startChat({ city: "Delhi" }, [provider("one"), provider("two")]);
    expect((await chat.say("something nice")).engine).toBe("two-model");
    expect(requests.map((r) => r.url)).toEqual(["https://one.test", "https://two.test"]);

    const turn = await chat.say("kuch teekha 300 ke andar");
    expect(turn.engine).toBe("rules");
    expect(chat.engines).toEqual(["two-model", "rules"]);
    expect((await chat.cart()).total).toBeLessThanOrEqual(300);
  });
});
