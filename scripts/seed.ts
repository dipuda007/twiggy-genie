/** Creates the tables and loads the dataset: `npm run db:seed` with DATABASE_URL set. Safe to run again. */
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { signUp } from "../src/server/commerce/profile";
import type { Db } from "../src/server/db/client";
import * as schema from "../src/server/db/schema";
import { seedCatalogue } from "../src/server/db/seed";
import { DomainError } from "../src/server/errors";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set. Without it the app uses an embedded database that seeds itself.");
  process.exit(1);
}

/** The public test login from the README. It has no special rights. */
const DEMO_LOGIN = {
  name: "Demo",
  email: "demo@twiggy.example",
  password: "twiggy-demo",
  diet: "nonveg" as const,
  allergens: ["shellfish"],
  budget: 600,
  city: "Mumbai" as const,
  area: "Kurla",
  address_line: "12 Station Road",
};

const connection = postgres(url, { prepare: false, max: 1, onnotice: () => {} });
try {
  const client = drizzle(connection, { schema });
  await migrate(client, { migrationsFolder: "drizzle" });
  const db = client as unknown as Db;
  const { inserted } = await seedCatalogue(db);
  await signUp(db, DEMO_LOGIN).catch((error: unknown) => {
    if (!(error instanceof DomainError && error.code === "CONFLICT")) throw error;
  });
  console.log(inserted ? "Tables created and dataset loaded." : "Tables are up to date; dataset was already loaded.");
} finally {
  await connection.end();
}
