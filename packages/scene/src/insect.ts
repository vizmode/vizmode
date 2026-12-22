/**
 * Insect: a six-legged insect built from its parts, seen from the side
 * and a little above or from straight above (notebooks/assets.md,
 * "Insect and Arachnid").
 *
 * Its body is three rigid parts, head, thorax and abdomen, the abdomen a
 * run of rings, each a plate that turns only at its joints (arthropod.ts),
 * drawn with the tube's skin (tube.ts). Six legs hang from the thorax,
 * each a coxa, a femur, a tibia and a tarsus; two antennae and the
 * mouthparts from the head; the compound eyes are ellipsoids on its
 * sides. Wings are flat shapes hinged on the thorax, two pairs, clear
 * and veined, scaled and patterned, or a beetle's hard elytra over clear
 * hind wings; a fly's one clear pair has its hind pair as halteres, small
 * knobbed stalks that beat against the wings.
 *
 * Its walk is the alternating tripod: the front and hind legs of one side
 * with the middle leg of the other swing while the other three push.
 * stride counts strides, at rest on whole counts, and flap counts
 * wingbeats of spread wings.
 */

import {
  isDark,
  lightnessOf,
  mirrored,
  painted,
  silhouette,
  toned,
} from "./anatomy.ts";
import type { Limb, Placed, Plate } from "./arthropod.ts";
import {
  chain,
  drawChain,
  drawLimb,
  ellipsoid,
  onPlate,
  patch,
  radiiAt,
  spotOn,
  stepOf,
  toneBy,
  rounded,
} from "./arthropod.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Dome } from "./insect-cases.ts";
import type { Jump, Jumper } from "./insect-jump.ts";
import {
  JUMPERS,
  JUMP_MOMENTS,
  STANDING,
  chirpAt,
  jumpAt,
  liftAt,
  pitchAt,
  thigh,
  thrownAt,
} from "./insect-jump.ts";
import type { Gap, Lantern, Shield, WingSong } from "./insect-parts.ts";
import {
  HALO,
  SILENT,
  cerciOf,
  drawCerci,
  drawGap,
  drawGrasp,
  drawLight,
  drawPipes,
  drawPrey,
  drawShield,
  drawStem,
  drawStylets,
  gapAt,
  gapReach,
  glowAt,
  graspingLeg,
  honeydewAt,
  lanternColor,
  pipesOf,
  pressed,
  preyAt,
  shieldOf,
  shieldReach,
  stemReach,
  strikeAt,
  tapAt,
  wingSongAt,
} from "./insect-parts.ts";
import type { InsectClose } from "./insect-close.ts";
import {
  CLOSE_BOUNDS,
  INSECT_CLOSE,
  drawFile,
  drawLantern,
} from "./insect-close.ts";
import type { Caste, ColonyClose } from "./insect-colony.ts";
import {
  CASTES,
  COLONY_CLOSE,
  COLONY_PARTS,
  LONG,
  colonyAbsent,
  colonyBounds,
  colonyOf,
} from "./insect-colony.ts";
import { lined } from "./cell-draw.ts";
import { caseShares, casesOf, drawCase, unfolded } from "./insect-cases.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path, polygon } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Room, Young } from "./insect-stages.ts";
import {
  EGG_SHAPES,
  INSECT_STAGES,
  LARVAE,
  PUPAE,
  drawYoung,
  larvaAnchors,
  stageShares,
} from "./insect-stages.ts";
import type { Vec } from "./geometry.ts";
import { clamp, cycle, lerp, smoothstep } from "./kit.ts";
import * as P from "./path.ts";
import { frayed } from "./pile.ts";
import { turning } from "./posing.ts";
import { keptPart } from "./memo.ts";
import { Slots, lastOf } from "./slots.ts";
import { suggest } from "./suggest.ts";
import type { Camera, Piece, Station, V3 } from "./tube.ts";
import {
  VIEWS,
  add3,
  cameraOf,
  cross3,
  dot3,
  norm3,
  project,
  rotate3,
  scale3,
  sub3,
  toViewer,
  tonerOf,
} from "./tube.ts";
import * as libm from "./libm.ts";
import { drawHome, HOME_BOUNDS, homeAnchors } from "./flea-home.ts";

const LENGTH = 2;
const SCLERA = "#fbfaf7";

// ----- The build ------------------------------------------------------------

export const ANTENNAE = [
  "thread",
  "elbowed",
  "clubbed",
  "bristle",
  "comb",
  "grooved",
] as const;
export const MOUTHPARTS = [
  "mandibles",
  "lapping",
  "proboscis",
  "piercing",
  "sponging",
  "antlers",
] as const;
export const INSECT_WINGS = [
  "none",
  "membranous",
  "net",
  "scaled",
  "elytra",
  "halteres",
  "tegmina",
] as const;
export const WING_RESTS = ["folded", "spread", "upright", "flat"] as const;
export const WAISTS = ["broad", "narrow", "node"] as const;
export const ABDOMENS = [
  "oval",
  "pointed",
  "long",
  "round",
  "plump",
  "oblong",
  "tapered",
  "deep",
  "flat",
  "pear",
  "slender",
] as const;
/** Where a coat of long soft hair covers it. */
export const PILES = ["none", "thorax", "body"] as const;
export const INSECT_MARKINGS = ["none", "bands", "spots", "stripe"] as const;
export const INSECT_GAITS = ["tripod"] as const;
const FORELEGS = ["walking", "tucked", "raptorial"] as const;

/** A mood, as the numbers that make it. */
export interface InsectFeeling {
  /** The body lifted on straighter legs, 0 low to 1 high. */
  readonly raise: number;
  /** The legs drawn up and the wings out, as in flight. */
  readonly fly: number;
  /** The wings opened from how they rest toward spread. */
  readonly spread: number;
  /** The mandibles open. */
  readonly gape: number;
  /** The abdomen curled under, a sting or a spray aimed forward. */
  readonly curl: number;
  /** The head bowed and the mouthparts reaching down to feed. */
  readonly feed: number;
  /** The antennae raised forward. */
  readonly antennae: number;
  /** The front of the body reared. */
  readonly rear: number;
}

export const INSECT_MOOD_TABLE: Readonly<Record<string, InsectFeeling>> = {
  calm: {
    raise: 0.4,
    fly: 0,
    spread: 0,
    gape: 0,
    curl: 0,
    feed: 0,
    antennae: 0.35,
    rear: 0,
  },
  alert: {
    raise: 0.85,
    fly: 0,
    spread: 0.15,
    gape: 0.2,
    curl: 0,
    feed: 0,
    antennae: 1,
    rear: 0.35,
  },
  flying: {
    raise: 0.4,
    fly: 1,
    spread: 1,
    gape: 0,
    curl: 0,
    feed: 0,
    antennae: 0.7,
    rear: 0,
  },
  defensive: {
    raise: 0.9,
    fly: 0,
    spread: 0.6,
    gape: 1,
    curl: 1,
    feed: 0,
    antennae: 0.1,
    rear: 1,
  },
  feeding: {
    raise: 0.3,
    fly: 0,
    spread: 0,
    gape: 0.5,
    curl: 0,
    feed: 1,
    antennae: 0.6,
    rear: 0,
  },
};
export const INSECT_MOODS = Object.keys(INSECT_MOOD_TABLE);

export interface Proportions {
  readonly length: number;
  readonly girth: number;
  readonly head: number;
  readonly thorax: number;
  readonly abdomen: number;
  readonly legs: number;
  readonly antennae: number;
  readonly eye: number;
  readonly wings: number;
  readonly mandibles: number;
  readonly marks: number;
}

export interface InsectColors {
  readonly head: string;
  readonly thorax: string;
  readonly abdomen: string;
  readonly legs: string;
  readonly eye: string;
  readonly accent: string;
  readonly wing: string;
  readonly underside: string;
  readonly veins: string;
  readonly border: string;
  readonly dots: string;
  readonly elytra: string;
  readonly collar: string | undefined;
  readonly hair: string;
  /** A pale margin round each of a beetle's shut elytra. */
  readonly margin?: string;
  /** Pale bands at the ends of the femur, tibia and tarsus, as a mosquito's. */
  readonly rings?: string;
  /** The last two of the abdomen's rings, as a bumblebee's pale tail. */
  readonly tip?: string;
}

export interface InsectBuild {
  /** What it is before it is grown, for one whose young are drawn. */
  readonly young?: Young;
  /** Its stage before it is grown, from 0, the egg, to 3, the adult. */
  readonly stage?: number;
  readonly antennae: (typeof ANTENNAE)[number];
  readonly mouth: (typeof MOUTHPARTS)[number];
  readonly wings: (typeof INSECT_WINGS)[number];
  readonly rest: (typeof WING_RESTS)[number];
  readonly waist: (typeof WAISTS)[number];
  readonly abdomen: (typeof ABDOMENS)[number];
  readonly forelegs: (typeof FORELEGS)[number];
  readonly markings: (typeof INSECT_MARKINGS)[number];
  readonly marks: number;
  /**
   * Its elytra are the two halves of the dome over its back, each turning
   * whole on its hinge (insect-cases.ts), over an abdomen of its own.
   */
  readonly domed?: boolean;
  /** Where the spring of its jump is, for one whose hind legs jump. */
  readonly jumps?: Jumper;
  /** It sings with its hind legs on its forewings. */
  readonly sings?: boolean;
  /** Combs of spines on its head and behind it, and bristles on each ring. */
  readonly combs?: boolean;
  /** What stores the jump, shown through the near hind leg or the side. */
  readonly spring?: boolean;
  /** Counts of jumps and of chirps, each at rest on a whole number. */
  readonly hop?: number;
  readonly chirp?: number;
  /** Counts of chirps of one that sings with its forewings, as a cricket. */
  readonly trill?: number;
  /** The plate over its head and shoulders. */
  readonly shield?: Shield;
  /** The rings under its tail that light, and a count of their flashes. */
  readonly lantern?: Lantern;
  readonly glow?: number;
  /** How long the two feelers at its tail are, over the body's length. */
  readonly cerci?: number;
  /** An aphid's two tubes on its back, and its tail. */
  readonly cornicles?: boolean;
  /** Its legs set with spines. */
  readonly spiny?: boolean;
  /** Counts of strikes of its grasping forelegs. */
  readonly strike?: number;
  /** The spots inside its grasping forelegs, black round white. */
  readonly legSpots?: string;
  /** On a stem it drinks from, with a count of the drops it lets fall. */
  readonly sap?: number;
  /** Pollen grains caught in its hair, 0 none to 1 dusted. */
  readonly dusted?: number;
  /** In a crack, from its antennae at the edge, 0, to all of it under, 1. */
  readonly squeeze?: number;
  /** One small part of it drawn large in its place. */
  readonly close?: InsectClose;
  /** It lives in a hive of comb, a queen, workers and drones. */
  readonly hive?: boolean;
  /** A flea's home in its place, and how far treating only the pet has gone. */
  readonly home?: { readonly treat: number };
  /** Its colony on a face of the comb, in its place, and two counts. */
  readonly colony?: {
    readonly honey: number;
    readonly lay: number;
    /** One step of its work drawn large in place of the whole comb. */
    readonly close?: ColonyClose;
  };
  /** The abdomen's rings that are banded, the first 1; every one without. */
  readonly bandRings?: readonly number[];
  readonly sting: boolean;
  readonly hairs: boolean;
  /** The coat of long soft hair, over the thorax or the whole body. */
  readonly pile?: "thorax" | "body";
  readonly ocelli: boolean;
  readonly q: Proportions;
  readonly colors: InsectColors;
  readonly outline?: string;
  readonly feeling: InsectFeeling;
  readonly stride: number;
  readonly flap: number;
  readonly view: (typeof VIEWS)[number];
  readonly facing: "right" | "left";
  readonly turn?: {
    readonly squash: number;
    readonly about: number;
    readonly shift: number;
  };
}

// ----- The body -----------------------------------------------------------------

/** Each abdomen's rings, its share of the body, its width and depth (of the length), and its outline. */
const ABDOMEN = {
  oval: {
    rings: 5,
    share: 0.46,
    rx: 0.13,
    ry: 0.12,
    shape: [
      [0, 0.32],
      [0.12, 0.75],
      [0.42, 1],
      [0.8, 0.82],
      [0.95, 0.4],
      [1, 0.06],
    ],
  },
  pointed: {
    rings: 6,
    share: 0.48,
    rx: 0.125,
    ry: 0.12,
    shape: [
      [0, 0.3],
      [0.1, 0.78],
      [0.32, 1],
      [0.7, 0.72],
      [0.92, 0.3],
      [1, 0.05],
    ],
  },
  long: {
    rings: 10,
    share: 0.66,
    rx: 0.042,
    ry: 0.046,
    shape: [
      [0, 1.3],
      [0.08, 1.15],
      [0.18, 0.72],
      [0.75, 0.8],
      [0.9, 0.95],
      [0.97, 0.75],
      [1, 0.3],
    ],
  },
  round: {
    rings: 2,
    share: 0.58,
    rx: 0.27,
    ry: 0.24,
    shape: [
      [0, 0.62],
      [0.12, 0.92],
      [0.4, 1],
      [0.75, 0.86],
      [0.93, 0.5],
      [1, 0.1],
    ],
  },
  // Short, as deep as it is long, its end rounded: a bumblebee's.
  plump: {
    rings: 6,
    share: 0.4,
    rx: 0.18,
    ry: 0.17,
    shape: [
      [0, 0.62],
      [0.14, 0.88],
      [0.4, 1],
      [0.66, 0.93],
      [0.85, 0.7],
      [0.95, 0.46],
      [1, 0.2],
    ],
  },
  // Long, flat and as wide as the thorax almost to its rounded end: a
  // stag beetle's.
  oblong: {
    rings: 6,
    share: 0.5,
    rx: 0.16,
    ry: 0.1,
    shape: [
      [0, 0.86],
      [0.12, 0.96],
      [0.35, 1],
      [0.66, 0.94],
      [0.86, 0.74],
      [0.96, 0.46],
      [1, 0.16],
    ],
  },
  // A grasshopper's: a long barrel, deepest by the thorax, its end narrow.
  tapered: {
    rings: 8,
    share: 0.6,
    rx: 0.075,
    ry: 0.085,
    shape: [
      [0, 1],
      [0.3, 0.98],
      [0.6, 0.82],
      [0.85, 0.56],
      [0.97, 0.36],
      [1, 0.2],
    ],
  },
  // A flea's: flat from side to side, as deep as it is half as long.
  deep: {
    rings: 7,
    share: 0.64,
    rx: 0.085,
    ry: 0.21,
    shape: [
      [0, 0.72],
      [0.2, 0.92],
      [0.45, 1],
      [0.68, 0.92],
      [0.82, 0.77],
      [0.92, 0.55],
      [0.98, 0.3],
      [1, 0.14],
    ],
  },
  // A cockroach's or a firefly's: long, broad and low, its sides even.
  flat: {
    rings: 8,
    share: 0.64,
    rx: 0.155,
    ry: 0.068,
    shape: [
      [0, 0.84],
      [0.15, 0.96],
      [0.4, 1],
      [0.7, 0.95],
      [0.88, 0.76],
      [0.97, 0.46],
      [1, 0.16],
    ],
  },
  // An aphid's: the most of it, small before and swelling behind.
  pear: {
    rings: 7,
    share: 0.66,
    rx: 0.2,
    ry: 0.175,
    shape: [
      [0, 0.56],
      [0.2, 0.78],
      [0.45, 0.96],
      [0.62, 1],
      [0.8, 0.86],
      [0.93, 0.55],
      [1, 0.16],
    ],
  },
  // A mantis's, with the part of the thorax its wings and back legs are on.
  slender: {
    rings: 9,
    share: 0.58,
    rx: 0.062,
    ry: 0.058,
    shape: [
      [0, 0.62],
      [0.12, 0.84],
      [0.35, 0.9],
      [0.62, 1],
      [0.84, 0.82],
      [0.96, 0.46],
      [1, 0.14],
    ],
  },
} as const;

/** How many rings a domed beetle's own abdomen has, under its elytra. */
const BARE_RINGS = 6;

/**
 * A domed beetle's hind wing, broad beyond its middle and rounded at its
 * tip: its leading edge, then its trailing edge back to the root.
 */
const DOMED_HIND: readonly (readonly [number, number])[] = (() => {
  const lead = rounded([
    [0, 0.01],
    [0.2, -0.03],
    [0.55, -0.05],
    [0.85, -0.02],
    [1, 0.09],
  ]);
  const trail = rounded([
    [0, 0.07],
    [0.15, 0.17],
    [0.4, 0.25],
    [0.65, 0.3],
    [0.85, 0.27],
    [0.96, 0.19],
    [1, 0.09],
  ]);
  const us = Array.from(
    // An even count, so one lies on the fold.
    { length: 23 },
    (_, i) => (i === 11 ? 0.5 : (1 - libm.cos((Math.PI * i) / 22)) / 2),
  );
  return [
    ...us.map((u) => [u, lead(u)] as const),
    ...us
      .slice(0, -1)
      .reverse()
      .map((u) => [u, trail(u)] as const),
  ];
})();

const HEAD_SHAPE = rounded([
  [0, 0.12],
  [0.08, 0.62],
  [0.25, 0.92],
  [0.55, 1],
  [0.85, 0.82],
  [1, 0.5],
]);

/** A stag beetle's: broad and level, its front square for the mandibles. */
const FLAT_HEAD = rounded([
  [0, 0.5],
  [0.1, 0.78],
  [0.35, 0.98],
  [0.7, 1],
  [0.92, 0.86],
  [1, 0.72],
]);

/** And its thorax, a plate as broad as the elytra it meets. */
const FLAT_THORAX: readonly (readonly [number, number])[] = [
  [0, 0.78],
  [0.15, 0.94],
  [0.5, 1],
  [0.85, 0.97],
  [1, 0.88],
];

/** A grasshopper's: deep, its face dropping straight from the brow. */
const DEEP_HEAD = rounded([
  [0, 0.5],
  [0.08, 0.78],
  [0.3, 0.96],
  [0.6, 1],
  [0.88, 0.94],
  [1, 0.86],
]);

/** Its thorax, under a saddle as wide as the abdomen it runs into. */
const SADDLE_THORAX: readonly (readonly [number, number])[] = [
  [0, 0.86],
  [0.2, 0.96],
  [0.5, 0.98],
  [0.8, 1],
  [1, 0.96],
];

/** A flea's: a helmet, running into the thorax with no neck. */
const HELMET_HEAD = rounded([
  [0, 0.3],
  [0.1, 0.52],
  [0.35, 0.78],
  [0.7, 0.94],
  [1, 1],
]);

/** A mantis's: a triangle, broadest between the eyes. */
const TRIANGLE_HEAD = rounded([
  [0, 0.2],
  [0.12, 0.34],
  [0.45, 0.62],
  [0.78, 0.98],
  [0.92, 0.94],
  [1, 0.4],
]);

/** Its neck: long and narrow, swelling a little over the forelegs. */
const LONG_THORAX: readonly (readonly [number, number])[] = [
  [0, 0.7],
  [0.14, 0.98],
  [0.3, 1],
  [0.48, 0.72],
  [0.85, 0.66],
  [1, 0.8],
];

/** A flat insect's: a low plate as broad as the wings behind it. */
const LOW_THORAX: readonly (readonly [number, number])[] = [
  [0, 0.46],
  [0.25, 0.78],
  [0.6, 0.94],
  [1, 0.92],
];

/** An aphid's: no wider than its head, running into the abdomen. */
const PEAR_THORAX: readonly (readonly [number, number])[] = [
  [0, 0.56],
  [0.4, 0.78],
  [1, 1],
];

/** A flea's: each of its rings a step deeper than the one before. */
const WEDGE_THORAX: readonly (readonly [number, number])[] = [
  [0, 0.66],
  [0.3, 0.78],
  [0.65, 0.9],
  [1, 1],
];

/** The body's measures for a build. */
interface Plan {
  readonly L: number;
  readonly head: number;
  readonly thorax: number;
  readonly abdomen: number;
  readonly waist: number;
  readonly R: number;
  readonly leg: number;
}

const HEAD_SHARE: Partial<Record<(typeof ABDOMENS)[number], number>> = {
  tapered: 0.12,
  deep: 0.15,
  flat: 0.1,
  pear: 0.1,
  slender: 0.075,
};
const THORAX_SHARE: Partial<Record<(typeof ABDOMENS)[number], number>> = {
  tapered: 0.28,
  deep: 0.26,
  flat: 0.24,
  pear: 0.2,
  slender: 0.34,
};

/** The low, the pear and the slender: how wide and deep a head and a thorax, over the length. */
const FORMS: Partial<
  Record<
    (typeof ABDOMENS)[number],
    {
      readonly head: readonly [number, number];
      readonly thorax: readonly [number, number];
      readonly shape: readonly (readonly [number, number])[];
    }
  >
> = {
  flat: { head: [0.085, 0.052], thorax: [0.15, 0.066], shape: LOW_THORAX },
  pear: { head: [0.085, 0.075], thorax: [0.112, 0.1], shape: PEAR_THORAX },
  slender: { head: [0.07, 0.034], thorax: [0.034, 0.03], shape: LONG_THORAX },
};

/** How far up a mantis holds its long neck, in degrees. */
const NECK = 38;

/** Each part's share of the body's length, before they are summed. */
function sharesOf(b: InsectBuild) {
  const round = b.abdomen === "round";
  const flat = b.abdomen === "oblong";
  const head =
    (HEAD_SHARE[b.abdomen] ??
      (flat ? 0.19 : round ? 0.11 : b.abdomen === "long" ? 0.12 : 0.19)) *
    b.q.head;
  const thorax =
    (THORAX_SHARE[b.abdomen] ??
      (flat ? 0.163 : round ? 0.17 : b.abdomen === "long" ? 0.2 : 0.3)) *
    b.q.thorax;
  const waist = b.waist === "broad" ? 0 : b.waist === "narrow" ? 0.03 : 0.06;
  const abdomen = ABDOMEN[b.abdomen].share * b.q.abdomen;
  return { head, thorax, waist, abdomen };
}

/**
 * A worker's build as one of its colony's castes (insect-colony.ts). The
 * queen's head, thorax, legs and wings are a worker's, and what she has
 * more is all abdomen; a drone is larger all over, stouter, with eyes
 * twice as large and no sting.
 */
/** How much stouter a drone is than a worker, by its girth. */
const STOUT = 1.15;

function asCaste(b: InsectBuild, caste: Caste): InsectBuild {
  if (caste === "worker") {
    return b;
  }
  const k = LONG[caste];
  const q = b.q;
  if (caste === "drone") {
    return {
      ...b,
      sting: false,
      abdomen: "oval",
      q: {
        ...q,
        length: q.length * k,
        girth: q.girth * STOUT,
        // The head grows with the body and its girth, and the eyes twice.
        eye: (q.eye * 2) / (k * STOUT),
      },
    };
  }
  const s = sharesOf(b);
  const fore = s.head + s.thorax + s.waist;
  return {
    ...b,
    q: {
      ...q,
      length: q.length * k,
      abdomen: (q.abdomen * (k * (fore + s.abdomen) - fore)) / s.abdomen,
      girth: (q.girth * 1.12) / k,
      legs: q.legs / k,
      wings: q.wings / k,
      antennae: q.antennae / k,
    },
  };
}

function planOf(b: InsectBuild): Plan {
  const L = LENGTH * b.q.length;
  const { head, thorax, waist, abdomen } = sharesOf(b);
  const sum = head + thorax + waist + abdomen;
  return {
    L,
    head: (L * head) / sum,
    thorax: (L * thorax) / sum,
    abdomen: (L * abdomen) / sum,
    waist: (L * waist) / sum,
    R: 0.1 * L * b.q.girth,
    leg: L * 0.5 * b.q.legs,
  };
}

interface Motion {
  readonly beat: number;
}

function motionOf(b: InsectBuild): Motion {
  return {
    beat: b.flap === 0 ? 0 : libm.sin(2 * Math.PI * cycle(b.flap).phase),
  };
}

