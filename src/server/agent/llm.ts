/** A small streaming client for OpenAI-style chat completions, with fallback between providers. */
import { type Provider, costUsd } from "./providers";

export type ToolCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
  /** Gemini attaches a signature here and rejects the next request if it does not come back. */
  extra_content?: unknown;
};
export type LlmMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };
export type LlmTool = { type: "function"; function: { name: string; description: string; parameters: unknown } };
/** Where the text of a reply goes while it is written. */
export type TextSink = {
  push(delta: string): void;
  /** Drops what was not shown yet. True when the user already saw a part of the reply. */
  discard(): boolean;
};
type LlmReply = { content: string; toolCalls: ToolCall[] };
export type Usage = { promptTokens: number; completionTokens: number; costUsd: number | null };

/** No provider could answer. The caller switches to the rules engine. */
export class LlmUnavailable extends Error {}

const CALL_TIMEOUT_MS = 20_000;
/** Most answers begin within 2 seconds. After this silence a second model of the same service is asked as well. */
const PATIENCE_MS = 3_000;
/** A provider that has not begun to answer by then is overloaded. */
const FIRST_BYTE_MS = 8_000;

type ToolCallDelta = Omit<Partial<ToolCall>, "function"> & { index?: number; function?: { name?: string; arguments?: string } };
type TokenCounts = { prompt_tokens?: number; completion_tokens?: number };
type Chunk = {
  choices?: Array<{ delta?: { content?: string | null; tool_calls?: ToolCallDelta[] }; finish_reason?: string | null }>;
  usage?: TokenCounts | null;
  /** Groq reports the same numbers here. */
  x_groq?: { usage?: TokenCounts };
  error?: unknown;
};

/** One request on its way. `answer` rejects when the provider failed, after it was dropped. */
type Attempt = { provider: Provider; answer: Promise<Answer>; stop: () => void };
type Answer = { provider: Provider; body: ReadableStream<Uint8Array> };

/** A reply that ends for any other reason, or for none, was cut off: "P" is no answer to "biryani please". */
const FINISHED = ["stop", "tool_calls", "function_call"];

/** The model side of one turn. A provider that failed is not tried again in the same turn. */
export class LlmSession {
  usage: Usage = { promptTokens: 0, completionTokens: 0, costUsd: 0 };
  /** The model that answered last. Null until one did. */
  answeredBy: string | null = null;

  constructor(
    private providers: Provider[],
    /** Time by which the turn has to be finished, because the serverless function is stopped after 60 s. */
    private readonly deadline: number,
  ) {}

  get model(): string | null {
    return this.providers[0]?.model ?? null;
  }

  async complete(messages: LlmMessage[], tools: LlmTool[], text: TextSink): Promise<LlmReply> {
    while (this.providers.length > 0) {
      const answer = await this.firstAnswer(messages, tools);
      if (!answer) continue;
      try {
        const reply = await this.read(answer, text);
        this.answeredBy = answer.provider.model;
        return reply;
      } catch (error) {
        this.drop(answer.provider, error, messages);
        // The user already saw the start of this answer. Another model would begin a different one.
        if (text.discard()) break;
      }
    }
    throw new LlmUnavailable("No language model answered.");
  }

  /**
   * Asks the models of one service: the next one when the last one failed or stays silent. The first
   * that begins to answer counts and leads the rest of the turn. Null when all of them failed.
   */
  private async firstAnswer(messages: LlmMessage[], tools: LlmTool[]): Promise<Answer | null> {
    const service = this.providers[0]?.url;
    const asked: Attempt[] = [];
    let answer: Answer | null | undefined;
    for (const provider of this.providers.filter(({ url }) => url === service)) {
      asked.push(this.ask(provider, messages, tools));
      answer = await Promise.race([firstOf(asked), new Promise<undefined>((resolve) => setTimeout(resolve, PATIENCE_MS))]);
      if (answer) break;
    }
    answer ??= await firstOf(asked);
    if (!answer) return null;
    const { provider } = answer;
    for (const attempt of asked) if (attempt.provider !== provider) attempt.stop();
    this.providers = [provider, ...this.providers.filter((other) => other !== provider)];
    return answer;
  }

  private ask(provider: Provider, messages: LlmMessage[], tools: LlmTool[]): Attempt {
    const stopped = new AbortController();
    const answer = this.open(provider, messages, tools, stopped.signal).catch((error: unknown) => {
      // One that was only slower than the other did not fail.
      if (!stopped.signal.aborted) this.drop(provider, error, messages);
      throw error;
    });
    return { provider, answer, stop: () => stopped.abort() };
  }

