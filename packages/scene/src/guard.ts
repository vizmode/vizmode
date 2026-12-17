/**
 * Stopping runaway loops in components.
 *
 * Component code is compiled with a call to `__loop` at the top of every
 * loop body and every function (core's instrument.ts), so recursion and
 * callbacks count as loops do. Each call spends one unit of a budget that is refilled
 * before every render; a render that spends it all throws, and the
 * failure is reported like any other, naming the node. Counting rather
 * than timing gives the same verdict on every host, including Workers,
 * whose clocks stand still during computation.
 */

/** Loop iterations and calls one render may run: far more than any picture needs. */
export const LOOP_BUDGET = 5_000_000;

let left = LOOP_BUDGET;

export class LoopLimitError extends Error {
  constructor() {
    super(
      `ran more than ${LOOP_BUDGET.toLocaleString("en")} loop iterations and calls in one render: a loop or a recursion that never ends, or far too much work for one frame`,
    );
    this.name = "LoopLimitError";
  }
}

/** Called at the top of every loop body in compiled component code. */
export function loopTick(): void {
  left -= 1;
  if (left < 0) {
    throw new LoopLimitError();
  }
}

/** Refills the budget; the evaluator calls it before each component call. */
export function refillLoopBudget(): void {
  left = LOOP_BUDGET;
}

/**
 * Runs `f`, a component call made while another may be under way, as
 * a message asks a node why it does not draw a part, on a budget of its
 * own, and gives the one under way back what it had left.
 */
export function withLoopBudget<T>(f: () => T): T {
  const was = left;
  left = LOOP_BUDGET;
  try {
    return f();
  } finally {
    left = was;
  }
}

/**
 * Loop iterations and calls run since the budget was last refilled: a
 * count of the work compiled component code did, the same on every host.
 */
export function loopsSpent(): number {
  return LOOP_BUDGET - left;
}
