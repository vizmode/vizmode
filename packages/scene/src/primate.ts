/**
 * Primate: an ape, a monkey or a lemur, built from its parts, from the
 * side or the front, facing either way (notebooks/assets.md, "Primate").
 *
 * Its bones are laid out as Person's are (biped.ts): hips, a trunk, a
 * head, two-segment arms and legs. It is its own plan rather than
 * Person grown, because Person's bones have fixed lengths in a flat
 * drawing, and a primate's lengths are what set it apart: here they are
 * measured in three dimensions and set from a species' references. Its
 * arms are as long as its legs or longer (the intermembral index, arm
 * over leg), its hands and feet grasp, with an opposable first toe, its
 * face looks forward over a muzzle from flat to a baboon's, under a
 * brow ridge, and a monkey may have a tail.
 *
 * So it is posed as a body is posed here: the trunk placed, and each
 * limb a two-bone chain solved by skeleton.ts's inverse kinematics onto
 * what it stands on, hangs from or reaches for. On all fours, the slope
 * of its back follows from its proportions: the hands planted under the
 * shoulders, on the knuckles, fists or palms, and the legs under the
 * hips, the trunk pitches until the two meet, so a gorilla's long arms
 * raise its shoulders and a lemur's short ones lower them. Each limb
 * lies in its own upright plane beside the body, so the same stance
 * draws from the side and from the front, a limb turned toward the
 * viewer foreshortened by its own geometry.
 *
 * Its gaits are counted motions at rest on whole counts: in one count,
 * each limb takes its one step in turn while the others slide back
 * under the body, in place, so a count of 3 is three strides and a
 * whole count draws the animal standing. Walking on all fours steps
 * hind, fore, hind, fore in a diagonal sequence; upright, the feet step
 * in turn; hanging, the hands swing arm over arm along the branch; and
 * climbing, the hands and feet climb the trunk in turn.
 *
 * It is drawn flat, as Person is: no outline round its parts, the near
 * limbs lit a little and the far ones a step darker, and a dark coat
 * lit along its top so it shows on the dark ground. Nothing it draws
 * goes into the ground: a tail, hair or a mane meets it and lies along
 * it. Its layout box is measured on its drawing in every pose, mood and
 * gait, so it never moves whatever the animal does.
 */

import type { Tones } from "./anatomy.ts";
import {
  isDark,
  mirrored,
  painted,
  silhouette,
  stepOn,
  toned,
  tonesOf,
} from "./anatomy.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, named, path, polygon } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as P from "./path.ts";
import {
  checkReaches,
  reachPoints,
  reachProp,
  turning,
  warnMisses,
} from "./posing.ts";
import type { Miss } from "./skeleton.ts";
import { gaitPhase, twoBone } from "./skeleton.ts";
import { suggest } from "./suggest.ts";
import * as libm from "./libm.ts";

const D = Math.PI / 180;

// ----- The build ------------------------------------------------------------

/** What a primate puts its weight on when it walks on all fours. */
export const PRIMATE_WALKS = ["knuckles", "fists", "palms"] as const;
/**
 * Its tail: none (an ape's), hanging, broken (a baboon's, erect for its
 * first quarter, then dropping), prehensile (a spider monkey's, curled
 * at its tip, gripping a branch as a fifth limb), or question (a
 * lemur's, carried upright with its tip curving away).
 */
export const PRIMATE_TAILS = [
  "none",
  "hanging",
  "broken",
  "prehensile",
  "question",
] as const;
export const PRIMATE_EARS = ["round", "pointed"] as const;
export const PRIMATE_HAIR = ["short", "shaggy"] as const;
/** How it carries its arms walking upright: low, or raised (a gibbon's). */
export const PRIMATE_CARRY = ["low", "raised"] as const;
export const PRIMATE_POSES = [
  "stand",
  "upright",
  "sit",
  "lie",
  "hang",
  "climb",
] as const;
export type PrimatePose = (typeof PRIMATE_POSES)[number];

/**
 * A mood as five numbers a param can drive: rise (0 to 1, up on its
 * limbs), look (-1 down to 1 up), mouth (0 to 1, open, the canines
 * bared), bristle (0 to 1, the hair raised) and eyes (1 open, 0 shut).
 * Grooming, feeding and display also say where the hands go.
 */
export interface PrimateFeeling {
  readonly rise: number;
  readonly look: number;
  readonly mouth: number;
  readonly bristle: number;
  readonly eyes: number;
}

export const PRIMATE_MOOD_TABLE: Readonly<Record<string, PrimateFeeling>> = {
  calm: { rise: 0, look: 0, mouth: 0, bristle: 0, eyes: 1 },
  alert: { rise: 1, look: 0.5, mouth: 0, bristle: 0.3, eyes: 1 },
  display: { rise: 0.6, look: 0.25, mouth: 1, bristle: 1, eyes: 1 },
  grooming: { rise: 0, look: -0.8, mouth: 0, bristle: 0, eyes: 0.75 },
  feeding: { rise: 0.2, look: 0, mouth: 0.3, bristle: 0, eyes: 1 },
  resting: { rise: 0, look: -0.45, mouth: 0, bristle: 0, eyes: 0 },
};
export const PRIMATE_MOODS = Object.keys(PRIMATE_MOOD_TABLE);

/** The poses each mood can be shown in. */
const MOOD_POSES: Readonly<Record<string, readonly PrimatePose[]>> = {
  calm: PRIMATE_POSES,
  alert: ["stand", "upright", "sit", "hang", "climb"],
  display: ["stand", "upright", "sit"],
  grooming: ["sit", "lie"],
  feeding: ["sit", "upright", "hang", "lie"],
  resting: ["sit", "lie"],
};

/** Why a mood is held in a pose, for the refusal. */
const MOOD_WHY: Readonly<Record<string, string>> = {
  alert: "a primate lying down is not alert",
  display: "a display is made standing, upright or sitting, the hands free",
  grooming: "grooming takes both hands, sitting or lying",
  feeding: "feeding brings a hand to the mouth, which needs one free",
  resting: "a primate rests sitting or lying",
};

interface Colors {
  readonly coat: string;
  readonly face: string;
  readonly muzzle: string;
  readonly hands: string;
  readonly feet: string;
  readonly belly: string | null;
  readonly accent: string;
  readonly saddle: string | null;
  readonly mask: string | null;
  readonly ring: string | null;
  readonly iris: string;
}

/** The lengths and widths of a build, the trunk (hip to shoulder) 1. */
interface Sizes {
  readonly upper: number;
  readonly fore: number;
  readonly hand: number;
  readonly thigh: number;
  readonly shin: number;
  readonly foot: number;
  /** Head radius and neck. */
  readonly r: number;
  readonly neck: number;
  /** Half the shoulders' and the hips' width. */
  readonly sx: number;
  readonly hx: number;
  /** The trunk's half width from the front and half depth from the side, at chest and hips. */
  readonly chestW: number;
  readonly chestD: number;
  readonly hipW: number;
  readonly hipD: number;
  /** Limb radii: shoulder, elbow, wrist, hip, knee, ankle. */
  readonly arm: readonly [number, number, number];
  readonly leg: readonly [number, number, number];
  /** The tail's length. */
  readonly tail: number;
}

export interface PrimateBuild {
  readonly walk: (typeof PRIMATE_WALKS)[number];
  readonly tail: (typeof PRIMATE_TAILS)[number];
  readonly ears: (typeof PRIMATE_EARS)[number];
  readonly hair: (typeof PRIMATE_HAIR)[number];
  readonly carry: (typeof PRIMATE_CARRY)[number];
  readonly thumb: boolean;
  readonly crest: boolean;
  readonly cheeks: boolean;
  readonly mane: boolean;
  /** How far the muzzle projects, 0 flat to about 1.5, and the brow ridge, 0 to 1. */
  readonly muzzle: number;
  readonly brow: number;
  readonly earSize: number;
  readonly tailBands: number;
  readonly s: Sizes;
  readonly colors: Colors;
  readonly outline?: string;
  readonly branch: boolean;
  readonly pose: PrimatePose;
  readonly mood: string;
  readonly feeling: PrimateFeeling;
  readonly stride: number;
  readonly beat: number;
  readonly reach: Readonly<Record<string, Vec>>;
  readonly facing: "right" | "left" | "front";
  /** While a set moves its pose: where it was, and how far it has come. */
  readonly from?: { readonly build: PrimateBuild; readonly t: number };
  readonly turn?: {
    readonly squash: number;
    readonly about: number;
    readonly shift: number;
  };
}

/**
 * The plan's own proportions, a chimpanzee's, the trunk from hip joint
 * to shoulder joint 1. With an intermembral index of 106 (arm over leg),
 * the legs, thigh and shin, are 1.24: the length that brings the drawn
 * arm span over height (1.46), arm over height (0.61) and height over
 * head and body (1.59) nearest the references together, ADW's 1.5, 0.55
 * from Wikipedia's 83 cm arm and 150 cm height, and ADW's 1.73 from its
 * ranges (notebooks/assets.md, "Primate"). The hand is 0.45 of the
 * trunk, the foot 0.5, the head's radius 0.25.
 */
const LEGS = 1.24;
const HAND = 0.45;
const FOOT = 0.5;
const HEAD = 0.25;
/** The thigh's share of the leg, and the upper arm's of the arm. */
const THIGH = 0.53;
const UPPER = 0.53;

/** How high the ankle stands. */
const ANKLE = 0.07;

// ----- Positions ------------------------------------------------------------

/** A point of the body: forward, up, and out to the near side. */
type V3 = readonly [number, number, number];

const add3 = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul3 = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot3 = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len3 = (a: V3): number => Math.sqrt(dot3(a, a));
const norm3 = (a: V3): V3 => {
  const l = len3(a);
  return l < 1e-9 ? [0, -1, 0] : mul3(a, 1 / l);
};
const lerp3 = (a: V3, b: V3, t: number): V3 => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];
/** A direction in the upright plane, degrees from forward. */
const dir = (deg: number): V3 => [libm.cos(deg * D), libm.sin(deg * D), 0];
const at = (deg: number, r: number): Vec => [
  r * libm.cos(deg * D),
  r * libm.sin(deg * D),
];

export const PRIMATE_LIMBS = ["hand", "handFar", "foot", "footFar"] as const;
type LimbName = (typeof PRIMATE_LIMBS)[number];

/** A hand's or a foot's carriage: its direction, and how curled it is. */
interface Digits {
  /** Its direction in the upright plane, degrees from forward. */
  readonly dir: number;
  /** How much of its direction follows the forearm or shin instead, 0 to 1. */
  readonly follow: number;
  readonly curl: number;
}

/** How the tail is carried: its start, and its turn along each tenth. */
interface TailPose {
  readonly dir: number;
  readonly bend: readonly number[];
}

/** A support it holds: a branch overhead, or a trunk it climbs. */
interface Support {
  /** A branch's height, and its run along x (side) or z (front). */
  readonly bar: number | null;
  readonly tree: number | null;
}

/** Where everything goes, before the limbs are solved. */
interface Stance {
  readonly hip: V3;
  /** The trunk's pitch from forward, 90 upright. */
  readonly trunk: number;
  /** The head's direction from the neck, and its face's tilt. */
  readonly head: number;
  readonly tilt: number;
  readonly ends: Readonly<Record<LimbName, V3>>;
  /** Which way each elbow and knee bends. */
  readonly hints: Readonly<Record<LimbName, V3>>;
  readonly digits: Readonly<Record<LimbName, Digits>>;
  readonly tail: TailPose;
  /** How much of the food shows, 0 to 1. */
  readonly food: number;
  readonly support: Support;
  /** How far the near arm's chest-beat is in, for the hand's shape. */
  readonly cup: number;
}

// ----- Counted motions ------------------------------------------------------

/**
 * One count of a gait in which `n` limbs each step once, in turn, while
 * the others slide back under the body, so the body stays in place:
 * limb `i` of `n`, how far along it is from its stance (in strides,
 * `span` the stride) and how far lifted (0 to 1). Every limb is at its
 * stance on whole counts, so a gait rests there exactly.
 */
export function sequenced(
  count: number,
  i: number,
  n: number,
  span: number,
): { readonly along: number; readonly lift: number } {
  const t = gaitPhase(count) * n;
  if (t === 0) {
    return { along: 0, lift: 0 };
  }
  const w = Math.min(n - 1, Math.floor(t));
  const u = t - w;
  const slide = span / n;
  const start = -i * slide;
  const end = start + (n - 1) * slide;
  if (w < i) {
    return { along: -(w + u) * slide, lift: 0 };
  }
  if (w === i) {
    return {
      along: lerp(start, end, smoothstep(u)),
      lift: libm.sin(Math.PI * u),
    };
  }
  return { along: end - (w - i - 1 + u) * slide, lift: 0 };
}

