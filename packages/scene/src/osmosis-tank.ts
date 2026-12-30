/**
 * Water and what is dissolved in it on two sides of a membrane, one
 * molecule at a time (osmosis.ts draws them). Each flies straight until
 * it meets a wall, or is knocked onto a new way by others too small to
 * draw. One that meets the membrane where there is a pore goes through,
 * if it is water or the pores are wide enough for it, and any other
 * bounces back. Nothing pulls on anything.
 *
 * Both sides hold their liquid at one density, so a side that gains a
 * molecule grows: the level is the count. Where one side's level stands
 * higher its pressure is greater, and going in against it succeeds with
 * a chance of exp(-`lift` times the difference). So as many cross each
 * way once that pressure is -ln(the share of its molecules that are
 * water), the law of osmotic pressure in an ideal solution, and van 't
 * Hoff's where it is weak: by how many are dissolved, and not by what.
 *
 * What the model leaves out is in real pores: the membrane holds the
 * dissolved ones back, and that push shows as a drop in pressure at the
 * pore's mouth, which drives the water through it as a stream (Manning
 * and Kay 2023). It comes to rest at the same pressure.
 *
 * The start is drawn from a seed, and every step is sums, products,
 * square roots and one exp of the project's own, so it goes the same way
 * each time, on every computer.
 */

import * as libm from "./libm.ts";
import { seeded } from "./plant-geom.ts";

export interface TankSetup {
  /** How many of each to the left of the membrane and to its right. */
  readonly water: readonly [number, number];
  readonly solute: readonly [number, number];
  /** Whether the pores let the dissolved ones through too. */
  readonly wide?: boolean;
  /** How each side is shaped: `deep` from the membrane by a level that moves, or a tube `across` whose length does. */
  readonly shape: "tank" | "tube";
  /** The side that stays: a tank's from the membrane to its wall, a tube's from edge to edge. */
  readonly span: number;
  /** Molecules to a unit of area. */
  readonly density: number;
  /** Where the pores are along the membrane, and half how wide each is. */
  readonly pores: readonly number[];
  readonly pore: number;
  /** The pressure of a unit of height, in the units where a molecule's share of it is 1. */
  readonly lift: number;
  /** Pressure put on the right side besides, in the same units. */
  readonly press?: number;
  readonly seed: number;
}

/** How many steps a run takes, and how far a molecule flies in one, on the whole. */
export const TICKS = 900;
const FLY = 0.042;
/** How often in a step one is knocked onto a new way. */
const TURNS = 0.05;
/** How many steps the molecules mix for before the pores open. */
const MIXED = 150;
export interface Run {
  readonly setup: TankSetup;
  readonly many: number;
  /** The first so many are water, the rest dissolved. */
  readonly waters: number;
  /** By step and molecule: how far from the membrane, less than 0 on the left, and along it. */
  readonly across: Float32Array;
  readonly along: Float32Array;
  /** By step: how many are on the left, and how many have crossed so far to the right and to the left, of water. */
  readonly left: Int32Array;
  readonly toRight: Int32Array;
  readonly toLeft: Int32Array;
}

/** How far a side reaches with so many in it. */
export const reachOf = (s: TankSetup, n: number): number =>
  n / (s.density * s.span);

const made = new Map<TankSetup, Run>();

