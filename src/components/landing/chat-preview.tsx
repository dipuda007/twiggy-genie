import { rupees } from "@/lib/client/format";

const STEPS = ["2 restaurants matched your rules", "Added to the cart", "Bill ready. Waiting for a yes"];

/** A still of one order in the chat. The dish, the restaurant and the price are from the sample data. */
export function ChatPreview() {
  return (
    <figure className="panel mx-auto max-w-2xl space-y-5 p-5 text-left shadow-2xl shadow-black sm:p-7">
      <figcaption className="sr-only">An example of an order in the chat</figcaption>
      <p className="ml-auto w-fit max-w-[85%] rounded-2xl bg-ink/10 px-4 py-2.5">something spicy under 300, no peanuts</p>
      <ol className="space-y-1 border-l border-line pl-3 text-sm text-ink-soft">
        {STEPS.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <p>How about a Mysore Masala Dosa? It fits your limit and has no peanuts.</p>
      <dl className="rounded-xl border border-rule p-4">
        <div className="flex justify-between gap-4 border-b border-rule pb-3">
          <dt>1 × Mysore Masala Dosa</dt>
          <dd>{rupees(272)}</dd>
        </div>
        <div className="flex justify-between gap-4 pt-3 font-semibold">
          <dt>Total, no extra fees</dt>
          <dd>{rupees(272)}</dd>
        </div>
      </dl>
      <p className="ml-auto w-fit rounded-2xl bg-ink/10 px-4 py-2.5">yes</p>
    </figure>
  );
}
