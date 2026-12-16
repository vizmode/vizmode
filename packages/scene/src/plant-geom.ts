/**
 * The geometry Plant's drawings share (plant.ts): a world in
 * centimeters seen from a little above, organs placed in it as
 * surfaces and projected, outlines of blades and petals from a few
 * measures, and the small numeric helpers every organ uses.
 *
 * The world: x to the right, y away from the viewer, z up, the plant's
 * base at the origin. A drawing is in the component's own units, the
 * world scaled by `k` (units per centimeter) as it is projected.
 */

import type { RGBA } from "./color.ts";
import { formatColor, parseColor } from "./color.ts";
import * as P from "./path.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import type { Look } from "./shell.ts";
import type { V3 } from "./tube.ts";
import { add3, cross3, dot3, norm3, scale3, sub3 } from "./tube.ts";

export const DEG = Math.PI / 180;
export const TAU = 2 * Math.PI;

export type { V3 };

/** The look of a camera `elevation` degrees above the ground. */
export function lookAt(elevation: number): Look {
  const e = elevation * DEG;
  return {
    r: [1, 0, 0],
    u: [0, Math.sin(e), Math.cos(e)],
    v: [0, -Math.cos(e), Math.sin(e)],
  };
}

/** A projection: the look, and units per centimeter. */
export interface View {
  readonly look: Look;
  readonly k: number;
}

/** A point of the world on the page, in units. */
export const pageOf = (w: View, p: V3): Vec => [
  dot3(p, w.look.r) * w.k,
  dot3(p, w.look.u) * w.k,
];

/** How near a point is to the viewer, in centimeters: larger is nearer. */
export const nearOf = (w: View, p: V3): number => dot3(p, w.look.v);

/** Where the light comes from: above, a little to the left and in front. */
export const LIGHT: V3 = norm3([-0.45, -0.35, 0.82]);

/** How a surface with normal `n` is lit, from -1 to 1. */
export const litness = (n: V3): number => dot3(norm3(n), LIGHT);

