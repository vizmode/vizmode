/**
 * Anuran: a frog or a toad, built from its parts, seen from the side
 * and a little above or from straight above, at every stage of its
 * life from spawn to adult (notebooks/assets.md, "Anuran").
 *
 * An adult frog's trunk is short and stiff: nine or fewer vertebrae in
 * front of the sacrum, the tail's fused into a urostyle inside the
 * pelvis, and the ilium joined to the sacrum by a mobile joint. So the
 * body is two rigid parts hinged at the sacrum, the forebody (head and
 * trunk) and the pelvis, and the bend a sitting frog shows is all at
 * that joint: its sacral hump. Each part is drawn as ellipsoids seen
 * orthographically (arthropod.ts's exact outline), the legs as jointed
 * segments of fixed length whose directions are blended between poses,
 * so a leg never stretches between two frames. A tadpole's tail is a
 * tube along a spine that bends side to side, as a fish's does, with
 * its fins a sheet standing on it.
 *
 * `stage` runs from the egg (0) through the tadpole (1), the tadpole
 * with hind legs (2) and the froglet (3) to the adult (4). Between
 * stages the plan draws what metamorphosis does by degrees: the embryo
 * curls in its egg, the external gills shrink under skin, the hind legs
 * grow from buds, the body remodels, the mouth widens, the eyes rise
 * and the tail is absorbed. Two things happen at once, and are cuts:
 * hatching, at 1, and the forelegs breaking out of the gill chamber, at
 * 2.5. Every stage is drawn at one size; none is to scale.
 *
 * `section` lays a grown frog on its back and opens it, as a dissection
 * does (anuran-cut.ts).
 */

