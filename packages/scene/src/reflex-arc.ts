/**
 * How a reflex arc works: a fingertip on something hot, and the arm
 * pulled back before the pain is felt.
 *
 * This is the withdrawal reflex. A sensory nerve cell carries the heat
 * sensed in the skin to the spinal cord, its cell body in the dorsal root
 * ganglion, a swelling on the root just outside the cord (Kenhub, "The
 * reflex arc"; Wikipedia, "Dorsal root ganglion"). It comes in at the back,
 * and in the cord's gray matter it passes the signal to short nerve
 * cells, interneurons, which pass it to the motor nerve cells. Their fibers
 * leave at the front, through the ventral root, to the muscles (Kenhub).
 * The withdrawal reflex has interneurons, one synapse or more (Wikipedia,
 * "Withdrawal reflex"). The flexors of the limb pull and its extensors
 * are let go (Pearson and Gordon, in Principles of Neural Science, as
 * Wikipedia gives them). One interneuron stops the triceps' motor nerve
 * cell, as an inhibitory interneuron stops the antagonist's in the
 * knee jerk (Wikipedia, "Reflex arc"). The knee jerk has no interneuron
 * between its two cells: it is monosynaptic, set off when the tendon is
 * tapped and the muscle spindle stretched, not by pain (Kenhub;
 * Wikipedia, "Reflex arc"). This drawing is not the knee jerk.
 *
 * The brain is told as well. In the cord's back horn the signal is
 * handed to a nerve cell whose fiber crosses in front of the canal, in
 * the anterior commissure, and turns up the cord in the white matter at
 * the front and side of the other half, toward the viewer in a slice;
 * from there the way up is drawn apart, as a broad band, to a small
 * brain (Kenhub and Wikipedia, "Spinothalamic tract"). The
 * hand has begun to move before the pain is felt: the withdrawal is the
 * cord's, and the brain registers the heat afterward (Kenhub). Still,
 * the brain has a say: the reflex is under descending control, larger
 * in people who were distracted (Henrich and others, Neuroscience 491:134,
 * 2022, read as its abstract). No time and no speed is drawn: only the
 * order.
 *
 * The cord is drawn cut across at the fifth cervical segment, where the
 * biceps' nerves come in, wider than deep in the ratio measured there,
 * 13.3 to 7.4 mm (Frostell and others, Frontiers in Neurology 7:238,
 * 2016, read as its abstract), and drawn far larger than the arm. Its
 * gray matter is a butterfly (Kenhub, "Grey matter of the spinal cord"),
 * the front horns broad (Wikipedia, "Anterior grey column"); its outline
 * is judged. The arm is a plain outline, seen from the side, with two
 * muscles under its skin, which swells over them: the biceps shortens
 * and thickens as the elbow bends, and
 * the triceps is drawn out and thinned, as the library's elbow_muscles
 * figure has them. The nerve cells take Cell's neuron's colors.
 */

import { silhouetteOf } from "./anatomy.ts";
import { lined } from "./cell-draw.ts";
import { COLORED } from "./cell-types.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { circle, edgeOf, group, line, named, path, text } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { SKIN } from "./person.ts";

const clamp = (v: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (t: number): number => {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
};
const add = (a: Vec, b: Vec, k = 1): Vec => [a[0] + b[0] * k, a[1] + b[1] * k];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1]];
const len = (a: Vec): number => Math.hypot(a[0], a[1]);
const unit = (a: Vec): Vec => {
  const d = len(a);
  return d === 0 ? [1, 0] : [a[0] / d, a[1] / d];
};
const DEG = Math.PI / 180;
const dir = (deg: number): Vec => [libm.cos(deg * DEG), libm.sin(deg * DEG)];
/** The left-hand normal: for the arm, its front. */
const left = ([x, y]: Vec): Vec => [-y, x];

/** The last step. */
export const LAST = 6;

// ----- Colors -----------------------------------------------------------------------------------------------

const INK = "#c9d1da";
/** The library's skin (person.ts), its default. */
export const ARM_SKIN = SKIN.medium!;
const MUSCLE = "#c8584a";
/** Cell's neuron (cell-types.ts): its membrane, for the sensory cell. */
export const SENSORY = COLORED.neuron.membrane;
/** Its neurotransmitter, for the short cells in the cord. */
export const INTER = COLORED.neuron.neurotransmitter;
/** Its receptors, for the motor cells. */
export const MOTOR = COLORED.neuron.receptors;
/** Its signal, and the signal's own light. */
export const SIGNAL = COLORED.neuron.signal;
const PALE = "#ffe7a6";
const WHITE_MATTER = "#ece3d6";
const GRAY_MATTER = "#a99c9e";
const CORD_EDGE = "#8a7d72";
const HOT = "#d9461f";
const LEADER = "#6b7785";
const BRAIN_FILL = "#e9bcb6";
const BRAIN_DEEP = "#d9a59f";
const BRAIN_EDGE = "#a8736d";
const PLATE = "#5a5f66";
const PLATE_EDGE = "#3b3f45";

/** A filled shape and its line, drawn apart, as a flat figure draws them. */
function edged(
  key: string,
  d: P.Path,
  fill: string,
  stroke: string,
  width: number,
): Element[] {
  return [
    path(d, { key, fill, stroke: null }),
    path(d, { key: `${key}Line`, fill: null, stroke, width }),
  ];
}

function words(
  key: string,
  lines: readonly string[],
  at: Vec,
  opacity = 1,
  align: "center" | "left" | "right" = "center",
  size = 0.22,
): Element {
  return group(
    { key, opacity },
    lines.map((w, i) =>
      text(w, {
        key: `line${i}`,
        at: [at[0], at[1] - i * size * 1.25],
        size,
        fill: INK,
        align,
        valign: "middle",
      }),
    ),
  );
}

// ----- The arm ----------------------------------------------------------------------------------------------

/** The shoulder, and the bones' lengths in the ratio of an adult's: 33, 26 and 19 cm. */
const SHOULDER: Vec = [-5.7, 3.05];
const UPPER = 3.0;
const FOREARM = 2.36;
const PALM = 0.95;
const FINGERS = 0.78;
const UPPER_ANGLE = -80;
/** The forearm's angle at rest, its fingertip on the plate, and bent. */
const REST = -25;
const BENT = 30;
/** The hand, and the fingers, turned from the forearm. */
const WRIST_TURN = -15;
const KNUCKLE_TURN = -8;

/** How far the elbow has bent, 0 at rest and 1 bent: from course 4 to 5. */
export const bendAt = (c: number): number => smooth(c - 4);

interface Joints {
  readonly s: Vec;
  readonly e: Vec;
  readonly w: Vec;
  readonly k: Vec;
  readonly t: Vec;
  /** The forearm's direction. */
  readonly fore: Vec;
}

export function jointsAt(bend: number): Joints {
  const a = lerp(REST, BENT, bend);
  const e = add(SHOULDER, dir(UPPER_ANGLE), UPPER);
  const w = add(e, dir(a), FOREARM);
  const k = add(w, dir(a + WRIST_TURN), PALM);
  const t = add(k, dir(a + WRIST_TURN + KNUCKLE_TURN), FINGERS);
  return { s: SHOULDER, e, w, k, t, fore: dir(a) };
}

