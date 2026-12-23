/** What the browser gets and what is saved, for good turns and for failed ones. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chatStream } from "@/server/agent/chat-stream";
import type { ChatEvent } from "@/server/agent/events";
import * as genie from "@/server/agent/genie";
import { createConversation, listMessages, openConversation } from "@/server/agent/store";
import { adds, fakeModel } from "./agent-helpers";
import { newUser } from "./helpers";

async function openChat() {
  const { db, userId } = await newUser({ city: "Bengaluru" });
  const { id } = await createConversation(db, userId);
  const reopen = () => openConversation(db, userId, id);
  async function send(message: string, confirmationId: string | null = null): Promise<ChatEvent[]> {
    const stream = chatStream({ db, userId, conversation: await reopen(), message, confirmationId, origin: "http://twiggy.test" });
    const text = await new Response(stream).text();
    return text.trim().split("\n\n").map((line) => JSON.parse(line.slice("data: ".length)) as ChatEvent);
  }
  return { send, reopen, messages: () => listMessages(db, id) };
}

/** Keys on the developer's machine must not make the tests call a real model. */
const KEYS = ["GEMINI_API_KEY", "GROQ_API_KEY", "OPENROUTER_API_KEY", "AI_GATEWAY_API_KEY", "VERCEL_OIDC_TOKEN"];

beforeEach(() => KEYS.forEach((key) => vi.stubEnv(key, "")));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("chat stream", () => {
  it("starts with the conversation id, ends with the saved message, and orders after a yes to that bill", async () => {
    const chat = await openChat();
    const events = await chat.send("masala dosa");
    expect(events[0]).toMatchObject({ type: "start", conversation_id: (await chat.reopen()).id });
    const done = events.at(-1)!;
    if (done.type !== "done") throw new Error("the stream did not finish");
    expect((await chat.messages()).at(-1)).toEqual(done.message);
    expect(done.message.engine).toBe("rules");

    expect((await chat.send("yes")).some((event) => event.type === "order")).toBe(false);
    const { state } = await chat.reopen();
    expect((await chat.send("yes", state.pending!.confirmation_id)).some((event) => event.type === "order")).toBe(true);
  });

  it("sends start before done when the model fails after it added a dish", async () => {
    vi.stubEnv("GROQ_API_KEY", "secret");
    fakeModel([adds("D0001"), { status: 500 }]);
    const events = await (await openChat()).send("mysore masala dosa");
    expect(events[0]?.type).toBe("start");
    expect(events.at(-1)).toMatchObject({ type: "done", message: { content: expect.stringContaining("Reply yes to order") } });
  });

  it("remembers an allergy even when the turn fails", async () => {
    const chat = await openChat();
    vi.spyOn(genie, "runTurn").mockRejectedValueOnce(new Error("no database"));
    const events = await chat.send("I am allergic to peanuts");
    expect(events.map((event) => event.type)).toEqual(["start", "error"]);
    expect((await chat.reopen()).state.stated.allergens).toEqual(["peanut"]);
  });
});
