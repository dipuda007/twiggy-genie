import type { AuthedUser } from "./auth/tokens";
import { requireUser } from "./auth/session";
import { type Db, getDb } from "./db/client";
import { errorResponse } from "./errors";

/** Wraps a public REST handler: whatever it returns becomes JSON, whatever it throws becomes an error body. */
export async function respond(run: (db: Db) => Promise<unknown>, init?: ResponseInit): Promise<Response> {
  try {
    const result = await run(await getDb());
    return result instanceof Response ? result : Response.json(result, init);
  } catch (error) {
    return errorResponse(error);
  }
}

/** The same for handlers that need a signed-in user. */
export function respondAs(req: Request, run: (db: Db, user: AuthedUser) => Promise<unknown>, init?: ResponseInit) {
  return respond(async (db) => run(db, await requireUser(req)), init);
}
