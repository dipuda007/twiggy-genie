/** The language model engine: lets the model choose tool calls, all of which go through the gate. */
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import type { CartView } from "../mcp/schemas";
import { ClaimFilter } from "./claims";
import type { ToolGate } from "./gate";
import type { LlmMessage, LlmSession, LlmTool, ToolCall } from "./llm";
import { forModel } from "./model-view";
import type { Decision } from "./policy";
import { systemPrompt } from "./prompt";
import type { Intent, Parsed } from "./reader/understand";
import type { ToolName } from "./summaries";
import type { Writer } from "./writer";

export type PastMessage = { role: "user" | "assistant"; content: string };

const MAX_ROUNDS = 8;
const HISTORY_MESSAGES = 8;
const HISTORY_CHARS = 500;

const LOOKING = ["search_restaurants", "get_menu", "track_order", "get_profile"] as const satisfies ToolName[];
/**
 * place_order and cancel_order are left out on purpose: the model cannot call what it is not
 * offered. Code places an order after a yes, and cancels one after a plain instruction.
 */
const CHANGING = ["add_to_cart", "update_cart_item", "clear_cart", "preview_order"] as const satisfies ToolName[];
type ModelTool = (typeof LOOKING)[number] | (typeof CHANGING)[number];

/** A question must not change the cart, so on these turns the model can only look things up. */
const QUESTIONS: Intent[] = ["browse", "ask_other"];

function toolsFor(decision: Decision, { intent }: Parsed, cart: CartView): ModelTool[] {
  if (decision.kind === "ask" || QUESTIONS.includes(intent)) return [...LOOKING];
  // Emptying the cart would also drop what friends chose, so only a plain request from the user does that.
  return [...LOOKING, ...CHANGING.filter((tool) => tool !== "clear_cart" || !cart.group)];
}

async function describeTools(client: Client, allowed: ModelTool[]): Promise<LlmTool[]> {
  const { tools } = await client.listTools();
  return tools
    .filter((tool) => allowed.some((name) => name === tool.name))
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
  writer: Writer;
  /** True when the cart holds what was asked for and nothing is left to explain. */
  isDone: () => boolean;
};

/**
 * Runs until the model stops calling tools, or until the request is done. Returns true in the second
 * case, when the model did not get to say so. Throws LlmUnavailable when no provider answers.
 */
export async function runModel({ client, gate, llm, cart, parsed, decision, message, history, writer, isDone }: ModelTurn): Promise<boolean> {
  const allowed = toolsFor(decision, parsed, cart);
  const tools = await describeTools(client, allowed);
  const messages: LlmMessage[] = [
    { role: "system", content: systemPrompt(cart, gate.state, decision) },
    ...history.slice(-HISTORY_MESSAGES).map((m) => ({ ...m, content: m.content.slice(0, HISTORY_CHARS) })),
    { role: "user", content: message },
  ];

  for (let round = 0; round < MAX_ROUNDS; round++) {
    let first = true;
    const saidBefore = writer.text;
    // What a model says in a new round starts a new paragraph. "Let me look" is worth saying once.
    const say = (sentence: string) => {
      if (saidBefore.includes(sentence.trim())) return;
      if (first) writer.paragraph(sentence.trimStart());
      else writer.say(sentence);
      first = false;
    };
    const filter = new ClaimFilter(say, gate);
    const { content, toolCalls } = await llm.complete(messages, tools, filter);
    filter.end();
    if (toolCalls.length === 0) return false;
    messages.push({ role: "assistant", content, tool_calls: toolCalls });
    for (const call of toolCalls) {
      messages.push({ role: "tool", tool_call_id: call.id, content: await runToolCall(gate, call, allowed) });
    }
    if (isDone()) return true;
  }
  return false;
}

function refusal(code: string, message: string): string {
  return JSON.stringify({ error: { code, message } });
}

async function runToolCall(gate: ToolGate, call: ToolCall, allowed: ModelTool[]): Promise<string> {
  const tool = allowed.find((name) => name === call.function.name);
  if (!tool) return refusal("NOT_ALLOWED", `You cannot call ${call.function.name} now. Placing and cancelling orders is up to the user.`);
  const args = readArguments(call.function.arguments);
  if (!args) return refusal("INVALID_INPUT", "The arguments have to be one JSON object.");
  return forModel<ModelTool>(tool, await gate.call(tool, args));
}

/** Models send all kinds of JSON. Only an object can be passed on, and "null" stands for no arguments. */
function readArguments(json: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(json || "{}") ?? {};
    return typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
