/**
 * One chat turn: read the message, decide what is allowed, act, and show a bill. It knows
 * nothing about HTTP, cookies or the database, so the evals run exactly the code the app runs.
 */
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import type { CartView } from "../mcp/schemas";
import { answerByCode } from "./by-code";
import { acceptQuestion, confirmOrder, decline, showNewBill } from "./by-code/yes-no";
import { isCalled } from "./cart-lines";
import { removeForbidden, whyNotAsAsked } from "./cart-rules";
import { explainsARule } from "./claims";
import { EDITS, readMessage, settle } from "./context";
import type { ChatEvent, TraceStep } from "./events";
import { addedText, isFulfilled } from "./fulfilled";
import { ToolGate } from "./gate";
import { LlmSession, LlmUnavailable, type Usage } from "./llm";
import { type PastMessage, runModel } from "./model-engine";
import { adoptedNote, notesFor } from "./notes";
import { type Decision, decideTurn, isPlainComparison } from "./policy";
import type { Provider } from "./providers";
import type { Parsed } from "./reader/understand";
import { dishesNamedIn } from "./reader/vocabulary";
import { type Reply, UNREADABLE, billText, questionFor, reply } from "./replies";
import { runRules } from "./rules";
import { type AgentState, dislikedAfter, tighten } from "./state";
import { reasonOnly } from "./summaries";
import { Writer } from "./writer";

type TurnInput = {
  client: Client;
  message: string;
  /** The bill on the user's screen. A yes only places an order when it is the one that is waiting. */
  confirmationId: string | null;
  state: AgentState;
  history: PastMessage[];
  /** Empty means the rules engine. */
  providers: Provider[];
  emit: (event: ChatEvent) => void;
};

export type TurnResult = {
  text: string;
  trace: TraceStep[];
  state: AgentState;
  /** Who wrote this reply: a model name or "rules". */
  engine: string;
  usage: Usage;
  quickReplies: string[];
};

const TURN_BUDGET_MS = 45_000;