  private drop(provider: Provider, error: unknown, messages: LlmMessage[]): void {
    console.warn(`${provider.name} failed: ${error instanceof Error ? error.message : "unknown error"}`);
    this.providers = this.providers.filter((other) => other !== provider);
    if (this.providers[0]?.url !== provider.url) dropSignatures(messages);
  }

  private async open(provider: Provider, messages: LlmMessage[], tools: LlmTool[], stopped: AbortSignal): Promise<Answer> {
    const timeLeft = Math.min(CALL_TIMEOUT_MS, this.deadline - Date.now());
    if (timeLeft <= 0) throw new Error("out of time");
    const silent = new AbortController();
    const timer = setTimeout(() => silent.abort(new Error("no answer in time")), FIRST_BYTE_MS);
    const response = await fetch(provider.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${provider.key}` },
      body: JSON.stringify({
        model: provider.model,
        messages,
        ...(tools.length > 0 && { tools }),
        temperature: 0.2,
        stream: true,
        stream_options: { include_usage: true },
      }),
      signal: AbortSignal.any([AbortSignal.timeout(timeLeft), silent.signal, stopped]),
    }).finally(() => clearTimeout(timer));
    if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
    return { provider, body: response.body };
  }

  private async read({ provider, body }: Answer, text: TextSink): Promise<LlmReply> {
    const reply: LlmReply = { content: "", toolCalls: [] };
    const slots: number[] = [];
    let counts: TokenCounts = {};
    let finished: string | null = null;
    for await (const data of readEvents(body)) {
      const chunk = JSON.parse(data) as Chunk;
      if (chunk.error) throw new Error("the stream ended with an error");
      counts = chunk.usage ?? chunk.x_groq?.usage ?? counts;
      const [choice] = chunk.choices ?? [];
      finished = choice?.finish_reason ?? finished;
      const delta = choice?.delta;
      if (delta?.content) {
        reply.content += delta.content;
        text.push(delta.content);
      }
      for (const part of delta?.tool_calls ?? []) mergeToolCall(reply.toolCalls, slots, part);
    }
    this.count(provider, counts);
    if (!FINISHED.includes(finished ?? "")) throw new Error(`the reply was cut off (${finished ?? "no finish reason"})`);
    return reply;
  }

  private count(provider: Provider, { prompt_tokens = 0, completion_tokens = 0 }: TokenCounts): void {
    const cost = costUsd(provider, prompt_tokens, completion_tokens);
    const { usage } = this;
    this.usage = {
      promptTokens: usage.promptTokens + prompt_tokens,
      completionTokens: usage.completionTokens + completion_tokens,
      costUsd: usage.costUsd === null || cost === null ? null : usage.costUsd + cost,
    };
  }
}

/** Null when every one of them failed. */
function firstOf(attempts: Attempt[]): Promise<Answer | null> {
  return Promise.any(attempts.map(({ answer }) => answer)).catch(() => null);
}

/** Other services reject a field they do not know. A second model of the same service insists on it. */
function dropSignatures(messages: LlmMessage[]): void {
  for (const message of messages) {
    if ("tool_calls" in message) message.tool_calls?.forEach((call) => delete call.extra_content);
  }
}

/** Yields the data of each server-sent event. Lines starting with ":" are keep-alives. */
async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const lines = buffer.split("\n");
    buffer = done ? "" : (lines.pop() ?? "");
    for (const line of lines) {
      const data = line.startsWith("data:") ? line.slice(5).trim() : "";
      if (data && data !== "[DONE]") yield data;
    }
    if (done) return;
  }
}

/**
 * A tool call arrives in pieces: first its id and name, then its arguments bit by bit. A new id
 * starts a new call even at an index already used, because some providers send every call as 0.
 */
function mergeToolCall(calls: ToolCall[], slots: number[], part: ToolCallDelta): void {
  const index = part.index ?? 0;
  let call = part.id ? calls.find((c) => c.id === part.id) : calls[slots.lastIndexOf(index)];
  if (!call) {
    call = { id: part.id ?? `call_${calls.length}`, type: "function", function: { name: "", arguments: "" } };
    calls.push(call);
    slots.push(index);
  }
  call.function.name += part.function?.name ?? "";
  call.function.arguments += part.function?.arguments ?? "";
  if (part.extra_content) call.extra_content = part.extra_content;
}
