/**
 * Paths as lists of cubic Bézier subpaths.
 *
 * Every curve the runtime draws is reduced to cubics. One representation
 * serves bounds, transforms, drawing a stroke on progressively, and
 * morphing one outline into another.
 */

import type { Box, Matrix, Vec } from "./geometry.ts";
import { EMPTY_BOX, apply, settle, union } from "./geometry.ts";
import * as libm from "./libm.ts";

/**
 * One connected run of cubic segments. `pts` holds the start point
 * followed by three points (two controls and an end) per segment:
 * `[x0, y0, c1x, c1y, c2x, c2y, x1, y1, ...]`.
 */
export interface Subpath {
  readonly closed: boolean;
  readonly pts: readonly number[];
}

export type Path = readonly Subpath[];

export function segmentCount(sub: Subpath): number {
  return (sub.pts.length - 2) / 6;
}

/** Maps every point of a path through a matrix. */
export function transformPath(path: Path, m: Matrix): Path {
  return path.map((sub) => {
    const pts = new Array<number>(sub.pts.length);
    for (let i = 0; i < sub.pts.length; i += 2) {
      const [x, y] = apply(m, sub.pts[i]!, sub.pts[i + 1]!);
      pts[i] = x;
      pts[i + 1] = y;
    }
    return { closed: sub.closed, pts };
  });
}

/** The exact bounding box of a path, including the extremes of its curves. */
export function pathBounds(path: Path): Box {
  let box = EMPTY_BOX;
  for (const sub of path) {
    const p = sub.pts;
    box = union(box, { x0: p[0]!, y0: p[1]!, x1: p[0]!, y1: p[1]! });
    for (let i = 2; i + 5 < p.length; i += 6) {
      const x0 = p[i - 2]!;
      const y0 = p[i - 1]!;
      const x3 = p[i + 4]!;
      const y3 = p[i + 5]!;
      box = union(box, { x0: x3, y0: y3, x1: x3, y1: y3 });
      for (const t of cubicExtrema(x0, p[i]!, p[i + 2]!, x3)) {
        const x = cubicAt(x0, p[i]!, p[i + 2]!, x3, t);
        box = union(box, { x0: x, y0: box.y0, x1: x, y1: box.y1 });
      }
      for (const t of cubicExtrema(y0, p[i + 1]!, p[i + 3]!, y3)) {
        const y = cubicAt(y0, p[i + 1]!, p[i + 3]!, y3, t);
        box = union(box, { x0: box.x0, y0: y, x1: box.x1, y1: y });
      }
    }
  }
  return box;
}

function cubicAt(a: number, b: number, c: number, d: number, t: number) {
  const u = 1 - t;
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
}

/** Parameters in (0, 1) where a cubic's derivative vanishes. */
function cubicExtrema(a: number, b: number, c: number, d: number): number[] {
  // The derivative is a quadratic: A t^2 + B t + C.
  const A = -a + 3 * b - 3 * c + d;
  const B = 2 * (a - 2 * b + c);
  const C = b - a;
  const out: number[] = [];
  if (Math.abs(A) < 1e-12) {
    if (Math.abs(B) > 1e-12) {
      out.push(-C / B);
    }
  } else {
    const disc = B * B - 4 * A * C;
    if (disc >= 0) {
      const r = Math.sqrt(disc);
      out.push((-B + r) / (2 * A), (-B - r) / (2 * A));
    }
  }
  return out.filter((t) => t > 0 && t < 1);
}

// ----- Building paths -------------------------------------------------------

/** Accumulates subpaths from pen commands. */
export class PathBuilder {
  readonly #subs: Subpath[] = [];
  #pts: number[] | null = null;
  #x = 0;
  #y = 0;

  moveTo(x: number, y: number): this {
    this.#flush(false);
    this.#pts = [x, y];
    this.#x = x;
    this.#y = y;
    return this;
  }

  lineTo(x: number, y: number): this {
    const x0 = this.#x;
    const y0 = this.#y;
    return this.cubicTo(
      x0 + (x - x0) / 3,
      y0 + (y - y0) / 3,
      x0 + ((x - x0) * 2) / 3,
      y0 + ((y - y0) * 2) / 3,
      x,
      y,
    );
  }

