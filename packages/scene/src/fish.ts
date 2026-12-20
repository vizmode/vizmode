/**
 * Fish: a fish in profile, composed from its body plan rather than named
 * by species, for stories about how fish swim, breathe and feed, a
 * shark's senses, a salmon's run or a reef. A goldfish, a salmon, a
 * clownfish, a shark or a flatfish is a choice of parts and proportions.
 *
 * The body is one outline drawn from snout to tail by a few numbers: its
 * depth and where it is deepest, how narrow the stalk before the tail
 * is, how the snout comes to a point. Its shape names a set of them:
 * fusiform (a salmon's spindle), deep (pressed flat side to side, as a
 * clownfish or a goldfish), elongate (an eel's or a needlefish's) and
 * flat, a flatfish seen on its eyed side as it lies on the bottom, an
 * oval fringed by long fins with both eyes on top. Fins hang from the
 * outline where a fish has them, each a part: dorsal, adipose, anal,
 * pelvic, pectoral and the tail fin, rayed fans for a bony fish, stiff
 * blades for a shark.
 *
 * Two bodies are drawn apart. A ray's (`"body": "disc"`) is its pectoral
 * fins joined to its head in one flat disc, seen from above or below
 * (fish-disc.ts). And a shark cut down its middle (`section`) shows the
 * cartilage, gills, heart and gut a dissection does (fish-cut.ts).
 *
 * Swimming is drawn as it is seen from the side: a fish beats its tail
 * from side to side, toward and away from the viewer, so the tail fin
 * narrows as it swings out and widens as it comes back, lit on one
 * swing and shaded on the other, the pectoral fins row and a wave runs
 * along the dorsal and anal fins. Nothing waves up and down, as a
 * whale's flukes do. `swim` counts tailbeats, as `stride` counts a
 * walk's strides, at rest on whole numbers.
 *
 * Three numbers carry its moods, so a param can move between them:
 * alert (fins raised and spread), flee (fins clamped flat and the tail
 * at full swing) and feed (the mouth open, the gill covers flared to
 * show the red gills, the head tipped down). A mood names a mix of
 * them, and any given alone wins over the mood's. `gulp` counts bites.
 *
 * It is drawn flat, as Quadruped and Avian are (anatomy.ts): its own
 * colors, a darker back and a paler belly, near fins a step into light,
 * every part keyed with a plain name so a lesson can point at it.
 */

import {
  INTERIOR,
  body as bodyTone,
  inkOn,
  isDark,
  litBand,
  mirrored,
  painted,
  silhouette,
  toned,
  tonesOf,
} from "./anatomy.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import {
  circle,
  ellipse,
  curve,
  group,
  line,
  mix,
  named,
  path,
  polygon,
} from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, cycle, lerp } from "./kit.ts";
import * as P from "./path.ts";
import { turning } from "./posing.ts";
import { suggest } from "./suggest.ts";
import type { CutFrame } from "./fish-cut.ts";
import { CUT, sectionOf } from "./fish-cut.ts";
import type { Insides } from "./fish-cut-bony.ts";
import { bonySectionOf } from "./fish-cut-bony.ts";
import { discAbsent, discAnchors, discBounds, drawDisc } from "./fish-disc.ts";
import {
  FIELD,
  ORGAN_BOUNDS,
  drawCells,
  drawField,
  drawOrgans,
} from "./fish-electric.ts";
import type { Bed, FishLook, FishYoung } from "./fish-life.ts";
import {
  FISH_ADULT,
  FISH_STAGES,
  drawGravel,
  drawSpawn,
  gravelAt,
  lookAt,
} from "./fish-life.ts";
import type { BodyFrame } from "./fish-parts.ts";
import {
  BALL_ARCH,
  drawBeak,
  drawCoat,
  drawHammerEnd,
  drawLure,
  ballAt,
  drawUpright,
  hammerBox,
  lureAt,
  swollen,
  uprightOf,
} from "./fish-parts.ts";
import { drawTop, topAbsent, topAnchors, topBounds } from "./fish-top.ts";
import * as libm from "./libm.ts";
import { sharesAt, stageIndex } from "./life-stages.ts";

const DARK = "#1d1512";
const SCLERA = "#fbfaf7";
/** Inside an open mouth. */
const GAPE = "#3d1a1e";
/** Gill filaments, where a flared gill cover shows them. */
const GILL = "#c8434a";
const TOOTH = "#f4f1e8";
/** A fin ray's or a lateral line's weight, the same at any size. */
const PEN = 0.016;

// ----- The build ------------------------------------------------------------

export const FISH_BODIES = [
  "fusiform",
  "deep",
  "elongate",
  "flat",
  "disc",
  "globe",
] as const;
export const FISH_TAILS = [
  "forked",
  "rounded",
  "truncate",
  "lunate",
  "heterocercal",
  "none",
] as const;
export const DORSALS = [
  "single",
  "double",
  "long",
  "notched",
  "rear",
  "none",
] as const;
export const ANALS = ["short", "long", "none"] as const;
/** Where a fish is seen from: the side, or a ray's disc from above or below. */
export const FISH_VIEWS = ["side", "above", "below"] as const;
export const PELVICS = ["belly", "chest", "none"] as const;
export const MOUTHS = ["front", "up", "under", "upright"] as const;
export const GILLS = ["cover", "slits"] as const;
export const FISH_MARKINGS = [
  "none",
  "bars",
  "stripes",
  "spots",
  "shoulders",
] as const;
/** What is drawn large in place of the fish (fish-electric.ts). */
export const FISH_CLOSE = ["organ"] as const;

/** A mood: how alert, how much in flight, how much feeding. */
export interface FishFeeling {
  readonly alert: number;
  readonly flee: number;
  readonly feed: number;
}

export const FISH_MOOD_TABLE: Readonly<Record<string, FishFeeling>> = {
  calm: { alert: 0, flee: 0, feed: 0 },
  alert: { alert: 1, flee: 0, feed: 0 },
  fleeing: { alert: 0, flee: 1, feed: 0 },
  feeding: { alert: 0, flee: 0, feed: 1 },
};

export const FISH_MOODS = Object.keys(FISH_MOOD_TABLE);

/** What each body shape sets: the outline's numbers. */
interface Shape {
  /** Depth over length, snout to the tail's root. */
  readonly ratio: number;
  /** Where the body is deepest, 0 at the snout and 1 at the tail's root. */
  readonly deepest: number;
  /** The stalk before the tail, as a share of the greatest depth. */
  readonly stalk: number;
  /** How the snout comes in: under 1 rounded, toward 1 pointed. */
  readonly snout: number;
  /** How much more of the depth is above the midline than below it. */
  readonly arch: number;
  /** The head's length, as a share of the body's. */
  readonly head: number;
  /** The tail fin's length, as a share of the body's. */
  readonly tail: number;
  /** The tail fin's half-height, as a share of the greatest depth. */
  readonly fan: number;
  /** How the body narrows behind its deepest point: under 1 full, over 1 tapering early. */
  readonly fall: number;
}

/** The bodies drawn in profile: all but a ray's disc (fish-disc.ts). */
type Profiled = Exclude<(typeof FISH_BODIES)[number], "disc">;

const SHAPES: Readonly<Record<Profiled, Shape>> = {
  fusiform: {
    ratio: 0.27,
    deepest: 0.36,
    stalk: 0.3,
    snout: 0.62,
    arch: 0.12,
    head: 0.26,
    tail: 0.22,
    fan: 0.95,
    fall: 1.1,
  },
  deep: {
    ratio: 0.5,
    deepest: 0.42,
    stalk: 0.3,
    snout: 0.55,
    arch: 0.04,
    head: 0.3,
    tail: 0.25,
    fan: 0.75,
    fall: 0.9,
  },
  elongate: {
    ratio: 0.12,
    deepest: 0.3,
    stalk: 0.55,
    snout: 0.7,
    arch: 0,
    head: 0.17,
    tail: 0.13,
    fan: 1.6,
    fall: 1,
  },
  flat: {
    ratio: 0.5,
    deepest: 0.46,
    stalk: 0.2,
    snout: 0.5,
    arch: 0,
    head: 0.21,
    tail: 0.15,
    fan: 0.42,
    fall: 0.6,
  },
  globe: {
    ratio: 0.66,
    deepest: 0.4,
    stalk: 0.26,
    snout: 0.5,
    arch: 0.06,
    head: 0.38,
    tail: 0.27,
    fan: 0.42,
    fall: 0.75,
  },
};

/** The body's length, snout to the tail's root, at proportions 1. */
const LENGTH = 2.4;

/** A fish's colors, resolved. */
export interface FishColors {
  readonly flank: string;
  readonly back: string | null;
  readonly belly: string | null;
  readonly fins: string;
  readonly accent: string;
  readonly fringe: string | null;
  readonly iris: string;
}

/** Everything the drawing needs, resolved. */
export interface FishBuild {
  readonly body: (typeof FISH_BODIES)[number];
  readonly tail: (typeof FISH_TAILS)[number];
  readonly dorsal: (typeof DORSALS)[number];
  readonly anal: (typeof ANALS)[number];
  readonly pelvic: (typeof PELVICS)[number];
  readonly mouthAt: (typeof MOUTHS)[number];
  readonly gills: (typeof GILLS)[number];
  readonly view: (typeof FISH_VIEWS)[number];
  /** Cut down the middle: a cartilaginous fish's skeleton and organs. */
  readonly section: boolean;
  /** What a bony fish has inside, for its cut. */
  readonly insides?: Insides;
  /** A spine before each dorsal fin, as a dogfish's. */
  readonly spines: boolean;
  /** Spines all over it, as a porcupinefish's (fish-parts.ts). */
  readonly coat: boolean;
  /** It can fill its stomach with water, and swell to a ball. */
  readonly puffs: boolean;
  /** Its teeth grown into two plates. */
  readonly beak: boolean;
  /** The color of the light on an anglerfish's lure, where it has one. */
  readonly lure: string | null;
  /** A hammerhead's head, seen best from above or below (fish-top.ts). */
  readonly hammer: boolean;
  /** A ray that flies on long pointed wings, as a manta does. */
  readonly winged: boolean;
  readonly cephalicFins: boolean;
  /** An electric eel's organs (fish-electric.ts). */
  readonly electric: boolean;
  /** A ray's venomous spine, on its tail. */
  readonly sting: boolean;
  /** The pores of the ampullae of Lorenzini, on the snout. */
  readonly ampullae: boolean;
  readonly adipose: boolean;
  /** Small fins in a row on the back and the belly before the tail, as a tuna's. */
  readonly finlets: number;
  readonly barbels: boolean;
  readonly rays: boolean;
  readonly lateralLine: boolean;
  readonly teeth: boolean;
  readonly markings: (typeof FISH_MARKINGS)[number];
  readonly marks: number;
  readonly q: Proportions;
  readonly colors: FishColors;
  readonly outline?: string;
  readonly feeling: FishFeeling;
  readonly swim: number;
  readonly gulp: number;
  readonly open: number | undefined;
  readonly flare: number | undefined;
  /** How far it has swelled, 0 to 1. */
  readonly puff: number;
  /** How bright its lure is, 0 to 1, and how many times it has twitched it. */
  readonly glow: number;
  readonly jig: number;
  /** Shocks, counted. */
  readonly shock: number;
  readonly close?: (typeof FISH_CLOSE)[number];
  readonly tilt: number;
  readonly facing: "right" | "left";
  /** What its young look like, for a species that has them. */
  readonly young?: FishYoung;
  /** Where it is in its life, 0 (an egg) to 6 (spawning); grown, left out. */
  readonly stage?: number;
  /** What it looks like there. */
  readonly look?: FishLook;
  /** The grown fish, while it is drawn at another stage: its box is the adult's. */
  readonly grown?: FishBuild;
  /** While a set turns it round: how wide it is drawn, and about where. */
  readonly turn?: {
    readonly squash: number;
    readonly about: number;
    readonly shift: number;
  };
}

interface Proportions {
  readonly length: number;
  readonly depth: number;
  readonly head: number;
  readonly eye: number;
  readonly snout: number;
  readonly mouth: number;
  readonly dorsal: number;
  /** A second dorsal fin's size, over the plan's. */
  readonly dorsal2: number;
  readonly pectoral: number;
  readonly pelvic: number;
  readonly anal: number;
  readonly tail: number;
  readonly stalk: number;
  /** The size of spots, and the width of bars and stripes. */
  readonly marks: number;
  /** How far along the back a single or first dorsal fin runs. */
  readonly dorsalBase: number;
  /** How far along the belly a long anal fin runs. */
  readonly analBase: number;
}

// ----- The outline ------------------------------------------------------------

/** The body's outline as functions of t, 0 at the snout and 1 at the tail's root. */
interface Outline {
  readonly S: number;
  readonly D: number;
  /** The snout's x; the tail's root is at nose - S. */
  readonly nose: number;
  readonly s: Shape;
  /** The head's length, as a share of S. */
  readonly hl: number;
  /** How far the snout is lifted over the midline, in depths. */
  readonly lift: number;
  readonly snout: number;
  readonly stalk: number;
  /** How far it has swelled to a ball, 0 to 1. */
  readonly puff: number;
}

