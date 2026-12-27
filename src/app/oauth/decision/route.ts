import { requireUser } from "@/server/auth/session";
import { DomainError } from "@/server/errors";
import { allow, deny, readAuthRequest } from "@/server/oauth/authorize";
import { OAuthError } from "@/server/oauth/http";
import { originOf } from "@/server/oauth/metadata";
import { respond } from "@/server/route";

/**
 * Receives the consent form. The session cookie is SameSite=Lax, so another site cannot post it.
 * Everything is checked again, because hidden form fields can be edited.
 */
export function POST(req: Request) {
  return respond(async (db) => {
    const user = await requireUser(req);
    const form = new URLSearchParams(await req.text());
    const origin = originOf(req.headers, req.url);
    const location = await decide().catch((error: unknown) => {
      if (!(error instanceof OAuthError)) throw error;
      if (!error.sendBackTo) throw new DomainError("INVALID_INPUT", error.message);
      return error.sendBackTo;
    });
    // 303 turns the form post into a plain visit. A server redirect also never runs a script address.
    return new Response(null, { status: 303, headers: { Location: location, "Cache-Control": "no-store" } });

    async function decide(): Promise<string> {
      const request = await readAuthRequest(db, form, origin);
      if (form.get("decision") !== "allow") return deny(request, origin);
      return allow(db, user.id, request, form.get("orders") === "yes", origin);
    }
  });
}