  quadTo(cx: number, cy: number, x: number, y: number): this {
    const x0 = this.#x;
    const y0 = this.#y;
    return this.cubicTo(
      x0 + ((cx - x0) * 2) / 3,
      y0 + ((cy - y0) * 2) / 3,
      x + ((cx - x) * 2) / 3,
      y + ((cy - y) * 2) / 3,
      x,
      y,
    );
  }

  cubicTo(
    c1x: number,
    c1y: number,
    c2x: number,
    c2y: number,
    x: number,
    y: number,
  ): this {
    if (this.#pts === null) {
      this.#pts = [this.#x, this.#y];
    }
    this.#pts.push(c1x, c1y, c2x, c2y, x, y);
    this.#x = x;
    this.#y = y;
    return this;
  }

  /** Closes the current subpath with a straight segment back to its start. */
  close(): this {
    const pts = this.#pts;
    if (pts !== null) {
      const sx = pts[0]!;
      const sy = pts[1]!;
      if (pts.length === 2 || this.#x !== sx || this.#y !== sy) {
        this.lineTo(sx, sy);
      }
      this.#flush(true);
      this.#x = sx;
      this.#y = sy;
    }
    return this;
  }

  get current(): Vec {
    return [this.#x, this.#y];
  }

  build(): Path {
    this.#flush(false);
    return this.#subs;
  }

  #flush(closed: boolean): void {
    if (this.#pts !== null && this.#pts.length > 2) {
      this.#subs.push({ closed, pts: this.#pts });
    }
    this.#pts = null;
  }
}

/** A straight segment, or a polyline through every point. */
export function polyline(points: readonly Vec[], closed = false): Path {
  const b = new PathBuilder();
  points.forEach(([x, y], i) => (i === 0 ? b.moveTo(x, y) : b.lineTo(x, y)));
  if (closed) {
    b.close();
  }
  return b.build();
}

/** A rectangle from its lower-left corner, with optional rounded corners. */
export function rect(
  x: number,
  y: number,
  w: number,
  h: number,
  radius = 0,
): Path {
  const r = Math.max(0, Math.min(radius, Math.abs(w) / 2, Math.abs(h) / 2));
  if (r === 0) {
    return polyline(
      [
        [x, y],
        [x + w, y],
        [x + w, y + h],
        [x, y + h],
      ],
      true,
    );
  }
  const k = r * KAPPA;
  const b = new PathBuilder().moveTo(x + r, y);
  b.lineTo(x + w - r, y);
  b.cubicTo(x + w - r + k, y, x + w, y + r - k, x + w, y + r);
  b.lineTo(x + w, y + h - r);
  b.cubicTo(x + w, y + h - r + k, x + w - r + k, y + h, x + w - r, y + h);
  b.lineTo(x + r, y + h);
  b.cubicTo(x + r - k, y + h, x, y + h - r + k, x, y + h - r);
  b.lineTo(x, y + r);
  b.cubicTo(x, y + r - k, x + r - k, y, x + r, y);
  return b.close().build();
}

/** The control-point distance that best approximates a quarter circle. */
const KAPPA = 0.5522847498307936;

/**
 * An elliptical arc from angle `a0` to `a1` (radians, counter-clockwise
 * from +x), split into cubics of at most a quarter turn each.
 */
export function arcSegments(
  b: PathBuilder,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  a0: number,
  a1: number,
  move: boolean,
): void {
  const n = Math.max(1, Math.ceil(Math.abs(a1 - a0) / (Math.PI / 2) - 1e-9));
  const step = (a1 - a0) / n;
  const k = (4 / 3) * libm.tan(step / 4);
  if (move) {
    b.moveTo(cx + rx * libm.cos(a0), cy + ry * libm.sin(a0));
  } else {
    b.lineTo(cx + rx * libm.cos(a0), cy + ry * libm.sin(a0));
  }
  for (let i = 0; i < n; i++) {
    const t0 = a0 + i * step;
    const t1 = t0 + step;
    const c0 = libm.cos(t0);
    const s0 = libm.sin(t0);
    const c1 = libm.cos(t1);
    const s1 = libm.sin(t1);
    b.cubicTo(
      cx + rx * (c0 - k * s0),
      cy + ry * (s0 + k * c0),
      cx + rx * (c1 + k * s1),
      cy + ry * (s1 - k * c1),
      cx + rx * c1,
      cy + ry * s1,
    );
  }
}

export function arc(
  cx: number,
  cy: number,
  r: number,
  a0: number,
  a1: number,
): Path {
  const b = new PathBuilder();
  arcSegments(b, cx, cy, r, r, a0, a1, true);
  return b.build();
}

