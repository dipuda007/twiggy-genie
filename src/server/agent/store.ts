/** Conversations in the database: messages, their traces, and the agent state between turns. */
import { and, desc, eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { conversations, messages } from "../db/schema";
import { DomainError } from "../errors";
import { newId } from "../ids";
import type { ChatMessage, TraceStep } from "./events";
import { type AgentState, newState } from "./state";

export type Conversation = { id: string; state: AgentState };

const MESSAGES_SHOWN = 100;

function toConversation(row: typeof conversations.$inferSelect): Conversation {
  // A new row holds {}. The defaults also cover rows saved before a field existed.
  return { id: row.id, state: { ...newState(), ...row.state } };
}

export async function latestConversation(db: Db, userId: string): Promise<Conversation | null> {
  const [row] = await db
    .select()
    .from(conversations)
    .where(eq(conversations.userId, userId))
    .orderBy(desc(conversations.createdAt))
    .limit(1);
  return row ? toConversation(row) : null;
}

export async function createConversation(db: Db, userId: string): Promise<Conversation> {
  const [row] = await db.insert(conversations).values({ id: newId("cnv"), userId }).returning();
  return toConversation(row!);
}

/** Someone else's conversation id gives the same answer as one that does not exist. */
export async function openConversation(db: Db, userId: string, id: string): Promise<Conversation> {
  const [row] = await db
    .select()
    .from(conversations)
    .where(and(eq(conversations.id, id), eq(conversations.userId, userId)));
  if (!row) throw new DomainError("NOT_FOUND", "There is no such conversation.");
  return toConversation(row);
}

export async function listMessages(db: Db, conversationId: string): Promise<ChatMessage[]> {
  const rows = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(desc(messages.createdAt))
    .limit(MESSAGES_SHOWN);
  return rows.reverse().map(toMessage);
}

function toMessage(row: typeof messages.$inferSelect): ChatMessage {
  return {
    id: row.id,
    role: row.role,
    content: row.content,
    trace: row.trace as TraceStep[],
    created_at: row.createdAt.toISOString(),
  };
}

export async function saveMessage(
  db: Db,
  message: { id: string; conversationId: string; role: "user" | "assistant"; content: string; trace: TraceStep[] },
): Promise<ChatMessage> {
  const [row] = await db.insert(messages).values(message).returning();
  return toMessage(row!);
}

export async function saveState(db: Db, conversationId: string, state: AgentState): Promise<void> {
  await db.update(conversations).set({ state }).where(eq(conversations.id, conversationId));
}