function outlineOf(b: FishBuild): Outline {
  if (b.body === "disc") {
    throw new Error("a ray's disc has no profile: fish-disc.ts draws it");
  }
  const s = SHAPES[b.body];
  const S = LENGTH * b.q.length;
  const D = (S * s.ratio * b.q.depth) / 2;
  // An underslung mouth sits under a snout that overhangs it; an
  // upturned one under a snout the lower jaw juts past.
  const lift = b.mouthAt === "under" ? 0.38 : b.mouthAt === "up" ? -0.22 : 0;
  return {
    S,
    D,
    nose: S * 0.56,
    s,
    puff: b.puff,
    hl: clamp(s.head * b.q.head, 0.08, 0.45),
    lift,
    snout: clamp(s.snout * b.q.snout, 0.25, 1.4),
    stalk: clamp(s.stalk * b.q.stalk, 0.08, 0.9),
  };
}

/** The share of the greatest half-depth at t, over 1 where it has swelled. */
function fullness(o: Outline, t: number): number {
  const rest = fullnessAtRest(o, t);
  return o.puff === 0 ? rest : swollen(rest * o.D, t, o.S, o.puff) / o.D;
}

function fullnessAtRest(o: Outline, t: number): number {
  const m = o.s.deepest;
  if (t <= m) {
    const u = 1 - clamp(t / m);
    return libm.pow(Math.max(0, 1 - u * u), o.snout);
  }
  const u = clamp((t - m) / (1 - m));
  return (
    o.stalk +
    (1 - o.stalk) * libm.pow((1 + libm.cos(Math.PI * u)) / 2, o.s.fall)
  );
}

/** The midline's lift at t: the snout raised over an underslung mouth. */
function rise(o: Outline, t: number): number {
  const m = o.s.deepest;
  return t >= m ? 0 : o.lift * o.D * libm.pow(1 - t / m, 2);
}

const X = (o: Outline, t: number): number => o.nose - o.S * t;
/** How much more is above the midline than below: less where it has swelled. */
const archAt = (o: Outline, t: number): number =>
  o.puff === 0 ? o.s.arch : lerp(o.s.arch, BALL_ARCH, o.puff * ballAt(t));
const top = (o: Outline, t: number): number =>
  rise(o, t) + o.D * (1 + archAt(o, t)) * fullness(o, t);
const bottom = (o: Outline, t: number): number =>
  rise(o, t) - o.D * (1 - archAt(o, t)) * fullness(o, t);
const mid = (o: Outline, t: number): number => (top(o, t) + bottom(o, t)) / 2;

/** Samples of t, closer together at the snout, where the outline turns. */
function ts(n: number, t0 = 0, t1 = 1): number[] {
  const out: number[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    out.push(
      t0 + (t1 - t0) * (t0 === 0 ? u * u * (3 - 2 * u) * 0.35 + u * 0.65 : u),
    );
  }
  return out;
}

/** The body's outline, closed across the tail's root. */
function bodyPoints(o: Outline, t1 = 1): Vec[] {
  const along = ts(56, 0, t1);
  return [
    ...along.map((t): Vec => [X(o, t), top(o, t)]),
    ...along
      .slice()
      .reverse()
      .slice(0, -1)
      .map((t): Vec => [X(o, t), bottom(o, t)]),
  ];
}

/** A band of the body between two heights, each a share of the way from midline to edge. */
function band(o: Outline, from: number, to: number, t0 = 0, t1 = 1): Vec[] {
  const at = (t: number, k: number): number =>
    k >= 0
      ? mid(o, t) + k * (top(o, t) - mid(o, t))
      : mid(o, t) + k * (mid(o, t) - bottom(o, t));
  const along = ts(40, t0, t1);
  return [
    ...along.map((t): Vec => [X(o, t), at(t, to)]),
    ...along
      .slice()
      .reverse()
      .map((t): Vec => [X(o, t), at(t, from)]),
  ];
}

/** The body as the parts in fish-parts.ts and fish-electric.ts see it. */
function frameOf(o: Outline): BodyFrame {
  return {
    S: o.S,
    D: o.D,
    at: (t, k) => [
      X(o, t),
      k >= 0
        ? mid(o, t) + k * (top(o, t) - mid(o, t))
        : mid(o, t) + k * (mid(o, t) - bottom(o, t)),
    ],
  };
}

/** The body's outline as it is drawn: less the lower jaw of an upright mouth. */
function skinOf(b: FishBuild, o: Outline, open: number): readonly Vec[] {
  return b.mouthAt === "upright"
    ? uprightOf(frameOf(o), open).body
    : bodyPoints(o);
}

// ----- Curves ---------------------------------------------------------------

/** Points along a quadratic Bézier, its start left out. */
function quad(a: Vec, c: Vec, z: Vec, n = 8): Vec[] {
  const out: Vec[] = [];
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push([
      u * u * a[0] + 2 * u * t * c[0] + t * t * z[0],
      u * u * a[1] + 2 * u * t * c[1] + t * t * z[1],
    ]);
  }
  return out;
}

/**
 * A run of quadratic segments from `start`: each [control, end], so a
 * tip between two segments stays sharp.
 */
function chain(start: Vec, segs: readonly (readonly [Vec, Vec])[]): Vec[] {
  const out: Vec[] = [start];
  let at = start;
  for (const [c, z] of segs) {
    out.push(...quad(at, c, z));
    at = z;
  }
  return out;
}

/** A height profile from points [u, v], eased between them. */
function profile(pts: readonly (readonly [number, number])[], sharp = false) {
  return (u: number): number => {
    for (let i = 1; i < pts.length; i++) {
      const [u0, v0] = pts[i - 1]!;
      const [u1, v1] = pts[i]!;
      if (u <= u1) {
        const k = u1 === u0 ? 1 : (u - u0) / (u1 - u0);
        const e = sharp ? k : (1 - libm.cos(Math.PI * k)) / 2;
        return v0 + (v1 - v0) * e;
      }
    }
    return pts[pts.length - 1]![1];
  };
}

// ----- Fins -------------------------------------------------------------------

/** A fin's shape and the rays across it. */
interface Fin {
  readonly outline: readonly Vec[];
  /** Its free edge, which a fringe edges: all but its root. */
  readonly free: readonly Vec[];
  readonly rays: readonly (readonly [Vec, Vec])[];
  /** The point a label or a reach names: its tip. */
  readonly tip: Vec;
}

/**
 * A fin on the midline, along the top (side 1) or the bottom (-1) from
 * t0 to t1, its edge `height(u)` of H out, raked back by `rake` of its
 * height, its root a little inside the body so none of it shows there.
 */
function midFin(
  o: Outline,
  side: 1 | -1,
  t0: number,
  t1: number,
  H: number,
  height: (u: number) => number,
  rake: number,
  rays: number,
  ripple: (u: number) => number = () => 0,
): Fin {
  const inset = 0.035 * o.D + 0.01;
  const base = (u: number): Vec => {
    const t = t0 + (t1 - t0) * u;
    return [X(o, t), (side > 0 ? top(o, t) : bottom(o, t)) - side * inset];
  };
  const edge = (u: number): Vec => {
    const v = Math.max(0, height(u) * (1 + ripple(u)));
    const b = base(u);
    return [b[0] - rake * H * v, b[1] + side * (H * v + inset)];
  };
  const n = 28;
  const us = Array.from({ length: n + 1 }, (_, i) => i / n);
  const outline = [...us.map(edge), ...us.slice().reverse().map(base)];
  let tip = edge(0);
  for (const u of us) {
    const e = edge(u);
    if (side * e[1] > side * tip[1]) {
      tip = e;
    }
  }
  const out: [Vec, Vec][] = [];
  for (let i = 1; i < rays; i++) {
    const u = i / rays;
    if (height(u) > 0.08) {
      const b0 = base(u);
      const e = edge(u);
      out.push([b0, [lerp(b0[0], e[0], 0.93), lerp(b0[1], e[1], 0.93)]]);
    }
  }
  return { outline, free: [...us.map(edge), base(1)], rays: out, tip };
}

/**
 * A paired fin, the pectoral or the pelvic, from its root along `angle`
 * degrees, `L` long: a rounded fan of rays for a bony fish, a stiff
 * blade swept back for a shark.
 */
function pairedFin(
  root: Vec,
  angle: number,
  L: number,
  rayed: boolean,
  wide = 1,
): Fin {
  const local: Vec[] = rayed
    ? chain(
        [0, 0.1 * wide],
        [
          [
            [0.45, 0.3 * wide],
            [0.92, 0.14 * wide],
          ],
          [
            [1.06, 0],
            [0.9, -0.14 * wide],
          ],
          [
            [0.45, -0.24 * wide],
            [0, -0.1 * wide],
          ],
        ],
      )
    : chain(
        [0, 0.2 * wide],
        [
          [
            [0.55, 0.2 * wide],
            [1, -0.02],
          ],
          [
            [0.55, -0.04 * wide],
            [0.12, -0.22 * wide],
          ],
        ],
      );
  const a = (angle * Math.PI) / 180;
  const c = libm.cos(a);
  const s = libm.sin(a);
  const place = (v: Vec): Vec => [
    root[0] + L * (v[0] * c - v[1] * s),
    root[1] + L * (v[0] * s + v[1] * c),
  ];
  const outline = local.map(place);
  const rays: [Vec, Vec][] = [];
  if (rayed) {
    for (let i = 0; i < 6; i++) {
      const k = -0.8 + (1.6 * i) / 5;
      rays.push([
        place([0.05, 0.05 * k * wide]),
        place([0.9 - 0.12 * k * k, 0.16 * k * wide]),
      ]);
    }
  }
  // Its fringe runs round its far end, not along its sides.
  const free = local.filter((v) => v[0] > 0.5).map(place);
  return { outline, free, rays, tip: place([0.95, 0]) };
}

/** The tail fin in its own frame: its root at x 0, reaching back along -x. */
function tailLocal(
  kind: (typeof FISH_TAILS)[number],
  T: number,
  H: number,
  up: number,
  down: number,
): Vec[] {
  switch (kind) {
    case "none":
      return [];
    case "forked":
      return chain(
        [0.04 * T, up],
        [
          [
            [-0.55 * T, up + 0.25 * (H - up)],
            [-T, H],
          ],
          [
            [-0.62 * T, 0.32 * H],
            [-0.44 * T, 0],
          ],
          [
            [-0.62 * T, -0.32 * H],
            [-T, -H],
          ],
          [
            [-0.55 * T, down - 0.25 * (H + down)],
            [0.04 * T, down],
          ],
        ],
      );
    case "truncate":
      return chain(
        [0.04 * T, up],
        [
          [
            [-0.5 * T, up + 0.35 * (H - up)],
            [-T, 0.92 * H],
          ],
          [
            [-0.9 * T, 0],
            [-T, -0.92 * H],
          ],
          [
            [-0.5 * T, down - 0.35 * (0.92 * H + down)],
            [0.04 * T, down],
          ],
        ],
      );
    case "rounded":
      return chain(
        [0.04 * T, up],
        [
          [
            [-0.45 * T, 0.95 * H],
            [-0.85 * T, 0.62 * H],
          ],
          [
            [-1.08 * T, 0],
            [-0.85 * T, -0.62 * H],
          ],
          [
            [-0.45 * T, -0.95 * H],
            [0.04 * T, down],
          ],
        ],
      );
    case "lunate":
      return chain(
        [0.04 * T, up],
        [
          [
            [-0.42 * T, 0.38 * H],
            [-T, 1.12 * H],
          ],
          [
            [-0.58 * T, 0.22 * H],
            [-0.42 * T, 0],
          ],
          [
            [-0.58 * T, -0.22 * H],
            [-0.96 * T, -1.05 * H],
          ],
          [
            [-0.42 * T, -0.36 * H],
            [0.04 * T, down],
          ],
        ],
      );
    case "heterocercal":
      return chain(
        [0.04 * T, up],
        [
          [
            [-0.5 * T, 0.42 * H],
            [-1.15 * T, 1.05 * H],
          ],
          [
            [-1.0 * T, 0.6 * H],
            [-0.86 * T, 0.42 * H],
          ],
          [
            [-0.62 * T, 0.18 * H],
            [-0.42 * T, -0.05 * H],
          ],
          [
            [-0.5 * T, -0.4 * H],
            [-0.6 * T, -0.78 * H],
          ],
          [
            [-0.25 * T, -0.42 * H],
            [0.04 * T, down],
          ],
        ],
      );
  }
}

/** The tip of a tail fin in its own frame, where its anchor is. */
function tailTip(kind: (typeof FISH_TAILS)[number], T: number, H: number): Vec {
  return kind === "heterocercal"
    ? [-1.15 * T, 1.05 * H]
    : kind === "rounded"
      ? [-1.0 * T, 0]
      : [-T, kind === "lunate" ? 1.12 * H : kind === "truncate" ? 0.92 * H : H];
}

// ----- Solving --------------------------------------------------------------

/** What the moods and counts ask of the body, at this moment. */
interface Motion {
  /** The tail's swing, degrees from straight back: toward the viewer above 0. */
  readonly sweep: number;
  /** The swim's phase, 0 to 1, at rest on whole tailbeats. */
  readonly phase: number;
  /** How far the fins on the midline stand, 1 at rest. */
  readonly erect: number;
  readonly open: number;
  readonly flare: number;
  readonly tilt: number;
  readonly pectoral: number;
  readonly flee: number;
}

