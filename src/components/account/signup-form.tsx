"use client";

import { readProfile } from "@/lib/client/profile-form";
import { TextField } from "../ui/field";
import { Section } from "../ui/section";
import { AuthForm } from "./auth-form";
import { ProfileFields } from "./profile-fields";

const readBody = (form: FormData) => ({
  name: form.get("name"),
  email: form.get("email"),
  password: form.get("password"),
  ...readProfile(form),
});

export function SignupForm({ next }: { next: string }) {
  return (
    <AuthForm endpoint="/api/auth/signup" submitLabel="Create account" next={next} readBody={readBody}>
      <Section title="You">
        <TextField label="Name" name="name" required maxLength={80} autoComplete="name" />
        <TextField label="Email" name="email" type="email" required autoComplete="email" />
        <TextField
          label="Password"
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          hint="At least 8 characters."
        />
      </Section>
      <ProfileFields />
    </AuthForm>
  );
}
