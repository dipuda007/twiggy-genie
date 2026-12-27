import { examplesFor } from "@/lib/client/ideas";
import type { Me } from "@/lib/client/types";

/** Shown before the first message. The examples are chosen to show the rules the server checks. */
export function Welcome({ me, onPick }: { me: Me; onPick: (text: string) => void }) {
  return (
    <div className="pt-6 sm:pt-[12vh]">
      <h2 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
        {me.user.name.split(" ")[0]}, what would you like to eat?
      </h2>
      <p className="mt-3 max-w-prose text-ink-soft">
        Say it in your own words. Your diet, allergens, address and budget come from your profile, and nothing is ordered
        until you say yes to the bill.
      </p>
      <ul className="mt-8 grid gap-3 sm:grid-cols-3">
        {examplesFor(me.profile, me.has_orders).map(({ text, shows }) => (
          <li key={text} className="flex">
            <button
              type="button"
              onClick={() => onPick(text)}
              className="w-full rounded-xl border border-line px-4 py-3 text-left transition-colors hover:bg-ink/10"
            >
              <span className="block font-medium">{text}</span>
              <span className="mt-0.5 block text-sm text-ink-soft">{shows}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
