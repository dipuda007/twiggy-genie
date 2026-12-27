import { engineName } from "@/lib/client/format";

/** Says what would answer the next message. Each reply says itself what did answer. */
export function ChatBar({ engine, canStart, onNew }: { engine: string; canStart: boolean; onNew: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b-3 border-ink bg-paper px-4 text-sm text-ink-soft">
      <p className="truncate">
        {engine && `Uses ${engineName(engine)}`}
        {engine === "rules" && ", no language model"}
      </p>
      <button
        type="button"
        disabled={!canStart}
        onClick={onNew}
        className="min-h-11 shrink-0 font-semibold text-ink underline underline-offset-4 disabled:opacity-40"
      >
        New chat
      </button>
    </div>
  );
}