export function ellipse(cx: number, cy: number, rx: number, ry: number): Path {
  const b = new PathBuilder();
  arcSegments(b, cx, cy, rx, ry, 0, 2 * Math.PI, true);
  return b.close().build();
}

export function circle(cx: number, cy: number, r: number): Path {
  return ellipse(cx, cy, r, r);
}

/**
 * A line with the points dropped that lie within `tol` of the line
 * through their neighbors (Douglas and Peucker's simplification): a
 * curve sampled finely for its shape keeps only the points the eye can
 * tell apart, so the drawing a frame carries stays small. With `segment`,
 * a point is measured to the chord between them and not the line it
 * lies on, so a curve that comes back near where it set out keeps the
 * far end it would otherwise lose; Plant's drawings were measured on
 * the line.
 */
export function simplified(
  pts: readonly Vec[],
  tol: number,
  segment = false,
): Vec[] {
  const n = pts.length;
  if (n < 4) {
    return [...pts];
  }
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length > 0) {
    const [i0, i1] = stack.pop()!;
    const [ax, ay] = pts[i0]!;
    const [bx, by] = pts[i1]!;
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy);
    let worst = -1;
    let far = 0;
    for (let i = i0 + 1; i < i1; i++) {
      const [px, py] = pts[i]!;
      const t =
        len < 1e-12 || !segment
          ? 0
          : Math.min(
              1,
              Math.max(0, ((px - ax) * dx + (py - ay) * dy) / (len * len)),
            );
      const d =
        segment || len < 1e-12
          ? Math.hypot(px - ax - t * dx, py - ay - t * dy)
          : Math.abs((px - ax) * dy - (py - ay) * dx) / len;
      if (d > far) {
        far = d;
        worst = i;
      }
    }
    if (worst >= 0 && far > tol) {
      keep[worst] = 1;
      stack.push([i0, worst], [worst, i1]);
    }
  }
  return pts.filter((_, i) => keep[i] === 1);
}

/**
 * A closed outline's points with those dropped that lie within `tol` of
 * the chord between the points kept beside them (`simplified`, to the
 * chord), taken as two lines from its first point to the point farthest
 * from it and back, so that both ends of a sliver, a tooth or a spike,
 * are kept however narrow it is.
 */
export function simplifiedLoop(pts: readonly Vec[], tol: number): Vec[] {
  const n = pts.length;
  if (n < 4) {
    return [...pts];
  }
  const [x0, y0] = pts[0]!;
  let far = 0;
  let m = 0;
  for (let i = 1; i < n; i++) {
    const d = Math.hypot(pts[i]![0] - x0, pts[i]![1] - y0);
    if (d > far) {
      [far, m] = [d, i];
    }
  }
  const there = simplified(pts.slice(0, m + 1), tol, true);
  const back = simplified([...pts.slice(m), pts[0]!], tol, true);
  return [...there, ...back.slice(1, -1)];
}

/** Points a cubic is measured by, as a line through them. */
const SAMPLES = 12;

/**
 * A smooth curve through as few of the points as keep it within `tol` of
 * every one, as `smooth` draws it through them: the points kept are
 * Douglas and Peucker's to the chord (`simplified`), and more wherever
 * the curve through those passes further than `tol` from a point
 * between them.
 */

