import { rulesText, rupees } from "@/lib/client/format";
import type { CartView } from "@/server/mcp/schemas";
import { CopyBlock } from "../connect/copy-block";
import { Button, ButtonLink } from "../ui/button";

type Props = {
  cart: CartView;
  locked: boolean;
  onShare: () => void;
  onStop: () => void;
  onRemove: (friendId: string) => void;
};

/** Ordering together: the link for friends, and what each of them chose. */
export function GroupPanel({ cart, locked, onShare, onStop, onRemove }: Props) {
  const { group } = cart;
  if (!group) {
    return (
      <div className="mt-4 border-t border-rule pt-3">
        <Button look="outline" className="w-full" disabled={locked} onClick={onShare}>
          Order with friends
        </Button>
        <p className="mt-2 text-sm text-ink-soft">You get a link. Friends add their own dishes, without an account.</p>
      </div>
    );
  }
  const link = new URL(group.path, window.location.origin).href;
  const message = `Add your dishes to our order from ${cart.restaurant?.name ?? "Twiggy"}: ${link}`;
  return (
    <section aria-label="Group order" className="mt-4 border-t-2 border-ink pt-3">
      <h3 className="mb-2 font-semibold">Send this link to your friends</h3>
      <CopyBlock label="link for friends" text={link} />
      <ButtonLink look="plain" className="mt-1 px-0!" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">
        Send on WhatsApp
      </ButtonLink>
      <ul aria-label="Friends in this order" className="mt-3 border-t border-rule">
        {group.friends.map((friend) => (
          <li key={friend.friend_id} className="border-b border-rule py-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-semibold wrap-anywhere">{friend.name}</span>
              <span>{rupees(friend.subtotal)}</span>
            </div>
            <p className="text-sm text-ink-soft">{rulesText(friend.applied_rules)}</p>
            {friend.items.length === 0 && <p className="text-sm">Still choosing</p>}
            {friend.items.map((item) => (
              <p key={item.dish_id} className="text-sm wrap-anywhere">
                {item.quantity} x {item.name}
              </p>
            ))}
            <button
              type="button"
              disabled={locked}
              onClick={() => onRemove(friend.friend_id)}
              className="min-h-11 text-sm underline underline-offset-4 disabled:opacity-40"
            >
              Remove {friend.name}
            </button>
          </li>
        ))}
      </ul>
      {group.friends.length === 0 && <p className="mt-2 text-ink-soft">Nobody has joined yet. Their dishes will show up here.</p>}
      <Button look="plain" className="mt-1 px-0!" disabled={locked} onClick={onStop}>
        {group.friends.length === 0 ? "Stop sharing" : "Stop sharing and drop friends' dishes"}
      </Button>
    </section>
  );
}
