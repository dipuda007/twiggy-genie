"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export function NavLink({ href, className, children }: { href: string; className: string; children: ReactNode }) {
  const current = usePathname() === href;
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={`${className} underline-offset-8 hover:underline decoration-marigold decoration-4 aria-[current=page]:underline`}
    >
      {children}
    </Link>
  );
}