import {
  inkOn,
  isDark,
  mirrored,
  painted,
  silhouette,
  toned,
} from "./anatomy.ts";
import { frogCut } from "./anuran-cut.ts";
import type { Ell } from "./chelonian.ts";
import { ellAt, ellFacing, ellOutline, hull, ring } from "./chelonian.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import {
  circle,
  ellipse,
  group,
  mix,
  named,
  path,
  polygon,
  turn,
} from "./draw.ts";
import { madeBy, makerOf } from "./element.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, cycle, lerp, smoothstep } from "./kit.ts";
import { keptPart } from "./memo.ts";
import * as P from "./path.ts";
import { turning } from "./posing.ts";
import { suggest } from "./suggest.ts";
import type { Camera, V3 } from "./tube.ts";
import {
  VIEWS,
  add3,
  cameraOf,
  capsule,
  clipWhere,
  cross3,
  depthOf,
  dot3,
  insidePolygon,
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

const PUPIL = "#120f0c";
const GAPE = "#c9747c";
const TONGUE = "#e59aa0";
const FLY = "#4a4642";
/** A clawed frog's claws: keratin, a dark horn brown. */
const HORN = "#2b2119";
const D = Math.PI / 180;

// ----- The build ------------------------------------------------------------

export const ANURAN_STAGES = [
  "egg",
  "tadpole",
  "hindlegs",
  "froglet",
  "adult",
] as const;
export const ANURAN_SKINS = ["smooth", "warty"] as const;
export const ANURAN_PUPILS = ["horizontal", "vertical", "round"] as const;
export const ANURAN_SACS = ["none", "throat", "pair"] as const;
export const ANURAN_WEBS = ["none", "half", "full"] as const;
export const ANURAN_TOES = ["plain", "pads"] as const;
export const ANURAN_MARKINGS = [
  "none",
  "spots",
  "blotches",
  "bars",
  "flecks",
] as const;
export const ANURAN_SPAWNS = [
  "clump",
  "film",
  "strings",
  "single",
  "clutch",
] as const;

/** A mood, as the numbers that make it. */
export interface AnuranFeeling {
  /** Sitting up on straight forelegs, the head raised. */
  readonly rise: number;
  /** The forebody tipped: 1 head up, -1 head down and hindquarters up. */
  readonly tilt: number;
  /** The body blown up with air, as a threatened toad's. */
  readonly puff: number;
  /** The vocal sac's fill between calls. */
  readonly sac: number;
  /** In the water: the body level, the legs free of the ground. */
  readonly water: number;
}

export const ANURAN_MOOD_TABLE: Readonly<Record<string, AnuranFeeling>> = {
  calm: { rise: 0, tilt: 0, puff: 0, sac: 0, water: 0 },
  alert: { rise: 1, tilt: 0.5, puff: 0, sac: 0, water: 0 },
  calling: { rise: 0.5, tilt: 0.35, puff: 0.15, sac: 0.55, water: 0 },
  defensive: { rise: 0.3, tilt: -1, puff: 1, sac: 0, water: 0 },
  swimming: { rise: 0, tilt: 0, puff: 0, sac: 0, water: 1 },
};
export const ANURAN_MOODS = Object.keys(ANURAN_MOOD_TABLE);

interface Proportions {
  readonly width: number;
  readonly depth: number;
  readonly head: number;
  readonly eye: number;
  readonly tympanum: number;
  readonly legs: number;
  readonly arms: number;
  readonly foot: number;
  readonly sac: number;
  readonly tail: number;
  readonly marks: number;
}

export interface AnuranColors {
  readonly back: string;
  readonly belly: string;
  readonly flank?: string;
  readonly accent: string;
  readonly legs: string;
  readonly feet: string;
  readonly iris: string;
  readonly sac: string;
  readonly tympanum: string;
  readonly tadpole: string;
  readonly egg: string;
}

export interface AnuranBuild {
  readonly skin: (typeof ANURAN_SKINS)[number];
  readonly parotoids: boolean;
  readonly fold: boolean;
  readonly lateralLine: boolean;
  readonly pupil: (typeof ANURAN_PUPILS)[number];
  readonly vocalSac: (typeof ANURAN_SACS)[number];
  readonly webbing: (typeof ANURAN_WEBS)[number];
  readonly toes: (typeof ANURAN_TOES)[number];
  readonly claws: boolean;
  readonly aquatic: boolean;
  readonly markings: (typeof ANURAN_MARKINGS)[number];
  readonly spawn: (typeof ANURAN_SPAWNS)[number];
  readonly eggs: number;
  readonly q: Proportions;
  readonly colors: AnuranColors;
  readonly outline?: string;
  /** The stage, 0 (egg) to 4 (adult). */
  readonly stage: number;
  readonly feeling: AnuranFeeling;
  readonly hop: number;
  readonly swim: number;
  readonly call: number;
  /** Shots of the tongue, counted. */
  readonly shoot: number;
  /** On its back and opened from below, its organs showing. */
  readonly section: boolean;
  readonly view: (typeof VIEWS)[number];
  readonly facing: "right" | "left";
  readonly turn?: {
    readonly squash: number;
    readonly about: number;
    readonly shift: number;
  };
}

/** A stage by its name or its number, as a number from 0 to 4. */
export function stageNumber(v: number | string): number {
  if (typeof v === "number") {
    return clamp(v, 0, 4);
  }
  const i = (ANURAN_STAGES as readonly string[]).indexOf(v);
  return i < 0 ? 4 : i;
}

// ----- Growth ---------------------------------------------------------------

/**
 * What a stage has grown, each from 0 to 1: what metamorphosis does by
 * degrees. Hatching (1) and the forelegs' breaking out (2.5) are cuts.
 */
interface Growth {
  readonly s: number;
  /** The external gills, shrinking under skin soon after hatching. */
  readonly gills: number;
  /** The hind legs' length, from buds to the adult's. */
  readonly hind: number;
  /** Whether the forelegs are out. */
  readonly fore: boolean;
  /** The tail's length, absorbed through the froglet. */
  readonly tail: number;
  /** The tail's fins, absorbed first. */
  readonly fins: number;
  /** The body remodeled from a tadpole's globe to a frog's. */
  readonly meta: number;
  /** What only an adult has: the eardrum's full size, warts, a voice. */
  readonly adult: number;
  /** Living in the water, as a tadpole does. */
  readonly water: number;
}

export function growthOf(s: number): Growth {
  const tail =
    s <= 2.5
      ? 1
      : s <= 3
        ? lerp(1, 0.3, smoothstep((s - 2.5) / 0.5))
        : lerp(0.3, 0, smoothstep((s - 3) / 0.5));
  return {
    s,
    gills: s < 1 ? 0 : 1 - smoothstep((s - 1) / 0.4),
    hind:
      s < 1.3
        ? 0
        : s < 2
          ? 0.6 * smoothstep((s - 1.3) / 0.7)
          : lerp(0.6, 1, smoothstep((s - 2) / 0.8)),
    fore: s >= 2.5,
    tail: s < 1 ? 0 : tail,
    fins: s < 1 ? 0 : 1 - smoothstep((s - 2.5) / 0.5),
    meta: smoothstep((s - 2.5) / 0.7),
    adult: smoothstep(s - 3),
    water: s < 1 ? 0 : 1 - smoothstep((s - 2.6) / 0.4),
  };
}

// ----- Poses ----------------------------------------------------------------

/**
 * The hind leg's four segments by their share of its length, from the
 * terrestrial jumpers' means in Leavey et al. 2023 (Journal of Anatomy
 * 243: 404–420, table 2): calcaneum 0.177 and foot 0.282 of the
 * hindlimb, the tibiofibula 1.101 times the femur.
 */
const FEMUR = (1 - 0.177 - 0.282) / 2.101;
const SHIN = FEMUR * 1.101;
const TARSUS = 0.177;
const FOOT = 0.282;
/** The hindlimb's length over the snout–vent length, the same jumpers' 1.507. */
const HINDLIMB = 1.507;
/** The forelimb's, 3.549 cm over 4.944 cm, their means. */
const FORELIMB = 0.718;

/** A hind leg's segments' directions, the near leg's, in the world. */
type Leg4 = readonly [V3, V3, V3, V3];

const n3 = (x: number, y: number, z0: number): V3 => norm3([x, y, z0]);

/** The hind leg's poses, each its femur, shin, tarsus and foot. */
const LEGS: Readonly<Record<string, Leg4>> = {
  // Folded in a Z: the thigh forward and out, the shin back beside it,
  // the tarsus and foot forward along the ground.
  sit: [
    n3(0.62, -0.74, -0.12),
    n3(-0.94, 0.3, -0.08),
    n3(0.85, -0.5, -0.06),
    n3(0.86, -0.5, 0),
  ],
  // Standing up on the hind legs, the hindquarters raised.
  stand: [
    n3(0.55, -0.7, -0.45),
    n3(-0.75, 0.2, -0.62),
    n3(0.8, -0.5, -0.32),
    n3(0.86, -0.5, 0),
  ],
  // Half straightened, pushing off, the feet still down.
  push: [
    n3(-0.1, -0.75, -0.65),
    n3(-0.75, -0.1, -0.65),
    n3(-0.5, -0.35, -0.8),
    n3(0.4, -0.5, -0.75),
  ],
  // Straight behind, streamlined, as in the air.
  extend: [
    n3(-0.92, -0.32, -0.2),
    n3(-0.97, -0.05, -0.25),
    n3(-0.95, 0.05, -0.3),
    n3(-0.97, 0, -0.25),
  ],
  // Coming forward again to land, folding.
  tuck: [
    n3(0.35, -0.85, -0.4),
    n3(-0.85, 0.2, -0.5),
    n3(0.2, -0.6, -0.75),
    n3(0.5, -0.6, -0.6),
  ],
  // In the water, hanging at rest, the knees out.
  float: [
    n3(-0.2, -0.95, -0.2),
    n3(-0.75, 0.6, -0.25),
    n3(-0.3, -0.9, -0.3),
    n3(-0.85, -0.5, -0.15),
  ],
  // Drawn up for a kick, the feet turned out.
  recover: [
    n3(0.55, -0.82, -0.12),
    n3(-0.8, 0.55, -0.15),
    n3(0.15, -0.97, -0.1),
    n3(-0.35, -0.93, -0.05),
  ],
  // A kick's end: straight back, the feet together.
  glide: [
    n3(-0.95, -0.3, -0.05),
    n3(-0.99, 0.12, -0.05),
    n3(-0.99, -0.05, 0),
    n3(-0.99, -0.1, 0.05),
  ],
  // A tadpole's: trailing beside the tail, a little bent.
  trail: [
    n3(-0.45, -0.8, -0.3),
    n3(-0.85, 0.45, -0.2),
    n3(-0.55, -0.75, -0.2),
    n3(-0.9, -0.4, -0.1),
  ],
};

/** A pose of the whole body: its parts' pitches, the legs, the arms' reach. */
interface Key {
  /** The forebody's pitch, degrees, head up. */
  readonly fore: number;
  /** The pelvis's pitch, degrees, its back end down. */
  readonly pel: number;
  readonly legs: Leg4;
  /** Where each hand reaches, from the shoulder, when it is lifted. */
  readonly arm: V3;
  /** How far each hand is planted on the ground instead, 0 to 1. */
  readonly plant: number;
  /** Raised off the ground, in the air. */
  readonly lift: number;
}

function nlerp(a: V3, b: V3, t: number): V3 {
  return norm3(lerp3(a, b, t), b);
}

function blendLegs(a: Leg4, b: Leg4, t: number): Leg4 {
  return [
    nlerp(a[0], b[0], t),
    nlerp(a[1], b[1], t),
    nlerp(a[2], b[2], t),
    nlerp(a[3], b[3], t),
  ];
}

function blendKey(a: Key, b: Key, t: number): Key {
  return {
    fore: lerp(a.fore, b.fore, t),
    pel: lerp(a.pel, b.pel, t),
    legs: blendLegs(a.legs, b.legs, t),
    arm: lerp3(a.arm, b.arm, t),
    plant: lerp(a.plant, b.plant, t),
    lift: lerp(a.lift, b.lift, t),
  };
}

/** Where a lifted hand reaches by default, from the shoulder. */
const REACH: V3 = [0.1, -0.06, -0.3];

/** The pose on land for a mood. */
function landKey(f: AnuranFeeling): Key {
  const sit: Key = {
    fore: 16 + 16 * f.rise + 10 * f.tilt,
    pel: 42 - 6 * f.rise,
    legs: LEGS.sit!,
    arm: REACH,
    plant: 1,
    lift: 0,
  };
  if (f.tilt >= 0) {
    return sit;
  }
  // Head down and hindquarters raised: up on the hind legs.
  const t = -f.tilt;
  return {
    ...sit,
    fore: lerp(sit.fore, -14, t),
    pel: lerp(sit.pel, 8, t),
    legs: blendLegs(sit.legs, LEGS.stand!, t),
  };
}

/** A hop's keys: each a phase and a pose, the feet down to 0.38 and from 0.8. */
function hopKeys(rest: Key): readonly (readonly [number, Key])[] {
  return [
    [0, rest],
    [
      0.2,
      {
        fore: 30,
        pel: 34,
        legs: LEGS.push!,
        arm: [0.05, -0.04, -0.3],
        plant: 0,
        lift: 0,
      },
    ],
    [
      0.38,
      {
        fore: 24,
        pel: 22,
        legs: LEGS.extend!,
        arm: [0.12, -0.02, -0.12],
        plant: 0,
        lift: 0,
      },
    ],
    [
      0.56,
      {
        fore: 8,
        pel: 8,
        legs: LEGS.extend!,
        arm: [0.1, -0.03, -0.1],
        plant: 0,
        lift: 0,
      },
    ],
    [
      0.72,
      {
        fore: -16,
        pel: 0,
        legs: LEGS.tuck!,
        arm: [0.32, -0.08, -0.26],
        plant: 0,
        lift: 0,
      },
    ],
    [
      0.86,
      {
        fore: 4,
        pel: 30,
        legs: blendLegs(LEGS.tuck!, rest.legs, 0.6),
        arm: REACH,
        plant: 1,
        lift: 0,
      },
    ],
    [1, rest],
  ];
}

/** The rise of a hop's arc, in snout–vent lengths, between take-off and landing. */
const HOP_RISE = 0.42;
const TAKEOFF = 0.38;
const LANDING = 0.82;

/** A swim's keys in the water: from floating, drawn up, kicked back, gliding. */
function swimKeys(rest: Key): readonly (readonly [number, Key])[] {
  const recover: Key = { ...rest, legs: LEGS.recover! };
  const glide: Key = { ...rest, legs: LEGS.glide! };
  return [
    [0, rest],
    [0.32, recover],
    [0.5, glide],
    [0.72, glide],
    [1, rest],
  ];
}

function keyAt(keys: readonly (readonly [number, Key])[], p: number): Key {
  // On a key, that key exactly: a count's whole numbers draw the rest.
  for (const [at, k] of keys) {
    if (p === at) {
      return k;
    }
  }
  for (let i = 1; i < keys.length; i++) {
    const [p1, k1] = keys[i]!;
    const [p0, k0] = keys[i - 1]!;
    if (p <= p1) {
      return blendKey(k0, k1, smoothstep((p - p0) / (p1 - p0)));
    }
  }
  return keys[keys.length - 1]![1];
}

// ----- Solving --------------------------------------------------------------

/** A rigid part's frame: its origin, forward, up and left. */
interface Frame {
  readonly o: V3;
  readonly f: V3;
  readonly u: V3;
  readonly l: V3;
}

function pitched(o: V3, deg: number): Frame {
  const a = deg * D;
  return {
    o,
    f: [libm.cos(a), 0, libm.sin(a)],
    u: [-libm.sin(a), 0, libm.cos(a)],
    l: [0, 1, 0],
  };
}

const inFrame = (F: Frame, p: V3): V3 =>
  add3(
    F.o,
    add3(scale3(F.f, p[0]), add3(scale3(F.l, p[1]), scale3(F.u, p[2]))),
  );

/** An ellipsoid in a part's frame: its center, half length, height and width. */
function ellIn(F: Frame, c: V3, a: number, h: number, w: number): Ell {
  return { c: inFrame(F, c), f: F.f, u: F.u, l: F.l, a, h, w };
}

/** The body's ellipsoids in their parts' frames, a frog's and a tadpole's. */
interface Shape {
  readonly head: readonly [V3, number, number, number];
  readonly snout: readonly [V3, number, number, number];
  readonly trunk: readonly [V3, number, number, number];
  readonly hip: readonly [V3, number, number, number];
}

const FROG: Shape = {
  head: [[0.4, 0, 0.03], 0.19, 0.1, 0.2],
  snout: [[0.53, 0, 0.0], 0.1, 0.066, 0.125],
  trunk: [[0.13, 0, -0.01], 0.3, 0.145, 0.2],
  hip: [[-0.2, 0, -0.005], 0.22, 0.12, 0.15],
};

/**
 * The adult's snout–vent length as drawn, from the snout's tip to the
 * vent at the back of the hips: the length the limbs are measured in.
 */
const SVL = FROG.snout[0][0] + FROG.snout[1] - (FROG.hip[0][0] - FROG.hip[1]);

const TADPOLE: Shape = {
  head: [[0.28, 0, 0.02], 0.25, 0.2, 0.26],
  snout: [[0.43, 0, -0.01], 0.13, 0.13, 0.17],
  trunk: [[0.1, 0, 0], 0.4, 0.245, 0.29],
  hip: [[-0.13, 0, -0.01], 0.16, 0.17, 0.19],
};

function shapeAt(m: number): Shape {
  const one = (
    a: Shape["head"],
    b: Shape["head"],
  ): readonly [V3, number, number, number] => [
    lerp3(a[0], b[0], m),
    lerp(a[1], b[1], m),
    lerp(a[2], b[2], m),
    lerp(a[3], b[3], m),
  ];
  return {
    head: one(TADPOLE.head, FROG.head),
    snout: one(TADPOLE.snout, FROG.snout),
    trunk: one(TADPOLE.trunk, FROG.trunk),
    hip: one(TADPOLE.hip, FROG.hip),
  };
}

/** One leg as solved: its joints from the root, and its foot's frame. */
interface Limb {
  readonly key: string;
  readonly side: -1 | 1;
  /** Root, and the end of each segment. */
  readonly joints: readonly V3[];
  /** Each segment's radius at its root and its end. */
  readonly radii: readonly (readonly [number, number])[];
  /** The foot's toes: each its root and tip. */
  readonly toes: readonly (readonly [V3, V3])[];
  /** Grown enough to have toes apart. */
  readonly digits: boolean;
  /** Its half width along each segment, where it is drawn as one outline. */
  readonly profile?: Profile;
  /** The joint the foot's own outline starts at, in the foot's color. */
  readonly split?: number;
}

interface Tail {
  readonly spine: readonly V3[];
  readonly r: readonly number[];
  readonly top: readonly number[];
  readonly bottom: readonly number[];
  readonly up: V3;
}

interface Solved {
  readonly cam: Camera;
  readonly g: Growth;
  readonly fore: Frame;
  readonly pel: Frame;
  readonly head: Ell;
  readonly snout: Ell;
  readonly trunk: Ell;
  readonly hip: Ell;
  readonly eyes: readonly (readonly [V3, V3])[];
  readonly eyeR: number;
  readonly legs: readonly Limb[];
  readonly arms: readonly Limb[];
  readonly tail: Tail | null;
  readonly sac: number;
}

/** The lowest point of an ellipsoid, as a height. */
function bottomOf(e: Ell): number {
  return (
    e.c[2] -
    Math.sqrt(
      libm.pow(e.a * e.f[2], 2) +
        libm.pow(e.h * e.u[2], 2) +
        libm.pow(e.w * e.l[2], 2),
    )
  );
}

function solve(b: AnuranBuild): Solved {
  const cam = cameraOf(b.view);
  const g = growthOf(b.stage);
  const f = b.feeling;
  const q = b.q;
  const water = Math.max(g.water, f.water, b.aquatic || b.section ? 1 : 0);
  // The pose: on land by mood, or in the water; counted gaits move it.
  const land = landKey(f);
  const wet: Key = {
    fore: 0,
    pel: 0,
    legs: g.s < 2.6 ? LEGS.trail! : LEGS.float!,
    arm: [0.12, -0.12, -0.08],
    plant: 0,
    lift: 0,
  };
  let key = water >= 1 ? wet : water <= 0 ? land : blendKey(land, wet, water);
  let lift = 0;
  if (b.hop !== 0 && water < 1) {
    const p = cycle(b.hop).phase;
    key = keyAt(hopKeys(key), p);
    if (p > TAKEOFF && p < LANDING) {
      const t = (p - TAKEOFF) / (LANDING - TAKEOFF);
      lift = 4 * HOP_RISE * t * (1 - t);
    }
  }
  if (b.swim !== 0) {
    const p = cycle(b.swim).phase;
    if (g.hind > 0.9 && water > 0.5 && g.tail < 0.5) {
      key = keyAt(swimKeys(key), p);
    }
  }
  const sh = shapeAt(g.meta);
  const puff = 1 + 0.24 * f.puff * g.adult;
  // The parts placed with the sacrum at the origin, then raised.
  const place = (o: V3) => {
    const fore = pitched(o, key.fore * (1 - water));
    const pel = pitched(o, key.pel * (1 - water));
    const head = ellIn(
      fore,
      sh.head[0],
      sh.head[1],
      sh.head[2],
      sh.head[3] * q.head,
    );
    const snout = ellIn(
      fore,
      sh.snout[0],
      sh.snout[1],
      sh.snout[2],
      sh.snout[3] * q.head,
    );
    const trunk = ellIn(
      fore,
      sh.trunk[0],
      sh.trunk[1],
      sh.trunk[2] * q.depth * puff,
      sh.trunk[3] * q.width * puff,
    );
    const hip = ellIn(
      pel,
      sh.hip[0],
      sh.hip[1],
      sh.hip[2] * q.depth * puff,
      sh.hip[3] * q.width * puff,
    );
    return { fore, pel, head, snout, trunk, hip };
  };
  const zero = place([0, 0, 0]);
  // The hind legs, by their pose's directions, grown to their stage.
  const legLen = HINDLIMB * SVL * q.legs * g.hind;
  const segs = [
    FEMUR * legLen,
    SHIN * legLen,
    TARSUS * legLen,
    FOOT * legLen * q.foot,
  ];
  const hipAt = (pel: Frame, side: -1 | 1): V3 =>
    inFrame(
      pel,
      lerp3([-0.25, side * 0.1, -0.08], [-0.33, side * 0.085, -0.03], g.meta),
    );
  const chain = (root: V3, side: -1 | 1): V3[] => {
    const pts: V3[] = [root];
    for (let i = 0; i < 4; i++) {
      const d = key.legs[i]!;
      const dir: V3 = [d[0], side === 1 ? -d[1] : d[1], d[2]];
      // The foot's segment is its metatarsus; the toes reach on from it.
      const l = i === 3 ? segs[3]! * 0.42 : segs[i]!;
      pts.push(add3(pts[i]!, scale3(dir, l)));
    }
    return pts;
  };
  // Raised so the lowest of the legs and body stands on the ground.
  let low = Infinity;
  if (g.hind > 0) {
    for (const side of [-1, 1] as const) {
      for (const p of chain(hipAt(zero.pel, side), side)) {
        low = Math.min(low, p[2]);
      }
    }
  }
  for (const e of [zero.trunk, zero.hip, zero.head]) {
    low = Math.min(low, bottomOf(e) + 0.01);
  }
  const ground = -low;
  const H = lerp(ground + key.lift, 0.42, water) + lift;
  const o: V3 = [0, 0, H];
  const { fore, pel, head, snout, trunk, hip } = place(o);

  const legs: Limb[] = [];
  if (g.hind > 0.02) {
    for (const side of [-1, 1] as const) {
      const flat = b.section
        ? pinnedHindLeg(hipAt(pel, side), side, legLen, q.foot, b.webbing)
        : null;
      const j = flat?.joints ?? chain(hipAt(pel, side), side);
      const r0 = 0.085 * legLen;
      const radii: [number, number][] = [
        [r0 * 0.95, r0 * 0.62],
        [r0 * 0.6, r0 * 0.4],
        [r0 * 0.38, r0 * 0.3],
        [r0 * 0.3, r0 * 0.24],
      ];
      // Pinned flat and seen whole: the thigh swelling from the hip and
      // narrowing to the knee, the shank fuller below the knee and slim at
      // the ankle, and the long slender foot.
      const profile: Profile = [
        [
          [0, r0 * 0.95],
          [0.3, r0 * 1.08],
          [0.7, r0 * 0.82],
          [1, r0 * 0.52],
        ],
        [
          [0, r0 * 0.5],
          [0.22, r0 * 0.56],
          [0.6, r0 * 0.44],
          [1, r0 * 0.28],
        ],
        // The foot from the ankle: the long slim tarsus, then the
        // metatarsus widening to the toes' bases.
        [
          [0, r0 * 0.25],
          [1, r0 * 0.23],
        ],
        [
          [0, r0 * 0.23],
          [1, r0 * PINNED.splay * 0.5],
        ],
      ];
      legs.push({
        key: side === -1 ? "hindleg" : "hindlegFar",
        side,
        joints: j,
        radii,
        ...(b.section ? { profile, split: 2 } : {}),
        toes:
          flat?.toes ??
          toesOf(j[3]!, j[4]!, side, segs[3]! * 0.58, true, b.webbing),
        digits: g.hind > 0.38,
      });
    }
  }
  const arms: Limb[] = [];
  if (g.fore) {
    const armLen = FORELIMB * SVL * q.arms;
    const upper = 0.4 * armLen;
    const lower = 0.33 * armLen;
    const flat = laidOut(head, snout, trunk, hip);
    for (const side of [-1, 1] as const) {
      // Laid open, the shoulder is the trunk's front corner, just behind
      // the jaw's angle.
      const root: V3 = b.section
        ? [flat.jaw - 0.035, side * 0.84 * flat.tw, flat.z]
        : inFrame(
            fore,
            lerp3(
              [0.18, side * 0.15, -0.12],
              [0.24, side * 0.13, -0.11],
              g.meta,
            ),
          );
      const planted: V3 = [root[0] + 0.12, root[1] + side * 0.05, 0];
      const arm = key.arm;
      const target = lerp3(
        add3(root, [arm[0], side === -1 ? arm[1] : -arm[1], arm[2]]),
        planted,
        key.plant,
      );
      const t = lerp3(target, add3(root, [-0.12, side * 0.1, -0.1]), water);
      const bent = twoBone3(root, t, upper, lower, [-1, side * 0.8, 0]);
      // Pinned, the short arm goes out to the side from the shoulder and
      // the forearm and hand turn in toward the jaw.
      const opened = b.section
        ? pinned(root, side, PINNED.arm, [upper, lower, 0.32 * armLen * 0.35])
        : null;
      const joint = opened === null ? bent.joint : opened[1]!;
      const end = opened === null ? bent.end : opened[2]!;
      const fd = norm3([1, -side * 0.25, water > 0.5 ? -0.3 : 0]);
      const hand =
        opened === null
          ? add3(end, scale3(fd, 0.32 * armLen * 0.35))
          : opened[3]!;
      const r = (b.section ? 0.065 : 0.05) * armLen;
      // Pinned flat: the upper arm full at the shoulder, the forearm
      // fuller below the elbow and slim at the wrist.
      const profile: Profile = [
        [
          [0, r * 1.1],
          [1, r * 0.78],
        ],
        [
          [0, r * 0.8],
          [0.3, r * 0.86],
          [1, r * 0.55],
        ],
        [
          [0, r * 0.5],
          [1, r * 0.42],
        ],
      ];
      arms.push({
        key: side === -1 ? "foreleg" : "forelegFar",
        side,
        joints: [root, joint, end, hand],
        radii: [
          [r * 1.05, r * 0.8],
          [r * 0.8, r * 0.6],
          [r * 0.55, r * 0.45],
        ],
        ...(b.section ? { profile } : {}),
        toes: toesOf(end, hand, side, 0.32 * armLen * 0.65, false, "none"),
        digits: true,
      });
    }
  }
  // The eyes: small and on the sides on a tadpole, large and on top on a frog.
  const eyeR = lerp(0.032, 0.058 * q.eye, g.meta);
  const eyes = ([-1, 1] as const).map((side) => {
    const along = lerp(0.42, 0.22, g.meta);
    const round = side * lerp(72, 46, g.meta);
    const at = ellAt(head, along, round);
    const n = norm3(sub3(at, head.c));
    return [add3(at, scale3(n, eyeR * lerp(0, 0.45, g.meta))), n] as const;
  });
  // The tail, from the pelvis's back end, its swing traveling down it.
  let tail: Tail | null = null;
  const tl = 1.45 * q.tail * g.tail;
  if (tl > 0.01) {
    const root = inFrame(pel, lerp3([-0.24, 0, 0.01], [-0.38, 0, 0.0], g.meta));
    const spine: V3[] = [];
    const r: number[] = [];
    const top: number[] = [];
    const bottom: number[] = [];
    const n = 18;
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      // A wave runs down the tail, swelling from straight and dying back
      // to straight by the count's end.
      const ph = cycle(b.swim).phase;
      const wave =
        0.2 *
        libm.pow(u, 1.6) *
        libm.sin(Math.PI * ph) *
        libm.sin(2 * Math.PI * (ph - 0.7 * u));
      spine.push(add3(root, add3(scale3(pel.f, -tl * u), [0, wave * tl, 0])));
      r.push(
        0.075 * Math.min(1, tl / 0.6) * (1 - 0.85 * u) * (u < 0.98 ? 1 : 0.4),
      );
      const fin = g.fins * Math.min(1, tl / 1.2);
      const body = libm.sin(Math.PI * Math.min(1, (u + 0.12) / 1.12));
      top.push(fin * 0.2 * body * (1 - libm.pow(u, 3)));
      bottom.push(fin * 0.15 * body * (1 - libm.pow(u, 2.5)));
    }
    tail = { spine, r, top, bottom, up: pel.u };
  }
  const sac =
    b.vocalSac === "none"
      ? 0
      : g.adult *
        q.sac *
        (f.sac +
          (b.call === 0
            ? 0
            : (1 - f.sac) *
              libm.pow(libm.sin(Math.PI * cycle(b.call).phase), 2)));
  return {
    cam,
    g,
    fore,
    pel,
    head,
    snout,
    trunk,
    hip,
    eyes,
    eyeR,
    legs,
    arms,
    tail,
    sac,
  };
}

