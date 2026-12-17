/**
 * What a Plot draws beyond y = f(x): curves in a parameter, series of
 * points computed elsewhere, step functions, shaded regions, and
 * logarithmic axes.
 *
 * Everything here works in axis space, where a log axis is already
 * straightened: u = log10 x on a log x axis and u = x on a linear one,
 * and likewise v for y. A plot's box is a rectangle there, so curves
 * clip against it and regions fill it the same way on any axes, and one
 * matrix takes the result to the scene.
 */

import { PALETTE } from "./color.ts";
import type { RenderContext } from "./component.ts";
import { z } from "./component.ts";
import { circle, group, line, mix, path, polygon, text } from "./draw.ts";
import type { Element, GroupElement, PathElement } from "./element.ts";
import type { Value } from "./expr.ts";
import { ExprError, describe, evaluate, parse } from "./expr.ts";
import { RenderError } from "./flatten.ts";
import type { Matrix, Vec } from "./geometry.ts";
import { apply } from "./geometry.ts";
import { readSeries } from "./interp.ts";
import type { Path } from "./path.ts";
import * as P from "./path.ts";
import * as libm from "./libm.ts";

/** How an axis turns data into axis space and back. */
export interface Scale {
  readonly log: boolean;
  to(v: number): number;
  from(u: number): number;
}

const LINEAR: Scale = { log: false, to: (v) => v, from: (u) => u };

// A value at or below zero has no place on a log axis: NaN, which every
// sampler here treats as a gap.
const LOG: Scale = {
  log: true,
  to: (v) => (v > 0 ? libm.log10(v) : NaN),
  from: (u) => libm.pow(10, u),
};

export function scaleOf(log: boolean): Scale {
  return log ? LOG : LINEAR;
}

/** A plot's axes: its ranges, their scales, and the way to the scene. */
export interface PlotSpace {
  readonly x: readonly [number, number];
  readonly y: readonly [number, number];
  readonly xs: Scale;
  readonly ys: Scale;
  /** The ranges in axis space. */
  readonly u: readonly [number, number];
  readonly v: readonly [number, number];
  /** Axis space to the scene, centered on 0,0. */
  readonly matrix: Matrix;
  /** A data point to the scene. */
  readonly map: (x: number, y: number) => Vec;
}

export interface SpaceOptions {
  readonly x: readonly [number, number];
  readonly y: readonly [number, number];
  readonly width: number;
  readonly height: number;
  readonly xLog?: boolean | undefined;
  readonly yLog?: boolean | undefined;
}

/**
 * The space of a plot. A log axis whose range reaches zero or below has
 * no such space; the caller checks the ranges first, with `logRange`.
 */
export function plotSpace(o: SpaceOptions): PlotSpace {
  const xs = scaleOf(o.xLog === true);
  const ys = scaleOf(o.yLog === true);
  const u: [number, number] = [xs.to(o.x[0]), xs.to(o.x[1])];
  const v: [number, number] = [ys.to(o.y[0]), ys.to(o.y[1])];
  const sx = o.width / (u[1] - u[0]);
  const sy = o.height / (v[1] - v[0]);
  const matrix: Matrix = [
    sx,
    0,
    0,
    sy,
    -u[0] * sx - o.width / 2,
    -v[0] * sy - o.height / 2,
  ];
  return {
    x: o.x,
    y: o.y,
    xs,
    ys,
    u,
    v,
    matrix,
    // Written out rather than through the matrix, so a linear plot's
    // points land exactly where they always have.
    map: (x, y) => [
      (xs.to(x) - u[0]) * sx - o.width / 2,
      (ys.to(y) - v[0]) * sy - o.height / 2,
    ],
  };
}

/**
 * Why a range cannot be a log axis, for the author, or null when it
 * can: a log axis needs both ends above zero.
 */
export function logRange(
  range: readonly [number, number],
  axis: "x" | "y",
): string | null {
  if (range[0] > 0 && range[1] > 0) {
    return null;
  }
  return `a log ${axis} axis needs its range above 0, such as [1, 1000]; ${axis} is [${range.join(", ")}]`;
}

// ----- Ticks on a log axis --------------------------------------------------

export interface LogTick {
  readonly value: number;
  /** A labeled tick; the others are short and unlabeled. */
  readonly major: boolean;
}

/**
 * Ticks for a log axis over [lo, hi]: each power of ten, with the 2s to
 * 9s between them when the axis spans few enough decades to space them.
 * An axis spanning less than a decade has too few powers of ten to read,
 * so its ticks step 1, 2, 5 times a power instead, all labeled.
 */
export function logTicks(lo: number, hi: number): LogTick[] {
  const a = Math.min(lo, hi);
  const b = Math.max(lo, hi);
  const k0 = Math.floor(libm.log10(a) + 1e-9);
  const k1 = Math.ceil(libm.log10(b) - 1e-9);
  const within = (v: number) => v >= a * (1 - 1e-9) && v <= b * (1 + 1e-9);
  const powers: number[] = [];
  for (let k = k0; k <= k1; k++) {
    if (within(libm.pow(10, k))) {
      powers.push(libm.pow(10, k));
    }
  }
  const decades = libm.log10(b / a);
  const out: LogTick[] = [];
  if (powers.length < 2) {
    for (let k = k0; k <= k1; k++) {
      for (const m of [1, 2, 5]) {
        const v = m * libm.pow(10, k);
        if (within(v)) {
          out.push({ value: v, major: true });
        }
      }
    }
    return out;
  }
  for (let k = k0; k <= k1; k++) {
    for (let m = 1; m <= 9; m++) {
      const v = m * libm.pow(10, k);
      if (!within(v) || (m > 1 && decades > 4)) {
        continue;
      }
      out.push({ value: v, major: m === 1 });
    }
  }
  return out;
}

