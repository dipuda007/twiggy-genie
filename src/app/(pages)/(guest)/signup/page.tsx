import type { Metadata } from "next";
import Link from "next/link";
import { SignupForm } from "@/components/account/signup-form";
import { PageShell } from "@/components/page-shell";

export const metadata: Metadata = { title: "Sign up" };

export default function SignupPage() {
  return (
    <PageShell
      title="Create an account"
      intro="We ask for your address and food rules once. Every search and every order is checked against them."
    >
      <SignupForm />
      <p>
        Already have an account?{" "}
        <Link href="/login" className="font-semibold underline underline-offset-4">
          Log in
        </Link>
      </p>
    </PageShell>
  );
}
