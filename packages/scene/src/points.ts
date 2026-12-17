/**
 * Drawings kept at points of the values that pose a figure (#240).
 *
 * A figure whose pose moves all of it, as a jellyfish's pulse trails
 * every tentacle or a clam's gape turns both valves, has nothing a frame
 * can carry from the frame before. It is kept instead at points of the
 * values that pose it: a count's cycle `per` points to a lap, a drive
 * `per` points to its whole. A frame takes the point nearest it, so a
 * lap repeated draws nothing, and a point is drawn the first time a
 * frame asks for it, or before the beat plays, as the plan says which
 * its frames will ask for (`Points.steps`, through memo.ts's
 * `keepWarm`).
 *
 * A plan keeps a rest at a point: a whole count is the cycle's first, a
 * mood's drive a multiple of 1 / `per`. Off a point, a drive is off by
 * at most half a step, and a count by half a step of its cycle, about a
 * frame's time at a cycle a second when `per` is 64.
 */
import type { RenderContext } from "./component.ts";
import type { Element } from "./draw.ts";
import { cycle } from "./kit.ts";
import { keepWarm, keptPart } from "./memo.ts";

/** How many points a figure keeps, the least recently used let go. */
export const MOST_POINTS = 128;

/** The drawings at each point drawn so far. `els` holds every point's, so a frame that takes them holds them. */
export interface Points<T> {
  readonly at: Map<string, T>;
  readonly els: Element[];
  readonly draw: (point: readonly number[]) => T;
  readonly elements: (t: T) => readonly Element[];
}

/** What a plan keeps at points: how to draw one, the elements it holds, and which a beat's frames take. */
export interface Pointed<T> {
  /** Draws the figure, or what of it is kept, at a point. */
  readonly draw: (point: readonly number[]) => T;
  readonly elements: (t: T) => readonly Element[];
  /**
   * The points a beat's frames take, given how far each prop goes
   * (memo.ts's `Warm`), at most `MOST_POINTS`.
   */
  readonly steps: (
    range: (prop: string) => readonly [number, number] | undefined,
  ) => readonly (readonly number[])[];
}

const POINTS = new WeakMap<readonly Element[], Points<unknown>>();

/**
 * The points kept for a render, as a part kept apart (memo.ts's
 * `keptPart`) under `name` while `still`, the props that do not pose
 * it, hold. `make` is given a copy of them, every one read, and the
 * part's context, what it asks of it read too.
 */
export function keptPoints<P extends object, T>(
  name: string,
  still: P,
  ctx: RenderContext,
  make: (still: P, ctx: RenderContext) => Pointed<T>,
): Points<T> {
  let made: Points<T> | undefined;
  const els = keptPart(name, still, ctx, (q, c) => {
    const p = make({ ...q }, c);
    const set: Points<T> = {
      at: new Map(),
      els: [],
      draw: p.draw,
      elements: p.elements,
    };
    made = set;
    POINTS.set(set.els, set as Points<unknown>);
    return keepWarm(set.els, (range) =>
      p.steps(range).map((point) => () => {
        pointAt(set, point);
      }),
    );
  });
  return (POINTS.get(els) as Points<T> | undefined) ?? made!;
}

/** The drawing at `point`, drawn the first time it is asked for. */
export function pointAt<T>(set: Points<T>, point: readonly number[]): T {
  const key = point.join(" ");
  const was = set.at.get(key);
  if (was !== undefined) {
    set.at.delete(key);
    set.at.set(key, was);
    return was;
  }
  const t = set.draw(point);
  set.at.set(key, t);
  set.els.push(...set.elements(t));
  if (set.at.size > MOST_POINTS) {
    set.at.delete(set.at.keys().next().value!);
    set.els.length = 0;
    for (const o of set.at.values()) {
      set.els.push(...set.elements(o));
    }
  }
  return t;
}

/**
 * A count's step round its cycle, `per` to a lap: a whole count is 0,
 * and the last half step of a lap is `per`, the lap's end, which a
 * count that moves the figure on (a scallop's swim) draws apart from
 * its start.
 */
export const lapPoint = (count: number, per: number): number =>
  count === 0 ? 0 : Math.round(cycle(count).phase * per);

/** The count a lap's step `k` draws: `per`, its end, just short of a whole one. */
export const lapValue = (k: number, per: number): number =>
  k >= per ? 1 - 1e-9 : k / per;

/** A drive's step, `per` to its whole. */
export const drivePoint = (v: number, per: number): number =>
  Math.round(v * per);

/** The steps of a count running from `c0` to `c1`: every one once it runs a lap. */
export function lapSteps(c0: number, c1: number, per: number): number[] {
  const out = new Set<number>();
  const [a, z] = [Math.min(c0, c1), Math.max(c0, c1)];
  if (z - a >= 1) {
    for (let k = 0; k <= per; k++) {
      out.add(k);
    }
    return [...out];
  }
  for (let k = Math.round(a * per); k <= Math.round(z * per); k++) {
    const at = ((k % per) + per) % per;
    // A lap's end, as a frame just short of a whole count takes it.
    out.add(at === 0 && k > Math.round(a * per) ? per : at);
  }
  return [...out];
}

/** The steps of a drive running from `v0` to `v1`, in the order it takes them. */
export function driveSteps(v0: number, v1: number, per: number): number[] {
  const [a, z] = [drivePoint(v0, per), drivePoint(v1, per)];
  const way = z < a ? -1 : 1;
  return Array.from({ length: Math.abs(z - a) + 1 }, (_, i) => a + way * i);
}

/**
 * Every point of the axes' steps, at most `MOST_POINTS`. First those a
 * mood's change takes, every axis moving from its first step to its
 * last together, then the rest, the first axis's first.
 */
export function pointsOf(axes: readonly (readonly number[])[]): number[][] {
  const n = Math.max(0, ...axes.map((a) => a.length - 1));
  const out = new Map<string, number[]>();
  for (let k = 0; k <= n; k++) {
    const p = axes.map((a) => a[Math.round((k * (a.length - 1)) / (n || 1))]!);
    out.set(p.join(" "), p);
  }
  let all: number[][] = [[]];
  for (const axis of axes) {
    all = all.flatMap((p) => axis.map((x) => [...p, x])).slice(0, MOST_POINTS);
  }
  for (const p of all) {
    out.set(p.join(" "), p);
  }
  return [...out.values()].slice(0, MOST_POINTS);
}
