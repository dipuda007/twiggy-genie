import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

/** Works for both drivers, and for transactions, which extend it. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

async function connect(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { default: postgres } = await import("postgres");
    const { drizzle } = await import("drizzle-orm/postgres-js");
    // Supabase's transaction pooler does not support prepared statements.
    // It also loses answers when several queries are sent ahead on one busy connection, and that
    // connection then waits for ever. So every connection carries one query at a time.
    return drizzle(postgres(url, { prepare: false, max: 5, idle_timeout: 20, max_pipeline: 1 }), { schema }) as unknown as Db;
  }
  if (process.env.VERCEL) throw new Error("DATABASE_URL is not set");
  const { openEmbedded } = await import("./embedded");
  return openEmbedded();
}

// Next.js bundles routes separately, so the connection is kept on globalThis to share it.
const store = globalThis as typeof globalThis & { __twiggyDb?: Promise<Db> };

export function getDb(): Promise<Db> {
  store.__twiggyDb ??= connect().catch((error) => {
    store.__twiggyDb = undefined;
    throw error;
  });
  return store.__twiggyDb;
}
