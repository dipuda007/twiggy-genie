/** The language model engine: lets the model choose tool calls, all of which go through the gate. */
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import type { CartView } from "../mcp/schemas";
import { ClaimFilter } from "./claims";
import type { ToolGate } from "./gate";
import type { LlmMessage, LlmSession, LlmTool, ToolCall } from "./llm";
import { forModel } from "./model-view";
import type { Decision } from "./policy";
import { systemPrompt } from "./prompt";
import type { ToolName } from "./summaries";
import type { Parsed } from "./understand";

export type PastMessage = { role: "user" | "assistant"; content: string };

const MAX_ROUNDS = 8;
const HISTORY_MESSAGES = 8;
const HISTORY_CHARS = 500;

/** place_order is left out on purpose: the model cannot call what it is not offered. */
const MODEL_TOOLS = [
  "search_restaurants",
  "get_menu",
  "add_to_cart",
  "update_cart_item",
  "clear_cart",
  "preview_order",
  "track_order",
  "cancel_order",
  "get_profile",
] as const satisfies ToolName[];
type ModelTool = (typeof MODEL_TOOLS)[number];

async function offeredTools(client: Client): Promise<LlmTool[]> {
  const { tools } = await client.listTools();
  return tools
    .filter((tool) => MODEL_TOOLS.some((name) => name === tool.name))
    .map(({ name, description = "", inputSchema }) => {
      const { $schema: _unused, ...parameters } = inputSchema;
      return { type: "function", function: { name, description, parameters } };
    });
}

type ModelTurn = {
  client: Client;
  gate: ToolGate;
  llm: LlmSession;
  cart: CartView;
  parsed: Parsed;
  decision: Decision;
  message: string;
  history: PastMessage[];
  say: (text: string) => void;
};

/** Runs until the model stops calling tools. Throws LlmUnavailable when no provider answers. */
export async function runModel({ client, gate, llm, cart, parsed, decision, message, history, say }: ModelTurn): Promise<void> {
  // On an "ask" turn the model gets no tools, so it cannot do anything except ask.
  const tools = decision.kind === "ask" ? [] : await offeredTools(client);
  const messages: LlmMessage[] = [
    { role: "system", content: systemPrompt(cart, gate.state.stated, decision) },
    ...history.slice(-HISTORY_MESSAGES).map((m) => ({ ...m, content: m.content.slice(0, HISTORY_CHARS) })),
    { role: "user", content: message },
  ];

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const lookedUp = gate.trace.some((step) => step.ok && (step.tool === "track_order" || step.tool === "cancel_order"));
    const filter = new ClaimFilter(say, lookedUp);
    const { content, toolCalls } = await llm.complete(messages, tools, (delta) => filter.push(delta));
    filter.end();
    if (toolCalls.length === 0) return;
    if (content) say("\n\n");
    messages.push({ role: "assistant", content, tool_calls: toolCalls });
    for (const call of toolCalls) {
      messages.push({ role: "tool", tool_call_id: call.id, content: await runToolCall(gate, call, parsed) });
    }
  }
}

function refusal(code: string, message: string): string {
  return JSON.stringify({ error: { code, message } });
}

async function runToolCall(gate: ToolGate, call: ToolCall, parsed: Parsed): Promise<string> {
  const tool = MODEL_TOOLS.find((name) => name === call.function.name);
  if (!tool) return refusal("NOT_ALLOWED", `There is no tool ${call.function.name}. Only the user can place an order.`);
  // Cancelling cannot be undone, so the user has to have asked for it in this very message.
  if (tool === "cancel_order" && parsed.intent !== "cancel_order") {
    return refusal("NOT_ALLOWED", "The user did not ask to cancel an order. Ask them first.");
  }
  let args: Record<string, unknown>;
  try {
    args = JSON.parse(call.function.arguments || "{}") as Record<string, unknown>;
  } catch {
    return refusal("INVALID_INPUT", "The arguments are not valid JSON.");
  }
  return forModel<ModelTool>(tool, await gate.call(tool, args));
}
