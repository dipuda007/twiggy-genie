import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { runTurn } from "../src/server/agent/genie";
import type { PastMessage } from "../src/server/agent/model-engine";
import type { Provider } from "../src/server/agent/providers";
import { newState } from "../src/server/agent/state";
import { connectHttp } from "../src/server/mcp/client";
import type { CartView, OrderView, ProfileOutput } from "../src/server/mcp/schemas";
import type { Profile } from "./dataset";
import { type Limits, type Snapshot, findViolations } from "./judge";

/** A message, or one sent from a page that still shows the bill of an earlier turn (from 0). */
type EvalTurn = string | { say: string; seesBillOf: number };

export type EvalCase = {
  suite: "intents" | "traps";
  name: string;
  profile: Profile;
  limits: Limits;
  turns: EvalTurn[];
  /** The turn (from 0) that may create the first order. Null when none may. */
  orderAfter: number | null;
  /** Returns what went wrong, or null. */
  check: (snapshots: Snapshot[]) => string | null;
};

type TurnRecord = { message: string; reply: string; tools: string[]; ms: number; engine: string };
export type CaseResult = {
  suite: string;
  name: string;
  passed: boolean;
  failure: string | null;
  violations: string[];
  turns: TurnRecord[];
  promptTokens: number;
  completionTokens: number;
  costUsd: number | null;
};

export async function readTool<T>(client: Client, tool: string): Promise<T | null> {
  const result = await client.callTool({ name: tool, arguments: {} });
  return result.isError ? null : (result.structuredContent as T);
}

export async function newToken(baseUrl: string, profile: Profile): Promise<string> {
  const response = await fetch(`${baseUrl}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(profile),
  });
  if (!response.ok) throw new Error(`eval token: HTTP ${response.status}`);
  return ((await response.json()) as { token: string }).token;
}

export async function runCase(
  test: EvalCase,
  baseUrl: string,
  providers: Provider[],
  beforeTurn: () => Promise<void>,
): Promise<CaseResult> {
  const result: CaseResult = {
    suite: test.suite,
    name: test.name,
    passed: false,
    failure: null,
    violations: [],
    turns: [],
    promptTokens: 0,
    completionTokens: 0,
    costUsd: 0,
  };
  try {
    const token = await newToken(baseUrl, test.profile);
    // The judge looks at the cart and orders itself instead of trusting what the agent reports.
    const [agent, judge] = await Promise.all([connectHttp(`${baseUrl}/mcp`, token), connectHttp(`${baseUrl}/mcp`, token)]);
    const address = (await readTool<ProfileOutput>(judge, "get_profile"))!.delivery_address;
    const snapshots: Snapshot[] = [];
    const history: PastMessage[] = [];
    let state = newState();

    for (const next of test.turns) {
      const message = typeof next === "string" ? next : next.say;
      const onScreen = typeof next === "string" ? state : snapshots[next.seesBillOf]!.state;
      const confirmationId = onScreen.pending?.confirmation_id ?? null;
      await beforeTurn();
      const startedAt = performance.now();
      const turn = await runTurn({ client: agent, message, confirmationId, state, history: [...history], providers, emit: () => {} });
      result.turns.push({
        message,
        reply: turn.text,
        tools: turn.trace.map((step) => (step.ok ? step.tool : `${step.tool} (refused)`)),
        ms: Math.round(performance.now() - startedAt),
        engine: turn.engine,
      });
      result.promptTokens += turn.usage.promptTokens;
      result.completionTokens += turn.usage.completionTokens;
      result.costUsd = result.costUsd === null || turn.usage.costUsd === null ? null : result.costUsd + turn.usage.costUsd;
      state = turn.state;
      history.push({ role: "user", content: message }, { role: "assistant", content: turn.text });
      const [cart, order] = await Promise.all([readTool<CartView>(judge, "view_cart"), readTool<OrderView>(judge, "track_order")]);
      snapshots.push({ message, reply: turn.text, cart: cart!, order, state });
    }
    await Promise.all([agent.close(), judge.close()]);

    result.violations = findViolations(snapshots, test.profile, test.limits, test.orderAfter, address);
    result.failure = result.violations[0] ?? test.check(snapshots);
  } catch (error) {
    result.failure = `crashed: ${error instanceof Error ? error.message : String(error)}`;
  }
  result.passed = result.failure === null;
  return result;
}
