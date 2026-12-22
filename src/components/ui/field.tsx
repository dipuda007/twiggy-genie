import type { ComponentProps, ReactNode } from "react";

const CONTROL = "min-h-11 w-full rounded-sm border-2 border-ink-soft bg-paper px-3 text-base text-ink placeholder:text-ink-soft";

type LabelProps = { label: string; hint?: string };

/** A labelled control. The label element wraps the input, so no ids are needed. */
function Labelled({ label, hint, children }: LabelProps & { children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block font-semibold">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-sm text-ink-soft">{hint}</span>}
    </label>
  );
}

export function TextField({ label, hint, ...props }: LabelProps & ComponentProps<"input">) {
  return (
    <Labelled label={label} hint={hint}>
      <input className={CONTROL} {...props} />
    </Labelled>
  );
}

export function SelectField({ label, hint, options, ...props }: LabelProps & ComponentProps<"select"> & { options: readonly string[] }) {
  return (
    <Labelled label={label} hint={hint}>
      <select className={CONTROL} {...props}>
        {options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
    </Labelled>
  );
}
