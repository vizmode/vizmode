/**
 * Person: a simple, friendly figure with named joints and a face that
 * shows a mood, for explainers about people and how they feel.
 *
 * The figure is a rig. Each limb is two segments that turn about their
 * joints, and the upper body turns about the hips, so a pose is a set
 * of joint angles. Presets give the common ones, `amount` lets a param
 * carry the figure from standing into one, and `joints` adds degrees on
 * top, so any joint can be driven by a param directly. Each segment is
 * drawn upright in its own frame and turned into place, rather than
 * drawn where it lands, so that when a change of preset morphs the
 * drawing an arm swings round its shoulder instead of shrinking across.
 *
 * Feet stay on the ground: the hips settle to whatever height the legs
 * reach down to, so a sitting figure sinks rather than floating, and
 * the layout box is the standing figure's, fixed, so a waving arm never
 * moves the neighbors.
 *
 * The figure keeps its true colors in a light theme (`trueColor`):
 * restated, a light skin tone turned tan and dark eyes turned white.
 */

import { component, z } from "./component.ts";
import type { Element, Opts } from "./draw.ts";
import {
  circle,
  curve,
  edgeOf,
  named,
  ellipse,
  group,
  line,
  path,
  rect,
  text,
  turn,
} from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import * as P from "./path.ts";
import { suggest } from "./suggest.ts";

// ----- Colors -------------------------------------------------------------

/** Skin tones by name; any color is taken as well. */
export const SKIN: Readonly<Record<string, string>> = {
  light: "#f6d6bd",
  medium: "#e3b38c",
  tan: "#c68f5f",
  brown: "#99623e",
  dark: "#6a4128",
};

/** Hair colors by name; any color is taken as well. */
export const HAIR: Readonly<Record<string, string>> = {
  black: "#2b2421",
  brown: "#6b4426",
  blonde: "#e2bd72",
  red: "#b4522a",
  gray: "#b8b3aa",
  white: "#ece7de",
};

const SHOES = "#2f2926";
const EYES = "#231a16";
const MOUTH = "#7a2f2f";
const BLUSH = "#ef8a86";
const TEAR = "#8fd0f5";
const SCLERA = "#fbfaf7";

/** The outline's width around every part. */
const EDGE = 0.035;

// ----- Proportions --------------------------------------------------------

interface Build {
  /** Head radius. */
  readonly r: number;
  readonly neck: number;
  /** From the hips up to the line of the shoulders. */
  readonly shoulders: number;
  /** Half the distance between the shoulders. */
  readonly shoulderX: number;
  readonly torsoW: number;
  /** How far the shirt runs below the hips. */
  readonly torsoLow: number;
  readonly hipX: number;
  /** Upper arm and forearm. */
  readonly upper: number;
  readonly fore: number;
  readonly armW: number;
  readonly hand: number;
  readonly thigh: number;
  readonly shin: number;
  readonly legW: number;
  readonly footX: number;
  readonly footY: number;
  /** Half the layout box's width. */
  readonly half: number;
}

const ADULT: Build = {
  r: 0.34,
  neck: 0.07,
  shoulders: 1.0,
  shoulderX: 0.31,
  torsoW: 0.8,
  torsoLow: 0.12,
  hipX: 0.17,
  upper: 0.56,
  fore: 0.5,
  armW: 0.2,
  hand: 0.105,
  thigh: 0.66,
  shin: 0.64,
  legW: 0.26,
  footX: 0.16,
  footY: 0.085,
  half: 0.75,
};

/** A child: shorter limbs and body under a head nearly as large. */
const CHILD: Build = {
  r: 0.3,
  neck: 0.05,
  shoulders: 0.64,
  shoulderX: 0.22,
  torsoW: 0.58,
  torsoLow: 0.08,
  hipX: 0.12,
  upper: 0.36,
  fore: 0.32,
  armW: 0.15,
  hand: 0.085,
  thigh: 0.4,
  shin: 0.38,
  legW: 0.19,
  footX: 0.12,
  footY: 0.07,
  half: 0.55,
};

/** Room above the head kept for hair. */
const HAIR_TOP = 0.06;

