"use client";

import { useEffect, useState } from "react";
import { api, errorText } from "@/lib/client/api";
import { STATUS_LABELS, rupees, shortDate } from "@/lib/client/format";
import { isFinal } from "@/server/domain/lifecycle";
import type { OrderView } from "@/server/mcp/schemas";
import { ButtonLink } from "../ui/button";
import { ErrorBox } from "../ui/error-box";
import { Icon } from "../ui/icons";
import { OrderCard, OrderDetails } from "./order-card";

export function OrderHistory() {
  const [orders, setOrders] = useState<OrderView[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ orders: OrderView[] }>("/api/orders").then(
      (data) => setOrders(data.orders),
      (e) => setError(errorText(e)),
    );
  }, []);

  function replace(changed: OrderView) {
    setOrders((all) => all && all.map((order) => (order.order_id === changed.order_id ? changed : order)));
  }

  if (error) return <ErrorBox>{error}</ErrorBox>;
  if (!orders) return <p className="text-ink-soft">Loading your orders.</p>;
  if (orders.length === 0) {
    return (
      <>
        <p>You have not ordered anything yet.</p>
        <ButtonLink href="/">Go to the chat</ButtonLink>
      </>
    );
  }

  const active = orders.filter((order) => !isFinal(order.status));
  const past = orders.filter((order) => isFinal(order.status));
  return (
    <>
      {active.map((order) => (
        <OrderCard key={order.order_id} order={order} onChange={replace} />
      ))}
      {past.length > 0 && (
        <section>
          <h2 className="mb-3 text-xl font-semibold tracking-tight">Past orders</h2>
          <ul className="border-t border-rule">
            {past.map((order) => (
              <li key={order.order_id} className="border-b border-rule">
                <PastOrder order={order} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function PastOrder({ order }: { order: OrderView }) {
  return (
    <details className="group">
      <summary className="flex min-h-14 items-center gap-3 py-2">
        <span className="min-w-0 flex-1">
          <span className="block font-semibold wrap-anywhere">{order.restaurant.name}</span>
          <span className="text-sm text-ink-soft">{shortDate(order.placed_at)}</span>
        </span>
        <span className={order.status === "CANCELLED" ? "text-chilli" : ""}>{STATUS_LABELS[order.status]}</span>
        <span className="w-20 text-right font-semibold">{rupees(order.total)}</span>
        <Icon name="chevron" className="size-4 group-open:rotate-90" />
      </summary>
      <div className="bg-paper p-4">
        <OrderDetails order={order} />
      </div>
    </details>
  );
}
