/**
 * An epidemic in a small crowd, person by person: the runs that Epidemic
 * draws (notebooks/assets.md, "How an epidemic spreads").
 *
 * Whoever is sick meets others at random, so many a day, and each meeting
 * may pass the germ on. Being sick lasts five days on average, and after
 * it nobody catches the germ again. Everything about a person comes from
 * the seed and who they are: how long they would be sick, whom they would
 * meet and when, and which meetings would pass it on. So a run is the
 * same each time, and a change to one thing leaves all the other luck as
 * it was: the same crowd, and one thing changed.
 *
 * It is the usual SIR model, counted in whole people. Its averages are
 * the equations' own, and the tests hold it to them.
 */

import * as libm from "./libm.ts";

/** How many people in the crowd. */
export const CROWD = 300;
/** Whom each sick person meets in a day, on average. */
export const MEETS = 10;
/** How many days someone is sick, on average. */
export const SICK = 5;
/** How often a meeting with someone who can catch it passes it on. */
export const PASSES = 0.05;
/** So how many each sick person infects at the start. */
export const R0 = MEETS * SICK * PASSES;

export interface Setup {
  readonly seed: number;
  /** How many are sick on day 0, 1 unless given. */
  readonly first?: number;
  /** The share of meetings still held, 1 unless given, and until when. */
  readonly meets?: number;
  readonly until?: number;
  /** The share of the sick who stay home from a day after they catch it. */
  readonly home?: number;
  /** How often a meeting still passes it on, 1 being as before. */
  readonly passes?: number;
  /** The share who can't catch it, by a vaccine before it began. */
  readonly vaccinated?: number;
  /** Whether a fifth of the people pass it on four times in five. */
  readonly uneven?: boolean;
}

/** A meeting of someone sick, and what came of it. */
export interface Meeting {
  readonly day: number;
  readonly from: number;
  readonly to: number;
  /** It passed on, it didn't by luck, or the other couldn't catch it. */
  readonly came: "caught" | "luck" | "immune";
}
export interface Run {
  readonly setup: Setup;
  /** The day each person caught it, and got over it; never is Infinity. */
  readonly caught: readonly number[];
  readonly over: readonly number[];
  /** Who each caught it from, -1 for the first and for those who never did. */
  readonly by: readonly number[];
  readonly vaccinated: readonly boolean[];
  /** Everyone who caught it, in order. */
  readonly order: readonly number[];
  readonly meetings: readonly Meeting[];
}