// ----- Stances --------------------------------------------------------------

const UP: V3 = [0, 1, 0];

/** A hand planted on the ground: the knuckles, a fist, or the palm. */
function plantedHand(b: PrimateBuild): Digits {
  return b.walk === "palms"
    ? { dir: -4, follow: 0, curl: 0 }
    : { dir: -90, follow: 0, curl: b.walk === "fists" ? 1 : 0.8 };
}

/** How high a planted hand holds the wrist off the ground. */
function wristHeight(b: PrimateBuild): number {
  // On its knuckles or fist, the curled fingers stand under the wrist,
  // as long as the hand drawn curled, and as thick as the hand.
  const curl = plantedHand(b).curl;
  return b.walk === "palms"
    ? b.s.arm[2] + 0.02
    : b.s.hand * (1 - 0.5 * curl) + b.s.arm[2] * 1.1;
}

const FLAT: Digits = { dir: 0, follow: 0, curl: 0.15 };
const HANGING: Digits = { dir: 0, follow: 1, curl: 0.35 };
const GRIP_UP: Digits = { dir: 90, follow: 0.3, curl: 0.85 };

/** The tail's carriage for a build in a pose. */
function tailPose(b: PrimateBuild, pose: PrimatePose, trunk: number): TailPose {
  const n = 10;
  const even = (k: number): number[] => Array.from({ length: n }, () => k);
  const back = trunk + 180;
  // Lying at rest, any tail drops behind to the ground and lies along it.
  if (pose === "lie" && b.tail !== "none") {
    return { dir: back + 25, bend: even(-1) };
  }
  switch (b.tail) {
    case "none":
      return { dir: back, bend: even(0) };
    case "broken":
      // Erect for its first quarter, then dropping sharply away.
      return pose === "sit" || pose === "lie"
        ? { dir: back - 20, bend: even(4) }
        : {
            dir: 112,
            bend: Array.from({ length: n }, (_, i) =>
              i === 3 ? 105 : i > 3 ? 3 : 0,
            ),
          };
    case "question":
      // Upright as it walks, its tip curling away behind: a question mark.
      return pose === "stand" || pose === "upright"
        ? {
            dir: 96,
            bend: Array.from({ length: n }, (_, i) => (i < 5 ? 2 : 22)),
          }
        : pose === "sit"
          ? { dir: back - 70, bend: even(-18) }
          : { dir: back + 10, bend: even(-6) };
    case "prehensile":
      // Up and back in a long arc, its tip curled, as on a branch.
      return pose === "hang" || pose === "climb"
        ? {
            dir: 112,
            bend: Array.from({ length: n }, (_, i) => (i < 7 ? 3 : -70)),
          }
        : pose === "sit" || pose === "lie"
          ? {
              dir: back - 30,
              bend: Array.from({ length: n }, (_, i) => (i < 6 ? 8 : 40)),
            }
          : {
              dir: 120,
              bend: Array.from({ length: n }, (_, i) => (i < 6 ? -6 : -45)),
            };
    case "hanging":
      return { dir: back - 40, bend: even(-8) };
  }
}

/** Where the shoulders are for a trunk. */
function shoulderOf(hip: V3, trunk: number): V3 {
  return add3(hip, dir(trunk));
}

/** The head's center for a stance: in front of the shoulders, on the neck. */
function headCenter(b: PrimateBuild, hip: V3, trunk: number, head: number): V3 {
  const { r, neck } = b.s;
  return add3(
    add3(shoulderOf(hip, trunk), mul3(dir(trunk), r * 0.15)),
    mul3(dir(head), neck + r * 0.85),
  );
}

/** The mouth, where a hand brings food. */
function mouthOf(b: PrimateBuild, c: V3, tilt: number): V3 {
  const { r } = b.s;
  const m = at(tilt - 40 + 8 * b.muzzle, r * (0.75 + 0.45 * b.muzzle));
  return add3(c, [m[0], m[1], 0]);
}

/** The middle of the chest's front, where hands beat. */
function chestOf(b: PrimateBuild, hip: V3, trunk: number): V3 {
  return add3(
    add3(hip, mul3(dir(trunk), 0.68)),
    mul3(dir(trunk - 90), b.s.chestD * 0.95),
  );
}

/** The middle of the back, where another's hand grooms. */
function backOf(b: PrimateBuild, hip: V3, trunk: number): V3 {
  return add3(
    add3(hip, mul3(dir(trunk), 0.5)),
    mul3(dir(trunk + 90), (b.s.chestD + b.s.hipD) / 2),
  );
}

/** A stance's limbs at rest in a pose, before gaits and moods move them. */
function stanceOf(b: PrimateBuild, front: boolean): Stance {
  const { s, feeling: f } = b;
  const arm = s.upper + s.fore;
  const leg = s.thigh + s.shin;
  const near = (lat: number): V3 => [0, 0, lat];
  const elbowBack: V3 = [-1, -0.2, 0];
  const kneeAhead: V3 = [1, 0.2, 0];
  const hints = {
    hand: elbowBack,
    handFar: elbowBack,
    foot: kneeAhead,
    footFar: kneeAhead,
  };
  const noSupport: Support = { bar: null, tree: null };
  const base = {
    food: 0,
    cup: 0,
    support: noSupport,
  };
  switch (b.pose) {
    case "stand": {
      // On all fours: the legs bent under the hips, the arms nearly
      // straight under the shoulders, and the trunk pitched until the
      // two meet, so the back's slope follows from the build.
      const lean = 8;
      const legExt = 0.8 + 0.06 * f.rise;
      const hipY = ANKLE + legExt * leg;
      const wrist = wristHeight(b);
      const armExt = 0.95 + 0.04 * f.rise;
      const shoulderY = wrist + armExt * arm * libm.cos(lean * D);
      const trunk = libm.asin(clamp((shoulderY - hipY) / 1, -0.6, 0.97)) / D;
      const hip: V3 = [0, hipY, 0];
      const sh = shoulderOf(hip, trunk);
      const handX = sh[0] + armExt * arm * libm.sin(lean * D);
      const footX = 0.1 * leg;
      const hand = plantedHand(b);
      const head = trunk * 0.4 + 34 + 30 * f.look;
      return {
        ...base,
        hip,
        trunk,
        head,
        tilt: -12 + 22 * f.look + 6 * f.rise,
        ends: {
          hand: [handX, wrist, s.sx],
          handFar: [handX, wrist, -s.sx],
          foot: [footX, ANKLE, s.hx],
          footFar: [footX, ANKLE, -s.hx],
        },
        hints,
        digits: { hand, handFar: hand, foot: FLAT, footFar: FLAT },
        tail: tailPose(b, "stand", trunk),
      };
    }
    case "upright": {
      const trunk = 76 + 10 * f.rise;
      const hip: V3 = [0, ANKLE + 0.93 * leg, 0];
      const sh = shoulderOf(hip, trunk);
      const wrist = wristHeight(b);
      let hand: V3;
      let handFar: V3;
      let dh: Digits = HANGING;
      let food = 0;
      let cup = 0;
      if (b.mood === "display") {
        const c = chestOf(b, hip, trunk);
        hand = add3(c, [0.1 + 0.12 * arm, -0.06, s.sx * 0.55]);
        handFar = add3(c, [0.1 + 0.12 * arm, -0.06, -s.sx * 0.55]);
        dh = { dir: 80, follow: 0.2, curl: 0.6 };
        cup = 1;
      } else if (b.carry === "raised") {
        // A gibbon walks upright with its arms raised for balance.
        hand = add3(sh, [0.38 * arm, 0.72 * arm, s.sx]);
        handFar = add3(sh, [-0.3 * arm, 0.74 * arm, -s.sx]);
        dh = { dir: 0, follow: 1, curl: 0.4 };
      } else {
        const hang = (lat: number, x: number): V3 => [
          sh[0] + x * arm,
          Math.max(wrist, sh[1] - 0.94 * arm),
          lat,
        ];
        hand = hang(s.sx, 0.16);
        handFar = hang(-s.sx, 0.06);
      }
      if (b.mood === "feeding") {
        const c = headCenter(b, hip, trunk, trunk + 8);
        hand = add3(mouthOf(b, c, 0), [
          -0.04,
          -0.1 - s.hand * 0.45,
          s.sx * 0.3,
        ]);
        food = 1;
      }
      return {
        ...base,
        food,
        cup,
        hip,
        trunk,
        head: trunk + 8,
        tilt: -4 + 20 * f.look,
        ends: {
          hand,
          handFar,
          // Staggered by most of a foot, so each shows from the side.
          foot: [0.01 * leg + 0.35 * s.foot, ANKLE, s.hx],
          footFar: [0.01 * leg - 0.35 * s.foot, ANKLE, -s.hx],
        },
        hints: {
          ...hints,
          ...(b.carry === "raised" && b.mood !== "display"
            ? { hand: [0.3, -1, 0.6] as V3, handFar: [-0.6, -1, -0.6] as V3 }
            : {}),
        },
        digits: {
          hand: b.mood === "feeding" ? { dir: 72, follow: 0, curl: 0.7 } : dh,
          handFar: dh,
          foot: FLAT,
          footFar: FLAT,
        },
        tail: tailPose(b, "upright", trunk),
      };
    }
    case "sit": {
      const trunk =
        78 +
        10 * f.rise -
        (b.mood === "resting" ? 16 : 0) +
        (b.mood === "grooming" ? -8 : 0);
      const hip: V3 = [0, s.hipD * 0.9, 0];
      // The feet apart along the ground, so neither hides the other.
      const foot: V3 = [0.6 * leg, ANKLE, s.hx * 1.5];
      const footFar: V3 = [0.6 * leg - 0.7 * s.foot, ANKLE, -s.hx * 1.5];
      // The knees, where the hands rest: solved as the legs will be.
      const kneeOf = (end: V3, lat: number): V3 =>
        limbSolve(add3(hip, near(lat)), end, s.thigh, s.shin, [
          0.3,
          1,
          0.3 * Math.sign(lat),
        ]).mid;
      const knee = kneeOf(foot, s.hx);
      const kneeFar = kneeOf(footFar, -s.hx);
      const onKnee = (k: V3, lat: number): V3 => [
        k[0] - 0.02,
        k[1] + s.leg[1] + s.arm[2],
        lat,
      ];
      const wrist = wristHeight(b);
      let hand: V3 = onKnee(knee, s.sx * 0.9);
      let handFar: V3 = onKnee(kneeFar, -s.sx * 0.9);
      let dh: Digits = { dir: -30, follow: 0.6, curl: 0.55 };
      let dFar: Digits = dh;
      let food = 0;
      const head = trunk + 6 - (b.mood === "grooming" ? 30 : 0);
      const tilt = -4 + 24 * f.look;
      if (b.mood === "alert") {
        hand = [0.36 * leg, wrist, s.sx];
        handFar = [0.3 * leg, wrist, -s.sx];
        dh = plantedHand(b);
        dFar = dh;
      } else if (b.mood === "display") {
        const sh = shoulderOf(hip, trunk);
        hand = add3(sh, [0.42 * arm, 0.6 * arm, s.sx]);
        handFar = add3(sh, [0.1 * arm, 0.7 * arm, -s.sx]);
        dh = { dir: 0, follow: 1, curl: 0.5 };
        dFar = dh;
      } else if (b.mood === "feeding") {
        const c = headCenter(b, hip, trunk, head);
        hand = add3(mouthOf(b, c, tilt), [
          -0.04,
          -0.1 - s.hand * 0.45,
          s.sx * 0.3,
        ]);
        dh = { dir: 72, follow: 0, curl: 0.7 };
        food = 1;
      } else if (b.mood === "grooming") {
        // The far hand on its knee, the near one picking through the hair
        // of the far forearm, the head bent over it.
        const far = limbSolve(
          add3(shoulderOf(hip, trunk), near(-s.sx)),
          handFar,
          s.upper,
          s.fore,
          elbowBack,
        );
        hand = add3(lerp3(far.mid, far.end, 0.45), [
          0.02,
          s.arm[1] + 0.04,
          0.05,
        ]);
        dh = { dir: -60, follow: 0, curl: 0.5 };
      }
      return {
        ...base,
        food,
        hip,
        trunk,
        head,
        tilt,
        ends: { hand, handFar, foot, footFar },
        hints: {
          // Grooming, the elbow drops and turns out, the hand in front.
          hand: b.mood === "grooming" ? [0.1, -1, 0.8] : elbowBack,
          handFar: elbowBack,
          foot: [0.3, 1, 0.3],
          footFar: [0.3, 1, -0.3],
        },
        digits: { hand: dh, handFar: dFar, foot: FLAT, footFar: FLAT },
        tail: tailPose(b, "sit", trunk),
      };
    }
    case "lie": {
      // Prone, the chin on the folded forearms, the chest resting on the
      // ground as the hips do: the trunk rises from the hips until the
      // chest, drawn round its middle a little below the shoulders, clears
      // the ground from the side and, wider, from the front.
      let rise = 0;
      for (let i = 0; i < 4; i++) {
        const rf = lerp(s.chestD, s.chestW, rise);
        rise = clamp(
          Math.max(
            (s.chestD - s.hipD) / (1 - 0.3 * s.chestD),
            (rf - s.hipD) / (1 - 0.35 * rf),
          ),
          0,
          0.9,
        );
      }
      const trunk = Math.max(2, libm.asin(rise) / D);
      const hip: V3 = [-0.5, s.hipD, 0];
      const sh = shoulderOf(hip, trunk);
      const fold = (lat: number): V3 => [
        sh[0] + 0.42 * arm,
        s.arm[2] + 0.01,
        lat,
      ];
      let hand = fold(s.sx * 0.2);
      let food = 0;
      let dh: Digits = { dir: 180, follow: 0, curl: 0.4 };
      // The head looks down only until its muzzle meets the ground: a
      // long muzzle keeps it higher.
      let head = 14 + 10 * f.look;
      let tilt = -8 + 10 * f.look;
      const low = (): boolean => {
        const c = headCenter(b, hip, trunk, head);
        // The crown's mane, if it has one, is wider than the head.
        return (
          c[1] < s.r * (b.mane ? 1.1 : 1.02) ||
          mouthOf(b, c, tilt)[1] < s.r * 0.35
        );
      };
      for (let i = 0; i < 30 && low(); i++) {
        head += 1;
        tilt += 2;
      }
      if (b.mood === "feeding") {
        // Lying, it eats from the hand on the ground under its mouth,
        // the arm resting, never raised above the body.
        const c = headCenter(b, hip, trunk, head);
        const m = mouthOf(b, c, tilt);
        hand = [m[0] + 0.02, s.arm[2] + 0.01, s.sx * 0.3];
        dh = { dir: 150, follow: 0, curl: 0.7 };
        food = 1;
      } else if (b.mood === "grooming") {
        // The hand over the far forearm, both lying on the ground.
        hand = add3(fold(-s.sx * 0.2), [-0.2 * arm, 0, s.arm[2] * 1.5]);
        dh = { dir: 180, follow: 0, curl: 0.5 };
      }
      // The folded knee rests on the ground, a thigh's reach ahead of
      // the hip, and the shin lies back from it along the ground.
      const kneeY = s.leg[1] + 0.01;
      const tuck =
        0.97 *
          Math.sqrt(
            Math.max(0, libm.pow(s.thigh, 2) - libm.pow(hip[1] - kneeY, 2)),
          ) -
        0.93 * s.shin;
      return {
        ...base,
        food,
        hip,
        trunk,
        head,
        tilt,
        ends: {
          hand,
          handFar: fold(-s.sx * 0.2),
          // Loose on the ground: the near leg folded under the belly,
          // the knee forward and the foot back by the rump, the far leg
          // lying out behind, the knee bent a little to the side.
          foot: [hip[0] + tuck, ANKLE + 0.02, s.hx + 0.1 * leg],
          footFar: [hip[0] - 0.8 * leg, ANKLE + 0.02, -s.hx - 0.35 * leg],
        },
        hints: {
          // The elbows out to the sides on the ground, never through it.
          hand: [0, b.mood === "grooming" ? 0.45 : 0.15, 1],
          handFar: [0, 0.15, -1],
          foot: [1, -0.2, 0.2],
          footFar: [0, 0.1, -1],
        },
        digits: {
          hand: dh,
          handFar: { dir: 180, follow: 0, curl: 0.4 },
          foot: { dir: 0, follow: 0, curl: 0.3 },
          footFar: { dir: 180, follow: 0, curl: 0.2 },
        },
        tail: tailPose(b, "lie", trunk),
      };
    }
    case "hang": {
      const reachArm = 0.97 * arm;
      const bar = hangBar(b);
      const spread = libm.sin(HANG_SPREAD * D) * reachArm;
      const shoulderY = bar - libm.cos(HANG_SPREAD * D) * reachArm;
      let hand: V3 = front ? [0, bar, spread] : [spread, bar, s.sx * 0.4];
      let handFar: V3 = front ? [0, bar, -spread] : [-spread, bar, -s.sx * 0.4];
      let shY = shoulderY;
      let food = 0;
      let dh = GRIP_UP;
      if (b.mood === "feeding") {
        // By one arm, the other bringing food to the mouth.
        handFar = [0, bar, front ? -s.sx * 0.3 : -s.sx * 0.2];
        shY = bar - reachArm;
        food = 1;
        dh = { dir: 72, follow: 0, curl: 0.7 };
      }
      const trunk = 90;
      const hip: V3 = [0, shY - 1, 0];
      const head = 96 + 30 * f.look;
      const tilt = 4 + 26 * f.look;
      if (b.mood === "feeding") {
        const c = headCenter(b, hip, trunk, head);
        hand = add3(mouthOf(b, c, tilt), [
          -0.04,
          -0.1 - s.hand * 0.45,
          s.sx * 0.3,
        ]);
      }
      return {
        ...base,
        food,
        hip,
        trunk,
        head,
        tilt,
        support: { bar, tree: null },
        ends: {
          hand,
          handFar,
          foot: [0.16 * leg, hip[1] - 0.82 * leg, s.hx],
          footFar: [0.06 * leg, hip[1] - 0.86 * leg, -s.hx],
        },
        hints: {
          hand: [-1, 0, 0.6],
          handFar: [-1, 0, -0.6],
          foot: kneeAhead,
          footFar: kneeAhead,
        },
        digits: {
          hand: b.mood === "feeding" ? dh : GRIP_UP,
          handFar: GRIP_UP,
          foot: { dir: -60, follow: 0.5, curl: 0.5 },
          footFar: { dir: -60, follow: 0.5, curl: 0.5 },
        },
        tail: tailPose(b, "hang", trunk),
      };
    }
    case "climb": {
      // Up a trunk ahead of it, the body leaning in, hands and feet
      // gripping the bark.
      const trunk = 84;
      const tree = s.chestD + 0.22;
      const hip: V3 = [0, ANKLE + 0.6 * leg + 0.4, 0];
      const sh = shoulderOf(hip, trunk);
      const grip = tree - 0.02;
      return {
        ...base,
        hip,
        trunk,
        head: 92 + 30 * f.look,
        tilt: 6 + 26 * f.look,
        support: { bar: null, tree },
        ends: {
          hand: [grip, sh[1] + 0.42 * arm, s.sx * 0.5],
          handFar: [grip, sh[1] + 0.08 * arm, -s.sx * 0.5],
          foot: [grip, hip[1] - 0.2 * leg, s.hx * 1.2],
          footFar: [grip, hip[1] - 0.42 * leg, -s.hx * 1.2],
        },
        hints: {
          hand: [-0.4, -1, 0.6],
          handFar: [-0.4, -1, -0.6],
          foot: [0.2, 1, 0.8],
          footFar: [0.2, 1, -0.8],
        },
        digits: {
          hand: { dir: 70, follow: 0, curl: 0.8 },
          handFar: { dir: 70, follow: 0, curl: 0.8 },
          foot: { dir: 80, follow: 0, curl: 0.7 },
          footFar: { dir: 80, follow: 0, curl: 0.7 },
        },
        tail: tailPose(b, "climb", trunk),
      };
    }
  }
}