function motionOf(b: FishBuild): Motion {
  const { alert, flee, feed } = b.feeling;
  const phase = cycle(b.swim).phase;
  // Swimming, the tail swings either side of straight, further in flight.
  const swing = libm.sin(2 * Math.PI * phase);
  const sweep = (34 + 22 * flee) * swing;
  const bite = b.gulp === 0 ? 0 : libm.sin(Math.PI * cycle(b.gulp).phase);
  return {
    sweep,
    phase,
    // A shark's fins are stiff: they neither fold nor rise.
    erect: b.rays ? clamp(1 + 0.3 * alert - 0.62 * flee, 0.25, 1.4) : 1,
    open: clamp(b.open ?? 0.85 * feed + (feed > 0 ? 0.15 : 1) * bite),
    flare: clamp(b.flare ?? 0.7 * feed + 0.3 * bite),
    // Feeding tips the head down; a flatfish, seen from above, has no
    // pitch to show.
    tilt: b.tilt - (b.body === "flat" ? 0 : 9 * feed),
    // The pectoral fin's angle off straight back: spread when alert,
    // pressed when fleeing, held forward and out to brake when feeding.
    pectoral: 24 * alert - 14 * flee + 30 * feed,
    flee,
  };
}

/** The resolved drawing: every part's geometry, facing right, untilted. */
function solve(b: FishBuild) {
  const o = outlineOf(b);
  const mo = motionOf(b);
  const { S, D, hl } = o;
  const rayed = b.rays;
  const ripple =
    mo.phase === 0
      ? () => 0
      : (u: number) =>
          0.12 *
          libm.sin(Math.PI * mo.phase) *
          libm.sin(2 * Math.PI * (2 * mo.phase - u));
  // A fish with no tail fin swims by its anal fin alone: deeper waves,
  // and more of them, running back along it.
  const row5 = (u: number): number =>
    mo.phase === 0
      ? 0
      : 0.3 *
        libm.sin(Math.PI * mo.phase) *
        libm.sin(2 * Math.PI * (2 * mo.phase - 5 * u));
  const flat = b.body === "flat";
  // Midline fins, as each kind runs along the back.
  const dorsalH = b.q.dorsal * (0.32 * D + 0.07 * S) * mo.erect;
  const dorsals: { key: string; fin: Fin }[] = [];
  const rake = rayed ? 0.45 + 0.4 * (1 - mo.erect) : 0.4 + 0.4 * (1 - mo.erect);
  const stiffProfile = profile(
    [
      [0, 0],
      [0.5, 0.9],
      [0.56, 1],
      [0.64, 0.55],
      [0.82, 0.12],
      [1, 0],
    ],
    true,
  );
  if (b.dorsal === "single") {
    dorsals.push({
      key: "dorsalFin",
      fin: midFin(
        o,
        1,
        0.34,
        Math.min(0.34 + 0.26 * b.q.dorsalBase, 0.8),
        dorsalH,
        rayed
          ? profile([
              [0, 0],
              [0.16, 1],
              [0.55, 0.62],
              [1, 0.32],
            ])
          : stiffProfile,
        rake,
        rayed ? 11 : 0,
        ripple,
      ),
    });
  } else if (b.dorsal === "double") {
    dorsals.push({
      key: "dorsalFin",
      fin: midFin(
        o,
        1,
        0.3,
        0.3 + (rayed ? 0.18 : 0.17) * b.q.dorsalBase,
        dorsalH,
        rayed
          ? profile([
              [0, 0],
              [0.2, 1],
              [0.7, 0.75],
              [1, 0.1],
            ])
          : stiffProfile,
        rake,
        rayed ? 9 : 0,
        ripple,
      ),
    });
    // The second fin's size scales its height and its run along the back.
    const k = b.q.dorsal2;
    dorsals.push({
      key: "dorsalFin2",
      fin: midFin(
        o,
        1,
        rayed ? 0.54 : 0.74,
        rayed ? 0.74 - 0.2 * (1 - k) : Math.min(0.79 - 0.05 * (1 - k), 0.9),
        dorsalH * (rayed ? 0.7 : 0.22) * k,
        rayed
          ? profile([
              [0, 0],
              [0.15, 1],
              [0.8, 0.7],
              [1, 0.25],
            ])
          : stiffProfile,
        rake,
        rayed ? 9 : 0,
        ripple,
      ),
    });
  } else if (b.dorsal === "long") {
    dorsals.push({
      key: "dorsalFin",
      fin: midFin(
        o,
        1,
        flat ? 0.07 : 0.24,
        0.96,
        dorsalH * 0.55,
        profile([
          [0, 0],
          [0.08, 0.55],
          [0.55, 1],
          [0.9, 0.7],
          [1, 0.15],
        ]),
        rake * 0.5,
        rayed ? 30 : 0,
        ripple,
      ),
    });
  } else if (b.dorsal === "rear") {
    // Small and round, far back over the anal fin: a pufferfish's.
    dorsals.push({
      key: "dorsalFin",
      fin: midFin(
        o,
        1,
        0.72,
        Math.min(0.72 + 0.14 * b.q.dorsalBase, 0.94),
        dorsalH,
        ROUND_FIN,
        rake,
        9,
        ripple,
      ),
    });
  } else if (b.dorsal === "notched") {
    // Notched: a spiny front and a soft rear, a dip between them.
    dorsals.push({
      key: "dorsalFin",
      fin: midFin(
        o,
        1,
        0.27,
        0.86,
        dorsalH * 0.8,
        profile([
          [0, 0],
          [0.1, 0.68],
          [0.3, 0.72],
          [0.44, 0.4],
          [0.62, 1],
          [0.85, 0.85],
          [1, 0.25],
        ]),
        rake * 0.6,
        rayed ? 22 : 0,
        ripple,
      ),
    });
  }
  const adipose =
    b.adipose && b.dorsal !== "long"
      ? midFin(
          o,
          1,
          0.8,
          0.87,
          0.4 * (0.32 * D + 0.07 * S) * b.q.dorsal,
          profile([
            [0, 0],
            [0.45, 0.75],
            [0.75, 1],
            [1, 0.25],
          ]),
          0.5,
          0,
        )
      : null;
  const analH = b.q.anal * (0.26 * D + 0.05 * S) * mo.erect;
  const analFin =
    b.anal === "none"
      ? null
      : b.anal === "long"
        ? midFin(
            o,
            -1,
            flat
              ? 0.22
              : b.q.analBase === 1
                ? 0.4
                : Math.max(0.12, 0.96 - 0.56 * b.q.analBase),
            b.tail === "none" ? 0.995 : 0.96,
            ((flat ? dorsalH * 0.55 : analH * 0.6) / mo.erect) * mo.erect,
            profile([
              [0, 0],
              [0.08, 0.55],
              [0.5, 1],
              [0.9, 0.7],
              [1, 0.15],
            ]),
            rake * 0.5,
            rayed ? (b.tail === "none" ? 60 : 26) : 0,
            b.tail === "none" ? row5 : (u) => -ripple(u),
          )
        : midFin(
            o,
            -1,
            rayed ? 0.66 : 0.77,
            rayed ? 0.82 : 0.82,
            analH * (rayed ? 1 : 0.4),
            rayed
              ? profile([
                  [0, 0],
                  [0.2, 1],
                  [0.7, 0.7],
                  [1, 0.3],
                ])
              : stiffProfile,
            rake,
            rayed ? 9 : 0,
            (u) => -ripple(u),
          );
  // The tail fin, foreshortened as it swings toward or away from you.
  const up = top(o, 1) - 0.01;
  const down = bottom(o, 1) + 0.01;
  const T = b.q.tail * o.s.tail * S;
  const H = b.q.tail * Math.max(o.s.fan * D, 0.085 * S);
  // The fin turns further than the stalk that carries it.
  const squash = Math.max(0.42, libm.cos((1.5 * mo.sweep * Math.PI) / 180));
  const root: Vec = [X(o, 1), 0];
  const placeTail = (v: Vec): Vec => [root[0] + v[0] * squash, v[1]];
  const tailPts =
    b.tail === "none" ? [] : tailLocal(b.tail, T, H, up, down).map(placeTail);
  const tailRays: [Vec, Vec][] = [];
  if (rayed && b.tail !== "none") {
    const n = 9;
    for (let i = 1; i < n; i++) {
      const k = i / n;
      const y0 = lerp(up, down, k);
      // Toward the edge, between the root and the outline.
      let best = tailPts[0]!;
      let bestD = Infinity;
      const aim: Vec = placeTail([-1.2 * T, lerp(H, -H, k) * 1.1]);
      for (const p of tailPts) {
        const d = Math.hypot(p[0] - aim[0], p[1] - aim[1]);
        if (d < bestD && p[0] < root[0] - 0.4 * T * squash) {
          best = p;
          bestD = d;
        }
      }
      tailRays.push([
        [root[0] - 0.02, y0 * 0.9],
        [lerp(root[0], best[0], 0.94), lerp(y0, best[1], 0.94)],
      ]);
    }
  }
  const tailFin: Fin = {
    outline: tailPts,
    free: tailPts,
    rays: tailRays,
    tip: b.tail === "none" ? root : placeTail(tailTip(b.tail, T, H)),
  };
  // Paired fins: the pectoral behind the gill cover, low on the side;
  // the pelvic on the belly.
  const pecT = hl + (rayed ? 0.03 : 0.06);
  const pecRoot: Vec = [
    X(o, pecT),
    mid(o, pecT) -
      (rayed ? (flat ? 0.15 : 0.35) : 0.62) * (mid(o, pecT) - bottom(o, pecT)),
  ];
  const row =
    mo.phase === 0 ? 0 : (rayed ? 16 : 4) * libm.sin(2 * Math.PI * mo.phase);
  const pecAngle = rayed
    ? 196 + mo.pectoral + row
    : 232 + 0.3 * mo.pectoral + row;
  const pecLen =
    b.q.pectoral *
    (rayed ? 0.15 * S : 0.21 * S) *
    (flat ? 0.7 : 1) *
    (1 - 0.18 * b.feeling.flee);
  const pectoral = pairedFin(pecRoot, pecAngle, pecLen, rayed, rayed ? 1 : 1);
  const pelT = b.pelvic === "chest" ? hl + 0.06 : rayed ? 0.5 : 0.62;
  const pelvic =
    b.pelvic === "none"
      ? null
      : pairedFin(
          [X(o, pelT), bottom(o, pelT) + 0.04 * D + 0.01],
          rayed ? 222 + 0.4 * mo.pectoral + row * 0.5 : 218,
          b.q.pelvic * (rayed ? 0.085 : 0.1) * S * (flat ? 0.6 : 1),
          rayed,
          rayed ? 1.5 : 0.8,
        );
  // A tuna's finlets: little fins, each a fan swept back, in a row
  // above and below the stalk between the last fins and the tail.
  const finlets: { key: string; fin: Fin }[] = [];
  for (const side of [1, -1] as const) {
    for (let i = 0; i < b.finlets; i++) {
      const t = 0.8 + (0.135 * (i + 0.5)) / b.finlets;
      const half = 0.135 / b.finlets / 2;
      finlets.push({
        key: `${side > 0 ? "top" : "bottom"}${i}`,
        fin: midFin(
          o,
          side,
          t - half * 0.9,
          t + half * 0.9,
          0.09 * D + 0.016 * S,
          profile([
            [0, 0],
            [0.25, 1],
            [1, 0.15],
          ]),
          0.45,
          0,
        ),
      });
    }
  }
  return {
    b,
    o,
    mo,
    dorsals,
    adipose,
    finlets,
    analFin,
    tailFin,
    pectoral,
    pelvic,
    sweep: mo.sweep,
  };
}

type Solved = ReturnType<typeof solve>;

// ----- The head ---------------------------------------------------------------

/** Where the eyes are: one, or a flatfish's two on its upper side. */
function eyesOf(r: Solved): { at: Vec; r: number }[] {
  const { o, b } = r;
  const R = clamp(0.072 * o.S * o.hl * b.q.eye * 2.2, 0.02, 0.6);
  const place = (t: number, k: number): Vec => [
    X(o, t),
    mid(o, t) + k * (top(o, t) - mid(o, t)),
  ];
  if (b.body === "flat") {
    return [
      { at: place(o.hl * 0.36, 0.3), r: R * 0.9 },
      { at: place(o.hl * 0.55, 0.62), r: R * 0.9 },
    ];
  }
  if (b.hammer) {
    const { eye, r: round } = hammerEnd(r);
    return [{ at: eye, r: round }];
  }
  const t = o.hl * (b.mouthAt === "under" ? 0.42 : 0.36);
  const k = b.mouthAt === "under" ? 0.12 : b.mouthAt === "upright" ? 0.6 : 0.32;
  const at = place(t, k);
  // An eye never bulges past the outline.
  const room = Math.min(top(o, t) - at[1], at[1] - bottom(o, t)) * 0.7;
  return [{ at, r: Math.min(R, room) }];
}

/** The near end of a hammerhead's head, seen from the side. */
const hammerEnd = (r: Solved) =>
  drawHammerEnd(
    frameOf(r.o),
    tonesOf(r.b.colors.back ?? r.b.colors.flank).base,
    inkOn(r.b.colors.flank),
    r.b.outline,
  );