/** A run from its start to its last step, made the first time it is asked for. */
export function runOf(s: TankSetup, ticks = TICKS): Run {
  const had = made.get(s);
  if (had !== undefined && had.left.length > ticks) {
    return had;
  }
  const next = seeded(s.seed);
  const waters = s.water[0] + s.water[1];
  const many = waters + s.solute[0] + s.solute[1];
  /** Away from the membrane, along it, and how fast each way. */
  const [away, by, va, vb] = Array.from(
    { length: 4 },
    () => new Float64Array(many),
  ) as [Float64Array, Float64Array, Float64Array, Float64Array];
  const right = new Uint8Array(many);
  for (let i = 0; i < many; i++) {
    right[i] =
      i < waters ? Number(i >= s.water[0]) : Number(i - waters >= s.solute[0]);
  }
  const count: [number, number] = [
    s.water[0] + s.solute[0],
    s.water[1] + s.solute[1],
  ];
  const tank = s.shape === "tank";
  const reach = (side: number): number => reachOf(s, count[side]!);
  const deep = (side: number): number => (tank ? s.span : reach(side));
  const long = (side: number): number => (tank ? reach(side) : s.span);
  // Each side's places are cells of even size, shuffled, one to each.
  for (const side of [0, 1]) {
    const [w, h] = [deep(side), long(side)];
    const n = count[side]!;
    const cols = Math.max(1, Math.round(Math.sqrt((n * w) / h)));
    const rows = Math.ceil(n / cols);
    const cells = Array.from({ length: n }, (_, k) => k);
    for (let k = n - 1; k > 0; k--) {
      const j = Math.floor(next() * (k + 1));
      [cells[k], cells[j]] = [cells[j]!, cells[k]!];
    }
    let k = 0;
    for (let i = 0; i < many; i++) {
      if (right[i] !== side) {
        continue;
      }
      const cell = cells[k++]!;
      const [cx, cy] = [cell % cols, Math.floor(cell / cols)];
      away[i] = ((cx + 0.5 + 0.3 * (next() - 0.5)) * w) / cols;
      by[i] = ((cy + 0.5 + 0.3 * (next() - 0.5)) * h) / rows;
    }
  }
  // A direction with no sine: a point in a disc, set to one speed.
  const headed = (): [number, number] => {
    let [x, y, d] = [0, 0, 0];
    while (d < 0.01 || d > 1) {
      x = 2 * next() - 1;
      y = 2 * next() - 1;
      d = x * x + y * y;
    }
    return [(FLY * x) / Math.sqrt(d), (FLY * y) / Math.sqrt(d)];
  };
  for (let i = 0; i < many; i++) {
    [va[i], vb[i]] = headed();
  }
  const across = new Float32Array((ticks + 1) * many);
  const along = new Float32Array((ticks + 1) * many);
  const left = new Int32Array(ticks + 1);
  const toRight = new Int32Array(ticks + 1);
  const toLeft = new Int32Array(ticks + 1);
  let [r, l] = [0, 0];
  const keep = (t: number): void => {
    for (let i = 0; i < many; i++) {
      across[t * many + i] = right[i] === 1 ? away[i]! : -away[i]!;
      along[t * many + i] = by[i]!;
    }
    left[t] = count[0];
    toRight[t] = r;
    toLeft[t] = l;
  };
  // Mixed first, with the pores shut, so a run doesn't start in rows.
  for (let t = 1 - MIXED; t <= ticks; t++) {
    for (let i = 0; i < many; i++) {
      away[i]! += va[i]!;
      by[i]! += vb[i]!;
      const from = right[i]!;
      const to = 1 - from;
      if (away[i]! < 0) {
        const may =
          t > 0 &&
          (i < waters || s.wide === true) &&
          by[i]! < long(to) &&
          s.pores.some((p) => Math.abs(by[i]! - p) < s.pore);
        const up =
          s.lift * (reach(to) - reach(from)) +
          (to === 1 ? 1 : -1) * (s.press ?? 0);
        if (may && (up <= 0 || next() < libm.exp(-up))) {
          const [was, is] = [reach(from), reach(to)];
          right[i] = to;
          count[from]!--;
          count[to]!++;
          va[i] = -va[i]!;
          if (i < waters) {
            if (to === 1) {
              r++;
            } else {
              l++;
            }
          }
          // Each side's liquid moves up or down with its level.
          const [out, into] = [reach(from) / was, reach(to) / is];
          const moved = tank ? by : away;
          for (let k = 0; k < many; k++) {
            moved[k]! *= right[k] === to ? into : out;
          }
          away[i] = Math.abs(away[i]!);
        } else {
          va[i] = Math.abs(va[i]!);
          away[i] = Math.abs(away[i]!);
        }
      }
      const side = right[i]!;
      if (away[i]! > deep(side)) {
        away[i] = Math.max(0, 2 * deep(side) - away[i]!);
        va[i] = -Math.abs(va[i]!);
      }
      if (by[i]! < 0) {
        by[i] = -by[i]!;
        vb[i] = Math.abs(vb[i]!);
      } else if (by[i]! > long(side)) {
        by[i] = 2 * long(side) - by[i]!;
        vb[i] = -Math.abs(vb[i]!);
      }
    }
    // Now and then one is knocked onto a new way by others too small to draw.
    for (let i = 0; i < many; i++) {
      if (next() < TURNS) {
        [va[i], vb[i]] = headed();
      }
    }
    if (t >= 0) {
      keep(t);
    }
  }
  const run = {
    setup: s,
    many,
    waters,
    across,
    along,
    left,
    toRight,
    toLeft,
  };
  made.set(s, run);
  return run;
}

