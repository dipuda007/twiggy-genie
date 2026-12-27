"use client";

import { type ReactNode, useEffect } from "react";
import type { ChatState } from "@/lib/client/chat-state";
import { useStickToBottom } from "@/lib/client/use-stick-to-bottom";
import { Icon } from "../ui/icons";
import { type EntryActions, EntryView } from "./entry-view";

type Props = EntryActions & { state: ChatState; welcome: ReactNode };

export function Thread({ state, welcome, ...actions }: Props) {
  const { box, content, away, toBottom, onScroll } = useStickToBottom();
  const replying = state.phase === "replying";
  const last = state.entries.at(-1);
  // A new chat can already hold the card of an order that is still on its way.
  const noMessages = !state.entries.some((entry) => entry.kind === "message" || entry.kind === "error");
  const waitingForFirstWord = replying && (last?.kind !== "message" || last.role === "user" || isBlank(last));

  // Sending a message is a clear sign the user wants to see the end of the chat.
  useEffect(() => {
    if (replying) toBottom();
  }, [replying, toBottom]);

  return (
    <div className="relative min-h-0 flex-1">
      <div ref={box} onScroll={onScroll} className="relative h-full overflow-y-auto [scrollbar-width:thin]">
        <div
          ref={content}
          role="log"
          aria-live="polite"
          aria-label="Conversation"
          // Busy holds back the announcement until the whole reply is there.
          aria-busy={replying || state.phase === "resuming"}
          className="mx-auto max-w-3xl space-y-5 px-4 py-6"
        >
          {state.phase === "loading" && <p className="text-ink-soft">Loading your chat.</p>}
          {state.phase === "ready" && noMessages && welcome}
          {state.entries.map((entry) => (
            <EntryView
              key={entry.id}
              entry={entry}
              pendingId={state.pending?.confirmation_id}
              replying={state.phase !== "ready"}
              {...actions}
            />
          ))}
          {waitingForFirstWord && <p className="waiting font-display text-xl">The genie is thinking...</p>}
          {state.phase === "resuming" && <p className="waiting font-display text-xl">The genie is still writing this reply...</p>}
        </div>
      </div>
      {away && (
        <button
          type="button"
          onClick={toBottom}
          className="absolute bottom-3 left-1/2 flex min-h-11 -translate-x-1/2 items-center gap-2 rounded-xl border-3 border-ink bg-paper px-4 font-semibold"
        >
          Latest <Icon name="down" className="size-4" />
        </button>
      )}
    </div>
  );
}

function isBlank(entry: { content: string; trace: unknown[] }): boolean {
  return !entry.content && entry.trace.length === 0;
}