/** The height of a figure standing, from the ground to the top of its hair. */
function standingHeight(b: Build): number {
  return b.thigh + b.shin + b.footY + b.shoulders + b.neck + 2 * b.r + HAIR_TOP;
}

// ----- Poses --------------------------------------------------------------

export const JOINTS = [
  "armL",
  "elbowL",
  "armR",
  "elbowR",
  "legL",
  "kneeL",
  "legR",
  "kneeR",
  "head",
  "lean",
] as const;

type Joint = (typeof JOINTS)[number];
type Joints = Record<Joint, number>;

/**
 * A pose: joint angles, and how long each upper segment looks. A limb
 * pointing at the viewer looks shorter, which is the only way a figure
 * drawn flat can bring a hand to its chin or sit facing out.
 */
interface Pose {
  readonly joints: Partial<Joints>;
  readonly upperL?: number;
  readonly upperR?: number;
  readonly thigh?: number;
}

/**
 * Poses facing the viewer. Arms and legs are measured from hanging
 * straight down, positive swinging out to their own side of the
 * picture; elbows and knees bend further the same way.
 */
const FRONT: Readonly<Record<string, Pose>> = {
  stand: { joints: { armL: 9, armR: 9, legL: 3, legR: 3 } },
  wave: { joints: { armL: 9, armR: 105, elbowR: 60, legL: 3, legR: 3 } },
  point: { joints: { armL: 9, armR: 84, elbowR: 2, legL: 3, legR: 3 } },
  cheer: {
    joints: { armL: 148, elbowL: 14, armR: 148, elbowR: 14, legL: 6, legR: 6 },
  },
  shrug: {
    joints: { armL: 26, elbowL: 98, armR: 26, elbowR: 98, legL: 3, legR: 3 },
    upperL: 0.8,
    upperR: 0.8,
  },
  hug: {
    joints: {
      armL: 30,
      elbowL: -118,
      armR: 30,
      elbowR: -118,
      legL: 3,
      legR: 3,
    },
  },
  crossed: {
    joints: {
      armL: 18,
      elbowL: -122,
      armR: 18,
      elbowR: -126,
      legL: 4,
      legR: 4,
    },
  },
  hips: {
    joints: { armL: 50, elbowL: -88, armR: 50, elbowR: -88, legL: 6, legR: 6 },
  },
  walk: {
    joints: { armL: 12, elbowL: -8, armR: 4, elbowR: 6, legL: 4, kneeL: 12 },
  },
  sit: {
    joints: {
      armL: 14,
      elbowL: -30,
      armR: 14,
      elbowR: -30,
      legL: 30,
      kneeL: -30,
      legR: 30,
      kneeR: -30,
    },
    upperL: 0.85,
    upperR: 0.85,
    thigh: 0.45,
  },
  think: {
    joints: {
      armL: 20,
      elbowL: -112,
      armR: -20,
      elbowR: -128,
      legL: 3,
      legR: 3,
    },
    upperR: 0.45,
  },
};

/**
 * Poses facing right, in the same terms: forward is out to the right
 * for the arm and leg on the right of the picture, and in for those on
 * the left. Facing left mirrors them.
 */
const SIDE: Readonly<Record<string, Pose>> = {
  stand: { joints: { armL: 5, armR: 5, legL: 2, legR: 2 } },
  wave: { joints: { armL: 5, armR: 105, elbowR: 60, legL: 2, legR: 2 } },
  point: { joints: { armL: 5, armR: 82, elbowR: 2, legL: 2, legR: 2 } },
  cheer: FRONT.cheer!,
  shrug: FRONT.shrug!,
  hug: {
    joints: { armL: -55, elbowL: -78, armR: 52, elbowR: 80, legL: 2, legR: 2 },
  },
  crossed: FRONT.crossed!,
  hips: FRONT.hips!,
  walk: {
    joints: {
      armL: -18,
      elbowL: -12,
      armR: -16,
      elbowR: 8,
      legL: 16,
      kneeL: 18,
      legR: 20,
    },
  },
  sit: {
    joints: {
      armL: -24,
      elbowL: -46,
      armR: 24,
      elbowR: 46,
      legL: -88,
      kneeL: 88,
      legR: 88,
      kneeR: -88,
    },
  },
  think: {
    joints: {
      armL: -4,
      elbowL: -100,
      armR: -14,
      elbowR: -136,
      legL: 2,
      legR: 2,
    },
    upperR: 0.5,
  },
};

