"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { isFinal } from "@/server/domain/lifecycle";
import type { OrderView } from "@/server/mcp/schemas";

/**
 * Follows one order until it is delivered or cancelled. The server ends each stream after
 * about 50 seconds and EventSource opens the next one by itself.
 * Returns true when the browser has given up, so the card can say it is no longer live.
 */
export function useOrderStream(order: OrderView, onChange: (order: OrderView) => void): boolean {
  const [lost, setLost] = useState(false);
  const report = useEffectEvent(onChange);
  const done = isFinal(order.status);

  useEffect(() => {
    if (done) return;
    const source = new EventSource(`/api/orders/${order.order_id}/stream`);
    source.addEventListener("status", (event) => {
      setLost(false);
      report(JSON.parse(event.data) as OrderView);
    });
    source.onerror = () => setLost(source.readyState === EventSource.CLOSED);
    return () => source.close();
  }, [order.order_id, done]);

  return lost;
}