/** The mouth: its front, where it hinges, and the lower jaw's depth. */
function mouthOf(r: Solved): { front: Vec; hinge: Vec; jaw: number } {
  const { o, b } = r;
  if (b.mouthAt === "upright") {
    const u = uprightOf(frameOf(o), r.mo.open);
    return { front: u.lip, hinge: u.hinge, jaw: 0 };
  }
  const len = 0.075 * o.S * b.q.mouth * (o.hl / 0.26);
  if (b.mouthAt === "under") {
    const t = ((0.11 * o.hl) / 0.26) * 0.9;
    const front: Vec = [X(o, t), bottom(o, t) + 0.05 * o.D];
    return {
      front,
      hinge: [front[0] - len * 1.2, front[1] - 0.18 * len],
      jaw: 0.35 * len,
    };
  }
  const front: Vec = [
    X(o, 0) - 0.01,
    rise(o, 0) - (b.mouthAt === "up" ? 0 : 0.03 * o.D),
  ];
  const lift = b.mouthAt === "up" ? 0.5 : -0.22;
  return {
    front,
    hinge: [front[0] - len, front[1] + lift * len],
    jaw: 0.4 * len,
  };
}

function drawEye(r: Solved, i: number, at: Vec, R: number): Element {
  const { colors } = r.b;
  const dark = isDark(colors.iris);
  // A black eye, a shark's, is ringed a little paler, or only its glint
  // shows on a dark body.
  return group({ key: i === 0 ? "eye" : "eyeUpper", at }, [
    circle(R, {
      key: "iris",
      fill: colors.iris,
      stroke: dark
        ? mix(colors.flank, "#e8e0d4", 0.25)
        : toned(colors.iris, -0.3),
      width: 0,
      pen: PEN,
    }),
    ...(dark
      ? []
      : [
          circle(R * 0.58, {
            key: "pupil",
            at: [R * 0.06, 0],
            fill: DARK,
            stroke: null,
          }),
        ]),
    circle(R * 0.22, {
      key: "glint",
      at: [R * 0.3, R * 0.3],
      fill: SCLERA,
      stroke: null,
    }),
  ]);
}

/**
 * The gill cover: its back edge from the nape to the throat, its front
 * where the cheek begins, and, flared, the line the red gills show to.
 */
function gillCover(r: Solved): {
  rear: Vec[];
  front: Vec[];
  behind: Vec[] | null;
} {
  const { o, mo } = r;
  const t = o.hl;
  const edge = (k: number, back: number): Vec => {
    // k from 1 (the nape) to -1 (the throat).
    const tt = t * (1 - 0.16 * k * k) + back;
    return [
      X(o, tt),
      k >= 0
        ? mid(o, tt) + k * 0.78 * (top(o, tt) - mid(o, tt))
        : mid(o, tt) + k * 0.86 * (mid(o, tt) - bottom(o, tt)),
    ];
  };
  // A pufferfish's opening is a short slit by the fin.
  const far = r.b.puffs ? 0.34 : 1;
  const ks = Array.from({ length: 17 }, (_, i) => far * (1 - i / 8));
  const gap = 0.05 * mo.flare;
  return {
    rear: ks.map((k) => edge(k, gap * (1 - k * k) * 0.6)),
    front: ks.map((k) => edge(k, -0.32 * o.hl)),
    behind:
      mo.flare > 0.02
        ? ks.map((k) => edge(k, gap * (1 - k * k) * 1.25 + 0.004))
        : null,
  };
}

function drawHead(r: Solved, ink: string): Element {
  const { o, b, mo } = r;
  const fill = painted(b.outline);
  const out: Element[] = [];
  // The head's own region, for a label to point at: the body's outline
  // to the back of the gill cover, unseen.
  out.push(
    polygon(bodyPoints(o, o.hl), {
      key: "shape",
      fill: b.colors.flank,
      stroke: null,
      opacity: 0,
    }),
  );
  if (b.gills === "cover" && !b.section) {
    // The gill cover's back edge, a curve from the nape to the throat;
    // flared, it stands off the body and shows the red gills behind it.
    const g = gillCover(r);
    const parts: Element[] = [];
    if (g.behind !== null) {
      parts.push(
        polygon([...g.rear, ...g.behind.slice().reverse()], {
          key: "gills",
          fill: GILL,
          stroke: null,
        }),
      );
    }
    parts.push(
      path(P.smooth(g.rear, false), {
        key: "edge",
        color: ink,
        width: 0,
        pen: PEN * 1.6,
        cap: "round",
      }),
    );
    out.push(group({ key: "gillCover" }, parts));
  } else if (!b.section) {
    // Five slits behind the head, wider as the fish takes water in. Cut
    // open, their insides show instead, the gill arches (fish-cut.ts).
    const slits: Element[] = [];
    for (const [i, t] of slitsAlong(o).entries()) {
      const hi = mid(o, t) + 0.32 * (top(o, t) - mid(o, t));
      const lo = mid(o, t) - (0.55 - 0.04 * i) * (mid(o, t) - bottom(o, t));
      slits.push(
        curve(
          [
            [X(o, t) + 0.01, hi],
            [X(o, t) - 0.02, (hi + lo) / 2],
            [X(o, t) + 0.005, lo],
          ],
          {
            key: `slit${i}`,
            color: ink,
            width: 0,
            pen: PEN * (1.4 + 1.6 * mo.flare),
            cap: "round",
          },
        ),
      );
    }
    out.push(group({ key: "gillSlits" }, slits));
  }
  // The mouth: a line closed, the lower jaw dropping about its hinge as
  // it opens.
  const m = mouthOf(r);
  const gape = 50 * mo.open;
  // Opening, the jaws push forward, as a fish's do when it bites or
  // sucks in its food.
  const reach: Vec = [
    (m.front[0] - m.hinge[0]) * 0.3 * mo.open,
    (m.front[1] - m.hinge[1]) * 0.3 * mo.open,
  ];
  const lip: Vec = [m.front[0] + reach[0], m.front[1] + reach[1]];
  const rot = (v: Vec): Vec => {
    const a = (-gape * Math.PI) / 180;
    const d: Vec = [v[0] - m.hinge[0], v[1] - m.hinge[1]];
    return [
      m.hinge[0] + d[0] * libm.cos(a) - d[1] * libm.sin(a),
      m.hinge[1] + d[0] * libm.sin(a) + d[1] * libm.cos(a),
    ];
  };
  const mouth: Element[] = [];
  if (mo.open > 0.02) {
    const lowerTip = rot(lip);
    const chin = rot([
      m.front[0] - 0.15 * (m.front[0] - m.hinge[0]),
      m.front[1] - m.jaw,
    ]);
    const throat = rot([m.hinge[0], m.hinge[1] - m.jaw * 0.8]);
    mouth.push(
      polygon([m.hinge, lip, lowerTip], {
        key: "gape",
        fill: GAPE,
        stroke: null,
      }),
      polygon([lowerTip, chin, throat, m.hinge], {
        key: "jaw",
        ...fill(bodyTone(b.colors.belly ?? b.colors.flank)),
      }),
    );
    if (b.teeth) {
      const teeth: Element[] = [];
      const n = 7;
      for (let i = 0; i < n; i++) {
        const k0 = 0.12 + (0.8 * i) / n;
        const k1 = k0 + 0.8 / n;
        const along = (a: Vec, z: Vec, k: number): Vec => [
          lerp(a[0], z[0], k),
          lerp(a[1], z[1], k),
        ];
        const u0 = along(lip, m.hinge, k0);
        const u1 = along(lip, m.hinge, k1);
        const tl = 0.32 * Math.hypot(u1[0] - u0[0], u1[1] - u0[1]) * 2.2;
        teeth.push(
          polygon(
            [u0, u1, [(u0[0] + u1[0]) / 2, (u0[1] + u1[1]) / 2 - tl * mo.open]],
            { key: `upper${i}`, fill: TOOTH, stroke: null },
          ),
        );
        const l0 = along(lowerTip, m.hinge, k0);
        const l1 = along(lowerTip, m.hinge, k1);
        teeth.push(
          polygon(
            [
              l0,
              l1,
              [(l0[0] + l1[0]) / 2, (l0[1] + l1[1]) / 2 + tl * 0.8 * mo.open],
            ],
            { key: `lower${i}`, fill: TOOTH, stroke: null },
          ),
        );
      }
      mouth.push(group({ key: "teeth" }, teeth));
    }
  }
  const kype = b.look?.kype ?? 0;
  if (kype > 0.02) {
    // The lower jaw's tip grown up into a hook, in front of the upper.
    const j = m.jaw * kype;
    const back = mo.open > 0.02 ? -0.6 : -1.5;
    const at = (x: number, y: number): Vec => {
      const v: Vec = [m.front[0] + x * j, m.front[1] + y * j];
      return mo.open > 0.02 ? rot(v) : v;
    };
    mouth.push(
      polygon(
        [
          ...chain(at(back, -0.8), [
            [at(-0.3, -0.95), at(0.28, -0.35)],
            [at(0.62, 0.1), at(0.3, 0.62)],
            [at(0.12, 0.6), at(0.08, 0.3)],
            [at(0, 0.05), at(-0.25, -0.02)],
          ]),
          at(back, -0.1),
        ],
        {
          key: "kype",
          ...fill(toned(bodyTone(b.colors.belly ?? b.colors.flank), -0.04)),
        },
      ),
    );
  }
  mouth.push(
    path(P.polyline([lip, m.hinge]), {
      key: "lip",
      color: ink,
      width: 0,
      pen: PEN * 1.8,
      cap: "round",
    }),
  );
  if (b.mouthAt === "upright") {
    out.push(
      drawUpright(
        uprightOf(frameOf(o), mo.open),
        o.S,
        bodyTone(b.colors.flank),
        ink,
        b.outline,
      ),
    );
  } else if (b.beak) {
    out.push(
      group({ key: "mouth" }, [drawBeak([X(o, 0), rise(o, 0)], o.S, mo.open)]),
    );
  } else {
    out.push(group({ key: "mouth" }, mouth));
  }
  if (b.section && !b.electric && b.insides === undefined) {
    // The jaws' cartilage, cut: the upper jaw over the lip, the lower
    // under it, dropping with it.
    const j = m.jaw;
    const lower = mo.open > 0.02 ? rot(lip) : lip;
    const down = (v: Vec): Vec => (mo.open > 0.02 ? rot(v) : v);
    out.push(
      group({ key: "jaws" }, [
        polygon(
          [
            [lip[0], lip[1] + 0.05 * j],
            [m.hinge[0], m.hinge[1] + 0.05 * j],
            [m.hinge[0] + 0.1 * j, m.hinge[1] + 0.5 * j],
            [lip[0] - 0.3 * j, lip[1] + 0.3 * j],
          ],
          { key: "upper", fill: CUT.cartilage, stroke: null },
        ),
        polygon(
          [
            [lower[0], lower[1] - 0.05 * j],
            down([m.hinge[0], m.hinge[1] - 0.05 * j]),
            down([m.hinge[0] + 0.1 * j, m.hinge[1] - 0.55 * j]),
            down([lip[0] - 0.3 * j, lip[1] - 0.35 * j]),
          ],
          { key: "lower", fill: CUT.cartilage, stroke: null },
        ),
      ]),
    );
  } else if (b.ampullae) {
    // The pores of the ampullae of Lorenzini, strewn over the snout
    // above and below, never on the eye.
    const eyes = eyesOf(r);
    const R = 0.0032 * o.S;
    const pores: Element[] = [];
    for (let i = 0; pores.length < 26 && i < 80; i++) {
      const u = (0.5 + i * 0.7548776662) % 1;
      const v = (0.5 + i * 0.569840291) % 1;
      const t = lerp(0.02, o.hl * 0.62, u);
      const k = lerp(-0.85, 0.85, v);
      const at: Vec = [
        X(o, t),
        k >= 0
          ? mid(o, t) + k * (top(o, t) - mid(o, t))
          : mid(o, t) + k * (mid(o, t) - bottom(o, t)),
      ];
      if (
        eyes.some(
          (e) => Math.hypot(at[0] - e.at[0], at[1] - e.at[1]) < e.r * 1.6,
        ) ||
        Math.hypot(at[0] - m.hinge[0], at[1] - m.hinge[1]) < 0.02 * o.S
      ) {
        continue;
      }
      pores.push(
        circle(R, {
          key: `pore${pores.length}`,
          at,
          fill: toned(b.colors.flank, -0.24),
          stroke: null,
        }),
      );
    }
    out.push(group({ key: "ampullae" }, pores));
  }
  if (b.barbels) {
    const at = m.hinge;
    const L = 0.1 * o.S;
    out.push(
      group({ key: "barbels" }, [
        curve(
          [
            [m.front[0] - 0.01, m.front[1] - 0.005],
            [m.front[0] - 0.02 * L, m.front[1] - 0.5 * L],
            [m.front[0] - 0.3 * L, m.front[1] - 0.95 * L],
          ],
          { key: "front", color: ink, width: 0, pen: PEN * 1.8, cap: "round" },
        ),
        curve(
          [
            at,
            [at[0] - 0.25 * L, at[1] - 0.45 * L],
            [at[0] - 0.65 * L, at[1] - 0.7 * L],
          ],
          { key: "back", color: ink, width: 0, pen: PEN * 1.8, cap: "round" },
        ),
      ]),
    );
  }
  if (b.hammer) {
    out.push(hammerEnd(r).part);
  }
  eyesOf(r).forEach((e, i) => out.push(drawEye(r, i, e.at, e.r)));
  if (b.lure !== null) {
    out.push(
      drawLure(frameOf(o), tonesOf(b.colors.flank).base, b.lure, b.glow, b.jig),
    );
  }
  return group({ key: "head" }, out);
}

