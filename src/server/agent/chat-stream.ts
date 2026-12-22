import type { Db } from "../db/client";
import { toDomainError } from "../errors";
import { newId } from "../ids";
import { connectInProcess } from "../mcp/client";
import type { ChatEvent } from "./events";
import { runTurn } from "./genie";
import { configuredProviders } from "./providers";
import { type Conversation, listMessages, saveMessage, saveState } from "./store";

/** Runs one turn and sends its events as they happen. */
export function chatStream(db: Db, userId: string, conversation: Conversation, message: string): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let open = true;
  return new ReadableStream({
    async start(controller) {
      const send = (event: ChatEvent) => {
        if (open) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };
      try {
        await answer(db, userId, conversation, message, send);
      } catch (error) {
        const { code, message: text } = toDomainError(error);
        send({ type: "error", code, message: text });
      }
      if (open) controller.close();
    },
    // The user left. The turn still runs to its end, so what was saved matches what was done.
    cancel() {
      open = false;
    },
  });
}

async function answer(
  db: Db,
  userId: string,
  { id: conversationId, state }: Conversation,
  message: string,
  send: (event: ChatEvent) => void,
): Promise<void> {
  const history = await listMessages(db, conversationId);
  await saveMessage(db, { id: newId("msg"), conversationId, role: "user", content: message, trace: [] });
  const messageId = newId("msg");

  // The browser needs "start" first, but which engine answers is known a moment later.
  let waiting: ChatEvent[] | null = [];
  const emit = (event: ChatEvent) => void (waiting ? waiting.push(event) : send(event));
  const onEngine = (engine: string) => {
    send({ type: "start", conversation_id: conversationId, message_id: messageId, engine });
    waiting?.forEach(send);
    waiting = null;
  };

  const client = await connectInProcess(userId);
  try {
    const turn = await runTurn({ client, message, state, history, providers: configuredProviders(), emit, onEngine });
    await saveState(db, conversationId, turn.state);
    const saved = await saveMessage(db, {
      id: messageId,
      conversationId,
      role: "assistant",
      content: turn.text,
      trace: turn.trace,
    });
    send({
      type: "done",
      message: saved,
      pending_confirmation: turn.state.pending,
      quick_replies: turn.quickReplies,
    });
  } finally {
    await client.close();
  }
}
