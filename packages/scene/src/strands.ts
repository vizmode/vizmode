/**
 * Strands: lines that pass over and under each other.
 *
 * Where two strokes cross, the one beneath is drawn with a gap either
 * side of the one above, as threads, ropes, wires and knot diagrams are
 * drawn. Which one is above follows heights given with the points, or
 * the camera's depth for strands in 3D, so a knot turned by the user
 * keeps its crossings right from every side. Cutting the gap out of the
 * stroke, rather than painting a band of background over it, leaves the
 * picture beneath it showing through, whatever it is. Asked for, fog
 * fades each strand along its length as it goes back, so the near side
 * reads in front at a glance; its width stays the same all along.
 */

import { formatColor, parseColor, withAlpha } from "./color.ts";
import { component, z } from "./component.ts";
import type { RenderContext } from "./component.ts";
import type { AlongGradient, Element, PathElement } from "./element.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import * as P from "./path.ts";
import type { Vec3 } from "./three.ts";
import { camera3d, formula, view, yawBox } from "./three.ts";

// ----- Crossings ------------------------------------------------------------

/** A stroke as drawn: points on the page, and a height at each. */
export interface Stroke {
  readonly points: readonly Vec[];
  /** Higher passes over lower where two strokes cross. */
  readonly heights: readonly number[];
  readonly width: number;
  readonly closed: boolean;
}

/** Where a stroke passes under another, by distance along it. */
export interface Gap {
  readonly from: number;
  readonly to: number;
}

/** A crossing found between two strokes, or a stroke and itself. */
export interface Crossing {
  readonly at: Vec;
  /** The stroke on top, and the one beneath with its gap. */
  readonly over: number;
  readonly under: number;
}

/**
 * The gaps each stroke needs where another passes over it. At each
 * crossing the stroke with the lower height there is cut, by the width
 * of the one above plus `clearance` either side, lengthened where they
 * cross at a slant so the gap measures the same across, and by its own
 * half width, which its round caps reach back into the gap. Strokes of
 * equal height at a crossing go by order: the later stroke, or the
 * later part of one stroke, passes over.
 */
export function crossings(
  strokes: readonly Stroke[],
  clearance: number,
): { gaps: Gap[][]; crossings: Crossing[] } {
  const lengths = strokes.map((s) => cumulative(s.points, s.closed));
  const segs: Seg[] = [];
  strokes.forEach((s, k) => {
    const n = s.points.length;
    const count = s.closed ? n : n - 1;
    for (let i = 0; i < count; i++) {
      const a = s.points[i]!;
      const b = s.points[(i + 1) % n]!;
      segs.push({
        stroke: k,
        index: i,
        a,
        b,
        x0: Math.min(a[0], b[0]),
        x1: Math.max(a[0], b[0]),
        y0: Math.min(a[1], b[1]),
        y1: Math.max(a[1], b[1]),
      });
    }
  });
  // Sweeping along x keeps the pairs tested near the pairs that touch.
  segs.sort((p, q) => p.x0 - q.x0);
  const gaps: Gap[][] = strokes.map(() => []);
  const found: Crossing[] = [];
  for (let i = 0; i < segs.length; i++) {
    const p = segs[i]!;
    for (let j = i + 1; j < segs.length; j++) {
      const q = segs[j]!;
      if (q.x0 > p.x1) {
        break;
      }
      if (q.y0 > p.y1 || q.y1 < p.y0 || neighbors(p, q, strokes)) {
        continue;
      }
      const hit = intersect(p.a, p.b, q.a, q.b);
      if (hit === null) {
        continue;
      }
      const sp = strokes[p.stroke]!;
      const sq = strokes[q.stroke]!;
      const hp = heightAt(sp, p.index, hit.t);
      const hq = heightAt(sq, q.index, hit.u);
      const pOver =
        Math.abs(hp - hq) > 1e-9
          ? hp > hq
          : p.stroke !== q.stroke
            ? p.stroke > q.stroke
            : p.index > q.index;
      const [top, bottom, tb] = pOver ? [p, q, hit.u] : [q, p, hit.t];
      const over = strokes[top.stroke]!;
      const under = strokes[bottom.stroke]!;
      // The gap measures the same across the top stroke however
      // steeply they cross, up to a point: a glancing crossing would
      // otherwise cut away most of the stroke beneath.
      const sin = Math.max(0.35, Math.abs(hit.sin));
      const half = (over.width / 2 + clearance) / sin + under.width / 2;
      const len = lengths[bottom.stroke]!;
      const at =
        len[bottom.index]! + tb * (len[bottom.index + 1]! - len[bottom.index]!);
      gaps[bottom.stroke]!.push({ from: at - half, to: at + half });
      found.push({ at: hit.at, over: top.stroke, under: bottom.stroke });
    }
  }
  return {
    gaps: gaps.map((g, k) => merge(g, lengths[k]!.at(-1)!, strokes[k]!.closed)),
    crossings: found.sort(
      (a, b) =>
        Math.min(a.over, a.under) - Math.min(b.over, b.under) ||
        a.at[0] - b.at[0] ||
        a.at[1] - b.at[1],
    ),
  };
}