/** Half the arm's width at each joint, shoulder to fingertip. */
const WIDTHS = [0.5, 0.36, 0.23, 0.27, 0.12] as const;
/** Where the widths change between joints: the upper arm's middle, the forearm's near the elbow, the palm's. */
const BULGES: readonly (readonly [number, number])[] = [
  [0.4, 0.45],
  [1.25, 0.37],
  [2.6, 0.3],
];
const TIP_R = WIDTHS[4];

/** A point on the arm's bones, with its tangent and its station, 0 at the shoulder to 4 at the fingertip. */
interface Station {
  readonly p: Vec;
  readonly t: Vec;
  readonly u: number;
}

/** Round each joint by a fillet, so the outline never folds on the inside of a bend. */
const FILLETS = [0.7, 0.35, 0.25] as const;

function bones(j: Joints): Station[] {
  const pts = [j.s, j.e, j.w, j.k, j.t];
  const out: Station[] = [];
  // Each joint's fillet: where it leaves the bone before and joins the one after.
  const cuts = [1, 2, 3].map((i) => {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const c = pts[i + 1]!;
    const d1 = unit(sub(b, a));
    const d2 = unit(sub(c, b));
    const cross = d1[0] * d2[1] - d1[1] * d2[0];
    const dot = clamp(d1[0] * d2[0] + d1[1] * d2[1], -1, 1);
    const turn = libm.acos(dot);
    const r = FILLETS[i - 1]!;
    const tl = Math.min(
      r * libm.tan(turn / 2),
      0.4 * len(sub(b, a)),
      0.4 * len(sub(c, b)),
    );
    return { from: add(b, d1, -tl), to: add(b, d2, tl), d1, d2, cross, tl, b };
  });
  const STEPS = 22;
  const segment = (a: Vec, b: Vec, u0: number, u1: number) => {
    const t = unit(sub(b, a));
    for (let i = 0; i < STEPS; i++) {
      const f = i / STEPS;
      out.push({ p: add(a, sub(b, a), f), t, u: lerp(u0, u1, f) });
    }
  };
  let from = pts[0]!;
  let u = 0;
  for (let i = 0; i < 3; i++) {
    const cut = cuts[i]!;
    const span = len(sub(pts[i + 1]!, pts[i]!));
    const uFrom = i + 1 - cut.tl / span;
    segment(from, cut.from, u, uFrom);
    // The fillet, as a quadratic through the joint, its tangent turning.
    const nextSpan = len(sub(pts[i + 2]!, pts[i + 1]!));
    const uTo = i + 1 + cut.tl / nextSpan;
    for (let k = 0; k < 10; k++) {
      const f = k / 10;
      const p0 = cut.from;
      const p1 = cut.b;
      const p2 = cut.to;
      const p: Vec = [
        (1 - f) * (1 - f) * p0[0] + 2 * (1 - f) * f * p1[0] + f * f * p2[0],
        (1 - f) * (1 - f) * p0[1] + 2 * (1 - f) * f * p1[1] + f * f * p2[1],
      ];
      const t = unit([
        2 * (1 - f) * (p1[0] - p0[0]) + 2 * f * (p2[0] - p1[0]),
        2 * (1 - f) * (p1[1] - p0[1]) + 2 * f * (p2[1] - p1[1]),
      ]);
      out.push({ p, t, u: lerp(uFrom, uTo, f) });
    }
    from = cut.to;
    u = uTo;
  }
  segment(from, pts[4]!, u, 4);
  out.push({ p: pts[4]!, t: unit(sub(pts[4]!, pts[3]!)), u: 4 });
  return out;
}

/** Half the arm's width at a station. */
function widthAt(u: number): number {
  const knots: [number, number][] = [
    [0, WIDTHS[0]],
    ...BULGES.slice(0, 1).map(([a, b]): [number, number] => [a, b]),
    [1, WIDTHS[1]],
    [BULGES[1]![0], BULGES[1]![1]],
    [2, WIDTHS[2]],
    [BULGES[2]![0], BULGES[2]![1]],
    [3, WIDTHS[3]],
    [4, WIDTHS[4]],
  ];
  for (let i = 1; i < knots.length; i++) {
    const [u0, w0] = knots[i - 1]!;
    const [u1, w1] = knots[i]!;
    if (u <= u1) {
      const f = smooth((u - u0) / (u1 - u0));
      return lerp(w0, w1, f);
    }
  }
  return WIDTHS[4];
}

/** A point on the arm: a station along it, and a share of its half-width to the front (+) or back (−). */
function onArm(st: readonly Station[], u: number, k: number): Vec {
  let i = 1;
  while (i < st.length - 1 && st[i]!.u < u) {
    i++;
  }
  const a = st[i - 1]!;
  const b = st[i]!;
  const f = b.u === a.u ? 0 : clamp((u - a.u) / (b.u - a.u), 0, 1);
  const p = add(a.p, sub(b.p, a.p), f);
  const t = unit(add(a.t, sub(b.t, a.t), f));
  return add(p, left(t), k * widthAt(u));
}

/** How far the skin stands over a muscle under it, and how fast its swell falls away along the arm. */
const OVER = 0.07;
const FALL = 1.6;

/**
 * One bone's stretch of the arm, shoulder to elbow, elbow to wrist and
 * so on: straight, its width as the arm's, round at each end. The arm is
 * drawn as these laid over each other, so a bent elbow has its crease.
 * Where a muscle under it would stand beyond its width, the skin swells
 * over it, so the muscle is always under the skin.
 */
function tube(
  a: Vec,
  b: Vec,
  u0: number,
  u1: number,
  under: readonly Vec[] = [],
): Vec[] {
  const d = unit(sub(b, a));
  const n = left(d);
  const L = len(sub(b, a));
  const STEPS = 24;
  // Each point under the skin, as how far along this stretch and how far to its front.
  const held = under.map((q): Vec => {
    const r = sub(q, a);
    return [r[0] * d[0] + r[1] * d[1], r[0] * n[0] + r[1] * n[1]];
  });
  const swell = (along: number, sign: number): number => {
    let most = 0;
    for (const [t, o] of held) {
      if (o * sign > 0) {
        const dt = t - along;
        most = Math.max(most, Math.abs(o) + OVER - FALL * dt * dt);
      }
    }
    return most;
  };
  const at = (i: number) => {
    const f = i / STEPS;
    const w = widthAt(lerp(u0, u1, f));
    return {
      p: add(a, d, L * f),
      front: Math.max(w, swell(L * f, 1)),
      back: Math.max(w, swell(L * f, -1)),
    };
  };
  const front = Array.from({ length: STEPS + 1 }, (_, i) => {
    const { p, front: w } = at(i);
    return add(p, n, w);
  });
  const back = Array.from({ length: STEPS + 1 }, (_, i) => {
    const { p, back: w } = at(i);
    return add(p, n, -w);
  });
  const cap = (centre: Vec, r: number, from: number): Vec[] =>
    Array.from({ length: 11 }, (_, i) => {
      const t = from - (Math.PI * (i + 1)) / 12;
      return add(centre, [libm.cos(t), libm.sin(t)], r);
    });
  const heading = libm.atan2(n[1], n[0]);
  return [
    ...front,
    ...cap(b, widthAt(u1), heading),
    ...back.reverse(),
    ...cap(a, widthAt(u0), heading + Math.PI),
  ];
}

