"use client";

import { type ReactNode, useRef } from "react";
import { rupees } from "@/lib/client/format";
import type { CartView } from "@/server/mcp/schemas";
import { Icon } from "../ui/icons";
import { itemCount } from "./cart-panel";

/**
 * On phones the cart is a summary bar that opens a bottom sheet. The native dialog element
 * gives us the focus trap, Escape to close and the inert page behind it.
 */
export function CartSheet({ cart, children }: { cart: CartView | null; children: (close: () => void) => ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => dialog.current?.close();

  return (
    <div className="lg:hidden">
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="key bill-yellow flex min-h-12 w-full items-center justify-between gap-3 bg-paper px-4 text-left text-ink"
      >
        <span className="font-semibold">{summary(cart)}</span>
        <span className="underline underline-offset-4">Open cart</span>
      </button>
      <dialog
        ref={dialog}
        aria-label="Cart"
        className="sheet"
        // A click on the dialog element itself, not its content, is a click on the backdrop.
        onClick={(event) => event.target === event.currentTarget && close()}
      >
        <div className="overflow-y-auto rounded-t-2xl border-t-3 border-ink bg-counter p-3 pb-5">
          <div className="mb-2 flex justify-end">
            <button type="button" onClick={close} aria-label="Close cart" className="grid size-11 place-items-center">
              <Icon name="close" />
            </button>
          </div>
          {children(close)}
        </div>
      </dialog>
    </div>
  );
}

function summary(cart: CartView | null): string {
  if (!cart) return "Loading your cart";
  if (cart.item_count === 0) return "Your cart is empty";
  return `${itemCount(cart)}, ${rupees(cart.total)}`;
}
