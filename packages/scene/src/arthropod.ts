/**
 * Arthropod: what the jointed body plans share (insect.ts, arachnid.ts;
 * notebooks/assets.md, "Insect and Arachnid").
 *
 * An arthropod's body is a shell of rigid plates joined by soft
 * membrane: it does not bend along its length as a snake's does, it
 * turns at its joints. So the body here is a chain of plates, each
 * straight in its own frame, turning only where one meets the next: an
 * insect's head, thorax and the rings of its abdomen; a spider's
 * cephalothorax and abdomen; a scorpion's body and the five rings of its
 * tail. Each plate is drawn with the tube's drawing (tube.ts), stations
 * whose frames stay constant along the plate, so its skin, its markings
 * and its order where the body passes over itself are the tube's, while
 * a ring never stretches as a tube's skin does when it bends.
 *
 * The legs are jointed rods: each segment rigid, drawn as the capsule it
 * projects to, a femur, a tibia, a tarsus. Small round parts, an eye or
 * a knee, are ellipsoids, which project to ellipses exactly.
 */

import { painted } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, path, polygon } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, cycle, lerp, smoothstep } from "./kit.ts";
import * as P from "./path.ts";
import type {
  Camera,
  Corner,
  Drawn,
  Piece,
  SegmentStyle,
  Station,
  V3,
} from "./tube.ts";
import {
  add3,
  capsule,
  depthOf,
  drawOrder,
  drawSegments,
  len3,
  project,
  scale3,
  strip,
  sub3,
} from "./tube.ts";
import * as libm from "./libm.ts";

// ----- Plates -----------------------------------------------------------------

/** One rigid plate of the body, head end first. */
export interface Plate {
  /** The part it belongs to: head, thorax, abdomen, tail. */
  readonly part: string;
  readonly len: number;
  /** Half its width and half its depth where it is widest. */
  readonly rx: number;
  readonly ry: number;
  /**
   * Degrees it turns toward the belly at its joint with the plate nearer
   * the anchor: an abdomen curling under, a head bowed. A scorpion's tail
   * turns the other way, over its back.
   */
  readonly bend: number;
  /** Its width along it, a share of rx, from its front (0) to its back (1). */
  readonly shape: (u: number) => number;
  /** Its depth's share of ry, when not the width's. */
  readonly deep?: (u: number) => number;
  /** How many stations it has, two or more. */
  readonly n: number;
}

/** A plate where the chain placed it. */
export interface Placed {
  readonly plate: Plate;
  /** Its first and last station. */
  readonly from: number;
  readonly to: number;
  /** Its front joint, the direction to its back, and its back's midline. */
  readonly front: V3;
  readonly dir: V3;
  readonly up: V3;
  /** Degrees its back end lies below its front. */
  readonly pitch: number;
}

export interface Chain {
  /** The stations, head end first. */
  readonly st: Station[];
  readonly plates: Placed[];
  /** Each station's distance along the body from the head end. */
  readonly at: number[];
}

const dirOf = (pitch: number): V3 => {
  const a = (pitch * Math.PI) / 180;
  return [-libm.cos(a), 0, -libm.sin(a)];
};
const upOf = (pitch: number): V3 => {
  const a = (pitch * Math.PI) / 180;
  return [-libm.sin(a), 0, libm.cos(a)];
};

/**
 * The plates laid head end first, the plate `anchor` with its front
 * joint at `front` and pitched `pitch` degrees (its back end down), the
 * others turning from it at their joints. Each plate's stations share
 * one frame, so it is rigid; neighboring plates share the joint between
 * them.
 */
