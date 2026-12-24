import { describe, expect, it } from "vitest";
import dishes from "../data/dishes.json";
import restaurants from "../data/restaurants.json";
import { readEvents } from "@/lib/client/api";
import { chatReducer } from "@/lib/client/chat-reducer";
import { type ChatState, type Snapshot, initialChat } from "@/lib/client/chat-state";
import { CITY_CUISINES, DISHES, SLOTS, examplesFor, ideasAt } from "@/lib/client/ideas";
import { newestWins } from "@/lib/client/newest-wins";
import type { Profile } from "@/lib/client/types";
import type { ChatEvent, ChatMessage, PendingConfirmation } from "@/server/agent/events";
import { KNOWN_ALLERGENS } from "@/server/domain/allergens";
import { CITIES, type City } from "@/server/domain/cities";
import type { OrderView, PreviewOutput } from "@/server/mcp/schemas";

const bytes = (events: ChatEvent[]) => new TextEncoder().encode(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(""));

async function parse(chunks: Uint8Array[]): Promise<ChatEvent[]> {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      chunks.forEach((chunk) => controller.enqueue(chunk));
      controller.close();
    },
  });
  return Array.fromAsync(readEvents(body));
}

describe("chat stream parser", () => {
  const events: ChatEvent[] = [{ type: "text", delta: "दो डोसा, ₹300\n\nदूसरी लाइन" }, { type: "text", delta: "ok" }];

  it("gives the same events wherever the network cuts the bytes", async () => {
    const all = bytes(events);
    for (let cut = 1; cut < all.length; cut++) {
      expect(await parse([all.slice(0, cut), all.slice(cut)])).toEqual(events);
    }
    expect(await parse([...all].map((byte) => Uint8Array.of(byte)))).toEqual(events);
  });

  it("ignores an event that never finished", async () => {
    expect(await parse([bytes(events).slice(0, -1)])).toEqual(events.slice(0, 1));
  });
});

describe("chat reducer", () => {
  const pending = (id: string, step: 1 | 2 = 1) =>
    ({ confirmation_id: id, step, total: 2500, delivery_address: "MG Road" }) as PendingConfirmation;
  const order = (status: OrderView["status"]) => ({ order_id: "o1", status, restaurant: { name: "Chaat Hub" } }) as OrderView;
  const message = (role: ChatMessage["role"]): ChatMessage => ({
    id: `m-${role}`,
    role,
    content: "dosa",
    trace: [],
    created_at: "",
    engine: role === "user" ? null : "rules",
  });

  const start: ChatEvent = { type: "start", conversation_id: "c", message_id: "m-assistant", engine: "gemini" };
  const preview = (id: string): ChatEvent => ({ type: "preview", preview: {} as PreviewOutput, pending: pending(id) });
  const done = (next: PendingConfirmation | null): ChatEvent => ({
    type: "done",
    message: message("assistant"),
    pending_confirmation: next,
    quick_replies: ["Yes", "No"],
  });
  const loaded = (messages: ChatMessage[], waiting: PendingConfirmation | null = null) => {
    const history = { conversation_id: "c", messages, pending_confirmation: waiting, engine: "gemini" };
    return chatReducer(initialChat, { type: "loaded", snapshot: { history, activeOrders: [] } as unknown as Snapshot });
  };
  const run = (events: ChatEvent[], from: ChatState = { ...initialChat, phase: "replying" }) =>
    events.reduce((state, event) => chatReducer(state, { type: "event", event }), from);
  const kinds = (state: ChatState) => state.entries.map((entry) => entry.kind);

  it("replaces the bill when a second yes is needed, and offers no chip that could confirm it by accident", () => {
    const first = run([start, preview("a"), done(pending("a"))]);
    expect(kinds(first)).toEqual(["message", "confirm"]);
    expect(first.quickReplies).toEqual(["Yes", "No"]);
    const second = run([done(pending("b", 2))], first);
    expect(second.pending?.confirmation_id).toBe("b");
    expect(second.quickReplies).toEqual([]);
    expect(second.entries.slice(1)).toMatchObject([{ id: "a", replaced: true }, { id: "b", replaced: false }]);
  });

  it("does not call a bill replaced after it was ordered", () => {
    const ordered = run([start, preview("a"), done(null)]);
    expect(run([start, preview("b")], ordered).entries).toMatchObject([{}, { id: "a", replaced: false }, {}, { id: "b" }]);
  });

  it("shows the waiting bill again after a reload", () => {
    const state = loaded([message("user"), message("assistant")], pending("a"));
    expect(state).toMatchObject({ phase: "ready", pending: { delivery_address: "MG Road" } });
    expect(kinds(state)).toEqual(["message", "message", "confirm"]);
  });

  it("knows after a reload that a reply is still being written", () => {
    expect(loaded([message("user")]).phase).toBe("resuming");
  });

  it("keeps what answered on the reply, apart from what would answer next", () => {
    const writing = run([start], { ...loaded([]), phase: "replying" });
    expect(writing.entries.at(-1)).toMatchObject({ engine: null });
    const state = run([done(null)], writing);
    expect(state.entries.at(-1)).toMatchObject({ engine: "rules" });
    expect(state.engine).toBe("gemini");
  });

  it("stops offering a bill once the cart is edited", () => {
    const state = chatReducer(run([preview("a")]), { type: "cart_edited" });
    expect(state.pending).toBeNull();
    expect(kinds(state)).toEqual(["confirm", "note"]);
  });

  it("adds one line per status change, not per update", () => {
    let state = run([{ type: "order", order: order("PLACED") }]);
    for (const status of ["PLACED", "ACCEPTED", "ACCEPTED"] as const) {
      state = chatReducer(state, { type: "order_changed", order: order(status) });
    }
    expect(kinds(state)).toEqual(["order", "note"]);
  });

  it("does not repeat the question on a retry", () => {
    let state = chatReducer({ ...initialChat, phase: "ready" }, { type: "sent", text: "dosa", isRetry: false });
    state = chatReducer(state, { type: "failed", code: "INTERNAL", text: "Broken", retryText: "dosa" });
    expect(kinds(state)).toEqual(["message", "error"]);
    expect(kinds(chatReducer(state, { type: "sent", text: "dosa", isRetry: true }))).toEqual(["message"]);
  });
});