const SUPERSCRIPT = "⁰¹²³⁴⁵⁶⁷⁸⁹";

/**
 * A log tick's label: plain digits from a thousandth to a thousand, and
 * a power of ten beyond, "10⁴", where digits would run long. The
 * exponent is set in superscript digits, so the label is in the same
 * face as the plain ones.
 */
export function logLabel(v: number): string {
  if (v >= 1e-3 && v < 1e4) {
    return String(Number(v.toPrecision(6)));
  }
  const k = Math.floor(libm.log10(v) + 1e-9);
  const m = Number((v / libm.pow(10, k)).toPrecision(3));
  const power = `10${k < 0 ? "⁻" : ""}${Array.from(String(Math.abs(k)), (d) => SUPERSCRIPT[Number(d)]).join("")}`;
  return m === 1 ? power : `${m}×${power}`;
}

// ----- Formulas in one variable --------------------------------------------

/**
 * A formula in one variable, such as "cos(t)" in t, that reads the
 * scene's params besides. The variable hides a param of the same name.
 * A parse error names where it is, as `f[1].x`.
 */
export function formula(
  src: string,
  variable: string,
  params: Readonly<Record<string, Value>>,
  where: string,
): (v: number) => Value {
  let e;
  try {
    e = parse(src);
  } catch (err) {
    throw new RenderError(
      `${where} ${JSON.stringify(src)}: ${err instanceof Error ? err.message : String(err)}`,
      where.split(/[.[]/)[0],
    );
  }
  return (v) =>
    evaluate(e, {
      param: (name) => (name === variable ? v : params[name]),
      ref: () => {
        throw new ExprError("a plotted formula cannot read anchors");
      },
    });
}

/** A formula's value as a number, NaN for anything else or a failure. */
export function numeric(f: (v: number) => Value): (v: number) => number {
  return (v) => {
    try {
      const r = f(v);
      return typeof r === "number" ? r : NaN;
    } catch {
      return NaN;
    }
  };
}

// ----- Sampling ------------------------------------------------------------

/**
 * Where to sample [a, b]: both ends, and every point of the grid of
 * `samples` steps across `grid` strictly between them. A curve drawn
 * over part of its range keeps its shape as an end moves, rather than
 * shimmering, because its samples stay where the grid puts them.
 */
export function gridSamples(
  a: number,
  b: number,
  samples: number,
  grid: readonly [number, number],
): number[] {
  if (!(b > a)) {
    return b === a ? [a] : [];
  }
  const step = (grid[1] - grid[0]) / samples;
  if (!(step > 0) || !Number.isFinite(step)) {
    return [a, b];
  }
  const out = [a];
  const tiny = step * 1e-3;
  for (let k = Math.ceil((a - grid[0]) / step); k <= samples; k++) {
    const x = grid[0] + k * step;
    if (x >= b - tiny) {
      break;
    }
    if (x > a + tiny) {
      out.push(x);
    }
  }
  out.push(b);
  return out;
}

/** A rectangle in axis space: [u0, u1] by [v0, v1], low ends first. */
export interface Rect {
  readonly u0: number;
  readonly u1: number;
  readonly v0: number;
  readonly v1: number;
}

export function rectOf(space: PlotSpace): Rect {
  return {
    u0: Math.min(...space.u),
    u1: Math.max(...space.u),
    v0: Math.min(...space.v),
    v1: Math.max(...space.v),
  };
}

/**
 * The pieces of a polyline inside a rectangle: each segment clipped by
 * Liang-Barsky, so a piece that leaves stops exactly on the edge, and a
 * point that is not finite breaks the line.
 */
export function clipPolyline(points: readonly Vec[], r: Rect): Vec[][] {
  const runs: Vec[][] = [];
  let run: Vec[] = [];
  const end = () => {
    if (run.length > 1) {
      runs.push(run);
    }
    run = [];
  };
  const finite = (p: Vec) => Number.isFinite(p[0]) && Number.isFinite(p[1]);
  const inside = (p: Vec) =>
    p[0] >= r.u0 && p[0] <= r.u1 && p[1] >= r.v0 && p[1] <= r.v1;
  if (points.length === 1 && finite(points[0]!) && inside(points[0]!)) {
    return [];
  }
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    if (!finite(a) || !finite(b)) {
      end();
      continue;
    }
    const seg = clipSegment(a, b, r);
    if (seg === null) {
      end();
      continue;
    }
    const [p, q] = seg;
    const last = run.at(-1);
    if (last === undefined || last[0] !== p[0] || last[1] !== p[1]) {
      end();
      run.push(p);
    }
    run.push(q);
    // Leaving through an edge ends the piece here.
    if (q[0] !== b[0] || q[1] !== b[1]) {
      end();
    }
  }
  end();
  return runs;
}

/** A segment clipped to a rectangle, or null if none of it is inside. */
function clipSegment(a: Vec, b: Vec, r: Rect): [Vec, Vec] | null {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  let t0 = 0;
  let t1 = 1;
  for (const [p, q] of [
    [-dx, a[0] - r.u0],
    [dx, r.u1 - a[0]],
    [-dy, a[1] - r.v0],
    [dy, r.v1 - a[1]],
  ] as const) {
    if (p === 0) {
      if (q < 0) {
        return null;
      }
      continue;
    }
    const t = q / p;
    if (p < 0) {
      t0 = Math.max(t0, t);
    } else {
      t1 = Math.min(t1, t);
    }
  }
  if (t0 > t1) {
    return null;
  }
  return [
    t0 === 0 ? a : [a[0] + dx * t0, a[1] + dy * t0],
    t1 === 1 ? b : [a[0] + dx * t1, a[1] + dy * t1],
  ];
}

