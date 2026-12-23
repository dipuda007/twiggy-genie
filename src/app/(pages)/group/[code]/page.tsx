import type { Metadata } from "next";
import { GroupOrder } from "@/components/group/group-order";
import { SiteHeader } from "@/components/site-header";
import { currentUser } from "../../current-user";

/** The link is a secret between friends, so search engines must not list it. */
export const metadata: Metadata = { title: "Group order", robots: { index: false }, referrer: "no-referrer" };

export default async function GroupPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return (
    <>
      <SiteHeader signedIn={(await currentUser()) !== null} />
      <GroupOrder code={code} />
    </>
  );
}
