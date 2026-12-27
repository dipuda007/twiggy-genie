import { PageShell } from "@/components/page-shell";
import { SiteHeader } from "@/components/site-header";
import { ButtonLink } from "@/components/ui/button";
import { currentUser } from "./(pages)/current-user";

export default async function NotFound() {
  const signedIn = (await currentUser()) !== null;
  return (
    <>
      <SiteHeader signedIn={signedIn} />
      <PageShell bare title="There is no page here" intro="The address may be mistyped, or the page may have moved.">
        <ButtonLink href="/">{signedIn ? "Go to the chat" : "Go to the home page"}</ButtonLink>
      </PageShell>
    </>
  );
}