/** The plates head first: head, thorax, a waist, the abdomen's rings. */
function platesOf(b: InsectBuild, pl: Plan): Plate[] {
  const f = b.feeling;
  const g = b.q.girth;
  const a = ABDOMEN[b.abdomen];
  const round = b.abdomen === "round";
  const stout = b.abdomen === "plump";
  const flat = b.abdomen === "oblong";
  const barrel = b.abdomen === "tapered";
  const deep = b.abdomen === "deep";
  const form = FORMS[b.abdomen];
  const grasps = b.forelegs === "raptorial";
  const out: Plate[] = [
    {
      part: "head",
      len: pl.head,
      rx:
        pl.L *
        (form !== undefined
          ? form.head[0]
          : round
            ? 0.1
            : flat
              ? 0.12
              : barrel
                ? 0.066
                : deep
                  ? 0.05
                  : 0.082) *
        g *
        Math.sqrt(b.q.head),
      ry:
        pl.L *
        (form !== undefined
          ? form.head[1]
          : flat
            ? 0.062
            : barrel
              ? 0.09
              : deep
                ? 0.118
                : 0.08) *
        g *
        Math.sqrt(b.q.head),
      // Bowed to feed, raised when alert; a grasshopper's and a flea's
      // hang with the mouth below.
      bend:
        (grasps ? NECK + 48 : barrel ? 34 : deep ? 14 : 0) +
        (grasps ? 12 : 38) * f.feed * (barrel || deep ? 0.5 : 1) -
        12 * f.antennae * (1 - f.feed),
      shape: grasps
        ? TRIANGLE_HEAD
        : flat
          ? FLAT_HEAD
          : barrel
            ? DEEP_HEAD
            : deep
              ? HELMET_HEAD
              : HEAD_SHAPE,
      n: 10,
    },
    {
      part: "thorax",
      len: pl.thorax,
      // Flight muscles fill a winged thorax; a wingless one is slender.
      rx:
        pl.L *
        (form !== undefined
          ? form.thorax[0]
          : round
            ? 0.19
            : b.abdomen === "long"
              ? 0.075
              : stout || flat
                ? 0.15
                : barrel
                  ? 0.078
                  : deep
                    ? 0.075
                    : 0.09) *
        g *
        (b.wings === "none" && !deep && form === undefined ? 0.7 : 1),
      ry:
        pl.L *
        (form !== undefined
          ? form.thorax[1]
          : round
            ? 0.13
            : b.abdomen === "long"
              ? 0.085
              : stout
                ? 0.15
                : deep
                  ? 0.157
                  : 0.09) *
        g *
        (b.wings === "none" && !deep && form === undefined ? 0.78 : 1),
      bend: 0,
      shape: rounded(
        form !== undefined
          ? form.shape
          : flat
            ? FLAT_THORAX
            : barrel
              ? SADDLE_THORAX
              : deep
                ? WEDGE_THORAX
                : round
                  ? [
                      [0, 0.5],
                      [0.25, 0.85],
                      [0.7, 1],
                      [1, 0.96],
                    ]
                  : [
                      [0, stout ? 0.3 : 0.42],
                      [stout ? 0.14 : 0.2, stout ? 0.78 : 0.88],
                      [0.5, 1],
                      [0.85, 0.9],
                      [1, 0.55],
                    ],
      ),
      n: 10,
    },
  ];
  if (b.waist !== "broad") {
    out.push({
      part: "waist",
      len: pl.waist,
      rx: pl.L * 0.022 * g,
      ry: pl.L * (b.waist === "node" ? 0.05 : 0.022) * g,
      bend: 10 * f.curl,
      shape: () => 1,
      ...(b.waist === "node"
        ? {
            deep: rounded([
              [0, 0.35],
              [0.45, 1],
              [0.75, 0.6],
              [1, 0.4],
            ]),
          }
        : {}),
      n: 5,
    });
  }
  const shape = rounded(a.shape.map(([u, v]) => [u, v] as const));
  const domed = b.domed === true;
  const k = domed ? BARE_RINGS : a.rings;
  // A beetle's dome is its elytra: lifted, they bare a softer, flatter
  // abdomen beneath.
  const bare = domed ? 0.7 : b.wings === "elytra" ? openOf(b) : 0;
  // Shut elytra are one rigid cover: the abdomen under them cannot curl.
  const curl =
    b.wings === "elytra" ? 0 : f.curl * (b.abdomen === "long" ? 50 : 105);
  for (let i = 0; i < k; i++) {
    const u0 = i / k;
    const u1 = (i + 1) / k;
    // Each ring a little narrower at its joints, where the plates meet.
    const ring = (u: number): number =>
      shape(lerp(u0, u1, u)) *
      (k > 2 ? 1 - (domed ? 0.025 : 0.07) * libm.pow(2 * u - 1, 8) : 1);
    out.push({
      part: "abdomen",
      len: pl.abdomen / k,
      rx: pl.L * a.rx * g * lerp(1, 0.8, bare),
      ry: pl.L * a.ry * g * lerp(1, 0.62, bare),
      // The first ring sags a little from the waist; a curl spreads
      // over the rest.
      bend:
        (i === 0
          ? grasps
            ? 2 - NECK
            : deep || form !== undefined
              ? 0
              : b.waist === "broad"
                ? 4
                : 18
          : 0) + (i === 0 ? 0 : curl / (k - 1)),
      shape: ring,
      n: !domed && round ? 9 : b.abdomen === "long" ? 4 : 6,
    });
  }
  return out;
}

interface Body {
  readonly pl: Plan;
  readonly ch: ReturnType<typeof chain>;
  readonly head: Placed;
  readonly thorax: Placed;
  readonly abdomen: Placed[];
  readonly legs: Limb[];
  /** The legs' sets in the walk and their names. */
  readonly height: number;
}

const LEG_NAMES = ["fore", "mid", "hind"] as const;

/** Where each leg's foot stands, from its root: ahead, out, as shares of the leg. */
const STANCE: Readonly<
  Record<(typeof LEG_NAMES)[number], readonly [number, number]>
> = {
  fore: [0.5, 0.52],
  mid: [0.02, 0.66],
  hind: [-0.58, 0.6],
};

/** Each leg's segments, as shares of the leg: coxa, femur, tibia, tarsus. */
const SEGMENTS: Readonly<
  Record<(typeof LEG_NAMES)[number], readonly number[]>
> = {
  fore: [0.08, 0.34, 0.34, 0.26],
  mid: [0.08, 0.38, 0.38, 0.28],
  hind: [0.1, 0.46, 0.5, 0.32],
};

function bodyOf(b: InsectBuild): Body {
  const pl = planOf(b);
  const f = b.feeling;
  const plates = platesOf(b, pl);
  const thoraxPlate = plates[1]!;
  // The thorax held at the legs' height, its front reared in a threat.
  const standing =
    (b.abdomen === "deep"
      ? ABDOMEN.deep.ry * pl.L * b.q.girth
      : thoraxPlate.ry) +
    pl.leg * (0.1 + 0.16 * f.raise) * (b.abdomen === "round" ? 0.55 : 1);
  const jump = jumpOf(b);
  const height =
    standing * (1 - 0.18 * jump.landing) +
    (b.jumps === undefined ? 0 : liftOf(b, pl, jump));
  const grasps = b.forelegs === "raptorial";
  // A mantis holds its neck up; its wings and its back legs stay level.
  const neck = grasps ? NECK + 8 * f.rear : 0;
  const pitch = (grasps ? 0 : -16 * f.rear) + neck + pitchAt(jump);
  const front: V3 = [
    pl.thorax / 2,
    0,
    height +
      (grasps ? 1 : 0.25) * pl.thorax * libm.sin((pitch * Math.PI) / 180),
  ];
  const ch = chain(plates, 1, front, pitch);
  const head = ch.plates[0]!;
  const thorax = ch.plates[1]!;
  const abdomen = ch.plates.filter((p) => p.plate.part === "abdomen");
  return {
    pl,
    ch,
    head,
    thorax,
    abdomen,
    legs: legsOf(b, pl, thorax, abdomen),
    height,
  };
}

const jumpOf = (b: InsectBuild): Jump =>
  b.jumps === undefined ? STANDING : jumpAt(b.hop ?? 0);

/**
 * A jumping leg's segments, as shares of the body: coxa, femur, tibia and
 * tarsus. A locust's thigh and shin are each over half its body long; a
 * flea's long leg is shared among four.
 */
const JUMP_LEG: Readonly<
  Record<Jumper, readonly [number, number, number, number]>
> = {
  knee: [0.03, 0.54, 0.54, 0.12],
  hip: [0.17, 0.21, 0.23, 0.26],
};

/** The way a jumping leg pushes, in degrees above the ground. */
const PUSH = (55 * Math.PI) / 180;

/** How far a jumping leg reaches as its foot leaves the ground. */
function reachOf(b: InsectBuild, pl: Plan): number {
  const [c, f, t, s] = JUMP_LEG[b.jumps ?? "knee"];
  return pl.L * (c + 0.995 * (f + t) + s);
}

/** How high a jump has the body, over its standing height. */
function liftOf(b: InsectBuild, pl: Plan, j: Jump): number {
  // A locust's hip is low, and a flea's is high already.
  const hip = pl.L * (b.jumps === "hip" ? 0.22 : 0.12);
  const off = reachOf(b, pl) * libm.sin(PUSH) - hip;
  return liftAt(j, off, 0.16 * pl.L + 0.35 * off);
}

const mix3 = (a: V3, b: V3, t: number): V3 => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];

/** Where a jumping leg joins the thorax. */
function jumpRoot(b: InsectBuild, th: Placed, side: -1 | 1): V3 {
  const [rx, ry] = radiiAt(th, 0.86);
  return b.jumps === "hip"
    ? onPlate(th, 0.86, -0.25 * ry, side * 0.8 * rx)
    : onPlate(th, 0.86, -0.4 * ry, side * 0.9 * rx);
}

/**
 * A hind leg that jumps. Standing, its knee is high and its foot behind.
 * To jump it folds shut under the body; as it straightens, the foot stays
 * where it stands and the body is thrown up and forward from it, drawn in
 * place, so the foot goes back. In the air it trails, then comes forward
 * to land. To sing, it is held folded and the thigh rocks on the wing.
 */
function jumpingLeg(b: InsectBuild, pl: Plan, th: Placed, side: -1 | 1): Limb {
  const hip = b.jumps === "hip";
  const j = jumpOf(b);
  const L = pl.L;
  const [c, f, t, s] = JUMP_LEG[b.jumps ?? "knee"].map((x) => x * L) as [
    number,
    number,
    number,
    number,
  ];
  const root = jumpRoot(b, th, side);
  const away = norm3([-libm.cos(PUSH), side * 0.04, -libm.sin(PUSH)]);
  const thrown = thrownAt(j);
  // The coxa hangs down and a little back, and swings back with the push.
  const hang = norm3([hip ? -0.35 : -0.2, side * 0.25, -1]);
  const coxa = add3(root, scale3(norm3(mix3(hang, away, thrown)), c));
  const low = -root[2];
  const stand: V3 = [(hip ? -0.62 : -0.78) * L, side * 0.1 * L, low];
  const reach = reachOf(b, pl);
  // Standing, the foot lies back from a heel held just off the ground.
  const heel = (hip ? 0.05 : 0.02) * L;
  const flat = norm3([-1, side * 0.3, -heel / s]);
  // A locust's shin folds under its thigh, the heel just behind the hip,
  // so the thigh lies back along the body.
  const tucked = (down: number): V3 =>
    add3(sub3(coxa, root), add3([-0.3 * down, 0, -down], scale3(flat, s)));
  let toe = stand;
  if (j !== STANDING && j.air === 0) {
    const shut: V3 = hip
      ? [-0.3 * L, side * 0.05 * L, low]
      : [tucked(coxa[2] - heel)[0], hang[1] * c + flat[1] * s, low];
    // The foot stays where it was planted, the body thrown on from it.
    const pushed: V3 = [-reach * libm.cos(PUSH), shut[1], low];
    toe = mix3(mix3(stand, shut, j.bent), pushed, j.push);
  } else if (j.air > 0 && j.air < 1) {
    const { hop: _hop, ...still } = b;
    const under = jumpRoot(b, bodyOf(still).thorax, side)[2];
    toe = mix3([stand[0], stand[1], -under], scale3(away, reach), thrown);
  }
  let along = norm3(mix3(flat, away, thrown));
  if (b.feeling.fly > 0) {
    // Folded back along the body in flight.
    toe = mix3(toe, tucked(0.05 * L), b.feeling.fly);
  }
  let ankle = sub3(add3(root, toe), scale3(along, s));
  const song = chirpAt(b.chirp ?? 0);
  if (song.raised > 0) {
    const a = ((24 + 13 * song.stroke) * Math.PI) / 180;
    const back = a - (13 * Math.PI) / 180;
    const held = add3(coxa, [
      -f * libm.cos(a) + t * 0.97 * libm.cos(back),
      side * 0.02 * L,
      f * libm.sin(a) - t * 0.97 * libm.sin(back),
    ]);
    ankle = mix3(ankle, held, song.raised);
    along = norm3(mix3(along, norm3([0.5, side * 0.3, -0.8]), song.raised));
  }
  const d = sub3(ankle, coxa);
  const span = Math.min(
    Math.max(Math.hypot(d[0], d[1], d[2]), Math.abs(f - t) + 0.02 * L),
    (f + t) * 0.999,
  );
  const dir = norm3(d);
  const x = (f * f - t * t + span * span) / (2 * span);
  const h = Math.sqrt(Math.max(0, f * f - x * x));
  // The knees are held in against the body while the legs are folded.
  const splay =
    0.22 * (1 - 0.9 * Math.max(j.bent, thrown, b.feeling.fly, song.raised));
  const pole: V3 = [-0.35, side * splay, 1];
  const sd = norm3(sub3(pole, scale3(dir, dot3(pole, dir))), [0, 0, 1]);
  const knee = add3(coxa, add3(scale3(dir, x), scale3(sd, h)));
  const end = add3(coxa, scale3(dir, span));
  const r = (hip ? 0.034 : 0.02) * L;
  return {
    key: `hindleg${side === 1 ? "Far" : ""}`,
    side,
    joints: [
      root,
      coxa,
      knee,
      end,
      add3(end, scale3(along, 0.5 * s)),
      add3(end, scale3(along, s)),
    ],
    segments: ["coxa", "femur", "tibia", "tarsus", "claw"],
    radii: (hip
      ? [1.5, 1.15, 0.72, 0.42, 0.3, 0.16]
      : [1.6, 1.5, 0.95, 0.6, 0.5, 0.3]
    ).map((k) => k * r),
  };
}

/**
 * The six legs, from the thorax's underside: each coxa down, the femur
 * out and up to the knee, the tibia down to the tarsus, which lies on
 * the ground. In the walk the front and hind legs of one side step with
 * the middle leg of the other; in flight the legs are drawn up.
 */
function legsOf(
  b: InsectBuild,
  pl: Plan,
  front: Placed,
  abdomen: readonly Placed[],
): Limb[] {
  const f = b.feeling;
  const out: Limb[] = [];
  const S = 0.38 * pl.leg;
  // Off the ground in a jump, the other legs hang once they can't reach it.
  const off =
    b.jumps === undefined
      ? f.fly
      : Math.max(
          f.fly,
          smoothstep(liftOf(b, pl, jumpOf(b)) / (0.22 * pl.leg + 0.02 * pl.L)),
        );
  const grasps = b.forelegs === "raptorial";
  for (const [i, name] of LEG_NAMES.entries()) {
    // A mantis's neck carries only its forelegs.
    const th = !grasps || name === "fore" ? front : abdomen[i - 1]!;
    for (const side of [-1, 1] as const) {
      if (grasps && name === "fore") {
        const [rx, ry] = radiiAt(th, 0.2);
        out.push({
          key: `foreleg${side === 1 ? "Far" : ""}`,
          side,
          joints: graspingLeg(
            onPlate(th, 0.2, -0.5 * ry, side * 0.7 * rx),
            strikeAt(b.strike ?? 0),
            pl.L * b.q.legs,
            side,
          ),
          segments: ["coxa", "femur", "tibia", "tarsus"],
          radii: [0.02, 0.024, 0.016, 0.012, 0.008].map((r) => r * pl.L),
        });
        continue;
      }
      if (name === "hind" && b.jumps !== undefined) {
        out.push(jumpingLeg(b, pl, th, side));
        continue;
      }
      const key = `${name}leg${side === 1 ? "Far" : ""}`;
      const u = grasps ? 0.5 : [0.24, 0.52, 0.8][i]!;
      const [rx, ry] = radiiAt(th, u);
      const root = onPlate(th, u, -0.62 * ry, side * 0.42 * rx);
      const seg = SEGMENTS[name].map((s) => s * pl.leg);
      const r =
        pl.R *
        (b.abdomen === "long" ? 0.12 : grasps ? 0.085 : 0.15) *
        (name === "hind" ? 1.08 : 1);
      const radii = [r, r * 0.95, r * 0.8, r * 0.45, r * 0.3, r * 0.22];
      const tucked = name === "fore" && b.forelegs === "tucked";
      const coxa = add3(root, [0, side * seg[0]! * 0.4, -seg[0]! * 0.9]);
      if (tucked) {
        // A butterfly's small forelegs, held folded against the thorax.
        const knee = add3(coxa, [
          seg[1]! * 0.35,
          side * seg[1]! * 0.2,
          -seg[1]! * 0.3,
        ]);
        const tip = add3(knee, [seg[2]! * 0.55, side * 0.02, seg[2]! * 0.1]);
        out.push({
          key,
          side,
          joints: [root, coxa, knee, tip],
          segments: ["coxa", "femur", "tibia"],
          radii: radii.slice(0, 4).map((x) => x * 0.7),
        });
        continue;
      }
      const set: 0 | 1 = (name === "mid") === (side === -1) ? 1 : 0;
      const st = stepOf(b.stride, set);
      const [ahead, outward] =
        grasps && name === "mid" ? ([0.5, 0.62] as const) : STANCE[name];
      const ground: V3 = [
        root[0] + ahead * pl.leg + st.along * S,
        side * (Math.abs(root[1]) + outward * pl.leg * (1 - 0.18 * f.raise)),
        st.lift * 0.12 * pl.leg,
      ];
      // In flight the legs hang drawn up under the body.
      const hang: V3 = [
        root[0] +
          (name === "fore" ? 0.12 : name === "mid" ? -0.18 : -0.45) * pl.leg,
        side * (Math.abs(root[1]) + 0.22 * pl.leg),
        root[2] - 0.3 * pl.leg,
      ];
      const foot: V3 = [
        lerp(ground[0], hang[0], off),
        lerp(ground[1], hang[1], off),
        lerp(ground[2], hang[2], off),
      ];
      // The tarsus lies along the ground, out and toward the leg's end.
      const tdir = norm3([
        ahead >= 0.3 ? 0.55 : ahead < -0.3 ? -0.75 : 0.05,
        side * 0.75,
        0,
      ]);
      const ankle = sub3(foot, scale3(tdir, seg[3]!));
      const lifted: V3 = [ankle[0], ankle[1], ankle[2] + seg[3]! * 0.28];
      const pole: V3 = [ahead >= 0 ? -0.2 : 0.3, side * 0.7, 1];
      const a = seg[1]!;
      const c = seg[2]!;
      const d = sub3(lifted, coxa);
      const reach = Math.min(Math.hypot(d[0], d[1], d[2]), (a + c) * 0.999);
      const dir = norm3(d);
      const x = (a * a - c * c + reach * reach) / (2 * reach);
      const h = Math.sqrt(Math.max(0, a * a - x * x));
      const sd = norm3(sub3(pole, scale3(dir, dot3(pole, dir))), [0, 0, 1]);
      const knee = add3(coxa, add3(scale3(dir, x), scale3(sd, h)));
      const end = add3(coxa, scale3(dir, reach));
      const mid = add3(end, scale3(sub3(foot, end), 0.5));
      out.push({
        key,
        side,
        joints: [
          root,
          coxa,
          knee,
          end,
          [mid[0], mid[1], mid[2] + seg[3]! * 0.06],
          foot,
        ],
        segments: ["coxa", "femur", "tibia", "tarsus", "claw"],
        radii,
      });
    }
  }
  return out;
}

// ----- Markings -----------------------------------------------------------------

/** Where a build's spots lie on the abdomen (or its elytra): along it and round it. */
function spotPlaces(n: number): [number, number][] {
  const pairs: [number, number][] = [
    [0.36, 52],
    [0.62, 30],
    [0.7, 82],
    [0.3, 90],
    [0.84, 48],
    [0.48, 70],
  ];
  const out: [number, number][] = n % 2 === 1 ? [[0.1, 0]] : [];
  for (let i = 0; i < Math.floor(n / 2) && i < pairs.length; i++) {
    out.push(pairs[i]!, [pairs[i]![0], -pairs[i]![1]]);
  }
  return out;
}

function piecesOf(b: InsectBuild, body: Body) {
  const c = b.colors;
  const ab = body.abdomen;
  const domed = b.domed === true;
  const elytraShut = !domed && b.wings === "elytra" && openOf(b) < 0.25;
  return (j: number, p: Placed): Piece[] => {
    const out: Piece[] = [];
    if (p === body.thorax && c.collar !== undefined && b.pile === undefined) {
      // Pale patches at the front corners of the thorax: a ladybird's.
      for (const sd of [-1, 1] as const) {
        const q = patch(
          p,
          j,
          "pattern",
          `collar${sd > 0 ? "L" : "R"}`,
          c.collar,
          0.04,
          0.4,
          sd * 50,
          sd * 100,
        );
        if (q !== null) {
          out.push(q);
        }
      }
    }
    if (p === body.thorax && b.abdomen === "tapered") {
      // The saddle over its thorax, down to its sides.
      const q = patch(
        p,
        j,
        "pronotum",
        "pronotum",
        toned(c.thorax, -0.07),
        0,
        0.8,
        -118,
        118,
      );
      if (q !== null) {
        out.push(q);
      }
    }
    if (p === body.thorax && b.abdomen === "deep") {
      // Its three rings, each with a dark edge.
      for (const [i, u] of [0.32, 0.64, 0.95].entries()) {
        const q = patch(
          p,
          j,
          "thorax",
          `ring${i}`,
          toned(c.thorax, -0.16),
          u,
          u + 0.012,
          -180,
          180,
        );
        if (q !== null) {
          out.push(q);
        }
      }
    }
    const k = ab.indexOf(p);
    if (k < 0) {
      return out;
    }
    if (b.lantern !== undefined && k >= ab.length - b.lantern.rings) {
      // Its last rings light underneath, and up their sides with the
      // elytra off them.
      for (const sd of [-1, 1] as const) {
        const q = patch(
          p,
          j,
          "lantern",
          `light${sd > 0 ? "L" : "R"}${k}`,
          lanternColor(b.lantern, glowAt(b.glow ?? 0)),
          0,
          1,
          sd * (elytraShut ? 92 : 58),
          sd * 180,
        );
        if (q !== null) {
          out.push(q);
        }
      }
    }
    if (elytraShut) {
      const wide = b.lantern === undefined ? 108 : 92;
      const e = patch(p, j, "elytra", "elytra", c.elytra, 0, 1, -wide, wide);
      if (e !== null) {
        out.push(e);
      }
      if (c.margin !== undefined) {
        // A pale margin round each, and down the seam where they meet.
        for (const [id, a, z] of [
          ["marginL", wide - 22, wide],
          ["marginR", 22 - wide, -wide],
          ["marginMid", -7, 7],
        ] as const) {
          const m = patch(p, j, "elytra", id, c.margin, 0, 1, a, z);
          if (m !== null) {
            out.push(m);
          }
        }
      }
      const s = patch(
        p,
        j,
        "elytra",
        "suture",
        toned(c.elytra, -0.3),
        0,
        1,
        -2.5,
        2.5,
      );
      if (s !== null) {
        out.push(s);
      }
    }
    if (b.pile === "body" || domed) {
      // Its markings are the pile's own (pileOf), or its elytra's.
      return out;
    }
    if (c.tip !== undefined && k >= ab.length - 2) {
      const t = patch(p, j, "pattern", `tip${k}`, c.tip, 0, 1, -180, 180);
      if (t !== null) {
        out.push(t);
      }
    }
    if (
      b.markings === "bands" &&
      (b.bandRings === undefined || b.bandRings.includes(k + 1))
    ) {
      // A dark band on the back half of each ring, round its back and sides.
      const q = patch(
        p,
        j,
        "pattern",
        `band${k}`,
        c.accent,
        0.5 - 0.3 * (b.q.marks - 1),
        1,
        -128,
        128,
      );
      if (q !== null && k < ab.length - (ab.length > 4 ? 0 : 0)) {
        out.push(q);
      }
    }
    if (b.markings === "stripe") {
      // A dark stripe down the back, widening toward the tip.
      const w = 14 + 26 * (k / Math.max(1, ab.length - 1));
      const q = patch(
        p,
        j,
        "pattern",
        "stripe",
        c.accent,
        0,
        1,
        -w * b.q.marks,
        w * b.q.marks,
      );
      if (q !== null && k > 0) {
        out.push(q);
      }
    }
    if (b.markings === "spots" && b.wings !== "tegmina") {
      for (const [i, [at, theta]] of spotPlaces(b.marks).entries()) {
        const q = spotOn(
          ab,
          j,
          p,
          "pattern",
          `spot${i}`,
          c.accent,
          at,
          theta,
          0.075 * b.q.marks,
          15 * b.q.marks,
        );
        if (q !== null) {
          out.push(q);
        }
      }
    }
    return out;
  };
}

