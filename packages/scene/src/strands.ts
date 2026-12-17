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
 * reads in front at a glance; its width stays the same all along. A
 * strand can be drawn partway, from its start to a tip that moves on as
 * it draws, as a knot is tied, and stretches of it can take colors of
 * their own, as a working end does.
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
import * as libm from "./libm.ts";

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
 * Where two strokes, or a stroke and itself, touch with no crossing
 * between them: one ends on the other, they meet and turn back, or
 * they run along each other. Neither passes over there, so nothing is
 * cut.
 */
export interface Meet {
  readonly at: Vec;
  /** The strokes, the earlier first; the same twice for a stroke and itself. */
  readonly a: number;
  readonly b: number;
  /** Where on stroke `a` they meet: its segment, and how far along it. */
  readonly index: number;
  readonly t: number;
}

/**
 * How near, as a share of a segment, a contact must come to a segment's
 * end to count as at it, and how near two points must be to be one.
 */
const TOUCH = 1e-9;

/**
 * The gaps each stroke needs where another passes over it. At each
 * crossing the stroke with the lower height there is cut, by the width
 * of the one above plus `clearance` either side, lengthened where they
 * cross at a slant so the gap measures the same across, and by its own
 * half width, which its round caps reach back into the gap. Strokes of
 * equal height at a crossing go by order: the later stroke, or the
 * later part of one stroke, passes over.
 *
 * A crossing may fall on the points the strokes are given by, one
 * stroke's or both: a point where two segments of a stroke join is
 * found once, on the later segment, and is a crossing where the other
 * stroke passes from one side of it to the other there. Where strokes
 * touch otherwise, as where one ends on the other, they are a meet,
 * with no gap.
 */
