/** Says honestly what is answering: a language model, or the built-in rules. */
export function ChatBar({ engine, canStart, onNew }: { engine: string; canStart: boolean; onNew: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-rule px-4 text-sm text-ink-soft">
      <p className="truncate">
        {engine === "rules" ? "Answered by built-in rules, no language model" : engine && `Answered by ${engine}`}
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
