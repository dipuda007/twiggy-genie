"use client";

import { TextField } from "../ui/field";
import { AuthForm } from "./auth-form";

export function LoginForm({ next }: { next: string }) {
  return (
    <AuthForm endpoint="/api/auth/login" submitLabel="Log in" next={next} readBody={(form) => Object.fromEntries(form)}>
      <TextField label="Email" name="email" type="email" required autoComplete="email" />
      <TextField label="Password" name="password" type="password" required autoComplete="current-password" />
    </AuthForm>
  );
}
