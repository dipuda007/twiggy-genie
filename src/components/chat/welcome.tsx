const EXAMPLES = ["Something spicy under ₹300 within 40 minutes", "A dinner without dairy or nuts", "My usual"];

/** Shown before the first message. The examples use rules the tools really check. */
export function Welcome({ name, onPick }: { name: string; onPick: (text: string) => void }) {
  return (
    <div className="pt-4 sm:pt-10">
      <h2 className="font-display text-4xl leading-tight text-balance sm:text-5xl">{name}, what would you like to eat?</h2>
      <p className="mt-3 max-w-prose text-ink-soft">
        Say it in your own words. Your diet, allergens, address and budget come from your profile, and nothing is ordered
        until you say yes to the bill.
      </p>
      <ul className="mt-6 max-w-md border-t border-rule">
        {EXAMPLES.map((example) => (
          <li key={example} className="border-b border-rule">
            <button type="button" onClick={() => onPick(example)} className="min-h-12 w-full py-2 text-left font-semibold hover:underline">
              {example}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
