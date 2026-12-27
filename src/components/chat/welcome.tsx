import { examplesFor } from "@/lib/client/ideas";
import type { Me } from "@/lib/client/types";
import { Genie } from "../ui/genie";

/** Shown before the first message. The examples are chosen to show the rules the server checks. */
export function Welcome({ me, onPick }: { me: Me; onPick: (text: string) => void }) {
  return (
    <div className="pt-2 sm:pt-6">
      <div className="flex items-end gap-5">
        <Genie pose="hello" className="floating h-28 w-auto shrink-0 sm:h-64" />
        <h2 className="bubble bubble-left mb-3 bg-paper px-4 py-3 font-display text-2xl leading-none sm:mb-20 sm:px-5 sm:py-4 sm:text-5xl">
          {me.user.name.split(" ")[0]}, what would you like to eat?
        </h2>
      </div>
      <p className="mt-4 max-w-prose">
        Say it in your own words. Your diet, allergens, address and budget come from your profile, and nothing is ordered
        until you say yes to the bill.
      </p>
      <ul className="mt-5 grid gap-3 sm:grid-cols-3">
        {examplesFor(me.profile, me.has_orders).map(({ text, shows }) => (
          <li key={text} className="flex">
            <button type="button" onClick={() => onPick(text)} className="key w-full bg-paper px-4 py-3 text-left hover:bg-yellow-paper">
              <span className="block font-bold">{text}</span>
              <span className="mt-0.5 block text-sm">{shows}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