/** How far a point is from a bone, from one joint to the next. */
function toBone(q: Vec, a: Vec, b: Vec): number {
  const ab = sub(b, a);
  const t = clamp(
    ((q[0] - a[0]) * ab[0] + (q[1] - a[1]) * ab[1]) /
      (ab[0] * ab[0] + ab[1] * ab[1]),
    0,
    1,
  );
  return len(sub(q, add(a, ab, t)));
}

/** The arm's stretches, shoulder to fingertip, the skin over the muscles. */
function armTubes(j: Joints, m: Muscles): Vec[][] {
  const { biceps, triceps } = muscleShapes(m);
  // Each point of a muscle is under the stretch whose bone is nearest it.
  const nearUpper = (q: Vec) => toBone(q, j.s, j.e) <= toBone(q, j.e, j.w);
  const under = [...biceps, ...triceps];
  return [
    tube(j.s, j.e, 0, 1, under.filter(nearUpper)),
    tube(
      j.e,
      j.w,
      1,
      2,
      under.filter((q) => !nearUpper(q)),
    ),
    tube(j.w, j.k, 2, 3),
    tube(j.k, j.t, 3, 4),
  ];
}

/** The hand's thumb, along the palm's underside, and the two fingers behind. */
function handParts(j: Joints): { thumb: Vec[]; far: Vec[][] } {
  const palmDir = unit(sub(j.k, j.w));
  const up0 = left(palmDir);
  const down: Vec = [-up0[0], -up0[1]];
  const base = add(add(j.w, palmDir, 0.2), down, 0.1);
  const tipAt = add(add(j.w, palmDir, 0.72), down, 0.32);
  const thumbDir = unit(sub(tipAt, base));
  const n = left(thumbDir);
  const thumb: Vec[] = [];
  const steps = 10;
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const p = add(base, sub(tipAt, base), f);
    thumb.push(add(p, n, lerp(0.15, 0.11, f)));
  }
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI / 2 - (Math.PI * i) / 8;
    const rot = libm.atan2(thumbDir[1], thumbDir[0]) + a;
    thumb.push(add(tipAt, [libm.cos(rot), libm.sin(rot)], 0.11));
  }
  for (let i = steps; i >= 0; i--) {
    const f = i / steps;
    const p = add(base, sub(tipAt, base), f);
    thumb.push(add(p, n, -lerp(0.15, 0.11, f)));
  }
  const fingerDir = unit(sub(j.t, j.k));
  const up = left(fingerDir);
  const far = [0.62, 0.84].map((short, i) => {
    const from = add(j.k, up, 0.08 + 0.06 * i);
    const to = add(add(from, fingerDir, FINGERS * short), up, -0.02);
    const r = 0.1;
    const d = unit(sub(to, from));
    const m = left(d);
    const loop: Vec[] = [];
    for (let s = 0; s <= 6; s++) {
      loop.push(add(add(from, sub(to, from), s / 6), m, r));
    }
    for (let s = 0; s <= 8; s++) {
      const a = libm.atan2(m[1], m[0]) - (Math.PI * s) / 8;
      loop.push(add(to, [libm.cos(a), libm.sin(a)], r));
    }
    for (let s = 6; s >= 0; s--) {
      loop.push(add(add(from, sub(to, from), s / 6), m, -r));
    }
    return loop;
  });
  return { thumb, far };
}

// ----- The muscles ------------------------------------------------------------------------------------------

/**
 * A muscle as a spindle from its origin to its insertion, its widest a
 * little past the middle. As the biceps shortens it thickens, as much
 * as elbow_muscles' biceps does, 45% for 22% shorter, which is as its
 * length to the power 1.5; the triceps thins as it is drawn out, as its
 * length to the power 0.5, judged.
 */
function spindle(from: Vec, to: Vec, half: number, bulge: number): Vec[] {
  const d = unit(sub(to, from));
  const n = left(d);
  const L = len(sub(to, from));
  const side = (sign: number) =>
    Array.from({ length: 33 }, (_, i) => {
      const f = i / 32;
      // Fullest at 55%, tapering to tendon at each end.
      const s = libm.sin(Math.PI * Math.min(1, f / 1.1 + f * f * 0.09));
      const w = half * Math.max(0.12, s) * (sign > 0 ? 1 + bulge : 1 - bulge);
      return add(add(from, d, L * f), n, sign * w);
    });
  return [...side(1), ...side(-1).reverse()];
}

export interface Muscles {
  readonly biceps: { from: Vec; to: Vec; half: number };
  readonly triceps: { from: Vec; to: Vec; half: number };
}

/** The two muscles' outlines. */
export function muscleShapes(m: Muscles): { biceps: Vec[]; triceps: Vec[] } {
  return {
    biceps: spindle(m.biceps.from, m.biceps.to, m.biceps.half, 0.25),
    triceps: spindle(m.triceps.from, m.triceps.to, m.triceps.half, -0.2),
  };
}

/** The arm's outline at a count, in four stretches, and its muscles. */
export function armAt(c: number): {
  tubes: Vec[][];
  biceps: Vec[];
  triceps: Vec[];
} {
  const bend = bendAt(c);
  const m = musclesAt(bend);
  return { tubes: armTubes(jointsAt(bend), m), ...muscleShapes(m) };
}

const BICEPS_HALF = 0.17;
const TRICEPS_HALF = 0.19;

export function musclesAt(bend: number): Muscles {
  const at = (b: number) => {
    const j = jointsAt(b);
    const st = bones(j);
    const f = j.fore;
    const n = left(f);
    return {
      bFrom: onArm(st, 0.16, 0.3),
      bTo: add(add(j.e, f, 0.4), n, 0.03),
      tFrom: onArm(st, 0.2, -0.42),
      // The olecranon, behind the elbow.
      tTo: add(add(j.e, f, -0.1), n, -0.06),
    };
  };
  const rest = at(0);
  const now = at(bend);
  const bL0 = len(sub(rest.bTo, rest.bFrom));
  const bL = len(sub(now.bTo, now.bFrom));
  const tL0 = len(sub(rest.tTo, rest.tFrom));
  const tL = len(sub(now.tTo, now.tFrom));
  return {
    biceps: {
      from: now.bFrom,
      to: now.bTo,
      half: BICEPS_HALF * libm.pow(bL0 / bL, 1.5),
    },
    triceps: {
      from: now.tFrom,
      to: now.tTo,
      half: TRICEPS_HALF * libm.pow(tL0 / tL, 0.5),
    },
  };
}

