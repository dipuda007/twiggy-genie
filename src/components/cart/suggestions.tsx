"use client";

import { ideasAt } from "@/lib/client/ideas";
import type { Profile } from "@/lib/client/types";
import { useBrowserValue } from "@/lib/client/use-browser-value";

type Props = { profile: Profile; onPick: (text: string) => void };

/** Ideas for the time of day on the user's own clock. Tapping one sends it as a chat message. */
export function Suggestions({ profile, onPick }: Props) {
  const hour = Number(useBrowserValue(() => String(new Date().getHours()), "12"));
  const { name, ideas } = ideasAt(hour, profile);
  // With several allergies together, none of our ideas may fit.
  if (ideas.length === 0) return null;
  return (
    <section>
      <h3 className="mb-2 font-semibold">{name} ideas</h3>
      <ul className="border-t border-rule">
        {ideas.map((idea) => (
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
