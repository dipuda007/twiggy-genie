import { z } from "zod";
import { chatStream } from "@/server/agent/chat-stream";
import { plannedEngine } from "@/server/agent/providers";
import { createConversation, latestConversation, listMessages, openConversation } from "@/server/agent/store";
import { rateLimit } from "@/server/rate-limit";
import { respondAs } from "@/server/route";

export const maxDuration = 60;

const chatInput = z.object({
  message: z.string().trim().min(1).max(1000),
  conversation_id: z.string().max(100).optional(),
  /** The bill on the page when the message was sent, so a yes cannot place a different one. */
  confirmation_id: z.string().max(100).nullish(),
});

export function GET(req: Request) {
  return respondAs(req, async (db, user) => {
    const conversation = await latestConversation(db, user.id);
    return {
      conversation_id: conversation?.id ?? null,
      messages: conversation ? await listMessages(db, conversation.id) : [],
      pending_confirmation: conversation?.state.pending ?? null,
      engine: plannedEngine(),
    };
  });
}

export function POST(req: Request) {
  return respondAs(req, async (db, user) => {
    rateLimit(`chat:${user.id}`, 20, 60_000);
    const { message, conversation_id, confirmation_id } = chatInput.parse(await req.json());
    const conversation = conversation_id
      ? await openConversation(db, user.id, conversation_id)
      : await createConversation(db, user.id);
    const confirmationId = confirmation_id ?? null;
    return new Response(chatStream({ db, userId: user.id, conversation, message, confirmationId, origin: new URL(req.url).origin }), {
      headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform" },
    });
  });
}
