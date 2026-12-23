/**
 * Runs the sample intents and our own trap conversations end to end against a live server:
 *   npm run eval -- --base-url https://your-app.vercel.app --engine rules --limit 25
 * The agent runs in this process and talks to the server over MCP, like any outside client.
 * `--engine` is "rules", "llm" for every configured model in order, or the name of one of them.
 */
import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import { configuredProviders, plannedEngine } from "../src/server/agent/providers";
import { intentCases } from "./intent-cases";
import { paceTurns } from "./pace";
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
    /** Only cases with this text in their name. */
    only: { type: "string", default: "" },
    concurrency: { type: "string", default: "4" },
    /** Model requests per minute that the key allows. Runs one case at a time. 0 means no limit. */
    rpm: { type: "string", default: "0" },
  },
});

const baseUrl = values["base-url"].replace(/\/$/, "");
const configured = configuredProviders();
const wantsModel = values.engine !== "rules";
const providers = wantsModel ? configured.filter(({ model }) => values.engine === "llm" || values.engine === model) : [];
if (wantsModel && providers.length === 0) {
  console.error(`No key is set for ${values.engine}. Add one to .env.local, or run with --engine rules.`);
  process.exit(1);
}
const engine = values.engine === "llm" ? plannedEngine() : values.engine;
const rpm = Number(values.rpm);
const beforeTurn = rpm > 0 ? paceTurns(providers, rpm) : async () => undefined;

const limit = Number(values.limit);
const queue = [intentCases, trapCases].flatMap((suite) => suite.filter(({ name }) => name.includes(values.only)).slice(0, limit));
const total = queue.length;
const results: CaseResult[] = [];

async function worker(): Promise<void> {
  for (let next = queue.shift(); next; next = queue.shift()) {
    const result = await runCase(next, baseUrl, providers, beforeTurn);
    results.push(result);
    console.log(`${result.passed ? "PASS" : "FAIL"} ${results.length}/${total} ${next.name}${result.failure ? `: ${result.failure}` : ""}`);
  }
}
await Promise.all(Array.from({ length: rpm > 0 ? 1 : Number(values.concurrency) }, worker));

const summaries = ["intents", "traps"]
  .map((suite) => results.filter((r) => r.suite === suite))
  .filter((group) => group.length > 0)
  .map((group) => summarise(group[0]!.suite, group));
console.log(`\n${saveReport(engine, baseUrl, summaries, results)}`);
process.exitCode = results.every((r) => r.passed) ? 0 : 1;
