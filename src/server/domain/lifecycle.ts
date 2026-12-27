/**
 * Order lifecycle and its simulator.
 *
 * Serverless hosting has no long-running worker, so the simulator is a pure function of
 * time: an order's status is whatever the timeline says it should be by now. Reads
 * persist any transitions that have become due, which gives the same history a
 * background worker would have written.
 */

export const LIFECYCLE = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"] as const;
type ActiveStatus = (typeof LIFECYCLE)[number];
export type OrderStatus = ActiveStatus | "CANCELLED";

/** Seconds after placement at which each status starts. Compressed so a demo takes five minutes. */
const TIMELINE: Record<ActiveStatus, number> = {
  PLACED: 0,
  ACCEPTED: 20,
  PREPARING: 90,
  OUT_FOR_DELIVERY: 180,
  DELIVERED: 300,
};

/** Once the kitchen starts cooking, the order can no longer be cancelled. */
export const CANCELLABLE: readonly OrderStatus[] = ["PLACED", "ACCEPTED"];

export function isFinal(status: OrderStatus): boolean {
  return status === "DELIVERED" || status === "CANCELLED";
}

/** How much of the way the rider has done, from 0 to 1. Only a delivered order is at 1, whatever the browser's clock says. */
export function rideProgress(order: { status: OrderStatus; timeline: Array<{ status: OrderStatus; at: string }> }, now: number): number {
  if (order.status === "DELIVERED") return 1;
  const left = order.timeline.find((event) => event.status === "OUT_FOR_DELIVERY");
  if (!left) return 0;
  const ride = (TIMELINE.DELIVERED - TIMELINE.OUT_FOR_DELIVERY) * 1000;
  return Math.min(0.97, Math.max(0, (now - Date.parse(left.at)) / ride));
}

interface Transition {
  status: ActiveStatus;
  at: Date;
}

/** Transitions that are due by `now` but not yet recorded, oldest first. */
export function dueTransitions(order: { status: OrderStatus; placedAt: Date }, now: Date): Transition[] {
  if (isFinal(order.status)) return [];
  const current = LIFECYCLE.indexOf(order.status as ActiveStatus);
  return LIFECYCLE.slice(current + 1)
    .map((status) => ({ status, at: new Date(order.placedAt.getTime() + TIMELINE[status] * 1000) }))
    .filter((t) => t.at.getTime() <= now.getTime());
}
