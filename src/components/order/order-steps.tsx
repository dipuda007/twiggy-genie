import { STATUS_LABELS, clockTime } from "@/lib/client/format";
import { LIFECYCLE } from "@/server/domain/lifecycle";
import type { OrderView } from "@/server/mcp/schemas";
import { Icon } from "../ui/icons";

/** The five steps of an order. A cancelled order shows only what really happened. */
export function OrderSteps({ order }: { order: OrderView }) {
  const reachedAt = new Map(order.timeline.map((event) => [event.status, event.at]));
  const steps = order.status === "CANCELLED" ? order.timeline.map((event) => event.status) : LIFECYCLE;
  return (
    <ol aria-label="Order progress" className="space-y-1">
      {steps.map((status) => {
        const at = reachedAt.get(status);
        const current = status === order.status;
        return (
          <li key={status} aria-current={current ? "step" : undefined} className="flex items-center gap-2">
            <span className={`grid size-5 place-items-center rounded-full border ${at ? "border-ink bg-ink text-paper" : "border-line"}`}>
              {at && <Icon name="check" className="size-3.5" />}
            </span>
            <span className={current ? "font-semibold" : at ? "" : "text-ink-soft"}>{STATUS_LABELS[status]}</span>
            {at && (
              <time dateTime={at} className="ml-auto text-sm text-ink-soft">
                {clockTime(at)}
              </time>
            )}
          </li>
        );
      })}
    </ol>
  );
}
