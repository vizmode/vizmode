/**
 * Growing things: centerlines that bend, strokes that taper, and fine
 * hairs along them, for roots, shoots, leaves, tendrils, rivers and
 * nerves.
 *
 * Sessions drew these by hand in every such component: a centerline
 * stepped out from a heading, a filled outline offset either side of
 * it, and short lines along its normals. Here they are once, pure and
 * measured along the line's length rather than by its samples, so a
 * taper or a row of hairs keeps its shape however finely the line is
 * drawn, and Stem puts them together as a node grown by one prop.
 */

import { parseColor } from "./color.ts";
import { component, z } from "./component.ts";
import type { Element, PathElement } from "./element.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import * as P from "./path.ts";

// ----- Helpers ----------------------------------------------------------------

export interface BendOptions {
  /** Steps along the line; more for a tighter curl. */
  readonly n?: number;
  /**
   * How much of the turn waits for the tip: 0 turns evenly, an arc;
   * 2 turns mostly near the end, as a tendril curls or a shoot hooks.
   */
  readonly curl?: number;
  /** Degrees the heading sways either way, as a root meanders. */
  readonly wave?: number;
  /** How many sways over the length. */
  readonly waves?: number;
  /** Where in its sway the line starts, in turns. */
  readonly phase?: number;
}

/**
 * A centerline from `from`, setting off at `a0` degrees (counter-
 * clockwise from +x) and turning to `a1` by its end, `length` long: an
 * arc when the turn is even, a hook or a spiral with `curl`, a meander
 * with `wave`. Its points are evenly spaced along it.
 */
export function bend(
  from: Vec,
  a0: number,
  a1: number,
  length: number,
  o: BendOptions = {},
): Vec[] {
  const n = Math.max(1, Math.round(o.n ?? 32));
  const curl = Math.max(0, o.curl ?? 0);
  const wave = o.wave ?? 0;
  const waves = o.waves ?? 2;
  const phase = o.phase ?? 0;
  const heading = (u: number) =>
    a0 +
    (a1 - a0) * u ** (1 + curl) +
    wave * Math.sin(2 * Math.PI * (waves * u + phase));
  const ds = length / n;
  const out: Vec[] = [from];
  let x = from[0];
  let y = from[1];
  for (let k = 0; k < n; k++) {
    // The heading at the middle of each step, so an arc closes on
    // itself rather than drifting outward.
    const a = (heading((k + 0.5) / n) * Math.PI) / 180;
    x += ds * Math.cos(a);
    y += ds * Math.sin(a);
    out.push([x, y]);
  }
  return out;
}

/** A width along a line: one number, a function of t, or widths spaced evenly. */
export type Widths = number | readonly number[] | ((t: number) => number);

