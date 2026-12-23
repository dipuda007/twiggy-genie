/** What the chat screen knows, and the entries it shows from top to bottom. */
import type { ChatEvent, PendingConfirmation, TraceStep } from "@/server/agent/events";
import type { CartView, OrderView } from "@/server/mcp/schemas";
import type { ChatHistory, Me } from "./types";

export type MessageEntry = {
  kind: "message";
  id: string;
  role: "user" | "assistant";
  content: string;
  trace: TraceStep[];
  /** What wrote the reply. Null until it is finished, and for the user's own messages. */
  engine: string | null;
};

/** A bill to say yes to. `replaced` is true once a newer bill took its place. */
export type ConfirmEntry = { kind: "confirm"; id: string; pending: PendingConfirmation; replaced: boolean };

type OrderEntry = { kind: "order"; id: string; order: OrderView };
export type NoteEntry = { kind: "note"; id: string; text: string };
type ErrorEntry = { kind: "error"; id: "error"; code: string; text: string; retryText: string };

export type Entry = MessageEntry | ConfirmEntry | OrderEntry | NoteEntry | ErrorEntry;

export type ChatState = {
  /** "resuming" means a reply was already being written when this page was loaded. */
  phase: "loading" | "ready" | "replying" | "resuming";
  me: Me | null;
  conversationId: string | null;
  /** What would answer the next message. */
  engine: string;
  entries: Entry[];
  /** The one bill on this page that a yes can order. */
  pending: PendingConfirmation | null;
  quickReplies: string[];
  /** Counter for entries the server gives no id. */
  nextId: number;
};

/** Everything the server knows, read after a page load or a cut-off reply. */
export type Snapshot = { me: Me; history: ChatHistory; activeOrders: OrderView[]; cart: CartView };

export type ChatAction =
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
  me: null,
  conversationId: null,
  engine: "",
  entries: [],
  pending: null,
  quickReplies: [],
  nextId: 1,
};
