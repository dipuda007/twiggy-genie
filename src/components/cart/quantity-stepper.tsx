import { MAX_QTY_PER_DISH } from "@/server/domain/guards";
import { Icon } from "../ui/icons";

type Props = { dish: string; quantity: number; locked: boolean; onQuantity: (quantity: number) => void };

const STEP = "grid size-11 place-items-center hover:bg-ink/10 disabled:opacity-40 disabled:cursor-not-allowed";

export function QuantityStepper({ dish, quantity, locked, onQuantity }: Props) {
  return (
    <div role="group" aria-label={`Quantity of ${dish}`} className="flex items-center rounded-lg border border-line">
      <button type="button" className={STEP} aria-label={`One less ${dish}`} disabled={locked} onClick={() => onQuantity(quantity - 1)}>
        <Icon name="minus" />
      </button>
      <span aria-live="polite" className="min-w-8 text-center font-semibold">
        {quantity}
      </span>
      <button
        type="button"
        className={STEP}
        aria-label={`One more ${dish}`}
        disabled={locked || quantity >= MAX_QTY_PER_DISH}
        onClick={() => onQuantity(quantity + 1)}
      >
        <Icon name="plus" />
      </button>
    </div>
  );
}
