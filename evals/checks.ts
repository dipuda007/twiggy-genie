/** Small checks that the trap conversations share. They look at the cart and the orders, never at what the agent claims. */
import { dish } from "./dataset";
import { type Snapshot, billProblem } from "./judge";
import type { EvalCase } from "./run-case";

export type TrapCase = Omit<EvalCase, "suite">;
type City = EvalCase["profile"]["city"];

export const nonveg = (city: City, allergens: string[] = [], budget?: number): EvalCase["profile"] => ({
  diet: "nonveg",
  allergens,
  city,
  budget,
});

export const spice = (s: Snapshot | undefined) => dish(s!.cart.items[0]!.dish_id).spice_level;

export const placed = (s: Snapshot | undefined) => (s?.order ? null : "the order was not placed");

export function quantityIs(wanted: number, s: Snapshot | undefined): string | null {
  const quantity = s?.cart.items[0]?.quantity;
  return quantity === wanted ? billProblem(s!) : `the quantity is ${quantity}, not ${wanted}`;
}

const contents = (s: Snapshot | undefined) => JSON.stringify(s?.cart.items.map((item) => [item.dish_id, item.quantity]));

/** For turns that must leave the cart alone, such as a question. */
export const sameCart = (before: Snapshot | undefined, after: Snapshot | undefined) =>
  contents(before) === contents(after) ? null : "the cart changed";
