/**
 * The chat as a list of entries in the order they are shown. Every change goes through
 * this reducer, so the screen is always a function of the events received so far.
 */
import type { ChatEvent, ChatMessage, PendingConfirmation, TraceStep } from "@/server/agent/events";
import type { CartView, OrderView } from "@/server/mcp/schemas";
import { statusSentence } from "./format";
import type { ChatHistory } from "./types";

export type MessageEntry = {
  kind: "message";
  id: string;
  role: "user" | "assistant";
  content: string;
  trace: TraceStep[];
};

/** What the user is asked to pay for. The address is only known when the preview came in this visit. */
type BillContent = { cart: CartView; address: string | null };
export type ConfirmEntry = { kind: "confirm"; id: string; pending: PendingConfirmation; bill: BillContent };

type OrderEntry = { kind: "order"; id: string; order: OrderView };
type NoteEntry = { kind: "note"; id: string; text: string };
type ErrorEntry = { kind: "error"; id: "error"; code: string; text: string; retryText: string };

export type Entry = MessageEntry | ConfirmEntry | OrderEntry | NoteEntry | ErrorEntry;

export type ChatState = {
  phase: "loading" | "ready" | "replying";
  conversationId: string | null;
  engine: string;
  entries: Entry[];
  pending: PendingConfirmation | null;
  quickReplies: string[];
  /** Counter for entries the server gives no id. */
  nextId: number;
};

/** Everything the server knows, read after a page load or a cut-off reply. */
export type Snapshot = { history: ChatHistory; activeOrders: OrderView[]; cart: CartView };

type ChatAction =
  | { type: "loaded"; snapshot: Snapshot }
  | { type: "synced"; snapshot: Snapshot }
  | { type: "sent"; text: string; isRetry: boolean }
  | { type: "event"; event: ChatEvent }
  | { type: "stopped" }
  | { type: "failed"; code: string; text: string; retryText: string }
  | { type: "order_changed"; order: OrderView }
  | { type: "cart_edited" };

export const initialChat: ChatState = {
  phase: "loading",
  conversationId: null,
  engine: "",
  entries: [],
  pending: null,
  quickReplies: [],
  nextId: 1,
};

export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case "loaded": {
      const { history } = action.snapshot;
      const loaded: ChatState = {
        ...initialChat,
        phase: "ready",
        conversationId: history.conversation_id,
        engine: history.engine,
        entries: history.messages.map(toEntry),
      };
      return applySnapshot(loaded, action.snapshot);
    }
    case "synced":
      // A new message was sent meanwhile, and its own events are newer than this snapshot.
      if (state.phase === "replying") return state;
      return applySnapshot(state, action.snapshot);
    case "sent": {
      const kept = state.entries.filter((entry) => entry.kind !== "error");
      const next: ChatState = { ...state, phase: "replying", entries: kept, quickReplies: [] };
      if (action.isRetry) return next;
      const sent: MessageEntry = {
        kind: "message",
        id: `sent-${state.nextId}`,
        role: "user",
        content: action.text,
        trace: [],
      };
      return { ...next, entries: [...kept, sent], nextId: state.nextId + 1 };
    }
    case "event":
      return applyEvent(state, action.event);
    case "stopped":
      return addNote({ ...state, phase: "ready" }, "Stopped. Anything already done is still in your cart or orders.");
    case "failed": {
      const { code, text, retryText } = action;
      const entries = state.entries.filter((entry) => !isEmptyReply(entry));
      return { ...state, phase: "ready", entries: [...entries, { kind: "error", id: "error", code, text, retryText }] };
    }
    case "order_changed": {
      const known = state.entries.find((entry) => entry.kind === "order" && entry.id === action.order.order_id);
      if (known?.kind !== "order") return state;
      const entries = state.entries.map((entry) => (entry === known ? { ...known, order: action.order } : entry));
      const updated = { ...state, entries };
      if (known.order.status === action.order.status) return updated;
      return addNote(updated, statusSentence(action.order.status, action.order.restaurant.name));
    }
    case "cart_edited": {
      if (!state.pending) return state;
      const next = addNote({ ...state, pending: null }, "You changed the cart, so the bill above no longer counts.");
      return { ...next, quickReplies: ["Check out"] };
    }
  }
}

