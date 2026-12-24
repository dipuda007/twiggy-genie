import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type LlmMessage, LlmSession, type TextSink } from "@/server/agent/llm";
import type { Provider } from "@/server/agent/providers";

const model = (name: string, service = "gemini"): Provider => ({ name, url: `https://${service}.test`, key: "secret", model: name });
const nowhere: TextSink = { push: () => {}, discard: () => false };
const hello: LlmMessage[] = [{ role: "user", content: "a dosa please" }];

type Plan = { after: number; status?: number };

/** Each model answers with its own name, after the given time. */
function fakeService(plans: Record<string, Plan>) {
  const asked: Array<{ model: string; at: number }> = [];
  const stopped: string[] = [];
  const startedAt = Date.now();
  vi.stubGlobal("fetch", (_url: string, init: { body: string; signal: AbortSignal }) => {
    const { model: name } = JSON.parse(init.body) as { model: string };
    const { after, status = 200 } = plans[name]!;
    asked.push({ model: name, at: Date.now() - startedAt });
    return new Promise<Response>((resolve, reject) => {
      const chunk = { choices: [{ delta: { content: name }, finish_reason: "stop" }] };
      const timer = setTimeout(() => resolve(new Response(`data: ${JSON.stringify(chunk)}\n\n`, { status })), after);
      init.signal.addEventListener("abort", () => {
        clearTimeout(timer);
        stopped.push(name);
        reject(init.signal.reason as Error);
      });
    });
  });
  return { asked, stopped };
}

/** What was answered, and after how long. */
async function answerOf(session: LlmSession) {
  const startedAt = Date.now();
  const reply = session.complete(hello, [], nowhere).then(
    ({ content }) => ({ content, after: Date.now() - startedAt }),
    () => ({ content: null, after: Date.now() - startedAt }),
  );
  await vi.advanceTimersByTimeAsync(30_000);
  return reply;
}

const sessionWith = (...providers: Provider[]) => new LlmSession(providers, Date.now() + 60_000);

describe("a model that keeps the user waiting", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("asks only one model when it answers in time", async () => {
    const { asked } = fakeService({ one: { after: 1200 }, two: { after: 1200 } });
    expect(await answerOf(sessionWith(model("one"), model("two")))).toEqual({ content: "one", after: 1200 });
    expect(asked).toHaveLength(1);
  });

  it("asks a second model after 3 silent seconds, takes its answer and stays with it", async () => {
    const { asked, stopped } = fakeService({ one: { after: 7000 }, two: { after: 1000 } });
    const session = sessionWith(model("one"), model("two"));
    expect(await answerOf(session)).toEqual({ content: "two", after: 4000 });
    expect(asked).toEqual([{ model: "one", at: 0 }, { model: "two", at: 3000 }]);
    expect(stopped).toEqual(["one"]);
    expect(session.answeredBy).toBe("two");
    expect(await answerOf(session)).toEqual({ content: "two", after: 1000 });
  });

  it("still takes the first model when it is the first to answer", async () => {
    const { stopped } = fakeService({ one: { after: 3500 }, two: { after: 2000 } });
    expect(await answerOf(sessionWith(model("one"), model("two")))).toEqual({ content: "one", after: 3500 });
    expect(stopped).toEqual(["two"]);
  });

  it("does not wait after a clear refusal", async () => {
    fakeService({ one: { after: 100, status: 429 }, two: { after: 1000 } });
    expect(await answerOf(sessionWith(model("one"), model("two")))).toEqual({ content: "two", after: 1100 });
  });

  it("waits for the slow model when the second one fails", async () => {
    fakeService({ one: { after: 6000 }, two: { after: 100, status: 503 } });
    expect(await answerOf(sessionWith(model("one"), model("two")))).toEqual({ content: "one", after: 6000 });
  });

  it("gives up when both stay silent", async () => {
    fakeService({ one: { after: 20_000 }, two: { after: 20_000 } });
    expect(await answerOf(sessionWith(model("one"), model("two")))).toEqual({ content: null, after: 11_000 });
  });

  it("asks another service only after the first one failed, because signatures must not leave it", async () => {
    const { asked } = fakeService({ one: { after: 5000 }, other: { after: 100 } });
    expect(await answerOf(sessionWith(model("one"), model("other", "groq")))).toEqual({ content: "one", after: 5000 });
    expect(asked).toHaveLength(1);
  });
});
