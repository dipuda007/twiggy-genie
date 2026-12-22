import { mkdirSync, writeFileSync } from "node:fs";
import type { CaseResult } from "./run-case";

type SuiteSummary = {
  suite: string;
  cases: number;
  passed: number;
  successRate: number;
  constraintViolations: number;
  avgToolCalls: number;
  avgTurnMs: number;
  p95TurnMs: number;
  promptTokens: number;
  completionTokens: number;
  costUsd: number | null;
  costPerCaseUsd: number | null;
  turnsByEngine: Record<string, number>;
};

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const mean = (values: number[]) => (values.length === 0 ? 0 : sum(values) / values.length);

function p95(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * 0.95) - 1)] ?? 0;
}

export function summarise(suite: string, results: CaseResult[]): SuiteSummary {
  const turns = results.flatMap((r) => r.turns);
  const times = turns.map((t) => t.ms);
  const passed = results.filter((r) => r.passed).length;
  const costs = results.map((r) => r.costUsd);
  const cost = costs.includes(null) ? null : sum(costs.filter((c) => c !== null));
  const turnsByEngine: Record<string, number> = {};
  for (const { engine } of turns) turnsByEngine[engine] = (turnsByEngine[engine] ?? 0) + 1;
  return {
    suite,
    cases: results.length,
    passed,
    successRate: passed / results.length,
    constraintViolations: sum(results.map((r) => r.violations.length)),
    avgToolCalls: mean(results.map((r) => sum(r.turns.map((t) => t.tools.length)))),
    avgTurnMs: mean(times),
    p95TurnMs: p95(times),
    promptTokens: sum(results.map((r) => r.promptTokens)),
    completionTokens: sum(results.map((r) => r.completionTokens)),
    costUsd: cost,
    costPerCaseUsd: cost === null ? null : cost / results.length,
    turnsByEngine,
  };
}

const dollars = (value: number | null) => (value === null ? "unknown price" : `$${value.toFixed(5)}`);

function toMarkdown(engine: string, target: string, summaries: SuiteSummary[], results: CaseResult[]): string {
  const row = (label: string, value: (s: SuiteSummary) => string) => `| ${label} | ${summaries.map(value).join(" | ")} |`;
  const failures = results.filter((r) => !r.passed);
  return [
    `# Eval results: ${engine}`,
    "",
    `Run on ${new Date().toISOString()} against ${target}.`,
    "",
    `| | ${summaries.map((s) => s.suite).join(" | ")} |`,
    `| --- |${" ---: |".repeat(summaries.length)}`,
    row("Task success", (s) => `${s.passed}/${s.cases} (${Math.round(s.successRate * 100)}%)`),
    row("Constraint violations", (s) => String(s.constraintViolations)),
    row("Average tool calls per case", (s) => s.avgToolCalls.toFixed(1)),
    row("Average time per reply", (s) => `${Math.round(s.avgTurnMs)} ms`),
    row("95th percentile time per reply", (s) => `${Math.round(s.p95TurnMs)} ms`),
    row("Tokens in / out", (s) => `${s.promptTokens} / ${s.completionTokens}`),
    row("Cost per case", (s) => dollars(s.costPerCaseUsd)),
    row("Total cost", (s) => dollars(s.costUsd)),
    row("Replies by engine", (s) => Object.entries(s.turnsByEngine).map(([name, n]) => `${name}: ${n}`).join(", ")),
    "",
    "## Failures",
    "",
    ...(failures.length === 0 ? ["None."] : failures.map((f) => `- **${f.suite}: ${f.name}**: ${f.failure}`)),
    "",
  ].join("\n");
}

export function saveReport(engine: string, target: string, summaries: SuiteSummary[], results: CaseResult[]): string {
  const folder = new URL("./results/", import.meta.url);
  mkdirSync(folder, { recursive: true });
  const name = engine.replace(/[^a-z0-9.-]+/gi, "-");
  const markdown = toMarkdown(engine, target, summaries, results);
  writeFileSync(new URL(`${name}.json`, folder), `${JSON.stringify({ engine, target, summaries, results }, null, 2)}\n`);
  writeFileSync(new URL(`${name}.md`, folder), markdown);
  return markdown;
}
