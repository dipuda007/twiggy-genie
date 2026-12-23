import { etaText, rulesText, rupees } from "@/lib/client/format";
import type { Profile } from "@/lib/client/types";
import type { CartView } from "@/server/mcp/schemas";
import { Bill, BillFacts } from "../bill/bill";
import { Button } from "../ui/button";
import { ErrorBox } from "../ui/error-box";
import { BudgetMeter } from "./budget-meter";
import { CartLine } from "./cart-line";
import { GroupPanel } from "./group-panel";
import { Suggestions } from "./suggestions";

type Props = {
  cart: CartView | null;
  error: string | null;
  profile: Profile | undefined;
  /** True while the genie is replying, because it may be changing the cart too. */
  locked: boolean;
  onQuantity: (dishId: string, quantity: number) => void;
  onClear: () => void;
  onShare: () => void;
  onStopSharing: () => void;
  onRemoveFriend: (friendId: string) => void;
  onSend: (text: string) => void;
};

export function CartPanel({ cart, error, profile, locked, onQuantity, onClear, onShare, onStopSharing, onRemoveFriend, onSend }: Props) {
  const friendsTotal = cart?.group?.friends.reduce((sum, friend) => sum + friend.subtotal, 0) ?? 0;
  return (
    <div className="space-y-3">
      {error && <ErrorBox>{error}</ErrorBox>}
      <Bill copy="yellow" title={cart?.restaurant?.name ?? "Your cart"} side={cart?.restaurant && itemCount(cart)}>
        {!cart && !error && <p className="text-ink-soft">Loading your cart.</p>}
        {cart?.item_count === 0 && (
          <>
            <p className="mb-5">Nothing here yet. Ask for something in the chat.</p>
            {profile && <Suggestions profile={profile} onPick={onSend} />}
          </>
        )}
        {cart && cart.item_count > 0 && (
          <>
            <ul className="border-t-2 border-ink">
              {cart.items.map((item) => (
                <CartLine
                  key={item.dish_id}
                  item={item}
                  locked={locked}
                  onQuantity={(quantity) => onQuantity(item.dish_id, quantity)}
                />
              ))}
            </ul>
            {friendsTotal > 0 && (
              <p className="flex items-baseline justify-between border-b border-rule py-3 font-semibold">
                <span>Dishes of your friends</span>
                <span>{rupees(friendsTotal)}</span>
              </p>
            )}
            <p className="flex items-baseline justify-between border-b-2 border-ink py-2">
              <span className="font-semibold">Total, no extra fees</span>
              <span className="text-2xl font-bold">{rupees(cart.total)}</span>
            </p>
            {cart.budget !== null && <BudgetMeter total={cart.total} budget={cart.budget} />}
            <BillFacts
              facts={[
                ["Arrives in", etaText(cart.eta_minutes)],
                ["Your rules", rulesText(cart.applied_rules)],
              ]}
            />
            <ul className="mt-3 space-y-1 font-semibold text-chilli">
              {cart.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button className="flex-1" disabled={locked} onClick={() => onSend("Check out")}>
                Check out
              </Button>
              <Button look="plain" disabled={locked} onClick={onClear}>
                Empty cart
              </Button>
            </div>
          </>
        )}
        {cart && (cart.item_count > 0 || cart.group) && (
          <GroupPanel cart={cart} locked={locked} onShare={onShare} onStop={onStopSharing} onRemove={onRemoveFriend} />
        )}
      </Bill>
    </div>
  );
}

export function itemCount(cart: CartView): string {
  return cart.item_count === 1 ? "1 item" : `${cart.item_count} items`;
}