interface Seg {
  readonly stroke: number;
  readonly index: number;
  readonly a: Vec;
  readonly b: Vec;
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
}

/** Segments of one stroke that meet end to end, which never cross. */
function neighbors(p: Seg, q: Seg, strokes: readonly Stroke[]): boolean {
  if (p.stroke !== q.stroke) {
    return false;
  }
  const s = strokes[p.stroke]!;
  const count = s.closed ? s.points.length : s.points.length - 1;
  const d = Math.abs(p.index - q.index);
  return d <= 1 || (s.closed && d === count - 1);
}

/**
 * Where segment ab crosses segment cd, strictly inside both: the point,
 * how far along each, and the sine of the angle between them.
 */
export function intersect(
  a: Vec,
  b: Vec,
  c: Vec,
  d: Vec,
): { at: Vec; t: number; u: number; sin: number } | null {
  const rx = b[0] - a[0];
  const ry = b[1] - a[1];
  const sx = d[0] - c[0];
  const sy = d[1] - c[1];
  const den = rx * sy - ry * sx;
  const lr = Math.hypot(rx, ry);
  const ls = Math.hypot(sx, sy);
  if (Math.abs(den) <= 1e-12 * lr * ls || lr === 0 || ls === 0) {
    return null;
  }
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den;
  const u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den;
  if (t <= 0 || t >= 1 || u <= 0 || u >= 1) {
    return null;
  }
  return {
    at: [a[0] + rx * t, a[1] + ry * t],
    t,
    u,
    sin: den / (lr * ls),
  };
}

function heightAt(s: Stroke, i: number, t: number): number {
  const n = s.points.length;
  const a = s.heights[i]!;
  const b = s.heights[(i + 1) % n]!;
  return a + (b - a) * t;
}