/** How far each hand is out along the branch from the shoulders, hanging, in degrees of the arm. */
const HANG_SPREAD = 30;

/**
 * The branch's height: hanging, the feet just clear of the ground, the
 * toes hanging below them included, even at the lowest of a swing,
 * when the body hangs from one straight arm.
 */
function hangBar(b: PrimateBuild): number {
  const leg = b.s.thigh + b.s.shin;
  return (
    ANKLE +
    0.06 +
    0.8 * b.s.foot +
    0.86 * leg +
    1 +
    0.97 * (b.s.upper + b.s.fore)
  );
}

// ----- Gaits ----------------------------------------------------------------

/** A stance moved by the build's gait, at its count. */
function gaited(b: PrimateBuild, st: Stance, front: boolean): Stance {
  const { s } = b;
  const leg = s.thigh + s.shin;
  const arm = s.upper + s.fore;
  const along = (v: V3, d: number): V3 =>
    front ? [v[0], v[1], v[2]] : [v[0] + d, v[1], v[2]];
  // On a whole count every limb is at its stance: the gait rests.
  if (gaitPhase(b.stride) !== 0) {
    switch (b.pose) {
      case "stand": {
        // A diagonal sequence: hind, the other side's fore, hind, fore.
        const span = 0.42 * leg;
        const order: LimbName[] = ["foot", "handFar", "footFar", "hand"];
        const ends = { ...st.ends };
        for (const [i, k] of order.entries()) {
          const g = sequenced(b.stride, i, 4, span);
          const lift = (k.startsWith("hand") ? 0.1 * arm : 0.12 * leg) * g.lift;
          ends[k] = add3(st.ends[k], [front ? 0 : g.along, lift, 0]);
        }
        const bob = 0.012 * libm.sin(4 * Math.PI * gaitPhase(b.stride));
        return { ...st, ends, hip: add3(st.hip, [0, bob, 0]) };
      }
      case "upright": {
        const span = 0.5 * leg;
        const ends = { ...st.ends };
        const order: LimbName[] = ["foot", "footFar"];
        let swing = 0;
        for (const [i, k] of order.entries()) {
          const g = sequenced(b.stride, i, 2, span);
          ends[k] = add3(along(st.ends[k], g.along), [
            0,
            0.1 * leg * g.lift,
            0,
          ]);
          swing += i === 0 ? g.along : -g.along;
        }
        // The arms swing against the legs, unless raised or beating.
        if (
          b.carry !== "raised" &&
          b.mood !== "display" &&
          b.mood !== "feeding"
        ) {
          ends.hand = along(st.ends.hand, -0.3 * swing);
          ends.handFar = along(st.ends.handFar, 0.3 * swing);
        }
        const bob = 0.02 * libm.sin(4 * Math.PI * gaitPhase(b.stride));
        return { ...st, ends, hip: add3(st.hip, [0, bob, 0]) };
      }
      case "hang":
        return brachiating(b, st, front);
      case "climb": {
        const span = 0.32 * leg;
        const order: LimbName[] = ["hand", "footFar", "handFar", "foot"];
        const ends = { ...st.ends };
        for (const [i, k] of order.entries()) {
          const g = sequenced(b.stride, i, 4, span);
          ends[k] = add3(st.ends[k], [-0.12 * g.lift, g.along, 0]);
        }
        return { ...st, ends };
      }
      default:
        return st;
    }
  }
  return st;
}

/**
 * Hanging, the hands swing arm over arm along the branch: the hand
 * behind lets go and swings forward past the other to the next hold
 * while the holding hand slides back, the body swinging under it like
 * a pendulum, in place.
 */
function brachiating(b: PrimateBuild, st: Stance, front: boolean): Stance {
  const { s } = b;
  const arm = s.upper + s.fore;
  const reachArm = 0.97 * arm;
  const bar = st.support.bar!;
  const d = libm.sin(HANG_SPREAD * D) * reachArm;
  const span = 4 * d;
  // The far hand, behind at rest, swings first.
  const swingFar = sequenced(b.stride, 0, 2, span);
  const swingNear = sequenced(b.stride, 1, 2, span);
  const holdAt = (base: number, g: { along: number }): number => base + g.along;
  const xFar = holdAt(-d, swingFar);
  const xNear = holdAt(d, swingNear);
  // Which hand holds: the one not swinging, or both between swings.
  const holding = swingFar.lift > 0 ? xNear : swingNear.lift > 0 ? xFar : 0;
  const both = swingFar.lift === 0 && swingNear.lift === 0;
  const hx = both ? 0 : holding;
  const shY = both
    ? bar - libm.cos(HANG_SPREAD * D) * reachArm
    : bar - Math.sqrt(Math.max(0, reachArm * reachArm - hx * hx));
  // The body swings with the arm it hangs from, the legs trailing.
  const swing = both ? 0 : -libm.asin(clamp(hx / reachArm, -1, 1)) / D;
  const trunk = 90 + 0.8 * swing;
  const hip = add3(shoulderOf([0, 0, 0], trunk), [0, 0, 0]);
  const hipAt: V3 = [-hip[0], shY - hip[1], 0];
  const drop = (g: { lift: number }): number => 0.32 * arm * g.lift;
  const leg = s.thigh + s.shin;
  const legDir = dir(trunk + 180 + 0.6 * swing);
  const footAt = (lat: number, k: number): V3 =>
    add3(add3(hipAt, mul3(legDir, k * leg)), [0.1 * leg, 0, lat]);
  const place = (x: number, g: { lift: number }, lat: number): V3 =>
    front ? [0, bar - drop(g), x] : [x, bar - drop(g), lat];
  return {
    ...st,
    hip: hipAt,
    trunk,
    head: st.head + 0.5 * swing,
    ends: {
      hand: place(xNear, swingNear, front ? 0 : s.sx * 0.4),
      handFar: place(xFar, swingFar, front ? 0 : -s.sx * 0.4),
      foot: footAt(s.hx, 0.82),
      footFar: footAt(-s.hx, 0.86),
    },
    digits: {
      ...st.digits,
      hand: swingNear.lift > 0.15 ? HANGING : GRIP_UP,
      handFar: swingFar.lift > 0.15 ? HANGING : GRIP_UP,
    },
  };
}

