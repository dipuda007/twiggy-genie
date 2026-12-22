import { rupees } from "@/lib/client/format";
import { MAX_QTY_PER_DISH } from "@/server/domain/guards";
import type { CartView } from "@/server/mcp/schemas";
import { VegMark } from "../bill/veg-mark";
import { Icon } from "../ui/icons";

type CartItem = CartView["items"][number];
type Props = { item: CartItem; locked: boolean; onQuantity: (quantity: number) => void };

const STEP = "grid size-11 place-items-center hover:bg-ink/10 disabled:opacity-40 disabled:cursor-not-allowed";

export function CartLine({ item, locked, onQuantity }: Props) {
  return (
    <li className="border-b border-rule py-3">
      <div className="flex items-start gap-2">
        <VegMark type={item.veg_type} />
        <span className="min-w-0 flex-1 font-semibold wrap-anywhere">{item.name}</span>
        <span>{rupees(item.line_total)}</span>
      </div>
      <div className="mt-2 flex items-center gap-3">
        <div role="group" aria-label={`Quantity of ${item.name}`} className="flex items-center border border-ink">
          <button
            type="button"
            className={STEP}
            aria-label={`One less ${item.name}`}
            disabled={locked}
            onClick={() => onQuantity(item.quantity - 1)}
          >
            <Icon name="minus" />
          </button>
          <span aria-live="polite" className="min-w-8 text-center font-semibold">
            {item.quantity}
          </span>
          <button
            type="button"
            className={STEP}
            aria-label={`One more ${item.name}`}
            disabled={locked || item.quantity >= MAX_QTY_PER_DISH}
            onClick={() => onQuantity(item.quantity + 1)}
          >
            <Icon name="plus" />
          </button>
        </div>
        <span className="text-sm text-ink-soft">{rupees(item.unit_price)} each</span>
        <button
          type="button"
          aria-label={`Remove ${item.name}`}
          disabled={locked}
          onClick={() => onQuantity(0)}
          className="ml-auto min-h-11 px-1 text-sm underline underline-offset-4 disabled:opacity-40"
        >
          Remove
        </button>
      </div>
    </li>
  );
}