/** Distance along a polyline at each of its points, and at its close. */
function cumulative(points: readonly Vec[], closed: boolean): number[] {
  const out = [0];
  const n = points.length;
  const count = closed ? n : n - 1;
  for (let i = 0; i < count; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % n]!;
    out.push(out.at(-1)! + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  return out;
}

/**
 * Gaps sorted and joined where they overlap. On a closed stroke a gap
 * that runs past either end wraps round to the other.
 */
function merge(gaps: readonly Gap[], length: number, closed: boolean): Gap[] {
  const all: Gap[] = [];
  for (const g of gaps) {
    if (closed && g.from < 0) {
      all.push({ from: g.from + length, to: length });
      all.push({ from: 0, to: g.to });
    } else if (closed && g.to > length) {
      all.push({ from: g.from, to: length });
      all.push({ from: 0, to: g.to - length });
    } else {
      all.push({ from: Math.max(0, g.from), to: Math.min(length, g.to) });
    }
  }
  all.sort((a, b) => a.from - b.from);
  const out: Gap[] = [];
  for (const g of all) {
    const last = out.at(-1);
    if (last !== undefined && g.from <= last.to) {
      out[out.length - 1] = { from: last.from, to: Math.max(last.to, g.to) };
    } else {
      out.push(g);
    }
  }
  return out;
}

/**
 * The stroke's polyline with its gaps left out, as runs of points. A
 * closed stroke with gaps is opened at one, so each run is whole.
 */
export function cut(
  points: readonly Vec[],
  closed: boolean,
  gaps: readonly Gap[],
): Vec[][] {
  return cutWith(
    points.map((q) => [q[0], q[1], 0]),
    closed,
    gaps,
  ).map((run) => run.map((q): Vec => [q[0], q[1]]));
}

/** A run of a stroke left between its gaps: points, and a height at each. */
export interface Run {
  readonly points: readonly Vec[];
  readonly heights: readonly number[];
}

/** The runs of a stroke left once its gaps are cut, heights and all. */
export function cutRuns(s: Stroke, gaps: readonly Gap[]): Run[] {
  return cutWith(
    s.points.map((q, i) => [q[0], q[1], s.heights[i]!]),
    s.closed,
    gaps,
  ).map((run) => ({
    points: run.map((q): Vec => [q[0], q[1]]),
    heights: run.map((q) => q[2]),
  }));
}

/**
 * `cut`, for points carrying a third number, a height, which is
 * interpolated where a gap begins or ends.
 */
function cutWith(
  points3: readonly Vec3[],
  closed: boolean,
  gaps: readonly Gap[],
): Vec3[][] {
  const points = points3.map((q): Vec => [q[0], q[1]]);
  const n = points.length;
  const ring = closed ? [...points3, points3[0]!] : [...points3];
  const len = cumulative(points, closed);
  const total = len.at(-1)!;
  // The kept stretches of distance along the stroke.
  const kept: Gap[] = [];
  let from = 0;
  for (const g of gaps) {
    if (g.from > from) {
      kept.push({ from, to: g.from });
    }
    from = Math.max(from, g.to);
  }
  if (from < total) {
    kept.push({ from, to: total });
  }
  if (closed && gaps.length > 0 && kept.length > 1) {
    // The stretch running through the start joins up with the last.
    const first = kept[0]!;
    const last = kept.at(-1)!;
    if (first.from === 0 && last.to === total) {
      kept.shift();
      kept[kept.length - 1] = { from: last.from, to: total + first.to };
    }
  }
  const pointAt = (s: number): Vec3 => {
    // Round again past the end of a closed stroke; held at an open one's.
    const d = closed
      ? ((s % total) + total) % total
      : Math.min(total, Math.max(0, s));
    let i = 0;
    while (i < n - 1 + (closed ? 1 : 0) && len[i + 1]! < d) {
      i++;
    }
    const seg = len[i + 1]! - len[i]!;
    const t = seg > 0 ? (d - len[i]!) / seg : 0;
    const a = ring[i]!;
    const b = ring[i + 1] ?? a;
    return [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t,
    ];
  };
  if (gaps.length === 0) {
    return [ring];
  }
  return kept
    .filter((k) => k.to - k.from > 1e-9)
    .map((k) => {
      const run: Vec3[] = [pointAt(k.from)];
      // Every point strictly inside the stretch, going round once.
      for (let lap = 0; lap < 2; lap++) {
        for (let i = 0; i < ring.length; i++) {
          const s = len[i]! + lap * total;
          if (s > k.from && s < k.to && !(lap === 1 && i === 0)) {
            run.push(ring[i]!);
          }
        }
      }
      run.push(pointAt(k.to));
      return run;
    });
}

// ----- Depth ------------------------------------------------------------------

/**
 * How a stroke recedes: its farthest parts fade by `fog`, a share from
 * 0 to 1, between the heights of its nearest and farthest parts,
 * `near` and `far`.
 */
export interface Recede {
  readonly fog: number;
  readonly near: number;
  readonly far: number;
}

/** The most stops a receding stroke's gradient carries. */
const FOG_STOPS = 96;

/**
 * The paint of a stroke that fades as it recedes: its color along its
 * runs, end to end as its path draws them, with each point's alpha by
 * how far back it lies. A gradient along the stroke, rather than a
 * path for each step of distance, because a path's opacity is its own:
 * pieces meeting end to end leave a hairline between them, and pieces
 * overlapping a darker bead, while the renderer draws a gradient along
 * a stroke without either. Undefined when nothing fades.
 */
export function fogged(
  runs: readonly Run[],
  color: string,
  r: Recede | undefined,
): AlongGradient | undefined {
  if (r === undefined || r.fog <= 0 || !(r.near > r.far)) {
    return undefined;
  }
  const base = parseColor(color);
  const span = r.near - r.far;
  const alpha = (h: number) =>
    1 - r.fog * Math.min(1, Math.max(0, (r.near - h) / span));
  const at: { s: number; h: number }[] = [];
  let s = 0;
  for (const run of runs) {
    run.points.forEach((q, i) => {
      if (i > 0) {
        const p = run.points[i - 1]!;
        s += Math.hypot(q[0] - p[0], q[1] - p[1]);
      }
      at.push({ s, h: run.heights[i]! });
    });
  }
  if (at.length === 0 || s <= 0) {
    return undefined;
  }
  const every = Math.max(1, Math.ceil(at.length / FOG_STOPS));
  const stops: [number, string][] = [];
  at.forEach((a, i) => {
    if (i % every === 0 || i === at.length - 1) {
      stops.push([a.s / s, formatColor(withAlpha(base, alpha(a.h)))]);
    }
  });
  return { gradient: "along", stops };
}

// ----- The component ----------------------------------------------------------

const point = z.union([
  z.tuple([z.number(), z.number()]),
  z.tuple([z.number(), z.number(), z.number()]),
]);

const range = z
  .tuple([z.number(), z.number()])
  .refine(([a, b]) => a < b, "a range runs from low to high: [min, max]");

const strandSchema = z
  .object({
    points: z.array(point).min(2).optional(),
    x: z.string().optional(),
    y: z.string().optional(),
    z: z.string().optional(),
    t: range.default([0, 1]),
    n: z.number().int().min(2).max(2000).default(200),
    key: z
      .string()
      .regex(
        /^[A-Za-z_][A-Za-z0-9_]*$/,
        'a name is letters, digits and "_", starting with a letter, such as "upper" or "loop_2"',
      )
      .optional(),
    color: z.string().optional(),
    width: z.number().positive().optional(),
    closed: z.boolean().default(false),
    smooth: z.boolean().default(false),
    dash: z.array(z.number().nonnegative()).optional(),
  })
  .strict();

const strandsProps = z.object({
  strands: z.array(strandSchema).min(1),
  color: z.string().default("ink"),
  width: z.number().positive().default(0.06),
  gap: z.number().nonnegative().optional(),
  /** How much the farthest parts fade, from 0 (none) to 1. */
  fog: z.number().min(0).max(1).default(0),
  yaw: z.number().optional(),
  pitch: z.number().optional(),
  dist: view.dist,
  scale: view.scale,
});

type StrandsProps = z.infer<typeof strandsProps>;

interface Laid {
  readonly key: string;
  /** In 3D, or on the page with heights. */
  readonly world: readonly Vec3[];
  readonly closed: boolean;
  readonly color: string;
  readonly width: number;
  readonly dash: readonly number[] | undefined;
}

const laidOut = new WeakMap<object, Laid[]>();

/** Each strand's points: given, or sampled from its formulas. */
function lay(p: StrandsProps, ctx: RenderContext): Laid[] {
  const cached = laidOut.get(p);
  if (cached !== undefined) {
    return cached;
  }
  const keys = new Set<string>();
  const out = p.strands.map((s, i): Laid => {
    const prop = `strands.${i}`;
    const key = s.key ?? `s${i}`;
    if (keys.has(key)) {
      throw new RenderError(
        `two strands share the key "${key}"; give each its own`,
        `${prop}.key`,
      );
    }
    keys.add(key);
    const byFormula = s.x !== undefined || s.y !== undefined;
    if (byFormula === (s.points !== undefined)) {
      throw new RenderError(
        'a strand is "points", [[x, y], ...] or [[x, y, height], ...], or formulas "x" and "y" (and "z" for height) in t over "t": [from, to]',
        prop,
      );
    }
    let world: Vec3[];
    if (s.points !== undefined) {
      world = s.points.map((q) => [q[0], q[1], q[2] ?? 0]);
      if (!world.every((q) => q.every(Number.isFinite))) {
        throw new RenderError(
          `strand ${i} has a coordinate that is not a finite number`,
          prop,
        );
      }
      if (s.smooth) {
        world = spline(world, s.closed);
      }
    } else {
      if (s.x === undefined || s.y === undefined) {
        throw new RenderError(
          'a strand by formula needs both "x" and "y" in t, and "z" for its height if it has one',
          `${prop}.${s.x === undefined ? "x" : "y"}`,
        );
      }
      const fx = formula(s.x, `${prop}.x`, ["t"], ctx);
      const fy = formula(s.y, `${prop}.y`, ["t"], ctx);
      const fz =
        s.z === undefined ? () => 0 : formula(s.z, `${prop}.z`, ["t"], ctx);
      // A closed strand's last sample would repeat its first.
      const count = s.closed ? s.n : s.n - 1;
      world = [];
      for (let k = 0; k <= count; k++) {
        if (s.closed && k === count) {
          break;
        }
        const t = s.t[0] + ((s.t[1] - s.t[0]) * k) / count;
        const q: Vec3 = [fx(t), fy(t), fz(t)];
        if (!q.every(Number.isFinite)) {
          throw new RenderError(
            `strand ${i} is not a finite number at t = ${round(t)}`,
            prop,
          );
        }
        world.push(q);
      }
    }
    return {
      key,
      world,
      closed: s.closed,
      color: s.color ?? p.color,
      width: s.width ?? p.width,
      dash: s.dash,
    };
  });
  laidOut.set(p, out);
  return out;
}

function round(v: number): string {
  return String(Math.round(v * 1000) / 1000);
}

/**
 * A Catmull-Rom curve through the points, eight steps to a span, so a
 * strand given by a few points bends smoothly through them.
 */
function spline(points: readonly Vec3[], closed: boolean): Vec3[] {
  const n = points.length;
  const at = (i: number): Vec3 =>
    closed
      ? points[((i % n) + n) % n]!
      : points[Math.max(0, Math.min(n - 1, i))]!;
  const spans = closed ? n : n - 1;
  const out: Vec3[] = [];
  for (let i = 0; i < spans; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    for (let k = 0; k < 8; k++) {
      const t = k / 8;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push(
        [0, 1, 2].map(
          (c) =>
            0.5 *
            (2 * p1[c]! +
              (-p0[c]! + p2[c]!) * t +
              (2 * p0[c]! - 5 * p1[c]! + 4 * p2[c]! - p3[c]!) * t2 +
              (-p0[c]! + 3 * p1[c]! - 3 * p2[c]! + p3[c]!) * t3),
        ) as unknown as Vec3,
      );
    }
  }
  if (!closed) {
    out.push(points[n - 1]!);
  }
  return out;
}

/** Whether the strands are drawn through a camera rather than flat. */
function inThreeD(p: StrandsProps): boolean {
  return p.yaw !== undefined || p.pitch !== undefined;
}

/** The strands on the page: projected, with heights for the crossings. */
function onPage(p: StrandsProps, laid: readonly Laid[]): Stroke[] {
  if (!inThreeD(p)) {
    return laid.map((l) => ({
      points: l.world.map((q) => [q[0] * p.scale, q[1] * p.scale]),
      heights: l.world.map((q) => q[2]),
      width: l.width,
      closed: l.closed,
    }));
  }
  const cam = camera3d({
    yaw: p.yaw ?? 30,
    pitch: p.pitch ?? 25,
    dist: p.dist,
    scale: p.scale,
  });
  return laid.map((l) => {
    const q = l.world.map((w) => cam.project(w));
    return {
      points: q.map((v) => [v[0], v[1]]),
      // Nearer passes over: height is the negated depth.
      heights: q.map((v) => -v[2]),
      width: l.width,
      closed: l.closed,
    };
  });
}

/**
 * How the strands recede, by their fog: across the depths they span as
 * drawn, nearest to farthest, so the nearest part is always whole and
 * the farthest always fogged, however the drawing is turned or long.
 * Across its reach from its center, as Points measure, a long drawing
 * seen side on spans a small share of it and barely fades.
 */
function recession(
  p: StrandsProps,
  strokes: readonly Stroke[],
): Recede | undefined {
  if (p.fog === 0) {
    return undefined;
  }
  let near = -Infinity;
  let far = Infinity;
  for (const s of strokes) {
    for (const h of s.heights) {
      near = Math.max(near, h);
      far = Math.min(far, h);
    }
  }
  return { fog: p.fog, near, far };
}

export const Strands = component({
  describe:
    'Lines that cross over and under each other, as threads, ropes, wires and knot diagrams are drawn. Where two cross, the one beneath is cut with a gap either side of the one above. strands: [{"points": [[x, y], ...] or [[x, y, height], ...], "key", "color", "width", "closed", "smooth"}], or one by formulas "x", "y" and "z" (its height) in t over "t": [from, to], sampled at "n" points. The higher strand passes over at each crossing; where heights are equal, the later strand, or the later part of one strand, passes over. Given "yaw" or "pitch" (with "dist" and "scale" as for Surface), the points are 3D, x right, y away, z up, and the nearer passes over, so the user can orbit a knot. gap is the clearance either side of the strand above (its width by default). Depth shows in the crossings, and in fog if asked for: fog fades each strand along its length as it goes back, the farthest by that much (0 to 1; 0 by default, 0.5 reads well), between the nearest and farthest points as drawn, so it follows the view as the user turns it. Width does not change with depth. Anchors: each strand by its key (its middle), and x0, x1, ... each crossing.',
  props: strandsProps,
  render: (p, ctx) => {
    const laid = lay(p, ctx);
    const strokes = onPage(p, laid);
    const { gaps } = crossings(strokes, p.gap ?? p.width);
    const recede = recession(p, strokes);
    const out: Element[] = [];
    strokes.forEach((s, k) => {
      const l = laid[k]!;
      const runs = cut(s.points, s.closed, gaps[k]!);
      const d: P.Path =
        gaps[k]!.length === 0 && s.closed
          ? P.polyline(s.points, true)
          : runs.flatMap((r) => P.polyline(r));
      const el: PathElement = {
        kind: "path",
        key: l.key,
        d,
        stroke: fogged(cutRuns(s, gaps[k]!), l.color, recede) ?? l.color,
        fill: null,
        width: l.width,
        ...(l.dash === undefined ? {} : { dash: l.dash }),
        ...(inThreeD(p)
          ? { depth: -s.heights.reduce((a, b) => a + b, 0) / s.heights.length }
          : {}),
      };
      out.push(el);
    });
    return out;
  },
  anchors: (p, ctx) => {
    const laid = lay(p, ctx);
    const strokes = onPage(p, laid);
    const out: Record<string, Vec> = {};
    strokes.forEach((s, k) => {
      out[laid[k]!.key] = middle(s);
    });
    crossings(strokes, 0).crossings.forEach((c, k) => {
      out[`x${k}`] = c.at;
    });
    return out;
  },
  bounds: (p, ctx) => {
    const laid = lay(p, ctx);
    const pad = Math.max(...laid.map((l) => l.width)) / 2;
    if (inThreeD(p)) {
      const b = yawBox({
        yaw: p.yaw ?? 30,
        pitch: p.pitch ?? 25,
        dist: p.dist,
        scale: p.scale,
      });
      for (const l of laid) {
        for (const q of l.world) {
          b.add(q[0], q[1], q[2]);
        }
      }
      return b.box(pad);
    }
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const l of laid) {
      for (const q of l.world) {
        x0 = Math.min(x0, q[0] * p.scale);
        x1 = Math.max(x1, q[0] * p.scale);
        y0 = Math.min(y0, q[1] * p.scale);
        y1 = Math.max(y1, q[1] * p.scale);
      }
    }
    return [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
  },
});

/** The point halfway along a stroke. */
function middle(s: Stroke): Vec {
  const len = cumulative(s.points, s.closed);
  const half = len.at(-1)! / 2;
  const n = s.points.length;
  for (let i = 0; i + 1 < len.length; i++) {
    if (len[i + 1]! >= half) {
      const seg = len[i + 1]! - len[i]!;
      const t = seg > 0 ? (half - len[i]!) / seg : 0;
      const a = s.points[i]!;
      const b = s.points[(i + 1) % n]!;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
  }
  return s.points[0]!;
}
