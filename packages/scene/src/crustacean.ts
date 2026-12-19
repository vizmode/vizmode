/**
 * Crustacean: a ten-legged crustacean built from its parts, a crab, a
 * lobster or crayfish, or a shrimp, seen from the side and a little
 * above, from straight above or, a crab, from below
 * (notebooks/assets.md, "Crustacean").
 *
 * It is an arthropod, so what it shares with an insect or a spider is
 * arthropod.ts: the rigid plates laid in a chain, which are a lobster's
 * carapace and the six segments of its abdomen; the jointed limbs drawn
 * as capsules; the alternating step that keeps planted feet where they
 * are. What is here is what those bodies lack: a crab's carapace, a low
 * dome inside a toothed rim; the claws, a palm with a finger fixed to it
 * and a finger that moves; the tail fan; and the swimming legs.
 *
 * The body is solved in its own frame, x ahead, y to its left, z up, and
 * turned whole to face the viewer, so a crab from the front is the same
 * crab. Facing left is the mirror of facing right with the animal's
 * sides exchanged, so a lobster's crusher stays on the side it is on.
 */

import { isDark, mirrored, painted, silhouette, toned } from "./anatomy.ts";
import type { Placed, Plate } from "./arthropod.ts";
import {
  axesAbout,
  chain,
  drawLimb,
  ellipsoid,
  onPlate,
  radiiAt,
  rounded,
  stepOf,
} from "./arthropod.ts";
import { hull } from "./chelonian.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path, polygon } from "./draw.ts";
import { unnamed } from "./cell-draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { placeMatrix, transformBox } from "./geometry.ts";
import { clamp, cycle, lerp, smoothstep } from "./kit.ts";
import * as P from "./path.ts";
import { turning } from "./posing.ts";
import { suggest } from "./suggest.ts";
import type { Camera, V3 } from "./tube.ts";
import {
  add3,
  cameraOf,
  clipWhere,
  cross3,
  depthOf,
  dot3,
  len3,
  lerp3,
  norm3,
  project,
  scale3,
  sub3,
  toViewer,
  tonerOf,
  twoBone3,
} from "./tube.ts";
import { unseenIn } from "./unseen.ts";
import * as libm from "./libm.ts";

// ----- The build ------------------------------------------------------------

export const CRUSTACEAN_FORMS = ["crab", "lobster", "shrimp"] as const;
export const CRUSTACEAN_SHELLS = ["oval", "spined", "square"] as const;
export const CRUSTACEAN_CLAWS = [
  "stout",
  "slender",
  "long",
  "crusher",
  "fiddler",
  "small",
] as const;
export const CRUSTACEAN_MARKINGS = [
  "none",
  "bands",
  "stripe",
  "mottled",
] as const;
export const CRUSTACEAN_VIEWS = ["side", "above", "below"] as const;
export const CRUSTACEAN_FACINGS = ["right", "left", "front"] as const;

type Form = (typeof CRUSTACEAN_FORMS)[number];
type Shell = (typeof CRUSTACEAN_SHELLS)[number];
type Claws = (typeof CRUSTACEAN_CLAWS)[number];
type CrustaceanView = (typeof CRUSTACEAN_VIEWS)[number];
type Facing = (typeof CRUSTACEAN_FACINGS)[number];

/** A mood, as the numbers that make it. */
export interface CrustaceanFeeling {
  /** The body lifted on straighter legs. */
  readonly rise: number;
  /** The claws raised from where they rest. */
  readonly lift: number;
  /** The claws held apart. */
  readonly spread: number;
  /** The claws' fingers parted. */
  readonly open: number;
  /** The eyes raised on their stalks. */
  readonly eyes: number;
  /** A crab's claw, or another's first legs, at the mouth. */
  readonly feed: number;
  /** The long antennae raised ahead. */
  readonly sense: number;
  /** The abdomen curled under. */
  readonly curl: number;
  /** Off the ground, its walking legs gathered in: swimming. */
  readonly float: number;
}

const CALM: CrustaceanFeeling = {
  rise: 0.4,
  lift: 0,
  spread: 0.15,
  open: 0.12,
  eyes: 0.75,
  feed: 0,
  sense: 0.25,
  curl: 0,
  float: 0,
};
export const CRUSTACEAN_MOOD_TABLE: Readonly<
  Record<string, CrustaceanFeeling>
> = {
  calm: CALM,
  resting: {
    ...CALM,
    rise: 0,
    spread: 0,
    open: 0,
    eyes: 0.15,
    sense: 0,
    curl: 0.35,
  },
  alert: {
    ...CALM,
    rise: 0.8,
    lift: 0.3,
    spread: 0.4,
    open: 0.35,
    eyes: 1,
    sense: 1,
  },
  threatened: {
    ...CALM,
    rise: 1,
    lift: 1,
    spread: 1,
    open: 1,
    eyes: 1,
    sense: 0.7,
  },
  feeding: { ...CALM, rise: 0.3, open: 0.3, feed: 1, sense: 0.4 },
  swimming: {
    ...CALM,
    rise: 1,
    spread: 0.4,
    open: 0,
    sense: 0,
    float: 1,
  },
};
export const CRUSTACEAN_MOODS = Object.keys(CRUSTACEAN_MOOD_TABLE);

interface Proportions {
  readonly length: number;
  readonly width: number;
  readonly depth: number;
  readonly carapace: number;
  readonly rostrum: number;
  readonly abdomen: number;
  readonly tail: number;
  readonly claws: number;
  readonly minor: number;
  readonly legs: number;
  readonly thick: number;
  readonly eye: number;
  readonly stalks: number;
  readonly gap: number;
  readonly antennae: number;
}

export interface CrustaceanColors {
  readonly carapace: string;
  readonly underside: string;
  readonly claws: string;
  /** Both fingers of each claw, where they differ from the palm. */
  readonly fingers: string | undefined;
  readonly tips: string | undefined;
  readonly legs: string;
  readonly tail: string;
  readonly antennae: string;
  readonly accent: string;
  readonly eye: string;
}

export interface CrustaceanBuild {
  readonly form: Form;
  readonly shell: Shell;
  readonly claws: Claws;
  /** The animal's side that carries the larger claw. */
  readonly major: "right" | "left";
  readonly sex: "male" | "female";
  readonly paddles: boolean;
  readonly markings: (typeof CRUSTACEAN_MARKINGS)[number];
  readonly q: Proportions;
  readonly colors: CrustaceanColors;
  readonly outline?: string;
  readonly feeling: CrustaceanFeeling;
  readonly stride: number;
  readonly sidle: number;
  readonly swim: number;
  readonly flip: number;
  readonly pinch: number;
  readonly wave: number;
  /** How far through a molt a crab is, or undefined when it makes none. */
  readonly molt?: number;
  readonly view: CrustaceanView;
  readonly facing: Facing;
  readonly turn?: {
    readonly squash: number;
    readonly about: number;
    readonly shift: number;
  };
}

type Side = -1 | 1;
type Dir = readonly [number, number, number];

// ----- Where the viewer is -------------------------------------------------------

/**
 * The viewer, in the animal's own frame. `turned` carries a point or a
 * direction of that frame into the camera's, where facing the front is
 * facing the viewer.
 */
export interface Sight {
  readonly cam: Camera;
  readonly turned: (p: V3) => V3;
  /** The direction to the viewer, in the animal's frame. */
  readonly v: V3;
  readonly at: (p: V3) => Vec;
  readonly depth: (p: V3) => number;
}

function sightOf(view: CrustaceanView, facing: Facing): Sight {
  const cam: Camera = view === "below" ? { cos: 0, sin: -1 } : cameraOf(view);
  const front = facing === "front";
  const turned = (p: V3): V3 => (front ? [p[1], -p[0], p[2]] : p);
  const w = toViewer(cam);
  return {
    cam,
    turned,
    v: front ? [-w[1], w[0], w[2]] : w,
    at: (p) => project(cam, turned(p)),
    depth: (p) => depthOf(cam, turned(p)),
  };
}

// ----- Outlines ----------------------------------------------------------------

/** A point of an outline: across, along, and 1 where it is a corner. */
type Mark = readonly [number, number, 1?];

/** A centripetal Catmull-Rom curve through the points, sharp at its corners, as points. */
function dense(pts: readonly Mark[], closed: boolean, steps = 5): Vec[] {
  const n = pts.length;
  const out: Vec[] = [];
  const get = (i: number): Mark => pts[((i % n) + n) % n]!;
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const p1 = get(i);
    const p2 = get(i + 1);
    const sharp1 = p1[2] === 1 || (!closed && i === 0);
    const sharp2 = p2[2] === 1 || (!closed && i === n - 2);
    out.push([p1[0], p1[1]]);
    if (sharp1 && sharp2) {
      continue;
    }
    const p0 = sharp1 ? p1 : get(i - 1);
    const p3 = sharp2 ? p2 : get(i + 2);
    const d = (a: Mark, b: Mark): number =>
      Math.max(1e-6, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])));
    const d1 = d(p0, p1);
    const d2 = d(p1, p2);
    const d3 = d(p2, p3);
    const tangent = (
      a: Mark,
      b: Mark,
      c: Mark,
      da: number,
      db: number,
      k: 0 | 1,
    ): number =>
      (b[k] - a[k]) / da - (c[k] - a[k]) / (da + db) + (c[k] - b[k]) / db;
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const q = ([0, 1] as const).map((k) => {
        const m1 = sharp1 ? p2[k] - p1[k] : tangent(p0, p1, p2, d1, d2, k) * d2;
        const m2 = sharp2 ? p2[k] - p1[k] : tangent(p1, p2, p3, d2, d3, k) * d2;
        const t2 = t * t;
        const t3 = t2 * t;
        return (
          (2 * t3 - 3 * t2 + 1) * p1[k] +
          (t3 - 2 * t2 + t) * m1 +
          (-2 * t3 + 3 * t2) * p2[k] +
          (t3 - t2) * m2
        );
      });
      out.push([q[0]!, q[1]!]);
    }
  }
  if (!closed) {
    const e = pts[n - 1]!;
    out.push([e[0], e[1]]);
  }
  return out;
}

/** Points counterclockwise, so outlines in one path fill as their union. */
function ccw(pts: readonly Vec[]): Vec[] {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    const q = pts[(i + 1) % pts.length]!;
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a < 0 ? pts.slice().reverse() : pts.slice();
}

/** A hull's corners as a smooth curve. */
const round = (pts: readonly Vec[]): P.Path => P.smooth(ccw(hull(pts)), true);

/**
 * One solid part whose outline is several overlapping ones: its line is
 * drawn under its fill, so it shows only round the whole part.
 */
function solid(
  key: string,
  outlines: readonly P.Path[],
  fill: string,
  outline: string | undefined,
): Element[] {
  const d = outlines.flat();
  return outline === undefined
    ? [path(d, { key, fill, stroke: null })]
    : [
        path(d, {
          key: `${key}Edge`,
          ...painted(outline)(fill),
          join: "round",
        }),
        path(d, { key, fill, stroke: null }),
      ];
}

/** A direction in the animal's frame from [ahead, out to the side, up]. */
const toward = (d: Dir, side: Side): V3 => norm3([d[0], side * d[1], d[2]]);

const mixDir = (a: Dir, b: Dir, t: number): Dir =>
  norm3([lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]);

// ----- A crab's carapace -------------------------------------------------------------

/**
 * Half a carapace's outline from its front to its back, as shares of
 * its whole width: traced from the plate each is named for in the
 * notebook. Its teeth are corners.
 */
const SHELLS: Readonly<Record<Shell, readonly Mark[]>> = {
  spined: [
    [0, 0.216],
    [0.023, 0.219],
    [0.037, 0.23, 1],
    [0.058, 0.218],
    [0.077, 0.228, 1],
    [0.091, 0.206],
    [0.14, 0.188],
    [0.179, 0.196],
    [0.197, 0.224, 1],
    [0.207, 0.201, 1],
    [0.224, 0.209, 1],
    [0.227, 0.182, 1],
    [0.253, 0.181, 1],
    [0.254, 0.16, 1],
    [0.281, 0.164, 1],
    [0.281, 0.138, 1],
    [0.308, 0.133, 1],
    [0.308, 0.102, 1],
    [0.338, 0.102, 1],
    [0.336, 0.069, 1],
    [0.367, 0.057, 1],
    [0.362, 0.027, 1],
    [0.399, 0.021, 1],
    [0.383, -0.013, 1],
    [0.442, -0.02],
    [0.5, -0.023, 1],
    [0.442, -0.044],
    [0.374, -0.061],
    [0.306, -0.083],
    [0.233, -0.122],
    [0.181, -0.164],
    [0.14, -0.2],
    [0.098, -0.215],
    [0, -0.224],
  ],
  oval: [
    [0, 0.332, 1],
    [0.019, 0.317],
    [0.036, 0.329, 1],
    [0.055, 0.303],
    [0.085, 0.298],
    [0.117, 0.319, 1],
    [0.135, 0.303, 1],
    [0.175, 0.307, 1],
    [0.187, 0.289, 1],
    [0.23, 0.29, 1],
    [0.24, 0.271, 1],
    [0.281, 0.268, 1],
    [0.289, 0.247, 1],
    [0.33, 0.239, 1],
    [0.335, 0.218, 1],
    [0.374, 0.205, 1],
    [0.376, 0.183, 1],
    [0.412, 0.166, 1],
    [0.409, 0.142, 1],
    [0.443, 0.122, 1],
    [0.436, 0.097, 1],
    [0.466, 0.074, 1],
    [0.452, 0.045, 1],
    [0.5, 0.006, 1],
    [0.449, -0.058],
    [0.378, -0.129],
    [0.304, -0.201],
    [0.215, -0.275],
    [0.156, -0.311],
    [0.096, -0.327],
    [0, -0.333],
  ],
  square: [
    [0, 0.34],
    [0.059, 0.338],
    [0.094, 0.316],
    [0.164, 0.289],
    [0.27, 0.278],
    [0.376, 0.263],
    [0.465, 0.242, 1],
    [0.488, 0.176],
    [0.5, 0.094],
    [0.484, 0],
    [0.439, -0.094],
    [0.376, -0.188],
    [0.305, -0.27],
    [0.251, -0.33],
    [0.153, -0.35],
    [0, -0.352],
  ],
};

/**
 * The oval inside each outline's teeth: its half width as a share of the
 * carapace's, how full its corners are (2 is an ellipse), and how far
 * it narrows toward the back.
 */
const ROUNDS: Readonly<
  Record<
    Shell,
    { readonly wide: number; readonly full: number; readonly narrow: number }
  >
> = {
  spined: { wide: 0.385, full: 2.1, narrow: 0.75 },
  oval: { wide: 0.455, full: 2.15, narrow: 0.8 },
  square: { wide: 0.485, full: 2.9, narrow: 0.72 },
};

/** A crab's carapace, measured out. */
export interface Crab {
  /** Its length, the unit of everything else. */
  readonly L: number;
  readonly W: number;
  /** The rim's points [ahead, left], teeth and all. */
  readonly rim: readonly Vec[];
  /** The rim without its teeth. */
  readonly smooth: readonly Vec[];
  /** How high the dome stands over the rim, and how deep the body hangs under it. */
  readonly H: number;
  readonly D: number;
  /** The front and back of the rim on the midline. */
  readonly front: number;
  readonly back: number;
  /** Where the rim lies over the ground. */
  readonly z: number;
}

const CRAB = 0.72;

function crabOf(b: CrustaceanBuild): Crab {
  const marks = SHELLS[b.shell];
  const long = marks[0]![1] - marks[marks.length - 1]![1];
  const L = CRAB * b.q.length;
  const W = (L / long) * b.q.width;
  const half = dense(marks, false, 4);
  const at = ([x, y]: Vec, side: Side): Vec => [(y * L) / long, side * x * W];
  const rim = [
    ...half.map((p) => at(p, 1)),
    ...half
      .slice(1, -1)
      .toReversed()
      .map((p) => at(p, -1)),
  ];
  const front = (marks[0]![1] * L) / long;
  const back = (marks[marks.length - 1]![1] * L) / long;
  // The body inside the teeth, a rounded oval the dome rises from.
  const { wide, full, narrow } = ROUNDS[b.shell];
  const smooth = Array.from({ length: 56 }, (_, i): Vec => {
    const a = (2 * Math.PI * i) / 56;
    const pow = (v: number): number =>
      Math.sign(v) * libm.pow(Math.abs(v), 2 / full);
    const x = pow(libm.cos(a));
    return [
      x * (x >= 0 ? front * 0.97 : -back),
      pow(libm.sin(a)) * wide * W * (x < 0 ? lerp(1, narrow, -x) : 1),
    ];
  });
  return {
    L,
    W,
    rim,
    smooth,
    H: 0.17 * L * b.q.depth,
    D: 0.3 * L * b.q.depth,
    front,
    back,
    z: L * lerp(0.42, 0.62, lerp(b.feeling.rise, 1, b.feeling.float)),
  };
}

/** A point on the dome: a share `r` of the way from its middle to the rim at [x, y]. */
const domeAt = (c: Crab, [x, y]: Vec, r: number): V3 => [
  x * r,
  y * r,
  c.z + c.H * (1 - libm.pow(r, 2.6)),
];

/** The dome's point over [x, y] of the ground plan. */
function overhead(c: Crab, x: number, y: number): V3 {
  const a = libm.atan2(y, x);
  let edge = 0.5 * c.L;
  let best = Infinity;
  for (const [px, py] of c.smooth) {
    const d = Math.abs(
      libm.atan2(
        libm.sin(libm.atan2(py, px) - a),
        libm.cos(libm.atan2(py, px) - a),
      ),
    );
    if (d < best) {
      best = d;
      edge = Math.hypot(px, py);
    }
  }
  const r = clamp(Math.hypot(x, y) / edge, 0, 1);
  return [x, y, c.z + c.H * (1 - libm.pow(r, 2.6))];
}

// ----- A long body ---------------------------------------------------------------------

/** A lobster's, crayfish's or shrimp's body: its plates where the chain laid them. */
export interface Long {
  /** From the tip of the rostrum to the end of the telson, laid straight. */
  readonly T: number;
  readonly cara: Placed;
  /** The six segments of the abdomen, and the fan's root. */
  readonly abd: readonly Placed[];
  readonly fan: Placed;
  readonly rostrum: number;
  /** How far the tail flip has it, 0 at rest to 1 fully flexed. */
  readonly flex: number;
}

const LONG = 2;

/** The tail flip through one count: the abdomen straightens, snaps under, and comes back. */
function flipOf(count: number): { readonly flex: number; readonly up: number } {
  const p = cycle(count).phase;
  if (p === 0) {
    return { flex: 0, up: 0 };
  }
  const flex =
    p < 0.5 ? smoothstep((p - 0.12) / 0.3) : 1 - smoothstep((p - 0.55) / 0.4);
  return {
    flex,
    up: smoothstep(p / 0.18) * (1 - smoothstep((p - 0.8) / 0.2)),
  };
}

