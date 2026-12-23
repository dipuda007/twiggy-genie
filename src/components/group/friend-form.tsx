"use client";

import { type FormEvent, useState } from "react";
import { readAllergens } from "@/lib/client/profile-form";
import type { FriendDetails } from "@/lib/client/use-group";
import type { GroupView } from "@/server/commerce/group";
import { FoodRulesFields } from "../account/food-rules-fields";
import { Button } from "../ui/button";
import { TextField } from "../ui/field";
import { Form } from "../ui/form";

type Props = {
  /** Set when a friend who has joined changes the details. */
  me: GroupView["me"];
  onSave: (details: FriendDetails) => Promise<void>;
  onDone?: () => void;
};

export function FriendForm({ me, onSave, onDone }: Props) {
  const [error, setError] = useState<unknown>(null);
  const [sending, setSending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSending(true);
    try {
      await onSave({ name: String(form.get("name")), diet: String(form.get("diet")), allergens: readAllergens(form) });
      onDone?.();
    } catch (e) {
      setError(e);
      setSending(false);
    }
  }

  return (
    <Form
      onSubmit={submit}
      error={error}
      actions={
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={sending}>
            {me ? "Save" : "See the menu"}
          </Button>
          {me && (
            <Button look="plain" onClick={onDone}>
              Cancel
            </Button>
          )}
        </div>
      }
    >
      <TextField
        label="Your name"
        name="name"
        required
        maxLength={24}
        autoComplete="given-name"
        hint="It is shown on the bill, next to your dishes."
        defaultValue={me?.name}
      />
      <FoodRulesFields initial={me ?? undefined} />
    </Form>
  );
}
