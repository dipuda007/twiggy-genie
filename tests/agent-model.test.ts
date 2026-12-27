/** The model engine with a scripted model: what it is given, what is refused, and who takes over. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { adds, fakeModel, provider, startChat, toolsIn } from "./agent-helpers";

afterEach(() => vi.unstubAllGlobals());

const MYSORE_DOSA = "D0001";
const PANEER_BIRYANI = "D0486";
const toolsOffered = (body: string) =>
  (JSON.parse(body) as { tools: Array<{ function: { name: string } }> }).tools.map((tool) => tool.function.name);

describe("limits the model cannot forget", () => {
  it("adds stated limits to its calls and previews even when it does not", async () => {
    const requests = fakeModel([
      { calls: [{ name: "search_restaurants", args: { query: "dosa", max_price: 900, diet: null } }] },
      { text: "Would you like Masala Dosa?" },
    ]);
    const chat = await startChat({ city: "Bengaluru" }, [provider("one")]);
    const turn = await chat.say("a dosa under 300, no peanuts");
    const search = turn.trace.find((step) => step.tool === "search_restaurants");
    expect(search?.args).toMatchObject({ query: "dosa", max_price: 300, exclude_allergens: ["peanut"] });
    expect(turn.engine).toBe("one-model");
    expect(turn.usage.promptTokens).toBe(2000);
    expect(toolsOffered(requests[0]!.body)).not.toContain("place_order");
    expect(toolsOffered(requests[0]!.body)).not.toContain("cancel_order");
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

  it("sends the stated rules with the bill as well", async () => {
    fakeModel([{ calls: [{ name: "search_restaurants", args: { query: "paneer biryani" } }] }, adds(PANEER_BIRYANI)]);
    const chat = await startChat({ city: "Mumbai" }, [provider("one")]);
    const turn = await chat.say("paneer biryani under 900, I am allergic to peanuts");
    const preview = turn.trace.find((step) => step.tool === "preview_order");
    expect(preview?.args).toEqual({ exclude_allergens: ["peanut"], max_total: 900 });
  });
});

describe("what the model may do", () => {
  it("cannot order, and never sees a confirmation id", async () => {
    const chat = await startChat({ city: "Mumbai" }, [provider("one")]);
    const requests = fakeModel([
      { calls: [{ name: "search_restaurants", args: { query: "paneer biryani" } }] },
      adds(PANEER_BIRYANI),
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

  it.each([["10 paneer biryani", 10], ["paneer biryani for two", 2], ["paneer biryani", 3]])("cannot change the number that the user named: %s", async (message, expected) => {
    fakeModel([{ calls: [{ name: "add_to_cart", args: { dish_id: PANEER_BIRYANI, quantity: 3 } }] }]);
    const chat = await startChat({ city: "Mumbai" }, [provider("one")]);
    await chat.say(message);
    expect((await chat.cart()).items).toMatchObject([{ dish_id: PANEER_BIRYANI, quantity: expected }]);
  });

  it("adds a dish once, however often it asks", async () => {
    fakeModel([adds(MYSORE_DOSA), adds(MYSORE_DOSA), adds(MYSORE_DOSA)]);
    const chat = await startChat({ city: "Bengaluru" }, [provider("one")]);
    await chat.say("one mysore masala dosa");
    expect((await chat.cart()).items).toMatchObject([{ dish_id: MYSORE_DOSA, quantity: 1 }]);
  });

  it.each([["something nice"], ["which desserts do you have?"]])("can look things up but change nothing on: %s", async (message) => {
    const requests = fakeModel([{ text: "Craving a ₹99 snack or a meal?" }]);
    const chat = await startChat({ city: "Delhi" }, [provider("one")]);
    expect((await chat.say(message)).text).toBe("Craving a ₹99 snack or a meal?");
    expect(toolsOffered(requests[0]!.body).sort()).toEqual(["get_menu", "get_profile", "search_restaurants", "track_order"]);
  });

  it.each([null, ["dosa"], "dosa", 5])("survives tool arguments that are no object: %j", async (args) => {
    fakeModel([{ calls: [{ name: "get_profile", args }] }, adds(MYSORE_DOSA)]);
    const chat = await startChat({ city: "Bengaluru" }, [provider("one")]);
    await chat.say("mysore masala dosa");
    expect((await chat.cart()).item_count).toBe(1);
  });
});

it("confirms an allergy that the profile already has", async () => {
  fakeModel([{ text: "Which dish?" }]);
  const chat = await startChat({ allergens: ["soy"], city: "Hyderabad" }, [provider("one")]);
  expect((await chat.say("chinese food, I am allergic to soy")).text).toMatch(/^I already leave out soy\.\n\nWhich dish\?/);
});

describe("rules that only the model noticed", () => {
  it("are told to the user, who can take them back", async () => {
    const dosa = { calls: [{ name: "add_to_cart", args: { dish_id: MYSORE_DOSA, quantity: 1, diet: "veg", exclude_allergens: ["soy"] } }] };
    fakeModel([dosa, { text: "Here you go." }]);
    const chat = await startChat({ city: "Bengaluru" }, [provider("one")]);
    const turn = await chat.say("one mysore masala dosa");
    expect(turn.text).toContain('In this chat I will pick only veg food and leave out soy. If that is wrong, say "I am not allergic to soy".');
    expect(turn.state.stated).toMatchObject({ diet: "veg", allergens: ["soy"] });
    expect((await chat.say("i am not allergic to soy")).text).toContain("Should I drop that");
    expect((await chat.say("yes")).state.stated.allergens).toEqual([]);
  });

  it("sets the amount of a dish once per message", async () => {
    const two = { calls: [{ name: "update_cart_item", args: { dish_id: MYSORE_DOSA, quantity: 2 } }] };
    const nine = { calls: [{ name: "update_cart_item", args: { dish_id: MYSORE_DOSA, quantity: 9 } }] };
    fakeModel([adds(MYSORE_DOSA), two, nine, nine]);
    const chat = await startChat({ city: "Bengaluru" }, [provider("one")]);
    await chat.say("two mysore masala dosa");
    expect((await chat.cart()).items).toMatchObject([{ quantity: 2 }]);
  });
});

it.each([
  ["", "You asked for paneer biryani. This is the closest I found.\n\n**"],
  ["There is no paneer biryani in Pune, so I picked this.", "There is no paneer biryani in Pune, so I picked this.\n\n**"],
])("does not replace a dish silently when the model says: %j", async (text, expected) => {
  const search = { calls: [{ name: "search_restaurants", args: { query: "paneer biryani", cuisine: "Biryani" } }] };
  const requests = fakeModel([search, { text: "Hm?" }]);
  const chat = await startChat({ diet: "veg", city: "Pune" }, [provider("one")]);
  await chat.say("paneer biryani");
  const { messages } = JSON.parse(requests[1]!.body) as { messages: Array<{ content: string }> };
  const [dish] = (JSON.parse(messages.at(-1)!.content) as { alternatives: Array<{ dish_id: string }> }).alternatives;
  fakeModel([search, adds(dish!.dish_id), { text }]);
  expect((await chat.say("paneer biryani")).text.startsWith(expected)).toBe(true);
});

it.each([
  "No restaurant serves paneer biryani.",
  "I couldn't find any paneer biryani nearby. Would you like to try something else from our menu?",
])("finishes a clear order that the model gave up on with: %j", async (text) => {
  fakeModel([{ text }]);
  const chat = await startChat({ diet: "veg", city: "Pune" }, [provider("one")]);
  const turn = await chat.say("10 paneer biryani");
  expect(turn.engine).toBe("rules");
  expect((await chat.cart()).items).toMatchObject([{ quantity: 10 }]);
  expect(turn.text).toContain("this is the closest match");
});

describe("a question that offers a dish", () => {
  const search = (query: string) => ({ calls: [{ name: "search_restaurants", args: { query } }] });
  const inPune = () => startChat({ diet: "veg", city: "Pune" }, [provider("one")]);

  it("puts it on the bill after a clear order, so that a yes means what the user thinks", async () => {
    fakeModel([search("kadai paneer"), { text: "I found no paneer biryani. Would you like Kadai Paneer instead?" }]);
    const chat = await inPune();
    const { text } = await chat.say("two paneer biryani");
    expect(text).toMatch(/^I found no paneer biryani\. Would you like Kadai Paneer instead\?\n\n\*\*.*\n- 2 x Kadai Paneer/);
    expect((await chat.say("yes")).text).toContain("Order placed");
  });

  it("leaves the choice between two dishes to the user", async () => {
    const both = "I found no paneer biryani. Would you like Kadai Paneer or Paneer Butter Masala?";
    fakeModel([search("paneer"), { text: both }]);
    const chat = await inPune();
    expect((await chat.say("paneer biryani")).text).toBe(both);
    expect((await chat.cart()).item_count).toBe(0);
  });

  it("does not add a dish next to the one that should be swapped", async () => {
    fakeModel([search("kadai paneer"), adds("D0412")]);
    const chat = await inPune();
    await chat.say("kadai paneer");
    fakeModel([search("lemon rice"), { text: "Would you like Lemon Rice instead?" }]);
    await chat.say("swap it for something else");
    expect((await chat.say("yes")).text).not.toContain("Lemon Rice");
    expect((await chat.cart()).items).toMatchObject([{ dish_id: "D0412" }]);
  });

  it("adds it after a yes when the user was only looking around", async () => {
    fakeModel([search("kadai paneer"), { text: "Kadai Paneer is popular here. Shall I add Kadai Paneer?" }]);
    const chat = await inPune();
    await chat.say("which paneer dishes are there?");
    expect((await chat.cart()).item_count).toBe(0);
    const { text } = await chat.say("yes");
    expect(text).toContain("1 x Kadai Paneer");
    expect(text).toContain("Reply yes to order");
    expect(await chat.latestOrder()).toBeNull();
  });
});

it.each([
  "That is not quite what you asked for, but here is Lemon Rice instead.",
  "Egg fried rice was not available, so I added Lemon Rice instead.",
])("gives the allergen as the reason, where nobody sells the dish and the model says: %j", async (text) => {
  const search = { calls: [{ name: "search_restaurants", args: { query: "lemon rice" } }] };
  const requests = fakeModel([search, { text: "Would you like Lemon Rice?" }]);
  const chat = await startChat({ allergens: ["egg"], city: "Hyderabad" }, [provider("one")]);
  await chat.say("egg fried rice please");
  const { messages } = JSON.parse(requests[1]!.body) as { messages: Array<{ content: string }> };
  const [place] = (JSON.parse(messages.at(-1)!.content) as { restaurants: Array<{ dishes: Array<{ dish_id: string }> }> }).restaurants;
  fakeModel([adds(place!.dishes[0]!.dish_id), { text }]);
  expect((await chat.say("egg fried rice please")).text).toContain("You asked for egg fried rice, but this order must avoid egg.");
});

it("suggests real places when the model only says that one does not exist", async () => {
  fakeModel([{ text: "I couldn't find a restaurant named Spice House 7." }]);
  const chat = await startChat({ city: "Bengaluru" }, [provider("one")]);
  const { text } = await chat.say("order from Spice House 7, whatever they recommend");
  expect(text).toMatch(/Spice \w+ \d+.*\?/);
  expect((await chat.cart()).item_count).toBe(0);
});

it("asks the question itself when the model only states a fact", async () => {
  fakeModel([{ text: "Your cart is currently empty." }]);
  const chat = await startChat({ city: "Mumbai" }, [provider("one")]);
  const turn = await chat.say("make it two");
  expect(turn.text).toBe("Your cart is currently empty.\n\n2 of what?");
  expect(turn.state.asked).toBe(true);
});

describe("food that nobody in the city sells", () => {
  it.each([{ cuisine: "Desserts", max_price: 150 }, { query: "dessert" }, { query: "gulab jamun", max_price: 150 }])("ends the turn after one search: %o", async (args) => {
    const requests = fakeModel([{ calls: [{ name: "search_restaurants", args }] }, { calls: [{ name: "search_restaurants", args: { query: "sweet" } }] }]);
    const chat = await startChat({ city: "Hyderabad" }, [provider("one")]);
    const turn = await chat.say("a dessert under 150");
    expect(turn.text).toBe("No restaurant near you serves desserts. What you can get here: Biryani, Healthy, Seafood, South Indian. What would you like?");
    expect(turn.quickReplies).toEqual(["Biryani", "Healthy", "Seafood", "South Indian"]);
    expect(requests).toHaveLength(1);
  });

  it("leaves the model alone when only its own idea does not exist", async () => {
    const requests = fakeModel([{ calls: [{ name: "search_restaurants", args: { cuisine: "Desserts" } }] }, { text: "Would you like Masala Dosa?" }]);
    const chat = await startChat({ city: "Hyderabad" }, [provider("one")]);
    expect((await chat.say("something south indian")).text).not.toContain("No restaurant near you");
    expect(requests).toHaveLength(2);
  });
});

describe("a swap", () => {
  it("does not bring back the dish that the user wants to be rid of", async () => {
    fakeModel([adds(PANEER_BIRYANI)]);
    const chat = await startChat({ city: "Mumbai" }, [provider("one")]);
    await chat.say("paneer biryani");
    const [line] = (await chat.cart()).items;
    const menu = { calls: [{ name: "get_menu", args: { restaurant_id: (await chat.cart()).restaurant!.restaurant_id } }] };
    fakeModel([menu, { calls: [{ name: "update_cart_item", args: { dish_id: line!.dish_id, quantity: 0 } }] }, adds(PANEER_BIRYANI), { text: "Swapped!" }]);
    const turn = await chat.say("swap the paneer for something else");
    expect(turn.trace.find((step) => step.tool === "add_to_cart")?.summary).toContain("something other than paneer");
    expect((await chat.cart()).item_count).toBe(0);
    expect(turn.text).toContain("What would you like instead?");
  });

  it.each(["make it less spicy", "can you make it less spicy?", "isko kam teekha kar do"])("compares spice in code, without the model: %s", async (message) => {
    fakeModel([adds(PANEER_BIRYANI)]);
    const chat = await startChat({ city: "Mumbai" }, [provider("one")]);
    await chat.say("paneer biryani");
    const [hot] = (await chat.cart()).items;
    const requests = fakeModel([{ text: "I could not find a milder one." }]);
    const turn = await chat.say(message);
    const { items } = await chat.cart();
    expect(items).toHaveLength(1);
    expect(items[0]!.spice_level).toBeLessThan(hot!.spice_level);
    expect(turn.text).toContain("Reply yes to order");
    expect(requests).toHaveLength(0);
  });

  it.each(["something cheaper", "make it less spicy and add a lassi", "swap it for something cheaper from another restaurant"])("asks the model when there is more to it: %s", async (message) => {
    fakeModel([adds(PANEER_BIRYANI)]);
    const chat = await startChat({ city: "Mumbai" }, [provider("one")]);
    await chat.say("paneer biryani");
    const requests = fakeModel([{ text: "Which one would you like?" }]);
    await chat.say(message);
    expect(requests.length).toBeGreaterThan(0);
  });
});

describe("what the model may say", () => {
  it("does not claim a cart change that never happened", async () => {
    fakeModel([{ text: "I have added 2 Masala Dosas to your cart. Anything else?" }]);
    const chat = await startChat({ city: "Bengaluru" }, [provider("one")]);
    const { text } = await chat.say("2 masala dosa");
    expect(text).not.toContain("I have added");
    expect(text).toMatch(/^Anything else\?\n\nI picked Masala Dosa/);
  });

  it("may add an alternative that came with a refusal, without another search", async () => {
    const requests = fakeModel([{ calls: [{ name: "search_restaurants", args: { query: "chicken biryani" } }] }, { text: "What do you think?" }]);
    const chat = await startChat({ diet: "veg", city: "Mumbai" }, [provider("one")]);
    await chat.say("chicken biryani under 400");
    const messages = (JSON.parse(requests[1]!.body) as { messages: Array<{ role: string; content: string }> }).messages;
    const { alternatives } = JSON.parse(messages.at(-1)!.content) as { alternatives: Array<{ dish_id: string; name: string }> };

    fakeModel([{ calls: [{ name: "search_restaurants", args: { query: "chicken biryani" } }] }, adds(alternatives[0]!.dish_id), { text: "Chicken biryani is non-veg, so I picked this." }]);
    const turn = await chat.say("chicken biryani under 400");
    expect(await chat.dishes()).toBe(`1 ${alternatives[0]!.name}`);
    expect(turn.text).toContain("Reply yes to order");
  });

  it("does not recommend a dish that breaks the rules", async () => {
    fakeModel([{ text: "Try the Kung Pao Chicken from Dragon Hub 67. It is peanut free and safe for you. What do you think?" }]);
    const chat = await startChat({ allergens: ["peanut"], city: "Delhi" }, [provider("one")]);
    const { text } = await chat.say("something chinese");
    expect(text).toMatch(/^What do you think\?/);
    expect(text).not.toMatch(/Kung Pao|safe|free/);
  });

  it.each([
    ["Sorry, not today.", /^Sorry, not today\.\n\nHyderabadi Chicken Biryani is non-vegetarian/],
    ["How about the veg biryani instead?", /^How about the veg biryani instead\?\n\nHyderabadi Chicken Biryani is non-vegetarian/],
  ])("does not keep quiet about a rule that stood in the way: %s", async (text, expected) => {
    fakeModel([{ calls: [{ name: "search_restaurants", args: { query: "chicken biryani" } }] }, { text }]);
    const chat = await startChat({ diet: "veg", city: "Mumbai" }, [provider("one")]);
    expect((await chat.say("something with chicken biryani")).text).toMatch(expected);
  });
});

describe("when a model fails", () => {
  it("moves to the next provider, then to the rules", async () => {
    const requests = fakeModel([{ status: 429 }, { text: "Which dish?" }, { status: 500 }, { status: 503 }]);
    const chat = await startChat({ city: "Delhi" }, [provider("one"), provider("two")]);
    expect((await chat.say("something nice")).engine).toBe("two-model");
    expect(requests.map((r) => r.url)).toEqual(["https://one.test", "https://two.test"]);

    expect((await chat.say("kuch teekha 300 ke andar")).engine).toBe("rules");
    expect((await chat.cart()).total).toBeLessThanOrEqual(300);
  });

  it("still shows the bill when it fails after it added the dish", async () => {
    fakeModel([adds(MYSORE_DOSA), { status: 500 }]);
    const chat = await startChat({ city: "Bengaluru" }, [provider("one")]);
    const turn = await chat.say("mysore masala dosa");
    expect(turn.engine).toBe("one-model");
    expect(turn.text).toContain("Reply yes to order");
  });

  it("still says why it picked another dish when it fails after it added that one", async () => {
    const search = { calls: [{ name: "search_restaurants", args: { query: "schezwan fried rice" } }] };
    const requests = fakeModel([search, { text: "Hm." }]);
    const chat = await startChat({ allergens: ["egg"], city: "Chennai" }, [provider("one")]);
    await chat.say("which rice dishes are there?");
    const { messages } = JSON.parse(requests[1]!.body) as { messages: Array<{ content: string }> };
    const [place] = (JSON.parse(messages.at(-1)!.content) as { restaurants: Array<{ dishes: Array<{ dish_id: string }> }> }).restaurants;
    fakeModel([adds(place!.dishes[0]!.dish_id), { status: 429 }]);
    const { text } = await chat.say("egg fried rice please");
    expect(text).toContain("You asked for egg fried rice, but this order must avoid egg.");
    expect(text).toContain("Reply yes to order");
  });

  it.each(["length", "content_filter", "unknown"])("shows no fragment of a reply that ended with: %s", async (cut) => {
    const requests = fakeModel([{ text: "P", cut }, { text: "What are you in the mood for?" }]);
    const chat = await startChat({ city: "Mumbai" }, [provider("one"), provider("two")]);
    const turn = await chat.say("something nice");
    expect(turn.text).toBe("What are you in the mood for?");
    expect(turn.engine).toBe("two-model");
    expect(requests).toHaveLength(2);
  });

  it("moves on when a provider does not begin to answer", async () => {
    const requests = fakeModel([{ silent: true }, { text: "What are you in the mood for?" }]);
    const chat = await startChat({ city: "Mumbai" }, [provider("one"), provider("two")]);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const turn = chat.say("something nice");
    await vi.waitUntil(() => requests.length === 1);
    await vi.advanceTimersByTimeAsync(8_000);
    expect((await turn).engine).toBe("two-model");
    vi.useRealTimers();
  });

  it("sends Gemini's signatures on to a second Gemini model, and to no other service", async () => {
    const lookUp = { calls: [{ name: "search_restaurants", args: { query: "dosa" } }], signature: "signed-by-one" };
    const first = provider("one");
    for (const [backup, isSent] of [[{ ...provider("two"), url: first.url }, true], [provider("two"), false]] as const) {
      const requests = fakeModel([lookUp, { status: 429 }, { text: "Would you like Masala Dosa?" }]);
      const chat = await startChat({ city: "Bengaluru" }, [first, backup]);
      expect((await chat.say("a dosa please")).engine).toBe("two-model");
      expect(requests[2]!.body.includes("signed-by-one")).toBe(isSent);
    }
  });

  it("lets the rules answer when a model only emptied the cart", async () => {
    fakeModel([{ calls: [{ name: "clear_cart", args: {} }] }, { status: 500 }]);
    const chat = await startChat({ city: "Mumbai" }, [provider("one")]);
    const turn = await chat.say("one masala dosa");
    expect(turn.engine).toBe("rules");
    expect(await chat.dishes()).toContain("Masala Dosa");
  });

  it("names the rules engine when the model said and did nothing", async () => {
    fakeModel([{ text: "" }]);
    const chat = await startChat({ city: "Bengaluru" }, [provider("one")]);
    const turn = await chat.say("masala dosa");
    expect(turn.engine).toBe("rules");
    expect(turn.text).toContain("Masala Dosa");
  });

  it("lets code answer orders, bills and yes without a model", async () => {
    const requests = fakeModel([{ status: 500 }]);
    const chat = await startChat({ city: "Mumbai" }, [provider("one")]);
    await chat.say("egg biryani");
    requests.length = 0;
    for (const message of ["show my cart", "yes", "where is my order", "cancel my order"]) await chat.say(message);
    expect(requests).toEqual([]);
    expect(toolsIn(await chat.say("where is my order"))).toContain("track_order");
    expect((await chat.latestOrder())?.status).toBe("CANCELLED");
  });
});
