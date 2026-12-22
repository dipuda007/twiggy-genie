import type { ReactNode } from "react";

/** A titled part of a long page or form, marked by a rule like the one on a bill. */
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-5 border-t-2 border-ink pt-4">
      <h2 className="font-display text-2xl">{title}</h2>
      {children}
    </section>
  );
}
