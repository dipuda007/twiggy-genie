/**
 * Everything the chat endpoint sends to the browser. Types only, so client code can
 * `import type` this file without pulling in server code.
 */
import type { CartView, OrderView, PreviewOutput } from "../mcp/schemas";

/** One MCP tool call, as shown in the visible trace. `ok` is null while it is running. */
export type TraceStep = {
  id: string;
  tool: string;
  args: Record<string, unknown>;
  ok: boolean | null;
  summary: string;
  ms: number | null;
};

/** The bill the user has seen and has not said yes to yet, with all that is needed to show it again. */
export type PendingConfirmation = {
  confirmation_id: string;
  expires_at: string;
  total: number;
  cart: CartView;
  delivery_address: string;
  /** 2 means the user already said yes once and has to say it again. */
  step: 1 | 2;
  reasons: ("ABOVE_2000" | "OVER_BUDGET")[];
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  trace: TraceStep[];
  /** What wrote this message: a model name or "rules". Null for messages of the user. */
  engine: string | null;
  created_at: string;
};

export type ChatEvent =
  | { type: "start"; conversation_id: string; message_id: string; engine: string }
  | { type: "tool_start"; step: TraceStep }
  | { type: "tool_end"; step: TraceStep }
  | { type: "text"; delta: string }
  | { type: "cart"; cart: CartView }
  | { type: "preview"; preview: PreviewOutput; pending: PendingConfirmation }
  | { type: "order"; order: OrderView }
  | {
      type: "done";
      message: ChatMessage;
      pending_confirmation: PendingConfirmation | null;
      quick_replies: string[];
    }
  | { type: "error"; code: string; message: string };
