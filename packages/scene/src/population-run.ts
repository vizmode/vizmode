/**
 * Cells dividing in a dish, one by one, and a crowd of people by age: the
 * runs that PopulationGrowth draws (notebooks/assets.md, "How populations
 * grow").
 *
 * A cell takes its turn about once an hour. At each it divides, or dies,
 * or does neither, by how much room and food is left: the chance to
 * divide falls as they run short and the chance to die rises, and where
 * the two are equal the number holds. All of a cell's luck comes from the
 * seed and its line of descent, so a change to one thing leaves the rest
 * of the luck as it was.
 */

import * as libm from "./libm.ts";
import type { Vec } from "./geometry.ts";

// ----- Cells in a dish ------------------------------------------------------------------------------------

export interface Setup {
  readonly seed: number;
  /** How many hours are run. */
  readonly hours: number;
  /** How many the dish would hold if it were packed; no limit unless given. */
  readonly room?: number;
  /** The room from an hour on. */
  readonly then?: { readonly at: number; readonly room: number };
  /** How many hours what is left lags behind the number there; 0 unless given. */
  readonly lag?: number;
}
/** How much more likely to die a cell is as the room runs out, against how much less likely to divide. */
export const HARM = 0.6;
/** A cell's turn is an hour long, give or take. */
export const VARIES = 0.2;
/** Where as many die as divide, for a dish that would hold `room`. */
export const holds = (room: number): number => room / (1 + HARM);

export interface Cell {
  readonly born: number;
  /** When it died; Infinity if it hadn't by the end. */
  readonly died: number;
  /** The one it came from, -1 for the first. */
  readonly from: number;
  /** Its place in the dish. */
  readonly seat: number;
}
/** What one turn came to, for how often cells divide and die. */
export interface Turn {
  readonly at: number;
  readonly came: "divided" | "died" | "neither";
  /** How many were there, and the share of room and food left. */
  readonly n: number;
  readonly left: number;
}
export interface Run {
  readonly setup: Setup;
  readonly cells: readonly Cell[];
  readonly turns: readonly Turn[];
}

/** Whole numbers mixed to one, the same each time. */
function mixed(a: number, b: number): number {
  let h = Math.imul(a ^ (a >>> 16), 0x9e3779b1) ^ Math.imul(b + 1, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
}
const luck = (line: number, turn: number, what: number): number =>
  mixed(mixed(line, turn), what) / 4294967296;

/** How many places there are: more than any run fills. */
const PLACES = 900;
/** Places in a round dish, from its middle out, evenly spread. */
export const SEATS: readonly Vec[] = Array.from({ length: PLACES }, (_, i) => {
  const r = Math.sqrt((i + 0.5) / PLACES);
  const a = i * 2.399963229728653;
  return [r * libm.cos(a), r * libm.sin(a)];
});
/** The free place nearest a cell. */
function beside(seat: number, taken: ReadonlySet<number>): number {
  const [x, y] = SEATS[seat]!;
  let best = -1;
  let least = Infinity;
  for (const [i, [a, b]] of SEATS.entries()) {
    const far = (a - x) * (a - x) + (b - y) * (b - y);
    if (far < least && !taken.has(i)) {
      [best, least] = [i, far];
    }
  }
  return best;
}

interface Living {
  readonly line: number;
  readonly id: number;
  turn: number;
  next: number;
}
export function runOnce(setup: Setup): Run {
  const { seed, hours, room = Infinity, then, lag = 0 } = setup;
  const cells: { born: number; died: number; from: number; seat: number }[] =
    [];
  const turns: Turn[] = [];
  const taken = new Set<number>();
  const living: Living[] = [];
  const length = (line: number, turn: number): number =>
    1 + VARIES * (2 * luck(line, turn, 1) - 1);
  const appear = (line: number, at: number, from: number): void => {
    const seat = from < 0 ? 0 : beside(cells[from]!.seat, taken);
    taken.add(seat);
    const id = cells.push({ born: at, died: Infinity, from, seat }) - 1;
    living.push({ line, id, turn: 0, next: at + length(line, 0) });
  };
  const roomAt = (t: number): number =>
    then !== undefined && t >= then.at ? then.room : room;
  // The share of room and food left, as the cells find it.
  let left = 1;
  let when = 0;
  appear(mixed(seed, 0), 0, -1);
  while (living.length > 0) {
    let k = 0;
    for (const [i, c] of living.entries()) {
      if (c.next < living[k]!.next) {
        k = i;
      }
    }
    const c = living[k]!;
    const at = c.next;
    if (at > hours) {
      break;
    }
    const n = living.length;
    const now = Math.max(0, 1 - n / roomAt(at));
    left = lag === 0 ? now : now + (left - now) * libm.exp(-(at - when) / lag);
    when = at;
    const u = luck(c.line, c.turn, 2);
    const came =
      u < left ? "divided" : u > 1 - HARM * (1 - left) ? "died" : "neither";
    turns.push({ at, came, n, left });
    if (came === "died") {
      cells[c.id]!.died = at;
      taken.delete(cells[c.id]!.seat);
      living.splice(k, 1);
      continue;
    }
    if (came === "divided") {
      appear(mixed(c.line, c.turn + 7), at, c.id);
    }
    c.turn += 1;
    c.next = at + length(c.line, c.turn);
  }
  return { setup, cells, turns };
}
const kept = new Map<string, Run>();
/** A run, worked out once. */
export function runOf(setup: Setup): Run {
  const key = JSON.stringify(setup);
  const run = kept.get(key) ?? runOnce(setup);
  kept.set(key, run);
  return run;
}
export const aliveAt = (c: Cell, t: number): boolean =>
  c.born <= t && t < c.died;
export const countAt = (run: Run, t: number): number =>
  run.cells.reduce((n, c) => n + Number(aliveAt(c, t)), 0);

// ----- People by age --------------------------------------------------------------------------------------

/** How many years are in an age group, and how many groups there are. */
export const SPAN = 5;
export const GROUPS = 20;
/** The share of each group that reaches the next. Here everyone lives to 50. */
export const LIVES: readonly number[] = [
  ...Array.from({ length: 10 }, () => 1),
  0.98,
  0.96,
  0.93,
  0.88,
  0.8,
  0.66,
  0.45,
  0.22,
  0.08,
  0,
];
/** The groups that have children: ages 20 to 34. */
export const PARENTS = [4, 5, 6] as const;
/** The people, by age group, five years on, when each couple has so many children. */
export function later5(
  people: readonly number[],
  children: number,
): readonly number[] {
  const couples = PARENTS.reduce((n, g) => n + people[g]!, 0) / 2;
  return [
    (couples * children) / PARENTS.length,
    ...people.slice(0, -1).map((n, g) => n * LIVES[g]!),
  ];
}
/** The ages people are of when every couple has long had so many children, `all` in number. */
export function agesOf(children: number, all: number): readonly number[] {
  let people: readonly number[] = LIVES.map(() => 1);
  for (let i = 0; i < 400; i++) {
    people = later5(people, children);
    const n = people.reduce((a, b) => a + b, 0);
    people = people.map((x) => (x * all) / n);
  }
  return people;
}

// ----- The equations --------------------------------------------------------------------------------------

/** How fast one that doubles each hour grows, as a rate: the natural logarithm of 2. */
export const RATE = libm.log(2);
/** The logistic equation's number at a time: from `n0`, at rate `r`, toward `k`. */
export const logistic = (t: number, n0: number, r: number, k: number): number =>
  k / (1 + (k / n0 - 1) * libm.exp(-r * t));