/** A number from 0 to 1, the same each time for the same four. */
function luck(seed: number, who: number, k: number, what: number): number {
  let h = Math.imul(seed + 1, 0x9e3779b1) ^ Math.imul(who + 1, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) ^ Math.imul(k + 1, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 13), 0x297a2d39) ^ Math.imul(what + 1, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const [LASTS, WAITS, WHOM, HELD, PASSED, HOME, SHOT, STRONG] = [
  0, 1, 2, 3, 4, 5, 6, 7,
];
/** A wait of `mean` on average, as chance has it when any moment is as likely. */
const wait = (u: number, mean: number): number => -libm.log(1 - u) * mean;

/** What comes next, soonest first: a heap by day. */
interface Due {
  readonly day: number;
  readonly from: number;
  readonly k: number;
}
function later(heap: Due[], due: Due): void {
  let at = heap.length;
  while (at > 0) {
    const up = (at - 1) >> 1;
    if (heap[up]!.day <= due.day) {
      break;
    }
    heap[at] = heap[up]!;
    at = up;
  }
  heap[at] = due;
}
function soonest(heap: Due[]): Due {
  const top = heap[0]!;
  const last = heap.pop()!;
  const n = heap.length;
  let at = 0;
  while (2 * at + 1 < n) {
    const l = 2 * at + 1;
    const c = l + 1 < n && heap[l + 1]!.day < heap[l]!.day ? l + 1 : l;
    if (heap[c]!.day >= last.day) {
      break;
    }
    heap[at] = heap[c]!;
    at = c;
  }
  if (n > 0) {
    heap[at] = last;
  }
  return top;
}

export function runOnce(setup: Setup): Run {
  const { seed, first = 1 } = setup;
  const { meets = 1, until = Infinity, home = 0, passes = 1 } = setup;
  const { vaccinated: share = 0, uneven = false } = setup;
  const people = Array.from({ length: CROWD }, (_, i) => i);
  const vaccinated = people.map(
    (i) => i >= first && luck(seed, i, 0, SHOT) < share,
  );
  const caught = people.map(() => Infinity);
  const over = people.map(() => Infinity);
  const by = people.map(() => -1);
  const order: number[] = [];
  const meetings: Meeting[] = [];
  const falls = (i: number, day: number, from: number): void => {
    caught[i] = day;
    over[i] = day + wait(luck(seed, i, 0, LASTS), SICK);
    by[i] = from;
    order.push(i);
  };
  // The next meeting of everyone sick.
  const due: Due[] = [];
  const plan = (from: number, k: number, after: number): void => {
    const day = after + wait(luck(seed, from, k, WAITS), 1 / MEETS);
    if (day < over[from]!) {
      later(due, { day, from, k });
    }
  };
  for (let i = 0; i < first; i++) {
    falls(i, 0, -1);
    plan(i, 0, 0);
  }
  while (due.length > 0) {
    const { day, from, k } = soonest(due);
    plan(from, k + 1, day);
    const away = luck(seed, from, 0, HOME) < home && day > caught[from]! + 1;
    const off = day < until && luck(seed, from, k, HELD) >= meets;
    if (away || off) {
      continue;
    }
    const whom = Math.floor(luck(seed, from, k, WHOM) * (CROWD - 1));
    const to = whom < from ? whom : whom + 1;
    const strong = uneven ? (luck(seed, from, 0, STRONG) < 0.2 ? 4 : 0.25) : 1;
    const does = luck(seed, from, k, PASSED) < PASSES * passes * strong;
    const can = !vaccinated[to]! && caught[to] === Infinity;
    meetings.push({
      day,
      from,
      to,
      came: can ? (does ? "caught" : "luck") : "immune",
    });
    if (can && does) {
      falls(to, day, from);
      plan(to, 0, day);
    }
  }
  return { setup, caught, over, by, vaccinated, order, meetings };
}
const kept = new Map<string, Run>();
/** A run, worked out once. */
export function runOf(setup: Setup): Run {
  const key = JSON.stringify(setup);
  const run = kept.get(key) ?? runOnce(setup);
  kept.set(key, run);
  return run;
}

// ----- What is counted from it ----------------------------------------------------------------------------

export type State = "well" | "vaccinated" | "sick" | "past";
export const stateAt = (run: Run, i: number, day: number): State =>
  day >= run.over[i]!
    ? "past"
    : day >= run.caught[i]!
      ? "sick"
      : run.vaccinated[i]!
        ? "vaccinated"
        : "well";
export function countAt(run: Run, day: number): Record<State, number> {
  const n = { well: 0, vaccinated: 0, sick: 0, past: 0 };
  for (let i = 0; i < CROWD; i++) {
    n[stateAt(run, i, day)]++;
  }
  return n;
}
export interface Peak {
  readonly day: number;
  readonly n: number;
}
const peaks = new WeakMap<Run, Peak>();
/** The most sick at once, and the day of it. */
export function peakOf(run: Run): Peak {
  const known = peaks.get(run);
  if (known !== undefined) {
    return known;
  }
  let best: Peak = { day: 0, n: 0 };
  for (const i of run.order) {
    const day = run.caught[i]!;
    const { sick } = countAt(run, day);
    if (sick > best.n) {
      best = { day, n: sick };
    }
  }
  peaks.set(run, best);
  return best;
}
/** How many caught it in all. */
export const everOf = (run: Run): number => run.order.length;
/** The day the last of them got over it. */
export const endOf = (run: Run): number => {
  let last = 0;
  for (const i of run.order) {
    last = Math.max(last, run.over[i]!);
  }
  return last;
};
/** How many each person passed it to. */
export function passedOn(run: Run): readonly number[] {
  const n = Array.from({ length: CROWD }, () => 0);
  for (const i of run.order) {
    if (run.by[i]! >= 0) {
      n[run.by[i]!]!++;
    }
  }
  return n;
}
/** How many each of those who caught it from one day to another passed it to, on average. */
export function rOver(
  run: Run,
  from: number,
  to: number,
): { readonly people: number; readonly r: number } {
  const n = passedOn(run);
  const who = run.order.filter(
    (i) => run.caught[i]! >= from && run.caught[i]! < to,
  );
  const sum = who.reduce((s, i) => s + n[i]!, 0);
  return { people: who.length, r: who.length === 0 ? 0 : sum / who.length };
}

// ----- The equations --------------------------------------------------------------------------------------

/** Well, sick and past it, in people. */
export type Three = readonly [s: number, i: number, r: number];
export interface Rates {
  readonly people: number;
  /** How many a sick person would infect in a day, if everyone could catch it. */
  readonly beta: number;
  /** The share of the sick who get over it in a day. */
  readonly gamma: number;
}
export const RATES: Rates = {
  people: CROWD,
  beta: MEETS * PASSES,
  gamma: 1 / SICK,
};
/** Kermack and McKendrick's equations: how fast each of the three changes. */
export const change = (
  [s, i]: Three,
  { people, beta, gamma }: Rates,
): Three => {
  const caught = (beta * s * i) / people;
  return [-caught, caught - gamma * i, gamma * i];
};
/** The equations worked out from `start` on, `per` times a day, by the fourth-order Runge-Kutta method. */
export function solve(
  start: Three,
  rates: Rates,
  days: number,
  per = 10,
): readonly Three[] {
  const h = 1 / per;
  const by = (a: Three, k: Three, f: number): Three => [
    a[0] + f * k[0],
    a[1] + f * k[1],
    a[2] + f * k[2],
  ];
  const out: Three[] = [start];
  for (let n = 0; n < Math.round(days * per); n++) {
    const p = out[n]!;
    const a = change(p, rates);
    const b = change(by(p, a, h / 2), rates);
    const c = change(by(p, b, h / 2), rates);
    const d = change(by(p, c, h), rates);
    const at = (j: 0 | 1 | 2): number =>
      p[j] + (h / 6) * (a[j] + 2 * b[j] + 2 * c[j] + d[j]);
    out.push([at(0), at(1), at(2)]);
  }
  return out;
}
