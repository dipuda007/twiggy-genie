/**
 * Every tool call of a turn goes through this gate, whoever asked for it. It adds the limits
 * the user stated, refuses calls that would break them, records the trace, and keeps the
 * confirmation id. The model never sees that id and has no tool that could use it.
 */
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import type { CartView, DishView, OrderView, PreviewOutput } from "../mcp/schemas";
import { whyForbidden } from "./cart-rules";
import { baseName } from "./dish-choice";
import type { ChatEvent, PendingConfirmation, TraceStep } from "./events";
import { type AgentState, NOTHING_STATED } from "./state";
import { type ToolName, type ToolOutputs, summarise, summariseError } from "./summaries";
import { type Args, type ToolError, refuseAdding, withStatedLimits } from "./tool-limits";

export type ToolResult<T> = { ok: true; data: T } | { ok: false; error: ToolError };

export class ToolGate {
  readonly trace: TraceStep[] = [];
  cart: CartView | null = null;
  /** The preview made in this turn, as long as it still matches the cart. */
  preview: PreviewOutput | null = null;
  cartChanges = 0;
  private readonly seen = new Map<string, DishView>();
  private readonly added = new Set<string>();
  /** Read in this turn, so its status and dishes may be talked about. */
  private order: OrderView | null = null;

  constructor(
    private readonly client: Client,
    readonly state: AgentState,
    private readonly emit: (event: ChatEvent) => void,
  ) {}

  async call<T extends Exclude<ToolName, "place_order">>(tool: T, args: Args = {}): Promise<ToolResult<ToolOutputs[T]>> {
    const { stated } = this.state;
    const limited = withStatedLimits(tool, args, stated);
    const refusal = tool === "add_to_cart" ? refuseAdding(limited, { stated, cart: this.cart, seen: this.seen, added: this.added }) : null;
    if (refusal) return this.recordRefusal(tool, limited, refusal);
    const result = await this.run(tool, limited);
    if (!result.ok) {
      if (tool === "preview_order") this.state.pending = null;
      return result;
    }
    if (tool === "add_to_cart") this.added.add(String(args.dish_id));
    if (tool === "update_cart_item") this.added.delete(String(args.dish_id));
    this.remember(tool, result.data);
    return result;
  }

  /** The same search without the price and time limits, to tell "too expensive" from "does not exist". Adds nothing. */
  async searchWithoutLimits(args: Args): Promise<ToolResult<ToolOutputs["search_restaurants"]>> {
    const { diet, allergens } = this.state.stated;
    const limited = withStatedLimits("search_restaurants", args, { ...NOTHING_STATED, diet, allergens });
    const result = await this.run("search_restaurants", limited);
    if (result.ok) this.remember("search_restaurants", result.data);
    return result;
  }

  /**
   * The only path to place_order. Genie calls it after the policy read a plain yes to a preview
   * from an earlier turn. A large or over-budget order comes back with a new id for a second yes.
   */
  async placePendingOrder(): Promise<ToolResult<OrderView>> {
    const { pending } = this.state;
    if (!pending) return { ok: false, error: { code: "CONFIRMATION_INVALID", message: "There is no order waiting for a yes." } };
    this.state.pending = null;
    const result = await this.run("place_order", { confirmation_id: pending.confirmation_id });
    if (result.ok) {
      this.emit({ type: "order", order: result.data });
    } else if (result.error.code === "SECOND_CONFIRMATION_REQUIRED") {
      const next = result.error.details as Pick<PendingConfirmation, "confirmation_id" | "expires_at" | "total" | "reasons">;
      this.state.pending = { ...pending, ...next, step: 2 };
    }
    return result;
  }

  get orderLookedUp(): boolean {
    return this.order !== null;
  }

