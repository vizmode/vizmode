/**
 * Quadruped: a four-legged animal in profile, composed from its body
 * plan rather than named by species, for any story with a mammal in
 * it: pets and their body language, a horse's gait, a cow at grass, a
 * mouse an owl eats.
 *
 * A build is a handful of choices and proportions. `legs` is the body
 * plan: "long" legs stand the body up on jointed legs that reach the
 * ground by two-bone inverse kinematics, so crouching, sitting and
 * lying bend them by themselves; "short" legs tuck under a low body
 * whose feet peek out, as a mouse's, a hamster's or a hedgehog's do.
 * The head is "round" (a skull with a muzzle) or "pointed" (a wedge to
 * the nose); ears, tail, feet, whiskers, a mane, horns and markings
 * are each a choice, and `proportions` stretches what a species needs:
 * a horse's legs, neck and muzzle, a cat's short face and slim tail.
 *
 * Three numbers carry its feelings, so a param can move it between
 * them: unease (relaxed to frightened: it sinks, its rear lowest, its
 * ears pin back, its tail tucks and the whites of its eyes show), alert
 * (head up, ears up, tail high) and pant (mouth open, tongue out). A
 * mood names a mix of the three, and any of them given alone wins over
 * the mood's. Wag, lick and sniff count tail wags, tongue flicks and
 * twitches of the nose, so a param animated from 0 to 3 wags three
 * times.
 *
 * Every part is keyed (head, ear, eye, mouth, nose, body, tail, legs),
 * so a lesson can point at it. Like Person, it is drawn flat, without
 * an outline round each part: the near legs and haunch carry a little
 * more light than the body, the far legs a step less, so a leg across
 * the body shows by tone (anatomy.ts). It keeps its true colors in a
 * light theme, and a dark coat is lifted until its far legs show on the
 * dark ground and lit along its back.
 *
 * The drawing comes from a resolved `Build`, which the props make; the
 * retired Dog and Rodent make one too (aliases.ts), so the scenes they
 * drew draw as these do.
 */

import type { Tones } from "./anatomy.ts";
import {
  INTERIOR,
  add,
  inkOn,
  isDark,
  litBand,
  mirrored,
  painted,
  scaled,
  silhouette,
  tonesOf,
  toned,
} from "./anatomy.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import {
  circle,
  curve,
  ellipse,
  group,
  line,
  mix,
  named,
  path,
  polygon,
  turn,
} from "./draw.ts";
import { drawnExtent } from "./extent.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { ribbon } from "./growth.ts";
import { clamp, cycle, lerp, smoothstep } from "./kit.ts";
import { woolly } from "./limb.ts";
import * as P from "./path.ts";
import {
  bent,
  drawBrush,
  fallLine,
  plumeLine,
  trailLine,
} from "./quadruped-coat.ts";
import { antlersAt, winterAt } from "./quadruped-antlers.ts";
import type { Work } from "./quadruped-beaver.ts";
import {
  DAM_BOUNDS,
  WORKS,
  biting,
  drawDam,
  drawPaddle,
  drawTree,
  treeBounds,
} from "./quadruped-beaver.ts";
import type { Earth } from "./quadruped-dig.ts";
import { drawEarth, drawSpoil, earthBounds } from "./quadruped-dig.ts";
import { drawHung, hung, hungHead } from "./quadruped-hang.ts";
import type { FastGait, Strides, Walk } from "./quadruped-gaits.ts";
import {
  FAST_GAITS,
  isFastGait,
  PLAIN_WALK,
  stridesOf,
  walkingOf,
} from "./quadruped-gaits.ts";
import type { Modeled, ModeledRig } from "./quadruped-modeled.ts";
import {
  FORELEGS,
  UNDERSIDES,
  trunkPoint,
  trunkTilt,
  MUZZLE_ENDS,
  PUPILS,
  TEETH,
  drawHorns,
  drawModeled,
  headDepth,
  modeledAnchors,
} from "./quadruped-modeled.ts";
import { LINING, STOMACHS, chewing, liningOf } from "./quadruped-stomachs.ts";
import { checkReaches, reachPoints, reachProp, turning } from "./posing.ts";
import { gaitPhase, twoBone } from "./skeleton.ts";
import { suggest } from "./suggest.ts";
import * as libm from "./libm.ts";

// ----- Colors ---------------------------------------------------------------

/** Coats by name; any color is taken as well. */
export const COATS: Readonly<Record<string, string>> = {
  tan: "#d9a066",
  golden: "#e6b45c",
  cream: "#efdcb8",
  brown: "#8a5a36",
  chestnut: "#9a4f2a",
  black: "#3a3330",
  gray: "#9a9590",
  white: "#f2eee6",
};

/** A warm near-black: the long build's shading, eyes and mouth. */
const DARK = "#231a16";
const INK = "#140f0c";
const NOSE = "#2a201c";
const TONGUE = "#e67887";
const SCLERA = "#fbfaf7";
/** The short build's shading and eyes. */
const DARK_SHORT = "#1d1714";
/** Bare skin: ear insides, small feet, a bare tail, a small nose. */
const SKIN = "#e9a8a4";
const HOOF = "#3b302a";
const HORN = "#e6dcc6";

// ----- The build ------------------------------------------------------------

export const LEGS = ["long", "short"] as const;
export const HEADS = ["round", "pointed"] as const;
export const EARS = ["floppy", "pointy", "round", "long", "fan"] as const;
export const TAILS = [
  "brush",
  "bush",
  "thin",
  "tuft",
  "hair",
  "stub",
  "curl",
  "flag",
  "plume",
  "paddle",
  "none",
] as const;
/**
 * The last five are a modeled body's: two hooved toes, two broad padded
 * ones, several toes ("toes" counts them), a digger's broad hands, or
 * the hooked claws it hangs by.
 */
export const FEET = [
  "paws",
  "hooves",
  "columns",
  "cloven",
  "pads",
  "toes",
  "spades",
  "hooks",
] as const;
export const MANES = ["none", "crest", "ruff", "upright", "throat"] as const;
export const HORNS = [
  "none",
  "short",
  "curved",
  "ossicones",
  "spiral",
  "scimitar",
  "nasal",
  "nasals",
  "antlers",
] as const;
/** The order a walker's legs swing in. */
export const GAITS = ["walk", "trot", "pace", ...FAST_GAITS] as const;
export const MARKINGS = [
  "none",
  "spots",
  "stripes",
  "dots",
  "patches",
  "bands",
  "dorsal",
  "rosettes",
  "dottedRosettes",
] as const;

/** A mood: how uneasy, how alert, how much panting. */
export interface Feeling {
  readonly unease: number;
  readonly alert: number;
  readonly pant: number;
}

export const MOODS: Readonly<Record<string, Feeling>> = {
  // Calm is the default: most animals do not pant at rest, as a
  // relaxed dog does.
  calm: { unease: 0, alert: 0, pant: 0 },
  relaxed: { unease: 0, alert: 0, pant: 0.5 },
  happy: { unease: 0, alert: 0.3, pant: 1 },
  alert: { unease: 0, alert: 1, pant: 0 },
  anxious: { unease: 0.6, alert: 0.2, pant: 0 },
  afraid: { unease: 1, alert: 0, pant: 0 },
};

export const QUADRUPED_MOODS = Object.keys(MOODS);

/**
 * Everything the drawing needs, resolved. Sizes are factors on the
 * body plan's own, so 1 is a dog's for long legs and a mouse's for
 * short ones.
 */
export interface Build {
  readonly legs: (typeof LEGS)[number];
  readonly head: (typeof HEADS)[number];
  readonly ears: (typeof EARS)[number];
  readonly tail: (typeof TAILS)[number];
  readonly feet: (typeof FEET)[number];
  readonly whiskers: boolean;
  readonly mane: (typeof MANES)[number];
  readonly horns: (typeof HORNS)[number];
  readonly markings: (typeof MARKINGS)[number];
  /** A trunk in place of the muzzle, and tusks beside it, as an elephant's. */
  readonly trunk?: boolean;
  readonly tusks?: boolean;
  /** A dark line from the eye down the muzzle, as a cheetah's. */
  readonly tears?: boolean;
  /** Leg length (long legs), body length and depth, neck length. */
  readonly height: number;
  /** The hind legs' height as a share of the fore's; 1 unless given. */
  readonly hind?: number;
  readonly length: number;
  readonly girth: number;
  readonly neck: number;
  /** The head's size, the muzzle's length, the ears' size. */
  readonly headSize: number;
  readonly snout: number;
  readonly ear: number;
  /** The tail's length and thickness, and the legs' thickness. */
  readonly tailLength: number;
  readonly tailWidth: number;
  readonly limbs: number;
  /** The neck's thickness, as a factor. */
  readonly neckWidth: number;
  /**
   * The depth of the head below the eye (1 a dog's; more joins skull
   * and muzzle into one deep head, as a horse's or a cow's), and the
   * muzzle's depth at its end.
   */
  readonly jaw: number;
  readonly muzzle: number;
  /** 0 an oval body, toward 1 a deep box with a straight back. */
  readonly boxy: number;
  /** Hung from a branch by its feet, its back down. */
  readonly hang?: boolean;
  /** In its tunnel, the earth round it. */
  readonly tunnel?: boolean;
  /** What it is at work on, and how far it has got, 0 to 1. */
  readonly work?: { readonly on: Work; readonly done: number };
  /** 0 a hind leg of two parts; toward 1 a hock and a long cannon. */
  readonly hock: number;
  readonly udder: boolean;
  /** The muzzle's own color, or the coat's. */
  readonly muzzleColor: string | null;
  readonly coat: string;
  /** A cartoon's line in this color, heavy round the animal, or none. */
  readonly outline?: string;
  /** A paler underside, or none. */
  readonly belly: string | null;
  /** Markings, a mane, a tuft or a hair tail. */
  readonly accent: string;
  /** The lower legs' and feet's own color, as a fox's black ones; none unless given. */
  readonly socks?: string;
  /** The end of the tail's own color, as a fox's white tip; none unless given. */
  readonly tailTip?: string;
  readonly skin: string;
  readonly feeling: Feeling;
  readonly pose: string;
  /** How far from standing into the pose, 0 to 1. */
  readonly amount: number;
  /** While a set changes the pose: the pose it left, and how far it has come. */
  readonly from: PoseFrom | null;
  /** Paws put on points, in the figure's frame facing right. */
  readonly reach: Readonly<Record<string, Vec>>;
  /** Strides of a walk, counted. */
  readonly stride: number;
  readonly wag: number;
  readonly lick: number;
  readonly sniff: number;
  readonly eyes: number;
  readonly joints: Readonly<Record<string, number>>;
  readonly facing: "right" | "left";
  /**
   * How large it is drawn, against a grown animal of its build: a young
   * one is smaller. 1 unless given.
   */
  readonly size?: number;
  /**
   * The ease a build that does not pant shows instead, 0 to 1: its eyes
   * soften toward closed, shut in a smile from 0.7, and its mouth turns
   * up. A relaxed or happy mood gives it to hooves and whiskers.
   */
  readonly content?: number;
  /**
   * While it turns round: how wide it is drawn, and the x it narrows to,
   * the middle of the box it is laid out by, which its drawing's middle
   * is moved onto.
   */
  readonly turn?: {
    readonly squash: number;
    readonly about: number;
    readonly shift: number;
  };
  /**
   * Its strokes, its legs and tail among them, widen and narrow as it
   * is scaled, so a small one is a small animal rather than a blob.
   * The retired names keep the strokes they drew.
   */
  readonly scaleWidth?: boolean;
  /**
   * The body, neck, legs and head modeled as one outline
   * (quadruped-modeled.ts), and what only that body draws; none unless
   * given.
   */
  readonly modeled?: Modeled;
  /** How its legs follow one another in a stride; a walk unless given. */
  readonly gait?: (typeof GAITS)[number];
  /**
   * The gait a modeled body's pose "run" holds and strides in; a long
   * trot unless given.
   */
  readonly runs?: FastGait;
  /** The walk a modeled body strides in, in the true order of its feet. */
  readonly walks?: Walk;
  /** How far its back bends in a gait that bends it, from 1. */
  readonly flex?: number;
}

/** The pose a set is moving a figure from, and how far it has come. */
export interface PoseFrom {
  readonly pose: string;
  readonly amount: number;
  readonly t: number;
}

/** The paws a reach can move, each at the end of its leg. */
export const PAWS = [
  "pawFront",
  "pawBack",
  "pawFrontFar",
  "pawBackFar",
] as const;

/** The shared posing a retired name's build takes: standing, as drawn. */
export const AT_REST = {
  amount: 1,
  from: null,
  reach: {},
  stride: 0,
} as const;

// ----- Poses ----------------------------------------------------------------

/**
 * A long-legged pose: the heights of the shoulders and hips over the
 * ground, and where the front and hind paws stand, forward of them.
 */
interface LongStance {
  readonly shoulderH: number;
  readonly hipH: number;
  readonly hipX: number;
  readonly front: number;
  readonly hind: number;
  /** Where the far paws stand, if not just beside the near ones. */
  readonly farFront?: number;
  readonly farHind?: number;
  /** The tail's angle when relaxed, degrees from pointing forward. */
  readonly tail: number;
  /** How far the head is down to the ground to graze, 0 to 1. */
  readonly graze?: number;
  /** On a modeled body, how far the fore and hind legs are folded under. */
  readonly foldFore?: number;
  readonly foldHind?: number;
  /** On a low modeled body, how far the forepaws are held to the chest. */
  readonly held?: number;
  /** How far they are lifted from there to the mouth. */
  readonly eats?: number;
}

const LONG: Readonly<Record<string, LongStance>> = {
  stand: {
    shoulderH: 0.78,
    hipH: 0.8,
    hipX: -0.6,
    front: 0.03,
    hind: -0.06,
    tail: 140,
  },
  sit: {
    shoulderH: 0.8,
    hipH: 0.24,
    hipX: -0.36,
    front: 0.08,
    hind: 0.38,
    tail: 188,
  },
  lie: {
    shoulderH: 0.3,
    hipH: 0.28,
    hipX: -0.6,
    front: 0.66,
    hind: 0.4,
    tail: 182,
  },
  bow: {
    shoulderH: 0.3,
    hipH: 0.82,
    hipX: -0.6,
    front: 0.62,
    hind: -0.06,
    tail: 108,
  },
  // Mid-stride at a run: the near legs flung out, the far ones
  // gathered under.
  // Reached as far as a leg goes and no further, so the near paws
  // still touch the ground at any leg length.
  run: {
    shoulderH: 0.7,
    hipH: 0.74,
    hipX: -0.62,
    front: 0.36,
    hind: -0.3,
    farFront: -0.12,
    farHind: 0.12,
    tail: 160,
  },
};

/**
 * How high the roots of a modeled body's legs are with its belly on the
 * ground: they lie 0.2 below the trunk's middle (bodyOf).
 */
function restOf(b: Build): number {
  const deep = 0.42 * b.girth * (0.98 + (b.modeled?.belly ?? 0));
  const wool = typeof b.modeled?.fleece === "string" ? 0.07 : 0;
  return Math.max(0.12, deep + wool - 0.2);
}

/**
 * A modeled body's stances: those of LONG, but lying, sitting and
 * kneeling rest the trunk itself on the ground over legs folded under
 * it, as a hoofed animal's do, so they are set by how deep it is.
 */
function modeledStances(b: Build): Readonly<Record<string, LongStance>> {
  const H = b.height;
  const Hh = H * (b.hind ?? 1);
  const low = restOf(b);
  const lying: LongStance = {
    ...LONG.lie!,
    shoulderH: low / H,
    hipH: low / Hh,
    front: 0,
    hind: 0.14 / Hh,
    farFront: 0.05 / H,
    farHind: 0.24 / H,
    tail: 225,
    foldFore: 1,
    foldHind: 1,
  };
  // Paws are laid out ahead along the ground, and hooves folded under.
  const ahead = { front: 0.56, farFront: 0.56 + 0.16 / H, foldFore: 0 };
  const paws = b.feet === "paws";
  return {
    ...LONG,
    // At a gait of its own, its legs swing from where they stand.
    ...(isFastGait(b.gait) || (b.gait === undefined && b.runs !== undefined)
      ? { run: { ...LONG.stand!, tail: LONG.run!.tail } }
      : {}),
    // Its legs are put where the walk has them (walkOf).
    walk: LONG.stand!,
    // The head down to the ground, one forefoot a little ahead.
    graze: {
      ...LONG.stand!,
      front: 0.1,
      farFront: -0.04,
      tail: 150,
      // A trunk does the reaching; the head only leans to it.
      graze: b.trunk === true ? 0.3 : 1,
      // Splayed, the legs let the shoulders down.
      ...(b.modeled?.forelegs === "splayed"
        ? { shoulderH: 0.7, front: 0.33, farFront: -0.295 }
        : {}),
    },
    lie: paws ? { ...lying, ...ahead } : lying,
    // On its haunches, the forelegs straight, where its feet are paws.
    // A hoofed or a heavy animal at rest lies on its folded legs, as a
    // camel kneels.
    sit: !paws
      ? lying
      : b.modeled?.low === true
        ? // A low animal sits up on its haunches, its forepaws to its chest.
          {
            ...LONG.sit!,
            shoulderH: (low + 0.62) / H,
            hipH: low / Hh,
            hipX: -0.2,
            hind: 0.2 / Hh,
            farHind: 0.28 / H,
            foldHind: 1,
            held: 1,
          }
        : {
            ...LONG.sit!,
            shoulderH: 0.84,
            hipH: low / Hh,
            hipX: -0.42,
            hind: 0.3 / Hh,
            farHind: 0.4 / H,
            tail: 200,
            foldHind: 1,
          },
    // Sat up on its haunches, its back upright and its forepaws together
    // before its mouth, as a squirrel eats.
    ...(paws
      ? {
          upright: {
            ...LONG.sit!,
            shoulderH: (low + (b.modeled?.low === true ? 0.72 : 0.86)) / H,
            hipH: low / Hh,
            hipX: 0.02 / b.length,
            hind: 0.26 / Hh,
            farHind: 0.36 / H,
            tail: 200,
            foldHind: 1,
            held: 1,
            eats: 1,
          },
        }
      : {}),
    // Down on its knees, as a grazing sheep kneels, or on its elbows with
    // its paws out ahead, as a dog asks to play.
    bow: {
      ...LONG.bow!,
      shoulderH: Math.max(0.4, low / H),
      hipH: 0.8,
      front: 0,
      farFront: 0.05 / H,
      foldFore: 1,
      tail: 150,
      ...(paws ? ahead : {}),
      ...(b.modeled?.forelegs === "ahead"
        ? { front: 0.5 / H, farFront: 0.64 / H, foldFore: 0 }
        : {}),
    },
  };
}

/** A short-legged pose: where the body, head and paws sit. */
interface ShortStance {
  readonly shoulder: Vec;
  readonly hip: Vec;
  /** The head's offset from the shoulder, and its tilt in degrees. */
  readonly head: Vec;
  readonly look: number;
  /** Where the front paws are, from the shoulder, and if they are up. */
  readonly paw: Vec;
  readonly reach: number;
  /**
   * How far the tail droops from the rump toward the ground (1 lies
   * along it, 0 held level), and how far its tip lifts.
   */
  readonly droop: number;
  readonly curl: number;
}

const SHORT: Readonly<Record<string, ShortStance>> = {
  stand: {
    shoulder: [0.2, 0.3],
    hip: [-0.36, 0.27],
    head: [0.3, 0.16],
    look: -6,
    paw: [0.06, 0],
    reach: 0,
    droop: 1,
    curl: 0.12,
  },
  sit: {
    shoulder: [0.08, 0.6],
    hip: [-0.2, 0.2],
    head: [0.2, 0.3],
    look: 12,
    paw: [0.2, 0.12],
    reach: 1,
    droop: 1,
    curl: 0.06,
  },
  run: {
    shoulder: [0.34, 0.32],
    hip: [-0.5, 0.3],
    head: [0.3, 0.12],
    look: -10,
    paw: [0.24, 0],
    reach: 0,
    droop: 0.3,
    curl: 0.08,
  },
  lie: {
    shoulder: [0.2, 0.24],
    hip: [-0.38, 0.24],
    head: [0.32, 0.08],
    look: -2,
    paw: [0.22, 0],
    reach: 0,
    droop: 1,
    curl: 0.08,
  },
  bow: {
    shoulder: [0.24, 0.2],
    hip: [-0.34, 0.36],
    head: [0.3, 0.04],
    look: -16,
    paw: [0.24, 0],
    reach: 0,
    droop: 0.5,
    curl: 0.16,
  },
};

export const QUADRUPED_POSES = Object.keys(LONG);

/** A modeled body's poses: those, and its head down to the ground. */
export const MODELED_POSES: readonly string[] = [
  ...QUADRUPED_POSES,
  "graze",
  "walk",
  "upright",
];