export function chain(
  plates: readonly Plate[],
  anchor: number,
  front: V3,
  pitch: number,
): Chain {
  const n = plates.length;
  const pitches = new Array<number>(n);
  const fronts = new Array<V3>(n);
  pitches[anchor] = pitch;
  fronts[anchor] = front;
  for (let k = anchor + 1; k < n; k++) {
    pitches[k] = pitches[k - 1]! + plates[k]!.bend;
    const prev = plates[k - 1]!;
    fronts[k] = add3(fronts[k - 1]!, scale3(dirOf(pitches[k - 1]!), prev.len));
  }
  for (let k = anchor - 1; k >= 0; k--) {
    pitches[k] = pitches[k + 1]! - plates[k]!.bend;
    fronts[k] = sub3(
      fronts[k + 1]!,
      scale3(dirOf(pitches[k]!), plates[k]!.len),
    );
  }
  const st: Station[] = [];
  const at: number[] = [];
  const placed: Placed[] = [];
  let along = 0;
  for (let k = 0; k < n; k++) {
    const pl = plates[k]!;
    const dir = dirOf(pitches[k]!);
    const up = upOf(pitches[k]!);
    const t = scale3(dir, -1);
    const l: V3 = [0, 1, 0];
    const from = st.length;
    for (let i = 0; i < pl.n; i++) {
      const u = (1 - libm.cos((Math.PI * i) / (pl.n - 1))) / 2;
      const w = Math.max(0.05, pl.shape(u));
      const d = Math.max(0.05, (pl.deep ?? pl.shape)(u));
      st.push({
        p: add3(fronts[k]!, scale3(dir, pl.len * u)),
        t,
        u: up,
        l,
        rx: pl.rx * w,
        ry: pl.ry * d,
      });
      at.push(along + pl.len * u);
    }
    along += pl.len;
    placed.push({
      plate: pl,
      from,
      to: st.length - 1,
      front: fronts[k]!,
      dir,
      up,
      pitch: pitches[k]!,
    });
  }
  return { st, plates: placed, at };
}

/** A point on a placed plate: `u` along it from its front, then `side`, `up` and `out` in its own frame. */
export function onPlate(p: Placed, u: number, up = 0, left = 0): V3 {
  return add3(
    add3(p.front, scale3(p.dir, p.plate.len * u)),
    add3(scale3(p.up, up), [0, left, 0]),
  );
}

/** A plate's half width and half depth at `u` along it. */
export function radiiAt(p: Placed, u: number): [number, number] {
  const w = Math.max(0.05, p.plate.shape(u));
  const d = Math.max(0.05, (p.plate.deep ?? p.plate.shape)(u));
  return [p.plate.rx * w, p.plate.ry * d];
}

/**
 * The body's segments, each keyed `s<j>/<part>` as the tube keys them,
 * in the order they are drawn: far to near where the body passes over
 * itself (a scorpion's tail over its back), else tail end first.
 * `pieces` gives a segment's markings, `tone` its step into light or
 * shade, and `fine` how finely its outlines are drawn and whether a
 * segment drawn as before is kept (`drawSegments`).
 */
/** Each segment's part, skin, markings and tone, as `drawChain` styles them. */
export function chainStyles(
  ch: Chain,
  pieces: (j: number, plate: Placed) => Piece[],
  skin: (plate: Placed) => string,
  tone: (p: V3) => number,
): SegmentStyle[] {
  const { st } = ch;
  const plateOf = (j: number): Placed =>
    ch.plates.find((p) => j >= p.from && j < p.to) ??
    ch.plates.find((p) => j === p.to)!;
  const styles: SegmentStyle[] = [];
  for (let j = 0; j < st.length - 1; j++) {
    const p = plateOf(j);
    styles.push({
      part: p.plate.part,
      skin: skin(p),
      pieces: pieces(j, p),
      tone: tone(st[j]!.p),
    });
  }
  return styles;
}

export function drawChain(
  cam: Camera,
  ch: Chain,
  pieces: (j: number, plate: Placed) => Piece[],
  skin: (plate: Placed) => string,
  tone: (p: V3) => number,
  toner: (color: string, k: number) => string,
  outline?: string,
  fine: Parameters<typeof drawSegments>[7] = {},
): Element[] {
  const { st } = ch;
  const n = st.length;
  const items: Drawn[] = [];
  const R = Math.max(...st.map((x) => Math.max(x.rx, x.ry)));
  for (let j = 0; j < n - 1; j++) {
    const a = st[j]!;
    const z = st[j + 1]!;
    items.push({
      index: n - j,
      a: project(cam, a.p),
      b: project(cam, z.p),
      r: Math.max(a.rx, a.ry, z.rx, z.ry),
      da: depthOf(cam, a.p),
      db: depthOf(cam, z.p),
      at: ch.at[j]!,
      reach: 2.2 * R + (ch.at[j + 1]! - ch.at[j]!),
    });
  }
  const { order, over } = drawOrder(items);
  const styles = chainStyles(ch, pieces, skin, tone);
  const segs = drawSegments(cam, st, styles, order, over, toner, outline, fine);
  return order.map((j) => segs.get(j)!);
}