/**
 * Pieces of a curve as one path: smooth through the samples, its
 * control points held inside the rectangle so a spline between two
 * samples near an edge cannot bulge past it, or straight between them
 * for data, which is drawn as given.
 */
export function piecesPath(
  runs: readonly Vec[][],
  r: Rect,
  smooth: boolean,
): Path {
  return runs.flatMap((run) => {
    if (!smooth) {
      return P.polyline(run);
    }
    return P.smooth(run).map((sub) => ({
      closed: sub.closed,
      pts: sub.pts.map((c, i) =>
        i % 2 === 0
          ? Math.min(r.u1, Math.max(r.u0, c))
          : Math.min(r.v1, Math.max(r.v0, c)),
      ),
    }));
  });
}

/**
 * A curve in its parameter: the point at each sample of t from `from`
 * to `to`, on the grid of the whole range of t, in axis space.
 */
export function parametricPoints(
  at: (t: number) => Vec,
  range: readonly [number, number],
  from: number,
  to: number,
  samples: number,
): Vec[] {
  return gridSamples(
    Math.max(Math.min(...range), from),
    Math.min(Math.max(...range), to),
    samples,
    [Math.min(...range), Math.max(...range)],
  ).map(at);
}

/**
 * A step function over [a, b] in axis space, flat between its jumps
 * and rising or falling straight at each: wherever two samples differ,
 * bisection finds the jump between them, so a counting function steps
 * exactly at its primes. A jump closer to the next than a sample's
 * width merges with it.
 */
export function stepPoints(
  f: (u: number) => number,
  a: number,
  b: number,
  samples: number,
  grid: readonly [number, number],
): Vec[] {
  const us = gridSamples(a, b, samples, grid);
  const out: Vec[] = [];
  let prev: Vec | undefined;
  for (const u of us) {
    const y = f(u);
    if (prev !== undefined && Number.isFinite(prev[1]) && y !== prev[1]) {
      let lo = prev[0];
      let hi = u;
      for (
        let i = 0;
        i < 48 && hi - lo > 1e-12 * Math.max(1, Math.abs(hi));
        i++
      ) {
        const mid = (lo + hi) / 2;
        if (f(mid) === prev[1]) {
          lo = mid;
        } else {
          hi = mid;
        }
      }
      if (Number.isFinite(y)) {
        out.push([hi, prev[1]], [hi, y]);
      } else {
        out.push([hi, prev[1]], [NaN, NaN]);
      }
    }
    out.push([u, y]);
    prev = [u, y];
  }
  return out;
}

/**
 * A series of data points as a step function: each value holds until
 * the next point's x, then the line rises or falls to it, as a count
 * does.
 */
export function stepData(points: readonly Vec[]): Vec[] {
  const out: Vec[] = [];
  points.forEach((p, i) => {
    const prev = points[i - 1];
    if (prev !== undefined) {
      out.push([p[0], prev[1]]);
    }
    out.push(p);
  });
  return out;
}

// ----- Regions -------------------------------------------------------------

/**
 * One limit of a shaded region: a number, a formula in x, or a series
 * of [x, y] points joined by straight lines.
 */
export type Bound = number | string | readonly (readonly [number, number])[];

export interface RegionSpec {
  readonly x?: readonly [number, number] | undefined;
  readonly y?: readonly [number, number] | undefined;
  readonly between?: readonly [Bound, Bound] | undefined;
  readonly above?: Bound | undefined;
  readonly below?: Bound | undefined;
}

/** A limit as a function of u, in axis space, and whether it varies. */
interface Limit {
  readonly at: (u: number) => number;
  readonly varies: boolean;
}

/**
 * A bound as a function of u in axis space. A string that is a number,
 * such as "0", is constant like the number itself.
 */
function limitOf(
  b: Bound,
  space: PlotSpace,
  params: Readonly<Record<string, Value>>,
  where: string,
): Limit {
  if (typeof b === "number" || (typeof b === "string" && isNumeral(b))) {
    // Zero or less lies below all of a log axis, so above it is all of
    // the plot and below it none.
    const n = Number(b);
    const v = space.ys.log && n <= 0 ? -Infinity : space.ys.to(n);
    return { at: () => v, varies: false };
  }
  if (typeof b === "string") {
    const f = numeric(formula(b, "x", params, where));
    return { at: (u) => space.ys.to(f(space.xs.from(u))), varies: true };
  }
  const pts = b
    .map(([x, y]): Vec => [space.xs.to(x), space.ys.to(y)])
    .filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))
    .sort((p, q) => p[0] - q[0]);
  return { at: (u) => interpolate(pts, u), varies: true };
}

function isNumeral(s: string): boolean {
  return s.trim() !== "" && Number.isFinite(Number(s));
}

/** A series' value at u, joining its points straight; NaN outside it. */
function interpolate(pts: readonly Vec[], u: number): number {
  if (pts.length === 0 || u < pts[0]![0] || u > pts.at(-1)![0]) {
    return NaN;
  }
  let lo = 0;
  let hi = pts.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (pts[mid]![0] <= u) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const a = pts[lo]!;
  const b = pts[hi]!;
  return b[0] === a[0]
    ? b[1]
    : a[1] + ((b[1] - a[1]) * (u - a[0])) / (b[0] - a[0]);
}