/** Where the five gill slits are, a share along the body. */
function slitsAlong(o: Outline): number[] {
  return [0, 1, 2, 3, 4].map((i) => o.hl * (0.92 + 0.11 * i));
}

/** What a cut draws inside the body, and behind it: a bony fish's or a shark's. */
function cutOf(r: Solved): { inside: Element[]; tail: Element | null } {
  const { b, o } = r;
  if (b.insides === undefined) {
    return sectionOf(cutFrame(r));
  }
  // The vent is just before the anal fin.
  const fin = r.analFin?.outline.map((p) => p[0]);
  const vent =
    fin === undefined ? 0.66 : (o.nose - Math.max(...fin)) / o.S - 0.012;
  return { inside: bonySectionOf(cutFrame(r), vent, b.insides), tail: null };
}

/** The body as the cut sees it (fish-cut.ts). */
function cutFrame(r: Solved): CutFrame {
  const { o, b } = r;
  const at = (t: number, k: number): Vec => [
    X(o, t),
    k >= 0
      ? mid(o, t) + k * (top(o, t) - mid(o, t))
      : mid(o, t) + k * (mid(o, t) - bottom(o, t)),
  ];
  return {
    S: o.S,
    D: o.D,
    hl: o.hl,
    at,
    face: bodyPoints({ ...o, D: o.D * 0.93 }),
    slits: slitsAlong(o),
    pelvic: b.pelvic === "chest" || b.rays ? 0.6 : 0.62,
    root: at(1, 0.08),
    tip: r.tailFin.tip,
  };
}

/** A spine before each dorsal fin, along its leading edge. */
function spinesOf(r: Solved, color: string): Element {
  const { o } = r;
  const ivory = mix(color, "#f1ece0", 0.7);
  return group(
    { key: "spines" },
    r.dorsals.map(({ fin }, i) => {
      const base = fin.outline[fin.outline.length - 1]!;
      const lead = fin.outline[12]!;
      const tip: Vec = [
        lerp(base[0], lead[0], 0.95) + 0.012 * o.S,
        lerp(base[1], lead[1], 0.95),
      ];
      const w = 0.008 * o.S;
      return polygon(
        [[base[0] + w, base[1]], tip, [base[0] - 0.6 * w, base[1] - 0.01]],
        { key: `spine${i}`, fill: ivory, stroke: null },
      );
    }),
  );
}

// ----- Drawing ----------------------------------------------------------------

/** A fin drawn: its fill, its rays and its fringe. */
function drawFin(
  r: Solved,
  key: string,
  fin: Fin,
  color: string,
  opts: { readonly fringe?: boolean } = {},
): Element {
  const { b } = r;
  const fringe = opts.fringe === false ? null : b.colors.fringe;
  const d = P.polyline(fin.outline, true);
  const out: Element[] = [
    path(d, { key: "fin", ...painted(b.outline)(color) }),
  ];
  fin.rays.forEach(([a, z], i) =>
    out.push(
      line(a, z, {
        key: `ray${i}`,
        color: toned(color, isDark(color) ? 0.1 : -0.13, 0.01),
        width: 0,
        pen: PEN * 0.8,
        cap: "round",
      }),
    ),
  );
  if (fringe !== null && b.outline === undefined) {
    out.push(
      path(P.polyline(fin.free), {
        key: "fringe",
        color: fringe,
        width: 0,
        pen: PEN * 2.2,
        join: "round",
        cap: "round",
      }),
    );
  }
  return group({ key }, out);
}

/** The bars, stripes or spots on the body, inside its outline. */
function markingsOf(r: Solved): Element[] {
  const { o, b } = r;
  const { accent, fringe } = b.colors;
  const n = b.marks;
  const out: Element[] = [];
  if (b.markings === "bars") {
    for (let i = 0; i < n; i++) {
      const t =
        n === 1 ? 0.5 : o.hl * 0.8 + ((0.93 - o.hl * 0.8) * i) / (n - 1);
      const w = (0.035 + 0.05 * fullness(o, t)) * o.S * b.q.marks;
      // Each bar bows toward the head at its middle.
      const bow = 0.35 * w;
      const ys = Array.from({ length: 13 }, (_, j) => -1.15 + (2.3 * j) / 12);
      const at = (y: number, dx: number): Vec => {
        const k = y;
        const yy =
          k >= 0
            ? mid(o, t) + k * (top(o, t) - mid(o, t))
            : mid(o, t) + k * (mid(o, t) - bottom(o, t));
        return [X(o, t) + dx + bow * (1 - Math.min(1, k * k)), yy];
      };
      const front = ys.map((y) => at(y, w / 2));
      const back = ys.map((y) => at(y, -w / 2));
      out.push(
        polygon([...front, ...back.slice().reverse()], {
          key: `bar${i}`,
          fill: accent,
          stroke: null,
        }),
      );
      if (fringe !== null) {
        for (const [side, pts] of [
          ["Front", front],
          ["Back", back],
        ] as const) {
          out.push(
            path(P.polyline(pts), {
              key: `bar${i}${side}`,
              color: fringe,
              width: 0,
              pen: PEN * 2,
            }),
          );
        }
      }
    }
  } else if (b.markings === "stripes") {
    for (let i = 0; i < n; i++) {
      const k = 0.85 - (1.6 * (i + 0.5)) / n;
      const lo = k - 0.09 * b.q.marks;
      const hi = k + 0.09 * b.q.marks;
      out.push(
        polygon(band(o, lo, hi, o.hl * 0.9, 1), {
          key: `stripe${i}`,
          fill: accent,
          stroke: null,
        }),
      );
    }
  } else if (b.markings === "spots") {
    // Spots strewn over the flank above the belly, never on the eye, at
    // a size that keeps their share of the flank as their number grows.
    const lowest = b.colors.belly === null ? -0.85 : -0.25;
    const eyes = eyesOf(r);
    const R = 0.075 * Math.sqrt((o.S * o.D) / n) * b.q.marks;
    let placed = 0;
    for (let i = 0; placed < n && i < n * 6; i++) {
      // The plastic number's sequence, which strews points evenly.
      const u = (0.5 + i * 0.7548776662) % 1;
      const v = (0.5 + i * 0.569840291) % 1;
      const t = lerp(o.hl * 0.55, 0.95, u);
      const k = lerp(lowest, 0.85, v);
      const at: Vec = [
        X(o, t),
        k >= 0
          ? mid(o, t) + k * (top(o, t) - mid(o, t))
          : mid(o, t) + k * (mid(o, t) - bottom(o, t)),
      ];
      const half = top(o, t) - mid(o, t);
      const rr = Math.min(R, 0.45 * half + 0.01);
      if (
        eyes.some(
          (e) => Math.hypot(at[0] - e.at[0], at[1] - e.at[1]) < e.r + rr * 1.6,
        )
      ) {
        continue;
      }
      out.push(
        circle(rr, { key: `spot${placed}`, at, fill: accent, stroke: null }),
      );
      placed++;
    }
  }
  return out;
}

/**
 * The wake a fleeing fish leaves: short streaks of disturbed water just
 * behind its tail and within the tail's height, as long as its flight
 * is urgent. They are drawn, so labels keep off them; kept short and
 * close, they do not take a side of the figure from its labels.
 */
function wakeOf(r: Solved): Element {
  const { o, mo, b } = r;
  const tail = b.tail === "none" ? [at1(o)] : r.tailFin.outline;
  const x0 = Math.min(...tail.map((p) => p[0])) - 0.03 * o.S;
  const H = Math.max(0.3 * o.D, ...tail.map((p) => Math.abs(p[1])));
  const out: Element[] = [];
  [-0.4, 0, 0.4].forEach((k, i) => {
    const L = (0.07 + 0.04 * (1 - Math.abs(k))) * o.S * mo.flee;
    const y = k * H;
    out.push(
      curve(
        [
          [x0 - 0.02 * i * o.S * (1 - Math.abs(k)), y],
          [x0 - L * 0.5, y + 0.02 * k * o.S],
          [x0 - L, y + 0.05 * k * o.S],
        ],
        {
          key: `streak${i}`,
          color: "#9db3c2",
          width: 0,
          pen: PEN * 2.4,
          cap: "round",
          opacity: 0.75 * mo.flee,
        },
      ),
    );
  });
  return group({ key: "wake" }, out);
}

/** A small fin, round at its edge. */
const ROUND_FIN = profile([
  [0, 0],
  [0.3, 0.9],
  [0.55, 1],
  [0.85, 0.7],
  [1, 0.1],
]);

/** The root of the tail, where a fish with no tail fin ends. */
const at1 = (o: Outline): Vec => [X(o, 1), 0];

/** The drawing of a build, its outermost group keyed `rootKey`. */
export function drawFish(b: FishBuild, rootKey = "fish"): Element[] {
  if (b.body === "disc") {
    const d = drawDisc(b);
    return placed(b, rootKey, d.tilt, d.parts);
  }
  if (b.close === "organ") {
    return placed(b, rootKey, 0, drawCells(b.shock, b.outline));
  }
  if (b.view !== "side") {
    return placed(b, rootKey, b.tilt, drawTop(b));
  }
  const r = solve(b);
  const { o, mo } = r;
  const c = b.colors;
  const fill = painted(b.outline);
  const tones = tonesOf(c.flank);
  const flank = tones.base;
  const ink = inkOn(flank);
  const finTones = tonesOf(c.fins);
  const out: Element[] = [];
  // Behind the body: the fins on its midline and the tail fin, their
  // roots under its outline. The tail is lit as it swings toward you
  // and shaded as it swings away.
  for (const { key, fin } of r.dorsals) {
    out.push(drawFin(r, key, fin, finTones.base));
  }
  if (b.spines) {
    out.push(spinesOf(r, finTones.base));
  }
  if (r.adipose !== null) {
    out.push(drawFin(r, "adiposeFin", r.adipose, flank));
  }
  if (r.finlets.length > 0) {
    out.push(
      group(
        { key: "finlets" },
        r.finlets.map(({ key, fin }) => drawFin(r, key, fin, c.accent)),
      ),
    );
  }
  if (r.analFin !== null) {
    out.push(drawFin(r, "analFin", r.analFin, finTones.base));
  }
  const swing = libm.sin((r.sweep * Math.PI) / 180);
  if (b.tail !== "none") {
    out.push(
      drawFin(
        r,
        "tailFin",
        r.tailFin,
        swing >= 0
          ? mix(finTones.base, finTones.lit, swing)
          : mix(finTones.base, finTones.shade, -swing),
      ),
    );
  }
  if (b.electric) {
    out.unshift(...drawField(frameOf(o), b.shock));
  }
  // Cut down the middle, the near paired fins are cut away with the
  // near side: their far fellows show behind the body.
  const cut = b.section && !b.electric ? cutOf(r) : null;
  if (cut !== null) {
    if (cut.tail !== null) {
      out.push(cut.tail);
    }
    if (r.pelvic !== null) {
      out.push(drawFin(r, "pelvicFin", r.pelvic, finTones.base));
    }
    out.push(
      drawFin(r, "pectoralFin", r.pectoral, finTones.base, { fringe: false }),
    );
  }
  if (b.stage !== undefined && b.stage < 2 && b.young !== undefined) {
    out.push(yolkOf(r, b.young.eggColor, 2 - Math.max(1, b.stage)));
  }
  // The body: its flank, a darker back and a paler belly, each a step
  // softened where it meets the flank, and its markings, inside it.
  const outline = skinOf(b, o, mo.open);
  const shape = P.polyline(outline, true);
  const inset = b.outline === undefined ? 0 : INTERIOR / 2;
  const inside: Element[] = [];
  if (c.back !== null) {
    const back = bodyTone(c.back);
    inside.push(
      polygon(band(o, 0.12, 1.3), {
        key: "backSoft",
        fill: mix(back, flank, 0.5),
        stroke: null,
      }),
      polygon(band(o, 0.32, 1.3), { key: "back", fill: back, stroke: null }),
    );
  }
  if (c.belly !== null) {
    const belly = bodyTone(c.belly);
    inside.push(
      polygon(band(o, -1.3, -0.3), {
        key: "bellySoft",
        fill: mix(belly, flank, 0.5),
        stroke: null,
      }),
      polygon(band(o, -1.3, -0.48), {
        key: "underside",
        fill: belly,
        stroke: null,
      }),
    );
  }
  if (b.gills === "cover" && cut === null) {
    // The gill cover's plate, a shade lighter, under the markings.
    const g = gillCover(r);
    inside.push(
      polygon([...g.front, ...g.rear.slice().reverse()], {
        key: "gillPlate",
        fill: toned(flank, 0.035),
        stroke: null,
        opacity: 0.55,
      }),
    );
  }
  const marked = b.look?.marked ?? 1;
  if (marked > 0.01) {
    inside.push(
      ...markingsOf(r).map((e) =>
        marked < 0.99 ? { ...e, opacity: marked } : e,
      ),
    );
  }
  inside.push(...youngMarks(r));
  if (cut !== null) {
    inside.push(group({ key: "cut" }, cut.inside));
  }
  if (b.electric && b.section) {
    inside.push(
      drawOrgans(frameOf(o), b.shock, mix(flank, "#e9cdbd", 0.82), b.outline),
    );
  }
  const within =
    inset === 0
      ? shape
      : P.polyline(skinOf(b, { ...o, D: o.D - inset }, mo.open), true);
  out.push(
    group({ key: "body" }, [
      path(shape, { key: "shape", ...fill(flank) }),
      ...(b.outline === undefined && isDark(c.back ?? c.flank)
        ? [
            litBand(
              "bodyLight",
              "shape",
              shape,
              {},
              tonesOf(c.back ?? c.flank),
              0.18 * o.D,
            ),
          ]
        : []),
      group({ key: "colors", clip: within }, inside),
    ]),
  );
  // The lateral line is a part on the body, as the gill cover is, not
  // one of its tones: drawn over it, in the same outline.
  if (
    b.lateralLine &&
    !(b.section && (b.electric || b.insides !== undefined))
  ) {
    const along = ts(30, o.hl * 1.02, 0.99);
    out.push(
      group({ key: "lateralLine", clip: within }, [
        path(
          P.smooth(
            along.map((t): Vec => [
              X(o, t),
              mid(o, t) + (0.42 - 0.22 * t) * (top(o, t) - mid(o, t)),
            ]),
            false,
          ),
          {
            key: "line",
            color: toned(flank, isDark(flank) ? 0.12 : -0.16, 0.01),
            width: 0,
            pen: PEN * 1.1,
            cap: "round",
          },
        ),
      ]),
    );
  }
  if (r.pelvic !== null && cut === null) {
    out.push(drawFin(r, "pelvicFin", r.pelvic, finTones.lit));
  }
  out.push(drawHead(r, ink));
  if (b.coat) {
    const keep = [
      ...eyesOf(r).map((e) => ({ at: e.at, r: e.r * 1.5 })),
      { at: r.pectoral.outline[0]!, r: 0.035 * o.S },
      { at: [X(o, 0), rise(o, 0)] as Vec, r: 0.075 * o.S },
    ];
    out.push(
      drawCoat(
        frameOf(o),
        b.puff,
        mix(bodyTone(b.colors.belly ?? flank), "#fffaf0", 0.45),
        b.outline,
        (p) =>
          keep.some((k) => Math.hypot(p[0] - k.at[0], p[1] - k.at[1]) < k.r),
      ),
    );
  }
  // No fringe on the pectoral: over the flank, a dark rim round its end
  // reads as a hook drawn on the body.
  if (cut === null) {
    out.push(
      drawFin(r, "pectoralFin", r.pectoral, finTones.lit, { fringe: false }),
    );
  }
  if (mo.flee > 0.02) {
    out.push(wakeOf(r));
  }
  return placed(b, rootKey, mo.tilt, stagedParts(b, out));
}

