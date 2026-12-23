/**
 * Turns a user message into plain data without a model. Both engines use it: the rules engine
 * acts on all of it, and the model engine takes its limits and its "yes" from here, so those
 * never depend on what a model decided to notice.
 *
 * Each step takes out what it understands and hands the rest to the next one:
 * spelling, questions, limits, cart edits, food rules, and last the food request.
 */
import type { Stated } from "../state";
import { type Beyond, readBeyond } from "./beyond";
import { type CartEdit, readCartEdit } from "./cart-edit";
import { splitClauses, splitSentences } from "./clauses";
import { unclearFood } from "./doubts";
import { type FoodRequest, namesFood, readRequest } from "./food-request";
import { type AllergyDoubt, type FoodRules, readFoodRules } from "./food-rules";
import { readLimits } from "./limits";
import { clean, hasUnreadLetters, normalise } from "./normalise";
import { type Question, asksForOptions, readQuestion } from "./question";
import { asksToShare } from "./sharing";
import { readReply } from "./yes-no";

export type Intent =
  | "order"
  | "browse"
  /** "I am not allergic to peanut" after Genie noted that. Set in context.ts, which knows the notes. */
  | "drop_rules"
  | "show_cart"
  /** "Share my cart", "group order": the link for friends. */
  | "share_cart"
  | "track_order"
  | "usual"
  | "ask_dish"
  | "ask_other"
  | "ask_cancelling"
  | "cancel_order"
  | "keep_order"
  | "change_address"
  | CartEdit["intent"];

export type Parsed = {
  /** The message in the normal form the reader works on. */
  said: string;
  reply: "yes" | "no" | null;
  intent: Intent;
  question: Question | null;
  stated: Stated;
  denied: FoodRules["denied"];
  allergyDoubt: AllergyDoubt;
  /** "I gave up meat" or "egg please"? The ingredient, when the message does not make that clear. */
  unclearFood: string | null;
  /** "Anything", "you decide": Genie may pick. */
  handsOver: boolean;
  request: FoodRequest;
  /** Dishes naming the cart lines to change. Empty means "it". */
  targets: string[];
  change: CartEdit["change"];
  /** "Actually", "instead": a dish named now replaces the last one. */
  changeOfMind: boolean;
  /** "Jain food" is a request, "I am Jain" is not. */
  wantsMeal: boolean;
  /** "Only the dosa": what else is in the cart should go. */
  onlyThis: boolean;
  /** "The same again", "wahi": what was ordered before, or what is in the cart. */
  same: boolean;
  beyond: Beyond[];
  /** "Hi", "thanks": nothing to act on. */
  smallTalk: boolean;
  /** The message has letters the parser cannot read. */
  unread: boolean;
};

const SIMPLE_INTENTS: Array<[RegExp, Intent]> = [
  [/\b(?:change|update|edit|wrong|new|different|another)\b.*\baddress\b|\baddress\b.*\b(?:change|update|badal[a-z]*)\b|^(?:please )?deliver (?:it |this )?(?:to|at)\b/, "change_address"],
  [/\b(?:clear|empty|reset)\b.*\bcart\b|\bstart (?:over|again|fresh)\b|\bcart khali\b/, "clear_cart"],
  [/\btrack\b|\bstatus\b|\bwhere is\b|\b(?:kahan|kidhar)\b|\bkab (?:tak )?(?:aayega|ayega)\b|\b(?:abhi tak|still) (?:nahi|not)\b|\bnahi (?:aaya|aya|pahuncha|mila)\b|\bstill waiting\b/, "track_order"],
  [/\bcheck ?out\b|\bplace (?:it|(?:the |my )?order)\b|\border it\b|\b(?:show|view|see|review|check)\b.*\b(?:cart|order|bill)\b|\bcart (?:dikhao|mein)\b|\bkeep it\b/, "show_cart"],
];
const USUAL = /\b(?:my|the) (?:usual|regular)\b|\busual (?:order|wala)\b|\bsame (?:order|as (?:last time|before|always))\b|\b(?:had|ordered|got) (?:last time|before)\b|\breorder\b|\brepeat\b.*\border\b|\bhamesha wala\b/;
const CHANGE_OF_MIND = /\b(?:actually|instead|rather|i mean|i meant|sorry|change that|changed my mind|something else|some other)\b|\bbetter (?:rahega|hai|hoga|lagega)\b|\b(?:would|will) be better\b/;
/** "No, idli" and "nahi, I want idli" correct the last dish. "No peanuts" does not. */
const CORRECTS = /^(?:(?:arre|are|oh|ok|okay|haan|yaar|bhai|sorry) )*(?:no|nahi|nope)(?: (?:no|nahi|nope))* (?:[,.]|i want|i said|i need|give|get|mujhe)(?= )/;
const ONLY_THIS = /^(?:(?:no|nahi|ok|okay|actually|please|i want|make it|[,.]) )*(?:only|just) (?:the |my )?(?!\d)/;
const SAME = /\b(?:wahi|phir se|once more|(?:the )?same(?: (?:thing|one|order|again))?|(?:order|get|send|give|want) (?:it|that|this) again)\b(?! (?:place|restaurant))/;
const MEAL = /\b(?:food|meal|breakfast|lunch|dinner|snacks?|khana)\b/;
const HANDS_OVER =
  /\b(?:anything|something|whatever|surprise|any|you (?:decide|choose|pick|tell|suggest)|(?:your|top|best) (?:pick|choice|call|one)|up to you|kuch (?:bhi|achh?a)|koi bhi|(?:tum|aap|tu) (?:batao|bata|decide|hi)|not sure|no idea|idk|do not know|do not mind|pata nahi|hungry|bhook|bhookh?|suggest|recommend)\b/;
