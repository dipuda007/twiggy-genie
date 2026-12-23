import { rupees } from "@/lib/client/format";
import type { CartView } from "@/server/mcp/schemas";
import { VegMark } from "../bill/veg-mark";
import { QuantityStepper } from "./quantity-stepper";

type CartItem = CartView["items"][number];
type Props = { item: CartItem; locked: boolean; onQuantity: (quantity: number) => void };

export function CartLine({ item, locked, onQuantity }: Props) {
  return (
    <li className="border-b border-rule py-3">
      <div className="flex items-start gap-2">
        <VegMark type={item.veg_type} />
        <span className="min-w-0 flex-1 font-semibold wrap-anywhere">{item.name}</span>
        <span>{rupees(item.line_total)}</span>
      </div>
      <div className="mt-2 flex items-center gap-3">
        <QuantityStepper dish={item.name} quantity={item.quantity} locked={locked} onQuantity={onQuantity} />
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