function longOf(b: CrustaceanBuild): Long {
  const shrimp = b.form === "shrimp";
  const T = LONG * b.q.length;
  // Shares of the whole: rostrum, carapace, each segment, telson.
  const s = shrimp
    ? {
        ros: 0.165,
        car: 0.245,
        seg: [0.058, 0.055, 0.07, 0.068, 0.075, 0.135],
        tel: 0.126,
      }
    : {
        ros: 0.08,
        car: 0.377,
        seg: [0.047, 0.08, 0.066, 0.08, 0.08, 0.073],
        tel: 0.118,
      };
  const raw = {
    ros: s.ros * b.q.rostrum,
    car: s.car * b.q.carapace,
    abd: s.seg.reduce((x, y) => x + y, 0) * b.q.abdomen,
    tel: s.tel * b.q.abdomen,
  };
  const k = T / (raw.ros + raw.car + raw.abd + raw.tel);
  const CL = raw.car * k;
  const rx = CL * (shrimp ? 0.285 : 0.32) * b.q.width;
  const ry = CL * (shrimp ? 0.32 : 0.31) * b.q.depth;
  const f = b.feeling;
  const flip = flipOf(b.flip);
  const rest = shrimp ? [2, 4, 10, 10, 8, 4, 3] : [1, 3, 4, 5, 4, 3, 2];
  const curled = shrimp
    ? [6, 10, 18, 20, 16, 10, 6]
    : [4, 12, 18, 22, 22, 20, 12];
  const flexed = [10, 26, 32, 32, 30, 26, 16];
  const straight = lerp(1, 0.25, Math.max(flip.up, 0.75 * f.float));
  const bend = (i: number, curl: number): number =>
    lerp(lerp(rest[i]! * straight, curled[i]!, curl), flexed[i]!, flip.flex);
  const plates: Plate[] = [
    {
      part: "carapace",
      len: CL,
      rx,
      ry,
      bend: 0,
      shape: shrimp
        ? rounded([
            [0, 0.5],
            [0.25, 0.78],
            [0.6, 1],
            [1, 0.97],
          ])
        : rounded([
            [0, 0.4],
            [0.05, 0.56],
            [0.14, 0.72],
            [0.35, 0.9],
            [0.7, 1],
            [1, 0.94],
          ]),
      deep: shrimp
        ? rounded([
            [0, 0.5],
            [0.25, 0.76],
            [0.65, 1],
            [1, 0.98],
          ])
        : rounded([
            [0, 0.4],
            [0.05, 0.6],
            [0.15, 0.78],
            [0.4, 0.95],
            [0.7, 1],
            [1, 0.95],
          ]),
      n: 6,
    },
  ];
  const widths = shrimp
    ? [0.96, 0.95, 0.92, 0.84, 0.74, 0.62, 0.5]
    : [0.8, 0.8, 0.79, 0.76, 0.72, 0.66, 0.6];
  const depths = shrimp
    ? [0.94, 0.94, 0.9, 0.8, 0.7, 0.58, 0.44]
    : [0.78, 0.76, 0.72, 0.66, 0.6, 0.52, 0.42];
  // Each hoop swells between its joints, more as it curls, so a curled
  // abdomen's back is a curve.
  const swell = 1.025 + 0.03 * Math.max(flip.flex, f.curl);
  const hoop = (w: number) =>
    rounded([
      [0, 1],
      [0.5, ((1 + w) / 2) * swell],
      [1, w],
    ]);
  s.seg.forEach((len, i) => {
    plates.push({
      part: `segment${i + 1}`,
      len: len * b.q.abdomen * k,
      rx: rx * widths[i]!,
      ry: ry * depths[i]!,
      bend: bend(i, f.curl),
      shape: hoop(widths[i + 1]! / widths[i]!),
      deep: hoop(depths[i + 1]! / depths[i]!),
      n: 2,
    });
  });
  plates.push({
    part: "telson",
    len: raw.tel * k,
    rx: rx * 0.36,
    ry: ry * 0.2,
    bend: bend(6, f.curl),
    shape: () => 1,
    n: 2,
  });
  const stand = shrimp ? lerp(0.33, 0.42, f.rise) : lerp(0.14, 0.22, f.rise);
  const off = Math.max(f.float, flip.up);
  // A tail flip throws the animal up clear of the bottom its fan sweeps.
  const height =
    T *
    (lerp(stand, shrimp ? 0.44 : 0.36, off) + (shrimp ? 0.06 : 0.11) * flip.up);
  const pitch = shrimp ? lerp(2, 0, off) : lerp(-1, 0, off);
  const posed = (curl: number) =>
    chain(
      plates.map((p, i) => (i === 0 ? p : { ...p, bend: bend(i - 1, curl) })),
      0,
      [raw.car * k * 0.62, 0, height],
      pitch,
    );
  // It curls until its fan rests on the bottom, and no farther.
  const clear = (c: ReturnType<typeof posed>): boolean => {
    const fan = c.plates[7]!;
    return fan.front[2] + Math.min(0, fan.dir[2] * fan.plate.len) >= 0.02 * T;
  };
  let ch = posed(f.curl);
  if (f.curl > 0 && !clear(ch)) {
    let [lo, hi] = [0, f.curl];
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (clear(posed(mid))) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    ch = posed(lo);
  }
  return {
    T,
    cara: ch.plates[0]!,
    abd: ch.plates.slice(1, 7),
    fan: ch.plates[7]!,
    rostrum: raw.ros * k,
    flex: flip.flex,
  };
}

/** A point on a plate's skin, `theta` degrees round it from its back toward the animal's left. */
function skinAt(p: Placed, u: number, theta: number, grow = 1): V3 {
  const [rx, ry] = radiiAt(p, u);
  const a = (theta * Math.PI) / 180;
  return onPlate(p, u, grow * ry * libm.cos(a), grow * rx * libm.sin(a));
}

/** The angles round a plate at `u` from which its skin faces the viewer. */
function facingOf(s: Sight, p: Placed, u: number): readonly [number, number] {
  const [rx, ry] = radiiAt(p, u);
  const mid =
    (libm.atan2(dot3([0, 1, 0], s.v) / rx, dot3(p.up, s.v) / ry) * 180) /
    Math.PI;
  // A quarter turn either side on a circle; on an ellipse, where the
  // normal lies across the view.
  const edge = (sd: Side): number => {
    const a = (mid * Math.PI) / 180;
    const x = libm.sin(a) * rx;
    const y = libm.cos(a) * ry;
    const t = libm.atan2((sd * y) / ry, (-sd * x) / rx);
    return mid + sd * Math.abs((((t * 180) / Math.PI - mid + 540) % 360) - 180);
  };
  return [edge(-1), edge(1)];
}

/** An arc round a plate where it shows, `u` along it by its angle, between two angles. */
function arc(
  s: Sight,
  p: Placed,
  u: (theta: number) => number,
  from: number,
  to: number,
  grow = 1,
  margin = 0,
): Vec[] {
  const out: Vec[] = [];
  for (let i = 0; i <= 24; i++) {
    const t = lerp(from, to, i / 24);
    const [lo, hi] = facingOf(s, p, clamp(u(t)));
    if (t >= lo + margin - 1e-6 && t <= hi - margin + 1e-6) {
      out.push(s.at(skinAt(p, clamp(u(t)), t, grow)));
    }
  }
  return out;
}

/** A band round a plate from u0 to u1, as far round as it shows. */
function band(s: Sight, p: Placed, u0: number, u1: number): Vec[] {
  const at = (u: number, t: number): Vec => {
    const [lo, hi] = facingOf(s, p, u);
    return s.at(skinAt(p, u, lerp(lo, hi, t)));
  };
  const us = Array.from({ length: 6 }, (_, i) => lerp(u0, u1, i / 5));
  const ts = Array.from({ length: 15 }, (_, i) => (i + 1) / 16);
  return [
    ...us.map((u) => at(u, 0)),
    ...ts.map((t) => at(u1, t)),
    ...us.toReversed().map((u) => at(u, 1)),
    ...ts.toReversed().map((t) => at(u0, t)),
  ];
}

// ----- Claws ----------------------------------------------------------------------------

/**
 * A claw in its own plane, traced from a plate: [along, across] from its
 * joint with the wrist, in claw lengths, across toward the moving
 * finger. `outer` runs from the joint round the palm's outer edge to
 * the fixed finger's tip; `inner` from the joint along the palm's other
 * edge to the hinge, then along the fixed finger's biting edge; the
 * moving finger has its biting edge and its back, from its hinge to
 * its tip.
 */
interface Chela {
  readonly outer: readonly Vec[];
  readonly inner: readonly Vec[];
  readonly bite: readonly Vec[];
  readonly back: readonly Vec[];
  /** Where along it the palm ends and the fingers begin. */
  readonly palm: number;
  /** How thick the palm is, in claw lengths. */
  readonly thick: number;
  /** Degrees the moving finger opens. */
  readonly gape: number;
  readonly teeth: "molars" | "fine" | "none";
}

type ChelaName =
  | "stout"
  | "slender"
  | "long"
  | "crusher"
  | "cutter"
  | "giant"
  | "minor";

const CHELAE: Readonly<Record<ChelaName, Chela>> = {
  crusher: {
    outer: [
      [-0.009, -0.068],
      [0.073, -0.144],
      [0.181, -0.217],
      [0.375, -0.294],
      [0.6, -0.297],
      [0.822, -0.226],
      [0.925, -0.135],
      [0.985, -0.03],
      [1.0, 0.06],
      [0.985, 0.125],
    ],
    inner: [
      [0.025, 0.056],
      [0.053, 0.094],
      [0.104, 0.154],
      [0.192, 0.206],
      [0.3, 0.225],
      [0.413, 0.22],
      [0.46, 0.16],
      [0.5, 0.099],
      [0.591, 0.07],
      [0.694, 0.092],
      [0.822, 0.114],
      [0.912, 0.112],
      [0.985, 0.125],
    ],
    bite: [
      [0.439, 0.14],
      [0.5, 0.099],
      [0.589, 0.1],
      [0.637, 0.132],
      [0.7, 0.175],
      [0.79, 0.2],
      [0.861, 0.206],
      [0.895, 0.232],
    ],
    back: [
      [0.4, 0.215],
      [0.5, 0.272],
      [0.613, 0.317],
      [0.736, 0.325],
      [0.834, 0.292],
      [0.895, 0.232],
    ],
    palm: 0.47,
    thick: 0.15,
    gape: 24,
    teeth: "molars",
  },
  cutter: {
    outer: [
      [0.01, -0.052],
      [0.095, -0.118],
      [0.208, -0.169],
      [0.374, -0.227],
      [0.587, -0.255],
      [0.782, -0.226],
      [0.912, -0.138],
      [1.0, -0.01],
    ],
    inner: [
      [0.023, 0.048],
      [0.055, 0.102],
      [0.111, 0.158],
      [0.23, 0.185],
      [0.39, 0.178],
      [0.44, 0.12],
      [0.493, 0.035],
      [0.565, 0.02],
      [0.685, 0.036],
      [0.796, 0.037],
      [0.919, 0.03],
      [1.0, -0.01],
    ],
    bite: [
      [0.426, 0.093],
      [0.524, 0.044],
      [0.671, 0.088],
      [0.798, 0.135],
      [0.895, 0.17],
      [0.975, 0.177],
    ],
    back: [
      [0.4, 0.165],
      [0.5, 0.178],
      [0.634, 0.21],
      [0.781, 0.228],
      [0.906, 0.215],
      [0.975, 0.177],
    ],
    palm: 0.45,
    thick: 0.12,
    gape: 26,
    teeth: "fine",
  },
  long: {
    outer: [
      [-0.01, -0.07],
      [0.08, -0.138],
      [0.229, -0.161],
      [0.425, -0.16],
      [0.617, -0.16],
      [0.818, -0.129],
      [0.938, -0.065],
      [1.0, -0.005],
    ],
    inner: [
      [0.022, 0.07],
      [0.096, 0.128],
      [0.226, 0.174],
      [0.37, 0.168],
      [0.425, 0.1],
      [0.465, 0.005],
      [0.551, -0.048],
      [0.653, -0.07],
      [0.809, -0.055],
      [0.912, -0.028],
      [1.0, -0.005],
    ],
    bite: [
      [0.399, 0.056],
      [0.518, 0.005],
      [0.668, 0.002],
      [0.839, 0.006],
      [1.0, 0.032],
    ],
    back: [
      [0.38, 0.162],
      [0.479, 0.15],
      [0.643, 0.112],
      [0.82, 0.09],
      [0.93, 0.066],
      [1.0, 0.032],
    ],
    palm: 0.43,
    thick: 0.11,
    gape: 24,
    teeth: "fine",
  },
  giant: {
    outer: [
      [-0.005, -0.021],
      [0.028, -0.062],
      [0.1, -0.094],
      [0.234, -0.098],
      [0.36, -0.062],
      [0.485, -0.026],
      [0.645, -0.014],
      [0.792, -0.006],
      [0.885, 0.014],
    ],
    inner: [
      [-0.003, 0.033],
      [0.046, 0.049],
      [0.119, 0.07],
      [0.211, 0.124],
      [0.324, 0.154],
      [0.41, 0.15],
      [0.451, 0.07],
      [0.524, 0.03],
      [0.642, 0.026],
      [0.789, 0.028],
      [0.885, 0.014],
    ],
    bite: [
      [0.42, 0.085],
      [0.5, 0.062],
      [0.64, 0.065],
      [0.78, 0.062],
      [0.9, 0.042],
      [1.0, -0.004],
    ],
    back: [
      [0.4, 0.148],
      [0.505, 0.142],
      [0.659, 0.122],
      [0.841, 0.095],
      [0.94, 0.056],
      [1.0, -0.004],
    ],
    palm: 0.44,
    thick: 0.08,
    gape: 20,
    teeth: "none",
  },
  minor: {
    outer: [
      [-0.01, -0.09],
      [0.12, -0.14],
      [0.35, -0.15],
      [0.6, -0.11],
      [0.82, -0.07],
      [1.0, 0],
    ],
    inner: [
      [0, 0.09],
      [0.12, 0.14],
      [0.34, 0.15],
      [0.44, 0.06],
      [0.6, 0],
      [0.8, -0.005],
      [1.0, 0],
    ],
    bite: [
      [0.4, 0.04],
      [0.6, 0.02],
      [0.8, 0.02],
      [1.0, 0.03],
    ],
    back: [
      [0.36, 0.14],
      [0.55, 0.125],
      [0.8, 0.095],
      [1.0, 0.03],
    ],
    palm: 0.42,
    thick: 0.1,
    gape: 24,
    teeth: "none",
  },
  stout: {
    outer: [
      [-0.01, -0.1],
      [0.1, -0.15],
      [0.317, -0.16],
      [0.518, -0.145],
      [0.724, -0.13],
      [0.895, -0.096],
      [1.0, -0.02],
    ],
    inner: [
      [-0.01, 0.1],
      [0.08, 0.17],
      [0.223, 0.224],
      [0.43, 0.232],
      [0.5, 0.15],
      [0.56, 0.06],
      [0.65, 0.035],
      [0.834, 0.01],
      [1.0, -0.02],
    ],
    bite: [
      [0.47, 0.12],
      [0.56, 0.09],
      [0.72, 0.1],
      [0.88, 0.09],
      [1.02, 0.03],
    ],
    back: [
      [0.42, 0.228],
      [0.6, 0.25],
      [0.8, 0.222],
      [0.94, 0.14],
      [1.02, 0.03],
    ],
    palm: 0.48,
    thick: 0.14,
    gape: 24,
    teeth: "fine",
  },
  slender: {
    outer: [
      [-0.01, -0.1],
      [0.06, -0.136],
      [0.243, -0.112],
      [0.467, -0.075],
      [0.695, -0.05],
      [0.837, -0.035],
      [1.0, -0.004],
    ],
    inner: [
      [-0.016, 0.1],
      [0.04, 0.142],
      [0.186, 0.188],
      [0.39, 0.212],
      [0.49, 0.19],
      [0.53, 0.09],
      [0.62, 0.035],
      [0.8, 0.018],
      [1.0, -0.004],
    ],
    bite: [
      [0.5, 0.08],
      [0.6, 0.066],
      [0.75, 0.066],
      [0.9, 0.048],
      [1.015, 0.017],
    ],
    back: [
      [0.46, 0.205],
      [0.6, 0.194],
      [0.76, 0.152],
      [0.91, 0.087],
      [1.015, 0.017],
    ],
    palm: 0.51,
    thick: 0.12,
    gape: 26,
    teeth: "fine",
  },
};

/** A claw's outlines made smooth once, its moving finger turned shut. */
interface Cut {
  readonly c: Chela;
  readonly hand: readonly Vec[];
  readonly finger: readonly Vec[];
  readonly biteFixed: readonly Vec[];
  readonly biteMoving: readonly Vec[];
  /** The biting edge from the hinge to the tip, where the two fingers meet. */
  readonly slit: readonly Vec[];
  readonly hinge: Vec;
}

const CUTS = new Map<ChelaName, Cut>();

const lerp2 = (a: Mark, b: Mark, t: number): Vec => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
];

const turnAbout = (p: Vec, o: Vec, degrees: number): Vec => {
  const a = (degrees * Math.PI) / 180;
  const x = p[0] - o[0];
  const y = p[1] - o[1];
  return [
    o[0] + x * libm.cos(a) - y * libm.sin(a),
    o[1] + x * libm.sin(a) + y * libm.cos(a),
  ];
};

function cutOf(name: ChelaName): Cut {
  const had = CUTS.get(name);
  if (had !== undefined) {
    return had;
  }
  const c = CHELAE[name];
  const line = (pts: readonly Vec[]): Vec[] =>
    dense(
      pts.map(([x, y]) => [x, y]),
      false,
      4,
    );
  const outer = line(c.outer);
  const inner = line(c.inner);
  const bite = line(c.bite);
  const back = line(c.back);
  const hinge: Vec = [
    (c.bite[0]![0] + c.back[0]![0]) / 2,
    (c.bite[0]![1] + c.back[0]![1]) / 2,
  ];
  // Shut: the moving finger's tip brought to the fixed finger's.
  const ang = (p: Vec): number =>
    (libm.atan2(p[1] - hinge[1], p[0] - hinge[0]) * 180) / Math.PI;
  const shut =
    ang(c.outer[c.outer.length - 1]!) - ang(c.bite[c.bite.length - 1]!) + 1.5;
  const t = (p: Vec): Vec => turnAbout(p, hinge, shut);
  const root = Math.hypot(c.back[0]![0] - hinge[0], c.back[0]![1] - hinge[1]);
  // Its root rounded inside the palm, so no angle of it shows a gap.
  const a0 = ang(t(c.back[0]!));
  const heel = Array.from({ length: 5 }, (_, i): Vec => {
    const a = ((a0 + 30 * (i + 1)) * Math.PI) / 180;
    return [hinge[0] + root * libm.cos(a), hinge[1] + root * libm.sin(a)];
  });
  const cut: Cut = {
    c,
    hand: [...outer, ...inner.slice(0, -1).toReversed()],
    finger: [...bite.map(t), ...back.slice(0, -1).toReversed().map(t), ...heel],
    biteFixed: inner.filter((p) => p[0] > c.palm + 0.06 && p[0] < 0.93),
    biteMoving: bite
      .map(t)
      .filter(
        (p) =>
          p[0] > c.palm + 0.08 && p[0] < (c.teeth === "molars" ? 0.84 : 0.92),
      ),
    slit: inner.filter((p) => p[0] > c.palm + 0.01 && p[0] < 0.98),
    hinge,
  };
  CUTS.set(name, cut);
  return cut;
}

export interface Claw {
  readonly key: string;
  readonly side: Side;
  readonly name: ChelaName;
  /** Hip, elbow, wrist, and where the claw joins it. */
  readonly joints: readonly [V3, V3, V3];
  readonly radii: readonly [number, number, number];
  /** The claw's plane: along it, across it toward the moving finger, and out of it. */
  readonly A: V3;
  readonly V: V3;
  readonly N: V3;
  readonly len: number;
  readonly open: number;
}

/** How an arm is held: the direction of its upper arm, its wrist and its claw, and the way its moving finger lies. */
interface Hold {
  readonly arm: Dir;
  readonly wrist: Dir;
  readonly hand: Dir;
  readonly finger: Dir;
}

const mixHold = (a: Hold, b: Hold, t: number): Hold =>
  t <= 0
    ? a
    : {
        arm: mixDir(a.arm, b.arm, t),
        wrist: mixDir(a.wrist, b.wrist, t),
        hand: mixDir(a.hand, b.hand, t),
        finger: mixDir(a.finger, b.finger, t),
      };