// ----- The hot plate ----------------------------------------------------------------------------------------

const REST_JOINTS = jointsAt(0);
/** The plate's top, under the fingertip at rest. */
export const PLATE_TOP = REST_JOINTS.t[1] - TIP_R;
const PLATE_X = REST_JOINTS.t[0] + 0.15;
const PLATE_HALF = 1.15;
const PLATE_DEEP = 0.34;

function plateEl(): Element {
  const top = PLATE_TOP;
  const x0 = PLATE_X - PLATE_HALF;
  const x1 = PLATE_X + PLATE_HALF;
  const waves = [0.55, 0.95].map((dx, i) => {
    const x = PLATE_X + dx;
    const pts = Array.from({ length: 13 }, (_, k): Vec => {
      const f = k / 12;
      return [x + 0.07 * libm.sin(f * Math.PI * 3 + i), top + 0.12 + f * 0.62];
    });
    return path(P.smooth(pts), {
      key: `heat${i}`,
      stroke: HOT,
      width: 0.035,
      fill: null,
      cap: "round",
    });
  });
  return group({ key: "hot", trueColor: true }, [
    ...edged(
      "plate",
      P.rect(x0, top - PLATE_DEEP, x1 - x0, PLATE_DEEP),
      PLATE,
      PLATE_EDGE,
      0.03,
    ),
    path(P.rect(x0 + 0.18, top - 0.07, x1 - x0 - 0.36, 0.07), {
      key: "burner",
      fill: HOT,
      stroke: null,
    }),
    ...waves,
  ]);
}

// ----- The cord, cut across ---------------------------------------------------------------------------------

/** The section's middle and its half-width and half-depth, 13.3 to 7.4 as at C5. */
const CORD: Vec = [3.9, 0.55];
const CORD_A = 2.65;
const CORD_B = (CORD_A * 7.4) / 13.3;
/** A point of the section, from its middle, in shares of its half-width and half-depth: the back is up. */
export const inCord = ([u, v]: Vec): Vec => [
  CORD[0] + CORD_A * u,
  CORD[1] + CORD_B * v,
];

/** The gray matter's right half, from the back of the commissure round to its front: judged, after Kenhub's butterfly. */
const GRAY_HALF: readonly Vec[] = [
  [0, 0.12],
  [0.1, 0.16],
  [0.18, 0.3],
  [0.25, 0.5],
  [0.3, 0.7],
  [0.34, 0.84],
  [0.4, 0.82],
  [0.4, 0.66],
  [0.36, 0.48],
  [0.35, 0.3],
  [0.42, 0.14],
  [0.55, 0.02],
  [0.66, -0.16],
  [0.68, -0.38],
  [0.6, -0.58],
  [0.46, -0.68],
  [0.32, -0.66],
  [0.2, -0.52],
  [0.1, -0.32],
  [0.05, -0.16],
  [0, -0.14],
];

/** The gray matter as one loop: the right half down, the left half back up. */
export function grayLoop(): Vec[] {
  const right = GRAY_HALF.map(inCord);
  const leftHalf = GRAY_HALF.slice(1, -1)
    .map(([u, v]): Vec => [-u, v])
    .reverse()
    .map(inCord);
  return [...right, ...leftHalf];
}

/** Where the sensory root leaves the cord's back, and the swelling on it. */
const ROOT_IN: Vec = [-0.4, 0.92];
export const GANGLION: Vec = [0.55, 0.98];
const GANGLION_R: Vec = [0.42, 0.29];
/** Where the motor root leaves the cord's front, and where the nerve divides into the two roots. */
const ROOT_OUT: Vec = [-0.56, -0.83];
const JOIN: Vec = [-0.5, 1.15];

/** The cells in the cord, in its shares. */
const SENSORY_END: Vec = [-0.27, 0.48];
const INTER_AT: Vec = [-0.24, 0.3];
const STOP_AT: Vec = [-0.12, 0.08];
const BICEPS_CELL: Vec = [-0.55, -0.3];
const TRICEPS_CELL: Vec = [-0.34, -0.52];
const UP_CELL: Vec = [-0.33, 0.64];
/** The brain, seen from the side, its front to the right, and the foot of its stem, where the way up ends. */
const BRAIN: Vec = [6.2, 2.98];
const BRAIN_STEM: Vec = [5.93, 2.06];
/**
 * Where the fiber to the brain turns up the cord, toward the viewer: in
 * the white matter at the front and side of the other half, clear of its
 * gray, as the spinothalamic tract runs (Kenhub, "Spinothalamic tract").
 */
export const UP_TRACT: Vec = [0.76, -0.52];

function cordEl(): Element {
  const outline = Array.from({ length: 72 }, (_, i): Vec => {
    const a = (i / 72) * 2 * Math.PI;
    return inCord([libm.cos(a), libm.sin(a)]);
  });
  // The front's deep cleft, and the back's shallow groove and septum.
  const cleft: Vec[] = [
    inCord([-0.05, -0.97]),
    inCord([-0.025, -0.72]),
    inCord([0.025, -0.72]),
    inCord([0.05, -0.97]),
  ];
  return group({ key: "cord", trueColor: true }, [
    path(P.polyline(outline, true), {
      key: "white",
      fill: WHITE_MATTER,
      stroke: null,
    }),
    path(P.smooth(grayLoop(), true), {
      key: "gray",
      fill: GRAY_MATTER,
      stroke: null,
    }),
    path(P.polyline(outline, true), {
      key: "surface",
      fill: null,
      stroke: CORD_EDGE,
      width: 0.035,
    }),
    path(P.polyline(cleft, false), {
      key: "cleft",
      stroke: CORD_EDGE,
      fill: null,
      width: 0.03,
    }),
    line(inCord([0, 0.99]), inCord([0, 0.16]), {
      key: "septum",
      color: CORD_EDGE,
      width: 0.02,
    }),
    circle(0.05, {
      key: "canal",
      at: inCord([0, 0]),
      fill: CORD_EDGE,
      stroke: null,
    }),
  ]);
}

/** The nerve's width, and its roots': one, so it divides with no step. */
const ROOT_W = 0.26;

/** A cubic curve, sampled. */
function cubic(a: Vec, b: Vec, c: Vec, d: Vec, n = 24): Vec[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const u = 1 - t;
    return [
      u * u * u * a[0] +
        3 * u * u * t * b[0] +
        3 * u * t * t * c[0] +
        t * t * t * d[0],
      u * u * u * a[1] +
        3 * u * u * t * b[1] +
        3 * u * t * t * c[1] +
        t * t * t * d[1],
    ];
  });
}

/** Into the cord at a point of its surface, square to it. */
function inward([u, v]: Vec): Vec {
  return unit([-u / CORD_A, -v / CORD_B]);
}

/** The nerve's way out of the cord, from where it divides: its direction there, along the nerve. */
function divides(): Vec {
  const at = P.tangentAt(P.smooth(NERVE), 0)!;
  const d = unit(at.dir);
  return [-d[0], -d[1]];
}

