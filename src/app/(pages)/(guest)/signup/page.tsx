import type { Metadata } from "next";
import Link from "next/link";
import { SignupForm } from "@/components/account/signup-form";
import { PageShell } from "@/components/page-shell";
import { returnPath, withReturn } from "@/lib/return-path";

export const metadata: Metadata = { title: "Sign up" };

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const next = returnPath((await searchParams).next);
  return (
    <PageShell
      title="Create an account"
      intro="We ask for your address and food rules once. Every search and every order is checked against them."
    >
      <SignupForm next={next} />
      <p>
        Already have an account?{" "}
        <Link href={withReturn("/login", next)} className="font-semibold underline underline-offset-4">
          Log in
        </Link>
      </p>
    </PageShell>
  );
}
