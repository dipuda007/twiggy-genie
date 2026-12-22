import type { ReactNode } from "react";

const COPIES = { white: "", yellow: "bill-yellow", pink: "bill-pink" } as const;

type BillProps = {
  copy: keyof typeof COPIES;
  title: string;
  /** Small text next to the title, for example the order number. */
  side?: ReactNode;
  children: ReactNode;
};

/** A sheet from the cash memo book. The colour says which copy it is. */
export function Bill({ copy, title, side, children }: BillProps) {
  return (
    <article className={`bill ${COPIES[copy]} px-4 pt-6 pb-4 text-ink sm:px-5`}>
      <header className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="font-display text-2xl leading-tight">{title}</h2>
        {side && <div className="shrink-0 text-sm text-ink-soft">{side}</div>}
      </header>
      {children}
    </article>
  );
}

/** Label and value rows under the total: ETA, address and so on. */
export function BillFacts({ facts }: { facts: Array<[label: string, value: ReactNode]> }) {
  return (
    <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
      {facts.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-ink-soft">{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