// ----- Markings ------------------------------------------------------------------

/** Each station's place along its plate, 0 its front to 1 its back. */
export function stationU(p: Placed, j: number): number {
  const n = p.to - p.from;
  return n === 0 ? 0 : (1 - libm.cos((Math.PI * (j - p.from)) / n)) / 2;
}

/** A patch on a plate from u0 to u1 along it, as a piece on segment j, or null where it misses. */
export function patch(
  p: Placed,
  j: number,
  part: string,
  id: string,
  color: string,
  u0: number,
  u1: number,
  a: number,
  bb: number,
): Piece | null {
  // Its ends at the nearest stations, so each piece runs its segment's
  // length and reaches into its neighbor's, and no seam shows between.
  const n = p.to - p.from;
  const snap = (u: number): number =>
    stationU(
      p,
      p.from + Math.round((libm.acos(1 - 2 * clamp(u)) / Math.PI) * n),
    );
  const s0 = stationU(p, j);
  const s1 = stationU(p, j + 1);
  if (s1 - s0 < 1e-9 || s0 < snap(u0) - 1e-9 || s1 > snap(u1) + 1e-9) {
    return null;
  }
  return strip(part, id, color, a, bb);
}

/**
 * A round spot on a run of plates (an abdomen's rings), as the piece of
 * it on segment j of plate p, or null where it misses: `at` along the
 * whole run (0 its front, 1 its back), `theta` round it, `half` its
 * half length along the run and `wide` its half width in degrees. One
 * piece with its own outline, so it stays round across segments.
 */
export function spotOn(
  run: readonly Placed[],
  j: number,
  p: Placed,
  part: string,
  id: string,
  color: string,
  at: number,
  theta: number,
  half: number,
  wide: number,
): Piece | null {
  const k = run.indexOf(p);
  if (k < 0) {
    return null;
  }
  const total = run.reduce((s, x) => s + x.plate.len, 0);
  const before = run.slice(0, k).reduce((s, x) => s + x.plate.len, 0);
  const g = (u: number): number => (before + u * p.plate.len) / total;
  const g0 = g(stationU(p, j));
  const g1 = g(stationU(p, j + 1));
  if (at + half < g0 || at - half > g1 || g1 - g0 < 1e-9) {
    return null;
  }
  const t = (u: number): number => (u - g0) / (g1 - g0);
  return {
    part,
    id,
    color,
    at: Array.from({ length: 14 }, (_, m): Corner => {
      const a = (m / 14) * 2 * Math.PI;
      return [t(at + half * libm.cos(a)), theta + wide * libm.sin(a)];
    }),
  };
}

// ----- Round parts --------------------------------------------------------------

/**
 * The outline of an ellipsoid at `center` whose semi-axes are `axes`
 * (each its direction times its radius), as the camera sees it: an
 * orthographic view of an ellipsoid is an ellipse, found exactly.
 */
export function ellipsoid(
  c: Camera,
  center: V3,
  axes: readonly [V3, V3, V3],
  n = 20,
): Vec[] {
  const q = axes.map((a) => project(c, a));
  let a11 = 0;
  let a12 = 0;
  let a22 = 0;
  for (const v of q) {
    a11 += v[0] * v[0];
    a12 += v[0] * v[1];
    a22 += v[1] * v[1];
  }
  const tr = (a11 + a22) / 2;
  const disc = Math.sqrt(Math.max(0, tr * tr - (a11 * a22 - a12 * a12)));
  const l1 = tr + disc;
  const l2 = Math.max(0, tr - disc);
  let e1: Vec =
    Math.abs(a12) > 1e-12 ? [l1 - a22, a12] : a11 >= a22 ? [1, 0] : [0, 1];
  const m = Math.hypot(e1[0], e1[1]) || 1;
  e1 = [e1[0] / m, e1[1] / m];
  const e2: Vec = [-e1[1], e1[0]];
  const o = project(c, center);
  const r1 = Math.sqrt(l1);
  const r2 = Math.sqrt(l2);
  return Array.from({ length: n }, (_, i) => {
    const t = (2 * Math.PI * i) / n;
    return [
      o[0] + e1[0] * r1 * libm.cos(t) + e2[0] * r2 * libm.sin(t),
      o[1] + e1[1] * r1 * libm.cos(t) + e2[1] * r2 * libm.sin(t),
    ];
  });
}