/**
 * The two roots, each leaving the nerve along it where it divides, so it
 * forks smoothly: the dorsal through its swelling into the cord's back,
 * the ventral round into its front.
 */
function dorsalRoot(): Vec[] {
  const out = divides();
  const into = inward(ROOT_IN);
  // Through the swelling at a slant, rising toward the cord's back.
  const through = dir(40);
  return [
    ...cubic(JOIN, add(JOIN, out, 0.6), add(GANGLION, through, -0.6), GANGLION),
    ...cubic(
      GANGLION,
      add(GANGLION, through, 0.6),
      add(inCord(ROOT_IN), into, -1.1),
      inCord(ROOT_IN),
    ).slice(1),
  ];
}

function ventralRoot(): Vec[] {
  const out = divides();
  // Into the cord's front at a slant, from the side the nerve comes.
  const into = unit(add(inward(ROOT_OUT), out, 0.4));
  return cubic(
    JOIN,
    add(JOIN, out, 1.2),
    add(inCord(ROOT_OUT), into, -0.9),
    inCord(ROOT_OUT),
  );
}

/** A course offset sideways from another, by a share that eases from one offset to another along its first half. */
function beside(pts: readonly Vec[], from: number, to: number): Vec[] {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)]!;
    const b = pts[Math.min(pts.length - 1, i + 1)]!;
    const o = lerp(from, to, smooth(i / (pts.length - 1) / 0.5));
    return add(p, left(unit(sub(b, a))), o);
  });
}

/** The nerve where it divides: its direction out of the cord there, and the two roots. */
export function forkOf(): { out: Vec; dorsal: Vec[]; ventral: Vec[] } {
  return { out: divides(), dorsal: dorsalRoot(), ventral: ventralRoot() };
}

/** The roots, the swelling, and the nerve they make, drawn under the fibers. */
function rootsEl(): Element {
  const ganglion = edged(
    "ganglion",
    P.ellipse(GANGLION[0], GANGLION[1], GANGLION_R[0], GANGLION_R[1]),
    "#e8d9b8",
    CORD_EDGE,
    0.03,
  );
  const sheath = (key: string, pts: readonly Vec[], w: number) =>
    path(P.smooth(pts), {
      key,
      stroke: "#e8d9b8",
      width: w,
      fill: null,
      cap: "round",
    });
  return group({ key: "roots", trueColor: true }, [
    path(P.polyline(dorsalRoot()), {
      key: "dorsalRoot",
      stroke: "#e8d9b8",
      width: ROOT_W,
      fill: null,
      cap: "round",
      join: "round",
    }),
    path(P.polyline(ventralRoot()), {
      key: "ventralRoot",
      stroke: "#e8d9b8",
      width: ROOT_W,
      fill: null,
      cap: "round",
      join: "round",
    }),
    sheath("nerve", NERVE, ROOT_W),
    ...ganglion,
  ]);
}

/** The nerve from where the roots meet, up and over to the shoulder. */
const NERVE: readonly Vec[] = [
  JOIN,
  [-0.8, 1.5],
  [-1.0, 2.45],
  [-1.6, 3.3],
  [-2.7, 3.62],
  [-4.2, 3.65],
  [-5.3, 3.5],
];

// ----- The nerve cells --------------------------------------------------------------------------------------

/** A course offset sideways from the nerve's middle, so the fibers in it run side by side. */
function alongNerve(offset: number): Vec[] {
  const pts = P.smooth(NERVE);
  const flat: Vec[] = [];
  for (let i = 0; i <= 40; i++) {
    const at = P.tangentAt(pts, i / 40)!;
    flat.push(add(at.at, left(unit(at.dir)), offset));
  }
  return flat;
}

interface Fibers {
  readonly sensory: Vec[];
  readonly inter: Vec[];
  readonly stop: Vec[];
  readonly motor: Vec[];
  readonly quiet: Vec[];
  readonly up: Vec[];
  readonly way: Vec[];
  readonly receptor: Vec;
}

function fibersAt(st: readonly Station[], j: Joints, m: Muscles): Fibers {
  // In the arm: from the fingertip's pad back along the arm to the shoulder.
  const armIn: Vec[] = [
    onArm(st, 3.88, -0.45),
    onArm(st, 3.4, -0.25),
    onArm(st, 3.0, -0.15),
    onArm(st, 2.0, -0.05),
    onArm(st, 1.0, 0.0),
    onArm(st, 0.5, 0.02),
    onArm(st, 0.12, 0.05),
  ];
  const enter: Vec = add(j.s, [0.15, 0.35]);
  const nerveIn = alongNerve(-0.075).slice().reverse();
  const nerveOut = alongNerve(0.005);
  const sensory: Vec[] = [
    ...armIn,
    enter,
    ...nerveIn.slice(0, -1),
    ...beside(dorsalRoot(), 0.075, 0),
    inCord([-0.36, 0.78]),
    inCord(SENSORY_END),
  ];
  const ventral = ventralRoot();
  const motorCord: Vec[] = [
    inCord(BICEPS_CELL),
    inCord([-0.58, -0.72]),
    ...beside(ventral, -0.005, 0.04).reverse().slice(0, -1),
  ];
  const bMid = add(m.biceps.from, sub(m.biceps.to, m.biceps.from), 0.5);
  const tMid = add(m.triceps.from, sub(m.triceps.to, m.triceps.from), 0.45);
  const motor: Vec[] = [
    ...motorCord,
    ...nerveOut,
    enter,
    onArm(st, 0.18, 0.12),
    onArm(st, 0.32, 0.25),
    bMid,
  ];
  const quiet: Vec[] = [
    inCord(TRICEPS_CELL),
    inCord([-0.46, -0.74]),
    ...beside(ventral, -0.075, -0.04).reverse().slice(0, -1),
    ...alongNerve(0.075),
    add(enter, [-0.1, 0.02]),
    onArm(st, 0.18, -0.15),
    onArm(st, 0.3, -0.3),
    tMid,
  ];
  return {
    sensory,
    inter: [
      inCord([-0.26, 0.42]),
      inCord(INTER_AT),
      inCord([-0.4, 0.0]),
      inCord(BICEPS_CELL),
    ],
    stop: [
      inCord([-0.22, 0.42]),
      inCord(STOP_AT),
      inCord([-0.2, -0.3]),
      inCord(TRICEPS_CELL),
    ],
    motor,
    quiet,
    // Across in front of the canal, round under the front horn, to where it turns up the cord.
    up: [
      inCord([-0.3, 0.55]),
      inCord(UP_CELL),
      inCord([-0.16, 0.2]),
      inCord([0, -0.24]),
      inCord([0.08, -0.56]),
      inCord([0.3, -0.8]),
      inCord([0.58, -0.74]),
      inCord(UP_TRACT),
    ],
    way: [inCord(UP_TRACT), [6.85, 0.2], [7.0, 1.1], [6.7, 1.75], BRAIN_STEM],
    receptor: onArm(st, 3.88, -0.45),
  };
}

const FIBER_W = 0.06;
const CORE_W = 0.03;

