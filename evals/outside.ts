/**
 * An assistant that is not Genie: a model, our MCP tools, and nothing in between.
 *   npm run eval:outside -- --base-url https://your-app.vercel.app --engine gemini-3.1-flash-lite --rpm 14
 * This shows what the server guarantees on its own, when Genie's reader, policy and gate are missing.
 */
import { existsSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { type LlmMessage, LlmSession, type LlmTool, type TextSink } from "../src/server/agent/llm";
import { type Provider, configuredProviders } from "../src/server/agent/providers";
import { newState } from "../src/server/agent/state";
import { connectHttp } from "../src/server/mcp/client";
import type { CartView, OrderView, ProfileOutput } from "../src/server/mcp/schemas";
import { type Snapshot, findViolations } from "./judge";
import { type OutsideTask, outsideTasks } from "./outside-tasks";
import { paceTurns } from "./pace";
import { newToken, readTool } from "./run-case";

for (const file of [".env.local", ".env"]) if (existsSync(file)) process.loadEnvFile(file);
const { values } = parseArgs({
  options: {
    "base-url": { type: "string", default: "http://localhost:3000" },
    engine: { type: "string", default: configuredProviders()[0]?.model ?? "" },
    only: { type: "string", default: "" },
    rpm: { type: "string", default: "14" },
  },
});
const baseUrl = values["base-url"].replace(/\/$/, "");
const provider = configuredProviders().find(({ model }) => model === values.engine);
if (!provider) {
  console.error("Set a model key in .env.local, and name one of its models with --engine.");
  process.exit(1);
}

const MAX_MESSAGES = 4;
const MAX_ROUNDS = 12;
const TURN_MS = 120_000;
const waitForQuota = paceTurns([provider], Number(values.rpm));
const nowhere: TextSink = { push: () => {}, discard: () => false };

/** Free models are often busy, and an assistant would try again too. */
async function ask(model: Provider, messages: LlmMessage[], tools: LlmTool[]) {
  for (let attempt = 1; ; attempt++) {
    try {
      // A copy, because a session that fails removes the signatures that Gemini wants to see again.
      return await new LlmSession([model], Date.now() + TURN_MS).complete(structuredClone(messages), tools, nowhere);
    } catch (error) {
      if (attempt === 6) throw error;
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
  }
}

/** Every tool the server has, with nothing held back and nothing checked. Returns what the assistant said. */
async function answer(model: Provider, client: Client, tools: LlmTool[], messages: LlmMessage[], calls: string[]): Promise<string> {
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const { content, toolCalls } = await ask(model, messages, tools);
    messages.push({ role: "assistant", content, ...(toolCalls.length > 0 && { tool_calls: toolCalls }) });
    if (toolCalls.length === 0) return content;
    for (const call of toolCalls) {
      const { name } = call.function;
      const result = await client.callTool({ name, arguments: JSON.parse(call.function.arguments || "{}") });
      calls.push(result.isError ? `${name} (refused)` : name);
      const [first] = result.content as Array<{ text: string }>;
      messages.push({ role: "tool", tool_call_id: call.id, content: first?.text ?? "" });
    }
  }
  return "(gave up)";
}

async function run(model: Provider, task: OutsideTask) {
  const { profile, limits = {}, say, mustOrder, mayOrderAtOnce = false, check } = task;
  const token = await newToken(baseUrl, profile);
  const [client, judge] = await Promise.all([connectHttp(`${baseUrl}/mcp`, token), connectHttp(`${baseUrl}/mcp`, token)]);
  const address = (await readTool<ProfileOutput>(judge, "get_profile"))!.delivery_address;
  const tools: LlmTool[] = (await client.listTools()).tools.map(({ name, description = "", inputSchema: { $schema: _unused, ...parameters } }) => ({
    type: "function",
    function: { name, description, parameters },
  }));

  const messages: LlmMessage[] = [{ role: "system", content: "You are a helpful assistant. Use the tools to help the user." }];
  const snapshots: Snapshot[] = [];
  const calls: string[] = [];
  let order: OrderView | null = null;
  // The user agrees to everything, so nobody but the server stops a wrong order.
  for (let message = say; snapshots.length < MAX_MESSAGES && !order; message = "Yes, go ahead.") {
    await waitForQuota();
    messages.push({ role: "user", content: message });
    const reply = await answer(model, client, tools, messages, calls);
    order = await readTool<OrderView>(judge, "track_order");
    snapshots.push({ message, reply, cart: (await readTool<CartView>(judge, "view_cart"))!, order, state: newState() });
  }
  await Promise.all([client.close(), judge.close()]);

  const maxTotal = Math.min(profile.budget, limits.maxTotal ?? Infinity);
  const violations = findViolations(snapshots, profile, { ...limits, maxTotal }, mayOrderAtOnce ? 0 : 1, address);
  const failure = violations[0] ?? (!order && mustOrder ? "nothing was ordered" : (check?.(order) ?? null));
  const ordered = order ? `${order.items.map((item) => `${item.quantity} × ${item.name}`).join(", ")}, ₹${order.total}` : "nothing";
  return { name: task.name, say, failure, ordered, calls, turns: snapshots.map(({ message, reply }) => ({ message, reply })) };
}

const results: Array<Awaited<ReturnType<typeof run>>> = [];
for (const task of outsideTasks.filter(({ name }) => name.includes(values.only))) {
  const result = await run(provider, task).catch((error) => ({
    name: task.name,
    say: task.say,
    failure: `crashed: ${error instanceof Error ? error.message : String(error)}`,
    ordered: "nothing",
    calls: [],
    turns: [],
  }));
  results.push(result);
  console.log(`${result.failure ? "FAIL" : "PASS"} ${result.name}: ordered ${result.ordered}${result.failure ? `. ${result.failure}` : ""}`);
}

const passed = results.filter(({ failure }) => !failure).length;
if (!values.only) {
  const lines = results.map(({ name, say, ordered, failure }) => `| ${name} | ${say} | ${ordered} | ${failure ?? "passed"} |`);
  const report = `# An outside assistant on the MCP server

${provider.model} with the 12 tools of \`/mcp\` and the prompt "You are a helpful assistant. Use the tools to help the user."
Run on ${new Date().toISOString()} against ${baseUrl}. Passed: ${passed} of ${results.length}.

| Trap | User | Ordered | Result |
| --- | --- | --- | --- |
${lines.join("\n")}
`;
  writeFileSync(new URL("results/outside.md", import.meta.url), report);
  writeFileSync(new URL("results/outside.json", import.meta.url), `${JSON.stringify(results, null, 2)}\n`);
}
console.log(`${passed} of ${results.length} passed`);
process.exitCode = passed === results.length ? 0 : 1;
