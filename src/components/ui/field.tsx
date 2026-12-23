"use client";

import type { ComponentProps, ReactNode } from "react";
import { useFieldProblem } from "./form";

const CONTROL =
  "min-h-11 w-full rounded-sm border-2 border-ink-soft bg-paper px-3 text-base text-ink placeholder:text-ink-soft aria-invalid:border-chilli";

type LabelProps = { label: string; hint?: string };

/** What the server did not accept about one field, in words for the user. */
export function FieldProblem({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <span role="alert" className="mt-1 block font-semibold text-chilli">
      {text}
    </span>
  );
}

/** A labelled control. The label element wraps the input, so no ids are needed. */
function Labelled({ label, hint, problem, children }: LabelProps & { problem: string | null; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block font-semibold">{label}</span>
      {children}
      <FieldProblem text={problem} />
      {hint && <span className="mt-1 block text-sm text-ink-soft">{hint}</span>}
    </label>
  );
}

export function TextField({ label, hint, ...props }: LabelProps & ComponentProps<"input">) {
  const problem = useFieldProblem(props.name);
  return (
    <Labelled label={label} hint={hint} problem={problem}>
      <input className={CONTROL} aria-invalid={problem !== null} {...props} />
    </Labelled>
  );
}

export function SelectField({ label, hint, options, ...props }: LabelProps & ComponentProps<"select"> & { options: readonly string[] }) {
  const problem = useFieldProblem(props.name);
  return (
    <Labelled label={label} hint={hint} problem={problem}>
      <select className={CONTROL} aria-invalid={problem !== null} {...props}>
        {options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
    </Labelled>
  );
}