export function fitted(
  points: readonly Vec[],
  tol: number,
  closed = false,
): Path {
  // Copies, so a point listed twice is still told apart by where it is.
  const own = points.map(([x, y]): Vec => [x, y]);
  const at = new Map(own.map((p, i) => [p, i]));
  const keep = simplified(own, tol, true).map((p) => at.get(p)!);
  while (true) {
    const [d] = smooth(
      keep.map((i) => points[i]!),
      closed,
    );
    if (d === undefined || keep.length < 3) {
      break;
    }
    const more: number[] = [];
    for (let k = 0; k + 1 < keep.length; k++) {
      const [i, j] = [keep[k]!, keep[k + 1]!];
      if (j - i < 2) {
        continue;
      }
      const c = d.pts.slice(6 * k, 6 * k + 8);
      // The curve as a line through points along it, close enough that
      // a point's distance to the line is its distance to the curve.
      const line: Vec[] = Array.from({ length: SAMPLES + 1 }, (_, s) => {
        const t = s / SAMPLES;
        const u = 1 - t;
        const [w0, w1, w2, w3] = [
          u * u * u,
          3 * u * u * t,
          3 * u * t * t,
          t * t * t,
        ];
        return [
          w0 * c[0]! + w1 * c[2]! + w2 * c[4]! + w3 * c[6]!,
          w0 * c[1]! + w1 * c[3]! + w2 * c[5]! + w3 * c[7]!,
        ];
      });
      let [worst, far] = [-1, tol];
      for (let m = i + 1; m < j; m++) {
        const [px, py] = points[m]!;
        let off = Infinity;
        for (let s = 0; s < SAMPLES; s++) {
          const [a, b] = [line[s]!, line[s + 1]!];
          const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
          const l2 = dx * dx + dy * dy;
          const t =
            l2 < 1e-24
              ? 0
              : Math.min(
                  1,
                  Math.max(0, ((px - a[0]) * dx + (py - a[1]) * dy) / l2),
                );
          off = Math.min(
            off,
            Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy),
          );
        }
        if (off > far) {
          [worst, far] = [m, off];
        }
      }
      if (worst >= 0) {
        more.push(worst);
      }
    }
    if (more.length === 0) {
      break;
    }
    keep.push(...more);
    keep.sort((a, b) => a - b);
  }
  return smooth(
    keep.map((i) => points[i]!),
    closed,
  );
}

/**
 * A smooth curve through every point: a centripetal Catmull-Rom spline
 * converted to cubics. Centripetal parameterization never overshoots
 * into cusps or loops between close points.
 */
export function smooth(points: readonly Vec[], closed = false): Path {
  const n = points.length;
  if (n < 3) {
    return polyline(points, closed);
  }
  const at = (i: number): Vec =>
    closed
      ? points[((i % n) + n) % n]!
      : points[Math.max(0, Math.min(n - 1, i))]!;
  const b = new PathBuilder().moveTo(points[0]![0], points[0]![1]);
  const segments = closed ? n : n - 1;
  for (let i = 0; i < segments; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const d1 = Math.sqrt(Math.hypot(p1[0] - p0[0], p1[1] - p0[1])) || 1e-9;
    const d2 = Math.sqrt(Math.hypot(p2[0] - p1[0], p2[1] - p1[1])) || 1e-9;
    const d3 = Math.sqrt(Math.hypot(p3[0] - p2[0], p3[1] - p2[1])) || 1e-9;
    // Tangents of the centripetal spline, scaled for a Bézier segment.
    const t1x =
      (p1[0] - p0[0]) / d1 - (p2[0] - p0[0]) / (d1 + d2) + (p2[0] - p1[0]) / d2;
    const t1y =
      (p1[1] - p0[1]) / d1 - (p2[1] - p0[1]) / (d1 + d2) + (p2[1] - p1[1]) / d2;
    const t2x =
      (p2[0] - p1[0]) / d2 - (p3[0] - p1[0]) / (d2 + d3) + (p3[0] - p2[0]) / d3;
    const t2y =
      (p2[1] - p1[1]) / d2 - (p3[1] - p1[1]) / (d2 + d3) + (p3[1] - p2[1]) / d3;
    b.cubicTo(
      p1[0] + (t1x * d2) / 3,
      p1[1] + (t1y * d2) / 3,
      p2[0] - (t2x * d2) / 3,
      p2[1] - (t2y * d2) / 3,
      p2[0],
      p2[1],
    );
  }
  if (closed) {
    b.close();
  }
  return b.build();
}

export interface PlotOptions {
  /**
   * The range the samples are spaced across, `[x0, x1]` by default. A
   * graph drawn over part of a wider range samples on that range's grid,
   * so it keeps its shape as its end moves rather than shimmering.
   */
  readonly grid?: readonly [number, number];
  /**
   * Clips the graph to this range of y. A piece that leaves the range
   * stops exactly on the edge it crosses.
   */
  readonly y?: readonly [number, number];
}

/**
 * The graph of `f` over `[x0, x1]`, sampled densely enough to follow its
 * curvature and broken where `f` is not finite. Nothing is drawn when
 * `x1` is not past `x0`.
 */