const HOLDS = {
  // A crab's claws folded across its front.
  crab: {
    arm: [0.6, 0.78, 0.02],
    wrist: [0.95, 0.1, -0.12],
    hand: [0.42, -0.88, -0.16],
    finger: [0.7, 0.1, 0.7],
  },
  crabRaised: {
    arm: [0.62, 0.74, 0.2],
    wrist: [0.75, 0.4, 0.55],
    hand: [0.42, 0.02, 0.9],
    finger: [0.35, -0.94, 0.1],
  },
  // A fiddler's one great claw, carried across its whole front.
  fiddler: {
    arm: [0.5, 0.85, 0.1],
    wrist: [0.95, 0.05, -0.25],
    hand: [0.16, -0.98, -0.06],
    finger: [0.5, 0, 0.86],
  },
  fiddlerOut: {
    arm: [0.25, 0.93, 0.25],
    wrist: [0.4, 0.8, 0.45],
    hand: [0.2, 0.95, 0.25],
    finger: [0.3, -0.35, 0.9],
  },
  fiddlerUp: {
    arm: [0.55, 0.78, 0.3],
    wrist: [0.75, 0.45, 0.45],
    hand: [0.5, 0.02, 0.86],
    finger: [0.3, -0.95, 0.1],
  },
  // On its way down: before it, clear of its eyes.
  fiddlerDown: {
    arm: [0.6, 0.78, 0.1],
    wrist: [0.95, 0.2, -0.1],
    hand: [0.75, -0.6, -0.1],
    finger: [0.5, -0.1, 0.86],
  },
  // A lobster's claws held ahead, low.
  lobster: {
    arm: [0.8, 0.6, -0.02],
    wrist: [0.9, 0.42, -0.06],
    hand: [0.99, -0.06, -0.03],
    finger: [0.05, -0.75, 0.65],
  },
  lobsterRaised: {
    arm: [0.75, 0.6, 0.35],
    wrist: [0.78, 0.35, 0.5],
    hand: [0.8, 0.02, 0.6],
    finger: [-0.4, -0.75, 0.5],
  },
  lobsterFled: {
    arm: [0.93, 0.35, -0.04],
    wrist: [0.98, 0.1, -0.02],
    hand: [1, -0.04, 0],
    finger: [0.05, -0.8, 0.6],
  },
} as const satisfies Record<string, Hold>;

// ----- Legs -------------------------------------------------------------------------------

export interface Leg {
  readonly key: string;
  readonly side: Side;
  readonly joints: readonly V3[];
  readonly radii: readonly number[];
  readonly segments: readonly string[];
  /** Whether it ends in a small pincer, as a shrimp's and a lobster's first legs do. */
  readonly pincer: boolean;
  /** A swimming crab's last leg: its paddle's plane, across it. */
  readonly paddle?: V3;
  readonly planted: boolean;
}

const SEGMENTS = ["coxa", "merus", "carpus", "propodus", "dactyl"] as const;

/**
 * The lower leg as one rigid run from the knee to the toe: the wrist
 * rises on from the knee and the last two segments come down, at fixed
 * angles to the line from knee to toe, whose length this gives with the
 * two joints' places along and off it.
 */
function lowerLeg(c: number, p: number, d: number) {
  const up = (34 * Math.PI) / 180;
  const down = (-16 * Math.PI) / 180;
  const mid = libm.asin(
    clamp(-(c * libm.sin(up) + d * libm.sin(down)) / p, -0.9, 0.9),
  );
  const a: Vec = [c * libm.cos(up), c * libm.sin(up)];
  const e: Vec = [a[0] + p * libm.cos(mid), a[1] + p * libm.sin(mid)];
  return { chord: e[0] + d * libm.cos(down), wrist: a, ankle: e };
}

/**
 * A leg from its hip to a toe on the ground: each segment keeps its
 * length whatever the foot does, since the knee is solved for two rigid
 * rods, the upper leg and the lower leg's line.
 */
function legTo(
  hip: V3,
  coxa: V3,
  toe: V3,
  lens: readonly [number, number, number, number],
  pole: V3,
): V3[] {
  const low = lowerLeg(lens[1], lens[2], lens[3]);
  const { joint, end } = twoBone3(coxa, toe, lens[0], low.chord, pole);
  const along = norm3(sub3(end, joint));
  const off = norm3(sub3(pole, scale3(along, dot3(pole, along))), [0, 0, 1]);
  const place = (q: Vec): V3 =>
    add3(joint, add3(scale3(along, q[0]), scale3(off, q[1])));
  return [hip, coxa, joint, place(low.wrist), place(low.ankle), end];
}

// ----- The whole animal solved ----------------------------------------------------------------

interface Eye {
  readonly side: Side;
  readonly root: V3;
  readonly ball: V3;
  readonly axis: V3;
  readonly r: number;
  readonly long: number;
  readonly stalk: number;
}

interface Whisker {
  readonly key: string;
  readonly side: Side;
  readonly pts: readonly V3[];
  readonly r: number;
}

export interface Solved {
  readonly s: Sight;
  readonly crab?: Crab;
  readonly long?: Long;
  readonly legs: readonly Leg[];
  readonly claws: readonly Claw[];
  readonly eyes: readonly Eye[];
  readonly whiskers: readonly Whisker[];
  readonly mouth: V3;
}

/** Which of the drawing's sides carries the larger claw: its near one, unless the animal's other side does. */
function majorSide(b: CrustaceanBuild): Side {
  const right = b.major === "right" ? -1 : 1;
  return (b.facing === "left" ? -right : right) as Side;
}

/** How far a claw's fingers part at a moment: the mood's, then open and shut once each count. */
function openAt(b: CrustaceanBuild): number {
  const p = cycle(b.pinch).phase;
  if (b.pinch === 0 || p === 0) {
    return b.feeling.open;
  }
  return p < 0.55
    ? lerp(b.feeling.open, 1, smoothstep(p / 0.55))
    : p < 0.75
      ? lerp(1, 0, smoothstep((p - 0.55) / 0.2))
      : lerp(0, b.feeling.open, smoothstep((p - 0.75) / 0.25));
}

/** A fiddler's wave at a moment of it: out to the side, up, and back to rest. */
function waved(b: CrustaceanBuild, rest: Hold): Hold {
  const p = cycle(b.wave).phase;
  if (b.wave === 0 || p === 0) {
    return rest;
  }
  return p < 0.4
    ? mixHold(rest, HOLDS.fiddlerOut, smoothstep(p / 0.4))
    : p < 0.65
      ? mixHold(HOLDS.fiddlerOut, HOLDS.fiddlerUp, smoothstep((p - 0.4) / 0.25))
      : p < 0.85
        ? mixHold(
            HOLDS.fiddlerUp,
            HOLDS.fiddlerDown,
            smoothstep((p - 0.65) / 0.2),
          )
        : mixHold(HOLDS.fiddlerDown, rest, smoothstep((p - 0.85) / 0.15));
}

/** The size each claw is, in the body's unit, and its arm's. */
function clawNames(b: CrustaceanBuild): {
  readonly major: ChelaName;
  readonly minor: ChelaName;
  readonly keys: readonly [string, string];
} {
  if (b.claws === "crusher") {
    return { major: "crusher", minor: "cutter", keys: ["crusher", "cutter"] };
  }
  if (b.claws === "fiddler") {
    return b.sex === "male"
      ? { major: "giant", minor: "minor", keys: ["majorClaw", "minorClaw"] }
      : { major: "minor", minor: "minor", keys: ["claw", "clawFar"] };
  }
  const n = b.claws as "stout" | "slender" | "long";
  return { major: n, minor: n, keys: ["claw", "clawFar"] };
}

function clawsOf(
  b: CrustaceanBuild,
  s: Sight,
  unit: number,
  hipOf: (side: Side) => V3,
  mouth: V3,
): Claw[] {
  if (b.claws === "small") {
    return [];
  }
  const crab = b.form === "crab";
  const f = b.feeling;
  const names = clawNames(b);
  const uneven = names.major !== names.minor;
  const big = uneven ? majorSide(b) : -1;
  const flee = crab ? 0 : flipOf(b.flip).up;
  return ([1, -1] as const).map((side): Claw => {
    const isMajor = side === big;
    const name = isMajor ? names.major : names.minor;
    const fiddler = name === "giant";
    const tiny = name === "minor";
    const len =
      unit *
      (crab ? 1 : 0.5) *
      (tiny || (uneven && !isMajor) ? b.q.claws * b.q.minor : b.q.claws);
    // The arm in step with its claw, a fiddler's as long as it must be.
    const arm = fiddler || tiny ? 1 : libm.pow(b.q.claws, 0.5);
    const a = unit * (crab ? (fiddler ? 0.58 : tiny ? 0.5 : 0.64) : 0.19) * arm;
    const w = unit * (crab ? (fiddler ? 0.4 : tiny ? 0.24 : 0.27) : 0.14) * arm;
    const rest: Hold = !crab
      ? HOLDS.lobster
      : fiddler
        ? HOLDS.fiddler
        : HOLDS.crab;
    const raised: Hold = !crab
      ? HOLDS.lobsterRaised
      : fiddler
        ? HOLDS.fiddlerUp
        : HOLDS.crabRaised;
    // A fiddler lifts its claw only for a threat: half raised, it would
    // lie across its own eyes.
    let hold = mixHold(
      rest,
      raised,
      fiddler ? smoothstep((f.lift - 0.4) / 0.6) : f.lift,
    );
    if (fiddler) {
      hold = waved(b, hold);
    }
    if (flee > 0) {
      hold = mixHold(hold, HOLDS.lobsterFled, flee);
    }
    const hip = hipOf(side);
    // One claw at the mouth: the smaller, or the near one of a pair.
    const eats = crab && f.feed > 0 && side === (uneven ? -big : -1);
    if (eats) {
      const at = add3(mouth, [0.1 * unit, side * 0.03 * unit, -0.2 * unit]);
      hold = mixHold(hold, feeding(hip, at, a, w, len, side), f.feed);
    }
    const out = (d: Dir, k: number): V3 => {
      const v = toward(d, side);
      const r = (side * k * f.spread * 22 * Math.PI) / 180;
      return eats
        ? v
        : [
            v[0] * libm.cos(r) - v[1] * libm.sin(r),
            v[0] * libm.sin(r) + v[1] * libm.cos(r),
            v[2],
          ];
    };
    const elbow = add3(hip, scale3(out(hold.arm, 0.4), a));
    const wrist = add3(elbow, scale3(out(hold.wrist, 0.8), w));
    const A = out(hold.hand, 1);
    // Its plane as it is held, turned some way to the viewer, as an
    // illustrator turns a claw to show both its fingers.
    const lie = toward(hold.finger, side);
    const across = norm3(sub3(lie, scale3(A, dot3(lie, A))), [0, 0, 1]);
    const flat = norm3(sub3(s.v, scale3(A, dot3(s.v, A))), across);
    const held = cross3(A, across);
    const sign = dot3(held, flat) >= 0 ? 1 : -1;
    const N = norm3(add3(scale3(held, sign), scale3(flat, 1.6)));
    let V = cross3(N, A);
    if (dot3(V, across) < 0) {
      V = scale3(V, -1);
    }
    const t = unit * (crab ? 0.1 : 0.05) * (tiny ? 0.6 : 1) * arm;
    return {
      key: uneven
        ? names.keys[isMajor ? 0 : 1]
        : names.keys[side === -1 ? 0 : 1],
      side,
      name,
      joints: [hip, elbow, wrist],
      radii: [0.6 * t, 1.1 * t, 1.1 * t],
      A,
      V,
      N,
      len,
      open: openAt(b),
    };
  });
}

/**
 * The hold that brings a claw's tips to the mouth: the elbow out to the
 * side, the wrist and claw one rigid run folded back to it.
 */
function feeding(
  hip: V3,
  mouth: V3,
  arm: number,
  wrist: number,
  len: number,
  side: Side,
): Hold {
  const fold = (24 * Math.PI) / 180;
  const run = Math.sqrt(
    wrist * wrist + len * len + 2 * wrist * len * libm.cos(fold),
  );
  const pole: V3 = [1, side * 0.5, -1.6];
  // A claw longer than its arm can't fold back to the mouth: its tips stop
  // ahead of it and below, where the elbow still hangs.
  const least = Math.max(0, run * 0.97 - arm) * 1.2;
  const away = norm3([1, 0, -0.5]);
  const gap = sub3(mouth, hip);
  const b = dot3(gap, away);
  const short = least * least - dot3(gap, gap);
  const at =
    short > 0 ? add3(mouth, scale3(away, Math.sqrt(b * b + short) - b)) : mouth;
  const { joint, end } = twoBone3(hip, at, arm, run * 0.97, pole);
  const along = norm3(sub3(end, joint));
  const off = norm3(sub3(pole, scale3(along, dot3(pole, along))));
  const turn = (a: number): V3 =>
    add3(scale3(along, libm.cos(a)), scale3(off, libm.sin(a)));
  const a1 = libm.asin(clamp((len * libm.sin(fold)) / run));
  const local = (v: V3): Dir => [v[0], side * v[1], v[2]];
  return {
    arm: local(norm3(sub3(joint, hip))),
    wrist: local(turn(a1)),
    hand: local(turn(a1 - fold)),
    finger: [0.2, 0.1, 0.95],
  };
}

function solveCrab(b: CrustaceanBuild, s: Sight): Solved {
  const c = crabOf(b);
  const { L } = c;
  const f = b.feeling;
  const legs: Leg[] = [];
  const q = b.q.legs * L;
  const lens = [0.6 * q, 0.28 * q, 0.32 * q, 0.32 * q] as const;
  const low = lowerLeg(lens[1], lens[2], lens[3]).chord;
  const hipZ = c.z - 0.62 * c.D;
  const calmZ = L * 0.5 - 0.62 * c.D;
  const t = 0.062 * L * b.q.thick;
  // Each leg's direction from straight out to the side, ahead or back.
  const ways = [34, 8, -18, -46];
  const step = 0.42 * q;
  for (let i = 0; i < 4; i++) {
    for (const side of [-1, 1] as const) {
      const key = `leg${i + 1}${side === 1 ? "Far" : ""}`;
      const a = (ways[i]! * Math.PI) / 180;
      const way: V3 = [libm.sin(a), side * libm.cos(a), 0];
      const x = L * (0.2 - 0.17 * i);
      const hip: V3 = [x, side * 0.3 * L, hipZ];
      const coxa: V3 = add3(hip, scale3(way, 0.22 * L));
      if (b.paddles && i === 3) {
        legs.push(paddle(b, key, side, hip, coxa, q, t));
        continue;
      }
      const set = (i + (side === 1 ? 1 : 0)) % 2 === 0 ? 0 : 1;
      const reach = Math.sqrt(
        libm.pow(0.83 * (lens[0] + low), 2) - libm.pow(calmZ, 2),
      );
      const walk = stepOf(b.stride, set);
      const slide = stepOf(b.sidle, set);
      const stance = add3(coxa, scale3(way, reach));
      const toe: V3 = [
        stance[0] + step * walk.along,
        // Sideways, toward the drawing's right, or its near side.
        stance[1] + (b.facing === "front" ? 1 : -1) * step * slide.along,
        0.16 * q * Math.max(walk.lift, slide.lift),
      ];
      const tucked: V3 = add3(
        coxa,
        scale3(norm3([-0.45, side * 0.75, -0.35]), 0.72 * (lens[0] + low)),
      );
      legs.push({
        key,
        side,
        joints: legTo(hip, coxa, lerp3(toe, tucked, f.float), lens, [
          way[0] * 0.5,
          way[1] * 0.5,
          1,
        ]),
        radii: [0.9 * t, 1.05 * t, 0.95 * t, 0.75 * t, 0.5 * t, 0.1 * t],
        segments: SEGMENTS,
        pincer: false,
        planted: f.float === 0 && walk.lift === 0 && slide.lift === 0,
      });
    }
  }
  // The eyes, on stalks rooted at the front of the rim.
  const eyes: Eye[] = ([1, -1] as const).map((side) => {
    const y = side * L * 0.3 * b.q.gap;
    const edge = frontAt(c, Math.abs(y));
    const root: V3 = [edge - 0.03 * L, y, c.z - 0.035 * L];
    const stalk = 0.1 * L * b.q.stalks;
    const r = 0.05 * L * b.q.eye;
    // Long stalks lie along the front when down; short ones only tip.
    const lying = clamp((b.q.stalks - 1) / 2);
    const down: Dir = [0.55, lerp(0.5, 1.3, lying), lerp(0.25, 0.12, lying)];
    const up: Dir = [0.5, lerp(0.35, 0.12, lying), lerp(0.75, 1.5, lying)];
    const axis = toward(mixDir(norm3(down), norm3(up), f.eyes), side);
    return {
      side,
      root,
      ball: add3(root, scale3(axis, stalk)),
      axis,
      r,
      long: r * lerp(1.15, 1.6, lying),
      stalk: r * lerp(0.85, 0.55, lying),
    };
  });
  const face = c.front * 0.93;
  const mouth: V3 = [face, 0, c.z - 0.44 * c.D];
  const whiskers: Whisker[] = ([1, -1] as const).map((side) => {
    const y0 = side * L * 0.3 * b.q.gap * 0.5;
    const n = 0.42 * L * b.q.antennae;
    const root: V3 = [frontAt(c, Math.abs(y0)) - 0.02 * L, y0, c.z - 0.03 * L];
    const raise = lerp(0.9, 1.7, f.sense);
    return {
      key: `antenna${side === 1 ? "Far" : ""}`,
      side,
      r: 0.011 * L,
      pts: Array.from({ length: 9 }, (_, i): V3 => {
        const u = i / 8;
        return [
          root[0] + n * (0.72 * u - 0.22 * u * u),
          root[1] + side * n * (0.16 * u + 0.22 * u * u),
          root[2] + n * raise * (0.7 * u - 0.25 * u * u),
        ];
      }),
    };
  });
  const claws = clawsOf(
    b,
    s,
    L,
    (side) => [0.2 * L, side * 0.4 * L, c.z - 0.98 * c.D],
    mouth,
  );
  return { s, crab: c, legs, claws, eyes, whiskers, mouth };
}

/** How far ahead the smooth rim lies, `y` from the midline. */
function frontAt(c: Crab, y: number): number {
  let best = c.front;
  let d = Infinity;
  for (const p of c.rim) {
    if (p[0] > 0 && Math.abs(p[1] - y) < d) {
      d = Math.abs(p[1] - y);
      best = p[0];
    }
  }
  return best;
}

/**
 * A swimming crab's last leg: raised behind, its last two segments
 * flat. Each count it sculls once, the blade swept out and round.
 */
function paddle(
  b: CrustaceanBuild,
  key: string,
  side: Side,
  hip: V3,
  coxa: V3,
  q: number,
  t: number,
): Leg {
  const p = cycle(b.swim).phase;
  const a = 2 * Math.PI * p;
  const out = libm.sin(a);
  const lift = (1 - libm.cos(a)) / 2;
  const f = b.feeling;
  const dirs: Dir[] = [
    [-0.72 + 0.1 * out, 0.7, 0.18 + 0.25 * lift + 0.1 * f.float],
    [-0.45 + 0.25 * out, 0.86, 0.1 + 0.4 * lift],
    [-0.5 + 0.35 * out, 0.84, -0.05 + 0.4 * lift],
    [-0.62 + 0.5 * out, 0.74, -0.18 + 0.42 * lift],
  ];
  const lens = [0.27, 0.18, 0.31, 0.38].map((k) => k * q);
  const joints: V3[] = [hip, coxa];
  dirs.forEach((d, i) => {
    joints.push(
      add3(joints[joints.length - 1]!, scale3(toward(d, side), lens[i]!)),
    );
  });
  const along = norm3(sub3(joints[5]!, joints[4]!));
  const up: V3 = norm3([0.35 + 0.5 * lift, 0, 1]);
  return {
    key,
    side,
    joints,
    radii: [0.9 * t, 1.25 * t, 1.2 * t, 1.2 * t, 1.3 * t, 1.3 * t],
    segments: SEGMENTS,
    pincer: false,
    paddle: norm3(cross3(up, along)),
    planted: false,
  };
}