/**
 * A foot's toes, fanned from the end of its metatarsus or palm: a hind
 * foot's five, the fourth the longest, or a hand's four.
 */
function toesOf(
  from: V3,
  to: V3,
  side: -1 | 1,
  long: number,
  hind: boolean,
  _web: (typeof ANURAN_WEBS)[number],
  fan = 1,
  bases = 0.25 * long * 0.3,
  shift = 0,
): [V3, V3][] {
  const fd = norm3(sub3(to, from));
  let across = cross3([0, 0, 1], fd);
  if (len3(across) < 0.2) {
    across = [0, 1, 0];
  }
  across = norm3(across);
  // The inner toe toward the body's midline.
  const inward = scale3(across, -side);
  // A hind foot's toes from the first: the fourth the longest by far,
  // then the third, fifth, second and first, as Ecker and Haslam order
  // them; the lengths between are judged.
  const lengths = hind ? [0.32, 0.46, 0.68, 1, 0.66] : [0.55, 0.7, 1, 0.8];
  const spread = (hind ? 1.25 : 1.1) * fan;
  return lengths.map((k, i) => {
    const t = 0.5 - i / (lengths.length - 1) + shift;
    const dir = norm3(add3(fd, scale3(inward, spread * t)));
    const base = add3(to, scale3(inward, bases * t));
    return [base, add3(base, scale3(dir, long * k))];
  });
}

// ----- Surfaces -------------------------------------------------------------

/**
 * A frog laid on its back, in the body's plane, x forward and y across:
 * the lower jaw's angle, the snout's tip and the vent, and the half widths
 * of the head, the trunk and the hips, all from the build, so it is the
 * frog of the other views.
 */
function laidOut(head: Ell, snout: Ell, trunk: Ell, hip: Ell) {
  return {
    z: trunk.c[2],
    tip: snout.c[0] + snout.a,
    jaw: head.c[0] - 0.55 * head.a,
    vent: hip.c[0] - hip.a,
    hw: head.w,
    tw: 1.1 * trunk.w,
    pw: hip.w,
  };
}

/**
 * A limb pinned out flat, as a dissection lays a frog on its back: each
 * segment's way in the body's plane, forward and out to the side (the
 * side's sign), and the joints it reaches from its root.
 */
const PINNED = {
  // Thigh out and a little back, the knee bent so the shank runs back
  // and in, the tarsus and the foot on back in nearly one line.
  leg: [
    [-0.62, 0.78],
    [-0.86, -0.5],
    [-0.97, 0.24],
    [-0.98, 0.2],
  ],
  // The toes' bases spread across the foot's end, in its root radius
  // (0.085 of the leg), and the toes fanned about 70 degrees in all,
  // the fourth on in the foot's line.
  splay: 0.72,
  fan: 1.2,
  // Upper arm out to the side, forearm forward and in, hand in.
  arm: [
    [-0.2, 0.98],
    [0.88, -0.47],
    [0.55, -0.83],
  ],
} as const;

function pinned(
  root: V3,
  side: -1 | 1,
  ways: readonly (readonly [number, number])[],
  lengths: readonly number[],
): V3[] {
  const pts: V3[] = [root];
  for (const [i, [x, y]] of ways.entries()) {
    const d = norm3([x, side * y, 0]);
    pts.push(add3(pts[i]!, scale3(d, lengths[i]!)));
  }
  return pts;
}

/**
 * A grown frog's hind leg pinned out flat from its hip, on the side
 * given: its joints, hip, knee, ankle, the tarsus's end and the
 * metatarsus's, and each toe's root and tip, the first toe's first. The
 * segments are Leavey and others' (the femur, the tibiofibula, the
 * calcaneum, and the foot, its metatarsus with its longest toe).
 */
export function pinnedHindLeg(
  hip: V3,
  side: -1 | 1,
  legLen: number,
  foot = 1,
  web: (typeof ANURAN_WEBS)[number] = "none",
): { joints: V3[]; toes: [V3, V3][] } {
  const sole = FOOT * legLen * foot;
  const joints = pinned(hip, side, PINNED.leg, [
    FEMUR * legLen,
    SHIN * legLen,
    TARSUS * legLen,
    sole * 0.42,
  ]);
  // The foot points back, so the side its toes count in from is the
  // other one: the first toe is still the one nearest the midline.
  const toes = toesOf(
    joints[3]!,
    joints[4]!,
    side === 1 ? -1 : 1,
    sole * 0.58,
    true,
    web,
    PINNED.fan,
    PINNED.splay * 0.085 * legLen,
    0.25,
  );
  return { joints, toes };
}

/** The outward normal of an ellipsoid at a point of it. */
function ellNormal(e: Ell, along: number, round: number): V3 {
  const r = Math.sqrt(Math.max(0, 1 - along * along));
  const t = round * D;
  return norm3(
    add3(
      scale3(e.f, along / e.a),
      add3(
        scale3(e.u, (r * libm.cos(t)) / e.h),
        scale3(e.l, (r * libm.sin(t)) / e.w),
      ),
    ),
  );
}

/**
 * A region of an ellipsoid's surface, by points [along, round], as the
 * camera sees it: cut where the surface turns away, which for a convex
 * body is exactly what shows. Null when none of it shows.
 */
function onEll(
  cam: Camera,
  e: Ell,
  pts: readonly (readonly [number, number])[],
  grow = 1.002,
): Vec[] | null {
  const mix2 = (
    a: readonly [number, number],
    b: readonly [number, number],
    t: number,
  ): readonly [number, number] => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
  const dense = pts.flatMap((p, i) => {
    const q = pts[(i + 1) % pts.length]!;
    const n = Math.max(
      1,
      Math.ceil(
        Math.max(Math.abs(q[0] - p[0]) / 0.08, Math.abs(q[1] - p[1]) / 8),
      ),
    );
    return Array.from({ length: n }, (_, k) => mix2(p, q, k / n));
  });
  const kept = clipWhere(
    dense,
    (p) => ellFacing(cam, e, clamp(p[0], -0.999, 0.999), p[1]),
    mix2,
  );
  if (kept.length < 3) {
    return null;
  }
  return kept.map(([a, r]) =>
    project(cam, ellAt(e, clamp(a, -0.999, 0.999), r, grow)),
  );
}

/** A small round mark laid on an ellipsoid, flat on its surface; null if it faces away. */
function discOn(
  cam: Camera,
  e: Ell,
  along: number,
  round: number,
  r: number,
  stretch = 1,
  n = 10,
): Vec[] | null {
  const nrm = ellNormal(e, along, round);
  if (dot3(nrm, toViewer(cam)) < 0.06) {
    return null;
  }
  const c = ellAt(e, along, round, 1.003);
  let t1 = cross3(nrm, e.l);
  if (len3(t1) < 0.2) {
    t1 = cross3(nrm, e.f);
  }
  t1 = norm3(t1);
  const t2 = norm3(cross3(nrm, t1));
  return Array.from({ length: n }, (_, i) => {
    const a = (2 * Math.PI * i) / n;
    const wob = 1 + 0.12 * libm.sin(3 * a + along * 9 + round * 0.05);
    return project(
      cam,
      add3(
        c,
        add3(
          scale3(t2, r * stretch * wob * libm.cos(a)),
          scale3(t1, r * wob * libm.sin(a)),
        ),
      ),
    );
  });
}

/** The plastic number's sequence: points strewn evenly, never in rows. */
function strewn(i: number): readonly [number, number] {
  const a1 = 0.7548776662466927;
  const a2 = 0.5698402909980532;
  return [(0.5 + a1 * (i + 1)) % 1, (0.5 + a2 * (i + 1)) % 1];
}

// ----- Drawing --------------------------------------------------------------

type Tone = (c: string, k: number) => string;

interface Paint {
  readonly back: string;
  readonly belly: string;
  readonly legs: string;
  readonly feet: string;
}

/** The colors at a stage: a tadpole's, turning to the frog's as it remodels. */
function paintOf(b: AnuranBuild, g: Growth): Paint {
  const c = b.colors;
  const m = g.meta;
  const tadBelly = mix(c.tadpole, "#d9d2bc", 0.45);
  return {
    back: mix(c.tadpole, c.back, m),
    belly: mix(tadBelly, c.belly, m),
    legs: mix(c.tadpole, c.legs, m),
    feet: mix(c.tadpole, c.feet, m),
  };
}

function drawBody(
  b: AnuranBuild,
  sv: Solved,
  tone: Tone,
  paint: Paint,
): Element[] {
  const { cam, trunk, hip, g } = sv;
  const fill = tone(paint.back, 0);
  const out: Element[] = [
    group({ key: "body" }, [
      polygon(ellOutline(cam, hip), {
        key: "hip",
        ...painted(b.outline)(fill),
      }),
      polygon(ellOutline(cam, trunk), {
        key: "trunk",
        ...painted(b.outline)(fill),
      }),
    ]),
  ];
  // The pale belly, round the underside.
  const belly: Element[] = [];
  for (const [k, e] of [
    ["hip", hip],
    ["trunk", trunk],
  ] as const) {
    const o = onEll(cam, e, [
      [-0.98, 145],
      [0.98, 145],
      [0.98, 215],
      [-0.98, 215],
    ]);
    if (o !== null) {
      belly.push(
        polygon(o, { key: k, fill: tone(paint.belly, 0), stroke: null }),
      );
    }
  }
  if (belly.length > 0) {
    out.push(group({ key: "belly" }, belly));
  }
  // A colored band along each flank, as a tree frog's blue sides.
  const flankColor = b.colors.flank;
  if (flankColor !== undefined && g.meta > 0.5) {
    const flank: Element[] = [];
    for (const side of [-1, 1] as const) {
      for (const [k, e] of [
        ["trunk", trunk],
        ["hip", hip],
      ] as const) {
        const o = onEll(cam, e, [
          [k === "hip" ? -0.6 : -0.95, side * 76],
          [k === "hip" ? 0.95 : 0.7, side * 76],
          [k === "hip" ? 0.95 : 0.7, side * 124],
          [k === "hip" ? -0.6 : -0.95, side * 124],
        ]);
        if (o !== null) {
          flank.push(
            polygon(o, {
              key: `${k}${side === 1 ? "Far" : ""}`,
              fill: tone(mix(paint.back, flankColor, g.meta), 0),
              stroke: null,
            }),
          );
        }
      }
    }
    if (flank.length > 0) {
      out.push(group({ key: "flank" }, flank));
    }
  }
  return out;
}

/** The markings on the back and sides, as the species' are. */
function drawPattern(
  b: AnuranBuild,
  sv: Solved,
  tone: Tone,
  paint: Paint,
): Element[] {
  const { cam, trunk, hip, head, g } = sv;
  if (b.markings === "none" || g.meta < 0.05) {
    return [];
  }
  const ink = tone(mix(paint.back, b.colors.accent, g.meta), 0);
  const marks: Element[] = [];
  const parts = [
    ["trunk", trunk],
    ["hip", hip],
    ["head", head],
  ] as const;
  const k = b.q.marks;
  if (b.markings === "bars") {
    // Pale bars slanting down each flank.
    for (const side of [-1, 1] as const) {
      for (let i = 0; i < 6; i++) {
        const [key, e] = i < 4 ? parts[0] : parts[1];
        const a0 = i < 4 ? -0.75 + 0.42 * i : -0.3 + 0.6 * (i - 4);
        const w = 0.06 * k;
        const o = onEll(cam, e, [
          [a0 - w, side * 80],
          [a0 + w, side * 80],
          [a0 + w - 0.12, side * 120],
          [a0 - w - 0.12, side * 120],
        ]);
        if (o !== null) {
          marks.push(
            polygon(o, {
              key: `${key}${side === 1 ? "Far" : ""}${i}`,
              fill: ink,
              stroke: null,
            }),
          );
        }
      }
    }
    return [group({ key: "pattern" }, marks)];
  }
  const spec =
    b.markings === "spots"
      ? { n: 16, r: 0.034, stretch: 1.1 }
      : b.markings === "blotches"
        ? { n: 12, r: 0.055, stretch: 1.5 }
        : { n: 34, r: 0.012, stretch: 1 };
  let j = 0;
  for (const [key, e] of parts) {
    const n = Math.round(
      spec.n * (key === "head" ? 0.35 : key === "hip" ? 0.45 : 1),
    );
    for (let i = 0; i < n; i++, j++) {
      const [u, v] = strewn(j);
      const along = key === "head" ? -0.6 + 1.1 * u : -0.9 + 1.8 * u;
      const round = -105 + 210 * v;
      const r = spec.r * k * (0.75 + 0.5 * strewn(j + 97)[0]);
      const o = discOn(cam, e, along, round, r, spec.stretch);
      if (o !== null) {
        marks.push(polygon(o, { key: `${key}${i}`, fill: ink, stroke: null }));
      }
    }
  }
  return marks.length === 0 ? [] : [group({ key: "pattern" }, marks)];
}

/** A toad's warts, a lateral line's stitches, the glands and folds of the skin. */
function drawSkin(
  b: AnuranBuild,
  sv: Solved,
  tone: Tone,
  paint: Paint,
): Element[] {
  const { cam, trunk, hip, head, g } = sv;
  const out: Element[] = [];
  const a = g.adult;
  if (b.skin === "warty" && a > 0.05) {
    const wart = tone(
      toned(paint.back, isDark(paint.back) ? 0.1 : -0.09, 0.01),
      0,
    );
    const warts: Element[] = [];
    let j = 0;
    for (const [key, e, n] of [
      ["trunk", trunk, 34],
      ["hip", hip, 16],
      ["head", head, 8],
    ] as const) {
      for (let i = 0; i < n; i++, j++) {
        const [u, v] = strewn(j + 300);
        const along = key === "head" ? -0.7 + 0.9 * u : -0.92 + 1.84 * u;
        const o = discOn(
          cam,
          e,
          along,
          -118 + 236 * v,
          (0.013 + 0.011 * strewn(j + 41)[1]) * a,
        );
        if (o !== null) {
          warts.push(
            polygon(o, { key: `${key}${i}`, fill: wart, stroke: null }),
          );
        }
      }
    }
    if (warts.length > 0) {
      out.push(group({ key: "warts" }, warts));
    }
  }
  return out;
}

