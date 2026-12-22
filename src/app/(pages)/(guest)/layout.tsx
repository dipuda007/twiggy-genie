import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { SiteHeader } from "@/components/site-header";
import { currentUser } from "../current-user";

/** Log in and sign up make no sense for someone who is already signed in. */
export default async function GuestLayout({ children }: { children: ReactNode }) {
  if (await currentUser()) redirect("/");
  return (
    <>
      <SiteHeader signedIn={false} />
      {children}
    </>
  );
}