export function plot(
  f: (x: number) => number,
  x0: number,
  x1: number,
  samples = 96,
  options: PlotOptions = {},
): Path {
  if (!(x1 > x0)) {
    return [];
  }
  const [lo, hi] = options.y ?? [-Infinity, Infinity];
  const inRange = (y: number) => Number.isFinite(y) && y >= lo && y <= hi;
  // Past an edge of the range, as opposed to a gap where f is undefined.
  const beyond = (y: number) =>
    options.y !== undefined && !Number.isNaN(y) && !inRange(y);
  const runs: Vec[][] = [];
  let run: Vec[] = [];
  let prev: Vec | undefined;
  for (const x of sampleXs(x0, x1, samples, options.grid ?? [x0, x1])) {
    const y = f(x);
    const p: Vec = [x, y];
    if (inRange(y)) {
      // Entering the range from beyond an edge: start on the edge.
      if (run.length === 0 && prev !== undefined && beyond(prev[1])) {
        run.push(edgeCrossing(f, p, prev, lo, hi));
      }
      run.push(p);
    } else if (run.length > 0) {
      // Leaving it: end on the edge. A gap in f just ends the piece.
      if (beyond(y)) {
        run.push(edgeCrossing(f, run.at(-1)!, p, lo, hi));
      }
      runs.push(run);
      run = [];
    }
    prev = p;
  }
  if (run.length > 0) {
    runs.push(run);
  }
  return runs.flatMap((r) => {
    const curve = smooth(r);
    if (options.y === undefined) {
      return curve;
    }
    // Every sample is in range, but the spline between two near an edge
    // may bulge past it. A cubic stays within the hull of its control
    // points, so holding those in range holds the curve.
    return curve.map((sub) => ({
      closed: sub.closed,
      pts: sub.pts.map((v, i) =>
        i % 2 === 1 ? Math.min(hi, Math.max(lo, v)) : v,
      ),
    }));
  });
}

/**
 * Where a plot samples `[x0, x1]`: both ends, and every point of the
 * grid of `samples` steps across `grid` that lies strictly between them.
 */
function sampleXs(
  x0: number,
  x1: number,
  samples: number,
  grid: readonly [number, number],
): number[] {
  const step = (grid[1] - grid[0]) / samples;
  if (!(step > 0) || !Number.isFinite(step)) {
    return [x0, x1];
  }
  const xs = [x0];
  // Points closer to an end than this would make a degenerate segment.
  const tiny = step * 1e-3;
  for (let k = Math.ceil((x0 - grid[0]) / step); k <= samples; k++) {
    const x = grid[0] + k * step;
    if (x >= x1 - tiny) {
      break;
    }
    if (x > x0 + tiny) {
      xs.push(x);
    }
  }
  xs.push(x1);
  return xs;
}

/**
 * The point between `inside`, whose y is in `[lo, hi]`, and `outside`,
 * beyond one of its edges, where `f` crosses that edge: found by
 * bisection, so the clipped graph ends on the edge, not short of it.
 */
function edgeCrossing(
  f: (x: number) => number,
  inside: Vec,
  outside: Vec,
  lo: number,
  hi: number,
): Vec {
  const edge = outside[1] > hi ? hi : lo;
  let a = inside[0];
  let b = outside[0];
  for (let i = 0; i < 30; i++) {
    const m = (a + b) / 2;
    const y = f(m);
    if (Number.isFinite(y) && y >= lo && y <= hi) {
      a = m;
    } else {
      b = m;
    }
  }
  return [(a + b) / 2, edge];
}

// ----- SVG path data --------------------------------------------------------

/**
 * Parses SVG path data into cubic subpaths. Arcs are converted to
 * cubics. With `flipY`, y is negated, which turns SVG's y-down glyph
 * outlines into scene space.
 */
