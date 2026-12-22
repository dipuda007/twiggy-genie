import { headers } from "next/headers";
import { requireUser } from "@/server/auth/session";
import { DomainError } from "@/server/errors";

/** The signed-in user for a server-rendered page, or null. Uses the same check as the API. */
export async function currentUser() {
  const cookie = (await headers()).get("cookie") ?? "";
  try {
    return await requireUser(new Request("http://localhost", { headers: { cookie } }));
  } catch (error) {
    if (error instanceof DomainError && error.code === "UNAUTHORIZED") return null;
    throw error;
  }
}