export async function runTurn(input: TurnInput): Promise<TurnResult> {
  const { confirmationId, client, message, history } = input;
  const state = structuredClone(input.state);
  const gate = new ToolGate(client, state, input.emit);
  const llm = new LlmSession([...input.providers], Date.now() + TURN_BUDGET_MS);
  const writer = new Writer(input.emit);

  const read = readMessage(message, state);
  state.stated = tighten(state.stated, read.stated);
  state.allergyDoubt = read.allergyDoubt;
  state.disliked = dislikedAfter(state.disliked, read.request);
  const viewed = await gate.call("view_cart");
  if (!viewed.ok) throw new Error(viewed.error.message);
  const removed = await removeForbidden(gate);
  const cart = gate.cart ?? viewed.data;
  const parsed = settle(read, state, cart);
  if (parsed.intent === "swap" && parsed.request.items.length === 0) gate.unwanted = parsed.targets;
  const { items, quantity } = parsed.request;
  if (parsed.intent === "order" && items.length <= 1) gate.portions = items[0]?.quantity ?? quantity;
  const decision = decideTurn({ parsed, state, cart, confirmationId, hasModel: llm.model !== null });

  writer.paragraph(removed ?? "");
  writer.paragraph(notesFor(parsed, state.stated, viewed.data));
  const { question } = state;
  state.question = null;
  // A yes only counts as the direct answer to a bill, so a message that asks for something else withdraws it.
  if (decision.kind === "act" || decision.kind === "ask") state.pending = null;

  let engine = "rules";
  let answer = await answerWithoutEngine();
  if (!answer) {
    const changesBefore = gate.cartChanges;
    const needsModel = llm.model !== null && !(decision.kind === "act" && isPlainComparison(parsed));
    const model = needsModel ? await tryModel(changesBefore) : null;
    engine = model ?? "rules";
    if (!model && decision.kind === "ask") answer = questionFor(decision.reason, parsed, cart);
    else if (!model) answer = await runRules(gate, gate.cart ?? cart, parsed, !input.state.asked);
  }
  writer.paragraph(answer?.text ?? "");
  writer.paragraph(adoptedNote(gate.adopted));
  await showBill(gate, writer, decision, parsed);

  state.asked = !state.pending && writer.text.includes("?");
  state.open = state.asked ? parsed : null;
  const quickReplies = state.pending ? billReplies(gate.cart) : (answer?.quickReplies ?? []);
  state.options = state.asked ? (answer?.options ?? quickReplies.map((label) => ({ label, price: null, eta: null }))) : [];
  return { text: writer.text, trace: gate.trace, state, engine, usage: llm.usage, quickReplies };

  /** Null when an engine has to act. */
  async function answerWithoutEngine(): Promise<Reply | null> {
    switch (decision.kind) {
      case "confirm":
        return confirmOrder(gate, cart);
      case "new_bill":
        return showNewBill(gate, input.state.pending !== null || confirmationId !== null);
      case "accept":
        return question && acceptQuestion(gate, question);
      case "decline":
        return decline(gate, question, cart);
      case "repeat_bill":
        return state.pending && reply(`Nothing is ordered yet. This is the bill that is waiting:\n\n${billText(state.pending)}`);
      case "unreadable":
        return reply(UNREADABLE);
      case "by_code":
        return answerByCode(gate, cart, parsed);
      default:
        return null;
    }
  }

  /** A cart that was only emptied is an answer to "remove the dosa", but not to "one dosa please". */
  function changedCart(changesBefore: number): boolean {
    if (gate.cartChanges === changesBefore) return gate.preview !== null;
    const wasEdited = EDITS.includes(parsed.intent);
    if (gate.cartIsEmpty && wasEdited && !/\bempty\b/i.test(writer.text)) writer.paragraph("Your cart is empty now. What would you like instead?");
    return !gate.cartIsEmpty || wasEdited;
  }

  /**
   * "We have no biryani. Would you like Kadai Paneer instead?" After a clear order that dish goes on the bill at once,
   * where the user can still say no. After a question a yes in the next turn adds it. A swap needs more than adding, so
   * there the user has to name the dish.
   */
  async function takeUp(offer: { dish_id: string; restaurant_id: string }): Promise<void> {
    const portions = gate.portions ?? 1;
    const isClearOrder = decision.kind === "act" && parsed.intent === "order" && parsed.request.restaurant === null;
    if (isClearOrder && (await gate.call("add_to_cart", { dish_id: offer.dish_id, quantity: portions })).ok) return;
    state.question = { kind: "add_dish", ...offer, quantity: portions };
  }

  /** Says why the dish is another one than the user asked for, when the model did not, or failed before it could. */
  function explainChoice(said: string): void {
    const [wish] = parsed.request.items;
    const isAsAsked = !wish || (gate.cart?.items ?? []).some((item) => isCalled(item.name, wish.words.join(" ")));
    const asked = wish?.words.join(" ") ?? "";
    const why = gate.refusal ?? (isAsAsked ? null : whyNotAsAsked(gate, asked));
    // "Egg fried rice is not available" names a dish. It does not say that egg is the reason.
    if (why && !explainsARule(said.toLowerCase().replaceAll(asked, ""))) writer.paragraph(why);
    else if (!said && parsed.intent === "order" && !isAsAsked) {
      writer.paragraph(`You asked for ${asked}. This is the closest I found.`);
    }
  }

  /** The model that answered, or null when none did, or none finished before the cart was changed. */
  async function tryModel(changesBefore: number): Promise<string | null> {
    const textBefore = writer.text;
    try {
      const { cuisine, items } = parsed.request;
      const isHopeless = () => decision.kind === "act" && items.length === 0 && gate.cartChanges === changesBefore && gate.isNowhere(cuisine);
      const isDone = () => isHopeless() || isFulfilled(gate, cart, parsed, message);
      if (await runModel({ gate, client, llm, cart, parsed, decision, message, history, writer, isDone })) {
        // No dessert in the whole city: a model tries other words for it, code just says so.
        if (isHopeless()) return null;
        writer.paragraph(addedText(gate));
        return llm.answeredBy;
      }
      const said = writer.text.slice(textBefore.length);
      const offer = changedCart(changesBefore) || EDITS.includes(parsed.intent) ? null : gate.offeredIn(said);
      if (offer) await takeUp(offer);
      if (!changedCart(changesBefore)) {
        // "We have no paneer biryani. Something else?" is no answer to a clear order, because it leaves the search to the
        // user. A question has to offer a dish, or be about the place. Otherwise the rules engine finds the closest match.
        const offersADish = dishesNamedIn(said).some((name) => gate.isOnOffer(name));
        const helps = said.includes("?") && (offersADish || parsed.request.restaurant !== null);
        const isDeadEnd = decision.kind === "act" && parsed.intent === "order" && !helps;
        if (!said || isDeadEnd) return null;
        // "Your cart is empty." leaves the user with nothing to answer, so code adds the question.
        if (decision.kind === "ask" && !parsed.question && !parsed.smallTalk && !said.includes("?")) {
          const { text } = questionFor(decision.reason, parsed, cart);
          writer.paragraph(text.split(/(?<=[.!?])\s+/).filter((sentence) => sentence.endsWith("?")).join(" "));
        }
      }
      explainChoice(said);
      return llm.answeredBy;
    } catch (error) {
      if (!(error instanceof LlmUnavailable)) throw error;
      if (changedCart(changesBefore)) {
        explainChoice(writer.text.slice(textBefore.length));
        return llm.answeredBy;
      }
      if (writer.text !== textBefore) writer.paragraph("My language model stopped answering, so I am finishing this with my built-in rules.");
      return null;
    }
  }
}

function billReplies(cart: CartView | null): string[] {
  return cart?.item_count === 1 && cart.items.length === 1 ? ["Yes", "Make it two", "No"] : ["Yes", "No"];
}

/** Every turn that touched the cart ends with the bill, whether or not the model remembered to preview. */
async function showBill(gate: ToolGate, writer: Writer, { kind }: Decision, parsed: Parsed): Promise<void> {
  if (gate.cartIsEmpty || (kind !== "act" && kind !== "by_code" && kind !== "accept")) return;
  const wantsToSee = kind === "by_code" && parsed.intent === "show_cart";
  if (gate.cartChanges === 0 && !gate.preview && !wantsToSee) {
    // A question was answered while a bill is open. The bill did not change, so it still counts.
    if (gate.state.pending) writer.paragraph("Your bill has not changed. Reply yes to order.");
    return;
  }
  if (!gate.preview) {
    const result = await gate.call("preview_order");
    if (!result.ok) return writer.paragraph(`This cannot be ordered yet. ${reasonOnly(result.error.message)}`);
  }
  if (gate.state.pending) writer.paragraph(billText(gate.state.pending));
}
