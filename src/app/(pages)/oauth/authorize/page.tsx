import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ConsentForm } from "@/components/connect/consent-form";
import { PageShell } from "@/components/page-shell";
import { SiteHeader } from "@/components/site-header";
import { ErrorBox } from "@/components/ui/error-box";
import { withReturn } from "@/lib/return-path";
import { getDb } from "@/server/db/client";
import { toDomainError } from "@/server/errors";
import { REQUEST_FIELDS, readAuthRequest } from "@/server/oauth/authorize";
import { OAuthError } from "@/server/oauth/http";
import { originOf } from "@/server/oauth/metadata";
import { currentUser } from "../../current-user";

export const metadata: Metadata = { title: "Connect an app", robots: { index: false }, referrer: "no-referrer" };

type Search = Record<string, string | string[] | undefined>;

/** An assistant sends its user here. Logging in comes first, then the question whether to allow it. */
export default async function AuthorizePage({ searchParams }: { searchParams: Promise<Search> }) {
  const given = await searchParams;
  const fields = REQUEST_FIELDS.flatMap((name) => (typeof given[name] === "string" ? [[name, given[name]] as [string, string]] : []));
  const params = new URLSearchParams(fields);

  const outcome = await readAuthRequest(await getDb(), params, originOf(await headers())).catch((error: unknown) =>
    error instanceof OAuthError ? error : toDomainError(error),
  );
  if (outcome instanceof OAuthError && outcome.sendBackTo) redirect(outcome.sendBackTo);
  const user = await currentUser();
  if (outcome instanceof Error) {
    return (
      <>
        <SiteHeader signedIn={user !== null} />
        <PageShell title="This app cannot be connected">
          <ErrorBox>{outcome.message}</ErrorBox>
        </PageShell>
      </>
    );
  }
  if (!user) redirect(withReturn("/login", `/oauth/authorize?${params}`));

  return (
    <>
      <SiteHeader signedIn />
      <PageShell title={`Connect ${outcome.client.name}?`}>
        <ConsentForm request={outcome} user={user} fields={fields} />
      </PageShell>
    </>
  );
}
