import Link from "next/link";
import type { ComponentProps } from "react";

const BASE =
  "inline-flex min-h-11 items-center justify-center gap-2 px-4 rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed";

const LOOKS = {
  solid: "bg-primary text-on-primary hover:bg-primary/85",
  outline: "border border-line text-ink hover:bg-ink/10",
  danger: "border border-line text-chilli hover:bg-chilli/10",
  plain: "text-ink underline decoration-line underline-offset-4 hover:decoration-ink",
} as const;

type Look = keyof typeof LOOKS;

export function Button({ look = "solid", className = "", ...props }: ComponentProps<"button"> & { look?: Look }) {
  return <button type="button" className={`${BASE} ${LOOKS[look]} ${className}`} {...props} />;
}

export function ButtonLink({ look = "solid", className = "", ...props }: ComponentProps<typeof Link> & { look?: Look }) {
  return <Link className={`${BASE} ${LOOKS[look]} ${className}`} {...props} />;
}
