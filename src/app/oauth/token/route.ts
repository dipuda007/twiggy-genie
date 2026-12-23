import { grantTokens } from "@/server/oauth/grants";
import { allowCors, oauthRespond } from "@/server/oauth/http";
import { originOf } from "@/server/oauth/metadata";
import { clientIp, rateLimit } from "@/server/rate-limit";

/** The body is a form, as OAuth demands. */
export function POST(req: Request) {
  return oauthRespond(async (db) => {
    rateLimit(`oauth-token:${clientIp(req)}`, 300, 60_000);
    return grantTokens(db, new URLSearchParams(await req.text()), originOf(req.headers, req.url));
  });
}
export const OPTIONS = allowCors;
