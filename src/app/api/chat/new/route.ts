import { createConversation } from "@/server/agent/store";
import { respondAs } from "@/server/route";

export function POST(req: Request) {
  return respondAs(req, async (db, user) => ({ conversation_id: (await createConversation(db, user.id)).id }), { status: 201 });
}
