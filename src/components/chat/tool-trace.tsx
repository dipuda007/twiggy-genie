import type { TraceStep } from "@/server/agent/events";
import { Icon } from "../ui/icons";

/** Shown while a call is running. When it ends the server sends its own summary. */
const RUNNING: Record<string, string> = {
  search_restaurants: "Searching restaurants",
  get_menu: "Reading the menu",
  add_to_cart: "Adding to the cart",
  update_cart_item: "Changing the cart",
  clear_cart: "Emptying the cart",
  view_cart: "Checking the cart",
  preview_order: "Making the bill",
  place_order: "Placing the order",
  track_order: "Checking the order",
  cancel_order: "Cancelling the order",
  get_profile: "Reading your profile",
};

/** Every MCP tool call the genie made for one reply, in order. */
export function ToolTrace({ steps }: { steps: TraceStep[] }) {
  return (
    <ol aria-label="Tool calls" className="mb-2 border-l-2 border-rule text-sm">
      {steps.map((step) => (
        <li key={step.id}>
          <ToolStep step={step} />
        </li>
      ))}
    </ol>
  );
}

function ToolStep({ step }: { step: TraceStep }) {
  const running = step.ok === null;
  const line = step.summary || RUNNING[step.tool] || step.tool;
  return (
    <details className="group">
      <summary className="flex min-h-8 items-center gap-2 pl-3 text-ink-soft hover:text-ink">
        <span className={running ? "waiting" : step.ok ? "" : "font-semibold text-chilli"}>{line}</span>
        <Icon name="chevron" className="size-3.5 group-open:rotate-90" />
      </summary>
      <div className="space-y-1 pb-2 pl-3">
        <p>
          Tool <code className="font-semibold">{step.tool}</code>
          {step.ms !== null && `, ${step.ms} ms`}
          {step.ok === false && ", refused or failed"}
        </p>
        <pre className="overflow-x-auto rounded-lg bg-counter p-2 whitespace-pre-wrap wrap-anywhere">
          {JSON.stringify(step.args, null, 2)}
        </pre>
      </div>
    </details>
  );
}
