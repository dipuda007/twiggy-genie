"use client";

import { useRef, useState } from "react";
import { useCart } from "@/lib/client/use-cart";
import { useChat } from "@/lib/client/use-chat";
import { useSpeechOutput } from "@/lib/client/use-voice";
import { CartPanel } from "../cart/cart-panel";
import { CartSheet } from "../cart/cart-sheet";
import { ChatBar } from "./chat-bar";
import { Composer } from "./composer";
import { QuickReplies } from "./quick-replies";
import { Thread } from "./thread";
import { ReadAloudToggle } from "./voice-controls";
import { Welcome } from "./welcome";

/** The signed-in app: chat in the main column, cart on the right or in a bottom sheet. */
export function GenieApp() {
  const cart = useCart(() => chat.cartEdited());
  const voice = useSpeechOutput();
  const chat = useChat({ onCart: cart.show, onCartStale: cart.refresh, onReply: voice.speak });
  const input = useRef<HTMLTextAreaElement>(null);
  const [placeholder, setPlaceholder] = useState("What would you like to eat?");
  const { state } = chat;

  function send(text: string, isRetry = false) {
    setPlaceholder("Reply to the genie");
    void chat.send(text, isRetry);
    // The button that was pressed disappears, and keyboard focus would be lost with it. Not on
    // touch screens, where this would open the on-screen keyboard on top of the bill.
    if (window.matchMedia("(pointer: fine)").matches) input.current?.focus();
  }

  const cartProps = {
    cart: cart.cart,
    error: cart.error,
    profile: state.me?.profile,
    locked: state.phase !== "ready",
    onQuantity: cart.setQuantity,
    onClear: cart.clear,
    onShare: cart.share,
    onStopSharing: cart.stopSharing,
    onRemoveFriend: cart.removeFriend,
  };

  return (
    <main className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_25rem]">
      <section aria-label="Chat" className="flex min-h-0 min-w-0 flex-col">
        <h1 className="sr-only">Chat with the genie</h1>
        <ChatBar engine={state.engine} canStart={state.phase === "ready"} onNew={chat.startNew} />
        <Thread
          state={state}
          welcome={state.me && <Welcome me={state.me} onPick={send} />}
          onSend={send}
          onOrder={chat.orderChanged}
          onRetry={(text) => (text ? send(text, true) : void chat.reload())}
          onChangeOrder={() => {
            setPlaceholder("What should I change?");
            input.current?.focus();
          }}
        />
        <div className="mx-auto w-full max-w-3xl space-y-2 px-3 pb-3 sm:px-4">
          <QuickReplies replies={state.quickReplies} onPick={send} />
          <CartSheet cart={cart.cart}>
            {(close) => (
              <CartPanel
                {...cartProps}
                onSend={(text) => {
                  close();
                  send(text);
                }}
              />
            )}
          </CartSheet>
          <Composer
            inputRef={input}
            placeholder={placeholder}
            phase={state.phase}
            hasOpenBill={state.pending !== null}
            onSend={send}
            onStop={chat.stop}
          >
            {voice.supported && <ReadAloudToggle enabled={voice.enabled} onToggle={voice.toggle} />}
          </Composer>
        </div>
      </section>
      <aside aria-label="Cart" className="hidden min-h-0 overflow-y-auto border-l-3 border-ink p-5 lg:block">
        <CartPanel {...cartProps} onSend={send} />
      </aside>
    </main>
  );
}
