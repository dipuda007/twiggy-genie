"use client";

import { type FormEvent, type ReactNode, useState } from "react";
import { api, errorText } from "@/lib/client/api";
import { Button } from "../ui/button";
import { ErrorBox } from "../ui/error-box";

type Props = {
  endpoint: string;
  submitLabel: string;
  readBody: (form: FormData) => unknown;
  children: ReactNode;
};

/** Sends the form, then opens the app. Used by log in and sign up. */
export function AuthForm({ endpoint, submitLabel, readBody, children }: Props) {
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSending(true);
    try {
      await api(endpoint, "POST", readBody(new FormData(event.currentTarget)));
      // A full page load, so the server renders everything again with the new cookie.
      window.location.assign("/");
    } catch (e) {
      setError(errorText(e));
      setSending(false);
    }
  }

  return (
    // method="post" matters if someone submits before the page's script has loaded: the
    // browser's own submit would otherwise put the password in the URL.
    <form method="post" onSubmit={submit} className="space-y-6">
      {children}
      {error && <ErrorBox>{error}</ErrorBox>}
      <Button type="submit" disabled={sending} className="w-full sm:w-auto sm:min-w-48">
        {submitLabel}
      </Button>
    </form>
  );
}
