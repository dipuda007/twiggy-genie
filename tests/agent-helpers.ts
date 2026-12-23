/** Shared by the agent tests: a chat against the real MCP server, and a scripted language model. */
import { vi } from "vitest";
import type { ChatEvent } from "@/server/agent/events";
import { type TurnResult, runTurn } from "@/server/agent/genie";
import type { Provider } from "@/server/agent/providers";
import { newState } from "@/server/agent/state";
import { updateProfile } from "@/server/commerce/profile";
import { connectInProcess } from "@/server/mcp/client";
import type { CartView, OrderView } from "@/server/mcp/schemas";
import { type TestProfile, newUser } from "./helpers";

/** A conversation against the real MCP server and an in-memory database. */
export async function startChat(profile: TestProfile, providers: Provider[] = []) {
  const { db, userId } = await newUser(profile);
  const client = await connectInProcess(userId, "http://twiggy.test");
  const events: ChatEvent[] = [];
  let state = newState();
  const cart = async () => (await client.callTool({ name: "view_cart", arguments: {} })).structuredContent as CartView;
  return {
    events,
    cart,
    dishes: async () => (await cart()).items.map((item) => `${item.quantity} ${item.name}`).join(", "),
    changeProfile: (patch: Parameters<typeof updateProfile>[2]) => updateProfile(db, userId, patch),
    async latestOrder(): Promise<OrderView | null> {
      const result = await client.callTool({ name: "track_order", arguments: {} });
      return result.isError ? null : (result.structuredContent as OrderView);
    },
    /** Sends the id of the bill on the screen, as the page does. A test can send another one. */
    async say(message: string, confirmationId = state.pending?.confirmation_id ?? null): Promise<TurnResult> {
      const emit = (event: ChatEvent) => events.push(event);
      const turn = await runTurn({ client, message, confirmationId, state, history: [], providers, emit });
      state = turn.state;
      return turn;
    },
  };
}

export const toolsIn = (turn: TurnResult) => turn.trace.map((step) => step.tool);

export const provider = (name: string): Provider => ({ name, url: `https://${name}.test`, key: "secret", model: `${name}-model` });

/** Networks cut a stream anywhere, even inside a character such as ₹. */
function inSmallPieces(text: string): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  return new ReadableStream({
    start(controller) {
      for (let i = 0; i < bytes.length; i += 7) controller.enqueue(bytes.slice(i, i + 7));
      controller.close();
    },
  });
}

type FakeCall = { name: string; args: unknown };
type FakeReply = {
  text?: string;
  calls?: FakeCall[];
  status?: number;
  /** Another finish reason than the normal one. */
  cut?: string;
  /** Never begins to answer. */
  silent?: boolean;
  /** Attached to each tool call, as Gemini does. */
  signature?: string;
};

export const adds = (dish_id: string): FakeReply => ({ calls: [{ name: "add_to_cart", args: { dish_id, quantity: 1 } }] });

/** Answers model requests from a script, in the streaming format of the real providers. */
export function fakeModel(script: FakeReply[]) {
  const requests: Array<{ url: string; body: string }> = [];
  vi.stubGlobal("fetch", async (url: string, init: { body: string; signal: AbortSignal }) => {
    requests.push({ url, body: init.body });
    const next = script.shift() ?? { text: "Done." };
    if (next.silent) return new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(init.signal.reason)));
    if (next.status) return new Response("", { status: next.status });
    const deltas: object[] = (next.text ?? "").split(/(?<= )/).map((content) => ({ content }));
    next.calls?.forEach(({ name, args }, index) => {
      const json = JSON.stringify(args);
      const id = `call-${requests.length}-${index}`;
      const extra = next.signature && { extra_content: { google: { thought_signature: next.signature } } };
      deltas.push({ tool_calls: [{ index, id, ...extra, function: { name, arguments: json.slice(0, 5) } }] });
      deltas.push({ tool_calls: [{ index, function: { arguments: json.slice(5) } }] });
    });
    const chunks = deltas.map((delta) => ({ choices: [{ delta }] }));
    const end = { choices: [{ delta: {}, finish_reason: next.cut ?? (next.calls ? "tool_calls" : "stop") }] };
    const usage = { choices: [], usage: { prompt_tokens: 1000, completion_tokens: 100 } };
    const lines = [": keep-alive", ...[...chunks, end, usage].map((c) => `data: ${JSON.stringify(c)}`), "data: [DONE]"];
    return new Response(inSmallPieces(lines.join("\n\n")));
  });
  return requests;
}
