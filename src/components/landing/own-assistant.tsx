"use client";

import { useBrowserValue } from "@/lib/client/use-browser-value";
import { CopyBlock } from "../connect/copy-block";

const STEPS = [
  "In your assistant, add a custom connector or MCP server with this address.",
  "It opens this site. Log in, sign up or use the demo, and press Allow.",
  "Ask it for something to eat. It works with your food rules, your budget and your address.",
];

/** How to order without this site's chat, with an address that can be tried at once. */
export function OwnAssistant() {
  const url = `${useBrowserValue(() => window.location.origin, "")}/mcp`;
  return (
    <section id="assistant" className="mx-auto max-w-6xl px-4 pt-14 sm:px-6">
      <h2 className="font-display text-4xl sm:text-5xl">Order from your own assistant</h2>
      <div className="panel mt-5 grid gap-6 p-5 sm:p-7 lg:grid-cols-[1.1fr_1fr] lg:gap-16">
        <div className="max-w-prose space-y-4 text-lg">
          <p>
            Claude, Cursor and other MCP clients can use the same tools as the chat on this site. The server makes the checks,
            so they apply there as well.
          </p>
          <ol className="list-decimal space-y-2 pl-5">
            {STEPS.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
        <div className="space-y-4">
          <CopyBlock label="MCP address" text={url} />
          <p className="text-ink-soft">The Connect page has the exact steps for Claude, Claude Code and Cursor.</p>
        </div>
      </div>
    </section>
  );
}