export const POSES = Object.keys(FRONT);

/** A pose for a facing, mirrored for the left. */
function poseFor(name: string, facing: Facing): Pose {
  if (facing === "front") {
    return FRONT[name]!;
  }
  const right = SIDE[name]!;
  if (facing === "right") {
    return right;
  }
  const j = right.joints;
  const mirrored: Partial<Joints> = {};
  for (const [k, v] of Object.entries(j) as [Joint, number][]) {
    const swapped = k.endsWith("L")
      ? (`${k.slice(0, -1)}R` as Joint)
      : k.endsWith("R")
        ? (`${k.slice(0, -1)}L` as Joint)
        : k;
    mirrored[swapped] = k === "head" || k === "lean" ? -v : v;
  }
  return {
    joints: mirrored,
    ...(right.upperR === undefined ? {} : { upperL: right.upperR }),
    ...(right.upperL === undefined ? {} : { upperR: right.upperL }),
    ...(right.thigh === undefined ? {} : { thigh: right.thigh }),
  };
}

// ----- Moods --------------------------------------------------------------

export const FACE_KEYS = ["smile", "mouth", "brows", "raise", "eyes"] as const;
type FaceKey = (typeof FACE_KEYS)[number];
type Face = Record<FaceKey, number> & { readonly tears: number };

/**
 * Each mood as a face: smile (-1 a frown to 1 a grin), mouth (how open,
 * 0 to 1), brows (-1 knit in anger to 1 raised in the middle, as in
 * worry), raise (how high the brows sit, 0 to 1), eyes (how open, 1 as
 * usual, under 0.3 closed, over 1.15 wide enough to show their whites).
 */
const MOODS: Readonly<Record<string, Face>> = {
  neutral: { smile: 0.12, mouth: 0, brows: 0, raise: 0, eyes: 1, tears: 0 },
  happy: { smile: 0.8, mouth: 0, brows: 0, raise: 0.15, eyes: 1, tears: 0 },
  joyful: { smile: 1, mouth: 0.7, brows: 0, raise: 0.35, eyes: 0.2, tears: 0 },
  calm: { smile: 0.4, mouth: 0, brows: 0, raise: 0, eyes: 0.55, tears: 0 },
  sad: { smile: -0.6, mouth: 0, brows: 0.8, raise: 0.1, eyes: 0.8, tears: 0 },
  crying: {
    smile: -0.8,
    mouth: 0.3,
    brows: 1,
    raise: 0.1,
    eyes: 0.2,
    tears: 1,
  },
  worried: {
    smile: -0.3,
    mouth: 0,
    brows: 0.75,
    raise: 0.35,
    eyes: 1,
    tears: 0,
  },
  afraid: {
    smile: -0.45,
    mouth: 0.45,
    brows: 0.85,
    raise: 0.8,
    eyes: 1.4,
    tears: 0,
  },
  surprised: { smile: 0, mouth: 0.8, brows: 0, raise: 1, eyes: 1.35, tears: 0 },
  angry: { smile: -0.55, mouth: 0, brows: -1, raise: 0, eyes: 0.85, tears: 0 },
  tired: {
    smile: -0.05,
    mouth: 0,
    brows: 0.25,
    raise: 0,
    eyes: 0.35,
    tears: 0,
  },
};

export const MOOD_NAMES = Object.keys(MOODS);

// ----- Props --------------------------------------------------------------

type Facing = "front" | "left" | "right";

const props = z.object({
  pose: z.string().default("stand"),
  /** How far from standing into the pose, 0 to 1. */
  amount: z.number().default(1),
  /** Degrees added to the pose's joints. */
  joints: z.record(z.string(), z.number()).default({}),
  facing: z.enum(["front", "left", "right"]).default("front"),
  mood: z.string().default("neutral"),
  /** Overrides of the mood's face, each a number. */
  face: z.record(z.string(), z.number()).default({}),
  skin: z.string().default("medium"),
  hair: z.enum(["short", "long", "bun", "curly", "none"]).default("short"),
  hairColor: z.string().default("brown"),
  /** The shirt. */
  color: z.string().default("teal"),
  pants: z.string().default("#4a5a78"),
  age: z.enum(["adult", "child"]).default("adult"),
  /** A name under the feet. */
  label: z.string().optional(),
});

