import type { ReactNode } from "react";

type BillProps = {
  /** For a bill that asks for a second yes. Its outline is amber. */
  urgent?: boolean;
  title: string;
  /** Small text next to the title, for example the order number. */
  side?: ReactNode;
  children: ReactNode;
};

/** The cart, the bill to confirm and the placed order all look like this. */
export function Bill({ urgent = false, title, side, children }: BillProps) {
  return (
    <article className={`panel p-4 sm:p-5 ${urgent ? "border-egg" : ""}`}>
      <header className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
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