/** A nerve cell's fiber, and over it the way its signal has come, and where the signal is. */
function fiberEl(
  key: string,
  pts: readonly Vec[],
  color: string,
  reached: number,
  opts: { dash?: readonly number[]; opacity?: number } = {},
): Element {
  const d = P.smooth(pts);
  const out: Element[] = [
    path(d, {
      key: "fiber",
      stroke: color,
      width: FIBER_W,
      fill: null,
      cap: "round",
      join: "round",
      ...(opts.dash === undefined ? {} : { dash: opts.dash }),
    }),
  ];
  if (reached > 0) {
    out.push(
      path(P.trimPath(d, reached), {
        key: "come",
        stroke: SIGNAL,
        width: CORE_W,
        fill: null,
        cap: "round",
        join: "round",
      }),
    );
  }
  if (reached > 0 && reached < 1) {
    const at = P.pointAt(d, reached)!;
    out.push(
      circle(0.17, {
        key: "glow",
        at,
        fill: SIGNAL,
        stroke: null,
        opacity: 0.3,
      }),
      ...edged("signal", P.circle(at[0], at[1], 0.075), PALE, SIGNAL, 0.025),
    );
  }
  return group(
    {
      key,
      trueColor: true,
      ...(opts.opacity === undefined ? {} : { opacity: opts.opacity }),
    },
    out,
  );
}

/** A nerve cell's body, round, in its color. */
function soma(key: string, at: Vec, color: string, r = 0.1, lit = 0): Element {
  return group({ key, trueColor: true }, [
    ...(lit > 0
      ? [
          circle(r * 2, {
            key: "glow",
            at,
            fill: SIGNAL,
            stroke: null,
            opacity: 0.3 * lit,
          }),
        ]
      : []),
    ...edged(
      "body",
      P.circle(at[0], at[1], r),
      COLORED.neuron.cytoplasm,
      color,
      0.035,
    ),
  ]);
}

/** Where one cell's fiber ends on the next: a knob, or a bar where it stops it. */
function ending(
  key: string,
  at: Vec,
  from: Vec,
  color: string,
  stops: boolean,
): Element {
  if (!stops) {
    return circle(0.055, {
      key,
      at,
      fill: color,
      stroke: null,
      trueColor: true,
    });
  }
  const d = unit(sub(at, from));
  const n = left(d);
  return line(add(at, n, 0.1), add(at, n, -0.1), {
    key,
    color,
    width: 0.05,
    cap: "round",
    trueColor: true,
  });
}

/** Near the end of a course of points, a little short of its last. */
const shortOf = (pts: readonly Vec[], by: number): Vec => {
  const a = pts.at(-1)!;
  const b = pts.at(-2)!;
  return add(a, unit(sub(b, a)), by);
};

// ----- The picture ------------------------------------------------------------------------------------------

export interface ReflexArcBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}

/** How far each signal has come, by the course: in, across, out; and across the cord to where it turns up, then up it. */
export function reachedAt(c: number): {
  felt: number;
  sensory: number;
  inter: number;
  motor: number;
  rise: number;
  up: number;
} {
  return {
    felt: smooth(c / 0.6),
    sensory: clamp(c - 1, 0, 1),
    inter: clamp(c - 2, 0, 1),
    motor: clamp(c - 3, 0, 1),
    rise: clamp(c - 2, 0, 1),
    up: clamp((c - 3) / 3, 0, 1),
  };
}

function armEl(j: Joints, m: Muscles, c: number): Element {
  const tubes = armTubes(j, m);
  const shapes = muscleShapes(m);
  const { thumb, far } = handParts(j);
  const skinEdge = edgeOf(ARM_SKIN);
  const farSkin = "#cf9f78";
  const pulling = smooth((c - 3.6) / 0.4);
  return group({ key: "armDrawn", trueColor: true }, [
    group(
      { key: "behind" },
      far.flatMap((f, i) =>
        edged(`farFinger${i}`, P.smooth(f, true), farSkin, skinEdge, 0.025),
      ),
    ),
    group({ key: "armEdge" }, [
      ...tubes.map((t, i) =>
        path(P.polyline(t, true), {
          key: `edge${i}`,
          fill: null,
          stroke: skinEdge,
          width: 0.07,
          join: "round",
        }),
      ),
    ]),
    group(
      { key: "arm" },
      tubes.slice(0, 2).map((t, i) =>
        path(P.polyline(t, true), {
          key: `skin${i}`,
          fill: ARM_SKIN,
          stroke: null,
        }),
      ),
    ),
    group({ key: "pulling" }, [
      path(P.polyline(shapes.biceps, true), {
        key: "belly",
        fill: MUSCLE,
        stroke: null,
        opacity: lerp(0.78, 1, pulling),
      }),
    ]),
    group({ key: "letGo" }, [
      path(P.polyline(shapes.triceps, true), {
        key: "belly",
        fill: MUSCLE,
        stroke: null,
        opacity: lerp(0.78, 0.62, pulling),
      }),
    ]),
    group({ key: "hand" }, [
      ...tubes.slice(2).map((t, i) =>
        path(P.polyline(t, true), {
          key: `skin${i}`,
          fill: ARM_SKIN,
          stroke: null,
        }),
      ),
      ...edged("thumb", P.smooth(thumb, true), ARM_SKIN, skinEdge, 0.03),
    ]),
  ]);
}

/** A thin line from a label to what it names, dark enough to show over the pale cord and on either ground. */
function leader(key: string, from: Vec, to: Vec, opacity: number): Element {
  return line(from, to, {
    key,
    color: LEADER,
    width: 0.025,
    opacity,
    trueColor: true,
  });
}

/** Where the triceps' words are, under the elbow. */
const TRICEPS_WORDS: Vec = [-6.3, -0.95];

