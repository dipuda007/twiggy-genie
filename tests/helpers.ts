import { eq } from "drizzle-orm";
import { issueToken } from "@/server/auth/tokens";
import { createGuest, evalProfileInput } from "@/server/commerce/profile";
import { type Db, getDb } from "@/server/db/client";
import { restaurants } from "@/server/db/schema";
import { DomainError } from "@/server/errors";
import type { ErrorCode } from "@/server/mcp/schemas";

export interface TestProfile {
  diet?: string;
  allergens?: string[];
  city?: string;
  budget?: number;
}

export async function newUser(profile: TestProfile = {}): Promise<{ db: Db; userId: string }> {
  const db = await getDb();
  const userId = await createGuest(db, "Test user", evalProfileInput.parse({ diet: "nonveg", ...profile }));
  return { db, userId };
}

export async function newMcpToken(profile: TestProfile = {}): Promise<{ userId: string; token: string }> {
  const { db, userId } = await newUser(profile);
  const { token } = await issueToken(db, userId, "mcp", "test");
  return { userId, token };
}

/** Runs something that must fail and returns the error, so tests can check its code and details. */
export async function failure(run: Promise<unknown>): Promise<DomainError> {
  try {
    await run;
  } catch (error) {
    if (error instanceof DomainError) return error;
    throw error;
  }
  throw new Error("Expected a DomainError, but the call succeeded");
}

export async function codeOf(run: Promise<unknown>): Promise<ErrorCode> {
  return (await failure(run)).code;
}

export async function setOpen(db: Db, restaurantId: string, isOpen: boolean): Promise<void> {
  await db.update(restaurants).set({ isOpen }).where(eq(restaurants.id, restaurantId));
}