export function parseSvgPath(d: string, flipY = false): Path {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g);
  if (tokens === null) {
    return [];
  }
  const b = new PathBuilder();
  let i = 0;
  let cmd = "";
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  // The last control point, for the smooth curve commands S and T.
  let lcx = 0;
  let lcy = 0;
  let lastCmd = "";
  const num = (): number => {
    const t = tokens[i++];
    // A command is one letter; "2.2e-16" is a number with an exponent.
    if (t === undefined || /^[a-zA-Z]$/.test(t)) {
      throw new SyntaxError(`path data: expected a number near "${t}"`);
    }
    return Number(t);
  };
  const Y = (v: number) => (flipY ? -v : v);
  while (i < tokens.length) {
    const t = tokens[i]!;
    if (/^[a-zA-Z]$/.test(t)) {
      cmd = t;
      i++;
    } else if (cmd === "") {
      throw new SyntaxError("path data must start with a command");
    }
    const rel = cmd === cmd.toLowerCase();
    const ox = rel ? x : 0;
    const oy = rel ? y : 0;
    switch (cmd.toUpperCase()) {
      case "M": {
        x = ox + num();
        y = oy + num();
        sx = x;
        sy = y;
        b.moveTo(x, Y(y));
        // Further coordinate pairs after a move are implicit line-tos.
        cmd = rel ? "l" : "L";
        lcx = x;
        lcy = y;
        break;
      }
      case "L": {
        x = ox + num();
        y = oy + num();
        b.lineTo(x, Y(y));
        lcx = x;
        lcy = y;
        break;
      }
      case "H": {
        x = (rel ? x : 0) + num();
        b.lineTo(x, Y(y));
        lcx = x;
        lcy = y;
        break;
      }
      case "V": {
        y = (rel ? y : 0) + num();
        b.lineTo(x, Y(y));
        lcx = x;
        lcy = y;
        break;
      }
      case "C": {
        const c1x = ox + num();
        const c1y = oy + num();
        const c2x = ox + num();
        const c2y = oy + num();
        x = ox + num();
        y = oy + num();
        b.cubicTo(c1x, Y(c1y), c2x, Y(c2y), x, Y(y));
        lcx = c2x;
        lcy = c2y;
        break;
      }
      case "S": {
        const smooth = /[CS]/i.test(lastCmd);
        const c1x = smooth ? 2 * x - lcx : x;
        const c1y = smooth ? 2 * y - lcy : y;
        const c2x = ox + num();
        const c2y = oy + num();
        x = ox + num();
        y = oy + num();
        b.cubicTo(c1x, Y(c1y), c2x, Y(c2y), x, Y(y));
        lcx = c2x;
        lcy = c2y;
        break;
      }
      case "Q": {
        const cx = ox + num();
        const cy = oy + num();
        x = ox + num();
        y = oy + num();
        b.quadTo(cx, Y(cy), x, Y(y));
        lcx = cx;
        lcy = cy;
        break;
      }
      case "T": {
        const smooth = /[QT]/i.test(lastCmd);
        const cx = smooth ? 2 * x - lcx : x;
        const cy = smooth ? 2 * y - lcy : y;
        x = ox + num();
        y = oy + num();
        b.quadTo(cx, Y(cy), x, Y(y));
        lcx = cx;
        lcy = cy;
        break;
      }
      case "A": {
        const rx = Math.abs(num());
        const ry = Math.abs(num());
        const phi = (num() * Math.PI) / 180;
        const large = num() !== 0;
        const sweep = num() !== 0;
        const x2 = ox + num();
        const y2 = oy + num();
        svgArc(b, x, y, rx, ry, phi, large, sweep, x2, y2, Y);
        x = x2;
        y = y2;
        lcx = x;
        lcy = y;
        break;
      }
      case "Z": {
        b.close();
        x = sx;
        y = sy;
        lcx = x;
        lcy = y;
        break;
      }
      default:
        throw new SyntaxError(`path data: unknown command "${cmd}"`);
    }
    lastCmd = cmd;
  }
  return b.build();
}

/** Converts an SVG endpoint arc to cubics (SVG 1.1, appendix F.6). */
function svgArc(
  b: PathBuilder,
  x1: number,
  y1: number,
  rx: number,
  ry: number,
  phi: number,
  large: boolean,
  sweep: boolean,
  x2: number,
  y2: number,
  Y: (v: number) => number,
): void {
  if (rx === 0 || ry === 0) {
    b.lineTo(x2, Y(y2));
    return;
  }
  const cos = libm.cos(phi);
  const sin = libm.sin(phi);
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const x1p = cos * dx + sin * dy;
  const y1p = -sin * dx + cos * dy;
  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) {
    rx *= Math.sqrt(lambda);
    ry *= Math.sqrt(lambda);
  }
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  const coef = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / den));
  const cxp = (coef * rx * y1p) / ry;
  const cyp = (-coef * ry * x1p) / rx;
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2;
  const cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const angle = (ux: number, uy: number, vx: number, vy: number) =>
    libm.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const a0 = angle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let da = angle(
    (x1p - cxp) / rx,
    (y1p - cyp) / ry,
    (-x1p - cxp) / rx,
    (-y1p - cyp) / ry,
  );
  if (!sweep && da > 0) {
    da -= 2 * Math.PI;
  } else if (sweep && da < 0) {
    da += 2 * Math.PI;
  }
  const n = Math.max(1, Math.ceil(Math.abs(da) / (Math.PI / 2) - 1e-9));
  const step = da / n;
  const k = (4 / 3) * libm.tan(step / 4);
  const pt = (a: number): Vec => {
    const ex = rx * libm.cos(a);
    const ey = ry * libm.sin(a);
    return [cos * ex - sin * ey + cx, sin * ex + cos * ey + cy];
  };
  const dpt = (a: number): Vec => {
    const ex = -rx * libm.sin(a);
    const ey = ry * libm.cos(a);
    return [cos * ex - sin * ey, sin * ex + cos * ey];
  };
  for (let i = 0; i < n; i++) {
    const t0 = a0 + i * step;
    const t1 = t0 + step;
    const p0 = pt(t0);
    const p1 = pt(t1);
    const d0 = dpt(t0);
    const d1 = dpt(t1);
    b.cubicTo(
      p0[0] + k * d0[0],
      Y(p0[1] + k * d0[1]),
      p1[0] - k * d1[0],
      Y(p1[1] - k * d1[1]),
      p1[0],
      Y(p1[1]),
    );
  }
}

