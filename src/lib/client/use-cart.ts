"use client";

import { useRef, useState } from "react";
import type { CartView } from "@/server/mcp/schemas";
import { api, errorText } from "./api";

/**
 * The cart on the server is the only copy that counts; this hook shows the last answer.
 * It starts empty: useChat loads the cart together with the chat.
 */
export function useCart(onEdited: () => void) {
  const [cart, setCart] = useState<CartView | null>(null);
  const [error, setError] = useState<string | null>(null);
  // One change at a time, so quick taps cannot arrive at the server out of order.
  const saving = useRef(false);

  async function refresh() {
    try {
      setCart(await api<CartView>("/api/cart"));
      setError(null);
    } catch (e) {
      setError(errorText(e));
    }
  }

  async function change(path: string, method: string, body?: unknown) {
    if (saving.current) return;
    saving.current = true;
    try {
      setCart(await api<CartView>(path, method, body));
      setError(null);
      onEdited();
    } catch (e) {
      setError(errorText(e));
    } finally {
      saving.current = false;
    }
  }

  return {
    cart,
    error,
    show: setCart,
    refresh,
    /** Quantity 0 removes the dish. */
    setQuantity: (dishId: string, quantity: number) => change(`/api/cart/items/${dishId}`, "PATCH", { quantity }),
    clear: () => change("/api/cart", "DELETE"),
  };
}