/**
 * The polygons of a region in axis space: where every limit it names
 * holds at once, inside the plot. "x" and "y" bound it to a strip or a
 * band, "above" and "below" to one side of a value or a curve, and
 * "between" to whichever of two lies between them. It is built from
 * vertical slices, so it fills between curves exactly at each sample,
 * and it splits where its limits cross, a piece on each side.
 */
export function regionPolygons(
  spec: RegionSpec,
  space: PlotSpace,
  params: Readonly<Record<string, Value>>,
  samples: number,
  where: string,
): Vec[][] {
  const r = rectOf(space);
  const lows: Limit[] = [];
  const highs: Limit[] = [];
  if (spec.y !== undefined) {
    const a = space.ys.to(Math.min(...spec.y));
    const b = space.ys.to(Math.max(...spec.y));
    lows.push({ at: () => a, varies: false });
    highs.push({ at: () => b, varies: false });
  }
  if (spec.above !== undefined) {
    lows.push(limitOf(spec.above, space, params, `${where}.above`));
  }
  if (spec.below !== undefined) {
    highs.push(limitOf(spec.below, space, params, `${where}.below`));
  }
  if (spec.between !== undefined) {
    const f = limitOf(spec.between[0], space, params, `${where}.between[0]`);
    const g = limitOf(spec.between[1], space, params, `${where}.between[1]`);
    const varies = f.varies || g.varies;
    lows.push({ at: (u) => Math.min(f.at(u), g.at(u)), varies });
    highs.push({ at: (u) => Math.max(f.at(u), g.at(u)), varies });
  }
  let a = r.u0;
  let b = r.u1;
  if (spec.x !== undefined) {
    const xa = space.xs.to(Math.min(...spec.x));
    const xb = space.xs.to(Math.max(...spec.x));
    // The part of a log axis at or below zero is not on it.
    a = Math.max(a, Number.isNaN(xa) ? -Infinity : xa);
    b = Math.min(b, xb);
  }
  if (!(b > a)) {
    return [];
  }
  const varies = [...lows, ...highs].some((l) => l.varies);
  const us = varies ? gridSamples(a, b, samples, [r.u0, r.u1]) : [a, b];
  const lowAt = (u: number) =>
    lows.reduce((m, l) => Math.max(m, l.at(u)), r.v0);
  const highAt = (u: number) =>
    highs.reduce((m, l) => Math.min(m, l.at(u)), r.v1);
  const pieces: Vec[][] = [];
  let top: Vec[] = [];
  let bottom: Vec[] = [];
  const close = () => {
    if (top.length > 1) {
      pieces.push([...top, ...bottom.reverse()]);
    }
    top = [];
    bottom = [];
  };
  let prev: { u: number; lo: number; hi: number } | undefined;
  for (const u of us) {
    const lo = lowAt(u);
    const hi = highAt(u);
    const open = Number.isFinite(lo) && Number.isFinite(hi) && hi > lo;
    const wasOpen =
      prev !== undefined &&
      Number.isFinite(prev.lo) &&
      Number.isFinite(prev.hi) &&
      prev.hi > prev.lo;
    // Where the limits cross between two samples, the piece closes to
    // a point there, found along the straight line between them.
    if (
      prev !== undefined &&
      open !== wasOpen &&
      Number.isFinite(lo) &&
      Number.isFinite(hi) &&
      Number.isFinite(prev.lo) &&
      Number.isFinite(prev.hi)
    ) {
      const d0 = prev.hi - prev.lo;
      const d1 = hi - lo;
      const t = d0 === d1 ? 0.5 : d0 / (d0 - d1);
      const uc = prev.u + (u - prev.u) * t;
      const vc = prev.lo + (lo - prev.lo) * t;
      top.push([uc, vc]);
      bottom.push([uc, vc]);
      if (wasOpen) {
        close();
      }
    } else if (!open && wasOpen) {
      close();
    }
    if (open) {
      top.push([u, hi]);
      bottom.push([u, lo]);
    }
    prev = { u, lo, hi };
  }
  close();
  return pieces;
}

/** A polygon's signed area and centroid, by the shoelace formula. */
export function centroid(poly: readonly Vec[]): { area: number; at: Vec } {
  let a = 0;
  let cx = 0;
  let cy = 0;
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length]!;
    const c = p[0] * q[1] - q[0] * p[1];
    a += c;
    cx += (p[0] + q[0]) * c;
    cy += (p[1] + q[1]) * c;
  });
  if (Math.abs(a) < 1e-12) {
    const n = poly.length || 1;
    return {
      area: 0,
      at: [
        poly.reduce((s, p) => s + p[0], 0) / n,
        poly.reduce((s, p) => s + p[1], 0) / n,
      ],
    };
  }
  return { area: a / 2, at: [cx / (3 * a), cy / (3 * a)] };
}

// ----- What a Plot draws from its props -------------------------------------

/** The most points a series may have, and samples a curve may take. */
export const MAX_DATA = 10000;
export const MAX_SAMPLES = 5000;

const pointSchema = z.tuple([z.number(), z.number()]);

/**
 * One curve of a Plot: a formula in x ("f"), a curve in a parameter
 * ("x" and "y", or "xy", in t over "t"), or a series of points ("data").
 */
