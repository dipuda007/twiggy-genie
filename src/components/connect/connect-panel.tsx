"use client";

import { type FormEvent, useEffect, useState } from "react";
import { api, errorText } from "@/lib/client/api";
import { signInGuides, tokenGuides } from "@/lib/client/mcp-config";
import type { AccessToken, NewAccessToken } from "@/lib/client/types";
import { useBrowserValue } from "@/lib/client/use-browser-value";
import { Button } from "../ui/button";
import { ErrorBox } from "../ui/error-box";
import { TextField } from "../ui/field";
import { Section } from "../ui/section";
import { CopyBlock } from "./copy-block";
import { GuideList } from "./guide-list";
import { TokenList } from "./token-list";

export function ConnectPanel() {
  const [tokens, setTokens] = useState<AccessToken[]>([]);
  const [created, setCreated] = useState<NewAccessToken | null>(null);
  const [error, setError] = useState("");
  const url = `${useBrowserValue(() => window.location.origin, "")}/mcp`;

  async function run(action: () => Promise<unknown>) {
    setError("");
    try {
      await action();
      setTokens((await api<{ tokens: AccessToken[] }>("/api/me/tokens")).tokens);
    } catch (e) {
      setError(errorText(e));
    }
  }

  useEffect(() => {
    void run(async () => {});
  }, []);

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    void run(async () => {
      setCreated(await api<NewAccessToken>("/api/me/tokens", "POST", { label: new FormData(form).get("label") }));
      form.reset();
    });
  }

  function revoke(id: string) {
    void run(async () => {
      await api(`/api/me/tokens/${id}`, "DELETE");
      if (created?.id === id) setCreated(null);
    });
  }

  return (
    <>
      <Section title="Sign in from the assistant">
        <p className="max-w-prose">
          These clients only need the address. They open a page on this site where you allow them to order as you.
        </p>
        <GuideList guides={signInGuides(url)} />
      </Section>

      <Section title="Connected apps and tokens">
        <p className="max-w-prose">Everything here can order food as you. Revoke what you no longer use. It stops working at once.</p>
        {error && <ErrorBox>{error}</ErrorBox>}
        <TokenList tokens={tokens} onRevoke={revoke} />
      </Section>

      <Section title="Use a token instead">
        <p className="max-w-prose">
          For scripts, and for clients that cannot open a sign-in page. Make one token for each client.
        </p>
        <form onSubmit={create} className="flex flex-wrap items-end gap-3">
          <div className="min-w-56 flex-1">
            <TextField label="Name for the new token" name="label" required maxLength={60} placeholder="Claude on my laptop" />
          </div>
          <Button type="submit">Create token</Button>
        </form>
        {created && (
          <div role="status" className="border-l-4 border-marigold bg-paper p-4">
            <p className="mb-3 font-semibold">Copy this token now. We keep only a hash, so it cannot be shown again.</p>
            <CopyBlock label="access token" text={created.token} />
          </div>
        )}
        <p className="max-w-prose">{created ? "Your new token is already filled in below." : "Replace YOUR_TOKEN with your token."}</p>
        <GuideList guides={tokenGuides(url, created?.token ?? "YOUR_TOKEN")} />
      </Section>
    </>
  );
}
