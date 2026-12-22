/**
 * One chat turn: read the message, decide what is allowed, act, and show a preview. It knows
 * nothing about HTTP, cookies or the database, so the evals run exactly the code the app runs.
 */
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import type { CartView } from "../mcp/schemas";
import { removeForbidden } from "./cart-rules";
import type { ChatEvent, TraceStep } from "./events";
import { ToolGate } from "./gate";
import { LlmSession, LlmUnavailable, type Usage } from "./llm";
import { type PastMessage, runModel } from "./model-engine";
import { pickOffered } from "./pick-offered";
import { runRules } from "./planner";
import { completeRequest, decideTurn } from "./policy";
import type { Provider } from "./providers";
import {
  type Reply,
  cannotCheckNote,
  keptLimitNote,
  orderPlacedText,
  previewText,
  questionFor,
  reply,
  secondYesText,
} from "./replies";
import { forUser } from "./summaries";
import { type AgentState, forgetOrderLimits, tighten } from "./state";
import { type Parsed, understand } from "./understand";

type TurnInput = {
  client: Client;
  message: string;
  state: AgentState;
  history: PastMessage[];
  /** Empty means the rules engine. */
  providers: Provider[];
  emit: (event: ChatEvent) => void;
  /** Called once, as soon as it is known who answers this turn. */
  onEngine: (engine: string) => void;
};

export type TurnResult = {
  text: string;
  trace: TraceStep[];
  state: AgentState;
  engine: string;
  usage: Usage;
  quickReplies: string[];
};

const TURN_BUDGET_MS = 45_000;
const STALE_CONFIRMATION = ["CART_CHANGED", "CONFIRMATION_EXPIRED", "CONFIRMATION_INVALID", "CONFIRMATION_USED"];

export async function runTurn(input: TurnInput): Promise<TurnResult> {
  const state = structuredClone(input.state);
  const gate = new ToolGate(input.client, state, input.emit);
  const llm = new LlmSession([...input.providers], Date.now() + TURN_BUDGET_MS);
  const engine = new EngineLabel(input.onEngine);

  let text = "";
  const say = (part: string) => {
    if (!part) return;
    text += part;
    input.emit({ type: "text", delta: part });
  };
  const sayParagraph = (part: string) => say(text && part ? `\n\n${part}` : part);

  const message = understand(pickOffered(input.message, state.offered));
  state.stated = tighten(state.stated, message.stated);
  const viewed = await gate.call("view_cart");
  if (!viewed.ok) throw new Error(viewed.error.message);
  const removedNote = await removeForbidden(gate);
  const cart = gate.cart ?? viewed.data;
  const changesBefore = gate.cartChanges;
  const parsed = completeRequest(state.open, message, cart);
  const decision = decideTurn(parsed, state, cart);

  let quickReplies: string[] = [];
  const finish = (answer: Reply) => {
    sayParagraph(answer.text);
    quickReplies = answer.quickReplies;
  };

  if (decision.kind === "confirm" || decision.kind === "decline") {
    engine.set(llm.model ?? "rules");
    finish(decision.kind === "confirm" ? await confirmOrder(gate, cart) : declineOrder(gate, cart));
  } else {
    // A yes only counts as the direct answer to a preview, so any other message withdraws it.
    state.pending = null;
    const answeredByModel = await tryModel();
    if (!answeredByModel) {
      engine.set("rules");
      finish(
        decision.kind === "ask"
          ? questionFor(decision.reason, parsed, cart, state.stated)
          : await runRules(gate, gate.cart ?? cart, parsed, !input.state.asked),
      );
    }
    sayParagraph(removedNote ?? "");
    sayParagraph(cannotCheckNote(parsed.request.avoid) ?? "");
    sayParagraph(keptLimitNote(state.stated, message.stated) ?? "");
    if (decision.kind === "act") await showPreview(gate, parsed, sayParagraph);
  }

  if (state.pending) quickReplies = gate.cart?.item_count === 1 ? ["Yes", "Make it two", "No"] : ["Yes", "No"];
  state.asked = !state.pending && text.includes("?");
  state.offered = state.asked ? quickReplies : [];
  state.open = decision.kind === "ask" ? parsed : null;
  return { text, trace: gate.trace, state, engine: engine.label, usage: llm.usage, quickReplies };

  /** False when there is no model, or it failed before changing anything, so the rules can take over. */
  async function tryModel(): Promise<boolean> {
    if (!llm.model) return false;
    const sayAndLabel = (part: string) => {
      engine.set(llm.model ?? "rules");
      say(part);
    };
    try {
      const { client, message: raw, history } = input;
      await runModel({ client, gate, llm, cart, parsed, decision, message: raw, history, say: sayAndLabel });
      engine.set(llm.model);
      return text !== "" || gate.cartChanges > changesBefore || gate.preview !== null;
    } catch (error) {
      if (!(error instanceof LlmUnavailable)) throw error;
      if (text) sayParagraph("My language model stopped answering, so I am finishing this with my built-in rules.");
      return gate.cartChanges > changesBefore;
    }
  }
}

/** Reports the engine once, at the moment it is certain. */
class EngineLabel {
  label = "";
  constructor(private readonly report: (engine: string) => void) {}

  set(label: string): void {
    if (this.label) return;
    this.label = label;
    this.report(label);
  }
}

/** Runs after the policy saw a plain yes to a preview from an earlier turn. No model is involved. */
async function confirmOrder(gate: ToolGate, cart: CartView): Promise<Reply> {
  const placed = await gate.placePendingOrder();
  if (placed.ok) {
    gate.state.stated = forgetOrderLimits(gate.state.stated);
    return reply(orderPlacedText(placed.data), ["Track my order", "Cancel my order"]);
  }
  if (gate.state.pending) return reply(secondYesText(gate.state.pending, cart));
  if (!STALE_CONFIRMATION.includes(placed.error.code) || cart.items.length === 0) {
    return reply(`I did not place the order. ${forUser(placed.error.message)}`);
  }
  const preview = await gate.call("preview_order");
  if (!preview.ok) return reply(`I did not place the order. ${forUser(preview.error.message)}`);
  return reply(`Not ordered yet, because the last bill is no longer valid. Here is the current one.\n\n${previewText(preview.data)}`);
}

function declineOrder(gate: ToolGate, cart: CartView): Reply {
  gate.state.pending = null;
  if (cart.items.length === 0) return reply("Okay. Tell me whenever you want something to eat.");
  return reply("Okay, nothing was ordered. Your cart is still there. What should I change?", ["Start over", "Show my cart"]);
}

/** Every turn that touched the cart ends with the bill, whether or not the model remembered to preview. */
async function showPreview(gate: ToolGate, parsed: Parsed, say: (text: string) => void): Promise<void> {
  const wantsToSee = parsed.intent === "show_cart" || parsed.reply === "yes";
  const hasItems = (gate.cart?.items.length ?? 0) > 0;
  if (!hasItems || !(gate.cartChanges > 0 || gate.preview || wantsToSee)) return;
  if (!gate.preview) {
    const result = await gate.call("preview_order");
    if (!result.ok) return say(`This cannot be ordered yet. ${forUser(result.error.message)}`);
  }
  if (gate.preview) say(previewText(gate.preview));
}