function solveLong(b: CrustaceanBuild, s: Sight): Solved {
  const l = longOf(b);
  const shrimp = b.form === "shrimp";
  const { T, cara } = l;
  const f = b.feeling;
  const off = Math.max(f.float, flipOf(b.flip).up);
  const n = shrimp ? 5 : 4;
  const q = T * b.q.legs;
  const t = T * (shrimp ? 0.0085 : 0.0135) * b.q.thick;
  const legs: Leg[] = [];
  const ways = shrimp ? [58, 38, 14, -14, -40] : [38, 12, -14, -42];
  const along = shrimp ? [0.5, 0.6, 0.7, 0.8, 0.9] : [0.42, 0.56, 0.7, 0.84];
  const size = shrimp ? [0.88, 0.92, 1, 1.06, 1.06] : [0.95, 1, 1, 0.95];
  const step = (shrimp ? 0.09 : 0.12) * q;
  const calmZ = T * (shrimp ? 0.32 : 0.15);
  for (let i = 0; i < n; i++) {
    for (const side of [-1, 1] as const) {
      const a = (ways[i]! * Math.PI) / 180;
      const way: V3 = [libm.sin(a), side * libm.cos(a), 0];
      const u = along[i]!;
      const [rx, ry] = radiiAt(cara, u);
      const hip = onPlate(cara, u, -0.72 * ry, side * 0.4 * rx);
      const coxa = add3(
        hip,
        norm3([way[0] * 0.5, way[1], -0.5]).map(
          (k) => k * T * (shrimp ? 0.035 : 0.04),
        ) as unknown as V3,
      );
      const k = q * size[i]!;
      const lens = (shrimp
        ? [0.135, 0.06, 0.1, 0.06]
        : [0.145, 0.06, 0.12, 0.075]
      ).map((x) => x * k) as unknown as readonly [
        number,
        number,
        number,
        number,
      ];
      const low = lowerLeg(lens[1], lens[2], lens[3]).chord;
      const full = lens[0] + low;
      const set = (i + (side === 1 ? 1 : 0)) % 2 === 0 ? 0 : 1;
      const drop = Math.min(calmZ * 0.9, (shrimp ? 0.9 : 0.8) * full);
      const reach = Math.sqrt(
        Math.max(
          libm.pow(0.12 * full, 2),
          libm.pow((shrimp ? 0.91 : 0.86) * full, 2) - libm.pow(drop, 2),
        ),
      );
      const walk = stepOf(b.stride, set);
      const base = onPlate(cara, u, 0, side * 0.4 * rx);
      const stance: V3 = [
        base[0] + way[0] * (reach + 0.03 * T),
        base[1] + way[1] * (reach + 0.03 * T),
        0,
      ];
      const toe: V3 = [
        stance[0] + step * walk.along,
        stance[1],
        (shrimp ? 0.035 : 0.04) * q * walk.lift,
      ];
      // Gathered in under the body, trailing as it goes: ahead when it
      // flees backward.
      const ahead = flipOf(b.flip).up > 0 ? 0.75 : -0.35;
      const tucked = add3(
        coxa,
        scale3(
          norm3([ahead, side * 0.28, shrimp ? -0.4 : -0.45]),
          (shrimp ? 0.56 : 0.7) * full,
        ),
      );
      let end = lerp3(toe, tucked, off);
      const feeds = f.feed > 0 && i === 0;
      if (feeds) {
        const m = onPlate(
          cara,
          0.02,
          -0.75 * radiiAt(cara, 0)[1],
          side * 0.01 * T,
        );
        end = lerp3(end, m, f.feed);
      }
      legs.push({
        key: `leg${i + 1}${side === 1 ? "Far" : ""}`,
        side,
        joints: legTo(hip, coxa, end, lens, [
          lerp(way[0] * 0.6, 0.5, off) + (feeds ? 1.2 * f.feed : 0),
          way[1] * (shrimp ? 0.5 : 0.7) * lerp(1, 0.4, off),
          feeds ? lerp(1, -0.6, f.feed) : lerp(1, -0.8, off),
        ]),
        radii: [1.15 * t, 1.15 * t, 1.05 * t, 0.9 * t, 0.7 * t, 0.2 * t],
        segments: SEGMENTS,
        pincer: shrimp ? i < 3 : i < 2,
        planted: off === 0 && walk.lift === 0 && !feeds,
      });
    }
  }
  const [rx0, ry0] = radiiAt(cara, 0);
  const eyes: Eye[] = ([1, -1] as const).map((side) => {
    const root = onPlate(cara, 0.01, 0.3 * ry0, side * 0.55 * rx0);
    const r = T * (shrimp ? 0.0215 : 0.0125) * b.q.eye;
    const stalk = T * (shrimp ? 0.032 : 0.026) * b.q.stalks;
    const axis = toward(
      mixDir(norm3([0.95, 0.5, 0.05]), norm3([0.62, 0.78, 0.3]), f.eyes),
      side,
    );
    return {
      side,
      root,
      ball: add3(root, scale3(axis, stalk)),
      axis,
      r,
      long: r * 1.2,
      stalk: r * 0.7,
    };
  });
  const mouth = onPlate(cara, 0.02, -0.7 * ry0, 0);
  const whiskers: Whisker[] = [];
  for (const side of [1, -1] as const) {
    const far = side === 1 ? "Far" : "";
    const root = onPlate(cara, 0, -0.2 * ry0, side * 0.5 * rx0);
    const len = T * (shrimp ? 1.3 : 1.06) * b.q.antennae;
    whiskers.push({
      key: `antenna${far}`,
      side,
      r: T * (shrimp ? 0.0045 : 0.0062),
      pts: shrimp
        ? sweep(root, side, len, f.sense, off)
        : lash(root, side, len, f.sense),
    });
    const r2 = onPlate(cara, 0, 0.1 * ry0, side * 0.22 * rx0);
    const n2 = T * (shrimp ? 0.12 : 0.15);
    for (const [j, rise] of [0.42, 0.05].entries()) {
      whiskers.push({
        key: `antennule${far}${j === 0 ? "" : "Inner"}`,
        side,
        r: T * 0.0035,
        pts: Array.from({ length: 7 }, (_, i): V3 => {
          const u = i / 6;
          return [
            r2[0] + n2 * u,
            r2[1] + side * n2 * (0.18 * u + 0.12 * j * u),
            r2[2] + n2 * (rise * u + (0.2 * f.sense - 0.28) * u * u),
          ];
        }),
      });
    }
  }
  const claws = clawsOf(
    b,
    s,
    T,
    (side) =>
      onPlate(
        cara,
        0.28,
        -0.62 * radiiAt(cara, 0.28)[1],
        side * 0.5 * radiiAt(cara, 0.28)[0],
      ),
    mouth,
  );
  return { s, long: l, legs, claws, eyes, whiskers, mouth };
}

/** A curve of its own length from a root, its heading turning as it goes. */
function trail(
  root: V3,
  side: Side,
  len: number,
  heading: (u: number) => { readonly yaw: number; readonly pitch: number },
): V3[] {
  const n = 28;
  const pts: V3[] = [root];
  for (let i = 0; i < n; i++) {
    const { yaw, pitch } = heading((i + 0.5) / n);
    const y = (yaw * Math.PI) / 180;
    const p = (pitch * Math.PI) / 180;
    pts.push(
      add3(
        pts[i]!,
        scale3(
          [
            libm.cos(p) * libm.cos(y),
            side * libm.cos(p) * libm.sin(y),
            libm.sin(p),
          ],
          len / n,
        ),
      ),
    );
  }
  return pts;
}

/** A lobster's antenna: ahead and out, then swept back along the body, or raised ahead as it senses. */
function lash(root: V3, side: Side, len: number, sense: number): V3[] {
  return trail(root, side, len, (u) => {
    const turned = smoothstep((u - 0.1) / 0.4);
    const back = {
      yaw: lerp(24, 177, smoothstep((u - 0.07) / 0.34)),
      pitch: lerp(8, 82, smoothstep(u / 0.12)) * (1 - turned) - 5 * turned,
    };
    const ahead = {
      yaw: lerp(14, 46, smoothstep(u / 0.9)),
      pitch: lerp(8, 76, smoothstep(u / 0.12)) * (1 - 0.45 * smoothstep(u)),
    };
    return {
      yaw: lerp(back.yaw, ahead.yaw, sense),
      pitch: lerp(back.pitch, ahead.pitch, sense),
    };
  });
}

/** A shrimp's antenna: ahead, then in a wide bend down and back under the body. */
function sweep(
  root: V3,
  side: Side,
  len: number,
  sense: number,
  off: number,
): V3[] {
  const wide = lerp(1, 1.25, sense);
  return trail(root, side, len, (u) => {
    const v = u / wide;
    return {
      yaw: lerp(14, 172, smoothstep((v - 0.08) / 0.34)),
      pitch:
        lerp(6 + 26 * sense, -80, smoothstep((v - 0.02) / 0.22)) +
        78 * smoothstep((v - 0.28) / 0.22) +
        3 * off,
    };
  });
}

export function solve(b: CrustaceanBuild): Solved {
  const s = sightOf(b.view, b.facing);
  return b.form === "crab" ? solveCrab(b, s) : solveLong(b, s);
}

// ----- Drawing ----------------------------------------------------------------------------

/** The pen that draws one build: its sight, its colors and how they tone. */
interface Pen {
  readonly b: CrustaceanBuild;
  readonly s: Sight;
  readonly tone: (color: string, k: number) => string;
  readonly edge: (fill: string) => string;
  /** How far into shade a part on this side of the body is drawn. */
  readonly shade: (side: Side) => number;
}

function penOf(b: CrustaceanBuild, s: Sight): Pen {
  const tone = tonerOf();
  const deep = b.view === "side" && b.facing !== "front";
  return {
    b,
    s,
    tone,
    edge: (fill) => toned(fill, isDark(fill) ? 0.1 : -0.13),
    shade: (side) => (deep && side === 1 ? -0.55 : 0.1),
  };
}

/** A closed shape in a plane of the body: `o` its origin, X and Y its axes. */
const inPlane = (
  s: Sight,
  o: V3,
  X: V3,
  Y: V3,
  k: number,
  pts: readonly Vec[],
): Vec[] =>
  pts.map(([x, y]) => s.at(add3(o, add3(scale3(X, x * k), scale3(Y, y * k)))));

const axesOf = (s: Sight, a: V3, b: V3, c: V3): [V3, V3, V3] => [
  s.turned(a),
  s.turned(b),
  s.turned(c),
];

function drawClaw(pen: Pen, c: Claw): Element {
  const { b, s, tone } = pen;
  const k = pen.shade(c.side);
  const base = tone(b.colors.claws, k);
  const finger = b.colors.fingers ?? b.colors.claws;
  const still = tone(finger, k);
  const lit = tone(finger, k + 0.45);
  const under = tone(b.colors.claws, k - 0.4);
  const { outline } = b;
  const cut = cutOf(c.name);
  const [hip, elbow, wrist] = c.joints;
  const L = c.len;
  const limb = (
    key: string,
    a: V3,
    z3: V3,
    r0: number,
    r1: number,
  ): Element => {
    const A = s.at(a);
    const Z = s.at(z3);
    const pts = [...ring(A, r0), ...ring(Z, r1)];
    return group({ key }, solid("shell", [round(pts)], under, outline));
  };
  const at = (pts: readonly Vec[]): Vec[] =>
    inPlane(s, wrist, c.A, c.V, L, pts);
  const gape = c.open * cut.c.gape;
  const moving = cut.finger.map((p) => turnAbout(p, cut.hinge, gape));
  const tipColor =
    b.colors.tips === undefined ? undefined : tone(b.colors.tips, k);
  const tipOf = (pts: readonly Vec[], key: string): Element[] => {
    if (tipColor === undefined) {
      return [];
    }
    const from = 0.8;
    const kept = clipWhere<Vec>(
      pts,
      (p) => p[0] - from - 0.35 * (p[1] - 0.02),
      (p, q, t) => [lerp(p[0], q[0], t), lerp(p[1], q[1], t)],
    );
    return kept.length < 3
      ? []
      : [polygon(at(kept), { key, fill: tipColor, stroke: null })];
  };
  const teeth = (
    line: readonly Vec[],
    inward: number,
    key: string,
  ): Element[] => {
    const kind = cut.c.teeth;
    if (kind === "none" || line.length < 3) {
      return [];
    }
    const n = kind === "molars" ? 4 : 7;
    const color = mix(still, "#fff6e6", 0.3);
    const ds: P.Path[] = [];
    for (let i = 0; i < n; i++) {
      const u = ((i + 0.4) / n) * (line.length - 1);
      const j = Math.min(line.length - 2, Math.floor(u));
      const p = line[j]!;
      const q = line[j + 1]!;
      const m: Vec = [lerp(p[0], q[0], u - j), lerp(p[1], q[1], u - j)];
      const r = kind === "molars" ? 0.022 * (1.15 - 0.5 * (i / n)) : 0.021;
      const d: Vec = [q[0] - p[0], q[1] - p[1]];
      const h = Math.hypot(d[0], d[1]) || 1;
      if (kind === "molars") {
        // A low cusp standing on the edge, its root under the finger's shell.
        const cusp = (x: number, y: number): Vec => [
          m[0] + (r * (d[0] * x - d[1] * inward * y)) / h,
          m[1] + (r * (d[1] * x + d[0] * inward * y)) / h,
        ];
        const crown = Array.from({ length: 9 }, (_, j2) => {
          const a = Math.PI * (1 - j2 / 8);
          return cusp(1.5 * libm.cos(a), 1.05 * libm.sin(a));
        });
        ds.push(
          P.polyline(at([cusp(-1.5, -0.5), ...crown, cusp(1.5, -0.5)]), true),
        );
      } else {
        const e: Vec = [(d[0] / h) * r * 0.8, (d[1] / h) * r * 0.8];
        const up: Vec = [(-d[1] / h) * inward * r, (d[0] / h) * inward * r];
        ds.push(
          P.polyline(
            at([
              [m[0] - e[0] - 0.6 * up[0], m[1] - e[1] - 0.6 * up[1]],
              [m[0] + up[0], m[1] + up[1]],
              [m[0] + e[0] - 0.6 * up[0], m[1] + e[1] - 0.6 * up[1]],
            ]),
            true,
          ),
        );
      }
    }
    return [path(ds.flat(), { key, fill: color, stroke: null })];
  };
  const palmAxes = axesOf(
    s,
    scale3(c.A, L * cut.c.palm * 0.5),
    scale3(c.V, L * 0.13),
    scale3(c.N, L * cut.c.thick),
  );
  const belly = ellipsoid(
    s.cam,
    s.turned(
      add3(
        wrist,
        add3(scale3(c.A, L * cut.c.palm * 0.52), scale3(c.V, L * 0.02)),
      ),
    ),
    palmAxes,
    24,
  );
  const hand = at(cut.hand);
  const fixed = clipWhere<Vec>(
    cut.hand,
    (p) => p[0] - cut.c.palm - 0.04,
    (p, q, t) => [lerp(p[0], q[0], t), lerp(p[1], q[1], t)],
  );
  // The plain keys are the larger claw's fingers, or the near one's.
  const mark = ["crusher", "majorClaw", "claw"].includes(c.key)
    ? ""
    : c.key === "clawFar"
      ? "Far"
      : "Minor";
  const [r0, r1, r2] = c.radii;
  const turnTeeth = cut.biteMoving.map((p) => turnAbout(p, cut.hinge, gape));
  return group({ key: c.key }, [
    limb("merus", hip, elbow, r0, r1),
    limb("carpus", elbow, wrist, r1, r2),
    group({ key: `movableFinger${mark}` }, [
      ...teeth(turnTeeth, -1, "teeth"),
      ...solid("shell", [P.polyline(ccw(at(moving)), true)], lit, outline),
      ...tipOf(moving, "tip"),
    ]),
    group({ key: "palm" }, [
      ...solid(
        "shell",
        [
          P.polyline(ccw(hand), true),
          P.smooth(ccw(belly), true),
          P.smooth(ccw(ring(s.at(wrist), r2 * 0.95)), true),
        ],
        base,
        outline,
      ),
    ]),
    group({ key: `fixedFinger${mark}` }, [
      path(P.polyline(at(cut.slit)), {
        key: "bite",
        color: pen.edge(still),
        width: 0.012 * L,
        cap: "round",
        join: "round",
      }),
      ...teeth(cut.biteFixed, 1, "teeth"),
      polygon(at(fixed), { key: "shell", fill: still, stroke: null }),
      ...tipOf(cut.hand, "tip"),
    ]),
  ]);
}

/** A circle's outline as points. */
function ring(c: Vec, r: number, n = 12): Vec[] {
  return Array.from({ length: n }, (_, i) => {
    const a = (2 * Math.PI * i) / n;
    return [c[0] + r * libm.cos(a), c[1] + r * libm.sin(a)] as Vec;
  });
}

function drawLeg(pen: Pen, l: Leg): Element {
  const { b, s, tone } = pen;
  const k = pen.shade(l.side);
  const fill = tone(b.colors.legs, k);
  // From the front a crab's claws lie over its first hips, and a label to
  // that leg would end on the arm that hides them.
  const front = b.form === "crab" && b.view === "side" && b.facing === "front";
  const from = front && l.key.startsWith("leg1") ? 1 : 0;
  const limb = drawLimb(
    s.cam,
    {
      key: l.key,
      side: l.side,
      joints: l.joints
        .slice(from, l.paddle === undefined ? 6 : 5)
        .map(s.turned),
      segments: l.segments.slice(from, l.paddle === undefined ? 5 : 4),
      radii: l.radii.slice(from),
      ...(b.markings === "bands"
        ? {
            bands: [
              undefined,
              b.colors.accent,
              undefined,
              b.colors.accent,
              undefined,
            ],
          }
        : {}),
    },
    b.colors.legs,
    tone,
    k,
    b.outline,
  );
  if (limb.kind !== "group") {
    return limb;
  }
  const extra: Element[] = [];
  if (l.paddle !== undefined) {
    const o = l.joints[4]!;
    const d = sub3(l.joints[5]!, o);
    const n = len3(d);
    const oval: Vec[] = [
      [-0.04, 0.02],
      [0.05, 0.14],
      [0.25, 0.22],
      [0.55, 0.25],
      [0.82, 0.19],
      [1, 0.02],
      [0.85, -0.17],
      [0.55, -0.24],
      [0.25, -0.2],
      [0.05, -0.12],
    ];
    extra.push(
      group({ key: `paddle${l.side === 1 ? "Far" : ""}` }, [
        path(P.smooth(inPlane(s, o, norm3(d), l.paddle, n, oval), true), {
          key: "shell",
          ...painted(b.outline)(tone(b.colors.tail, k + 0.1)),
        }),
      ]),
    );
  }
  if (l.pincer) {
    // A finger beside the last segment: a small pincer.
    const [p, d] = [l.joints[4]!, l.joints[5]!];
    const along = sub3(d, p);
    const side = norm3(cross3(along, s.v), [0, 0, 1]);
    const r = l.radii[4]!;
    const a = s.at(add3(p, scale3(side, r * 0.9)));
    const e = s.at(add3(add3(p, scale3(along, 0.9)), scale3(side, r * 1.25)));
    extra.push(
      path(round([...ring(a, r * 0.6), ...ring(e, r * 0.16)]), {
        key: "finger",
        fill,
        stroke: null,
      }),
    );
  }
  return group({ key: l.key }, [...limb.children, ...extra]);
}

