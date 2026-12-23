"use client";

import { type FormEvent, type ReactNode, useState } from "react";
import { api } from "@/lib/client/api";
import { Button } from "../ui/button";
import { Form } from "../ui/form";

type Props = {
  endpoint: string;
  submitLabel: string;
  /** The page to open afterwards, already checked by `returnPath`. */
  next: string;
  readBody: (form: FormData) => unknown;
  children: ReactNode;
};

/** Sends the form, then opens the next page. Used by log in and sign up. */
export function AuthForm({ endpoint, submitLabel, next, readBody, children }: Props) {
  const [error, setError] = useState<unknown>(null);
  const [sending, setSending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSending(true);
    try {
      await api(endpoint, "POST", readBody(new FormData(event.currentTarget)));
      // A full page load, so the server renders everything again with the new cookie.
      window.location.assign(next);
    } catch (e) {
      setError(e);
      setSending(false);
    }
  }

  return (
    <Form
      // method="post" matters if someone submits before the page's script has loaded: the
      // browser's own submit would otherwise put the password in the URL.
      method="post"
      onSubmit={submit}
      error={error}
      actions={
        <Button type="submit" disabled={sending} className="w-full sm:w-auto sm:min-w-48">
          {submitLabel}
        </Button>
      }
    >
      {children}
    </Form>
  );
}