/** Serializes a path as SVG path data, rounding to `digits` decimals. */
export function toSvgPath(path: Path, digits = 3): string {
  const f = libm.pow(10, digits);
  const r = (v: number) => String(Math.round(settle(v) * f) / f);
  const parts: string[] = [];
  for (const sub of path) {
    const p = sub.pts;
    parts.push(`M${r(p[0]!)} ${r(p[1]!)}`);
    for (let i = 2; i + 5 < p.length; i += 6) {
      parts.push(
        `C${r(p[i]!)} ${r(p[i + 1]!)} ${r(p[i + 2]!)} ${r(p[i + 3]!)} ${r(p[i + 4]!)} ${r(p[i + 5]!)}`,
      );
    }
    if (sub.closed) {
      parts.push("Z");
    }
  }
  return parts.join("");
}

/** True when every coordinate of a path is a finite number. */
export function isFinitePath(path: Path): boolean {
  return path.every((sub) => sub.pts.every((v) => Number.isFinite(v)));
}

// ----- Length and trimming --------------------------------------------------

/** The approximate arc length of one cubic segment. */
function segmentLength(p: readonly number[], i: number): number {
  // Gauss-Legendre quadrature over the speed |B'(t)|, five points.
  const x0 = p[i - 2]!;
  const y0 = p[i - 1]!;
  const x1 = p[i]!;
  const y1 = p[i + 1]!;
  const x2 = p[i + 2]!;
  const y2 = p[i + 3]!;
  const x3 = p[i + 4]!;
  const y3 = p[i + 5]!;
  let sum = 0;
  for (const [t, w] of GAUSS_5) {
    const u = 1 - t;
    const dx =
      3 * u * u * (x1 - x0) + 6 * u * t * (x2 - x1) + 3 * t * t * (x3 - x2);
    const dy =
      3 * u * u * (y1 - y0) + 6 * u * t * (y2 - y1) + 3 * t * t * (y3 - y2);
    sum += w * Math.hypot(dx, dy);
  }
  return sum;
}

const GAUSS_5: readonly (readonly [number, number])[] = [
  [0.5, 0.2844444444444444],
  [0.5 - 0.2692346550528416, 0.2393143352496832],
  [0.5 + 0.2692346550528416, 0.2393143352496832],
  [0.5 - 0.453089922969332, 0.1184634425280945],
  [0.5 + 0.453089922969332, 0.1184634425280945],
];

export function pathLength(path: Path): number {
  let total = 0;
  for (const sub of path) {
    for (let i = 2; i + 5 < sub.pts.length; i += 6) {
      total += segmentLength(sub.pts, i);
    }
  }
  return total;
}

/**
 * The first `t` of a path by arc length, for drawing a stroke on.
 * Subpaths are drawn in order, and a closed subpath stays open until it
 * is complete.
 */
export function trimPath(path: Path, t: number): Path {
  if (t >= 1) {
    return path;
  }
  if (t <= 0) {
    return [];
  }
  let remaining = pathLength(path) * t;
  const out: Subpath[] = [];
  for (const sub of path) {
    const p = sub.pts;
    const pts = [p[0]!, p[1]!];
    for (let i = 2; i + 5 < p.length; i += 6) {
      const len = segmentLength(p, i);
      if (len <= remaining) {
        pts.push(p[i]!, p[i + 1]!, p[i + 2]!, p[i + 3]!, p[i + 4]!, p[i + 5]!);
        remaining -= len;
        continue;
      }
      const head = splitCubic(p, i, len === 0 ? 0 : remaining / len)[0];
      pts.push(...head);
      out.push({ closed: false, pts });
      return out;
    }
    out.push(sub);
  }
  return out;
}

