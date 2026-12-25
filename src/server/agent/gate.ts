/**
 * Every tool call of a turn goes through this gate, whoever asked for it. It adds the limits
 * the user stated, refuses calls that would break them, records the trace, and keeps the
 * confirmation id. The model never sees that id and has no tool that could use it.
 */
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import type { CartView, DishView, OrderView, PreviewOutput } from "../mcp/schemas";
import { HIGH_VALUE_LIMIT, combineRules } from "../domain/guards";
import { whyForbidden } from "./cart-rules";
import { baseName } from "./dish-choice";
import type { ChatEvent, PendingConfirmation, TraceStep } from "./events";
import { dishesNamedIn } from "./reader/vocabulary";
import { type AgentState, NOTHING_STATED, type Stated, tighten } from "./state";
import { type ToolName, type ToolOutputs, summarise, summariseError } from "./summaries";
import { type Args, type ToolError, refuseChange, withStatedLimits } from "./tool-limits";

export type ToolResult<T> = { ok: true; data: T } | { ok: false; error: ToolError };

export class ToolGate {
  readonly trace: TraceStep[] = [];
  cart: CartView | null = null;
  /** The preview made in this turn, as long as it still matches the cart. */
  preview: PreviewOutput | null = null;
  cartChanges = 0;
  private readonly seen = new Map<string, DishView>();
  /** The restaurant of each dish in `seen`. */
  private readonly places = new Map<string, string>();
  private readonly added = new Set<string>();
  private readonly updated = new Set<string>();
  /** "10 paneer biryanis" is ten portions, whatever number a model sends. Null when the user gave none. */
  portions: number | null = null;
  /** "Swap the paneer for something else" means no other paneer dish either. */
  unwanted: string[] = [];
  /** Rules nobody stated in words that code understood. The model passed them on, and the server now keeps them. */
  adopted: Stated = NOTHING_STATED;
  /** Why the rules forbid all that the user asked for. Only the first search says that, later ones are ideas of the model. */
  refusal: string | null = null;
  /** What the city does serve, once a search showed that nobody has something. */
  cuisinesHere: string[] = [];
  private searches = 0;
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
    if (tool === "add_to_cart" && this.portions !== null) limited.quantity = this.portions;
    const refusal = refuseChange(tool, limited, { stated, cart: this.cart, seen: this.seen, added: this.added, updated: this.updated, unwanted: this.unwanted });
    if (refusal) return this.recordRefusal(tool, limited, refusal);
    const result = await this.run(tool, limited);
    if (!result.ok) {
      if (tool === "preview_order") this.state.pending = null;
      return result;
    }
    const id = String(args.dish_id);
    if (tool === "add_to_cart") this.added.add(id);
    if (tool === "update_cart_item") {
      this.updated.add(id);
      if (args.quantity === 0) this.added.delete(id);
    }
    if (tool === "clear_cart") this.added.clear();
    if (tool === "add_to_cart" || tool === "preview_order") this.adopt(limited);
    this.remember(tool, result.data);
    return result;
  }

  /**
   * The server keeps every rule that comes with a dish until the cart is cleared. One that only the
   * model noticed has to be remembered and told to the user, who can then take it back.
   */
  private adopt({ diet, exclude_allergens: allergens, max_total: maxTotal }: Args): void {
    const known = combineRules(this.cart?.applied_rules ?? { diet: "nonveg", allergens: [] }, this.state.stated);
    const sent = tighten(NOTHING_STATED, { diet: diet as Stated["diet"], allergens: (allergens ?? []) as string[], maxTotal: null, maxEta: null });
    const now = combineRules(known, sent);
    const fresh: Stated = {
      diet: now.diet === known.diet ? null : now.diet,
      allergens: now.allergens.filter((allergen) => !known.allergens.includes(allergen)),
      maxTotal: maxTotal === undefined || maxTotal === this.state.stated.maxTotal ? null : Number(maxTotal),
      maxEta: null,
    };
    this.adopted = tighten(this.adopted, fresh);
    this.state.stated = tighten(this.state.stated, fresh);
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

  /** Lines of the cart that this turn put there. */
  get justAdded(): CartView["items"] {
    return (this.cart?.items ?? []).filter(({ dish_id }) => this.added.has(dish_id));
  }

  get cartIsEmpty(): boolean {
    return (this.cart?.item_count ?? 0) === 0;
  }

  /** Dishes in the cart and in an order just read, those of friends included. */
  private get knownLines() {
    const friends = [...(this.cart?.group?.friends ?? []), ...(this.order?.friends ?? [])];
    return [...(this.cart?.items ?? []), ...(this.order?.items ?? []), ...friends.flatMap((friend) => friend.items)];
  }

  isKnownAmount(amount: number): boolean {
    const lines = this.knownLines.flatMap((line) => [line.unit_price, line.line_total]);
    const prices = [...this.seen.values()].map((dish) => dish.price);
    return [...lines, ...prices, this.cart?.total, this.cart?.budget, this.order?.total, this.state.stated.maxTotal, HIGH_VALUE_LIMIT].includes(amount);
  }

  /** What a model may talk about: dishes a tool returned as orderable in this turn, the cart, and an order just read. */
  isOnOffer(name: string): boolean {
    const orderable = [...this.seen.values()].filter((dish) => dish.orderable);
    return [...orderable, ...this.knownLines].some((dish) => baseName(dish.name).toLowerCase() === name);
  }

  /** True when a search showed that no restaurant in the city serves this cuisine. */
  isNowhere(cuisine: string | null): boolean {
    return cuisine !== null && this.cuisinesHere.length > 0 && !this.cuisinesHere.includes(cuisine);
  }

  /** The dish that a question offers, when it names exactly one that can be ordered: "Would you like Lemon Rice?" */
  offeredIn(text: string): { dish_id: string; restaurant_id: string } | null {
    const questions = text.split(/(?<=[.!?])\s+/).filter((sentence) => sentence.endsWith("?"));
    const orderable = [...this.seen.values()].filter((dish) => dish.orderable);
    const offered = dishesNamedIn(questions.join(" ")).flatMap(
      (name) => orderable.find((dish) => baseName(dish.name).toLowerCase() === name) ?? [],
    );
    const [dish] = offered;
    const restaurant_id = dish && this.places.get(dish.dish_id);
    return offered.length === 1 && dish && restaurant_id ? { dish_id: dish.dish_id, restaurant_id } : null;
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
    for (const dish of [...dishes, ...(got.search_restaurants?.alternatives ?? [])]) this.look(dish);
    for (const r of got.search_restaurants?.restaurants ?? []) r.matching_dishes.forEach((d) => this.places.set(d.dish_id, r.restaurant_id));
    got.search_restaurants?.alternatives.forEach((d) => this.places.set(d.dish_id, d.restaurant_id));
    got.get_menu?.dishes.forEach((d) => this.places.set(d.dish_id, got.get_menu!.restaurant.restaurant_id));
    if (got.search_restaurants && this.searches++ === 0 && dishes.length === 0) {
      this.refusal = got.search_restaurants.blocked_matches[0]?.reason ?? null;
    }

    if (got.search_restaurants && got.search_restaurants.cuisines_here.length > 0) this.cuisinesHere = got.search_restaurants.cuisines_here;

    if (got.view_cart) this.cart = got.view_cart;
    if (got.share_cart) {
      // The dishes stay the same, so an open bill still counts.
      this.cart = got.share_cart.cart;
      this.emit({ type: "cart", cart: this.cart });
    }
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