/** A young fish's marks: dark bars along its side, and red spots between. */
function youngMarks(r: Solved): Element[] {
  const { o, b } = r;
  if (b.look === undefined || b.young === undefined) {
    return [];
  }
  const { barred, red, flank } = b.look;
  const n = b.young.bars;
  const at = (i: number): number =>
    o.hl * 1.12 + ((0.94 - o.hl * 1.12) * i) / (n - 1);
  const shown = (key: string, share: number, els: Element[]): Element[] =>
    share < 0.01
      ? []
      : [group({ key, ...(share < 0.99 ? { opacity: share } : {}) }, els)];
  return [
    ...shown(
      "parrMarks",
      barred,
      Array.from({ length: n }, (_, i) => {
        const t = at(i);
        const h = top(o, t) - bottom(o, t);
        return ellipse(0.019 * o.S, 0.31 * h, {
          key: `mark${i}`,
          at: [X(o, t), mid(o, t) + 0.05 * h],
          fill: toned(flank, -0.24),
          stroke: null,
        });
      }),
    ),
    ...shown(
      "redSpots",
      red,
      Array.from({ length: n - 1 }, (_, i) => {
        const t = (at(i) + at(i + 1)) / 2;
        return circle(0.0085 * o.S, {
          key: `spot${i}`,
          at: [X(o, t), mid(o, t) + 0.05 * (top(o, t) - bottom(o, t))],
          fill: "#c8452f",
          stroke: null,
        });
      }),
    ),
  ];
}

/** The yolk one just hatched carries under it, used up as it grows. */
function yolkOf(r: Solved, color: string, left: number): Element {
  const { o } = r;
  const [t0, t1] = [o.hl * 0.95, lerp(o.hl * 0.95, 0.56, Math.sqrt(left))];
  const t = (t0 + t1) / 2;
  const rx = ((t1 - t0) * o.S) / 2;
  const ry = 0.076 * o.S * left;
  const at: Vec = [X(o, t), bottom(o, t) - 0.4 * ry];
  return group({ key: "yolkSac", at }, [
    ellipse(rx, ry, { key: "sac", ...painted(r.b.outline)(color) }),
    ellipse(rx * 0.3, ry * 0.16, {
      key: "glint",
      at: [0.3 * rx, -0.45 * ry],
      fill: "#fff1e2",
      stroke: null,
      opacity: 0.6,
    }),
  ]);
}

/** The bed a fish's eggs lie in: the grown one's box. */
function bedOf(b: FishBuild): Bed {
  const [x0, y0, x1, y1] = fishBounds({ ...b, facing: "right" });
  return { x0, y0, x1, y1 };
}

/** What is drawn of a fish at its stage: its eggs and their gravel, and itself. */
function stagedParts(b: FishBuild, fish: readonly Element[]): Element[] {
  if (b.stage === undefined || b.young === undefined || b.stage >= 2) {
    return [...fish];
  }
  const bed = bedOf(b);
  const [egg, out] = sharesAt(Math.min(b.stage, 1), 2) as [number, number];
  const { far, near } = drawGravel(bed, b.outline);
  const faded = (els: Element[], share: number): Element[] =>
    share < 0.01
      ? []
      : share > 0.99
        ? els
        : els.map((e) => ({ ...e, opacity: share }));
  return [
    ...faded([far], gravelAt(b.stage)),
    ...faded([drawSpawn(bed, b.young.eggColor, b.outline)], egg),
    ...faded(
      out < 0.01 || out > 0.99
        ? [...fish]
        : [group({ key: "hatched" }, [...fish])],
      out,
    ),
    ...faded([near], egg),
  ];
}

/**
 * A fish's parts placed: turned to face its way, pitched by its tilt,
 * and squeezed while a set turns it round.
 */
function placed(
  b: FishBuild,
  rootKey: string,
  tilt: number,
  out: readonly Element[],
): Element[] {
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
      [
        group(
          {
            key: "swimmer",
            ...(tilt === 0 ? {} : { rotate: tilt, pivot: [0, 0] as Vec }),
          },
          b.outline === undefined ? out : [silhouette(out, b.outline), ...out],
        ),
      ],
    ),
  ];
}

function turnedX(turn: NonNullable<FishBuild["turn"]>, x: number): number {
  return turn.squash * (x + turn.shift) + (1 - turn.squash) * turn.about;
}

/** The points a lesson points at, facing as the build faces. */
export function fishAnchors(b: FishBuild): Record<string, Vec> {
  if (b.body === "disc") {
    return placedAnchors(b, discAnchors(b), b.tilt);
  }
  if (b.close !== undefined) {
    return {};
  }
  if (b.view !== "side") {
    return placedAnchors(b, topAnchors(b), b.tilt);
  }
  if (b.stage !== undefined && b.stage < 0.5) {
    return {};
  }
  const r = solve(b);
  const { o, mo } = r;
  const m = mouthOf(r);
  const eyes = eyesOf(r);
  const gill = o.hl * 1.02;
  const out: Record<string, Vec> = {
    nose: [X(o, 0), rise(o, 0)],
    mouth: [(m.front[0] + m.hinge[0]) / 2, (m.front[1] + m.hinge[1]) / 2],
    eye: eyes[0]!.at,
    head: [X(o, o.hl * 0.5), top(o, o.hl * 0.5)],
    gills: [X(o, gill), mid(o, gill)],
    ...(r.dorsals.length === 0 ? {} : { dorsal: r.dorsals[0]!.fin.tip }),
    pectoral: r.pectoral.tip,
    tail: r.tailFin.tip,
    belly: [X(o, 0.45), bottom(o, 0.45)],
    ...(b.lure === null ? {} : { lure: lureAt(frameOf(o), b.jig) }),
  };
  return placedAnchors(b, out, mo.tilt);
}

/** Anchors placed as `placed` places the parts. */
function placedAnchors(
  b: FishBuild,
  out: Readonly<Record<string, Vec>>,
  tilt: number,
): Record<string, Vec> {
  const a = (tilt * Math.PI) / 180;
  const flip = b.facing === "left" ? -1 : 1;
  const q = b.turn?.squash ?? 1;
  return Object.fromEntries(
    Object.entries(out).map(([k, v]) => {
      const x = v[0] * libm.cos(a) - v[1] * libm.sin(a);
      const y = v[0] * libm.sin(a) + v[1] * libm.cos(a);
      const fx = flip * x * q;
      return [
        k,
        [b.turn === undefined ? fx : fx + turnedX(b.turn, 0), y] as Vec,
      ];
    }),
  );
}

/**
 * The layout box: the calm fish's, at rest, every fin in it, the same
 * whatever its mood or its swim.
 */
export function fishBounds(
  b: FishBuild,
): readonly [number, number, number, number] {
  if (b.body === "disc") {
    const box = discBounds(b);
    return b.facing === "left" ? mirrored(box) : box;
  }
  if (b.close !== undefined) {
    return b.facing === "left" ? mirrored(ORGAN_BOUNDS) : ORGAN_BOUNDS;
  }
  if (b.view !== "side") {
    const box = topBounds(b);
    return b.facing === "left" ? mirrored(box) : box;
  }
  const r = solve({
    ...(b.grown ?? b),
    puff: 0,
    feeling: { alert: 0, flee: 0, feed: 0 },
    swim: 0,
    gulp: 0,
    open: 0,
    flare: 0,
    tilt: 0,
  });
  const pts: Vec[] = [
    ...bodyPoints(r.o),
    ...r.dorsals.flatMap((d) => d.fin.outline),
    ...(r.adipose?.outline ?? []),
    ...r.finlets.flatMap((f) => f.fin.outline),
    ...(r.analFin?.outline ?? []),
    ...r.tailFin.outline,
    ...r.pectoral.outline,
    ...(r.pelvic?.outline ?? []),
  ];
  if (b.barbels) {
    const m = mouthOf(r);
    pts.push([m.front[0], m.front[1] - 0.1 * r.o.S]);
  }
  pts.push(...roomOf(b, r.o));
  const pad = 0.04;
  const box: [number, number, number, number] = [
    Math.min(...pts.map((p) => p[0])) - pad,
    Math.min(...pts.map((p) => p[1])) - pad,
    Math.max(...pts.map((p) => p[0])) + pad,
    Math.max(...pts.map((p) => p[1])) + pad,
  ];
  return b.facing === "left" ? mirrored(box) : box;
}

/** The room a fish keeps for what it can do: its box is the same before. */
function roomOf(b: FishBuild, rest: Outline): Vec[] {
  const out: Vec[] = [];
  const f = frameOf(rest);
  if (b.puffs) {
    const full = outlineOf({ ...b, puff: 1 });
    // A spine stands 0.09 of its length off the ball.
    const reach = b.coat ? 0.09 * full.S : 0;
    for (const p of bodyPoints(full)) {
      const k = p[1] >= 0 ? 1 : -1;
      out.push([p[0], p[1] + k * reach]);
    }
    const swelled = solve({ ...b, puff: 1, swim: 0 });
    out.push(
      ...swelled.dorsals.flatMap((d) => d.fin.outline),
      ...(swelled.analFin?.outline ?? []),
    );
  }
  if (b.mouthAt === "upright") {
    out.push(...uprightOf(f, 1).jaw);
  }
  if (b.hammer) {
    out.push(...hammerBox(f));
  }
  if (b.lure !== null) {
    const at = lureAt(f, 0);
    const r = 0.14 * rest.S;
    out.push([at[0] + r, at[1] + r], [at[0] - r, at[1] - r]);
  }
  if (b.electric) {
    const y = (FIELD + 0.02) * rest.S;
    out.push([X(rest, -0.02), y], [X(rest, 1.02), -y]);
  }
  return out;
}

// ----- Props ----------------------------------------------------------------

const proportions = z
  .object({
    length: z.number().positive().max(3).default(1),
    depth: z.number().positive().max(3).default(1),
    head: z.number().positive().max(3).default(1),
    eye: z.number().positive().max(3).default(1),
    snout: z.number().positive().max(3).default(1),
    mouth: z.number().positive().max(3).default(1),
    dorsal: z.number().min(0).max(4).default(1),
    dorsal2: z.number().positive().max(4).default(1),
    pectoral: z.number().min(0).max(4).default(1),
    pelvic: z.number().min(0).max(4).default(1),
    anal: z.number().min(0).max(4).default(1),
    tail: z.number().min(0).max(4).default(1),
    stalk: z.number().positive().max(3).default(1),
    marks: z.number().positive().max(4).default(1),
    dorsalBase: z.number().positive().max(2).default(1),
    analBase: z.number().positive().max(1.5).default(1),
  })
  .prefault({});

