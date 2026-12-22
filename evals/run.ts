/**
 * Runs the sample intents and our own trap conversations end to end against a live server:
 *   npm run eval -- --base-url https://your-app.vercel.app --engine rules --limit 25
 * The agent runs in this process and talks to the server over MCP, like any outside client.
 */
import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import { configuredProviders, plannedEngine } from "../src/server/agent/providers";
import { intentCases } from "./intent-cases";
import { saveReport, summarise } from "./report";
import { type CaseResult, runCase } from "./run-case";
import { trapCases } from "./trap-cases";

for (const file of [".env.local", ".env"]) if (existsSync(file)) process.loadEnvFile(file);

const { values } = parseArgs({
  options: {
    "base-url": { type: "string", default: "http://localhost:3000" },
    engine: { type: "string", default: configuredProviders().length > 0 ? "llm" : "rules" },
    /** Cases per suite. */
    limit: { type: "string", default: "1000" },
    concurrency: { type: "string", default: "4" },
  },
});

const baseUrl = values["base-url"].replace(/\/$/, "");
const providers = values.engine === "llm" ? configuredProviders() : [];
if (values.engine === "llm" && providers.length === 0) {
  console.error("No model key is set. Add one to .env.local, or run with --engine rules.");
  process.exit(1);
}
const engine = values.engine === "llm" ? plannedEngine() : "rules";

const limit = Number(values.limit);
const queue = [...intentCases.slice(0, limit), ...trapCases.slice(0, limit)];
const total = queue.length;
const results: CaseResult[] = [];

async function worker(): Promise<void> {
  for (let next = queue.shift(); next; next = queue.shift()) {
    const result = await runCase(next, baseUrl, providers);
    results.push(result);
    console.log(`${result.passed ? "PASS" : "FAIL"} ${results.length}/${total} ${next.name}${result.failure ? `: ${result.failure}` : ""}`);
  }
}
await Promise.all(Array.from({ length: Number(values.concurrency) }, worker));

const summaries = ["intents", "traps"]
  .map((suite) => results.filter((r) => r.suite === suite))
  .filter((group) => group.length > 0)
  .map((group) => summarise(group[0]!.suite, group));
console.log(`\n${saveReport(engine, baseUrl, summaries, results)}`);
process.exitCode = results.every((r) => r.passed) ? 0 : 1;
