/**
 * Every change to the chat goes through this reducer, so the screen is always a function
 * of the events received so far.
 */
import type { ChatEvent, ChatMessage, PendingConfirmation } from "@/server/agent/events";
import type { OrderView } from "@/server/mcp/schemas";
import {
  type ChatAction,
  type ChatState,
  type Entry,
  type MessageEntry,
  type NoteEntry,
  type Snapshot,
  initialChat,
} from "./chat-state";
import { statusSentence } from "./format";
import type { ChatHistory } from "./types";

/** The last message, if the server has not saved a reply to it yet. */
export function unansweredMessage({ messages }: ChatHistory): ChatMessage | null {
  const last = messages.at(-1);
  return last?.role === "user" ? last : null;
}

export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case "loaded": {
      const { me, history } = action.snapshot;
      const loaded: ChatState = {
        ...initialChat,
        phase: unansweredMessage(history) ? "resuming" : "ready",
        me,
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
      const kept = withoutError(state.entries);
      const next: ChatState = { ...state, phase: "replying", entries: kept, quickReplies: [] };
      if (action.isRetry) return next;
      const sent: MessageEntry = {
        kind: "message",
        id: `sent-${state.nextId}`,
        role: "user",
        content: action.text,
        trace: [],
        engine: null,
      };
      return { ...next, entries: [...kept, sent], nextId: state.nextId + 1 };
    }
    case "event":
      return applyEvent(state, action.event);
    case "stopped":
      return addNote({ ...state, phase: "ready" }, "Stopped. Anything already done is still in your cart or orders.");
    case "failed": {
      const { code, text, retryText } = action;
      const entries = withoutError(state.entries).filter((entry) => !isEmptyReply(entry));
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
      // This event names the engine that will try. The one that answered comes with "done".
      const reply: MessageEntry = {
        kind: "message",
        id: event.message_id,
        role: "assistant",
        content: "",
        trace: [],
        engine: null,
      };
      return { ...state, conversationId: event.conversation_id, entries: [...state.entries, reply] };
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
      return withPending(state, event.pending);
    case "order":
      return showOrder(state, event.order);
    case "done": {
      const { message, pending_confirmation: pending } = event;
      const replied = editReply(state, () => toEntry(message));
      // A "Yes" chip would sit where the last one was, and a double tap would then confirm twice.
      const quickReplies = pending?.step === 2 ? [] : event.quick_replies;
      return withPending({ ...replied, phase: "ready", quickReplies }, pending);
    }
    // The cart panel owns the cart, and useChat turns an error event into "failed".
    case "cart":
    case "error":
      return state;
  }
}

function applySnapshot(state: ChatState, { history, activeOrders }: Snapshot): ChatState {
  const shown = new Set(state.entries.map((entry) => entry.id));
  // The API lists the newest order first; in a chat the newest belongs at the end.
  const missing = activeOrders.filter((order) => !shown.has(order.order_id)).toReversed();
  return withPending(missing.reduce(showOrder, state), history.pending_confirmation);
}

function toEntry({ id, role, content, trace, engine }: ChatMessage): MessageEntry {
  return { kind: "message", id, role, content, trace, engine };
}

function isEmptyReply(entry: Entry): boolean {
  return entry.kind === "message" && entry.role === "assistant" && !entry.content && entry.trace.length === 0;
}

function withoutError(entries: Entry[]): Entry[] {
  return entries.filter((entry) => entry.kind !== "error");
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
function withPending(state: ChatState, pending: PendingConfirmation | null): ChatState {
  if (!pending) return { ...state, pending: null };
  const id = pending.confirmation_id;
  const old = state.pending?.confirmation_id;
  const entries = state.entries.map((entry) =>
    entry.kind === "confirm" && entry.id === old && old !== id ? { ...entry, replaced: true } : entry,
  );
  if (!entries.some((entry) => entry.kind === "confirm" && entry.id === id)) {
    entries.push({ kind: "confirm", id, pending, replaced: false });
  }
  return { ...state, pending, entries };
}