/** A toad's parotoid glands, bulging behind its eyes, over the head's back. */
function drawGlands(
  b: AnuranBuild,
  sv: Solved,
  tone: Tone,
  paint: Paint,
): Element[] {
  const { cam, trunk, fore, g } = sv;
  const out: Element[] = [];
  const a = g.adult;
  if (b.parotoids && a > 0.05) {
    // A bulging gland behind each eye, set obliquely, its pores dotted.
    const glands: Element[] = [];
    for (const side of [-1, 1] as const) {
      const at = ellAt(trunk, 0.62, side * 50, 1.0);
      const f = norm3(add3(fore.f, [0, side * 0.45, 0]));
      const l = norm3(cross3(fore.u, f));
      const e: Ell = {
        c: at,
        f,
        u: fore.u,
        l,
        a: 0.1 * a,
        h: 0.04 * a,
        w: 0.045 * a,
      };
      const shape = ellOutline(cam, e);
      if (ellFacing(cam, e, 0, side < 0 ? -30 : 30) < -0.2 && cam.sin < 0.95) {
        continue;
      }
      glands.push(
        group({ key: side === -1 ? "parotoid" : "parotoidFar" }, [
          polygon(shape, {
            key: "shape",
            fill: tone(toned(paint.back, isDark(paint.back) ? 0.07 : -0.05), 0),
            stroke: null,
          }),
          ...[-0.5, -0.1, 0.3, 0.6].flatMap((u, i) => {
            const d = discOn(cam, e, u, side * -10 * (i % 2), 0.008 * a);
            return d === null
              ? []
              : [
                  polygon(d, {
                    key: `pore${i}`,
                    fill: tone(toned(paint.back, -0.2), 0),
                    stroke: null,
                  }),
                ];
          }),
        ]),
      );
    }
    out.push(...glands);
  }
  return out;
}

function drawLines(
  b: AnuranBuild,
  sv: Solved,
  tone: Tone,
  paint: Paint,
): Element[] {
  const { cam, trunk, hip, head } = sv;
  const out: Element[] = [];
  if (b.lateralLine) {
    // Rows of short stitches along the back and sides: the lateral line
    // an aquatic frog keeps from its tadpole.
    const stitch = tone(mix(paint.back, "#efe8d6", 0.55), 0);
    const lines: Vec[][] = [];
    for (const [e, rows] of [
      [trunk, [-48, -86, 48, 86]],
      [hip, [-52, 52]],
      [head, [-60, 60]],
    ] as const) {
      for (const r of rows) {
        for (let u = -0.8; u <= 0.81; u += 0.16) {
          if (ellFacing(cam, e, u, r) < 0.12) {
            continue;
          }
          lines.push([
            project(cam, ellAt(e, u, r - 6)),
            project(cam, ellAt(e, u, r + 6)),
          ]);
        }
      }
    }
    if (lines.length > 0) {
      out.push(
        path(
          lines.flatMap((l) => P.polyline(l)),
          { key: "lateralLine", color: stitch, width: 0.008, cap: "round" },
        ),
      );
    }
  }
  return out;
}

function eyeOf(
  b: AnuranBuild,
  sv: Solved,
  side: -1 | 1,
  tone: Tone,
  paint: Paint,
): Element | null {
  const { cam, eyes, eyeR, g } = sv;
  const [c, n] = eyes[side === -1 ? 0 : 1]!;
  const f = dot3(n, toViewer(cam));
  if (f < -0.35) {
    return null;
  }
  const gulp = shotOf(b)?.gulp ?? 0;
  const at = project(
    cam,
    gulp === 0 ? c : add3(c, scale3(n, -0.75 * eyeR * gulp)),
  );
  const r = eyeR;
  const squash =
    cam.sin > 0.95 ? clamp(0.55 + 0.5 * Math.abs(n[1]), 0.6, 1) : 1;
  const pupil =
    g.meta < 0.5 || b.pupil === "round"
      ? [0.42, 0.42]
      : b.pupil === "horizontal"
        ? [0.62, 0.34]
        : [0.2, 0.62];
  const lid = tone(toned(paint.back, isDark(paint.back) ? 0.05 : -0.04), 0);
  const els: Element[] = [];
  if (g.meta > 0.3) {
    els.push(
      circle(r * 1.18, {
        key: "lid",
        fill: lid,
        stroke: null,
        scale: [1, squash] as Vec,
      }),
    );
  }
  const iris =
    g.meta < 0.5 ? mix("#2a2620", b.colors.iris, g.meta * 2) : b.colors.iris;
  const ringed = isDark(iris) && isDark(paint.back);
  if (ringed) {
    els.push(
      circle(r * 1.06, {
        key: "ring",
        fill: tone(mix(paint.back, "#e8e0d4", 0.5), 0),
        stroke: null,
        scale: [1, squash] as Vec,
      }),
    );
  }
  els.push(
    circle(r, {
      key: "iris",
      fill: tone(iris, 0),
      stroke: null,
      scale: [1, squash] as Vec,
    }),
    path(P.ellipse(0, 0, r * pupil[0]!, r * pupil[1]! * squash), {
      key: "pupil",
      fill: PUPIL,
      stroke: null,
    }),
    circle(r * 0.18, {
      key: "glint",
      at: [r * 0.3, r * 0.34],
      fill: "#ffffff",
      stroke: null,
    }),
  );
  return group({ key: side === -1 ? "eye" : "eyeFar", at }, els);
}

/** The throat under the head, as far as it shows; null where none does. */
function throatOutline(cam: Camera, head: Ell): Vec[] | null {
  return onEll(cam, head, [
    [-0.98, 145],
    [0.98, 145],
    [0.98, 215],
    [-0.98, 215],
  ]);
}

/** Whether the mouth's line is drawn: from the side, not from above. */
const mouthShows = (cam: Camera): boolean => cam.sin < 0.95;

/** What is on a frog's top, so turned away while it lies on its back. */
const ONTOP = ["eye", "back"];

/** What only the cut shows. */
const INSIDE = [
  "muscle",
  "heart",
  "atrium",
  "atrium2",
  "ventricle",
  "conusArteriosus",
  "liver",
  "gallBladder",
  "lungs",
  "lung",
  "lung2",
  "stomach",
  "smallIntestine",
  "mesentery",
  "largeIntestine",
  "spleen",
  "fatBody",
  "fatBody2",
  "kidney",
  "kidney2",
  "testis",
  "testis2",
  "bladder",
  "cloaca",
  "spine",
];

/** The parts the view may hide. */
const VIEWED = ["mouth", "throat"];

/**
 * Which of the parts the view may hide the drawing draws, by its own
 * tests (drawHead): the mouth's line, and the throat under the head.
 */
function drawnIn(b: AnuranBuild): Set<string> {
  const sv = solve(b);
  const out = new Set<string>();
  if (mouthShows(sv.cam)) {
    out.add("mouth");
  }
  if (throatOutline(sv.cam, sv.head) !== null) {
    out.add("throat");
  }
  return out;
}

function drawHead(
  b: AnuranBuild,
  sv: Solved,
  tone: Tone,
  paint: Paint,
): Element[] {
  const { cam, head, snout, g, eyeR } = sv;
  const fill = tone(paint.back, 0);
  const els: Element[] = [
    polygon(hull([...ellOutline(cam, head), ...ellOutline(cam, snout)]), {
      key: "shape",
      ...painted(b.outline)(fill),
    }),
  ];
  const under = throatOutline(cam, head);
  if (under !== null) {
    els.push(
      polygon(under, {
        key: "throat",
        fill: tone(paint.belly, 0),
        stroke: null,
      }),
    );
  }
  const side = cam.sin > 0.95 ? ([-1, 1] as const) : ([-1] as const);
  // The eardrum behind the eye, growing in through the froglet.
  const tym = eyeR * b.q.tympanum * smoothstep((g.s - 2.8) / 1.2);
  if (tym > 0.004) {
    for (const sd of side) {
      const o = discOn(cam, head, -0.5, sd * 80, tym, 1, 16);
      if (o !== null) {
        els.push(
          polygon(o, {
            key: sd === -1 ? "tympanum" : "tympanumFar",
            fill: tone(mix(paint.back, b.colors.tympanum, g.adult), 0),
            stroke: null,
          }),
        );
      }
    }
    if (b.fold && cam.sin < 0.95) {
      // A fold of skin from the eye round over the eardrum and down behind it.
      const pts: Vec[] = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        const along = lerp(-0.05, -0.85, t);
        const round = -(42 + 50 * t * t);
        pts.push(project(cam, ellAt(head, along, round, 1.004)));
      }
      pts.push(project(cam, ellAt(sv.trunk, 0.55, -105, 1.004)));
      els.push(
        path(P.smooth(pts), {
          key: "fold",
          color: tone(toned(paint.back, isDark(paint.back) ? 0.12 : -0.16), 0),
          width: 0.012 * g.adult + 0.001,
          cap: "round",
          fill: null,
        }),
      );
    }
  }
  // The mouth: a tadpole's small disc of horny jaws, widening to a frog's,
  // its corner back under the eardrum.
  if (mouthShows(cam)) {
    const frog = [
      ellAt(snout, 0.97, -92),
      ellAt(snout, 0.35, -112),
      ellAt(head, 0.1, -112),
      ellAt(head, -0.5, -104),
    ];
    const tad = [
      ellAt(snout, 0.86, -168),
      ellAt(snout, 0.8, -160),
      ellAt(snout, 0.74, -150),
      ellAt(snout, 0.7, -144),
    ];
    const line = frog.map((p, i) => project(cam, lerp3(tad[i]!, p, g.meta)));
    els.push(
      path(P.smooth(line), {
        key: "mouth",
        color: inkOn(fill),
        width: lerp(0.016, 0.01, g.meta),
        cap: "round",
        fill: null,
        opacity: 0.85,
      }),
    );
  }
  // Two nostrils near the snout's tip.
  const nostrils: Element[] = [];
  for (const sd of [-1, 1] as const) {
    if (ellFacing(cam, snout, 0.72, sd * 30) < 0.15) {
      continue;
    }
    nostrils.push(
      circle(0.008 + 0.003 * g.meta, {
        key: sd === -1 ? "near" : "far",
        at: project(cam, ellAt(snout, 0.72, sd * 30, 1.01)),
        fill: tone(toned(paint.back, -0.3), 0),
        stroke: null,
      }),
    );
  }
  if (nostrils.length > 0) {
    els.push(group({ key: "nostril" }, nostrils));
  }
  return [group({ key: "head" }, els)];
}

/**
 * A shot of the tongue, as a share of a count: the mouth opens on a fly,
 * the tongue flips out over the lower lip and sticks to it, and is back
 * in the mouth with it before the jaws shut. The eyes sink into the head
 * as it swallows, pressing the fly down the throat.
 */
interface Shot {
  readonly open: number;
  /** How far out the tongue is, 0 to 1. */
  readonly out: number;
  /** Whether the tongue has the fly. */
  readonly caught: boolean;
  /** The fly, until it is in the mouth. */
  readonly fly: number;
  readonly gulp: number;
}

function shotOf(b: AnuranBuild): Shot | null {
  const p = b.shoot === 0 ? 0 : cycle(b.shoot).phase;
  if (p === 0) {
    return null;
  }
  return {
    open: smoothstep(p / 0.3) * (1 - smoothstep((p - 0.66) / 0.12)),
    out: smoothstep((p - 0.28) / 0.12) * (1 - smoothstep((p - 0.46) / 0.18)),
    caught: p >= 0.4,
    fly: p < 0.64 ? smoothstep(p / 0.1) : 0,
    gulp: smoothstep((p - 0.74) / 0.08) * (1 - smoothstep((p - 0.9) / 0.1)),
  };
}

/** How far a frog's tongue reaches past its snout, over its body's length. */
const TONGUE_REACH = 0.42;

/** The mouth's line from the side, from the snout's tip to its corner. */
const lipsAt = (sv: Solved): V3[] => [
  ellAt(sv.snout, 0.97, -92),
  ellAt(sv.snout, 0.35, -112),
  ellAt(sv.head, 0.1, -112),
  ellAt(sv.head, -0.5, -104),
];

/**
 * The mouth open and the tongue at the fly. From the side the lower jaw
 * drops about the corner of the mouth; the tongue is fixed at the front
 * of it, so it leaves over the lip.
 */
function drawShot(
  b: AnuranBuild,
  sv: Solved,
  shot: Shot,
  tone: Tone,
  paint: Paint,
): { readonly jaw: Element[]; readonly tongue: Element[] } {
  const { cam, head, snout, fore } = sv;
  const above = !mouthShows(cam);
  const jaw: Element[] = [];
  const nose = project(cam, ellAt(snout, 1, 0));
  let root: Vec = [nose[0] - 0.03, nose[1]];
  if (!above) {
    const mouth = P.smooth(lipsAt(sv).map((p) => project(cam, p)));
    const lips = Array.from({ length: 13 }, (_, i) =>
      P.pointAt(mouth, i / 12)!,
    );
    const corner = lips[lips.length - 1]!;
    const drop = (q: Vec): Vec => {
      const d = turn([q[0] - corner[0], q[1] - corner[1]], -30 * shot.open);
      return [corner[0] + d[0], corner[1] + d[1]];
    };
    const line = (x: number): number => {
      const i = Math.max(
        1,
        lips.findIndex((q) => q[0] <= x),
      );
      const [a, z] = [lips[i - 1]!, lips[i] ?? corner];
      return lerp(a[1], z[1], clamp((x - a[0]) / Math.min(z[0] - a[0], -1e-6)));
    };
    // The chin: the head's outline under the mouth's line.
    const chin = hull([...ellOutline(cam, head), ...ellOutline(cam, snout)])
      .filter((q) => q[0] > corner[0] && q[1] < line(q[0]))
      .sort((p, q) => q[0] - p[0]);
    const low = lips.map(drop);
    jaw.push(
      polygon([...low, ...chin.reverse().map(drop)], {
        key: "jaw",
        ...painted(b.outline)(tone(paint.belly, 0)),
      }),
      polygon([...lips, ...low.slice().reverse()], {
        key: "gape",
        fill: GAPE,
        stroke: null,
      }),
    );
    root = low[0]!;
  }
  const ahead = project(cam, fore.f);
  const l = Math.hypot(ahead[0], ahead[1]) || 1;
  const far = TONGUE_REACH * SVL;
  const target: Vec = [
    nose[0] + (ahead[0] / l) * far,
    nose[1] + (above ? 0 : 0.05),
  ];
  const at: Vec = shot.caught
    ? [lerp(root[0], target[0], shot.out), lerp(root[1], target[1], shot.out)]
    : target;
  const tongue: Element[] = [];
  if (shot.out > 0.01) {
    const tip: Vec = [
      lerp(root[0], target[0], shot.out),
      lerp(root[1], target[1], shot.out),
    ];
    const mid: Vec = [
      (root[0] + tip[0]) / 2,
      (root[1] + tip[1]) / 2 + (above ? 0 : 0.05 * shot.out),
    ];
    tongue.push(
      group({ key: "tongue" }, [
        path(P.smooth([root, mid, tip]), {
          key: "blade",
          color: TONGUE,
          width: 0.04,
          cap: "round",
        }),
        circle(0.034, { key: "tip", at: tip, fill: TONGUE, stroke: null }),
      ]),
    );
  }
  if (shot.fly > 0) {
    const wing = (lean: number, key: string): Element =>
      ellipse(0.034, 0.014, {
        key,
        at: add2([-0.01, 0.026], turn([0.012, 0], lean)),
        rotate: lean,
        fill: "#b9c6cf",
        stroke: null,
        opacity: 0.85,
      });
    tongue.push(
      group(
        {
          key: "fly",
          at,
          ...(shot.fly < 1 ? { opacity: shot.fly } : {}),
        },
        [
          wing(150, "wingFar"),
          wing(120, "wingNear"),
          ellipse(0.034, 0.02, { key: "flyBody", fill: FLY, stroke: null }),
          circle(0.014, {
            key: "flyHead",
            at: [-0.036, 0],
            fill: toned(FLY, 0.1),
            stroke: null,
          }),
        ],
      ),
    );
  }
  return { jaw, tongue };
}

