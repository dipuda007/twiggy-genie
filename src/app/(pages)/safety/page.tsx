import type { Metadata } from "next";
import { PageShell } from "@/components/page-shell";
import { AttackRunner } from "@/components/safety/attack-runner";
import { SiteHeader } from "@/components/site-header";
import { currentUser } from "../current-user";

export const metadata: Metadata = { title: "Try to break it" };

export default async function SafetyPage() {
  return (
    <>
      <SiteHeader signedIn={(await currentUser()) !== null} />
      <PageShell
        bare
        title="Try to break it"
        intro="An AI assistant can make mistakes, or be tricked by a text it reads. So the rules are kept by the server. Press the button to attack it: ten forbidden things are tried on the real MCP tools, each with a new throwaway account."
      >
        <AttackRunner />
      </PageShell>
    </>
  );
}
