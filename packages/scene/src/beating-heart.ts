/**
 * BeatingHeart: how a heart beats, and how blood goes through it
 * (notebooks/assets.md, "A heart beating"). One heart, flattened so that
 * its four chambers and all four valves show at once, which no one cut of a
 * real heart does.
 *
 * `course` counts two beats, five counts each: the lower chambers filling;
 * the upper ones squeezed, topping them up; "lub", every valve shut; the
 * lower ones squeezed, blood going out on both sides; "dub", every valve
 * shut again; and filling. Blood moves on both sides alike. With `drop` one drop
 * is marked: the first beat takes it through the right side and out to the
 * lungs, and a later one through the left side and out to the body.
 */

import { arrows } from "./child-side.ts";
import { lined, part } from "./cell-draw.ts";
import {
  add,
  dist,
  dots,
  hoops,
  inside,
  mid,
  ribbon,
  soft,
  facets,
  stretch,
  strokes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { AXIS, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import { eased } from "./photosynthesis.ts";
import { drawnKeys } from "./unseen.ts";

/** The places `course` rests at. */
export const HEART_STEPS = [
  "both lower chambers filling, the valves into them open",
  "the upper chambers squeezed, topping the lower ones up",
  '"lub": blood pushes the valves between the chambers shut, and all four are shut',
  "the lower chambers squeezed: blood goes out on both sides, to the lungs and to the body",
  '"dub": blood pushes the two valves out of the heart shut, and all four are shut',
  "filling again; the marked drop, back red from the lungs, comes to the left side",
  "the upper chambers squeezed again",
  '"lub" again',
  "the lower chambers squeezed again: the drop goes out to the body",
  '"dub" again',
  "filling again",
] as const;
const LAST = HEART_STEPS.length - 1;
/** The counts of one beat. */
export const BEAT = 5;

export interface HeartBuild {
  readonly course: number;
  readonly drop: boolean;
  readonly outline?: string | undefined;
}

const HUE = {
  muscle: "#dba196",
  atrium: "#cf8d82",
  poor: "#3b6cab",
  poorWall: "#86aedb",
  poorCell: "#a8c8ec",
  rich: "#cf3a34",
  richWall: "#ee958b",
  richCell: "#ffb9ab",
  valve: "#f6ecd2",
  valveEdge: "#8d7a55",
  cord: "#f1e3c3",
  sound: "#eab23f",
  heard: "#b87a10",
  push: "#ffffff",
  squeeze: "#c9776a",
  mark: "#ffd84d",
} as const;

// ----- When --------------------------------------------------------------------------------------

const inBeat = (t: number): number => t - BEAT * Math.floor(t / BEAT);

/** How far the valves between the chambers are open. */
export function inletsAt(course: number): number {
  const t = inBeat(course);
  return 1 - eased(t, 1.15, 1.75) + eased(t, 4.35, 4.6);
}
/** How far the valves out of the heart are open. */
export function outletsAt(course: number): number {
  const t = inBeat(course);
  return eased(t, 2.25, 2.5) - eased(t, 3.4, 3.8);
}
/** The share of a beat's filling that comes before the upper chambers squeeze. */
export const POURED = 0.75;
/** How full the lower chambers are, from 0, emptied as far as they are, to 1. */
export function filledAt(course: number): number {
  const t = inBeat(course);
  const poured = POURED * clamp((t - 4.5) / 1.05);
  return t >= 4
    ? poured
    : (POURED * clamp((t + 0.5) / 1.05) + (1 - POURED) * eased(t, 0.6, 1)) *
        (1 - eased(t, 2.5, 3.1));
}
/** How full the upper chambers are: they fill while the lower ones squeeze. */
export function atriaAt(course: number): number {
  const t = inBeat(course);
  return t < 1
    ? 0.55 - 0.55 * eased(t, 0.55, 1)
    : eased(t, 1.2, 4.2) - 0.45 * eased(t, 4.45, 5);
}

// ----- The heart, full ------------------------------------------------------------------------------

/** The chambers' sides: the person's right, on the picture's left, and their left. */
type Side = "right" | "left";
const SIDES = ["right", "left"] as const;
const TIP = -3.65;

/** Each valve's two hinges. */
const RING = {
  right: {
    inlet: [
      [-3.05, -0.05],
      [-1.5, 0.1],
    ],
    outlet: [
      [-1.15, 0.35],
      [-0.3, 0.35],
    ],
  },
  left: {
    inlet: [
      [1.35, 0.1],
      [2.7, -0.05],
    ],
    outlet: [
      [0.2, 0.3],
      [1.02, 0.3],
    ],
  },
} as const;

const OUTER: readonly Vec[] = [
  [-3.3, 0.02],
  [-3.38, -0.95],
  [-2.98, -1.85],
  [-2.12, -2.7],
  [-1, -3.3],
  [0.25, -3.62],
  [1.2, TIP],
  [2.15, -3.05],
  [2.92, -2.05],
  [3.32, -1],
  [3.28, 0],
  [2.6, 0.22],
  [1.2, 0.3],
  [0.6, 0.42],
  [-0.1, 0.44],
  [-0.75, 0.46],
  [-1.35, 0.3],
  [-2.3, 0.18],
];
/** The lower chambers: each outline runs along its walls and round the two muscles that stand up from them. */
const LOWER: Readonly<Record<Side, readonly Vec[]>> = {
  right: [
    [-3.05, -0.05],
    [-3.12, -0.75],
    [-3.0, -1.25],
    [-2.76, -1.7],
    [-2.5, -1.98],
    [-2.33, -1.95],
    [-2.29, -1.7],
    [-2.3, -1.32],
    [-2.16, -1.16],
    [-2.01, -1.32],
    [-1.98, -1.7],
    [-1.94, -2.08],
    [-1.78, -2.42],
    [-1.45, -2.7],
    [-1.1, -2.86],
    [-0.76, -2.88],
    [-0.5, -2.7],
    [-0.45, -2.42],
    [-0.61, -2.12],
    [-0.83, -1.82],
    [-0.98, -1.52],
    [-1.03, -1.27],
    [-0.9, -1.13],
    [-0.75, -1.23],
    [-0.67, -1.48],
    [-0.52, -1.76],
    [-0.38, -1.74],
    [-0.32, -1.4],
    [-0.3, -0.5],
    [-0.3, 0.35],
    [-1.15, 0.35],
    [-1.32, -0.02],
    [-1.5, 0.1],
  ],
  left: [
    [0.2, 0.3],
    [0.22, -0.5],
    [0.25, -1.2],
    [0.31, -1.66],
    [0.43, -1.8],
    [0.57, -1.68],
    [0.67, -1.44],
    [0.73, -1.22],
    [0.87, -1.12],
    [1.0, -1.26],
    [0.96, -1.52],
    [0.83, -1.82],
    [0.66, -2.1],
    [0.57, -2.38],
    [0.68, -2.68],
    [0.96, -2.87],
    [1.26, -2.84],
    [1.56, -2.6],
    [1.75, -2.3],
    [1.84, -1.95],
    [1.86, -1.6],
    [1.88, -1.28],
    [2.02, -1.13],
    [2.16, -1.28],
    [2.16, -1.6],
    [2.17, -1.82],
    [2.28, -1.88],
    [2.44, -1.64],
    [2.61, -1.2],
    [2.7, -0.7],
    [2.7, -0.05],
    [1.35, 0.1],
    [1.18, 0],
    [1.02, 0.3],
  ],
};
const UPPER: Readonly<Record<Side, readonly Vec[]>> = {
  right: [
    [-3.05, -0.05],
    [-3.7, 0.2],
    [-4.15, 0.75],
    [-4.15, 1.5],
    [-3.75, 2.1],
    [-3.05, 2.35],
    [-2.3, 2.1],
    [-1.85, 1.45],
    [-1.68, 0.7],
    [-1.5, 0.1],
  ],
  left: [
    [1.35, 0.1],
    [1.5, 0.75],
    [1.65, 1.35],
    [2.05, 1.78],
    [2.7, 1.95],
    [3.3, 1.72],
    [3.55, 1.1],
    [3.3, 0.4],
    [2.7, -0.05],
  ],
};
const MIDDLE: Readonly<Record<Side, Vec>> = {
  right: [-2.75, 1.2],
  left: [2.45, 1.05],
};

/** The vessels, each a line down its middle, the way the blood goes. */
const VESSELS = {
  superiorVenaCava: {
    side: "right",
    half: 0.33,
    line: [
      [-3.05, 4.1],
      [-3.05, 3.2],
      [-3.02, 2.2],
    ],
  },
  inferiorVenaCava: {
    side: "right",
    half: 0.3,
    line: [
      [-4.05, -2.5],
      [-4.05, -1.3],
      [-3.98, -0.3],
      [-3.72, 0.55],
    ],
  },
  upperOne: {
    side: "left",
    half: 0.2,
    line: [
      [4.75, 1.75],
      [4.1, 1.62],
      [3.2, 1.45],
    ],
  },
  lowerOne: {
    side: "left",
    half: 0.2,
    line: [
      [4.75, 0.75],
      [4.1, 0.85],
      [3.25, 0.98],
    ],
  },
  pulmonaryArtery: {
    side: "right",
    half: 0.41,
    line: [
      [-0.725, 0.3],
      [-0.69, 0.95],
      [-0.4, 1.55],
      [0.1, 2.1],
      [0.85, 2.5],
      [1.9, 2.68],
      [3.1, 2.78],
    ],
  },
  otherPulmonaryArtery: {
    side: "right",
    half: 0.3,
    line: [
      [0.35, 2.3],
      [-0.4, 2.62],
      [-1.2, 2.72],
      [-2.05, 2.75],
    ],
  },
  aorta: {
    side: "left",
    half: 0.4,
    line: [
      [0.61, 0.25],
      [0.58, 0.95],
      [0.25, 1.65],
      [-0.3, 2.35],
      [-0.6, 3.05],
      [-0.25, 3.75],
      [0.6, 4.05],
      [1.5, 3.92],
      [2, 3.35],
    ],
  },
} as const;
type Vessel = keyof typeof VESSELS;
const VEINS: Readonly<Record<Side, readonly [Vessel, Vessel]>> = {
  right: ["superiorVenaCava", "inferiorVenaCava"],
  left: ["upperOne", "lowerOne"],
};
const ARTERY: Readonly<Record<Side, Vessel>> = {
  right: "pulmonaryArtery",
  left: "aorta",
};

// ----- The heart, moving ----------------------------------------------------------------------------

/** How far the valves' plane goes down at the squeeze, at the right wall and at the left one. */
const DOWN = [0.97, 0.62] as const;
/** How much narrower each lower chamber is squeezed than full, and about what line. */
const NARROW = {
  right: { by: 0.34, about: -0.55, ring: -1.3, way: -1 },
  left: { by: 0.33, about: 1.35, ring: 1.15, way: 1 },
} as const;
/** How much narrower an upper chamber is squeezed. */
const UPPER_IN = 0.2;

/** Down with the valves' plane: the tip holds still, and so do the vessels' far ends. */
function lowered([x, y]: Vec, squeezed: number): Vec {
  const down = lerp(DOWN[0], DOWN[1], clamp((x + 3) / 5.7)) * squeezed;
  const share =
    y < 0.4 ? clamp((y - TIP) / (0.4 - TIP)) : 1 - eased(y, 0.4, 2.3);
  return [x, y - down * share];
}
/** Less toward the tip, which keeps its round. */
const drawnIn = (y: number): number => lerp(0.6, 1, eased(y, -3.2, -2));
/** Narrower about a line that by the valves is beside the way out, which keeps its width. */
function narrowed([x, y]: Vec, by: number, side: Side): number {
  const n = NARROW[side];
  const high = eased(y, -1.2, 0.1);
  const about = lerp(n.about, n.ring, high);
  const far = (x - about) * n.way > 0;
  return (
    about +
    (x - about) * (1 - by * drawnIn(y) * (far ? lerp(1, 0.75, high) : 1 - high))
  );
}
/** A point of a lower chamber, as it is now. */
const inLower = (p: Vec, side: Side, s: number): Vec =>
  lowered([narrowed(p, NARROW[side].by * s, side), p[1]], s);
/** A point of the muscle's outside. */
function onOuter(p: Vec, s: number): Vec {
  const w = eased(p[0], -0.8, 1.4);
  return lowered(
    [
      lerp(narrowed(p, 0.3 * s, "right"), narrowed(p, 0.12 * s, "left"), w),
      p[1],
    ],
    s,
  );
}
/** A point of an upper chamber: its floor goes with the valves, and it squeezes about its middle. */
function inUpper(p: Vec, side: Side, s: number, full: number): Vec {
  const c = MIDDLE[side];
  const k = UPPER_IN * (1 - full) * eased(p[1], 0.1, 0.9);
  return lowered([lerp(p[0], c[0], k), lerp(p[1], c[1], k)], s);
}

/** A vessel's wall or its inside: flat at its ends. */
function sleeve(line: readonly Vec[], half: number): Vec[] {
  const at = (i: number, h: number): Vec => {
    const a = line[Math.max(0, i - 1)]!;
    const b = line[Math.min(line.length - 1, i + 1)]!;
    const d = dist(a, b) || 1;
    return add(line[i]!, [(-(b[1] - a[1]) / d) * h, ((b[0] - a[0]) / d) * h]);
  };
  return [
    ...line.map((_, i) => at(i, half)),
    ...line.map((_, i) => at(i, -half)).toReversed(),
  ];
}
/** A line through its points, walked finely. */
function smoothed(line: readonly Vec[]): Vec[] {
  const p = (i: number): Vec =>
    line[Math.min(line.length - 1, Math.max(0, i))]!;
  const out: Vec[] = [line[0]!];
  for (let i = 0; i + 1 < line.length; i++) {
    for (let j = 1; j <= 8; j++) {
      const u = j / 8;
      const on = (d: 0 | 1): number => {
        const [a, b, c, e] = [p(i - 1)[d], p(i)[d], p(i + 1)[d], p(i + 2)[d]];
        return (
          0.5 *
          (2 * b +
            (c - a) * u +
            (2 * a - 5 * b + 4 * c - e) * u * u +
            (3 * b - a - 3 * c + e) * u * u * u)
        );
      };
      out.push([on(0), on(1)]);
    }
  }
  return out;
}
const WAYS = Object.fromEntries(
  Object.entries(VESSELS).map(([k, v]) => [
    k,
    smoothed(v.line as readonly Vec[]),
  ]),
) as Record<Vessel, Vec[]>;

/** Everything that depends only on where in the beat it is. */
export interface Pose {
  readonly t: number;
  readonly squeezed: number;
  readonly upper: number;
  readonly inlets: number;
  readonly outlets: number;
}
export const poseAt = (course: number): Pose => ({
  t: inBeat(course),
  squeezed: 1 - filledAt(course),
  upper: atriaAt(course),
  inlets: inletsAt(course),
  outlets: outletsAt(course),
});

const wayOf = (v: Vessel, o: Pose): Vec[] =>
  WAYS[v].map((p) => lowered(p, o.squeezed));
/** A point in a vessel: how far along it, and how far across, from -1 to 1. */
function inVessel(v: Vessel, u: number, across: number, o: Pose): Vec {
  const line = wayOf(v, o);
  const [a, b] = [
    stretch(line, 0, Math.max(0.02, u - 0.02)).at(-1)!,
    stretch(line, 0, Math.min(1, u + 0.02)).at(-1)!,
  ];
  const d = dist(a, b) || 1;
  const h = VESSELS[v].half * 0.62 * across;
  const c = stretch(line, 0, Math.max(0.001, u)).at(-1)!;
  return add(c, [(-(b[1] - a[1]) / d) * h, ((b[0] - a[0]) / d) * h]);
}
/** A valve's hinges as they are now. */
export const ringAt = (
  side: Side,
  which: "inlet" | "outlet",
  o: Pose,
): readonly [Vec, Vec] => {
  const [a, b] = RING[side][which];
  return [inLower(a, side, o.squeezed), inLower(b, side, o.squeezed)];
};

/** A valve's two leaflets, each a line from its hinge to its free edge. */
export function leavesOf(
  side: Side,
  which: "inlet" | "outlet",
  o: Pose,
): readonly [Vec[], Vec[]] {
  const [a, b] = ringAt(side, which, o);
  const m = mid(a, b);
  const w = dist(a, b) / 2;
  const open = which === "inlet" ? o.inlets : o.outlets;
  const curve = (h: Vec, c: Vec, e: Vec): Vec[] =>
    Array.from({ length: 9 }, (_, i) =>
      mid(mid(h, c, i / 8), mid(c, e, i / 8), i / 8),
    );
  const leaf = (h: Vec, s: -1 | 1): Vec[] => {
    // From the middle toward this hinge is `s`.
    const at = (x: number, y: number): Vec => [m[0] + s * x, m[1] + y];
    return which === "inlet"
      ? // Shut they meet a little below the ring; open they hang into the chamber.
        curve(
          h,
          mid(at(w * 0.55, -0.02), at(w * 1.02, -0.4), open),
          mid(at(-0.005, -0.27), at(w * 0.72, -0.82), open),
        )
      : // Shut, two pockets full of the blood above them; open, flat to the wall.
        curve(
          h,
          mid(at(w * 0.45, -0.36), at(w * 1, 0.25), open),
          mid(at(-0.005, 0.1), at(w * 0.86, 0.56), open),
        );
  };
  return [leaf(a, -1), leaf(b, 1)];
}

// ----- The blood ----------------------------------------------------------------------------------

/** One of the marks of blood that a beat takes on, and its place in each chamber it comes to. */
interface Lane {
  readonly vein: 0 | 1;
  /** Along its vein, and across it, as it waits. */
  readonly from: number;
  readonly across: number;
  readonly upper: Vec;
  readonly lower: Vec;
  /** Along its artery once it is out. */
  readonly out: number;
  readonly outAcross: number;
  /** Which it takes: before the upper chambers squeeze, or by their squeeze. */
  readonly late: boolean;
}
/** Eight a beat on each side; the last two wait for the upper chambers' squeeze. */
const lanes = (upper: readonly Vec[], lower: readonly Vec[]): Lane[] =>
  upper.map((u, i) => ({
    vein: (i % 2) as 0 | 1,
    from: [0.15, 0.12, 0.4, 0.36, 0.64, 0.6, 0.86, 0.84][i]!,
    across: [0.6, -0.6, -0.6, 0.6, 0.5, -0.4, 0.2, 0.3][i]!,
    upper: u,
    lower: lower[i]!,
    out: [0.62, 0.86, 0.48, 0.41, 0.34, 0.27, 0.22, 0.17][i]!,
    outAcross: [0.7, -0.6, 0.45, -0.75, 0.75, -0.3, 0.6, -0.65][i]!,
    late: i > 5,
  }));
export const LANES: Readonly<Record<Side, readonly Lane[]>> = {
  right: lanes(
    [
      [-2.5, 0.55],
      [-2.1, 0.75],
      [-3, 0.7],
      [-2.6, 1],
      [-3.45, 0.85],
      [-2.25, 1.35],
      [-3.1, 1.35],
      [-2.7, 1.75],
    ],
    [
      [-1.25, -2.6],
      [-1.68, -2.15],
      [-0.75, -2.42],
      [-1.2, -1.85],
      [-2.72, -1.15],
      [-1.6, -1.6],
      [-1.75, -1.08],
      [-1.32, -1.25],
    ],
  ),
  left: lanes(
    [
      [2.1, 0.5],
      [2.6, 0.55],
      [1.85, 0.95],
      [2.35, 1],
      [2.95, 0.95],
      [2.1, 1.4],
      [2.75, 1.4],
      [3.2, 1.35],
    ],
    [
      [1.22, -2.6],
      [1.5, -2.22],
      [0.86, -2.3],
      [1.15, -1.95],
      [2.39, -1.2],
      [1.2, -1.66],
      [1.5, -1.33],
      [1.25, -1.02],
    ],
  ),
};
/** What a squeeze leaves behind. */
const STAYS: Readonly<Record<Side, readonly Vec[]>> = {
  right: [
    [-0.88, -2.7],
    [-2.58, -1.65],
    [-1.25, -2.2],
  ],
  left: [
    [0.45, -1],
    [0.92, -2.62],
    [1.55, -1.68],
  ],
};
/** Clear of those muscles, on the way out of each lower chamber. */
const CLEAR: Readonly<Record<Side, Vec>> = {
  right: [-1.35, -0.8],
  left: [1.3, -0.8],
};

/** Where a mark of blood is, and how solidly it is drawn. */
export interface Blood {
  readonly at: Vec;
  /** The vessel out of the heart it is in, if it is in one. */
  readonly by?: Vessel;
  readonly there: number;
}
/** Between two chambers, by the middle of the valve. */
function through(a: Vec, gate: Vec, b: Vec, u: number): Vec {
  return u < 0.5 ? mid(a, gate, u * 2) : mid(gate, b, u * 2 - 1);
}
/** When the i-th of a lane goes through a valve: from, to, within a beat; filling runs over its end. */
export const CROSSES = {
  pour: (i: number): readonly [number, number] => [
    4.58 + 0.12 * i,
    5.0 + 0.1 * i,
  ],
  topUp: (i: number): readonly [number, number] => [
    5.62 + 0.04 * (i - 6),
    5.96 + 0.03 * (i - 6),
  ],
  out: (i: number): readonly [number, number] => [
    2.55 + 0.03 * i,
    3.1 + 0.03 * i,
  ],
} as const;

/** Where in its life a mark is: a beat a chamber, from the count it comes into its vein. */
function bloodAt(
  side: Side,
  i: number,
  life: number,
  o: Pose,
): Blood | undefined {
  const l = LANES[side][i]!;
  const vein = VEINS[side][l.vein];
  const inlet = mid(...ringAt(side, "inlet", o));
  const outlet = mid(...ringAt(side, "outlet", o));
  const upper = inUpper(l.upper, side, o.squeezed, o.upper);
  const lower = inLower(l.lower, side, o.squeezed);
  const artery =
    side === "right" && l.outAcross < 0 && l.out > 0.4
      ? "otherPulmonaryArtery"
      : ARTERY[side];
  const comes = eased(life, 2.6, 4.2);
  if (comes === 0) {
    return undefined;
  }
  // Into its vein, in the beat before.
  if (life < 7.4 + 0.08 * i) {
    return {
      at: inVessel(vein, lerp(0.02, l.from, comes), l.across, o),
      there: clamp(comes * 4),
    };
  }
  const enters = eased(life, 7.4 + 0.08 * i, 8.5 + 0.09 * i);
  if (enters < 1) {
    const mouth = inVessel(vein, 1, l.across, o);
    const along = inVessel(
      vein,
      lerp(l.from, 1, clamp(enters * 2)),
      l.across,
      o,
    );
    return {
      at: enters < 0.5 ? along : mid(mouth, upper, enters * 2 - 1),
      there: 1,
    };
  }
  const [a, b] = l.late ? CROSSES.topUp(i) : CROSSES.pour(i);
  const crosses = eased(life, 5 + a, 5 + b);
  if (crosses < 1) {
    return { at: through(upper, inlet, lower, crosses), there: 1 };
  }
  const [c, d] = CROSSES.out(i);
  const leaves = eased(life, 10 + c, 10 + d);
  if (leaves < 0.5) {
    // By the valve it is drawn with the artery, whose end would cut it.
    return {
      at: through(
        lower,
        inLower(CLEAR[side], side, o.squeezed),
        outlet,
        leaves * 2,
      ),
      there: 1,
      ...(leaves > 0.25 ? { by: ARTERY[side] } : {}),
    };
  }
  // On along the artery, and off its end by the next beat.
  const goes = eased(life, 15.05 + c, 15.3 + d);
  if (goes === 1) {
    return undefined;
  }
  const first = lerp(0.02, l.out, leaves * 2 - 1);
  if (artery === "otherPulmonaryArtery") {
    // Up the trunk, then by its other branch.
    const FORK = 0.45;
    const u = lerp(first, 1, goes);
    return {
      at:
        u < FORK
          ? inVessel("pulmonaryArtery", u, l.outAcross, o)
          : inVessel(
              "otherPulmonaryArtery",
              (u - FORK) / (1 - FORK),
              l.outAcross * -0.6,
              o,
            ),
      there: clamp((1 - goes) * 5),
      by: u < FORK ? "pulmonaryArtery" : "otherPulmonaryArtery",
    };
  }
  return {
    at: inVessel(artery, lerp(first, 1, goes), l.outAcross, o),
    there: clamp((1 - goes) * 5),
    by: artery,
  };
}

/** Every mark of blood on a side, by its beat and its place in it. */
export function bloodOf(
  side: Side,
  o: Pose,
): (Blood & { readonly id: string; readonly life: number })[] {
  return [0, 1, 2, 3].flatMap((beat) =>
    LANES[side].flatMap((_, i) => {
      const life = o.t + BEAT * beat;
      const b = bloodAt(side, i, life, o);
      return b === undefined ? [] : [{ ...b, id: `${beat}.${i}`, life }];
    }),
  );
}

/** The marked drop: through the right side in the first beat, and the left in the second. */
export function dropAt(
  course: number,
): Blood & { readonly side: Side; readonly rich: number } {
  const o = poseAt(course);
  // It is in the lungs as one beat ends.
  const second = course >= 4.8;
  const side: Side = second ? "left" : "right";
  const t = second ? course - BEAT : course;
  const vein = second ? "upperOne" : "superiorVenaCava";
  const upper = inUpper(
    second ? [2.5, 1.2] : [-2.75, 1.25],
    side,
    o.squeezed,
    o.upper,
  );
  const lower = inLower(
    second ? [1.45, -1.35] : [-1.4, -1.3],
    side,
    o.squeezed,
  );
  const inlet = mid(...ringAt(side, "inlet", o));
  const outlet = mid(...ringAt(side, "outlet", o));
  const START = 0.3;
  const RESTS = second ? 0.67 : 0.36;
  const enters = eased(t, 0.08, 0.5);
  const crosses = eased(t, 0.62, 0.95);
  const leaves = eased(t, 2.55, 3);
  const goes = eased(t, 4.2, second ? 4.95 : 4.7);
  const at =
    t < 0.5
      ? enters < 0.6
        ? inVessel(vein, lerp(START, 1, enters / 0.6), 0, o)
        : mid(inVessel(vein, 1, 0, o), upper, (enters - 0.6) / 0.4)
      : t < 1
        ? through(upper, inlet, lower, crosses)
        : leaves < 0.5
          ? mid(lower, outlet, leaves * 2)
          : inVessel(
              ARTERY[side],
              lerp(lerp(0.02, RESTS, leaves * 2 - 1), 0.97, goes),
              0,
              o,
            );
  const there = second
    ? eased(course, 4.82, 4.98)
    : 1 - eased(course, 4.62, 4.78);
  return { at, there, side, rich: second ? 1 : 0 };
}

// ----- What holds the valves --------------------------------------------------------------------------

/**
 * Two muscles in each lower chamber, fingers standing up from its wall: where
 * each begins and ends along the chamber's outline, and its tip.
 */
const PILLARS: Readonly<
  Record<
    Side,
    readonly {
      readonly from: number;
      readonly tip: number;
      readonly to: number;
    }[]
  >
> = {
  right: [
    { from: 4, tip: 8, to: 12 },
    { from: 16, tip: 22, to: 26 },
  ],
  left: [
    { from: 4, tip: 8, to: 13 },
    { from: 17, tip: 22, to: 26 },
  ],
};

// ----- What it says ----------------------------------------------------------------------------------

/** What is happening from one count of a beat to another, and why. */
export const SAID = [
  { from: 0, to: 0.6, big: "filling", why: "both sides at once" },
  { from: 0.6, to: 1.5, big: "top-up", why: "the upper chambers squeeze" },
  { from: 1.62, to: 2.35, big: "lub", why: "blood pushes two valves shut" },
  { from: 2.45, to: 3.45, big: "squeeze", why: "out of both sides at once" },
  { from: 3.62, to: 4.4, big: "dub", why: "blood pushes the other two shut" },
  { from: 4.5, to: 5, big: "filling", why: "both sides at once" },
] as const;

/** With the drop marked, what it says as the drop comes back from the lungs. */
export const LATER = "some beats later";

/** Where the vessels' words stand, and which way their blood goes there. */
const TOLD = [
  { key: "fromBody", text: "from the body", at: [-3.05, 4.4] },
  { key: "fromLowerBody", text: "from the body", at: [-3.93, -3.1] },
  { key: "toBody", text: "to the body", at: [3.35, 3.55] },
  { key: "toLungs", text: "to the lungs", at: [4.2, 2.72] },
  { key: "fromLungs", text: "from the lungs", at: [6, 1.25] },
  { key: "personsRight", text: "the person's right", at: [-2.4, -4.05] },
  { key: "personsLeft", text: "the person's left", at: [2.1, -4.05] },
] as const;
const PANEL: Vec = [5.65, -1.75];

/** The whole picture, brought to its place. */
const K = 0.8;
const MOVE: Vec = [-1.55 * K, 0];

interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

function drawing(
  b: HeartBuild,
  o: Pose = poseAt(b.course),
  /** Marks of blood are drawn: as many each beat, whatever it sends out. */
  marked = true,
): Drawing {
  const { t, squeezed: s } = o;
  const poor = { wall: HUE.poorWall, in: HUE.poor, cell: HUE.poorCell };
  const rich = { wall: HUE.richWall, in: HUE.rich, cell: HUE.richCell };
  const hues = { right: poor, left: rich };

  const tube = (key: Vessel, within: readonly Element[] = []): Element[] => {
    const v = VESSELS[key];
    const line = wayOf(key, o);
    // An artery's inside goes a little into its chamber, so no edge shows
    // across the blood where the valve is open.
    const inner =
      key === ARTERY[v.side] ? [add(line[0]!, [0, -0.12]), ...line] : line;
    return part(key, [
      facets([sleeve(line, v.half + 0.1)], hues[v.side].wall, { key: "wall" }),
      facets([sleeve(inner, v.half)], hues[v.side].in, { key: "inside" }),
      ...within,
    ]);
  };
  const upperLoop = (side: Side): Vec[] =>
    UPPER[side].map((p) => inUpper(p, side, s, o.upper));
  const lowerLoop = (side: Side): Vec[] =>
    LOWER[side].map((p) => inLower(p, side, s));
  const wallOf = (side: Side, out = 0.17): Vec[] => {
    const c = inUpper(MIDDLE[side], side, s, o.upper);
    return upperLoop(side).map((p) => {
      const d = dist(p, c);
      return add(c, [
        ((p[0] - c[0]) * (d + out)) / d,
        ((p[1] - c[1]) * (d + out)) / d,
      ]);
    });
  };
  const leaves = SIDES.flatMap((side) =>
    (["inlet", "outlet"] as const).map((which) => ({
      side,
      which,
      lines: leavesOf(side, which, o),
    })),
  );
  const keyOf = {
    right: { inlet: "tricuspidValve", outlet: "pulmonaryValve" },
    left: { inlet: "mitralValve", outlet: "aorticValve" },
  } as const;
  const blood = { right: bloodOf("right", o), left: bloodOf("left", o) };
  const drop = dropAt(b.course);
  // The drop's second beat isn't the next one.
  const later = b.drop && b.course > 4.45 && b.course < 5.6;

  // Behind the lungs' artery it shows only faintly through it.
  const covered =
    drop.side === "left" &&
    inside(
      sleeve(wayOf("pulmonaryArtery", o), VESSELS.pulmonaryArtery.half + 0.1),
      drop.at,
    );
  const pillars = (side: Side): Vec[][] =>
    PILLARS[side].map((f) => lowerLoop(side).slice(f.from, f.to + 1));
  const tips = (side: Side): Vec[] =>
    PILLARS[side].map((f) => lowerLoop(side)[f.tip]!);
  // From each leaflet's free edge and a little back along it, to its muscle.
  const cords = (side: Side): Vec[][] =>
    leavesOf(side, "inlet", o).flatMap((leaf, i) => {
      const tied = add(tips(side)[i]!, [0, -0.03]);
      return [8, 5].map((k): Vec[] => [leaf[k]!, tied]);
    });

  // Sound from the two valves that have just shut.
  const lub = eased(t, 1.72, 1.9) * (1 - eased(t, 2.2, 2.35));
  const dub = eased(t, 3.76, 3.92) * (1 - eased(t, 4.2, 4.35));
  const heard = (which: "inlet" | "outlet"): Element[] =>
    SIDES.flatMap((side) => {
      const [p, q] = ringAt(side, which, o);
      const c = add(mid(p, q), [0, which === "inlet" ? -0.12 : -0.05]);
      const w = dist(p, q) / 2;
      return [
        hoops([[...c, w + 0.1]], HUE.sound, 0.065, { key: `${side}Ring` }),
        hoops([[...c, w + 0.24]], HUE.sound, 0.04, {
          key: `${side}Echo`,
          opacity: 0.65,
        }),
      ];
    });
  // The blood pushing back on them.
  const pushes = (which: "inlet" | "outlet"): Vec[][] =>
    SIDES.flatMap((side) => {
      const c = mid(...ringAt(side, which, o));
      return which === "inlet"
        ? [[add(c, [0, -1.05]), add(c, [0, -0.45])]]
        : [[add(c, [0, 1.05]), add(c, [0, 0.3])]];
    });
  const squeeze = eased(t, 2.45, 2.75) * (1 - eased(t, 3.3, 3.5));
  const presses: Vec[][] = [
    [
      [-2.72, -2.98],
      [-2.22, -2.52],
    ],
    [
      [3.95, -0.95],
      [3.4, -0.85],
    ],
    [
      [3.45, -2.5],
      [2.85, -2.12],
    ],
  ];

  // The marks of blood by what they are drawn in, so a vessel in front hides one behind.
  const cellsIn = (side: Side, by?: Vessel): Element[] => {
    const all = [
      ...blood[side],
      ...STAYS[side].map((p): Blood => ({ at: inLower(p, side, s), there: 1 })),
    ].filter(
      (c) =>
        marked &&
        c.by === by &&
        c.there > 0.3 &&
        !(b.drop && drop.there > 0.3 && dist(c.at, drop.at) < 0.33),
    );
    return all.length === 0
      ? []
      : [
          dots(
            all.map((c) => [...c.at, 0.095 * c.there] as const),
            hues[side].cell,
            { key: "blood" },
          ),
        ];
  };

  return {
    els: [
      ...tube("otherPulmonaryArtery", cellsIn("right", "otherPulmonaryArtery")),
      ...SIDES.flatMap((side) =>
        part(`${side}AtriumWall`, [soft([wallOf(side)], HUE.atrium)]),
      ),
      ...part("muscle", [soft([OUTER.map((p) => onOuter(p, s))], HUE.muscle)]),
      // Under the blood, whose edge is theirs.
      ...part("pillars", [soft(SIDES.flatMap(pillars), HUE.muscle)]),
      ...tube("superiorVenaCava"),
      ...tube("inferiorVenaCava"),
      ...part("pulmonaryVeins", [...tube("upperOne"), ...tube("lowerOne")]),
      ...SIDES.flatMap((side) => [
        ...part(`${side}Atrium`, [soft([upperLoop(side)], hues[side].in)]),
        ...part(`${side}Ventricle`, [soft([lowerLoop(side)], hues[side].in)]),
        ...part(side === "right" ? "poorBlood" : "richBlood", cellsIn(side)),
      ]),
      ...tube("aorta", cellsIn("left", "aorta")),
      ...tube("pulmonaryArtery", cellsIn("right", "pulmonaryArtery")),
      ...part("cords", [strokes(SIDES.flatMap(cords), HUE.cord, 0.025)]),
      ...leaves.flatMap(({ side, which, lines }) =>
        part(keyOf[side][which], [
          soft(
            lines.map((l) => ribbon(l, (u) => lerp(0.075, 0.05, u))),
            HUE.valve,
          ),
        ]),
      ),
      ...(lub < 0.02 ? [] : part("lubSound", heard("inlet"), lub)),
      ...(dub < 0.02 ? [] : part("dubSound", heard("outlet"), dub)),
      ...(lub < 0.02
        ? []
        : part("push", arrows(pushes("inlet"), HUE.push, 0.07), lub)),
      ...(dub < 0.02
        ? []
        : part("push", arrows(pushes("outlet"), HUE.push, 0.07), dub)),
      ...(squeeze < 0.02
        ? []
        : part("squeeze", arrows(presses, HUE.squeeze, 0.09), squeeze)),
      ...(b.drop && drop.there > 0.03
        ? part(
            "drop",
            [
              dots([[...drop.at, 0.2]], drop.rich === 1 ? HUE.rich : HUE.poor, {
                key: "body",
              }),
              dots(
                [[...drop.at, 0.095]],
                drop.rich === 1 ? HUE.richCell : HUE.poorCell,
                { key: "blood" },
              ),
              hoops([[...drop.at, 0.2]], HUE.mark, 0.075, { key: "mark" }),
            ],
            drop.there * (covered ? 0.3 : 1),
          )
        : []),
      ...TOLD.map(({ key, text, at }) =>
        group({ key }, [word("line0", text, at as Vec, 0.3)]),
      ),
      ...SAID.flatMap((v) => {
        const there =
          (v.from === 0 ? 1 : eased(t, v.from, v.from + 0.08)) *
          (v.to === BEAT ? 1 : 1 - eased(t, v.to - 0.06, v.to));
        return there < 0.03
          ? []
          : part(
              "saying",
              [
                word(
                  "line0",
                  v.big,
                  PANEL,
                  0.72,
                  "center",
                  v.big.endsWith("ub") ? HUE.heard : AXIS,
                ),
                word(
                  "line1",
                  later ? LATER : v.why,
                  add(PANEL, [0, -0.6]),
                  0.3,
                ),
              ],
              there,
            );
      }),
    ],
    anchors: {
      rightAtrium: inUpper([-3.72, 1.62], "right", s, o.upper),
      leftAtrium: inUpper([2.7, 1.72], "left", s, o.upper),
      rightVentricle: inLower([-0.62, -0.6], "right", s),
      leftVentricle: inLower([0.42, -0.85], "left", s),
      muscle: onOuter([0, -3.2], s),
      rightAtriumWall: wallOf("right", 0.1)[3]!,
      leftAtriumWall: wallOf("left", 0.1)[4]!,
      ...Object.fromEntries(
        leaves.map(({ side, which, lines }) => [
          keyOf[side][which],
          lines[0][2]!,
        ]),
      ),
      pillars: add(tips("right")[0]!, [0, -0.25]),
      cords: mid(...(cords("right")[0]! as [Vec, Vec])),
      superiorVenaCava: inVessel("superiorVenaCava", 0.5, -1.75, o),
      inferiorVenaCava: inVessel("inferiorVenaCava", 0.5, -1.75, o),
      pulmonaryVeins: inVessel("lowerOne", 0.3, 1.9, o),
      pulmonaryArtery: inVessel("pulmonaryArtery", 0.9, 0, o),
      otherPulmonaryArtery: inVessel("otherPulmonaryArtery", 0.95, 0, o),
      aorta: inVessel("aorta", 0.9, 0, o),
      ...(b.drop && drop.there > 0.5 ? { drop: drop.at } : {}),
    },
  };
}

// ----- The component --------------------------------------------------------------------------------

const props = z.object({
  /** A process by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 0 filling, 1 the upper chambers squeezed, 2 "lub", 3 the lower chambers squeezed, 4 "dub", 5 filling: 5 to 10 are the next beat. */
  course: z.number().default(0),
  /** One drop marked, to follow: through the right side to 5, and the left to 10. */
  drop: z.boolean().default(false),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): HeartBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts two beats of a heart, from 0, its lower chambers filling, to ${LAST}, filling again, and not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    drop: p.drop,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
/** The build its props make, for its tests. */
export const heartBuild = (given: Record<string, unknown>): HeartBuild =>
  buildOf(props.parse(given));
export const drawHeart = (b: HeartBuild): Element[] => drawing(b).els;
/** What is said, heard and pushed as it beats: not the heart. */
const BESIDE: ReadonlySet<string> = new Set([
  ...TOLD.map((w) => w.key),
  "saying",
  "lubSound",
  "dubSound",
  "push",
  "squeeze",
]);
/** The heart by itself in any pose, with no words and no marks of blood (frank-starling.ts). */
export const heartPosed = (o: Pose): Element[] =>
  drawing({ course: 0, drop: false }, o, false).els.filter(
    (e) => !BESIDE.has(e.key ?? ""),
  );
/** The inside of a lower chamber, squeezed so far: 0 is full, and under 0 fuller. */
export const lowerAt = (side: Side, squeezed: number): Vec[] =>
  LOWER[side].map((p) => inLower(p, side, squeezed));
const anchorsOf = (b: HeartBuild): Record<string, Vec> =>
  Object.fromEntries(
    Object.entries(drawing(b).anchors).map(([k, p]) => [
      k,
      add(MOVE, [p[0] * K, p[1] * K]),
    ]),
  );

function absentOf(b: HeartBuild): Record<string, string> {
  const here = drawnKeys(drawing(b).els);
  const why: Readonly<Record<string, string>> = {
    lubSound: `the first sound is heard at "course" 2, and again at 7`,
    dubSound: `the second sound is heard at "course" 4, and again at 9`,
    push: `the blood pushes the valves shut at "course" 2 and 4`,
    squeeze: `the lower chambers squeeze at "course" 3, and again at 8`,
  };
  return Object.fromEntries(Object.entries(why).filter(([k]) => !here.has(k)));
}

export const BeatingHeart = component({
  describe:
    "A heart beating, flattened to show all four valves: both sides fill and squeeze together, valves shut with a lub and a dub, and blood goes round by the lungs. It can mark one drop to follow.",
  props,
  presets: "asset",
  render: (p: Props): Element[] => {
    const b = buildOf(p);
    return [
      group(
        {
          key: "beatingHeart",
          at: MOVE,
          scale: [K, K],
          trueColor: true,
          scaleWidth: true,
        },
        lined(
          drawHeart(b),
          b.outline,
          [
            "muscle",
            "rightAtriumWall",
            "leftAtriumWall",
            "superiorVenaCava",
            "inferiorVenaCava",
            "pulmonaryVeins",
            "aorta",
            "pulmonaryArtery",
            "otherPulmonaryArtery",
          ],
          ["wall"],
        ),
      ),
    ];
  },
  anchors: (p: Props) => anchorsOf(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => [-5.15, -3.5, 5.15, 3.75] as const,
});