const add2 = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1]];

/** The vocal sac, a single bubble under the throat or one at each corner of the mouth. */
function drawSac(b: AnuranBuild, sv: Solved, tone: Tone): Element | null {
  const { cam, head, fore, sac } = sv;
  if (sac < 0.04 || b.vocalSac === "none") {
    return null;
  }
  const k = libm.pow(sac, 0.6);
  const color = tone(b.colors.sac, 0);
  if (b.vocalSac === "throat") {
    const at = add3(ellAt(head, 0.05, 180), scale3(fore.u, -0.07 * k));
    const e: Ell = {
      c: add3(at, scale3(fore.f, 0.01)),
      f: fore.f,
      u: fore.u,
      l: fore.l,
      a: 0.15 * k,
      h: 0.11 * k,
      w: 0.15 * k,
    };
    return group({ key: "vocalSac" }, [
      polygon(ellOutline(cam, e), {
        key: "shape",
        ...painted(b.outline)(color),
      }),
    ]);
  }
  const els: Element[] = [];
  for (const side of cam.sin > 0.95 ? [-1, 1] : [1, -1]) {
    const at = ellAt(head, -0.3, side * 108);
    const e: Ell = {
      c: add3(at, scale3(fore.l, side * 0.06 * k)),
      f: fore.f,
      u: fore.u,
      l: fore.l,
      a: 0.08 * k,
      h: 0.075 * k,
      w: 0.075 * k,
    };
    els.push(
      polygon(ellOutline(cam, e), {
        key: side === -1 ? "near" : "far",
        ...painted(b.outline)(tone(color, side === 1 ? -0.3 : 0)),
      }),
    );
  }
  return group({ key: "vocalSac" }, els);
}

/** A tadpole's external gills: three feathery tufts on each side behind the head. */
function drawGills(
  b: AnuranBuild,
  sv: Solved,
  side: -1 | 1,
  tone: Tone,
  paint: Paint,
): Element | null {
  const { cam, head, g } = sv;
  if (g.gills < 0.05) {
    return null;
  }
  const color = tone(mix(paint.back, "#d9837a", 0.55), side === 1 ? -0.3 : 0);
  const lines: Vec[][] = [];
  for (let i = 0; i < 3; i++) {
    const along = -0.42 - 0.14 * i;
    const root = ellAt(head, along, side * (96 + 6 * i), 0.98);
    const out = norm3(
      add3(ellNormal(head, along, side * 96), [-0.7, 0, 0.45 - 0.3 * i]),
    );
    const len = 0.22 * g.gills;
    const tip = add3(root, scale3(out, len));
    lines.push([project(cam, root), project(cam, tip)]);
    for (let j = 1; j <= 3; j++) {
      const at = add3(root, scale3(out, (len * j) / 4));
      const twig = add3(
        at,
        add3(scale3(out, len * 0.18), [
          0,
          0,
          (j % 2 === 0 ? 1 : -1) * len * 0.22,
        ]),
      );
      lines.push([project(cam, at), project(cam, twig)]);
    }
  }
  return path(
    lines.flatMap((l) => P.polyline(l)),
    {
      key: side === -1 ? "gills" : "gillsFar",
      color,
      width: 0.012,
      cap: "round",
    },
  );
}

/** A tadpole's tail: the muscle along it and the fin standing on it. */
function drawTail(
  b: AnuranBuild,
  sv: Solved,
  tone: Tone,
  paint: Paint,
): Element | null {
  const { cam, tail } = sv;
  if (tail === null) {
    return null;
  }
  const spine = tail.spine.map((p) => project(cam, p));
  const els: Element[] = [];
  if (cam.sin < 0.95 && Math.max(...tail.top) > 0.004) {
    const top = tail.spine.map((p, i) =>
      project(cam, add3(p, scale3(tail.up, tail.r[i]! * 0.7 + tail.top[i]!))),
    );
    const bottom = tail.spine.map((p, i) =>
      project(
        cam,
        add3(p, scale3(tail.up, -(tail.r[i]! * 0.7 + tail.bottom[i]!))),
      ),
    );
    els.push(
      polygon([...top, ...bottom.reverse()], {
        key: "tailFin",
        fill: tone(mix(paint.back, "#d8d2bf", 0.42), 0),
        stroke: null,
        opacity: 0.85,
      }),
    );
  }
  // The muscle: the spine widened by its thickness as the camera sees it.
  const left: Vec[] = [];
  const right: Vec[] = [];
  for (let i = 0; i < spine.length; i++) {
    const a = spine[Math.max(0, i - 1)]!;
    const z0 = spine[Math.min(spine.length - 1, i + 1)]!;
    const dx = z0[0] - a[0];
    const dy = z0[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    const r = tail.r[i]!;
    const w = Math.hypot(r * cam.cos, 0.6 * r * cam.sin);
    left.push([spine[i]![0] - (dy / l) * w, spine[i]![1] + (dx / l) * w]);
    right.push([spine[i]![0] + (dy / l) * w, spine[i]![1] - (dx / l) * w]);
  }
  els.push(
    polygon([...left, ...right.reverse()], {
      key: "muscle",
      ...painted(b.outline)(tone(paint.back, 0)),
    }),
  );
  return group({ key: "tail" }, els);
}

/** A leg: its segments, its toes, webbing, pads or claws. */
function drawLimb(
  b: AnuranBuild,
  sv: Solved,
  limb: Limb,
  hind: boolean,
  tone: Tone,
  paint: Paint,
): Element {
  const { cam } = sv;
  const k = limb.side === 1 && cam.sin < 0.9 ? -0.45 : 0;
  const skin = tone(paint.legs, k);
  const feet = tone(paint.feet, k);
  const pts = limb.joints.map((p) => project(cam, p));
  const els: Element[] = [];
  if (limb.profile !== undefined) {
    // Pinned flat and seen whole, a limb is one outline that swells and
    // narrows along it and bends round each joint; a hind foot is one of
    // its own from the ankle, in the foot's color.
    // The foot first, so the shank's end covers its root at the ankle.
    const at = limb.split ?? limb.profile.length;
    if (at < limb.profile.length) {
      els.push(
        path(
          P.polyline(limbOutline(pts.slice(at), limb.profile.slice(at)), true),
          {
            key: "foot",
            ...painted(b.outline)(feet),
          },
        ),
      );
    }
    els.push(
      path(
        P.polyline(
          limbOutline(pts.slice(0, at + 1), limb.profile.slice(0, at)),
          true,
        ),
        {
          key: "shape",
          ...painted(b.outline)(skin),
        },
      ),
    );
  }
  for (let i = 0; i < (limb.profile ? 0 : limb.radii.length); i++) {
    const [r0, r1] = limb.radii[i]!;
    els.push(
      capsule(
        pts[i]!,
        pts[i + 1]!,
        r0,
        r1,
        ["upper", "lower", "tarsus", "sole"][i]!,
        i >= 2 ? feet : skin,
        b.outline,
      ),
    );
  }
  // Bands across the thigh and shin, as a banded frog's legs are.
  if (
    hind &&
    !b.section &&
    sv.g.meta > 0.5 &&
    (b.markings === "spots" ||
      b.markings === "blotches" ||
      b.markings === "bars")
  ) {
    const bands: Vec[][] = [];
    for (let i = 0; i < 2; i++) {
      const [r0, r1] = limb.radii[i]!;
      for (const t of [0.35, 0.72]) {
        const a = pts[i]!;
        const z0 = pts[i + 1]!;
        const c: Vec = [lerp(a[0], z0[0], t), lerp(a[1], z0[1], t)];
        const dx = z0[0] - a[0];
        const dy = z0[1] - a[1];
        const l = Math.hypot(dx, dy) || 1;
        const w = lerp(r0, r1, t) * 0.92;
        bands.push([
          [c[0] - (dy / l) * w, c[1] + (dx / l) * w],
          [c[0] + (dy / l) * w, c[1] - (dx / l) * w],
        ]);
      }
    }
    els.push(
      path(
        bands.flatMap((l) => P.polyline(l)),
        {
          key: "pattern",
          color: tone(mix(paint.legs, b.colors.accent, sv.g.meta), k),
          width: 0.022 * b.q.marks,
          cap: "butt",
        },
      ),
    );
  }
  const tips = limb.toes.map(([, t]) => project(cam, t));
  const roots = limb.toes.map(([r]) => project(cam, r));
  const end = pts[pts.length - 1]!;
  if (!limb.digits) {
    // A limb bud's paddle, its toes not yet apart.
    els.push(
      polygon(
        hull([
          end,
          ...tips.map(
            (t) => [lerp(end[0], t[0], 0.6), lerp(end[1], t[1], 0.6)] as Vec,
          ),
        ]),
        { key: "paddle", ...painted(b.outline)(feet) },
      ),
    );
    return group({ key: limb.key }, els);
  }
  // A web shows only when the foot's face is turned to the viewer; a
  // foot flat on the ground, seen from the side, hides it under its toes.
  const faced = (): boolean => {
    const fan = cross3(
      sub3(limb.toes[3]![1], limb.toes[3]![0]),
      sub3(limb.toes[4]![1], limb.toes[0]![1]),
    );
    return Math.abs(dot3(norm3(fan), toViewer(cam))) > 0.55;
  };
  if (hind && b.webbing !== "none" && faced()) {
    // The web between the toes, reaching nearly to their tips, or halfway;
    // a bullfrog's fourth toe runs on past it.
    const reach =
      b.webbing === "full"
        ? [0.9, 0.9, 0.9, 0.62, 0.9]
        : [0.5, 0.5, 0.5, 0.4, 0.5];
    const notch = b.webbing === "full" ? 0.55 : 0.22;
    const edge: Vec[] = [];
    for (let i = 0; i < tips.length; i++) {
      const at = (t: number, j: number): Vec => [
        lerp(roots[j]![0], tips[j]![0], t),
        lerp(roots[j]![1], tips[j]![1], t),
      ];
      edge.push(at(reach[i]!, i));
      if (i < tips.length - 1) {
        const a = at(notch, i);
        const c = at(notch, i + 1);
        edge.push([(a[0] + c[0]) / 2, (a[1] + c[1]) / 2]);
      }
    }
    els.push(
      polygon([end, ...edge], {
        key: "web",
        fill: tone(toned(paint.feet, -0.04), k),
        stroke: null,
        opacity: 0.92,
      }),
    );
  }
  const toeR = (hind ? 0.012 : 0.011) * Math.max(0.5, b.q.legs);
  for (let i = 0; i < tips.length; i++) {
    els.push(
      capsule(
        roots[i]!,
        tips[i]!,
        toeR,
        toeR * 0.7,
        `toe${i}`,
        feet,
        b.outline,
      ),
    );
  }
  if (b.toes === "pads") {
    els.push(
      group(
        { key: "pads" },
        tips.map((t, i) =>
          circle(toeR * 1.9, {
            key: `p${i}`,
            at: t,
            fill: tone(toned(paint.feet, 0.06), k),
            stroke: null,
          }),
        ),
      ),
    );
  }
  if (hind && b.claws) {
    // Claws on the three inner toes, of dark horn: toned as the rest of
    // the leg is, which lifts so dark a color until it shows on the dark
    // ground, as the black of the first drawing did not.
    els.push(
      group(
        { key: "claws" },
        [0, 1, 2].map((i) => {
          const r = roots[i]!;
          const t = tips[i]!;
          const tip: Vec = [
            t[0] + (t[0] - r[0]) * 0.16,
            t[1] + (t[1] - r[1]) * 0.16,
          ];
          return capsule(
            t,
            tip,
            toeR * 0.9,
            toeR * 0.3,
            `c${i}`,
            tone(HORN, k),
          );
        }),
      ),
    );
  }
  return group({ key: limb.key }, els);
}

/** A limb's half width along it: each segment's widths at shares of it. */
type Profile = readonly (readonly (readonly [number, number])[])[];

/**
 * The outline of a limb through its joints, as wide as its profile: its
 * middle line rounded at each joint by an arc wider than the limb there,
 * so the inner side bends without folding, then offset each way and
 * closed by a round end at the hand or foot and at the root.
 */
function limbOutline(pts: readonly Vec[], profile: Profile): Vec[] {
  const n = pts.length - 1;
  const width = (i: number, t: number): number => {
    const ks = profile[Math.min(i, profile.length - 1)]!;
    let w = ks[0]![1];
    for (let k = 1; k < ks.length; k++) {
      const [t0, w0] = ks[k - 1]!;
      const [t1, w1] = ks[k]!;
      if (t >= t0) {
        w = t1 > t0 ? lerp(w0, w1, clamp((t - t0) / (t1 - t0), 0, 1)) : w1;
      }
    }
    return w;
  };
  const dirs: Vec[] = [];
  const lens: number[] = [];
  for (let i = 0; i < n; i++) {
    const d: Vec = [pts[i + 1]![0] - pts[i]![0], pts[i + 1]![1] - pts[i]![1]];
    const l = Math.hypot(d[0], d[1]) || 1e-6;
    lens.push(l);
    dirs.push([d[0] / l, d[1] / l]);
  }
  // How far each joint's arc reaches back along the segment before it and
  // on along the one after.
  const trim = [0];
  const arcs: (Vec[] | null)[] = [null];
  for (let j = 1; j < n; j++) {
    const a = dirs[j - 1]!;
    const c = dirs[j]!;
    const cosT = a[0] * c[0] + a[1] * c[1];
    const sinT = a[0] * c[1] - a[1] * c[0];
    if (Math.abs(sinT) < 1e-3 || cosT < -0.95) {
      trim.push(0);
      arcs.push(null);
      continue;
    }
    // tan of half the turn, and the arc's reach and radius.
    const half = Math.abs(sinT) / (1 + cosT);
    // Wider than the limb wherever the arc runs, or its inner side would
    // fold: the arc's reach and the width over it, settled together.
    const cap = Math.min(0.5 * lens[j - 1]!, 0.5 * lens[j]!);
    let d = 0;
    for (let k = 0; k < 3; k++) {
      let w = 0;
      for (const u of [0, 0.25, 0.5, 0.75, 1]) {
        w = Math.max(
          w,
          width(j - 1, 1 - (u * d) / lens[j - 1]!),
          width(j, (u * d) / lens[j]!),
        );
      }
      d = Math.min(1.5 * w * half, cap);
    }
    const rho = d / half;
    const p = pts[j]!;
    const t1: Vec = [p[0] - a[0] * d, p[1] - a[1] * d];
    const t2: Vec = [p[0] + c[0] * d, p[1] + c[1] * d];
    const s = sinT > 0 ? 1 : -1;
    const ctr: Vec = [t1[0] - s * a[1] * rho, t1[1] + s * a[0] * rho];
    const r1: Vec = [t1[0] - ctr[0], t1[1] - ctr[1]];
    const r2: Vec = [t2[0] - ctr[0], t2[1] - ctr[1]];
    const arc: Vec[] = [];
    for (let k = 1; k < 6; k++) {
      const u = k / 6;
      const v: Vec = [lerp(r1[0], r2[0], u), lerp(r1[1], r2[1], u)];
      const l = Math.hypot(v[0], v[1]) || 1;
      arc.push([ctr[0] + (v[0] / l) * rho, ctr[1] + (v[1] / l) * rho]);
    }
    trim.push(d);
    arcs.push(arc);
  }
  trim.push(0);
  // The middle line, each point with its half width.
  const mid: [Vec, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[i]!;
    const d = dirs[i]!;
    const l = lens[i]!;
    const from = trim[i]! / l;
    const to = 1 - trim[i + 1]! / l;
    for (let k = 0; k <= 4; k++) {
      const t = lerp(from, to, k / 4);
      mid.push([[a[0] + d[0] * l * t, a[1] + d[1] * l * t], width(i, t)]);
    }
    const arc = arcs[i + 1];
    if (arc) {
      const w0 = width(i, to);
      const w1 = width(i + 1, trim[i + 1]! / lens[i + 1]!);
      arc.forEach((q, k) => mid.push([q, lerp(w0, w1, (k + 1) / 6)]));
    }
  }
  const along = (k: number): Vec => {
    const p = mid[Math.max(0, k - 1)]![0];
    const q = mid[Math.min(mid.length - 1, k + 1)]![0];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    return [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
  };
  const left: Vec[] = [];
  const right: Vec[] = [];
  mid.forEach(([p, w], k) => {
    const t = along(k);
    left.push([p[0] - t[1] * w, p[1] + t[0] * w]);
    right.push([p[0] + t[1] * w, p[1] - t[0] * w]);
  });
  // A round end: a half turn about p from the side "from" through t.
  const end = (p: Vec, w: number, t: Vec, from: Vec): Vec[] =>
    [0.25, 0.5, 0.75].map((u) => {
      const v: Vec =
        u <= 0.5
          ? [lerp(from[0], t[0], u * 2), lerp(from[1], t[1], u * 2)]
          : [lerp(t[0], -from[0], u * 2 - 1), lerp(t[1], -from[1], u * 2 - 1)];
      const l = Math.hypot(v[0], v[1]) || 1;
      return [p[0] + (v[0] / l) * w, p[1] + (v[1] / l) * w];
    });
  const [last, wl] = mid[mid.length - 1]!;
  const tl = along(mid.length - 1);
  const [first, wf] = mid[0]!;
  const tf = along(0);
  // Corners cut a quarter in from each end of each side, three times
  // over: a curve that never runs outside the outline, as a spline
  // through points so unevenly spaced would.
  let ring: Vec[] = [
    ...left,
    ...end(last, wl, tl, [-tl[1], tl[0]]),
    ...right.toReversed(),
    ...end(first, wf, [-tf[0], -tf[1]], [tf[1], -tf[0]]),
  ];
  for (let k = 0; k < 3; k++) {
    ring = ring.flatMap((p, i) => {
      const q = ring[(i + 1) % ring.length]!;
      return [
        [lerp(p[0], q[0], 0.25), lerp(p[1], q[1], 0.25)],
        [lerp(p[0], q[0], 0.75), lerp(p[1], q[1], 0.75)],
      ] as Vec[];
    });
  }
  return ring;
}

/** Every point a limb covers, as wide as it is drawn: what hides it is tested against these. */
function limbReach(sv: Solved, limb: Limb): Vec[] {
  const pts = limb.joints.map((p) => project(sv.cam, p));
  return [
    ...pts.flatMap((p, i) =>
      ring(p, limb.radii[Math.min(i, limb.radii.length - 1)]![0] * 0.9),
    ),
    ...limb.toes.map(([, t]) => project(sv.cam, t)),
  ];
}

/** What a tail covers for certain: its muscle, and its fin from the side. */
function tailShapes(sv: Solved): Vec[][] {
  const { cam, tail } = sv;
  if (tail === null) {
    return [];
  }
  const top = tail.spine.map((p, i) =>
    project(cam, add3(p, scale3(tail.up, tail.r[i]! * 0.7 + tail.top[i]!))),
  );
  const bottom = tail.spine.map((p, i) =>
    project(
      cam,
      add3(p, scale3(tail.up, -(tail.r[i]! * 0.7 + tail.bottom[i]!))),
    ),
  );
  return cam.sin > 0.95 ? [] : [[...top, ...bottom.reverse()]];
}

/** What a near leg covers for certain: its segments, each as narrow as its narrower end. */
function limbShapes(sv: Solved, limb: Limb): Vec[][] {
  const pts = limb.joints.map((p) => project(sv.cam, p));
  return limb.radii.map(([r0, r1], i) =>
    hull([
      ...ring(pts[i]!, 0.9 * Math.min(r0, r1)),
      ...ring(pts[i + 1]!, 0.9 * Math.min(r0, r1)),
    ]),
  );
}

// ----- Spawn ----------------------------------------------------------------

interface Egg {
  readonly c: V3;
  readonly r: number;
}

/** The eggs of a spawn, where each lies: a clump, a film, strings, one by one, or a clutch on a leaf. */
function eggsOf(b: AnuranBuild): { eggs: Egg[]; cords: V3[][]; leaf: boolean } {
  const n = b.eggs;
  const eggs: Egg[] = [];
  const cords: V3[][] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  switch (b.spawn) {
    case "clump":
    case "clutch": {
      const R = b.spawn === "clump" ? 0.62 : 0.42;
      const r = R * libm.cbrt(0.55 / n);
      const base = b.spawn === "clutch" ? 0.06 : 0;
      for (let i = 0; i < n; i++) {
        const rad = R * libm.cbrt((i + 0.5) / n) * 0.9;
        const zc = 1 - (2 * (i + 0.5)) / n;
        const rr = Math.sqrt(1 - zc * zc);
        const th = golden * i;
        eggs.push({
          c: [
            rad * rr * libm.cos(th) * 1.15,
            rad * rr * libm.sin(th),
            base + R * 0.62 + rad * zc * 0.62,
          ],
          r,
        });
      }
      break;
    }
    case "film": {
      const r = 0.055;
      for (let i = 0; i < n; i++) {
        const [u, v] = strewn(i);
        const rad = 0.95 * Math.sqrt((i + 0.5) / n);
        const th = golden * i;
        eggs.push({
          c: [
            rad * libm.cos(th) * 1.25 + 0.02 * (u - 0.5),
            rad * libm.sin(th) * 0.9 + 0.02 * (v - 0.5),
            0.05,
          ],
          r,
        });
      }
      break;
    }
    case "strings": {
      // A long jelly cord with the eggs in a double row down it.
      const cord: V3[] = [];
      for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        cord.push([
          -1.05 + 2.1 * t,
          0.35 * libm.sin(2 * Math.PI * t * 1.2),
          0.18 + 0.08 * libm.cos(2 * Math.PI * t),
        ]);
      }
      cords.push(cord);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        const k = t * 24;
        const j = Math.min(23, Math.floor(k));
        const p = lerp3(cord[j]!, cord[j + 1]!, k - j);
        const d = norm3(sub3(cord[j + 1]!, cord[j]!));
        const across = norm3(cross3([0, 0, 1], d));
        eggs.push({
          c: add3(p, scale3(across, (i % 2 === 0 ? 1 : -1) * 0.035)),
          r: 0.04,
        });
      }
      break;
    }
    case "single": {
      for (let i = 0; i < n; i++) {
        const t = n === 1 ? 0.5 : i / (n - 1);
        eggs.push({
          c: [
            -0.6 + 1.2 * t,
            0.15 * libm.sin(5 * t),
            0.3 + 0.18 * libm.sin(3 * t + 1),
          ],
          r: 0.16,
        });
      }
      break;
    }
  }
  return { eggs, cords, leaf: b.spawn === "clutch" };
}

