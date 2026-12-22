import Link from "next/link";
import type { ComponentProps } from "react";

const BASE =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-sm px-4 text-base font-semibold disabled:opacity-50 disabled:cursor-not-allowed";

const LOOKS = {
  solid: "bg-action text-on-action hover:brightness-110",
  outline: "border-2 border-action text-action hover:bg-action/10",
  danger: "border-2 border-chilli text-chilli hover:bg-chilli/10",
  plain: "text-ink underline decoration-rule decoration-2 underline-offset-4 hover:decoration-ink",
} as const;

type Look = keyof typeof LOOKS;

export function Button({ look = "solid", className = "", ...props }: ComponentProps<"button"> & { look?: Look }) {
  return <button type="button" className={`${BASE} ${LOOKS[look]} ${className}`} {...props} />;
}

export function ButtonLink({ look = "solid", className = "", ...props }: ComponentProps<typeof Link> & { look?: Look }) {
  return <Link className={`${BASE} ${LOOKS[look]} ${className}`} {...props} />;
}
