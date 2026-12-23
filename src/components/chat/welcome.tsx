import { examplesFor } from "@/lib/client/ideas";
import type { Me } from "@/lib/client/types";

/** Shown before the first message. The examples are chosen to show the rules the server checks. */
export function Welcome({ me, onPick }: { me: Me; onPick: (text: string) => void }) {
  return (
    <div className="pt-4 sm:pt-10">
      <h2 className="font-display text-4xl leading-tight text-balance sm:text-5xl">
        {me.user.name.split(" ")[0]}, what would you like to eat?
      </h2>
      <p className="mt-3 max-w-prose text-ink-soft">
        Say it in your own words. Your diet, allergens, address and budget come from your profile, and nothing is ordered
        until you say yes to the bill.
      </p>
      <ul className="mt-6 max-w-md border-t border-rule">
        {examplesFor(me.profile, me.has_orders).map(({ text, shows }) => (
          <li key={text} className="border-b border-rule">
            <button type="button" onClick={() => onPick(text)} className="group min-h-12 w-full py-2 text-left">
              <span className="block font-semibold group-hover:underline">{text}</span>
              <span className="block text-sm text-ink-soft">{shows}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