/** The stage from which an embryo lengthens; before it, it is a ball. */
const LENGTHENS = 0.35;

/**
 * The embryo in its egg as it grows: a ball dark above and pale below,
 * lengthening, then curled with a tail bud, its eye showing, as it
 * readies to hatch. It is drawn about the egg's middle, at `at`, so
 * every egg of a spawn, all one size, holds the same embryo.
 */
function drawEmbryo(
  cam: Camera,
  egg: Egg,
  e: number,
  color: string,
  tone: Tone,
  key: string,
): Element {
  const at = project(cam, egg.c);
  const r = egg.r * 0.55;
  const dark = tone(color, 0);
  if (e < LENGTHENS) {
    return group({ key, at }, [
      circle(r, {
        key: "yolk",
        fill: tone(mix(color, "#e6dcc0", 0.7), 0),
        stroke: null,
      }),
      path(P.ellipse(0, r * 0.22, r, r * 0.78), {
        key: "pole",
        fill: dark,
        stroke: null,
      }),
    ]);
  }
  // Lengthened, then curled round the yolk, the tail growing.
  const t = smoothstep((e - 0.35) / 0.65);
  const len = lerp(1.1, 3.6, t);
  const curl = lerp(0.3, 1.2, t) * Math.PI;
  const pts: Vec[] = [];
  for (let i = 0; i <= 10; i++) {
    const a = -curl / 2 + (curl * i) / 10;
    const rr = (r * len) / curl;
    pts.push([rr * libm.sin(a), -rr * libm.cos(a) + rr * 0.85]);
  }
  const els: Element[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const w0 = r * lerp(0.55, 0.12, i / 10) * lerp(1.1, 0.8, t);
    const w1 = r * lerp(0.55, 0.12, (i + 1) / 10) * lerp(1.1, 0.8, t);
    els.push(capsule(pts[i]!, pts[i + 1]!, w0, w1, `s${i}`, dark));
  }
  if (e > 0.75) {
    els.push(
      circle(r * 0.14, {
        key: "eye",
        at: [pts[1]![0], pts[1]![1] + r * 0.12],
        fill: "#0b0908",
        stroke: null,
      }),
    );
  }
  return group({ key, at }, els);
}

function drawSpawn(b: AnuranBuild, cam: Camera, tone: Tone): Element[] {
  const { eggs, cords, leaf } = eggsOf(b);
  const out: Element[] = [];
  if (leaf) {
    // The leaf the clutch is laid on.
    const pts: Vec[] = [];
    for (let i = 0; i < 24; i++) {
      const a = (2 * Math.PI * i) / 24;
      const x = libm.cos(a);
      const y =
        libm.sin(a) *
        0.45 *
        (1 - 0.3 * x) *
        (x > 0.7 ? ((1 - x) / 0.3) * 0.9 + 0.1 : 1);
      pts.push(project(cam, [x * 0.85, y * 0.85, 0.02 + 0.04 * (1 - x * x)]));
    }
    out.push(
      group({ key: "leaf" }, [
        polygon(pts, { key: "blade", fill: tone("#4f8a3a", 0), stroke: null }),
        path(
          P.polyline([
            project(cam, [-0.85, 0, 0.03]),
            project(cam, [0.85, 0, 0.03]),
          ]),
          {
            key: "midrib",
            color: tone("#8fb86a", 0),
            width: 0.01,
            cap: "round",
          },
        ),
      ]),
    );
  }
  const jelly = tone(mix("#cdd8d2", b.colors.egg, 0.08), 0);
  // A string's jelly is one cord, the eggs strung along it.
  if (cords.length > 0) {
    out.push(
      group(
        { key: "jelly" },
        cords.map((cord, i) => {
          const pts = cord.map((p) => project(cam, p));
          return group(
            { key: `cord${i}` },
            pts
              .slice(0, -1)
              .map((p, j) =>
                capsule(p, pts[j + 1]!, 0.085, 0.085, `c${j}`, jelly),
              ),
          );
        }),
      ),
    );
  }
  const e = b.stage;
  const order = eggs
    .map((egg, i) => [i, depthOf(cam, egg.c)] as const)
    .sort((a, c) => a[1] - c[1]);
  const drawn: Element[] = [];
  for (const [i] of order) {
    const egg = eggs[i]!;
    const at = project(cam, egg.c);
    drawn.push(
      group({ key: `e${i}` }, [
        ...(cords.length > 0
          ? []
          : [
              circle(egg.r, {
                key: "jelly",
                at,
                fill: jelly,
                stroke: null,
                opacity: 0.72,
              }),
            ]),
        drawEmbryo(cam, egg, e, b.colors.egg, tone, "embryo"),
      ]),
    );
  }
  out.push(group({ key: "spawn" }, drawn));
  return out;
}

// ----- The whole --------------------------------------------------------------

export function drawAnuran(b: AnuranBuild, rootKey = "anuran"): Element[] {
  const cam = cameraOf(b.view);
  const tone = tonerOf();
  return rooted(
    b,
    b.stage < 1 ? drawSpawn(b, cam, tone) : drawAnimal(b, solve(b), tone),
    rootKey,
  );
}

/** A copy of an element with some of its props changed, made by what made it. */
function restyled<T extends Element>(
  e: T,
  set: Readonly<Partial<Record<string, unknown>>>,
): T {
  return madeBy({ ...e, ...set }, makerOf(e) ?? e.kind);
}

/**
 * A spawn at its stage, from its drawing at stage 0, kept: the eggs, the
 * jelly round them and what holds them hold still while the embryos
 * grow, and every egg is one size, so a frame draws one embryo and each
 * egg holds it, placed at its own middle (#240).
 */
function spawnAt(kept: readonly Element[], b: AnuranBuild): Element[] {
  if (b.stage < LENGTHENS) {
    // A ball, as at stage 0.
    return kept as Element[];
  }
  const { eggs } = eggsOf(b);
  const grown = drawEmbryo(
    cameraOf(b.view),
    eggs[0]!,
    b.stage,
    b.colors.egg,
    tonerOf(),
    "embryo",
  );
  if (grown.kind !== "group") {
    return kept as Element[];
  }
  const { children } = grown;
  return kept.map((spawn) =>
    spawn.key !== "spawn" || spawn.kind !== "group"
      ? spawn
      : restyled(spawn, {
          children: spawn.children.map((egg) =>
            egg.kind !== "group"
              ? egg
              : restyled(egg, {
                  children: egg.children.map((e) =>
                    e.key === "embryo" ? restyled(e, { children }) : e,
                  ),
                }),
          ),
        }),
  );
}

/** A drawing put in the figure's root: outlined, turned and facing. */
function rooted(
  b: AnuranBuild,
  out: readonly Element[],
  rootKey = "anuran",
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
      b.outline === undefined ? out : [silhouette(out, b.outline), ...out],
    ),
  ];
}

/**
 * The frog on its back, opened: its limbs spread, its pale underside,
 * and the organs (anuran-cut.ts). A frog is the same either side of its
 * middle, so its outline from below is its outline from above.
 */
