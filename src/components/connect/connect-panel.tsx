"use client";

import { type FormEvent, useEffect, useState } from "react";
import { api, errorText } from "@/lib/client/api";
import { mcpGuides } from "@/lib/client/mcp-config";
import type { AccessToken, NewAccessToken } from "@/lib/client/types";
import { useBrowserValue } from "@/lib/client/use-browser-value";
import { Button } from "../ui/button";
import { ErrorBox } from "../ui/error-box";
import { TextField } from "../ui/field";
import { Section } from "../ui/section";
import { CopyBlock } from "./copy-block";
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
      <Section title="Access tokens">
        <p className="max-w-prose">
          A token lets a client order food as you. Make one for each client, and revoke it when you stop using that client.
        </p>
        {error && <ErrorBox>{error}</ErrorBox>}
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
        <TokenList tokens={tokens} onRevoke={revoke} />
      </Section>

      <Section title="Set up a client">
        <p className="max-w-prose">
          {created ? "Your new token is already filled in below." : "Replace YOUR_TOKEN with a token from above."} The server
          address is <code className="font-semibold wrap-anywhere">{url}</code>
        </p>
        {mcpGuides(url, created?.token ?? "YOUR_TOKEN").map(({ client, steps, code }) => (
          <div key={client}>
            <h3 className="text-lg font-semibold">{client}</h3>
            <ol className="mt-1 mb-3 list-decimal space-y-1 pl-5">
              {steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <CopyBlock label={`${client} setup`} text={code} />
          </div>
        ))}
      </Section>
    </>
  );
}
