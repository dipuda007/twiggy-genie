/**
 * Answers can arrive in another order than they were asked for. Each request takes a number when it
 * starts, and its answer only counts when nothing newer was shown in the meantime.
 */
export function newestWins() {
  let started = 0;
  let shown = 0;
  return {
    next: () => ++started,
    accepts(turn: number): boolean {
      if (turn <= shown) return false;
      shown = turn;
      return true;
    },
  };
}