export const QUADRUPED_JOINTS = ["ears", "tail", "head", "face"] as const;

/** Where the feet stand: the bottom of each build's layout box. */
const GROUND_LONG = -0.95;
const GROUND_SHORT = -0.5;

/** How high a modeled body stands on short legs, against on long ones. */
const LOW = 0.44;

const EDGE_LONG = 0.032;
const EDGE_SHORT = 0.028;

/** Leg segments, upper and lower, front and hind. */
const FRONT = [0.38, 0.38] as const;
const HIND = [0.37, 0.41] as const;

/**
 * Each build's layout box, as a dog's and a mouse's with every factor
 * 1, standing: nose and tail tip in. The short build's tail reaches
 * 1.85 behind (#194: boxed at 1.55, a mouse's tail ran past it).
 */
const BOX_LONG = [-1.6, GROUND_LONG, 1.6, 1.0] as const;
const BOX_SHORT = [-1.86, GROUND_SHORT, 0.96, 0.35] as const;

// ----- Solving the skeleton -------------------------------------------------

interface Skeleton {
  readonly ground: number;
  readonly shoulder: Vec;
  readonly hip: Vec;
  /** The head's middle, its tilt, and its scale against a dog's. */
  readonly head: Vec;
  readonly look: number;
  readonly u: number;
  readonly al: number;
  readonly earsBack: number;
  readonly twitch: number;
  /** The tail's centerline, rump first. */
  readonly tail: readonly Vec[];
  readonly tailRoot: Vec;
}

function stanceError(pose: string): RenderError {
  return new RenderError(
    MODELED_POSES.includes(pose)
      ? `"${pose}" is a modeled body's pose: give "modeled": true too, or another pose; a plain one's are ${QUADRUPED_POSES.join(", ")}`
      : `there is no pose "${pose}"${suggest(pose, MODELED_POSES)}; a Quadruped's poses are ${MODELED_POSES.join(", ")}`,
    "pose",
  );
}

/** Between two long stances, `t` of the way, the far paws resolved. */
function mixLong(
  a: LongStance,
  b: LongStance,
  t: number,
  H: number,
): LongStance {
  const m = (x: number, y: number): number => x + (y - x) * t;
  return {
    shoulderH: m(a.shoulderH, b.shoulderH),
    hipH: m(a.hipH, b.hipH),
    hipX: m(a.hipX, b.hipX),
    front: m(a.front, b.front),
    hind: m(a.hind, b.hind),
    farFront: m(
      a.farFront ?? a.front + 0.14 / H,
      b.farFront ?? b.front + 0.14 / H,
    ),
    farHind: m(a.farHind ?? a.hind - 0.16 / H, b.farHind ?? b.hind - 0.16 / H),
    tail: m(a.tail, b.tail),
    ...Object.fromEntries(
      (["graze", "foldFore", "foldHind", "held", "eats"] as const)
        .filter((k) => a[k] !== undefined || b[k] !== undefined)
        .map((k) => [k, m(a[k] ?? 0, b[k] ?? 0)]),
    ),
  };
}

/** Between two short stances, `t` of the way. */
function mixShort(a: ShortStance, b: ShortStance, t: number): ShortStance {
  const m = (x: number, y: number): number => x + (y - x) * t;
  const v = (x: Vec, y: Vec): Vec => [m(x[0], y[0]), m(x[1], y[1])];
  return {
    shoulder: v(a.shoulder, b.shoulder),
    hip: v(a.hip, b.hip),
    head: v(a.head, b.head),
    look: m(a.look, b.look),
    paw: v(a.paw, b.paw),
    reach: m(a.reach, b.reach),
    droop: m(a.droop, b.droop),
    curl: m(a.curl, b.curl),
  };
}

/**
 * A stance carried `amount` of the way from standing, and while a set
 * changes the pose, from the stance it left: the shared reading of
 * pose and amount, so a sit rises into a stand with its legs bending.
 */
function stanceOf<S>(
  table: Readonly<Record<string, S>>,
  b: Build,
  mixed: (a: S, c: S, t: number) => S,
): S {
  const s = table[b.pose];
  if (s === undefined) {
    throw stanceError(b.pose);
  }
  const stand = table.stand!;
  let out = b.amount === 1 ? s : mixed(stand, s, b.amount);
  if (b.from !== null) {
    const was = table[b.from.pose] ?? stand;
    const before = b.from.amount === 1 ? was : mixed(stand, was, b.from.amount);
    out = mixed(before, out, b.from.t);
  }
  return out;
}

function longStance(b: Build): LongStance {
  return stanceOf(
    b.modeled === undefined ? LONG : modeledStances(b),
    b,
    (a, c, t) => mixLong(a, c, t, b.height),
  );
}

function shortStance(b: Build): ShortStance {
  return stanceOf(SHORT, b, mixShort);
}

/**
 * A walk's step for one leg: how far forward of its stance the paw is
 * and how high it is lifted, at a stride's phase. Each leg spends a
 * third of the stride swinging forward through the air and the rest
 * pushing back along the ground; the legs follow one another hind,
 * fore, hind, fore around the body. It eases in over the first
 * quarter stride.
 */
function step(count: number, lead: number, span: number): Vec {
  if (count === 0) {
    return [0, 0];
  }
  const ease = clamp(Math.abs(count) * 4);
  const phase = gaitPhase(count + lead);
  const swing = 1 / 3;
  if (phase < swing) {
    const u = phase / swing;
    const s = u * u * (3 - 2 * u);
    return [
      span * (2 * s - 1) * ease,
      0.5 * span * libm.sin(Math.PI * u) * ease,
    ];
  }
  const u = (phase - swing) / (1 - swing);
  return [span * (1 - 2 * u) * ease, 0];
}

/**
 * When each leg leads, as a fraction of a stride. A walk moves them one
 * after another, hind, fore, hind, fore; a trot the two across from each
 * other together; a pace the two of one side together.
 */
const LEADS: Readonly<
  Record<
    Exclude<(typeof GAITS)[number], FastGait>,
    Readonly<Record<(typeof PAWS)[number], number>>
  >
> = {
  walk: { pawBack: 0, pawFront: 0.25, pawBackFar: 0.5, pawFrontFar: 0.75 },
  trot: { pawBack: 0, pawFront: 0.5, pawBackFar: 0.5, pawFrontFar: 0 },
  pace: { pawBack: 0, pawFront: 0, pawBackFar: 0.5, pawFrontFar: 0.5 },
};

/** Where a paw is: under its stance, stepping with a stride, or reached. */
function pawAt(
  b: Build,
  paw: (typeof PAWS)[number],
  stance: Vec,
  span: number,
): Vec {
  const reached = b.reach[paw];
  if (reached !== undefined) {
    return reached;
  }
  const gait = b.gait ?? "walk";
  if (b.stride === 0 || isFastGait(gait)) {
    return stance;
  }
  const [dx, dy] = step(b.stride, LEADS[gait][paw], span);
  return [stance[0] + dx, stance[1] + dy];
}

function twitchOf(b: Build): number {
  const { phase } = cycle(b.sniff);
  return b.sniff === 0 ? 0 : libm.sin(2 * Math.PI * phase * 2);
}

/** Where the ground is for a build: lower as its legs lengthen. */
function groundOf(b: Build): number {
  return b.legs === "short"
    ? GROUND_SHORT
    : GROUND_LONG - (b.height - 1) * FRONT[0] * 2;
}

/** How far a build is in a pose, 0 to 1. */
function shareIn(b: Build, pose: string): number {
  const now = b.pose === pose ? b.amount : 0;
  if (b.from === null) {
    return clamp(now);
  }
  const was = b.from.pose === pose ? b.from.amount : 0;
  return clamp(lerp(was, now, b.from.t));
}

/** How far a build is in the pose of a run. */
function runningOf(b: Build): number {
  return shareIn(b, "run");
}

/** Whether a build's strides are a walk of its own. */
function ownsWalk(b: Build): boolean {
  return (
    b.modeled !== undefined && b.gait === undefined && b.walks !== undefined
  );
}

/**
 * A modeled body's walk: held in mid-stride in the pose of one, each
 * count flowing into the next; and from standing, eased into over its
 * first quarter stride. Null where it takes none, or a gait of another
 * order is asked for.
 */
function walkOf(b: Build): Strides | null {
  if (b.modeled === undefined || b.gait !== undefined) {
    return null;
  }
  const begun = ownsWalk(b) ? smoothstep(Math.abs(b.stride) * 4) : 0;
  const t = Math.max(shareIn(b, "walk"), begun * shareIn(b, "stand"));
  return t === 0 ? null : walkingOf(b.walks ?? PLAIN_WALK, b.stride, t);
}

/**
 * A modeled body's strides in a fast gait: the one its strides are given
 * in, or else the one it runs in, as far as it is in the pose of a run.
 * Null where it takes neither.
 */
function fastOf(b: Build): Strides | null {
  if (b.modeled === undefined) {
    return null;
  }
  const { low } = b.modeled;
  const running = runningOf(b);
  if (isFastGait(b.gait)) {
    return stridesOf(b.gait, b.stride, running, low);
  }
  if (b.gait !== undefined || b.runs === undefined || running === 0) {
    return null;
  }
  // Its strides are a walk's until it runs.
  const full = stridesOf(b.runs, b.stride, 1, low)!;
  return {
    ...full,
    t: running,
    unfoldFore: lerp(1, full.unfoldFore, running),
    unfoldHind: lerp(1, full.unfoldHind, running),
    stretch: running * full.stretch,
    ears: running * full.ears,
    flex: running * full.flex,
    neck: running * full.neck,
    stream: running * full.stream,
  };
}

/** The height of an end of the body as its walk carries it, then its run. */
function heightOn(
  stood: number,
  end: "shoulder" | "hip",
  walk: Strides | null,
  fast: Strides | null,
): number {
  const walked = walk === null ? stood : lerp(stood, walk[end], walk.t);
  return fast === null ? walked : lerp(walked, fast[end], fast.t);
}

/** The long-legged skeleton for a build, facing right. */
function solveLong(b: Build) {
  const fast = fastOf(b);
  const walk = walkOf(b);
  const st = longStance(b);
  const f = b.feeling;
  const u = f.unease;
  const al = f.alert * (1 - u);
  const H = b.height;
  const ground = groundOf(b);
  // Fear lowers the whole animal, its rear most, and shifts it back.
  // A walk lifts the body a little as each leg passes under it.
  const bob =
    b.stride === 0 || walk !== null || ownsWalk(b)
      ? 0
      : 0.03 *
        H *
        clamp(Math.abs(b.stride) * 4) *
        libm.cos(4 * Math.PI * gaitPhase(b.stride)) *
        (isFastGait(b.gait) ? 0 : 1 - (fast?.t ?? 0));
  // A modeled trunk is never sunk in the ground.
  const least = b.modeled === undefined ? -Infinity : restOf(b);
  const shoulderH = Math.max(
    least,
    heightOn(st.shoulderH, "shoulder", walk, fast) * H -
      0.12 * u * (st.shoulderH > 0.5 ? 1 : 0.3) +
      bob,
  );
  // Hind legs shorter than the fore slope the back down to the rump,
  // as a giraffe's does.
  const Hh = H * (b.hind ?? 1);
  const hipH = Math.max(
    least,
    heightOn(st.hipH, "hip", walk, fast) * Hh -
      0.22 * u * (st.hipH > 0.5 ? 1 : 0.2) +
      bob,
  );
  // The trunk lengthens as it is thrown out, and shortens as it gathers.
  const stretch = (fast?.stretch ?? 0) * (b.flex ?? 1);
  const longer = 0.5 * stretch * (0.45 - st.hipX * b.length);
  const shoulder: Vec = [0.45 - 0.06 * u + longer, ground + shoulderH];
  const hip: Vec = [st.hipX * b.length - 0.06 * u - longer, ground + hipH];
  // The head hangs lower with fear and lifts when alert; joints.head
  // swings it up about the shoulder, and a long neck carries it out.
  const raised: Vec = turn(
    scaledBy(
      [(0.46 - 0.1 * u) * b.neck, (0.66 - 0.36 * u + 0.1 * al) * b.neck],
      // Drawn in to eat from its forepaws.
      1 - (b.modeled?.low === true ? 0.3 : 0.22) * (st.eats ?? 0),
    ),
    (b.joints.head ?? 0) +
      (b.modeled === undefined ? 0 : b.modeled.rise - 55) -
      (fast?.neck ?? 0) -
      (walk?.neck ?? 0),
  );
  const grazing = st.graze ?? 0;
  // Let down to run, the head keeps its face ahead.
  const eats = st.eats ?? 0;
  const look = lookOf(b, grazing) + 0.4 * (fast?.neck ?? 0) - 20 * eats;
  const held: Vec = add(
    shoulder,
    grazing === 0 ? raised : lowered(b, raised, shoulder[1] - ground, grazing),
  );
  // A modeled head is never held in the ground.
  const head: Vec = isModeled(b)
    ? [held[0], Math.max(held[1], ground + 0.02 - headDepth(b, look))]
    : held;
  // Its back bends between the shoulders and the hips.
  const bend = (fast?.flex ?? 0) * (b.flex ?? 1);
  const stream = fast?.stream ?? 0;
  const { phase: wagPhase } = cycle(b.wag);
  const wag =
    b.wag === 0 ? 0 : 24 * libm.sin(2 * Math.PI * wagPhase) * (1 - 0.6 * u);
  const tailAngle =
    st.tail + lerp(0, 95, u) - 30 * al + wag - (b.joints.tail ?? 0);
  const earsBack =
    lerp(-6, 80, u) - 22 * al + (b.joints.ears ?? 0) + (fast?.ears ?? 0);
  // The tail, from the rump: a curve that curls a little.
  const tailRoot: Vec =
    b.modeled === undefined
      ? add(hip, [-0.32, 0.2])
      : dockOf(b, shoulder, hip, bend, fast?.t ?? 0);
  const T = b.tailLength;
  const tail: Vec[] =
    b.modeled !== undefined && b.tail === "hair"
      ? streamed(
          fallLine(
            tailRoot,
            1.15 * T,
            ground + 0.12,
            wag - (b.joints.tail ?? 0) + 40 * al - 10 * u,
          ),
          stream,
        )
      : b.tail === "paddle"
        ? paddleLine(tailRoot, T, ground, wag)
        : b.tail === "plume"
          ? plumeLine(
              tailRoot,
              T,
              // Up along the back, whatever the trunk's tilt, less as it
              // stands over steeply.
              0.35 * bodyOf(b, { shoulder, hip }).tilt +
                wag +
                (b.joints.tail ?? 0) -
                40 * u,
              Math.max(clamp(stream / 40), 0.85 * u),
            )
          : b.modeled !== undefined &&
              (b.tail === "brush" ||
                b.tail === "bush" ||
                (b.tail === "thin" && b.modeled.carriage !== 0))
            ? trailLine(
                tailRoot,
                0.78 * T,
                // Half as wide as it is drawn, a bush at its fullest.
                ground + (b.tail === "bush" ? 0.15 : 0.05) * b.tailWidth + 0.03,
                b.modeled.carriage * (1 - u) +
                  34 * al -
                  58 * u +
                  wag +
                  (b.joints.tail ?? 0) +
                  // Streaming, it is held level behind, up or down to it.
                  clamp(stream / 40) * (56 - b.modeled.carriage),
              )
            : b.tail === "hair"
              ? hairLine(tailRoot, tailAngle, T, ground)
              : b.tail === "curl"
                ? curlLine(tailRoot, tailAngle, T)
                : b.modeled !== undefined && HANGING.has(b.tail)
                  ? hangLine(
                      tailRoot,
                      T,
                      // A tuft hangs on past the end of its line.
                      ground + (b.tail === "tuft" ? 0.16 : 0),
                      wag - (b.joints.tail ?? 0) + stream,
                      u,
                      // Hung by its feet, its tail lies against it.
                      b.hang === true ? 0 : al,
                    )
                  : [
                      tailRoot,
                      add(tailRoot, turn([0.38 * T, 0], tailAngle)),
                      add(
                        tailRoot,
                        turn([0.7 * T, 0], tailAngle - 18 + 12 * u),
                      ),
                    ];
  return {
    st,
    fast,
    walk,
    bend,
    stretch,
    u,
    al,
    ground,
    shoulder,
    hip,
    head,
    // A long neck carries the head out and down, as a horse's or a
    // giraffe's is held, its face tipped toward the ground.
    look,
    earsBack,
    twitch: twitchOf(b),
    tail,
    tailRoot,
  };
}

/**
 * Where a modeled body's tail grows from: set high over the croup on
 * hooves, pads or toes; on paws, in line with the spine, inside the rump
 * however steeply the trunk is held to sit.
 */
function dockOf(
  b: Build,
  shoulder: Vec,
  hip: Vec,
  bend: number,
  running: number,
): Vec {
  const trunk = bodyOf(b, { shoulder, hip }, bend);
  if (b.feet !== "paws") {
    // A little farther in as the trunk stretches and thins in a run.
    return add(
      hip,
      turn(
        [-0.36 + 0.05 * running, 0.2 + 0.2 * b.girth - 0.03 * running],
        trunkTilt(trunk, -0.6),
      ),
    );
  }
  return trunkPoint(trunk, -0.92, 0.62);
}

/**
 * How far the face tips, in degrees, down less than 0: a long neck's
 * carriage and what joints.face adds, or turned to the ground to graze.
 */
function lookOf(b: Build, grazing: number): number {
  const carried =
    (b.modeled !== undefined
      ? -b.modeled.tilt
      : b.neck > 1
        ? -40 * Math.min(1, (b.neck - 1) * 1.5)
        : 0) - (b.joints.face ?? 0);
  return grazing === 0 ? carried : lerp(carried, GRAZING, grazing);
}

/** The face's angle with its mouth at the grass. */
const GRAZING = -62;

/**
 * The head, from the shoulder, swung down on its neck until the muzzle
 * is at the ground `drop` below, or as near as the neck reaches, `t` of
 * the way there.
 */
function lowered(b: Build, raised: Vec, drop: number, t: number): Vec {
  const L = Math.hypot(raised[0], raised[1]);
  const face = (b.head === "round" ? 0.62 : 0.4) * b.headSize * b.snout;
  const over = isModeled(b) ? 0.02 - headDepth(b, GRAZING) : 0.13 + 0.86 * face;
  const down = clamp((drop - over) / L, -0.5, 0.94);
  const from = libm.atan2(raised[1], raised[0]);
  const to = -libm.asin(down);
  const a = lerp(from, to, t);
  return [L * libm.cos(a), L * libm.sin(a)];
}

function scaledBy(v: Vec, k: number): Vec {
  return k === 1 ? v : [v[0] * k, v[1] * k];
}

/** The point `t` of the way from `a` to `b`. */
function mixed(a: Vec, b: Vec, t: number): Vec {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
}

/** The tails a modeled body lets hang, where a plain one holds them out. */
const HANGING: ReadonlySet<string> = new Set(["thin", "tuft", "stub"]);

/**
 * A tail hanging down the rump, its end clear of it: swung up and out as
 * the animal is alert or the tail wags, clamped down against it in fear,
 * and laid back along the ground where there is no room to hang.
 */
function hangLine(
  root: Vec,
  T: number,
  ground: number,
  swing: number,
  u: number,
  al: number,
): Vec[] {
  const a = 256 + 10 * u - 46 * al * (1 - u) - swing;
  const floor = ground + 0.1;
  const at = (l: number, b: number): Vec => {
    const p = add(root, turn([l * T, 0], b));
    return p[1] < floor ? [p[0] - 0.7 * (floor - p[1]), floor] : p;
  };
  return [root, at(0.14, a - 34), at(0.42, a - 8), at(0.72, a + 3)];
}

/** A short tail wound in one loop, as a pig's: out, over and round. */
function curlLine(root: Vec, angle: number, T: number): Vec[] {
  return Array.from({ length: 25 }, (_, i): Vec => {
    const t = i / 24;
    const a = 2 * Math.PI * (1.45 * t);
    const rad = 0.105 * T * libm.sin(Math.PI * Math.min(1, t * 1.15 + 0.12));
    const out = 0.3 * T * t;
    return add(
      root,
      turn([out + rad * libm.sin(a), rad * (libm.cos(a) - 1) * -1], angle),
    );
  });
}

/**
 * A horse's tail: out from the rump the way the tail points, then
 * falling in a long sweep toward the ground.
 */
function hairLine(root: Vec, angle: number, T: number, ground: number): Vec[] {
  const out = add(root, turn([0.22 * T, 0], angle));
  const fall = Math.max(0.3, out[1] - ground - 0.35) * Math.min(1, T);
  return [
    root,
    out,
    add(out, [-0.12 * T, -fall * 0.55]),
    add(out, [-0.08 * T, -fall]),
  ];
}

