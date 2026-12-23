import { GenieApp } from "@/components/chat/genie-app";
import { Landing } from "@/components/landing/landing";
import { SiteHeader } from "@/components/site-header";
import { currentUser } from "./(pages)/current-user";

export default async function HomePage() {
  if (!(await currentUser())) {
    return (
      <>
        <SiteHeader signedIn={false} />
        <Landing />
      </>
    );
  }
  return (
    <div className="flex h-dvh flex-col">
      {/* Visible only when it has keyboard focus. Saves tabbing through the header and every tool call. */}
      <a href="#message" className="sr-only focus:not-sr-only focus:absolute focus:z-10 focus:bg-paper focus:p-3">
        Skip to message
      </a>
      <SiteHeader signedIn />
      <GenieApp />
    </div>
  );
}
