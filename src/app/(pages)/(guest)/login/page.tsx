import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "@/components/account/login-form";
import { PageShell } from "@/components/page-shell";

export const metadata: Metadata = { title: "Log in" };

export default function LoginPage() {
  return (
    <PageShell title="Log in">
      <LoginForm />
      <p>
        No account yet?{" "}
        <Link href="/signup" className="font-semibold underline underline-offset-4">
          Sign up
        </Link>
      </p>
    </PageShell>
  );
}
