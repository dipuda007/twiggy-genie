"use client";

import { useEffect, useId, useState } from "react";
import { api } from "@/lib/client/api";
import { mapView } from "@/lib/client/map";
import type { Ride } from "@/server/commerce/ride";
import { rideProgress } from "@/server/domain/lifecycle";
import type { OrderView } from "@/server/mcp/schemas";

const WIDTH = 400;
const HEIGHT = 150;
const MARGIN = 36;
/** Half the width of the longest area name, and the height of a name below its dot. */
const NAME = { x: 56, y: 28 };

/**
 * The restaurant, the delivery area and the rider between them, drawn to scale from the dataset. No map
 * service is asked, so nobody else learns where the user lives. The rider is simulated, like the status.
 */
export function RideMap({ order }: { order: OrderView }) {
  const [ride, setRide] = useState<Ride | null>(null);
  const [now, setNow] = useState(Date.now);
  const grid = useId();
  const riding = order.status === "OUT_FOR_DELIVERY";

  useEffect(() => {
    // The order works without its map, so a failure only means that no map appears.
    api<Ride>(`/api/orders/${order.order_id}/ride`).then(setRide, () => {});
  }, [order.order_id]);

  useEffect(() => {
    if (!riding) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [riding]);

  if (!ride || order.status === "CANCELLED") return null;
  const { place, square, squareKm } = mapView(ride.from, ride.to, WIDTH, HEIGHT, MARGIN);
  const from = place(ride.from);
  const to = place(ride.to);
  const progress = rideProgress(order, now);
  const rider = { x: from.x + (to.x - from.x) * progress, y: from.y + (to.y - from.y) * progress };

  return (
    <figure className="mt-4 max-w-lg">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={`Map from ${ride.from.name} to ${ride.to.name}`} className="w-full rounded-xl border-3 border-ink bg-counter">
        <pattern id={grid} width={square} height={square} patternUnits="userSpaceOnUse">
          <path d={`M${square} 0H0V${square}`} fill="none" className="stroke-rule" />
        </pattern>
        <rect width={WIDTH} height={HEIGHT} fill={`url(#${grid})`} />
        {ride.kitchens.map(place).map(({ x, y }, i) => (
          <circle key={i} cx={x} cy={y} r="3" className="fill-rule" />
        ))}
        {ride.areas.map((area) => {
          const { x, y } = place(area);
          const inside = Math.min(WIDTH - NAME.x, Math.max(NAME.x, x));
          const goal = area.name === ride.to.name;
          // Other areas are only for orientation, so a name that would be cut off is left out.
          if (!goal && (inside !== x || y < 0 || y + NAME.y > HEIGHT - 4)) return null;
          return (
            <text key={area.name} x={inside} y={y + NAME.y} textAnchor="middle" className={`text-sm ${goal ? "fill-ink font-bold" : "fill-ink-soft"}`}>
              {area.name}
            </text>
          );
        })}
        <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} className="stroke-ink" strokeWidth="3" strokeDasharray="1 8" strokeLinecap="round" />
        <rect x={from.x - 8} y={from.y - 8} width="16" height="16" className="fill-paper stroke-ink" strokeWidth="3" />
        <circle cx={to.x} cy={to.y} r="9" className="fill-paper stroke-ink" strokeWidth="3" />
        <g style={{ transform: `translate(${rider.x}px, ${rider.y}px)` }} className="motion-safe:transition-transform motion-safe:duration-1000 motion-safe:ease-linear">
          <circle r="16" className="fill-marigold stroke-on-marigold" strokeWidth="2.5" />
          <g fill="none" className="stroke-on-marigold" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="-7" cy="5" r="3" />
            <circle cx="7" cy="5" r="3" />
            <path d="M-4 5h5l4-9H2M7 2 5-4M-9-1h6v3" />
          </g>
        </g>
      </svg>
      <figcaption className="mt-1 text-sm text-ink-soft">
        {whereabouts(progress, ride)} About {ride.km} km by road. One square is {squareKm} km.
      </figcaption>
    </figure>
  );
}

function whereabouts(progress: number, ride: Ride): string {
  if (progress === 0) return `The rider waits at ${ride.from.name}.`;
  if (progress === 1) return `Delivered to ${ride.to.name}.`;
  return `The rider has done ${Math.round(progress * 100)}% of the way to ${ride.to.name}.`;
}