function drawEye(pen: Pen, e: Eye): Element {
  const { b, s, tone } = pen;
  const k = pen.shade(e.side) * 0.6;
  const stem = tone(mix(b.colors.carapace, b.colors.legs, 0.5), k);
  const [a1, a2, a3] = axesAbout(e.axis);
  const ball = (grow: number, shift: number): P.Path =>
    P.smooth(
      ellipsoid(
        s.cam,
        s.turned(add3(e.ball, scale3(e.axis, shift * e.long))),
        axesOf(
          s,
          scale3(a1, e.long * grow),
          scale3(a2, e.r * grow),
          scale3(a3, e.r * grow),
        ),
        18,
      ),
      true,
    );
  const c = s.at(add3(e.ball, scale3(e.axis, 0.1 * e.long)));
  return group({ key: `eye${e.side === 1 ? "Far" : ""}` }, [
    group({ key: "stalk" }, [
      path(
        round([
          ...ring(s.at(e.root), e.stalk * 1.15),
          ...ring(s.at(e.ball), e.stalk),
        ]),
        { key: "shell", ...painted(b.outline)(stem) },
      ),
    ]),
    path(ball(1.12, -0.06), {
      key: "socket",
      fill: tone(
        toned(b.colors.carapace, isDark(b.colors.carapace) ? 0.12 : 0.04),
        k,
      ),
      stroke: null,
    }),
    path(ball(1, 0.1), {
      key: "cornea",
      fill: b.colors.eye,
      stroke: null,
    }),
    path(P.circle(c[0] - 0.25 * e.r, c[1] + 0.38 * e.r, 0.2 * e.r), {
      key: "glint",
      fill: "#fbfaf7",
      stroke: null,
    }),
  ]);
}

/** A whisker tapering to its tip, as one filled shape. */
function drawWhisker(pen: Pen, w: Whisker): Element {
  const { b, s, tone } = pen;
  const q = w.pts.map(s.at);
  const n = q.length - 1;
  const left: Vec[] = [];
  const right: Vec[] = [];
  for (let i = 0; i <= n; i++) {
    const a = q[Math.max(0, i - 1)]!;
    const z1 = q[Math.min(n, i + 1)]!;
    const h = Math.hypot(z1[0] - a[0], z1[1] - a[1]) || 1;
    const r = w.r * lerp(1, 0.3, i / n);
    const nx = (-(z1[1] - a[1]) / h) * r;
    const ny = ((z1[0] - a[0]) / h) * r;
    left.push([q[i]![0] + nx, q[i]![1] + ny]);
    right.push([q[i]![0] - nx, q[i]![1] - ny]);
  }
  return group({ key: w.key }, [
    path(P.smooth([...left, ...right.toReversed()], true), {
      key: "flagellum",
      fill: tone(b.colors.antennae, pen.shade(w.side)),
      stroke: null,
    }),
  ]);
}

// ----- Drawing a crab ------------------------------------------------------------------------

/** A crab's shell from outside: its rim with its teeth, the dome over it, and the grooves across it. */
function drawShell(pen: Pen, c: Crab): Element {
  const { b, s, tone } = pen;
  const base = tone(b.colors.carapace, 0.1);
  const rim = c.rim.map(([x, y]) => s.at([x, y, c.z]));
  const shape: P.Path[] = [P.polyline(ccw(rim), true)];
  const dome: Vec[] = [];
  for (const r of [0.94, 0.86, 0.75, 0.6, 0.4, 0.15]) {
    for (const p of c.smooth) {
      dome.push(s.at(domeAt(c, p, r)));
    }
  }
  if (b.view === "side") {
    shape.push(round(dome));
  }
  const els = solid("shell", shape, base, b.outline);
  const crown: Vec[] = c.smooth.map((p) => s.at(domeAt(c, p, 0.8)));
  els.push(
    path(round(crown), {
      key: "crown",
      fill: tone(b.colors.carapace, 0.75),
      stroke: null,
    }),
  );
  const line = (pts: readonly Vec[]): P.Path =>
    P.smooth(pts.map(([x, y]) => s.at(overhead(c, x, y))));
  const { L, W } = c;
  const marks: P.Path[] = [];
  for (const sd of [-1, 1]) {
    // The grooves that part the stomach's region from the gills', an H
    // across the back.
    marks.push(
      line([
        [0.26 * L, sd * 0.15 * W],
        [0.1 * L, sd * 0.11 * W],
        [-0.04 * L, sd * 0.07 * W],
        [-0.16 * L, sd * 0.075 * W],
        [-0.23 * L, sd * 0.09 * W],
      ]),
      line([
        [0.1 * L, sd * 0.11 * W],
        [0.07 * L, sd * 0.2 * W],
        [0, sd * 0.28 * W],
      ]),
    );
  }
  marks.push(
    line([
      [-0.07 * L, -0.065 * W],
      [-0.1 * L, 0],
      [-0.07 * L, 0.065 * W],
    ]),
  );
  els.push(
    path(marks.flat(), {
      key: "grooves",
      color: pen.edge(base),
      width: 0.014 * L,
      cap: "round",
      join: "round",
    }),
  );
  if (b.markings === "mottled") {
    const spots = [
      [0.2, 0.05, 0.05],
      [0.12, 0.26, 0.045],
      [0.02, 0.15, 0.04],
      [-0.02, 0.33, 0.035],
      [-0.14, 0.2, 0.05],
      [-0.28, 0.13, 0.045],
      [-0.3, 0.02, 0.035],
      [0.26, 0.2, 0.03],
      [-0.2, 0.06, 0.025],
    ];
    els.push(
      path(
        spots.flatMap(([x, y, r]) =>
          [-1, 1].flatMap((sd) =>
            P.smooth(
              ring([0, 0], r! * L, 8).map(([dx, dy], i) =>
                s.at(
                  overhead(
                    c,
                    x! * L + dx * (i % 2 === 0 ? 1.2 : 0.8),
                    sd * y! * W + dy * (i % 3 === 0 ? 1.35 : 0.9),
                  ),
                ),
              ),
              true,
            ),
          ),
        ),
        { key: "pattern", fill: tone(b.colors.accent, 0.1), stroke: null },
      ),
    );
  }
  return group({ key: "carapace" }, els);
}

/**
 * Whether the mouthparts over the mouth are drawn: under the head, they
 * show from the side, not from above, nor on a crab from behind; and a
 * crab's from below, its third maxillipeds closed over the mouth
 * (drawUnder, drawLong, drawBelly).
 */
function mouthpartsShow(b: CrustaceanBuild, s: Sight): boolean {
  if (b.form === "crab" && b.view === "below") {
    return true;
  }
  return (
    b.view === "side" && (b.form !== "crab" || dot3(s.v, [1, 0, 0]) >= -0.1)
  );
}

/** The parts the view may hide: the mouth, under the mouthparts. */
const VIEWED = ["mouth"];

/** Which of the parts the view may hide the drawing draws, by its own test. */
function drawnIn(b: CrustaceanBuild): Set<string> {
  return new Set(mouthpartsShow(b, solve(b).s) ? ["mouth"] : []);
}

/** The parts the view hides now, each with the views that draw it. */
function absentOf(b: CrustaceanBuild): Record<string, string> {
  return unseenIn(
    VIEWED,
    b.view,
    b.form === "crab" ? CRUSTACEAN_VIEWS : CRUSTACEAN_VIEWS.slice(0, 2),
    (view) => drawnIn({ ...b, view }),
  );
}

/** The body under the rim: the shell turned in, the breastplate, and the mouthparts over the mouth. */
function drawUnder(pen: Pen, c: Crab, mouth: V3): Element[] {
  const { b, s, tone } = pen;
  const pts: Vec[] = [];
  for (const [r, d] of [
    [0.97, 0.02],
    [0.95, 0.45],
    [0.8, 0.82],
    [0.55, 1],
  ] as const) {
    for (const [x, y] of c.smooth) {
      pts.push(s.at([x * r, y * r, c.z - d * c.D]));
    }
  }
  const out: Element[] = [
    group(
      { key: "underside" },
      solid("shell", [round(pts)], tone(b.colors.underside, -0.35), b.outline),
    ),
  ];
  // From below, the mouthparts are drawn on the breastplate (drawBelly).
  if (b.view === "below" || !mouthpartsShow(b, s)) {
    return out;
  }
  const L = c.L;
  out.push(
    group(
      { key: "mouthparts" },
      ([1, -1] as const).map((side) =>
        path(
          P.smooth(
            (
              [
                [0.006, 0.06],
                [0.06, 0.075],
                [0.108, 0.06],
                [0.112, -0.01],
                [0.085, -0.07],
                [0.04, -0.085],
                [0.006, -0.07],
              ] as const
            ).map(([y, z0]) => s.at(add3(mouth, [0, side * y * L, z0 * L]))),
            true,
          ),
          {
            key: side === 1 ? "maxillipedFar" : "maxilliped",
            ...painted(b.outline)(tone(b.colors.underside, -0.7)),
          },
        ),
      ),
    ),
  );
  return out;
}

/**
 * A crab from below: the shell's turned-in underside, the breastplate
 * with a leg's root each side of it, and the abdomen folded up against
 * it, narrow in a male and broad in a female.
 */
function drawBelly(pen: Pen, c: Crab): Element[] {
  const { b, s, tone } = pen;
  const L = c.L;
  const z0 = c.z - c.D;
  const base = tone(b.colors.underside, 0.1);
  const plate: Mark[] = [
    [0.3, 0.06],
    [0.24, 0.2],
    [0.08, 0.31],
    [-0.12, 0.34],
    [-0.28, 0.29],
    [-0.38, 0.18],
    [-0.42, 0],
  ];
  const both = [
    ...plate,
    ...plate
      .slice(0, -1)
      .toReversed()
      .map(([x, y]): Mark => [x, -y]),
  ];
  const on = (pts: readonly Vec[]): Vec[] =>
    pts.map(([x, y]) => s.at([x * L, y * L, z0]));
  const sternum = group({ key: "sternum" }, [
    path(P.smooth(ccw(on(dense(both, true, 2))), true), {
      key: "shell",
      ...painted(b.outline)(base),
    }),
    path(
      [0.16, 0.02, -0.12].flatMap((x) =>
        [-1, 1].flatMap((sd) =>
          P.polyline(
            on([
              [x + 0.015, sd * 0.1],
              [x - 0.03, sd * 0.3],
            ]),
          ),
        ),
      ),
      { key: "sutures", color: pen.edge(base), width: 0.012 * L, cap: "round" },
    ),
  ]);
  // Each segment's two ends [ahead, half width], back to front, then the telson.
  const male = [
    [-0.45, 0.2],
    [-0.37, 0.2],
    [-0.29, 0.15],
    [-0.2, 0.085],
    [-0.09, 0.07],
    [0.03, 0.06],
    [0.15, 0.048],
    [0.22, 0],
  ];
  const female = [
    [-0.45, 0.2],
    [-0.37, 0.25],
    [-0.28, 0.29],
    [-0.18, 0.3],
    [-0.07, 0.28],
    [0.05, 0.22],
    [0.17, 0.1],
    [0.23, 0],
  ];
  const ends = b.sex === "male" ? male : female;
  const skin = tone(mix(b.colors.underside, b.colors.carapace, 0.3), 0.2);
  const segs: Element[] = [];
  for (let i = 0; i + 1 < ends.length; i++) {
    const [x0, w0] = ends[i]!;
    const [x1, w1] = ends[i + 1]!;
    const tip = i === ends.length - 2;
    const pts: Mark[] = tip
      ? [
          [x0!, w0!],
          [x0! + 0.6 * (x1! - x0!), 0.62 * w0!],
          [x1!, 0],
          [x0! + 0.6 * (x1! - x0!), -0.62 * w0!],
          [x0!, -w0!],
        ]
      : [
          [x0!, w0!],
          [x1!, w1!],
          [x1!, -w1!],
          [x0!, -w0!],
        ];
    segs.push(
      group({ key: tip ? "telson" : `segment${i + 1}` }, [
        tip
          ? path(P.smooth(on(pts.map(([x, y]) => [x, y])), true), {
              key: "shell",
              ...painted(b.outline)(skin),
            })
          : polygon(on(pts.map(([x, y]) => [x, y])), {
              key: "shell",
              ...painted(b.outline)(skin),
            }),
        path(
          P.polyline(
            on([pts[0]!, pts[pts.length - 1]!].map(([x, y]) => [x, y])),
          ),
          {
            key: "joint",
            color: pen.edge(skin),
            width: 0.014 * L,
            cap: "round",
          },
        ),
      ]),
    );
  }
  return [
    sternum,
    ...(mouthpartsShow(b, s) ? [drawDoors(pen, c, base)] : []),
    group({ key: "abdomen" }, segs),
  ];
}

/**
 * A crab's third maxillipeds from below, closed over the mouth like a
 * pair of doors in front of the breastplate, meeting down the middle and
 * hiding the mouthparts beneath them: each a broad ischium, the merus
 * ahead of it, the small palp folded in at the merus's inner front
 * corner, and the narrow exopod along the outer edge (Fox, Invertebrate
 * Anatomy OnLine, the blue crab; a shore crab photographed from below).
 */
function drawDoors(pen: Pen, c: Crab, base: string): Element {
  const { b, s, tone } = pen;
  const L = c.L;
  const z0 = c.z - c.D;
  // Back to front, from over the breastplate's front to the front's
  // edge, as the shell turns in there, the mouth (solveCrab's, at 0.93
  // of it) where the doors meet at the front. Each door
  // is a little over a third as wide as the field is long, the exopod a
  // narrow strip beside it, and a dark gap frames each piece.
  const x0 = 0.21;
  const x1 = (0.925 * c.front) / L;
  const xm = x0 + 0.55 * (x1 - x0);
  const w = 0.13;
  const gap = 0.007;
  const on = (pts: readonly Vec[], sd: Side): Vec[] =>
    pts.map(([x, y]) => s.at([x * L, sd * y * L, z0]));
  const shape = (pts: readonly Mark[], sd: Side): P.Path =>
    P.polyline(ccw(on(dense(pts, true, 4), sd)), true);
  const dark = pen.edge(base);
  const field = (sd: Side): Mark[] =>
    [
      [x0 - gap, 0, 1],
      [x1 + gap, 0, 1],
      [x1 + gap, 0.45 * w],
      [x1 - 0.02, w + 0.02],
      [xm + 0.03, w + 0.03, 1],
      [x0 - gap, w + 0.045, 1],
    ].map(([x, y, k]): Mark => (k === 1 ? [x!, sd * y!, 1] : [x!, sd * y!]));
  const door = (sd: Side): Element =>
    group({ key: sd === 1 ? "maxillipedFar" : "maxilliped" }, [
      path(
        shape(
          [
            [x0, w + gap, 1],
            [xm + 0.02, w + gap, 1],
            [xm + 0.02, w + 0.022, 1],
            [x0, w + 0.036, 1],
          ],
          sd,
        ),
        { key: "exopod", ...painted(b.outline)(tone(base, -0.08)) },
      ),
      path(
        shape(
          [
            [x0, gap, 1],
            [xm - gap / 2, gap, 1],
            [xm - gap / 2, w, 1],
            [x0 + 0.02, w - 0.01],
            [x0, w - 0.03, 1],
          ],
          sd,
        ),
        { key: "ischium", ...painted(b.outline)(base) },
      ),
      path(
        shape(
          [
            [xm + gap / 2, gap, 1],
            [x1, gap, 1],
            [x1, 0.45 * w],
            [x1 - 0.022, 0.92 * w],
            [xm + gap / 2, w, 1],
          ],
          sd,
        ),
        { key: "merus", ...painted(b.outline)(tone(base, 0.04)) },
      ),
      path(
        P.polyline(
          on(
            [
              [x1 - 0.016, 0.72 * w],
              [x1 - 0.024, 0.42 * w],
              [x1 - 0.038, 0.16 * w],
            ],
            sd,
          ),
        ),
        {
          key: "palp",
          color: mix(base, dark, 0.45),
          width: 0.026 * L,
          cap: "round",
        },
      ),
    ]);
  return group({ key: "mouthparts" }, [
    // The buccal frame: the mouth field's rim, in shadow round the doors.
    path(
      P.polyline(
        ccw(
          [...field(1), ...field(-1).toReversed()].map(([x, y]) =>
            s.at([x * L, y * L, z0]),
          ),
        ),
        true,
      ),
      { key: "buccalFrame", fill: dark, stroke: null },
    ),
    door(1),
    door(-1),
  ]);
}

function drawCrab(pen: Pen, g: Solved): Element[] {
  const { b, s } = pen;
  const c = g.crab!;
  const eyes = g.eyes.map((e) => drawEye(pen, e));
  const whiskers = g.whiskers.map((w) => drawWhisker(pen, w));
  const legs = [...g.legs].sort((x, y) => deep(s, x) - deep(s, y));
  const legEls = (which: (l: Leg) => boolean): Element[] =>
    legs.filter(which).map((l) => drawLeg(pen, l));
  const claw = (side: Side): Element[] =>
    g.claws.filter((x) => x.side === side).map((x) => drawClaw(pen, x));
  const all = (): Element[] =>
    [...g.claws]
      .sort((x, y) => s.depth(x.joints[2]) - s.depth(y.joints[2]))
      .map((x) => drawClaw(pen, x));
  if (b.view === "below") {
    const shell = group(
      { key: "carapace" },
      solid(
        "shell",
        [P.polyline(ccw(c.rim.map(([x, y]) => s.at([x, y, c.z]))), true)],
        pen.tone(b.colors.underside, -0.75),
        b.outline,
      ),
    );
    return [
      ...eyes,
      shell,
      ...drawUnder(pen, c, g.mouth),
      ...all(),
      ...legEls(() => true),
      ...drawBelly(pen, c),
    ];
  }
  if (b.view === "above") {
    return [
      ...legEls(() => true),
      ...all(),
      ...whiskers,
      drawShell(pen, c),
      ...eyes,
    ];
  }
  if (b.facing === "front") {
    return [
      ...legEls(() => true),
      ...drawUnder(pen, c, g.mouth),
      drawShell(pen, c),
      ...whiskers,
      ...eyes,
      ...all(),
    ];
  }
  return [
    ...legEls((l) => l.side === 1),
    ...claw(1),
    ...legEls((l) => l.side === -1),
    ...drawUnder(pen, c, g.mouth),
    ...whiskers.slice(0, 1),
    ...eyes.slice(0, 1),
    drawShell(pen, c),
    ...whiskers.slice(1),
    ...eyes.slice(1),
    ...claw(-1),
  ];
}

const deep = (s: Sight, l: Leg): number => s.depth(l.joints[2]!);

// ----- A crab's molt ----------------------------------------------------------------------

/** How much longer a crab is after a molt: a quarter to a third. */
const GROWN = 1.3;

/** A molt at a moment of it: what is drawn, and the animal coming out. */
export interface Molt {
  readonly els: Element[];
  /** The animal, in its own frame. */
  readonly g: Solved;
  /** Where the drawing puts a point of its frame. */
  readonly place: (p: Vec) => Vec;
  /** The top of the old shell's carapace. */
  readonly oldShell: Vec;
  /** Its legs' joints in the old shell's frame, on their way out of it. */
  readonly limbs: readonly (readonly V3[])[];
}

/** The steps of a crab's molt at a moment of it. */
function molting(b: CrustaceanBuild, m: number) {
  const L = CRAB * b.q.length;
  const out = smoothstep((m - 0.16) / 0.46);
  return {
    /** How far the old shell's back edge has lifted. */
    lift: smoothstep((m - 0.04) / 0.2),
    /** How far back the crab has come. */
    back: L * (2.5 * out + 0.45 * smoothstep((m - 0.6) / 0.14)),
    /** Its legs under it again. */
    stands: smoothstep((m - 0.6) / 0.14),
    grown: lerp(1, GROWN, smoothstep((m - 0.64) / 0.18)),
    hard: smoothstep((m - 0.84) / 0.16),
  };
}

/** The place `far` along a line of points from its first. */
function alongLine(pts: readonly V3[], far: number): V3 {
  let left = far;
  for (let i = 1; i < pts.length; i++) {
    const n = len3(sub3(pts[i]!, pts[i - 1]!));
    if (left <= n) {
      return lerp3(pts[i - 1]!, pts[i]!, n === 0 ? 0 : left / n);
    }
    left -= n;
  }
  return pts[pts.length - 1]!;
}

/**
 * A limb drawn back out of its old shell, which is a sheath: it lies
 * along the line from its root, wherever the body has taken it, to the
 * old root and on down the old limb. `old` is the old limb's joints,
 * root first, in the old shell's place; `root` where its root is now.
 */
function sheathed(old: readonly V3[], root: V3): V3[] {
  const line = [root, ...old];
  let far = 0;
  return old.map((p, i) => {
    far += i === 0 ? 0 : len3(sub3(p, old[i - 1]!));
    return alongLine(line, far);
  });
}