type Props = z.infer<typeof props>;

/** Checks the names a person's props give, in words for the author. */
function checked(p: Props): { pose: Pose; face: Face } {
  if (FRONT[p.pose] === undefined) {
    throw new RenderError(
      `there is no pose "${p.pose}"${suggest(p.pose, POSES)}; the poses are ${POSES.join(", ")}`,
      "pose",
    );
  }
  for (const k of Object.keys(p.joints)) {
    if (!(JOINTS as readonly string[]).includes(k)) {
      throw new RenderError(
        `there is no joint "${k}"${suggest(k, JOINTS)}; the joints are ${JOINTS.join(", ")}`,
        `joints.${k}`,
      );
    }
  }
  const mood = MOODS[p.mood];
  if (mood === undefined) {
    throw new RenderError(
      `there is no mood "${p.mood}"${suggest(p.mood, MOOD_NAMES)}; the moods are ${MOOD_NAMES.join(", ")}`,
      "mood",
    );
  }
  for (const k of Object.keys(p.face)) {
    if (!(FACE_KEYS as readonly string[]).includes(k)) {
      throw new RenderError(
        `the face has no "${k}"${suggest(k, FACE_KEYS)}; it takes ${FACE_KEYS.join(", ")}`,
        `face.${k}`,
      );
    }
  }
  return {
    pose: poseFor(p.pose, p.facing),
    face: { ...mood, ...(p.face as Partial<Record<FaceKey, number>>) },
  };
}

// ----- The rig ------------------------------------------------------------

/** A limb, solved: where its joints are and which way its segments point. */
interface Limb {
  /** Picture side: -1 left, 1 right. */
  readonly side: -1 | 1;
  readonly root: Vec;
  readonly mid: Vec;
  readonly end: Vec;
  /** Absolute rotations of the two segments, degrees counter-clockwise. */
  readonly a1: number;
  readonly a2: number;
  /** Drawn lengths of the two segments. */
  readonly l1: number;
  readonly l2: number;
}

interface Rig {
  readonly build: Build;
  readonly facing: Facing;
  /** -1 facing left, 1 right, 0 the viewer. */
  readonly dir: number;
  readonly ground: number;
  readonly pelvis: Vec;
  readonly lean: number;
  readonly neck: Vec;
  readonly headCenter: Vec;
  /** The head's rotation, lean included. */
  readonly headTurn: number;
  readonly armL: Limb;
  readonly armR: Limb;
  readonly legL: Limb;
  readonly legR: Limb;
  readonly torsoW: number;
}

function limb(
  side: -1 | 1,
  root: Vec,
  base: number,
  j1: number,
  j2: number,
  l1: number,
  l2: number,
): Limb {
  const a1 = base + side * j1;
  const a2 = a1 + side * j2;
  const mid: Vec = add(root, turn([0, -l1], a1));
  const end: Vec = add(mid, turn([0, -l2], a2));
  return { side, root, mid, end, a1, a2, l1, l2 };
}

function add(a: Vec, b: Vec): Vec {
  return [a[0] + b[0], a[1] + b[1]];
}

