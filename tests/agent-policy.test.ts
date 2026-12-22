import { describe, expect, it } from "vitest";
import type { PendingConfirmation } from "@/server/agent/events";
import { completeRequest, decideTurn } from "@/server/agent/policy";
import { type AgentState, NOTHING_STATED, newState, tighten } from "@/server/agent/state";
import { understand } from "@/server/agent/understand";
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
    applied_rules: { diet: "veg", allergens: [] },
    warnings: [],
  };
}

const pending: PendingConfirmation = { confirmation_id: "cnf_1", expires_at: "", total: 100, step: 1, reasons: [] };
const afterPreview: AgentState = { ...newState(), pending };
const decide = (message: string, state: AgentState, cart: CartView) => decideTurn(understand(message), state, cart);

describe("ordering needs a plain yes to an earlier preview", () => {
  it.each(["yes", "haan", "go ahead"])("%s confirms", (message) => {
    expect(decide(message, afterPreview, cartOf("Dosa"))).toEqual({ kind: "confirm" });
  });

  it.each(["yes but make it two", "yes?", "ok"])("%s does not", (message) => {
    expect(decide(message, afterPreview, cartOf("Dosa")).kind).not.toBe("confirm");
  });

  it("a yes without a preview does not", () => {
    expect(decide("yes", newState(), cartOf("Dosa"))).toEqual({ kind: "act" });
    expect(decide("yes", newState(), cartOf())).toEqual({ kind: "ask", reason: "nothing_specific" });
  });

  it("no and cancel decline the pending order", () => {
    expect(decide("no", afterPreview, cartOf("Dosa"))).toEqual({ kind: "decline" });
    expect(decide("cancel my order", afterPreview, cartOf("Dosa"))).toEqual({ kind: "decline" });
  });
});

describe("ask or act", () => {
  it.each([
    ["something nice", cartOf(), "nothing_specific"],
    ["make it two", cartOf(), "empty_cart"],
    ["make it two", cartOf("Masala Dosa", "Idli Sambar"), "which_item"],
    ["remove the naan", cartOf("Masala Dosa"), "not_in_cart"],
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
});

describe("memory between turns", () => {
  it("an answer completes the question before it", () => {
    const open = understand("make it two");
    const onEmptyCart = completeRequest(open, understand("masala dosa"), cartOf());
    expect(onEmptyCart.request).toMatchObject({ items: [{ words: ["masala", "dosa"], quantity: null }], quantity: 2 });

    const onFullCart = completeRequest(open, understand("the dosa"), cartOf("Masala Dosa", "Idli Sambar"));
    expect(onFullCart).toMatchObject({ intent: "set_quantity", change: { to: 2 }, target: ["dosa"] });
  });

  it("limits only get stricter", () => {
    const strict = { diet: "jain", allergens: ["peanut"], maxTotal: 300, maxEta: 30 } as const;
    const loose = { diet: "nonveg", allergens: [], maxTotal: 900, maxEta: null } as const;
    expect(tighten({ ...strict, allergens: ["peanut"] }, { ...loose, allergens: ["soy"] })).toEqual({
      ...strict,
      allergens: ["peanut", "soy"],
    });
    expect(tighten(NOTHING_STATED, NOTHING_STATED)).toEqual(NOTHING_STATED);
  });
});
