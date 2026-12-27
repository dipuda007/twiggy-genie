export function QuickReplies({ replies, onPick }: { replies: string[]; onPick: (text: string) => void }) {
  if (replies.length === 0) return null;
  return (
    <ul aria-label="Quick replies" className="flex flex-wrap gap-2">
      {replies.map((reply) => (
        <li key={reply}>
          <button
            type="button"
            onClick={() => onPick(reply)}
            className="key min-h-11 bg-paper px-4 font-bold hover:bg-yellow-paper"
          >
            {reply}
          </button>
        </li>
      ))}
    </ul>
  );
}
