"use client";

import { api } from "@/lib/client/api";

export function LogoutButton({ className }: { className: string }) {
  async function logOut() {
    // Reload even if the request failed: the page then shows whether the session is still there.
    await api("/api/auth/logout", "POST").catch(() => null);
    window.location.assign("/");
  }
  return (
    <button type="button" onClick={logOut} className={className}>
      Log out
    </button>
  );
}
