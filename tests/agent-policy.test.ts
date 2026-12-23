import { describe, expect, it } from "vitest";
import { readMessage, settle } from "@/server/agent/context";
import type { PendingConfirmation } from "@/server/agent/events";
import { decideTurn } from "@/server/agent/policy";
import { understand } from "@/server/agent/reader/understand";
import { type AgentState, NOTHING_STATED, dislikedAfter, newState, tighten } from "@/server/agent/state";
import type { CartView } from "@/server/mcp/schemas";

function cartOf(...names: string[]): CartView {
  return {
    restaurant: names.length > 0 ? { restaurant_id: "R001", name: "Chaat Hub 1", is_open: true } : null,
    items: names.map((name, i) => ({
      dish_id: `D000${i}`,
      name,
      quantity: 1,
      unit_price: 100,
      line_total: 100,
      spice_level: 3,
      veg_type: "veg",
    })),
    item_count: names.length,
    total: names.length * 100,
    eta_minutes: 30,
    budget: null,
    applied_rules: { diet: "nonveg", allergens: [] },
    warnings: [],
  };
}

const BILL = "cnf_1";
const pending: PendingConfirmation = {
  confirmation_id: BILL,
  expires_at: "",
  total: 100,
  cart: cartOf("Masala Dosa"),
  delivery_address: "Home",
  step: 1,
  reasons: [],
};
const afterBill: AgentState = { ...newState(), pending };

const settled = (message: string, cart: CartView, state = newState()) => settle(readMessage(message, state), state, cart);
const decide = (message: string, state: AgentState, cart: CartView, confirmationId: string | null = null) =>
  decideTurn({ parsed: settled(message, cart, state), state, cart, confirmationId, hasModel: false });

describe("ordering needs a plain yes to the bill on the screen", () => {
  const cart = cartOf("Masala Dosa");

  it.each(["yes", "haan", "go ahead"])("%s confirms", (message) => {
    expect(decide(message, afterBill, cart, BILL)).toEqual({ kind: "confirm" });
  });

  it.each([null, "cnf_old"])("a yes to another bill (%s) shows a new one", (id) => {
    expect(decide("yes", afterBill, cart, id)).toEqual({ kind: "new_bill" });
  });

  it.each(["yes but make it two", "yes?", "ok", "yes 👎", "hmm"])("%s does not confirm", (message) => {
    expect(decide(message, afterBill, cart, BILL).kind).not.toBe("confirm");
  });

  it("a yes without a bill shows one, or asks what to order", () => {
    expect(decide("yes", newState(), cart)).toEqual({ kind: "new_bill" });
    expect(decide("yes", newState(), cartOf())).toEqual({ kind: "ask", reason: "nothing_specific" });
  });

  it("keeps the bill when a message says nothing about food", () => {
    expect(decide("asking my wife", afterBill, cart, BILL)).toEqual({ kind: "repeat_bill" });
  });

  it("no and cancel turn the bill down", () => {
    expect(decide("no", afterBill, cart, BILL)).toEqual({ kind: "decline" });
    expect(decide("cancel it", afterBill, cart, BILL)).toEqual({ kind: "decline" });
  });
});

describe("a yes to a question", () => {
  const asked: AgentState = { ...newState(), question: { kind: "cancel_order", order_id: "ord_1" }, asked: true };

  it.each(["yes", "yes cancel it", "cancel it"])("%s accepts", (message) => {
    expect(decide(message, asked, cartOf())).toEqual({ kind: "accept" });
  });

  it("is not given by the button of an old bill, or by a no", () => {
    expect(decide("yes", asked, cartOf("Masala Dosa"), BILL)).toEqual({ kind: "new_bill" });
    expect(decide("no", asked, cartOf())).toEqual({ kind: "decline" });
  });
});

describe("ask or act", () => {
  it.each([
    ["something nice", cartOf(), "nothing_specific"],
    ["make it two", cartOf(), "empty_cart"],
    ["make it two", cartOf("Masala Dosa", "Idli Sambar"), "which_item"],
    ["remove the naan", cartOf("Masala Dosa"), "not_in_cart"],
    ["I have an allergy, get me biryani", cartOf(), "which_allergen"],
  ])("asks about: %s", (message, cart, reason) => {
    expect(decide(message, newState(), cart)).toEqual({ kind: "ask", reason });
  });

  it.each([
    ["a dessert under 150", cartOf()],
    ["make it two", cartOf("Masala Dosa")],
    ["make the idli two", cartOf("Masala Dosa", "Idli Sambar")],
    ["something less spicy", cartOf()],
  ])("acts on: %s", (message, cart) => {
    expect(decide(message, newState(), cart)).toEqual({ kind: "act" });
  });

  it("never asks twice in a row, except after small talk", () => {
    const asked = { ...newState(), asked: true };
    expect(decide("something nice", asked, cartOf())).toEqual({ kind: "act" });
    expect(decide("thanks", asked, cartOf()).kind).toBe("ask");
  });

  it("changes nothing for a message it cannot read, unless a model can", () => {
    expect(decide("தோசை வேண்டும்", newState(), cartOf())).toEqual({ kind: "unreadable" });
    const parsed = understand("தோசை வேண்டும், dosa");
    expect(decideTurn({ parsed, state: newState(), cart: cartOf(), confirmationId: null, hasModel: true })).toEqual({ kind: "act" });
  });
});

