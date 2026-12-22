"use client";

import { useEffect, useReducer, useRef } from "react";
import { isFinal } from "@/server/domain/lifecycle";
import type { CartView, OrderView } from "@/server/mcp/schemas";
import { api, ApiError, errorText, streamChat } from "./api";
import { type Snapshot, chatReducer, initialChat } from "./chat-reducer";
import type { ChatHistory } from "./types";

type Listeners = {
  onCart: (cart: CartView) => void;
  /** An order empties the cart, so the panel has to load it again. */
  onOrder: () => void;
  onReply: (text: string) => void;
};

const OUTCOME_TRIES = 20;
const OUTCOME_WAIT_MS = 1500;

async function loadSnapshot(): Promise<Snapshot> {
  const [history, { orders }, cart] = await Promise.all([
    api<ChatHistory>("/api/chat"),
    api<{ orders: OrderView[] }>("/api/orders"),
    api<CartView>("/api/cart"),
  ]);
  return { history, activeOrders: orders.filter((order) => !isFinal(order.status)), cart };
}

export function useChat({ onCart, onOrder, onReply }: Listeners) {
  const [state, dispatch] = useReducer(chatReducer, initialChat);
  const request = useRef<AbortController | null>(null);

  async function load() {
    try {
      const snapshot = await loadSnapshot();
      onCart(snapshot.cart);
      dispatch({ type: "loaded", snapshot });
    } catch (error) {
      dispatch({ type: "failed", code: codeOf(error), text: errorText(error), retryText: "" });
    }
  }

  useEffect(() => {
    void load();
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, []);

  /**
   * The server finishes a turn even when we stop reading it, so a stopped "yes" can still
   * place an order. Wait until the reply is saved, then show what really happened.
   */
  async function showOutcome(sentText: string) {
    for (let tries = 0; tries < OUTCOME_TRIES; tries++) {
      try {
        const snapshot = await loadSnapshot();
        const [question, answer] = snapshot.history.messages.slice(-2);
        if (question?.content === sentText && answer?.role === "assistant") {
          onCart(snapshot.cart);
          dispatch({ type: "synced", snapshot });
          return;
        }
      } catch {
        // Probably offline. The next try may work.
      }
      await new Promise((resolve) => setTimeout(resolve, OUTCOME_WAIT_MS));
    }
  }

  async function send(text: string, isRetry = false) {
    if (state.phase !== "ready") return;
    dispatch({ type: "sent", text, isRetry });
    const controller = new AbortController();
    request.current = controller;
    let finished = false;
    try {
      for await (const event of streamChat(text, state.conversationId, controller.signal)) {
        if (event.type === "error") throw new ApiError(event.code, event.message);
        if (event.type === "cart") onCart(event.cart);
        if (event.type === "order") onOrder();
        if (event.type === "done") {
          finished = true;
          onReply(event.message.content);
        }
        dispatch({ type: "event", event });
      }
      if (!finished) throw new Error("The stream ended early");
    } catch (error) {
      if (request.current !== controller) return; // The page was closed.
      if (controller.signal.aborted) dispatch({ type: "stopped" });
      else dispatch({ type: "failed", code: codeOf(error), text: errorText(error), retryText: text });
      // An ApiError is a clear answer from the server. After anything else we have to look.
      if (!(error instanceof ApiError)) await showOutcome(text);
    }
  }

  async function startNew() {
    try {
      await api("/api/chat/new", "POST");
      await load();
    } catch (error) {
      dispatch({ type: "failed", code: codeOf(error), text: errorText(error), retryText: "" });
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

function codeOf(error: unknown): string {
  return error instanceof ApiError ? error.code : "NETWORK";
}
