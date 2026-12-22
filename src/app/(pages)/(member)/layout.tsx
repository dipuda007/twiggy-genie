import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { SiteHeader } from "@/components/site-header";
import { currentUser } from "../current-user";

/** Pages that need an account. The API checks the session again on every request. */
export default async function MemberLayout({ children }: { children: ReactNode }) {
  if (!(await currentUser())) redirect("/login");
  return (
    <>
      <SiteHeader signedIn />
      {children}
    </>
  );
}