// ----- Wings ------------------------------------------------------------------------

/** Each wing's outline, [along the span, along the chord] in spans. */
const WING_SHAPES = {
  membranous: {
    fore: [
      [0, 0.02],
      [0.3, -0.035],
      [0.7, -0.05],
      [0.93, -0.01],
      [1, 0.06],
      [0.95, 0.15],
      [0.72, 0.25],
      [0.42, 0.27],
      [0.16, 0.2],
      [0.03, 0.1],
    ],
    hind: [
      [0, 0.02],
      [0.5, -0.02],
      [0.88, 0.0],
      [1, 0.06],
      [0.86, 0.16],
      [0.5, 0.21],
      [0.2, 0.17],
      [0.04, 0.09],
    ],
    span: [0.5, 0.36],
  },
  net: {
    fore: [
      [0, -0.01],
      [0.5, -0.035],
      [0.9, -0.03],
      [1, 0.02],
      [0.96, 0.07],
      [0.6, 0.12],
      [0.3, 0.12],
      [0.08, 0.09],
      [0, 0.05],
    ],
    hind: [
      [0, -0.01],
      [0.5, -0.035],
      [0.9, -0.03],
      [1, 0.02],
      [0.95, 0.08],
      [0.6, 0.14],
      [0.25, 0.21],
      [0.07, 0.22],
      [0, 0.08],
    ],
    span: [0.6, 0.58],
  },
  scaled: {
    fore: [
      [0, 0],
      [0.5, -0.06],
      [0.95, -0.04],
      [1, 0.01],
      [0.9, 0.28],
      [0.72, 0.52],
      [0.5, 0.6],
      [0.25, 0.48],
      [0.05, 0.15],
    ],
    hind: [
      [0, 0.02],
      [0.35, 0],
      [0.66, 0.08],
      [0.82, 0.26],
      [0.8, 0.5],
      [0.62, 0.7],
      [0.38, 0.76],
      [0.16, 0.6],
      [0.03, 0.3],
    ],
    span: [0.62, 0.48],
  },
  elytra: {
    // Each a half of the dome, as wide as half the abdomen.
    fore: [
      [0, -0.06],
      [0.3, -0.24],
      [0.7, -0.24],
      [0.96, -0.1],
      [0.98, 0.06],
      [0.7, 0.16],
      [0.3, 0.16],
      [0.04, 0.08],
    ],
    hind: [
      [0, 0.02],
      [0.3, -0.03],
      [0.75, -0.04],
      [1, 0.04],
      [0.9, 0.16],
      [0.55, 0.24],
      [0.2, 0.2],
      [0.03, 0.08],
    ],
    span: [0.5, 0.75],
  },
  halteres: {
    // A fly's one pair: a long oval, narrow at the root, rounded at the tip.
    fore: [
      [0, 0.01],
      [0.25, -0.05],
      [0.6, -0.08],
      [0.88, -0.06],
      [1, 0.03],
      [0.94, 0.13],
      [0.72, 0.2],
      [0.42, 0.2],
      [0.16, 0.13],
      [0.03, 0.06],
    ],
    // Not a wing: the halteres are drawn as knobbed stalks (halteresOf).
    hind: [],
    span: [0.62, 0],
  },
  tegmina: {
    // Narrow and leathery, over a broad fan that folds beneath it.
    fore: [
      [0, 0.02],
      [0.06, -0.02],
      [0.3, -0.035],
      [0.7, -0.03],
      [0.93, -0.005],
      [1, 0.045],
      [0.97, 0.1],
      [0.85, 0.135],
      [0.5, 0.145],
      [0.2, 0.13],
      [0.04, 0.09],
    ],
    hind: [
      [0, 0],
      [0.4, -0.04],
      [0.85, -0.02],
      [1, 0.08],
      [0.95, 0.24],
      [0.8, 0.4],
      [0.58, 0.52],
      [0.34, 0.54],
      [0.14, 0.42],
      [0.02, 0.2],
    ],
    span: [0.8, 0.74],
  },
} as const;

/** A wing's hinge angles: raised from level, and swept back from straight out. */
const POSES: Readonly<
  Record<
    (typeof WING_RESTS)[number] | "out",
    { fore: [number, number]; hind: [number, number] }
  >
> = {
  folded: { fore: [10, 84], hind: [6, 87] },
  spread: { fore: [6, 4], hind: [4, 12] },
  upright: { fore: [84, 22], hind: [82, 34] },
  flat: { fore: [0, 91], hind: [4, 88] },
  out: { fore: [12, -10], hind: [8, 24] },
};

/** A grasshopper's forewings at rest: straight back, along its sides. */
const ROOFED: { fore: [number, number]; hind: [number, number] } = {
  fore: [0, 91],
  hind: [4, 88],
};

/**
 * How long a domed beetle's hind wing is, of its abdomen: as long as one
 * fold across it lets lie under the elytra. A seven-spot ladybird's folds
 * twice, and is longer by a third.
 */
const DOMED_WING = 1.78;

/** How far the wings are opened from rest, 0 to 1: a beetle's elytra open only to fly. */
function openOf(b: InsectBuild): number {
  return clamp(
    b.wings === "elytra"
      ? b.feeling.fly
      : Math.max(b.feeling.spread, b.feeling.fly),
  );
}

interface Wing {
  readonly key: string;
  readonly which: "fore" | "hind";
  readonly side: -1 | 1;
  readonly root: V3;
  /** Along the span, along the chord, each scaled to the span. */
  readonly S: V3;
  readonly C: V3;
  readonly span: number;
  readonly shape: readonly (readonly [number, number])[];
  readonly hard: boolean;
  /** How far a wing that folds across its middle is unfolded, 0 to 1. */
  readonly out?: number;
  /** How far a wing that folds like a fan is open, 0 to 1. */
  readonly fan?: number;
}

/**
 * How far a cricket raises its wings to sing, and parts them, in degrees:
 * never clear of each other, so the scraper stays on the file.
 */
const SING = { raise: 36, part: 7 } as const;
/** How far up a pair laid flat tilts to its outer edge, in degrees. */
const FLAT_LEAN = 13;

/** A cricket's wings in their song; any other's silent. */
const wingSongOf = (b: InsectBuild): WingSong =>
  b.trill === undefined ? SILENT : wingSongAt(b.trill);

function wingsOf(b: InsectBuild, body: Body, mo: Motion): Wing[] {
  if (b.wings === "none") {
    return [];
  }
  const shapes = WING_SHAPES[b.wings];
  const open = openOf(b);
  const out: Wing[] = [];
  const th = body.thorax;
  const elytra = b.wings === "elytra";
  const domed = b.domed === true;
  const shares = caseShares(open);
  const tegmina = b.wings === "tegmina";
  const laid = b.rest === "flat";
  const song = wingSongOf(b);
  // A mantis's wings are on the part its neck joins, over its back legs.
  const base = b.forelegs === "raptorial" ? body.abdomen[0]! : th;
  for (const which of ["fore", "hind"] as const) {
    // A fly's hind pair is its halteres, drawn apart.
    if (b.wings === "halteres" && which === "hind") {
      continue;
    }
    // A beetle's hind wings stay folded under its elytra until it opens them.
    if (domed ? shares.cases === 0 : elytra && open < 0.25) {
      continue;
    }
    // A grasshopper's are folded like a fan under its leathery forewings.
    if (tegmina && which === "hind" && open === 0) {
      continue;
    }
    // Domed elytra are shells, drawn apart (casesDrawn).
    if (domed && which === "fore") {
      continue;
    }
    const rest: { fore: [number, number]; hind: [number, number] } = elytra
      ? { fore: [6, 86], hind: [4, 88] }
      : tegmina
        ? ROOFED
        : POSES[b.rest];
    const out0: { fore: [number, number]; hind: [number, number] } = elytra
      ? { fore: [48, 52], hind: [10, 14] }
      : POSES.out;
    const [r0, r1] = rest[which];
    const [o0, o1] = out0[which];
    const beat = elytra && which === "fore" ? 0 : mo.beat * open;
    const amp = b.wings === "scaled" ? 62 : 55;
    const spread = domed ? shares.wings : open;
    const lift = lerp(r0, o0, spread) + amp * beat;
    const sings = which === "fore" ? song : SILENT;
    const sweep = lerp(r1, o1, spread) - SING.part * sings.parted;
    // A domed beetle's stands on the part its elytra cover, and folded
    // lies low and narrow under them.
    const u = domed ? 0.97 : which === "fore" ? (elytra ? 0.9 : 0.36) : 0.64;
    const high = domed
      ? lerp(0.15, 0.72, spread)
      : tegmina
        ? lerp(laid ? (which === "fore" ? 0.92 : 0.8) : 0.05, 0.72, spread)
        : 0.72;
    const wide = tegmina ? lerp(laid ? 0.86 : 1.02, 0.45, spread) : 0.45;
    const [rx, ry] = radiiAt(base, u);
    // Laid flat, each wing is broad enough to lie across the other.
    const across = laid
      ? Math.max(rx, ...body.abdomen.map((p) => radiiAt(p, 0.5)[0]))
      : 0;
    for (const side of [-1, 1] as const) {
      const root = onPlate(base, u, high * ry, side * wide * rx);
      let S: V3 = [0, side, 0];
      let C: V3 = [-1, 0, 0];
      S = rotate3(S, [0, 0, 1], side * sweep);
      C = rotate3(C, [0, 0, 1], side * sweep);
      S = rotate3(S, [1, 0, 0], side * lift);
      C = rotate3(C, [1, 0, 0], side * lift);
      if (tegmina) {
        // Closed, they lean together like a roof over the back.
        C = rotate3(
          C,
          S,
          side * (laid ? FLAT_LEAN * (1 - sings.raised) : 48) * (1 - spread),
        );
      }
      // Pitched with the thorax, and raised from it to sing.
      const pitch = base.pitch - SING.raise * sings.raised;
      S = rotate3(S, [0, 1, 0], -pitch);
      C = rotate3(C, [0, 1, 0], -pitch);
      const span = domed
        ? DOMED_WING * body.pl.abdomen * b.q.wings
        : body.pl.L *
          (which === "fore" ? shapes.span[0] : shapes.span[1]) *
          b.q.wings *
          (elytra && which === "fore" ? body.pl.abdomen / body.pl.L / 0.5 : 1);
      if (elytra && which === "fore" && b.abdomen === "flat") {
        // Long and narrow, as the body they cover is.
        C = scale3(C, 0.62);
      }
      if (laid && which === "fore") {
        C = scale3(C, lerp((1.42 * across) / (0.145 * span), 1.15, spread));
      }
      out.push({
        key: `${elytra && which === "fore" ? "elytra" : `${which}wing`}${side === 1 ? "Far" : ""}`,
        which,
        side,
        root,
        S,
        C,
        span,
        shape: domed ? DOMED_HIND : shapes[which],
        hard: elytra && which === "fore",
        ...(tegmina && which === "hind" ? { fan: spread } : {}),
        ...(domed ? { out: shares.wings } : {}),
      });
    }
  }
  return out;
}

const wingPoint = (w: Wing, s: number, c: number): V3 =>
  add3(
    w.root,
    add3(
      scale3(w.S, (w.out === undefined ? s : unfolded(s, w.out)) * w.span),
      scale3(
        w.C,
        c *
          w.span *
          (w.out !== undefined
            ? lerp(0.4, 1, w.out)
            : w.fan !== undefined
              ? lerp(0.2, 1, w.fan)
              : 1),
      ),
    ),
  );

/** The dome a beetle's elytra make, over its abdomen, its front close on the thorax. */
function domeOf(b: InsectBuild, body: Body): Dome {
  const a = ABDOMEN[b.abdomen];
  const root = body.abdomen[0]!;
  const ahead = 0.035 * body.pl.abdomen;
  const half = rounded(a.shape.map(([u, v]) => [u, v] as const));
  const [widest] = a.shape.reduce((p, q) => (q[1] > p[1] ? q : p));
  return {
    root: { ...root, front: add3(root.front, scale3(root.dir, -ahead)) },
    length: body.pl.abdomen * 1.01 + ahead,
    rx: body.pl.L * a.rx * b.q.girth,
    ry: body.pl.L * a.ry * b.q.girth,
    // Behind its widest place it closes in one round curve.
    shape: (u) => {
      const t = clamp((u - widest) / (1 - widest));
      return u <= widest ? half(u) : Math.sqrt(1 - t * t * t);
    },
  };
}

/** A domed beetle's two elytra as they are held, the far one first. */
const heldCases = (b: InsectBuild, body: Body) =>
  casesOf(domeOf(b, body), caseShares(openOf(b)).cases);

/** A domed beetle's two elytra, drawn: the far one, then the near one. */
function casesDrawn(
  b: InsectBuild,
  cam: Camera,
  body: Body,
  tone: (color: string, k: number) => string,
): readonly [Element, Element] {
  const paint = (side: -1 | 1) => ({
    color: b.colors.elytra,
    accent: b.colors.accent,
    ...(b.outline === undefined ? {} : { outline: b.outline }),
    tone,
    far: side === 1 && cam.sin < 0.9 ? -0.3 : 0,
    // A spot on the middle of the back is half on each.
    spots:
      b.markings === "spots"
        ? spotPlaces(b.marks)
            .filter(([, t]) => t === 0 || t * side > 0)
            .map(([at, t]): [number, number] => [at, Math.abs(t)])
        : [],
    spotLong: 0.075 * b.q.marks,
    spotWide: 15 * b.q.marks,
    line: 0.0035 * body.pl.L,
  });
  const [far, near] = heldCases(b, body);
  return [drawCase(far, cam, paint(1)), drawCase(near, cam, paint(-1))];
}

/** A fly's haltere: a stalk from the back of the thorax to a knob. */
interface Haltere {
  readonly key: string;
  readonly side: -1 | 1;
  readonly root: V3;
  readonly tip: V3;
  readonly r: number;
}

/**
 * A fly's halteres, its hind wings reduced to knobbed stalks behind the
 * wings' roots, hanging back and down at rest and beating against the
 * wings in flight.
 */
function halteresOf(b: InsectBuild, body: Body, mo: Motion): Haltere[] {
  if (b.wings !== "halteres") {
    return [];
  }
  const th = body.thorax;
  const [rx, ry] = radiiAt(th, 0.88);
  const len = body.pl.L * 0.075 * b.q.wings;
  const beat = mo.beat * openOf(b);
  return ([-1, 1] as const).map((side) => {
    const root = onPlate(th, 0.88, 0.3 * ry, side * 0.78 * rx);
    const d = norm3(
      add3(
        scale3(th.dir, 0.6),
        add3([0, side * 0.45, 0], scale3(th.up, -0.5 - 0.6 * beat)),
      ),
    );
    return {
      key: side === 1 ? "haltereFar" : "haltere",
      side,
      root,
      tip: add3(root, scale3(d, len)),
      r: len * 0.2,
    };
  });
}

function drawHaltere(
  b: InsectBuild,
  cam: Camera,
  h: Haltere,
  tone: (color: string, k: number) => string,
): Element {
  const k = h.side === 1 && cam.sin < 0.9 ? -0.4 : 0.1;
  const color = tone(toned(b.colors.thorax, 0.22), k);
  const a = project(cam, h.root);
  const z = project(cam, h.tip);
  return group({ key: h.key }, [
    polygon(capsulePts(a, z, h.r * 0.28, h.r * 0.28), {
      key: "stalk",
      ...painted(b.outline)(color),
    }),
    polygon(
      Array.from({ length: 12 }, (_, i): Vec => {
        const t = (2 * Math.PI * i) / 12;
        return [z[0] + h.r * libm.cos(t), z[1] + h.r * libm.sin(t)];
      }),
      { key: "knob", ...painted(b.outline)(color) },
    ),
  ]);
}

/** A mosquito's proboscis, from its root under the head to its tip. */
function piercingOf(b: InsectBuild, body: Body): [V3, V3] {
  const h = body.head;
  const [, hy] = radiiAt(h, 0.2);
  if (b.sap !== undefined) {
    // A beak, set down upright on the stem it drinks from.
    const root = onPlate(h, 0.16, -hy * 0.7);
    return [root, [root[0] - 0.015 * body.pl.L, 0, 0]];
  }
  // Held forward and a little down, tipped down to bite.
  const down = b.abdomen === "deep" ? 34 : 0;
  const a = ((28 + down + (42 - 0.6 * down) * b.feeling.feed) * Math.PI) / 180;
  const dir = norm3(
    add3(scale3(h.dir, -libm.cos(a)), scale3(h.up, -libm.sin(a))),
  );
  const root = onPlate(h, 0.06, -hy * 0.4);
  return [root, add3(root, scale3(dir, body.pl.L * 0.3 * b.q.mandibles))];
}

/**
 * The wing's veins. A butterfly's run from the base to a cell in the
 * wing's middle, and from the cell's outer edge out to the margin; a
 * clear wing's fan from the base, and a dragonfly's are crossed by a
 * dense net.
 */
function veinsOf(b: InsectBuild, w: Wing): [number, number][][] {
  const pts = w.shape;
  const n = pts.length;
  const hub: [number, number] = [0.06, 0.06];
  const out: [number, number][][] = [];
  if (w.out !== undefined) {
    // Two along the leading edge, stiff, and a few fanned behind them.
    const at = (s: number, t: number): [number, number] => [
      s,
      lerp(edgeAt(pts, s, -1), edgeAt(pts, s, 1), t),
    ];
    // In short steps, with one on the fold, so each bends where the wing does.
    const bent = (line: [number, number][]): [number, number][] =>
      line.flatMap((z, i) => {
        const a = line[i - 1];
        if (a === undefined) {
          return [z];
        }
        const ts = Array.from({ length: 8 }, (_, j) => (j + 1) / 8);
        const fold = (0.5 - a[0]) / (z[0] - a[0]);
        return (
          fold > 0 && fold < 1 ? [...ts, fold].sort((p, q) => p - q) : ts
        ).map((t): [number, number] => [
          lerp(a[0], z[0], t),
          lerp(a[1], z[1], t),
        ]);
      });
    return [
      [hub, at(0.3, 0.08), at(0.5, 0.07), at(0.7, 0.08), at(0.9, 0.16)],
      [hub, at(0.3, 0.2), at(0.5, 0.22), at(0.65, 0.3), at(0.8, 0.44)],
      [hub, at(0.3, 0.42), at(0.5, 0.52), at(0.65, 0.68), at(0.76, 0.9)],
      [hub, at(0.25, 0.6), at(0.46, 0.94)],
      [hub, at(0.15, 0.7), at(0.28, 0.94)],
    ].map(bent);
  }
  if (b.wings === "tegmina" && w.which === "fore") {
    // Long veins that run its length, close to the leading edge.
    return [0.18, 0.4, 0.64, 0.85].map((t) =>
      Array.from({ length: 9 }, (_, i): [number, number] => {
        const s = 0.05 + (0.1 * t + 0.84 - 0.16 * t) * (i / 8);
        return [s, lerp(edgeAt(pts, s, -1), edgeAt(pts, s, 1), t)];
      }),
    );
  }
  const targets: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[i]!;
    const z = pts[(i + 1) % n]!;
    if (a[0] >= 0.3) {
      targets.push([a[0] * 0.98, a[1]]);
    }
    if (b.wings === "scaled" && a[0] >= 0.3 && z[0] >= 0.3) {
      targets.push([((a[0] + z[0]) / 2) * 0.98, (a[1] + z[1]) / 2]);
    }
  }
  if (b.wings === "scaled") {
    const starts = targets.map((p): [number, number] => [
      lerp(hub[0], p[0], 0.45),
      lerp(hub[1], p[1], 0.4),
    ]);
    out.push([hub, starts[0]!], [hub, starts[starts.length - 1]!], starts);
    for (const [i, p] of targets.entries()) {
      out.push([starts[i]!, p]);
    }
    return out;
  }
  for (const p of targets) {
    out.push([hub, [lerp(hub[0], p[0], 0.45), lerp(hub[1], p[1], 0.38)], p]);
  }
  if (b.wings === "net") {
    // A dragonfly's dense net of cross veins between its long veins.
    for (let k = 1; k < 18; k++) {
      const s = k / 18;
      out.push([
        [s, edgeAt(pts, s, -1)],
        [s, edgeAt(pts, s, 1)],
      ]);
    }
  }
  return out;
}

/** The chord coordinate of a wing's leading (-1) or trailing (1) edge at s. */
function edgeAt(
  pts: readonly (readonly [number, number])[],
  s: number,
  sd: -1 | 1,
): number {
  let best = sd < 0 ? Infinity : -Infinity;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i]!;
    const z = pts[(i + 1) % n]!;
    if ((a[0] - s) * (z[0] - s) <= 0 && a[0] !== z[0]) {
      const c = lerp(a[1], z[1], (s - a[0]) / (z[0] - a[0]));
      best = sd < 0 ? Math.min(best, c) : Math.max(best, c);
    }
  }
  return Number.isFinite(best) ? best * 0.92 : 0;
}

