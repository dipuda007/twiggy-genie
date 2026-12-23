import type { Db } from "../db/client";
import { toDomainError } from "../errors";
import { newId } from "../ids";
import { connectInProcess } from "../mcp/client";
import { readMessage } from "./context";
import type { ChatEvent } from "./events";
import { runTurn } from "./genie";
import { configuredProviders, plannedEngine } from "./providers";
import { tighten } from "./state";
import { type Conversation, listMessages, saveMessage, saveState } from "./store";

type Request = {
  db: Db;
  userId: string;
  conversation: Conversation;
  message: string;
  confirmationId: string | null;
  /** The address of this site, for links in a reply. */
  origin: string;
};

/** Runs one turn and sends its events as they happen. */
export function chatStream(request: Request): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let open = true;
  return new ReadableStream({
    async start(controller) {
      const send = (event: ChatEvent) => {
        if (open) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };
      try {
        await answer(request, send);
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

async function answer(request: Request, send: (event: ChatEvent) => void): Promise<void> {
  const { db, userId, conversation, message, confirmationId } = request;
  const { id: conversationId, state } = conversation;
  const messageId = newId("msg");
  // First of all, so the page has the conversation id whatever fails later. This names the engine
  // that will try. The saved message in "done" names the one that answered.
  send({ type: "start", conversation_id: conversationId, message_id: messageId, engine: plannedEngine() });

  const history = await listMessages(db, conversationId);
  await saveMessage(db, { id: newId("msg"), conversationId, role: "user", content: message, trace: [], engine: null });
  const client = await connectInProcess(userId, request.origin);
  try {
    const providers = configuredProviders();
    const turn = await runTurn({ client, message, confirmationId, state, history, providers, emit: send });
    await saveState(db, conversationId, turn.state);
    const { text: content, trace, engine } = turn;
    const saved = await saveMessage(db, { id: messageId, conversationId, role: "assistant", content, trace, engine });
    send({ type: "done", message: saved, pending_confirmation: turn.state.pending, quick_replies: turn.quickReplies });
  } catch (error) {
    // An allergy in this message still counts when the answer failed, and an open bill does not.
    const stated = tighten(state.stated, readMessage(message, state).stated);
    await saveState(db, conversationId, { ...state, stated, pending: null, question: null });
    throw error;
  } finally {
    await client.close();
  }
}