/** Chest beats, in display standing upright: each hand strikes in turn. */
function beating(b: PrimateBuild, st: Stance): Stance {
  if (gaitPhase(b.beat) === 0) {
    return st;
  }
  const c = chestOf(b, st.hip, st.trunk);
  const out = (i: number): number => 1 - sequenced(b.beat, i, 2, 0).lift;
  const at = (i: number, lat: number): V3 =>
    add3(c, [
      0.02 + (0.08 + 0.12 * (b.s.upper + b.s.fore)) * out(i),
      -0.06,
      lat,
    ]);
  return {
    ...st,
    ends: {
      ...st.ends,
      hand: at(0, b.s.sx * 0.55),
      handFar: at(1, -b.s.sx * 0.55),
    },
  };
}

/** Two stances, `t` of the way from the first. */
function blendStance(a: Stance, c: Stance, t: number): Stance {
  const digits = (x: Digits, y: Digits): Digits => ({
    dir: lerp(x.dir, y.dir, t),
    follow: lerp(x.follow, y.follow, t),
    curl: lerp(x.curl, y.curl, t),
  });
  const rec = <T>(
    x: Readonly<Record<LimbName, T>>,
    y: Readonly<Record<LimbName, T>>,
    f: (p: T, q: T) => T,
  ): Record<LimbName, T> => ({
    hand: f(x.hand, y.hand),
    handFar: f(x.handFar, y.handFar),
    foot: f(x.foot, y.foot),
    footFar: f(x.footFar, y.footFar),
  });
  return {
    hip: lerp3(a.hip, c.hip, t),
    trunk: lerp(a.trunk, c.trunk, t),
    head: lerp(a.head, c.head, t),
    tilt: lerp(a.tilt, c.tilt, t),
    ends: rec(a.ends, c.ends, (p, q) => lerp3(p, q, t)),
    hints: rec(a.hints, c.hints, (p, q) => lerp3(p, q, t)),
    digits: rec(a.digits, c.digits, digits),
    tail: {
      dir: lerp(a.tail.dir, c.tail.dir, t),
      bend: a.tail.bend.map((v, i) => lerp(v, c.tail.bend[i] ?? v, t)),
    },
    food: lerp(a.food, c.food, t),
    cup: lerp(a.cup, c.cup, t),
    support: t < 0.5 ? a.support : c.support,
  };
}

// ----- Solving ----------------------------------------------------------------

interface LimbAt {
  readonly root: V3;
  readonly mid: V3;
  readonly end: V3;
  readonly digits: Digits;
  /** How far short of its point the end stopped. */
  readonly short: number;
}

/**
 * One limb solved by two-bone inverse kinematics (skeleton.ts's
 * twoBone) in the plane through its root and its point that holds the
 * hint, so its joint bends the hint's way.
 */
function limbSolve(root: V3, end: V3, a: number, c: number, hint: V3): LimbAt {
  const e1 = norm3(sub3(end, root));
  let h = sub3(hint, mul3(e1, dot3(hint, e1)));
  if (len3(h) < 1e-6) {
    h = sub3(UP, mul3(e1, dot3(UP, e1)));
  }
  const e2 = norm3(h);
  const d = len3(sub3(end, root));
  const { joint, end: tip } = twoBone([0, 0], [d, 0], a, c, 1);
  const to = (p: Vec): V3 => add3(add3(root, mul3(e1, p[0])), mul3(e2, p[1]));
  const reached = to(tip);
  return {
    root,
    mid: to(joint),
    end: reached,
    digits: FLAT,
    short: len3(sub3(end, reached)),
  };
}

/** The figure solved: every point it is drawn from. */
export interface PrimateSolved {
  readonly hip: V3;
  readonly shoulder: V3;
  readonly trunk: number;
  readonly head: V3;
  readonly tilt: number;
  readonly limbs: Readonly<Record<LimbName, LimbAt>>;
  readonly tail: readonly V3[];
  readonly food: number;
  readonly cup: number;
  readonly support: Support;
  readonly front: boolean;
  readonly misses: readonly Miss[];
}

/**
 * A prehensile tail hanging from a branch: it rises behind the body to
 * the branch and wraps it, its tip curled round as a fifth hand. It
 * reaches as far as its length lets it, and wraps what is left.
 */
function gripping(b: PrimateBuild, st: Stance, bar: number): V3[] {
  const { s } = b;
  const n = 10;
  const rump = add3(st.hip, mul3(dir(st.trunk + 180), s.hipD * 0.7));
  const barR = s.arm[2] * 1.05;
  const tailR = s.hipD * 0.1;
  const rise = bar - rump[1];
  // Where it meets the branch, behind the body, and how it gets there.
  const grip: V3 = [rump[0] - 0.4 * rise, bar - barR - tailR, rump[2] - 0.1];
  const ctrl: V3 = [rump[0] - 0.7 * rise, rump[1] + 0.35 * rise, rump[2] - 0.1];
  const bez = (t: number): V3 =>
    add3(
      add3(mul3(rump, (1 - t) * (1 - t)), mul3(ctrl, 2 * t * (1 - t))),
      mul3(grip, t * t),
    );
  let reach = 0;
  let prev = rump;
  for (let i = 1; i <= 20; i++) {
    const q = bez(i / 20);
    reach += len3(sub3(q, prev));
    prev = q;
  }
  const wrap = Math.max(0, s.tail - reach);
  const ring = barR + tailR;
  // Its share of links by length, and at least one round the branch.
  const k = clamp(Math.round((n * reach) / s.tail), 1, n - 1);
  const pts: V3[] = [];
  for (let i = 0; i <= k; i++) {
    pts.push(bez(i / k));
  }
  // Round the branch from below, over its far side and its top.
  const turn = Math.min(wrap / ring, 1.6 * Math.PI);
  for (let i = 1; i <= n - k; i++) {
    const a = -Math.PI / 2 - (turn * i) / (n - k);
    pts.push([grip[0] + ring * libm.cos(a), bar + ring * libm.sin(a), grip[2]]);
  }
  return pts;
}

/** The stance a build is drawn in: its pose, moved by gait, beat and reach. */
function stanceFor(b: PrimateBuild, front: boolean): Stance {
  const st = beating(b, gaited(b, stanceOf(b, front), front));
  if (b.from === undefined) {
    return st;
  }
  const was = beating(
    b.from.build,
    gaited(b.from.build, stanceOf(b.from.build, front), front),
  );
  return blendStance(was, st, b.from.t);
}

export function solvePrimate(b: PrimateBuild): PrimateSolved {
  const front = b.facing === "front";
  const st = stanceFor(b, front);
  const { s } = b;
  const shoulder = shoulderOf(st.hip, st.trunk);
  const head = headCenter(b, st.hip, st.trunk, st.head);
  const misses: Miss[] = [];
  const solveOne = (k: LimbName): LimbAt => {
    const arm = k.startsWith("hand");
    const lat = (k.endsWith("Far") ? -1 : 1) * (arm ? s.sx : s.hx);
    const root = add3(arm ? shoulder : st.hip, [0, 0, lat]);
    const reached = b.reach[k];
    let end = st.ends[k];
    if (reached !== undefined) {
      end = front
        ? [end[0], reached[1], reached[0]]
        : [reached[0], reached[1], end[2]];
    }
    const l = limbSolve(
      root,
      end,
      arm ? s.upper : s.thigh,
      arm ? s.fore : s.shin,
      st.hints[k],
    );
    if (reached !== undefined && l.short > 1e-3) {
      misses.push({
        name: k,
        bone: arm
          ? `forearm${k === "hand" ? "" : "Far"}`
          : `shin${k === "foot" ? "" : "Far"}`,
        root: arm
          ? `upperArm${k === "hand" ? "" : "Far"}`
          : `thigh${k === "foot" ? "" : "Far"}`,
        by: l.short,
        distance: len3(sub3(end, root)),
        span: arm ? s.upper + s.fore : s.thigh + s.shin,
      });
    }
    return { ...l, digits: st.digits[k] };
  };
  const limbs = {
    hand: solveOne("hand"),
    handFar: solveOne("handFar"),
    foot: solveOne("foot"),
    footFar: solveOne("footFar"),
  };
  // The tail leaves the rump, behind and below the hips.
  const tail: V3[] = [];
  const bar = st.support.bar;
  if (b.tail === "prehensile" && bar !== null && b.branch) {
    tail.push(...gripping(b, st, bar));
  } else if (b.tail !== "none") {
    let p = add3(st.hip, mul3(dir(st.trunk + 180), s.hipD * 0.7));
    let a = st.tail.dir;
    const n = st.tail.bend.length;
    tail.push(p);
    // A tail never goes into the ground: where it would, it lies along
    // it, carried on the way it was going.
    const floor = s.hipD * 0.3;
    for (let i = 0; i < n; i++) {
      a += st.tail.bend[i]!;
      let next = add3(p, mul3(dir(a), s.tail / n));
      if (next[1] < floor) {
        a = libm.cos(a * D) >= 0 ? 0 : 180;
        next = add3(p, mul3(dir(a), s.tail / n));
        next = [next[0], Math.max(next[1], floor), next[2]];
      }
      // It swings a little to one side as it goes, so seen from the
      // front it never folds back over itself.
      p = [next[0], next[1], next[2] - 0.3 * (s.tail / n)];
      tail.push(p);
    }
  }
  return {
    hip: st.hip,
    shoulder,
    trunk: st.trunk,
    head,
    tilt: st.tilt,
    limbs,
    tail,
    food: st.food,
    cup: st.cup,
    support: st.support,
    front,
    misses,
  };
}

// ----- Drawing ----------------------------------------------------------------

/** A point as drawn: from the side, forward and up; from the front, across and up. */
function proj(sv: PrimateSolved, v: V3): Vec {
  return sv.front ? [v[2], v[1]] : [v[0], v[1]];
}

/** How near the viewer a point is, for which part is drawn over which. */
function depth(sv: PrimateSolved, v: V3): number {
  return sv.front ? v[0] : v[2];
}

/** A tapered capsule round a segment: a circle at each end and the hull between. */
function capsule(a: Vec, ra: number, c: Vec, rc: number): P.Path {
  const dx = c[0] - a[0];
  const dy = c[1] - a[1];
  const d = Math.hypot(dx, dy);
  if (d < Math.abs(ra - rc) + 1e-6) {
    return ra >= rc ? P.circle(a[0], a[1], ra) : P.circle(c[0], c[1], rc);
  }
  const base = libm.atan2(dy, dx);
  const off = libm.acos(clamp((ra - rc) / d, -1, 1));
  const pts: Vec[] = [];
  const steps = 10;
  for (let i = 0; i <= steps; i++) {
    const t = base + off + ((2 * Math.PI - 2 * off) * i) / steps;
    pts.push([a[0] + ra * libm.cos(t), a[1] + ra * libm.sin(t)]);
  }
  for (let i = 0; i <= steps; i++) {
    const t = base - off + (2 * off * i) / steps;
    pts.push([c[0] + rc * libm.cos(t), c[1] + rc * libm.sin(t)]);
  }
  return P.polyline(pts, true);
}

interface Paint {
  readonly coat: Tones;
  readonly face: Tones;
  readonly hands: Tones;
  readonly feet: Tones;
}

/** A layer of the drawing at its depth. */
interface Layer {
  readonly z: number;
  readonly el: Element;
}

/**
 * Which way a hand's or a foot's digits point, in the body's frame: its
 * own direction in the upright plane, or the forearm's or shin's, as
 * much as it follows them. Drawn, it is foreshortened as the limb is.
 */
function digitsVec(l: LimbAt): V3 {
  const along = norm3(sub3(l.end, l.mid));
  return norm3(lerp3(dir(l.digits.dir), along, l.digits.follow));
}

/** A direction turned about the body's across axis, keeping its across part. */
function pitched(v: V3, deg: number): V3 {
  const a = libm.atan2(v[1], v[0]) + deg * D;
  const h = Math.hypot(v[0], v[1]);
  return [h * libm.cos(a), h * libm.sin(a), v[2]];
}

