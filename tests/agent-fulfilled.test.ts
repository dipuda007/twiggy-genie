import { afterEach, describe, expect, it, vi } from "vitest";
import { adds, fakeModel, provider, startChat } from "./agent-helpers";

afterEach(() => vi.unstubAllGlobals());

/** From Chaat Hub 1 in Bengaluru. */
const MYSORE_DOSA = "D0001";
const IDLI = "D0005";
/** A Masala Dosa from another place in the same city. */
const OTHER_DOSA = "D2101";

const order = (...ids: string[]) => ({ calls: ids.map((dish_id) => ({ name: "add_to_cart", args: { dish_id, quantity: 1 } })) });

/** Number of model requests, and the reply, when the model picks `picks` one after another and then says "Enjoy!". */
async function ask(message: string, ...picks: string[]) {
  const requests = fakeModel([...picks.map(adds), { text: "Enjoy!" }]);
  const chat = await startChat({ city: "Bengaluru" }, [provider("one")]);
  const turn = await chat.say(message);
  return { asked: requests.length, turn, dishes: await chat.dishes() };
}

describe("an order that is complete", () => {
  it.each(["mysore masala dosa", "get me a mysore dosa please", "Mysore masala dosa from Chaat Hub 1"])(
    "is closed by code: %s",
    async (message) => {
      const { asked, turn } = await ask(message, MYSORE_DOSA);
      expect(asked).toBe(1);
      expect(turn.engine).toBe("one-model");
      expect(turn.text).toMatch(/^I added Mysore Masala Dosa.* from Chaat Hub 1\./);
      expect(turn.text).toContain("Reply yes to order");
    },
  );

  it("is closed by code when the wish names no dish", async () => {
    const search = { calls: [{ name: "search_restaurants", args: { query: "mysore dosa", min_spice: 4 } }] };
    const requests = fakeModel([search, adds(MYSORE_DOSA)]);
    const chat = await startChat({ city: "Bengaluru" }, [provider("one")]);
    expect((await chat.say("something spicy under 400")).text).toMatch(/^I added Mysore Masala Dosa.* from Chaat Hub 1\./);
    expect(requests).toHaveLength(2);
  });

  it("waits for every dish and the right number of portions", async () => {
    const { asked, turn, dishes } = await ask("mysore dosa and idli sambar", MYSORE_DOSA, IDLI);
    expect(asked).toBe(2);
    expect(dishes).toMatch(/1 Mysore Masala Dosa.*1 Idli Sambar/);
    expect(turn.text).toMatch(/^I added Mysore Masala Dosa.* and Idli Sambar.* from Chaat Hub 1\./);
  });

  it("takes several dishes from one request", async () => {
    const requests = fakeModel([order(MYSORE_DOSA, IDLI)]);
    const chat = await startChat({ city: "Bengaluru" }, [provider("one")]);
    await chat.say("mysore dosa and idli sambar");
    expect(requests).toHaveLength(1);
  });
});

describe("an order where the model has the last word", () => {
  it.each([
    ["another dish than the one asked for", "paneer biryani", MYSORE_DOSA],
    ["the wrong spice", "something mild", MYSORE_DOSA],
    ["a question besides the order", "one mysore dosa. is it crispy?", MYSORE_DOSA],
    ["a second wish without a name", "mysore dosa and something sweet", MYSORE_DOSA],
    ["parts that name no dish", "two meals, one of them a mysore dosa", MYSORE_DOSA],
    ["a cuisine that code cannot compare", "chinese food please", MYSORE_DOSA],
    ["Hinglish, which code does not write", "ek mysore dosa bhejo", MYSORE_DOSA],
    ["another restaurant", "mysore dosa from Dosa House 41", MYSORE_DOSA],
  ])("%s", async (_why, message, dish) => {
    const { asked, turn } = await ask(message, dish);
    expect(asked).toBeGreaterThan(1);
    expect(turn.text).not.toContain("I added");
  });

  it("a cart that was replaced", async () => {
    const chat = await startChat({ city: "Bengaluru" }, [provider("one")]);
    fakeModel([adds(IDLI)]);
    await chat.say("idli sambar");
    const other = { calls: [{ name: "add_to_cart", args: { dish_id: OTHER_DOSA, quantity: 1, replace_cart: true } }] };
    const requests = fakeModel([other, { text: "I replaced your cart." }]);
    expect((await chat.say("masala dosa")).text).toContain("I replaced your cart.");
    expect(requests).toHaveLength(2);
  });
});
