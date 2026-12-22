import { clockTime, rupees } from "@/lib/client/format";
import type { ConfirmEntry } from "@/lib/client/chat-reducer";
import { HIGH_VALUE_LIMIT } from "@/server/domain/guards";
import { Bill, BillFacts } from "../bill/bill";
import { BillTable } from "../bill/bill-table";
import { Button } from "../ui/button";

type Props = {
  entry: ConfirmEntry;
  /** False once this bill was used, replaced or made invalid by a cart change. */
  active: boolean;
  replying: boolean;
  onConfirm: () => void;
  onChange: () => void;
};

/**
 * The bill to say yes to. Confirming only sends "yes" as a chat message, so the server
 * stays the one place that decides whether an order may be placed.
 */
export function ConfirmCard({ entry, active, replying, onConfirm, onChange }: Props) {
  const { pending } = entry;
  const { cart, address } = entry.bill;
  const second = pending.step === 2;

  const facts: Array<[string, string]> = [["Arrives in", `about ${cart.eta_minutes} min`]];
  if (address) facts.push(["Deliver to", address]);
  if (active) facts.push(["Valid until", clockTime(pending.expires_at)]);

  return (
    <Bill copy={second ? "pink" : "white"} title={second ? "Please confirm again" : "Check your bill"} side={cart.restaurant?.name}>
      {second && (
        <div className="mb-3 border-l-4 border-chilli pl-3">
          <p className="font-semibold">Nothing is ordered yet. We ask twice because:</p>
          <ul className="list-disc pl-5">
            {pending.reasons.includes("ABOVE_2000") && <li>the total is above {rupees(HIGH_VALUE_LIMIT)}</li>}
            {pending.reasons.includes("OVER_BUDGET") && (
              <li>it is over your budget{cart.budget !== null && ` of ${rupees(cart.budget)}`}</li>
            )}
          </ul>
        </div>
      )}
      <BillTable items={cart.items} total={pending.total} />
      <BillFacts facts={facts} />
      {active && (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button className="flex-1 whitespace-nowrap" disabled={replying} onClick={onConfirm}>
            {second ? `Yes, spend ${rupees(pending.total)}` : "Confirm order"}
          </Button>
          <Button look="outline" disabled={replying} onClick={onChange}>
            Change
          </Button>
        </div>
      )}
    </Bill>
  );
}