/** The short-legged skeleton for a build, facing right. */
function solveShort(b: Build) {
  const st = shortStance(b);
  const f = b.feeling;
  const u = f.unease;
  const al = f.alert * (1 - u);
  const ground = GROUND_SHORT;
  const shoulder = add(st.shoulder, [0, ground]);
  const hip = add([st.hip[0] * b.length, st.hip[1]], [0, ground]);
  const head = add(shoulder, st.head);
  const twitch = twitchOf(b);
  // Alert lifts the nose; fear ducks it.
  const look =
    st.look +
    4 * twitch +
    12 * al -
    10 * u +
    (b.joints.head ?? 0) -
    (b.joints.face ?? 0);
  const tailRoot = add(hip, turn([-0.34, 0.02], 0));
  const { phase: wagPhase } = cycle(b.wag);
  const wag = b.wag === 0 ? 0 : 20 * libm.sin(2 * Math.PI * wagPhase);
  const raise = (b.joints.tail ?? 0) + wag + 25 * al - 30 * u;
  const earsBack = lerp(-6, 80, u) - 22 * al + (b.joints.ears ?? 0);
  return {
    st,
    u,
    al,
    ground,
    shoulder,
    hip,
    head,
    look,
    earsBack,
    twitch,
    tail: shortTail(b, st, tailRoot, raise),
    tailRoot,
  };
}

/** A short build's tail, from the rump, curling as the pose has it. */
function shortTail(b: Build, st: ShortStance, root: Vec, raise: number): Vec[] {
  // A cubic from the rump that droops toward the ground, runs back
  // along it and lifts at the tip, swung up about its root by `raise`.
  const L = 1.25 * b.tailLength;
  const drop = (root[1] - (GROUND_SHORT + 0.03)) * st.droop;
  const c1: Vec = [root[0] - L * 0.25, root[1] - drop * 0.9];
  const c2: Vec = [root[0] - L * 0.55, root[1] - drop];
  const end: Vec = [root[0] - L * 0.92, root[1] - drop + st.curl];
  const pts: Vec[] = [];
  const n = 24;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const s = 1 - t;
    const q: Vec = [
      s * s * s * root[0] +
        3 * s * s * t * c1[0] +
        3 * s * t * t * c2[0] +
        t * t * t * end[0],
      s * s * s * root[1] +
        3 * s * s * t * c1[1] +
        3 * s * t * t * c2[1] +
        t * t * t * end[1],
    ];
    pts.push(add(root, turn([q[0] - root[0], q[1] - root[1]], -raise)));
  }
  return pts;
}

/** The skeleton, whichever the body plan. */
function solve(b: Build): Skeleton {
  return b.legs === "short" ? solveShort(b) : solveLong(b);
}

/**
 * The body between shoulder and hip: its middle, its half length and
 * half depth, and how far it tips, in degrees.
 */
function bodyOf(
  b: Build,
  r: Pick<Skeleton, "shoulder" | "hip">,
  bend = 0,
): { mid: Vec; rx: number; ry: number; tilt: number; bend?: number } {
  const { shoulder, hip } = r;
  const long = b.legs === "long";
  const mid: Vec = [
    (shoulder[0] + hip[0]) / 2,
    (shoulder[1] + hip[1]) / 2 + (long ? 0.2 : 0.04),
  ];
  const span = Math.hypot(shoulder[0] - hip[0], shoulder[1] - hip[1]);
  const tilt =
    (libm.atan2(shoulder[1] - hip[1], shoulder[0] - hip[0]) * 180) / Math.PI;
  if (bend !== 0) {
    // Arched, its middle stands above the line from shoulder to hip.
    const rx = span / 2 + 0.42;
    const over = (rx * (1 - libm.cos((bend * span) / 2 / rx))) / bend;
    return {
      mid: [mid[0], mid[1] + over],
      rx,
      ry: 0.42 * b.girth,
      tilt,
      bend,
    };
  }
  return long
    ? { mid, rx: span / 2 + 0.42, ry: 0.42 * b.girth, tilt }
    : { mid, rx: span / 2 + 0.3, ry: 0.27 * b.girth, tilt };
}

/**
 * Where a rider sits: on the top of the back, a little before its
 * middle, as a saddle sits behind the withers. A boxy back is flatter,
 * and so is higher there.
 */
function saddleOf(b: Build, r: Skeleton): Vec {
  const { mid, rx, ry, tilt } = bodyOf(b, r);
  const x = 0.16 * rx;
  const e = b.legs === "long" ? 2 + 4 * b.boxy : 2;
  const y = ry * libm.pow(1 - libm.pow(Math.abs(x / rx), e), 1 / e);
  return add(mid, turn([x, y], tilt));
}

// ----- Heads ----------------------------------------------------------------

/**
 * A head's frame: where its middle is, how it tilts, and its scale
 * against a dog's round head (radius 0.3) or a mouse's pointed one
 * (0.2).
 */
interface HeadFrame {
  readonly at: Vec;
  readonly look: number;
  readonly k: number;
}

function headFrame(b: Build, r: Skeleton): HeadFrame {
  // The round head is a dog's, the pointed one a mouse's; on the other
  // body plan each is scaled to fit, a mouse's head being two thirds
  // of a dog's.
  const k =
    b.head === "round"
      ? b.headSize * (b.legs === "short" ? 2 / 3 : 1)
      : b.headSize * (b.legs === "long" ? 1.5 : 1);
  return { at: r.head, look: r.look, k };
}

/** A point of a round head, from its middle, tilted and scaled. */
function roundPoint(h: HeadFrame, v: Vec): Vec {
  const s = scaled(v, h.k);
  return add(h.at, h.look === 0 ? s : turn(s, h.look));
}

/**
 * The coat's tones: `fur` for the body, head and neck, `near` for the
 * near legs and haunch, a step into light, and `far` for the far legs
 * and ear, a step into shade, so parts of one coat show apart by tone.
 */
interface Colors {
  readonly fur: string;
  readonly near: string;
  readonly far: string;
  readonly earFur: string;
}

function colorsOf(coat: string): Colors {
  const t: Tones = tonesOf(coat);
  return { fur: t.base, near: t.lit, far: t.shade, earFur: t.shade };
}

/** Whiskers a shade off the coat: paler on a dark one, so they show. */
function whiskerColor(coat: string): string {
  return isDark(coat) ? mix(coat, "#e8e0d4", 0.6) : mix(coat, "#7d7672", 0.6);
}

/**
 * A round head with a muzzle, as a dog's: the skull, the muzzle, a
 * mouth that opens into a pant, a nose, an eye that shows its white
 * with fear, a brow, and ears behind it or hanging over it.
 */
function roundHead(
  b: Build,
  r: Skeleton,
  h: HeadFrame,
  c: Colors,
  edge: number,
): { behind: Element[]; face: Element[]; over: Element[] } {
  const filled = painted(b.outline);
  const sn = b.snout;
  const deep = Math.sqrt(sn);
  const hp = (v: Vec): Vec => roundPoint(h, v);
  // A tipped head turns its round parts with it; a level one, a dog's,
  // is drawn without a turn at all.
  const tilt = h.look === 0 ? {} : { rotate: h.look };
  const { fur, earFur } = c;
  const u = r.u;
  const al = r.al;
  const behind: Element[] = [];
  const face: Element[] = [];
  const over: Element[] = [];
  const earRoot = hp([-0.15, 0.2]);
  const e = h.k * b.ear;
  if (b.ears === "pointy") {
    behind.push(
      polygon(
        [
          [-0.12 * e, 0],
          [0.02 * e, 0.36 * e],
          [0.13 * e, 0],
        ],
        {
          key: "ear",
          at: hp([-0.06, 0.16]),
          rotate: r.earsBack * 0.8 + h.look,
          ...filled(earFur),
        },
      ),
    );
  } else if (b.ears === "long") {
    // Two long, narrow ears standing up from the crown, round at the
    // tip, as a rabbit's: the far one darker, the near one pink inside.
    const blade = (k: number): Vec[] =>
      [
        [-0.055, 0],
        [-0.075, 0.18],
        [-0.05, 0.36],
        [0, 0.42],
        [0.05, 0.36],
        [0.07, 0.18],
        [0.05, 0],
      ].map(([x, y]) => [x! * e * k, y! * e * (0.5 + 0.5 * k)]);
    const lean = 18 + r.earsBack * 0.8 + h.look;
    behind.push(
      path(P.smooth(blade(1), true), {
        key: "earFar",
        at: hp([0.02, 0.24]),
        rotate: lean - 8,
        ...filled(toned(c.far, -0.04)),
      }),
      group({ key: "ear", at: hp([-0.1, 0.22]), rotate: lean }, [
        path(P.smooth(blade(1), true), { key: "outer", ...filled(earFur) }),
        path(P.smooth(blade(0.55), true), {
          key: "inner",
          at: [0, 0.03 * e],
          fill: mix(b.skin, earFur, 0.25),
          stroke: null,
        }),
      ]),
    );
  } else if (b.ears === "round") {
    // Two round ears on the crown, the far one darker.
    behind.push(
      circle(0.15 * e, {
        key: "earFar",
        at: hp([0.06, 0.26]),
        ...filled(toned(c.far, -0.04)),
      }),
      group({ key: "ear", at: hp([-0.12, 0.25]), rotate: -(r.earsBack + 6) }, [
        circle(0.15 * e, { key: "outer", ...filled(earFur) }),
        circle(0.09 * e, {
          key: "inner",
          fill: b.skin,
          stroke: null,
        }),
      ]),
    );
  }
  // A deep jaw joins the skull and the muzzle into one long head, its
  // nose line straight from brow to muzzle, as a horse's or a cow's.
  const jawLine = (inset: number): Vec[] => {
    const J = b.jaw - 1;
    const my = 0.16 * deep * b.muzzle;
    return [
      [-0.24 + inset, 0.12],
      [-0.27 + inset, -0.08 - 0.1 * J],
      [-0.05, -0.22 - 0.16 * J + inset],
      [0.33 * sn, -0.09 - my * 0.92 + inset],
      [0.33 * sn, -0.09 + my * 0.9 - inset],
      [0.15, 0.27 - inset],
    ].map((v) => hp(v as [number, number]));
  };
  if (b.jaw > 1) {
    face.push(path(P.smooth(jawLine(0), true), { key: "jaw", ...filled(fur) }));
  }
  face.push(circle(0.3 * h.k, { key: "head", at: h.at, ...filled(fur) }));
  if (b.jaw > 1) {
    // Over the skull's outline where the jaw takes it in.
    face.push(
      path(P.smooth(jawLine(0.02), true), {
        key: "jawFill",
        fill: fur,
        stroke: null,
      }),
    );
  }
  const shaped = SHAPED_HORNS.has(b.horns)
    ? drawHorns(
        b.horns,
        hp,
        h.k,
        1,
        // Along the top of the snout's oval, from the brow to the nose.
        (t) => [lerp(0.16, 0.56 * sn, t), lerp(0.2, 0.05 * deep, t)],
        b.outline,
      )
    : null;
  if (shaped !== null) {
    behind.push(...shaped.behind);
    over.push(group({ key: "horns" }, shaped.over));
  } else if (b.horns !== "none") {
    face.push(horns(b, h));
  }
  if (b.trunk === true) {
    face.push(...trunkOf(b, r, h, c));
  } else {
    face.push(
      ellipse(0.27 * h.k * sn, 0.16 * h.k * deep * b.muzzle, {
        key: "snout",
        ...tilt,
        at: hp([0.33 * sn, -0.09]),
        ...filled(b.muzzleColor ?? fur),
      }),
    );
    face.push(
      ellipse(0.24 * h.k * sn, 0.13 * h.k * deep * b.muzzle, {
        key: "snoutFill",
        ...tilt,
        at: hp([0.24 * sn, -0.06]),
        fill: b.muzzleColor ?? fur,
        stroke: null,
      }),
    );
  }
  if (b.markings === "bands") {
    // A zebra's face is banded too, across its length, its muzzle
    // as well.
    const sn0 = 0.33 * sn;
    face.push(
      group(
        {
          key: "headMarkings",
          clip:
            b.jaw > 1
              ? P.smooth(jawLine(0.02), true)
              : P.circle(h.at[0], h.at[1], 0.3 * h.k),
        },
        wholeCoat(
          b,
          (u, v) => hp([lerp(-0.3, sn0 + 0.05, (u + 1) / 2), v * 0.3]),
          (sn0 + 0.35) * h.k,
          0.6 * h.k,
          "head",
        ),
      ),
    );
  }
  // The mouth: a line under the snout, opening into a pant; under a
  // trunk, a short one beneath its root.
  const ms = b.trunk === true ? MOUTH_UNDER_TRUNK : sn;
  const pant = b.feeling.pant * (1 - u);
  const soft = (b.content ?? 0) * (1 - u);
  const { phase } = cycle(b.lick);
  const flick =
    b.lick > 0 && phase < 0.4 ? libm.sin((Math.PI * phase) / 0.4) : 0;
  // At ease, the back of the mouth turns up. On a long snout the
  // mouth stays at the muzzle's end, as long as a dog's and no longer:
  // a horse's or a giraffe's lips meet far forward of the eye.
  const corner = hp([
    ms > 1 ? 0.54 * ms - 0.4 : 0.14 * ms,
    -0.17 + 0.05 * soft,
  ]);
  const lip = hp([0.54 * ms, -0.18]);
  if (pant > 0.05) {
    const jaw = hp([0.5 * ms, -0.2 - 0.16 * pant]);
    face.push(
      polygon([corner, lip, jaw], {
        key: "mouthOpen",
        fill: "#5e2a2c",
        stroke: inkOn(fur),
        width: edge,
      }),
      curve(
        [
          hp([0.28 * ms, -0.2]),
          hp([0.42 * ms, -0.3 - 0.18 * pant]),
          hp([0.36 * ms, -0.42 - 0.22 * pant]),
        ],
        { key: "tongue", color: TONGUE, width: 0.11 * h.k },
      ),
    );
  }
  if (flick > 0.03) {
    face.push(
      curve(
        [
          hp([0.42 * ms, -0.18]),
          hp([(0.58 + 0.12 * flick) * ms, -0.16 + 0.06 * flick]),
          hp([(0.56 + 0.18 * flick) * ms, -0.1 + 0.26 * flick]),
        ],
        { key: "lickTongue", color: TONGUE, width: 0.09 * h.k },
      ),
    );
  }
  face.push(
    curve(
      [
        lip,
        hp([ms > 1 ? 0.54 * ms - 0.16 : 0.38 * ms, -0.2 + 0.03 * u]),
        corner,
      ],
      {
        key: "mouth",
        color: DARK,
        width: 0.03 * h.k,
      },
    ),
  );
  const tw = r.twitch;
  face.push(
    ...(b.trunk === true
      ? []
      : [
          ellipse(0.075 * h.k, 0.058 * h.k, {
            key: "nose",
            ...tilt,
            at: hp([0.6 * sn - 0.06 * (sn - 1), -0.02 + 0.012 * tw]),
            fill: NOSE,
            // It caps the snout, so an outline given the animal rings it too.
            ...(b.outline === undefined
              ? { stroke: null }
              : { stroke: b.outline, width: 0, pen: INTERIOR }),
          }),
        ]),
  );
  if (b.whiskers && b.trunk !== true) {
    face.push(
      whiskersAt(hp([0.5 * sn, -0.1]), h.k, h.look, tw, whiskerColor(fur)),
    );
  }
  // The eye: fear shows its whites as it looks away.
  const eyeAt = hp([0.13, 0.07]);
  const white = clamp((u - 0.4) * 2.2);
  if (white > 0.02) {
    face.push(
      ellipse(0.075 * h.k, 0.058 * h.k, {
        key: "eyeWhite",
        ...tilt,
        at: eyeAt,
        fill: SCLERA,
        stroke: inkOn(fur),
        width: 0.015,
        opacity: white,
      }),
    );
  }
  // At ease, the eye softens toward closed, and happy, it shuts in a
  // smile, an arc bowed up.
  const open = clamp(b.eyes) * (1 - 0.8 * soft);
  const beaming = soft > 0.7 && b.eyes > 0.3;
  const lookAway = 0.035 * white * h.k;
  const pupil = add(eyeAt, [0.015 * h.k - lookAway, 0]);
  face.push(
    beaming
      ? curve(
          [
            add(pupil, [-0.055 * h.k, -0.012 * h.k]),
            add(pupil, [0, 0.032 * h.k]),
            add(pupil, [0.055 * h.k, -0.012 * h.k]),
          ],
          // Pale on a dark coat, where a dark line would not show.
          {
            key: "eye",
            color: isDark(fur) ? whiskerColor(fur) : DARK,
            width: 0.03 * h.k,
          },
        )
      : open >= 1
        ? circle(0.05 * h.k, {
            key: "eye",
            at: pupil,
            fill: DARK,
            stroke: null,
          })
        : ellipse(0.05 * h.k, 0.05 * h.k * Math.max(0.1, open), {
            key: "eye",
            at: pupil,
            fill: DARK,
            stroke: null,
          }),
  );
  if (open > 0.4 && !beaming) {
    face.push(
      circle(0.016 * h.k, {
        key: "glint",
        at: add(eyeAt, [0.03 * h.k - lookAway, 0.018 * h.k * open]),
        fill: SCLERA,
        stroke: null,
      }),
    );
  }
  const brow = 0.05 * u - 0.03 * al;
  face.push(
    line(
      add(eyeAt, [-0.09 * h.k, (0.1 + brow) * h.k]),
      add(eyeAt, [0.07 * h.k, (0.1 - brow * 0.4) * h.k]),
      {
        key: "brow",
        color: inkOn(fur),
        width: 0.03 * h.k,
      },
    ),
  );
  if (b.tears === true) {
    // From the eye's front corner down the side of the muzzle to the
    // mouth.
    face.push(
      curve(
        [
          add(eyeAt, [0.04 * h.k, -0.04 * h.k]),
          hp([0.24 * sn, -0.1]),
          hp([0.36 * sn, -0.19]),
        ],
        { key: "tears", color: b.accent, width: 0.035 * h.k },
      ),
    );
  }
  if (b.ears === "fan") {
    over.push(fanEar(b, r, h, c));
  }
  if (b.ears === "floppy") {
    over.push(
      group({ key: "ear", at: earRoot, rotate: h.look - r.earsBack }, [
        ellipse(0.1 * e, 0.22 * e, {
          key: "flap",
          at: [0, -0.17 * e],
          ...filled(earFur),
        }),
      ]),
    );
  }
  return { behind, face, over };
}

/** Three whiskers each side of the muzzle, twitching with a sniff. */
function whiskersAt(
  root: Vec,
  k: number,
  look: number,
  tw: number,
  color: string,
): Element {
  const out: Element[] = [];
  for (const [i, a] of [14, 0, -14].entries()) {
    out.push(
      curve(
        [
          root,
          add(root, turn([0.24 * k, 0], look + a + 6 * tw)),
          add(root, turn([0.45 * k, 0.015 * k], look + a + 10 * tw)),
        ],
        // Drawn with a pen, so they stay whiskers at any size.
        { key: `w${i}`, color, width: 0, pen: 0.018 },
      ),
    );
  }
  return group({ key: "whiskers" }, out);
}

/** The horns drawHorns draws, on either head. */
const SHAPED_HORNS: ReadonlySet<string> = new Set([
  "spiral",
  "scimitar",
  "nasal",
  "nasals",
]);

/** Horns on the crown: short and rising, or curled round as a ram's. */
function horns(b: Build, h: HeadFrame): Element {
  const hp = (v: Vec): Vec => roundPoint(h, v);
  const k = h.k;
  if (b.horns === "curved") {
    // A spiral from the crown back and round beside the ear.
    const center: Vec = [-0.1, 0.06];
    const pts: Vec[] = [];
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      const a = ((100 + 330 * t) * Math.PI) / 180;
      const rad = 0.22 * (1 - 0.55 * t);
      pts.push(
        hp([center[0] + rad * libm.cos(a), center[1] + rad * libm.sin(a)]),
      );
    }
    return path(P.smooth(ribbon(pts, [0.13 * k, 0.09 * k, 0.03 * k]), true), {
      key: "horns",
      ...painted(b.outline)(HORN),
    });
  }
  if (b.horns === "ossicones") {
    // Two short columns of the coat's own skin, each tufted dark, as a
    // giraffe's.
    return group(
      { key: "horns" },
      [
        { key: "hornFar", base: [0.04, 0.24] as Vec, lean: -2, tone: -0.12 },
        { key: "horn", base: [-0.1, 0.26] as Vec, lean: -14, tone: 0 },
      ].map(({ key, base, lean, tone }) => {
        const at = hp(base);
        const top = add(at, turn([0, 0.3 * k], lean + h.look));
        return group({ key }, [
          path(P.smooth(ribbon([at, top], [0.075 * k, 0.06 * k]), true), {
            key: "column",
            ...painted(b.outline)(toned(b.coat, tone)),
          }),
          circle(0.045 * k, {
            key: "tuft",
            at: top,
            ...painted(b.outline)(toned(b.accent, tone)),
          }),
        ]);
      }),
    );
  }
  const pair = [
    { key: "hornFar", base: [0.02, 0.24] as Vec, lean: 8 },
    { key: "horn", base: [-0.1, 0.26] as Vec, lean: -6 },
  ];
  return group(
    { key: "horns" },
    pair.map(({ key, base, lean }) => {
      const at = hp(base);
      const pts: Vec[] = [
        at,
        add(at, turn([0.07 * k, 0.17 * k], lean)),
        add(at, turn([0.2 * k, 0.27 * k], lean)),
      ];
      return path(
        P.smooth(ribbon(pts, [0.09 * k, 0.055 * k, 0.014 * k]), true),
        {
          key,
          ...painted(b.outline)(key === "hornFar" ? tonesOf(HORN).shade : HORN),
        },
      );
    }),
  );
}