function drawWing(
  b: InsectBuild,
  cam: Camera,
  w: Wing,
  tone: (color: string, k: number) => string,
): Element {
  const c = b.colors;
  const toP = (s: number, ch: number): Vec => project(cam, wingPoint(w, s, ch));
  const outline = w.shape.map(([s, ch]) => toP(s, ch));
  // Which face shows: its upper side or its under side.
  const upper = w.side * dot3(cross3(w.S, w.C), toViewer(cam)) >= 0;
  const k = w.side === 1 && cam.sin < 0.9 ? -0.3 : 0;
  const els: Element[] = [];
  if (w.hard) {
    // A beetle's elytron, opened: hard and colored as when shut, with its spots.
    els.push(
      polygon(outline, {
        key: "shell",
        ...painted(b.outline)(tone(c.elytra, upper ? k : k - 0.25)),
      }),
    );
    if (b.markings === "spots" && upper) {
      for (const [i, [at, theta]] of spotPlaces(b.marks).entries()) {
        if (theta * -w.side < 0 && theta !== 0) {
          continue;
        }
        const s = 0.15 + 0.75 * at;
        const ch = 0.12 - (Math.abs(theta) / 90) * 0.28;
        const r = 0.07 * b.q.marks;
        els.push(
          polygon(
            Array.from({ length: 12 }, (_, m) => {
              const a = (2 * Math.PI * m) / 12;
              return toP(s + r * libm.cos(a), ch + r * 0.8 * libm.sin(a));
            }),
            { key: `spot${i}`, fill: tone(c.accent, k), stroke: null },
          ),
        );
      }
    }
    return group({ key: w.key }, els);
  }
  const scaled = b.wings === "scaled";
  // A grasshopper's forewings are leather, its hind wings clear.
  const leather = b.wings === "tegmina" && w.which === "fore";
  const fill =
    b.wings === "tegmina"
      ? leather
        ? c.wing
        : c.underside
      : scaled
        ? upper
          ? c.wing
          : c.underside
        : c.wing;
  const vein = tone(c.veins, k);
  if (scaled) {
    // The margin: the wing in its border color, its middle inset in its own.
    els.push(
      polygon(outline, {
        key: "border",
        fill: tone(c.border, k),
        stroke: null,
      }),
    );
    const inset = 0.84;
    const inner = w.shape.map(([s, ch]) =>
      toP(0.04 + (s - 0.04) * inset, 0.05 + (ch - 0.05) * inset),
    );
    els.push(
      polygon(inner, { key: "membrane", fill: tone(fill, k), stroke: null }),
    );
    // The white dots in the margin, between the edge and the inset.
    const dots: Element[] = [];
    let d = 0;
    for (let i = 0; i < w.shape.length; i++) {
      const a = w.shape[i]!;
      const z = w.shape[(i + 1) % w.shape.length]!;
      if (a[0] < 0.4 && z[0] < 0.4) {
        continue;
      }
      for (const f of [0.3, 0.7]) {
        const s = lerp(a[0], z[0], f);
        const ch = lerp(a[1], z[1], f);
        const m = toP(0.04 + (s - 0.04) * 0.92, 0.05 + (ch - 0.05) * 0.92);
        const r = 0.012 * w.span;
        dots.push(
          polygon(
            Array.from({ length: 8 }, (_, q): Vec => [
              m[0] + r * libm.cos((q * Math.PI) / 4),
              m[1] + r * libm.sin((q * Math.PI) / 4),
            ]),
            { key: `dot${d++}`, fill: tone(c.dots, k), stroke: null },
          ),
        );
      }
    }
    els.push(group({ key: "dots" }, dots));
  } else {
    // Folded back, its outer half lies over its inner half: two layers.
    const folded = w.out !== undefined && w.out < 0.5;
    const part = (key: string, pts: readonly Vec[]): Element =>
      polygon(pts, {
        key,
        fill: tone(fill, leather && !upper ? k - 0.15 : k),
        stroke: null,
        ...(leather ? {} : { opacity: 0.3 }),
      });
    const half = (keep: (s: number) => boolean): Vec[] =>
      w.shape.filter(([s]) => keep(s)).map(([s, ch]) => toP(s, ch));
    els.push(
      ...(folded
        ? [
            part(
              "membrane",
              half((s) => s <= 0.5),
            ),
            part(
              "folded",
              half((s) => s >= 0.5),
            ),
          ]
        : [part("membrane", outline)]),
    );
  }
  if (leather && b.markings === "spots") {
    // Blotches along it, small and uneven, always in the same places.
    const blots = Array.from({ length: b.marks }, (_, i) => {
      const s = 0.14 + (0.78 * (i + 0.5)) / b.marks;
      const ch = [0.02, 0.085, 0.045, 0.11][i % 4]!;
      const r = (0.016 + 0.007 * ((i * 5) % 3)) * b.q.marks;
      return polygon(
        Array.from({ length: 10 }, (_, m) => {
          const a = (2 * Math.PI * m) / 10;
          return toP(s + 1.5 * r * libm.cos(a), ch + r * libm.sin(a));
        }),
        { key: `spot${i}`, fill: tone(c.accent, k), stroke: null },
      );
    });
    els.push(group({ key: "pattern" }, blots));
  }
  const veins = veinsOf(b, w);
  els.push(
    path(
      veins.flatMap((line) => P.polyline(line.map(([s, ch]) => toP(s, ch)))),
      {
        key: "veins",
        color: vein,
        width:
          (scaled ? 0.0045 : 0.0018) * b.q.length * LENGTH * (scaled ? 1.6 : 1),
        cap: "round",
        join: "round",
      },
    ),
  );
  els.push(
    path(P.polyline(outline, true), {
      key: "edge",
      color: vein,
      width: 0.0026 * LENGTH * b.q.length,
      join: "round",
    }),
  );
  if (b.wings === "net") {
    // The pterostigma, a dark cell on the leading edge near the tip.
    const s0 = 0.84;
    const s1 = 0.91;
    els.push(
      polygon(
        [
          toP(s0, edgeAt(w.shape, s0, -1)),
          toP(s1, edgeAt(w.shape, s1, -1)),
          toP(s1, edgeAt(w.shape, s1, -1) + 0.03),
          toP(s0, edgeAt(w.shape, s0, -1) + 0.03),
        ],
        { key: "stigma", fill: tone(c.veins, k), stroke: null },
      ),
    );
  }
  return group({ key: w.key }, els);
}

// ----- The head's parts ---------------------------------------------------------

interface HeadParts {
  readonly eyes: {
    readonly side: -1 | 1;
    readonly center: V3;
    readonly axes: [V3, V3, V3];
    readonly out: V3;
  }[];
  readonly antennae: Limb[];
  readonly mouth: V3;
}

function headPartsOf(b: InsectBuild, body: Body): HeadParts {
  const h = body.head;
  const f = b.feeling;
  const [hx, hy] = radiiAt(h, 0.5);
  const net = b.wings === "net";
  const eyes: HeadParts["eyes"] = [];
  const er = hx * (net ? 0.8 : b.abdomen === "round" ? 0.42 : 0.6) * b.q.eye;
  for (const side of [-1, 1] as const) {
    // On the sides of the head; a dragonfly's wrap round it, meeting on top.
    const theta = ((net ? 48 : 78) * Math.PI) / 180;
    const along = net ? 0.42 : 0.42;
    const out = norm3(
      add3(scale3(h.up, libm.cos(theta)), [0, side * libm.sin(theta), 0]),
    );
    const center = add3(
      onPlate(h, along),
      add3(scale3(h.up, hy * libm.cos(theta) * 0.72), [
        0,
        side * hx * libm.sin(theta) * 0.72,
        0,
      ]),
    );
    const t = scale3(h.dir, -1);
    const across = norm3(cross3(out, t));
    eyes.push({
      side,
      center,
      out,
      axes: [
        scale3(out, er * 0.62),
        scale3(t, er * (net ? 1.05 : 0.8)),
        scale3(across, er * (net ? 1.1 : 1.15)),
      ],
    });
  }
  const antennae: Limb[] = [];
  if (b.antennae === "grooved") {
    // Short clubs, laid back in a groove behind each eye, clear of the fur.
    for (const side of [-1, 1] as const) {
      const [wx] = radiiAt(h, 0.66);
      const size = 0.045 * body.pl.L * b.q.antennae;
      const root = onPlate(h, 0.6, hy * 0.12, side * wx * 0.96);
      const tip = add3(
        root,
        scale3(norm3(add3(h.dir, scale3(h.up, -0.8))), size),
      );
      antennae.push({
        key: side === 1 ? "antennaFar" : "antenna",
        side,
        joints: [root, mix3(root, tip, 0.4), tip],
        segments: ["scape", "club"],
        radii: [0.16 * size, 0.2 * size, 0.34 * size],
      });
    }
  }
  const A =
    body.pl.L *
    b.q.antennae *
    (b.antennae === "bristle"
      ? 0.07
      : b.antennae === "clubbed"
        ? 0.42
        : b.antennae === "elbowed"
          ? 0.34
          : 0.4);
  const raise = lerp(-10, 42, f.antennae) + (b.abdomen === "tapered" ? 40 : 0);
  for (const side of b.antennae === "grooved" ? [] : ([-1, 1] as const)) {
    const root = onPlate(h, 0.24, hy * 0.55, side * hx * 0.38);
    const fwd = scale3(h.dir, -1);
    const dirAt = (yaw: number, up: number): V3 => {
      let d = rotate3(fwd, [0, 0, 1], side * yaw);
      d = rotate3(d, norm3(cross3([0, 0, 1], d)), -up);
      return norm3(d);
    };
    const r = body.pl.R * 0.06;
    let joints: V3[];
    let segments: string[];
    let radii: number[];
    if (b.antennae === "comb") {
      // A long scape out and forward, then a short run bent forward from
      // the elbow to its comb (combOf).
      const elbow = add3(root, scale3(dirAt(62, raise * 0.5 + 8), A * 0.5));
      const m = add3(elbow, scale3(dirAt(12, raise * 0.5 - 10), A * 0.26));
      const tip = add3(m, scale3(dirAt(2, raise * 0.5 - 16), A * 0.24));
      joints = [root, elbow, m, tip];
      segments = ["scape", "flagellum", "club"];
      radii = [r * 1.1, r, r * 0.9, r * 0.8];
    } else if (b.antennae === "elbowed") {
      // A long scape up and forward, then the flagellum bent down from the elbow.
      const elbow = add3(root, scale3(dirAt(18, raise + 25), A * 0.36));
      const m = add3(elbow, scale3(dirAt(34, raise - 18), A * 0.36));
      const tip = add3(m, scale3(dirAt(40, raise - 32), A * 0.28));
      joints = [root, elbow, m, tip];
      segments = ["scape", "flagellum", "club"];
      radii = [r, r * 0.9, r * 0.85, r * 1.05];
    } else {
      const bend = b.antennae === "thread" ? 12 : 4;
      const pts: V3[] = [root];
      let d = dirAt(24, raise);
      for (let i = 0; i < 4; i++) {
        pts.push(add3(pts[pts.length - 1]!, scale3(d, A / 4)));
        d = rotate3(d, norm3(cross3([0, 0, 1], d)), bend);
      }
      joints = pts;
      segments = ["scape", "flagellum", "flagellum2", "tip"];
      radii =
        b.antennae === "clubbed"
          ? [r * 0.8, r * 0.7, r * 0.65, r * 0.7, r * 2.2]
          : [r, r * 0.85, r * 0.7, r * 0.55, r * 0.4];
    }
    antennae.push({
      key: side === 1 ? "antennaFar" : "antenna",
      side,
      joints,
      segments,
      radii,
    });
  }
  // Under the front of a level head, below its long mandibles.
  const low = b.mouth === "antlers" ? 0.8 : 0.35;
  return { eyes, antennae, mouth: onPlate(h, 0.02, -hy * low) };
}

/**
 * The plates of a comb antenna: four flat leaves standing off the inner
 * side of its end, which can't be folded shut.
 */
function combOf(
  b: InsectBuild,
  cam: Camera,
  l: Limb,
  color: string,
  size: number,
): Element {
  const a = l.joints[2]!;
  const z = l.joints[3]!;
  const along = norm3(sub3(z, a));
  const inner = norm3(
    add3(scale3(cross3([0, 0, 1], along), -l.side), scale3(along, 0.35)),
  );
  return group(
    { key: "comb" },
    [0.1, 0.4, 0.7, 1].map((t, i) => {
      const at = add3(a, scale3(sub3(z, a), t));
      return polygon(
        capsulePts(
          project(cam, at),
          project(cam, add3(at, scale3(inner, size * (1 - 0.08 * (3 - i))))),
          size * 0.1,
          size * 0.16,
        ),
        { key: `plate${i}`, ...painted(b.outline)(color) },
      );
    }),
  );
}

/**
 * A male stag beetle's mandible, flat and level: its middle line and its
 * half width along it, as shares of its length, ahead and out from its
 * root. It bows out and in again, with a tooth on its inner edge and a
 * tip that forks.
 */
const ANTLER: readonly (readonly [number, number, number])[] = [
  [-0.04, 0, 0.085],
  [0.1, 0.07, 0.085],
  [0.26, 0.13, 0.07],
  [0.42, 0.15, 0.062],
  [0.56, 0.13, 0.064],
  [0.7, 0.085, 0.056],
  [0.82, 0.02, 0.05],
];

/** The points that stand off it: from a place on it to the point's tip, its half width. */
const TINES: readonly (readonly [
  readonly [number, number],
  readonly [number, number],
  number,
])[] = [
  // The inner tooth, then the two of the fork.
  [[0.56, 0.11], [0.66, -0.04], 0.045],
  [[0.8, 0.03], [1, 0.005], 0.046],
  [[0.8, 0.02], [0.88, -0.13], 0.042],
];

/** One mandible of a stag beetle's, open by its share. */
function antlerOf(
  b: InsectBuild,
  body: Body,
  side: -1 | 1,
): (ahead: number, out: number) => V3 {
  const h = body.head;
  const [hx] = radiiAt(h, 0.1);
  const root = onPlate(h, 0.05, 0, side * hx * 0.62);
  const M = body.pl.L * 0.39 * b.q.mandibles;
  const turn = side * (4 + 24 * b.feeling.gape);
  // Level with the head, a little raised.
  const fwd = rotate3(scale3(h.dir, -1), [0, 0, 1], turn);
  const lift = norm3(cross3(fwd, [0, 0, 1]));
  const ahead = rotate3(fwd, lift, 8);
  const across = scale3(norm3(cross3(h.up, ahead)), side);
  return (a, o) =>
    add3(root, add3(scale3(ahead, a * M), scale3(across, o * M)));
}

function drawAntler(
  b: InsectBuild,
  cam: Camera,
  body: Body,
  tone: (color: string, k: number) => string,
  side: -1 | 1,
): Element {
  const at = antlerOf(b, body, side);
  const to = (a: number, o: number): Vec => project(cam, at(a, o));
  const color = tone(b.colors.accent, side === 1 && cam.sin < 0.9 ? -0.35 : 0);
  const fill = painted(b.outline)(color);
  const edge = (sd: number): Vec[] =>
    ANTLER.map(([a, o, w], i) => {
      const [p, q] = [ANTLER[Math.max(0, i - 1)]!, ANTLER[i + 1] ?? ANTLER[i]!];
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      return to(
        a - (sd * w * (q[1] - p[1])) / d,
        o + (sd * w * (q[0] - p[0])) / d,
      );
    });
  return group({ key: `mandible${side === 1 ? "Far" : ""}` }, [
    ...TINES.map(([[a, o], [x, y], w], i) => {
      const d = Math.hypot(x - a, y - o);
      const [nx, ny] = [(-w * (y - o)) / d, (w * (x - a)) / d];
      return path(
        P.smooth(
          [
            to(a + nx, o + ny),
            to(lerp(a, x, 0.6) + 0.62 * nx, lerp(o, y, 0.6) + 0.62 * ny),
            to(x, y),
            to(lerp(a, x, 0.6) - 0.62 * nx, lerp(o, y, 0.6) - 0.62 * ny),
            to(a - nx, o - ny),
          ],
          true,
        ),
        { key: i === 0 ? "tooth" : `tine${i}`, ...fill },
      );
    }),
    path(P.smooth([...edge(1), ...edge(-1).reverse()], true), {
      key: "jaw",
      ...fill,
    }),
  ]);
}

function drawMouth(
  b: InsectBuild,
  cam: Camera,
  body: Body,
  tone: (color: string, k: number) => string,
  side: -1 | 1,
): Element[] {
  const h = body.head;
  const f = b.feeling;
  const [hx, hy] = radiiAt(h, 0.2);
  const color = toned(b.colors.head, -0.12);
  const fwd = scale3(h.dir, -1);
  const out: Element[] = [];
  if (b.mouth === "antlers") {
    return [drawAntler(b, cam, body, tone, side)];
  }
  if (b.mouth === "sponging") {
    // A fly's: a stout proboscis folded under the head, put down to
    // feed, ending in a fleshy pad.
    const reach = f.feed;
    if (side === -1 && reach >= 0.05) {
      const down = scale3(h.up, -1);
      const root = onPlate(h, 0.2, -hy * 0.75);
      const len = body.pl.L * 0.11 * reach;
      const tip = add3(root, add3(scale3(down, len), scale3(fwd, len * 0.3)));
      const r = body.pl.L * 0.016;
      const color = tone(toned(b.colors.head, -0.08), 0.1);
      out.push(
        group({ key: "proboscis" }, [
          polygon(
            capsulePts(project(cam, root), project(cam, tip), r, r * 0.8),
            { key: "stem", ...painted(b.outline)(color) },
          ),
          polygon(
            ellipsoid(
              cam,
              tip,
              [scale3(fwd, r * 2.2), [0, r * 1.6, 0], scale3(down, r * 0.9)],
              14,
            ),
            {
              key: "pad",
              ...painted(b.outline)(tone(toned(b.colors.head, 0.06), 0.1)),
            },
          ),
        ]),
      );
    }
    return out;
  }
  if (b.mouth === "piercing") {
    if (side === -1) {
      const [root, tip] = piercingOf(b, body);
      out.push(
        polygon(
          capsulePts(
            project(cam, root),
            project(cam, tip),
            body.pl.L * 0.009,
            body.pl.L * 0.004,
          ),
          {
            key: "proboscis",
            ...painted(b.outline)(tone(toned(b.colors.head, -0.06), 0.1)),
          },
        ),
      );
    }
    return out;
  }
  if (b.mouth !== "proboscis") {
    // A mandible either side, closing across the mouth, opening outward.
    const M =
      body.pl.L * 0.05 * b.q.mandibles * (b.mouth === "lapping" ? 0.6 : 1);
    const open = (b.mouth === "lapping" ? 12 : 30) * f.gape;
    const root = add3(onPlate(h, 0.06, -hy * 0.45), [0, side * hx * 0.45, 0]);
    let d = rotate3(fwd, [0, 0, 1], side * (-28 + open));
    d = rotate3(d, norm3(cross3([0, 0, 1], d)), 18);
    const big = b.q.mandibles > 1.6;
    const m1 = add3(root, scale3(d, M * 0.55));
    const d2 = rotate3(d, [0, 0, 1], -side * (big ? 30 : 48));
    const tip = add3(m1, scale3(d2, M * 0.5));
    const pts = [root, m1, tip].map((p) => project(cam, p));
    const r = body.pl.R * 0.08 * Math.min(2, Math.sqrt(b.q.mandibles));
    const k = side === 1 && cam.sin < 0.9 ? -0.4 : 0.1;
    const segs: Element[] = [];
    for (let i = 0; i < 2; i++) {
      segs.push(
        polygon(
          capsulePts(
            pts[i]!,
            pts[i + 1]!,
            r * (1 - 0.3 * i),
            r * (0.7 - 0.35 * i),
          ),
          {
            key: `part${i}`,
            ...painted(b.outline)(tone(color, k)),
          },
        ),
      );
    }
    if (big) {
      // A stag beetle's tooth on the inner edge.
      const t0 = project(
        cam,
        add3(m1, scale3(rotate3(d2, [0, 0, 1], -side * 70), M * 0.14)),
      );
      segs.push(
        polygon(capsulePts(pts[1]!, t0, r * 0.5, r * 0.15), {
          key: "tooth",
          ...painted(b.outline)(tone(color, k)),
        }),
      );
    }
    out.push(group({ key: `mandible${side === 1 ? "Far" : ""}` }, segs));
  }
  if ((b.mouth === "proboscis" || b.mouth === "lapping") && side === -1) {
    // A butterfly's proboscis coiled under its head, uncoiling to feed;
    // a bee's tongue folded under its head, reaching out to lap.
    const root = onPlate(h, 0.12, -hy * 0.7);
    const down = scale3(h.up, -1);
    const P0 = b.mouth === "proboscis" ? body.pl.L * 0.28 : body.pl.L * 0.11;
    const reach = f.feed;
    if (b.mouth === "lapping" && reach < 0.05) {
      return out;
    }
    const pts: Vec[] = [];
    const N = 24;
    for (let i = 0; i <= N; i++) {
      const s = i / N;
      // Straight: down and forward. Coiled: a spiral under the head.
      const straight = add3(
        root,
        add3(scale3(fwd, s * P0 * 0.45), scale3(down, s * P0 * 0.9)),
      );
      const a = s * 3.2 * Math.PI;
      const rr = P0 * 0.09 * (1 - 0.75 * s);
      const coil = add3(
        root,
        add3(
          scale3(fwd, rr * libm.sin(a) + P0 * 0.03),
          scale3(down, rr * (1 - libm.cos(a))),
        ),
      );
      const p =
        b.mouth === "lapping"
          ? straight
          : ([
              lerp(coil[0], straight[0], reach),
              lerp(coil[1], straight[1], reach),
              lerp(coil[2], straight[2], reach),
            ] as V3);
      pts.push(project(cam, [p[0], p[1] - 0.001, p[2]]));
    }
    const tip =
      b.mouth === "lapping"
        ? pts.slice(0, Math.max(2, Math.round(N * reach)) + 1)
        : pts;
    out.push(
      path(P.polyline(tip), {
        key: "proboscis",
        color: tone(
          b.mouth === "proboscis" ? toned(b.colors.head, -0.05) : "#c98a3c",
          0.1,
        ),
        width: body.pl.R * (b.mouth === "proboscis" ? 0.06 : 0.09),
        cap: "round",
        join: "round",
      }),
    );
  }
  return out;
}

function capsulePts(a: Vec, z: Vec, r0: number, r1: number): Vec[] {
  const ang = libm.atan2(z[1] - a[1], z[0] - a[0]);
  const pts: Vec[] = [];
  for (let i = 0; i <= 6; i++) {
    const t = ang + Math.PI / 2 + (Math.PI * i) / 6;
    pts.push([a[0] + r0 * libm.cos(t), a[1] + r0 * libm.sin(t)]);
  }
  for (let i = 0; i <= 6; i++) {
    const t = ang - Math.PI / 2 + (Math.PI * i) / 6;
    pts.push([z[0] + r1 * libm.cos(t), z[1] + r1 * libm.sin(t)]);
  }
  return pts;
}

function drawEye(
  b: InsectBuild,
  cam: Camera,
  e: HeadParts["eyes"][number],
  tone: (color: string, k: number) => string,
): Element {
  const c = b.colors.eye;
  const o = ellipsoid(cam, e.center, e.axes, 24);
  const glint = ellipsoid(
    cam,
    add3(
      e.center,
      add3(
        scale3(e.axes[0], 0.6),
        add3(scale3(e.axes[1], 0.25), scale3(e.axes[2], 0.35)),
      ),
    ),
    [scale3(e.axes[0], 0.15), scale3(e.axes[1], 0.18), scale3(e.axes[2], 0.18)],
    12,
  );
  // An eye as dark (or as light) as the head is ringed in a tone apart,
  // so it shows.
  const close = Math.abs(lightnessOf(c) - lightnessOf(b.colors.head)) < 0.14;
  const rim = close
    ? [
        polygon(
          ellipsoid(
            cam,
            e.center,
            [
              scale3(e.axes[0], 1.12),
              scale3(e.axes[1], 1.12),
              scale3(e.axes[2], 1.12),
            ],
            24,
          ),
          {
            key: "rim",
            fill: tone(
              toned(b.colors.head, isDark(b.colors.head) ? 0.16 : -0.16),
              0,
            ),
            stroke: null,
          },
        ),
      ]
    : [];
  return group({ key: e.side === 1 ? "eyeFar" : "eye" }, [
    ...rim,
    polygon(o, { key: "lens", ...painted(b.outline)(tone(c, 0)) }),
    polygon(glint, {
      key: "glint",
      fill: mix(tone(c, 0.6), SCLERA, isDark(c) ? 0.45 : 0.3),
      stroke: null,
      opacity: 0.85,
    }),
  ]);
}

/**
 * The pile, a coat of long soft hair standing off the body all round: a
 * furry bee's or a moth's. Each color lies in a band right across the
 * body, from one side's outline to the other, and frays both that outline
 * and the band behind it, whose hair it lies over. Drawn from the tail
 * end forward.
 */
