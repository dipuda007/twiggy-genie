/** Creates the tables and loads the dataset: `npm run db:seed` with DATABASE_URL set. Safe to run again. */
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import type { Db } from "../src/server/db/client";
import * as schema from "../src/server/db/schema";
import { seedCatalogue } from "../src/server/db/seed";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set. Without it the app uses an embedded database that seeds itself.");
  process.exit(1);
}

const connection = postgres(url, { prepare: false, max: 1, onnotice: () => {} });
try {
  const db = drizzle(connection, { schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  const { inserted } = await seedCatalogue(db as unknown as Db);
  console.log(inserted ? "Tables created and dataset loaded." : "Tables are up to date; dataset was already loaded.");
} finally {
  await connection.end();
}