export const plotCurve = z.object({
  /** What a point names to sit on it: "on": "cooling". */
  name: z.string().optional(),
  f: z.string().optional(),
  x: z.string().optional(),
  y: z.string().optional(),
  xy: z.string().optional(),
  t: pointSchema.optional(),
  data: z.array(pointSchema).max(MAX_DATA).optional(),
  color: z.string().optional(),
  /** Draws it only from this x on, or for a curve in t, this t. */
  from: z.number().optional(),
  /** Draws it only up to this x, or for a curve in t, this t. */
  to: z.number().optional(),
  dash: z.array(z.number().positive()).optional(),
  width: z.number().positive().optional(),
  /** Text placed at the curve's visible end, in its color. */
  label: z.string().optional(),
  /** The side of the end the label takes; else the clearest. */
  labelSide: z.enum(["right", "left", "above", "below"]).optional(),
  /** A place of the label's own, in the plot's x and y. */
  labelAt: pointSchema.optional(),
  /** Flat between jumps, rising or falling straight at each. */
  steps: z.boolean().optional(),
  /** A dot at each point of a series: true, or the dots' radius. */
  dots: z.union([z.boolean(), z.number().positive()]).optional(),
  /** False draws a series as its dots alone. */
  line: z.boolean().optional(),
  samples: z.number().int().min(2).max(MAX_SAMPLES).optional(),
});

export type PlotCurve = z.infer<typeof plotCurve>;

const boundSchema = z.union([z.number(), z.string(), z.array(pointSchema)]);

/** A shaded region of a Plot, in the plot's own x and y. */
export const plotRegion = z.object({
  x: pointSchema.optional(),
  y: pointSchema.optional(),
  between: z.tuple([boundSchema, boundSchema]).optional(),
  above: boundSchema.optional(),
  below: boundSchema.optional(),
  color: z.string().default("blue"),
  opacity: z.number().min(0).max(1).default(0.25),
  label: z.string().optional(),
  /** Where the label goes, in the plot's x and y; else the middle. */
  labelAt: pointSchema.optional(),
});

export type PlotRegion = z.infer<typeof plotRegion>;

/** What one curve entry is, from the fields it gives. */
type CurveKind = "formula" | "parametric" | "data";

function kindOf(c: PlotCurve, where: string): CurveKind {
  const given = [
    c.f !== undefined ? "formula" : null,
    c.xy !== undefined || c.x !== undefined || c.y !== undefined
      ? "parametric"
      : null,
    c.data !== undefined ? "data" : null,
  ].filter((k): k is CurveKind => k !== null);
  if (given.length !== 1) {
    throw new RenderError(
      `${where} ${given.length === 0 ? "draws nothing" : `mixes ${given.join(" and ")}`}; give one of "f" (a formula in x), "x" and "y" or "xy" (formulas in t, with "t": [from, to]), or "data" (a list of [x, y] points)`,
      "f",
    );
  }
  return given[0]!;
}

/** What a Plot passes to each of its curves. */
export interface CurveContext {
  readonly space: PlotSpace;
  readonly params: Readonly<Record<string, Value>>;
  /** The plot's own from and to, in x. */
  readonly from: number | undefined;
  readonly to: number | undefined;
  readonly color: string;
}

/**
 * Whether an entry is a plain formula in x, which a Plot draws as it
 * always has, through its axes' `plot`.
 */
export function isPlainFormula(c: PlotCurve): boolean {
  return (
    c.f !== undefined &&
    c.steps !== true &&
    c.x === undefined &&
    c.y === undefined &&
    c.xy === undefined &&
    c.data === undefined
  );
}

/**
 * A curve that is not a plain formula, in the scene: its line keyed
 * `f<i>`, and a series' dots, if any, in a group keyed `f<i>-dots`.
 */
export function drawCurve(
  c: PlotCurve,
  i: number,
  where: string,
  cx: CurveContext,
): { curve: PathElement; dots: GroupElement | null } {
  const { space } = cx;
  const r = rectOf(space);
  const style = {
    key: `f${i}`,
    color: cx.color,
    width: c.width ?? 0.05,
    ...(c.dash === undefined ? {} : { dash: c.dash }),
  };
  const kind = kindOf(c, where);
  // The part of x a curve in x may show: the plot's, narrowed by its
  // own from and to, or the plot's.
  const from = c.from ?? cx.from;
  const to = c.to ?? cx.to;
  const lowU = from === undefined ? r.u0 : space.xs.to(from);
  const highU = to === undefined ? r.u1 : space.xs.to(to);
  const shown: Rect = {
    ...r,
    u0: Math.max(r.u0, Number.isNaN(lowU) ? -Infinity : lowU),
    u1: Math.min(r.u1, highU),
  };
  let runs: Vec[][] = [];
  let smooth = true;
  let dots: Vec[] = [];
  if (kind === "formula") {
    const f = numeric(formula(c.f!, "x", cx.params, `${where}.f`));
    const pts = stepPoints(
      (u) => space.ys.to(f(space.xs.from(u))),
      shown.u0,
      shown.u1,
      c.samples ?? 400,
      [r.u0, r.u1],
    );
    runs = clipPolyline(pts, r);
    smooth = false;
  } else if (kind === "parametric") {
    if (c.t === undefined) {
      throw new RenderError(
        `${where} is a curve in t: give "t": [from, to], the values of t it runs over, such as [0, 6.283]`,
        "f",
      );
    }
    const at = parametric(c, where, cx.params);
    const pts = parametricPoints(
      (t) => {
        const [x, y] = at(t);
        return [space.xs.to(x), space.ys.to(y)];
      },
      c.t,
      c.from ?? -Infinity,
      c.to ?? Infinity,
      c.samples ?? 400,
    );
    runs = clipPolyline(pts, r);
  } else {
    const data = c.data!;
    const series = c.steps === true ? stepData(data) : data;
    const mapped = series.map(([x, y]): Vec => [
      space.xs.to(x),
      space.ys.to(y),
    ]);
    runs = c.line === false ? [] : clipPolyline(mapped, shown);
    smooth = false;
    if (c.dots !== undefined && c.dots !== false) {
      dots = data
        .map(([x, y]): Vec => [space.xs.to(x), space.ys.to(y)])
        .filter(
          ([u, v]) =>
            u >= shown.u0 && u <= shown.u1 && v >= shown.v0 && v <= shown.v1,
        );
    }
  }
  const curve = path(
    P.transformPath(piecesPath(runs, r, smooth), space.matrix),
    style,
  );
  if (dots.length === 0) {
    return { curve, dots: null };
  }
  const radius = typeof c.dots === "number" ? c.dots : 0.05;
  return {
    curve,
    dots: group(
      { key: `f${i}-dots` },
      dots.map(([u, v], j) =>
        circle(radius, {
          key: `d${j}`,
          at: apply(space.matrix, u, v),
          fill: cx.color,
          stroke: null,
        }),
      ),
    ),
  };
}