/** Unit axes round a direction: the direction itself and two across it. */
export function axesAbout(d: V3): [V3, V3, V3] {
  const a = len3(d) < 1e-12 ? ([1, 0, 0] as V3) : scale3(d, 1 / len3(d));
  const hint: V3 = Math.abs(a[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const b0 = sub3(
    hint,
    scale3(a, a[0] * hint[0] + a[1] * hint[1] + a[2] * hint[2]),
  );
  const b = scale3(b0, 1 / len3(b0));
  const c: V3 = [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  return [a, b, c];
}

// ----- Jointed limbs ----------------------------------------------------------------

/** A jointed limb: its joints from the body out, each segment's key and width. */
export interface Limb {
  readonly key: string;
  /** -1 the animal's right, near the viewer from the side; 1 its left. */
  readonly side: -1 | 1;
  readonly joints: readonly V3[];
  /** Each segment's key: coxa, femur, tibia, tarsus. */
  readonly segments: readonly string[];
  /** Each joint's half width. */
  readonly radii: readonly number[];
  /** Each segment's color, when not the limb's. */
  readonly colors?: readonly (string | undefined)[];
  /** A band's color at each segment's far end, where it has one: a ringed leg. */
  readonly bands?: readonly (string | undefined)[];
}

/**
 * A limb drawn as rigid segments, each the capsule it projects to, in
 * one color stepped by `tone`, segment colors where given; `hairs`
 * fringes each segment with short bristles, as a tarantula's or a bee's
 * legs are.
 */
export function drawLimb(
  cam: Camera,
  limb: Limb,
  color: string,
  toner: (color: string, k: number) => string,
  tone: number,
  outline?: string,
  hairs?: { readonly color: string; readonly len: number },
): Element {
  const pts = limb.joints.map((p) => project(cam, p));
  const els: Element[] = [];
  for (let i = 0; i < limb.segments.length; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const fill = toner(limb.colors?.[i] ?? color, tone);
    const seg: Element[] = [
      capsule(a, b, limb.radii[i]!, limb.radii[i + 1]!, "shell", fill, outline),
    ];
    const band = limb.bands?.[i];
    if (band !== undefined) {
      const f = 0.68;
      const m: Vec = [lerp(a[0], b[0], f), lerp(a[1], b[1], f)];
      const r = lerp(limb.radii[i]!, limb.radii[i + 1]!, f);
      seg.push(
        capsule(
          m,
          b,
          r * 1.02,
          limb.radii[i + 1]! * 1.02,
          "band",
          toner(band, tone),
          outline,
        ),
      );
    }
    if (hairs !== undefined) {
      seg.push(
        bristles(
          a,
          b,
          limb.radii[i]!,
          limb.radii[i + 1]!,
          hairs.len,
          toner(hairs.color, tone),
        ),
      );
    }
    els.push(group({ key: limb.segments[i]! }, seg));
  }
  return group({ key: limb.key }, els);
}

/**
 * Short bristles along both edges of a segment from a to b, leaning
 * toward b: setae, which make a tarantula's leg read as hairy. A fixed
 * count per segment, so their keys hold.
 */
export function bristles(
  a: Vec,
  b: Vec,
  r0: number,
  r1: number,
  len: number,
  color: string,
  count = 3,
): Element {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const L = Math.hypot(dx, dy) || 1;
  const ux = dx / L;
  const uy = dy / L;
  const lines: Vec[][] = [];
  for (const sd of [-1, 1] as const) {
    for (let i = 0; i < count; i++) {
      const f = (i + 0.5) / count;
      const r = lerp(r0, r1, f);
      const px = a[0] + dx * f - uy * sd * r * 0.9;
      const py = a[1] + dy * f + ux * sd * r * 0.9;
      const ox = -uy * sd * 0.8 + ux * 0.6;
      const oy = ux * sd * 0.8 + uy * 0.6;
      lines.push([
        [px, py],
        [px + ox * len, py + oy * len],
      ]);
    }
  }
  return path(
    lines.flatMap((l) => P.polyline(l)),
    { key: "hairs", color, width: Math.max(0.006, len * 0.22), cap: "round" },
  );
}

/** A joint's knob: a small ellipse round a projected point. */
export function knob(
  at: Vec,
  r: number,
  key: string,
  fill: string,
  outline?: string,
): Element {
  return polygon(
    Array.from({ length: 12 }, (_, i): Vec => {
      const t = (2 * Math.PI * i) / 12;
      return [at[0] + r * libm.cos(t), at[1] + r * libm.sin(t)];
    }),
    { key, ...painted(outline)(fill) },
  );
}

// ----- Shapes ----------------------------------------------------------------------

/**
 * A plate's outline along its length, through the given points, smooth
 * through each: a monotone cubic (Fritsch and Carlson), so the outline
 * swells and narrows without a shoulder at a point on the way and never
 * overshoots between two. The tube's `profile` eases to a stop at every
 * point, which a hard, round plate does not.
 */
export function rounded(pts: readonly (readonly [number, number])[]) {
  const n = pts.length;
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    d.push((pts[i + 1]![1] - pts[i]![1]) / (pts[i + 1]![0] - pts[i]![0]));
  }
  const m: number[] = pts.map((_, i) => {
    if (i === 0) {
      return d[0]!;
    }
    if (i === n - 1) {
      return d[n - 2]!;
    }
    return d[i - 1]! * d[i]! <= 0 ? 0 : (d[i - 1]! + d[i]!) / 2;
  });
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i]! / d[i]!;
    const b = m[i + 1]! / d[i]!;
    const h = Math.hypot(a, b);
    if (h > 3) {
      m[i] = (3 * a * d[i]!) / h;
      m[i + 1] = (3 * b * d[i]!) / h;
    }
  }
  return (u: number): number => {
    if (u <= pts[0]![0]) {
      return pts[0]![1];
    }
    for (let i = 1; i < n; i++) {
      const [u0, v0] = pts[i - 1]!;
      const [u1, v1] = pts[i]!;
      if (u <= u1) {
        const w = u1 - u0;
        const t = (u - u0) / w;
        const t2 = t * t;
        const t3 = t2 * t;
        return (
          (2 * t3 - 3 * t2 + 1) * v0 +
          (t3 - 2 * t2 + t) * w * m[i - 1]! +
          (-2 * t3 + 3 * t2) * v1 +
          (t3 - t2) * w * m[i]!
        );
      }
    }
    return pts[n - 1]![1];
  };
}