/** A point moved along a direction, as drawn. */
function onward(sv: PrimateSolved, from: Vec, v: V3, k: number): Vec {
  const d = proj(sv, v);
  return [from[0] + d[0] * k, from[1] + d[1] * k];
}

/** A hand: palm and fingers curled by its curl, a thumb set apart. */
function drawHand(
  b: PrimateBuild,
  sv: PrimateSolved,
  l: LimbAt,
  key: string,
  tones: Tones,
): Element {
  const { s } = b;
  const w = proj(sv, l.end);
  const v = digitsVec(l);
  const curl = l.digits.curl;
  const r = s.arm[2] * 1.1;
  const len = s.hand * (1 - 0.5 * curl);
  const tip = onward(sv, w, v, len);
  const fill = tones.base;
  const out: Element[] = [
    path(capsule(w, r, tip, r * (0.95 - 0.15 * curl)), {
      key: "palm",
      ...painted(b.outline)(fill),
    }),
  ];
  // Curled fingers fold back under the palm, as a hook or a fist.
  if (curl > 0.3) {
    const fe = onward(sv, tip, pitched(v, -150), s.hand * 0.42 * curl);
    out.push(
      path(capsule(tip, r * 0.8, fe, r * 0.7), {
        key: "fingers",
        ...painted(b.outline)(fill),
      }),
    );
  }
  // The thumb, set apart from the fingers toward the body's middle.
  if (b.thumb && curl < 0.75) {
    const inward = -Math.sign(l.root[2] || 1);
    const tv = norm3(add3(pitched(v, -30), [0, 0, 0.6 * inward]));
    const tb = onward(sv, w, v, r * 0.6);
    const te = onward(sv, tb, tv, s.hand * 0.34);
    out.push(
      path(capsule(tb, r * 0.45, te, r * 0.38), {
        key: "thumb",
        ...painted(b.outline)(tones.shade),
      }),
    );
  }
  return group({ key }, out);
}

/** A foot: sole and toes, the big toe set apart to grasp. */
function drawFoot(
  b: PrimateBuild,
  sv: PrimateSolved,
  l: LimbAt,
  key: string,
  tones: Tones,
): Element {
  const { s } = b;
  const ankle = proj(sv, l.end);
  const v = digitsVec(l);
  const r = s.leg[2] * 0.85;
  const heel = onward(sv, ankle, v, -0.18 * s.foot);
  const toe = onward(sv, ankle, v, 0.82 * s.foot);
  const out: Element[] = [
    path(capsule(heel, r, toe, r * 0.75), {
      key: "sole",
      ...painted(b.outline)(tones.base),
    }),
  ];
  // The big toe branches from the ball of the foot toward the body's
  // middle, set apart from the others as a thumb is: it grasps.
  const inward = -Math.sign(l.root[2] || 1);
  const ball = onward(sv, ankle, v, 0.3 * s.foot);
  let tv = norm3(
    add3(pitched(v, -28 - 40 * l.digits.curl), [0, 0, 0.9 * inward]),
  );
  const tl = s.foot * 0.36;
  // A toe never digs into the ground.
  const low = l.end[1] + (ball[1] - ankle[1]) + tv[1] * tl;
  if (low < r * 0.5) {
    tv = norm3([tv[0], tv[1] + (r * 0.5 - low) / tl, tv[2]]);
  }
  const te = onward(sv, ball, tv, tl);
  out.push(
    path(capsule(ball, r * 0.55, te, r * 0.42), {
      key: "toe",
      ...painted(b.outline)(tones.shade),
    }),
  );
  return group({ key }, out);
}

/** One limb: two tapered segments and what it ends in. */
function drawLimb(
  b: PrimateBuild,
  sv: PrimateSolved,
  k: LimbName,
  p: Paint,
): Layer {
  const { s } = b;
  const l = sv.limbs[k];
  const arm = k.startsWith("hand");
  const far = k.endsWith("Far");
  const zMid = (depth(sv, l.root) + depth(sv, l.mid) + depth(sv, l.end)) / 3;
  // From the side the far limbs are a step darker; from the front, the
  // limbs nearer than the trunk a step lighter, those behind it darker.
  const near = sv.front ? zMid > -0.05 : !far;
  const tones = p.coat;
  const fill = sv.front
    ? zMid > 0.08
      ? tones.lit
      : zMid < -0.08
        ? tones.shade
        : tones.base
    : near
      ? tones.lit
      : tones.shade;
  const [r0, r1, r2] = arm ? s.arm : s.leg;
  const a = proj(sv, l.root);
  const m = proj(sv, l.mid);
  const e = proj(sv, l.end);
  const key = arm ? (far ? "armFar" : "arm") : far ? "legFar" : "leg";
  const kids: Element[] = [
    path(capsule(a, r0, m, r1), {
      key: arm ? "upper" : "thigh",
      ...painted(b.outline)(fill),
    }),
    path(capsule(m, r1, e, r2), {
      key: arm ? "fore" : "shin",
      ...painted(b.outline)(fill),
    }),
  ];
  // Shaggy hair hangs from the arms, whatever way they point.
  if (b.hair === "shaggy" && arm) {
    kids.push(fringe(b, a, m, e, r1, fill));
  }
  const end = arm
    ? drawHand(
        b,
        sv,
        l,
        far ? "handFar" : "hand",
        near ? p.hands : shade(p.hands),
      )
    : drawFoot(
        b,
        sv,
        l,
        far ? "footFar" : "foot",
        near ? p.feet : shade(p.feet),
      );
  const z = zMid + (sv.front ? 0 : arm ? 0.001 : 0);
  return { z, el: group({ key }, [...kids, end]) };
}

/** A part's tones a step toward its shade, for a far limb. */
function shade(t: Tones): Tones {
  return { lit: t.base, base: t.shade, shade: stepOn(t.shade, 0.04) };
}

/** Long hair hanging from a limb: a ragged curtain below it. */
function fringe(
  b: PrimateBuild,
  a: Vec,
  m: Vec,
  e: Vec,
  r: number,
  fill: string,
): Element {
  const pts: Vec[] = [];
  const along = [a, m, e];
  const n = 7;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const seg = t < 0.5 ? 0 : 1;
    const u = t < 0.5 ? t * 2 : (t - 0.5) * 2;
    const p0 = along[seg]!;
    const p1 = along[seg + 1]!;
    pts.push([lerp(p0[0], p1[0], u), lerp(p0[1], p1[1], u)]);
  }
  const top = pts.map((p) => [p[0], p[1] - r * 0.4] as Vec);
  const bottom: Vec[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i]!;
    // Hair hangs down to the ground, and no further.
    bottom.push([
      p[0],
      Math.max(
        p[1] - r * (i % 2 === 0 ? 2.4 : 1.6),
        Math.min(p[1] - r * 0.4, 0),
      ),
    ]);
  }
  return polygon([...top, ...bottom], {
    key: "hair",
    ...painted(b.outline)(fill),
  });
}

/** The trunk, with the belly and the saddle painted on it. */
function drawBody(b: PrimateBuild, sv: PrimateSolved, p: Paint): Layer {
  const { s, colors } = b;
  const bristle = 1 + 0.08 * b.feeling.bristle;
  const hip = proj(sv, sv.hip);
  const sh = proj(sv, sv.shoulder);
  // From the front a trunk shows its width upright and its depth lying
  // end on.
  const up = Math.abs(libm.sin(sv.trunk * D));
  const rh = (sv.front ? lerp(s.hipD, s.hipW, up) : s.hipD) * bristle;
  const rc = (sv.front ? lerp(s.chestD, s.chestW, up) : s.chestD) * bristle;
  // The chest's middle sits a little below the shoulder joint.
  const chest: Vec = sv.front
    ? [sh[0], sh[1] - rc * 0.35 * up]
    : [
        sh[0] - libm.cos(sv.trunk * D) * rc * 0.3,
        sh[1] - libm.sin(sv.trunk * D) * rc * 0.3,
      ];
  // Wider than deep from the front, the rump still sits on the ground
  // where it does from the side.
  const seat: Vec = [hip[0], hip[1] - s.hipD + rh];
  const shape = capsule(seat, rh, chest, rc);
  const kids: Element[] = [
    path(shape, { key: "torso", ...painted(b.outline)(p.coat.base) }),
  ];
  const clip = (key: string, paths: Element[]): Element =>
    group({ key, clip: shape }, paths);
  const t = sv.trunk;
  // A dark coat is lit along its top, so it shows on the dark ground,
  // unless a pale saddle along the back shows it already.
  const saddled = colors.saddle !== null && !sv.front;
  if (isDark(colors.coat) && !saddled) {
    const up = at(sv.front ? 90 : t + 90, 1);
    kids.push(
      group({ key: "lit", clip: shape }, [
        path(shape, { key: "light", ...painted(b.outline)(p.coat.lit) }),
        path(shape, {
          key: "rest",
          at: [-up[0] * 0.05, -up[1] * 0.05],
          ...painted(b.outline)(p.coat.base),
        }),
      ]),
    );
  }
  if (saddled) {
    // A silverback's saddle, across the back and rump.
    const up = at(t + 90, 1);
    const off = (v: Vec, k: number): Vec => [
      v[0] + up[0] * k,
      v[1] + up[1] * k,
    ];
    kids.push(
      clip("saddle", [
        path(
          capsule(
            off(hip, rh * 0.9),
            rh * 0.8,
            off(chest, rc * 0.7),
            rc * 0.55,
          ),
          {
            ...painted(b.outline)(colors.saddle),
          },
        ),
      ]),
    );
  }
  if (colors.belly !== null) {
    if (sv.front) {
      kids.push(
        clip("belly", [
          path(capsule(hip, rh * 0.55, chest, rc * 0.6), {
            ...painted(b.outline)(colors.belly),
          }),
        ]),
      );
    } else {
      const down = at(t - 90, 1);
      const off = (v: Vec, k: number): Vec => [
        v[0] + down[0] * k,
        v[1] + down[1] * k,
      ];
      kids.push(
        clip("belly", [
          path(
            capsule(
              off(hip, rh * 0.95),
              rh * 0.6,
              off(chest, rc * 0.95),
              rc * 0.55,
            ),
            {
              ...painted(b.outline)(colors.belly),
            },
          ),
        ]),
      );
    }
  }
  if (b.mane) {
    // A mane over the shoulders, tapering down the back.
    const up = at(sv.front ? 90 : t + 90, 1);
    const m0: Vec = [chest[0] + up[0] * rc * 0.4, chest[1] + up[1] * rc * 0.4];
    const m1: Vec = [
      lerp(chest[0], hip[0], 0.55),
      lerp(chest[1], hip[1], 0.55),
    ];
    kids.push(
      path(capsule(m0, rc * 1.12, m1, rc * 0.6), {
        key: "mane",
        ...painted(b.outline)(toned(colors.coat, 0.05)),
      }),
    );
  }
  return { z: 0, el: group({ key: "body" }, kids) };
}

/** The tail, as tapering links, banded if the build says so. */
function drawTail(b: PrimateBuild, sv: PrimateSolved, p: Paint): Layer | null {
  if (sv.tail.length === 0) {
    return null;
  }
  const { s, colors } = b;
  const pts = sv.tail.map((v) => proj(sv, v));
  const n = pts.length - 1;
  const r0 = s.hipD * 0.28;
  const r1 = b.tail === "question" ? r0 * 0.75 : r0 * 0.35;
  // Bands: tailBands dark rings (the accent), each after a pale one (the
  // belly's color, or the coat's), the last of them the tip.
  const rings = b.tailBands;
  const sub = rings > 0 ? Math.max(1, Math.ceil((4 * rings) / n)) : 1;
  const out: Element[] = [];
  const fine: Vec[] = [];
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < sub; k++) {
      const u = k / sub;
      fine.push([
        lerp(pts[i]![0], pts[i + 1]![0], u),
        lerp(pts[i]![1], pts[i + 1]![1], u),
      ]);
    }
  }
  fine.push(pts[n]!);
  const m = fine.length - 1;
  const base = sv.front ? p.coat.shade : p.coat.base;
  // From the front, a link seen end on is hidden in the ones beside it.
  const link = s.tail / n;
  const endOn = (i: number): boolean => {
    const k = Math.floor(i / sub);
    const a = pts[k]!;
    const c = pts[k + 1]!;
    return sv.front && Math.hypot(c[0] - a[0], c[1] - a[1]) < 0.35 * link;
  };
  for (let i = 0; i < m; i++) {
    if (endOn(i)) {
      continue;
    }
    const ra = lerp(r0, r1, i / m);
    const rb = lerp(r0, r1, (i + 1) / m);
    const band = Math.floor(((i + 0.5) / m) * 2 * rings);
    const fill =
      rings === 0
        ? base
        : band % 2 === 1
          ? colors.accent
          : (colors.belly ?? base);
    out.push(
      path(capsule(fine[i]!, ra, fine[i + 1]!, rb), {
        key: `t${i}`,
        ...painted(b.outline)(fill),
      }),
    );
  }
  const z = sv.front ? -1 : -0.01;
  return { z, el: group({ key: "tail" }, out) };
}