/**
 * A curve in t as a function to its data point. A formula that fails
 * at the start of its range fails the node with its own message, since
 * it would fail everywhere; one that fails only at some t leaves a gap.
 */
function parametric(
  c: PlotCurve,
  where: string,
  params: Readonly<Record<string, Value>>,
): (t: number) => Vec {
  let at: (t: number) => Value;
  if (c.xy !== undefined) {
    if (c.x !== undefined || c.y !== undefined) {
      throw new RenderError(
        `${where} gives both "xy" and "x" or "y"; give "xy" (a point) or "x" and "y" (two numbers)`,
        "f",
      );
    }
    at = formula(c.xy, "t", params, `${where}.xy`);
  } else {
    if (c.x === undefined || c.y === undefined) {
      throw new RenderError(
        `${where} gives "${c.x === undefined ? "y" : "x"}" alone; a curve in t needs both "x" and "y", or a point "xy"`,
        "f",
      );
    }
    const fx = formula(c.x, "t", params, `${where}.x`);
    const fy = formula(c.y, "t", params, `${where}.y`);
    at = (t) => [fx(t), fy(t)];
  }
  const t0 = c.t![0];
  let probe: Value;
  try {
    probe = at(t0);
  } catch (err) {
    throw new RenderError(
      `${where} at t = ${t0}: ${err instanceof Error ? err.message : String(err)}`,
      "f",
    );
  }
  if (
    !Array.isArray(probe) ||
    probe.length !== 2 ||
    probe.some((v) => typeof v !== "number")
  ) {
    throw new RenderError(
      `${where} gives ${describe(probe)} at t = ${t0}, not a point [x, y]${c.xy !== undefined ? '; "xy" is a formula for a point, such as "[cos(t), sin(t)]"' : ""}`,
      "f",
    );
  }
  return (t) => {
    try {
      const v = at(t);
      return Array.isArray(v) &&
        typeof v[0] === "number" &&
        typeof v[1] === "number"
        ? [v[0], v[1]]
        : [NaN, NaN];
    } catch {
      return [NaN, NaN];
    }
  };
}

/**
 * A Plot's regions, in the scene, each a group keyed by its name: its
 * pieces filled in its color, and its label. A region that names no
 * limit shades the whole plot, which is rarely meant, so it warns.
 */
export function drawRegions(
  regions: Readonly<Record<string, PlotRegion>>,
  space: PlotSpace,
  ctx: RenderContext,
): GroupElement {
  const out: Element[] = [];
  for (const [name, spec] of Object.entries(regions)) {
    const where = `regions.${name}`;
    if (
      spec.x === undefined &&
      spec.y === undefined &&
      spec.between === undefined &&
      spec.above === undefined &&
      spec.below === undefined
    ) {
      ctx.warn(
        `${where} gives no limits, so it shades the whole plot; give "x": [a, b] for a strip, "y" for a band, "above" or "below" a value or a curve, or "between" two`,
        "regions",
      );
    }
    const pieces = regionPolygons(spec, space, ctx.params, 240, where);
    const children: Element[] = pieces.map((poly, k) =>
      polygon(
        poly.map(([u, v]) => apply(space.matrix, u, v)),
        {
          key: `p${k}`,
          fill: spec.color,
          stroke: null,
          opacity: spec.opacity,
        },
      ),
    );
    if (spec.label !== undefined && pieces.length > 0) {
      const largest = pieces
        .map((poly) => centroid(poly))
        .reduce((a, b) => (Math.abs(b.area) > Math.abs(a.area) ? b : a));
      const at =
        spec.labelAt !== undefined
          ? space.map(spec.labelAt[0], spec.labelAt[1])
          : apply(space.matrix, largest.at[0], largest.at[1]);
      children.push(
        text(spec.label, {
          key: "label",
          at,
          size: 0.3,
          color: spec.color,
          align: "center",
          valign: "middle",
        }),
      );
    }
    out.push(group({ key: name }, children));
  }
  return group({ key: "regions" }, out);
}

// ----- Reading a curve at x -------------------------------------------------