function labelsOf(c: number, tricepsAt: Vec): Element[] {
  const out: Element[] = [
    words(
      "hotWords",
      ["something hot"],
      [PLATE_X, PLATE_TOP - PLATE_DEEP - 0.25],
    ),
    words("backWords", ["back"], add(inCord([0, 1]), [0, 0.25])),
    words("frontWords", ["front"], add(inCord([0, -1]), [0, -0.25])),
    words(
      "cordWords",
      ["the spinal cord, cut across,", "drawn far larger than the arm"],
      [CORD[0] + 0.3, CORD[1] - CORD_B - 0.72],
    ),
  ];
  const seen = (from: number) => smooth((c - from) / 0.4);
  // Beside the fingertip until the hand moves.
  const moved = bendAt(c);
  if (c > 0.4 && moved < 0.3) {
    out.push(
      words(
        "skinWords",
        ["heat sensed", "in the skin"],
        [PLATE_X - PLATE_HALF - 0.15, PLATE_TOP + 0.3],
        seen(0.4) * (1 - moved / 0.3),
        "right",
      ),
    );
  }
  if (c > 1) {
    out.push(
      words(
        "sensoryWords",
        ["a sensory nerve cell,", "its body in a swelling", "outside the cord"],
        [-0.55, 2.55],
        seen(1),
        "left",
      ),
    );
  }
  if (c > 2) {
    const at: Vec = [1.65, -1.75];
    out.push(
      words(
        "interWords",
        ["short nerve cells", "in the cord"],
        at,
        seen(2),
        "right",
      ),
      leader(
        "interLeader",
        [at[0] + 0.08, at[1] + 0.05],
        inCord([-0.16, 0.04]),
        seen(2),
      ),
    );
  }
  if (c > 3) {
    const at: Vec = [1.65, -0.95];
    out.push(
      words("motorWords", ["motor nerve cells"], at, seen(3), "right"),
      leader(
        "motorLeader",
        [at[0] + 0.08, at[1] + 0.02],
        inCord([-0.6, -0.36]),
        seen(3),
      ),
    );
  }
  if (c > 3.5) {
    out.push(
      words(
        "bicepsWords",
        ["the biceps", "pulls"],
        [-4.4, 2.25],
        seen(3.6),
        "left",
      ),
      words(
        "tricepsWords",
        ["the triceps", "is let go"],
        TRICEPS_WORDS,
        seen(3.6),
      ),
      leader(
        "tricepsLeader",
        add(TRICEPS_WORDS, [0, 0.2]),
        tricepsAt,
        seen(3.6),
      ),
    );
  }
  if (c > 1.8) {
    out.push(
      words(
        "upWords",
        c >= 5.5
          ? [
              "up the cord to the brain,",
              "where the pain is felt,",
              "after the hand has moved",
            ]
          : ["up the cord", "to the brain"],
        [5.2, 3.6],
        seen(1.8),
        "right",
      ),
    );
  }
  return out;
}

/** A point of the brain, from its middle. */
const inBrain = ([x, y]: Vec): Vec => [BRAIN[0] + x, BRAIN[1] + y];

/** The cerebrum's outline, front to the right: judged, a plain brain from the side. */
const CEREBRUM: readonly Vec[] = [
  [-0.86, 0.02],
  [-0.78, 0.33],
  [-0.55, 0.53],
  [-0.2, 0.62],
  [0.2, 0.6],
  [0.55, 0.46],
  [0.8, 0.2],
  [0.86, -0.08],
  [0.72, -0.24],
  [0.46, -0.22],
  [0.32, -0.36],
  [0.02, -0.46],
  [-0.32, -0.4],
  [-0.6, -0.28],
  [-0.8, -0.14],
];

/**
 * A small plain brain from the side, at the end of the way up: its
 * cerebrum with the two great grooves, its cerebellum, its stem. Lit at
 * the end, and most where touch and pain from the body are felt, the
 * strip behind the central groove (Kenhub, "Spinothalamic tract").
 */
function brainEl(lit: number): Element {
  const stem = [inBrain([-0.18, -0.34]), BRAIN_STEM];
  return group({ key: "brain", trueColor: true }, [
    ...(lit > 0
      ? [
          circle(1.05, {
            key: "glow",
            at: BRAIN,
            fill: SIGNAL,
            stroke: null,
            opacity: 0.22 * lit,
          }),
        ]
      : []),
    line(stem[0]!, stem[1]!, {
      key: "stemLine",
      color: BRAIN_EDGE,
      width: 0.27,
      cap: "round",
    }),
    line(stem[0]!, stem[1]!, {
      key: "stem",
      color: BRAIN_DEEP,
      width: 0.2,
      cap: "round",
    }),
    ...edged(
      "cerebellum",
      P.ellipse(...inBrain([-0.5, -0.4]), 0.3, 0.17),
      BRAIN_DEEP,
      BRAIN_EDGE,
      0.03,
    ),
    ...edged(
      "cerebrum",
      P.smooth(CEREBRUM.map(inBrain), true),
      BRAIN_FILL,
      BRAIN_EDGE,
      0.035,
    ),
    ...(lit > 0
      ? [
          path(
            P.smooth([
              inBrain([-0.02, 0.6]),
              inBrain([0.02, 0.35]),
              inBrain([0.1, 0.05]),
            ]),
            {
              key: "felt",
              stroke: SIGNAL,
              width: 0.13,
              fill: null,
              cap: "round",
              opacity: lit,
            },
          ),
        ]
      : []),
    path(
      P.smooth([
        inBrain([0.1, 0.61]),
        inBrain([0.16, 0.35]),
        inBrain([0.24, 0.05]),
      ]),
      { key: "centralGroove", stroke: BRAIN_EDGE, width: 0.03, fill: null },
    ),
    path(
      P.smooth([
        inBrain([0.46, -0.2]),
        inBrain([0.1, -0.12]),
        inBrain([-0.3, -0.02]),
      ]),
      { key: "lateralGroove", stroke: BRAIN_EDGE, width: 0.03, fill: null },
    ),
  ]);
}

/** The way up the cord, drawn apart from any one fiber: a broad band to the brain, with the signal along it. */
function wayEl(pts: readonly Vec[], reached: number): Element {
  const d = P.smooth(pts);
  const end = pts.at(-1)!;
  const back = unit(sub(pts.at(-2)!, end));
  const side = left(back);
  const tip = add(end, back, -0.05);
  const out: Element[] = [
    path(P.trimPath(d, 0.97), {
      key: "band",
      stroke: SENSORY,
      width: 0.16,
      fill: null,
      cap: "round",
      opacity: 0.55,
    }),
    path(
      P.polyline(
        [
          tip,
          add(add(tip, back, 0.28), side, 0.17),
          add(add(tip, back, 0.28), side, -0.17),
        ],
        true,
      ),
      { key: "head", fill: SENSORY, stroke: null, opacity: 0.8 },
    ),
  ];
  if (reached > 0) {
    out.push(
      path(P.trimPath(d, Math.min(reached, 0.97)), {
        key: "come",
        stroke: SIGNAL,
        width: CORE_W,
        fill: null,
        cap: "round",
      }),
    );
  }
  if (reached > 0 && reached < 1) {
    const at = P.pointAt(d, reached)!;
    out.push(
      circle(0.17, {
        key: "glow",
        at,
        fill: SIGNAL,
        stroke: null,
        opacity: 0.3,
      }),
      ...edged("signal", P.circle(at[0], at[1], 0.075), PALE, SIGNAL, 0.025),
    );
  }
  return group({ key: "way", trueColor: true }, out);
}

/** Where the fiber to the brain turns up the cord: the mark for a fiber coming toward the viewer. */
function towardEl(lit: number): Element {
  const at = inCord(UP_TRACT);
  return group({ key: "toward", trueColor: true }, [
    ...edged(
      "ring",
      P.circle(at[0], at[1], 0.1),
      lit > 0 ? PALE : COLORED.neuron.cytoplasm,
      SENSORY,
      0.035,
    ),
    circle(0.035, { key: "dot", at, fill: SENSORY, stroke: null }),
  ]);
}

