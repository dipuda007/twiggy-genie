/**
 * Every tool call of a turn goes through this gate, whoever asked for it. It adds the limits
 * the user stated, refuses calls that would break them, records the trace, and keeps the
 * confirmation id. The model never sees that id and has no tool that could use it.
 */
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { addToCartInput, type CartView, type DishView, type OrderView, type PreviewOutput, searchInput } from "../mcp/schemas";
import type { ChatEvent, PendingConfirmation, TraceStep } from "./events";
import { type AgentState, tighten } from "./state";
import { type ToolName, type ToolOutputs, rupees, summarise, summariseError } from "./summaries";

type ToolError = { code: string; message: string; details?: Record<string, unknown> };
export type ToolResult<T> = { ok: true; data: T } | { ok: false; error: ToolError };
type Args = Record<string, unknown>;

export class ToolGate {
  readonly trace: TraceStep[] = [];
  cart: CartView | null = null;
  /** The preview made in this turn, as long as it still matches the cart. */
  preview: PreviewOutput | null = null;
  cartChanges = 0;
  /** Dishes seen in this turn, used to check price and time before adding one. */
  private readonly seen = new Map<string, DishView>();

  constructor(
    private readonly client: Client,
    readonly state: AgentState,
    private readonly emit: (event: ChatEvent) => void,
  ) {}

  async call<T extends Exclude<ToolName, "place_order">>(tool: T, args: Args = {}): Promise<ToolResult<ToolOutputs[T]>> {
    const limited = this.withStatedLimits(tool, args);
    const refusal = this.refuse(tool, limited);
    if (refusal) return this.recordRefusal(tool, limited, refusal);
    const result = await this.run(tool, limited);
    if (result.ok) this.remember(tool, result.data);
    else if (tool === "preview_order") this.state.pending = null;
    return result;
  }

  /**
   * The only path to place_order. Genie calls it after the policy read a plain yes to a preview
   * from an earlier turn. A large or over-budget order comes back with a new id for a second yes.
   */
  async placePendingOrder(): Promise<ToolResult<OrderView>> {
    const pending = this.state.pending;
    if (!pending) return { ok: false, error: { code: "CONFIRMATION_INVALID", message: "There is no order waiting for a yes." } };
    this.state.pending = null;
    const result = await this.run("place_order", { confirmation_id: pending.confirmation_id });
    if (result.ok) {
      this.emit({ type: "order", order: result.data });
    } else if (result.error.code === "SECOND_CONFIRMATION_REQUIRED") {
      const { confirmation_id, expires_at, reasons } = result.error.details as Omit<PendingConfirmation, "total" | "step">;
      this.state.pending = { confirmation_id, expires_at, reasons, total: pending.total, step: 2 };
    }
    return result;
  }

  /** Arguments that do not fit the schema go on unchanged: the server refuses them and says why. */
  private withStatedLimits(tool: ToolName, rawArgs: Args): Args {
    const { stated } = this.state;
    const args = withoutEmpty(rawArgs);
    if (tool === "search_restaurants") {
      const { data: given } = searchInput.safeParse(args);
      if (!given) return args;
      const limits = tighten(stated, {
        diet: given.diet ?? null,
        allergens: given.exclude_allergens ?? [],
        maxTotal: given.max_price ?? null,
        maxEta: given.max_eta_minutes ?? null,
      });
      return withoutEmpty({
        ...args,
        diet: limits.diet,
        exclude_allergens: limits.allergens,
        max_price: limits.maxTotal,
        max_eta_minutes: limits.maxEta,
      });
    }
    if (tool === "add_to_cart") {
      const { data: given } = addToCartInput.safeParse(args);
      if (!given) return args;
      const limits = tighten(stated, {
        diet: given.diet ?? null,
        allergens: given.exclude_allergens ?? [],
        maxTotal: given.max_total ?? null,
        maxEta: null,
      });
      return withoutEmpty({
        ...args,
        diet: limits.diet,
        exclude_allergens: limits.allergens,
        max_total: limits.maxTotal,
      });
    }
    return args;
  }

  /** The server checks diet and allergens. Whether a dish fits the stated price and time is checked here. */
  private refuse(tool: ToolName, args: Args): ToolError | null {
    const { maxTotal, maxEta } = this.state.stated;
    if (tool !== "add_to_cart" || (maxTotal === null && maxEta === null)) return null;
    const dish = this.seen.get(String(args.dish_id));
    if (!dish) return { code: "LOOK_UP_FIRST", message: "Not added. Find this dish with search_restaurants or get_menu first." };
    if (maxEta !== null && dish.eta_minutes > maxEta) {
      return { code: "TOO_SLOW", message: `Not added. ${dish.name} takes ${dish.eta_minutes} minutes and the limit is ${maxEta}.` };
    }
    const already = args.replace_cart ? 0 : (this.cart?.total ?? 0);
    const total = already + dish.price * Number(args.quantity ?? 1);
    if (maxTotal !== null && total > maxTotal) {
      return {
        code: "OVER_STATED_LIMIT",
        message: `Not added. The total would be ${rupees(total)} and the limit is ${rupees(maxTotal)}.`,
      };
    }
    return null;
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
    for (const dish of dishes) this.seen.set(dish.dish_id, dish);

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
    if (order) this.emit({ type: "order", order });
  }

  private rememberPreview(preview: PreviewOutput): void {
    this.preview = preview;
    this.cart = preview.cart;
    this.state.pending = {
      confirmation_id: preview.confirmation_id,
      expires_at: preview.expires_at,
      total: preview.total,
      step: 1,
      reasons: preview.second_confirmation_reasons,
    };
    this.emit({ type: "preview", preview, pending: this.state.pending });
  }
}

/** Drops nulls and empty lists, which models like to send and the server does not accept. */
function withoutEmpty(args: Args): Args {
  return Object.fromEntries(
    Object.entries(args).filter(([, value]) => value !== null && value !== "" && !(Array.isArray(value) && value.length === 0)),
  );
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
