import type { Entry, MessageEntry } from "@/lib/client/chat-state";
import { engineName } from "@/lib/client/format";
import type { OrderView } from "@/server/mcp/schemas";
import { OrderCard } from "../order/order-card";
import { Button, ButtonLink } from "../ui/button";
import { ErrorBox } from "../ui/error-box";
import { ConfirmCard } from "./confirm-card";
import { Markdown } from "./markdown";
import { ToolTrace } from "./tool-trace";

export type EntryActions = {
  onSend: (text: string) => void;
  onChangeOrder: () => void;
  onOrder: (order: OrderView) => void;
  /** `text` is empty when the chat itself failed to load. */
  onRetry: (text: string) => void;
};

type Props = EntryActions & {
  entry: Entry;
  /** The bill that is waiting for a yes, if any. */
  pendingId: string | undefined;
  replying: boolean;
};

export function EntryView({ entry, pendingId, replying, onSend, onChangeOrder, onOrder, onRetry }: Props) {
  switch (entry.kind) {
    case "message":
      return entry.role === "user" ? <UserMessage text={entry.content} /> : <Reply entry={entry} />;
    case "confirm":
      return (
        <ConfirmCard
          entry={entry}
          active={entry.id === pendingId}
          replying={replying}
          onConfirm={() => onSend("yes")}
          onChange={onChangeOrder}
        />
      );
    case "order":
      return <OrderCard order={entry.order} onChange={onOrder} />;
    case "note":
      return <p className="rounded-xl border-3 border-ink bg-marigold px-4 py-2 font-semibold text-on-marigold">{entry.text}</p>;
    case "error":
      return (
        <ErrorBox>
          <p className="mb-3">{entry.text}</p>
          {entry.code === "UNAUTHORIZED" ? (
            <ButtonLink href="/login">Log in again</ButtonLink>
          ) : (
            <Button look="danger" onClick={() => onRetry(entry.retryText)}>
              Try again
            </Button>
          )}
        </ErrorBox>
      );
  }
}

function UserMessage({ text }: { text: string }) {
  return (
    <div className="bubble bubble-right mr-2 ml-auto w-fit max-w-[85%] bg-marigold px-4 py-2.5 font-medium whitespace-pre-wrap text-on-marigold wrap-anywhere">
      <span className="sr-only">You said: </span>
      {text}
    </div>
  );
}

function Reply({ entry }: { entry: MessageEntry }) {
  if (!entry.content && entry.trace.length === 0) return null;
  return (
    <div className="flex items-start gap-4">
      <img src="/icon.svg" alt="" width={44} height={44} className="hidden sm:block" />
      <div className="bubble bubble-left ml-2 min-w-0 bg-paper px-4 py-3 sm:ml-0">
        {entry.trace.length > 0 && <ToolTrace steps={entry.trace} />}
        <Markdown text={entry.content} />
        {entry.content && entry.engine && (
          <p className="mt-1.5 text-sm text-ink-soft">Answered by {engineName(entry.engine)}</p>
        )}
      </div>
    </div>
  );
}
