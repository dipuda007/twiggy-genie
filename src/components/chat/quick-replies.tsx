export function QuickReplies({ replies, onPick }: { replies: string[]; onPick: (text: string) => void }) {
  if (replies.length === 0) return null;
  return (
    <ul aria-label="Quick replies" className="flex flex-wrap gap-2">
      {replies.map((reply) => (
        <li key={reply}>
          <button
            type="button"
            onClick={() => onPick(reply)}
            className="min-h-11 rounded-full border border-line px-4 hover:bg-ink/10"
          >
            {reply}
          </button>
        </li>
      ))}
    </ul>
  );
}
