import type { ReactNode } from "react";
import { ComicText } from "../ui/comic-text";

const COPIES = { white: "", yellow: "bill-yellow", pink: "bill-pink" } as const;

type BillProps = {
  copy: keyof typeof COPIES;
  title: string;
  /** Small text next to the title, for example the order number. */
  side?: ReactNode;
  children: ReactNode;
};

/** The colour of the paper says what the bill is for: yellow is the cart, white asks for a yes, pink for a second one. */
export function Bill({ copy, title, side, children }: BillProps) {
  return (
    <article className={`panel ${COPIES[copy]} px-4 pt-4 pb-4 text-ink sm:px-5`}>
      <header className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="font-display text-2xl leading-tight">
          <ComicText>{title}</ComicText>
        </h2>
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