/** A seeded random sequence in [0, 1). */
export function seeded(seed: number): () => number {
  let a = (seed * 2654435761) >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A smooth hash of an integer to [0, 1), for jitter that stays put. */
export function hashed(i: number, salt = 0): number {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Points along a centripetal Catmull-Rom curve through `pts`, `per` between each pair. */
export function through(pts: readonly Vec[], per = 6, closed = false): Vec[] {
  const n = pts.length;
  if (n < 3) {
    return [...pts];
  }
  const at = (i: number): Vec =>
    closed ? pts[((i % n) + n) % n]! : pts[clamp(i, 0, n - 1)]!;
  const out: Vec[] = [];
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    for (let j = 0; j < per; j++) {
      const t = j / per;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push([
        0.5 *
          (2 * p1[0] +
            (-p0[0] + p2[0]) * t +
            (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
            (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 *
          (2 * p1[1] +
            (-p0[1] + p2[1]) * t +
            (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
            (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      ]);
    }
  }
  if (!closed) {
    out.push(pts[n - 1]!);
  }
  return out;
}

/**
 * An acorn's outline about `c`, its length along x: broad and blunt at
 * -x where its cup held it, tapering to the point its style left at +x.
 */
export function acornOutline(c: Vec, rx: number, ry: number, per = 6): Vec[] {
  return through(
    [
      [c[0] - rx, c[1] + ry * 0.55],
      [c[0] - rx * 0.55, c[1] + ry],
      [c[0] + rx * 0.35, c[1] + ry * 0.88],
      [c[0] + rx * 0.85, c[1] + ry * 0.38],
      [c[0] + rx, c[1]],
      [c[0] + rx * 0.85, c[1] - ry * 0.38],
      [c[0] + rx * 0.35, c[1] - ry * 0.88],
      [c[0] - rx * 0.55, c[1] - ry],
      [c[0] - rx, c[1] - ry * 0.55],
    ],
    per,
    true,
  );
}

/** An ellipse's points, `n` of them, turned `turn` radians about its center. */
export function oval(c: Vec, rx: number, ry: number, n = 16, turn = 0): Vec[] {
  const [cs, sn] = [Math.cos(turn), Math.sin(turn)];
  return Array.from({ length: n }, (_, i) => {
    const t = (i / n) * TAU;
    const [x, y] = [rx * Math.cos(t), ry * Math.sin(t)];
    return [c[0] + x * cs - y * sn, c[1] + x * sn + y * cs];
  });
}

/** A point turned `a` radians about `c`. */
export function turned(p: Vec, a: number, c: Vec = [0, 0]): Vec {
  const [x, y] = [p[0] - c[0], p[1] - c[1]];
  return [
    c[0] + x * Math.cos(a) - y * Math.sin(a),
    c[1] + x * Math.sin(a) + y * Math.cos(a),
  ];
}

/** A polygon's points moved by `d`. */
export const shifted = (pts: readonly Vec[], d: Vec): Vec[] =>
  pts.map(([x, y]) => [x + d[0], y + d[1]]);

/** A tapered band on the page along `line`, `w0` wide at its start and `w1` at its end, its ends rounded. */
export function band(line: readonly Vec[], w0: number, w1: number): Vec[] {
  const n = line.length;
  if (n < 2) {
    return [];
  }
  const left: Vec[] = [];
  const right: Vec[] = [];
  for (let i = 0; i < n; i++) {
    const a = line[Math.max(0, i - 1)]!;
    const b = line[Math.min(n - 1, i + 1)]!;
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / d;
    const ny = (b[0] - a[0]) / d;
    const h = lerp(w0, w1, i / (n - 1)) / 2;
    left.push([line[i]![0] + nx * h, line[i]![1] + ny * h]);
    right.push([line[i]![0] - nx * h, line[i]![1] - ny * h]);
  }
  const cap = (c: Vec, from: Vec, to: Vec, steps = 4): Vec[] => {
    const a0 = Math.atan2(from[1] - c[1], from[0] - c[0]);
    let a1 = Math.atan2(to[1] - c[1], to[0] - c[0]);
    if (a1 > a0) {
      a1 -= TAU;
    }
    const r = Math.hypot(from[0] - c[0], from[1] - c[1]);
    return Array.from({ length: steps - 1 }, (_, i) => {
      const a = lerp(a0, a1, (i + 1) / steps);
      return [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)];
    });
  };
  return [
    ...left,
    ...cap(line[n - 1]!, left[n - 1]!, right[n - 1]!),
    ...right.reverse(),
    ...cap(line[0]!, right[right.length - 1]!, left[0]!),
  ];
}

/** Points along a polyline evenly by length, `n + 1` of them. */
export function evenly(line: readonly Vec[], n: number): Vec[] {
  const at: number[] = [0];
  for (let i = 1; i < line.length; i++) {
    at.push(
      at[i - 1]! +
        Math.hypot(
          line[i]![0] - line[i - 1]![0],
          line[i]![1] - line[i - 1]![1],
        ),
    );
  }
  const total = at.at(-1)!;
  const out: Vec[] = [];
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const d = (i / n) * total;
    while (j < at.length - 2 && at[j + 1]! < d) {
      j++;
    }
    const f = (d - at[j]!) / (at[j + 1]! - at[j]! || 1);
    out.push([
      lerp(line[j]![0], line[j + 1]![0], f),
      lerp(line[j]![1], line[j + 1]![1], f),
    ]);
  }
  return out;
}

/** The length of a polyline. */
export function lengthOf(line: readonly Vec[]): number {
  let s = 0;
  for (let i = 1; i < line.length; i++) {
    s += Math.hypot(
      line[i]![0] - line[i - 1]![0],
      line[i]![1] - line[i - 1]![1],
    );
  }
  return s;
}

// ----- Blades ------------------------------------------------------------------

/** What a blade's outline is made from: a leaf, a leaflet, a petal or a bract. */
export interface Blade {
  /** Length and width, in any one unit. */
  readonly length: number;
  readonly width: number;
  /** Where it is widest, from its base (0) to its tip (1). */
  readonly widest: number;
  readonly base:
    | "cuneate"
    | "rounded"
    | "cordate"
    | "auriculate"
    | "sheathing"
    | "clawed";
  readonly apex: "acute" | "acuminate" | "obtuse" | "rounded" | "aristate";
  readonly margin: "entire" | "serrate" | "lobed" | "wavy";
  /** Teeth a side, for a serrate margin. */
  readonly teeth: number;
  /** Lobes a side, and how deep the sinuses between them cut, over the half width. */
  readonly lobes: number;
  readonly sinus: number;
  /** A cordate or auriculate base's lobes: how far back of the petiole they reach, over the length. */
  readonly ears: number;
}

/** The blade's half width at `s` along it (0 at its base, 1 at its tip), before its margin. */
export function halfWidth(b: Blade, s: number): number {
  const a = clamp(b.widest, 0.08, 0.92);
  const alpha = Math.log(0.5) / Math.log(a);
  const u = clamp(s);
  let g = Math.sin(Math.PI * u ** alpha);
  if (u < a) {
    const near = 1 - u / a;
    if (b.base === "rounded" || b.base === "cordate") {
      g = g ** 0.55;
    } else if (b.base === "auriculate") {
      g = g ** 0.7;
    } else if (b.base === "sheathing") {
      g = Math.max(g, 0.55 * (1 - near) + 0.45 * near * 0.9);
    } else if (b.base === "clawed") {
      // A petal's narrow claw, then its limb.
      g *= 0.35 + 0.65 * smoothstep(clamp((u - 0.05) / (a * 0.8)));
    }
  } else {
    const t = (u - a) / (1 - a);
    if (b.apex === "obtuse") {
      g = g ** 0.65;
    } else if (b.apex === "rounded") {
      g = g ** 0.4;
    } else if (b.apex === "acuminate") {
      g *= 1 - 0.55 * smoothstep(clamp((t - 0.25) / 0.75)) ** 0.8;
    } else if (b.apex === "aristate") {
      g = g ** 0.7 * (1 - 0.8 * smoothstep(clamp((t - 0.7) / 0.3)));
    }
  }
  return (b.width / 2) * Math.max(0, g);
}

/** The margin's own shape at `s`: a factor on the half width, and a shift along. */
function marginAt(b: Blade, s: number): readonly [number, number] {
  if (b.margin === "serrate" && b.teeth > 0) {
    const u = s * b.teeth + 0.3;
    const f = u - Math.floor(u);
    // Each tooth's tip points toward the apex.
    const tooth = f < 0.8 ? f / 0.8 : (1 - f) / 0.2;
    const fade = smoothstep(clamp(s / 0.12)) * smoothstep(clamp((1 - s) / 0.1));
    return [1 + 0.09 * (tooth - 0.5) * fade, 0];
  }
  if (b.margin === "wavy") {
    return [1 + 0.05 * Math.sin(s * TAU * 4), 0];
  }
  if (b.margin === "lobed" && b.lobes > 0) {
    // Rounded lobes between narrow sinuses, set between 8% and 92% of
    // the length, each lobe a little forward of its vein.
    const s0 = 0.06;
    const s1 = 0.94;
    if (s < s0 || s > s1) {
      return [1, 0];
    }
    const u = ((s - s0) / (s1 - s0)) * b.lobes;
    const c = Math.cos(Math.PI * u) ** 2;
    return [1 - b.sinus * c ** 3, 0];
  }
  return [1, 0];
}

/**
 * One side of a blade's outline, from where its midrib starts to its
 * tip, in the blade's own frame: x along the midrib (0 at its base, the
 * length at its tip), y across, positive. A cordate or auriculate base
 * starts at the notch where the petiole joins and runs back round the
 * basal lobe first.
 */
export function bladeSide(b: Blade, n = 48): Vec[] {
  const L = b.length;
  const out: Vec[] = [];
  const earred = b.base === "cordate" || b.base === "auriculate";
  if (earred && b.ears > 0) {
    const back = b.ears * L;
    const w0 = halfWidth(b, 0.06) * (b.base === "cordate" ? 0.95 : 0.55);
    // The sinus, from the notch back and out, then round the lobe.
    const lobe: Vec[] = [
      [0, 0],
      [-back * 0.55, w0 * 0.22],
      [-back, w0 * 0.62],
      [-back * 0.7, w0 * 1.02],
      [0, halfWidth(b, 0.0001) + w0 * 0.98],
      [L * 0.06, halfWidth(b, 0.06)],
    ];
    out.push(...through(lobe, 4).slice(0, -1));
    for (let i = 1; i <= n; i++) {
      const s = 0.06 + (0.94 * i) / n;
      const [f] = marginAt(b, s);
      out.push([s * L, halfWidth(b, s) * f]);
    }
    return out;
  }
  for (let i = 0; i <= n; i++) {
    const s = i / n;
    const [f] = marginAt(b, s);
    out.push([s * L, halfWidth(b, s) * f]);
  }
  return out;
}

/** The blade's whole outline in its own frame, the right side then the left back. */
export function bladeOutline(b: Blade, n = 48): Vec[] {
  const side = bladeSide(b, n);
  const other = side.map(([x, y]): Vec => [x, -y]).reverse();
  return [...side, ...other.slice(1, -1)];
}

/** Where along a lobed blade each lobe's tip lies, from its base. */
export function lobeTips(b: Blade): number[] {
  if (b.margin !== "lobed" || b.lobes <= 0) {
    return [];
  }
  return Array.from(
    { length: b.lobes },
    (_, i) => 0.06 + ((i + 0.5) / b.lobes) * 0.88,
  );
}

// ----- Surfaces in the world ------------------------------------------------------------

/** A frame in the world: an origin, a direction along, across, and out of the face. */
export interface Frame3 {
  readonly o: V3;
  readonly along: V3;
  readonly across: V3;
  readonly out: V3;
}

/** A frame whose `along` is `d` and whose `across` lies level, to the left of it. */
export function levelFrame(o: V3, d: V3): Frame3 {
  const along = norm3(d);
  const across = norm3(
    Math.abs(along[2]) > 0.98
      ? cross3([0, 1, 0], along)
      : cross3([0, 0, 1], along),
  );
  return { o, along, across, out: norm3(cross3(along, across)) };
}

/** A frame rolled `a` radians about its `along`. */
export function rolled(f: Frame3, a: number): Frame3 {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return {
    ...f,
    across: add3(scale3(f.across, c), scale3(f.out, s)),
    out: add3(scale3(f.out, c), scale3(f.across, -s)),
  };
}

/** A direction turned `a` radians about `axis`. */
export function about(v: V3, axis: V3, a: number): V3 {
  const k = norm3(axis);
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const kv = cross3(k, v);
  const kd = dot3(k, v);
  return add3(add3(scale3(v, c), scale3(kv, s)), scale3(k, kd * (1 - c)));
}

/**
 * A blade laid in the world: its midrib from the frame's origin, curving
 * down (`droop`, radians over its length, about its across), its halves
 * raised `fold` radians off flat along the midrib. Returns a function
 * from the blade's own (x, y) to the world, and the normal there.
 */
export function bladeInWorld(
  f: Frame3,
  length: number,
  droop: number,
  fold: number,
): { at: (x: number, y: number) => V3; normal: (x: number) => V3 } {
  const n = 24;
  const mid: V3[] = [f.o];
  const dirs: V3[] = [f.along];
  let p = f.o;
  for (let i = 0; i < n; i++) {
    const a = droop * ((i + 0.5) / n);
    const d = about(f.along, f.across, a);
    p = add3(p, scale3(d, length / n));
    mid.push(p);
    dirs.push(about(f.along, f.across, droop * ((i + 1) / n)));
  }
  const ups = dirs.map((d) => norm3(cross3(d, f.across)));
  const pick = (x: number): [V3, V3, V3] => {
    const t = clamp(x / length) * n;
    const i = Math.min(n - 1, Math.floor(t));
    const r = t - i;
    const extra = x < 0 ? x : x > length ? x - length : 0;
    const base = add3(
      add3(scale3(mid[i]!, 1 - r), scale3(mid[i + 1]!, r)),
      scale3(dirs[x < 0 ? 0 : n]!, extra),
    );
    return [base, dirs[Math.round(t)]!, ups[Math.round(t)]!];
  };
  const [cf, sf] = [Math.cos(fold), Math.sin(fold)];
  return {
    at: (x, y) => {
      const [m, , up] = pick(x);
      return add3(
        m,
        add3(scale3(f.across, y * cf), scale3(up, Math.abs(y) * sf)),
      );
    },
    normal: (x) => pick(x)[2],
  };
}

/** A point of the world moved by `d`. */
export const moved = (p: V3, d: V3): V3 => add3(p, d);
export const between3 = (a: V3, b: V3): V3 => sub3(b, a);

/**
 * A line with the points dropped that lie within `tol` of the line
 * through their neighbors (Douglas and Peucker's simplification): a
 * curve sampled finely for its shape keeps only the points the eye can
 * tell apart, so the drawing a frame carries stays small.
 */
export function simplified(pts: readonly Vec[], tol: number): Vec[] {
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
      const d =
        len < 1e-12
          ? Math.hypot(px - ax, py - ay)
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
 * How far, in units, a drawn line may stray from the curve it was
 * sampled from: a third of a pixel at a plant's story size.
 */
export const TOL = 0.004;

/**
 * A line through points, simplified to what the eye can tell apart; a
 * curve sampled finely is drawn as a spline through the points kept, so
 * it stays smooth when the plant is drawn large. Four points or fewer
 * are a polygon, drawn straight.
 */
export function lined(pts: readonly Vec[], closed = false): P.Path {
  const kept = simplified(pts, TOL);
  return kept.length > 5 ? P.smooth(kept, closed) : P.polyline(kept, closed);
}

/**
 * A color part way to another round the hue wheel, its saturation and
 * lightness carried straight: a bud's green turns to its flower's red
 * by way of orange, never through the brown a straight mix gives.
 */
export function hueMix(a: string, b: string, t: number): string {
  const [ha, sa, la] = hslOf(parseColor(a));
  const [hb, sb, lb] = hslOf(parseColor(b));
  const d = ((((hb - ha) % 1) + 1.5) % 1) - 0.5;
  // A grey has no hue of its own: it takes the other's.
  const h0 = sa < 0.05 ? hb : ha;
  const h1 = sb < 0.05 ? ha : hb;
  const h = sa < 0.05 || sb < 0.05 ? h0 + (h1 - h0) * t : ha + d * t;
  return formatColor(
    rgbOf((h + 1) % 1, sa + (sb - sa) * t, la + (lb - la) * t),
  );
}

function hslOf([r, g, b]: RGBA): [number, number, number] {
  const hi = Math.max(r, g, b);
  const lo = Math.min(r, g, b);
  const l = (hi + lo) / 2;
  if (hi - lo < 1e-9) {
    return [0, 0, l];
  }
  const d = hi - lo;
  const s = l > 0.5 ? d / (2 - hi - lo) : d / (hi + lo);
  const h =
    hi === r
      ? ((g - b) / d + (g < b ? 6 : 0)) / 6
      : hi === g
        ? ((b - r) / d + 2) / 6
        : ((r - g) / d + 4) / 6;
  return [h, s, l];
}

function rgbOf(h: number, s: number, l: number): RGBA {
  if (s < 1e-9) {
    return [l, l, l, 1];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const ch = (t: number): number => {
    const u = ((t % 1) + 1) % 1;
    return u < 1 / 6
      ? p + (q - p) * 6 * u
      : u < 1 / 2
        ? q
        : u < 2 / 3
          ? p + (q - p) * (2 / 3 - u) * 6
          : p;
  };
  return [ch(h + 1 / 3), ch(h), ch(h - 1 / 3), 1];
}
