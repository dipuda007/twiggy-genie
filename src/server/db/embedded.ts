import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import type { Db } from "./client";
import * as schema from "./schema";
import { seedCatalogue } from "./seed";

/** Postgres inside the Node process: no setup for local development and tests. */
export async function openEmbedded(): Promise<Db> {
  const db = drizzle(new PGlite(process.env.PGLITE_DIR || ".pglite"), { schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  await seedCatalogue(db as unknown as Db);
  return db as unknown as Db;
}
