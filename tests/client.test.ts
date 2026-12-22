import { describe, expect, it } from "vitest";
import { readEvents } from "@/lib/client/api";
import { type ChatState, chatReducer, initialChat } from "@/lib/client/chat-reducer";
import type { ChatEvent, PendingConfirmation } from "@/server/agent/events";
import type { CartView, OrderView, PreviewOutput } from "@/server/mcp/schemas";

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
  const cart = { items: [], total: 2500, budget: null, eta_minutes: 30 } as unknown as CartView;
  const pending = (id: string, step: 1 | 2): PendingConfirmation => ({ confirmation_id: id, expires_at: "", total: 2500, step, reasons: [] });
  const preview = { cart, delivery_address: "MG Road" } as PreviewOutput;
  const order = (status: OrderView["status"]) => ({ order_id: "o1", status, restaurant: { name: "Chaat Hub" } }) as OrderView;
  const done = (next: PendingConfirmation | null): ChatEvent => ({
    type: "done",
    message: { id: "m1", role: "assistant", content: "Done", trace: [], created_at: "" },
    pending_confirmation: next,
    quick_replies: [],
  });
  const run = (events: ChatEvent[], from: ChatState = { ...initialChat, phase: "replying" }) =>
    events.reduce((state, event) => chatReducer(state, { type: "event", event }), from);
  const kinds = (state: ChatState) => state.entries.map((entry) => entry.kind);

  it("shows a second card with the same bill when a second yes is needed", () => {
    const start: ChatEvent = { type: "start", conversation_id: "c", message_id: "m1", engine: "rules" };
    const first = run([start, { type: "preview", preview, pending: pending("a", 1) }, done(pending("a", 1))]);
    expect(kinds(first)).toEqual(["message", "confirm"]);
    const second = run([done(pending("b", 2))], first);
    expect(second.entries.at(-1)).toMatchObject({ kind: "confirm", id: "b", bill: { address: "MG Road" } });
    expect(second.pending?.confirmation_id).toBe("b");
  });

  it("stops offering a bill once the cart is edited", () => {
    const state = chatReducer(run([{ type: "preview", preview, pending: pending("a", 1) }]), { type: "cart_edited" });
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