export function crossings(
  strokes: readonly Stroke[],
  clearance: number,
): { gaps: Gap[][]; crossings: Crossing[]; meets: Meet[] } {
  const lengths = strokes.map((s) => cumulative(s.points, s.closed));
  const segs: Seg[] = [];
  // Each stroke's segments of some length, counted along it: a
  // repeated point makes a segment of none, which touches nothing.
  const counts: number[] = [];
  strokes.forEach((s, k) => {
    const n = s.points.length;
    const count = s.closed ? n : n - 1;
    let rank = 0;
    for (let i = 0; i < count; i++) {
      const a = s.points[i]!;
      const b = s.points[(i + 1) % n]!;
      if (a[0] === b[0] && a[1] === b[1]) {
        continue;
      }
      segs.push({
        stroke: k,
        index: i,
        rank: rank++,
        a,
        b,
        x0: Math.min(a[0], b[0]),
        x1: Math.max(a[0], b[0]),
        y0: Math.min(a[1], b[1]),
        y1: Math.max(a[1], b[1]),
      });
    }
    counts.push(rank);
  });
  // Sweeping along x keeps the pairs tested near the pairs that touch.
  segs.sort((p, q) => p.x0 - q.x0);
  const gaps: Gap[][] = strokes.map(() => []);
  const found: Crossing[] = [];
  // Each crossing by where it lies along both strokes, so one found
  // twice, either side of a point by a rounding, is kept once.
  const placed: { p: number; sp: number; q: number; sq: number }[] = [];
  const meets: Meet[] = [];
  const pos = (s: Seg, t: number) => {
    const len = lengths[s.stroke]!;
    return len[s.index]! + t * (len[s.index + 1]! - len[s.index]!);
  };
  const meet = (p: Seg, q: Seg, at: Vec, t: number) => {
    const [first, t0] =
      p.stroke < q.stroke || (p.stroke === q.stroke && p.index <= q.index)
        ? [p, t]
        : [q, undefined];
    meets.push({
      at,
      a: Math.min(p.stroke, q.stroke),
      b: Math.max(p.stroke, q.stroke),
      index: first.index,
      t: t0 ?? along(first, at),
    });
  };
  for (let i = 0; i < segs.length; i++) {
    const p = segs[i]!;
    for (let j = i + 1; j < segs.length; j++) {
      const q = segs[j]!;
      if (q.x0 > p.x1 + TOUCH) {
        break;
      }
      if (
        q.y0 > p.y1 + TOUCH ||
        q.y1 < p.y0 - TOUCH ||
        neighbors(p, q, counts, strokes)
      ) {
        continue;
      }
      const hit = intersect(p.a, p.b, q.a, q.b);
      if (hit === null) {
        const on = overlap(p.a, p.b, q.a, q.b);
        if (on !== null) {
          meet(p, q, on, along(p, on));
        }
        continue;
      }
      const sp = strokes[p.stroke]!;
      const sq = strokes[q.stroke]!;
      // A point where two segments join belongs to the later one.
      if (
        (hit.t === 1 && !atEnd(sp, p, counts, 1)) ||
        (hit.u === 1 && !atEnd(sq, q, counts, 1))
      ) {
        continue;
      }
      if (
        atEnd(sp, p, counts, hit.t) ||
        atEnd(sq, q, counts, hit.u) ||
        ((hit.t === 0 || hit.u === 0) &&
          !passes(rays(sp, p, hit.t, hit.at), rays(sq, q, hit.u, hit.at)))
      ) {
        meet(p, q, hit.at, hit.t);
        continue;
      }
      const at0 = pos(p, hit.t);
      const at1 = pos(q, hit.u);
      if (
        placed.some(
          (c) =>
            c.p === p.stroke &&
            c.q === q.stroke &&
            Math.abs(c.sp - at0) < TOUCH * 100 &&
            Math.abs(c.sq - at1) < TOUCH * 100,
        )
      ) {
        continue;
      }
      placed.push({ p: p.stroke, sp: at0, q: q.stroke, sq: at1 });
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
      const at = pos(bottom, tb);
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
    meets: apart(meets, found),
  };
}

interface Seg {
  readonly stroke: number;
  readonly index: number;
  /** Its place among its stroke's segments of some length. */
  readonly rank: number;
  readonly a: Vec;
  readonly b: Vec;
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
}

/**
 * Segments of one stroke that meet end to end, which never cross, with
 * none but repeated points between them.
 */
function neighbors(
  p: Seg,
  q: Seg,
  counts: readonly number[],
  strokes: readonly Stroke[],
): boolean {
  if (p.stroke !== q.stroke) {
    return false;
  }
  const d = Math.abs(p.rank - q.rank);
  return d <= 1 || (strokes[p.stroke]!.closed && d === counts[p.stroke]! - 1);
}

/** Whether `t` along a segment is an end of its open stroke. */
function atEnd(
  s: Stroke,
  seg: Seg,
  counts: readonly number[],
  t: number,
): boolean {
  return (
    !s.closed &&
    ((t === 0 && seg.rank === 0) ||
      (t === 1 && seg.rank === counts[seg.stroke]! - 1))
  );
}

/** How far along a segment a point on it lies. */
function along(s: Seg, at: Vec): number {
  const rx = s.b[0] - s.a[0];
  const ry = s.b[1] - s.a[1];
  const l2 = rx * rx + ry * ry;
  return l2 === 0
    ? 0
    : Math.max(
        0,
        Math.min(1, ((at[0] - s.a[0]) * rx + (at[1] - s.a[1]) * ry) / l2),
      );
}

/**
 * The ways a stroke leaves a point on it, back and on: toward the
 * nearest of its points either side that lie apart from it. Null where
 * it has none on one side, as where an open stroke ends.
 */
function rays(s: Stroke, seg: Seg, t: number, at: Vec): [Vec, Vec] | null {
  const n = s.points.length;
  const apart = (k: number): Vec | null => {
    const q = s.points[k]!;
    const v: Vec = [q[0] - at[0], q[1] - at[1]];
    return Math.hypot(v[0], v[1]) > TOUCH * (1 + Math.hypot(...at)) ? v : null;
  };
  const walk = (from: number, step: number): Vec | null => {
    for (let m = 0, k = from; m < n; m++, k += step) {
      if (!s.closed && (k < 0 || k >= n)) {
        return null;
      }
      const v = apart(((k % n) + n) % n);
      if (v !== null) {
        return v;
      }
    }
    return null;
  };
  const back = walk(t === 0 ? seg.index - 1 : seg.index, -1);
  const on = walk(seg.index + 1, 1);
  return back === null || on === null ? null : [back, on];
}

/**
 * Whether one stroke passes from one side of the other to the other
 * side where they touch: the ways the second leaves the point lie in
 * different turns between the ways the first does. A way that runs
 * along the first is no crossing.
 */
function passes(p: [Vec, Vec] | null, q: [Vec, Vec] | null): boolean {
  if (p === null || q === null) {
    return false;
  }
  const base = libm.atan2(p[0][1], p[0][0]);
  const turn = (v: Vec) => {
    const a = libm.atan2(v[1], v[0]) - base;
    return a - 2 * Math.PI * Math.floor(a / (2 * Math.PI));
  };
  const end = turn(p[1]);
  const [b0, b1] = [turn(q[0]), turn(q[1])];
  const on = (a: number) =>
    a < 1e-9 || 2 * Math.PI - a < 1e-9 || Math.abs(a - end) < 1e-9;
  if (on(b0) || on(b1)) {
    return false;
  }
  return b0 < end !== b1 < end;
}

/**
 * Meets apart from one another and from the crossings: one point found
 * on several segments is one meet, and a crossing where the same two
 * strokes also touch is no meet.
 */
function apart(meets: readonly Meet[], found: readonly Crossing[]): Meet[] {
  const near = (a: Vec, b: Vec) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= 1e-6;
  const out: Meet[] = [];
  for (const m of meets) {
    if (
      out.some((o) => o.a === m.a && o.b === m.b && near(o.at, m.at)) ||
      found.some(
        (c) =>
          Math.min(c.over, c.under) === m.a &&
          Math.max(c.over, c.under) === m.b &&
          near(c.at, m.at),
      )
    ) {
      continue;
    }
    out.push(m);
  }
  return out.sort((x, y) => x.a - y.a || x.b - y.b || x.at[0] - y.at[0]);
}

/**
 * Where segment ab meets segment cd, ends included: the point, how far
 * along each, from 0 to 1, and the sine of the angle between them. A
 * meeting within a hair of a segment's end is at that end, exactly.
 * Null where they do not meet, or run side by side (`overlap`).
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
  const t = snap(((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den);
  const u = snap(((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den);
  if (t < 0 || t > 1 || u < 0 || u > 1) {
    return null;
  }
  // At an end, the end itself, so a crossing given as a shared point
  // is found where it was given.
  const at: Vec =
    u === 0
      ? c
      : u === 1
        ? d
        : t === 0
          ? a
          : t === 1
            ? b
            : [a[0] + rx * t, a[1] + ry * t];
  return { at, t, u, sin: den / (lr * ls) };
}

/** A share of a segment within a hair of an end, at that end. */
function snap(t: number): number {
  return Math.abs(t) <= TOUCH
    ? 0
    : Math.abs(t - 1) <= TOUCH
      ? 1
      : t < -TOUCH || t > 1 + TOUCH
        ? -1
        : t;
}

/**
 * Where segments ab and cd lie along one line and share some of it:
 * the first point they share along ab. Null otherwise.
 */
export function overlap(a: Vec, b: Vec, c: Vec, d: Vec): Vec | null {
  const rx = b[0] - a[0];
  const ry = b[1] - a[1];
  const l2 = rx * rx + ry * ry;
  if (l2 === 0) {
    return null;
  }
  const l = Math.sqrt(l2);
  const off = (q: Vec) => Math.abs((q[0] - a[0]) * ry - (q[1] - a[1]) * rx) / l;
  const reach = TOUCH * (1 + l + Math.hypot(...a));
  if (off(c) > reach || off(d) > reach) {
    return null;
  }
  const t = (q: Vec) => ((q[0] - a[0]) * rx + (q[1] - a[1]) * ry) / l2;
  const from = Math.max(0, Math.min(t(c), t(d)));
  const to = Math.min(1, Math.max(t(c), t(d)));
  if (from > to + TOUCH) {
    return null;
  }
  return from === 0 ? a : [a[0] + rx * from, a[1] + ry * from];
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
  ).map((run) => run.map(({ q }): Vec => [q[0], q[1]]));
}

