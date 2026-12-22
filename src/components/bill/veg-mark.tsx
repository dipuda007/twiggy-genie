import type { VegType } from "@/server/domain/guards";

const MARKS = {
  veg: { label: "Vegetarian", colour: "text-veg" },
  egg: { label: "Contains egg", colour: "text-egg" },
  nonveg: { label: "Non-vegetarian", colour: "text-nonveg" },
} as const;

/**
 * The mark printed on Indian food packets. Non-veg uses the triangle from the current
 * FSSAI rules, so the mark still works for people who cannot tell red from green.
 */
export function VegMark({ type }: { type: VegType }) {
  const { label, colour } = MARKS[type];
  return (
    <svg viewBox="0 0 16 16" role="img" aria-label={label} className={`mt-1 size-4 shrink-0 ${colour}`}>
      <rect x="1" y="1" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" />
      {type === "nonveg" ? (
        <path d="M8 4l4 7.5H4z" fill="currentColor" />
      ) : (
        <circle cx="8" cy="8" r="3.5" fill="currentColor" />
      )}
    </svg>
  );
}