/** A branch overhead, or a trunk to climb. */
function drawSupport(
  b: PrimateBuild,
  sv: PrimateSolved,
  box: readonly number[],
): Layer | null {
  if (!b.branch) {
    return null;
  }
  const bark = "#6b5640";
  const { bar, tree } = sv.support;
  if (bar !== null) {
    // Across the whole box, so it never moves the box.
    const r = b.s.arm[2] * 1.05;
    return {
      z: sv.front ? 1e3 : -1e3,
      el: path(capsule([box[0]! + r, bar], r, [box[2]! - r, bar], r), {
        key: "branch",
        ...painted(b.outline)(bark),
      }),
    };
  }
  if (tree !== null && !sv.front) {
    const w = 0.22;
    return {
      z: -1e3,
      el: path(P.rect(tree, 0, w, box[3]!, w * 0.2), {
        key: "branch",
        ...painted(b.outline)(bark),
      }),
    };
  }
  return null;
}

/** How far the mouth opens before the canines show. */
const BARED = 0.5;

/** The head, from the side facing forward, or from the front. */
function drawHead(b: PrimateBuild, sv: PrimateSolved, p: Paint): Layer {
  const { s, colors, feeling: f } = b;
  const r = s.r;
  const m = b.muzzle;
  const c = proj(sv, sv.head);
  const kids: Element[] = [];
  const fill = p.coat.base;
  const skin = p.face.base;
  const muzzleFill =
    colors.muzzle === colors.face
      ? toned(skin, isDark(skin) ? 0.06 : -0.04)
      : colors.muzzle;
  const eyeInk = "#120d0a";
  const open = f.mouth;
  if (!sv.front) {
    // In profile, facing forward (+x), turned by the tilt.
    if (b.mane) {
      // The mane falls from the crown onto the shoulders, wherever they
      // are: behind and below the head standing, along the back lying.
      const sh = proj(sv, sv.shoulder);
      const a = libm.atan2(sh[1] - c[1], sh[0] - c[0]) - sv.tilt * D;
      let fall: Vec = [
        -0.2 * r + 1.25 * r * libm.cos(a),
        0.1 * r + 1.25 * r * libm.sin(a),
      ];
      // Lying, it rests on the ground: its end no lower than its width.
      const t = sv.tilt * D;
      const y = c[1] + libm.sin(t) * fall[0] + libm.cos(t) * fall[1];
      if (y < 0.9 * r) {
        const lift = 0.9 * r - y;
        fall = [fall[0] + libm.sin(t) * lift, fall[1] + libm.cos(t) * lift];
      }
      kids.push(
        path(capsule([-0.2 * r, 0.1 * r], r * 1.05, fall, r * 0.9), {
          key: "mane",
          ...painted(b.outline)(toned(colors.coat, 0.05)),
        }),
      );
    }
    if (b.ears === "pointed") {
      kids.push(
        polygon(
          [
            [-0.45 * r, 0.55 * r],
            [-0.55 * r, (0.95 + 0.4 * b.earSize) * r],
            [-0.05 * r, 0.75 * r],
          ],
          { key: "ear", ...painted(b.outline)(p.coat.shade) },
        ),
      );
    }
    kids.push(
      path(P.circle(0, 0, r), { key: "cranium", ...painted(b.outline)(fill) }),
    );
    if (b.crest) {
      kids.push(
        polygon(
          [
            [-0.55 * r, 0.75 * r],
            [-0.05 * r, 1.3 * r],
            [0.35 * r, 0.9 * r],
          ],
          { key: "crest", ...painted(b.outline)(fill) },
        ),
      );
    }
    if (colors.ring !== null) {
      kids.push(
        path(P.ellipse(0.42 * r, -0.12 * r, 0.62 * r, 0.82 * r), {
          key: "ring",
          ...painted(b.outline)(colors.ring),
        }),
      );
    }
    if (b.cheeks) {
      kids.push(
        path(P.ellipse(0.05 * r, -0.2 * r, 0.42 * r, 0.95 * r), {
          key: "cheeks",
          ...painted(b.outline)(toned(skin, -0.05)),
        }),
      );
    }
    kids.push(
      path(P.ellipse(0.5 * r, -0.12 * r, 0.52 * r, 0.7 * r), {
        key: "face",
        ...painted(b.outline)(skin),
      }),
    );
    if (colors.mask !== null) {
      kids.push(
        polygon(
          [
            [0.3 * r, 0.25 * r],
            [0.95 * r, 0.12 * r],
            [0.75 * r, -0.25 * r],
            [0.35 * r, -0.12 * r],
          ],
          { key: "mask", ...painted(b.outline)(colors.mask) },
        ),
      );
    }
    // The muzzle projects forward and down, from flat to a baboon's.
    const mx = r * (0.55 + 0.55 * m);
    const my = -r * (0.48 + 0.06 * m);
    const mrx = r * (0.36 + 0.5 * m);
    const mry = r * (0.34 + 0.04 * m);
    // Open, the lower jaw drops from under the muzzle, the mouth dark
    // between them and the canines bared: the upper ones hanging from
    // the muzzle's edge, the lower rising from the jaw.
    const jaw = open * r * (0.3 + 0.1 * m);
    const lip = my - mry * 0.55;
    kids.push(
      path(
        P.ellipse(mx - mrx * 0.15, lip - jaw * 0.75, mrx * 0.82, mry * 0.6),
        { key: "jaw", ...painted(b.outline)(toned(muzzleFill, -0.06)) },
      ),
    );
    if (open > 0.05) {
      kids.push(
        polygon(
          [
            [mx - mrx * 0.55, lip + 0.04 * r],
            [mx + mrx * 0.8, lip + 0.04 * r],
            [mx + mrx * 0.62, lip - jaw * 0.9],
            [mx - mrx * 0.45, lip - jaw * 0.6],
          ],
          { key: "mouth", ...painted(b.outline)("#3a1416") },
        ),
      );
    }
    kids.push(
      path(P.ellipse(mx, my, mrx, mry), {
        key: "muzzle",
        ...painted(b.outline)(muzzleFill),
      }),
    );
    // The canines are bared only in a threat, the mouth wide: eating,
    // the lips cover them.
    if (open > BARED) {
      const long = (0.1 + 0.12 * m) * r * Math.min(1, open * 1.5);
      const fang = (x: number, y: number, down: number, key: string): Element =>
        polygon(
          [
            [x - 0.045 * r, y],
            [x + 0.045 * r, y],
            [x, y + down * long],
          ],
          { key, ...painted(b.outline)("#f3ecdc") },
        );
      kids.push(
        fang(mx + mrx * 0.5, lip + 0.02 * r, -1, "canine"),
        fang(mx + mrx * 0.3, lip - jaw * 0.75 + 0.01 * r, 1, "canineLow"),
      );
    }
    // The nose at the muzzle's end, nostrils forward.
    kids.push(
      path(P.ellipse(mx + mrx * 0.82, my + mry * 0.25, 0.09 * r, 0.07 * r), {
        key: "nose",
        ...painted(b.outline)(toned(muzzleFill, -0.3)),
      }),
    );
    if (open <= 0.05) {
      kids.push(
        path(
          P.polyline([
            [mx - mrx * 0.35, my - mry * 0.55],
            [mx + mrx * 0.92, my - mry * 0.35],
          ]),
          {
            key: "mouth",
            stroke: toned(muzzleFill, -0.35),
            width: 0.018,
            fill: null,
            cap: "round",
          },
        ),
      );
    }
    // The brow ridge over the eye, the eye looking forward from under it.
    const ex = 0.66 * r + 0.08 * m * r;
    const ey = 0.06 * r;
    if (f.eyes > 0.15) {
      kids.push(
        path(P.circle(ex, ey, 0.11 * r), {
          key: "eye",
          ...painted(b.outline)(colors.iris),
        }),
      );
      kids.push(
        path(P.circle(ex + 0.025 * r, ey, 0.055 * r), {
          key: "pupil",
          ...painted(b.outline)(eyeInk),
        }),
      );
    } else {
      kids.push(
        path(
          P.polyline([
            [ex - 0.1 * r, ey],
            [ex + 0.1 * r, ey - 0.02 * r],
          ]),
          { key: "eye", stroke: eyeInk, width: 0.02, fill: null, cap: "round" },
        ),
      );
    }
    // The brow ridge: a shelf of the face over the eye, standing out
    // past the face's line in profile.
    const bt = (0.05 + 0.09 * b.brow) * r;
    kids.push(
      path(
        capsule(
          [0.3 * r, ey + 0.16 * r + bt * 0.5],
          bt * 0.8,
          [ex + (0.06 + 0.12 * b.brow) * r, ey + 0.12 * r + bt * 0.5],
          bt,
        ),
        { key: "brow", ...painted(b.outline)(toned(skin, -0.05)) },
      ),
    );
    if (b.ears === "round") {
      const er = (0.17 + 0.1 * b.earSize) * r;
      kids.push(
        path(P.circle(-0.12 * r, 0.02 * r, er), {
          key: "ear",
          ...painted(b.outline)(p.face.shade),
        }),
      );
    }
    return {
      z: 0.0005,
      el: group({ key: "head", at: c, rotate: sv.tilt }, kids),
    };
  }
  // From the front.
  const lift = sv.tilt * 0.004 * r;
  if (b.mane) {
    // Onto the shoulders, below the face upright, behind it lying.
    const d = sub3(sv.shoulder, sv.head);
    const down = clamp(-d[1] / Math.max(len3(d), 1e-6), 0, 1);
    kids.push(
      path(P.ellipse(0, -0.5 * r * down, 1.45 * r, (0.92 + 0.13 * down) * r), {
        key: "mane",
        ...painted(b.outline)(toned(colors.coat, 0.05)),
      }),
    );
  }
  if (b.ears === "round") {
    const er = (0.17 + 0.1 * b.earSize) * r;
    for (const sgn of [-1, 1]) {
      kids.push(
        path(P.circle(sgn * 0.98 * r, 0.05 * r, er), {
          key: sgn > 0 ? "ear" : "earFar",
          ...painted(b.outline)(p.face.shade),
        }),
      );
    }
  } else {
    for (const sgn of [-1, 1]) {
      kids.push(
        polygon(
          [
            [sgn * 0.45 * r, 0.6 * r],
            [sgn * 0.9 * r, (1.05 + 0.4 * b.earSize) * r],
            [sgn * 0.88 * r, 0.25 * r],
          ],
          {
            key: sgn > 0 ? "ear" : "earFar",
            ...painted(b.outline)(p.coat.shade),
          },
        ),
      );
    }
  }
  if (b.cheeks) {
    kids.push(
      path(P.ellipse(0, -0.15 * r, 1.45 * r, 0.85 * r), {
        key: "cheeks",
        ...painted(b.outline)(toned(skin, -0.05)),
      }),
    );
  }
  kids.push(
    path(P.circle(0, 0, r), { key: "cranium", ...painted(b.outline)(fill) }),
  );
  if (b.crest) {
    kids.push(
      polygon(
        [
          [-0.45 * r, 0.8 * r],
          [0, 1.25 * r],
          [0.45 * r, 0.8 * r],
        ],
        { key: "crest", ...painted(b.outline)(fill) },
      ),
    );
  }
  if (colors.ring !== null) {
    kids.push(
      path(P.ellipse(0, -0.12 * r + lift, 0.82 * r, 0.86 * r), {
        key: "ring",
        ...painted(b.outline)(colors.ring),
      }),
    );
  }
  kids.push(
    path(P.ellipse(0, -0.15 * r + lift, 0.68 * r, 0.74 * r), {
      key: "face",
      ...painted(b.outline)(skin),
    }),
  );
  const ey = 0.08 * r + lift;
  const ex = 0.26 * r;
  if (colors.mask !== null) {
    for (const sgn of [-1, 1]) {
      kids.push(
        polygon(
          [
            [sgn * 0.08 * r, ey + 0.15 * r],
            [sgn * 0.5 * r, ey + 0.12 * r],
            [sgn * 0.12 * r, ey - 0.35 * r],
          ],
          {
            key: sgn > 0 ? "mask" : "maskFar",
            ...painted(b.outline)(colors.mask),
          },
        ),
      );
    }
  }
  const mh = (0.3 + 0.25 * m) * r;
  const my = -0.42 * r + lift - 0.1 * m * r;
  const jaw = open * 0.3 * r;
  if (open > 0.05) {
    kids.push(
      path(
        P.ellipse(
          0,
          my - mh * 0.55 - jaw * 0.5,
          0.28 * r,
          0.12 * r + jaw * 0.6,
        ),
        { key: "mouth", ...painted(b.outline)("#3a1416") },
      ),
    );
    for (const sgn of open > BARED ? [-1, 1] : []) {
      kids.push(
        polygon(
          [
            [sgn * 0.16 * r, my - mh * 0.5],
            [sgn * 0.24 * r, my - mh * 0.5],
            [sgn * 0.2 * r, my - mh * 0.5 - (0.12 + 0.08 * m) * r],
          ],
          {
            key: sgn > 0 ? "canine" : "canineFar",
            ...painted(b.outline)("#f3ecdc"),
          },
        ),
      );
    }
  }
  kids.push(
    path(P.ellipse(0, my, (0.38 + 0.08 * m) * r, mh), {
      key: "muzzle",
      ...painted(b.outline)(muzzleFill),
    }),
  );
  kids.push(
    path(P.ellipse(0, my + mh * 0.35, 0.16 * r, 0.08 * r), {
      key: "nose",
      ...painted(b.outline)(toned(muzzleFill, -0.3)),
    }),
  );
  if (open <= 0.05) {
    kids.push(
      path(
        P.polyline([
          [-0.2 * r, my - mh * 0.55],
          [0.2 * r, my - mh * 0.55],
        ]),
        {
          key: "mouth",
          stroke: toned(muzzleFill, -0.35),
          width: 0.018,
          fill: null,
          cap: "round",
        },
      ),
    );
  }
  for (const sgn of [-1, 1]) {
    const k = sgn > 0 ? "eye" : "eyeFar";
    if (f.eyes > 0.15) {
      kids.push(
        path(P.circle(sgn * ex, ey, 0.1 * r), {
          key: k,
          ...painted(b.outline)(colors.iris),
        }),
      );
      kids.push(
        path(P.circle(sgn * ex, ey, 0.05 * r), {
          key: `${k}Pupil`,
          ...painted(b.outline)(eyeInk),
        }),
      );
    } else {
      kids.push(
        path(
          P.polyline([
            [sgn * ex - 0.09 * r, ey],
            [sgn * ex + 0.09 * r, ey],
          ]),
          { key: k, stroke: eyeInk, width: 0.02, fill: null, cap: "round" },
        ),
      );
    }
  }
  const bt = (0.04 + 0.07 * b.brow) * r;
  kids.push(
    path(
      capsule(
        [-0.48 * r, ey + 0.14 * r + bt],
        bt,
        [0.48 * r, ey + 0.14 * r + bt],
        bt,
      ),
      { key: "brow", ...painted(b.outline)(toned(skin, -0.05)) },
    ),
  );
  return {
    z: sv.head[0] + 0.5,
    el: group({ key: "head", at: c }, kids),
  };
}

