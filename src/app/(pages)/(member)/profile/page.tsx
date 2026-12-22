import type { Metadata } from "next";
import { LogoutButton } from "@/components/account/logout-button";
import { ProfileForm } from "@/components/account/profile-form";
import { PageShell } from "@/components/page-shell";

export const metadata: Metadata = { title: "Profile" };

export default function ProfilePage() {
  return (
    <PageShell title="Your profile">
      <ProfileForm />
      <LogoutButton className="min-h-11 font-semibold underline underline-offset-4" />
    </PageShell>
  );
}
