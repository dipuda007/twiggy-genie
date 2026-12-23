import type { ChatEvent } from "@/server/agent/events";

/** Which input the server did not accept, and why, in words for the user. */
export type FieldProblem = { field: string; reason: string };

/** An error the server explained as `{ error: { code, message, details } }`. */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly problem: FieldProblem | null = null,
  ) {
    super(message);
  }
}

export function errorText(error: unknown): string {
  // The message starts with the field's name in code, so the plain reason reads better.
  if (error instanceof ApiError) return error.problem?.reason ?? error.message;
  return "The connection to the server was lost. Check your internet and try again.";
}

async function toApiError(response: Response): Promise<ApiError> {
  // A proxy or a crash can answer with something that is not JSON.
  const body = await response.json().catch(() => null);
  const { field, reason } = body?.error?.details ?? {};
  return new ApiError(
    body?.error?.code ?? "INTERNAL",
    body?.error?.message ?? "Something went wrong on our side. Please try again.",
    // A problem inside a list is reported as "allergens.2". The form has one field for the list.
    field && reason ? { field: String(field).split(".")[0]!, reason: String(reason) } : null,
  );
}

export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw await toApiError(response);
  return response.json() as Promise<T>;
}

type OutgoingMessage = {
  message: string;
  conversationId: string | null;
  /** The bill on this page. The server orders only that one, so a yes never buys what was not shown. */
  confirmationId: string | null;
};

/** Sends one chat message and yields the reply event by event. */
export async function* streamChat(
  { message, conversationId, confirmationId }: OutgoingMessage,
  signal: AbortSignal,
): AsyncGenerator<ChatEvent> {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message, conversation_id: conversationId ?? undefined, confirmation_id: confirmationId }),
    signal,
  });
  if (!response.ok || !response.body) throw await toApiError(response);
  yield* readEvents(response.body);
}

/**
 * Parses a server-sent event stream. EventSource cannot send a POST, so we read it by hand.
 * The network may cut a chunk anywhere, so only text up to a blank line is a whole event;
 * the rest waits in `buffer` for the next chunk.
 */
export async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<ChatEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) return;
    // `stream: true` keeps a multi-byte character (Hindi, the rupee sign) that was cut in half.
    buffer += decoder.decode(value, { stream: true });
    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() ?? "";
    for (const block of blocks) {
      if (block.startsWith("data: ")) yield JSON.parse(block.slice("data: ".length)) as ChatEvent;
    }
  }
}
