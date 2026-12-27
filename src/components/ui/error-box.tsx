import type { ReactNode } from "react";

/** An error the user has to know about. Screen readers announce it when it appears. */
export function ErrorBox({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="rounded-xl border-3 border-chilli bg-paper px-4 py-3 text-chilli">
      {children}
    </div>
  );
}