/** Where the levels come to rest: how many of the water are on the left when as many cross each way. */
export function restOf(s: TankSetup): number {
  const water = s.water[0] + s.water[1];
  /** How much more easily it goes to the left than to the right, with `w` of the water there. */
  const pull = (w: number): number => {
    const l = w + s.solute[0];
    const r = water - w + s.solute[1];
    const up = s.lift * (reachOf(s, r) - reachOf(s, l)) + (s.press ?? 0);
    return libm.log(w / l) - libm.log((water - w) / r) - up;
  };
  let [lo, hi] = [1e-6, water - 1e-6];
  for (let i = 0; i < 60; i++) {
    const at = (lo + hi) / 2;
    if (pull(at) > 0) {
      hi = at;
    } else {
      lo = at;
    }
  }
  return (lo + hi) / 2;
}

export interface Now {
  /** Each molecule: how far from the middle of the membrane, less than 0 on the left, and along it. */
  readonly at: readonly (readonly [number, number])[];
  /** Water and dissolved, on the left and on the right. */
  readonly water: readonly [number, number];
  readonly solute: readonly [number, number];
  /** How many each side holds, one that is crossing counted by how far it is through: the level. */
  readonly held: readonly [number, number];
  /** Water that has crossed since the start, each way. */
  readonly toRight: number;
  readonly toLeft: number;
}
/**
 * The run at `time`, 0 to 100, counted from where each molecule is. `off`
 * is how far a molecule's middle stands from the membrane's when it
 * touches it, on either side. `alone` gives the place of one, and no
 * counts.
 */
export function nowOf(run: Run, time: number, off = 0, alone?: number): Now {
  const f = (Math.min(100, Math.max(0, time)) / 100) * TICKS;
  const t = Math.min(TICKS - 1, Math.floor(f));
  const u = f - t;
  const { many, waters, across, along } = run;
  const out = (x: number): number => (x < 0 ? x - off : x + off);
  const placed = (i: number): readonly [number, number] => {
    const [a, b] = [t * many + i, (t + 1) * many + i];
    const [x0, x1] = [out(across[a]!), out(across[b]!)];
    return [x0 + (x1 - x0) * u, along[a]! + (along[b]! - along[a]!) * u];
  };
  const at =
    alone === undefined
      ? Array.from({ length: many }, (_, i) => placed(i))
      : [placed(alone)];
  let [toRight, toLeft] = [run.toRight[t]!, run.toLeft[t]!];
  const water: [number, number] = [0, 0];
  const solute: [number, number] = [0, 0];
  if (alone === undefined) {
    at.forEach(([x], i) => {
      const side = x < 0 ? 0 : 1;
      (i < waters ? water : solute)[side]++;
      if (i < waters && Number(across[t * many + i]! >= 0) !== side) {
        if (side === 1) {
          toRight++;
        } else {
          toLeft++;
        }
      }
    });
  }
  const left = run.left[t]! + (run.left[t + 1]! - run.left[t]!) * u;
  return { at, water, solute, held: [left, many - left], toRight, toLeft };
}
