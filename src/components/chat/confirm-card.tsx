import { useEffect, useState } from "react";
import type { ConfirmEntry } from "@/lib/client/chat-state";
import { clockTime, etaText, rupees } from "@/lib/client/format";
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
 * The bill to say yes to. Confirming only sends "yes" with the id of this bill as a chat
 * message, so the server stays the one place that decides whether an order may be placed.
 */
export function ConfirmCard({ entry, active, replying, onConfirm, onChange }: Props) {
  const { pending, replaced } = entry;
  const { cart } = pending;
  const second = pending.step === 2;

  const facts: Array<[string, string]> = [
    ["Arrives in", etaText(cart.eta_minutes)],
    ["Deliver to", pending.delivery_address],
  ];
  if (active) facts.push(["Valid until", clockTime(pending.expires_at)]);

  return (
    <Bill copy={second ? "pink" : "white"} title={second ? "Please confirm again" : "Check your bill"} side={cart.restaurant?.name}>
      {second && <WhyTwice entry={entry} />}
      <BillTable items={cart.items} friends={cart.group?.friends} total={pending.total} />
      <BillFacts facts={facts} />
      {replaced && <p className="mt-4 font-semibold">This bill was replaced by the newer one below.</p>}
      {active && !second && (
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Button disabled={replying} onClick={onConfirm}>
            Confirm order
          </Button>
          <Button look="outline" disabled={replying} onClick={onChange}>
            Change
          </Button>
        </div>
      )}
      {active && second && (
        <SecondYes total={pending.total} replying={replying} onConfirm={onConfirm} onChange={onChange} />
      )}
    </Bill>
  );
}

function WhyTwice({ entry: { pending } }: { entry: ConfirmEntry }) {
  const limit = pending.cart.budget;
  return (
    <div className="mb-3 rounded-lg border-2 border-ink px-3 py-2">
      <p className="font-semibold">Nothing is ordered yet. We ask twice because:</p>
      <ul className="list-disc pl-5">
        {pending.reasons.includes("ABOVE_2000") && <li>the total is above {rupees(HIGH_VALUE_LIMIT)}</li>}
        {pending.reasons.includes("OVER_BUDGET") && (
          <li>it is over your spending limit{limit !== null && ` of ${rupees(limit)}`}</li>
        )}
      </ul>
    </div>
  );
}

const READING_TIME_MS = 1500;

type SecondYesProps = { total: number; replying: boolean; onConfirm: () => void; onChange: () => void };

/**
 * One double click must not pass both confirmations. So the two buttons swap sides: a second
 * click on the same spot hits "Change", wherever the page has scrolled to. The wait is a second
 * guard, and gives time to read why we ask again.
 */
function SecondYes({ total, replying, onConfirm, onChange }: SecondYesProps) {
  const [waiting, setWaiting] = useState(true);

  useEffect(() => {
    if (replying) return;
    const timer = setTimeout(() => setWaiting(false), READING_TIME_MS);
    return () => clearTimeout(timer);
  }, [replying]);

  return (
    <>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Button look="outline" disabled={replying} onClick={onChange}>
          Change
        </Button>
        <Button disabled={replying || waiting} onClick={onConfirm}>
          Yes, spend {rupees(total)}
        </Button>
      </div>
      <p className="mt-2 text-sm text-ink-soft">
        {waiting ? "Please read this first. The button works in a moment." : "The order is placed when you press yes."}
      </p>
    </>
  );
}