/** How far along a polyline each point is, as a fraction of its length. */
function stations(points: readonly Vec[]): number[] {
  const out = [0];
  for (let k = 1; k < points.length; k++) {
    const a = points[k - 1]!;
    const b = points[k]!;
    out.push(out[k - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = out.at(-1)!;
  return out.map((s) => (total > 0 ? s / total : 0));
}

/** A width at t from 0 to 1 along a line. */
export function widthAt(w: Widths, t: number): number {
  if (typeof w === "number") {
    return w;
  }
  if (typeof w === "function") {
    return w(t);
  }
  if (w.length === 0) {
    return 0;
  }
  if (w.length === 1) {
    return w[0]!;
  }
  const x = Math.min(1, Math.max(0, t)) * (w.length - 1);
  const k = Math.min(w.length - 2, Math.floor(x));
  return w[k]! + (w[k + 1]! - w[k]!) * (x - k);
}

/** Unit normals (to the left of travel) at each point of a polyline. */
function normals(points: readonly Vec[]): Vec[] {
  return points.map((_, k) => {
    const a = points[Math.max(0, k - 1)]!;
    const b = points[Math.min(points.length - 1, k + 1)]!;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    return [-dy / l, dx / l];
  });
}

/**
 * The outline of a stroke along `points` whose width changes along its
 * length: `width` at t from 0 at the first point to 1 at the last, as
 * one number, a list spaced evenly ([0.1, 0.06, 0] tapers to a point),
 * or a function. Its left side, then its right side back, ready for
 * polygon(); t runs by length, not by point.
 */
export function ribbon(points: readonly Vec[], width: Widths): Vec[] {
  const ts = stations(points);
  const ns = normals(points);
  const left: Vec[] = [];
  const right: Vec[] = [];
  points.forEach((q, k) => {
    const h = Math.max(0, widthAt(width, ts[k]!)) / 2;
    const n = ns[k]!;
    left.push([q[0] + n[0] * h, q[1] + n[1] * h]);
    right.push([q[0] - n[0] * h, q[1] - n[1] * h]);
  });
  return [...left, ...right.reverse()];
}

export interface HairOptions {
  /** Distance between hairs along the line. */
  readonly every: number;
  /** A hair's length, or its length at t along the line. */
  readonly length: number | ((t: number) => number);
  /** Which side of travel: "both" (the default), "left" or "right". */
  readonly side?: "both" | "left" | "right";
  /** Degrees each hair leans back from square, toward the line's start. */
  readonly lean?: number;
  /** Where hairs begin and end, as distances from the line's start. */
  readonly from?: number;
  readonly to?: number;
  /** How far out from the line a hair starts, at t: the stroke's half width. */
  readonly offset?: number | ((t: number) => number);
  /** From 0 to 1: how much hairs vary in length and lean. */
  readonly jitter?: number;
  readonly seed?: number;
}

/** One hair: numbered from the line's start, so it keeps its key as the line grows. */
export interface Hair {
  readonly index: number;
  readonly side: "left" | "right";
  readonly from: Vec;
  readonly to: Vec;
  /** Where along the line it grows, from 0 to 1. */
  readonly t: number;
  /** Its distance from the line's start. */
  readonly at: number;
}

/** A number from 0 to 1, the same for the same seed and index. */
function hash(seed: number, index: number): number {
  let h =
    Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(index + 1, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Short hairs along a line, one every `every` of its length, square to
 * it but leaning back by `lean`: root hairs, fur, cilia, a fringe. Hair
 * k always grows at the same distance from the start, so as the line
 * lengthens its hairs keep their numbers and new ones join at the end.
 */
export function hairs(points: readonly Vec[], o: HairOptions): Hair[] {
  if (!(o.every > 0) || points.length < 2) {
    return [];
  }
  const cum = [0];
  for (let k = 1; k < points.length; k++) {
    const a = points[k - 1]!;
    const b = points[k]!;
    cum.push(cum[k - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = cum.at(-1)!;
  if (total <= 0) {
    return [];
  }
  const start = Math.max(0, o.from ?? 0);
  const end = Math.min(total, o.to ?? total);
  const sides: ("left" | "right")[] =
    o.side === "left"
      ? ["left"]
      : o.side === "right"
        ? ["right"]
        : ["left", "right"];
  const jitter = Math.min(1, Math.max(0, o.jitter ?? 0));
  const seed = o.seed ?? 1;
  const out: Hair[] = [];
  let seg = 1;
  for (
    let i = Math.ceil(start / o.every - 1e-9);
    i * o.every <= end + 1e-9;
    i++
  ) {
    const s = i * o.every;
    while (seg < cum.length - 1 && cum[seg]! < s) {
      seg++;
    }
    const a = points[seg - 1]!;
    const b = points[seg]!;
    const len = cum[seg]! - cum[seg - 1]!;
    const f = len > 0 ? (s - cum[seg - 1]!) / len : 0;
    const q: Vec = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    const ux = len > 0 ? (b[0] - a[0]) / len : 1;
    const uy = len > 0 ? (b[1] - a[1]) / len : 0;
    const t = s / total;
    sides.forEach((side, n) => {
      const sign = side === "left" ? 1 : -1;
      const r1 = hash(seed, i * 2 + n);
      const r2 = hash(seed + 7, i * 2 + n);
      const long =
        (typeof o.length === "function" ? o.length(t) : o.length) *
        (1 - jitter * 0.5 + jitter * r1);
      const lean =
        (((o.lean ?? 30) + jitter * 30 * (r2 - 0.5)) * Math.PI) / 180;
      // Square to the line, on its side, then leaning back toward the start.
      const nx = -uy * sign;
      const ny = ux * sign;
      const dx = nx * Math.cos(lean) - ux * Math.sin(lean);
      const dy = ny * Math.cos(lean) - uy * Math.sin(lean);
      const off =
        typeof o.offset === "function" ? o.offset(t) : (o.offset ?? 0);
      const from: Vec = [q[0] + nx * off, q[1] + ny * off];
      out.push({
        index: i,
        side,
        from,
        to: [from[0] + dx * long, from[1] + dy * long],
        t,
        at: s,
      });
    });
  }
  return out;
}

// ----- Stem -------------------------------------------------------------------

const vec2 = z.tuple([z.number(), z.number()]);

const hairSchema = z
  .object({
    every: z.number().positive().default(0.08),
    length: z.number().nonnegative().default(0.18),
    side: z.enum(["both", "left", "right"]).default("both"),
    lean: z.number().default(25),
    from: z.number().nonnegative().default(0),
    bare: z.number().nonnegative().default(0.25),
    ramp: z.number().nonnegative().default(0.4),
    width: z.number().positive().default(0.012),
    color: z.string().optional(),
    jitter: z.number().min(0).max(1).default(0.4),
    seed: z.number().int().default(1),
  })
  .strict();

const stemProps = z.object({
  from: vec2.default([0, 0]),
  heading: z.number().default(90),
  turn: z.number().default(0),
  curl: z.number().min(0).max(8).default(0),
  wave: z.number().default(0),
  waves: z.number().positive().default(2),
  length: z.number().positive().default(3),
  grow: z.number().default(1),
  growth: z.enum(["tip", "whole"]).default("tip"),
  width: z.number().nonnegative().default(0.12),
  tip: z.number().nonnegative().default(0),
  profile: z.array(z.number().nonnegative()).min(2).optional(),
  color: z.string().default("green"),
  stroke: z.string().nullable().optional(),
  hairs: hairSchema.optional(),
});

type StemProps = z.infer<typeof stemProps>;

/** How many steps the full length is drawn in. */
const STEPS = 64;

/**
 * The stem's centerline as grown. Grown from its tip, it is the first
 * `grow` of the line it traces at full length, so what has grown stays
 * where it is, as a root's does. Grown whole, it is the full shape at
 * `grow` of its length, so a hook stays at the tip as a shoot lengthens.
 */
function centerline(p: StemProps): { pts: Vec[]; full: Vec[] } {
  const g = Math.min(1, Math.max(0, p.grow));
  const opts = { n: STEPS, curl: p.curl, wave: p.wave, waves: p.waves };
  const full = bend(p.from, p.heading, p.heading + p.turn, p.length, opts);
  if (p.growth === "whole") {
    const pts = bend(
      p.from,
      p.heading,
      p.heading + p.turn,
      p.length * Math.max(g, 1e-6),
      opts,
    );
    return { pts: g > 0 ? pts : [p.from, p.from], full };
  }
  const n = Math.max(1, Math.ceil(STEPS * g));
  // The grown part, its last point exactly at the grown length.
  const pts = full.slice(0, n);
  const at = g * STEPS;
  const k = Math.min(STEPS - 1, Math.floor(at));
  const a = full[k]!;
  const b = full[k + 1] ?? a;
  pts.push([a[0] + (b[0] - a[0]) * (at - k), a[1] + (b[1] - a[1]) * (at - k)]);
  return { pts: g > 0 ? pts : [p.from, p.from], full };
}

/** The width along the grown stem, base to tip, so it always comes to its tip. */
function widths(p: StemProps): (t: number) => number {
  if (p.profile !== undefined) {
    const prof = p.profile;
    return (t) => p.width * widthAt(prof, t);
  }
  return (t) => p.width + (p.tip - p.width) * t;
}

/** Checks a color, so a bad one is named for the author. */
function colorOf(value: string, prop: string): void {
  try {
    parseColor(value);
  } catch {
    throw new RenderError(
      `"${value}" is not a color; use a palette name such as "green" or "#rrggbb"`,
      prop,
    );
  }
}

/** The hairs grown so far: none near the tip, the youngest still short. */
function grownHairs(p: StemProps, pts: readonly Vec[], grown: number): Hair[] {
  const h = p.hairs;
  if (h === undefined) {
    return [];
  }
  const w = widths(p);
  const youngest = grown - h.bare;
  return hairs(pts, {
    every: h.every,
    length: h.length,
    side: h.side,
    lean: h.lean,
    from: h.from,
    to: youngest,
    offset: (t) => w(t) / 2,
    jitter: h.jitter,
    seed: h.seed,
  }).map((hair) => {
    // A hair grows to its length over `ramp` behind the bare tip.
    const age = h.ramp > 0 ? Math.min(1, (youngest - hair.at) / h.ramp) : 1;
    return {
      ...hair,
      to: [
        hair.from[0] + (hair.to[0] - hair.from[0]) * age,
        hair.from[1] + (hair.to[1] - hair.from[1]) * age,
      ],
    };
  });
}

export const Stem = component({
  describe:
    'A growing stroke: a root, shoot, stem, leaf, tendril, river or nerve. It sets off from "from" heading "heading" degrees (90 is up) and turns by "turn" degrees by its tip, "length" long; "curl" saves the turn for the tip (2 hooks or spirals it), "wave" sways it that many degrees either way, "waves" times. "grow" from 0 to 1 grows it from its tip along that path, as a root grows; "growth": "whole" grows its whole shape instead, so a hook stays at the tip of a lengthening shoot. Animate "turn" with it to straighten or curl as it grows. "width" at the base tapers to "tip" (0, a point), or "profile" gives widths along it as fractions of width ([0, 1, 0.6, 0] for a leaf). "stroke" outlines it. "hairs": {"every", "length", "side", "lean", "from", "bare" (the young tip left bare), "ramp" (how far back they reach full length), "width", "color", "jitter", "seed"} grows hairs along it, keyed by their place from the base so they keep their keys as it grows. Keyed "body" and "hairs" (each hair l0, r0, l1, …). Anchors: base, tip, and at0 … at10 along it, @stem.at(7.5) reading between them. Draws where its points are: give it no place, and "from" as {"$": "@seed.root"} to grow from another node.',
  props: stemProps,
  indexed: { at: "at" },
  render: (p) => {
    colorOf(p.color, "color");
    const fill = p.color;
    const edge =
      p.stroke === null || p.stroke === undefined
        ? null
        : (colorOf(p.stroke, "stroke"), p.stroke);
    const { pts } = centerline(p);
    const grown = Math.min(1, Math.max(0, p.grow)) * p.length;
    const out: Element[] = [];
    if (grown > 0) {
      const outline = ribbon(pts, widths(p));
      out.push({
        kind: "path",
        key: "body",
        d: P.polyline(outline, true),
        fill,
        stroke: edge,
        width: 0.012,
        join: "round",
      } satisfies PathElement);
    }
    const hs = grownHairs(p, pts, grown);
    if (p.hairs !== undefined) {
      const color = p.hairs.color ?? fill;
      colorOf(color, "hairs.color");
      const width = p.hairs.width;
      out.unshift({
        kind: "group",
        key: "hairs",
        children: hs.map(
          (h) =>
            ({
              kind: "path",
              key: `${h.side === "left" ? "l" : "r"}${h.index}`,
              d: P.polyline([h.from, h.to]),
              stroke: color,
              fill: null,
              width,
            }) satisfies PathElement,
        ),
      });
    }
    return out;
  },
  anchors: (p) => {
    const { pts } = centerline(p);
    const out: Record<string, Vec> = { base: pts[0]!, tip: pts.at(-1)! };
    const ts = stations(pts);
    for (let k = 0; k <= 10; k++) {
      const t = k / 10;
      let j = 1;
      while (j < ts.length - 1 && ts[j]! < t) {
        j++;
      }
      const a = pts[j - 1]!;
      const b = pts[j]!;
      const span = ts[j]! - ts[j - 1]!;
      const f = span > 0 ? (t - ts[j - 1]!) / span : 0;
      out[`at${k}`] = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    }
    return out;
  },
  bounds: (p) => {
    // The box of the stem fully grown, so it stays put as it grows.
    const { full } = centerline({ ...p, grow: 1 });
    const reach =
      Math.max(p.width, p.tip, ...(p.profile ?? []).map((v) => v * p.width)) /
        2 +
      (p.hairs === undefined ? 0 : p.hairs.length * 1.2);
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const q of full) {
      x0 = Math.min(x0, q[0]);
      y0 = Math.min(y0, q[1]);
      x1 = Math.max(x1, q[0]);
      y1 = Math.max(y1, q[1]);
    }
    return [x0 - reach, y0 - reach, x1 + reach, y1 + reach];
  },
});
