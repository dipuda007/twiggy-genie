import Link from "next/link";
import type { ComponentProps } from "react";

const BASE =
  "inline-flex min-h-11 items-center justify-center gap-2 px-4 text-base font-bold disabled:opacity-50 disabled:cursor-not-allowed";

const LOOKS = {
  solid: "key bg-marigold text-on-marigold hover:brightness-105",
  outline: "key bg-paper text-ink hover:bg-counter",
  danger: "key bg-paper text-chilli hover:bg-counter",
  plain: "text-ink underline decoration-rule decoration-2 underline-offset-4 hover:decoration-ink",
} as const;

type Look = keyof typeof LOOKS;

export function Button({ look = "solid", className = "", ...props }: ComponentProps<"button"> & { look?: Look }) {
  return <button type="button" className={`${BASE} ${LOOKS[look]} ${className}`} {...props} />;
}

export function ButtonLink({ look = "solid", className = "", ...props }: ComponentProps<typeof Link> & { look?: Look }) {
  return <Link className={`${BASE} ${LOOKS[look]} ${className}`} {...props} />;
}