/** A point turned about a side to side line through `o`, up ahead for a positive angle. */
function pitched(p: V3, o: V3, degrees: number): V3 {
  const a = (degrees * Math.PI) / 180;
  const [x, z] = [p[0] - o[0], p[2] - o[2]];
  return [
    o[0] + x * libm.cos(a) - z * libm.sin(a),
    p[1],
    o[2] + x * libm.sin(a) + z * libm.cos(a),
  ];
}

/** How much longer a lobster is after a molt. */
const GROWN_LONG = 1.14;

/**
 * A lobster's way out: its shell opens at the joint behind the carapace,
 * it folds nearly in half, draws its thorax back and up out of the
 * front of it, then flips its tail free of the rest.
 */
function moltLong(b: CrustaceanBuild, s: Sight, m: number): Molt {
  const still: CrustaceanBuild = { ...b, feeling: CALM };
  const old = solveLong(still, s);
  const CL = old.long!.cara.plate.len;
  const lift = smoothstep((m - 0.04) / 0.16);
  const draws = smoothstep((m - 0.14) / 0.34);
  const frees = smoothstep((m - 0.46) / 0.2);
  const opens = smoothstep((m - 0.56) / 0.16);
  const stands = smoothstep((m - 0.6) / 0.14);
  const grown = lerp(1, GROWN_LONG, smoothstep((m - 0.66) / 0.16));
  const hard = smoothstep((m - 0.84) / 0.16);
  const now: CrustaceanBuild = {
    ...b,
    colors: softened(b.colors, smoothstep(m / 0.05) * (1 - hard)),
    q: {
      ...b.q,
      length: b.q.length * grown,
      antennae: b.q.antennae * lerp(0.1, 1, stands),
    },
    flip: opens > 0 ? lerp(0.5, 1, opens) % 1 : 0.42 * draws,
  };
  const g = solveLong(now, s);
  // Its joint between carapace and abdomen, now and in the old shell.
  const jointOf = (l: Long): V3 => onPlate(l.cara, 1);
  const own = jointOf(g.long!);
  const was = jointOf(old.long!);
  // It backs out before it tips, or its head would come through its belly.
  const pitch = -70 * draws * draws * (1 - opens);
  const to: V3 = [
    was[0] - CL * (0.3 * draws + 0.87 * frees),
    was[1],
    was[2] + CL * (0.84 * draws + 0.82 * frees),
  ];
  const world = (p: V3): V3 => add3(pitched(p, own, pitch), sub3(to, own));
  const body = (p: V3): V3 => pitched(sub3(p, sub3(to, own)), own, -pitch);
  const legs = g.legs.map((l, i): Leg => {
    const drawn = sheathed(old.legs[i]!.joints, world(l.joints[0]!)).map(body);
    return {
      ...l,
      joints: l.joints.map((p, j) => lerp3(drawn[j]!, p, stands)),
    };
  });
  const claws = g.claws.map((c, i): Claw => {
    const o = old.claws[i]!;
    const tip = add3(o.joints[2], scale3(o.A, o.len));
    const [hip, elbow, wrist, end] = sheathed(
      [...o.joints, tip],
      world(c.joints[0]),
    ).map(body) as [V3, V3, V3, V3];
    const A = norm3(lerp3(norm3(sub3(end, wrist)), c.A, stands));
    const V = norm3(sub3(c.V, scale3(A, dot3(c.V, A))), c.V);
    return {
      ...c,
      joints: [
        lerp3(hip, c.joints[0], stands),
        lerp3(elbow, c.joints[1], stands),
        lerp3(wrist, c.joints[2], stands),
      ],
      A,
      V,
      N: cross3(A, V),
      open: c.open * stands,
      len: c.len * lerp(1, 0.5, smoothstep(draws / 0.5) * (1 - stands)),
    };
  });
  // The tail slides out of the old one as the limbs do, over the fold,
  // until it flips free.
  const gl = g.long!;
  const ol = old.long!;
  const ends = (l: Long): V3[] => [
    ...l.abd.map((p) => p.front),
    l.fan.front,
    onPlate(l.fan, 1),
  ];
  const free = ends(gl);
  const sheath = ends(ol);
  const from = world(free[0]!);
  const back = norm3(
    sub3(world(onPlate(gl.cara, 1)), world(onPlate(gl.cara, 0))),
  );
  const c1 = add3(
    from,
    add3(scale3(back, 0.62 * CL * draws), [-0.5 * CL * draws, 0, 0]),
  );
  const c2 = add3(sheath[0]!, [-0.72 * CL * draws, 0, 0.72 * CL * draws]);
  const over = Array.from({ length: 24 }, (_, i): V3 => {
    const u = i / 24;
    return lerp3(
      lerp3(lerp3(from, c1, u), lerp3(c1, c2, u), u),
      lerp3(lerp3(c1, c2, u), lerp3(c2, sheath[0]!, u), u),
      u,
    );
  });
  const track = [...over, ...sheath];
  let run = 0;
  const joints = free.map((p, i): V3 => {
    run += i === 0 ? 0 : len3(sub3(p, free[i - 1]!));
    return lerp3(body(alongLine(track, run)), p, frees);
  });
  const laid = (p: Placed, i: number): Placed => {
    const dir = norm3(sub3(joints[i + 1]!, joints[i]!));
    return {
      ...p,
      front: joints[i]!,
      dir,
      up: [dir[2], 0, -dir[0]],
      pitch: (libm.atan2(-dir[2], -dir[0]) * 180) / Math.PI,
    };
  };
  const long: Long = {
    ...gl,
    abd: gl.abd.map(laid),
    fan: laid(gl.fan, gl.abd.length),
  };
  const pen = penOf(now, s);
  const p0 = s.at(own);
  const p1 = s.at(to);
  const shellPen = penOf(still, s);
  const l = old.long!;
  const on = <U extends { readonly side: Side }>(
    of: readonly U[],
    side: Side,
    draw: (pen: Pen, x: U) => Element,
  ): Element[] =>
    of.filter((x) => x.side === side).map((x) => draw(shellPen, x));
  const hinge = s.at(onPlate(l.cara, 0.04, -0.6 * radiiAt(l.cara, 0.04)[1]));
  const moved = (key: string, els: Element[]): Element =>
    group(
      { key, at: [p1[0] - p0[0], p1[1] - p0[1]], rotate: pitch, pivot: p0 },
      els,
    );
  const husk: Pen = {
    ...shellPen,
    b: {
      ...still,
      colors: {
        ...b.colors,
        eye: mix(b.colors.eye, b.colors.underside, 0.7 * lift),
      },
    },
  };
  const isFar = (x: { readonly side: Side }): boolean => x.side === 1;
  const els = [
    path(shellOf(s, l.cara, [0, 0.12, 0.35, 0.65, 0.92, 1]), {
      key: "hollow",
      fill: shellPen.tone(b.colors.underside, -0.5),
      stroke: null,
    }),
    moved("farLimbs", [
      ...legs.filter(isFar).map((x) => drawLeg(pen, x)),
      ...claws.filter(isFar).map((x) => drawClaw(pen, x)),
    ]),
    ...on(old.legs, 1, drawLeg),
    ...on(old.claws, 1, drawClaw),
    moved(
      "animal",
      drawLong(pen, {
        ...g,
        long,
        legs: legs.filter((x) => !isFar(x)),
        claws: claws.filter((x) => !isFar(x)),
      }),
    ),
    group(
      { key: "oldShell" },
      unnamed([
        ...on(old.legs, -1, drawLeg),
        drawFan(shellPen, l),
        group(
          { key: "oldAbdomen" },
          l.abd
            .map((p, i) =>
              drawSegment(shellPen, p, i === 0 ? l.cara : l.abd[i - 1]!, 0, i),
            )
            .toReversed(),
        ),
        group({ key: "lid", pivot: hinge, rotate: -34 * lift }, [
          ...old.whiskers.filter(isFar).map((w) => drawWhisker(husk, w)),
          drawRostrum(shellPen, l),
          drawCara(shellPen, l),
          ...old.whiskers
            .filter((w) => !isFar(w))
            .map((w) => drawWhisker(husk, w)),
          ...old.eyes.filter((e) => !isFar(e)).map((e) => drawEye(husk, e)),
        ]),
        ...on(old.claws, -1, drawClaw),
      ]),
    ),
  ];
  return {
    els,
    g: { ...g, long, legs, claws },
    place: (p) => {
      const [x, y] = turnAbout(p, p0, pitch);
      return [x + p1[0] - p0[0], y + p1[1] - p0[1]];
    },
    oldShell: turnAbout(s.at(skinAt(l.cara, 0.6, -20)), hinge, -34 * lift),
    limbs: legs.map((x) => x.joints.map(world)),
  };
}

/** A crab's, lobster's or crayfish's molt at a moment of it, the way its form gets out. */
export const moltOf = (b: CrustaceanBuild, m: number): Molt => {
  const s = sightOf(b.view, b.facing);
  return b.form === "crab" ? moltCrab(b, s, m) : moltLong(b, s, m);
};

/** The colors of a shell just shed into, before it hardens. */
function softened(c: CrustaceanColors, k: number): CrustaceanColors {
  const soft = (x: string): string => mix(x, "#efe3d3", 0.5 * k);
  return {
    ...c,
    carapace: soft(c.carapace),
    claws: soft(c.claws),
    legs: soft(c.legs),
    tail: soft(c.tail),
    antennae: soft(c.antennae),
    ...(c.fingers === undefined ? {} : { fingers: soft(c.fingers) }),
    ...(c.tips === undefined ? {} : { tips: soft(c.tips) }),
    accent: soft(c.accent),
  };
}

function moltCrab(b: CrustaceanBuild, s: Sight, m: number): Molt {
  const at = molting(b, m);
  const still: CrustaceanBuild = { ...b, feeling: CALM };
  const old = solveCrab(still, s);
  const now: CrustaceanBuild = {
    ...b,
    colors: softened(b.colors, 1 - at.hard),
    q: { ...b.q, length: b.q.length * at.grown },
  };
  const g = solveCrab(now, s);
  const shift: V3 = [-at.back, 0, 0];
  const pen = penOf(now, s);
  const legs = g.legs.map((l, i): Leg => {
    const was = old.legs[i]!;
    const drawn = sheathed(was.joints, add3(was.joints[0]!, shift)).map((p) =>
      sub3(p, shift),
    );
    return {
      ...l,
      joints: l.joints.map((p, j) => lerp3(drawn[j]!, p, at.stands)),
    };
  });
  const claws = g.claws.map((c, i): Claw => {
    const was = old.claws[i]!;
    const tip = add3(was.joints[2], scale3(was.A, was.len));
    const line = [...was.joints, tip];
    const [hip, elbow, wrist, end] = sheathed(line, add3(line[0]!, shift)).map(
      (p) => sub3(p, shift),
    ) as [V3, V3, V3, V3];
    const A = norm3(lerp3(norm3(sub3(end, wrist)), c.A, at.stands));
    const V = norm3(sub3(c.V, scale3(A, dot3(c.V, A))), c.V);
    const drawnIn = smoothstep(at.back / (0.5 * CRAB)) * (1 - at.stands);
    return {
      ...c,
      joints: [
        lerp3(hip, c.joints[0], at.stands),
        lerp3(elbow, c.joints[1], at.stands),
        lerp3(wrist, c.joints[2], at.stands),
      ],
      A,
      V,
      N: cross3(A, V),
      open: c.open * at.stands,
      len: c.len * lerp(1, 0.6, drawnIn),
    };
  });
  const [x0, y0] = s.at([0, 0, 0]);
  const [x1, y1] = s.at(shift);
  const by: Vec = [x1 - x0, y1 - y0];
  const moved = (key: string, els: Element[]): Element =>
    group({ key, at: by }, els);
  const shellPen = penOf(still, s);
  const c = old.crab!;
  // The old carapace turns up about its front edge, so from above it is
  // seen shorter and shorter from its back.
  const tilt = (at.lift * 58 * Math.PI) / 180;
  const hinge = c.front * 0.7;
  const lid: Sight = {
    ...s,
    at: ([x, y, z]) =>
      s.at([
        hinge + (x - hinge) * libm.cos(tilt) + (z - c.z) * libm.sin(tilt) * 0.4,
        y,
        z,
      ]),
  };
  const hollow = path(
    P.polyline(
      ccw(c.rim.map(([x, y]) => s.at([x * 0.97, y * 0.97, c.z]))),
      true,
    ),
    {
      key: "hollow",
      fill: shellPen.tone(b.colors.underside, -0.5),
      stroke: null,
    },
  );
  // The crab lies between the layers of its old shell, so each layer is
  // a group of its own and all of them are the one part, "oldShell".
  const shed = (key: string, els: Element[]): Element =>
    group({ key }, [group({ key: "oldShell" }, unnamed(els))]);
  const els = [
    shed("oldFloor", [hollow]),
    moved("limbs", [
      ...legs.map((l) => drawLeg(pen, l)),
      ...claws.map((x) => drawClaw(pen, x)),
    ]),
    shed("oldLimbs", [
      ...old.legs.map((l) => drawLeg(shellPen, l)),
      ...old.claws.map((x) => drawClaw(shellPen, x)),
    ]),
    moved("animal", [
      ...g.whiskers.map((w) => drawWhisker(pen, w)),
      drawShell(pen, g.crab!),
      ...g.eyes.map((e) => drawEye(pen, e)),
    ]),
    shed("oldLid", [drawShell({ ...shellPen, s: lid }, c)]),
  ];
  return {
    els,
    g: { ...g, legs, claws },
    place: ([x, y]) => [x + by[0], y + by[1]],
    oldShell: lid.at([hinge * 0.6, 0, c.z + c.H]),
    limbs: legs.map((x) => x.joints.map((p) => add3(p, shift))),
  };
}

// ----- Drawing a long body --------------------------------------------------------------------

/** A plate's whole outline: the hull of the rings along it. */
const shellOf = (s: Sight, p: Placed, us: readonly number[]): P.Path =>
  P.polyline(
    ccw(
      hull(
        us.flatMap((u) =>
          Array.from({ length: 56 }, (_, i) =>
            s.at(skinAt(p, u, (360 * i) / 56)),
          ),
        ),
      ),
    ),
    true,
  );

/**
 * A segment's outline with the soft skin of its joint: its own hoop
 * hulled with the rear of the plate before it, so no gap opens along
 * the back as the abdomen curls.
 */
function jointed(s: Sight, p: Placed, before: Placed): P.Path {
  const pts: Vec[] = [];
  for (const [q, u, grow] of [
    [before, 1, 0.94],
    [p, 0, 1],
  ] as const) {
    for (let i = 0; i < 56; i++) {
      pts.push(s.at(skinAt(q, u, (360 * i) / 56, grow)));
    }
  }
  return P.polyline(ccw(hull(pts)), true);
}

/** One segment of the abdomen: its hoop, the flap hanging from its near side, and its edge over the next. */
function drawSegment(
  pen: Pen,
  p: Placed,
  before: Placed,
  flex: number,
  i: number,
): Element {
  const { b, s, tone } = pen;
  const base = tone(b.colors.carapace, 0.1);
  const shrimp = b.form === "shrimp";
  const flaps: P.Path[] = [];
  if (i < 6) {
    for (const side of [1, -1] as const) {
      const [, ry] = radiiAt(p, 0.5);
      const long =
        (shrimp ? 0.85 : 0.6) * ry * (i === 5 ? 0.7 : 1) * (1 - 0.6 * flex);
      const root = (u: number, th: number): V3 => skinAt(p, u, side * th);
      const tip = add3(
        add3(root(0.62, 118), scale3(p.up, -long)),
        scale3(p.dir, 0.05 * p.plate.len),
      );
      const a = root(0.0, 84);
      const z1 = root(1.02, 84);
      const pts = shrimp
        ? [
            a,
            lerp3(a, tip, 0.62),
            add3(lerp3(a, tip, 0.98), scale3(p.dir, -0.1 * p.plate.len)),
            tip,
            lerp3(z1, tip, 0.8),
            lerp3(z1, tip, 0.4),
            z1,
          ]
        : [a, lerp3(a, tip, 0.55), tip, lerp3(z1, tip, 0.55), z1];
      flaps.push(
        P.polyline(
          ccw(
            dense(
              pts.map((v, j): Mark => {
                const [x, y] = s.at(v);
                return !shrimp && j === 2 ? [x, y, 1] : [x, y];
              }),
              true,
              4,
            ),
          ),
          true,
        ),
      );
    }
  }
  const near = s.v[1] < -0.2;
  const under = near || flaps.length === 0 ? [] : flaps;
  const els = solid(
    "shell",
    [
      jointed(s, p, before),
      shellOf(s, p, [0, 0.2, 0.35, 0.5, 0.65, 0.8, 1]),
      ...(near ? flaps.slice(1) : under),
    ],
    base,
    b.outline,
  );
  if (b.markings === "bands") {
    els.push(
      polygon(band(s, p, i === 5 ? 0.55 : 0.5, 0.98), {
        key: "band",
        fill: tone(b.colors.accent, 0.1),
        stroke: null,
      }),
    );
  }
  if (b.markings === "stripe") {
    const w0 = lerp(46, 20, i / 6);
    const w1 = lerp(46, 20, (i + 1) / 6);
    const edge = (q: Placed, u: number, w: number): Vec[] =>
      arc(s, q, () => u, -w, w, q === p ? 1 : 0.94);
    const middle = [0.15, 0.35, 0.5, 0.65, 0.85];
    const along = (sd: Side): Vec[] =>
      middle.flatMap((u) => {
        const run = edge(p, u, lerp(w0, w1, u));
        return run.length === 0
          ? []
          : [sd < 0 ? run[0]! : run[run.length - 1]!];
      });
    const pts = [
      ...edge(i === 0 ? p : before, i === 0 ? 0 : 1, w0),
      ...along(1),
      ...edge(p, 1, w1).toReversed(),
      ...along(-1).toReversed(),
    ];
    if (pts.length > 4) {
      els.push(
        polygon(pts, {
          key: "stripe",
          fill: tone(b.colors.accent, 0),
          stroke: null,
        }),
      );
    }
  }
  const rear = arc(s, p, () => 1, -180, 180);
  if (b.markings !== "stripe") {
    els.splice(b.outline === undefined ? 1 : 2, 0, backLight(pen, p, before));
  }
  if (rear.length > 2) {
    els.push(
      path(P.smooth(rear), {
        key: "joint",
        color: pen.edge(base),
        width: 0.0065 * LONG * b.q.length,
        cap: "round",
      }),
    );
  }
  return group({ key: p.plate.part }, els);
}

/** How far a long body's head bulges past its first ring, in carapace lengths. */
const NOSE = 0.06;

/** The light along a plate's back. */
function backLight(pen: Pen, p: Placed, before?: Placed): Element {
  const { s } = pen;
  const us = [0, 0.15, 0.3, 0.5, 0.7, 0.85, 1];
  const run = (sd: Side): Vec[] => {
    const at = (q: Placed, u: number, grow: number): Vec => {
      const [lo, hi] = facingOf(s, q, u);
      return s.at(skinAt(q, u, clamp(sd * 52, lo, hi), grow));
    };
    return [
      ...(before === undefined ? [] : [at(before, 1, 0.94)]),
      ...us.map((u) => at(p, u, 1)),
    ];
  };
  // Over the rounded end of a head too.
  const nose: Vec[] = [];
  if (before === undefined) {
    const [lo, hi] = facingOf(s, p, 0);
    const mid = onPlate(p, 0.005);
    const over = (theta: number, degrees: number): Vec => {
      const a = (degrees * Math.PI) / 180;
      const skin = sub3(skinAt(p, 0, clamp(theta, lo, hi)), onPlate(p, 0));
      return s.at(
        add3(
          mid,
          add3(
            scale3(skin, 0.985 * libm.cos(a)),
            scale3(p.dir, -NOSE * p.plate.len * libm.sin(a)),
          ),
        ),
      );
    };
    nose.push(
      ...[15, 30, 45].map((a) => over(52, a)),
      ...[52, 35, 17, 0, -17, -35, -52].map((t) => over(t, 55)),
      ...[45, 30, 15].map((a) => over(-52, a)),
    );
  }
  return path(P.polyline([...run(-1), ...run(1).toReversed(), ...nose], true), {
    key: "light",
    fill: pen.tone(pen.b.colors.carapace, 0.7),
    stroke: null,
  });
}

