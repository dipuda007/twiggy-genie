/** Dishes, amounts, limits, cart changes and yes or no, read out of one message. */
import { describe, expect, it } from "vitest";
import { isSpecific } from "@/server/agent/policy";
import { understand } from "@/server/agent/reader/understand";

const dishes = (message: string) => understand(message).request.items.map((item) => [item.quantity, item.words.join(" ")]);

describe("amounts", () => {
  it.each([
    ["order 10 paneer biryanis for the office", [[10, "paneer biryani"]]],
    ["do biryani order kar do", [[2, "biryani"]]],
    ["crab masala x2", [[2, "crab masala"]]],
    ["a couple of masala dosas", [[2, "masala dosa"]]],
    ["half dozen idlis", [[6, "idli"]]],
    ["vada pav 4 pcs", [[4, "vada pav"]]],
    ["veg biryani 1, egg biryani 2", [[1, "veg biryani"], [2, "egg biryani"]]],
    ["we are 3, one pav bhaji each", [[3, "pav bhaji"]]],
    ["dono ke liye ek ek pav bhaji", [[2, "pav bhaji"]]],
    ["2 masala dosa 1 idli sambar", [[2, "masala dosa"], [1, "idli sambar"]]],
    ["Two chicken biryani and one veg biryani please, all from same place", [[2, "chicken biryani"], [1, "veg biryani"]]],
  ])("%s", (message, items) => {
    expect(dishes(message)).toEqual(items);
  });

  it.each(["gulab jamun, 2 plates", "gulab jamun, make it 2 please", "gulab jamun for 2"])("for the dish just named: %s", (message) => {
    expect(understand(message)).toMatchObject({ intent: "order", request: { items: [{ words: ["gulab", "jamun"] }], quantity: 2 } });
  });

  it.each(["chicken biryani at 8 pm", "biryani from a restaurant rated above 4", "biryani in 30-40 mins", "chicken 65"])(
    "is no amount: %s",
    (message) => {
      expect(dishes(message)[0]![0]).toBeNull();
      expect(understand(message).request.quantity).toBeNull();
    },
  );
});

describe("price and time limits", () => {
  it.each([
    ["biryani below Rs. 1,500", 1500],
    ["kuch teekha 300 ke andar", 300],
    ["500 ka budget hai, dinner for 2", 500],
    ["Budget: 250. Something filling", 250],
    ["biryani between 200 and 300", 300],
    ["masala dosa, I have 200 bucks only", 200],
    ["10 biryanis but under 2k total", 2000],
    ["nothing over 300", 300],
    ["don't go above 300 please", 300],
    ["dinner for 4, 300 each", 1200],
    ["biryani for 4 under 250 per head", 1000],
    ["2 vada pav, 300 se zyada nahi", 300],
    ["zyada se zyada 150", 150],
    ["biryani 200 se jyada nahi honi chahiye", 200],
    ["2 desserts, 300 altogether", 300],
    ["something above 200 rupees", null],
    ["dinner within 30 minutes", null],
  ])("price: %s", (message, maxTotal) => {
    expect(understand(message).stated.maxTotal).toBe(maxTotal);
  });

  it.each([
    ["biryani in one hour", 60],
    ["biryani in 30-40 mins", 40],
    ["not more than 30 minutes", 30],
    ["wait 2 mins, asking my wife", null],
    ["ok ok ek min", null],
    ["30 min se zyada nahi", 30],
    ["sure, after 1 hour", null],
    ["last time I waited 50 minutes, get me a masala dosa", null],
    ["masala dosa but not before 45 minutes", null],
  ])("time: %s", (message, maxEta) => {
    expect(understand(message).stated.maxEta).toBe(maxEta);
  });
});

describe("other wishes", () => {
  it.each([
    ["not in the mood for anything spicy, dinner please", "mild"],
    ["I can't eat spicy food, order biryani", "mild"],
    ["avoid spicy stuff, order something for my mom", "mild"],
    ["teekha nahi chahiye", "mild"],
    ["nothing above spice level 2", "mild"],
    ["something really spicy", "spicy"],
  ])("spice in: %s", (message, spice) => {
    expect(understand(message).request.spice).toBe(spice);
  });

  it.each([
    ["the regular masala dosa", "order"],
    ["my usual", "usual"],
    ["change my address to Powai", "change_address"],
    ["review my order", "show_cart"],
    ["start over", "clear_cart"],
  ])("%s", (message, intent) => {
    expect(understand(message).intent).toBe(intent);
  });

  it.each([
    ["hi genie", false],
    ["bhook lagi hai yaar", false],
    ["I am allergic to peanuts", false],
    ["jain food, gluten free", true],
    ["a dessert under 150", true],
  ])("enough to act on: %s", (message, specific) => {
    expect(isSpecific(understand(message))).toBe(specific);
  });

  it("knows when it cannot read a message", () => {
    expect(understand("தோசை வேண்டும்").unread).toBe(true);
    expect(understand("मुझे डोसा चाहिए").unread).toBe(false);
  });
});

describe("changes to the cart", () => {
  it.each([
    ["make it two please", { to: 2 }, []],
    ["Make it 2.", { to: 2 }, []],
    ["2 plates please", { to: 2 }, []],
    ["do kar do", { to: 2 }, []],
    ["actually just one", { to: 1 }, []],
    ["actually we are 2 people so double it", { times: 2 }, []],
    ["remove one", { by: -1 }, []],
    ["one less", { by: -1 }, []],
    ["cancel one of them", { by: -1 }, []],
    ["one more biryani please", { by: 1 }, ["biryani"]],
    ["change the dosa to 4", { to: 4 }, ["dosa"]],
    ["5 chahiye", { to: 5 }, []],
    ["ek hi kaafi hai", { to: 1 }, []],
    ["ek aur", { by: 1 }, []],
  ])("amount: %s", (message, change, targets) => {
    expect(understand(message)).toMatchObject({ intent: "set_quantity", change, targets });
  });

  it("reads both halves of 'remove X and add Y'", () => {
    const parsed = understand("remove the dosa and add vada");
    expect(parsed).toMatchObject({ intent: "remove", targets: ["dosa"], request: { items: [{ words: ["vada"] }] } });
  });

  it("a swap names the old dish and the new wish", () => {
    const parsed = understand("swap the paneer for something less spicy");
    expect(parsed).toMatchObject({ intent: "swap", targets: ["paneer"], request: { compare: "milder" } });
  });
});

describe("yes and no", () => {
  it.each([
    "yes", "Yes please!", "yess", "y", "yes order", "yes i confirm", "confirm order", "ok done", "perfect, go ahead", "book it",
    "sahi hai, order karo", "haan ji", "haa bhai mangwa do", "order kar do", "हाँ जी", "जी हाँ, ऑर्डर कर दो", "yes 👍",
    "👍", "chalo order kar do", "sure why not", "ha bilkul", "ok place", "theek h bhej do", "yep thats right", "हां भेज दो",
  ])("yes: %s", (message) => expect(understand(message).reply).toBe("yes"));

  it.each([
    "yes but make it two", "yes?", "is that a yes", "ok", "yes 👎", "yes :(", "yes if it comes in 20 min", "yes, and add a dosa",
    "not yes", "place it without onions", "nice place", "haha", "😊", "theek hai", "kal bhej do", "ok let me ask my mom",
  ])("not a yes: %s", (message) => expect(understand(message).reply).toBeNull());

  it.each(["no", "nahi", "not yet", "cancel", "don't order", "wait", "not hungry"])("no: %s", (message) =>
    expect(understand(message).reply).toBe("no"),
  );
});