/**
 * Splits the cubic segment starting at index `i - 2` at parameter `t`,
 * returning the six trailing numbers of each half.
 */
export function splitCubic(
  p: readonly number[],
  i: number,
  t: number,
): [number[], number[]] {
  const x0 = p[i - 2]!;
  const y0 = p[i - 1]!;
  const x1 = p[i]!;
  const y1 = p[i + 1]!;
  const x2 = p[i + 2]!;
  const y2 = p[i + 3]!;
  const x3 = p[i + 4]!;
  const y3 = p[i + 5]!;
  const ax = x0 + (x1 - x0) * t;
  const ay = y0 + (y1 - y0) * t;
  const bx = x1 + (x2 - x1) * t;
  const by = y1 + (y2 - y1) * t;
  const cx = x2 + (x3 - x2) * t;
  const cy = y2 + (y3 - y2) * t;
  const dx = ax + (bx - ax) * t;
  const dy = ay + (by - ay) * t;
  const ex = bx + (cx - bx) * t;
  const ey = by + (cy - by) * t;
  const fx = dx + (ex - dx) * t;
  const fy = dy + (ey - dy) * t;
  return [
    [ax, ay, dx, dy, fx, fy],
    [ex, ey, cx, cy, x3, y3],
  ];
}

/**
 * The same path traced the other way: its subpaths in reverse order,
 * each from its end back to its start. A cubic's points read backward
 * are the same curve backward, so the points simply reverse in pairs.
 */
export function reversePath(path: Path): Path {
  return [...path].reverse().map((sub) => {
    const pts: number[] = [];
    for (let i = sub.pts.length - 2; i >= 0; i -= 2) {
      pts.push(sub.pts[i]!, sub.pts[i + 1]!);
    }
    return { closed: sub.closed, pts };
  });
}

/**
 * The point `t` of the way along a path by length, and the unit
 * direction the path runs there. Null for a path with no segment.
 */
export function tangentAt(
  path: Path,
  t: number,
): { readonly at: Vec; readonly dir: Vec } | null {
  const first = path.find((sub) => sub.pts.length >= 8);
  if (first === undefined) {
    return null;
  }
  const u = Math.max(0, Math.min(1, t));
  const trimmed = u <= 0 ? [] : trimPath(path, u);
  const last = trimmed.findLast((sub) => sub.pts.length >= 8);
  // The direction leaving a path's start, or reaching its end: toward
  // or from the nearest point that differs from it, as at a cusp, or
  // where a trim ends on a segment's start, the next does not.
  const heading = (p: readonly number[], end: boolean): Vec | null => {
    const n = p.length;
    const [ox, oy] = end ? [p[n - 2]!, p[n - 1]!] : [p[0]!, p[1]!];
    const order: number[] = [];
    for (let i = end ? n - 4 : 2; end ? i >= 0 : i < n; i += end ? -2 : 2) {
      order.push(i);
    }
    for (const i of order) {
      const dx = end ? ox - p[i]! : p[i]! - ox;
      const dy = end ? oy - p[i + 1]! : p[i + 1]! - oy;
      const l = Math.hypot(dx, dy);
      if (l > 1e-9) {
        return [dx / l, dy / l];
      }
    }
    return null;
  };
  if (last === undefined) {
    const dir = heading(first.pts, false);
    return dir === null ? null : { at: [first.pts[0]!, first.pts[1]!], dir };
  }
  const p = last.pts;
  const dir = heading(p, true);
  return dir === null
    ? null
    : { at: [p[p.length - 2]!, p[p.length - 1]!], dir };
}

/** The point at parameter `t` along the arc length of a path. */
export function pointAt(path: Path, t: number): Vec | null {
  const trimmed = trimPath(path, Math.max(0, Math.min(1, t)));
  const last = trimmed[trimmed.length - 1];
  if (last === undefined) {
    const first = path[0];
    return first === undefined ? null : [first.pts[0]!, first.pts[1]!];
  }
  const p = last.pts;
  return [p[p.length - 2]!, p[p.length - 1]!];
}