/** Where a mouth sits under a trunk, as a share of a muzzle's length. */
const MOUTH_UNDER_TRUNK = 0.45;

/**
 * A trunk hanging from the face toward the ground, as an elephant's:
 * from its root it bends down and hangs, `snout` saying how far toward
 * the ground it reaches; alert, it curls forward, afraid, it tucks
 * back, and a sniff swings its tip. Tusks, given, come from beside its
 * root, the far one in shade behind it.
 */
function trunkPoints(b: Build, r: Skeleton, h: HeadFrame): Vec[] {
  const hp = (v: Vec): Vec => roundPoint(h, v);
  const k = h.k;
  const p0 = hp([0.16, 0.04]);
  const p1 = hp([0.42, -0.14]);
  // At 1 its tip hangs a little above the ground.
  const drop = Math.max(0.2, (h.at[1] - r.ground) * 0.86 * b.snout - 0.06);
  const hang: Vec[] = [
    [p1[0] + 0.07 * k, h.at[1] - 0.45 * drop],
    [p1[0] + 0.05 * k, h.at[1] - 0.8 * drop],
    [p1[0] + 0.13 * k, h.at[1] - drop],
  ];
  const swing = 64 * r.al - 18 * r.u + 6 * r.twitch;
  return [
    p0,
    p1,
    ...hang.map((p) => add(p1, turn([p[0] - p1[0], p[1] - p1[1]], swing))),
  ];
}

function trunkOf(b: Build, r: Skeleton, h: HeadFrame, c: Colors): Element[] {
  const filled = painted(b.outline);
  const k = h.k;
  const pts = sampled(trunkPoints(b, r, h));
  const out: Element[] = [];
  const tusk = (key: string, root: Vec, color: string): Element => {
    const hp = (v: Vec): Vec => roundPoint(h, v);
    const line = [
      hp(root),
      hp([root[0] + 0.24, root[1] - 0.3]),
      hp([root[0] + 0.46, root[1] - 0.3]),
      hp([root[0] + 0.6, root[1] - 0.14]),
    ];
    return path(
      P.smooth(ribbon(line, [0.1 * k, 0.085 * k, 0.05 * k, 0.012 * k]), true),
      {
        key,
        ...filled(color),
      },
    );
  };
  if (b.tusks === true) {
    out.push(tusk("tuskFar", [0.24, -0.12], tonesOf(HORN).shade));
  }
  out.push(
    path(
      P.smooth(
        ribbon(pts, [0.3 * k, 0.22 * k, 0.15 * k, 0.11 * k, 0.09 * k]),
        true,
      ),
      {
        key: "trunk",
        ...filled(c.fur),
      },
    ),
  );
  // Creases across it, in a step of shade.
  const creases: Vec[][] = [];
  for (let i = 3; i < pts.length - 2; i += 2) {
    const a = pts[i - 1]!;
    const z = pts[i + 1]!;
    const m = pts[i]!;
    const d = Math.hypot(z[0] - a[0], z[1] - a[1]) || 1;
    const n: Vec = [-(z[1] - a[1]) / d, (z[0] - a[0]) / d];
    const w = 0.045 * k * (1 - (0.5 * i) / pts.length);
    creases.push([
      [m[0] + n[0] * w, m[1] + n[1] * w],
      [m[0] - n[0] * w, m[1] - n[1] * w],
    ]);
  }
  out.push(
    path(
      creases.flatMap((l) => P.polyline(l)),
      { key: "trunkCreases", color: c.far, width: 0.016 * k, cap: "round" },
    ),
  );
  if (b.tusks === true) {
    out.push(group({ key: "tusks" }, [tusk("tusk", [0.16, -0.16], HORN)]));
  }
  return out;
}

/**
 * A great flap of an ear over the side of the head and neck, as an
 * elephant's, its front edge behind the eye: pressed back when afraid,
 * held out wider when alert.
 */
function fanEar(b: Build, r: Skeleton, h: HeadFrame, c: Colors): Element {
  const e = h.k * b.ear;
  const shape: Vec[] = [
    [0.02, 0.02],
    [-0.14, 0.12],
    [-0.46, 0.1],
    [-0.72, -0.12],
    [-0.74, -0.5],
    [-0.56, -0.84],
    [-0.34, -0.98],
    [-0.2, -0.82],
    [-0.1, -0.52],
    [0.02, -0.22],
  ];
  const spread = 1 + 0.15 * r.al;
  const at = roundPoint(h, [-0.04, 0.24]);
  const outer = shape.map(([x, y]): Vec => [x * e * spread, y * e]);
  const inner = shape.map(([x, y]): Vec => [
    (x * 0.8 - 0.02) * e * spread,
    (y * 0.84 - 0.04) * e,
  ]);
  return group({ key: "ear", at, rotate: h.look - 0.4 * r.earsBack }, [
    path(P.smooth(outer, true), {
      key: "outer",
      ...painted(b.outline)(c.earFur),
    }),
    path(P.smooth(inner, true), {
      key: "inner",
      fill: toned(c.earFur, 0.05),
      stroke: null,
    }),
  ]);
}

/** Where a fan ear's middle is drawn. */
function fanEarMiddle(b: Build, r: Skeleton, h: HeadFrame): Vec {
  const e = h.k * b.ear * (1 + 0.15 * r.al);
  return add(
    roundPoint(h, [-0.04, 0.24]),
    turn([-0.36 * e, -0.42 * h.k * b.ear], h.look - 0.4 * r.earsBack),
  );
}

/**
 * A pointed head, as a mouse's: a rounded wedge to the nose, a bead of
 * an eye and whiskers, drawn in its own frame and tilted whole.
 */
function pointedHead(
  b: Build,
  r: Skeleton,
  h: HeadFrame,
  c: Colors,
  edge: number,
): Element {
  const filled = painted(b.outline);
  const K = h.k;
  const unit = b.legs === "long" ? 1.5 : 1;
  const R = 0.2 * K;
  const s = 0.36 * K * b.snout;
  const coat = c.fur;
  const headPath = P.smooth(
    [
      [-R * 1.05, 0.02],
      [-R * 0.55, R * 0.92],
      [R * 0.45, R * 0.78],
      [s * 0.8, R * 0.28],
      [s, 0],
      [s * 0.82, -R * 0.32],
      [R * 0.2, -R * 0.78],
      [-R * 0.7, -R * 0.75],
    ],
    true,
  );
  const ear = 0.19 * b.ear * unit;
  const back = r.earsBack + 6;
  const parts: Element[] = [];
  if (b.ears === "round") {
    parts.push(
      group({ key: "earFar", at: [-R * 0.05, R * 0.85], rotate: 10 - back }, [
        circle(ear * 0.92, { key: "outer", ...filled(c.far) }),
      ]),
    );
  } else if (b.ears === "pointy") {
    parts.push(
      polygon(
        [
          [-0.5 * ear, 0],
          [0.05 * ear, 1.6 * ear],
          [0.55 * ear, 0],
        ],
        {
          key: "ear",
          at: [-R * 0.35, R * 0.62],
          rotate: back * 0.8 + 10,
          ...filled(c.earFur),
        },
      ),
    );
  }
  if (b.horns !== "none") {
    parts.push(horns(b, { at: [-0.1 * R, 0], look: 0, k: R / 0.3 }));
  }
  parts.push(path(headPath, { key: "skull", ...filled(coat) }));
  if (b.ears === "round") {
    parts.push(
      group({ key: "ear", at: [-R * 0.45, R * 0.82], rotate: -8 - back }, [
        ellipse(ear, ear * 1.05, { key: "outer", ...filled(coat) }),
        ellipse(ear * 0.62, ear * 0.68, {
          key: "inner",
          at: [ear * 0.08, -ear * 0.05],
          fill: b.skin,
          stroke: null,
        }),
      ]),
    );
  }
  const open = Math.max(
    0.1,
    clamp(b.eyes) * (1 - 0.8 * (b.content ?? 0) * (1 - r.u)),
  );
  const white = clamp((r.u - 0.4) * 2.2);
  const eyeParts: Element[] = [];
  if (white > 0.02) {
    eyeParts.push(
      ellipse(0.07 * K, 0.06 * K * open, {
        key: "white",
        fill: SCLERA,
        stroke: inkOn(coat),
        width: 0.012 * unit,
        opacity: white,
      }),
    );
  }
  eyeParts.push(
    ellipse(0.042 * K, 0.046 * K * open, {
      key: "ball",
      fill: DARK_SHORT,
      stroke: null,
    }),
  );
  if (open > 0.4) {
    eyeParts.push(
      circle(0.013 * unit, {
        key: "glint",
        at: [0.014 * unit, 0.016 * open * unit],
        fill: SCLERA,
        stroke: null,
      }),
    );
  }
  parts.push(group({ key: "eye", at: [s * 0.32, R * 0.28] }, eyeParts));
  // The nose and whiskers twitch with each sniff.
  const tw = r.twitch;
  parts.push(
    circle(0.04 * K, {
      key: "nose",
      at: [s + 0.005 * unit, (0.005 + 0.012 * tw) * unit],
      ...filled(b.skin),
    }),
  );
  if (b.whiskers) {
    const whiskers: Element[] = [];
    for (const [i, a] of [14, 0, -14].entries()) {
      const root: Vec = [s * 0.82, -0.01 * unit];
      whiskers.push(
        curve(
          [
            root,
            add(root, turn([0.16 * unit, 0], a + 6 * tw)),
            add(root, turn([0.3 * unit, 0.01 * unit], a + 10 * tw)),
          ],
          {
            key: `w${i}`,
            color: whiskerColor(coat),
            width: 0,
            pen: 0.012 * unit,
          },
        ),
      );
    }
    parts.push(group({ key: "whiskers" }, whiskers));
  }
  if (b.ears === "floppy") {
    parts.push(
      group(
        { key: "ear", at: [-R * 0.5, R * 0.6], rotate: -(r.earsBack + 6) },
        [
          ellipse(0.5 * ear, 1.1 * ear, {
            key: "flap",
            at: [0, -0.85 * ear],
            ...filled(c.earFur),
          }),
        ],
      ),
    );
  }
  return group({ key: "head", at: h.at, rotate: h.look }, parts);
}

// ----- Bodies, tails, legs and coats ----------------------------------------

/**
 * How far inside a body's edge its markings stop: at the edge, or
 * inside the line an outline draws there.
 */
function insetOf(b: Build): number {
  return b.outline === undefined ? 0 : INTERIOR / 2;
}

/** Markings and a pale belly, clipped to a body's outline in its frame. */
function coatPattern(
  b: Build,
  rx: number,
  ry: number,
  clip: P.Path = P.ellipse(0, 0, rx - insetOf(b), ry - insetOf(b)),
): Element[] {
  const out: Element[] = [];
  if (b.legs === "long" && b.belly !== null) {
    out.push(
      ellipse(rx * 0.8, ry * 0.42, {
        key: "belly",
        at: [rx * 0.05, -ry * 0.86],
        fill: b.belly,
        stroke: null,
      }),
    );
  }
  if (b.markings === "spots") {
    const spots: readonly [number, number, number, number][] = [
      [-0.62, 0.32, 0.26, 20],
      [-0.1, 0.5, 0.22, -15],
      [0.42, 0.1, 0.2, 35],
      [-0.3, -0.35, 0.18, 0],
      [0.15, -0.2, 0.14, 60],
      [-0.86, -0.18, 0.15, -30],
    ];
    spots.forEach(([x, y, size, angle], i) => {
      out.push(
        ellipse(size * rx, size * rx * 0.72, {
          key: `spot${i}`,
          at: [x * rx, y * ry],
          rotate: angle,
          fill: b.accent,
          stroke: null,
        }),
      );
    });
  } else if (b.markings !== "none" && b.markings !== "stripes") {
    out.push(...wholeCoat(b, (u, v) => [u * rx, v * ry], 2 * rx, 2 * ry));
  } else if (b.markings === "stripes") {
    for (let i = 0; i < 7; i++) {
      const x = rx * (-0.85 + (i * 1.5) / 6);
      const w = Math.min(0.09, rx * 0.06);
      out.push(
        path(
          P.smooth(
            ribbon(
              [
                [x - 0.04, ry * 1.05],
                [x + 0.02, ry * 0.4],
                [x - 0.02, -ry * 0.25],
              ],
              [w * 1.4, w, 0],
            ),
            true,
          ),
          { key: `stripe${i}`, fill: b.accent, stroke: null },
        ),
      );
    }
  }
  return out.length === 0 ? [] : [group({ key: "coat", clip }, out)];
}

/**
 * A coat patterned all over, its marks laid out on a patch of the coat
 * `w` long and `h` deep, `at` taking (u, v), each from -1 to 1, to the
 * patch's own frame:
 * - dots, small round spots strewn evenly, as a cheetah's;
 * - patches, angular blotches parted by narrow lines of the coat, as a
 *   giraffe's;
 * - bands, stripes across the patch, as a zebra's.
 * The neck, the haunch and the legs take the same coat.
 */
function wholeCoat(
  b: Build,
  at: (u: number, v: number) => Vec,
  w: number,
  h: number,
  key = "",
): Element[] {
  const out: Element[] = [];
  if (b.markings === "dots") {
    // Strewn by the plastic number's pairs, about 0.09 apart.
    const size = 0.034;
    const n = Math.max(3, Math.round((w * h) / (0.11 * 0.11)));
    const g = 1.324717957244746;
    for (let i = 0; i < n; i++) {
      const u = (((i + 0.5) / g) % 1) * 2 - 1;
      const v = (((i + 0.5) / (g * g)) % 1) * 2 - 1;
      out.push(
        ellipse(size, size * 0.85, {
          key: `${key}dot${i}`,
          at: at(u, v),
          fill: b.accent,
          stroke: null,
        }),
      );
    }
  } else if (b.markings === "patches") {
    // Cells in staggered rows, each a blotch of six corners a little
    // off round, so the lines between read as a net.
    const cell = 0.3;
    const cols = Math.max(1, Math.round(w / cell));
    const rows = Math.max(1, Math.round(h / (cell * 0.87)));
    let i = 0;
    for (let row = 0; row <= rows; row++) {
      for (let col = 0; col <= cols; col++) {
        const u = ((col + (row % 2) * 0.5) / cols) * 2 - 1;
        const v = (row / rows) * 2 - 1;
        const c = at(u, v);
        const R = 0.5 * Math.min(w / cols, (h / rows) * 1.15) * 0.96;
        const pts: Vec[] = Array.from({ length: 6 }, (_, q) => {
          const a = (Math.PI / 3) * q + 0.3 + 0.5 * libm.sin(i * 2.1);
          const rr = R * (0.86 + 0.14 * libm.sin(i * 1.7 + q * 2.3));
          return [c[0] + rr * libm.cos(a), c[1] + rr * libm.sin(a)];
        });
        out.push(
          polygon(pts, {
            key: `${key}patch${i++}`,
            fill: b.accent,
            stroke: null,
          }),
        );
      }
    }
  } else if (b.markings === "bands") {
    // Stripes across the patch, as wide as the gaps between them.
    const n = Math.max(2, Math.round(w / 0.17));
    for (let i = 0; i < n; i++) {
      const u = ((i + 0.5) / n) * 2 - 1;
      const half = (0.5 * w) / n / 2;
      const line = [-1.15, -0.4, 0.4, 1.15].map((v, j): Vec =>
        at(u + (j % 2 === 0 ? 0 : 0.04), v),
      );
      out.push(
        path(
          P.smooth(
            ribbon(line, [half * 2, half * 2.2, half * 2.2, half * 1.4]),
            true,
          ),
          {
            key: `${key}band${i}`,
            fill: b.accent,
            stroke: null,
          },
        ),
      );
    }
  }
  return out;
}

/** Whether a build's coat is patterned over its neck, haunch and legs. */
function patternedAllOver(b: Build): boolean {
  return (
    b.markings === "dots" || b.markings === "patches" || b.markings === "bands"
  );
}

/**
 * The tail along its centerline: a furry brush of even width, a bare
 * thin taper, a thin tail ending in a tuft, a fall of hair, or a stub.
 */
function drawTail(b: Build, r: Skeleton, coat: string, edge: number): Element {
  const filled = painted(b.outline);
  const pts = r.tail;
  const long = b.legs === "long";
  const width = (long ? 0.15 : 0.06) * b.tailWidth;
  if (b.tail === "paddle") {
    return drawPaddle(pts, width, b.tailTip ?? b.accent, coat, b.outline);
  }
  if (b.modeled !== undefined && ["brush", "bush", "hair"].includes(b.tail)) {
    return drawBrush(b, pts, width);
  }
  // The end of the tail in its own color, over the rest: the last part
  // of its line, as wide there as the tail is.
  const tipped = (
    line: readonly Vec[],
    widths: readonly number[],
  ): Element[] => {
    if (b.tailTip === undefined) {
      return [];
    }
    const from = Math.floor((line.length - 1) * (1 - TAIL_TIP));
    const k = from / (line.length - 1);
    return [
      path(
        P.smooth(
          ribbon(line.slice(from), (t: number) =>
            widthAtList(widths, k + (1 - k) * t),
          ),
          true,
        ),
        { key: "tailTip", ...filled(b.tailTip) },
      ),
    ];
  };
  switch (b.tail) {
    case "none":
      return group({ key: "noTail" }, []);
    case "plume":
      return drawBrush(b, pts, width);
    case "brush":
      return group({ key: "tail" }, [
        ...(b.outline === undefined
          ? []
          : [
              curve(pts, {
                key: "tailEdge",
                color: b.outline,
                width,
                pen: INTERIOR,
              }),
            ]),
        curve(pts, { key: "tailFill", color: coat, width }),
        ...tipped(sampled(pts), [width, width]),
      ]);
    case "bush": {
      // A full tail, as a fox's: slim at the root, widest past its
      // middle, coming to a soft point.
      const line = long ? sampled(pts) : pts;
      const w = width * 1.25;
      const widths = [w * 0.45, w * 1.2, w * 1.55, w * 1.25, w * 0.1];
      return group({ key: "tail" }, [
        path(P.smooth(ribbon(line, widths), true), {
          key: "tailFill",
          ...filled(coat),
        }),
        ...tipped(line, widths),
      ]);
    }
    case "flag":
      // Short and held up, tapered from a broad root.
      return path(
        P.smooth(
          ribbon(
            [
              pts[0]!,
              mixed(pts[0]!, pts[1]!, 0.6),
              mixed(pts[0]!, pts[2]!, 0.55),
            ],
            [1.1 * width, 1.2 * width, 0.2 * width],
          ),
          true,
        ),
        { key: "tail", ...filled(b.accent) },
      );
    case "curl":
      return path(
        P.smooth(
          ribbon(pts, [0.46 * width, 0.42 * width, 0.36 * width, 0.05 * width]),
          true,
        ),
        { key: "tail", ...filled(coat) },
      );
    case "thin": {
      // The long build's three points make a short curve; sample it so
      // the taper follows the bend.
      const line = long ? sampled(pts) : pts;
      const w = long ? width * 0.55 : width;
      return path(P.smooth(ribbon(line, [w, w * 0.7, 0.008]), true), {
        key: "tail",
        // Bare skin on a low body, as on a rat's.
        ...filled(
          long && b.modeled?.low !== true ? coat : mix(b.skin, coat, 0.35),
        ),
      });
    }
    case "tuft": {
      const line = long ? sampled(pts) : pts;
      const w = width * (long ? 0.4 : 0.9);
      const tip = line[line.length - 1]!;
      const before = line[line.length - 2]!;
      const angle =
        (libm.atan2(tip[1] - before[1], tip[0] - before[0]) * 180) / Math.PI;
      return group({ key: "tail" }, [
        path(P.smooth(ribbon(line, [w, w * 0.8, w * 0.6]), true), {
          key: "stalk",
          ...filled(coat),
        }),
        group({ key: "tuft", at: tip, rotate: angle }, [
          path(
            P.smooth(
              [
                [-0.02, 0],
                [0.06, w * 1.6],
                [0.2 * (long ? 1 : 0.5), w * 0.5],
                [0.24 * (long ? 1 : 0.5), 0],
                [0.2 * (long ? 1 : 0.5), -w * 0.5],
                [0.06, -w * 1.6],
              ],
              true,
            ),
            {
              key: "hair",
              ...filled(
                (b.modeled === undefined ? undefined : b.tailTip) ?? b.accent,
              ),
            },
          ),
        ]),
      ]);
    }
    case "hair": {
      const line = sampled(pts);
      const w = width * 1.2;
      return group({ key: "tail" }, [
        path(P.smooth(ribbon(line, [w * 0.6, w * 1.5, w * 1.1, 0.02]), true), {
          key: "hair",
          ...filled(b.accent),
        }),
        ...[-1, 1].map((side, i) =>
          curve(
            line
              .slice(2)
              .map((q, j): Vec => [
                q[0] + side * 0.025 * (j / line.length),
                q[1],
              ]),
            {
              key: `strand${i}`,
              color: inkOn(b.accent),
              width: 0,
              pen: edge * 0.8,
            },
          ),
        ),
      ]);
    }
    case "stub": {
      if (b.modeled !== undefined && b.modeled.carriage > 0) {
        // A puff held up against the rump, as a rabbit's.
        const R = 0.17 * b.tailLength;
        const a =
          ((230 - b.modeled.carriage + bodyOf(b, r).tilt) * Math.PI) / 180;
        return path(
          woolly(
            Array.from({ length: 10 }, (_, i): Vec => {
              const t = (i / 10) * 2 * Math.PI;
              return [
                r.tailRoot[0] + R * (0.8 * libm.cos(a) + libm.cos(t)),
                r.tailRoot[1] + R * (0.8 * libm.sin(a) + 0.85 * libm.sin(t)),
              ];
            }),
            0.09,
            0.03,
          ),
          { key: "tail", ...filled(b.accent) },
        );
      }
      if (b.modeled !== undefined) {
        // A short flat tail hanging against the rump.
        return path(
          P.smooth(
            ribbon(sampled(pts).slice(0, -4), [
              0.9 * width,
              1.3 * width,
              1.1 * width,
              0.15 * width,
            ]),
            true,
          ),
          { key: "tail", ...filled(b.modeled.fleece ?? coat) },
        );
      }
      const { dir, len } = stubOf(b, r);
      return ellipse(len, len * 0.7, {
        key: "tail",
        at: add(r.tailRoot, [
          libm.cos(dir) * len * 0.5,
          libm.sin(dir) * len * 0.5,
        ]),
        rotate: (dir * 180) / Math.PI,
        ...filled(b.accent === coat ? coat : b.accent),
      });
    }
  }
}