/**
 * Where the curve named `name` is at x, as drawn: a formula's value,
 * or a series read straight between its points along the plot's axes,
 * which on a log axis is straight in the log, as the line is drawn.
 * NaN where the curve is not drawn at x, as past a series' ends; a
 * string, for the author, where it cannot be read at all.
 */
export function curveAt(
  entries: readonly PlotCurve[],
  name: string,
  x: number,
  space: PlotSpace,
  params: Readonly<Record<string, Value>>,
): number | string {
  const index = entries.findIndex((c) => c.name === name);
  const c = entries[index];
  if (c === undefined) {
    const names = entries.flatMap((e) =>
      e.name === undefined ? [] : [`"${e.name}"`],
    );
    return names.length === 0
      ? `no curve is named "${name}"; give the curve a "name", such as {"name": "${name}", "data": […]}`
      : `no curve is named "${name}"; the curves named are ${names.join(", ")}`;
  }
  const where = entries.length > 1 ? `f[${index}]` : "f";
  if (c.data !== undefined) {
    return readSeries(c.data, x, {
      xLog: space.xs.log,
      yLog: space.ys.log,
      beyond: "none",
      ...(c.steps === true ? { steps: true } : {}),
    });
  }
  if (c.f !== undefined) {
    return numeric(formula(c.f, "x", params, `${where}.f`))(x);
  }
  return `curve "${name}" is a curve in t, which may pass one x many times; a point sits on a curve in x, a formula "f" or a series "data"`;
}

// ----- Asymptotes -----------------------------------------------------------

/** A line a curve approaches, at a value of x or of y. */
export const plotAsymptote = z.object({
  x: z.number().optional(),
  y: z.number().optional(),
  label: z.string().optional(),
  color: z.string().default("gray-light"),
  dash: z.array(z.number().positive()).default([0.14, 0.1]),
  width: z.number().positive().default(0.035),
  name: z.string().optional(),
});

export type PlotAsymptote = z.infer<typeof plotAsymptote>;

/**
 * How far past the plot's edge an asymptote off its range is drawn:
 * clear of a bottom axis's numbers, with room for the break between.
 */
export const BEYOND = 0.8;

/** The size of an asymptote's or a bar's label. */
const LABEL_SIZE = 0.28;

/** What a Plot passes to draw what it lays over its axes. */
export interface OverContext {
  readonly space: PlotSpace;
  readonly width: number;
  readonly height: number;
  /** Where the axes cross, in the plot's own x and y. */
  readonly ax: number;
  readonly ay: number;
  readonly numbers: boolean;
  readonly ctx: RenderContext;
}

/**
 * A Plot's asymptotes, each a group keyed by its name or a0, a1, …: a
 * dashed line across the plot at its value, labeled at its end. One
 * off the range, as a floor far below a curve that falls toward it, is
 * drawn just past the plot's edge, with the axis carried out to it
 * across a break, so the reader sees that it lies beyond the scale.
 */
export function drawAsymptotes(
  list: readonly PlotAsymptote[],
  o: OverContext,
): GroupElement {
  const { space, ctx } = o;
  const out: Element[] = [];
  list.forEach((a, i) => {
    const where = `asymptotes[${i}]`;
    if ((a.x === undefined) === (a.y === undefined)) {
      throw new RenderError(
        `${where} gives ${a.x === undefined ? "neither" : "both"} "x" and "y"; give "y": -400 for a level a curve falls toward, or "x": 0 for a value it rises without bound at`,
        "asymptotes",
      );
    }
    const vertical = a.x !== undefined;
    const value = (a.x ?? a.y)!;
    const scale = vertical ? space.xs : space.ys;
    const [lo, hi] = vertical ? space.u : space.v;
    const t = scale.to(value);
    if (Number.isNaN(t)) {
      ctx.warn(
        `${where} at ${vertical ? "x" : "y"} = ${value} has no place on a log axis, which holds only values above 0, so it is not drawn`,
        "asymptotes",
      );
      return;
    }
    // Where it falls, in scene units from the plot's middle along the
    // axis it crosses: within the edges when in range, else just past
    // the nearer one.
    const extent = vertical ? o.width : o.height;
    const length = vertical ? o.height : o.width;
    const share = (t - lo) / (hi - lo);
    const inside = share >= -1e-9 && share <= 1 + 1e-9;
    const along = inside
      ? share * extent - extent / 2
      : share < 0
        ? -extent / 2 - BEYOND
        : extent / 2 + BEYOND;
    const pt = (s: number): Vec => (vertical ? [along, s] : [s, along]);
    const children: Element[] = [
      line(pt(-length / 2), pt(length / 2), {
        key: "line",
        color: a.color,
        width: a.width,
        dash: a.dash,
      }),
    ];
    if (!inside) {
      children.push(breakTo(along, vertical, o, value));
    }
    if (a.label !== undefined) {
      children.push(
        text(a.label, {
          key: "label",
          at: pt(length / 2 + 0.12),
          size: LABEL_SIZE,
          color: a.color,
          align: vertical ? "center" : "left",
          valign: vertical ? "bottom" : "middle",
        }),
      );
    }
    out.push(group({ key: a.name ?? `a${i}` }, children));
  });
  return group({ key: "asymptotes" }, out);
}

/**
 * The axis carried past the plot's edge to an asymptote off its range,
 * at `along`: a line broken halfway, two strokes across the break, and
 * a tick at the asymptote with its number.
 */
