"use client";

import { STATUS_LABELS, shortDate } from "@/lib/client/format";
import { useOrderStream } from "@/lib/client/use-order-stream";
import { isFinal } from "@/server/domain/lifecycle";
import type { OrderView } from "@/server/mcp/schemas";
import { Bill, BillFacts } from "../bill/bill";
import { BillTable } from "../bill/bill-table";
import { CancelOrder } from "./cancel-order";
import { OrderSteps } from "./order-steps";
import { RideMap } from "./ride-map";

type Props = { order: OrderView; onChange: (order: OrderView) => void };

/** One order. While it is on its way the card follows the live status stream. */
export function OrderCard({ order, onChange }: Props) {
  const lost = useOrderStream(order, onChange);

  return (
    <Bill copy="white" title={order.restaurant.name} side={<StatusStamp order={order} />}>
      <OrderDetails order={order} />
      <RideMap order={order} />
      {lost && (
        <p className="mt-3 font-semibold text-chilli">Live updates stopped. Reload the page to see the latest status.</p>
      )}
      {order.can_cancel && <CancelOrder orderId={order.order_id} onChange={onChange} />}
    </Bill>
  );
}

export function OrderDetails({ order }: { order: OrderView }) {
  const facts: Array<[string, string]> = [
    ["Deliver to", order.delivery_address],
    ["Placed on", shortDate(order.placed_at)],
    ["Order id", order.order_id],
  ];
  if (!isFinal(order.status)) facts.unshift(["Arrives in", `about ${order.eta_minutes} min`]);
  return (
    <>
      <div className="grid items-start gap-x-8 gap-y-4 sm:grid-cols-[1fr_12rem]">
        <BillTable items={order.items} friends={order.friends} total={order.total} />
        <OrderSteps order={order} />
      </div>
      <BillFacts facts={facts} />
      {order.note && <p className="mt-3 text-ink-soft">{order.note}</p>}
    </>
  );
}

/** Looks like a rubber stamp on the bill. */
function StatusStamp({ order }: { order: OrderView }) {
  const colour = order.status === "CANCELLED" ? "border-chilli text-chilli" : "border-veg text-veg";
  return (
    <span className={`inline-block -rotate-3 rounded-lg border-3 px-2 py-0.5 text-base font-bold ${colour}`}>
      {STATUS_LABELS[order.status]}
    </span>
  );
}