/**
 * A stub tail's direction from the rump, in radians, and its half
 * length: an oval centered half that length out, so its end is one and
 * a half lengths from the rump.
 */
function stubOf(b: Build, r: Skeleton): { dir: number; len: number } {
  const root = r.tailRoot;
  const toward = r.tail[1]!;
  return {
    dir: libm.atan2(toward[1] - root[1], toward[0] - root[0]),
    len: (b.legs === "long" ? 0.22 : 0.1) * b.tailLength,
  };
}

/** How much of the tail its tip's color covers, by length. */
const TAIL_TIP = 0.3;

/** A width at t along a list of widths spaced evenly, as ribbon reads one. */
function widthAtList(ws: readonly number[], t: number): number {
  if (ws.length === 1) {
    return ws[0]!;
  }
  const x = clamp(t) * (ws.length - 1);
  const i = Math.min(Math.floor(x), ws.length - 2);
  return lerp(ws[i]!, ws[i + 1]!, x - i);
}

/** Points along a smooth curve through a few, for a ribbon to follow. */
function sampled(pts: readonly Vec[]): Vec[] {
  // Catmull-Rom through the points, eight samples a span.
  const out: Vec[] = [];
  const at = (i: number) => pts[Math.max(0, Math.min(pts.length - 1, i))]!;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    for (let j = 0; j < 8; j++) {
      const t = j / 8;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b0: number, c: number, d: number) =>
        0.5 *
        (2 * b0 +
          (-a + c) * t +
          (2 * a - 5 * b0 + 4 * c - d) * t2 +
          (-a + 3 * b0 - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(pts[pts.length - 1]!);
  return out;
}

/** A long leg: a thick stroke from hip or shoulder through its joint to a foot. */
function longLeg(
  b: Build,
  key: string,
  root: Vec,
  paw: Vec,
  upper: number,
  lower: number,
  bend: 1 | -1,
  width: number,
  fur: string,
  hoof: string,
  hock = 0,
  sock?: string,
): Element {
  const filled = painted(b.outline);
  // A coat patterned all over marks the legs too: bands across a
  // zebra's, a cheetah's spots in a broken line.
  let pts: Vec[];
  let end: Vec;
  // The stretch of leg a sock covers: the lower bone from a little
  // below its joint, or the cannon from the hock.
  let lowerLeg: Vec[];
  if (hock > 0) {
    // A hoofed animal's hind leg: the hock stands up behind the hoof on
    // a long cannon, and the thigh and gaskin reach it, so the leg
    // bends forward at the stifle and back at the hock.
    const cannon = lower * 0.75 * hock;
    const at: Vec = [paw[0] - 0.1 * hock, paw[1] + cannon];
    // The gaskin is as long as the standing leg needs and no longer, so
    // the stifle juts only a little forward when it stands.
    const standing =
      LONG.stand!.hipH * b.height * (b.hind ?? 1) - 0.065 - cannon;
    const gaskin = Math.max(0.1, 1.06 * standing - upper);
    const leg = twoBone(root, at, upper, gaskin, bend);
    end = paw;
    pts = [root, leg.joint, leg.end, paw];
    lowerLeg = [leg.end, paw];
  } else {
    const leg = twoBone(root, paw, upper, lower, bend);
    end = leg.end;
    pts = [root, leg.joint, end];
    lowerLeg = [
      [lerp(leg.joint[0], end[0], 0.3), lerp(leg.joint[1], end[1], 0.3)],
      end,
    ];
  }
  return group({ key }, [
    ...(b.outline === undefined
      ? []
      : [
          path(P.polyline(pts), {
            key: `${key}Edge`,
            color: b.outline,
            width,
            pen: INTERIOR,
          }),
        ]),
    path(P.polyline(pts), { key: `${key}Fill`, color: fur, width }),
    ...(sock === undefined
      ? []
      : [
          path(P.polyline(lowerLeg), {
            key: `${key}Sock`,
            color: sock,
            width,
          }),
        ]),
    ...(b.markings === "bands" || b.markings === "dots"
      ? [
          path(P.polyline(pts), {
            key: `${key}Marks`,
            color: b.accent,
            width: b.markings === "bands" ? width : width * 0.45,
            dash: b.markings === "bands" ? [0.05, 0.05] : [0.04, 0.09],
            cap: b.markings === "dots" ? ("round" as const) : ("butt" as const),
          }),
        ]
      : []),
    b.feet === "columns"
      ? // A round pad as wide as the leg, its nails at the front.
        group({ key: `${key}Foot`, at: end }, [
          polygon(
            [
              [-width * 0.58, -0.075],
              [width * 0.66, -0.075],
              [width * 0.56, 0.06],
              [-width * 0.5, 0.06],
            ],
            { key: "pad", ...filled(sock ?? fur) },
          ),
          ...[0.08, 0.32, 0.54].map((x, i) =>
            ellipse(0.028, 0.022, {
              key: `nail${i}`,
              at: [width * x, -0.055],
              fill: mix(sock ?? fur, "#efe6d4", 0.55),
              stroke: null,
            }),
          ),
        ])
      : b.feet === "hooves"
        ? // A hoof a little wider than the leg, so it caps the leg's end.
          polygon(
            [
              [-width * 0.6, -0.07],
              [width * 0.75, -0.07],
              [width * 0.58, 0.07],
              [-width * 0.55, 0.07],
            ],
            { key: `${key}Hoof`, at: end, ...filled(hoof) },
          )
        : ellipse(0.12, 0.065, {
            key: `${key}Paw`,
            at: [end[0] + 0.06, end[1] - 0.01],
            ...filled(sock ?? fur),
          }),
  ]);
}

/** The feet in a pose, each where it is and where it stands unstepped. */
function pawsOf(b: Build, r: ReturnType<typeof solveLong>): ModeledRig["paws"] {
  const { shoulder, hip, st } = r;
  const H = b.height;
  const ground = r.ground + 0.065;
  const span = 0.16 * H;
  const stand = LONG.stand!;
  const upper = 0.45 * (stand.shoulderH * H - 0.065);
  const lower = 0.556 * (stand.shoulderH * H - 0.065);
  // Folded under, the knee is down on the ground before the shoulder and
  // the foot lies back from it.
  const fall = Math.max(0, shoulder[1] - ground);
  const knee = Math.sqrt(Math.max(0, upper * upper - fall * fall));
  const under = (st.foldFore ?? 0) * (knee - lower * 0.98);
  const held = st.held ?? 0;
  // Eating, they come together under its mouth.
  const eats = st.eats ?? 0;
  const chest: Vec = [0.24, -0.06];
  const mouth = add(
    r.head,
    turn(
      [0.8 * (0.14 + 0.5 * b.snout) * b.headSize, -0.16 * b.headSize],
      r.look,
    ),
  );
  const to: Vec = [mouth[0] - shoulder[0] + 0.1, mouth[1] - shoulder[1] - 0.12];
  // No further than the forelegs reach.
  const arm = 0.96 * (upper + lower) * outstretched(b, r.st);
  const far = Math.max(1, Math.hypot(to[0], to[1]) / arm);
  const before = add(shoulder, mixed(chest, [to[0] / far, to[1] / far], eats));
  const fore = (x: number): Vec => [
    lerp(x, before[0], held),
    lerp(ground, before[1], held),
  ];
  const homes: Record<(typeof PAWS)[number], Vec> = {
    pawBack: [hip[0] + st.hind * H * (b.hind ?? 1), ground],
    pawBackFar: [
      st.farHind === undefined
        ? hip[0] + st.hind * H * (b.hind ?? 1) - 0.16
        : hip[0] + st.farHind * H,
      ground,
    ],
    pawFront: fore(shoulder[0] + st.front * H + under),
    pawFrontFar: fore(
      (st.farFront === undefined
        ? shoulder[0] + st.front * H + 0.14
        : shoulder[0] + st.farFront * H) + under,
    ),
  };
  const { fast, walk } = r;
  // The shorter pair of legs sets the pace, so no foot slides.
  const reach = H * Math.min(1, b.hind ?? 1);
  return Object.fromEntries(
    PAWS.map((k) => {
      const home = homes[k];
      if (b.reach[k] !== undefined) {
        return [k, { at: pawAt(b, k, home, span), home }];
      }
      const fore = k === "pawFront" || k === "pawFrontFar";
      const root: Vec = fore
        ? add(shoulder, [k === "pawFront" ? 0 : 0.1, 0])
        : add(hip, [k === "pawBack" ? 0 : 0.04, 0]);
      const carried = (from: Vec, s: Strides | null): Vec => {
        if (s === null) {
          return from;
        }
        const [dx, dy] = s.foot(k);
        const foot: Vec = [root[0] + reach * dx, ground + reach * dy];
        // No further from its root than the leg is long.
        const long = fore
          ? s.unfoldFore * (stand.shoulderH * H - 0.065)
          : s.unfoldHind * (stand.hipH * H * (b.hind ?? 1) - 0.065);
        const far = Math.hypot(foot[0] - root[0], foot[1] - root[1]);
        const held = far > long ? mixed(root, foot, long / far) : foot;
        return mixed(from, held, s.t);
      };
      const stepped =
        walk !== null || ownsWalk(b) ? home : pawAt(b, k, home, span);
      return [k, { at: carried(carried(stepped, walk), fast), home }];
    }),
  );
}

/** A fall of hair blown back as it runs, the more the nearer its end. */
function streamed(line: readonly Vec[], by: number): Vec[] {
  const root = line[0]!;
  return line.map((p, i) =>
    by === 0
      ? p
      : add(
          root,
          turn(
            [p[0] - root[0], p[1] - root[1]],
            -by * (0.35 + (0.5 * i) / (line.length - 1)),
          ),
        ),
  );
}

/** A trunk stretched by a share of its length, as much thinner. */
function thinned(
  trunk: ModeledRig["trunk"],
  stretch: number,
): ModeledRig["trunk"] {
  return stretch === 0
    ? trunk
    : { ...trunk, ry: trunk.ry * (1 - 0.6 * stretch) };
}

/**
 * How much longer a forelimb shows as it is held out to eat. A low body
 * stands with much of it folded up beside the chest.
 */
function outstretched(b: Build, st: LongStance): number {
  return b.modeled?.low === true ? 1 + 0.6 * (st.eats ?? 0) : 1;
}

/** A flat tail, down from the rump and out along the ground behind. */
function paddleLine(root: Vec, T: number, ground: number, wag: number): Vec[] {
  const down = Math.max(ground + 0.09, root[1] - 0.5 * T);
  const end: Vec = [root[0] - 0.92 * T, down + 0.006 * wag];
  return bent(root, [root[0] - 0.3 * T, down + 0.05], end, 14);
}

/** A modeled body's skeleton, as quadruped-modeled.ts reads it. */
function modeledRig(b: Build): ModeledRig {
  const r = solveLong(b);
  const stand = LONG.stand!;
  return {
    ...r,
    trunk: thinned(bodyOf(b, r, r.bend), r.stretch),
    airborne: r.fast !== null || r.walk !== null,
    fore:
      (r.fast?.unfoldFore ?? 1) *
      (stand.shoulderH * b.height - 0.065) *
      outstretched(b, r.st),
    hind:
      (r.fast?.unfoldHind ?? 1) *
      (stand.hipH * b.height * (b.hind ?? 1) - 0.065),
    foldFore: r.st.foldFore ?? 0,
    foldHind: r.st.foldHind ?? 0,
    paws: pawsOf(b, r),
  };
}

/** A build and the modeled body it has, as quadruped-modeled.ts reads it. */
type ModeledOne = Build & { readonly modeled: Modeled };

function isModeled(b: Build): b is ModeledOne {
  return b.modeled !== undefined;
}

function drawBig(b: ModeledOne, rootKey: string): Element[] {
  return rootGroup(b, rootKey, bigParts(b));
}

/** What it is drawn of, back to front, facing right. */
function bigParts(b: ModeledOne): Element[] {
  const r = modeledRig(b);
  const tail = drawTail(b, solveLong(b), tonesOf(b.coat).base, EDGE_LONG);
  const { elements, head } = drawModeled(b, r, { tail });
  return placed(b, r, elements, head);
}

/** The animal where it lives or works: hung, in the earth, at a tree. */
function placed(
  b: ModeledOne,
  r: ModeledRig,
  drawn: readonly Element[],
  head: ReadonlySet<Element>,
): Element[] {
  if (b.hang === true) {
    const far = (["pawBackFar", "pawFrontFar"] as const).map((key) => {
      const { at, home } = r.paws[key]!;
      return { key, at, lift: clamp((at[1] - home[1]) / 0.1) };
    });
    const ends = [r.hip[0] - 1.05, r.shoulder[0] + 1.3] as const;
    return drawHung({
      drawn,
      head,
      ground: r.ground,
      headY: r.head[1],
      far,
      span: ends,
      foot: Math.max(0.62, (0.1 * b.limbs) / 0.075),
    });
  }
  if (b.tunnel === true) {
    const e = earthOf(b);
    return [...drawEarth(e), drawSpoil(e), ...drawn];
  }
  if (b.work?.on === "tree") {
    const tree = treeOf(b, b.work.done);
    return [...drawTree(tree), ...drawn];
  }
  return [...drawn];
}

/** The build standing still, as the place it is in is measured. */
function still(b: ModeledOne): ModeledOne {
  return {
    ...b,
    amount: 1,
    from: null,
    reach: {},
    stride: 0,
    wag: 0,
    lick: 0,
    sniff: 0,
    joints: {},
    feeling: { unease: 0, alert: 0, pant: 0 },
    modeled: closed(b.modeled),
  };
}

/** The earth round a digger: a tunnel as high as it is, and its end ahead. */
function earthOf(b: ModeledOne): Earth {
  const s = still(b);
  const r = modeledRig(s);
  const { nose } = modeledAnchors(s, r);
  return {
    floor: r.ground,
    roof: r.trunk.mid[1] + 1.16 * r.trunk.ry + 0.05,
    face: nose![0] + 0.42,
    behind: r.trunk.mid[0] - r.trunk.rx,
    dig: b.modeled.dig ?? 0,
  };
}

/** The tree a gnawer sits at, its teeth at the bark. */
function treeOf(b: ModeledOne, done: number) {
  const s = still(b);
  const { mouth } = modeledAnchors(s, modeledRig(s));
  return {
    bite: [mouth![0] + 0.03, mouth![1]] as Vec,
    ground: groundOf(b),
    thick: 0.3,
    done,
  };
}

function drawLong(b: Build, rootKey: string): Element[] {
  const r = solveLong(b);
  const edge = EDGE_LONG;
  const filled = painted(b.outline);
  const { shoulder, hip, head, st } = r;
  const c = colorsOf(b.coat);
  const fur = c.fur;
  const hooves = tonesOf(HOOF);
  const socks = b.socks === undefined ? undefined : tonesOf(b.socks);
  const ground = r.ground + 0.065;
  const out: Element[] = [];

  out.push(drawTail(b, r, fur, edge));

  // Far legs, darker, behind the body.
  const H = b.height;
  const front = st.front * H;
  const Hh = H * (b.hind ?? 1);
  const hind = st.hind * Hh;
  // Beside the near paws unless the pose says, summed in this order so
  // that a dog's stance comes out exactly as it always has.
  const farHindX =
    st.farHind === undefined ? hip[0] + hind - 0.16 : hip[0] + st.farHind * H;
  const farFrontX =
    st.farFront === undefined
      ? shoulder[0] + front + 0.14
      : shoulder[0] + st.farFront * H;
  const stepSpan = 0.16 * H;
  const paws = {
    pawBackFar: pawAt(b, "pawBackFar", [farHindX, ground], stepSpan),
    pawFrontFar: pawAt(b, "pawFrontFar", [farFrontX, ground], stepSpan),
    pawBack: pawAt(b, "pawBack", [hip[0] + hind, ground], stepSpan),
    pawFront: pawAt(b, "pawFront", [shoulder[0] + front, ground], stepSpan),
  };
  out.push(
    longLeg(
      b,
      "legBackFar",
      add(hip, [-0.12, 0]),
      paws.pawBackFar,
      HIND[0] * Hh,
      HIND[1] * Hh,
      1,
      0.2 * b.limbs,
      c.far,
      hooves.shade,
      b.hock,
      socks?.shade,
    ),
    longLeg(
      b,
      "legFrontFar",
      add(shoulder, [0.12, 0]),
      paws.pawFrontFar,
      FRONT[0] * H,
      FRONT[1] * H,
      -1,
      0.16 * b.limbs,
      c.far,
      hooves.shade,
      0,
      socks?.shade,
    ),
  );

  // The body: an ellipse through shoulder and hip, a little above both.
  const { mid, rx, ry, tilt } = bodyOf(b, r);
  const h = headFrame(b, r);
  const hk = (v: Vec): Vec => add(head, scaled(v, h.k));
  // The neck: from the chest up to the back of the head, broader at
  // its base the longer or thicker it is, as a horse's; a thick neck is
  // broad at the throat too.
  // Past twice a dog's length, a neck grows longer, not broader, as a
  // giraffe's.
  const w = 0.25 * (Math.min(b.neck, 2) - 1) + 0.22 * (b.neckWidth - 1);
  const nw = b.neckWidth;
  out.push(
    polygon(
      [
        add(shoulder, [-0.22 - w, 0.42 + 0.3 * w]),
        hk([-0.26 * nw, 0.06 * nw]),
        hk([0.04 * nw, -0.27 * nw]),
        add(shoulder, [0.3 + 0.4 * w, 0.02]),
      ],
      { key: "neck", ...filled(fur) },
    ),
  );
  // An oval body, or squared toward a box with a straight back and a
  // flat belly, as a cow's barrel.
  const shape = b.boxy > 0 ? boxBody(rx, ry, b.boxy) : P.ellipse(0, 0, rx, ry);
  out.push(
    b.boxy > 0
      ? path(shape, { key: "body", at: mid, rotate: tilt, ...filled(fur) })
      : ellipse(rx, ry, {
          key: "body",
          at: mid,
          rotate: tilt,
          ...filled(fur),
        }),
  );
  // A dark coat's back is lit, so its top shows on the dark ground;
  // an outline, given, shows it instead.
  if (b.outline === undefined && isDark(b.coat)) {
    out.push(
      litBand(
        "bodyLight",
        "body",
        shape,
        { at: mid, rotate: tilt },
        tonesOf(b.coat),
        0.38 * ry,
      ),
    );
  }
  const inset = insetOf(b);
  const pattern = coatPattern(
    b,
    rx,
    ry,
    b.boxy > 0
      ? boxBody(rx - inset, ry - inset, b.boxy)
      : P.ellipse(0, 0, rx - inset, ry - inset),
  );
  if (pattern.length > 0) {
    out.push(group({ key: "markings", at: mid, rotate: tilt }, pattern));
  }
  if (b.udder) {
    // Under the belly, just before the hind legs.
    const at = add(mid, turn([-rx * 0.45, -ry * 0.92], tilt));
    out.push(
      group({ key: "udder", at, rotate: tilt }, [
        ...[-0.08, 0, 0.08].map((x, i) =>
          line([x, -0.06], [x, -0.17], {
            key: `teat${i}`,
            color: mix(b.skin, INK, 0.15),
            width: 0.05,
            cap: "round",
          }),
        ),
        ellipse(0.17, 0.11, { key: "bag", at: [0, -0.04], ...filled(b.skin) }),
      ]),
    );
  }
  // Near legs over the body, the hind one with a haunch, a step into
  // light, so they show against it by tone.
  out.push(
    ellipse(0.32, 0.37 * b.girth, {
      key: "haunch",
      at: add(hip, [0.02, 0.1]),
      rotate: tilt,
      ...filled(c.near),
    }),
    ...(patternedAllOver(b)
      ? [
          group(
            {
              key: "haunchMarkings",
              at: add(hip, [0.02, 0.1]),
              rotate: tilt,
              clip: P.ellipse(0, 0, 0.32, 0.37 * b.girth),
            },
            // A zebra's bands lie across its haunch.
            wholeCoat(
              b,
              b.markings === "bands"
                ? (u, v) => [v * 0.32, u * 0.37 * b.girth]
                : (u, v) => [u * 0.32, v * 0.37 * b.girth],
              b.markings === "bands" ? 0.74 * b.girth : 0.64,
              b.markings === "bands" ? 0.64 : 0.74 * b.girth,
            ),
          ),
        ]
      : []),
    longLeg(
      b,
      "legBack",
      hip,
      paws.pawBack,
      HIND[0] * Hh,
      HIND[1] * Hh,
      1,
      0.22 * b.limbs,
      c.near,
      hooves.base,
      b.hock,
      socks?.lit,
    ),
    longLeg(
      b,
      "legFront",
      shoulder,
      paws.pawFront,
      FRONT[0] * H,
      FRONT[1] * H,
      -1,
      0.18 * b.limbs,
      c.near,
      hooves.base,
      0,
      socks?.lit,
    ),
  );
  // Cover the neck's seam with the body where they meet.
  out.push(
    polygon(
      [
        add(shoulder, [-0.18 - w, 0.38 + 0.3 * w]),
        hk([-0.2 * nw, 0.04 * nw]),
        hk([0.04 * nw, -0.2 * nw]),
        add(shoulder, [0.24 + 0.4 * w, 0.06]),
      ],
      { key: "neckFill", fill: fur, stroke: null },
    ),
  );
  if (patternedAllOver(b)) {
    // Over the neck, from its base, where the seam's cover has hidden
    // the body's own marks, to the head: (u, v) runs along it and
    // across it.
    const A = add(shoulder, [-0.22 - w, 0.42 + 0.3 * w]);
    const B = hk([-0.26 * nw, 0.06 * nw]);
    const C = hk([0.04 * nw, -0.27 * nw]);
    const D = add(shoulder, [0.3 + 0.4 * w, 0.02]);
    const from = 0;
    const at = (u: number, v: number): Vec => {
      const t = lerp(from, 1.05, (u + 1) / 2);
      const s = (v + 1) / 2;
      const top: Vec = [lerp(A[0], B[0], t), lerp(A[1], B[1], t)];
      const bottom: Vec = [lerp(D[0], C[0], t), lerp(D[1], C[1], t)];
      return [lerp(bottom[0], top[0], s), lerp(bottom[1], top[1], s)];
    };
    const mid = (p: Vec, q: Vec): Vec => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const along =
      Math.hypot(mid(B, C)[0] - mid(A, D)[0], mid(B, C)[1] - mid(A, D)[1]) *
      (1.05 - from);
    const across =
      (Math.hypot(A[0] - D[0], A[1] - D[1]) +
        Math.hypot(B[0] - C[0], B[1] - C[1])) /
      2;
    out.push(
      group(
        { key: "neckMarkings", clip: P.polyline([A, B, C, D], true) },
        wholeCoat(b, at, along, across),
      ),
    );
  }
  if (b.mane === "crest") {
    // Along the top of the neck, from the poll to the withers.
    const crest = sampled([
      hk([-0.12, 0.26]),
      hk([-0.3 * nw, 0.1 * nw]),
      add(shoulder, [-0.1 - 0.6 * w, 0.5 + 0.3 * w]),
      add(shoulder, [-0.3 - w, 0.42 + 0.3 * w]),
    ]);
    out.push(
      path(P.smooth(ribbon(crest, [0.05, 0.13, 0.12, 0.04]), true), {
        key: "mane",
        ...filled(b.accent),
      }),
    );
  } else if (b.mane === "ruff") {
    out.push(ruff(b, h));
  } else if (b.mane === "upright") {
    // A zebra's: short and stiff, standing straight up from the top of
    // the neck, a tuft at a time, banded with the coat where it is.
    const line = sampled([
      hk([-0.12, 0.26]),
      hk([-0.3 * nw, 0.1 * nw]),
      add(shoulder, [-0.1 - 0.6 * w, 0.5 + 0.3 * w]),
      add(shoulder, [-0.3 - w, 0.42 + 0.3 * w]),
    ]);
    const tufts: Element[] = [];
    const n = 16;
    const last = line.length - 1;
    for (let i = 0; i < n; i++) {
      const a = line[Math.round((i / n) * last)]!;
      const z = line[Math.round(((i + 1) / n) * last)]!;
      const tx = z[0] - a[0];
      const ty = z[1] - a[1];
      const len = Math.hypot(tx, ty) || 1;
      // Up and out from the neck: the line's normal on its upper side.
      const sgn = tx < 0 ? -1 : 1;
      const ox = (-ty / len) * sgn;
      const oy = (tx / len) * sgn;
      const t = (i + 0.5) / n;
      const tall = 0.15 * (1 - 0.4 * Math.abs(t - 0.35));
      const dip = 0.05;
      const dark = b.markings !== "bands" || i % 2 === 0;
      tufts.push(
        polygon(
          [
            [a[0] - ox * dip, a[1] - oy * dip],
            [a[0] + ox * tall, a[1] + oy * tall],
            [z[0] + ox * tall, z[1] + oy * tall],
            [z[0] - ox * dip, z[1] - oy * dip],
          ],
          { key: `tuft${i}`, ...filled(dark ? b.accent : c.near) },
        ),
      );
    }
    out.push(group({ key: "mane" }, tufts));
  }

  if (b.head === "round") {
    const parts = roundHead(b, r, h, c, edge);
    out.push(...parts.behind, ...parts.face, ...parts.over);
  } else {
    out.push(pointedHead(b, r, h, c, edge));
  }
  return rootGroup(b, rootKey, out);
}

/**
 * A body between an oval and a box: a superellipse whose exponent
 * rises from 2 with `boxy`, so its back flattens and its corners stay
 * round.
 */
function boxBody(rx: number, ry: number, boxy: number): P.Path {
  const e = 2 / (2 + 4 * boxy);
  const pts: Vec[] = [];
  const n = 48;
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n;
    const c = libm.cos(a);
    const s = libm.sin(a);
    pts.push([
      rx * Math.sign(c) * libm.pow(Math.abs(c), e),
      ry * Math.sign(s) * libm.pow(Math.abs(s), e),
    ]);
  }
  return P.smooth(pts, true);
}

/** A lion's ruff: a scalloped mane round the head, behind it. */
function ruff(b: Build, h: HeadFrame): Element {
  const pts: Vec[] = [];
  const n = 14;
  for (let i = 0; i < n * 2; i++) {
    const a = (Math.PI * i) / n;
    const rad = (i % 2 === 0 ? 0.56 : 0.46) * h.k;
    pts.push([
      h.at[0] - 0.06 * h.k + rad * libm.cos(a),
      h.at[1] + rad * libm.sin(a),
    ]);
  }
  return path(P.smooth(pts, true), {
    key: "mane",
    ...painted(b.outline)(b.accent),
  });
}

function drawShort(b: Build, rootKey: string): Element[] {
  const r = solveShort(b);
  const edge = EDGE_SHORT;
  const filled = painted(b.outline);
  const { st, shoulder, hip } = r;
  const ground = r.ground;
  const c = { ...colorsOf(b.coat), earFur: colorsOf(b.coat).fur };
  const coat = c.fur;
  const far = c.far;
  const out: Element[] = [];

  out.push(drawTail(b, r, coat, edge));

  // Far legs, darker, behind the body.
  const hooves = b.feet === "hooves";
  const footColor = hooves ? tonesOf(HOOF).base : b.skin;
  const farFoot = tonesOf(hooves ? HOOF : b.skin).shade;
  const foot = (key: string, at: Vec, len: number, color: string) =>
    ellipse(len, 0.045, {
      key,
      at,
      ...filled(color),
    });
  const stepSpan = 0.06;
  const hindFar = pawAt(
    b,
    "pawBackFar",
    [hip[0] + 0.02, ground + 0.045],
    stepSpan,
  );
  const pawFar = pawAt(
    b,
    "pawFrontFar",
    [shoulder[0] + st.paw[0] + 0.12, ground + 0.04],
    stepSpan,
  );
  out.push(
    group({ key: "legsFar" }, [
      foot("hindFar", hindFar, 0.13, farFoot),
      ...(st.reach > 0.5
        ? []
        : [
            line(
              add(shoulder, [0.1, -0.05]),
              b.stride === 0 && b.reach.pawFrontFar === undefined
                ? [shoulder[0] + st.paw[0] + 0.08, ground + 0.06]
                : add(pawFar, [-0.04, 0.02]),
              {
                key: "armFar",
                color: far,
                width: 0.07 * b.limbs,
              },
            ),
            foot("pawFar", pawFar, 0.06, farFoot),
          ]),
    ]),
  );

  // The body: an egg between hip and shoulder, its belly paler.
  const { mid, rx, ry, tilt } = bodyOf(b, r);
  // Rounder at the rump than at the chest.
  const egg = P.smooth(
    [
      [rx, 0.02],
      [rx * 0.55, ry * 0.92],
      [-rx * 0.25, ry * 1.04],
      [-rx * 0.85, ry * 0.72],
      [-rx, -0.02],
      [-rx * 0.8, -ry * 0.85],
      [-rx * 0.1, -ry],
      [rx * 0.6, -ry * 0.82],
    ],
    true,
  );
  const torso: Element[] = [path(egg, { key: "body", ...filled(coat) })];
  if (b.outline === undefined && isDark(b.coat)) {
    torso.push(
      litBand("bodyLight", "body", egg, {}, tonesOf(b.coat), 0.4 * ry),
    );
  }
  if (b.belly !== null) {
    torso.push(
      group({ key: "underside", clip: egg }, [
        ellipse(rx * 0.85, ry * 0.5, {
          key: "belly",
          at: [rx * 0.1, -ry * 0.82],
          fill: b.belly,
          stroke: null,
        }),
      ]),
    );
  }
  if (b.markings !== "none") {
    torso.push(...coatPattern(b, rx, ry));
  }
  out.push(group({ key: "torso", at: mid, rotate: tilt }, torso));

  // Near legs: a haunch with a long hind foot, a foreleg with a paw.
  out.push(
    group({ key: "legBack" }, [
      ellipse(0.2, 0.17, {
        key: "haunch",
        at: add(hip, [0.02, 0.04]),
        rotate: tilt,
        ...filled(c.near),
      }),
      foot(
        "hindFoot",
        pawAt(b, "pawBack", [hip[0] + 0.08, ground + 0.04], stepSpan),
        0.15,
        footColor,
      ),
    ]),
  );
  const paw = shortPaw(b, shoulder, st, stepSpan);
  out.push(
    group({ key: "legFront" }, [
      line(add(shoulder, [0.02, -0.06]), paw, {
        key: "arm",
        color: c.near,
        width: 0.08 * b.limbs,
      }),
      foot("paw", add(paw, [0.035, 0]), 0.065, footColor),
    ]),
  );

  if (b.mane === "ruff") {
    out.push(ruff(b, headFrame(b, r)));
  }
  const h = headFrame(b, r);
  if (b.head === "pointed") {
    out.push(pointedHead(b, r, h, c, edge));
  } else {
    const parts = roundHead(b, r, h, c, edge);
    out.push(...parts.behind, ...parts.face, ...parts.over);
  }

  return rootGroup(b, rootKey, out);
}

/** Where a short build's near forepaw is: on the ground, held up, or reached. */
function shortPaw(b: Build, shoulder: Vec, st: ShortStance, span: number): Vec {
  return st.reach > 0.5 && b.reach.pawFront === undefined
    ? add(shoulder, st.paw)
    : pawAt(
        b,
        "pawFront",
        [shoulder[0] + st.paw[0], GROUND_SHORT + 0.04],
        span,
      );
}

/**
 * The outermost group: the animal's true colors kept, turned over to
 * face left, drawn at its size, and its strokes scaled with it.
 */
function rootGroup(b: Build, rootKey: string, out: Element[]): Element[] {
  const k = b.size ?? 1;
  const flip = b.facing === "left" ? -1 : 1;
  const q = b.turn?.squash ?? 1;
  return [
    group(
      {
        key: rootKey,
        trueColor: true,
        ...(b.scaleWidth === true ? { scaleWidth: true } : {}),
        ...(k === 1 && flip === 1 && q === 1
          ? {}
          : { scale: [flip * k * q, k] as Vec }),
        ...(b.turn === undefined ? {} : { at: [turnedX(b.turn, 0), 0] as Vec }),
      },
      // Given an outline, a cartoon's line: heavy round the whole
      // animal, under it, and thin where one part crosses another.
      b.outline === undefined ? out : [silhouette(out, b.outline), ...out],
    ),
  ];
}

/** Where an x of the figure's frame is drawn while it turns round. */
function turnedX(turn: NonNullable<Build["turn"]>, x: number): number {
  return turn.squash * (x + turn.shift) + (1 - turn.squash) * turn.about;
}

/** The drawing of a build, its outermost group keyed `rootKey`. */
export function drawQuadruped(b: Build, rootKey = "animal"): Element[] {
  if (b.work?.on === "dam" && isModeled(b)) {
    // The animal, small, at work on a place many times its size.
    const { work, ...own } = b;
    const at = quadrupedAnchors(own).paw!;
    const builder = (k: number): Element[] => [
      group(
        {
          key: "small",
          scale: [k, k] as Vec,
          at: [-k * (at[0] - 0.25), -k * groundOf(own)] as Vec,
        },
        bigParts({ ...own, modeled: b.modeled, facing: "right" }),
      ),
    ];
    return rootGroup(b, rootKey, drawDam(work.done, builder));
  }
  return isModeled(b)
    ? drawBig(b, rootKey)
    : b.legs === "short"
      ? drawShort(b, rootKey)
      : drawLong(b, rootKey);
}

/** The anchors a head carries, which a hung one holds the right way up. */
const HEADED: ReadonlySet<string> = new Set([
  "mouth",
  "nose",
  "eye",
  "ear",
  "head",
  "snout",
  "lowerJaw",
]);

/** The points a lesson points at, facing as the build faces. */
export function quadrupedAnchors(b: Build): Record<string, Vec> {
  const r = solve(b);
  const h = headFrame(b, r);
  const out: Record<string, Vec> = {};
  if (isModeled(b)) {
    const rig = modeledRig(b);
    Object.assign(out, modeledAnchors(b, rig));
    if (
      b.modeled.antlers !== undefined &&
      b.modeled.antlers.grown > 0.05 &&
      b.modeled.antlers.near < 1
    ) {
      out.antlers = antlerPoint(b, rig);
    }
  } else if (b.head === "round") {
    const hp = (v: Vec): Vec => roundPoint(h, v);
    const sn = b.snout;
    const e = h.k * b.ear;
    out.mouth = hp([0.52 * (b.trunk === true ? MOUTH_UNDER_TRUNK : sn), -0.19]);
    out.nose =
      b.trunk === true ? trunkPoints(b, r, h).at(-1)! : hp([0.62 * sn, -0.02]);
    out.eye = hp([0.13, 0.07]);
    // The middle of the ear, wherever it has turned.
    out.ear =
      b.ears === "floppy"
        ? add(hp([-0.15, 0.2]), turn([0, -0.17 * e], -r.earsBack))
        : b.ears === "pointy"
          ? add(hp([-0.06, 0.16]), turn([0.01 * e, 0.12 * e], r.earsBack * 0.8))
          : b.ears === "long"
            ? add(
                hp([-0.1, 0.22]),
                turn([0, 0.21 * e], 18 + r.earsBack * 0.8 + h.look),
              )
            : b.ears === "fan"
              ? fanEarMiddle(b, r, h)
              : hp([-0.12, 0.25]);
    out.head = hp([0, 0.3]);
  } else {
    const unit = b.legs === "long" ? 1.5 : 1;
    const R = 0.2 * h.k;
    const s = 0.36 * h.k * b.snout;
    const hp = (v: Vec): Vec => add(h.at, turn(v, h.look));
    out.nose = add(h.at, turn([s + 0.04 * unit, -0.02 * unit], h.look));
    out.mouth = hp([s * 0.75, -R * 0.3]);
    out.eye = hp([s * 0.32, R * 0.28]);
    out.ear = hp([-R * 0.45, R * 0.82]);
    out.head = hp([0, R * 0.9]);
  }
  // The tip of the tail as drawn: a stub's end, not its line's.
  if (b.tail === "flag") {
    out.tail = mixed(r.tail[0]!, r.tail[2]!, 0.5);
  } else if (b.tail === "stub" && b.modeled !== undefined) {
    out.tail = mixed(r.tail[2]!, r.tail[3]!, 0.35);
  } else if (b.tail === "stub") {
    const { dir, len } = stubOf(b, r);
    out.tail = add(r.tailRoot, [
      libm.cos(dir) * len * 1.5,
      libm.sin(dir) * len * 1.5,
    ]);
  } else {
    out.tail = r.tail[r.tail.length - 1]!;
  }
  out.rump = r.tailRoot;
  out.saddle ??= saddleOf(b, r);
  if (b.hang === true) {
    for (const [k, v] of Object.entries(out)) {
      out[k] = HEADED.has(k) ? hungHead(v, r.head[1]) : hung(v);
    }
    out.paw = hung(modeledRig(b).paws.pawFront!.at);
    out.branch = hung([r.hip[0] - 0.7, r.ground - 0.08]);
    delete out.saddle;
  }
  if (isModeled(b) && fastOf(b) !== null) {
    const { at } = modeledRig(b).paws.pawFront!;
    out.paw = [at[0] + 0.06, at[1] - 0.015];
  } else if (b.legs === "short") {
    out.paw = shortPaw(b, r.shoulder, shortStance(b), 0.06);
  } else if (b.stride === 0 && b.reach.pawFront === undefined) {
    const st = longStance(b);
    out.paw = [r.shoulder[0] + st.front * b.height + 0.06, r.ground + 0.05];
  } else {
    const st = longStance(b);
    const at = pawAt(
      b,
      "pawFront",
      [r.shoulder[0] + st.front * b.height, r.ground + 0.065],
      0.16 * b.height,
    );
    out.paw = [at[0] + 0.06, at[1] - 0.015];
  }
  const k = b.size ?? 1;
  const flip = b.facing === "left" ? -1 : 1;
  const round = b.turn;
  return k === 1 && flip === 1 && round === undefined
    ? out
    : Object.fromEntries(
        Object.entries(out).map(([name, v]) => {
          const x = flip * k * v[0];
          return [
            name,
            [round === undefined ? x : turnedX(round, x), k * v[1]] as Vec,
          ];
        }),
      );
}

/**
 * The layout box: the standing animal's for its build, the same in
 * every pose and mood, so a change of pose never moves the neighbors.
 */
export function quadrupedBounds(
  b: Build,
): readonly [number, number, number, number] {
  if (isModeled(b)) {
    return modeledBounds(b);
  }
  const plan = b.legs === "short" ? BOX_SHORT : BOX_LONG;
  const long = b.legs === "long";
  const hs = b.headSize * b.snout - 1;
  // Each term is nothing for a build at its plan's own proportions.
  const grown: [number, number, number, number] = [
    plan[0] -
      (long ? 0.6 : 0.3) * (b.length - 1) -
      (long ? 0.7 : 1.15) * (b.tailLength - 1) -
      // A short build's tufted tail ends in a brush past the thin one.
      (b.tail === "tuft" && !long ? 0.13 : 0),
    groundOf(b),
    plan[2] +
      (long ? 0.46 : 0) * (b.neck - 1) +
      (long ? 0.6 : 0.36) * hs +
      // Whiskers reach past the nose.
      (b.whiskers ? (long ? 0.27 : 0.17) : 0) +
      // A trunk curls forward when alert.
      (b.trunk === true ? 0.55 * b.headSize : 0),
    plan[3] +
      (long ? 0.66 : 0) * (b.neck - 1) +
      (long ? 0.3 : 0.2) * (b.headSize - 1) +
      // Long ears stand above the head.
      (b.ears === "long" ? 0.3 * b.ear * b.headSize : 0) +
      (b.horns === "none" ? 0 : long ? 0.2 : 0.1),
  ];
  const k = b.size ?? 1;
  const box = b.facing === "left" ? mirrored(grown) : grown;
  return k === 1 ? box : [box[0] * k, box[1] * k, box[2] * k, box[3] * k];
}

/** A modeled body with its mouth shut and its flank whole. */
function closed({ stomachs: _, ...m }: Modeled): Modeled {
  return { ...m, open: 0 };
}

/**
 * A modeled body's box: what it draws standing, calm and alert, its tail
 * still, so a pose or a mood never moves it.
 */
function modeledBounds(
  b: ModeledOne,
): readonly [number, number, number, number] {
  if (b.work?.on === "dam") {
    return DAM_BOUNDS;
  }
  const { modeled: m } = b;
  // What it does over time keeps the room of all of it.
  const states: ModeledOne[] =
    m.spines !== undefined
      ? [0, 0.5, 0.65, 0.8, 1].map((curl) => ({
          ...b,
          modeled: { ...m, spines: { ...m.spines!, curl } },
        }))
      : m.antlers !== undefined
        ? [0, 0.6, 0.89].map((year) => ({
            ...b,
            modeled: { ...m, antlers: antlersAt(year) },
          }))
        : b.tunnel === true || b.work !== undefined
          ? [still({ ...b, tunnel: false })].map(({ work: _, ...s }) => s)
          : [b];
  const own = states
    .map((s) => standingBounds(s))
    .reduce((a, c) => [
      Math.min(a[0], c[0]),
      Math.min(a[1], c[1]),
      Math.max(a[2], c[2]),
      Math.max(a[3], c[3]),
    ]);
  const round =
    b.tunnel === true
      ? earthBounds(earthOf(b))
      : b.work?.on === "tree"
        ? treeBounds(treeOf(b, 0))
        : null;
  if (round === null) {
    return own;
  }
  const at = b.facing === "left" ? mirrored(round) : round;
  return b.tunnel === true
    ? at
    : [
        Math.min(own[0], at[0]),
        Math.min(own[1], at[1]),
        Math.max(own[2], at[2]),
        Math.max(own[3], at[3]),
      ];
}

/** The box of one of its states, standing or as its work has it. */
function standingBounds(
  b: ModeledOne,
): readonly [number, number, number, number] {
  const boxes = [0, 1].map((alert) =>
    drawnExtent(
      drawBig(
        {
          ...b,
          pose: b.pose === "upright" && b.tail === "paddle" ? b.pose : "stand",
          amount: 1,
          from: null,
          reach: {},
          stride: 0,
          wag: 0,
          lick: 0,
          sniff: 0,
          feeling: { unease: 0, alert, pant: 0 },
          modeled: closed(b.modeled),
        },
        "box",
      ),
    ),
  );
  const [a, c] = [boxes[0]!, boxes[1]!];
  return [
    Math.min(a[0], c[0]),
    b.hang === true ? Math.min(a[1], c[1]) : groundOf(b) * (b.size ?? 1),
    Math.max(a[2], c[2]),
    Math.max(a[3], c[3]),
  ];
}

// ----- Props ----------------------------------------------------------------

const proportions = z
  .object({
    height: z.number().positive().max(3).default(1),
    hind: z.number().positive().max(1.5).default(1),
    length: z.number().positive().max(3).default(1),
    girth: z.number().positive().max(3).default(1),
    neck: z.number().positive().max(3).default(1),
    head: z.number().positive().max(3).default(1),
    snout: z.number().positive().max(4).default(1),
    ears: z.number().positive().max(4).default(1),
    tail: z.number().min(0).max(4).default(1),
    tailWidth: z.number().positive().max(4).default(1),
    limbs: z.number().positive().max(3).default(1),
    neckWidth: z.number().positive().max(3).default(1),
    jaw: z.number().min(1).max(3).default(1),
    muzzle: z.number().positive().max(3).default(1),
    boxy: z.number().min(0).max(1).default(0),
    hock: z.number().min(0).max(1).default(0),
    // A modeled body's own.
    withers: z.number().min(-0.5).max(1).default(0),
    croup: z.number().min(-0.5).max(1).default(0),
    sway: z.number().min(-0.5).max(0.5).default(0.04),
    belly: z.number().min(-0.4).max(0.6).default(0),
    arch: z.number().min(-1).max(1).default(0.15),
    profile: z.number().min(-1).max(1).default(0),
    taper: z.number().min(0).max(1).default(1),
    horns: z.number().positive().max(3).default(1),
    haunch: z.number().positive().max(2).default(1),
    // The hind feet's length, a snowshoe hare's long.
    hindFeet: z.number().min(0.5).max(2.5).default(1),
    // A trunk's tusks, longer than 1 sweeping out and curling up.
    tusks: z.number().positive().max(3).default(1),
    hump: z.number().positive().max(2).default(1),
    eyes: z.number().positive().max(2).default(1),
    // Degrees: how steeply the neck rises, and how far the face tips down.
    rise: z.number().min(-20).max(90).default(55),
    tilt: z.number().min(-20).max(80).default(20),
    // How far the back bends in a gallop or a hop.
    flex: z.number().min(0).max(2).default(1),
    // Degrees a furred tail is carried above hanging.
    carriage: z.number().min(-40).max(180).default(0),
  })
  .prefault({});

const props = z.object({
  /**
   * A species by name (species.ts): its build, under the props given
   * here.
   */
  asset: z.string().optional(),
  legs: z.enum(LEGS).default("long"),
  head: z.enum(HEADS).default("round"),
  ears: z.enum(EARS).default("floppy"),
  tail: z.enum(TAILS).default("brush"),
  feet: z.enum(FEET).default("paws"),
  whiskers: z.boolean().default(false),
  mane: z.enum(MANES).default("none"),
  horns: z.enum(HORNS).default("none"),
  markings: z.enum(MARKINGS).default("none"),
  trunk: z.boolean().default(false),
  tusks: z.boolean().default(false),
  tears: z.boolean().default(false),
  udder: z.boolean().default(false),
  /** A coat of spines, the color of their tips; true for cream. */
  spines: z.union([z.boolean(), z.string()]).default(false),
  /** How far it is rolled into a ball of them, 0 to 1. */
  curl: z.number().min(0).max(1).default(0),
  /** Hung from a branch by its claws, its back down. */
  hang: z.boolean().default(false),
  /** A digger in its tunnel, the earth cut through round it. */
  tunnel: z.boolean().default(false),
  /** Strokes of a digger's hands, counted. */
  dig: z.number().default(0),
  /** A builder at work: gnawing a "tree" down, or on its "dam". */
  work: z.enum(WORKS).optional(),
  /** How far the work has got, 0 to 1. */
  done: z.number().min(0).max(1).default(0),
  /** The hind feet webbed, and a gnawer's incisors in their own color. */
  webbed: z.boolean().default(false),
  toothColor: z.string().optional(),
  /** Years, counted from September, when a deer's antlers are clean and a snowshoe hare is still brown. */
  year: z.number().default(0),
  /** Its coat from November to April, where that is another color. */
  winterColor: z.string().optional(),
  /** It chews the cud: it has the four stomachs `section` shows. */
  ruminates: z.boolean().default(false),
  /**
   * The body modeled as one outline (quadruped-modeled.ts), and what
   * only that body draws.
   */
  modeled: z.boolean().default(false),
  muzzleEnd: z.enum(MUZZLE_ENDS).optional(),
  /** On a modeled body, the color of a pad nose; near black if not given. */
  noseColor: z.string().optional(),
  humps: z.number().int().min(0).max(2).default(0),
  /** A coat of wool over the trunk, the neck and the crown, in this color. */
  fleece: z.string().optional(),
  beard: z.boolean().default(false),
  lashes: z.boolean().default(false),
  folds: z.boolean().default(false),
  toes: z.number().int().min(2).max(5).optional(),
  iris: z.string().optional(),
  pupil: z.enum(PUPILS).optional(),
  faceColor: z.string().optional(),
  /** On a modeled body, the ears', a ring round the eyes' and the whole legs' own colors. */
  earColor: z.string().optional(),
  /** The ends of upright ears, in this color, and long hairs standing on them. */
  earTips: z.string().optional(),
  earTufts: z.boolean().default(false),
  /** Long fur hanging from the cheek to a point, in this color. */
  cheekRuff: z.string().optional(),
  eyePatch: z.string().optional(),
  /** A stripe from the eye back over the cheek, in this color. */
  eyeStripe: z.string().optional(),
  legColor: z.string().optional(),
  /** Long hair hanging from the flanks and the belly, in this color. */
  shag: z.string().optional(),
  /** A band over the shoulders, joining the forelegs, in this color. */
  yoke: z.string().optional(),
  /** Pouches in its cheeks, which `cheeks` fills, 0 to 1. */
  pouches: z.boolean().default(false),
  cheeks: z.number().min(0).max(1).default(0),
  /** The teeth a pad muzzle shows as its mouth opens. */
  teeth: z.enum(TEETH).optional(),
  /** Where its forelegs go as its front comes down to kneel or graze. */
  forelegs: z.enum(FORELEGS).optional(),
  /** Degrees the jaw opens at "mouth" 1. */
  gape: z.number().min(5).max(150).optional(),
  /** The jaw, 0 shut to 1 as wide as it gapes. */
  mouth: z.number().min(0).max(1).optional(),
  /** The order its legs swing in as it strides. */
  gait: z.enum(GAITS).default("walk"),
  /** The gait its pose "run" holds, and strides in. */
  runs: z.enum(FAST_GAITS).optional(),
  /**
   * Its walk: how far into a stride a forefoot lands after the hind foot
   * of its side, and the share of it each foot is down.
   */
  walks: z
    .strictObject({
      lag: z.number().min(0.06).max(0.5),
      down: z.number().min(0.5).max(0.75),
    })
    .optional(),
  /** A young one: smaller, a larger head, longer legs. */
  age: z.enum(["adult", "young"]).default("adult"),
  proportions,
  color: z.string().default("tan"),
  /** A paler underside; true takes one from the coat. */
  belly: z.union([z.string(), z.boolean()]).optional(),
  /** How a modeled body's paler underside meets the coat at the legs. */
  underside: z.enum(UNDERSIDES).default("band"),
  /** Markings, a mane, a tuft or a hair tail; darker coat by default. */
  accent: z.string().optional(),
  /** The lower legs' and feet's own color. */
  socks: z.string().optional(),
  /** The end of the tail's own color. */
  tailTip: z.string().optional(),
  skin: z.string().default(SKIN),
  muzzleColor: z.string().optional(),
  /** One color outlining every part. */
  outline: z.string().optional(),
  mood: z.string().default("calm"),
  unease: z.number().optional(),
  alert: z.number().optional(),
  pant: z.number().optional(),
  pose: z.string().default("stand"),
  /** How far from standing into the pose, 0 to 1. */
  amount: z.number().default(1),
  /** Paws put on points, the leg bending to reach. */
  reach: reachProp,
  /** Strides of a walk, counted. */
  stride: z.number().default(0),
  wag: z.number().default(0),
  lick: z.number().default(0),
  sniff: z.number().default(0),
  eyes: z.number().default(1),
  /** The head thrown up to howl, 0 to 1. */
  howl: z.number().min(0).max(1).default(0),
  joints: z.record(z.string(), z.number()).default({}),
  facing: z.enum(["right", "left"]).default("right"),
  /** The right flank of one that ruminates laid open on its stomachs. */
  section: z.boolean().default(false),
  /** How far a mouthful has gone through them, 0 to 6; DIGEST has the stops. */
  digest: z.number().min(0).max(6).default(0),
  /** One stomach's lining, up close, in place of the animal. */
  organ: z.enum(STOMACHS).optional(),
});

type Props = z.infer<typeof props>;

/** A mood's feeling, any number given winning over it. */
export function feelingOf(
  mood: string,
  given: {
    readonly unease?: number | undefined;
    readonly alert?: number | undefined;
    readonly pant?: number | undefined;
  },
  who: string,
  moods: readonly string[] = QUADRUPED_MOODS,
): Feeling {
  const m = moods.includes(mood) ? MOODS[mood] : undefined;
  if (m === undefined) {
    throw new RenderError(
      `there is no mood "${mood}"${suggest(mood, moods)}; a ${who}'s moods are ${moods.join(", ")}`,
      "mood",
    );
  }
  return {
    unease: clamp(given.unease ?? m.unease),
    alert: clamp(given.alert ?? m.alert),
    pant: clamp(given.pant ?? m.pant),
  };
}

/** Checks a build's joints, in the words of the component drawing it. */
export function checkJoints(
  joints: Readonly<Record<string, number>>,
  who: string,
): void {
  for (const k of Object.keys(joints)) {
    if (!(QUADRUPED_JOINTS as readonly string[]).includes(k)) {
      throw new RenderError(
        `a ${who} has no joint "${k}"${suggest(k, QUADRUPED_JOINTS)}; its joints are ${QUADRUPED_JOINTS.join(", ")}`,
        `joints.${k}`,
      );
    }
  }
}

/**
 * The build a context finds: each reach read in the figure's frame,
 * and while a set moves its pose, the pose it left.
 */
function buildIn(p: Props, ctx: RenderContext | undefined): Build {
  const was = ctx?.between;
  if (was === undefined) {
    return buildOf(p, ctx);
  }
  const from = was.from as Props;
  // Turning round, it is drawn facing one way or the other, narrowed,
  // its drawing's middle on the middle of the box it is laid out by.
  const { facing, squash } = turning(from.facing, p.facing, was.t);
  const b = buildOf({ ...p, facing }, ctx);
  const middle = (box: readonly number[]): number => (box[0]! + box[2]!) / 2;
  const about = middle(quadrupedBounds(buildOf(p)));
  return {
    ...b,
    from: { pose: from.pose, amount: from.amount, t: was.t },
    ...(squash === 1
      ? {}
      : {
          turn: { squash, about, shift: about - middle(quadrupedBounds(b)) },
        }),
  };
}

/**
 * A young animal against a grown one of its build: smaller, its head
 * larger for its body, its legs longer, its body, face, neck and tail
 * shorter, its legs slighter, and no horns or udder yet.
 */
const YOUNG = {
  size: 0.62,
  height: 1.12,
  length: 0.78,
  girth: 0.86,
  neck: 0.85,
  head: 1.32,
  snout: 0.76,
  tail: 0.6,
  tailWidth: 0.85,
  limbs: 0.82,
  /** The share of a deep jaw it keeps. */
  jaw: 0.5,
} as const;

/** What only a modeled body draws, and whether a build asks for it. */
const MODELED_ONLY: readonly (readonly [string, (p: Props) => boolean])[] = [
  ["muzzleEnd", (p) => p.muzzleEnd !== undefined],
  ["noseColor", (p) => p.noseColor !== undefined],
  ["humps", (p) => p.humps > 0],
  ["fleece", (p) => p.fleece !== undefined],
  ["beard", (p) => p.beard],
  ["lashes", (p) => p.lashes],
  ["folds", (p) => p.folds],
  ["toes", (p) => p.toes !== undefined],
  ["iris", (p) => p.iris !== undefined],
  ["pupil", (p) => p.pupil !== undefined],
  ["faceColor", (p) => p.faceColor !== undefined],
  ["earColor", (p) => p.earColor !== undefined],
  ["earTips", (p) => p.earTips !== undefined],
  ["earTufts", (p) => p.earTufts],
  ["cheekRuff", (p) => p.cheekRuff !== undefined],
  ["eyePatch", (p) => p.eyePatch !== undefined],
  ["eyeStripe", (p) => p.eyeStripe !== undefined],
  ["legColor", (p) => p.legColor !== undefined],
  ["yoke", (p) => p.yoke !== undefined],
  ["shag", (p) => p.shag !== undefined],
  ["pouches", (p) => p.pouches],
  ["teeth", (p) => p.teeth !== undefined],
  ["runs", (p) => p.runs !== undefined],
  ["walks", (p) => p.walks !== undefined],
  ["forelegs", (p) => p.forelegs !== undefined],
  ["gape", (p) => p.gape !== undefined],
  ["mouth", (p) => p.mouth !== undefined],
  ["howl", (p) => p.howl !== 0],
  ["underside", (p) => p.underside !== "band"],
  ["spines", (p) => p.spines !== false],
  ["webbed", (p) => p.webbed],
  ["toothColor", (p) => p.toothColor !== undefined],
  ["ruminates", (p) => p.ruminates],
];

/**
 * Refuses, in words, what a build asks of the wrong body: a modeled
 * one's parts of a plain one, and a plain one's of a modeled one.
 */
function refuseUnmodeled(p: Props): void {
  const refuse = (prop: string, why: string): never => {
    throw new RenderError(why, prop);
  };
  if (p.modeled) {
    if (p.head === "pointed") {
      refuse(
        "head",
        `a modeled body has a round head: leave "head": "pointed" out, or "modeled"; a long "snout" and a narrow "muzzle" point it`,
      );
    }
    return;
  }
  for (const [k, given] of MODELED_ONLY) {
    if (given(p)) {
      refuse(
        k,
        `"${k}" is drawn on a modeled body: give "modeled": true too, or leave "${k}" out`,
      );
    }
  }
  for (const [k, values] of [
    ["feet", ["cloven", "pads", "toes", "spades", "hooks"]],
    ["tail", ["plume", "paddle"]],
    ["horns", ["antlers"]],
    ["mane", ["throat"]],
    ["markings", ["dorsal"]],
    ["gait", FAST_GAITS],
  ] as const) {
    if ((values as readonly string[]).includes(p[k])) {
      refuse(
        k,
        `"${k}": "${p[k]}" is drawn on a modeled body: give "modeled": true too`,
      );
    }
  }
  if (p.head === "pointed" && SHAPED_HORNS.has(p.horns)) {
    refuse(
      "horns",
      `"${p.horns}" horns grow on a round head, and this one is pointed: give "head": "round" too`,
    );
  }
}

/** Refuses, in words, its stomachs where they are not or cannot be seen. */
function refuseStomachs(p: Props): void {
  const refuse = (prop: string, why: string): never => {
    throw new RenderError(why, prop);
  };
  for (const k of ["section", "organ", "digest"] as const) {
    if (p[k] === undefined || p[k] === false || p[k] === 0) {
      continue;
    }
    if (!p.ruminates) {
      refuse(
        k,
        `"${k}" shows the four stomachs of an animal that chews the cud, and this one is not built as one: leave "${k}" out, or give "asset": "cow"`,
      );
    }
    if (p.age === "young") {
      refuse(
        k,
        `a calf lives on milk, which goes past its first stomachs while they are still small, and only a grown one's are drawn: leave "age" out, or leave "${k}" out`,
      );
    }
  }
  if (p.organ !== undefined) {
    for (const k of ["section", "digest", "stride"] as const) {
      if (p[k] !== false && p[k] !== 0) {
        refuse(
          k,
          `"organ" draws one stomach's lining up close, without the animal: leave "${k}" out, or leave "organ" out`,
        );
      }
    }
    return;
  }
  if (p.digest > 0 && !p.section) {
    refuse(
      "digest",
      `"digest" carries feed through the stomachs, which are inside: give "section": true too`,
    );
  }
  if (p.section && p.facing === "left") {
    refuse(
      "facing",
      `"section" opens the right flank, the side that shows all four stomachs, so it faces right: leave "facing" out`,
    );
  }
}

/** Refuses, in words, what an animal has no part to do. */
function refuseDoing(p: Props): void {
  const refuse = (prop: string, why: string): never => {
    throw new RenderError(why, prop);
  };
  if (p.curl > 0 && p.spines === false) {
    refuse(
      "curl",
      `"curl" draws a coat of spines down over the animal, and this one has none: leave it out, or name one that rolls up, as {"asset": "european_hedgehog"}`,
    );
  }
  if (p.hang && p.feet !== "hooks") {
    refuse(
      "hang",
      `"hang" hangs an animal by hooked claws, and this one's feet are ${p.feet}: leave it out, or name one that hangs, as {"asset": "brown_throated_sloth"}`,
    );
  }
  for (const k of ["dig", "tunnel"] as const) {
    if (p[k] !== false && p[k] !== 0 && p.feet !== "spades") {
      refuse(
        k,
        `"${k}" is a digger's, with broad hands, and this one's feet are ${p.feet}: leave it out, or name one, as {"asset": "european_mole"}`,
      );
    }
  }
  if (p.work !== undefined && p.tail !== "paddle") {
    refuse(
      "work",
      `"work" shows an animal that fells trees and builds dams, and this one doesn't: leave it out, or name one, as {"asset": "north_american_beaver"}`,
    );
  }
  if (p.done > 0 && p.work === undefined) {
    refuse(
      "done",
      `"done" says how far its work has got, and it is at none: give "work": "tree" or "dam" too`,
    );
  }
  if (p.year !== 0 && p.horns !== "antlers" && p.winterColor === undefined) {
    refuse(
      "year",
      p.horns === "none"
        ? `"year" counts a deer's antlers or a hare's winter coat through its years, and this animal has neither: leave it out, or name one, as {"asset": "red_deer"} or {"asset": "snowshoe_hare"}`
        : `"year" counts antlers through a year, dropped and grown again, and this animal's are horns, which it keeps: leave it out, or name a deer, as {"asset": "red_deer"}`,
    );
  }
  // One thing at a time: each has its own way of standing.
  for (const [by, at] of [
    ["curl", p.curl > 0],
    ["hang", p.hang],
    ["tunnel", p.tunnel],
    ["work", p.work !== undefined],
  ] as const) {
    if (!at) {
      continue;
    }
    if (p.pose !== "stand") {
      refuse(
        "pose",
        `"${by}" holds the animal its own way: leave "pose" out, or leave "${by}" out`,
      );
    }
    if (p.stride !== 0 && by !== "hang") {
      refuse(
        "stride",
        `"stride" walks it, and "${by}" keeps it where it is: leave one of them out`,
      );
    }
  }
}

/** The modeled body a build asks for, its proportions read for its age. */
function modeledOf(
  p: Props,
  q: Props["proportions"],
  young: boolean,
  pant: number,
): Modeled {
  const gape = p.gape ?? 34;
  return {
    low: p.legs === "short",
    muzzleEnd: p.muzzleEnd ?? "soft",
    nose: p.noseColor === undefined ? null : named(p.noseColor, COATS),
    profile: q.profile,
    withers: q.withers,
    croup: q.croup,
    sway: q.sway,
    belly: q.belly,
    ...(p.underside === "band" ? {} : { underside: p.underside }),
    ...(q.haunch === 1 ? {} : { haunch: q.haunch }),
    ...(q.hindFeet === 1 ? {} : { hindFoot: q.hindFeet }),
    arch: q.arch,
    humps: p.humps,
    hump: q.hump * (young ? 0.45 : 1),
    fleece: p.fleece === undefined ? null : named(p.fleece, COATS),
    face: p.faceColor === undefined ? null : named(p.faceColor, COATS),
    beard: p.beard && !young,
    ...(p.earColor === undefined ? {} : { ears: named(p.earColor, COATS) }),
    ...(p.earTips === undefined
      ? {}
      : { earTips: named(p.earTips, COATS), earTufts: p.earTufts }),
    ...(p.cheekRuff === undefined
      ? {}
      : { cheekRuff: named(p.cheekRuff, COATS) }),
    ...(p.eyePatch === undefined ? {} : { eyePatch: named(p.eyePatch, COATS) }),
    ...(p.eyeStripe === undefined
      ? {}
      : { eyeStripe: named(p.eyeStripe, COATS) }),
    ...(p.legColor === undefined ? {} : { legs: named(p.legColor, COATS) }),
    ...(p.yoke === undefined ? {} : { yoke: named(p.yoke, COATS) }),
    ...(p.shag === undefined ? {} : { shag: named(p.shag, COATS) }),
    ...(p.cheeks === 0 ? {} : { cheeks: p.cheeks }),
    ...(q.tusks === 1 ? {} : { tusk: q.tusks }),
    lashes: p.lashes,
    folds: p.folds && !young,
    horn: q.horns,
    eyeSize: q.eyes * (young ? 1.1 : 1),
    iris: p.iris === undefined ? null : named(p.iris, COATS),
    pupil: p.pupil ?? "round",
    toes: p.toes ?? 3,
    taper: q.taper,
    rise: q.rise,
    tilt: q.tilt,
    carriage: q.carriage,
    teeth: p.teeth ?? "canines",
    ...(p.forelegs === undefined ? {} : { forelegs: p.forelegs }),
    open:
      p.mouth === undefined
        ? Math.max(20 * pant, 0.3 * gape * chewing(p.digest))
        : gape * p.mouth,
    ...(p.section ? { stomachs: { digest: p.digest } } : {}),
    ...(p.horns === "antlers" && !young ? { antlers: antlersAt(p.year) } : {}),
    ...(p.spines === false
      ? {}
      : {
          spines: {
            tip: p.spines === true ? SPINE_TIP : named(p.spines, COATS),
            curl: p.curl,
          },
        }),
    ...(p.feet === "spades" ? { dig: p.dig } : {}),
    ...(p.webbed ? { webbed: true } : {}),
    ...(p.toothColor === undefined
      ? {}
      : { tooth: named(p.toothColor, COATS) }),
  };
}

/** The pale end of a spine. */
const SPINE_TIP = "#efe4cb";

/** A build's props at work on a tree: sat up at it, its jaws going. */
function working(p: Props): Props {
  return p.work === "tree"
    ? { ...p, pose: "upright", mouth: 0.9 * biting(p.done) }
    : p;
}

/** Where a label to its antlers points: up the near one's beam. */
function antlerPoint(b: ModeledOne, r: ModeledRig): Vec {
  const { head } = modeledAnchors(b, r);
  return [head![0] - 0.2 * b.headSize, head![1] + 0.5 * b.headSize];
}

/**
 * A build's props as it howls: the head thrown up, the ears back, the
 * eyes closing and the mouth rounded, each on what it is given.
 */
function howling(p: Props): Props {
  const t = p.howl;
  const j = p.joints;
  return {
    ...p,
    eyes: p.eyes * (1 - 0.85 * t),
    mouth: Math.max(p.mouth ?? 0, 0.34 * t),
    joints: {
      ...j,
      head: (j["head"] ?? 0) + 34 * t,
      face: (j["face"] ?? 0) - 38 * t,
      ears: (j["ears"] ?? 0) + 32 * t,
    },
  };
}

function buildOf(given0: Props, ctx?: RenderContext): Build {
  refuseDoing(given0);
  const p = working(
    given0.howl !== 0 && given0.modeled ? howling(given0) : given0,
  );
  if (!(p.modeled ? MODELED_POSES : QUADRUPED_POSES).includes(p.pose)) {
    throw stanceError(p.pose);
  }
  if (p.pose === "upright" && p.feet !== "paws") {
    throw new RenderError(
      `pose "upright" sits an animal up to eat from its forepaws, and this one's feet are ${p.feet}: give "feet": "paws" too, or another pose`,
      "pose",
    );
  }
  for (const k of ["trunk", "tears"] as const) {
    if (p[k] && p.head !== "round") {
      throw new RenderError(
        `"${k}" is drawn on a round head, and this one is ${p.head}: give "head": "round" too, or leave "${k}" out`,
        k,
      );
    }
  }
  if (p.tusks && !p.trunk && !p.modeled) {
    throw new RenderError(
      `"tusks" grow beside a trunk: give "trunk": true too, or leave "tusks" out`,
      "tusks",
    );
  }
  refuseUnmodeled(p);
  refuseStomachs(p);
  if (p.cheeks > 0 && !p.pouches) {
    throw new RenderError(
      `"cheeks" fills cheek pouches, and this animal has none: leave it out, or give "pouches": true`,
      "cheeks",
    );
  }
  checkJoints(p.joints, "Quadruped");
  checkReaches(p.reach, PAWS, "a Quadruped");
  const summer = named(p.color, COATS);
  const coat =
    p.winterColor === undefined
      ? summer
      : mix(summer, named(p.winterColor, COATS), winterAt(p.year));
  const young = p.age === "young";
  const given = p.proportions;
  const q = young
    ? {
        ...given,
        height: given.height * YOUNG.height,
        length: given.length * YOUNG.length,
        girth: given.girth * YOUNG.girth,
        neck: given.neck * YOUNG.neck,
        head: given.head * YOUNG.head,
        snout: given.snout * YOUNG.snout,
        tail: given.tail * YOUNG.tail,
        tailWidth: given.tailWidth * YOUNG.tailWidth,
        limbs: given.limbs * YOUNG.limbs,
        jaw: 1 + (given.jaw - 1) * YOUNG.jaw,
      }
    : given;
  const size = young ? YOUNG.size : 1;
  // Paws on a round head without whiskers pant at ease; hooves and
  // whiskers show their ease in their eyes, unless "pant" is given.
  const mood = feelingOf(p.mood, p, "Quadruped");
  const pants = p.feet === "paws" && !p.whiskers && p.head === "round";
  const content = pants || p.pant !== undefined ? 0 : mood.pant;
  const feeling = content === 0 ? mood : { ...mood, pant: 0 };
  // A reach is given in the node's frame; the drawing is drawn at its
  // size within it.
  const reach = reachPoints(p.reach, ctx, p.facing === "left");
  if (size !== 1) {
    for (const [k, v] of Object.entries(reach)) {
      reach[k] = [v[0] / size, v[1] / size];
    }
  }
  // A modeled body on short legs is the long one, low to the ground.
  const low = p.modeled && p.legs === "short";
  return {
    legs: low ? "long" : p.legs,
    head: p.head,
    ears: p.ears,
    tail: p.tail,
    feet: p.feet,
    whiskers: p.whiskers,
    // A crest grows in young; a ruff comes with age.
    mane: young && p.mane === "ruff" ? "none" : p.mane,
    horns: young ? "none" : p.horns,
    markings: p.markings,
    trunk: p.trunk,
    tusks: p.tusks && !young,
    tears: p.tears,
    height: q.height * (low ? LOW : 1),
    hind: q.hind,
    length: q.length,
    girth: q.girth,
    neck: q.neck,
    headSize: q.head,
    snout: q.snout,
    ear: q.ears,
    tailLength: q.tail,
    tailWidth: q.tailWidth,
    limbs: q.limbs,
    neckWidth: q.neckWidth,
    jaw: q.jaw,
    muzzle: q.muzzle,
    boxy: q.boxy,
    hock: q.hock,
    udder: p.udder && !young,
    muzzleColor:
      p.muzzleColor === undefined ? null : named(p.muzzleColor, COATS),
    coat,
    ...(p.outline === undefined ? {} : { outline: named(p.outline, COATS) }),
    belly:
      p.belly === true
        ? mix(coat, "#fbf6ee", 0.55)
        : typeof p.belly === "string"
          ? named(p.belly, COATS)
          : p.belly === undefined && p.legs === "short"
            ? mix(coat, "#fbf6ee", 0.55)
            : null,
    accent:
      p.accent === undefined ? mix(coat, INK, 0.45) : named(p.accent, COATS),
    skin: named(p.skin, COATS),
    ...(p.socks === undefined ? {} : { socks: named(p.socks, COATS) }),
    ...(p.tailTip === undefined ? {} : { tailTip: named(p.tailTip, COATS) }),
    feeling,
    ...(content === 0 ? {} : { content }),
    pose: p.pose,
    amount: p.amount,
    from: null,
    reach,
    stride: p.stride,
    wag: p.wag,
    lick: p.lick,
    sniff: p.sniff,
    eyes: p.eyes,
    joints: p.joints,
    facing: p.facing,
    ...(size === 1 ? {} : { size }),
    scaleWidth: true,
    ...(p.hang ? { hang: true } : {}),
    ...(p.tunnel ? { tunnel: true } : {}),
    ...(p.work === undefined ? {} : { work: { on: p.work, done: p.done } }),
    ...(p.gait === "walk" ? {} : { gait: p.gait }),
    ...(p.runs === undefined ? {} : { runs: p.runs }),
    ...(p.walks === undefined ? {} : { walks: p.walks }),
    ...(q.flex === 1 ? {} : { flex: q.flex }),
    ...(p.modeled
      ? {
          modeled: modeledOf(p, q, young, feeling.pant * (1 - feeling.unease)),
        }
      : {}),
  };
}

/** Whether the animal itself is in view, at its own size. */
const wholeNow = (p: Props): boolean => p.work !== "dam" && p.curl < 0.98;

/** Why its anchors are not there: rolled up, or a whole dam in view. */
function hiddenNow(
  p: Props,
  ctx: RenderContext | undefined,
): Record<string, string> {
  const antlers = antlersAt(p.year);
  const why = wholeNow(p)
    ? null
    : p.work === "dam"
      ? `"work": "dam" draws the place it builds, and it is small there: name a part as "dam", "pond" or "lodge", or leave "work" out to see the animal`
      : `rolled up, only its spines show: it shows again as "curl" goes below 1`;
  return {
    ...(why === null
      ? {}
      : Object.fromEntries(
          Object.keys(quadrupedAnchors(buildIn(p, ctx))).map((k) => [k, why]),
        )),
    ...(p.horns === "antlers" && p.age !== "young" && antlers.near >= 1
      ? {
          antlers: `it has dropped its antlers, and grown none yet: they show from "year" 0.6 on, in velvet`,
        }
      : {}),
  };
}

export const Quadruped = component({
  describe:
    "A four-legged animal. Built from its parts, in profile: asset names a species, a ready build, as scene_library {\"assets\": \"…\"} finds them; the props given beside it change its build. legs: long (jointed legs that bend to sit and lie) or short (tucked under a low body); head: round (a skull and muzzle) or pointed (a wedge to the nose, on a plain body); ears: floppy, pointy, round, long (tall, narrow, on a round head), fan (an elephant's flap); tail: brush, bush (full, pointed), plume (as wide as the body, its long hairs a fringe in tailTip's color, held in an S over the back), thin (bare, tapering), tuft, hair (a long fall), stub, curl (a pig's), flag (short, held up); feet: paws, hooves, columns (an elephant's round pads); whiskers: true; trunk (for the muzzle; snout sets its hang), tusks (beside it), tears (a cheetah's dark line from the eye): true; mane: crest (along the neck), ruff (round the head), upright (a zebra's); horns: short, curved, ossicones (a giraffe's), or on a round head spiral (a ram's), scimitar (a goat's), nasal or nasals (one or two on the nose); markings: spots, stripes, or over neck and legs too, dots (a cheetah's), patches (a giraffe's) or bands (a zebra's, the face too). proportions scales height (leg length), hind (sloping the back), length, girth, neck, neckWidth, head, snout, ears, tail, tailWidth and limbs from 1; jaw (from 1) deepens the head into one long shape, and muzzle deepens or narrows its end; on a plain body boxy (0 to 1) squares the body toward a barrel with a straight back, and hock (0 to 1) gives the hind legs a hock and a long cannon. udder: true. ruminates: true has the four stomachs of an animal that chews the cud: section: true opens its right flank on them, facing right; digest then takes a mouthful through them, its way drawn behind it, resting on whole numbers: 0 nothing eaten, 1 in the rumen, 2 the cud in the mouth being chewed, 3 down again into the reticulum, 4 among the omasum's leaves, 5 in the abomasum, 6 into the gut; organ (rumen, reticulum, omasum or abomasum) draws that stomach's lining up close instead. modeled: true, which every species gives and a build composed by hand should, draws the body, neck and head as one outline on tapered legs, and it alone takes: feet cloven (two hooved toes), pads (a camel's two), toes (several, counted by toes); muzzleEnd: soft, disc (a pig's), square (a grazing rhinoceros's), split (a camel's), broad (a hippopotamus's, the eyes set high), pad (a nose pad, as a hunter's or a gnawer's), noseColor its color, teeth canines, incisors (a gnawer's, in toothColor) or none in its open mouth, or sabers that hang past the chin; humps: 1 or 2; fleece: a color of wool; shag: a color, long hair hanging from the flanks; colors of its own for faceColor, earColor, earTips (the ends of upright ears, with long hairs on them for earTufts: true, a lynx's), cheekRuff (long fur hanging from the cheek), eyePatch (round the eyes), eyeStripe (back from them), legColor (whole legs) and yoke (a band over the shoulders); pouches: true, which cheeks (0 to 1) fills; beard, lashes, folds (in thick skin): true; mane throat (hair under the neck); markings dorsal (a stripe down the back), rosettes or dottedRosettes (rings of spots); iris a color, pupil bar or slit; tusks in the jaw; mouth (0 shut to 1 open) as wide as gape, in degrees; underside: tapered (a paler underside that narrows out of sight behind the legs, as a species' does); and the poses graze and, on paws, upright (sat up on its haunches, its forepaws at its mouth; what it eats goes on its anchor held). Some species do one thing more, refused on any other: spines (true, or the color of their tips) that curl (0 to 1) rolls it into a ball of; feet hooks, by which hang: true hangs it from a branch, its back down; feet spades, whose strokes dig counts, with tunnel: true for the earth round it; tail paddle, whose owner is at work on a tree or a dam, done (0 to 1) of the way; horns antlers, dropped and grown again as year counts on from September, the coat going to winterColor for the winter; a coat alone, as a snowshoe hare's, turns with year too. webbed: true webs the hind feet. Its proportions add withers, croup, sway, belly, arch (the neck's bow), rise and tilt (the neck's and the face's degrees), profile (the nose line, dished below 0), haunch, hindFeet, taper, hump, horns, eyes and carriage (degrees the tail is held up). age: young is smaller, a larger head, longer legs. color: tan, golden, cream, brown, chestnut, black, gray, white or any; belly: a paler underside (true, or a color); accent colors markings, mane and tuft; muzzleColor the muzzle; socks the lower legs and feet (long legs); tailTip the end of the tail; outline: a color for a cartoon line, heavy round the animal and thin inside; without one, figures are flat, parts told apart by tone: use it sparingly, to stand a figure off a busy picture. mood: calm (the default), relaxed, happy, alert, anxious, afraid; relaxed and happy pant on paws without whiskers, else close the eyes softly. Or drive unease (0 to 1: it sinks, ears pin back, tail tucks, its eyes' whites show), alert (head, ears and tail up) and pant (mouth open, tongue out, on any build), each winning over the mood. wag, lick and sniff count wags, tongue flicks and nose twitches (animate a param from 0 to 3 for three). eyes: 1 open, 0 shut. howl (0 to 1, on a modeled body) throws the head up, the ears back and the mouth round. pose: stand, sit, lie, bow, run; amount (0 to 1) carries it in. reach puts a paw (pawFront, pawBack, pawFrontFar, pawBackFar) on a point, [x, y] or named (\"ball\"), the leg bending to it; stride counts a walk's strides: animate a param from 0 to 4 for four; gait: walk, trot (legs across from each other together) or pace (a side's two together), or on a modeled body a fast one, each count a leap out of the pose and back: gallop (hind feet, then fore, then gathered in the air), rotary (a gallop in the air twice, gathered and at full stretch), bound (hind feet together, then fore), hop (hind feet landing together ahead of where the fore stood) or singlefoot (one foot after another, never all in the air). runs names the fast gait the pose run holds and strides in, the strides flowing on, where without it run is a long trot; proportions.flex (0 to 2) is how far the back bends in it. forelegs: folded (the default), ahead or splayed, as the front comes down to bow or graze. joints adds degrees to ears (back), tail (up), head (up) and face (down). facing: right or left. Anchors: mouth, nose, eye, ear, head (its top), tail (its tip), rump, paw, held (between the forepaws), saddle (where a rider sits: {\"on\": \"mount\"} in the place of what rides it). Keyed parts include head, ear, earTip, earTuft, cheekRuff, eye, mouth, nose, snout, trunk, tusks, whiskers, body, tail, legFront, legBack, mane, horns, and on a modeled body lowerJaw, hump, fleece, folds, cloven, footPad, toes; opened, esophagus, rumen (gas, mat, fluid), reticulum, omasum, abomasum, smallIntestine, feed, cud; of a lining, papillae, honeycomb, leaves, stomachFolds, glands; and spines, claws, branch, tunnel, molehill, spoil, tree, stump, chips, dam, pond, lodge, chamber, entrances, antlers, velvet, castAntlers.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  nodeProps: ["reach.*"],
  blends: ["pose", "amount", "facing"],
  render: (p: Props, ctx) => {
    const b = buildIn(p, ctx);
    return p.organ === undefined ? drawQuadruped(b) : liningOf(p.organ);
  },
  anchors: (p: Props, ctx) =>
    p.organ === undefined && wholeNow(p)
      ? quadrupedAnchors(buildIn(p, ctx))
      : {},
  absent: (p: Props, ctx) =>
    p.organ === undefined
      ? hiddenNow(p, ctx)
      : Object.fromEntries(
          Object.keys(quadrupedAnchors(buildIn(p, ctx))).map((k) => [
            k,
            `"organ": "${p.organ}" draws only that stomach's lining: leave "organ" out to see the animal`,
          ]),
        ),
  bounds: (p: Props) =>
    p.organ === undefined
      ? quadrupedBounds(buildOf(p))
      : [-LINING, -LINING, LINING, LINING],
});