function breakTo(
  along: number,
  vertical: boolean,
  o: OverContext,
  value: number,
): GroupElement {
  const { space } = o;
  // The axis carried out: the x axis, at its height, for an asymptote
  // in x; the y axis, where it crosses, for one in y.
  const across = vertical
    ? space.map(space.x[0], o.ay)[1]
    : space.map(o.ax, space.y[0])[0];
  const side = Math.sign(along);
  const edge = (side * (vertical ? o.width : o.height)) / 2;
  const mid = (edge + along) / 2;
  const gap = 0.07;
  const pt = (s: number, u: number): Vec => (vertical ? [s, u] : [u, s]);
  const slash = (s: number, key: string): PathElement =>
    line(pt(s - 0.06, across - 0.12), pt(s + 0.06, across + 0.12), {
      key,
      width: 0.03,
    });
  const children: Element[] = [
    line(pt(edge, across), pt(mid - side * gap, across), {
      key: "rest",
      width: 0.03,
    }),
    line(pt(mid + side * gap, across), pt(along, across), {
      key: "on",
      width: 0.03,
    }),
    group({ key: "break" }, [slash(mid - gap, "s0"), slash(mid + gap, "s1")]),
    line(pt(along, across - 0.08), pt(along, across + 0.08), {
      key: "tick",
      width: 0.025,
    }),
  ];
  if (o.numbers) {
    const scale = vertical ? space.xs : space.ys;
    children.push(
      text(scale.log ? logLabel(value) : String(Number(value.toPrecision(6))), {
        key: "number",
        size: 0.26,
        at: vertical ? [along, across - 0.16] : [across - 0.16, along],
        align: vertical ? "center" : "right",
        valign: vertical ? "top" : "middle",
      }),
    );
  }
  return group({ key: "axis", color: "gray-light" }, children);
}

// ----- Bars -----------------------------------------------------------------

/**
 * A bar on a Plot's axes: across from the y axis at a "y", or up from
 * the x axis at an "x", "to" a value, from "from" or else the axis.
 */
export const plotBar = z.object({
  x: z.number().optional(),
  y: z.number().optional(),
  to: z.number(),
  from: z.number().optional(),
  /** How thick it is, in scene units. */
  width: z.number().positive().default(0.4),
  color: z.string().default("blue"),
  label: z.string().optional(),
  name: z.string().optional(),
});

export type PlotBar = z.infer<typeof plotBar>;

/**
 * A Plot's bars, each a group keyed by its name or b0, b1, …, holding
 * its "bar" and its "label". A bar starts at the axis it rises from,
 * which on a log axis is the low end of the range, since 0 has no
 * place there: a duration ladder of weeks, years and billions of years
 * is bars from the left end of a log axis of time. A bar past the
 * range is cut at the edge, and says so.
 */
export function drawBars(
  bars: readonly PlotBar[],
  o: OverContext,
): GroupElement {
  const { space, ctx } = o;
  const out: Element[] = [];
  bars.forEach((b, i) => {
    const where = `bars[${i}]`;
    if ((b.x === undefined) === (b.y === undefined)) {
      throw new RenderError(
        `${where} gives ${b.x === undefined ? "neither" : "both"} "x" and "y"; give "y": 2 for a bar across at that height, running along x to "to", or "x": 2 for one rising there along y to "to"`,
        "bars",
      );
    }
    const across = b.y !== undefined;
    const scale = across ? space.xs : space.ys;
    const range = across ? space.x : space.y;
    const lo = Math.min(...range);
    const hi = Math.max(...range);
    const base = b.from ?? (scale.log ? lo : lo <= 0 && 0 <= hi ? 0 : lo);
    const clip = (v: number) => Math.min(hi, Math.max(lo, v));
    const slack = 1e-9 * (hi - lo);
    if (b.to > hi + slack || b.to < lo - slack) {
      ctx.warn(
        `${where}${b.label === undefined ? "" : ` "${b.label}"`} runs to ${b.to}, past the plot's ${across ? "x" : "y"} range of ${range[0]} to ${range[1]}, so it is cut at the edge; widen "${across ? "x" : "y"}" to hold it`,
        "bars",
      );
    }
    const at = (b.y ?? b.x)!;
    const p0 = across ? space.map(clip(base), at) : space.map(at, clip(base));
    const p1 = across ? space.map(clip(b.to), at) : space.map(at, clip(b.to));
    const half = b.width / 2;
    const corners: Vec[] = across
      ? [
          [p0[0], p0[1] - half],
          [p1[0], p1[1] - half],
          [p1[0], p1[1] + half],
          [p0[0], p0[1] + half],
        ]
      : [
          [p0[0] - half, p0[1]],
          [p1[0] - half, p1[1]],
          [p1[0] + half, p1[1]],
          [p0[0] + half, p0[1]],
        ];
    const children: Element[] = [
      polygon(corners, {
        key: "bar",
        // A tint, as Bar fills its bars, so a label over it reads.
        fill: mix(b.color, PALETTE.background!, 0.7),
        color: b.color,
        width: 0.025,
      }),
    ];
    if (b.label !== undefined) {
      const sign = Math.sign(across ? p1[0] - p0[0] : p1[1] - p0[1]) || 1;
      children.push(
        text(b.label, {
          key: "label",
          size: LABEL_SIZE,
          at: across
            ? [p1[0] + 0.12 * sign, p1[1]]
            : [p1[0], p1[1] + 0.1 * sign],
          align: across ? (sign > 0 ? "left" : "right") : "center",
          valign: across ? "middle" : sign > 0 ? "bottom" : "top",
        }),
      );
    }
    out.push(group({ key: b.name ?? `b${i}` }, children));
  });
  return group({ key: "bars" }, out);
}