describe("suggested messages", () => {
  const open = restaurants.filter((restaurant) => restaurant.is_open);
  const profile = (city: City, rules: Partial<Profile> = {}) => ({ city, diet: "nonveg", allergens: [], ...rules }) as unknown as Profile;

  it("lists the cuisines that have an open restaurant in each city", () => {
    for (const city of CITIES) {
      const found = new Set(open.filter((restaurant) => restaurant.city === city).map((restaurant) => restaurant.cuisine));
      expect(CITY_CUISINES[city]).toEqual([...found].sort());
    }
  });

  it("only suggests dishes that exist at that price, with the right allergens", () => {
    for (const dish of Object.values(DISHES)) {
      const sold = dishes.filter(({ name }) => name.toLowerCase().startsWith(dish.name.toLowerCase()));
      expect(sold.every(({ veg_type, jain_friendly }) => veg_type === "veg" && jain_friendly === dish.jain)).toBe(true);
      expect(new Set(sold.flatMap(({ allergens }) => allergens))).toEqual(new Set(dish.contains));
      for (const city of CITIES.filter((name) => (CITY_CUISINES[name] as string[]).includes(dish.cuisine))) {
        const shops = new Set(open.filter((restaurant) => restaurant.city === city).map(({ id }) => id));
        const prices = sold.filter(({ restaurant_id }) => shops.has(restaurant_id)).map(({ price }) => price);
        expect(Math.min(...prices), `${dish.name} in ${city}`).toBeLessThan(dish.under);
      }
    }
  });

  it("has an idea for every city and hour, with any one allergy or a Jain diet", () => {
    for (const city of CITIES) {
      for (const { from } of SLOTS) {
        expect(ideasAt(from, profile(city)).ideas).toHaveLength(3);
        expect(ideasAt(from, profile(city, { diet: "jain" })).ideas).not.toHaveLength(0);
        for (const allergen of KNOWN_ALLERGENS) {
          expect(ideasAt(from, profile(city, { allergens: [allergen] })).ideas).not.toHaveLength(0);
        }
      }
      expect(examplesFor(profile(city, { diet: "jain", allergens: [...KNOWN_ALLERGENS] }), false)).toHaveLength(3);
    }
  });

  it("offers the usual order only to someone who has ordered before", () => {
    const texts = (hasOrders: boolean) => examplesFor(profile("Pune"), hasOrders).map(({ text }) => text);
    expect(texts(false)).not.toContain("My usual");
    expect(texts(true)).toContain("My usual");
  });
});

describe("answers that arrive out of order", () => {
  it("shows the newer cart although the older one arrived first", () => {
    const order = newestWins();
    const [beforeTheOrder, afterTheOrder] = [order.next(), order.next()];
    expect([order.accepts(beforeTheOrder), order.accepts(afterTheOrder)]).toEqual([true, true]);
  });

  it("does not bring back an older cart", () => {
    const order = newestWins();
    const [slow, fast] = [order.next(), order.next()];
    expect([order.accepts(fast), order.accepts(slow)]).toEqual([true, false]);
  });
});
