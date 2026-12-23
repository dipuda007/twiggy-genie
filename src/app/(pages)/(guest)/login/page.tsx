import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "@/components/account/login-form";
import { DemoButton } from "@/components/landing/demo-button";
import { PageShell } from "@/components/page-shell";
import { returnPath, withReturn } from "@/lib/return-path";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const next = returnPath((await searchParams).next);
  const isForApp = next !== "/";
  return (
    <PageShell title="Log in" intro={isForApp && "Log in first. Then you can decide whether the app may order for you."}>
      <LoginForm next={next} />
      {isForApp && (
        <div className="border-t-2 border-ink pt-4">
          <p className="mb-3">Only looking around? Connect the app to a throwaway account instead.</p>
          <DemoButton next={next} />
        </div>
      )}
      <p>
        No account yet?{" "}
        <Link href={withReturn("/signup", next)} className="font-semibold underline underline-offset-4">
          Sign up
        </Link>
      </p>
    </PageShell>
  );
}