/** Solves the figure's joints for its props. */
export function rig(p: Props): Rig {
  const { pose } = checked(p);
  const b = p.age === "child" ? CHILD : ADULT;
  const t = p.amount;
  const stand = poseFor("stand", p.facing);
  const j = (k: Joint): number =>
    (stand.joints[k] ?? 0) +
    t * ((pose.joints[k] ?? 0) - (stand.joints[k] ?? 0)) +
    (p.joints[k] ?? 0);
  const scaleOf = (s: number | undefined): number => 1 + t * ((s ?? 1) - 1);
  const side = p.facing !== "front";
  const dir = p.facing === "right" ? 1 : p.facing === "left" ? -1 : 0;
  const shoulderX = b.shoulderX * (side ? 0.75 : 1);
  const hipX = b.hipX * (side ? 0.6 : 1);
  const thigh = b.thigh * scaleOf(pose.thigh);
  // Legs first, from hips at the origin, to find how far down they reach.
  const legL0 = limb(-1, [-hipX, 0], 0, j("legL"), j("kneeL"), thigh, b.shin);
  const legR0 = limb(1, [hipX, 0], 0, j("legR"), j("kneeR"), thigh, b.shin);
  const reach = -Math.min(
    legL0.end[1],
    legR0.end[1],
    legL0.mid[1],
    legR0.mid[1],
  );
  const height = standingHeight(b);
  const ground = -height / 2;
  const pelvis: Vec = [0, ground + reach + b.footY];
  const lift = (l: Limb): Limb => ({
    ...l,
    root: add(l.root, pelvis),
    mid: add(l.mid, pelvis),
    end: add(l.end, pelvis),
  });
  const lean = j("lean");
  const up = (v: Vec): Vec => add(pelvis, turn(v, lean));
  const neck = up([0, b.shoulders]);
  const headTurn = lean + j("head");
  const headCenter = add(neck, turn([0, b.neck + b.r], headTurn));
  const upperL = b.upper * scaleOf(pose.upperL);
  const upperR = b.upper * scaleOf(pose.upperR);
  // The shoulder joint sits a little below the line of the shoulders.
  const armY = b.shoulders - b.armW * 0.45;
  return {
    build: b,
    facing: p.facing,
    dir,
    ground,
    pelvis,
    lean,
    neck,
    headCenter,
    headTurn,
    armL: limb(
      -1,
      up([-shoulderX, armY]),
      lean,
      j("armL"),
      j("elbowL"),
      upperL,
      b.fore,
    ),
    armR: limb(
      1,
      up([shoulderX, armY]),
      lean,
      j("armR"),
      j("elbowR"),
      upperR,
      b.fore,
    ),
    legL: lift(legL0),
    legR: lift(legR0),
    torsoW: b.torsoW * (side ? 0.82 : 1),
  };
}

// ----- Drawing ------------------------------------------------------------

/**
 * One segment of a limb: a thick, round-ended stroke drawn upright from
 * its joint and turned into place. Two of these per segment, the
 * outline under the fill, draw a limb with an edge.
 */
function segment(
  key: string,
  at: Vec,
  rotate: number,
  length: number,
  width: number,
  color: string,
): Element {
  return line([0, 0], [0, -length], {
    key,
    at,
    rotate,
    width,
    color,
  });
}

/** A limb: both outlines, then both fills, then what it ends in. */
function drawLimb(
  name: string,
  l: Limb,
  width: number,
  fill: string,
  parts: readonly [string, string],
  end: Element,
): Element {
  const edge = edgeOf(fill);
  const [p1, p2] = parts;
  return group({ key: name }, [
    segment(`${p1}Edge`, l.root, l.a1, l.l1, width + 2 * EDGE, edge),
    segment(`${p2}Edge`, l.mid, l.a2, l.l2, width + 2 * EDGE, edge),
    segment(p1, l.root, l.a1, l.l1, width, fill),
    segment(p2, l.mid, l.a2, l.l2, width, fill),
    end,
  ]);
}

function filled(fill: string): Opts {
  return { fill, stroke: edgeOf(fill), width: EDGE };
}

