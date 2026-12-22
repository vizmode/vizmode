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
import * as libm from "./libm.ts";

export const DEG = Math.PI / 180;
export const TAU = 2 * Math.PI;

export type { V3 };

/** The look of a camera `elevation` degrees above the ground. */
export function lookAt(elevation: number): Look {
  const e = elevation * DEG;
  return {
    r: [1, 0, 0],
    u: [0, libm.sin(e), libm.cos(e)],
    v: [0, -libm.cos(e), libm.sin(e)],
  };
}

/** A projection: the look, and units per centimeter. */
export interface View {
  readonly look: Look;
  readonly k: number;
}

/** The grown plant's height in the drawing, in units. */
export const HEIGHT = 4;

/** The camera's elevation for the whole plant, degrees. */
const ELEVATION = 14;

/** The view of the whole plant: grown, its height `HEIGHT` units. */
export function viewOf(b: { readonly size: number }): View {
  return { look: lookAt(ELEVATION), k: HEIGHT / b.size };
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
  const x = libm.sin(i * 127.1 + salt * 311.7) * 43758.5453;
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
  const [cs, sn] = [libm.cos(turn), libm.sin(turn)];
  return Array.from({ length: n }, (_, i) => {
    const t = (i / n) * TAU;
    const [x, y] = [rx * libm.cos(t), ry * libm.sin(t)];
    return [c[0] + x * cs - y * sn, c[1] + x * sn + y * cs];
  });
}

