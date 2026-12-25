import { DIETS, type Diet } from "../domain/guards";
import type { PendingConfirmation } from "./events";
import type { FoodRequest } from "./reader/food-request";
import type { Option } from "./reader/pick-offered";
import type { AllergyDoubt } from "./reader/food-rules";
import type { Parsed } from "./reader/understand";

/** Limits the user stated in chat. Code adds them to every tool call, so a model cannot forget them. */
export type Stated = {
  diet: Diet | null;
  allergens: string[];
  maxTotal: number | null;
  maxEta: number | null;
};

/** What a plain yes would do, apart from placing the order of a bill. */
export type OpenQuestion =
  | { kind: "cancel_order"; order_id: string }
  /** The user says a rule from this chat was a misunderstanding. */
  | { kind: "drop_rules"; diet: boolean; allergens: string[] }
  /** Genie offered a dish: the closest one, or one above the stated limits. */
  | { kind: "add_dish"; dish_id: string; restaurant_id: string; quantity: number };

/** What the agent remembers between turns. Stored as JSON in `conversations.state`. */
export type AgentState = {
  version: typeof STATE_VERSION;
  stated: Stated;
  /** Set until the user says which allergy it is. Nothing is ordered before that. */
  allergyDoubt: AllergyDoubt;
  /** Dishes and ingredients the user does not want, kept until the user asks for one of them. */
  disliked: string[];
  /** Set when a bill was shown. Only a yes in a later turn can use it. */
  pending: PendingConfirmation | null;
  /** Set when Genie asked a question that a plain yes answers. */
  question: OpenQuestion | null;
  /** True when the last reply was a question, so we do not ask twice in a row. */
  asked: boolean;
  /** What was offered with it, so "the second one" can be understood. */
  options: Option[];
  /** The message it was about, so "masala dosa" can complete "make it two". */
  open: Parsed | null;
};

/** Raised when the shape above changes, so that rows saved by older code are not misread. */
export const STATE_VERSION = 4;

export const NOTHING_STATED: Stated = { diet: null, allergens: [], maxTotal: null, maxEta: null };

export function newState(): AgentState {
  return {
    version: STATE_VERSION,
    stated: NOTHING_STATED,
    allergyDoubt: null,
    disliked: [],
    pending: null,
    question: null,
    asked: false,
    options: [],
    open: null,
  };
}

function lower(a: number | null, b: number | null): number | null {
  if (a === null) return b;
  return b === null ? a : Math.min(a, b);
}

/** Adds newly stated limits. The stricter value always wins, so nothing said later can relax a rule. */
export function tighten(old: Stated, next: Stated): Stated {
  return {
    diet: DIETS.find((d) => d === old.diet || d === next.diet) ?? null,
    allergens: [...new Set([...old.allergens, ...next.allergens])].sort(),
    maxTotal: lower(old.maxTotal, next.maxTotal),
    maxEta: lower(old.maxEta, next.maxEta),
  };
}

/** A dish the user asks for again is no longer disliked. */
export function dislikedAfter(disliked: string[], { items, cuisine, avoid }: FoodRequest): string[] {
  const wanted = [...items.flatMap((item) => item.words), ...(cuisine ?? "").toLowerCase().split(" ")];
  const stillDisliked = disliked.filter((phrase) => !phrase.split(" ").every((word) => wanted.includes(word)));
  return [...new Set([...stillDisliked, ...avoid])];
}

/** Price and time limits belong to one order. Diet and allergens stay for the whole conversation. */
export function forgetOrderLimits(stated: Stated): Stated {
  return { ...stated, maxTotal: null, maxEta: null };
}