function pileOf(
  b: InsectBuild,
  cam: Camera,
  body: Body,
  toner: ReturnType<typeof tonerOf>,
  tone: (p: V3) => number,
): Element[] {
  if (b.pile === undefined) {
    return [];
  }
  const c = b.colors;
  const R = body.pl.R;
  interface Band {
    readonly key: string;
    readonly part: string;
    readonly color: string;
    readonly at: V3;
    readonly near: Vec[];
    readonly far: Vec[];
  }
  const bands: Band[] = [];
  const v = toViewer(cam);
  // The two points of a plate's outline at `u` along it, the back's first.
  const edges = (p: Placed, u: number): [Vec, Vec] => {
    const [rx, ry] = radiiAt(p, u);
    const a = libm.atan2(v[1] / rx, dot3(p.up, v) / ry);
    const on = (th: number): Vec =>
      project(cam, onPlate(p, u, ry * libm.cos(th), rx * libm.sin(th)));
    return [on(a + Math.PI / 2), on(a - Math.PI / 2)];
  };
  const add = (
    key: string,
    part: string,
    color: string,
    p: Placed,
    u0: number,
    u1: number,
  ): void => {
    const last = bands.at(-1);
    const n = 5;
    const run = Array.from({ length: n + 1 }, (_, i) =>
      edges(p, lerp(u0, u1, i / n)),
    );
    if (last?.part === part && last.color === color) {
      last.near.push(...run.slice(1).map((e) => e[0]));
      last.far.push(...run.slice(1).map((e) => e[1]));
      return;
    }
    bands.push({
      key,
      part,
      color,
      at: onPlate(p, (u0 + u1) / 2),
      near: run.map((e) => e[0]),
      far: run.map((e) => e[1]),
    });
  };
  const collar = c.collar === undefined ? 0 : 0.4;
  if (c.collar !== undefined) {
    add("collar", "thorax", c.collar, body.thorax, 0.02, collar);
  }
  add("pileThorax", "thorax", c.thorax, body.thorax, collar || 0.02, 0.98);
  if (b.pile === "body") {
    const ab = body.abdomen;
    for (const [k, p] of ab.entries()) {
      const tip = c.tip !== undefined && k >= ab.length - 2;
      const banded =
        b.markings === "bands" &&
        (b.bandRings === undefined || b.bandRings.includes(k + 1));
      add(
        tip ? "tip" : banded ? `band${k}` : `pile${k}`,
        "abdomen",
        tip ? c.tip : banded ? c.accent : c.abdomen,
        p,
        k === 0 ? 0.05 : 0,
        1,
      );
    }
  }
  const long = 0.2 * R;
  const drawn = bands.map((d, i): [string, Element] => {
    const every = 0.13 * R;
    const ends = i === bands.length - 1 || bands[i + 1]!.part !== d.part;
    // From the near end of one side back along it, across behind, and up
    // the other.
    const [a, z] = [d.near[0]!, d.near.at(-1)!];
    const across = sub2(d.far[0]!, a);
    const way = sub2(z, a);
    const side = way[0] * across[1] - way[1] * across[0] > 0 ? -1 : 1;
    const other = side === 1 ? -1 : 1;
    const left = frayed(d.near, side, { long, every, lean: 1, seed: i });
    const right = frayed(d.far, other, { long, every, lean: 1, seed: i + 9 });
    const back = frayed([z, d.far.at(-1)!], side, {
      long: ends ? 0.7 * long : 1.2 * long,
      every: 0.16 * R,
      lean: 0,
      seed: i + 17,
    });
    const fill = toner(d.color, 0.1 + 0.2 * tone(d.at));
    const strokes = pileStrokes(d.near, d.far, long, i);
    const marking = d.key === "collar" || /^(band|tip)/.test(d.key);
    const coat = [
      polygon([...left, ...back.slice(1), ...right.reverse()], {
        key: "coat",
        ...painted(b.outline)(fill),
      }),
      path(
        strokes.flatMap((l) => P.polyline(l)),
        {
          key: "lie",
          color: toned(fill, isDark(d.color) ? 0.16 : -0.14),
          width: 0.035 * R,
          cap: "round",
        },
      ),
    ];
    return [
      d.part,
      group({ key: d.key }, marking ? [group({ key: "pattern" }, coat)] : coat),
    ];
  });
  // The abdomen's, then the thorax's over its root.
  const of = (part: string): Element[] => {
    const els = drawn.filter(([p]) => p === part).map(([, e]) => e);
    return els.length === 0
      ? []
      : [group({ key: part }, [group({ key: "hairs" }, els.reverse())])];
  };
  return [...of("abdomen"), ...of("thorax")];
}

function sub2(a: Vec, b: Vec): Vec {
  return [a[0] - b[0], a[1] - b[1]];
}

/** A few hairs lying on the pile between its two edges, pointing back. */
function pileStrokes(
  near: readonly Vec[],
  far: readonly Vec[],
  long: number,
  seed: number,
): Vec[][] {
  const out: Vec[][] = [];
  const n = near.length - 1;
  for (let i = 1; i < n; i += 2) {
    const [a, z] = [near[i]!, far[i]!];
    const [b, y] = [near[i + 1]!, far[i + 1]!];
    const rows = 5;
    for (let j = 0; j < rows; j++) {
      const t = (j + 0.3 + 0.4 * (((i + seed) >> 1) % 2)) / rows;
      const p: Vec = [lerp(a[0], z[0], t), lerp(a[1], z[1], t)];
      const q: Vec = [lerp(b[0], y[0], t), lerp(b[1], y[1], t)];
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const k = (0.55 * long) / d;
      out.push([p, [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]]);
    }
  }
  return out;
}

const CUT = "#f2d8c3";
const MUSCLE = "#b04a3c";
const PAD = "#e7b24a";
const TIGHT = "#ee7d1e";

/** A locust's hind leg: the thigh a club, the shin a spined rod. */
function drawKneeLeg(
  b: InsectBuild,
  cam: Camera,
  l: Limb,
  toner: (color: string, k: number) => string,
  k: number,
  F: number,
): Element {
  const c = b.colors;
  const filled = painted(b.outline);
  const pts = l.joints.map((p) => project(cam, p));
  const [root, hip, knee, ankle, mid, foot] = pts as [
    Vec,
    Vec,
    Vec,
    Vec,
    Vec,
    Vec,
  ];
  const r = l.radii;
  const color = toner(c.legs, k);
  const dark = toner(toned(c.legs, isDark(c.legs) ? 0.14 : -0.16), k);
  const len = Math.hypot(knee[0] - hip[0], knee[1] - hip[1]) || 1;
  const d: Vec = [(knee[0] - hip[0]) / len, (knee[1] - hip[1]) / len];
  const n: Vec = [d[1], -d[0]];
  // Along the thigh, and across it, its half depth there being 1.
  const on = (u: number, v: number): Vec => {
    const w = thigh(clamp(u)) * F * v;
    return [
      hip[0] + d[0] * u * len + n[0] * w,
      hip[1] + d[1] * u * len + n[1] * w,
    ];
  };
  const us = Array.from({ length: 19 }, (_, i) => i / 18);
  const between = (u0: number, u1: number, v0: number, v1: number): Vec[] => {
    const at = us.map((u) => lerp(u0, u1, u));
    return [
      ...at.map((u) => on(u, v0)),
      ...[...at].reverse().map((u) => on(u, v1)),
    ];
  };
  const seg = (
    key: string,
    a: Vec,
    z: Vec,
    r0: number,
    r1: number,
    more: Element[] = [],
  ): Element =>
    group({ key }, [
      ...more,
      polygon(capsulePts(a, z, r0, r1), { key: "shell", ...filled(color) }),
    ]);
  // Two rows of spines down the back of the shin.
  const shin: Vec = [ankle[0] - knee[0], ankle[1] - knee[1]];
  const m = Math.hypot(shin[0], shin[1]) || 1;
  const side: Vec = [-shin[1] / m, shin[0] / m];
  const spines = Array.from({ length: 8 }, (_, i): Vec[] => {
    const t = 0.32 + 0.085 * i;
    const a: Vec = [knee[0] + shin[0] * t, knee[1] + shin[1] * t];
    const q = 0.028 * F;
    return [
      a,
      [
        a[0] - side[0] * 1.5 * q + (shin[0] / m) * q,
        a[1] - side[1] * 1.5 * q + (shin[1] / m) * q,
      ],
    ];
  });
  const near = l.side === -1;
  const shows = near && b.spring === true;
  const sings = near && chirpAt(b.chirp ?? 0).raised > 0.5;
  return group({ key: l.key }, [
    seg("coxa", root, hip, r[0]!, r[1]!),
    seg("tibia", knee, ankle, r[2]!, r[3]!, [
      path(
        spines.flatMap((s) => P.polyline(s)),
        { key: "spines", color: dark, width: 0.007 * F, cap: "round" },
      ),
    ]),
    seg("tarsus", ankle, mid, r[3]!, r[4]!),
    seg("claw", mid, foot, r[4]!, r[5]!),
    group({ key: "femur" }, [
      polygon(between(0, 1, 1, -1), { key: "shell", ...filled(color) }),
      ...(shows
        ? []
        : [
            // The herringbone of where its muscle's fibers are fixed.
            path(
              Array.from({ length: 9 }, (_, i) => 0.12 + 0.078 * i).flatMap(
                (u) =>
                  P.polyline([
                    on(u + 0.035, 0.62),
                    on(u, 0.02),
                    on(u + 0.035, -0.55),
                  ]),
              ),
              { key: "chevrons", color: dark, width: 0.006 * F, cap: "round" },
            ),
          ]),
      ...(sings
        ? [
            group(
              { key: "pegs" },
              Array.from({ length: 13 }, (_, i) =>
                polygon(
                  Array.from({ length: 8 }, (_, q): Vec => {
                    const p = on(0.16 + 0.05 * i, -0.72);
                    const a = (q * Math.PI) / 4;
                    return [
                      p[0] + 0.0085 * F * libm.cos(a),
                      p[1] + 0.0085 * F * libm.sin(a),
                    ];
                  }),
                  {
                    key: `peg${i}`,
                    fill: toner(isDark(c.legs) ? "#f1e3c6" : "#2c211a", 0),
                    stroke: null,
                  },
                ),
              ),
            ),
          ]
        : []),
    ]),
    ...(shows ? kneeSpring(b, between, on, F) : []),
  ]);
}

/**
 * What throws a locust, through its thigh: the great muscle that straightens
 * the knee, the small one that holds it bent, its tendon caught over a lump,
 * and the springs of the knee, which bow as the two pull at once.
 */
function kneeSpring(
  b: InsectBuild,
  between: (u0: number, u1: number, v0: number, v1: number) => Vec[],
  on: (u: number, v: number) => Vec,
  F: number,
): Element[] {
  const { load } = jumpOf(b);
  const red = (k: number): string => toned(MUSCLE, -0.1 * k);
  const tendon = (pts: Vec[], w: number): Element =>
    path(P.polyline(pts), {
      key: "tendon",
      color: "#fbf3e6",
      width: w * F,
      cap: "round",
      join: "round",
    });
  // The bow of the knee's spring: high at rest, pressed flat when drawn.
  const bow = lerp(1.9, 1.05, load);
  return [
    group({ key: "cut" }, [
      polygon(between(0.04, 0.95, 0.84, -0.84), {
        key: "window",
        fill: CUT,
        stroke: null,
      }),
    ]),
    group({ key: "jumpMuscle" }, [
      polygon(
        between(0.06, lerp(0.8, 0.74, load), 0.8, lerp(-0.12, -0.2, load)),
        { key: "belly", fill: red(load), stroke: null },
      ),
      tendon([on(0.3, 0.34), on(0.8, 0.42), on(0.985, 0.62)], 0.011),
    ]),
    group({ key: "flexor" }, [
      polygon(between(0.12, 0.6, lerp(-0.34, -0.3, load), -0.78), {
        key: "belly",
        fill: toned(red(load), 0.1),
        stroke: null,
      }),
      tendon([on(0.5, -0.56), on(0.86, -0.36), on(0.985, -0.66)], 0.009),
    ]),
    group({ key: "catch" }, [
      polygon(
        Array.from({ length: 12 }, (_, i): Vec => {
          const a = (i * Math.PI) / 6;
          const p = on(0.875, -0.62);
          return [
            p[0] + 0.014 * F * libm.cos(a),
            p[1] + 0.014 * F * libm.sin(a),
          ];
        }),
        { key: "lump", fill: "#5b3a26", stroke: null },
      ),
    ]),
    group({ key: "spring" }, [
      path(P.smooth([on(0.83, 1), on(0.91, bow), on(1, 0.95)]), {
        key: "bow",
        color: mix(PAD, TIGHT, load),
        width: 0.026 * F,
        cap: "round",
      }),
    ]),
  ];
}

/**
 * What throws a flea, through its side: a pad of rubbery protein over the
 * hip, squeezed by the muscle that runs down the coxa to the thigh.
 */
function hipSpring(
  b: InsectBuild,
  cam: Camera,
  body: Body,
  l: Limb,
): Element[] {
  const { load } = jumpOf(b);
  const L = body.pl.L;
  const [rx, ry] = radiiAt(body.thorax, 0.84);
  const pad = project(cam, onPlate(body.thorax, 0.84, 0.42 * ry, -0.95 * rx));
  const end = project(cam, l.joints[1]!);
  const d = Math.hypot(end[0] - pad[0], end[1] - pad[1]) || 1;
  const way: Vec = [(end[0] - pad[0]) / d, (end[1] - pad[1]) / d];
  const at = (s: number, v: number): Vec => [
    pad[0] + way[0] * s - way[1] * v,
    pad[1] + way[1] * s + way[0] * v,
  ];
  const belly = lerp(0.017, 0.024, load) * L;
  const squeezed = lerp(1, 0.55, load);
  return [
    group({ key: "cut" }, [
      polygon(capsulePts(at(-0.012 * L, 0), end, 0.046 * L, 0.034 * L), {
        key: "window",
        fill: CUT,
        stroke: null,
      }),
    ]),
    group({ key: "jumpMuscle" }, [
      path(
        P.smooth(
          [
            at(0.03 * L, 0),
            at(0.35 * d, belly),
            at(0.7 * d, 0.7 * belly),
            at(0.97 * d, 0),
            at(0.7 * d, -0.7 * belly),
            at(0.35 * d, -belly),
          ],
          true,
        ),
        { key: "belly", fill: toned(MUSCLE, -0.1 * load), stroke: null },
      ),
    ]),
    group({ key: "spring" }, [
      polygon(
        Array.from({ length: 20 }, (_, i): Vec => {
          const a = (i * Math.PI) / 10;
          return at(
            0.03 * L * (squeezed * libm.cos(a) + (1 - squeezed)) - 0.006 * L,
            (0.031 * L * libm.sin(a)) / Math.sqrt(squeezed),
          );
        }),
        { key: "pad", fill: mix(PAD, TIGHT, load), stroke: null },
      ),
    ]),
  ];
}

/** A flea's combs, below its eye and behind its head, and its bristles. */
function combsOf(
  b: InsectBuild,
  cam: Camera,
  body: Body,
  toner: (color: string, k: number) => string,
): Element[] {
  const L = body.pl.L;
  const row = (
    p: Placed,
    u: number,
    from: number,
    to: number,
    count: number,
    len: number,
    lean: number,
  ): Vec[][] =>
    Array.from({ length: count }, (_, i) => {
      const a = (lerp(from, to, i / Math.max(1, count - 1)) * Math.PI) / 180;
      const [rx, ry] = radiiAt(p, u);
      const at = onPlate(p, u, ry * libm.cos(a), -rx * libm.sin(a));
      const tip = add3(
        at,
        scale3(
          norm3(add3(p.dir, [0, -lean * libm.sin(a), lean * libm.cos(a)])),
          len * L,
        ),
      );
      return [project(cam, at), project(cam, tip)];
    });
  const stroke = (
    key: string,
    lines: Vec[][],
    color: string,
    width: number,
  ): Element =>
    group({ key }, [
      path(
        lines.flatMap((l) => P.polyline(l)),
        { key: "spines", color, width: width * L, cap: "round" },
      ),
    ]);
  const dark = toner(toned(b.colors.thorax, -0.32), 0);
  return [
    stroke(
      "hairs",
      body.abdomen.flatMap((p, i) =>
        i === body.abdomen.length - 1
          ? []
          : row(p, 0.9, 4, 150, 6, 0.036, 0.35),
      ),
      toner(toned(b.colors.abdomen, -0.26), 0),
      0.0045,
    ),
    stroke(
      "combs",
      [
        ...row(body.head, 0.62, 112, 168, 7, 0.034, 0.25),
        ...row(body.thorax, 0.3, 2, 128, 9, 0.05, 0.12),
      ],
      dark,
      0.0085,
    ),
  ];
}

/** Rings of sound from the wing that is rubbed, spreading as it is. */
function soundOf(
  b: InsectBuild,
  cam: Camera,
  from: V3,
  raised: number,
  chirp: number,
): Element[] {
  if (raised < 0.5) {
    return [];
  }
  const L = LENGTH * b.q.length;
  const c = project(cam, from);
  const t = cycle(chirp).phase * 8;
  return [
    group(
      { key: "sound", opacity: smoothstep((raised - 0.5) / 0.4) },
      [0, 1, 2].map((i) => {
        const go = cycle(t + i / 3).phase;
        const r = lerp(0.12, 0.34, go) * L;
        return path(
          P.polyline(
            Array.from({ length: 17 }, (_, m): Vec => {
              const a = ((58 + (64 * m) / 16) * Math.PI) / 180;
              return [c[0] + r * libm.cos(a), c[1] + r * libm.sin(a)];
            }),
          ),
          {
            key: `ring${i}`,
            color: "#8a94a0",
            width: 0.009 * L,
            cap: "round",
            opacity: 0.9 * Math.min(1, 6 * go) * (1 - go),
          },
        );
      }),
    ),
  ];
}

/** Short hairs round a run of the body's silhouette: a bee's furry thorax. */
function fuzz(
  cam: Camera,
  st: readonly Station[],
  color: string,
  len: number,
): Element {
  const lines: Vec[][] = [];
  const ctr = project(cam, st[Math.floor(st.length / 2)]!.p);
  for (const [i, x] of st.entries()) {
    if (i === 0 || i === st.length - 1) {
      continue;
    }
    const v = toViewer(cam);
    const a = libm.atan2(dot3(x.l, v) / x.rx, dot3(x.u, v) / x.ry);
    for (const sd of [-1, 1] as const) {
      for (const d of [-25, 0, 25]) {
        const th = a + sd * (Math.PI / 2) + ((d * Math.PI) / 180) * 0.4;
        const p3 = add3(
          x.p,
          add3(
            scale3(x.l, x.rx * libm.sin(th)),
            scale3(x.u, x.ry * libm.cos(th)),
          ),
        );
        const p = project(cam, p3);
        const dx = p[0] - ctr[0];
        const dy = p[1] - ctr[1];
        const m = Math.hypot(dx, dy) || 1;
        lines.push([
          [p[0] - (dx / m) * len * 0.3, p[1] - (dy / m) * len * 0.3],
          [p[0] + (dx / m) * len, p[1] + (dy / m) * len],
        ]);
      }
    }
  }
  return path(
    lines.flatMap((l) => P.polyline(l)),
    { key: "hair", color, width: len * 0.28, cap: "round" },
  );
}

// ----- Drawing ------------------------------------------------------------------

/** The crack it is in, and where the floor of it ends behind. */
function crackOf(
  b: InsectBuild,
  body: Body,
): { readonly gap: Gap; readonly back: number } | undefined {
  if (b.squeeze === undefined) {
    return undefined;
  }
  const L = body.pl.L;
  const tall = Math.max(...body.ch.st.map((x) => x.p[2] + x.ry));
  const front = body.head.front[0] + 0.22 * L;
  const tail = onPlate(body.abdomen.at(-1)!, 1)[0];
  return {
    gap: gapAt(b.squeeze, L, tall, front, tail - 0.04 * L),
    back: tail - 0.2 * L,
  };
}

function solve(b: InsectBuild) {
  const mo = motionOf(b);
  const body = bodyOf(b);
  const crack = crackOf(b, body);
  const cam: Camera =
    crack === undefined
      ? cameraOf(b.view)
      : { ...cameraOf(b.view), warp: pressed(crack.gap, body.pl.L) };
  const head = headPartsOf(b, body);
  const wings = wingsOf(b, body, mo);
  return { cam, mo, body, head, wings, crack };
}

/**
 * What moves only the legs, the wings and halteres: the walk, the
 * wingbeat and spreading the wings.
 */
interface Counts {
  readonly stride: number;
  readonly flap: number;
  readonly spread: number;
}

function countsOf(b: InsectBuild): Counts {
  return { stride: b.stride, flap: b.flap, spread: b.feeling.spread };
}

/** A build at other counts. */
function atCounts(b: InsectBuild, at: Counts): InsectBuild {
  return {
    ...b,
    stride: at.stride,
    flap: at.flap,
    feeling: { ...b.feeling, spread: at.spread },
  };
}

/** A drawing with what the counts move left as slots. */
interface Drawn {
  readonly els: Element[];
  readonly slots: Slots<Counts>;
}

/**
 * An insect's elements at rest, with each leg, haltere and the wings as
 * slots drawn at the counts: a walk moves only the legs, a wingbeat or
 * a spread only the wings and halteres, and the head, thorax and
 * abdomen hold still.
 */