function hairShape(
  style: Props["hair"],
  r: number,
  dir: number,
  color: string,
): { back: Element[]; front: Element[] } {
  if (style === "none") {
    return { back: [], front: [] };
  }
  const k = r / 0.34;
  const o = filled(color);
  // The cap: over the top of the head, from one temple to the other,
  // with a fringe across the forehead. Turned away from the way the
  // figure faces, so the face shows.
  const cap: Vec[] = [];
  for (let i = 0; i <= 12; i++) {
    const a = ((-12 + (204 * i) / 12) * Math.PI) / 180;
    cap.push([1.08 * r * Math.cos(a), 1.08 * r * Math.sin(a)]);
  }
  // Back from the left temple to the right, along the hairline.
  const fringe: Vec[] = [
    [-0.9 * r, 0.2 * r],
    [-0.55 * r, 0.5 * r],
    [-0.1 * r, 0.42 * r],
    [0.35 * r, 0.56 * r],
    [0.9 * r, 0.22 * r],
  ];
  const shift = -dir * 0.08 * k;
  const capPath = curve([...cap, ...fringe], {
    key: "hairCap",
    closed: true,
    at: [shift, 0.02 * k],
    rotate: dir * 8,
    ...o,
  });
  if (style === "short") {
    return { back: [], front: [capPath] };
  }
  if (style === "long") {
    const back = rect(2.3 * r, 1.9 * r, {
      key: "hairBack",
      radius: 0.9 * r,
      at: [shift * 1.5, -0.25 * r],
      ...o,
    });
    return { back: [back], front: [capPath] };
  }
  if (style === "bun") {
    const bun = circle(0.42 * r, {
      key: "bun",
      at: [-dir * 0.45 * r, 1.12 * r],
      ...o,
    });
    return { back: [bun], front: [capPath] };
  }
  // Curly: a ring of curls over the top and sides.
  const curls: Element[] = [];
  for (let i = 0; i < 9; i++) {
    const a = ((-10 + (200 * i) / 8) * Math.PI) / 180;
    curls.push(
      circle(0.3 * r, {
        key: `curl${i}`,
        at: [shift + 0.98 * r * Math.cos(a), 0.06 * k + 0.98 * r * Math.sin(a)],
        ...o,
      }),
    );
  }
  return { back: [], front: [group({ key: "curls" }, curls)] };
}

/** The face, in the head's own frame. */
function drawFace(f: Face, r: number, dir: number, brow: string): Element[] {
  const k = r / 0.34;
  const dx = dir * 0.11 * k;
  const out: Element[] = [];
  const eyesOpen = f.eyes;
  for (const s of [-1, 1] as const) {
    const key = s < 0 ? "eyeL" : "eyeR";
    // Turned away, the far eye sits nearer the middle.
    const spread = dir === 0 ? 0.125 : s === dir ? 0.115 : 0.1;
    const at: Vec = [dx + s * spread * k, 0];
    if (eyesOpen < 0.3) {
      // Closed: an arc, up for a smile, down otherwise.
      const up = f.smile >= 0 ? 1 : -1;
      out.push(
        curve(
          [
            [-0.05 * k, 0],
            [0, up * 0.035 * k],
            [0.05 * k, 0],
          ],
          { key, at, color: EYES, width: 0.026 * k },
        ),
      );
      continue;
    }
    const ry = 0.055 * k * eyesOpen;
    if (eyesOpen > 1.15) {
      out.push(
        ellipse(0.06 * k, ry * 1.05, {
          key: `${key}White`,
          at,
          fill: SCLERA,
          stroke: edgeOf("#d9b79a"),
          width: 0.015,
        }),
      );
      out.push(circle(0.034 * k, { key, at, fill: EYES, stroke: null }));
    } else {
      out.push(ellipse(0.042 * k, ry, { key, at, fill: EYES, stroke: null }));
    }
  }
  // Brows: the inner end rises in worry and sinks in anger.
  for (const s of [-1, 1] as const) {
    const y = (0.13 + 0.05 * f.raise) * k;
    const inner: Vec = [dx + s * 0.055 * k, y + 0.045 * k * f.brows];
    const outer: Vec = [dx + s * 0.19 * k, y - 0.01 * k * f.brows];
    out.push(
      line(inner, outer, {
        key: s < 0 ? "browL" : "browR",
        color: brow,
        width: 0.032 * k,
      }),
    );
  }
  // A nose, small, turned the way the figure faces.
  const nd = dir === 0 ? 1 : dir;
  out.push(
    curve(
      [
        [dx - nd * 0.015 * k, -0.02 * k],
        [dx + nd * 0.01 * k, -0.07 * k],
        [dx + nd * 0.04 * k, -0.055 * k],
      ],
      { key: "nose", color: edgeOf("#c9926a"), width: 0.022 * k, opacity: 0.8 },
    ),
  );
  // The mouth: a curve that smiles or frowns, opening into a shape.
  const smile = f.smile;
  const open = Math.max(0, f.mouth);
  const w =
    0.1 *
    k *
    (dir === 0 ? 1 : 0.85) *
    (1 + 0.25 * Math.max(smile, 0)) *
    (1 - 0.4 * open * (1 - Math.abs(smile)));
  const my = -0.16 * k;
  const bend = -smile * 0.07 * k;
  const mouthAt: Vec = [dx, my];
  if (open < 0.05) {
    out.push(
      path(
        new P.PathBuilder()
          .moveTo(-w, 0)
          .quadTo(0, 2 * bend, w, 0)
          .build(),
        {
          key: "mouth",
          at: mouthAt,
          color: EYES,
          width: 0.028 * k,
        },
      ),
    );
  } else {
    // Open: an oval that keeps the smile's curve, its lower lip
    // dropping as it opens.
    const top = 0.6 * bend + open * 0.1 * k * (1 - Math.max(smile, 0));
    const bottom = Math.min(top - 0.03 * k, bend - open * 0.18 * k);
    out.push(
      curve(
        [
          [-w, 0],
          [-0.55 * w, 0.85 * top],
          [0, top],
          [0.55 * w, 0.85 * top],
          [w, 0],
          [0.55 * w, 0.85 * bottom],
          [0, bottom],
          [-0.55 * w, 0.85 * bottom],
        ],
        {
          key: "mouth",
          closed: true,
          at: mouthAt,
          fill: MOUTH,
          stroke: EYES,
          width: 0.022 * k,
        },
      ),
    );
  }
  if (smile > 0.3) {
    const glow = (smile - 0.3) / 0.7;
    for (const s of [-1, 1] as const) {
      out.push(
        ellipse(0.06 * k, 0.035 * k, {
          key: s < 0 ? "blushL" : "blushR",
          at: [dx + s * 0.2 * k, -0.08 * k],
          fill: BLUSH,
          stroke: null,
          opacity: 0.4 * glow,
        }),
      );
    }
  }
  if (f.tears > 0) {
    for (const s of [-1, 1] as const) {
      out.push(
        path(
          new P.PathBuilder()
            .moveTo(0, 0)
            .quadTo(0.035 * k, -0.06 * k, 0, -0.075 * k)
            .quadTo(-0.035 * k, -0.06 * k, 0, 0)
            .close()
            .build(),
          {
            key: s < 0 ? "tearL" : "tearR",
            at: [dx + s * 0.15 * k, -0.02 * k],
            fill: TEAR,
            stroke: null,
            opacity: Math.min(1, f.tears),
          },
        ),
      );
    }
  }
  return out;
}

