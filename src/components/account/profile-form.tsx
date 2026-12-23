"use client";

import { type FormEvent, useEffect, useState } from "react";
import { api, errorText } from "@/lib/client/api";
import { readProfile } from "@/lib/client/profile-form";
import type { Me, Profile } from "@/lib/client/types";
import { Button } from "../ui/button";
import { ErrorBox } from "../ui/error-box";
import { Form } from "../ui/form";
import { ProfileFields } from "./profile-fields";

export function ProfileForm() {
  const [me, setMe] = useState<Me | null>(null);
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    api<Me>("/api/me").then(setMe, setError);
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!me) return;
    setStatus("saving");
    setError(null);
    try {
      const { profile } = await api<{ profile: Profile }>("/api/me/profile", "PATCH", readProfile(new FormData(event.currentTarget)));
      setMe({ ...me, profile });
      setStatus("saved");
    } catch (e) {
      setError(e);
      setStatus("idle");
    }
  }

  if (!me) return error ? <ErrorBox>{errorText(error)}</ErrorBox> : <p className="text-ink-soft">Loading your profile.</p>;

  return (
    <Form
      onSubmit={save}
      onChange={() => setStatus("idle")}
      error={error}
      actions={
        <div className="flex flex-wrap items-center gap-4">
          <Button type="submit" disabled={status === "saving"}>
            Save changes
          </Button>
          <p role="status">{status === "saved" && "Saved. New searches and orders use these rules."}</p>
        </div>
      }
    >
      <p>
        Signed in as <strong>{me.user.name}</strong>, {me.user.email}
      </p>
      {/* The server may tidy what was typed ("groundnut" becomes "peanut"), so draw the saved values again. */}
      <ProfileFields key={JSON.stringify(me.profile)} initial={me.profile} />
    </Form>
  );
}