function drawnOf(b: InsectBuild): Drawn {
  const { cam, mo, body, head, wings, crack } = solve(b);
  const L = body.pl.L;
  const slots = new Slots<Counts>();
  const c = b.colors;
  const toner = tonerOf();
  const above = cam.sin > 0.9;
  const mid = onPlate(body.thorax, 0.5);
  const tone = toneBy(cam, mid, 0.45 * body.pl.L);
  const skin = (p: Placed): string =>
    p.plate.part === "head"
      ? c.head
      : p.plate.part === "thorax"
        ? c.thorax
        : p.plate.part === "waist"
          ? c.thorax
          : c.abdomen;
  const chainEls = drawChain(
    cam,
    body.ch,
    piecesOf(b, body),
    skin,
    tone,
    toner,
    b.outline,
  );
  const rings = c.rings;
  const legEl = (l: Limb): Element => {
    const k =
      (l.side === 1 && !above ? -0.55 : 0.12) + 0.2 * tone(l.joints[1]!);
    if (grasps && l.key.startsWith("fore")) {
      return drawGrasp(
        cam,
        l.key,
        l.joints,
        L * b.q.legs,
        toner(c.legs, k),
        toner(toned(c.legs, -0.3), k),
        // On the inner side, so only the far one's shows.
        l.side === 1 && !above ? b.legSpots : undefined,
        b.outline,
      );
    }
    return b.jumps === "knee" && l.key.startsWith("hind")
      ? drawKneeLeg(b, cam, l, toner, k, JUMP_LEG.knee[1] * body.pl.L)
      : walkingEl(l);
  };
  const walkingEl = (l: Limb): Element =>
    drawLimb(
      cam,
      rings === undefined
        ? l
        : { ...l, bands: [undefined, rings, rings, rings, undefined] },
      c.legs,
      toner,
      (l.side === 1 && !above ? -0.55 : 0.12) + 0.2 * tone(l.joints[2]!),
      b.outline,
      b.spiny === true
        ? { color: toned(c.legs, -0.16), len: 0.011 * L }
        : b.hairs
          ? { color: c.hair, len: body.pl.R * 0.05 }
          : undefined,
    );
  const grasps = b.forelegs === "raptorial";
  const antennaEl = (l: Limb): Element =>
    drawLimb(
      cam,
      l,
      toned(c.head, -0.08),
      toner,
      l.side === 1 && !above ? -0.4 : 0.05,
      b.outline,
    );
  const far = (side: -1 | 1): boolean => !above && side === 1;
  const back: Element[] = [];
  const front: Element[] = [];
  const f = b.feeling;
  const legsAt = lastOf((stride: number) =>
    stride === b.stride
      ? body.legs.map(legEl)
      : legsOf({ ...b, stride }, body.pl, body.thorax, body.abdomen).map(legEl),
  );
  // A jumper's near hind leg lies outside its folded wings.
  const outer: Element[] = [];
  for (const [i, l] of body.legs.entries()) {
    (b.jumps !== undefined && l.key === "hindleg"
      ? outer
      : above || far(l.side)
        ? back
        : front
    ).push(slots.slot((at) => legsAt(at.stride)[i], [legsAt(b.stride)[i]!]));
  }
  const motion = lastOf((flap: number) =>
    flap === b.flap ? mo : motionOf({ ...b, flap }),
  );
  const halteresAt = lastOf((flap: number) =>
    halteresOf(b, body, motion(flap)).map((h) => drawHaltere(b, cam, h, toner)),
  );
  for (const [i, h] of halteresOf(b, body, mo).entries()) {
    (above || far(h.side) ? back : front).push(
      slots.slot((at) => halteresAt(at.flap)[i], [halteresAt(b.flap)[i]!]),
    );
  }
  // The wings, by how near their middles are: far ones before the body,
  // near ones and those over the back after it.
  const bodyDepth = depth(cam, mid);
  const wingsAt = lastOf(
    (at: Counts) => {
      const ws =
        at.flap === b.flap && at.spread === f.spread
          ? wings
          : wingsOf(atCounts(b, at), body, motion(at.flap));
      const behind: Element[] = [];
      const over: Element[] = [];
      for (const { w, d } of ws
        .map((w) => ({ w, d: depth(cam, wingPoint(w, 0.5, 0.1)) }))
        .sort((x, y) => x.d - y.d)) {
        const el = drawWing(b, cam, w, toner);
        // Folded along its sides, they lie over it however it pitches.
        const sided = b.wings === "tegmina" && openOf(atCounts(b, at)) < 0.5;
        const under =
          b.rest === "flat" && openOf(atCounts(b, at)) < 0.5
            ? false
            : sided
              ? far(w.side)
              : d < bodyDepth - 1e-6 &&
                !(above && d > bodyDepth - 0.3 * body.pl.L);
        (under ? behind : over).push(el);
      }
      if (b.domed === true) {
        // Over the hind wings, which are folded under them; the far one
        // behind the body it stands beyond.
        const [caseFar, caseNear] = casesDrawn(b, cam, body, toner);
        (above ? over : behind).push(caseFar);
        over.push(caseNear);
      }
      return { behind, over };
    },
    (x, y) => x.flap === y.flap && x.spread === y.spread,
  );
  const behind = [
    slots.slot((at) => wingsAt(at).behind, wingsAt(countsOf(b)).behind),
  ];
  const over = [
    slots.slot((at) => wingsAt(at).over, wingsAt(countsOf(b)).over),
  ];
  const headFar: Element[] = [];
  const headNear: Element[] = [];
  for (const e of head.eyes) {
    (dot3(e.out, toViewer(cam)) < -0.05 ? headFar : headNear).push(
      drawEye(b, cam, e, toner),
    );
  }
  const mouthNear = drawMouth(b, cam, body, toner, -1);
  if (b.mouth === "antlers") {
    // Long mandibles run between the antennae, which stand outside them.
    headNear.push(...mouthNear);
  }
  for (const a of head.antennae) {
    const el = antennaEl(a);
    (far(a.side) ? headFar : headNear).push(
      b.antennae !== "comb"
        ? el
        : group({ key: a.key }, [
            el,
            combOf(
              b,
              cam,
              a,
              toner(
                toned(c.head, isDark(c.head) ? 0.12 : -0.12),
                far(a.side) ? -0.4 : 0.05,
              ),
              0.1 * body.pl.L * b.q.antennae,
            ),
          ]),
    );
  }
  headFar.push(...drawMouth(b, cam, body, toner, 1));
  if (b.mouth !== "antlers") {
    headNear.push(...mouthNear);
  }
  if (b.ocelli) {
    // Three simple eyes in a triangle on top of the head.
    const h = body.head;
    const [hx, hy] = radiiAt(h, 0.55);
    const r = hx * 0.11;
    const oc: Element[] = [];
    for (const [i, [u, l]] of (
      [
        [0.4, 0],
        [0.6, 0.22],
        [0.6, -0.22],
      ] as const
    ).entries()) {
      const p = onPlate(h, u, hy * 0.98, l * hx);
      oc.push(
        polygon(
          ellipsoid(
            cam,
            p,
            [scale3(h.up, r * 0.5), scale3(h.dir, r), [0, r, 0]],
            10,
          ),
          {
            key: `ocellus${i}`,
            fill: toner(c.eye, 0.3),
            stroke: null,
          },
        ),
      );
    }
    headNear.push(group({ key: "ocelli" }, oc));
  }
  if ((b.dusted ?? 0) > 0) {
    front.push(dustOf(b, body, cam));
  }
  if (b.sting && b.feeling.curl > 0.05) {
    const last = body.abdomen[body.abdomen.length - 1]!;
    const tip = onPlate(last, 1);
    const end = add3(tip, scale3(last.dir, body.pl.L * 0.05 * b.feeling.curl));
    front.push(
      path(P.polyline([project(cam, tip), project(cam, end)]), {
        key: "sting",
        color: toner(toned(c.abdomen, -0.35), 0),
        width: body.pl.R * 0.06,
        cap: "round",
      }),
    );
  }
  if (grasps && (b.strike ?? 0) !== 0) {
    // The prey lies between the two forelegs.
    const near = body.legs.find((l) => l.key === "foreleg")!;
    const at = preyAt(near.joints[0]!, b.strike!, L * b.q.legs);
    front.unshift(drawPrey(project(cam, at), L, strikeAt(b.strike!).prey));
  }
  if (b.shield !== undefined) {
    // Over the head, whose eyes and antennae come out from under it.
    front.unshift(
      drawShield(
        cam,
        shieldOf(body.head, body.thorax),
        b.shield,
        toner,
        b.outline,
      ),
    );
  }
  if (b.cerci !== undefined) {
    back.push(
      drawCerci(
        cam,
        cerciOf(body.abdomen.at(-1)!, b.cerci * L),
        toned(c.legs, -0.04),
        0.011 * L,
      ),
    );
  }
  if (b.cornicles === true) {
    const pipes = drawPipes(
      cam,
      pipesOf(body.abdomen, L),
      toned(c.abdomen, -0.1),
      L,
      b.outline,
    );
    back.push(pipes.far);
    front.unshift(...pipes.near);
  }
  if (b.combs === true) {
    front.unshift(...combsOf(b, cam, body, toner));
  }
  if (b.jumps === "hip" && b.spring === true) {
    const near = body.legs.find((l) => l.key === "hindleg")!;
    outer.push(...hipSpring(b, cam, body, near));
  }
  if (b.sings === true) {
    const back3 = body.abdomen[1]!;
    const chirp = b.chirp ?? 0;
    outer.push(
      ...soundOf(
        b,
        cam,
        onPlate(back3, 0.5, radiiAt(back3, 0.5)[1]),
        chirpAt(chirp).raised,
        chirp,
      ),
    );
  }
  if (b.trill !== undefined) {
    const { raised } = wingSongOf(b);
    const back3 = body.abdomen[2]!;
    outer.push(
      ...soundOf(
        b,
        cam,
        onPlate(back3, 0.5, 2.2 * radiiAt(back3, 0.5)[1]),
        raised,
        b.trill,
      ),
    );
  }
  const under: Element[] = [];
  const last: Element[] = [];
  if (b.sap !== undefined) {
    const beak = project(cam, piercingOf(b, body)[1]);
    const tail = project(
      cam,
      b.cornicles === true
        ? pipesOf(body.abdomen, L).cauda[0]
        : onPlate(body.abdomen.at(-1)!, 1),
    );
    under.push(
      drawStem(cam, L, b.sap),
      drawStylets(beak, tapAt(cam, beak[0], L), L, b.sap, "#5a3d22"),
    );
    last.push(...honeydewAt(tail, 0, L, b.sap));
  }
  if (b.lantern !== undefined) {
    under.push(
      ...drawLight(
        lanternAt(b, body, cam),
        L,
        b.lantern.color,
        glowAt(b.glow ?? 0),
      ),
    );
  }
  if (crack !== undefined) {
    const { floor, roof } = drawGap(cameraOf(b.view), crack.gap, L, crack.back);
    under.push(floor);
    last.push(...roof);
  }
  const hair =
    b.hairs && b.pile === undefined
      ? [
          group({ key: "thorax" }, [
            fuzz(
              cam,
              body.ch.st.slice(body.thorax.from, body.thorax.to + 1),
              toned(c.hair, 0.04),
              body.pl.R * 0.16,
            ),
          ]),
        ]
      : [];
  return {
    els: [
      ...under,
      ...behind,
      ...back,
      ...headFar,
      ...hair,
      ...chainEls,
      ...headNear,
      ...front,
      ...pileOf(b, cam, body, toner, tone),
      ...over,
      ...outer,
      ...last,
    ],
    slots,
  };
}

/** The middle of its lantern, where its light comes from. */
function lanternAt(b: InsectBuild, body: Body, cam: Camera): Vec {
  const lit = body.abdomen.slice(-b.lantern!.rings);
  const [a, z] = [lit[0]!, lit.at(-1)!];
  const low = -0.7 * radiiAt(a, 0.5)[1];
  return project(cam, mix3(onPlate(a, 0, low), onPlate(z, 0.6, low), 0.5));
}

export function drawInsect(b: InsectBuild, rootKey = "insect"): Element[] {
  return drawPosed(b, drawnOf(b), rootKey);
}

