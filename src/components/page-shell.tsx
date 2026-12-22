import type { ReactNode } from "react";

/** Heading and reading width for every page except the chat and the landing page. */
export function PageShell({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
      <h1 className="font-display text-4xl leading-tight sm:text-5xl">{title}</h1>
      {intro && <p className="mt-3 max-w-prose text-ink-soft">{intro}</p>}
      <div className="mt-8 space-y-6">{children}</div>
    </main>
  );
}