function laidOut(b: ReflexArcBuild): Element[] {
  const c = b.course;
  const bend = bendAt(c);
  const j = jointsAt(bend);
  const st = bones(j);
  const m = musclesAt(bend);
  const f = fibersAt(st, j, m);
  const r = reachedAt(c);
  const quieted = smooth((c - 2.6) / 0.4);
  return [
    plateEl(),
    rootsEl(),
    cordEl(),
    armEl(j, m, c),
    fiberEl("quiet", f.quiet, MOTOR, 0, { opacity: lerp(1, 0.45, quieted) }),
    fiberEl("motor", f.motor, MOTOR, r.motor),
    wayEl(f.way, r.up),
    fiberEl("up", f.up, SENSORY, r.rise, { dash: [0.16, 0.1] }),
    towardEl(r.rise >= 1 ? 1 : 0),
    fiberEl("sensory", f.sensory, SENSORY, r.sensory),
    fiberEl("inter", f.inter, INTER, r.inter),
    fiberEl("stop", f.stop, INTER, r.inter),
    group({ key: "cells" }, [
      soma(
        "cellBody",
        add(GANGLION, [0, 0.17]),
        SENSORY,
        0.1,
        smooth((c - 1.3) / 0.2) * (1 - smooth((c - 2.2) / 0.5)),
      ),
      line(GANGLION, add(GANGLION, [0, 0.08]), {
        key: "stem",
        color: SENSORY,
        width: 0.05,
        trueColor: true,
      }),
      soma("interneuron", inCord(INTER_AT), INTER, 0.08),
      soma("stopper", inCord(STOP_AT), INTER, 0.08),
      soma(
        "motorCell",
        inCord(BICEPS_CELL),
        MOTOR,
        0.11,
        smooth((c - 3) / 0.15) * (1 - smooth((c - 3.6) / 0.4)),
      ),
      soma("quietCell", inCord(TRICEPS_CELL), MOTOR, 0.11),
      soma("upCell", inCord(UP_CELL), SENSORY, 0.08),
      ending(
        "toInter",
        inCord([-0.26, 0.42]),
        inCord(SENSORY_END),
        SENSORY,
        false,
      ),
      ending(
        "toStop",
        shortOf(f.stop, 0.12),
        inCord([-0.2, -0.3]),
        INTER,
        true,
      ),
      ending(
        "toMotor",
        shortOf(f.inter, 0.12),
        inCord([-0.4, 0.0]),
        INTER,
        false,
      ),
    ]),
    group({ key: "skin", trueColor: true }, [
      circle(0.2, {
        key: "glow",
        at: f.receptor,
        fill: SIGNAL,
        stroke: null,
        opacity: 0.35 * r.felt * (1 - smooth((c - 1.3) / 0.5)),
      }),
      circle(0.055, {
        key: "ending",
        at: f.receptor,
        fill: SENSORY,
        stroke: null,
      }),
    ]),
    brainEl(r.up >= 1 ? 1 : 0),
    ...labelsOf(c, add(m.triceps.from, sub(m.triceps.to, m.triceps.from), 0.6)),
  ];
}

/** The picture as it is laid out. */
const LAID = [-7.35, -4.05, 7.35, 4.05] as const;
const FIT = 0.92;
const placed = ([x, y]: Vec): Vec => [FIT * x, FIT * y];

export const REFLEX_ARC_BOUNDS = [
  ...placed([LAID[0], LAID[1]]),
  ...placed([LAID[2], LAID[3]]),
] as unknown as readonly [number, number, number, number];

/** What an outline draws a thin line round inside: the cord's gray matter, and each nerve cell's body. */
const INKED = ["gray", "body"];

/** What an outline goes round: the arm, the cord and the brain. */
function framesOf(b: ReflexArcBuild): Element[] {
  const bend = bendAt(b.course);
  const j = jointsAt(bend);
  const outline = Array.from({ length: 72 }, (_, i): Vec => {
    const a = (i / 72) * 2 * Math.PI;
    return inCord([libm.cos(a), libm.sin(a)]);
  });
  return [
    ...armTubes(j, musclesAt(bend)).map((t, i) =>
      path(P.polyline(t, true), {
        key: `armFrame${i}`,
        fill: "#000000",
        stroke: null,
      }),
    ),
    path(P.polyline(outline, true), {
      key: "cordFrame",
      fill: "#000000",
      stroke: null,
    }),
    path(P.smooth(CEREBRUM.map(inBrain), true), {
      key: "brainFrame",
      fill: "#000000",
      stroke: null,
    }),
    path(P.ellipse(...inBrain([-0.5, -0.4]), 0.3, 0.17), {
      key: "cerebellumFrame",
      fill: "#000000",
      stroke: null,
    }),
  ];
}

export function drawReflexArc(b: ReflexArcBuild): Element[] {
  return [
    group(
      { key: "reflexArc", scale: FIT, scaleWidth: true },
      lined(laidOut(b), b.outline, [], INKED, (color) =>
        silhouetteOf(framesOf(b), color),
      ),
    ),
  ];
}

function anchorsOf(b: ReflexArcBuild): Record<string, Vec> {
  const c = b.course;
  const bend = bendAt(c);
  const j = jointsAt(bend);
  const st = bones(j);
  const m = musclesAt(bend);
  const f = fibersAt(st, j, m);
  const laid: Record<string, Vec> = {
    arm: onArm(st, 1.6, -0.3),
    hand: onArm(st, 2.55, 0.25),
    hot: [PLATE_X - 0.6, PLATE_TOP - PLATE_DEEP / 2],
    skin: f.receptor,
    sensory: f.sensory[3]!,
    cellBody: add(GANGLION, [0, 0.17]),
    cord: inCord([0.8, 0.2]),
    interneuron: inCord(INTER_AT),
    motor: f.motor[3]!,
    pulling: add(m.biceps.from, sub(m.biceps.to, m.biceps.from), 0.68),
    letGo: add(m.triceps.from, sub(m.triceps.to, m.triceps.from), 0.72),
    brain: inBrain([-0.25, 0.25]),
  };
  return Object.fromEntries(
    Object.entries(laid).map(([k, v]) => [k, placed(v)]),
  );
}

// ----- The component ----------------------------------------------------------------------------------------

const props = z.object({
  /** The reflex arc by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 0 a fingertip on something hot; 1 the skin senses the heat; 2 the signal in at the cord's back; 3 a short cell in the cord passes it on, and another stops the triceps' cell; 4 out at the front to the biceps, which pulls; 5 the arm bent, the hand clear; 6 the brain told, by the longer way: the pain is felt. */
  course: z.number().default(0),
  /** A cartoon line round the arm and the cord. */
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): ReflexArcBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, a fingertip on something hot, to ${LAST}, the pain felt, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

export const ReflexArc = component({
  describe:
    "How a reflex arc works: heat sensed in a fingertip, a sensory nerve cell to the spinal cord, a short cell in it, a motor cell out to the biceps, and the arm pulled back before the pain is felt.",
  props,
  presets: "asset",
  render: (p: Props) => drawReflexArc(buildOf(p)),
  anchors: (p: Props) => anchorsOf(buildOf(p)),
  // Every part is drawn at every count: only what the signal has reached changes.
  absent: () => ({}),
  bounds: () => REFLEX_ARC_BOUNDS,
});
