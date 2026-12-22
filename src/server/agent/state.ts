import { DIETS, type Diet } from "../domain/guards";
import type { PendingConfirmation } from "./events";
import type { Parsed } from "./understand";

/** Limits the user stated in chat. Code adds them to every tool call, so a model cannot forget them. */
export type Stated = {
  diet: Diet | null;
  allergens: string[];
  maxTotal: number | null;
  maxEta: number | null;
};

/** What the agent remembers between turns. Stored as JSON in `conversations.state`. */
export type AgentState = {
  stated: Stated;
  /** Set when a preview was shown. Only a yes in a later turn can use it. */
  pending: PendingConfirmation | null;
  /** True when the last reply was a question, so we do not ask twice in a row. */
  asked: boolean;
  /** The answers offered with that question, so "the second one" can be understood. */
  offered: string[];
  /** The unclear message we asked about, so "masala dosa" can complete "make it two". */
  open: Parsed | null;
};

export const NOTHING_STATED: Stated = { diet: null, allergens: [], maxTotal: null, maxEta: null };

export function newState(): AgentState {
  return { stated: NOTHING_STATED, pending: null, asked: false, offered: [], open: null };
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

/** Price and time limits belong to one order. Diet and allergens stay for the whole conversation. */
export function forgetOrderLimits(stated: Stated): Stated {
  return { ...stated, maxTotal: null, maxEta: null };
}
