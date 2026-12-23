"use client";

import { type ComponentProps, type ReactNode, createContext, useContext, useEffect, useRef } from "react";
import { ApiError, type FieldProblem, errorText } from "@/lib/client/api";
import { ErrorBox } from "./error-box";

/** Lets each field find out by its own name whether the server complained about it. */
const ProblemContext = createContext<FieldProblem | null>(null);

export function useFieldProblem(name: string | undefined): string | null {
  const problem = useContext(ProblemContext);
  return problem !== null && problem.field === name ? problem.reason : null;
}

type Props = ComponentProps<"form"> & {
  /** What the last submit threw, or null. */
  error: unknown;
  actions: ReactNode;
};

/** A form that shows a server error beside the field it is about, or above the buttons if it is about none. */
export function Form({ error, actions, children, ...props }: Props) {
  const form = useRef<HTMLFormElement>(null);
  const problem = error instanceof ApiError ? error.problem : null;

  useEffect(() => {
    // The field can be far up in a long form. Focus also scrolls it into view.
    if (problem) form.current?.querySelector<HTMLElement>(`[name="${problem.field}"]`)?.focus();
  }, [problem]);

  return (
    <form ref={form} className="space-y-6" {...props}>
      <ProblemContext value={problem}>{children}</ProblemContext>
      {error !== null && !problem && <ErrorBox>{errorText(error)}</ErrorBox>}
      {actions}
    </form>
  );
}