function drawPerson(p: Props): Element[] {
  const { face } = checked(p);
  const g = rig(p);
  const b = g.build;
  const skin = named(p.skin, SKIN);
  const hairColor = named(p.hairColor, HAIR);
  const shirt = named(p.color, {});
  const pants = named(p.pants, {});
  const hand = (key: string, l: Limb): Element =>
    circle(b.hand, { key, at: l.end, ...filled(skin) });
  // A shoe points the way the figure faces, or out to its own side.
  const foot = (key: string, l: Limb): Element => {
    const toe = g.dir === 0 ? l.side * 0.35 : g.dir;
    return ellipse(b.footX, b.footY, {
      key,
      at: [l.end[0] + toe * b.footX * 0.45, l.end[1] - b.footY * 0.15],
      rotate: l.a2 * 0.3,
      ...filled(SHOES),
    });
  };
  const legs = [
    drawLimb(
      "legL",
      g.legL,
      b.legW,
      pants,
      ["thighL", "shinL"],
      foot("footL", g.legL),
    ),
    drawLimb(
      "legR",
      g.legR,
      b.legW,
      pants,
      ["thighR", "shinR"],
      foot("footR", g.legR),
    ),
  ];
  const arm = (side: "L" | "R"): Element => {
    const l = side === "L" ? g.armL : g.armR;
    return drawLimb(
      `arm${side}`,
      l,
      b.armW,
      shirt,
      [`upperArm${side}`, `forearm${side}`],
      hand(`hand${side}`, l),
    );
  };
  // Facing one way, the arm on the far side goes behind the body.
  const far = g.dir > 0 ? "R" : g.dir < 0 ? "L" : null;
  const torsoH = b.shoulders + b.torsoLow + 0.04;
  const torso = rect(g.torsoW, torsoH, {
    key: "torso",
    radius: g.torsoW * 0.28,
    at: add(g.pelvis, turn([0, (b.shoulders + 0.04 - b.torsoLow) / 2], g.lean)),
    rotate: g.lean,
    ...filled(shirt),
  });
  const neck = rect(b.r * 0.62, b.neck + b.r * 0.6, {
    key: "neck",
    at: add(g.neck, turn([0, (b.neck + b.r * 0.4) / 2], g.headTurn)),
    rotate: g.headTurn,
    ...filled(skin),
  });
  const hair = hairShape(p.hair, b.r, g.dir, hairColor);
  const head = group(
    { key: "headGroup", at: g.headCenter, rotate: g.headTurn },
    [
      ...hair.back,
      circle(b.r, { key: "head", ...filled(skin) }),
      ...hair.front,
      ...drawFace(face, b.r, g.dir, edgeOf(hairColor)),
    ],
  );
  const body: Element[] = [
    ...(far === null ? [] : [arm(far)]),
    ...legs,
    neck,
    torso,
    head,
    ...(far === "L"
      ? [arm("R")]
      : far === "R"
        ? [arm("L")]
        : [arm("L"), arm("R")]),
  ];
  const out: Element[] = [group({ key: "figure", trueColor: true }, body)];
  if (p.label !== undefined) {
    out.push(
      text(p.label, {
        key: "label",
        size: 0.3,
        at: [0, g.ground - 0.12],
        align: "center",
        valign: "top",
        color: "ink",
      }),
    );
  }
  return out;
}