/** Food in the feeding hand: a piece of fruit. */
function drawFood(b: PrimateBuild, sv: PrimateSolved): Layer | null {
  if (sv.food < 0.5) {
    return null;
  }
  const l = sv.limbs.hand;
  const e = proj(sv, l.end);
  const c = onward(sv, e, digitsVec(l), b.s.hand * 0.55);
  return {
    z: depth(sv, l.end) + 0.01,
    el: path(P.circle(c[0], c[1], b.s.r * 0.32), {
      key: "food",
      ...painted(b.outline)("#d9b23a"),
    }),
  };
}

function paintOf(b: PrimateBuild): Paint {
  const { colors } = b;
  return {
    coat: tonesOf(colors.coat),
    face: tonesOf(colors.face),
    hands: tonesOf(colors.hands),
    feet: tonesOf(colors.feet),
  };
}

/** The animal's own layers, without what it holds on to. */
function figureLayers(b: PrimateBuild, sv: PrimateSolved): Layer[] {
  const p = paintOf(b);
  const layers: Layer[] = [drawBody(b, sv, p), drawHead(b, sv, p)];
  for (const k of PRIMATE_LIMBS) {
    layers.push(drawLimb(b, sv, k, p));
  }
  for (const extra of [drawTail(b, sv, p), drawFood(b, sv)]) {
    if (extra !== null) {
      layers.push(extra);
    }
  }
  return layers;
}

export function drawPrimate(b: PrimateBuild, rootKey = "primate"): Element[] {
  const sv = solvePrimate(b);
  const box = primateBounds({
    ...b,
    facing: b.facing === "left" ? "right" : b.facing,
  });
  const layers = figureLayers(b, sv);
  const support = drawSupport(b, sv, box);
  if (support !== null) {
    layers.push(support);
  }
  // Far to near; a stable sort keeps the body under the head at a tie.
  const out = layers
    .map((l, i) => ({ ...l, i }))
    .sort((x, y) => x.z - y.z || x.i - y.i)
    .map((l) => l.el);
  const flip = b.facing === "left" ? -1 : 1;
  const q = b.turn?.squash ?? 1;
  const outline = b.outline;
  return [
    group(
      {
        key: rootKey,
        trueColor: true,
        scaleWidth: true,
        ...(flip === 1 && q === 1 ? {} : { scale: [flip * q, 1] as Vec }),
        ...(b.turn === undefined ? {} : { at: [turnedX(b.turn, 0), 0] as Vec }),
      },
      outline === undefined ? out : [silhouette(out, outline), ...out],
    ),
  ];
}

function turnedX(turn: NonNullable<PrimateBuild["turn"]>, x: number): number {
  return turn.squash * (x + turn.shift) + (1 - turn.squash) * turn.about;
}

// ----- Anchors and the layout box ---------------------------------------------

export function primateAnchors(b: PrimateBuild): Record<string, Vec> {
  const sv = solvePrimate(b);
  const { s } = b;
  const r = s.r;
  const c = proj(sv, sv.head);
  const inHead = (x: number, y: number): Vec => {
    if (sv.front) {
      return [c[0] + x, c[1] + y];
    }
    const v = at(sv.tilt, 1);
    return [c[0] + x * v[0] - y * v[1], c[1] + x * v[1] + y * v[0]];
  };
  const m = b.muzzle;
  const mx = r * (0.55 + 0.55 * m);
  const my = -r * (0.48 + 0.06 * m);
  const mrx = r * (0.36 + 0.5 * m);
  const tipOf = (k: LimbName): Vec => proj(sv, sv.limbs[k].end);
  const out: Record<string, Vec> = sv.front
    ? {
        nose: inHead(0, -0.42 * r - 0.1 * m * r + (0.3 + 0.25 * m) * r * 0.35),
        mouth: inHead(0, -0.42 * r - 0.1 * m * r - (0.3 + 0.25 * m) * r * 0.55),
        eye: inHead(0.26 * r, 0.08 * r),
        head: inHead(0, r),
      }
    : {
        nose: inHead(mx + mrx * 0.82, my),
        mouth: inHead(mx + mrx * 0.3, my - 0.15 * r),
        eye: inHead(0.66 * r + 0.08 * m * r, 0.06 * r),
        head: inHead(0, r),
      };
  out.chest = proj(sv, chestOf(b, sv.hip, sv.trunk));
  out.back = proj(sv, backOf(b, sv.hip, sv.trunk));
  out.hand = tipOf("hand");
  out.handFar = tipOf("handFar");
  out.foot = tipOf("foot");
  out.footFar = tipOf("footFar");
  out.tail =
    sv.tail.length > 0
      ? proj(sv, sv.tail[sv.tail.length - 1]!)
      : proj(sv, add3(sv.hip, mul3(dir(sv.trunk + 180), s.hipD)));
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

/** A placement as a map from an element's own coordinates to its parent's. */
function placing(el: Element): (p: Vec) => Vec {
  const at = el.at ?? [0, 0];
  const pivot = el.pivot ?? [0, 0];
  const sc = el.scale ?? 1;
  const [sx, sy] = typeof sc === "number" ? [sc, sc] : sc;
  const a = (el.rotate ?? 0) * D;
  const c = libm.cos(a);
  const n = libm.sin(a);
  return (p) => {
    const x = (p[0] - pivot[0]) * sx;
    const y = (p[1] - pivot[1]) * sy;
    return [at[0] + pivot[0] + c * x - n * y, at[1] + pivot[1] + n * x + c * y];
  };
}

/**
 * Every point a drawing's paths pass through or bend toward, in the
 * drawing's own coordinates: what it covers, or a little more, never
 * less, since a cubic lies inside its control points.
 */
function drawnPoints(
  els: readonly Element[],
  to: (p: Vec) => Vec,
  out: Vec[],
): void {
  for (const el of els) {
    const place = placing(el);
    const here = (p: Vec): Vec => to(place(p));
    if (el.kind === "group") {
      drawnPoints(el.children, here, out);
    } else if (el.kind === "path" && typeof el.d !== "string") {
      for (const sub of el.d) {
        for (let i = 0; i + 1 < sub.pts.length; i += 2) {
          out.push(here([sub.pts[i]!, sub.pts[i + 1]!]));
        }
      }
    }
  }
}

/** Every point a drawing of a build reaches. */
function reachOf(b: PrimateBuild): Vec[] {
  const sv = solvePrimate(b);
  const pts: Vec[] = [];
  drawnPoints(
    figureLayers(b, sv).map((l) => l.el),
    (p) => p,
    pts,
  );
  // The branch lies along the box at its height; the trunk climbed
  // stands from the ground to its top.
  if (sv.support.bar !== null) {
    pts.push([0, sv.support.bar + b.s.arm[2] * 1.05]);
  }
  return pts;
}

/** Counts a gait is sampled at, for the box. */
const GAIT_SAMPLES = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875];

const BOXES = new Map<string, readonly [number, number, number, number]>();

/**
 * The layout box: the union over every pose, every mood each allows,
 * the gaits' strides and the chest beat, from the side and from the
 * front, the branch it hangs from and the trunk it climbs included, so
 * it holds the animal whatever it does and never moves.
 */
