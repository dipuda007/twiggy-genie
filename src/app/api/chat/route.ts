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
    const input = chatInput.parse(await req.json());
    const conversation = input.conversation_id
      ? await openConversation(db, user.id, input.conversation_id)
      : await createConversation(db, user.id);
    return new Response(chatStream(db, user.id, conversation, input.message), {
      headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform" },
    });
  });
}
