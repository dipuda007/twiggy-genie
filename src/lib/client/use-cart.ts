"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { CartView } from "@/server/mcp/schemas";
import { api, errorText } from "./api";

/** How often to look for dishes that friends added to a group order. */
const FRIENDS_POLL_MS = 5000;

/**
 * The cart on the server is the only copy that counts; this hook shows the last answer.
 * It starts empty: useChat loads the cart together with the chat.
 */
export function useCart(onEdited: () => void) {
  const [cart, setCart] = useState<CartView | null>(null);
  const [error, setError] = useState<string | null>(null);
  // One change at a time, so quick taps cannot arrive at the server out of order.
  const saving = useRef(false);
  /** Goes up with every newer cart, so a slow refresh cannot bring back an older one. */
  const version = useRef(0);

  function show(newer: CartView) {
    version.current++;
    setCart(newer);
  }

  async function refresh() {
    const started = version.current;
    try {
      const fresh = await api<CartView>("/api/cart");
      if (version.current === started) show(fresh);
      setError(null);
    } catch (e) {
      setError(errorText(e));
    }
  }

  const lookForFriends = useEffectEvent(() => {
    if (!saving.current && document.visibilityState === "visible") void refresh();
  });
  const isShared = Boolean(cart?.group);
  useEffect(() => {
    if (!isShared) return;
    const timer = setInterval(lookForFriends, FRIENDS_POLL_MS);
    return () => clearInterval(timer);
  }, [isShared]);

  /** True when the server accepted it. */
  async function save(path: string, method: string, body?: unknown): Promise<boolean> {
    if (saving.current) return false;
    saving.current = true;
    try {
      show(await api<CartView>(path, method, body));
      setError(null);
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      saving.current = false;
    }
  }

  async function change(path: string, method: string, body?: unknown) {
    if (await save(path, method, body)) onEdited();
  }

  return {
    cart,
    error,
    show,
    refresh,
    /** Quantity 0 removes the dish. */
    setQuantity: (dishId: string, quantity: number) => change(`/api/cart/items/${dishId}`, "PATCH", { quantity }),
    clear: () => change("/api/cart", "DELETE"),
    /** Opens the link for friends. The dishes stay the same, so an open bill still counts. */
    share: () => void save("/api/cart/group", "POST"),
    stopSharing: () => change("/api/cart/group", "DELETE"),
    removeFriend: (friendId: string) => change(`/api/cart/group/friends/${friendId}`, "DELETE"),
  };
}