export function primateBounds(
  b: PrimateBuild,
): readonly [number, number, number, number] {
  const key = JSON.stringify([
    b.s,
    b.walk,
    b.tail,
    b.carry,
    b.muzzle,
    b.mane,
    b.crest,
    b.hair,
    b.cheeks,
  ]);
  let box = BOXES.get(key);
  if (box === undefined) {
    const pts: Vec[] = [];
    for (const facing of ["right", "front"] as const) {
      for (const pose of PRIMATE_POSES) {
        if (facing === "front" && FRONT_REFUSED[pose] !== undefined) {
          continue;
        }
        for (const mood of PRIMATE_MOODS) {
          if (!MOOD_POSES[mood]!.includes(pose)) {
            continue;
          }
          const one: PrimateBuild = {
            ...b,
            pose,
            mood,
            feeling: PRIMATE_MOOD_TABLE[mood]!,
            facing,
            stride: 0,
            beat: 0,
            reach: {},
          };
          delete (one as { from?: unknown }).from;
          delete (one as { turn?: unknown }).turn;
          pts.push(...reachOf(one));
          if (strideRefused(one) === undefined) {
            for (const g of GAIT_SAMPLES.slice(1)) {
              pts.push(...reachOf({ ...one, stride: g }));
            }
          }
          if (pose === "upright" && mood === "display") {
            for (const g of [0.25, 0.75]) {
              pts.push(...reachOf({ ...one, beat: g }));
            }
          }
        }
      }
    }
    const pad = 0.03;
    let [x0, y0, x1, y1] = [Infinity, 0, -Infinity, -Infinity];
    for (const [x, y] of pts) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    box = [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
    if (BOXES.size > 64) {
      BOXES.clear();
    }
    BOXES.set(key, box);
  }
  return b.facing === "left" ? mirrored(box) : box;
}

// ----- What is refused --------------------------------------------------------

function strideRefused(
  b: Pick<PrimateBuild, "pose" | "mood">,
): string | undefined {
  if (b.pose === "sit" || b.pose === "lie") {
    return `"stride" counts steps, swings or climbing moves, and a primate ${b.pose === "sit" ? "sitting" : "lying"} stays put: give "pose": "stand", "upright", "hang" or "climb"`;
  }
  if (b.mood === "feeding" || b.mood === "grooming" || b.mood === "resting") {
    return `"stride" counts steps, and a primate ${b.mood} keeps still: give "mood": "calm", "alert" or "display"`;
  }
  return undefined;
}

// ----- Props --------------------------------------------------------------------

const proportions = z
  .object({
    /** The legs' length, thigh and shin, from 1. */
    legs: z.number().positive().max(3).default(1),
    /** The intermembral index: arm (upper arm and forearm) over leg, times 100. */
    index: z.number().min(40).max(180).default(106),
    /**
     * The body's thickness: the square root of mass over head-and-body
     * cubed, against the chimpanzee's (35 kg, 0.78 m).
     */
    girth: z.number().positive().max(3).default(1),
    /**
     * Chest girth over standing height, where a species' is measured:
     * its chest is drawn that round, and its hips take what is left of
     * the trunk's bulk, which girth keeps. Unset, the chest follows girth.
     */
    chest: z.number().positive().max(3).optional(),
    /**
     * Each limb segment's mass, as a percent of the body's: its
     * thickness holds that share of the mass girth gives the body. By
     * default a mature male chimpanzee's (Schoonaert et al. 2007).
     */
    segments: z
      .object({
        upper: z.number().positive().max(20).default(3.81),
        fore: z.number().positive().max(20).default(2.78),
        thigh: z.number().positive().max(20).default(7.11),
        shin: z.number().positive().max(20).default(3.1),
      })
      .prefault({}),
    head: z.number().positive().max(3).default(1),
    hands: z.number().positive().max(3).default(1),
    feet: z.number().positive().max(3).default(1),
    ears: z.number().min(0).max(3).default(1),
    /** How far the muzzle projects: 0 flat, about 0.3 an ape's, 1.2 a baboon's. */
    muzzle: z.number().min(0).max(2).default(0.3),
    /** The brow ridge, 0 to 1. */
    brow: z.number().min(0).max(1).default(0.6),
    /** The tail's length over the head and body's. */
    tail: z.number().min(0).max(3).default(1),
  })
  .prefault({});

const props = z.object({
  /** A species by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  walk: z.enum(PRIMATE_WALKS).default("knuckles"),
  tail: z.enum(PRIMATE_TAILS).default("none"),
  ears: z.enum(PRIMATE_EARS).default("round"),
  hair: z.enum(PRIMATE_HAIR).default("short"),
  carry: z.enum(PRIMATE_CARRY).default("low"),
  thumb: z.boolean().default(true),
  crest: z.boolean().default(false),
  cheeks: z.boolean().default(false),
  mane: z.boolean().default(false),
  tailBands: z.number().int().min(0).max(20).default(0),
  proportions,
  color: z.string().default("#2b2420"),
  face: z.string().default("#6e5a4c"),
  muzzleColor: z.string().optional(),
  hands: z.string().optional(),
  feet: z.string().optional(),
  belly: z.string().optional(),
  accent: z.string().optional(),
  saddle: z.string().optional(),
  mask: z.string().optional(),
  ring: z.string().optional(),
  iris: z.string().optional(),
  outline: z.string().optional(),
  branch: z.boolean().default(true),
  pose: z.string().default("stand"),
  mood: z.string().default("calm"),
  rise: z.number().optional(),
  look: z.number().optional(),
  mouth: z.number().optional(),
  bristle: z.number().optional(),
  eyes: z.number().optional(),
  stride: z.number().default(0),
  beat: z.number().default(0),
  reach: reachProp,
  facing: z.enum(["right", "left", "front"]).default("right"),
});

type Props = z.infer<typeof props>;

/** The sizes a build's proportions make. */
export function sizesOf(q: Props["proportions"]): Sizes {
  const leg = LEGS * q.legs;
  const arm = (leg * q.index) / 100;
  const g = q.girth;
  const r = HEAD * q.head;
  const neck = 0.07;
  // The chest drawn to its measured girth, and the hips narrowed so the
  // trunk's bulk, a frustum between the two, stays what girth makes it.
  const height = ANKLE + leg + 1 + neck + 2 * r;
  const c =
    q.chest === undefined
      ? 1
      : (q.chest * height) / ellipseGirth(0.36 * g, 0.3 * g);
  const C = Math.sqrt(0.36 * 0.3) * g;
  const H = Math.sqrt(0.27 * 0.24) * g;
  const bulk = C * C + C * H + H * H;
  const Cc = C * c;
  const h = (-Cc + Math.sqrt(Cc * Cc - 4 * (Cc * Cc - bulk))) / 2 / H;
  const hipD = 0.24 * g * h;
  // Each limb segment as thick as its share of the body's mass makes it,
  // a frustum of tissue (1050 kg/m³) as long as the segment, the mass
  // from girth: mass over head-and-body cubed, 35 kg over 0.78 m cubed
  // at a girth of 1. The taper along a limb is kept.
  const hb = headAndBody({ r, neck, hipD });
  const thick = (
    share: number,
    length: number,
    r0: number,
    r1: number,
  ): number =>
    (hb *
      Math.sqrt(
        ((share / 100) * g * g * CHIMP_BULK) /
          (TISSUE * Math.PI * (length / hb)),
      )) /
    Math.sqrt((r0 * r0 + r0 * r1 + r1 * r1) / 3);
  const seg = q.segments;
  const ku = thick(seg.upper, arm * UPPER, 0.12, 0.09);
  const kf = thick(seg.fore, arm * (1 - UPPER), 0.09, 0.065);
  const kt = thick(seg.thigh, leg * THIGH, 0.14, 0.1);
  const ks = thick(seg.shin, leg * (1 - THIGH), 0.1, 0.07);
  return {
    thigh: leg * THIGH,
    shin: leg * (1 - THIGH),
    upper: arm * UPPER,
    fore: arm * (1 - UPPER),
    hand: HAND * q.hands,
    foot: FOOT * q.feet,
    r,
    neck,
    sx: 0.34 * Math.sqrt(g) * c,
    hx: 0.17 * Math.sqrt(g) * h,
    chestW: 0.36 * g * c,
    chestD: 0.3 * g * c,
    hipW: 0.27 * g * h,
    hipD,
    arm: [0.12 * ku, 0.09 * Math.sqrt(ku * kf), 0.065 * kf],
    leg: [0.14 * kt, 0.1 * Math.sqrt(kt * ks), 0.07 * ks],
    tail: q.tail * hb,
  };
}

/** The chimpanzee's mass over head-and-body cubed, kg/m³: 35 kg, 0.78 m. */
const CHIMP_BULK = 35 / libm.pow(0.78, 3);
/** Soft tissue's density, kg/m³. */
const TISSUE = 1050;

/** An ellipse's perimeter from its half-axes (Ramanujan's first). */
function ellipseGirth(a: number, b: number): number {
  return Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
}

/**
 * The head and body's length, crown to rump, as zoology measures it
 * for a tail's share: the trunk, the hips behind it, the neck and the
 * head.
 */
export function headAndBody(s: Pick<Sizes, "r" | "neck" | "hipD">): number {
  return 1 + s.hipD + s.neck + 2 * s.r;
}

function feelingOf(p: Props): PrimateFeeling {
  const m = PRIMATE_MOOD_TABLE[p.mood];
  if (m === undefined || !PRIMATE_MOODS.includes(p.mood)) {
    throw new RenderError(
      `there is no mood "${p.mood}"${suggest(p.mood, PRIMATE_MOODS)}; a Primate's moods are ${PRIMATE_MOODS.join(", ")}`,
      "mood",
    );
  }
  return {
    rise: clamp(p.rise ?? m.rise),
    look: clamp(p.look ?? m.look, -1, 1),
    mouth: clamp(p.mouth ?? m.mouth),
    bristle: clamp(p.bristle ?? m.bristle),
    eyes: clamp(p.eyes ?? m.eyes),
  };
}

function buildOf(p: Props, ctx?: RenderContext): PrimateBuild {
  if (!(PRIMATE_POSES as readonly string[]).includes(p.pose)) {
    throw new RenderError(
      `there is no pose "${p.pose}"${suggest(p.pose, PRIMATE_POSES)}; a Primate's poses are stand (on all fours), upright (on two legs), sit, lie, hang (from a branch) and climb (up a trunk)`,
      "pose",
    );
  }
  const pose = p.pose as PrimatePose;
  const feeling = feelingOf(p);
  if (!MOOD_POSES[p.mood]!.includes(pose)) {
    throw new RenderError(
      `${MOOD_WHY[p.mood]}, and this one's pose is "${pose}": give "pose": ${MOOD_POSES[p.mood]!.map((x) => `"${x}"`).join(" or ")}`,
      "mood",
    );
  }
  const unseen = p.facing === "front" ? FRONT_REFUSED[pose] : undefined;
  if (unseen !== undefined) {
    throw new RenderError(
      `${unseen}: give "facing": "right" or "left", or from the front a pose it shows: ${PRIMATE_POSES.filter(
        (x) => FRONT_REFUSED[x] === undefined,
      )
        .map((x) => `"${x}"`)
        .join(", ")}`,
      "facing",
    );
  }
  if (p.stride !== 0) {
    const why = strideRefused({ pose, mood: p.mood });
    if (why !== undefined) {
      throw new RenderError(why, "stride");
    }
  }
  if (p.beat !== 0 && (p.mood !== "display" || pose !== "upright")) {
    throw new RenderError(
      `"beat" counts chest beats, made standing upright in display: give "pose": "upright" and "mood": "display"`,
      "beat",
    );
  }
  checkReaches(p.reach, PRIMATE_LIMBS, "Primate");
  const color = named(p.color, {});
  const face = named(p.face, {});
  const hands = p.hands === undefined ? face : named(p.hands, {});
  return {
    walk: p.walk,
    tail: p.tail,
    ears: p.ears,
    hair: p.hair,
    carry: p.carry,
    thumb: p.thumb,
    crest: p.crest,
    cheeks: p.cheeks,
    mane: p.mane,
    muzzle: p.proportions.muzzle,
    brow: p.proportions.brow,
    earSize: p.proportions.ears,
    tailBands: p.tail === "none" ? 0 : p.tailBands,
    s: sizesOf(p.proportions),
    colors: {
      coat: color,
      face,
      muzzle: p.muzzleColor === undefined ? face : named(p.muzzleColor, {}),
      hands,
      feet: p.feet === undefined ? hands : named(p.feet, {}),
      belly: p.belly === undefined ? null : named(p.belly, {}),
      accent: p.accent === undefined ? "#1c1816" : named(p.accent, {}),
      saddle: p.saddle === undefined ? null : named(p.saddle, {}),
      mask: p.mask === undefined ? null : named(p.mask, {}),
      ring: p.ring === undefined ? null : named(p.ring, {}),
      iris: p.iris === undefined ? "#5a3a22" : named(p.iris, {}),
    },
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    branch: p.branch,
    pose,
    mood: p.mood,
    feeling,
    stride: p.stride,
    beat: p.beat,
    reach: reachPoints(p.reach, ctx, p.facing === "left"),
    facing: p.facing,
  };
}

function buildIn(p: Props, ctx: RenderContext | undefined): PrimateBuild {
  const was = ctx?.between;
  if (was === undefined) {
    return buildOf(p, ctx);
  }
  const from = was.from as Props;
  const { facing, squash } = turning(from.facing, p.facing, was.t);
  const b = buildOf({ ...p, facing }, ctx);
  // A pose or mood set is drawn the way between: the limbs solved at
  // every step from a blend of the two stances, so they stay joined.
  const moved =
    from.pose !== p.pose || from.mood !== p.mood
      ? { from: { build: buildOf({ ...from, facing }, ctx), t: was.t } }
      : {};
  if (squash === 1) {
    return { ...b, ...moved };
  }
  const middle = (box: readonly number[]): number => (box[0]! + box[2]!) / 2;
  const about = middle(primateBounds(buildOf(p, ctx)));
  return {
    ...b,
    ...moved,
    turn: { squash, about, shift: about - middle(primateBounds(b)) },
  };
}

export const Primate = component({
  describe:
    'An ape, monkey or lemur. Built from its parts, from the side or the front: asset names a species, as scene_library {"assets": "…"} finds them; props beside it change its build.',
  props,
  presets: "asset",
  nodeProps: ["reach.*"],
  fixes: { outline: "outline" },
  blends: ["facing", "pose", "mood"],
  render: (p: Props, ctx) => {
    const b = buildIn(p, ctx);
    warnMisses(solvePrimate(b).misses, p.reach, ctx);
    return drawPrimate(b);
  },
  anchors: (p: Props, ctx) => primateAnchors(buildIn(p, ctx)),
  bounds: (p: Props) => primateBounds(buildOf({ ...p, reach: {} })),
});

/**
 * The poses that do not read from the front, and why. On all fours the
 * body is seen end on, a box over four limbs in line, its arms and legs'
 * lengths and the slope of its back, what tells one primate from another,
 * all hidden; climbing, the tree hides it.
 */
const FRONT_REFUSED: Readonly<Partial<Record<string, string>>> = {
  stand:
    "on all fours from the front its body is seen end on over four limbs in line, which hides the slope of its back and its arms' length",
  climb:
    "a climbing primate faces its tree, and from the front the trunk would hide it",
};

/** For tests and measuring: a build from props, as the component reads them. */
export function primateBuild(raw: unknown): PrimateBuild {
  return buildOf(props.parse(raw));
}