/** The carapace of a long body: one shell over the head and thorax, with its groove. */
function drawCara(pen: Pen, l: Long): Element {
  const { b, s, tone } = pen;
  const p = l.cara;
  const base = tone(b.colors.carapace, 0.1);
  // Rounded off in front, where the head's end shows between the eyes.
  const [rx, ry] = radiiAt(p, 0);
  const nose = ellipsoid(
    s.cam,
    s.turned(onPlate(p, 0.005)),
    axesOf(s, scale3(p.dir, NOSE * p.plate.len), scale3(p.up, 0.985 * ry), [
      0,
      0.985 * rx,
      0,
    ]),
    24,
  );
  const els = solid(
    "shell",
    [
      shellOf(s, p, [0, 0.05, 0.12, 0.22, 0.35, 0.5, 0.65, 0.8, 0.92, 1]),
      P.smooth(ccw(nose), true),
    ],
    base,
    b.outline,
  );
  els.push(backLight(pen, p));
  if (b.markings === "bands") {
    for (const [i, u] of [0.5, 0.86].entries()) {
      els.push(
        polygon(band(s, p, u, u + 0.12), {
          key: `band${i + 1}`,
          fill: tone(b.colors.accent, 0.1),
          stroke: null,
        }),
      );
    }
  }
  const shrimp = b.form === "shrimp";
  // The groove across the neck, swept forward as it comes down each side.
  const lines: P.Path[] = [];
  if (!shrimp) {
    const neck = arc(
      s,
      p,
      (t) => 0.56 - 0.2 * libm.pow(Math.abs(t) / 90, 1.6),
      -100,
      100,
      1,
      9,
    );
    if (neck.length > 2) {
      lines.push(P.smooth(neck));
    }
  }
  const rear = arc(s, p, () => 0.985, -180, 180);
  if (rear.length > 2) {
    lines.push(P.smooth(rear));
  }
  els.push(
    path(lines.flat(), {
      key: "grooves",
      color: pen.edge(base),
      width: 0.0065 * l.T,
      cap: "round",
    }),
  );
  return group({ key: "carapace" }, els);
}

/** The rostrum: the beak of the carapace over the eyes, toothed along its top in a shrimp and its sides in a lobster. */
function drawRostrum(pen: Pen, l: Long): Element {
  const { b, s, tone } = pen;
  const p = l.cara;
  const shrimp = b.form === "shrimp";
  const base = tone(b.colors.carapace, 0.7);
  const [rx, ry] = radiiAt(p, 0.06);
  const R = l.rostrum;
  const [w, h] = shrimp ? [0.14 * rx, 0.34 * ry] : [0.5 * rx, 0.24 * ry];
  const across: V3 = [0, 1, 0];
  const cw = Math.hypot(dot3(across, s.v));
  // Half as wide as the view shows: its breadth from above, its height from the side.
  const seen = Math.hypot(w * Math.sqrt(1 - cw * cw), h * cw);
  const up = norm3(sub3(p.up, scale3(s.v, dot3(p.up, s.v))), across);
  const perp = cw > 0.5 ? up : across;
  const mid = (u: number): V3 =>
    add3(
      onPlate(p, 0.12 - u * (0.12 + R / p.plate.len), ry * 0.9),
      scale3(
        p.up,
        shrimp
          ? -0.42 * ry * smoothstep(u * 1.2) +
              0.5 * ry * libm.pow(Math.max(0, u - 0.45), 1.3)
          : -0.5 * ry * u + 0.16 * ry * u * u,
      ),
    );
  const half = (u: number): number =>
    seen * libm.pow(1 - u, shrimp ? 0.8 : 1.05);
  const top: Mark[] = [];
  const low: Mark[] = [];
  const n = shrimp ? 7 : 4;
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const [x, y] = s.at(add3(mid(u), scale3(perp, half(u))));
    top.push([x, y, 1]);
    if (i < n && (shrimp ? cw > 0.5 : i > 0)) {
      const v = u + 0.62 / n;
      const t = s.at(
        add3(mid(v), scale3(perp, half(v) + (shrimp ? 0.16 : 0.1) * ry)),
      );
      top.push([t[0], t[1], 1]);
    }
    const [lx, ly] = s.at(add3(mid(u), scale3(perp, -half(u))));
    low.push([lx, ly, 1]);
    const under = shrimp ? cw > 0.5 && i > 3 : i > 0 && cw <= 0.5;
    if (i < n && under) {
      const v = u + 0.62 / n;
      const t = s.at(add3(mid(v), scale3(perp, -half(v) - 0.09 * ry)));
      low.push([t[0], t[1], 1]);
    }
  }
  return group({ key: "rostrum" }, [
    polygon(
      [...top, ...low.toReversed()].map(([x, y]): Vec => [x, y]),
      { key: "shell", ...painted(b.outline)(base), join: "round" },
    ),
  ]);
}

const BLADES: Readonly<
  Record<"telson" | "endopod" | "exopod", readonly Vec[]>
> = {
  telson: [
    [0, 0.32],
    [0.35, 0.34],
    [0.75, 0.31],
    [0.96, 0.2],
    [1.02, 0],
    [0.96, -0.2],
    [0.75, -0.31],
    [0.35, -0.34],
    [0, -0.32],
  ],
  endopod: [
    [0, 0.13],
    [0.3, 0.26],
    [0.68, 0.31],
    [0.93, 0.21],
    [1.02, 0],
    [0.95, -0.17],
    [0.7, -0.26],
    [0.3, -0.2],
    [0, -0.11],
  ],
  exopod: [
    [0, 0.14],
    [0.3, 0.27],
    [0.66, 0.35],
    [0.92, 0.26],
    [1.03, 0.04],
    [0.96, -0.18],
    [0.7, -0.3],
    [0.3, -0.22],
    [0, -0.12],
  ],
};

/** The tail fan: the telson with two pairs of uropods spread beside it. */
function drawFan(pen: Pen, l: Long): Element {
  const { b, s, tone } = pen;
  const shrimp = b.form === "shrimp";
  const p = l.fan;
  const spread = lerp(
    shrimp ? 0.42 : 1,
    1.05,
    Math.max(l.flex, shrimp ? 0.5 * b.feeling.sense : 0),
  );
  const k = p.plate.len * b.q.tail;
  const color = b.colors.tail;
  const blade = (
    key: string,
    shape: readonly Vec[],
    root: V3,
    yaw: number,
    len: number,
    drop: number,
    shade: number,
    narrow = 1,
  ): Element => {
    const a = (yaw * Math.PI) / 180;
    const X = norm3(
      add3(
        add3(scale3(p.dir, libm.cos(a)), [0, libm.sin(a), 0]),
        scale3(p.up, -drop),
      ),
    );
    const Y = norm3(add3(scale3(p.dir, -libm.sin(a)), [0, libm.cos(a), 0]));
    const flat = inPlane(
      s,
      root,
      X,
      Y,
      len,
      shape.map(([x, y]) => [x, y * narrow]),
    );
    const body = ellipsoid(
      s.cam,
      s.turned(add3(root, scale3(X, 0.5 * len))),
      axesOf(
        s,
        scale3(X, 0.5 * len),
        scale3(Y, 0.16 * narrow * len),
        scale3(p.up, 0.05 * len),
      ),
      20,
    );
    const fill = tone(color, shade);
    const vein = P.polyline([
      s.at(add3(root, scale3(X, 0.1 * len))),
      s.at(add3(root, scale3(X, 0.8 * len))),
    ]);
    return group({ key }, [
      ...solid(
        "shell",
        [P.smooth(ccw(flat), true), P.smooth(ccw(body), true)],
        fill,
        b.outline,
      ),
      ...(b.markings === "bands"
        ? [
            polygon(
              inPlane(
                s,
                root,
                X,
                Y,
                len,
                clipWhere<Vec>(
                  dense(
                    shape.map(([x, y]) => [x, y * narrow]),
                    true,
                    3,
                  ),
                  (q) => q[0] - 0.62,
                  (q, r, t) => [lerp(q[0], r[0], t), lerp(q[1], r[1], t)],
                ),
              ),
              { key: "band", fill: tone(b.colors.accent, shade), stroke: null },
            ),
          ]
        : []),
      path(vein, {
        key: "rib",
        color: pen.edge(fill),
        width: 0.005 * l.T,
        cap: "round",
      }),
    ]);
  };
  const els: Element[] = [];
  const end = l.abd[5]!;
  const [rx] = radiiAt(end, 1);
  for (const side of [1, -1] as const) {
    const root = onPlate(end, 0.96, 0, side * 0.55 * rx);
    const u = shrimp ? 1.35 : 1.5;
    els.push(
      group({ key: `uropod${side === 1 ? "Far" : ""}` }, [
        blade(
          "exopod",
          BLADES.exopod,
          root,
          side * 52 * spread,
          k * u,
          0.1,
          pen.shade(side) * 0.6 - 0.2,
          shrimp ? 0.72 : 1,
        ),
        blade(
          "endopod",
          BLADES.endopod,
          root,
          side * 24 * spread,
          k * u * 0.97,
          0.04,
          pen.shade(side) * 0.6,
          shrimp ? 0.72 : 1,
        ),
      ]),
    );
  }
  els.push(
    blade(
      "telson",
      BLADES.telson,
      onPlate(end, 0.94, 0.2 * radiiAt(end, 1)[1]),
      0,
      k,
      -0.02,
      0.35,
      shrimp ? 0.6 : 1,
    ),
  );
  return group({ key: "tail" }, els);
}

/**
 * The pleopods, the swimming legs under the abdomen, a pair to each of
 * its first five segments. Swimming, each pair beats back spread and
 * comes forward folded, the last pair first and each pair ahead a step
 * behind it, so the beat runs forward along the body.
 */
function drawPleopods(pen: Pen, l: Long, side: Side): Element {
  const { b, s, tone } = pen;
  const shrimp = b.form === "shrimp";
  const color = tone(
    shrimp ? b.colors.legs : mix(b.colors.underside, b.colors.legs, 0.5),
    pen.shade(side) - 0.12,
  );
  const els: Element[] = [];
  for (let i = 0; i < 5; i++) {
    const p = l.abd[i]!;
    const [rx, ry] = radiiAt(p, 0.5);
    const root = onPlate(p, 0.45, -0.8 * ry, side * 0.5 * rx);
    const ph = cycle(b.swim).phase;
    const beat = ph === 0 ? 0 : stroke(clamp((ph - 0.1 * (4 - i)) / 0.6));
    // Degrees behind straight down: trailing at rest, ahead at the start
    // of the beat.
    const rest = lerp(shrimp ? 12 : 38, 50, l.flex);
    const a = ((rest - beat * 46) * Math.PI) / 180;
    const len =
      l.T * (shrimp ? 0.12 : 0.062) * (i === 4 ? 0.86 : 1) * b.q.abdomen;
    const down = scale3(p.up, -1);
    const X = norm3(
      add3(add3(scale3(down, libm.cos(a)), scale3(p.dir, libm.sin(a))), [
        0,
        side * 0.28,
        0,
      ]),
    );
    const Y = norm3(sub3(p.dir, scale3(X, dot3(p.dir, X))));
    const leaf: Vec[] = [
      [0, 0.07],
      [0.3, 0.1],
      [0.62, 0.15],
      [0.88, 0.1],
      [1, 0],
      [0.88, -0.08],
      [0.62, -0.1],
      [0.3, -0.09],
      [0, -0.07],
    ];
    els.push(
      group({ key: `pleopod${i + 1}` }, [
        path(P.smooth(inPlane(s, root, X, Y, len, leaf), true), {
          key: "shell",
          ...painted(b.outline)(color),
        }),
        path(
          P.polyline([
            s.at(add3(root, scale3(X, 0.36 * len))),
            s.at(add3(root, scale3(X, 0.92 * len))),
          ]),
          {
            key: "fringe",
            color:
              b.markings === "bands"
                ? tone(b.colors.accent, 0)
                : pen.edge(color),
            width: 0.005 * l.T,
            cap: "round",
          },
        ),
      ]),
    );
  }
  return group({ key: `pleopods${side === 1 ? "Far" : ""}` }, els);
}

/** One beat of a pleopod: forward, then hard back, 0 at either end. */
function stroke(u: number): number {
  return u < 0.45
    ? smoothstep(u / 0.45)
    : lerp(1, 0, smoothstep((u - 0.45) / 0.4)) -
        0.35 * libm.sin(Math.PI * clamp((u - 0.6) / 0.4));
}

/** A shrimp's antennal scales: a broad flat blade under each eye, the length of its rostrum. */
function drawScale(pen: Pen, l: Long, side: Side): Element {
  const { b, s } = pen;
  const p = l.cara;
  const [rx, ry] = radiiAt(p, 0.02);
  const len = 0.14 * l.T;
  const root = onPlate(p, 0.06, -0.42 * ry, side * 0.5 * rx);
  const X = norm3([1, side * 0.12, -0.04]);
  // Turned flat to the viewer, as the claws are.
  const Y = norm3(cross3(s.v, X));
  return group({ key: `antennalScale${side === 1 ? "Far" : ""}` }, [
    path(
      P.smooth(
        inPlane(s, root, X, Y, len, [
          [0, 0.1],
          [0.4, 0.14],
          [0.8, 0.12],
          [1, 0.02],
          [0.9, -0.08],
          [0.5, -0.13],
          [0, -0.1],
        ]),
        true,
      ),
      {
        key: "shell",
        ...painted(b.outline)(
          pen.tone(b.colors.carapace, pen.shade(side) - 0.35),
        ),
      },
    ),
  ]);
}

/** The last mouthparts, a short pair of legs folded forward under the head. */
function drawMouth(pen: Pen, l: Long, side: Side): Element {
  const { b, s, tone } = pen;
  const p = l.cara;
  const [rx, ry] = radiiAt(p, 0.1);
  const T = l.T;
  const shrimp = b.form === "shrimp";
  const a = onPlate(
    p,
    shrimp ? 0.24 : 0,
    (shrimp ? -0.9 : -0.62) * ry,
    side * 0.35 * rx,
  );
  const m = onPlate(
    p,
    shrimp ? 0.04 : -0.06,
    -(shrimp ? 1.1 : 0.66) * ry,
    side * 0.4 * rx,
  );
  const e = add3(m, [(shrimp ? 0.035 : 0.06) * T, 0, -0.012 * T]);
  const r = T * (shrimp ? 0.007 : 0.011);
  return group({ key: `maxilliped${side === 1 ? "Far" : ""}` }, [
    path(
      [
        round([...ring(s.at(a), r), ...ring(s.at(m), r)]),
        round([...ring(s.at(m), r), ...ring(s.at(e), r * 0.5)]),
      ].flat(),
      {
        key: "shell",
        fill: tone(b.colors.legs, pen.shade(side) - 0.15),
        stroke: null,
      },
    ),
  ]);
}

function drawLong(pen: Pen, g: Solved): Element[] {
  const { b } = pen;
  const l = g.long!;
  const on = <T extends { readonly side: Side }>(
    of: readonly T[],
    side: Side,
    draw: (pen: Pen, x: T) => Element,
  ): Element[] => of.filter((x) => x.side === side).map((x) => draw(pen, x));
  const abdomen = group(
    { key: "abdomen" },
    l.abd
      .map((p, i) =>
        drawSegment(pen, p, i === 0 ? l.cara : l.abd[i - 1]!, l.flex, i),
      )
      .toReversed(),
  );
  const body = [drawFan(pen, l), abdomen];
  const long = (w: Whisker): boolean =>
    w.key.startsWith("antenna") && !w.key.startsWith("antennule");
  const short = g.whiskers.filter((w) => !long(w));
  const lashes = g.whiskers.filter(long);
  if (b.view === "above") {
    return [
      ...lashes.map((w) => drawWhisker(pen, w)),
      ...g.legs.map((x) => drawLeg(pen, x)),
      ...g.claws.map((x) => drawClaw(pen, x)),
      ...body,
      ...(b.form === "shrimp"
        ? [drawScale(pen, l, 1), drawScale(pen, l, -1)]
        : []),
      ...short.map((w) => drawWhisker(pen, w)),
      drawCara(pen, l),
      ...g.eyes.map((e) => drawEye(pen, e)),
      drawRostrum(pen, l),
    ];
  }
  return [
    ...on(lashes, 1, drawWhisker),
    ...on(g.legs, 1, drawLeg),
    ...on(g.claws, 1, drawClaw),
    drawPleopods(pen, l, 1),
    drawPleopods(pen, l, -1),
    ...on(g.legs, -1, drawLeg),
    ...body,
    drawMouth(pen, l, 1),
    ...(b.form === "shrimp" ? [drawScale(pen, l, 1)] : []),
    // The far eye is behind the rostrum, all but a sliver of it.
    ...on(short, 1, drawWhisker),
    ...on(short, -1, drawWhisker),
    drawRostrum(pen, l),
    ...(b.form === "shrimp" ? [drawScale(pen, l, -1)] : []),
    drawCara(pen, l),
    drawMouth(pen, l, -1),
    ...on(lashes, -1, drawWhisker),
    ...on(g.eyes, -1, drawEye),
    ...on(g.claws, -1, drawClaw),
  ];
}

export function drawCrustacean(
  b: CrustaceanBuild,
  rootKey = "crustacean",
): Element[] {
  const g = solve(b);
  const pen = penOf(b, g.s);
  const out =
    b.molt !== undefined
      ? moltOf(b, b.molt).els
      : b.form === "crab"
        ? drawCrab(pen, g)
        : drawLong(pen, g);
  const flip = b.facing === "left" ? -1 : 1;
  const q = b.turn?.squash ?? 1;
  return [
    group(
      {
        key: rootKey,
        trueColor: true,
        scaleWidth: true,
        ...(flip === 1 && q === 1 ? {} : { scale: [flip * q, 1] as Vec }),
        ...(b.turn === undefined ? {} : { at: [turnedX(b.turn, 0), 0] as Vec }),
      },
      b.outline === undefined ? out : [silhouette(out, b.outline), ...out],
    ),
  ];
}

function turnedX(
  turn: NonNullable<CrustaceanBuild["turn"]>,
  x: number,
): number {
  return turn.squash * (x + turn.shift) + (1 - turn.squash) * turn.about;
}

// ----- Anchors and the box ---------------------------------------------------------------------