  /** What a model may talk about: dishes a tool returned as orderable in this turn, the cart, and an order just read. */
  isOnOffer(name: string): boolean {
    const orderable = [...this.seen.values()].filter((dish) => dish.orderable);
    const known = [...orderable, ...(this.cart?.items ?? []), ...(this.order?.items ?? [])];
    return known.some((dish) => baseName(dish.name).toLowerCase() === name);
  }

  private recordRefusal(tool: ToolName, args: Args, error: ToolError): { ok: false; error: ToolError } {
    const step: TraceStep = { id: crypto.randomUUID(), tool, args, ok: false, summary: summariseError(error), ms: 0 };
    this.trace.push(step);
    this.emit({ type: "tool_start", step: { ...step, ok: null } });
    this.emit({ type: "tool_end", step });
    return { ok: false, error };
  }

  private async run<T extends ToolName>(tool: T, args: Args): Promise<ToolResult<ToolOutputs[T]>> {
    const step: TraceStep = { id: crypto.randomUUID(), tool, args: visibleArgs(args), ok: null, summary: "", ms: null };
    this.trace.push(step);
    this.emit({ type: "tool_start", step: { ...step } });
    const startedAt = performance.now();
    const response = await this.client.callTool({ name: tool, arguments: args });
    const result: ToolResult<ToolOutputs[T]> = response.isError
      ? { ok: false, error: readError(response.content) }
      : { ok: true, data: response.structuredContent as ToolOutputs[T] };
    step.ok = result.ok;
    step.ms = Math.round(performance.now() - startedAt);
    step.summary = result.ok ? summarise(tool, result.data) : summariseError(result.error);
    this.emit({ type: "tool_end", step: { ...step } });
    return result;
  }

  private remember<T extends ToolName>(tool: T, data: ToolOutputs[T]): void {
    const got = { [tool]: data } as Partial<ToolOutputs>;
    const dishes = got.search_restaurants?.restaurants.flatMap((r) => r.matching_dishes) ?? got.get_menu?.dishes ?? [];
    for (const dish of dishes) this.look(dish);

    if (got.view_cart) this.cart = got.view_cart;
    const changed = got.add_to_cart ?? got.update_cart_item ?? got.clear_cart;
    if (changed) {
      this.cart = changed;
      this.cartChanges++;
      // What the user was asked to confirm is no longer what is in the cart.
      this.state.pending = null;
      this.preview = null;
      this.emit({ type: "cart", cart: changed });
    }
    if (got.preview_order) this.rememberPreview(got.preview_order);
    const order = got.track_order ?? got.cancel_order;
    if (order) {
      this.order = order;
      this.emit({ type: "order", order });
    }
  }

  /** A menu is read with the rules the server knows. One stated just now may not have reached it yet. */
  private look(dish: DishView): void {
    const reason = whyForbidden(dish, this.state.stated);
    if (reason && dish.orderable) {
      dish.orderable = false;
      dish.blocked_reasons.push(reason);
    }
    this.seen.set(dish.dish_id, dish);
  }

  private rememberPreview(preview: PreviewOutput): void {
    this.preview = preview;
    this.cart = preview.cart;
    this.state.pending = {
      confirmation_id: preview.confirmation_id,
      expires_at: preview.expires_at,
      total: preview.total,
      cart: preview.cart,
      delivery_address: preview.delivery_address,
      step: 1,
      reasons: preview.second_confirmation_reasons,
    };
    this.emit({ type: "preview", preview, pending: this.state.pending });
  }
}

/** The trace is shown in the browser, so it does not carry the id that places an order. */
function visibleArgs(args: Args): Args {
  return "confirmation_id" in args ? { confirmation_id: "(held by the server)" } : args;
}

function readError(content: unknown): ToolError {
  const [first] = content as Array<{ text?: string }>;
  const text = first?.text ?? "The tool failed.";
  try {
    return (JSON.parse(text) as { error: ToolError }).error;
  } catch {
    // The MCP SDK reports arguments that do not fit the schema as plain text.
    return { code: "INVALID_INPUT", message: text };
  }
}
