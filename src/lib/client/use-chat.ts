"use client";

import { useEffect, useReducer, useRef } from "react";
import { isFinal } from "@/server/domain/lifecycle";
import type { CartView, OrderView } from "@/server/mcp/schemas";
import { api, ApiError, errorText, streamChat } from "./api";
import { chatReducer, unansweredMessage } from "./chat-reducer";
import { type Snapshot, initialChat } from "./chat-state";
import type { ChatHistory, Me } from "./types";

type Listeners = {
  onCart: (cart: CartView) => void;
  /** The cart may be another one now, so the panel has to load it again. */
  onCartStale: () => void;
  onReply: (text: string) => void;
};

/** The server gives up on a reply after 60 seconds. After that there is nothing to wait for. */
const REPLY_LIMIT_MS = 65_000;
const POLL_MS = 1500;

async function loadSnapshot(): Promise<Snapshot> {
  const [me, history, { orders }, cart] = await Promise.all([
    api<Me>("/api/me"),
    api<ChatHistory>("/api/chat"),
    api<{ orders: OrderView[] }>("/api/orders"),
    api<CartView>("/api/cart"),
  ]);
  return { me, history, activeOrders: orders.filter((order) => !isFinal(order.status)), cart };
}

/**
 * The server finishes a turn even when nobody reads it, so a cut-off "yes" can still place an
 * order. Asks until the reply to `question` is saved. Null when that did not happen in time, or
 * when `isWanted` says that the page was closed or a newer message was sent.
 */
async function waitForReply(question: string, askedAt: number, isWanted: () => boolean): Promise<Snapshot | null> {
  while (isWanted() && Date.now() < askedAt + REPLY_LIMIT_MS) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    try {
      const snapshot = await loadSnapshot();
      const [asked, answer] = snapshot.history.messages.slice(-2);
      if (asked?.content === question && answer?.role === "assistant") return snapshot;
    } catch {
      // Probably offline. The next try may work.
    }
  }
  return null;
}

export function useChat({ onCart, onCartStale, onReply }: Listeners) {
  const [state, dispatch] = useReducer(chatReducer, initialChat);
  /** The latest load or message. Older ones see that they were replaced and stop. */
  const request = useRef<AbortController | null>(null);

  function startRequest() {
    const controller = new AbortController();
    request.current = controller;
    return { controller, isCurrent: () => request.current === controller };
  }

  function show(type: "loaded" | "synced", snapshot: Snapshot) {
    onCart(snapshot.cart);
    dispatch({ type, snapshot });
  }

  function fail(error: unknown, retryText = "") {
    const code = error instanceof ApiError ? error.code : "NETWORK";
    dispatch({ type: "failed", code, text: errorText(error), retryText });
  }

  async function load() {
    const { isCurrent } = startRequest();
    try {
      const snapshot = await loadSnapshot();
      show("loaded", snapshot);
      const question = unansweredMessage(snapshot.history);
      if (!question) return;
      // The page was reloaded or left while the genie was replying.
      const answered = await waitForReply(question.content, Date.parse(question.created_at), isCurrent);
      if (!isCurrent()) return;
      if (answered) show("loaded", answered);
      else fail(new ApiError("NO_REPLY", "Your last message did not get a reply."), question.content);
    } catch (error) {
      fail(error);
    }
  }

  useEffect(() => {
    void load();
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, []);

  async function send(text: string, isRetry = false) {
    if (state.phase !== "ready") return;
    dispatch({ type: "sent", text, isRetry });
    const sentAt = Date.now();
    const { controller, isCurrent } = startRequest();
    const message = {
      message: text,
      conversationId: state.conversationId,
      confirmationId: state.pending?.confirmation_id ?? null,
    };
    let finished = false;
    try {
      for await (const event of streamChat(message, controller.signal)) {
        if (event.type === "error") throw new ApiError(event.code, event.message);
        if (event.type === "cart") onCart(event.cart);
        // An order empties the cart.
        if (event.type === "order") onCartStale();
        if (event.type === "done") {
          finished = true;
          onReply(event.message.content);
          // Another tab or a friend in a group order may have changed it.
          if (event.pending_confirmation) onCartStale();
        }
        dispatch({ type: "event", event });
      }
      if (!finished) throw new Error("The stream ended early");
    } catch (error) {
      if (!isCurrent()) return; // The page was closed.
      if (controller.signal.aborted) dispatch({ type: "stopped" });
      else fail(error, text);
      // An ApiError is a clear answer from the server. After anything else we have to look.
      if (error instanceof ApiError) return;
      const outcome = await waitForReply(text, sentAt, isCurrent);
      if (outcome) show("synced", outcome);
    }
  }

  async function startNew() {
    try {
      await api("/api/chat/new", "POST");
      await load();
    } catch (error) {
      fail(error);
    }
  }

  return {
    state,
    send,
    stop: () => request.current?.abort(),
    reload: load,
    startNew,
    orderChanged: (order: OrderView) => dispatch({ type: "order_changed", order }),
    cartEdited: () => dispatch({ type: "cart_edited" }),
  };
}
