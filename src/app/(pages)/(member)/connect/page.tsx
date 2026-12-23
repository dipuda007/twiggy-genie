import type { Metadata } from "next";
import { ConnectPanel } from "@/components/connect/connect-panel";
import { PageShell } from "@/components/page-shell";

export const metadata: Metadata = { title: "Connect" };

export default function ConnectPage() {
  return (
    <PageShell
      title="Connect your assistant"
      intro="The chat here uses a set of MCP tools. Any MCP client can use the same tools with your account, your food rules and the same confirmation steps."
    >
      <ConnectPanel />
    </PageShell>
  );
}
