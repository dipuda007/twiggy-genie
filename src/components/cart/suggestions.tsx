"use client";

import { useBrowserValue } from "@/lib/client/use-browser-value";

type Slot = { from: number; name: string; ideas: string[] };

/** Ordered by start hour. Before 5 am the last slot still applies. */
const SLOTS: Slot[] = [
  { from: 5, name: "Breakfast", ideas: ["Masala dosa under ₹250", "Idli sambar, delivered fast", "A mild rava upma"] },
  { from: 11, name: "Lunch", ideas: ["A light veg lunch under ₹350", "Paneer biryani under ₹300", "Dal makhani and jeera rice"] },
  { from: 16, name: "Evening snack", ideas: ["Vada pav under ₹150", "Pani puri nearby", "Something sweet under ₹200"] },
  { from: 19, name: "Dinner", ideas: ["Dinner for two under ₹700", "A spicy biryani", "A vegetarian dinner under ₹350"] },
  { from: 23, name: "Late night", ideas: ["What is open right now?", "Biryani within 45 minutes", "A chocolate brownie"] },
];

function slotAt(hour: number): Slot {
  return SLOTS.findLast((slot) => hour >= slot.from) ?? SLOTS[SLOTS.length - 1]!;
}

/** Ideas for the time of day on the user's own clock. Tapping one sends it as a chat message. */
export function Suggestions({ onPick }: { onPick: (text: string) => void }) {
  const hour = Number(useBrowserValue(() => String(new Date().getHours()), "12"));
  const slot = slotAt(hour);
  return (
    <section>
      <h3 className="mb-2 font-semibold">{slot.name} ideas</h3>
      <ul className="border-t border-rule">
        {slot.ideas.map((idea) => (
          <li key={idea} className="border-b border-rule">
            <button type="button" onClick={() => onPick(idea)} className="min-h-11 w-full py-2 text-left hover:underline">
              {idea}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