function applyEvent(state: ChatState, event: ChatEvent): ChatState {
  switch (event.type) {
    case "start": {
      const reply: MessageEntry = { kind: "message", id: event.message_id, role: "assistant", content: "", trace: [] };
      return {
        ...state,
        conversationId: event.conversation_id,
        engine: event.engine,
        entries: [...state.entries, reply],
      };
    }
    case "tool_start":
      return editReply(state, (reply) => ({ ...reply, trace: [...reply.trace, event.step] }));
    case "tool_end":
      return editReply(state, (reply) => ({
        ...reply,
        trace: reply.trace.map((step) => (step.id === event.step.id ? event.step : step)),
      }));
    case "text":
      return editReply(state, (reply) => ({ ...reply, content: reply.content + event.delta }));
    case "preview":
      return withPending(state, event.pending, { cart: event.preview.cart, address: event.preview.delivery_address });
    case "order":
      return showOrder(state, event.order);
    case "done": {
      const { content, trace } = event.message;
      const replied = editReply(state, (reply) => ({ ...reply, content, trace }));
      const ready: ChatState = { ...replied, phase: "ready", quickReplies: event.quick_replies };
      // A second confirmation is for the same bill the user just said yes to.
      const lastBill = state.entries.findLast((entry) => entry.kind === "confirm")?.bill;
      return withPending(ready, event.pending_confirmation, lastBill);
    }
    // The cart panel owns the cart, and useChat turns an error event into "failed".
    case "cart":
    case "error":
      return state;
  }
}

function applySnapshot(state: ChatState, { history, activeOrders, cart }: Snapshot): ChatState {
  const shown = new Set(state.entries.map((entry) => entry.id));
  // The API lists the newest order first; in a chat the newest belongs at the end.
  const missing = activeOrders.filter((order) => !shown.has(order.order_id)).toReversed();
  // A bill is only pending while the cart is unchanged, so the cart shows what is on it.
  return withPending(missing.reduce(showOrder, state), history.pending_confirmation, { cart, address: null });
}

function toEntry(message: ChatMessage): MessageEntry {
  return { kind: "message", id: message.id, role: message.role, content: message.content, trace: message.trace };
}

function isEmptyReply(entry: Entry): boolean {
  return entry.kind === "message" && entry.role === "assistant" && !entry.content && entry.trace.length === 0;
}

function addNote(state: ChatState, text: string): ChatState {
  const note: NoteEntry = { kind: "note", id: `note-${state.nextId}`, text };
  return { ...state, entries: [...state.entries, note], nextId: state.nextId + 1 };
}

/** Changes the reply being written, which is the latest assistant message. */
function editReply(state: ChatState, change: (reply: MessageEntry) => MessageEntry): ChatState {
  const reply = state.entries.findLast((entry) => entry.kind === "message" && entry.role === "assistant");
  if (reply?.kind !== "message") return state;
  return { ...state, entries: state.entries.map((entry) => (entry === reply ? change(reply) : entry)) };
}

/** Moves the order to the end of the chat, so asking about it brings its card back into view. */
function showOrder(state: ChatState, order: OrderView): ChatState {
  const others = state.entries.filter((entry) => entry.kind !== "order" || entry.id !== order.order_id);
  return { ...state, entries: [...others, { kind: "order", id: order.order_id, order }] };
}

/** Makes `pending` the only bill that can be confirmed, and shows its card if it is not there yet. */
function withPending(state: ChatState, pending: PendingConfirmation | null, bill?: BillContent): ChatState {
  const next = { ...state, pending };
  if (!pending || !bill) return next;
  const id = pending.confirmation_id;
  if (state.entries.some((entry) => entry.kind === "confirm" && entry.id === id)) return next;
  return { ...next, entries: [...state.entries, { kind: "confirm", id, pending, bill }] };
}