export function crustaceanAnchors(b: CrustaceanBuild): Record<string, Vec> {
  const molt = b.molt === undefined ? undefined : moltOf(b, b.molt);
  const g = molt?.g ?? solve(b);
  const { s } = g;
  const near = <T extends { readonly side: Side }>(of: readonly T[]): T =>
    of.find((x) => x.side === -1)!;
  const eye = near(g.eyes);
  const leg = near(g.legs);
  const claw =
    g.claws.find((x) => x.name === "crusher" || x.name === "giant") ??
    g.claws.find((x) => x.side === -1);
  const at: Record<string, V3> = {
    eye: eye.ball,
    mouth: g.mouth,
    foot: leg.joints[leg.joints.length - 1]!,
  };
  if (claw !== undefined) {
    // Just inside the fixed finger's tip, which no opening moves.
    const { c, hinge } = cutOf(claw.name);
    const [x, y] = lerp2(c.outer[c.outer.length - 1]!, hinge, 0.05);
    at.claw = add3(
      claw.joints[2],
      add3(scale3(claw.A, x * claw.len), scale3(claw.V, y * claw.len)),
    );
  }
  if (g.crab !== undefined) {
    const c = g.crab;
    at.carapace =
      b.view === "below" ? [c.front * 0.8, 0, c.z] : [0.05 * c.L, 0, c.z + c.H];
    at.back = [c.back, 0, c.z];
    if (b.view === "below") {
      at.abdomen = [-0.15 * c.L, 0, c.z - c.D];
    }
  } else {
    const l = g.long!;
    const turn = b.view === "above" ? 0 : -40;
    at.carapace = skinAt(l.cara, 0.6, turn);
    at.rostrum = onPlate(
      l.cara,
      -l.rostrum / l.cara.plate.len,
      0.45 * radiiAt(l.cara, 0.06)[1],
    );
    at.abdomen = skinAt(l.abd[2]!, 0.5, turn);
    at.tail = onPlate(l.fan, 0.95);
  }
  // A part the view hides has no anchor (absentOf says where it shows).
  if (!mouthpartsShow(b, s)) {
    delete at.mouth;
  }
  const flip = b.facing === "left" ? -1 : 1;
  const q = b.turn?.squash ?? 1;
  const seen: Record<string, Vec> = Object.fromEntries(
    Object.entries(at).map(([k, p]) => [
      k,
      molt === undefined ? s.at(p) : molt.place(s.at(p)),
    ]),
  );
  if (molt !== undefined) {
    seen.oldShell = molt.oldShell;
  }
  return Object.fromEntries(
    Object.entries(seen).map(([k, [x, y]]) => {
      const fx = flip * x * q;
      return [
        k,
        [b.turn === undefined ? fx : fx + turnedX(b.turn, 0), y] as Vec,
      ];
    }),
  );
}

/** Every point a drawing reaches. */
function reach(els: readonly Element[], out: Vec[]): void {
  for (const e of els) {
    if (e.kind === "group") {
      // What a group moves is where it moves it: a molting animal's.
      const m = placeMatrix(e.at, e.pivot, e.rotate, e.scale);
      const inner: Vec[] = [];
      reach(e.children, inner);
      for (let i = 0; i + 1 < inner.length; i += 2) {
        const [[x0, y0], [x1, y1]] = [inner[i]!, inner[i + 1]!];
        const b = transformBox(m, { x0, y0, x1, y1 });
        out.push([b.x0, b.y0], [b.x1, b.y1]);
      }
    } else if (e.kind === "path" && typeof e.d !== "string") {
      const box = P.pathBounds(e.d);
      const w = (e.width ?? 0) / 2;
      out.push([box.x0 - w, box.y0 - w], [box.x1 + w, box.y1 + w]);
    }
  }
}

/** The moods a build can take: a small shrimp threatens no one, and only a swimmer swims. */
function moodsOf(
  b: Pick<CrustaceanBuild, "claws" | "form" | "paddles">,
): string[] {
  return CRUSTACEAN_MOODS.filter(
    (m) =>
      (m !== "threatened" || b.claws !== "small") &&
      (m !== "swimming" || swims(b)),
  );
}

const swims = (b: Pick<CrustaceanBuild, "form" | "paddles">): boolean =>
  b.form === "shrimp" || (b.form === "crab" && b.paddles);

/** The counts a build can take, each sampled through one whole count. */
function samples(b: CrustaceanBuild): Partial<CrustaceanBuild>[] {
  const through = (
    count: "stride" | "sidle" | "swim" | "flip" | "pinch" | "wave",
    at: readonly number[],
  ): Partial<CrustaceanBuild>[] => at.map((t) => ({ [count]: t }));
  return [
    {},
    ...through("stride", [0.25, 0.5, 0.75]),
    ...(b.form === "crab" ? through("sidle", [0.25, 0.5, 0.75]) : []),
    ...(b.claws === "small" ? [] : through("pinch", [0.55])),
    ...(swims(b)
      ? through("swim", [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875])
      : []),
    ...(b.form === "crab"
      ? []
      : through("flip", [0.1, 0.2, 0.26, 0.32, 0.38, 0.5, 0.65, 0.75, 0.85])),
    ...(b.claws === "fiddler" && b.sex === "male"
      ? through("wave", [0.1, 0.2, 0.3, 0.4, 0.45, 0.5, 0.55, 0.65, 0.75, 0.85])
      : []),
  ];
}

const BOUNDS = new Map<string, readonly [number, number, number, number]>();

/**
 * The layout box: every mood the build can take, through every count it
 * can make, so it holds the animal whatever it does and never moves.
 */
export function crustaceanBounds(
  b: CrustaceanBuild,
): readonly [number, number, number, number] {
  const { turn: _turn, ...rest } = b;
  const base: CrustaceanBuild = {
    ...rest,
    feeling: CALM,
    stride: 0,
    sidle: 0,
    swim: 0,
    flip: 0,
    pinch: 0,
    wave: 0,
    ...(b.molt === undefined ? {} : { molt: 0 }),
  };
  const key = JSON.stringify(base);
  let box = BOUNDS.get(key);
  if (box === undefined) {
    const pts: Vec[] = [];
    if (b.molt !== undefined) {
      for (let i = 0; i <= 24; i++) {
        reach(
          drawCrustacean({
            ...base,
            facing: b.facing === "left" ? "right" : b.facing,
            molt: i / 24,
          }).flatMap((e) => (e.kind === "group" ? e.children : [])),
          pts,
        );
      }
    }
    for (const mood of b.molt === undefined ? moodsOf(b) : []) {
      for (const m of samples(b)) {
        const g = { ...base, feeling: CRUSTACEAN_MOOD_TABLE[mood]!, ...m };
        for (const e of drawCrustacean(g)) {
          if (e.kind === "group") {
            reach(e.children, pts);
          }
        }
      }
    }
    const pad = 0.03;
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, y] of pts) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
    box = [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
    if (BOUNDS.size > 64) {
      BOUNDS.clear();
    }
    BOUNDS.set(key, box);
  }
  return b.facing === "left" ? mirrored(box) : box;
}

// ----- Props ----------------------------------------------------------------

const scaled = z.number().positive().max(3).default(1);
const proportions = z
  .object({
    length: scaled,
    width: scaled,
    depth: scaled,
    carapace: scaled,
    rostrum: scaled,
    abdomen: scaled,
    tail: scaled,
    claws: scaled,
    minor: scaled,
    legs: scaled,
    thick: scaled,
    eye: scaled,
    stalks: z.number().positive().max(6).default(1),
    gap: scaled,
    antennae: scaled,
  })
  .prefault({});

const props = z.object({
  /** A species by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  form: z.enum(CRUSTACEAN_FORMS).default("crab"),
  shell: z.enum(CRUSTACEAN_SHELLS).optional(),
  claws: z.enum(CRUSTACEAN_CLAWS).optional(),
  major: z.enum(["right", "left"]).optional(),
  sex: z.enum(["male", "female"]).default("male"),
  paddles: z.boolean().default(false),
  markings: z.enum(CRUSTACEAN_MARKINGS).default("none"),
  proportions,
  color: z.string().default("#b5532f"),
  underside: z.string().optional(),
  clawColor: z.string().optional(),
  fingers: z.string().optional(),
  tips: z.string().optional(),
  legs: z.string().optional(),
  tail: z.string().optional(),
  antennae: z.string().optional(),
  accent: z.string().optional(),
  eye: z.string().optional(),
  outline: z.string().optional(),
  mood: z.string().default("calm"),
  rise: z.number().optional(),
  lift: z.number().optional(),
  spread: z.number().optional(),
  open: z.number().optional(),
  eyes: z.number().optional(),
  feed: z.number().optional(),
  sense: z.number().optional(),
  curl: z.number().optional(),
  float: z.number().optional(),
  stride: z.number().default(0),
  sidle: z.number().default(0),
  swim: z.number().default(0),
  flip: z.number().default(0),
  pinch: z.number().default(0),
  wave: z.number().default(0),
  molt: z.number().optional(),
  view: z.enum(CRUSTACEAN_VIEWS).default("side"),
  facing: z.enum(CRUSTACEAN_FACINGS).optional(),
});

type Props = z.infer<typeof props>;

const clawsFor = (p: Props): Claws =>
  p.claws ??
  (p.form === "crab" ? "stout" : p.form === "lobster" ? "crusher" : "small");

const facingFor = (p: Props): Facing =>
  p.facing ?? (p.form === "crab" ? "front" : "right");

function crustaceanFeeling(p: Props): CrustaceanFeeling {
  const m = CRUSTACEAN_MOOD_TABLE[p.mood];
  if (m === undefined || !CRUSTACEAN_MOODS.includes(p.mood)) {
    throw new RenderError(
      `there is no mood "${p.mood}"${suggest(p.mood, CRUSTACEAN_MOODS)}; a Crustacean's moods are ${CRUSTACEAN_MOODS.join(", ")}`,
      "mood",
    );
  }
  const number = (k: keyof CrustaceanFeeling): number => clamp(p[k] ?? m[k]);
  return {
    rise: number("rise"),
    lift: number("lift"),
    spread: number("spread"),
    open: number("open"),
    eyes: number("eyes"),
    feed: number("feed"),
    sense: number("sense"),
    curl: number("curl"),
    float: number("float"),
  };
}

const COUNTS = ["stride", "sidle", "swim", "flip", "pinch", "wave"] as const;

/** What this animal cannot be or do, in the author's words. */
function refuse(p: Props): void {
  const claws = clawsFor(p);
  const facing = facingFor(p);
  const crab = p.form === "crab";
  const a = `a ${p.form}`;
  const no = (message: string, prop: string): never => {
    throw new RenderError(message, prop);
  };
  if (p.shell !== undefined && !crab) {
    no(
      `"shell" is the outline of a crab's carapace, and this is ${a}: leave "shell" out, or give "form": "crab"`,
      "shell",
    );
  }
  if (p.paddles && !crab) {
    no(
      `"paddles" end a swimming crab's swimming legs, and this is ${a}: leave "paddles" out, or give "form": "crab"`,
      "paddles",
    );
  }
  const fits: Readonly<Record<Form, readonly Claws[]>> = {
    crab: ["stout", "slender", "fiddler"],
    lobster: ["crusher", "long"],
    shrimp: ["small"],
  };
  if (!fits[p.form].includes(claws)) {
    no(
      `"${claws}" claws are not ${a}'s: ${a}'s "claws" are ${fits[p.form].map((x) => `"${x}"`).join(" or ")}`,
      "claws",
    );
  }
  const uneven =
    claws === "crusher" || (claws === "fiddler" && p.sex === "male");
  if (p.major !== undefined && !uneven) {
    no(
      claws === "fiddler"
        ? `"major" says which side the great claw is on, and a female fiddler's claws are both small: leave "major" out, or give "sex": "male"`
        : `"major" says which side the larger claw is on, and this animal's claws are alike: leave "major" out`,
      "major",
    );
  }
  if (p.view === "below" && !crab) {
    no(
      `only a crab is drawn from below, where its folded abdomen shows; ${a}'s abdomen shows from "side" and "above"`,
      "view",
    );
  }
  if (facing === "front" && !crab) {
    no(
      `${a} facing the front hides its abdomen behind its carapace: give "facing": "right" or "left"`,
      "facing",
    );
  }
  if (p.sidle !== 0 && !crab) {
    no(
      `"sidle" is a crab's walk sideways, and ${a} walks forward: give "stride" instead`,
      "sidle",
    );
  }
  if (p.flip !== 0 && crab) {
    no(
      `"flip" is the tail flip of a lobster or shrimp, and a crab's abdomen is folded under it: a crab flees by "sidle"`,
      "flip",
    );
  }
  if (
    (p.swim !== 0 || (p.float ?? 0) > 0 || p.mood === "swimming") &&
    !swims(p)
  ) {
    const prop =
      p.swim !== 0 ? "swim" : p.mood === "swimming" ? "mood" : "float";
    no(
      crab
        ? `this crab's last legs are for walking, so it does not swim: a swimming crab has "paddles": true`
        : `a lobster or crayfish walks, and flees backward by its tail: give "stride" or "flip"; a shrimp swims`,
      prop,
    );
  }
  if (p.wave !== 0 && !(claws === "fiddler" && p.sex === "male")) {
    no(
      claws === "fiddler"
        ? `"wave" is the male's, with its great claw, and this fiddler is female: give "sex": "male", or leave "wave" out`
        : `"wave" is a male fiddler crab's signal with its great claw: give "claws": "fiddler", or leave "wave" out`,
      "wave",
    );
  }
  if (claws === "small") {
    if (p.mood === "threatened") {
      no(
        `${a} has no claws to threaten with, and flees instead: animate "flip", or give "mood": "alert"`,
        "mood",
      );
    }
    for (const k of ["pinch", "lift", "spread", "open"] as const) {
      if ((p[k] ?? 0) !== 0) {
        no(
          `"${k}" moves a pair of large claws, and ${a} has only small pincers on its walking legs: leave "${k}" out`,
          k,
        );
      }
    }
  }
  if (p.molt !== undefined) {
    if (p.molt < 0 || p.molt > 1) {
      no(
        `"molt" goes from the old shell whole, 0, to the new one hard, 1, not ${p.molt}`,
        "molt",
      );
    }
    if (p.form === "shrimp") {
      no(
        `a shrimp's molt is not drawn: "molt" is a crab's, or a lobster's or crayfish's`,
        "molt",
      );
    }
    if (crab && p.view !== "above") {
      no(
        `a crab backs out of its old shell, which is seen from above: give "view": "above" with it`,
        "molt",
      );
    }
    if (!crab && p.view !== "side") {
      no(
        `${a} folds up out of its old shell, which is seen from the side: give "view": "side" with it`,
        "molt",
      );
    }
    for (const k of COUNTS) {
      if (p[k] !== 0) {
        no(
          `${a} that is molting does nothing else: leave "${k}" out, or animate it after the molt, with "molt" left out`,
          k,
        );
      }
    }
    if (p.mood !== "calm") {
      no(`${a} that is molting takes no "mood": leave it out`, "mood");
    }
  }
  if (p.curl !== undefined && crab) {
    no(
      `"curl" curls a long abdomen, and a crab's is folded under it already: leave "curl" out`,
      "curl",
    );
  }
  if ((p.markings === "bands" || p.markings === "stripe") && crab) {
    no(
      `"${p.markings}" run along a long abdomen: a crab's "markings" are "mottled" or "none"`,
      "markings",
    );
  }
  if (p.markings === "mottled" && !crab) {
    no(
      `"mottled" is a crab's carapace: ${a}'s "markings" are "bands", "stripe" or "none"`,
      "markings",
    );
  }
}

function buildOf(p: Props): CrustaceanBuild {
  refuse(p);
  const body = named(p.color, {});
  const legs = p.legs === undefined ? toned(body, 0.03) : named(p.legs, {});
  const given = (x: string | undefined, other: string): string =>
    x === undefined ? other : named(x, {});
  return {
    form: p.form,
    shell: p.shell ?? "oval",
    claws: clawsFor(p),
    major: p.major ?? "right",
    sex: p.sex,
    paddles: p.paddles,
    markings: p.markings,
    q: p.proportions,
    colors: {
      carapace: body,
      underside: given(p.underside, mix(body, "#f3e6cf", 0.62)),
      claws: given(p.clawColor, toned(body, 0.02)),
      fingers: p.fingers === undefined ? undefined : named(p.fingers, {}),
      tips: p.tips === undefined ? undefined : named(p.tips, {}),
      legs,
      tail: given(p.tail, body),
      antennae: given(p.antennae, toned(body, isDark(body) ? 0.14 : -0.06)),
      accent: given(p.accent, toned(body, isDark(body) ? 0.16 : -0.2)),
      eye: given(p.eye, "#17120f"),
    },
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    feeling: crustaceanFeeling(p),
    stride: p.stride,
    sidle: p.sidle,
    swim: p.swim,
    flip: p.flip,
    pinch: p.pinch,
    wave: p.wave,
    ...(p.molt === undefined ? {} : { molt: p.molt }),
    view: p.view,
    facing: facingFor(p),
  };
}

function buildIn(p: Props, ctx: RenderContext | undefined): CrustaceanBuild {
  const was = ctx?.between;
  if (was === undefined) {
    return buildOf(p);
  }
  const { facing, squash } = turning(
    facingFor(was.from as Props),
    facingFor(p),
    was.t,
  );
  if (squash === 1) {
    return buildOf(p);
  }
  const b = buildOf({ ...p, facing });
  const middle = (box: readonly number[]): number => (box[0]! + box[2]!) / 2;
  const about = middle(crustaceanBounds(buildOf(p)));
  return {
    ...b,
    turn: { squash, about, shift: about - middle(crustaceanBounds(b)) },
  };
}

/** The build a set of props makes, as the component reads them. */
export const crustaceanBuild = (
  given: z.input<typeof props>,
): CrustaceanBuild => buildOf(props.parse(given));

export const Crustacean = component({
  describe:
    "A crab, lobster, crayfish or shrimp. Built from its parts, from the side or straight above (\"view\": \"above\"), a crab also from below, its abdomen folded under it, narrow in a male and broad in a female, its third maxillipeds closed over the mouth: asset names a species, as scene_library {\"assets\": \"…\"} finds them; props beside it change its build. form: crab (a carapace wider than long, facing the front unless told), lobster (a crayfish too: a jointed abdomen and a tail fan behind a carapace with a rostrum, two large claws) or shrimp (a toothed rostrum, long antennae, small pincers, five pairs of pleopods that swim). shell, a crab's carapace: oval, spined or square. claws: stout, slender or fiddler (a male's one huge claw, a female's two small ones) on a crab; crusher (a blunt crusher and a toothed cutter) or long on a lobster; small on a shrimp. major: the side of the body the larger claw is on, right or left. sex: male or female. paddles: true gives a swimming crab's flat last legs. markings: none, bands or stripe (a long body), mottled (a crab). proportions, each times its form's own: length, width, depth, carapace, rostrum, abdomen, tail, claws, minor (the smaller claw over the larger), legs, thick, eye, stalks, gap (between the eyes), antennae. color, underside, clawColor, fingers and tips (of the claws, over clawColor), legs, tail, antennae, accent (markings), eye. mood: calm, resting (low, tail curled, eyes in), alert (high on its legs, eyes and antennae up), threatened (claws raised wide and open), feeding (a crab's claw, or a long body's first legs, brought to its mouth) or swimming (off the bottom, legs gathered: a shrimp, or a crab with paddles); or drive rise, lift, spread, open, eyes, feed, sense, curl and float (0 to 1), each winning over the mood. Counts, each at rest on whole numbers, animated from 0 to 3 for three: stride (steps forward), sidle (a crab's steps sideways), swim (a shrimp's pleopods beating in a wave from the back one forward, or a crab's paddles sculling), flip (a long body's escape: the abdomen snaps under and throws it backward; move the node backward with it), pinch (the claws opening and closing), wave (a male fiddler beckoning with its great claw). molt, 0 to 1, takes a crab (with \"view\": \"above\") or a lobster or crayfish (from the side) out of its old shell, soft, and lets it swell and harden: a crab backs out under its lifted carapace, a lobster folds up out of the joint behind its. Anchors: eye, mouth, carapace, claw (its tip, the larger one's if they differ), foot; on a crab back, and abdomen from below; on a long body rostrum, abdomen, tail; with molt, oldShell. Keyed parts, the near one plain and the other with Far after it: carapace, rostrum, eye, antenna, antennule, antennalScale, maxilliped (a crab's from below in its buccalFrame, in each ischium, merus, palp and exopod), claw (or crusher and cutter, or majorClaw and minorClaw), in each merus, carpus, palm, movableFinger and fixedFinger (the smaller claw's end in Minor), leg1-leg4 (leg5 on a shrimp; with paddles leg4 is the swimming leg, its flat end paddle), sternum, abdomen, segment1-segment6, pleopods, pleopod1-pleopod5 (exopod, endopod), tail, telson, uropod, pattern, stripe.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["facing"],
  render: (p: Props, ctx) => drawCrustacean(buildIn(p, ctx)),
  anchors: (p: Props, ctx) => crustaceanAnchors(buildIn(p, ctx)),
  absent: (p: Props, ctx) => absentOf(buildIn(p, ctx)),
  bounds: (p: Props) => crustaceanBounds(buildOf(p)),
});
