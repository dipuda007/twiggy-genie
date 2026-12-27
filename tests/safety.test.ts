/** The attacks of the page /safety. If a guard breaks, the page would say "Got through", and so does this test. */
import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { getDb } from "@/server/db/client";
import { users } from "@/server/db/schema";
import { runAttacks } from "@/server/safety/attacks";

it("stops every attack and leaves no users behind", async () => {
  const db = await getDb();
  const results = await runAttacks(db, "http://localhost");
  expect(results).toHaveLength(10);
  expect(results.filter(({ stopped }) => !stopped)).toEqual([]);
  expect(await db.select().from(users).where(eq(users.name, "Attack test"))).toEqual([]);
});
