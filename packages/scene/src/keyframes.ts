/**
 * Keyframes: one object passing through states, a mouse becoming a
 * skeleton becoming a pellet, written as the states themselves rather
 * than as a lerp per bone per stage. Each state is a pose, the
 * placement and look of every keyed part at that stage, and one number
 * picks the moment between them. A session that drew a mouse through
 * digestion wrote about 120 lines of nested lerps for four poses; with
 * these it writes the four poses.
 */

import type { Ease } from "./beat.ts";
import { formatColor, lerpColor, parseColor } from "./color.ts";
import type { RGBA } from "./color.ts";
import { ease } from "./ease.ts";
import { RenderError } from "./flatten.ts";

/**
 * A value keyframes can carry: numbers, lists of numbers ([x, y]),
 * colors, nested objects of these, and anything else, which holds
 * until the next keyframe that gives another.
 */
export type Keyed =
  | number
  | string
  | boolean
  | null
  | readonly Keyed[]
  | { readonly [key: string]: Keyed };

/**
 * What keyframes give for frames of type `T`: every key any frame gives,
 * since a key one frame leaves out holds from the others.
 */
export type Posed<T> = [T] extends [readonly unknown[]]
  ? T
  : [T] extends [object]
    ? { [K in KeysOf<T>]: Posed<ValueAt<T, K>> }
    : T;
type KeysOf<T> = T extends unknown ? keyof T : never;
type ValueAt<T, K extends PropertyKey> = T extends {
  readonly [P in K]?: infer V;
}
  ? V
  : never;

export interface KeyframeOptions {
  /**
   * How each stretch between two keyframes eases: "smooth" by default,
   * so the drawing settles on each pose, or "linear", "in", "out" or
   * "snap", as a beat's steps ease.
   */
  readonly ease?: Ease;
}

/**
 * The state `t` of the way through `frames`, a pose for each of a few
 * values of `t`: `keyframes({ 0: whole, 1: skeleton, 2: pellet }, stage)`.
 * Between two keyframes each number is eased from one to the other,
 * lists of numbers point by point and colors in Oklab; past the first
 * or the last, the pose holds. A pose names its parts by key, and any
 * value a pose leaves out holds from the nearest keyframe that gives
 * it, so a part that only moves in the last stretch is written in only
 * the poses at its ends:
 *
 *     const pose = keyframes({
 *       0: { skull: { at: [1.1, 0.1] }, fur: { opacity: 1 } },
 *       1: { fur: { opacity: 0.3 } },
 *       2: { skull: { at: [0.4, 0], rotate: 40 }, fur: { opacity: 0.9 } },
 *     }, p.stage);
 *     group({ key: "skull", ...pose.skull }, skull())
 */
export function keyframes<T extends Keyed>(
  frames: Readonly<Record<number, T>>,
  t: number,
  options: KeyframeOptions = {},
): Posed<T> {
  if (typeof frames !== "object" || frames === null || Array.isArray(frames)) {
    throw new RenderError(
      `keyframes: frames is an object of poses by the value each is reached at, such as {0: poseA, 1: poseB}; got ${describe(frames)}`,
    );
  }
  if (typeof t !== "number" || !Number.isFinite(t)) {
    throw new RenderError(
      `keyframes: the moment to draw is a number, such as p.stage; got ${describe(t)}`,
    );
  }
  const kind = options.ease ?? "smooth";
  if (!EASES.has(kind)) {
    throw new RenderError(
      `keyframes: ease is "smooth", "linear", "in", "out" or "snap"; got ${describe(kind)}`,
    );
  }
  const stops: Stop[] = [];
  for (const [at, value] of Object.entries(frames)) {
    const n = Number(at);
    if (at.trim() === "" || !Number.isFinite(n)) {
      throw new RenderError(
        `keyframes: each frame is keyed by the value it is reached at, a number; "${at}" is not one`,
      );
    }
    stops.push({ at: n, value });
  }
  if (stops.length === 0) {
    throw new RenderError(
      "keyframes: frames is empty; give at least one pose, such as {0: poseA, 1: poseB}",
    );
  }
  stops.sort((a, b) => a.at - b.at);
  return blend(stops, t, kind, "") as Posed<T>;
}