/** A drawing at rest posed at the build's counts, in its root group. */
function drawPosed(b: InsectBuild, d: Drawn, rootKey = "insect"): Element[] {
  const out = d.slots.posed(d.els, countsOf(b));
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

function depth(cam: Camera, p: V3): number {
  return -p[1] * cam.cos + p[2] * cam.sin;
}

function turnedX(turn: NonNullable<InsectBuild["turn"]>, x: number): number {
  return turn.squash * (x + turn.shift) + (1 - turn.squash) * turn.about;
}

/** The top of shut elytra, over the middle of the abdomen; or on the near one of a domed beetle's, however it is held. */
function onElytra(b: InsectBuild, body: Body): V3 {
  if (b.domed === true) {
    return heldCases(b, body)[1].at(0.5, 0.35);
  }
  const mid = body.abdomen[Math.floor(body.abdomen.length / 2)]!;
  return onPlate(mid, 0.5, radiiAt(mid, 0.5)[1]);
}

/**
 * Where a furred insect's labels end. Its coat covers the rings, so the
 * abdomen is named on a ring of its own color, its markings on its collar
 * or a band, and the hairs where they stand off the thorax.
 */
function piledAnchors(
  b: InsectBuild,
  body: Body,
  cam: Camera,
): Record<string, Vec> {
  if (b.pile === undefined) {
    return {};
  }
  const rings = body.abdomen.map((p, k) => ({
    p,
    banded:
      b.markings === "bands" &&
      (b.bandRings === undefined || b.bandRings.includes(k + 1)),
    tip: b.colors.tip !== undefined && k >= body.abdomen.length - 2,
  }));
  const middle = (rings.length - 1) / 2;
  const plain = rings
    .map((r, k) => ({ ...r, from: Math.abs(k - middle) }))
    .filter((r) => !r.banded && !r.tip)
    .sort((x, y) => x.from - y.from)[0];
  const band = rings.find((r) => r.banded && !r.tip);
  const [, up] = radiiAt(body.thorax, 0.6);
  const [, shoulder] = radiiAt(body.thorax, 0.2);
  return {
    ...(plain === undefined
      ? {}
      : { abdomen: project(cam, onPlate(plain.p, 0.5)) }),
    ...(b.colors.collar !== undefined
      ? { pattern: project(cam, onPlate(body.thorax, 0.2, 0.8 * shoulder)) }
      : b.pile === "body" && band !== undefined
        ? { pattern: project(cam, onPlate(band.p, 0.5)) }
        : {}),
    hairs: project(cam, onPlate(body.thorax, 0.6, up + 0.08 * body.pl.R)),
  };
}

/**
 * Pollen's yellow, judged: grains a flower's anthers left in the hair,
 * each a millimeter across, a squash's grain five times its size, as the
 * flower's are drawn (plant-cucurbit.ts).
 */
const POLLEN = "#f2c335";

/**
 * Pollen caught in the hair of its thorax and the front of its abdomen,
 * up to 24 grains, placed by a fixed scatter so they hold still as it
 * moves: more of them as `dusted` goes from 0 to 1.
 */
function dustOf(b: InsectBuild, body: Body, cam: Camera): Element {
  const n = Math.round(clamp(b.dusted ?? 0) * 24);
  const plates = [body.thorax, ...body.abdomen.slice(0, 2)];
  // A millimeter across on a honey bee's 12.5 mm, less its stroke: a
  // fifteenth of its length, and as much of any other's.
  const r = ((LENGTH * b.q.length) / 12.5 / 2) * 0.8;
  const els: Element[] = [];
  for (let i = 0; i < n; i++) {
    const p = plates[i % plates.length]!;
    const u = 0.15 + 0.7 * ((i * 0.618034) % 1);
    const a = Math.PI * (0.15 + 0.85 * ((i * 0.414214 + 0.3) % 1));
    const [rx, ry] = radiiAt(p, u);
    const at = project(
      cam,
      onPlate(p, u, ry * 0.95 * libm.sin(a), -rx * 0.95 * libm.cos(a)),
    );
    els.push(
      path(P.circle(at[0], at[1], r), {
        fill: i % 4 === 0 ? toned(POLLEN, 0.12) : POLLEN,
        stroke: toned(POLLEN, -0.3),
        width: r * 0.25,
      }),
    );
  }
  return group({ key: "pollenGrains" }, els);
}

export function insectAnchors(b: InsectBuild): Record<string, Vec> {
  const { cam, body, head, wings } = solve(b);
  const h = body.head;
  const [, hy] = radiiAt(h, 0.5);
  // The near eye, as it is drawn, so a label points at what shows.
  const eye = head.eyes.find((e) => e.side === -1)!;
  const ant = head.antennae.find((a) => a.side === -1)!;
  const last = body.abdomen[body.abdomen.length - 1]!;
  const wing = wings.find((w) => w.side === -1 && w.which === "fore");
  const leg = body.legs.find(
    (l) => l.key === (b.forelegs === "walking" ? "foreleg" : "midleg"),
  )!;
  const [, ty] = radiiAt(body.thorax, 0.5);
  const out: Record<string, Vec> = {
    head: project(cam, onPlate(h, 0.5, hy)),
    eye: project(cam, add3(eye.center, scale3(eye.axes[0], 0.5))),
    antenna: project(cam, ant.joints[ant.joints.length - 1]!),
    mouth: project(cam, add3(head.mouth, [0, -radiiAt(h, 0.1)[0] * 0.5, 0])),
    thorax: project(cam, onPlate(body.thorax, 0.5, ty)),
    // A wingless insect has no wing to name (absentOf); a beetle's
    // elytra shut, its wing is named on them, its forewings, on the top
    // of the abdomen they cover (piecesOf).
    ...(b.wings === "none"
      ? {}
      : {
          wing: project(
            cam,
            wing === undefined
              ? onElytra(b, body)
              : wingPoint(wing, 0.6, b.wings === "tegmina" ? 0.09 : 0.12),
          ),
        }),
    abdomen: project(cam, onPlate(last, 1)),
    ...piledAnchors(b, body, cam),
    foot: project(cam, leg.joints[leg.joints.length - 1]!),
  };
  const flip = b.facing === "left" ? -1 : 1;
  const q = b.turn?.squash ?? 1;
  return Object.fromEntries(
    Object.entries(out).map(([k, v]) => {
      const fx = flip * v[0] * q;
      return [
        k,
        [b.turn === undefined ? fx : fx + turnedX(b.turn, 0), v[1]] as Vec,
      ];
    }),
  );
}

/** Where each of its feet is drawn, as its anchors are placed. */
export function insectFeet(b: InsectBuild): Vec[] {
  const { cam, body } = solve(b);
  const flip = b.facing === "left" ? -1 : 1;
  const q = b.turn?.squash ?? 1;
  return body.legs.map((l) => {
    const v = project(cam, l.joints[l.joints.length - 1]!);
    const fx = flip * v[0] * q;
    return [b.turn === undefined ? fx : fx + turnedX(b.turn, 0), v[1]];
  });
}

/** Every point a drawing of the build reaches, with a margin. */
function reach(b: InsectBuild): Vec[] {
  const { cam, mo, body, head, wings } = solve(b);
  const pts: Vec[] = [];
  const add = (p: V3, r: number): void => {
    const c = project(cam, p);
    pts.push([c[0] - r, c[1] - r], [c[0] + r, c[1] + r]);
  };
  for (const x of body.ch.st) {
    add(x.p, Math.max(x.rx, x.ry));
  }
  for (const l of [...body.legs, ...head.antennae]) {
    for (const [i, p] of l.joints.entries()) {
      add(p, l.radii[i] ?? 0);
    }
  }
  for (const w of wings) {
    for (const [s, c] of w.shape) {
      add(wingPoint(w, s, c), 0);
    }
  }
  if (b.domed === true) {
    for (const c of heldCases(b, body)) {
      for (const u of [0, 0.25, 0.5, 0.75, 1]) {
        for (const r of [0, 0.25, 0.5, 0.75, 1]) {
          add(c.at(u, r), 0);
        }
      }
    }
  }
  for (const h of halteresOf(b, body, mo)) {
    add(h.tip, h.r);
  }
  if (b.mouth === "antlers") {
    for (const side of [-1, 1] as const) {
      const at = antlerOf(b, body, side);
      for (const [a, o, w] of ANTLER) {
        add(at(a, o), w * body.pl.L * 0.39 * b.q.mandibles);
      }
      add(at(1, 0), body.pl.R * 0.03);
    }
  }
  if (b.mouth === "piercing") {
    add(piercingOf(b, body)[1], body.pl.R * 0.03);
  }
  const L = body.pl.L;
  if (b.shield !== undefined) {
    for (const p of shieldReach(shieldOf(body.head, body.thorax))) {
      add(p, 0);
    }
  }
  if (b.cerci !== undefined) {
    for (const [, tip] of cerciOf(body.abdomen.at(-1)!, b.cerci * L)) {
      add(tip, 0.004 * L);
    }
  }
  if (b.cornicles === true) {
    const { cornicles, cauda } = pipesOf(body.abdomen, L);
    for (const [, tip] of [...cornicles, cauda]) {
      add(tip, 0.022 * L);
    }
  }
  add(
    onPlate(
      body.head,
      0.12,
      -radiiAt(body.head, 0.1)[1] * 0.7 -
        (b.mouth === "proboscis"
          ? body.pl.L * 0.25
          : b.mouth === "lapping"
            ? body.pl.L * 0.1
            : b.mouth === "sponging"
              ? body.pl.L * 0.13
              : 0),
    ),
    body.pl.R * 0.1,
  );
  return pts;
}

/** What each of its counts takes of the picture, whichever it is doing. */
function doingReach(b: InsectBuild, calm: InsectBuild): Vec[] {
  const pts: Vec[] = [];
  const round = (at: Vec, r: number): void => {
    pts.push([at[0] - r, at[1] - r], [at[0] + r, at[1] + r]);
  };
  const { cam, body } = solve(calm);
  const L = body.pl.L;
  if (b.trill !== undefined) {
    for (const trill of [0.2, 0.3, 0.4, 0.5]) {
      pts.push(...reach({ ...calm, trill }));
    }
    const ring = body.abdomen[2]!;
    const c = project(cam, onPlate(ring, 0.5, 2.2 * radiiAt(ring, 0.5)[1]));
    pts.push([c[0] - 0.19 * L, c[1]], [c[0] + 0.19 * L, c[1] + 0.35 * L]);
  }
  if (b.forelegs === "raptorial") {
    const q = L * b.q.legs;
    const root = body.legs.find((l) => l.key === "foreleg")!.joints[0]!;
    for (const strike of [0.28, 0.34, 0.4, 0.43, 0.46, 0.54, 0.6, 0.68]) {
      pts.push(...reach({ ...calm, strike }));
      round(project(cam, preyAt(root, strike, q)), 0.08 * L);
    }
  }
  if (b.lantern !== undefined) {
    round(lanternAt(b, body, cam), HALO * L);
  }
  if (b.sap !== undefined) {
    pts.push(...stemReach(cam, L), ...reach({ ...calm, sap: 0 }));
  }
  const crack = crackOf({ ...calm, squeeze: 0 }, body);
  if (b.squeeze !== undefined && crack !== undefined) {
    pts.push(...gapReach(cam, crack.gap, L, crack.back));
  }
  return pts;
}

/**
 * The layout box: standing, raised, reared, feeding and flying with its
 * wings at either end of a beat, mid-stride both ways, so it holds the
 * insect in any mood or step and never moves.
 */
export function insectBounds(
  b: InsectBuild,
): readonly [number, number, number, number] {
  if (b.close !== undefined) {
    return CLOSE_BOUNDS[b.close];
  }
  if (b.colony !== undefined) {
    const box = colonyBounds(b.colony.close);
    return b.facing === "left" ? mirrored(box) : box;
  }
  if (b.home !== undefined) {
    return HOME_BOUNDS;
  }
  const pts: Vec[] = [];
  // What it does where it stands is added below, each through its count.
  const {
    squeeze: _squeeze,
    sap: _sap,
    ...still
  } = {
    ...b,
    hop: 0,
    chirp: 0,
    ...(b.trill === undefined ? {} : { trill: 0 }),
    ...(b.strike === undefined ? {} : { strike: 0 }),
  };
  for (const feeling of Object.values(INSECT_MOOD_TABLE)) {
    for (const [stride, flap] of [
      [0, 0],
      [0.25, 0.25],
      [0.75, 0.75],
    ] as const) {
      pts.push(...reach({ ...still, feeling, stride, flap }));
    }
  }
  // A jumper's box holds its whole jump, and a singer's its song, whether
  // it is doing either or not, so nothing beside it moves when it does.
  const calm = {
    ...b,
    feeling: INSECT_MOOD_TABLE["calm"]!,
    stride: 0,
    flap: 0,
  };
  if (b.jumps !== undefined) {
    for (const hop of JUMP_MOMENTS) {
      pts.push(...reach({ ...calm, hop, chirp: 0 }));
    }
  }
  if (b.sings === true) {
    for (const chirp of [0.2, 0.31, 0.4, 0.5]) {
      pts.push(...reach({ ...calm, hop: 0, chirp }));
    }
    const { cam, body } = solve({ ...calm, hop: 0, chirp: 0 });
    const ring = body.abdomen[1]!;
    const c = project(cam, onPlate(ring, 0.5, radiiAt(ring, 0.5)[1]));
    const r = 0.345 * body.pl.L;
    pts.push([c[0] - 0.54 * r, c[1]], [c[0] + 0.54 * r, c[1] + r]);
  }
  pts.push(...doingReach(b, { ...still, ...calm, hop: 0, chirp: 0 }));
  const pad = 0.03;
  const box: [number, number, number, number] = [
    Math.min(...pts.map((p) => p[0])) - pad,
    Math.min(...pts.map((p) => p[1])) - pad,
    Math.max(...pts.map((p) => p[0])) + pad,
    Math.max(...pts.map((p) => p[1])) + pad,
  ];
  return b.facing === "left" ? mirrored(box) : box;
}

// ----- Props ----------------------------------------------------------------

const proportions = z
  .object({
    length: z.number().positive().max(3).default(1),
    girth: z.number().positive().max(3).default(1),
    head: z.number().positive().max(3).default(1),
    thorax: z.number().positive().max(3).default(1),
    abdomen: z.number().positive().max(3).default(1),
    legs: z.number().positive().max(3).default(1),
    antennae: z.number().positive().max(3).default(1),
    eye: z.number().positive().max(3).default(1),
    wings: z.number().positive().max(3).default(1),
    mandibles: z.number().positive().max(5).default(1),
    marks: z.number().positive().max(3).default(1),
  })
  .prefault({});

/** What an insect is before it is grown (insect-stages.ts). */
const young = z.strictObject({
  larva: z.enum(LARVAE),
  pupa: z.enum(PUPAE),
  egg: z.enum(EGG_SHAPES).default("spindle"),
  eggs: z.number().int().min(1).max(16).default(1),
  filaments: z.number().int().min(0).max(2).default(0),
  eggColor: z.string().default("#efe6c8"),
  larvaColor: z.string().default("#efe9da"),
  larvaAccent: z.string().optional(),
  larvaBand: z.string().optional(),
  pupaColor: z.string().default("#b9824a"),
  pupaAccent: z.string().optional(),
  /** Days each stage lasts, shortest (warm and damp) to longest. */
  days: z
    .strictObject({
      egg: z.tuple([z.number(), z.number()]),
      larva: z.tuple([z.number(), z.number()]),
      pupa: z.tuple([z.number(), z.number()]),
      adult: z.tuple([z.number(), z.number()]),
    })
    .optional(),
});

/** A plate over the head and shoulders. */
const shield = z.strictObject({
  color: z.string(),
  field: z.string().optional(),
  fieldSize: z.number().min(0.1).max(1).default(0.75),
  dot: z.string().optional(),
  dotSize: z.number().min(0.05).max(1).default(0.3),
});

/** The rings at the end of the tail that light. */
const lantern = z.strictObject({
  rings: z.number().int().min(1).max(4).default(2),
  color: z.string().default("#e9f24a"),
});

const props = z.object({
  /** A species by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** What its young are, for one that changes shape as it grows. */
  young: young.optional(),
  /** Its stage by name, or as a number from 0, the egg, to 3, the adult. */
  stage: z
    .union([z.enum(INSECT_STAGES), z.number().min(0).max(3)])
    .default("adult"),
  antennae: z.enum(ANTENNAE).default("thread"),
  mouth: z.enum(MOUTHPARTS).default("mandibles"),
  wings: z.enum(INSECT_WINGS).default("membranous"),
  rest: z.enum(WING_RESTS).default("folded"),
  waist: z.enum(WAISTS).default("broad"),
  abdomen: z.enum(ABDOMENS).default("oval"),
  forelegs: z.enum(FORELEGS).default("walking"),
  markings: z.enum(INSECT_MARKINGS).default("none"),
  marks: z.number().int().min(1).max(14).optional(),
  bandRings: z.array(z.number().int().min(1).max(10)).min(1).optional(),
  sting: z.boolean().default(false),
  hairs: z.boolean().default(false),
  pile: z.enum(PILES).default("none"),
  ocelli: z.boolean().default(false),
  proportions,
  color: z.string().default("#5a4632"),
  head: z.string().optional(),
  thorax: z.string().optional(),
  abdomenColor: z.string().optional(),
  legs: z.string().optional(),
  eye: z.string().optional(),
  accent: z.string().optional(),
  wing: z.string().optional(),
  underside: z.string().optional(),
  veins: z.string().optional(),
  border: z.string().optional(),
  dots: z.string().optional(),
  elytra: z.string().optional(),
  domed: z.boolean().default(false),
  jumps: z.enum(["none", ...JUMPERS]).default("none"),
  sings: z.union([z.boolean(), z.enum(["legs", "wings"])]).default(false),
  shield: shield.optional(),
  lantern: lantern.optional(),
  cerci: z.number().min(0).max(1).default(0),
  cornicles: z.boolean().default(false),
  squeezes: z.boolean().default(false),
  spiny: z.boolean().default(false),
  legSpots: z.string().optional(),
  combs: z.boolean().default(false),
  spring: z.boolean().default(false),
  hop: z.number().default(0),
  chirp: z.number().default(0),
  glow: z.number().default(0),
  strike: z.number().default(0),
  /** On a stem it drinks from, and the drops it has let fall. */
  stem: z.boolean().default(false),
  sap: z.number().default(0),
  /** At a crack, and how far it is in: 0 to 1. */
  gap: z.boolean().default(false),
  squeeze: z.number().min(0).max(1).default(0),
  close: z.enum([...INSECT_CLOSE, ...COLONY_CLOSE]).optional(),
  /** It lives in a hive of comb, as a honey bee: a queen, workers and drones. */
  hive: z.boolean().default(false),
  /** Which of its colony's castes, for one that lives in a hive. */
  caste: z.enum(CASTES).default("worker"),
  /** Its colony on a face of the comb, in place of one bee. */
  colony: z.boolean().default(false),
  /** A flea's home, the pet's coat over the carpet, in place of one flea. */
  home: z.boolean().default(false),
  /** What treating only the pet does, 0 to 2. */
  treat: z.number().min(0).max(2).default(0),
  /** Making honey on the comb, 0 to 1, and the queen laying, 0 to 1. */
  honey: z.number().min(0).max(1).default(0),
  lay: z.number().min(0).max(1).default(0),
  collar: z.string().optional(),
  hair: z.string().optional(),
  rings: z.string().optional(),
  tip: z.string().optional(),
  outline: z.string().optional(),
  mood: z.string().default("calm"),
  raise: z.number().optional(),
  fly: z.number().optional(),
  spread: z.number().optional(),
  gape: z.number().optional(),
  curl: z.number().optional(),
  feed: z.number().optional(),
  dusted: z.number().optional(),
  gait: z.enum(INSECT_GAITS).default("tripod"),
  stride: z.number().default(0),
  flap: z.number().default(0),
  view: z.enum(VIEWS).default("side"),
  facing: z.enum(["right", "left"]).default("right"),
});

type Props = z.infer<typeof props>;

const MARKS = { bands: 1, spots: 7, stripe: 1 } as const;

function insectFeeling(p: Props): InsectFeeling {
  const m = INSECT_MOOD_TABLE[p.mood];
  if (m === undefined || !INSECT_MOODS.includes(p.mood)) {
    throw new RenderError(
      `there is no mood "${p.mood}"${suggest(p.mood, INSECT_MOODS)}; an Insect's moods are ${INSECT_MOODS.join(", ")}`,
      "mood",
    );
  }
  return {
    raise: clamp(p.raise ?? m.raise),
    fly: clamp(p.fly ?? m.fly),
    spread: clamp(p.spread ?? m.spread),
    gape: clamp(p.gape ?? m.gape),
    curl: clamp(p.curl ?? m.curl),
    feed: clamp(p.feed ?? m.feed),
    antennae: m.antennae,
    rear: m.rear,
  };
}

/** A stage by its name or its number, as a number from 0 to 3. */
function stageNumber(v: Props["stage"]): number {
  return typeof v === "number" ? v : INSECT_STAGES.indexOf(v);
}

/** A young insect's stage in words, by the number it is nearest. */
const STAGE_SAID = ["an egg", "a larva", "a pupa"] as const;

const stageSaid = (stage: number): string =>
  STAGE_SAID[Math.min(2, Math.round(stage))]!;

/** Refuses, in words, what an insect can't do before it is grown. */
function refuseYoung(p: Props, stage: number): void {
  if (stage >= 3) {
    return;
  }
  const refuse = (prop: string, why: string): never => {
    throw new RenderError(why, prop);
  };
  const what = stageSaid(stage);
  if (p.young === undefined) {
    refuse(
      "stage",
      `this insect's young are not drawn, so it is always an adult: leave "stage" out, name a species whose build has its young (scene_library {"assets": "caterpillar"}), or say what they are, as {"young": {"larva": "caterpillar", "pupa": "chrysalis"}}`,
    );
  }
  if (p.view !== "side") {
    refuse(
      "view",
      `${what} is drawn from the side: leave "view" out, or give "stage": "adult"`,
    );
  }
  if (p.mood !== "calm") {
    refuse(
      "mood",
      `${what} has no mood "${p.mood}", which is the adult's: leave "mood" out, or give "stage": "adult"`,
    );
  }
  if (p.flap !== 0) {
    refuse(
      "flap",
      `"flap" counts wingbeats, and ${what} has no wings to beat: leave "flap" out, or give "stage": "adult"`,
    );
  }
  for (const [prop, what1] of [
    ["hop", "jumps"],
    ["chirp", "chirps"],
    ["glow", "flashes"],
    ["strike", "strikes"],
    ["sap", "drops let fall"],
  ] as const) {
    if (p[prop] !== 0) {
      refuse(
        prop,
        `"${prop}" counts ${what1}, which only the adult makes here: leave "${prop}" out, or give "stage": "adult"`,
      );
    }
  }
  if (p.stride !== 0 && (stage < 1 || stage > 1.5)) {
    refuse(
      "stride",
      `"stride" counts steps, and ${what} stays where it is: leave "stride" out, or give "stage": "larva" or "adult"`,
    );
  }
  if (p.stride !== 0 && p.young?.larva === "burrower") {
    refuse(
      "stride",
      `this insect's larva lies curled in the wood it eats, and is not drawn crawling: leave "stride" out until it is an adult`,
    );
  }
  if (p.stride !== 0 && p.young?.larva === "grub") {
    refuse(
      "stride",
      `this insect's larva is a grub, fed where it lies, and does not crawl: leave "stride" out until it is an adult`,
    );
  }
}

/** Refuses, in words, a jump or a song the insect has no legs for. */
function refuseJumping(p: Props): void {
  const refuse = (prop: string, why: string): never => {
    throw new RenderError(why, prop);
  };
  if (p.jumps === "none") {
    if (p.hop !== 0) {
      refuse(
        "hop",
        `"hop" counts jumps, and this insect's hind legs are for walking: give "jumps" ("knee", a grasshopper's; "hip", a flea's), name a species that jumps (scene_library {"assets": "grasshopper"}), or leave "hop" out`,
      );
    }
    if (p.spring) {
      refuse(
        "spring",
        `"spring" shows what stores a jump, and this insect does not jump: give "jumps" ("knee" or "hip") too, or leave "spring" out`,
      );
    }
  }
  if (p.spring && p.view === "above") {
    refuse(
      "spring",
      `"spring" looks into the near hind leg from the side, and "view" is "above" here: give "view": "side"`,
    );
  }
  if (p.sings === "wings" && (p.wings !== "tegmina" || p.rest !== "flat")) {
    refuse(
      "sings",
      `a cricket sings by rubbing its two leathery forewings, laid one across the other: give "wings": "tegmina" and "rest": "flat" with "sings": "wings"`,
    );
  }
  if (
    p.sings !== false &&
    p.sings !== "wings" &&
    (p.jumps !== "knee" || p.wings !== "tegmina")
  ) {
    refuse(
      "sings",
      `a grasshopper sings by rubbing its long hind legs on its leathery forewings: give "jumps": "knee" and "wings": "tegmina" with "sings"`,
    );
  }
  if (p.chirp !== 0 && p.sings === false) {
    refuse(
      "chirp",
      `"chirp" counts chirps, of a leg rubbed on a wing or one wing on the other, and this insect does not sing so: name one that does (scene_library {"assets": "cricket chirp"}), or leave "chirp" out`,
    );
  }
  if (p.hop !== 0 && (p.chirp !== 0 || p.stride !== 0 || p.mood === "flying")) {
    refuse(
      "hop",
      `an insect jumps from where it stands, its legs together: count "hop" in one step and "${p.chirp !== 0 ? "chirp" : p.stride !== 0 ? "stride" : "flap"}" in another`,
    );
  }
  if (
    p.chirp !== 0 &&
    (p.stride !== 0 || p.mood === "flying" || (p.fly ?? 0) > 0)
  ) {
    refuse(
      "chirp",
      `an insect sings standing, its wings folded: leave "${p.stride !== 0 ? "stride" : p.mood === "flying" ? "mood" : "fly"}" out while it chirps`,
    );
  }
}

/** Refuses, in words, what an insect has no part to do, or can't do at once. */
function refuseDoing(p: Props): void {
  const refuse = (prop: string, why: string): never => {
    throw new RenderError(why, prop);
  };
  if (p.rest === "flat" && p.wings !== "tegmina") {
    refuse(
      "rest",
      `"rest": "flat" lays a leathery pair across each other on the back: give "wings": "tegmina" too, or "rest": "folded"`,
    );
  }
  if (p.glow !== 0 && p.lantern === undefined) {
    refuse(
      "glow",
      `"glow" counts flashes of a lantern, and this insect has none: name one that lights (scene_library {"assets": "firefly"}), or give it one, as {"lantern": {"rings": 2}}`,
    );
  }
  if (p.strike !== 0 && p.forelegs !== "raptorial") {
    refuse(
      "strike",
      `"strike" counts strikes of grasping forelegs, and this insect's are for ${p.forelegs === "tucked" ? "tasting, held tucked" : "walking"}: name one that strikes (scene_library {"assets": "mantis"}), or give "forelegs": "raptorial"`,
    );
  }
  if (p.legSpots !== undefined && p.forelegs !== "raptorial") {
    refuse(
      "legSpots",
      `"legSpots" lie inside grasping forelegs: give "forelegs": "raptorial" too, or leave it out`,
    );
  }
  if (p.stem && (p.mouth !== "piercing" || !p.cornicles)) {
    refuse(
      "stem",
      `"stem" stands an aphid on the stem it drinks from, and this insect does not drink so: name one that does (scene_library {"assets": "aphid"}), or leave "stem" out`,
    );
  }
  if (p.gap && !p.squeezes) {
    refuse(
      "gap",
      `"gap" is a crack lower than the insect is high, and this one does not press itself flat to get in: name one that does (scene_library {"assets": "cockroach"}), or leave "gap" out`,
    );
  }
  if (p.dusted !== undefined && (p.dusted < 0 || p.dusted > 1)) {
    refuse(
      "dusted",
      `"dusted" is how much pollen an insect's hair has caught, from 0 (none) to 1; ${p.dusted} is outside it`,
    );
  }
  if (p.sap !== 0 && !p.stem) {
    refuse(
      "sap",
      `"sap" counts the drops an insect lets fall as it drinks from a stem: give "stem": true too`,
    );
  }
  if (p.squeeze !== 0 && !p.gap) {
    refuse(
      "squeeze",
      `"squeeze" is how far an insect is into a crack, 0 to 1: give "gap": true too, which draws the crack`,
    );
  }
  for (const [prop, what] of [
    ["stem", "on a stem"],
    ["gap", "at a crack"],
  ] as const) {
    if (!p[prop]) {
      continue;
    }
    if (p.view === "above") {
      refuse(
        prop,
        `"${prop}" is seen from the side, and "view" is "above" here: give "view": "side"`,
      );
    }
    if (p.mood === "flying" || (p.fly ?? 0) > 0 || p.hop !== 0) {
      refuse(
        prop,
        `an insect ${what} stands on it: leave "${p.hop !== 0 ? "hop" : p.mood === "flying" ? "mood" : "fly"}" out, or leave "${prop}" out`,
      );
    }
  }
  if (p.stem && p.stride !== 0) {
    refuse(
      "stride",
      `an insect drinks standing still, its mouthparts in the stem: count "stride" in another step`,
    );
  }
  if (p.stem && p.gap) {
    refuse(
      "gap",
      `give "stem" or "gap", not both: each is the ground it is on`,
    );
  }
  refuseColony(p, refuse);
  refuseHome(p, refuse);
  if (p.close === "lantern" && p.lantern === undefined) {
    refuse(
      "close",
      `"close": "lantern" cuts through what lights a firefly, and this insect has none: name one that lights (scene_library {"assets": "firefly"})`,
    );
  }
  if (p.close === "file" && p.sings !== "wings") {
    refuse(
      "close",
      `"close": "file" draws the file and the scraper of an insect that sings with its wings: name one that does (scene_library {"assets": "cricket"})`,
    );
  }
  if (p.close !== undefined && isInsectClose(p.close)) {
    const count = p.close === "lantern" ? "glow" : "chirp";
    const other = (
      ["stride", "flap", "hop", "strike", "glow", "chirp"] as const
    ).find((k) => k !== count && p[k] !== 0);
    if (other !== undefined) {
      refuse(
        other,
        `"close": "${p.close}" draws one part of the insect and not the animal: leave "${other}" out, and count "${count}"`,
      );
    }
  }
}

/** Refuses, in words, a home for an insect whose young don't live in one. */
function refuseHome(
  p: Props,
  refuse: (prop: keyof Props & string, why: string) => never,
): void {
  if (p.home && p.young?.larva !== "bristled") {
    refuse(
      "home",
      `"home": true draws a flea's home, the pet's coat over the carpet where its young live, and this insect's young are not a flea's: name a flea (scene_library {"assets": "flea"})`,
    );
  }
  if (p.treat !== 0 && !p.home) {
    refuse(
      "treat",
      `"treat" counts what treating the pet does in its home: give "home": true too`,
    );
  }
  if (p.home) {
    if (p.facing === "left") {
      refuse(
        "facing",
        `"home": true draws the home cut through, its days read from left to right: leave "facing" out`,
      );
    }
    for (const k of ["stage", "colony", "close"] as const) {
      if (
        k === "stage"
          ? stageNumber(p.stage) !== 3
          : k === "colony"
            ? p.colony
            : p.close !== undefined
      ) {
        refuse(
          k,
          `"home": true draws every stage at once, the adults on the pet and the young in the carpet: leave "${k}" out`,
        );
      }
    }
  }
}

/** A close view of one part of the insect, not of its colony's work. */
const isInsectClose = (c: string): c is InsectClose =>
  (INSECT_CLOSE as readonly string[]).includes(c);

/** Refuses, in words, a colony or a caste of an insect that keeps none. */
function refuseColony(
  p: Props,
  refuse: (prop: keyof Props & string, why: string) => never,
): void {
  const hive = `name one that does (scene_library {"assets": "honey bee"})`;
  if (!p.hive) {
    for (const k of ["caste", "colony"] as const) {
      if (k === "caste" ? p.caste !== "worker" : p.colony) {
        refuse(
          k,
          `"${k}" draws ${k === "caste" ? "the queen or a drone" : "the colony on its comb"} of an insect that lives in a hive, and this one doesn't: ${hive}`,
        );
      }
    }
  }
  for (const k of ["honey", "lay"] as const) {
    if (p[k] !== 0 && !p.colony) {
      refuse(k, `"${k}" is drawn on the comb: give "colony": true too`);
    }
  }
  if (p.close !== undefined && !isInsectClose(p.close) && !p.colony) {
    refuse(
      "close",
      `"close": "${p.close}" draws ${p.close === "honey" ? "the making of honey" : "the queen laying"} large, on the comb: give "colony": true too`,
    );
  }
  if (!p.colony) {
    return;
  }
  if (p.close === "honey" && p.lay !== 0) {
    refuse(
      "lay",
      `"close": "honey" draws the forager, the house bee, the fanning bee and the cell they fill, and not the queen: leave "lay" out, or give "close": "lay" to see her lay`,
    );
  }
  if (p.close === "lay" && p.honey !== 0) {
    refuse(
      "honey",
      `"close": "lay" draws the queen laying in two cells cut through, and not the making of honey: leave "honey" out, or give "close": "honey" to see it made`,
    );
  }
  if (p.caste !== "worker") {
    refuse(
      "caste",
      `"colony": true draws every caste on the comb, the queen, the drones and the workers: leave "caste" out`,
    );
  }
  if (p.close !== undefined && isInsectClose(p.close)) {
    refuse(
      "close",
      `"close": "${p.close}" draws one part of a lone insect large, and "colony": true its comb: give "close": "honey" or "lay" for a step of the colony's work drawn large, or leave "close" out`,
    );
  }
  if (stageNumber(p.stage) !== 3) {
    refuse(
      "stage",
      `"colony": true draws the grown bees on their comb, with the young in their cells: leave "stage" out`,
    );
  }
  const other = (
    ["stride", "flap", "hop", "strike", "glow", "chirp"] as const
  ).find((k) => p[k] !== 0);
  if (other !== undefined) {
    refuse(
      other,
      `"colony": true draws the bees at their work on the comb: leave "${other}" out, and count "honey" or "lay"`,
    );
  }
  if (p.view !== "side" || p.mood !== "calm") {
    refuse(
      p.view !== "side" ? "view" : "mood",
      `"colony": true draws the comb from in front, each bee seen from above at its work: leave "${p.view !== "side" ? "view" : "mood"}" out`,
    );
  }
}

/** The young's colors, each read, with what one takes from another. */
function youngOf(y: NonNullable<Props["young"]>): Young {
  const of = (c: string): string => named(c, {});
  const larvaColor = of(y.larvaColor);
  const pupaColor = of(y.pupaColor);
  const larvaAccent =
    y.larvaAccent === undefined ? larvaColor : of(y.larvaAccent);
  return {
    larva: y.larva,
    pupa: y.pupa,
    egg: y.egg,
    eggs: y.eggs,
    filaments: y.filaments,
    eggColor: of(y.eggColor),
    larvaColor,
    larvaAccent,
    larvaBand: y.larvaBand === undefined ? larvaAccent : of(y.larvaBand),
    pupaColor,
    pupaAccent:
      y.pupaAccent === undefined ? toned(pupaColor, -0.3) : of(y.pupaAccent),
    ...(y.days === undefined ? {} : { days: y.days }),
  };
}

function buildOf(p: Props, stageOver?: number): InsectBuild {
  const stage = stageOver ?? stageNumber(p.stage);
  refuseYoung(p, stage);
  if (p.marks !== undefined && p.markings !== "spots") {
    throw new RenderError(
      `"marks" counts spots, and this insect has ${p.markings === "none" ? "no markings" : p.markings}: give "markings": "spots" too, such as {"markings": "spots", "marks": ${p.marks}}`,
      "marks",
    );
  }
  if (p.flap !== 0 && p.wings === "none") {
    throw new RenderError(
      `"flap" counts wingbeats, and this insect has no wings: give "wings" (membranous, net, scaled, elytra, halteres or tegmina), or leave "flap" out`,
      "flap",
    );
  }
  if (p.wings === "none" && (p.mood === "flying" || (p.fly ?? 0) > 0)) {
    throw new RenderError(
      `${p.mood === "flying" ? `mood "flying"` : `"fly"`} draws an insect in flight, and this insect has no wings: give "wings" (membranous, net, scaled, elytra, halteres or tegmina), or a mood it can hold (calm, alert, defensive or feeding)`,
      p.mood === "flying" ? "mood" : "fly",
    );
  }
  if (p.domed && p.wings !== "elytra") {
    throw new RenderError(
      `"domed" says how a beetle's elytra open, and this insect has none: give "wings": "elytra" too`,
      "domed",
    );
  }
  refuseJumping(p);
  refuseDoing(p);
  if (p.bandRings !== undefined && p.markings !== "bands") {
    throw new RenderError(
      `"bandRings" says which of the abdomen's rings are banded, and this insect has no bands: give "markings": "bands" too`,
      "bandRings",
    );
  }
  const hidden =
    p.wings === "elytra"
      ? "elytra"
      : ["spots", "stripe"].includes(p.markings)
        ? `markings "${p.markings}"`
        : undefined;
  if (p.pile === "body" && hidden !== undefined) {
    throw new RenderError(
      `a pile over the whole body covers its ${hidden}: give "pile": "thorax", or bands, which the pile shows`,
      "pile",
    );
  }
  if (p.rest !== "folded" && (p.wings === "elytra" || p.wings === "none")) {
    throw new RenderError(
      `"rest" says how wings are held at rest, and ${p.wings === "none" ? "this insect has none" : "a beetle's elytra always close over its back"}: leave "rest" out`,
      "rest",
    );
  }
  const body = named(p.color, {});
  const legs = p.legs === undefined ? toned(body, -0.08) : named(p.legs, {});
  const wing =
    p.wing === undefined
      ? p.wings === "scaled"
        ? "#d9822b"
        : "#dfe8ee"
      : named(p.wing, {});
  const built: InsectBuild = {
    antennae: p.antennae,
    mouth: p.mouth,
    wings: p.wings,
    rest: p.rest,
    waist: p.waist,
    abdomen: p.abdomen,
    forelegs: p.forelegs,
    markings: p.markings,
    marks: p.marks ?? (p.markings === "none" ? 0 : MARKS[p.markings]),
    ...(p.bandRings === undefined ? {} : { bandRings: p.bandRings }),
    ...(p.domed ? { domed: true } : {}),
    ...(p.jumps === "none" ? {} : { jumps: p.jumps, hop: p.hop }),
    ...(p.sings === "wings"
      ? { trill: p.chirp }
      : p.sings !== false
        ? { sings: true, chirp: p.chirp }
        : {}),
    ...(p.shield === undefined
      ? {}
      : {
          shield: {
            color: named(p.shield.color, {}),
            fieldSize: p.shield.fieldSize,
            dotSize: p.shield.dotSize,
            ...(p.shield.field === undefined
              ? {}
              : { field: named(p.shield.field, {}) }),
            ...(p.shield.dot === undefined
              ? {}
              : { dot: named(p.shield.dot, {}) }),
          },
        }),
    ...(p.lantern === undefined
      ? {}
      : {
          lantern: {
            rings: p.lantern.rings,
            color: named(p.lantern.color, {}),
          },
          glow: p.glow,
        }),
    ...(p.cerci === 0 ? {} : { cerci: p.cerci }),
    ...(p.cornicles ? { cornicles: true } : {}),
    ...(p.spiny ? { spiny: true } : {}),
    ...(p.legSpots === undefined ? {} : { legSpots: named(p.legSpots, {}) }),
    ...(p.forelegs === "raptorial" ? { strike: p.strike } : {}),
    ...(p.stem ? { sap: p.sap } : {}),
    ...(p.dusted === undefined ? {} : { dusted: p.dusted }),
    ...(p.gap ? { squeeze: p.squeeze } : {}),
    ...(p.close === undefined || !isInsectClose(p.close)
      ? {}
      : { close: p.close }),
    ...(p.hive ? { hive: true } : {}),
    ...(p.home ? { home: { treat: p.treat } } : {}),
    ...(p.colony
      ? {
          colony: {
            honey: p.honey,
            lay: p.lay,
            ...(p.close === undefined || isInsectClose(p.close)
              ? {}
              : { close: p.close }),
          },
        }
      : {}),
    ...(p.combs ? { combs: true } : {}),
    ...(p.spring ? { spring: true } : {}),
    sting: p.sting,
    hairs: p.hairs,
    ...(p.pile === "none" ? {} : { pile: p.pile }),
    ocelli: p.ocelli,
    q: p.proportions,
    colors: {
      head: p.head === undefined ? body : named(p.head, {}),
      thorax: p.thorax === undefined ? body : named(p.thorax, {}),
      abdomen: p.abdomenColor === undefined ? body : named(p.abdomenColor, {}),
      legs,
      eye: p.eye === undefined ? "#2a211c" : named(p.eye, {}),
      accent: p.accent === undefined ? toned(body, -0.25) : named(p.accent, {}),
      wing,
      underside:
        p.underside === undefined ? toned(wing, 0.08) : named(p.underside, {}),
      veins:
        p.veins === undefined
          ? p.wings === "scaled"
            ? "#1b1512"
            : "#4a4038"
          : named(p.veins, {}),
      border:
        p.border === undefined
          ? p.veins === undefined
            ? "#1b1512"
            : named(p.veins, {})
          : named(p.border, {}),
      dots: p.dots === undefined ? "#f6f1e4" : named(p.dots, {}),
      elytra: p.elytra === undefined ? body : named(p.elytra, {}),
      collar: p.collar === undefined ? undefined : named(p.collar, {}),
      hair: p.hair === undefined ? toned(body, 0.12) : named(p.hair, {}),
      ...(p.wings === "elytra" && p.border !== undefined
        ? { margin: named(p.border, {}) }
        : {}),
      ...(p.rings === undefined ? {} : { rings: named(p.rings, {}) }),
      ...(p.tip === undefined ? {} : { tip: named(p.tip, {}) }),
    },
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    // On a stem it is drinking, its beak set down.
    feeling: p.stem ? { ...insectFeeling(p), feed: 0.5 } : insectFeeling(p),
    stride: p.stride,
    flap: p.flap,
    view: p.view,
    facing: p.facing,
    ...(p.young === undefined ? {} : { young: youngOf(p.young) }),
    ...(stage === 3 ? {} : { stage }),
  };
  return asCaste(built, p.caste);
}

/**
 * A node's props while it grows from one stage to the next: what the
 * grown insect is asked to do waits until it is one.
 */
const growing = (p: Props): Props => ({
  ...p,
  mood: "calm",
  view: "side",
  flap: 0,
  stride: 0,
  hop: 0,
  chirp: 0,
  glow: 0,
  strike: 0,
  stem: false,
  sap: 0,
  gap: false,
  squeeze: 0,
});

function buildIn(p: Props, ctx: RenderContext | undefined): InsectBuild {
  const was = ctx?.between;
  if (was === undefined) {
    return buildOf(p);
  }
  const from = was.from as Props;
  // A stage moved is metamorphosis: the stages between, in order.
  const s0 = stageNumber(from.stage);
  const s1 = stageNumber(p.stage);
  const stage = s0 === s1 ? undefined : lerp(s0, s1, was.t);
  const q = stage === undefined ? p : growing(p);
  const { facing, squash } = turning(from.facing, p.facing, was.t);
  if (squash === 1) {
    return buildOf(q, stage);
  }
  const b = buildOf({ ...q, facing }, stage);
  const middle = (box: readonly number[]): number => (box[0]! + box[2]!) / 2;
  const about = middle(insectBounds(buildOf(p)));
  return {
    ...b,
    turn: { squash, about, shift: about - middle(insectBounds(b)) },
  };
}

/** The drawings a render keeps apart from the counts, by their elements. */
const KEPT = new WeakMap<readonly Element[], Drawn>();

/** The shapes an asked-for outline draws thinly round, up close. */
const CLOSE_INKED = ["layer", "trunk", "wing", "vein", "skin", "edge"];

/** One part of it large, in place of the animal. */
function drawUpClose(b: InsectBuild, close: InsectClose): Element[] {
  const els =
    close === "lantern"
      ? drawLantern(b.lantern!.color, b.glow ?? 0)
      : drawFile(b.colors.wing, b.colors.veins, b.trill ?? 0);
  return [
    group(
      {
        key: "insect",
        trueColor: true,
        scaleWidth: true,
        ...(b.facing === "left" ? { scale: [-1, 1] as Vec } : {}),
      },
      lined(
        els,
        b.outline,
        // Light and sound have no edge to draw round.
        els.flatMap((e) =>
          e.key === undefined || e.key === "light" || e.key === "sound"
            ? []
            : [e.key],
        ),
        CLOSE_INKED,
      ),
    ),
  ];
}

/**
 * An insect's render. A walk moves only its legs and a wingbeat only
 * its wings, so it is drawn at rest, kept apart from the counts, and
 * posed at them.
 */
function renderInsect(p: Props, ctx: RenderContext): Element[] {
  const b = buildIn(p, ctx);
  if (isYoung(b)) {
    return drawGrowing(b);
  }
  if (b.home !== undefined) {
    return drawFleaHome(b);
  }
  if (b.colony !== undefined) {
    return drawColony(b);
  }
  if (b.close !== undefined) {
    return drawUpClose(b, b.close);
  }
  const kept = keptPart(
    "insect",
    {
      ...p,
      stride: 0,
      flap: 0,
      spread: undefined,
    },
    ctx,
    (q, c) => {
      const d = drawnOf(buildIn(q, c));
      KEPT.set(d.els, d);
      return d.els;
    },
  );
  return drawPosed(b, KEPT.get(kept) ?? drawnOf(b));
}

/** A flea's home in place of the flea, read from left to right. */
function drawFleaHome(b: InsectBuild): Element[] {
  const { home: _home, ...one } = b;
  const adult = { ...one, facing: "right" as const };
  const [x0, y0, x1, y1] = insectBounds(adult);
  const feet = insectFeet(adult);
  const ground = Math.min(...feet.map((q) => q[1]), y0);
  const els = drawInsect(adult, "flea");
  // Centered on its box standing, and turned about that center.
  const adultOf = (key: string, length: number, turn: number): Element[] => {
    const k = length / (x1 - x0);
    const middle: Vec = [(x0 + x1) / 2, (ground + y1) / 2];
    return [
      group({ key, rotate: turn }, [
        group(
          { key: "drawn", scale: k, at: [-middle[0] * k, -middle[1] * k] },
          els,
        ),
      ]),
    ];
  };
  return [
    group(
      { key: "home" },
      drawHome(b.young!, b.home!.treat, adultOf, b.young!.days),
    ),
  ];
}

/** A bee of its colony, as the comb places it. */
function colonyBee(b: InsectBuild, caste: Caste, key: string) {
  const one = asCaste(b, caste);
  return {
    els: drawInsect(one, key),
    at: insectAnchors(one),
    feet: insectFeet(one),
  };
}

/** A build drawn alone, as each bee on the comb is. */
function alone(b: InsectBuild): InsectBuild {
  const { colony: _colony, ...one } = b;
  return one;
}

const colonyAt = (b: InsectBuild) =>
  colonyOf(
    { ...alone(b), facing: "right" },
    colonyBee,
    b.colony!.honey,
    b.colony!.lay,
    b.colony!.close,
  );

/** Its colony on a face of the comb, in place of the bee. */
function drawColony(b: InsectBuild): Element[] {
  return [
    group(
      {
        key: "insect",
        trueColor: true,
        scaleWidth: true,
        ...(b.facing === "left" ? { scale: [-1, 1] as Vec } : {}),
      },
      colonyAt(b).els,
    ),
  ];
}

function colonyAnchors(b: InsectBuild): Record<string, Vec> {
  const flip = b.facing === "left" ? -1 : 1;
  return Object.fromEntries(
    Object.entries(colonyAt(b).anchors).map(([k, v]) => [
      k,
      [flip * v[0], v[1]] as Vec,
    ]),
  );
}

/** An insect at a stage before the adult's. */
type YoungOne = InsectBuild & { readonly young: Young; readonly stage: number };

function isYoung(b: InsectBuild): b is YoungOne {
  return b.stage !== undefined && b.young !== undefined;
}

/** The room an insect's young are drawn in: the adult's, on its ground. */
function roomOf(b: InsectBuild): Room {
  const { turn: _turn, stage: _stage, ...rest } = b;
  const adult: InsectBuild = { ...rest, facing: "right", stride: 0 };
  const [x0, , x1, y1] = insectBounds(adult);
  const ground = insectAnchors(adult).foot![1];
  return {
    ground,
    middle: (x0 + x1) / 2,
    width: x1 - x0,
    height: y1 - ground,
  };
}

/** The group a young insect is drawn in, turned as the adult's is. */
function drawGrowing(b: YoungOne): Element[] {
  const room = roomOf(b);
  const shares = stageShares(b.stage);
  const faded = (share: number) => (share === 1 ? {} : { opacity: share });
  const els = (["egg", "larva", "pupa"] as const).flatMap((at) => {
    const share = shares[at];
    if (share === 0) {
      return [];
    }
    // A larva grows from what hatched.
    const size = at === "larva" && b.stage < 1 ? lerp(0.25, 1, share) : 1;
    return [
      group(
        {
          key: `${at}Stage`,
          at: [room.middle, room.ground],
          ...(size === 1 ? {} : { scale: size }),
          ...faded(share),
        },
        drawYoung(b.young, room, at, b.stride, b.outline),
      ),
    ];
  });
  if (shares.adult > 0) {
    els.push(
      group(
        { key: "adultStage", ...faded(shares.adult) },
        drawnOf({ ...b, stride: 0, flap: 0 }).els,
      ),
    );
  }
  const flip = b.facing === "left" ? -1 : 1;
  const q = b.turn?.squash ?? 1;
  return [
    group(
      {
        key: "insect",
        trueColor: true,
        scaleWidth: true,
        ...(flip === 1 && q === 1 ? {} : { scale: [flip * q, 1] as Vec }),
        ...(b.turn === undefined ? {} : { at: [turnedX(b.turn, 0), 0] as Vec }),
      },
      els,
    ),
  ];
}

/** A young insect's anchors: a larva has ends, an egg and a pupa none. */
function youngAnchors(b: YoungOne): Record<string, Vec> {
  if (Math.round(b.stage) !== 1) {
    return {};
  }
  const room = roomOf(b);
  const flip = b.facing === "left" ? -1 : 1;
  const q = b.turn?.squash ?? 1;
  return Object.fromEntries(
    Object.entries(larvaAnchors(b.young, room)).map(([k, v]) => {
      const x = flip * (room.middle + v[0]) * q;
      return [
        k,
        [
          b.turn === undefined ? x : x + turnedX(b.turn, 0),
          room.ground + v[1],
        ] as Vec,
      ];
    }),
  );
}

/** What only a flea's home draws, and the words for each. */
const HOME_PARTS = [
  "petCoat",
  "onPet",
  "falling",
  "emerging",
  "stir",
  "timeline",
  "eggDays",
  "larvaDays",
  "pupaDays",
  "adultDays",
] as const;

/** A flea's home's anchors. */
function homeAnchorsOf(b: InsectBuild): Record<string, Vec> {
  return Object.fromEntries(
    Object.entries(homeAnchors(b.home!.treat, b.young!.days)),
  );
}

/** What a flea's home doesn't draw now, and what draws it. */
function homeAbsent(b: InsectBuild): Record<string, string> {
  if (b.home === undefined) {
    return Object.fromEntries(
      HOME_PARTS.map((k) => [
        k,
        `"${k}" is drawn in a flea's home, the pet's coat over the carpet: give "home": true${b.young?.larva === "bristled" ? "" : ', with a flea (scene_library {"assets": "flea"})'}`,
      ]),
    );
  }
  const has = homeAnchorsOf(b);
  const t = b.home.treat;
  return {
    ...Object.fromEntries(
      Object.keys(insectAnchors(b))
        .filter((k) => !(k in has))
        .map((k) => [
          k,
          `"home": true draws the flea's home, with no one flea's "${k}" to name: leave "home" out to name it`,
        ]),
    ),
    ...(t < 1
      ? {
          emerging: `"emerging" is drawn once the pet alone is treated and adults come out of their cocoons: animate "treat" past 1, and treat is ${t} here`,
        }
      : {
          falling: `"falling" is drawn before the pet is treated, while its eggs fall: give "treat" under 1, and treat is ${t} here`,
        }),
    ...(t > 1 && t < 1.9
      ? {}
      : {
          stir: `"stir" is drawn while warmth and a step bring the adults out: animate "treat" from 1 to 2, and treat is ${t} here`,
        }),
    ...(b.young!.days === undefined
      ? Object.fromEntries(
          ["timeline", "eggDays", "larvaDays", "pupaDays", "adultDays"].map(
            (k) => [
              k,
              `"${k}" is drawn when the species gives how long each stage lasts: name a species that does (scene_library {"assets": "cat flea"})`,
            ],
          ),
        )
      : {}),
  };
}

/** The parts the insect draws at other moments but not now. */
function absentOf(b: InsectBuild): Record<string, string> {
  if (b.home !== undefined) {
    return homeAbsent(b);
  }
  if (b.colony !== undefined) {
    const has = colonyAnchors(b);
    return {
      ...Object.fromEntries(
        Object.keys(insectAnchors(alone(b)))
          .filter((k) => !(k in has))
          .map((k) => [
            k,
            `"colony": true draws the colony on its comb, with no one bee's "${k}": name a bee (queen, drone, nurse, builder, receiver, forager or fanner), or leave "colony" out`,
          ]),
      ),
      ...colonyAbsent(b.colony.honey, b.colony.lay),
      // What a close view never draws; what it draws at some moments is
      // said above, by when.
      ...(b.colony.close === undefined
        ? {}
        : Object.fromEntries(
            COLONY_PARTS.filter(
              (k) =>
                !(k in has) &&
                !(
                  b.colony!.close === "honey"
                    ? ["nectarDrop"]
                    : ["fertilizedEgg", "unfertilizedEgg"]
                ).includes(k),
            ).map((k) => [
              k,
              `"close": "${b.colony!.close}" draws ${b.colony!.close === "honey" ? "the forager, the house bee, the fanning bee and the cell they fill" : "the queen laying in a worker's cell and a drone's, the comb cut through"}, large, with no "${k}": ${b.colony!.close === "honey" ? `give "close": "lay"` : `give "close": "honey"`}, or leave "close" out to name it on the whole comb`,
            ]),
          )),
    };
  }
  if (b.close !== undefined) {
    return Object.fromEntries(
      Object.keys(insectAnchors(b)).map((k) => [
        k,
        `"close": "${b.close}" draws one part of it large, with no "${k}": leave "close" out to draw the animal`,
      ]),
    );
  }
  if (isYoung(b)) {
    const has = youngAnchors(b);
    const at = Math.round(b.stage * 100) / 100;
    return {
      ...Object.fromEntries(
        Object.keys(insectAnchors(b))
          .filter((k) => !(k in has))
          .map((k) => [
            k,
            `${stageSaid(b.stage)} has no "${k}" to name: give "stage": "adult" (3), and stage is ${at} here`,
          ]),
      ),
      ...fleaAbsent(b),
      ...homeAbsent(b),
    };
  }
  return {
    ...fleaAbsent(b),
    ...homeAbsent(b),
    ...(b.hive === true ? onComb() : {}),
    ...((b.dusted ?? 0) > 0
      ? {}
      : {
          pollenGrains: `pollen is drawn in its hair with "dusted" above 0, as it leaves a flower's anthers: give "dusted"`,
        }),
    ...(b.wings === "none"
      ? {
          wing: `this insect is drawn without wings ("wings": "none", as a worker ant is): give "wings" (membranous, net, scaled, elytra, halteres or tegmina) to draw them`,
        }
      : {}),
  };
}

/**
 * What a flea's young draw at each stage besides the egg, the larva and
 * the pupa: the carpet they lie in, the flea dirt the larva eats, and
 * the larva's bristles, struts and gut, and the cocoon and its debris.
 */
const FLEA_YOUNG: Readonly<
  Record<"egg" | "larva" | "pupa", readonly string[]>
> = {
  egg: ["carpet", "fleaDirt"],
  larva: ["carpet", "fleaDirt", "bristles", "analStruts", "larvaGut"],
  pupa: ["carpet", "fleaDirt", "cocoon", "debris"],
};

/** The parts of a flea's young it does not draw now, and why. */
function fleaAbsent(b: InsectBuild): Record<string, string> {
  const all = [...new Set(Object.values(FLEA_YOUNG).flat())];
  if (b.young?.larva !== "bristled") {
    return Object.fromEntries(
      all.map((k) => [
        k,
        `"${k}" is drawn with a flea's young, in the carpet where they live: name a species whose young are a flea's (scene_library {"assets": "flea"}) and give "stage"`,
      ]),
    );
  }
  const shares = isYoung(b) ? stageShares(b.stage) : undefined;
  const at = (k: string) =>
    (["egg", "larva", "pupa"] as const).filter((st) =>
      FLEA_YOUNG[st].includes(k),
    );
  return Object.fromEntries(
    all
      .filter(
        (k) => shares === undefined || at(k).every((st) => shares[st] === 0),
      )
      .map((k) => [
        k,
        `"${k}" is drawn with the flea's ${at(k).join(" or ")}, in the carpet: give "stage": "${at(k)[0]!}"${shares === undefined ? "" : `, and stage is ${Math.round(b.stage! * 100) / 100} here`}`,
      ]),
  );
}

/** What only its colony's comb draws, for a bee drawn alone. */
function onComb(): Record<string, string> {
  return Object.fromEntries(
    [...COLONY_PARTS].map((k) => [
      k,
      `"${k}" is drawn on its colony's comb: give "colony": true`,
    ]),
  );
}

export const Insect = component({
  describe:
    "An insect, egg to adult. Built from its parts, head, thorax and abdomen as jointed plates: asset names a species, as scene_library {\"assets\": \"…\"} finds them; props beside it change its build. view: side (the default) or above. antennae: thread, elbowed (an ant's or a bee's), clubbed (a butterfly's), bristle (a dragonfly's), comb (a stag beetle's, elbowed, ending in flat plates) or grooved (a flea's, short, laid back behind the eye); mouth: mandibles, lapping (a bee's tongue, put out to feed), proboscis (a butterfly's, coiled until it feeds), piercing (a mosquito's, straight), sponging (a fly's, a pad put down to feed) or antlers (a male stag beetle's long toothed mandibles, in accent). wings: none, membranous (two clear pairs), net (a dragonfly's four, densely veined), scaled (a butterfly's, patterned), elytra (a beetle's hard covers, lifted only to fly on clear hind wings; domed: true draws each as half of the dome over its back, one rigid shell that turns whole on its hinge, and the hind wing unfolding from under it: drive fly from 0 to 1 to open them), halteres (a fly's one clear pair, the hind pair knobbed stalks) or tegmina (a grasshopper's narrow leathery pair, over a clear fan); rest: folded (flat over the back), spread (out to the sides), upright (closed over the back) or flat (tegmina laid one across the other). waist: broad, narrow or node (an ant's); abdomen: oval, pointed, long, round (a ladybird's dome), plump (short and deep, behind as deep a thorax), oblong (long, flat and broad, behind as broad a head and thorax), tapered (a grasshopper's, behind a saddle and a deep head), deep (a flea's, flat from side to side), flat (low and broad), pear (an aphid's) or slender (a mantis's, behind a long raised neck). jumps: none, knee (a grasshopper's great hind legs, sprung at the knee) or hip (a flea's, sprung by a pad over the hip); combs: true (a flea's, with its bristles). forelegs: walking, tucked (a butterfly's) or raptorial (a mantis's, folded to strike; legSpots, the spots inside them). shield: a plate over the head, its color, field and dot; cerci (how long, over the body), cornicles, spiny, squeezes: true. lantern: the tail's rings that light, and their color. markings: none, bands (bandRings, such as [2], bands only those of the abdomen's rings), spots (marks counts them) or stripe, in accent; sting, hairs, ocelli: true; pile: a coat of long soft hair over the thorax or the whole body, whose bands and collar then run right across it. proportions scales length, girth, head, thorax, abdomen, legs, antennae, eye, wings, mandibles and marks from 1. color, head, thorax, abdomenColor, legs, eye, wing, underside, veins, border, dots (a butterfly's margin), elytra, collar (pale patches on the thorax), hair, rings (pale bands on the legs), tip (the end of the abdomen). mood: calm, alert (raised, antennae up), flying (legs drawn up, wings out), defensive (reared, mandibles open, abdomen curled, wings flashed), feeding (head down, mouthparts out); or drive raise, fly, spread, gape, curl and feed (0 to 1), each winning over the mood. stride counts strides of the alternating-tripod walk: animate a param from 0 to 3 for three. flap counts wingbeats of spread wings. hop counts jumps, at rest on whole counts: the hind legs fold by 0.14, are held while the spring is drawn to 0.5, straighten at once, leave the ground at 0.56 and land at 0.88. It is drawn in place, so move the node forward from 0.5 to 0.88. spring: true shows what stores the jump, in the near hind leg or over the hip. chirp counts chirps of one that sings (sings: true, with jumps knee and tegmina), its hind legs rubbed on its forewings; with sings: \"wings\" (a cricket's), one raised forewing on the other. glow counts flashes of a lantern, brightest at 0.5. strike counts strikes of raptorial forelegs: out by 0.4, shut on the prey by 0.46, at the mouth from 0.68. stem: true stands an aphid on a stem cut open, its mouthparts in the sap, and sap counts the drops of honeydew it lets fall. gap: true puts one that squeezes at a crack, and squeeze, 0 to 1, takes it in, pressed flat. dusted, 0 to 1, is pollen caught in its hair (pollenGrains). close draws one part large in its place: \"lantern\", cut through, on glow, or \"file\", the file and scraper of a cricket's wings, on chirp. For one that lives in a hive (hive: true, as a honey bee's species gives), caste: worker (the default), queen (a worker's head, thorax and wings, her length all in a longer abdomen) or drone (larger, stouter, eyes twice as large, no sting); colony: true draws, in its place, its colony on a face of the comb, every bee from above, at work, to scale: honey capped with wax above, nectar and stored pollen, the brood low in the middle (eggs, larvae, capped) and the larger drone cells along its foot, with the queen, a drone, a nurse feeding a larva, a builder, a house bee, a forager and a fanning bee. honey, 0 to 1, makes honey: the forager passes a drop of nectar mouth to mouth to the house bee by 0.24, which puts it in an open cell by 0.4; the fanning bee fans it from 0.44 to 0.8 as it thickens, and it is capped with wax by 1. lay, 0 to 1, has the queen lay a fertilized egg, a female, in a worker cell at 0.12, cross the comb, lay an unfertilized one, a male, in a drone cell at 0.64, and walk on. With colony, close draws one step large: \"honey\", the cell being filled and the workers round it; \"lay\", the queen laying in two cells cut through, each egg standing. stage: egg, larva, pupa or adult (the default), or a number 0 to 3, for an insect whose young are drawn: animate it, or set a stage name over a few seconds, and each turns into the next; none is to scale, and stride counts a larva's crawl. young, which a species that has it gives, says what they are: larva caterpillar (filaments, its pairs of them), crawler (on six legs), maggot, grub (in its cell of wax), burrower (curled in the rotting wood it eats, its head and six legs in larvaAccent, and a pupa in soil) or bristled (a flea's, in carpet among the flea dirt it eats: legless and blind, its head in larvaAccent, a ring of bristles a segment, two anal struts, its gut dark); pupa chrysalis, pupa, puparium or cocoon (of silk, coated in debris); for a flea, home: true draws its home in its place, every stage at once: a cat on a carpet, one adult in its belly's fur, nineteen young in the carpet, with each stage's days under them (young.days); treat, 0 to 2, treats the pet alone: the adult dies by 1, and from 1 warmth and a step bring three adults out of their cocoons into the fur; egg cone, spindle, capsule or round, eggs the number laid; with eggColor, larvaColor, larvaAccent, larvaBand, pupaColor and pupaAccent. facing: right or left. Anchors: head, eye, antenna, mouth, thorax, wing (none without wings), abdomen, foot; a larva has head, mouth, abdomen and foot, an egg and a pupa none. Keyed parts: head, eye, ocelli, antenna, mandible, proboscis, thorax, waist, abdomen, sting, pattern, forewing, hindwing, haltere, elytra, foreleg, midleg, hindleg (each with Far), pronotum, combs, jumpMuscle, flexor, catch, spring, pegs, coxa, femur, tibia, tarsus, lantern, cerci, cornicle, cauda, legSpot, prey, stylets, cutStem, phloem, honeydew, gap, pollenGrains; up close, lightCells, airTubes, oxygen, reflector, bellySkin, file, scraper, harp; on the comb, honeycomb, cappedHoney, nectar, pollen, broodEggs, broodLarvae, cappedBrood, droneCells, storeCell, queen, drone, nurse, builder, receiver, forager, fanner, nectarDrop, fertilizedEgg, unfertilizedEgg (each an anchor too); of the young, egg, leaf, larvaBody, larvaHead, trueLegs, prolegs, filaments, spiracles, pupa, cremaster, twig; a flea's, carpet, fleaDirt, bristles, analStruts, larvaGut, cocoon, debris; in its home, petCoat, onPet, falling, emerging, stir, timeline, eggDays, larvaDays, pupaDays, adultDays (each an anchor too).",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["facing", "stage"],
  render: renderInsect,
  anchors: (p: Props, ctx) => {
    const b = buildIn(p, ctx);
    return b.home !== undefined
      ? homeAnchorsOf(b)
      : b.colony !== undefined
        ? colonyAnchors(b)
        : b.close !== undefined
          ? {}
          : isYoung(b)
            ? youngAnchors(b)
            : insectAnchors(b);
  },
  absent: (p: Props, ctx) => absentOf(buildIn(p, ctx)),
  bounds: (p: Props) => insectBounds(buildOf(p)),
});