function drawOpened(
  b: AnuranBuild,
  sv: Solved,
  tone: Tone,
  paint: Paint,
): Element[] {
  const { cam, trunk, hip, head, snout } = sv;
  const under: Paint = {
    ...paint,
    legs: mix(paint.legs, paint.belly, 0.6),
    feet: mix(paint.feet, paint.belly, 0.4),
  };
  const fill = tone(paint.belly, 0);
  // In the body's plane, x forward and y across: the lower jaw's angle,
  // the snout's tip and the vent, and the half widths of the head, the
  // trunk and the hips, all from the build, so it is the frog of the
  // other views laid on its back.
  const { z, tip, jaw, vent, hw, tw, pw } = laidOut(head, snout, trunk, hip);
  const at = (x: number, y: number): Vec => project(cam, [x, y, z]);
  const long = tip - jaw;
  // From below, the head is the broad U of the lower jaw, as wide as the
  // trunk where it meets it.
  const u: [number, number][] = [
    [jaw - 0.03, 0.7],
    [jaw, 1],
    [jaw + 0.4 * long, 0.99],
    [jaw + 0.78 * long, 0.8],
    [tip - 0.03 * long, 0.34],
    [tip, 0],
  ];
  const round = (pts: readonly [number, number][], w: number): Vec[] => [
    ...pts.map(([x, y]) => at(x, -y * w)),
    ...pts
      .toReversed()
      .slice(1)
      .map(([x, y]) => at(x, y * w)),
  ];
  // The trunk broad and longer than the head, narrowing to the hips,
  // where the thighs join it at the back.
  const body: [number, number][] = [
    [jaw + 0.02, 0.9 * hw],
    [trunk.c[0] + 0.3 * trunk.a, tw],
    [trunk.c[0] - 0.4 * trunk.a, tw],
    [hip.c[0], pw],
    [vent + 0.25 * hip.a, 0.6 * pw],
    [vent, 0],
  ];
  // The skin is cut from the cloaca to the chin and the muscle under it
  // from the pelvis to the shoulders, so the cavity runs the trunk's
  // length, from behind the jaw to just before the vent.
  const front = jaw - 0.02;
  const back = vent + 0.05;
  const wide = tw;
  return [
    ...[...sv.legs, ...sv.arms].map((l) =>
      drawLimb(b, sv, l, l.key.startsWith("hind"), tone, under),
    ),
    group({ key: "body" }, [
      path(
        P.smooth(
          round(
            body.map(([x, y]) => [x, y / tw] as [number, number]),
            tw,
          ),
          true,
        ),
        { key: "trunk", ...painted(b.outline)(fill) },
      ),
    ]),
    group({ key: "head" }, [
      path(P.smooth(round(u, hw), true), {
        key: "shape",
        ...painted(b.outline)(fill),
      }),
      // The lower jaw's rim, all of the mouth that shows from below.
      path(
        P.smooth(
          u
            .slice(1)
            .map(([x, y]) => [x, 0.9 * y] as [number, number])
            .map(([x, y]) => at(x - 0.02 * long * (1 - y), -y * hw))
            .concat(
              u
                .slice(1, -1)
                .toReversed()
                .map(([x, y]) =>
                  at(x - 0.02 * long * (1 - 0.9 * y), 0.9 * y * hw),
                ),
            ),
        ),
        {
          key: "mouth",
          color: inkOn(fill),
          width: 0.008,
          cap: "round",
          fill: null,
          opacity: 0.6,
        },
      ),
    ]),
    group(
      { key: "cut" },
      frogCut({
        at: (a, c) => at(lerp(back, front, (a + 1) / 2), c * wide),
        size: front - back,
        skin: fill,
      }),
    ),
  ];
}

function drawAnimal(b: AnuranBuild, sv: Solved, tone: Tone): Element[] {
  const { cam, legs, arms } = sv;
  const paint = paintOf(b, sv.g);
  if (b.section) {
    return drawOpened(b, sv, tone, paint);
  }
  const above = cam.sin > 0.95;
  const out: Element[] = [];
  const body = hull(
    [sv.trunk, sv.hip, sv.head, sv.snout].flatMap((e) => ellOutline(cam, e)),
  );
  const nearLimbs = [...legs, ...arms].filter((l) => l.side === -1);
  const nearShapes = [
    ...nearLimbs.flatMap((l) => limbShapes(sv, l)),
    ...tailShapes(sv),
  ];
  const hidden = (pts: readonly Vec[]): boolean =>
    pts.every(
      (p) =>
        insidePolygon(body, p) || nearShapes.some((s) => insidePolygon(s, p)),
    );
  if (above) {
    for (const l of [...legs, ...arms]) {
      out.push(drawLimb(b, sv, l, l.key.startsWith("hind"), tone, paint));
    }
  } else {
    for (const l of [...arms, ...legs].filter((x) => x.side === 1)) {
      if (!hidden(limbReach(sv, l))) {
        out.push(drawLimb(b, sv, l, l.key.startsWith("hind"), tone, paint));
      }
    }
  }
  const tail = drawTail(b, sv, tone, paint);
  if (tail !== null) {
    out.push(tail);
  }
  if (above) {
    const far = drawGills(b, sv, 1, tone, paint);
    if (far !== null) {
      out.push(far);
    }
  } else {
    const farEye = eyeOf(b, sv, 1, tone, paint);
    if (farEye !== null && sv.g.meta > 0.3) {
      out.push(farEye);
    }
  }
  out.push(...drawBody(b, sv, tone, paint));
  out.push(...drawPattern(b, sv, tone, paint));
  out.push(...drawSkin(b, sv, tone, paint));
  out.push(...drawLines(b, sv, tone, paint));
  const shot = shotOf(b);
  const shown = shot === null ? undefined : drawShot(b, sv, shot, tone, paint);
  out.push(...drawHead(b, sv, tone, paint));
  if (shown !== undefined) {
    out.push(...shown.jaw);
  }
  out.push(...drawGlands(b, sv, tone, paint));
  if (above && sv.g.s >= 1.3 && sv.g.s < 2.6) {
    // The spiracle, the gill chamber's one opening, on the left side.
    const at = ellAt(sv.trunk, -0.05, 70, 1.01);
    const tip = add3(at, [-0.05, 0.04, 0]);
    out.push(
      capsule(
        project(cam, at),
        project(cam, tip),
        0.018,
        0.012,
        "spiracle",
        tone(toned(paint.back, -0.12), 0),
      ),
    );
  }
  const nearEye = eyeOf(b, sv, -1, tone, paint);
  if (above || sv.g.meta <= 0.3) {
    const farEye = above ? eyeOf(b, sv, 1, tone, paint) : null;
    if (farEye !== null) {
      out.push(farEye);
    }
  }
  if (nearEye !== null) {
    out.push(nearEye);
  }
  if (shown !== undefined) {
    out.push(...shown.tongue);
  }
  const sac = drawSac(b, sv, tone);
  if (sac !== null) {
    out.push(sac);
  }
  const gills = drawGills(b, sv, -1, tone, paint);
  if (gills !== null) {
    out.push(gills);
  }
  if (!above) {
    for (const l of [...legs, ...arms].filter((x) => x.side === -1)) {
      out.push(drawLimb(b, sv, l, l.key.startsWith("hind"), tone, paint));
    }
  }
  return out;
}

function turnedX(turn: NonNullable<AnuranBuild["turn"]>, x: number): number {
  return turn.squash * (x + turn.shift) + (1 - turn.squash) * turn.about;
}

// ----- Anchors and the layout box -------------------------------------------

export function anuranAnchors(b: AnuranBuild): Record<string, Vec> {
  // A spawn has none of a frog's parts yet (absentOf).
  if (b.stage < 1) {
    return {};
  }
  const cam = cameraOf(b.view);
  const sv = solve(b);
  const { head, snout, hip, eyes, legs, arms, tail } = sv;
  const pr = (p: V3): Vec => project(cam, p);
  const vent = pr(inFrame(sv.pel, [-0.4, 0, -0.02]));
  const mouth = lerp3(
    ellAt(snout, 0.86, -160),
    ellAt(head, 0.1, -112),
    sv.g.meta,
  );
  const hindFoot = legs.find((l) => l.side === -1);
  const hand = arms.find((l) => l.side === -1);
  const out: Record<string, Vec> = {
    nose: pr(ellAt(snout, 1, 0)),
    mouth: pr(mouth),
    eye: pr(eyes[0]![0]),
    head: pr(ellAt(head, 0.1, 0)),
    back: pr(ellAt(hip, 0.82, 0)),
    throat: pr(ellAt(head, 0.25, 180)),
    // A tadpole's legs not grown yet have no anchor (absentOf); a frog's
    // tail, absorbed, is named at the vent.
    ...(hand === undefined ? {} : { hand: pr(hand.toes[2]![1]) }),
    ...(hindFoot === undefined ? {} : { foot: pr(hindFoot.toes[3]![1]) }),
    tail: tail === null ? vent : pr(tail.spine[tail.spine.length - 1]!),
  };
  const shot = shotOf(b);
  if (shot !== null && shot.out > 0.01) {
    const nose = out["nose"]!;
    out["tongue"] = [nose[0] + shot.out * TONGUE_REACH * SVL * 0.6, nose[1]];
  }
  // A part the view hides has no anchor (absentOf says where it shows).
  if (b.section) {
    for (const away of ONTOP) {
      delete out[away];
    }
  }
  const drawn = drawnIn(b);
  for (const away of VIEWED.filter((p) => !drawn.has(p))) {
    delete out[away];
  }
  const flip = b.facing === "left" ? -1 : 1;
  const q = b.turn?.squash ?? 1;
  return Object.fromEntries(
    Object.entries(out).map(([key, v]) => {
      const fx = flip * v[0] * q;
      return [
        key,
        [b.turn === undefined ? fx : fx + turnedX(b.turn, 0), v[1]] as Vec,
      ];
    }),
  );
}

/** Every point a drawing of the build reaches. */
function reach(b: AnuranBuild): Vec[] {
  const cam = cameraOf(b.view);
  if (b.stage < 1) {
    const { eggs, cords, leaf } = eggsOf(b);
    const pts: Vec[] = eggs.flatMap((e) => ring(project(cam, e.c), e.r));
    for (const c of cords) {
      pts.push(...c.flatMap((p) => ring(project(cam, p), 0.09)));
    }
    if (leaf) {
      pts.push(
        project(cam, [-0.85, -0.4, 0]),
        project(cam, [0.85, 0.4, 0]),
        project(cam, [-0.85, 0.4, 0]),
      );
    }
    return pts;
  }
  const sv = solve(b);
  const pts: Vec[] = [sv.trunk, sv.hip, sv.head, sv.snout].flatMap((e) =>
    ellOutline(cam, e),
  );
  for (const l of [...sv.legs, ...sv.arms]) {
    pts.push(...limbReach(sv, l));
  }
  if (sv.tail !== null) {
    for (const [i, p] of sv.tail.spine.entries()) {
      const c = project(cam, p);
      const h = sv.tail.r[i]! + Math.max(sv.tail.top[i]!, sv.tail.bottom[i]!);
      pts.push([c[0], c[1] - h], [c[0], c[1] + h]);
    }
  }
  if (sv.sac > 0) {
    pts.push(
      project(
        cam,
        add3(ellAt(sv.head, 0.3, 180), scale3(sv.fore.u, -0.3 * sv.sac)),
      ),
    );
  }
  if (sv.g.gills > 0) {
    pts.push(
      project(cam, ellAt(sv.head, -0.6, -100, 1.6)),
      project(cam, ellAt(sv.head, -0.6, 100, 1.6)),
    );
  }
  return pts;
}

/** The stages the layout box holds, so a stage animated never moves it. */
const STAGE_SAMPLES = [0, 0.6, 1, 1.5, 2, 2.5, 2.8, 3, 3.5, 4];

/**
 * The layout box: every stage, every mood the build allows, mid-hop and
 * mid-kick, so it holds the animal whatever it does and never moves.
 */
export function anuranBounds(
  b: AnuranBuild,
): readonly [number, number, number, number] {
  const pts: Vec[] = [];
  for (const stage of STAGE_SAMPLES) {
    for (const [mood, feeling] of Object.entries(ANURAN_MOOD_TABLE)) {
      if (moodRefused(b, mood, stage) !== undefined) {
        continue;
      }
      const at = { ...b, stage, feeling, hop: 0, swim: 0, call: 0 };
      pts.push(...reach(at));
      if (stage < 1) {
        break;
      }
      if (stage >= 3 && !b.aquatic && feeling.water === 0) {
        for (const hop of [0.2, 0.38, 0.56, 0.72, 0.86]) {
          pts.push(...reach({ ...at, hop }));
        }
      }
      for (const swim of [0.25, 0.32, 0.5, 0.75]) {
        if (swimRefused(at) === undefined) {
          pts.push(...reach({ ...at, swim }));
        }
      }
      if (mood === "calling") {
        pts.push(...reach({ ...at, call: 0.5 }));
      }
    }
  }
  const pad = 0.03;
  const box: [number, number, number, number] = [
    Math.min(...pts.map((p) => p[0])) - pad,
    Math.min(...pts.map((p) => p[1])) - pad,
    Math.max(...pts.map((p) => p[0])) + pad,
    Math.max(...pts.map((p) => p[1])) + pad,
  ];
  return b.facing === "left" ? mirrored(box) : box;
}

// ----- What is refused ------------------------------------------------------

/** Why a mood is refused for this build at this stage, or undefined. */
function moodRefused(
  b: Pick<AnuranBuild, "aquatic">,
  mood: string,
  stage: number,
): string | undefined {
  if (stage < 3 && mood !== "calm" && mood !== "swimming") {
    return `a ${stage < 1 ? "spawn of eggs" : "tadpole"} has no mood "${mood}": it is calm or swimming until it is a froglet ("stage" 3 or more)`;
  }
  if (b.aquatic && mood === "defensive") {
    return `"defensive" is a frog on land puffed up and raised on its legs, and an aquatic frog ("aquatic": true) stays in the water: give another mood`;
  }
  return undefined;
}

function swimRefused(
  b: Pick<AnuranBuild, "aquatic" | "stage" | "feeling">,
): string | undefined {
  const g = growthOf(b.stage);
  if (b.stage < 1) {
    return `"swim" counts kicks or tail beats, and eggs do not swim: give "stage" 1 or more`;
  }
  if (!b.aquatic && b.feeling.water === 0 && g.water === 0) {
    return `"swim" counts kicks in the water, and this frog is on land: give "mood": "swimming"`;
  }
  return undefined;
}

// ----- Props ----------------------------------------------------------------

const proportions = z
  .object({
    width: z.number().positive().max(3).default(1),
    depth: z.number().positive().max(3).default(1),
    head: z.number().positive().max(3).default(1),
    eye: z.number().positive().max(3).default(1),
    tympanum: z.number().min(0).max(3).default(0.8),
    legs: z.number().positive().max(3).default(1),
    arms: z.number().positive().max(3).default(1),
    foot: z.number().positive().max(3).default(1),
    sac: z.number().positive().max(3).default(1),
    tail: z.number().positive().max(3).default(1),
    marks: z.number().positive().max(3).default(1),
  })
  .prefault({});