/** A point turned `a` radians about `c`. */
export function turned(p: Vec, a: number, c: Vec = [0, 0]): Vec {
  const [x, y] = [p[0] - c[0], p[1] - c[1]];
  return [
    c[0] + x * libm.cos(a) - y * libm.sin(a),
    c[1] + x * libm.sin(a) + y * libm.cos(a),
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
    const a0 = libm.atan2(from[1] - c[1], from[0] - c[0]);
    let a1 = libm.atan2(to[1] - c[1], to[0] - c[0]);
    if (a1 > a0) {
      a1 -= TAU;
    }
    const r = Math.hypot(from[0] - c[0], from[1] - c[1]);
    return Array.from({ length: steps - 1 }, (_, i) => {
      const a = lerp(a0, a1, (i + 1) / steps);
      return [c[0] + r * libm.cos(a), c[1] + r * libm.sin(a)];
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
  /** Runcinate: cut into teeth that point back toward the base, a dandelion's. */
  /** Palmate: lobed from the base, its lobes spread like fingers, a squash's. */
  readonly margin:
    | "entire"
    | "serrate"
    | "lobed"
    | "wavy"
    | "runcinate"
    | "palmate";
  /** Teeth a side, for a serrate margin. */
  readonly teeth: number;
  /** How deep a serrate margin's teeth are cut, over the half width; where none is given, a fine saw's. */
  readonly toothDepth?: number;
  /** Lobes a side, and how deep the sinuses between them cut, over the half width. */
  readonly lobes: number;
  readonly sinus: number;
  /** A cordate or auriculate base's lobes: how far back of the petiole they reach, over the length. */
  readonly ears: number;
}

/** The blade's half width at `s` along it (0 at its base, 1 at its tip), before its margin. */
export function halfWidth(b: Blade, s: number): number {
  const a = clamp(b.widest, 0.08, 0.92);
  const alpha = libm.log(0.5) / libm.log(a);
  const u = clamp(s);
  let g = libm.sin(Math.PI * libm.pow(u, alpha));
  if (u < a) {
    const near = 1 - u / a;
    if (b.base === "rounded" || b.base === "cordate") {
      g = libm.pow(g, 0.55);
    } else if (b.base === "auriculate") {
      g = libm.pow(g, 0.7);
    } else if (b.base === "sheathing") {
      g = Math.max(g, 0.55 * (1 - near) + 0.45 * near * 0.9);
    } else if (b.base === "clawed") {
      // A petal's narrow claw, then its limb.
      g *= 0.35 + 0.65 * smoothstep(clamp((u - 0.05) / (a * 0.8)));
    }
  } else {
    const t = (u - a) / (1 - a);
    if (b.apex === "obtuse") {
      g = libm.pow(g, 0.65);
    } else if (b.apex === "rounded") {
      g = libm.pow(g, 0.4);
    } else if (b.apex === "acuminate") {
      g *= 1 - 0.55 * libm.pow(smoothstep(clamp((t - 0.25) / 0.75)), 0.8);
    } else if (b.apex === "aristate") {
      g = libm.pow(g, 0.7) * (1 - 0.8 * smoothstep(clamp((t - 0.7) / 0.3)));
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
    return [1 + 0.05 * libm.sin(s * TAU * 4), 0];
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
    const c = libm.pow(libm.cos(Math.PI * u), 2);
    return [1 - b.sinus * libm.pow(c, 3), 0];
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
  if (b.margin === "runcinate" && b.lobes > 0) {
    return runcinateSide(b);
  }
  if (b.margin === "palmate" && b.lobes > 0) {
    return palmateSide(b);
  }
  if (b.margin === "serrate" && b.teeth > 0 && (b.toothDepth ?? 0) > 0) {
    return toothedSide(b, b.toothDepth!);
  }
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

/**
 * One side of a runcinate blade: a narrow wing along the midrib, then
 * teeth, each tip swept back toward the base, up to an end lobe shaped
 * like an arrow's head.
 */
function runcinateSide(b: Blade): Vec[] {
  const L = b.length;
  const out: Vec[] = [[0, 0]];
  const [s0, s1] = [0.2, 0.78];
  const step = (s1 - s0) / b.lobes;
  const wing = (s: number) => halfWidth(b, s) * (1 - b.sinus);
  out.push([0.02 * L, wing(0.2) * 0.7], [s0 * 0.8 * L, wing(0.2) * 0.8]);
  for (let i = 0; i < b.lobes; i++) {
    const s = s0 + i * step;
    const w = halfWidth(b, s + step * 0.5);
    // Each tooth: out along its lower edge to a tip swept back, then in
    // along its longer upper edge to the next sinus.
    out.push(
      [(s + step * 0.1) * L, wing(s)],
      [(s - step * 0.12) * L, w],
      [(s + step * 0.5) * L, w * 0.66],
      [(s + step * 0.86) * L, wing(s + step)],
    );
  }
  const end = halfWidth(b, 0.84);
  out.push(
    [(s1 + 0.01) * L, wing(0.78)],
    [(s1 - 0.02) * L, end * 1.05],
    [0.88 * L, end * 0.75],
    [0.96 * L, end * 0.36],
    [L, 0],
  );
  return out;
}

/**
 * One side of a blade cut into teeth of a given depth, set evenly along
 * its edge rather than its midrib, so they run on round a blunt tip to
 * one at the tip itself, smaller than its neighbors. A pointed blade's
 * stop short and leave its tip to run out. Each tooth's tip stands on
 * the blade's smooth outline and points forward: every one of them is a
 * point of the line, so none is lost however small the blade is drawn.
 */
function toothedSide(b: Blade, depth: number): Vec[] {
  const L = b.length;
  const blunt = b.apex === "obtuse" || b.apex === "rounded";
  const n = 64;
  const smooth: Vec[] = [];
  const run: number[] = [0];
  for (let i = 0; i <= n; i++) {
    const s = i / n;
    smooth.push([s * L, halfWidth(b, s)]);
    if (i > 0) {
      const [p, q] = [smooth[i - 1]!, smooth[i]!];
      run.push(run[i - 1]! + Math.hypot(q[0] - p[0], q[1] - p[1]));
    }
  }
  const all = run.at(-1)!;
  // The point `u` of the way along the edge, set `by` in from it.
  const at = (u: number, by = 0): Vec => {
    const d = clamp(u) * all;
    let i = 1;
    while (i < n && run[i]! < d) {
      i++;
    }
    const [p, q] = [smooth[i - 1]!, smooth[i]!];
    const len = run[i]! - run[i - 1]! || 1;
    const t = (d - run[i - 1]!) / len;
    return [
      lerp(p[0], q[0], t) + ((q[1] - p[1]) / len) * by,
      Math.max(0, lerp(p[1], q[1], t) - ((q[0] - p[0]) / len) * by),
    ];
  };
  const cut = (depth * b.width) / 2;
  const [u0, u1] = blunt ? [0.27, 0.975] : [0.16, 0.74];
  const out: Vec[] = [0, 0.2, 0.4, 0.6, 0.8].map((f) => at(u0 * f));
  for (let i = 0; i < b.teeth; i++) {
    const u = (f: number): number => lerp(u0, u1, (i + f) / b.teeth);
    // Shallow at the first, deeper from there.
    const deep = cut * Math.min(1, 0.55 + i * 0.25);
    out.push(
      at(u(0), i === 0 ? 0 : deep),
      at(u(0.3), deep * 0.5),
      at(u(0.58), deep * 0.17),
      at(u(0.86)),
    );
  }
  if (blunt) {
    out.push(at(u1, cut * 0.8), [L - cut * 0.2, 0]);
  } else {
    const rest = [0.2, 0.4, 0.6, 0.8].map((f) => at(lerp(u1, 1, f)));
    out.push(at(u1, cut * 0.7), ...rest, [L, 0]);
  }
  return out;
}

/** The blade's whole outline in its own frame, the right side then the left back. */
export function bladeOutline(b: Blade, n = 48): Vec[] {
  const side = bladeSide(b, n);
  const other = side.map(([x, y]): Vec => [x, -y]).reverse();
  return [...side, ...other.slice(1, -1)];
}

/**
 * A palmate blade's lobe tips on one side, the middle lobe's first, in
 * its own frame: the lobes fan from the base, where the petiole joins,
 * the lowest swept back past it, each shorter than the one above. Their
 * spread and lengths are judged, from a squash's leaf.
 */
export function palmateTips(b: Blade): Vec[] {
  const side = Math.max(1, Math.floor((b.lobes - 1) / 2));
  const out: Vec[] = [[b.length, 0]];
  for (let j = 1; j <= side; j++) {
    const a = ((j / side) * 125 * Math.PI) / 180;
    const r = b.length * (1 - 0.45 * libm.pow(j / side, 1.4));
    out.push([r * libm.cos(a), r * libm.sin(a)]);
  }
  return out;
}

/**
 * One side of a palmate blade, from the notch where the petiole joins,
 * round the lowest lobe and up each lobe and sinus to the middle lobe's
 * tip: pointed lobes, sinuses `sinus` of the way in toward the base,
 * and a fine toothed edge.
 */
function palmateSide(b: Blade): Vec[] {
  const L = b.length;
  const tips = palmateTips(b).map(([x, y]) => ({
    a: libm.atan2(y, x),
    r: Math.hypot(x, y),
  }));
  // Corners, from the notch: back of the lowest lobe, then each tip and
  // the sinus above it.
  const low = tips.at(-1)!;
  const keys: { a: number; r: number }[] = [
    { a: Math.min(Math.PI * 0.97, low.a + 0.5), r: L * 0.1 },
  ];
  for (let j = tips.length - 1; j >= 0; j--) {
    const t = tips[j]!;
    keys.push(t);
    if (j > 0) {
      const up = tips[j - 1]!;
      keys.push({
        a: (t.a + up.a) / 2,
        r: Math.min(t.r, up.r) * (1 - b.sinus),
      });
    }
  }
  const out: Vec[] = [[0, 0]];
  for (let k = 0; k + 1 < keys.length; k++) {
    const [p, q] = [keys[k]!, keys[k + 1]!];
    const n = 8;
    for (let i = k === 0 ? 0 : 1; i <= n; i++) {
      const u = i / n;
      // A fine tooth every eighth of a lobe's edge.
      const tooth = i === 0 || i === n ? 0 : 0.03 * ((i % 2) - 0.5);
      const a = lerp(p.a, q.a, u);
      const r = lerp(p.r, q.r, u) * (1 + tooth);
      out.push([r * libm.cos(a), Math.max(0, r * libm.sin(a))]);
    }
  }
  return out;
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
  const [c, s] = [libm.cos(a), libm.sin(a)];
  return {
    ...f,
    across: add3(scale3(f.across, c), scale3(f.out, s)),
    out: add3(scale3(f.out, c), scale3(f.across, -s)),
  };
}

/** A blade's frame rolled about its midrib `share` of the way to face `eye`. */
export function facing(f: Frame3, eye: V3, share: number): Frame3 {
  const a = libm.atan2(-dot3(f.across, eye), dot3(f.out, eye));
  return rolled(f, a * share);
}

/** A direction turned `a` radians about `axis`. */
export function about(v: V3, axis: V3, a: number): V3 {
  const k = norm3(axis);
  const [c, s] = [libm.cos(a), libm.sin(a)];
  const kv = cross3(k, v);
  const kd = dot3(k, v);
  return add3(add3(scale3(v, c), scale3(kv, s)), scale3(k, kd * (1 - c)));
}

/** How steeply a blade's tip may point down, at most: nearly straight down (judged). */
const HANG_STEEPEST = 80 * DEG;

/**
 * How far a blade bends down of the `droop` asked: only until its tip
 * points nearly straight down, never past it, so it never curls back on
 * itself.
 */
function bendOf(f: Frame3, droop: number): number {
  const steepest = -libm.sin(HANG_STEEPEST);
  let bend = 0;
  for (let i = 1, z = f.along[2]; i <= 48; i++) {
    const a = (droop * i) / 48;
    const dz = about(f.along, f.across, a)[2];
    if (dz > z || dz < steepest) {
      break;
    }
    bend = a;
    z = dz;
  }
  return bend;
}

/**
 * The least angle on the page, as its sine, between a blade's midrib
 * and the line across it, for the blade to be drawn as one shape
 * (judged).
 */
const SHOWN_ACROSS = libm.sin(12 * DEG);

/**
 * How far a blade may bend and fold, of what is asked, and still be
 * drawn as one shape from where it is seen. Seen from a side, a blade's
 * outline is its two margins either side of its midrib. Where the midrib
 * on the page turns to lie along the line across the blade, the blade
 * is seen edge-on there, and bent further, from behind: its outline
 * twists through itself. And folded, its halves raised toward each
 * other, a blade seen nearly edge-on has both halves on one side of its
 * midrib, and its margins cross. So it bends only while it is seen
 * clearly from one face, and folds only while each half keeps its own
 * side of the midrib.
 */
export function shownBlade(
  look: Look,
  f: Frame3,
  droop: number,
  fold: number,
): { droop: number; fold: number } {
  const page = (v: V3): Vec => [dot3(v, look.r), dot3(v, look.u)];
  const cross2 = (a: Vec, b: Vec): number => a[0] * b[1] - a[1] * b[0];
  const across = page(f.across);
  const sizeA = Math.hypot(across[0], across[1]);
  const most = bendOf(f, droop);
  // On the page, at a bend a: how far the midrib stands from the line
  // across (as a cross product), and how far a half raised off flat
  // moves to one side of it.
  const at = (a: number): { g: number; k: number; size: number } => {
    const d = about(f.along, f.across, a);
    const pd = page(d);
    const pu = page(norm3(cross3(d, f.across)));
    return {
      g: cross2(pd, across),
      k: Math.abs(cross2(pd, pu)),
      size: Math.hypot(pd[0], pd[1]) * sizeA,
    };
  };
  const first = at(0);
  const side = Math.sign(first.g);
  let bend = 0;
  let least = Infinity;
  let k = 0;
  if (side !== 0 && first.g * side >= SHOWN_ACROSS * first.size) {
    least = first.g * side;
    k = first.k;
    for (let i = 1; i <= 48; i++) {
      const a = (most * i) / 48;
      const here = at(a);
      if (here.g * side < SHOWN_ACROSS * here.size) {
        break;
      }
      bend = a;
      least = Math.min(least, here.g * side);
      k = Math.max(k, here.k);
    }
  }
  // Each half keeps its side: tan(fold) times the most it moves aside
  // stays within the least the midrib stands from the line across.
  const most2 = least === Infinity ? 0 : libm.atan2(0.8 * least, k);
  return { droop: bend, fold: Math.min(fold, Math.max(0, most2)) };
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
  const bend = bendOf(f, droop);
  const mid: V3[] = [f.o];
  const dirs: V3[] = [f.along];
  let p = f.o;
  for (let i = 0; i < n; i++) {
    const a = bend * ((i + 0.5) / n);
    const d = about(f.along, f.across, a);
    p = add3(p, scale3(d, length / n));
    mid.push(p);
    dirs.push(about(f.along, f.across, bend * ((i + 1) / n)));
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
  const [cf, sf] = [libm.cos(fold), libm.sin(fold)];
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
  const kept = P.simplified(pts, TOL);
  return kept.length > 5 ? P.smooth(kept, closed) : P.polyline(kept, closed);
}

/**
 * A blade's outline as a closed path: a smooth curve through it, but a
 * line from point to point where its teeth are cut to a depth, since a
 * curve through a tooth rounds its tip and swings wide of it.
 */
/**
 * A closed outline on the page with any loop it makes cut away: where
 * two of its edges cross, it is two loops joined at the crossing, and
 * the smaller is dropped. A blade's outline loops where a margin seen
 * nearly edge-on swings across the other near its tip; drawn whole it
 * would cross itself, and dropped, the blade stays one shape.
 */
export function untangled(pts: readonly Vec[]): Vec[] {
  let out = [...pts];
  const area = (q: readonly Vec[]): number => {
    let a = 0;
    for (let i = 0; i < q.length; i++) {
      const [p, r] = [q[i]!, q[(i + 1) % q.length]!];
      a += p[0] * r[1] - p[1] * r[0];
    }
    return Math.abs(a) / 2;
  };
  for (let pass = 0; pass < 16; pass++) {
    const hit = firstCrossing(out);
    if (hit === null) {
      return out;
    }
    const { i, j, at } = hit;
    // The loop from edge i's end to edge j's start, and the rest.
    const inner = [at, ...out.slice(i + 1, j + 1)];
    const outer = [...out.slice(j + 1), ...out.slice(0, i + 1), at];
    out = area(inner) > area(outer) ? inner : outer;
  }
  return out;
}

/** The least crossing, in units, an outline's loop is cut for: a twentieth of a pixel at a plant's story size. */
const FINEST = 0.0006;

/** The first two edges of a closed outline that cross, and where. */
function firstCrossing(
  q: readonly Vec[],
): { i: number; j: number; at: Vec } | null {
  const n = q.length;
  for (let i = 0; i < n; i++) {
    const [a, b] = [q[i]!, q[(i + 1) % n]!];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) {
        continue;
      }
      const [c, d] = [q[j]!, q[(j + 1) % n]!];
      const r: Vec = [b[0] - a[0], b[1] - a[1]];
      const s: Vec = [d[0] - c[0], d[1] - c[1]];
      const den = r[0] * s[1] - r[1] * s[0];
      if (den === 0) {
        continue;
      }
      const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den;
      const u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
      // Crossings finer than the eye sees, in a blade seen edge-on as a
      // sliver, are no loop.
      const from = (p: Vec, o: Vec, v: Vec): number =>
        Math.abs((p[0] - o[0]) * v[1] - (p[1] - o[1]) * v[0]) /
        Math.hypot(v[0], v[1]);
      const off = Math.min(
        Math.max(from(c, a, r), from(d, a, r)),
        Math.max(from(a, c, s), from(b, c, s)),
      );
      if (t > 0 && t < 1 && u > 0 && u < 1 && off > FINEST) {
        return { i, j, at: [a[0] + r[0] * t, a[1] + r[1] * t] };
      }
    }
  }
  return null;
}

export const bladePath = (b: Blade, pts: readonly Vec[]): P.Path =>
  oneShape(
    b.margin === "serrate" && (b.toothDepth ?? 0) > 0
      ? P.polyline(untangled(pts), true)
      : lined(untangled(pts), true),
  );

/**
 * A closed outline drawn as one shape: a curve through its points can
 * swing across itself where the outline runs thin, as a blade's does
 * along a winged stalk, and drawn so it is traced point by point, its
 * loops cut away.
 */
export function oneShape(path: P.Path): P.Path {
  const sub = path[0];
  if (path.length !== 1 || sub === undefined) {
    return path;
  }
  const flat: Vec[] = [[sub.pts[0]!, sub.pts[1]!]];
  const p = sub.pts;
  for (let i = 2; i + 5 < p.length; i += 6) {
    const [x0, y0] = flat[flat.length - 1]!;
    for (let k = 1; k <= 8; k++) {
      const t = k / 8;
      const u = 1 - t;
      const [a, b, c, d] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
      flat.push([
        a * x0 + b * p[i]! + c * p[i + 2]! + d * p[i + 4]!,
        a * y0 + b * p[i + 1]! + c * p[i + 3]! + d * p[i + 5]!,
      ]);
    }
  }
  if (sub.closed) {
    flat.pop();
  }
  return firstCrossing(flat) === null
    ? path
    : P.polyline(untangled(flat), true);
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
