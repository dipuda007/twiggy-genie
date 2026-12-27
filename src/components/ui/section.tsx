import type { ReactNode } from "react";

/** A titled part of a long page or form. */
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-5 border-t border-rule pt-6 first:border-0 first:pt-0">
      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      {children}
    </section>
  );
}
