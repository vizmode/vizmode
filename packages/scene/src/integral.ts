/**
 * Params that integrate a rate: `{"pos": {"integrate": "speed"}}` is
 * the integral of speed over playback, so when speed changes, or eases
 * from one value to another, pos keeps its place and only how fast it
 * moves changes. Electrons round a loop speed up as a switch closes,
 * rather than jumping to where a faster clock would have put them.
 *
 * Everything here is a pure function of the timeline's time, never a
 * sum of frame steps, so the viewer, a check, a frame, a poster and a
 * video draw the same value at the same moment, and seeking agrees
 * with playing through. The integral is taken piece by piece, cut
 * wherever what the rate reads changes course: where an animate starts
 * and ends, between the stages of one, and at each turn of one going
 * there and back. Within a piece the rate is a polynomial in time
 * wherever it is a polynomial in what it reads, since every ease is one
 * of degree 5 or less, and five-point Gauss–Legendre is exact to degree
 * 9. A rate that reads a clock or a draining param moves everywhere, so
 * it is cut on a fixed grid of the timeline's time as well.
 */

import type { Expr, Value } from "./expr.ts";
import { ExprError, dependencies, evaluate, parse } from "./expr.ts";
import type { ParamDef } from "./scene.ts";
import { integrandOf, isClock, isDerived, relaxOf } from "./scene.ts";
import { suggest } from "./suggest.ts";

/** Why a rate cannot be integrated, written for the author. */
export class IntegralError extends Error {}

/** A param's rate, compiled against the params of its chapter. */
export interface Integrand {
  /**
   * The params the rate reads that are set rather than derived,
   * directly or through the derived params it reads.
   */
  readonly reads: readonly string[];
  /**
   * Whether the rate moves by itself, with no animate moving it: it
   * reads a clock or a param that drains.
   */
  readonly continuous: boolean;
  /**
   * The rate, in units a second, given the values of `reads`. Anything
   * that is not a finite number counts as 0, true as 1.
   */
  rate(value: (name: string) => Value | undefined): number;
  /** The rate as `rate` gives it, throwing where it is not a number. */
  strict(value: (name: string) => Value | undefined): number;
}

/**
 * Compiles the rate param `name` integrates, against `defs`, the params
 * of its chapter. Throws an IntegralError naming what is wrong: an
 * unknown param, a node read, another integral read, or a rate that
 * reads the param itself.
 */
export function compileIntegrand(
  name: string,
  defs: Readonly<Record<string, ParamDef>>,
): Integrand {
  const src = integrandOf(defs[name]);
  if (src === undefined) {
    throw new IntegralError(`param "${name}" integrates nothing`);
  }
  const known = Object.keys(defs);
  const reads = new Set<string>();
  // The derived params the rate reads, each after those it reads.
  const derived: { name: string; expr: Expr }[] = [];
  const visiting = new Set<string>();
  const done = new Set<string>();
  const compile = (source: string, via: string | null): Expr => {
    let e: Expr;
    try {
      e = parse(source);
    } catch (err) {
      throw new IntegralError(
        via === null
          ? `the rate ${JSON.stringify(source)}${err instanceof ExprError && err.column !== undefined ? ` at column ${err.column}` : ""}: ${err instanceof Error ? err.message : String(err)}`
          : `reads "${via}", which could not be derived`,
      );
    }
    const deps = dependencies(e);
    const node = [...deps.nodes][0];
    if (node !== undefined) {
      throw new IntegralError(
        `${via === null ? "the rate" : `"${via}", which the rate reads,`} reads @${node}, but a rate reads only params, which are known at every moment before anything is drawn`,
      );
    }
    for (const p of deps.params) {
      const def = defs[p];
      if (def === undefined) {
        throw new IntegralError(
          `${via === null ? "the rate" : `"${via}", which the rate reads,`} reads unknown param "${p}"${suggest(p, known)}`,
        );
      }
      if (p === name) {
        throw new IntegralError(
          `the rate reads "${name}" itself; a rate is what the param counts, so it reads other params, such as "speed"`,
        );
      }
      if (integrandOf(def) !== undefined) {
        throw new IntegralError(
          `the rate reads "${p}", which integrates a rate as well; an integral's rate reads ordinary, derived and clock params, so give both the same rate's params instead`,
        );
      }
      if (isDerived(def)) {
        if (done.has(p)) {
          continue;
        }
        if (visiting.has(p)) {
          throw new IntegralError(`reads "${p}", which could not be derived`);
        }
        visiting.add(p);
        const expr = compile(def.$, p);
        visiting.delete(p);
        done.add(p);
        derived.push({ name: p, expr });
      } else {
        reads.add(p);
      }
    }
    return e;
  };
  const main = compile(src, null);
  const continuous = [...reads].some(
    (p) => isClock(defs[p]) || relaxOf(defs[p]) !== undefined,
  );
  const strict = (value: (name: string) => Value | undefined): number => {
    const env = new Map<string, Value>();
    const param = (p: string): Value | undefined =>
      env.has(p) ? env.get(p) : value(p);
    const ref = (): Value => {
      throw new ExprError("a rate cannot read nodes");
    };
    for (const d of derived) {
      env.set(d.name, evaluate(d.expr, { param, ref }));
    }
    const r = evaluate(main, { param, ref });
    if (typeof r === "boolean") {
      return r ? 1 : 0;
    }
    if (typeof r !== "number" || !Number.isFinite(r)) {
      throw new IntegralError(
        `the rate ${JSON.stringify(src)} gives ${typeof r === "number" ? String(r) : JSON.stringify(r)}, not a number of units a second`,
      );
    }
    return r;
  };
  return {
    reads: [...reads],
    continuous,
    strict,
    rate: (value) => {
      try {
        return strict(value);
      } catch {
        return 0;
      }
    },
  };
}

