import { readCookie, secretCookie } from "./auth/session";

const NAME = "twiggy_friend";
const ONE_DAY = 24 * 60 * 60;

/** Friends have no account. This cookie is sent only to the group it belongs to. */
export function friendCookie(code: string, secret: string): string {
  return secretCookie(NAME, secret, `/api/groups/${code}`, ONE_DAY);
}

export function readFriendCookie(req: Request): string | null {
  return readCookie(req, NAME);
}