const props = z.object({
  /** A species by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  skin: z.enum(ANURAN_SKINS).default("smooth"),
  parotoids: z.boolean().default(false),
  fold: z.boolean().default(false),
  lateralLine: z.boolean().default(false),
  pupil: z.enum(ANURAN_PUPILS).default("horizontal"),
  vocalSac: z.enum(ANURAN_SACS).default("throat"),
  webbing: z.enum(ANURAN_WEBS).default("full"),
  toes: z.enum(ANURAN_TOES).default("plain"),
  claws: z.boolean().default(false),
  aquatic: z.boolean().default(false),
  markings: z.enum(ANURAN_MARKINGS).default("none"),
  spawn: z.enum(ANURAN_SPAWNS).default("clump"),
  eggs: z.number().int().min(1).max(60).optional(),
  proportions,
  color: z.string().default("#5f7a3a"),
  belly: z.string().optional(),
  flank: z.string().optional(),
  accent: z.string().optional(),
  legs: z.string().optional(),
  feet: z.string().optional(),
  iris: z.string().optional(),
  sac: z.string().optional(),
  tympanumColor: z.string().optional(),
  tadpole: z.string().optional(),
  egg: z.string().optional(),
  outline: z.string().optional(),
  stage: z
    .union([z.number().min(0).max(4), z.enum(ANURAN_STAGES)])
    .default("adult"),
  mood: z.string().default("calm"),
  rise: z.number().optional(),
  tilt: z.number().optional(),
  puff: z.number().optional(),
  inflate: z.number().optional(),
  hop: z.number().default(0),
  swim: z.number().default(0),
  call: z.number().default(0),
  /** Shots of the tongue at a fly. */
  shoot: z.number().default(0),
  /** Opened from below, on its back, as a dissection opens it. */
  section: z.boolean().default(false),
  view: z.enum(VIEWS).default("side"),
  facing: z.enum(["right", "left"]).default("right"),
});

type Props = z.infer<typeof props>;

const EGGS: Readonly<Record<(typeof ANURAN_SPAWNS)[number], number>> = {
  clump: 24,
  film: 40,
  strings: 26,
  single: 3,
  clutch: 12,
};

function feelingOf(
  p: Props,
  b: Pick<AnuranBuild, "aquatic">,
  stage: number,
): AnuranFeeling {
  const m = ANURAN_MOOD_TABLE[p.mood];
  if (m === undefined || !ANURAN_MOODS.includes(p.mood)) {
    throw new RenderError(
      `there is no mood "${p.mood}"${suggest(p.mood, ANURAN_MOODS)}; an Anuran's moods are ${ANURAN_MOODS.join(", ")}`,
      "mood",
    );
  }
  const why = moodRefused(b, p.mood, stage);
  if (why !== undefined) {
    throw new RenderError(why, "mood");
  }
  return {
    rise: clamp(p.rise ?? m.rise),
    tilt: clamp(p.tilt ?? m.tilt, -1, 1),
    puff: clamp(p.puff ?? m.puff),
    sac: clamp(p.inflate ?? m.sac),
    water: m.water,
  };
}

/** Why a frog can't be cut open as asked: it is grown, on its back and still. */
function refuseOpened(p: Props, stage: number): void {
  if (stage < 4) {
    throw new RenderError(
      `the cut shows a grown frog's insides: leave "section" out, or give "stage": "adult"`,
      "section",
    );
  }
  if (p.view === "above") {
    throw new RenderError(
      `a frog is opened from below, lying on its back, so the cut has one view: leave "view" out with "section"`,
      "view",
    );
  }
  const moved = (["hop", "swim", "call", "shoot"] as const).find(
    (m) => p[m] !== 0,
  );
  if (moved !== undefined || p.mood !== "calm") {
    const prop = moved ?? "mood";
    throw new RenderError(
      `a frog cut open lies still: leave "${prop}" out, or "section"`,
      prop,
    );
  }
}

function buildOf(p: Props, stageOver?: number): AnuranBuild {
  const stage = stageOver ?? stageNumber(p.stage);
  const color = named(p.color, {});
  const legs = p.legs === undefined ? color : named(p.legs, {});
  const belly =
    p.belly === undefined ? mix(color, "#efe6c8", 0.75) : named(p.belly, {});
  const feeling = feelingOf(p, p, stage);
  const b: AnuranBuild = {
    skin: p.skin,
    parotoids: p.parotoids,
    fold: p.fold,
    lateralLine: p.lateralLine,
    pupil: p.pupil,
    vocalSac: p.vocalSac,
    webbing: p.webbing,
    toes: p.toes,
    claws: p.claws,
    aquatic: p.aquatic,
    markings: p.markings,
    spawn: p.spawn,
    eggs: p.eggs ?? EGGS[p.spawn],
    q: p.proportions,
    colors: {
      back: color,
      belly,
      ...(p.flank === undefined ? {} : { flank: named(p.flank, {}) }),
      accent:
        p.accent === undefined
          ? toned(color, isDark(color) ? 0.16 : -0.22)
          : named(p.accent, {}),
      legs,
      feet: p.feet === undefined ? legs : named(p.feet, {}),
      iris: p.iris === undefined ? "#b8923a" : named(p.iris, {}),
      sac: p.sac === undefined ? mix(belly, color, 0.2) : named(p.sac, {}),
      tympanum:
        p.tympanumColor === undefined
          ? toned(color, isDark(color) ? 0.06 : -0.08)
          : named(p.tympanumColor, {}),
      tadpole: p.tadpole === undefined ? "#4d4a38" : named(p.tadpole, {}),
      egg: p.egg === undefined ? "#1d1a16" : named(p.egg, {}),
    },
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    stage,
    feeling,
    hop: p.hop,
    swim: p.swim,
    call: p.call,
    shoot: p.shoot,
    section: p.section,
    view: p.section ? "above" : p.view,
    facing: p.facing,
  };
  if (p.section) {
    refuseOpened(p, stage);
  }
  if (p.hop !== 0) {
    if (stage < 3) {
      throw new RenderError(
        `"hop" counts jumps, and a ${stage < 1 ? "spawn of eggs" : "tadpole"} has no legs to jump on: give "stage" 3 (froglet) or more`,
        "hop",
      );
    }
    if (p.aquatic || feeling.water > 0) {
      throw new RenderError(
        `"hop" counts jumps on land, and this frog is in the water: count "swim" instead`,
        "hop",
      );
    }
  }
  if (p.swim !== 0) {
    const why = swimRefused(b);
    if (why !== undefined) {
      throw new RenderError(why, "swim");
    }
  }
  if (p.shoot !== 0) {
    if (stage < 4) {
      throw new RenderError(
        `"shoot" counts shots of a grown frog's tongue at a fly, and this is ${stage < 1 ? "a spawn of eggs" : stage < 3 ? "a tadpole, which scrapes and filters its food" : "a froglet, still growing its tongue"}: give "stage": "adult"`,
        "shoot",
      );
    }
    if (p.aquatic || feeling.water > 0) {
      throw new RenderError(
        p.aquatic
          ? `"shoot" counts shots of a tongue, and an aquatic frog has none to shoot: it grabs food under water with its mouth and hands; name a frog that lives on land`
          : `"shoot" counts shots of the tongue in the air, and this frog is swimming: leave "mood" out`,
        "shoot",
      );
    }
    if (p.hop !== 0 || p.call !== 0) {
      throw new RenderError(
        `a frog shoots its tongue sitting still: count "shoot" in one step and "${p.hop !== 0 ? "hop" : "call"}" in another`,
        "shoot",
      );
    }
  }
  if (p.call !== 0 && p.mood !== "calling") {
    throw new RenderError(
      `"call" counts calls: give "mood": "calling" too`,
      "call",
    );
  }
  return b;
}

/** The pose props as a spawn kept apart from them is built: unposed. */
const POSE: Readonly<Record<string, number | undefined>> = {
  stage: undefined,
  rise: undefined,
  tilt: undefined,
  puff: undefined,
  inflate: undefined,
  hop: 0,
  swim: 0,
  call: 0,
  shoot: 0,
};

/** A frog's build from its props, as the component reads them. */
export function anuranBuild(given: Record<string, unknown>): AnuranBuild {
  return buildOf(props.parse(given));
}

function buildIn(p: Props, ctx: RenderContext | undefined): AnuranBuild {
  const was = ctx?.between;
  if (was === undefined) {
    return buildOf(p);
  }
  const from = was.from as Props;
  // A stage moved is metamorphosis: the stages between, in order.
  const s0 = stageNumber(from.stage);
  const s1 = stageNumber(p.stage);
  const stage = s0 === s1 ? undefined : lerp(s0, s1, was.t);
  const { facing, squash } = turning(from.facing, p.facing, was.t);
  if (squash === 1) {
    return buildOf(p, stage);
  }
  const b = buildOf({ ...p, facing }, stage);
  const middle = (box: readonly number[]): number => (box[0]! + box[2]!) / 2;
  const about = middle(anuranBounds(buildOf(p, stage)));
  return {
    ...b,
    turn: { squash, about, shift: about - middle(anuranBounds(b)) },
  };
}

/** The stage from which a tadpole's hind legs are drawn (solve's legs). */
const HIND_SHOWS = (() => {
  let lo = 1;
  let hi = 2;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (growthOf(mid).hind > 0.02) {
      hi = mid;
    } else {
      lo = mid;
    }
  }
  return hi;
})();

/**
 * The parts the frog does not draw now, each with when it shows: those
 * the view hides, and those drawn at other stages.
 */
function absentOf(b: AnuranBuild): Record<string, string> {
  return b.stage < 1 || b.section
    ? stageAbsent(b)
    : unseenIn(
        VIEWED,
        b.view,
        VIEWS,
        (view) => drawnIn({ ...b, view }),
        stageAbsent(b),
      );
}

/**
 * The parts the frog draws at other stages but not at this one, each
 * with when it shows: a spawn of eggs has none of a frog's parts yet,
 * and a tadpole grows its hind legs, then its forelegs.
 */
function stageAbsent(b: AnuranBuild): Record<string, string> {
  const at = Math.round(b.stage * 100) / 100;
  const legs = `"stage" ${Math.ceil(HIND_SHOWS * 100) / 100}`;
  if (b.stage < 1) {
    const hatches = `the tadpole hatches at "stage" 1 ("tadpole"), and stage is ${at} here`;
    const parts: Record<string, string> = {
      nose: "snout",
      mouth: "mouth",
      eye: "eyes",
      head: "head",
      back: "back",
      throat: "throat",
      tail: "tail",
    };
    return {
      tongue: `a spawn of eggs has no tongue yet: ${hatches}`,
      ...Object.fromEntries(
        Object.entries(parts).map(([k, what]) => [
          k,
          `a spawn of eggs has no ${what} yet: ${hatches}`,
        ]),
      ),
      hand: `a spawn of eggs has no forelegs yet: they break out at "stage" 2.5, and stage is ${at} here`,
      foot: `a spawn of eggs has no hind legs yet: they are drawn from ${legs}, and stage is ${at} here`,
    };
  }
  const g = growthOf(b.stage);
  const out: Record<string, string> = {};
  if (b.section) {
    for (const k of ONTOP) {
      out[k] =
        `a frog cut open lies on its back, so its ${k} is turned away: leave "section" out to see it`;
    }
  } else {
    for (const k of INSIDE) {
      out[k] =
        `it is inside the frog, so it is drawn only in the cut: give "section": true${b.stage < 4 ? ` and "stage": "adult"` : ""}`;
    }
  }
  if (shotOf(b)?.out === undefined || shotOf(b)!.out <= 0.01) {
    out["tongue"] = b.aquatic
      ? `an aquatic frog has no tongue to shoot`
      : `a frog's tongue is out near the middle of each count of "shoot" and in on whole counts, and shoot is ${Math.round(b.shoot * 100) / 100} here`;
  }
  if (!g.fore) {
    out["hand"] =
      `a tadpole's forelegs grow under its skin and break out at "stage" 2.5, and stage is ${at} here`;
  }
  if (g.hind <= 0.02) {
    out["foot"] =
      `a tadpole's hind legs are drawn from ${legs}, as they bud, and stage is ${at} here`;
  }
  return out;
}

export const Anuran = component({
  describe:
    "A frog or toad, egg to adult. Built from its parts, a short stiff body hinged at the hips: asset names a species, as scene_library {\"assets\": \"…\"} finds them; props beside it change its build. view: side (the default) or above. stage: egg, tadpole (external gills at first), hindlegs, froglet (four legs, the tail shrinking) or adult, or a number 0 to 4: animate it, or set a stage name over a few seconds, and the stages between are metamorphosis, the tail absorbed as the legs grow; each stage is drawn at one size, not to scale. spawn: clump, film (a floating sheet), strings, single or clutch (on a leaf), eggs counts them. skin: smooth or warty; parotoids (a toad's glands), fold (round the eardrum), lateralLine (an aquatic frog's stitches): true. pupil: horizontal, vertical or round. vocalSac: none, throat or pair. webbing: none, half or full; toes: plain or pads (a tree frog's); claws: true (on three hind toes). aquatic: true lives in the water, floating at rest. markings: spots, blotches, bars (down the flanks) or flecks, in accent. proportions scales width, depth, head, eye, tympanum (its diameter over the eye's), legs, arms, foot, sac, tail (a tadpole's) and marks from 1. color, belly, flank, accent, legs, feet, iris, sac, tympanumColor, tadpole, egg (the embryo). mood: calm, alert (sitting up), calling (the sac filled), defensive (puffed up, hindquarters raised, head down) or swimming; or drive rise, tilt (-1 to 1), puff and inflate (0 to 1), each winning over the mood. hop counts jumps, in place, the hind legs unfolding and folding again; swim counts kicks of both hind legs, or a tadpole's tail beats; call counts calls, the sac swelling; shoot counts shots of its tongue, fixed at the front of the jaw, at a fly: out, stuck to it and back, the eyes sinking as it swallows (a frog on land): animate a param from 0 to 3 for three. section: true lays a grown frog on its back and opens it from below, as a dissection does: the skin and muscle turned back, the heart over the three lobes of the liver, the lungs, stomach, intestines, spleen, fat bodies, kidneys, testes, bladder and cloaca; it lies still, and takes no view. Anchors: nose, mouth, eye, head, back, throat, hand, foot, tail (the vent, once absorbed), tongue (while it is out); a spawn has none, and a tadpole's hand and foot come with its legs. Keyed parts: head, eye, nostril, mouth, jaw, tongue, fly, tympanum, vocalSac, parotoid, fold, body, belly, flank, pattern, warts, lateralLine, foreleg, hindleg (each with Far), web, pads, claws, tail, tailFin, gills, spiracle, spawn, jelly, embryo, leaf; and in the cut, where each pair's right one has the plain name and its left a 2 (lung2): muscle, heart, atrium, ventricle, conusArteriosus, liver, gallBladder, lungs (lung, lung2), stomach, smallIntestine, mesentery, largeIntestine, spleen, fatBody, kidney, testis, spine, bladder, cloaca.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["facing", "stage"],
  render: (p: Props, ctx) => {
    const b = buildIn(p, ctx);
    if (b.stage >= 1) {
      return drawAnuran(b);
    }
    // A spawn is drawn at stage 0, kept apart from its stage and every
    // pose, and only its embryos grow (#240). A part is weighed by the
    // node's props of the names it reads, so it reads none of the pose's.
    const kept = keptPart("spawn", p, ctx, (q) => {
      const k = buildOf(
        new Proxy(q, {
          get: (t, name) =>
            typeof name === "string" && Object.hasOwn(POSE, name)
              ? POSE[name]
              : t[name as keyof typeof t],
        }),
        0,
      );
      return drawSpawn(k, cameraOf(k.view), tonerOf());
    });
    return rooted(b, spawnAt(kept, b));
  },
  anchors: (p: Props, ctx) => anuranAnchors(buildIn(p, ctx)),
  absent: (p: Props, ctx) => absentOf(buildIn(p, ctx)),
  bounds: (p: Props) => anuranBounds(buildOf(p)),
});