/** Five-point Gauss–Legendre nodes and weights on [-1, 1]. */
const NODES = [
  0, -0.5384693101056831, 0.5384693101056831, -0.906179845938664,
  0.906179845938664,
];
const WEIGHTS = [
  0.5688888888888889, 0.47862867049936647, 0.47862867049936647,
  0.23692688505618908, 0.23692688505618908,
];

/** The integral of `f` from `a` to `b`, exact for a polynomial of degree 9. */
export function gauss(f: (x: number) => number, a: number, b: number): number {
  if (b === a) {
    return 0;
  }
  const half = (b - a) / 2;
  const mid = (a + b) / 2;
  let sum = 0;
  for (let k = 0; k < NODES.length; k++) {
    sum += WEIGHTS[k]! * f(mid + half * NODES[k]!);
  }
  return sum * half;
}

/**
 * How finely a rate that moves continuously is cut, in seconds: fine
 * enough that a smooth rate's pieces are near polynomials, and fixed in
 * the timeline's time, so every viewer cuts the same pieces.
 */
export const GRID = 0.25;

/**
 * The integral of a rate from a fixed origin, taken piece by piece and
 * remembered piece by piece, so a frame later in the same chapter adds
 * only the pieces since the last one asked for.
 */
export class Running {
  readonly #f: (x: number) => number;
  readonly #next: (x: number) => number;
  /** Cut points from the origin on, and the integral up to each. */
  readonly #xs: number[];
  readonly #sums: number[] = [0];

  /**
   * `next(x)` is the first cut after `x`, Infinity where none comes:
   * the rate is a polynomial in time between two cuts.
   */
  constructor(
    f: (x: number) => number,
    origin: number,
    next: (x: number) => number,
  ) {
    this.#f = f;
    this.#xs = [origin];
    this.#next = next;
  }

  /** The integral from the origin to `t`. */
  at(t: number): number {
    const xs = this.#xs;
    const origin = xs[0]!;
    if (t <= origin) {
      // Back before the origin, as a seek back past a user's change
      // reaches: the same pieces, walked the other way.
      let sum = 0;
      let x = t;
      while (x < origin) {
        const y = Math.min(origin, this.#next(x));
        sum += gauss(this.#f, x, y);
        x = y;
      }
      return -sum;
    }
    while (xs.at(-1)! < t) {
      const last = xs.at(-1)!;
      const next = this.#next(last);
      if (!(next < t)) {
        break;
      }
      xs.push(next);
      this.#sums.push(this.#sums.at(-1)! + gauss(this.#f, last, next));
    }
    // The last cut at or before t.
    let lo = 0;
    let hi = xs.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (xs[mid]! <= t) {
        lo = mid;
      } else {
        hi = mid - 1;
      }
    }
    return this.#sums[lo]! + gauss(this.#f, xs[lo]!, t);
  }
}

/**
 * The first cut after `x`: the first of `breaks` (sorted) after it, or
 * the next point of the grid where the rate moves by itself there,
 * everywhere when `continuous`, otherwise within `live` spans.
 */
export function nextCut(
  x: number,
  breaks: readonly number[],
  live: readonly (readonly [number, number])[],
  continuous: boolean,
): number {
  let lo = 0;
  let hi = breaks.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (breaks[mid]! > x) {
      hi = mid;
    } else {
      lo = mid + 1;
    }
  }
  let next = breaks[lo] ?? Infinity;
  if (continuous || live.some(([a, b]) => x >= a && x < b)) {
    let g = (Math.floor(x / GRID) + 1) * GRID;
    if (g <= x) {
      g += GRID;
    }
    next = Math.min(next, g);
  }
  return next;
}