/**
 * A run of a stroke left between its gaps: points, a height at each,
 * and how far along the whole stroke each lies, counted on past its
 * end where a run of a closed stroke goes round through its start.
 */
export interface Run {
  readonly points: readonly Vec[];
  readonly heights: readonly number[];
  readonly along: readonly number[];
}

/** The runs of a stroke left once its gaps are cut, heights and all. */
export function cutRuns(s: Stroke, gaps: readonly Gap[]): Run[] {
  return cutWith(
    s.points.map((q, i) => [q[0], q[1], s.heights[i]!]),
    s.closed,
    gaps,
  ).map((run) => ({
    points: run.map(({ q }): Vec => [q[0], q[1]]),
    heights: run.map(({ q }) => q[2]),
    along: run.map(({ s: d }) => d),
  }));
}

/**
 * `cut`, for points carrying a third number, a height, which is
 * interpolated where a gap begins or ends, with how far along the
 * stroke each point of a run lies.
 */
function cutWith(
  points3: readonly Vec3[],
  closed: boolean,
  gaps: readonly Gap[],
): { q: Vec3; s: number }[][] {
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
  const pointAt = (s: number): { q: Vec3; s: number } => {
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
    return {
      q: [
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * t,
      ],
      s: closed ? s : Math.min(total, Math.max(0, s)),
    };
  };
  if (gaps.length === 0) {
    return [ring.map((q, i) => ({ q, s: len[i]! }))];
  }
  return kept
    .filter((k) => k.to - k.from > 1e-9)
    .map((k) => {
      const run = [pointAt(k.from)];
      // Every point strictly inside the stretch, going round once.
      for (let lap = 0; lap < 2; lap++) {
        for (let i = 0; i < ring.length; i++) {
          const s = len[i]! + lap * total;
          if (s > k.from && s < k.to && !(lap === 1 && i === 0)) {
            run.push({ q: ring[i]!, s });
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
    /**
     * How much of the strand is drawn, from its start: a share of its
     * length, 0 to 1, or a length in its own units.
     */
    progress: z
      .union([
        z.number(),
        z.object({ length: z.number().nonnegative() }).strict(),
      ])
      .optional(),
    /** Stretches in other colors, by share of its length. */
    colors: z
      .array(
        z
          .object({
            from: z.number().min(0).max(1),
            to: z.number().min(0).max(1),
            color: z.string(),
          })
          .strict(),
      )
      .optional(),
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
  /**
   * Its length up to each of its points, and round to its start where
   * it is closed: in 3D through space, flat across the page, heights
   * aside. Progress and colors are shares of the last.
   */
  readonly reach: readonly number[];
  /** The share of it drawn, 0 to 1, where it is given. */
  readonly progress: number | undefined;
  readonly colors: readonly Stretch[];
}

/** A stretch of a strand in a color of its own, by share of its length. */
interface Stretch {
  readonly from: number;
  readonly to: number;
  readonly color: string;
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
    const reach = [0];
    const deep = inThreeD(p);
    const count = s.closed ? world.length : world.length - 1;
    for (let k = 0; k < count; k++) {
      const a = world[k]!;
      const b = world[(k + 1) % world.length]!;
      reach.push(
        reach.at(-1)! +
          Math.hypot(b[0] - a[0], b[1] - a[1], deep ? b[2] - a[2] : 0),
      );
    }
    const total = reach.at(-1)!;
    const colors = (s.colors ?? []).map((c, k): Stretch => {
      if (!(c.from < c.to)) {
        throw new RenderError(
          `a stretch runs "from" a share of the strand's length "to" a larger one, such as {"from": 0.8, "to": 1, "color": "yellow"}; this one runs from ${c.from} to ${c.to}`,
          `${prop}.colors.${k}`,
        );
      }
      return c;
    });
    return {
      key,
      world,
      closed: s.closed,
      color: s.color ?? p.color,
      width: s.width ?? p.width,
      dash: s.dash,
      reach,
      progress:
        s.progress === undefined
          ? undefined
          : Math.min(
              1,
              Math.max(
                0,
                typeof s.progress === "number"
                  ? s.progress
                  : total > 0
                    ? s.progress.length / total
                    : 1,
              ),
            ),
      colors,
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

/** Where a strand drawn partway ends, and the way it heads there. */
interface Drawn {
  /** The part drawn, or null where none is. */
  readonly stroke: Stroke | null;
  readonly tip: Vec;
  /** A unit on from the tip, the way the strand heads there. */
  readonly ahead: Vec;
}

/**
 * The first stretch of a rising list of distances that reaches `d`:
 * the `i` with `at[i] <= d <= at[i + 1]`, held to the list's ends.
 */
function seek(at: readonly number[], d: number): number {
  let lo = 0;
  let hi = Math.max(0, at.length - 2);
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (at[mid + 1]! < d) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
}

/**
 * The part of a strand its progress draws, from its start, by its
 * length as `reach` measures it: the whole of it where it has none.
 * Its tip is where that part ends, heading the way its last stretch
 * runs.
 */
function drawnTo(s: Stroke, l: Laid): Drawn {
  const ring = s.closed ? [...s.points, s.points[0]!] : s.points;
  const hs = s.closed ? [...s.heights, s.heights[0]!] : s.heights;
  const f = l.progress ?? 1;
  const d = f * l.reach.at(-1)!;
  const i = seek(l.reach, d);
  const span = l.reach[i + 1]! - l.reach[i]!;
  const t = f >= 1 ? 1 : span > 0 ? Math.min(1, (d - l.reach[i]!) / span) : 0;
  const a = ring[i]!;
  const b = ring[i + 1] ?? a;
  const tip: Vec = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const ahead = headingFrom(ring, i, tip);
  if (f >= 1) {
    return { stroke: s, tip, ahead };
  }
  if (d <= 0) {
    return { stroke: null, tip, ahead };
  }
  const points = ring.slice(0, i + 1);
  const heights = hs.slice(0, i + 1);
  if (t > 0) {
    points.push(tip);
    heights.push(hs[i]! + (hs[i + 1]! - hs[i]!) * t);
  }
  return {
    stroke: { points, heights, width: s.width, closed: false },
    tip,
    ahead,
  };
}

/**
 * A point a unit on from `tip`, the way the stretch from point `i` of
 * the ring heads, or the nearest one either side with a length.
 */
function headingFrom(ring: readonly Vec[], i: number, tip: Vec): Vec {
  for (let k = 0; k < ring.length; k++) {
    for (const j of [i - k, i + k]) {
      const a = ring[j];
      const b = ring[j + 1];
      if (a === undefined || b === undefined) {
        continue;
      }
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len > 0) {
        return [tip[0] + (b[0] - a[0]) / len, tip[1] + (b[1] - a[1]) / len];
      }
    }
  }
  return [tip[0] + 1, tip[1]];
}

/**
 * The share of a strand's length lying `at` along it on the page,
 * counted on past 1 where a run of a closed strand goes round through
 * its start. `page` is the distance on the page to each of its points.
 */
function shareAt(page: readonly number[], l: Laid, at: number): number {
  const total = page.at(-1)!;
  const whole = l.reach.at(-1)!;
  if (whole <= 0 || total <= 0) {
    return 0;
  }
  const lap = l.closed ? Math.floor(at / total) : 0;
  const d = Math.min(total, Math.max(0, at - lap * total));
  const i = seek(page, d);
  const span = page[i + 1]! - page[i]!;
  const t = span > 0 ? (d - page[i]!) / span : 0;
  return lap + (l.reach[i]! + t * (l.reach[i + 1]! - l.reach[i]!)) / whole;
}

/** A point of a colored strand's runs, for its paint. */
interface Paint {
  /** How far along the path as drawn, its gaps left out. */
  readonly s: number;
  /** The share of the strand's length there. */
  readonly f: number;
  readonly h: number;
  /** Which colors meet there: the one before, the one after, or both. */
  readonly sides: "before" | "after" | "both" | "one";
}

/**
 * The paint of a strand with stretches in colors of their own: its
 * colors along its runs, end to end as its path draws them, changing
 * sharply where a stretch begins or ends, and fading as it recedes
 * where fog is asked for, as `fogged` paints it. `s` is the whole
 * strand on the page, of which the runs are what is drawn.
 */
function colored(
  runs: readonly Run[],
  s: Stroke,
  l: Laid,
  r: Recede | undefined,
): AlongGradient | undefined {
  const fog = r !== undefined && r.fog > 0 && r.near > r.far ? r : undefined;
  const alpha = (h: number) =>
    fog === undefined
      ? 1
      : 1 -
        fog.fog *
          Math.min(1, Math.max(0, (fog.near - h) / (fog.near - fog.far)));
  // The color at a share of the strand, the later stretch's where two
  // overlap, read just short of the share or just past it.
  const colorAt = (f: number, before: boolean): string => {
    const w = f - Math.floor(f) || (before && f > 0 ? 1 : 0);
    let c = l.color;
    for (const st of l.colors) {
      if (before ? st.from < w && w <= st.to : st.from <= w && w < st.to) {
        c = st.color;
      }
    }
    return c;
  };
  const edges = [...new Set(l.colors.flatMap((c) => [c.from, c.to]))];
  const isEdge = (f: number) =>
    edges.some((e) => Math.abs(e - (f - Math.floor(f))) < 1e-9);
  const page = cumulative(s.points, s.closed);
  const at: Paint[] = [];
  let drawn = 0;
  for (const run of runs) {
    let f0 = 0;
    run.points.forEach((q, k) => {
      const f = shareAt(page, l, run.along[k]!);
      if (k > 0) {
        const p = run.points[k - 1]!;
        const h0 = run.heights[k - 1]!;
        const h1 = run.heights[k]!;
        const step = Math.hypot(q[0] - p[0], q[1] - p[1]);
        // Each edge strictly between the two points, laps counted.
        const lap = Math.floor(f0);
        const crossed = edges
          .flatMap((e) => [e + lap, e + lap + 1])
          .filter((e) => e > f0 && e < f)
          .sort((x, y) => x - y);
        for (const e of crossed) {
          const u = (e - f0) / (f - f0);
          at.push({
            s: drawn + step * u,
            f: e,
            h: h0 + (h1 - h0) * u,
            sides: "both",
          });
        }
        drawn += step;
      }
      const last = k === run.points.length - 1;
      at.push({
        s: drawn,
        f,
        h: run.heights[k]!,
        sides: k === 0 ? "after" : last ? "before" : isEdge(f) ? "both" : "one",
      });
      f0 = f;
    });
  }
  if (at.length === 0 || drawn <= 0) {
    return undefined;
  }
  // Without fog only the runs' ends and the edges need stops; with it,
  // a spread of the points too, as many as `fogged` keeps.
  const every =
    fog === undefined
      ? Infinity
      : Math.max(1, Math.ceil(at.length / FOG_STOPS));
  const stops: [number, string][] = [];
  const stop = (a: Paint, before: boolean) =>
    stops.push([
      Math.min(1, a.s / drawn),
      formatColor(withAlpha(parseColor(colorAt(a.f, before)), alpha(a.h))),
    ]);
  at.forEach((a, k) => {
    if (a.sides === "both") {
      stop(a, true);
      stop(a, false);
    } else if (a.sides !== "one" || k % every === 0) {
      stop(a, a.sides === "before");
    }
  });
  return { gradient: "along", stops };
}

/**
 * What the check says of strands that touch with no crossing between
 * them: each pair and the point, in the strands' own coordinates.
 */
function meetings(
  laid: readonly Laid[],
  meets: readonly Meet[],
  deep: boolean,
): string {
  const said = meets.slice(0, 3).map((m) => {
    const w = laid[m.a]!.world;
    const a = w[m.index]!;
    const b = w[(m.index + 1) % w.length]!;
    const q = [0, 1, 2].map((c) => a[c]! + (b[c]! - a[c]!) * m.t);
    const point = `(${q
      .slice(0, deep ? 3 : 2)
      .map(round)
      .join(", ")})`;
    const first = w[0]!;
    const last = w.at(-1)!;
    if (
      m.a === m.b &&
      !laid[m.a]!.closed &&
      Math.hypot(
        first[0] - last[0],
        first[1] - last[1],
        deep ? first[2] - last[2] : 0,
      ) <= 1e-6
    ) {
      return `strand "${laid[m.a]!.key}" ends where it starts, at ${point} (give it "closed": true to join them)`;
    }
    return m.a === m.b
      ? `strand "${laid[m.a]!.key}" meets itself at ${point}`
      : `strands "${laid[m.a]!.key}" and "${laid[m.b]!.key}" meet at ${point}`;
  });
  const more = meets.length > 3 ? `, and ${meets.length - 3} more pairs` : "";
  return `${said.join("; ")}${more} with no crossing resolved: one ends on the other there, touches it and turns back, or runs along it, so neither passes over. To make a crossing, carry one on across the other; otherwise move it off`;
}

export const Strands = component({
  describe:
    'Lines that cross over and under each other, as threads, ropes, wires and knot diagrams are drawn. Where two cross, the one beneath is cut with a gap either side of the one above. strands: [{"points": [[x, y], ...] or [[x, y, height], ...], "key", "color", "width", "closed", "smooth"}], or one by formulas "x", "y" and "z" (its height) in t over "t": [from, to], sampled at "n" points. The higher strand passes over at each crossing; where heights are equal, the later strand, or the later part of one strand, passes over. Given "yaw" or "pitch" (with "dist" and "scale" as for Surface), the points are 3D, x right, y away, z up, and the nearer passes over, so the user can orbit a knot. gap is the clearance either side of the strand above (its width by default). Depth shows in the crossings, and in fog if asked for: fog fades each strand along its length as it goes back, the farthest by that much (0 to 1; 0 by default, 0.5 reads well), between the nearest and farthest points as drawn, so it follows the view as the user turns it. Width does not change with depth. Per strand, "progress" draws it from its start up to a share of its length (0 to 1) or {"length": 2.5} in its own units, crossings waiting until it reaches them; animate it to draw the strand on. "colors": [{"from": 0.8, "to": 1, "color": "yellow"}] colors stretches by share of its length. Two strands that touch with no crossing are warned of. Anchors: each strand by its key (its middle), and x0, x1, ... each crossing; with progress, <key>_tip where it ends and <key>_ahead a unit on the way it heads.',
  props: strandsProps,
  render: (p, ctx) => {
    const laid = lay(p, ctx);
    const strokes = onPage(p, laid);
    // What is drawn so far: a strand's crossings past its tip wait
    // until it reaches them.
    const drawn = strokes.map((s, k) => drawnTo(s, laid[k]!).stroke);
    const shown = drawn.map(
      (d, k): Stroke =>
        d ?? {
          points: [],
          heights: [],
          width: strokes[k]!.width,
          closed: false,
        },
    );
    const found = crossings(shown, p.gap ?? p.width);
    const { gaps } = found;
    const whole = laid.some((l) => l.progress !== undefined)
      ? crossings(strokes, 0)
      : found;
    if (whole.meets.length > 0) {
      ctx.warn(meetings(laid, whole.meets, inThreeD(p)), "strands");
    }
    const recede = recession(p, strokes);
    const out: Element[] = [];
    shown.forEach((s, k) => {
      const l = laid[k]!;
      const runs = drawn[k] === null ? [] : cut(s.points, s.closed, gaps[k]!);
      const d: P.Path =
        gaps[k]!.length === 0 && s.closed
          ? P.polyline(s.points, true)
          : runs.flatMap((r) => P.polyline(r));
      const el: PathElement = {
        kind: "path",
        key: l.key,
        d,
        stroke:
          (l.colors.length > 0
            ? colored(cutRuns(s, gaps[k]!), strokes[k]!, l, recede)
            : drawn[k] === null
              ? undefined
              : fogged(cutRuns(s, gaps[k]!), l.color, recede)) ?? l.color,
        fill: null,
        width: l.width,
        ...(l.dash === undefined ? {} : { dash: l.dash }),
        // By the whole strand, so its place among other nodes holds
        // still as it draws on.
        ...(inThreeD(p) ? { depth: depthOf(strokes[k]!) } : {}),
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
      const l = laid[k]!;
      out[l.key] = middle(s);
      if (l.progress !== undefined) {
        const { tip, ahead } = drawnTo(s, l);
        out[`${l.key}_tip`] = tip;
        out[`${l.key}_ahead`] = ahead;
      }
    });
    // Every crossing, drawn yet or not, so their names hold still.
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

/** How far back a stroke in 3D lies, on the whole. */
function depthOf(s: Stroke): number {
  return -s.heights.reduce((a, b) => a + b, 0) / s.heights.length;
}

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
