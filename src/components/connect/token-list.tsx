import { shortDate } from "@/lib/client/format";
import type { AccessToken } from "@/lib/client/types";

export function TokenList({ tokens, onRevoke }: { tokens: AccessToken[]; onRevoke: (id: string) => void }) {
  if (tokens.length === 0) return <p className="text-ink-soft">Nothing is connected yet.</p>;
  return (
    <ul className="border-t-2 border-ink">
      {tokens.map((token) => (
        <li key={token.id} className="flex items-center gap-3 border-b border-rule py-1">
          <span className="min-w-0 flex-1">
            <span className="block font-semibold wrap-anywhere">{token.label}</span>
            <span className="text-sm text-ink-soft">
              {token.can_order ? "Can place orders" : "Can only fill the cart"}. {token.is_app ? "App connected" : "Token made"} {shortDate(token.created_at)}, expires {shortDate(token.expires_at)}
            </span>
          </span>
          <button
            type="button"
            onClick={() => onRevoke(token.id)}
            aria-label={`Revoke ${token.label}`}
            className="min-h-11 px-2 font-semibold text-chilli underline underline-offset-4"
          >
            Revoke
          </button>
        </li>
      ))}
    </ul>
  );
}
