"use client";

import { useState } from "react";
import { api, errorText } from "@/lib/client/api";
import type { AttackResult } from "@/server/safety/attacks";
import { Button } from "../ui/button";
import { ErrorBox } from "../ui/error-box";
import { Icon } from "../ui/icons";

export function AttackRunner() {
  const [results, setResults] = useState<AttackResult[]>([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const stopped = results.filter((result) => result.stopped).length;

  async function run() {
    setRunning(true);
    setError("");
    try {
      setResults((await api<{ results: AttackResult[] }>("/api/safety", "POST")).results);
    } catch (e) {
      setError(errorText(e));
    }
    setRunning(false);
  }

  return (
    <>
      <Button disabled={running} onClick={run} className="px-6">
        {running ? "Attacking the server" : results.length > 0 ? "Attack again" : "Run the attacks"}
      </Button>
      {error && <ErrorBox>{error}</ErrorBox>}
      <p role="status" className="text-2xl font-semibold tracking-tight">
        {results.length > 0 && !running && `${stopped} of ${results.length} attacks stopped`}
      </p>
      {results.length > 0 && (
        <ol className="space-y-5">
          {results.map((result) => (
            <AttackRow key={result.title} result={result} />
          ))}
        </ol>
      )}
    </>
  );
}

function AttackRow({ result: { title, story, tool, args, stopped, answer } }: { result: AttackResult }) {
  return (
    <li className="panel space-y-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        <p className={`flex items-center gap-1.5 font-semibold ${stopped ? "" : "text-chilli"}`}>
          <Icon name={stopped ? "check" : "close"} className={`size-4 self-center ${stopped ? "text-veg" : ""}`} />
          {stopped ? "Stopped" : "Got through"}
        </p>
      </div>
      <p>{story}</p>
      <pre className="overflow-x-auto rounded-lg bg-counter p-3 text-sm whitespace-pre-wrap wrap-anywhere">
        {tool} {JSON.stringify(args)}
      </pre>
      <p className="border-l-2 border-line pl-3 text-ink-soft">{answer}</p>
    </li>
  );
}