// ----- Walking ---------------------------------------------------------------------

/**
 * Where a foot is in an alternating walk, as an arthropod's legs step
 * in two sets (an insect's two tripods, a spider's two tetrapods): how
 * far ahead of its stance it is, in strides, and how high it is lifted,
 * 0 to 1. Each count is one stride, both sets stepping once: the first
 * swings forward lifted while the second pushes back on the ground,
 * then the other way. A count starts and ends with every foot down at
 * its stance, so the walk rests on whole counts.
 */
export function stepOf(
  count: number,
  set: 0 | 1,
): { readonly along: number; readonly lift: number } {
  if (count === 0) {
    return { along: 0, lift: 0 };
  }
  const p = cycle(count).phase;
  const first = p < 0.5;
  const u = (first ? p : p - 0.5) / 0.5;
  const swinging = first === (set === 0);
  if (swinging) {
    const e = smoothstep(u);
    return {
      along: set === 0 ? 0.5 * e : -0.5 + 0.5 * e,
      lift: libm.sin(Math.PI * u),
    };
  }
  return { along: set === 0 ? 0.5 * (1 - u) : -0.5 * u, lift: 0 };
}

/** A tone from -1 (far, a step into shade) to 1 (near, a step into light), by depth. */
export function toneBy(cam: Camera, mid: V3, span: number) {
  const d0 = depthOf(cam, mid);
  return (p: V3): number => clamp((depthOf(cam, p) - d0) / span, -1, 1);
}
