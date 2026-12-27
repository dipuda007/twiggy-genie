import { rupees } from "@/lib/client/format";

/** `budget` can come from the profile or from the chat, so the text says "limit" for both. */
export function BudgetMeter({ total, budget }: { total: number; budget: number }) {
  const over = total > budget;
  const text = over
    ? `${rupees(total - budget)} over your ${rupees(budget)} spending limit`
    : `${rupees(budget - total)} left of your ${rupees(budget)} spending limit`;
  return (
    <div className="mt-3">
      <p className={over ? "font-semibold text-chilli" : "text-ink-soft"}>{text}</p>
      <div
        role="meter"
        aria-label="Spending limit used"
        aria-valuemin={0}
        aria-valuemax={budget}
        aria-valuenow={Math.min(total, budget)}
        aria-valuetext={text}
        className="mt-1 h-1.5 overflow-hidden rounded-full bg-ink/15"
      >
        <div
          className={`h-full ${over ? "bg-chilli" : "bg-ink"}`}
          style={{ width: `${Math.min(100, (total / budget) * 100)}%` }}
        />
      </div>
    </div>
  );
}