const SMALL_TALK = /^(?:(?:hi+|hello|hey|namaste|thanks|thank you|ok|okay|cool|great|nice|bye|genie|there|how are you(?: doing)?(?: today)?|good (?:morning|afternoon|evening|night))[ ,.?]*)+$/;

export function understand(message: string): Parsed {
  const text = normalise(message);
  const sentences = splitSentences(text).map((sentence) => ({ sentence, question: readQuestion(sentence) }));
  const question = sentences.find((s) => s.question)?.question ?? null;
  const toldSentences = sentences.filter((s) => !s.question).map((s) => s.sentence);
  const asked = sentences.filter((s) => s.question).map((s) => s.sentence).join(" . ");
  const told = toldSentences.join(" . ").replaceAll("?", " ");

  const limits = readLimits(told);
  const edit = readCartEdit(limits.rest);
  const rules = readFoodRules(edit?.rest ?? splitClauses(limits.rest), splitClauses(asked));
  const request = readRequest(rules.rest, { ...rules, minRating: limits.minRating });
  const intent = chooseIntent({ text, told, toldSentences, question, edit, request });
  // "Send the link to my friends" is not about where to deliver.
  const beyond = readBeyond(told, limits.clockTime).filter((wish) => wish !== "elsewhere" || intent.intent !== "share_cart");

  return {
    said: text,
    reply: hasUnreadLetters(clean(message)) ? null : readReply(message),
    ...intent,
    question,
    stated: {
      diet: rules.diet,
      allergens: rules.allergens,
      maxTotal: limits.maxTotal !== null && limits.perPerson ? limits.maxTotal * portions(request) : limits.maxTotal,
      maxEta: limits.maxEta,
    },
    denied: rules.denied,
    allergyDoubt: rules.allergyDoubt,
    unclearFood: edit ? null : unclearFood(rules.rest, request),
    handsOver: HANDS_OVER.test(clean(message)) || MEAL.test(told),
    request,
    changeOfMind: CHANGE_OF_MIND.test(told) || CORRECTS.test(told),
    wantsMeal: MEAL.test(told),
    onlyThis: ONLY_THIS.test(told),
    same: SAME.test(told),
    beyond,
    smallTalk: SMALL_TALK.test(clean(message)),
    unread: hasUnreadLetters(clean(message)),
  };
}

function portions({ quantity, items }: FoodRequest): number {
  return quantity ?? Math.max(1, items.reduce((sum, item) => sum + (item.quantity ?? 1), 0));
}

type Read = {
  /** The whole message, questions included. */
  text: string;
  told: string;
  toldSentences: string[];
  question: Question | null;
  edit: CartEdit | null;
  request: FoodRequest;
};

function chooseIntent({ text, told, toldSentences, question, edit, request }: Read): Pick<Parsed, "intent" | "targets" | "change"> {
  const only = (intent: Intent) => ({ intent, targets: [], change: null });
  const cancelling = readCancelling(told, question);
  if (cancelling) return only(cancelling);
  if (asksToShare(text, namesFood(request))) return only("share_cart");
  const simple = SIMPLE_INTENTS.find(([pattern]) => pattern.test(told))?.[1];
  if (simple) return only(simple);
  // "The regular masala dosa" names a dish, so it is not "my usual".
  if (USUAL.test(told) && request.items.length === 0) return only("usual");
  if (edit) return edit;
  // "Make it less spicy" has no new dish: it asks for a milder version of what is in the cart.
  if (request.compare && request.items.length === 0) return only("swap");
  if (question && !namesFood(request)) return only(intentOf(question));
  return only(toldSentences.some(asksForOptions) ? "browse" : "order");
}

function intentOf({ topic }: Question): Intent {
  if (topic === "bill") return "show_cart";
  if (topic === "order") return "track_order";
  if (topic === "cancelling") return "ask_cancelling";
  return topic === "unknown" ? "ask_other" : "ask_dish";
}

/** "Cancel it please" and "I want to cancel" name no dish, so they mean the order. */
const ONLY_CANCEL =
  /^(?:(?:please|ok|yes|no|actually|go ahead|and|i|we|want to|need to|would like to|just) )*cancel(?: (?:it|that|this|please|now|abhi|right|immediately|kar|kar do|karo|karna hai|yaar|bhai|ji))*$/;
const UNSURE = /\b(?:if|later|when|might|maybe|should|would(?! like)|after|agar|thinking|could)\b/;

/**
 * Cancelling cannot be undone, so only a plain instruction counts. "Don't cancel" keeps the order,
 * and anything with an "if", "later" or "how" in it is treated as a question.
 */
function readCancelling(told: string, question: Question | null): Intent | null {
  if (question?.topic === "cancelling" || /\bcancel kaise\b|\bdo not (?:want|need) (?:the|my|this|that) order\b/.test(told)) return "ask_cancelling";
  const sentence = told.split(/ [.,] /).find((part) => /\bcancel\b/.test(part));
  if (!sentence) return null;
  if (/\b(?:not|mat|nahi|never|no need|nobody|no 1|no one|hope)\b/.test(sentence)) return "keep_order";
  if (!/\border\b/.test(sentence) && !ONLY_CANCEL.test(sentence)) return null;
  return UNSURE.test(sentence) ? "ask_cancelling" : "cancel_order";
}