describe("the cart settles what a message means", () => {
  it.each([
    ["under 900 please", "show_cart", []],
    ["by the way, I am allergic to shellfish", "show_cart", []],
    ["masala dosa", "show_cart", []],
    ["i dont want the dosa", "remove", ["dosa"]],
    ["dosa nahi chahiye, idli de do", "swap", ["dosa"]],
    ["sorry i meant idli", "swap", ["masala dosa"]],
    ["actually make it paneer biryani instead", "swap", ["masala dosa"]],
    ["actually 3 masala dosas", "set_quantity", ["masala dosa"]],
    ["one more vada", "order", []],
    ["also add an idli", "order", []],
    ["no, idli", "swap", ["masala dosa"]],
    ["idli better rahega", "swap", ["masala dosa"]],
    ["non veg", "swap", ["masala dosa"]],
    ["masala dosa rehne do", "remove", ["masala dosa"]],
    ["ok fine wahi bhej do", "show_cart", []],
  ])("with a masala dosa in it: %s", (message, intent, targets) => {
    const parsed = settled(message, cartOf("Masala Dosa"));
    expect(parsed.intent).toBe(intent);
    if (targets.length > 0) expect(parsed.targets).toEqual(targets);
  });

  it("'only the dosa' takes the rest out", () => {
    expect(settled("only the dosa", cartOf("Masala Dosa", "Idli Sambar"))).toMatchObject({ intent: "remove", targets: ["idli sambar"] });
  });

  it.each([
    ["cancel the biryani", "ask_cancelling"],
    ["phir se wahi mangwa do", "usual"],
    ["same again", "usual"],
    ["kitni der aur", "track_order"],
  ])("without a cart it is about the last order: %s", (message, intent) => {
    expect(settled(message, cartOf()).intent).toBe(intent);
  });

  it("an answer completes the question before it", () => {
    const state = { ...newState(), asked: true, open: understand("make it two") };
    expect(settled("masala dosa", cartOf(), state).request).toMatchObject({ items: [{ words: ["masala", "dosa"] }], quantity: 2 });
    const line = settled("the dosa", cartOf("Masala Dosa", "Idli Sambar"), state);
    expect(line).toMatchObject({ intent: "set_quantity", change: { to: 2 }, targets: ["dosa"] });
  });

  it("reads a food named after 'what are you allergic to?' as an allergy", () => {
    const state = { ...newState(), asked: true, open: understand("I have an allergy, get me biryani") };
    expect(readMessage("cashews", state).stated.allergens).toEqual(["tree_nut"]);
  });

  it.each([
    ["the second one, 2 plates", "gulab jamun", 2],
    ["the cheapest one", "fruit custard", null],
    ["the fastest", "gulab jamun", null],
  ])("picks from the last list: %s", (message, dish, quantity) => {
    const options = [
      { label: "Order Fruit Custard from Desi Cafe 55", price: 100, eta: 47 },
      { label: "Order Gulab Jamun from Dosa Junction 7", price: 148, eta: 27 },
    ];
    const { request } = readMessage(message, { ...newState(), options });
    expect(request.items[0]?.words.join(" ")).toBe(dish);
    expect(request.quantity).toBe(quantity);
  });
});

describe("memory between turns", () => {
  it("limits only get stricter", () => {
    const strict = { diet: "jain", allergens: ["peanut"], maxTotal: 300, maxEta: 30 } as const;
    const loose = { diet: "nonveg", allergens: [], maxTotal: 900, maxEta: null } as const;
    expect(tighten({ ...strict, allergens: ["peanut"] }, { ...loose, allergens: ["soy"] })).toEqual({
      ...strict,
      allergens: ["peanut", "soy"],
    });
    expect(tighten(NOTHING_STATED, NOTHING_STATED)).toEqual(NOTHING_STATED);
  });

  it("a disliked dish is left out until the user asks for it", () => {
    const { request } = understand("anything but biryani");
    const disliked = dislikedAfter([], request);
    expect(disliked).toEqual(["biryani"]);
    expect(dislikedAfter(disliked, understand("ok get me a biryani").request)).toEqual([]);
  });
});
