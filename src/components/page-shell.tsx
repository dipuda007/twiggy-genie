import type { ReactNode } from "react";

type Props = {
  title: string;
  intro?: ReactNode;
  /** For pages that bring their own panels, such as bills. */
  bare?: boolean;
  children: ReactNode;
};

/** Heading and reading width for every page except the chat and the landing page. */
export function PageShell({ title, intro, bare = false, children }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
      {intro && <p className="mt-3 max-w-prose text-ink-soft">{intro}</p>}
      {children && <div className={`mt-6 space-y-6 ${bare ? "" : "panel p-4 sm:p-6"}`}>{children}</div>}
    </main>
  );
}