/** What a fish looks like at a stage of its life, over its own build (fish-life.ts). */
const look = z.strictObject({
  color: z.string(),
  back: z.string(),
  belly: z.string(),
  fins: z.string(),
  marked: z.number().min(0).max(1).default(1),
  barred: z.number().min(0).max(1).default(0),
  red: z.number().min(0).max(1).default(0),
  kype: z.number().min(0).max(1).default(0),
  depth: z.number().positive().max(3).optional(),
  head: z.number().positive().max(3).optional(),
  eye: z.number().positive().max(3).optional(),
  snout: z.number().positive().max(3).optional(),
  mouth: z.number().positive().max(3).optional(),
});

type LookProps = z.infer<typeof look>;

const young = z.strictObject({
  eggColor: z.string(),
  bars: z.number().int().min(4).max(16).default(10),
  alevin: look,
  fry: look,
  parr: look,
  smolt: look,
  spawner: look,
});

const props = z.object({
  /** A species by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  body: z.enum(FISH_BODIES).default("fusiform"),
  tail: z.enum(FISH_TAILS).default("forked"),
  dorsal: z.enum(DORSALS).default("single"),
  anal: z.enum(ANALS).default("short"),
  pelvic: z.enum(PELVICS).default("belly"),
  mouthAt: z.enum(MOUTHS).default("front"),
  gills: z.enum(GILLS).default("cover"),
  /** Where it is seen from: the side, or a ray's disc from above or below. */
  view: z.enum(FISH_VIEWS).optional(),
  /** Cut down the middle: a shark's skeleton and organs. */
  section: z.boolean().default(false),
  /** What a bony fish has inside, which its cut draws. */
  insides: z
    .strictObject({
      /** A stomach and the pyloric caeca behind it, or none, a carp's. */
      stomach: z.boolean(),
      /** Its swim bladder's chambers. */
      chambers: z.union([z.literal(1), z.literal(2)]),
    })
    .optional(),
  /** One before each dorsal fin, or "all" over it, as a porcupinefish's. */
  spines: z.union([z.boolean(), z.literal("all")]).default(false),
  /** It swells to a ball, as a pufferfish does: puff, 0 to 1, fills it. */
  puffs: z.boolean().default(false),
  /** An anglerfish's, true or the color of its light. */
  lure: z.union([z.boolean(), z.string()]).default(false),
  /** A hammerhead's head. */
  hammer: z.boolean().default(false),
  /** A ray that flies on long pointed wings, as a manta does. */
  winged: z.boolean().default(false),
  /** The two fins on a manta's head. */
  cephalicFins: z.boolean().default(false),
  /** An electric eel's three organs. */
  electric: z.boolean().default(false),
  sting: z.boolean().default(false),
  ampullae: z.boolean().default(false),
  adipose: z.boolean().default(false),
  finlets: z.number().int().min(0).max(10).default(0),
  barbels: z.boolean().default(false),
  /** Rayed fins, a bony fish's; false draws a shark's stiff blades. */
  rays: z.boolean().default(true),
  lateralLine: z.boolean().default(true),
  /** Shown as the mouth opens, or a "beak" of two plates. */
  teeth: z.union([z.boolean(), z.literal("beak")]).default(false),
  markings: z.enum(FISH_MARKINGS).default("none"),
  /** How many bars, stripes or spots. */
  marks: z.number().int().min(1).max(60).optional(),
  proportions,
  color: z.string().default("#8a9aa0"),
  /** The back's color; false for none, a darker flank by default. */
  back: z.union([z.string(), z.boolean()]).optional(),
  /** The belly's color; false for none, a paler flank by default. */
  belly: z.union([z.string(), z.boolean()]).optional(),
  fins: z.string().optional(),
  accent: z.string().optional(),
  fringe: z.string().optional(),
  iris: z.string().optional(),
  outline: z.string().optional(),
  mood: z.string().default("calm"),
  alert: z.number().optional(),
  flee: z.number().optional(),
  feed: z.number().optional(),
  /** Tailbeats, counted. */
  swim: z.number().default(0),
  /** Bites, counted. */
  gulp: z.number().default(0),
  /** The mouth's opening, 0 to 1, over the mood's. */
  mouth: z.number().optional(),
  /** How far the gill covers flare, 0 to 1, over the mood's. */
  flare: z.number().optional(),
  /** How far it has swelled, 0 to 1. */
  puff: z.number().min(0).max(1).default(0),
  /** How bright a lure's light is, 0 to 1. */
  glow: z.number().min(0).max(1).optional(),
  /** Twitches of a lure, counted. */
  jig: z.number().default(0),
  /** Shocks, counted. */
  shock: z.number().default(0),
  close: z.enum(FISH_CLOSE).optional(),
  /** Degrees the fish pitches its head up. */
  tilt: z.number().min(-90).max(90).default(0),
  facing: z.enum(["right", "left"]).default("right"),
  /** What it looks like before it is grown, and when it spawns. */
  young: young.optional(),
  /** Its stage by name, or as a number from 0, the egg, to 6, spawning. */
  stage: z
    .union([z.enum(FISH_STAGES), z.number().min(0).max(6)])
    .default("adult"),
});

type Props = z.infer<typeof props>;

/** The light of a lure's bacteria, blue-green. */
const LIGHT = "#7fe3d4";

const MARKS = { bars: 3, stripes: 3, spots: 20, shoulders: 2 } as const;

/** A mood's feeling, any number given winning over it. */
function fishFeeling(p: Props): FishFeeling {
  const m = FISH_MOOD_TABLE[p.mood];
  if (m === undefined || !FISH_MOODS.includes(p.mood)) {
    throw new RenderError(
      `there is no mood "${p.mood}"${suggest(p.mood, FISH_MOODS)}; a Fish's moods are ${FISH_MOODS.join(", ")}`,
      "mood",
    );
  }
  return {
    alert: clamp(p.alert ?? m.alert),
    flee: clamp(p.flee ?? m.flee),
    feed: clamp(p.feed ?? m.feed),
  };
}

/** A look given as a build's "young" gives it, over the adult's proportions. */
function lookOf(l: LookProps, q: Proportions): FishLook {
  return {
    flank: named(l.color, {}),
    back: named(l.back, {}),
    belly: named(l.belly, {}),
    fins: named(l.fins, {}),
    marked: l.marked,
    barred: l.barred,
    red: l.red,
    kype: l.kype,
    depth: l.depth ?? q.depth,
    head: l.head ?? q.head,
    eye: l.eye ?? q.eye,
    snout: l.snout ?? q.snout,
    mouth: l.mouth ?? q.mouth,
  };
}

/** What a fish not at its adult stage can't take, or a build with no young. */
function refuseStage(p: Props, stage: number): void {
  if (stage === FISH_ADULT) {
    return;
  }
  if (p.young === undefined) {
    throw new RenderError(
      'a fish is drawn through its life only where its build gives its "young": leave "stage" out, or name a species that has them (scene_library {"assets": "salmon life cycle"})',
      "stage",
    );
  }
  if (stage >= 0.5) {
    return;
  }
  const given =
    (["swim", "gulp", "tilt"] as const).find((k) => p[k] !== 0) ??
    (["mouth", "flare"] as const).find((k) => p[k] !== undefined) ??
    (p.mood === "calm" ? undefined : "mood");
  if (given !== undefined) {
    throw new RenderError(
      `"${given}" is a hatched fish's, and these are eggs in the gravel: leave "${given}" out, or give "stage" 1 (alevin) or more`,
      given,
    );
  }
}

/** A grown fish's build at a stage of its life: its look there, over it. */
function atStage(b: FishBuild, p: Props, stage: number): FishBuild {
  if (stage === FISH_ADULT || p.young === undefined) {
    return b;
  }
  const { eggColor, bars, ...looks } = p.young;
  const young: FishYoung = {
    eggColor: named(eggColor, {}),
    bars,
    looks: {
      alevin: lookOf(looks.alevin, b.q),
      fry: lookOf(looks.fry, b.q),
      parr: lookOf(looks.parr, b.q),
      smolt: lookOf(looks.smolt, b.q),
      spawner: lookOf(looks.spawner, b.q),
    },
  };
  const c = b.colors;
  const look = lookAt(
    young,
    {
      flank: c.flank,
      back: c.back ?? c.flank,
      belly: c.belly ?? c.flank,
      fins: c.fins,
      marked: 1,
      barred: 0,
      red: 0,
      kype: 0,
      depth: b.q.depth,
      head: b.q.head,
      eye: b.q.eye,
      snout: b.q.snout,
      mouth: b.q.mouth,
    },
    stage,
  );
  const { flank, back, belly, fins } = look;
  const { depth, head, eye, snout, mouth } = look;
  return {
    ...b,
    q: { ...b.q, depth, head, eye, snout, mouth },
    colors: { ...c, flank, back, belly, fins },
    young,
    stage,
    look,
    grown: b,
  };
}

/** What a fish is asked to do or to be that it has not the part for. */
function refuseDoing(p: Props): void {
  const refuse = (prop: string, words: string): never => {
    throw new RenderError(words, prop);
  };
  if (p.puff !== 0 && !p.puffs) {
    refuse(
      "puff",
      '"puff" fills a pufferfish with water, and this fish doesn\'t swell: name one that does (scene_library {"assets": "pufferfish"}), or leave "puff" out',
    );
  }
  for (const k of ["glow", "jig"] as const) {
    if (p[k] !== undefined && p[k] !== 0 && p.lure === false) {
      refuse(
        k,
        `"${k}" is a lure's, an anglerfish's, and this fish has none: name one that has (scene_library {"assets": "anglerfish"}), or leave "${k}" out`,
      );
    }
  }
  for (const k of ["shock", "close"] as const) {
    if (p[k] !== undefined && p[k] !== 0 && !p.electric) {
      refuse(
        k,
        `"${k}" shows how an electric eel makes its shock, and this fish makes none: give "asset": "electric_eel", or leave "${k}" out`,
      );
    }
  }
  if (p.close !== undefined && p.section) {
    refuse(
      "section",
      '"close" draws a few cells of the organ in place of the fish, so there is no fish to cut: give one of "close" and "section"',
    );
  }
  if (p.hammer && (p.rays || p.gills === "cover" || p.body === "disc")) {
    refuse(
      "hammer",
      'a hammer is a shark\'s head: give "rays": false and "gills": "slits" with it, and a body that isn\'t a disc',
    );
  }
  if (p.hammer && p.section) {
    refuse(
      "section",
      'the cut isn\'t drawn for a hammerhead: cut another shark, such as "spiny_dogfish", or leave "section" out',
    );
  }
  for (const k of ["winged", "cephalicFins"] as const) {
    if (p[k] && p.body !== "disc") {
      refuse(k, `"${k}" is a ray's: give "body": "disc" with it`);
    }
  }
  if (p.markings === "shoulders" && !p.winged) {
    refuse(
      "markings",
      '"shoulders" are the pale patches on a manta\'s back: give "body": "disc" and "winged": true with them',
    );
  }
  if (p.puffs && (p.body === "disc" || p.body === "flat")) {
    refuse("puffs", `a fish that swells is round, not ${p.body}`);
  }
  if (
    (p.mouthAt === "upright" || p.lure !== false) &&
    (p.body === "disc" || p.body === "flat" || p.hammer)
  ) {
    refuse(
      p.mouthAt === "upright" ? "mouthAt" : "lure",
      'an anglerfish\'s mouth and lure are drawn on a fish seen from the side: give "body": "globe"',
    );
  }
}

function buildOf(p: Props, stageOver?: number): FishBuild {
  const stage = stageOver ?? stageIndex(p.stage, FISH_STAGES);
  refuseStage(p, stage);
  return atStage(grownOf(p), p, stage);
}