/** Room under the feet a label takes. */
const LABEL_ROOM = 0.5;

export const Person = component({
  describe:
    "A simple, friendly person whose pose and face params can drive. pose: stand, wave, point, cheer, shrug, hug, crossed, hips, walk, sit, think; amount (0 to 1) carries them from standing into it. joints adds degrees to armL, elbowL, armR, elbowR, legL, kneeL, legR, kneeR (from hanging down, positive out to their own side of the picture), head and lean (counter-clockwise). facing: front, left or right. mood: neutral, happy, joyful, calm, sad, crying, worried, afraid, surprised, angry, tired; face overrides smile (-1 to 1), mouth (open, 0 to 1), brows (-1 angry to 1 worried), raise (0 to 1) and eyes (1 open, under 0.3 closed). skin: light, medium, tan, brown, dark or a color; hair: short, long, bun, curly, none; hairColor: black, brown, blonde, red, gray, white or a color; color: the shirt; pants; age: adult or child; label: a name under the feet. Anchors: head (its top), face, eyes, mouth, chest, handL, handR, elbowL, elbowR, kneeL, kneeR, footL, footR; keyed parts include head, torso, armL, armR, legL, legR, handL, handR, mouth.",
  props,
  render: (p: Props) => drawPerson(p),
  anchors: (p: Props) => {
    const g = rig(p);
    const b = g.build;
    const k = b.r / 0.34;
    const inHead = (v: Vec): Vec => add(g.headCenter, turn(v, g.headTurn));
    const dx = g.dir * 0.11 * k;
    return {
      head: inHead([0, b.r]),
      face: g.headCenter,
      eyes: inHead([dx, 0]),
      mouth: inHead([dx, -0.16 * k]),
      chest: add(g.pelvis, turn([0, b.shoulders * 0.62], g.lean)),
      handL: g.armL.end,
      handR: g.armR.end,
      elbowL: g.armL.mid,
      elbowR: g.armR.mid,
      kneeL: g.legL.mid,
      kneeR: g.legR.mid,
      footL: g.legL.end,
      footR: g.legR.end,
    };
  },
  bounds: (p: Props) => {
    const b = p.age === "child" ? CHILD : ADULT;
    const h = standingHeight(b) / 2;
    return [-b.half, p.label === undefined ? -h : -h - LABEL_ROOM, b.half, h];
  },
});

/** For tests: the rig's limbs and the props' defaults applied. */
export function personRig(raw: unknown): Rig {
  return rig(props.parse(raw));
}
