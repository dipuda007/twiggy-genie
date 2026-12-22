import { GenieApp } from "@/components/chat/genie-app";
import { Landing } from "@/components/landing/landing";
import { SiteHeader } from "@/components/site-header";
import { currentUser } from "./(pages)/current-user";

export default async function HomePage() {
  const user = await currentUser();
  if (!user) {
    return (
      <>
        <SiteHeader signedIn={false} />
        <Landing />
      </>
    );
  }
  return (
    <div className="flex h-dvh flex-col">
      <SiteHeader signedIn />
      <GenieApp firstName={user.name.split(" ")[0] ?? user.name} />
    </div>
  );
}
