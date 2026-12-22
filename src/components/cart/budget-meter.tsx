import { rupees } from "@/lib/client/format";

export function BudgetMeter({ total, budget }: { total: number; budget: number }) {
  const over = total > budget;
  const text = over
    ? `${rupees(total - budget)} over your ${rupees(budget)} budget`
    : `${rupees(budget - total)} left of your ${rupees(budget)} budget`;
  return (
    <div className="mt-3">
      <p className={over ? "font-semibold text-chilli" : "text-ink-soft"}>{text}</p>
      <div
        role="meter"
        aria-label="Budget used"
        aria-valuemin={0}
        aria-valuemax={budget}
        aria-valuenow={Math.min(total, budget)}
        aria-valuetext={text}
        className="mt-1 h-2 border border-ink"
      >
        <div
          className={`h-full ${over ? "bg-chilli" : "bg-ink"}`}
          style={{ width: `${Math.min(100, (total / budget) * 100)}%` }}
        />
      </div>
    </div>
  );
}