const EASES: ReadonlySet<string> = new Set([
  "smooth",
  "linear",
  "in",
  "out",
  "snap",
]);

interface Stop {
  readonly at: number;
  readonly value: Keyed;
}

/**
 * The value the stops give at `t`. An object is blended key by key,
 * each key over only the stops that give it, which is what lets a pose
 * leave a value out. `where` names the value for a message.
 */
function blend(
  stops: readonly Stop[],
  t: number,
  kind: Ease,
  where: string,
): Keyed {
  if (stops.every((s) => isObject(s.value))) {
    const keys = new Set(
      stops.flatMap((s) => Object.keys(s.value as Record<string, Keyed>)),
    );
    const out: Record<string, Keyed> = {};
    for (const key of keys) {
      const own = stops.flatMap((s) => {
        const v = (s.value as Record<string, Keyed>)[key];
        return v === undefined ? [] : [{ at: s.at, value: v }];
      });
      out[key] = blend(own, t, kind, where === "" ? key : `${where}.${key}`);
    }
    return out;
  }
  if (stops.some((s) => isObject(s.value))) {
    throw new RenderError(
      `keyframes: "${where}" is an object in some frames and not in others (${stops.map((s) => `${describe(s.value)} at ${s.at}`).join(", ")}); give it the same kind of value in each`,
    );
  }
  const first = stops[0]!;
  const last = stops.at(-1)!;
  if (t <= first.at) {
    return first.value;
  }
  if (t >= last.at) {
    return last.value;
  }
  const i = stops.findIndex((s) => s.at > t);
  const a = stops[i - 1]!;
  const b = stops[i]!;
  const u = ease(kind, (t - a.at) / (b.at - a.at));
  return between(a, b, u, where);
}

/** One stretch: `u` of the eased way from stop `a` to stop `b`. */
function between(a: Stop, b: Stop, u: number, where: string): Keyed {
  const x = a.value;
  const y = b.value;
  if (typeof x === "number" && typeof y === "number") {
    return x + (y - x) * u;
  }
  if (Array.isArray(x) && Array.isArray(y)) {
    const xs = x as readonly Keyed[];
    const ys = y as readonly Keyed[];
    const numbers = (v: readonly Keyed[]): v is readonly number[] =>
      v.every((n) => typeof n === "number");
    if (numbers(xs) && numbers(ys)) {
      if (xs.length !== ys.length) {
        throw new RenderError(
          `keyframes: "${where}" has ${xs.length} numbers at ${a.at} but ${ys.length} at ${b.at}; give it as many in each frame`,
        );
      }
      return xs.map((n, k) => n + (ys[k]! - n) * u);
    }
  }
  if (typeof x === "string" && typeof y === "string") {
    const cx = colorOf(x);
    const cy = colorOf(y);
    if (cx !== undefined && cy !== undefined) {
      return formatColor(lerpColor(cx, cy, u));
    }
  }
  if (typeof x === "number" || typeof y === "number") {
    throw new RenderError(
      `keyframes: "${where}" is ${describe(x)} at ${a.at} but ${describe(y)} at ${b.at}; a number blends only with a number`,
    );
  }
  // Words, flags and mixed lists cannot blend: each holds until the
  // next keyframe is reached.
  return u < 1 ? x : y;
}

function isObject(v: Keyed): v is { readonly [key: string]: Keyed } {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function colorOf(s: string): RGBA | undefined {
  try {
    return parseColor(s);
  } catch {
    return undefined;
  }
}

function describe(v: unknown): string {
  if (typeof v === "string") {
    return `"${v}"`;
  }
  try {
    return JSON.stringify(v) ?? String(v);
  } catch {
    return String(v);
  }
}
