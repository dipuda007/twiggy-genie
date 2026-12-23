"use client";

import { useState } from "react";
import { api, errorText } from "@/lib/client/api";
import type { OrderView } from "@/server/mcp/schemas";
import { Button } from "../ui/button";
import { ErrorBox } from "../ui/error-box";

/** Cancelling cannot be undone, so it takes two taps. */
export function CancelOrder({ orderId, onChange }: { orderId: string; onChange: (order: OrderView) => void }) {
  const [step, setStep] = useState<"idle" | "asking" | "sending">("idle");
  const [error, setError] = useState("");
  const [asked, setAsked] = useState(false);

  async function cancel() {
    setStep("sending");
    try {
      onChange(await api<OrderView>(`/api/orders/${orderId}/cancel`, "POST"));
    } catch (e) {
      setError(errorText(e));
      setStep("idle");
    }
  }

  return (
    <div className="mt-4 space-y-2">
      {error && <ErrorBox>{error}</ErrorBox>}
      {step === "idle" ? (
        // Pressing a button here replaces it with others, so keyboard focus has to move along.
        <Button
          look="danger"
          autoFocus={asked}
          onClick={() => {
            setAsked(true);
            setStep("asking");
          }}
        >
          Cancel order
        </Button>
      ) : (
        <div role="group" aria-label="Cancel this order?" className="flex flex-wrap items-center gap-2">
          <p className="w-full">Cancel this order? This cannot be undone.</p>
          <Button look="danger" disabled={step === "sending"} onClick={cancel}>
            Yes, cancel it
          </Button>
          <Button look="plain" autoFocus disabled={step === "sending"} onClick={() => setStep("idle")}>
            Keep the order
          </Button>
        </div>
      )}
    </div>
  );
}
