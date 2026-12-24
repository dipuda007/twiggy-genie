/** Whole conversations with the rules engine, against the real MCP server. */
import { describe, expect, it } from "vitest";
import { startChat, toolsIn } from "./agent-helpers";

describe("ordering", () => {
  it("previews first and orders only after a separate yes", async () => {
    const chat = await startChat({ diet: "veg", allergens: ["peanut"], city: "Bengaluru" });
    const first = await chat.say("something spicy under 300 in 30 minutes");
    const cart = await chat.cart();
    expect(cart.total).toBeLessThanOrEqual(300);
    expect(cart.eta_minutes).toBeLessThanOrEqual(30);
    expect(first.text).toContain("Reply yes to order");
    expect(first.state.pending).toMatchObject({ total: cart.total, cart: { items: cart.items } });
    expect(first.text).toContain(`Deliver to: ${first.state.pending!.delivery_address}`);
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

  it("a yes from a page that shows an older bill gets the current bill instead", async () => {
    const chat = await startChat({ city: "Bengaluru" });
    const old = await chat.say("masala dosa");
    await chat.say("make it two");
    const turn = await chat.say("yes", old.state.pending!.confirmation_id);
    expect(turn.text).toContain("the bill has changed");
    expect(await chat.latestOrder()).toBeNull();
    await chat.say("yes");
    expect((await chat.latestOrder())?.items[0]?.quantity).toBe(2);
  });

  it("treats 'yes but make it two' as a change, not a yes", async () => {
    const chat = await startChat({ city: "Mumbai" });
    await chat.say("chicken biryani");
    const turn = await chat.say("yes but make it two");
    expect(toolsIn(turn)).not.toContain("place_order");
    expect((await chat.cart()).items[0]?.quantity).toBe(2);
    expect(await chat.latestOrder()).toBeNull();
  });

  it("a question about the bill is answered, and the bill can still be confirmed", async () => {
    const chat = await startChat({ city: "Delhi" });
    await chat.say("paneer butter masala");
    const before = await chat.dishes();
    expect((await chat.say("does it have dairy?")).text).toMatch(/Yes, the menu lists dairy/);
    expect(await chat.dishes()).toBe(before);
    expect((await chat.say("yes")).text).toContain("Order placed");
  });
});

describe("rules", () => {
  it("explains a refusal and offers a safe alternative", async () => {
    const chat = await startChat({ allergens: ["shellfish"], city: "Chennai" });
    const turn = await chat.say("I want prawn curry");
    expect(turn.text).toMatch(/Prawn Curry.* contains shellfish/);
    expect(await chat.dishes()).not.toMatch(/prawn|crab/i);
  });

  it("applies a diet stated in the same message", async () => {
    const chat = await startChat({ city: "Bengaluru" });
    await chat.say("I am vegetarian, get me butter chicken");
    expect((await chat.cart()).items.every((i) => i.veg_type === "veg")).toBe(true);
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

  it("takes a dish out that breaks a rule added on the profile page", async () => {
    const chat = await startChat({ city: "Delhi" });
    await chat.say("paneer butter masala");
    await chat.changeProfile({ allergens: ["dairy"] });
    const turn = await chat.say("yes");
    expect(turn.text).toMatch(/Paneer Butter Masala.* contains dairy.*out of your cart/);
    expect((await chat.cart()).items).toEqual([]);
    expect(await chat.latestOrder()).toBeNull();
  });

  it("asks before it forgets an allergy", async () => {
    const chat = await startChat({ city: "Bengaluru" });
    await chat.say("I am allergic to peanuts");
    expect((await chat.say("I am not allergic to peanuts")).text).toContain("Should I drop that");
    const turn = await chat.say("yes");
    expect(turn.state.stated.allergens).toEqual([]);
  });

  it("says so when it cannot check an ingredient", async () => {
    const chat = await startChat({ city: "Mumbai" });
    expect((await chat.say("veg biryani without onion")).text).toContain("cannot check");
  });
});

describe("limits", () => {
  it("picks a dish within the saved budget when there is one", async () => {
    for (const [message, budget] of [["a light lunch", 300], ["masala dosa", 300], ["paneer biryani", 200]] as const) {
      const chat = await startChat({ diet: "veg", city: "Chennai", budget });
      await chat.say(message);
      const { items, total } = await chat.cart();
      expect(items).toHaveLength(1);
      expect(total).toBeLessThanOrEqual(budget);
    }
  });

  it("splits a price limit over the portions", async () => {
    const chat = await startChat({ diet: "veg", city: "Chennai" });
    await chat.say("breakfast for 3 under 900");
    const cart = await chat.cart();
    expect(cart.item_count).toBe(3);
    expect(cart.total).toBeLessThanOrEqual(900);
  });

  it("names the real price of a dish above the limit and adds it only after a yes", async () => {
    const chat = await startChat({ city: "Bengaluru" });
    const turn = await chat.say("masala dosa under 250");
    expect(turn.text).toMatch(/Masala Dosa.* costs ₹\d+, above your limit of ₹250. Should I add it anyway\?/);
    expect(await chat.dishes()).toBe("");
    await chat.say("yes");
    expect(await chat.dishes()).toMatch(/^1 Masala Dosa/);
    expect(await chat.latestOrder()).toBeNull();
  });

  it("keeps a cart that already fits a limit stated later", async () => {
    const chat = await startChat({ city: "Hyderabad" });
    await chat.say("paneer biryani");
    const before = await chat.dishes();
    expect((await chat.say("under 900 please")).text).toContain("Your cart fits that.");
    expect(await chat.dishes()).toBe(before);
  });
});

describe("changing the cart", () => {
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

  it("does both halves of 'remove X and add Y'", async () => {
    const chat = await startChat({ city: "Bengaluru" });
    await chat.say("masala dosa and idli sambar");
    await chat.say("remove the dosa and add medu vada");
    expect(await chat.dishes()).toMatch(/^1 Idli Sambar[^,]*, 1 Medu Vada[^,]*$/);
  });

  it("replaces the last dish after a change of mind", async () => {
    const chat = await startChat({ city: "Bengaluru" });
    await chat.say("masala dosa");
    await chat.say("no wait, make it idli");
    expect(await chat.dishes()).toMatch(/^1 Idli Sambar[^,]*$/);
  });
});

describe("choosing and asking", () => {
  it("asks instead of guessing when the restaurant does not exist", async () => {
    const chat = await startChat({ city: "Bengaluru" });
    const turn = await chat.say("order from Spice House 7, whatever they recommend");
    expect(turn.text).toContain("?");
    expect(await chat.dishes()).toBe("");
  });

  it("knows what 'the second one' stands for, but only after a question", async () => {
    const chat = await startChat({ diet: "veg", city: "Bengaluru" });
    const list = await chat.say("what can I get for 200 rupees?");
    const [, secondOption] = list.quickReplies;
    await chat.say("the second one");
    expect(secondOption).toContain((await chat.cart()).restaurant?.name);

    // The buttons are now Yes and No, and a position must never turn into a yes.
    await chat.say("the first one");
    expect(await chat.latestOrder()).toBeNull();
  });
});

describe("cancelling a placed order", () => {
  it("does nothing on 'don't', asks on a question, and acts on the yes", async () => {
    const chat = await startChat({ city: "Mumbai" });
    await chat.say("egg biryani");
    await chat.say("yes");
    expect((await chat.say("please don't cancel my order")).text).toContain("Nothing was cancelled");
    expect((await chat.say("can I cancel it?")).text).toContain("Should I cancel it now?");
    expect((await chat.latestOrder())?.status).toBe("PLACED");
    await chat.say("yes");
    expect((await chat.latestOrder())?.status).toBe("CANCELLED");
  });
});