function grownOf(p: Props): FishBuild {
  if (p.marks !== undefined && p.markings === "none") {
    throw new RenderError(
      `"marks" counts bars, stripes or spots, and this fish has none: give "markings" too, such as {"markings": "spots", "marks": ${p.marks}}`,
      "marks",
    );
  }
  if (p.adipose && p.dorsal === "long") {
    throw new RenderError(
      'an adipose fin sits between the dorsal fin and the tail, and a "long" dorsal fin runs to the tail, leaving it no room: give "dorsal": "single" or "double", or leave "adipose" out',
      "adipose",
    );
  }
  refuseDoing(p);
  const disc = p.body === "disc";
  const view = p.view ?? (disc || p.hammer ? "above" : "side");
  if (disc && view === "side") {
    throw new RenderError(
      'a ray\'s disc is drawn from above or below: give "view": "above" or "below"',
      "view",
    );
  }
  if (!disc && !p.hammer && view !== "side") {
    throw new RenderError(
      `only a ray's disc and a hammerhead are drawn from ${view}; this fish's body is ${p.body}, drawn from the side: leave "view" out, or give "body": "disc"`,
      "view",
    );
  }
  if (disc && p.gills === "cover") {
    throw new RenderError(
      'a ray\'s gills are five pairs of slits under its disc, never a cover: give "gills": "slits"',
      "gills",
    );
  }
  if (
    disc &&
    (p.dorsal === "long" || p.dorsal === "notched" || p.dorsal === "rear")
  ) {
    throw new RenderError(
      `a ray's dorsal fins are small ones on its tail: give "dorsal": "single", "double" or "none", not "${p.dorsal}"`,
      "dorsal",
    );
  }
  if (disc && (p.markings === "bars" || p.markings === "stripes")) {
    throw new RenderError(
      `a ray's disc takes "markings": "spots", not "${p.markings}"`,
      "markings",
    );
  }
  if (p.insides !== undefined && (disc || p.gills === "slits" || p.electric)) {
    throw new RenderError(
      `"insides" says what a bony fish with gill covers has inside, and a ${p.electric ? "fish cut to show its electric organs" : "shark or a ray"} has its own: leave "insides" out`,
      "insides",
    );
  }
  if (
    p.section &&
    p.insides !== undefined &&
    stageIndex(p.stage, FISH_STAGES) !== FISH_ADULT
  ) {
    throw new RenderError(
      `the cut shows a grown fish's insides: leave "section" out, or give "stage": "adult"`,
      "section",
    );
  }
  if (
    p.section &&
    !p.electric &&
    (disc || (p.gills === "cover" && p.insides === undefined))
  ) {
    throw new RenderError(
      disc
        ? 'the cut is drawn for a shark in profile, not a ray\'s disc: give "view": "below" to see a ray\'s gill slits and mouth, or leave "section" out'
        : 'this fish\'s insides are not drawn: name one whose are (scene_library {"assets": "swim bladder"}), say what it has, as {"insides": {"stomach": true, "chambers": 1}}, or leave "section" out',
      "section",
    );
  }
  if (p.sting && !disc) {
    throw new RenderError(
      'a sting is a ray\'s, on the tail behind its disc: give "body": "disc", or leave "sting" out',
      "sting",
    );
  }
  if (p.spines === true && p.dorsal === "none") {
    throw new RenderError(
      '"spines" stand before the dorsal fins, and this fish has none: give "dorsal" too, or leave "spines" out',
      "spines",
    );
  }
  const flank = named(p.color, {});
  const flat = p.body === "flat";
  const colorOf = (
    v: string | boolean | undefined,
    made: string,
    none: boolean,
  ): string | null =>
    v === false || (v === undefined && none)
      ? null
      : typeof v === "string"
        ? named(v, {})
        : made;
  return {
    body: p.body,
    tail: p.tail,
    dorsal: p.dorsal,
    anal: p.anal,
    pelvic: p.pelvic,
    mouthAt: p.mouthAt,
    gills: p.gills,
    view,
    section: p.section,
    ...(p.insides === undefined ? {} : { insides: p.insides }),
    spines: p.spines === true,
    coat: p.spines === "all",
    puffs: p.puffs,
    beak: p.teeth === "beak",
    lure: p.lure === false ? null : p.lure === true ? LIGHT : named(p.lure, {}),
    hammer: p.hammer,
    winged: p.winged,
    cephalicFins: p.cephalicFins,
    electric: p.electric,
    sting: p.sting,
    ampullae: p.ampullae,
    adipose: p.adipose,
    finlets: p.finlets,
    barbels: p.barbels,
    rays: p.rays,
    lateralLine: p.lateralLine,
    teeth: p.teeth !== false,
    markings: p.markings,
    marks: p.marks ?? (p.markings === "none" ? 0 : MARKS[p.markings]),
    q: p.proportions,
    colors: {
      flank,
      // A flatfish is seen on its eyed side, which is all one color.
      back: colorOf(p.back, toned(flank, -0.12, 0.01), flat),
      belly: colorOf(p.belly, mix(flank, "#f6f3ea", 0.6), flat),
      fins: p.fins === undefined ? flank : named(p.fins, {}),
      accent: p.accent === undefined ? toned(flank, -0.3) : named(p.accent, {}),
      fringe: p.fringe === undefined ? null : named(p.fringe, {}),
      iris: p.iris === undefined ? "#d9bf6a" : named(p.iris, {}),
    },
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    feeling: fishFeeling(p),
    swim: p.swim,
    gulp: p.gulp,
    open: p.mouth,
    flare: p.flare,
    puff: p.puff,
    glow: p.glow ?? 1,
    jig: p.jig,
    shock: p.shock,
    ...(p.close === undefined ? {} : { close: p.close }),
    tilt: p.tilt,
    facing: p.facing,
  };
}

/** The props of a fish still an egg: at rest, whatever it is asked to do later. */
const asLaid = (p: Props): Props => ({
  ...p,
  swim: 0,
  gulp: 0,
  tilt: 0,
  mouth: undefined,
  flare: undefined,
  mood: "calm",
});

/** The build a context finds: turning round while a set changes its facing. */
function buildIn(p: Props, ctx: RenderContext | undefined): FishBuild {
  const was = ctx?.between;
  if (was === undefined) {
    return buildOf(p);
  }
  const from = was.from as Props;
  const { facing, squash } = turning(from.facing, p.facing, was.t);
  // A stage moved goes by the stages between, in order; what only a
  // hatched fish does waits until it is one.
  const s0 = stageIndex(from.stage, FISH_STAGES);
  const s1 = stageIndex(p.stage, FISH_STAGES);
  const stage = s0 === s1 ? undefined : lerp(s0, s1, was.t);
  const q: Props = stage !== undefined && stage < 0.5 ? asLaid(p) : p;
  if (squash === 1) {
    return buildOf(q, stage);
  }
  const b = buildOf({ ...q, facing }, stage);
  const middle = (box: readonly number[]): number => (box[0]! + box[2]!) / 2;
  const about = middle(fishBounds(buildOf(p)));
  return {
    ...b,
    turn: { squash, about, shift: about - middle(fishBounds(b)) },
  };
}

/**
 * The parts a fish draws at other moments but not now, each with when
 * it shows: a shark's gill filaments lie inside, behind its slits, and
 * are drawn only when it is cut open; a ray's parts on top or beneath
 * show from that side.
 */
const INSIDE = [
  "swimBladder",
  "pneumaticDuct",
  "heart",
  "liver",
  "stomach",
  "pyloricCaeca",
  "intestine",
  "kidney",
  "spleen",
  "gonad",
  "gillArches",
  "gillFilaments",
  "brain",
  "skull",
  "vertebralColumn",
  "spinalCord",
  "esophagus",
  "pharynx",
];

function absentOf(b: FishBuild): Record<string, string> {
  if (b.stage !== undefined && b.stage < 0.5 && b.grown !== undefined) {
    return Object.fromEntries(
      Object.keys(fishAnchors(b.grown)).map((k) => [
        k,
        `eggs have no "${k}" to name: give "stage" 1 (alevin) or more`,
      ]),
    );
  }
  if (b.body === "disc") {
    return discAbsent(b);
  }
  if (b.close !== undefined) {
    const { close: _, ...whole } = b;
    return Object.fromEntries(
      Object.keys(fishAnchors(whole)).map((k) => [
        k,
        `up close are a few cells of its electric organ, and not its "${k}": leave "close" out to draw the fish`,
      ]),
    );
  }
  if (b.view !== "side") {
    return topAbsent(b);
  }
  if (b.insides !== undefined && !b.section) {
    return Object.fromEntries(
      INSIDE.map((k) => [
        k,
        `it is inside the fish, so it is drawn only in the cut: give "section": true`,
      ]),
    );
  }
  if (b.section || b.gills !== "slits") {
    return {};
  }
  return {
    gillFilaments: `the gill filaments lie inside, behind the gill slits, so they are drawn only in the cut: give "section": true`,
  };
}

export const Fish = component({
  describe:
    "A fish. Built from its parts, in profile: asset names a species, a ready build, as scene_library {\"assets\": \"…\"} finds them; the props given beside it change its build. body: fusiform (a spindle), deep (tall, narrow side to side), elongate (long, slim), globe (an anglerfish's), flat (a flatfish seen from above on its eyed side: an oval fringed by long fins, both eyes on top) or disc (a ray: pectoral fins joined to the head in a flat disc, a whip tail, seen from above, eyes and spiracles on top, or with view: below its underside, nostrils, mouth, gill slits, cloaca); tail: forked, rounded, truncate, lunate (a crescent), heterocercal (a shark's, its upper lobe longer) or none; dorsal: single, double, long (along the whole back), notched (a spiny front and a soft rear), rear (small, far back) or none; anal: short, long or none; pelvic: belly, chest or none; mouthAt: front, up, under (beneath an overhanging snout) or upright (an anglerfish's, its jaw the front of it); gills: cover or slits (a shark's five); adipose (a small fin before the tail: a salmon's, a catfish's), barbels, teeth (shown when the mouth opens), spines (one before each dorsal fin: a dogfish's; \"all\" covers it in them), puffs (puff, 0 to 1, fills it with water to a ball, its spines out), teeth: \"beak\", lure (an anglerfish's, true or its light's color; glow, 0 to 1, lights it and jig counts twitches), hammer (a hammerhead's, seen from above unless view is below or side), winged and cephalicFins (a ray that flies, a manta: swim counts wingbeats, and the fins on its head unroll as its mouth opens), electric (an electric eel: shock counts shocks, section: true shows the organs, and close: \"organ\" draws a few of their cells), sting (a ray's, on its tail), ampullae (the pores of the ampullae of Lorenzini on the snout): true; section: true cuts a shark (gills: slits) open down its middle: chondrocranium, brain, gill arches and filaments, the heart's sinus venosus, atrium, ventricle and conus arteriosus, liver, stomach, spiral valve, rectal gland, kidney, the vertebral column running into the tail's upper lobe, the ampullae's canals; or a bony fish whose insides are given: skull, brain, backbone, gill arches and filaments, heart, liver, stomach and pyloric caeca or a long intestine without either, spleen, gonad, kidney and swim bladder. insides, which a species that has them gives, says which: stomach (true or false) and chambers (its swim bladder's, 1 or 2); rays: false draws stiff fins without rays, a shark's; lateralLine: false hides it. markings: bars, stripes, spots, shoulders (a manta's pale patches), marks of them (how many) in accent; finlets: how many little fins run above and below before the tail (a tuna's), in accent; and fringe a color edging the fins and the bars. proportions scales length, depth, head, eye, snout, mouth, dorsal (its height), dorsalBase (its run along the back), analBase (a long anal fin's run), dorsal2 (the second dorsal fin), pectoral, pelvic, anal, tail, stalk (narrow, before the tail) and marks (their size) from 1. color is the flank; back and belly are a darker back and a paler belly (a color, or false for none); fins, iris; outline: a color for a cartoon line, sparingly. mood: calm, alert (fins raised and spread), fleeing (fins clamped, the tail at full swing), feeding (mouth open, gill covers flared on the red gills, head down); or drive alert, flee and feed (0 to 1), each winning over the mood. swim counts tailbeats: animate a param from 0 to 4 for four; from the side the tail swings toward and away, narrowing and widening, and the pectorals row; a ray's counts waves running back along its wings. gulp counts bites; mouth (0 to 1) opens the mouth and flare (0 to 1) the gill covers; tilt pitches the head up by degrees. stage: egg (a spawn in gravel), alevin (its yolk under it), fry, parr (barred), smolt (silver), adult (the default) or spawner (a hooked jaw), or a number 0 to 6, for a species whose young are drawn: animate it, or set a stage name over a few seconds, and it grows by degrees; none is to scale. young, which such a species gives, says what they look like. facing: right or left. Anchors: nose, mouth, eye, head (its top), gills, dorsal (the dorsal fin's tip), pectoral, tail (the tail fin's tip), belly, spiracle, sting, lure. Keyed parts: head, eye, mouth, teeth, barbels, gillCover, gillSlits, body, lateralLine, dorsalFin, dorsalFin2, adiposeFin, finlets, pectoralFin, pelvicFin, analFin, tailFin, spines, ampullae, lure, hammer, cephalicFin, current, electricOrgan, huntersOrgan, sachsOrgan, vitalOrgans; up close electrocyte, nerve, sodium, charge, voltage; a ray's spiracle, tail, sting, nostril, cloaca, and of its pairs (eye, spiracle, nostril, gillSlits, pectoralFin, pelvicFin) the right one, its left keyed with a 2 (eye2), from above and below alike; of the young egg, gravel, yolkSac, parrMarks, redSpots, and a spawner's kype; cut, chondrocranium, brain, olfactorySac, jaws, pharynx, gillArches, gillFilaments, heart, sinusVenosus, atrium, ventricle, conusArteriosus, ventralAorta, dorsalAorta, vertebralColumn, spinalCord, esophagus, stomach, liver, spleen, spiralValve, rectalGland, colon, kidney, and a bony fish's skull, bulbusArteriosus, swimBladder, pneumaticDuct, pyloricCaeca, intestine, gonad; a cut's parts are named only while it is cut.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["facing", "stage"],
  render: (p: Props, ctx) => drawFish(buildIn(p, ctx)),
  anchors: (p: Props, ctx) => fishAnchors(buildIn(p, ctx)),
  absent: (p: Props, ctx) => absentOf(buildIn(p, ctx)),
  bounds: (p: Props) => fishBounds(buildOf(p)),
});
