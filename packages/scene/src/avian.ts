/**
 * Avian: a bird composed from its build rather than named by species,
 * perched, pecking or flying, for stories about what birds eat, how
 * they fly, and what an owl does with a mouse. A robin, a crow, an
 * owl, a hawk, a duck or a heron is a choice of parts and proportions.
 *
 * It is drawn as Quadruped is: flat fills in the bird's own colors,
 * its parts told apart by tone (anatomy.ts), each part keyed so a lesson can point at it ("owl.beak",
 * "owl.wing", "owl.eye"), and a few numbers a param can drive: `wings`
 * raises the wings, `flap` counts wingbeats, `mouth` opens the beak,
 * `eyes` shuts them, `head` tips the head and `neck` stretches it. The
 * parts turn about their own joints rather than being drawn where they
 * land, so a change of pose swings a wing round its shoulder instead
 * of morphing it across.
 *
 * `face: "front"` turns the face to the viewer, as an owl's: a facial
 * disc and both eyes look out of the picture whichever way the body
 * faces, the beak points down between them and the feet stand apart.
 * The rest are separate choices any bird may make: ear tufts or a
 * crest, a great eye with a colored iris, a raptor's brow and talons,
 * a notched, square or pointed tail, barred or spotted breast.
 *
 * It keeps its true colors in a light theme, and a dark bird, a crow,
 * is lifted to a tone that shows on the dark ground, its near wing a
 * step lighter still. An invisible path keyed "gullet" runs from prey held before
 * the beak, through the gape, down to the belly, so prey placed
 * {"along": "owl.gullet"} is swallowed head first.
 *
 * The drawing comes from a resolved `AvianBuild`, which the props
 * make; the retired Bird makes one too (aliases.ts).
 */

import type { Tones } from "./anatomy.ts";
import {
  apart,
  add,
  body,
  INTERIOR,
  isDark,
  litBand,
  mirrored,
  painted,
  RIM,
  scaled,
  silhouette,
  toned,
  tonesOf,
} from "./anatomy.ts";
import type { BirdYoung } from "./avian-hatch.ts";
import type { LiftOf } from "./avian-lift.ts";
import {
  drawLift,
  lensBox,
  lensOf,
  LIFT_PARTS,
  liftAnchors,
  strokeAt,
  UPSTROKE,
} from "./avian-lift.ts";
import {
  BIRD_STAGES,
  CHICK_SIZE,
  chickOf,
  drawHatching,
  grownBy,
} from "./avian-hatch.ts";
import {
  EGG_INSIDE,
  drawEggCut,
  eggCutBox,
  eggCutPlaces,
  eggUnseen,
} from "./avian-egg.ts";
import { drawLaying } from "./avian-lay.ts";
import type { Nestlings } from "./avian-nest.ts";
import {
  drawFood,
  drawNest,
  leanOf,
  NEST_LEAN,
  NEST_REACH,
  NESTLINGS,
  releaseOf,
  hasWorm,
  anyGape,
} from "./avian-nest.ts";
import type { Remiges } from "./avian-wing.ts";
import { feathered, REMIGES } from "./avian-wing.ts";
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
import { placement, RenderError } from "./flatten.ts";
import { ribbon } from "./growth.ts";
import { twoBone } from "./skeleton.ts";
import type { Box, Matrix, Vec } from "./geometry.ts";
import {
  EMPTY_BOX,
  IDENTITY,
  isEmpty,
  multiply,
  transformBox,
  union,
} from "./geometry.ts";
import { smoothstep, clamp, cycle, lerp } from "./kit.ts";
import { capsule, woolly } from "./limb.ts";
import * as P from "./path.ts";
import type { PoseFrom } from "./quadruped.ts";
import { suggest } from "./suggest.ts";
import * as libm from "./libm.ts";

const EDGE = 0.03;
const DARK = "#1d1512";
const SCLERA = "#fbfaf7";

/** Where the feet stand: the bottom of the layout box. */
const GROUND = -0.95;

/** Parts filled, with the thin inside line of an outline if one is given. */
function filledFor(b: AvianBuild) {
  return painted(b.outline);
}

// ----- The build ------------------------------------------------------------

export const BEAKS = [
  "short",
  "hook",
  "long",
  "flat",
  "bent",
  // A seed-cracker's, as deep as it is long; and a pelican's, the lower
  // one slung with a pouch.
  "cone",
  "pouched",
] as const;
export const FACES = ["side", "front"] as const;
export const BIRD_TAILS = [
  "notched",
  "square",
  "pointed",
  "plumes",
  // Raised into a wheel behind it as it displays: a turkey's tail, and a
  // peacock's train of eyed feathers, which trails when it does not.
  "fan",
  "train",
] as const;
export const BIRD_MARKINGS = ["none", "bars", "spots"] as const;
/**
 * Short legs show only the shank under the feathers; long ones, a
 * wader's, show the bare shin and the ankle between, bending back;
 * running ones, an ostrich's, are as long and far stouter, the thigh
 * bare and full of muscle, on a bird that never flies.
 */
export const BIRD_LEGS = ["short", "long", "running"] as const;
/** Two-toed feet are a runner's: a great toe with a nail, a small one. */
export const BIRD_FEET = ["perching", "webbed", "twotoed"] as const;

/**
 * A mood: how far a long neck is stretched up, how far the head tips,
 * the wings' rise, the beak's opening and how low it crouches, each a
 * number a prop given wins over. Calm is every bird as it was drawn.
 */
interface AvianMood {
  readonly neck: number;
  readonly head: number;
  readonly wings?: number;
  readonly mouth: number;
  readonly crouch: number;
}

const AVIAN_MOOD: Readonly<Record<string, AvianMood>> = {
  calm: { neck: 0, head: 0, mouth: 0, crouch: 0 },
  // Standing tall, the neck up and the head raised to look.
  alert: { neck: 0.75, head: 8, mouth: 0, crouch: 0 },
  // Poised to strike: low, the neck drawn back, the beak to the water.
  stalking: { neck: 0, head: -22, mouth: 0, crouch: 1 },
  // A display or a call: the neck up, the beak pointed at the sky and
  // open, the wings held out.
  display: { neck: 0.85, head: 62, wings: 0.3, mouth: 0.55, crouch: 0 },
};

export const AVIAN_MOODS = Object.keys(AVIAN_MOOD);

/** A bird's colors: its back and wings, its breast, its face, its legs. */
export interface Plumage {
  readonly back: string;
  readonly breast: string;
  readonly face: string;
  readonly legs: string;
  readonly beak: string;
  /** The tail's own color, as an eagle's white one; the back's unless given. */
  readonly tail?: string;
  /**
   * A pale cheek and throat under a dark hood, parted by a dark stripe
   * down from the eye, as a falcon's.
   */
  readonly cheek?: string;
  /** The wings' own color, as a hummingbird's dark ones; the back's unless given. */
  readonly wing?: string;
  /** The chin and throat, as a hummingbird's gorget. */
  readonly throat?: string;
  /** A ring round the neck where the head meets the body, as a drake mallard's. */
  readonly collar?: string;
  /** A long neck's color; the face's unless given. */
  readonly neck?: string;
  /** A patch behind the eye down the side of the neck, as an emperor penguin's. */
  readonly ear?: string;
  /** A ring of feathers or skin round the eye, as an Adélie penguin's. */
  readonly eyeRing?: string;
  /** A pale band from the beak over the eye and down to the throat, as an African penguin's. */
  readonly stripe?: string;
  /** A dark stripe from the beak over the eye to the nape, and the crest's color, as a heron's. */
  readonly crown?: string;
  /** A band across the upper breast and down the flanks. */
  readonly band?: string;
  /** The flight feathers, the outer ones of the hand, and the inner ones too unless they have their own. */
  readonly primaries?: string;
  /** The inner flight feathers where they are another color, as a mallard's blue ones. */
  readonly secondaries?: string;
  /** The lower mandible, as an emperor penguin's orange one. */
  readonly mandible?: string;
  /** The beak's tip, as a flamingo's black one. */
  readonly billTip?: string;
  /** Running legs' bare thighs; the legs' color unless given. */
  readonly thigh?: string;
  /** The lower belly under the tail, as a great spotted woodpecker's red. */
  readonly vent?: string;
  /** A patch on the back of the head. */
  readonly nape?: string;
  /** Two broad bars across the folded wing, as a rock pigeon's. */
  readonly bars?: string;
  /** A patch on the folded wing's shoulder. */
  readonly shoulder?: string;
  /** A knob on the base of the beak, as a mute swan's. */
  readonly knob?: string;
}

/** Everything the drawing needs, resolved. */
export interface AvianBuild {
  /** The body's half-length and half-depth, and its tilt at rest. */
  readonly along: number;
  readonly across: number;
  readonly tilt: number;
  readonly head: number;
  /** How far the body's middle sits over the ground when perched. */
  readonly rise: number;
  readonly beak: (typeof BEAKS)[number];
  /** The beak's length, from the face. */
  readonly bill: number;
  readonly face: (typeof FACES)[number];
  /** A comb on the crown and wattles under the beak, in this color, as a chicken's. */
  readonly comb?: string;
  /** Wattles alone, on a bare head without a comb, as a turkey's. */
  readonly wattles?: string;
  /** Degrees the tail is carried up from the body's line, as a hen's. */
  readonly tailUp?: number;
  readonly wing: number;
  readonly tail: number;
  readonly tailTip: (typeof BIRD_TAILS)[number];
  readonly tufts: boolean;
  /** A great round eye with this iris, or a dark bead. */
  readonly iris: string | null;
  readonly brow: boolean;
  readonly talons: boolean;
  readonly markings: (typeof BIRD_MARKINGS)[number];
  readonly plumage: Plumage;
  /** A cartoon's line in this color, heavy round the bird, or none. */
  readonly outline?: string;
  readonly pose: string;
  /** How far from perched into the pose, 0 to 1. */
  readonly amount: number;
  /** While a set changes the pose: the pose it left, and how far it has come. */
  readonly from: PoseFrom | null;
  readonly wings: number | undefined;
  readonly flap: number;
  /** The air its wing turns, in a lens below it: lines of air let go, counted (avian-lift.ts). */
  readonly lift?: number;
  /** The share of a wingbeat's lift its upstroke gives, where its kind's is known. */
  readonly upstroke?: number;
  readonly mouth: number;
  readonly eyes: number;
  readonly headTip: number;
  readonly neck: number;
  readonly perch: boolean;
  readonly facing: "right" | "left";
  /** The legs: short, or a wader's long ones with the ankle showing. */
  readonly legs?: (typeof BIRD_LEGS)[number];
  readonly feet?: (typeof BIRD_FEET)[number];
  /** Stiff, narrow wings that do not fold, as a penguin's. */
  readonly flippers?: boolean;
  /**
   * A long neck's length, as a share of the head's size; absent for a
   * neck too short to show, which the head sits on.
   */
  readonly longNeck?: number;
  /** A long neck drawn back into the shoulders in flight, as a heron's. */
  readonly retract?: boolean;
  /** How low it crouches, poised, 0 to 1. */
  readonly crouch?: number;
  /** Steps walked: at rest on whole counts. */
  readonly stride?: number;
  /**
   * A walk that bobs the head, as a pigeon's: how far one step carries
   * the bird, in its own frame.
   */
  readonly bob?: number;
  /** An open wing's length, shoulder to tip, from its wingspan. */
  readonly reach?: number;
  /** The leg's bones drawn through the feathers: the femur and the knee. */
  readonly bones?: boolean;
  /** An egg on its way down the oviduct and laid, 0 to 1. */
  readonly lay?: number;
  /** The laid egg's shell. */
  readonly eggColor?: string;
  /** Its nestlings in the nest before it, and how many it has fed. */
  readonly nest?: Nestlings & { readonly feed: number };
  /** The wing drawn feather by feather. */
  readonly feathers?: boolean;
  /** How many flight feathers each wing has, where it is not the usual. */
  readonly remiges?: Remiges;
  /** Loose feathers that knit into no vane: soft edges, wings of plumes. */
  readonly loose?: boolean;
  readonly lashes?: boolean;
  /** The eye's size, as a factor. */
  readonly eye?: number;
  /** A skull longer than it is high, by this, in profile. */
  readonly skull?: number;
  /** How far a fan or a train is raised in display, 0 to 1. */
  readonly fan?: number;
  /** Its stage before it is grown, from 0, the egg, to 3, the adult. */
  readonly stage?: number;
  /** The egg cut open while it is sat on, 0 laid to 1 hatching. */
  readonly incubation?: number;
  readonly young?: BirdYoung;
}

/** Whether its legs show an ankle: a wader's long ones, or a runner's. */
function isLong(b: Pick<AvianBuild, "legs">): boolean {
  return b.legs === "long" || b.legs === "running";
}

/** Each pose: how it tilts and where its wings and legs go. */
interface Pose {
  /** Degrees added to the build's tilt. */
  readonly tilt: number;
  /** Or the tilt itself, whatever the build's. */
  readonly level?: number;
  /** Raised over its perched height. */
  readonly lift: number;
  /** The wings' spread (0 folded, 1 open) and angle above the back. */
  readonly spread: number;
  readonly raise: number;
  /** 0 standing on the ground, 1 tucked up in flight. */
  readonly tuck: number;
  /** How much of its tilt the head follows; 1.3, or 0.3 flying level. */
  readonly look?: number;
  /** A long neck stretched out ahead, as in flight. */
  readonly ahead?: number;
  /** A long neck reaching down to the ground or the water before it. */
  readonly reach?: number;
  /** A long neck sunk into the shoulders, the head resting. */
  readonly sink?: number;
  /** One leg tucked up under the body. */
  readonly oneLeg?: number;
  /** Lying on its belly on the ground. */
  readonly belly?: number;
  /** Underwater: held at the middle of its standing height, the wings low. */
  readonly under?: number;
  /** Running: both feet off the ground between strides. */
  readonly run?: number;
  /** A long neck laid out ahead along the ground. */
  readonly laid?: number;
}

const POSES: Readonly<Record<string, Pose>> = {
  perch: { tilt: 0, lift: 0, spread: 0, raise: 0, tuck: 0 },
  peck: { tilt: -40, lift: -0.1, spread: 0, raise: 0, tuck: 0, reach: 1 },
  // Every bird flies level, however upright it perches.
  fly: {
    tilt: 0,
    level: 6,
    lift: 0.22,
    spread: 1,
    raise: 55,
    tuck: 1,
    ahead: 1,
  },
  // Flying underwater, level, the wings beating as in the air: a
  // penguin's swim, or an auk's.
  swim: {
    tilt: 0,
    level: 0,
    lift: 0,
    spread: 1,
    raise: 0,
    tuck: 1,
    ahead: 1,
    under: 1,
  },
  // Resting on one leg, the other tucked up, a long neck sunk.
  rest: { tilt: 0, lift: 0, spread: 0, raise: 0, tuck: 0, sink: 1, oneLeg: 1 },
  // A penguin sliding on its belly, pushed by its feet.
  toboggan: {
    tilt: 0,
    level: -3,
    lift: 0,
    spread: 0,
    raise: 0,
    tuck: 1,
    ahead: 1,
    belly: 1,
  },
  // At a run, the wings held a little out to balance it.
  run: { tilt: 0, lift: 0, spread: 0.45, raise: 0, tuck: 0, run: 1 },
  // Down on its belly, the legs folded under, the neck flat ahead.
  lie: {
    tilt: 0,
    level: 3,
    lift: 0,
    spread: 0,
    raise: 0,
    tuck: 0,
    belly: 1,
    laid: 1,
  },
};

/** The fields a pose may leave out, mixed as numbers where either has one. */
const EXTRA = [
  "ahead",
  "reach",
  "sink",
  "oneLeg",
  "belly",
  "under",
  "run",
  "laid",
] as const;

export const AVIAN_POSES = Object.keys(POSES);

function poseOf(b: AvianBuild, who: string): Pose {
  const pose = POSES[b.pose];
  if (pose === undefined) {
    // A retired name's birds never had legs to run or fold on.
    const offered =
      who === "Avian"
        ? AVIAN_POSES
        : AVIAN_POSES.filter((p) => p !== "run" && p !== "lie");
    throw new RenderError(
      `there is no pose "${b.pose}"${suggest(b.pose, offered)}; a${who === "Avian" ? "n" : ""} ${who}'s poses are ${offered.join(", ")}`,
      "pose",
    );
  }
  const perch = POSES.perch!;
  let out = b.amount === 1 ? pose : mixPose(perch, pose, b.amount, b.tilt);
  if (b.from !== null) {
    const was = POSES[b.from.pose] ?? perch;
    const before =
      b.from.amount === 1 ? was : mixPose(perch, was, b.from.amount, b.tilt);
    out = mixPose(before, out, b.from.t, b.tilt);
  }
  return out;
}

/**
 * Between two poses, `t` of the way, for a bird perched at `posture`:
 * the shared reading of pose and amount, so a perched bird tips level
 * and opens its wings as it takes off.
 */
function mixPose(a: Pose, c: Pose, t: number, posture: number): Pose {
  const m = (x: number, y: number): number => x + (y - x) * t;
  const tiltOf = (q: Pose): number => q.level ?? posture + q.tilt;
  const lookOf = (q: Pose): number =>
    q.look ?? (q.level === undefined ? 1.3 : 0.3);
  const out: Record<string, number> = {
    tilt: m(tiltOf(a), tiltOf(c)) - posture,
    lift: m(a.lift, c.lift),
    spread: m(a.spread, c.spread),
    raise: m(a.raise, c.raise),
    tuck: m(a.tuck, c.tuck),
    look: m(lookOf(a), lookOf(c)),
  };
  for (const k of EXTRA) {
    if (a[k] !== undefined || c[k] !== undefined) {
      out[k] = m(a[k] ?? 0, c[k] ?? 0);
    }
  }
  return out as unknown as Pose;
}

/**
 * The bird's skeleton for its build, facing right: the body's middle
 * and axes, and where the head, shoulder, rump, gape and hips are.
 */
function solve(b: AvianBuild, who = "Avian") {
  const pose = poseOf(b, who);
  const long = b.longNeck !== undefined && b.face !== "front";
  let tilt = pose.level ?? b.tilt + pose.tilt;
  // A long neck reaches the ground itself, so the body tips less to
  // peck: a filter feeder's stays near level, while a striking bird
  // leans into the thrust of its neck.
  if (long && pose.level === undefined && pose.reach !== undefined) {
    tilt += (b.beak === "bent" ? 15 : 6) * pose.reach;
  }
  const crouch = b.crouch ?? 0;
  if (crouch !== 0) {
    tilt -= 12 * crouch;
  }
  const rad = (tilt * Math.PI) / 180;
  const u: Vec = [libm.cos(rad), libm.sin(rad)];
  const n: Vec = [-libm.sin(rad), libm.cos(rad)];
  const at = (a: number, c: number): Vec =>
    add(body, add(scaled(u, a), scaled(n, c)));
  const step = stepOf(b);
  let lift = GROUND + b.rise + pose.lift;
  if (pose.under !== undefined) {
    // Underwater, the body rides at the middle of the height it stands.
    const up = (b.tilt * Math.PI) / 180;
    const middle =
      GROUND + (b.rise + b.along * Math.abs(libm.sin(up)) + 1.6 * b.head) / 2;
    lift = lerp(lift, middle, pose.under);
  }
  if (pose.belly !== undefined) {
    lift = lerp(lift, GROUND + b.across + 0.005, pose.belly);
  }
  if (crouch !== 0) {
    lift -= 0.06 * crouch * b.rise;
  }
  if (step !== null && pose.run === undefined) {
    lift += 0.025 * libm.sin(Math.PI * step.p);
  }
  if (pose.run !== undefined) {
    // Highest as both feet are off the ground, lowest over a planted one.
    const above = (runPhase(b, true) - RUN.duty / 2) * 4 * Math.PI;
    lift += pose.run * b.rise * (0.02 - 0.05 * libm.cos(above));
  }
  const body: Vec = [0, lift];
  // The head sits on the front of the body, a little above its axis;
  // the neck stretches it further along, up and out. A face turned to
  // the viewer sits deep in its shoulders, with no neck to see.
  // Underwater a penguin stretches out the neck its feathers hide.
  const stretch =
    (pose.under === undefined
      ? clamp(b.neck)
      : lerp(clamp(b.neck), 1, pose.under)) *
    b.head *
    0.9;
  const front = b.face === "front";
  // Underwater the head lies on the body's line, streamlined.
  const headBase = front
    ? add(at(b.along * 0.7, 0), [0, -b.head * 0.05])
    : long
      ? // A long neck grows out of the breast, its root inside the body.
        b.loose === true
        ? at(b.along * 0.74, b.across * 0.3)
        : at(b.along * 0.6, b.across * 0.08)
      : pose.under === undefined
        ? at(b.along * 0.78, b.across * 0.78)
        : at(
            b.along * lerp(0.78, 0.9, pose.under),
            b.across * lerp(0.78, 0.1, pose.under),
          );
  // The beak faces forward, turning down with a peck and up with head.
  let look =
    (tilt - b.tilt) * (pose.look ?? (pose.level === undefined ? 1.3 : 0.3)) +
    b.headTip;
  let head: Vec;
  let neck: Vec[] | null = null;
  if (long) {
    const lay = longNeckOf(b, pose, tilt, headBase, crouch, step);
    head = lay.head;
    neck = lay.points;
    look = lay.look;
  } else {
    const neckDir: Vec = front
      ? [0, 1]
      : pose.under === undefined
        ? turn([0.6, 0.8], (tilt - b.tilt) * 0.8)
        : turn([1, 0], tilt);
    head = add(
      headBase,
      scaled(neckDir, (front ? 0 : b.head * 0.35) + stretch),
    );
  }
  // A bobbing walk holds the head still against the ground as the body
  // walks on under it, then thrusts it forward, once a step.
  const walk = bobOf(b);
  if (walk !== null && pose.run === undefined) {
    const dx = headShift(b.bob!, walk);
    head = add(head, [dx, 0]);
    if (neck !== null) {
      const last = neck.length - 1;
      neck = neck.map((q, i) => add(q, [(dx * i) / last, 0]));
    }
  }
  // Wings: a pose's spread and lift, and the wings prop over it. Each
  // wingbeat leaves them where it found them, as a wag does, so a flap
  // counted up to a whole number comes to rest: in flight, down and up
  // about the glide, the wing partly folded on the upstroke, most at its
  // middle, as birds fold it then (Wikipedia, "Bird flight"); perched,
  // the folded wing opens and lifts and folds again. Underwater, the
  // wings are held lower, as flippers are.
  let held = pose.spread > 0 ? 0.6 : 0;
  if (pose.under !== undefined) {
    held = lerp(held, 0.25, pose.under);
  }
  if (pose.run !== undefined) {
    held = lerp(held, 0.34, pose.run);
  }
  const raised = clamp(b.wings ?? held);
  const rest = lerp(0, 95, raised);
  let spread = Math.max(pose.spread, clamp(raised * 3));
  let raise = rest;
  if (b.flap !== 0) {
    const { phase } = cycle(b.flap);
    if (spread > 0.5) {
      raise = rest - 50 * libm.sin(2 * Math.PI * phase);
      spread *= 1 - FOLD * Math.max(0, -libm.cos(2 * Math.PI * phase));
    } else {
      raise = rest + 40 * (1 - libm.cos(2 * Math.PI * phase));
      spread = Math.max(spread, libm.sin(Math.PI * phase));
    }
  }
  const shoulder = at(b.along * 0.3, b.across * 0.42);
  const rump = at(-b.along * 0.86, -b.across * 0.1);
  // The legs come from the lowest point of the body, set back a little
  // under its weight, whichever way the body tilts.
  const low = libm.atan2(-b.across * n[1], -b.along * u[1]);
  const hips: Vec = add(
    at(b.along * libm.cos(low) - 0.08, b.across * libm.sin(low)),
    [0, 0.06],
  );
  // A step rolls the body over the standing foot, the more the shorter
  // its legs show against its body: a penguin's or a duck's waddle,
  // where a songbird's legs carry it level. The wings, held a little
  // out from its sides, see-saw with the roll.
  let roll = 0;
  if (step !== null && !isLong(b)) {
    // Legs that show three tenths of the body's length or less rock it
    // fully, a penguin's or a duck's; a songbird's, two thirds, barely.
    const waddle = clamp(1.6 - (2 * (hips[1] - GROUND)) / b.along, 0, 1);
    roll = (step.near ? 1 : -1) * 22 * waddle * libm.sin(Math.PI * step.p);
  }
  return {
    b,
    pose,
    tilt,
    u,
    n,
    at,
    body,
    head,
    look,
    spread,
    raise,
    shoulder,
    rump,
    hips,
    neck,
    step,
    walk: pose.run === undefined ? walk : null,
    roll,
  };
}

/**
 * A bobbing walk (notebooks/assets.md, "a pigeon's head"): how far one
 * step carries the bird, as a share of its width, and how much of the
 * step the head's thrust takes, the hold the rest.
 */
const BOB = { pace: 0.14, thrust: 0.3 } as const;

/**
 * Where a bird that bobs is in its walk: the step and how far through
 * it, a whole count holding the end of the step before, so a walk that
 * stops leaves its feet and head where they were.
 */
function bobOf(b: AvianBuild): { k: number; p: number } | null {
  const s = b.stride ?? 0;
  if (b.bob === undefined || s <= 0) {
    return null;
  }
  const k = Math.ceil(s) - 1;
  return { k, p: s - k };
}

/**
 * How far forward of its place the head is, a step `pace` long: back
 * as far as the body walks while it holds, forward again in its thrust.
 * The first step starts it from its place.
 */
function headShift(pace: number, { k, p }: { k: number; p: number }): number {
  const reach = (pace * (1 - BOB.thrust)) / 2;
  if (p < BOB.thrust) {
    return lerp(k === 0 ? 0 : -reach, reach, smoothstep(p / BOB.thrust));
  }
  return reach - (2 * reach * (p - BOB.thrust)) / (1 - BOB.thrust);
}

/**
 * Where a foot of a bobbing walk is against where it stands: the
 * stepping one swung forward through the air, the other planted and
 * carried back as the body walks on over it.
 */
function walkOffset(
  pace: number,
  { k, p }: { k: number; p: number },
  stepping: boolean,
  up: number,
): Vec {
  const half = pace / 2;
  return stepping
    ? [
        lerp(k === 0 ? 0 : -half, half, smoothstep(p)),
        up * libm.pow(libm.sin(Math.PI * p), 0.8),
      ]
    : [lerp(k === 0 ? 0 : half, -half, p), 0];
}

/** Which foot is stepping and how far through its step, or null at rest. */
function stepOf(b: AvianBuild): { near: boolean; p: number } | null {
  const s = b.stride ?? 0;
  if (s === 0) {
    return null;
  }
  const k = Math.floor(s);
  const p = s - k;
  return p === 0 ? null : { near: ((k % 2) + 2) % 2 === 0, p };
}

/**
 * A run, of a whole stride to each foot's landing (Rubenson et al.
 * 2004: at speed an ostrich's run has an aerial phase): how much of it
 * a foot is down for, under half, so both are up in between.
 */
const RUN = { duty: 0.36, rest: 0.42 } as const;

/** Where in its stride the near or the far leg is, 0 its foot's landing. */
function runPhase(b: AvianBuild, near: boolean): number {
  const t = RUN.rest + (b.stride ?? 0) / 2 + (near ? 0 : 0.5);
  return t - Math.floor(t);
}

/**
 * A running foot against where its leg leaves the body, for a leg `h`
 * long: back along the ground while it is down, then up behind, folded,
 * and forward to land.
 */
function runOffset(p: number, h: number): Vec {
  const reach = 0.56 * h;
  if (p < RUN.duty) {
    return [lerp(reach, -0.78 * reach, p / RUN.duty), 0];
  }
  const t = (p - RUN.duty) / (1 - RUN.duty);
  const x = lerp(-0.78 * reach, reach, t) + 0.2 * h * libm.sin(Math.PI * t);
  const up = libm.sin(Math.PI * libm.pow(t, 0.72));
  return [x, 0.5 * h * Math.max(0, up)];
}

/** How far a long neck's S bends each way, in degrees, folded whole. */
const S_BEND = 80;

/**
 * A long neck's chord, how far it folds into its S (0 straight, 1 the
 * head drawn down onto the shoulders), how far it bows in one curve
 * (degrees it turns from end to end), and the head's angle, as a lay.
 */
interface NeckLay {
  readonly angle: number;
  readonly fold: number;
  readonly arc: number;
  readonly look: number;
}

/** The points of a neck `length` long from `base`, folded into an S. */
function neckChain(base: Vec, length: number, lay: NeckLay): Vec[] {
  const count = 16;
  const pts: Vec[] = [base];
  let at = base;
  for (let i = 0; i < count; i++) {
    const s = (i + 0.5) / count;
    const a =
      ((lay.angle +
        lay.fold * S_BEND * libm.sin(2 * Math.PI * s) -
        lay.arc * (s - 0.5)) *
        Math.PI) /
      180;
    at = [
      at[0] + (length / count) * libm.cos(a),
      at[1] + (length / count) * libm.sin(a),
    ];
    pts.push(at);
  }
  return pts;
}

/**
 * The fold that makes a neck's chord `d` of its `length`: an S of
 * angles θ + f·A·sin(2πs) spans length·J0(f·A), which falls as it folds.
 */
function foldFor(d: number, length: number): number {
  const chord = (f: number): number => {
    const pts = neckChain([0, 0], length, {
      angle: 0,
      fold: f,
      arc: 0,
      look: 0,
    });
    return pts[pts.length - 1]![0];
  };
  if (d >= chord(0)) {
    return 0;
  }
  if (d <= chord(1)) {
    return 1;
  }
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (chord(mid) > d) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return (lo + hi) / 2;
}

/**
 * A neck bowed in one even curve from the breast, leaving it at `start`
 * degrees and turning down until its end comes to `water`: the hook of
 * a filter feeder's neck, the head hanging upside down at the end. An
 * arc turning T from `start` ends along start − T/2, at a chord of
 * length·sin(T/2)/(T/2). Past the turn that reaches lowest, T is the
 * one whose end curls back up to the water; short of it, the lowest.
 */
function hooked(
  base: Vec,
  length: number,
  start: number,
  water: number,
): NeckLay {
  const rad = Math.PI / 180;
  const endY = (t: number): number => {
    const chord = t === 0 ? length : (length * libm.sin(t / 2)) / (t / 2);
    return base[1] + chord * libm.sin(start * rad - t / 2);
  };
  // The lowest end, then the least turn down to the water before it.
  let low = 0;
  for (let i = 1; i <= 64; i++) {
    const t = (i / 64) * 2 * Math.PI * 0.95;
    if (endY(t) < endY(low)) {
      low = t;
    }
  }
  // Past its lowest, the neck curls on until its end comes back up to
  // the water, hooking back under the breast.
  let turn = low;
  if (endY(low) < water) {
    let lo = 2 * Math.PI * 0.95;
    let hi = low;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (endY(mid) > water) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    turn = (lo + hi) / 2;
  }
  const t = turn / rad;
  return { angle: start - t / 2, fold: 0, arc: t, look: -175 };
}

/**
 * The hook that brings the head down to the water nearest `target`:
 * of the necks leaving the breast between 40° below the body's line and
 * 60° above it, the one whose end comes to the water there.
 */
function hookedTo(
  base: Vec,
  length: number,
  tilt: number,
  target: Vec,
): NeckLay {
  let best: NeckLay | null = null;
  let miss = Infinity;
  for (let start = tilt - 40; start <= tilt + 60; start += 2.5) {
    const lay = hooked(base, length, start, target[1]);
    const end = neckChain(base, length, lay).at(-1)!;
    const off =
      Math.abs(end[0] - target[0]) + 4 * Math.max(0, end[1] - target[1]);
    if (off < miss) {
      miss = off;
      best = lay;
    }
  }
  return best!;
}

/**
 * A long neck laid for the pose and mood: standing, an S that a mood
 * straightens up or draws back low; reaching down to the water before
 * the feet in a peck, a dagger beak along it, a bent one turned upside
 * down as a flamingo feeds; out ahead in flight, or drawn back into the
 * shoulders for a bird that retracts it; sunk on the shoulders at rest.
 */
function longNeckOf(
  b: AvianBuild,
  pose: Pose,
  tilt: number,
  base: Vec,
  crouch: number,
  step: { near: boolean; p: number } | null,
): { head: Vec; points: Vec[]; look: number } {
  // Its own scale, apart from the head's: 1 is a songbird's stub.
  const length = 0.35 * BASE.head * b.longNeck!;
  const ext = clamp(b.neck);
  const stand: NeckLay = {
    angle: 80 + 6 * ext - 44 * crouch,
    // A runner carries its neck nearly straight.
    fold: clamp(
      (b.legs === "running" ? 0.36 : 0.62) * (1 - ext) + 0.33 * crouch,
    ),
    arc: 0,
    look: b.headTip,
  };
  const ahead: NeckLay =
    b.retract === true
      ? { angle: tilt + 30, fold: 0.95, arc: 0, look: tilt }
      : { angle: tilt + 4, fold: 0.03, arc: 0, look: tilt + 4 };
  // Feeding, the neck reaches the bill to the water. A straight bill
  // strikes forward and down, the neck thrust out at about 57° below
  // level; a filter bill feeds under the breast, the neck bowed forward
  // and down in one curve and hooked back, the head upside down.
  const bent = b.beak === "bent";
  const water = GROUND + (bent ? 1.2 : 1.5) * b.head;
  const target: Vec = [
    base[0] + Math.max(0.35 * length, 0.65 * (base[1] - water)),
    water,
  ];
  const toward =
    (libm.atan2(target[1] - base[1], target[0] - base[0]) * 180) / Math.PI;
  const chord = Math.hypot(target[0] - base[0], target[1] - base[1]);
  const reach: NeckLay = bent
    ? hookedTo(base, length, tilt, [base[0] + 2 * b.head, water])
    : { angle: toward, fold: foldFor(chord, length), arc: 0, look: toward + 8 };
  const sink: NeckLay = { angle: 100, fold: 1, arc: 0, look: -10 };
  // Laid along the ground: down to it from the breast, then level.
  const down = libm.asin(
    clamp((base[1] - GROUND - 0.9 * b.head) / length, 0, 0.9),
  );
  const laid: NeckLay = {
    angle: (-down * 180) / Math.PI,
    fold: 0,
    arc: (-2 * down * 180) / Math.PI,
    look: 0,
  };
  const lays: [NeckLay, number][] = [
    [laid, pose.laid ?? 0],
    [ahead, pose.ahead ?? 0],
    [reach, pose.reach ?? 0],
    [sink, pose.sink ?? 0],
  ];
  const mixed = (k: keyof NeckLay): number =>
    lays.reduce((v, [lay, w]) => v + (lay[k] - stand[k]) * w, stand[k]);
  const lay: NeckLay = {
    // Walking, the head bobs forward with each step.
    angle:
      mixed("angle") -
      (step === null || b.bob !== undefined
        ? 0
        : 6 * libm.sin(Math.PI * step.p)),
    fold: mixed("fold"),
    arc: mixed("arc"),
    look: mixed("look"),
  };
  const points = neckChain(base, length, lay);
  const end = points[points.length - 1]!;
  const before = points[points.length - 2]!;
  const dir = scaled(
    add(end, scaled(before, -1)),
    1 / Math.hypot(end[0] - before[0], end[1] - before[1]),
  );
  return {
    head: add(end, scaled(dir, b.head * 0.5)),
    points,
    look: lay.look,
  };
}

type Rig = ReturnType<typeof solve>;

/**
 * A wing in its own frame: the shoulder at the origin, the tip along
 * -x, its leading edge on top. Spread, it is broader and its flight
 * feathers fan into scallops along the trailing edge.
 */
function wingPath(length: number, spread: number, chord = length): P.Path {
  const w = chord * lerp(0.3, 0.5, spread);
  const tip: Vec = [-length, -w * 0.15];
  const feathers = 5;
  const pts: Vec[] = [
    [0.04 * length, 0],
    [-0.35 * length, w * 0.45],
    [-0.75 * length, w * 0.25],
    tip,
  ];
  // Back along the trailing edge, feather by feather.
  for (let i = 1; i <= feathers; i++) {
    const t = i / feathers;
    const x = lerp(tip[0], -0.1 * length, t);
    const y = lerp(tip[1], -w * 0.7, libm.sin((t * Math.PI) / 2));
    const dip = (0.06 + 0.1 * spread) * w;
    pts.push([x + 0.05 * length, y - dip]);
    pts.push([x, y]);
  }
  pts.push([0.02 * length, -w * 0.5]);
  return P.smooth(pts, true);
}

/** What each part of the lens of air is, for a refusal that names it. */
const LIFT_NAMES: Readonly<Record<(typeof LIFT_PARTS)[number], string>> = {
  lens: "the lens",
  cutLine: "the line across the wing where it is cut",
  flight: "the arrow of the way the bird flies",
  oncoming: "the arrow of the air meeting the wing",
  wingMotion: "the arrow of the wing's stroke",
  wingSection: "the wing cut across",
  streamlines: "the streamlines",
  parcels: "the parcels of air",
  lowPressure: "the lower pressure",
  highPressure: "the higher pressure",
  downwash: "the downwash",
  lift: "the lift",
};

/** How far a flying bird's wing is folded at the middle of its upstroke, as a share of its spread (judged). */
const FOLD = 0.4;

/**
 * A flipper in the wing's frame: a stiff, narrow blade from the
 * shoulder, broadest a third of the way out, its tip rounded, no
 * feathers to fan.
 */
function flipperPath(length: number): P.Path {
  const w = 0.24 * length;
  return P.smooth(
    [
      [0.04 * length, 0.1 * w],
      [-0.3 * length, 0.62 * w],
      [-0.72 * length, 0.42 * w],
      [-length, 0],
      [-0.86 * length, -0.36 * w],
      [-0.45 * length, -0.5 * w],
      [-0.08 * length, -0.52 * w],
      [0.04 * length, -0.3 * w],
    ],
    true,
  );
}

/**
 * The flight feathers, in the wing's frame: the primaries its outer
 * part, the secondaries the trailing edge from there to the body, so a
 * folded wing shows them along its back half and a spread one along its
 * trailing edge and tip.
 */
function flightPaths(
  length: number,
  spread: number,
  chord = length,
): { primaries: P.Path; secondaries: P.Path } {
  const w = chord * lerp(0.3, 0.5, spread);
  const edge = lerp(-0.42, -0.32, spread) * w;
  const outer = lerp(-0.72, -0.58, spread) * length;
  const wrist = outer + 0.08 * length;
  return {
    primaries: P.polyline(
      [
        [wrist, edge + 0.08 * w],
        [outer, w],
        [-1.2 * length, w],
        [-1.2 * length, -w],
        [wrist, -w],
      ],
      true,
    ),
    // Under the primaries a little, so no seam shows between them.
    secondaries: P.polyline(
      [
        [0.1 * length, edge],
        [wrist, edge + 0.08 * w],
        [wrist - 0.02 * length, edge + 0.08 * w],
        [wrist - 0.02 * length, -w],
        [0.1 * length, -w],
      ],
      true,
    ),
  };
}

/** A loose plume from a point, a soft leaf drooping to its tip. */
function plume(
  key: string,
  at: Vec,
  length: number,
  angle: number,
  fill: string,
): Element {
  const l = length;
  return path(
    P.smooth(
      ribbon(
        [
          [0, 0],
          [0.35 * l, 0.05 * l],
          [0.75 * l, 0.02 * l],
          [l, -0.08 * l],
        ],
        [0.12 * l, 0.34 * l, 0.44 * l, 0.2 * l],
      ),
      true,
    ),
    { key, at, rotate: angle, fill, stroke: null },
  );
}

/** Plumes overlapping from the back of a row to its front, in two tones. */
function plumes(
  key: string,
  count: number,
  fill: string,
  each: (t: number) => { at: Vec; length: number; angle: number },
): Element {
  const tones = tonesOf(fill);
  const soft = mix(tones.base, tones.shade, 0.5);
  return group(
    { key },
    Array.from({ length: count }, (_, i) => {
      const { at, length, angle } = each(i / (count - 1));
      return plume(
        `plume${i}`,
        at,
        length,
        angle,
        i % 2 === 0 ? tones.base : soft,
      );
    }),
  );
}

/** A wing of loose plumes: small, its coverts soft, its long plumes hanging. */
function drawPlumeWing(
  r: Rig,
  key: string,
  color: string,
  far: boolean,
): Element {
  const { b, spread } = r;
  const L = b.wing * (far ? 0.92 : 1);
  const at = far ? add(r.shoulder, scaled(r.n, 0.05)) : r.shoulder;
  const angle = r.tilt + 186 - 0.8 * r.raise + (far ? 8 : 0);
  // Along -x from the shoulder, its leading edge on top; opened, the
  // plumes spread from the wing's end.
  const arm = P.smooth(
    [
      [0.06 * L, 0.02 * L],
      [-0.2 * L, 0.17 * L],
      [-0.52 * L, 0.14 * L],
      [-0.74 * L, 0],
      [-0.62 * L, -0.22 * L],
      [-0.28 * L, -0.3 * L],
      [0.02 * L, -0.2 * L],
    ],
    true,
  );
  const color2 = b.plumage.primaries ?? color;
  const long = plumes(
    "primaries",
    7,
    far ? tonesOf(color2).shade : color2,
    (t) => ({
      // From under the coverts' trailing edge out to the wing's tip.
      at: [lerp(-0.24, -0.62, t) * L, lerp(-0.2, 0, t) * L],
      length: lerp(0.3, 0.42, t) * L,
      angle: lerp(lerp(252, 262, spread), lerp(196, 178, spread), t),
    }),
  );
  return group({ key, at, rotate: angle - 180 }, [
    long,
    path(arm, { key: "shape", ...filledFor(b)(color) }),
  ]);
}

/** A patch on the wing's shoulder, where its species has one. */
function shoulderPatch(
  b: AvianBuild,
  shape: P.Path,
  length: number,
): Element[] {
  const { shoulder } = b.plumage;
  return shoulder === undefined
    ? []
    : [
        group({ key: "shoulderPatch", clip: shape }, [
          ellipse(0.24 * length, 0.1 * length, {
            key: "fill",
            at: [-0.24 * length, 0.05 * length],
            rotate: -10,
            fill: body(shoulder),
            stroke: null,
          }),
        ]),
      ];
}

/** Two broad bars across the wing, where its species has them. */
function wingBars(b: AvianBuild, shape: P.Path, length: number): Element[] {
  const { bars } = b.plumage;
  return bars === undefined
    ? []
    : [
        group(
          { key: "wingBars", clip: shape },
          [0.46, 0.66].map((t, i) =>
            path(
              P.smooth(
                ribbon(
                  [
                    [-t * length, 0.3 * length],
                    [-(t + 0.05) * length, 0],
                    [-(t + 0.13) * length, -0.3 * length],
                  ],
                  [0.075 * length, 0.075 * length],
                ),
                true,
              ),
              { key: `wingBar${i}`, fill: body(bars), stroke: null },
            ),
          ),
        ),
      ];
}

/**
 * What the lens of air below a flying bird shows: its near wing cut
 * across at the middle of its span, where it is in the stroke, and the
 * lines of air let go past it.
 */
function liftOf(r: Rig, color: string): LiftOf {
  const { b } = r;
  const { lift: _l, facing: _f, ...alone } = b;
  const chord = b.wing * lerp(1, 1.25, r.spread);
  const length =
    b.reach === undefined ? chord : lerp(b.wing, b.reach, r.spread);
  const angle = r.tilt + 182 - r.raise - r.roll;
  const w = chord * lerp(0.3, 0.5, r.spread);
  return {
    count: b.lift ?? 0,
    stroke: strokeAt(b.flap),
    upstroke: b.upstroke ?? UPSTROKE,
    lens: lensOf(avianBounds({ ...alone, facing: "right" })),
    // Across the wing at the middle of its span, from the leading edge
    // to the trailing edge, as wingPath draws them there.
    cut: [
      add(r.shoulder, turn([length * 0.45, -w * 0.36], angle)),
      add(r.shoulder, turn([length * 0.45, w * 0.56], angle)),
    ],
    color,
    feathers: body(b.plumage.secondaries ?? b.plumage.primaries ?? color),
  };
}

function drawWing(r: Rig, key: string, color: string, far: boolean): Element {
  const { b } = r;
  if (b.loose === true) {
    return drawPlumeWing(r, key, color, far);
  }
  // Folded, it lies along the body pointing back and a little down;
  // raised, it swings up about the shoulder. A waddle rolls the body,
  // and the wings held out from its sides see-saw with it.
  const rest = r.tilt + 182;
  const angle = rest - r.raise + (far ? 8 : 0) - (far ? -r.roll : r.roll);
  const flipper = b.flippers === true;
  // Its breadth is the folded wing's; opened, it reaches its span.
  const chord = flipper
    ? b.wing * (far ? 0.92 : 1)
    : b.wing * lerp(1, 1.25, r.spread) * (far ? 0.92 : 1);
  const length =
    flipper || b.reach === undefined
      ? chord
      : lerp(b.wing, b.reach, r.spread) * (far ? 0.92 : 1);
  const at = far ? add(r.shoulder, scaled(r.n, 0.05)) : r.shoulder;
  if (b.feathers === true && !flipper) {
    const outer = b.plumage.primaries ?? color;
    return group({ key, at, rotate: angle - 180 }, [
      ...feathered({
        length,
        chord,
        spread: r.spread,
        remiges: b.remiges ?? REMIGES,
        color,
        primaries: outer,
        secondaries: b.plumage.secondaries ?? toned(body(outer), 0.07),
        ...(b.outline === undefined ? {} : { outline: b.outline }),
        ...(b.plumage.bars === undefined ? {} : { bars: body(b.plumage.bars) }),
        far,
        bones: b.bones === true,
      }),
      ...(far
        ? []
        : shoulderPatch(b, wingPath(length, r.spread, chord), length)),
    ]);
  }
  const shape = flipper
    ? flipperPath(length)
    : wingPath(length, r.spread, chord);
  const lines: Element[] = [];
  if (!far && !flipper) {
    // A bar across the coverts, and the primaries' line, as broad as the
    // wing is (its chord, not its reach). A wing that reaches farther
    // than its chord narrows along them, so there they are cut to it.
    const bars: Element[] = [];
    for (const [i, t] of [0.4, 0.62].entries()) {
      const w = chord * lerp(0.3, 0.5, r.spread);
      bars.push(
        curve(
          [
            [-t * length, w * 0.35],
            [-(t + 0.05) * length, 0],
            [-(t + 0.12) * length, -w * 0.4],
          ],
          {
            key: `bar${i}`,
            color: toned(color, -0.14, 0.012),
            // A pen's line, the same weight on a bird of any size.
            width: 0,
            pen: EDGE,
          },
        ),
      );
    }
    lines.push(...(length > chord ? [group({ clip: shape }, bars)] : bars));
  }
  const { primaries, secondaries = primaries } = b.plumage;
  if (!flipper && (primaries !== undefined || secondaries !== undefined)) {
    const long = flightPaths(length, r.spread, chord);
    const row = (key: "primaries" | "secondaries", fill: string): Element =>
      group({ key, clip: shape }, [
        path(long[key], {
          key: "feathers",
          fill: far ? tonesOf(fill).shade : body(fill),
          stroke: null,
        }),
      ]);
    lines.unshift(
      ...(secondaries === undefined ? [] : [row("secondaries", secondaries)]),
      ...(primaries === undefined ? [] : [row("primaries", primaries)]),
    );
  }
  if (!far && !flipper) {
    lines.push(
      ...shoulderPatch(b, shape, length),
      ...wingBars(b, shape, length),
    );
  }
  return group({ key, at, rotate: angle - 180 }, [
    path(shape, {
      key: "shape",
      ...filledFor(r.b)(color),
    }),
    ...lines,
  ]);
}

/** The beak, in the head's frame facing +x, opened by `open`. */
/** Points along a cubic Bézier, its end included and its start not. */
function cubicPoints(a: Vec, c1: Vec, c2: Vec, z: Vec, n = 8): Vec[] {
  const out: Vec[] = [];
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push([
      u * u * u * a[0] +
        3 * u * u * t * c1[0] +
        3 * u * t * t * c2[0] +
        t * t * t * z[0],
      u * u * u * a[1] +
        3 * u * u * t * c1[1] +
        3 * u * t * t * c2[1] +
        t * t * t * z[1],
    ]);
  }
  return out;
}

/** A hooked beak's depth at its base, for its length. */
function hookDepth(len: number): number {
  return 0.45 * len + 0.04;
}

/**
 * A raptor's upper mandible in profile, its base at the origin and its
 * length along +x: deep at the base, the culmen curving down from it to
 * a tip that hooks below the lower mandible, the tip kept sharp, and its
 * back rounded where it meets the face.
 */
function hookProfile(len: number): Vec[] {
  const d = hookDepth(len);
  const base: Vec = [-0.06 * len, 0.5 * d];
  const bend: Vec = [len, 0];
  const tip: Vec = [0.84 * len, -0.82 * d];
  const notch: Vec = [0.7 * len, -0.3 * d];
  return [
    base,
    ...cubicPoints(base, [0.45 * len, 0.74 * d], [0.95 * len, 0.6 * d], bend),
    ...cubicPoints(bend, [1.06 * len, -0.36 * d], [0.98 * len, -0.66 * d], tip),
    ...cubicPoints(
      tip,
      [0.8 * len, -0.62 * d],
      [0.74 * len, -0.42 * d],
      notch,
      4,
    ),
    [0.3 * len, -0.24 * d],
    [-0.04 * len, -0.2 * d],
    // The cere, rounded where the bill meets the face.
    [-0.12 * len, 0.02 * d],
    [-0.13 * len, 0.28 * d],
    [-0.1 * len, 0.44 * d],
  ];
}

/**
 * A hooked beak from the front: narrow, pointing down its length, its
 * sides curving in to the tip.
 */
function hookFront(len: number): Vec[] {
  const w = 0.5 * hookDepth(len);
  return [
    [-0.1 * len, w],
    ...cubicPoints(
      [-0.1 * len, w],
      [0.35 * len, w * 1.05],
      [0.8 * len, w * 0.5],
      [len, 0],
    ),
    ...cubicPoints(
      [len, 0],
      [0.8 * len, -w * 0.5],
      [0.35 * len, -w * 1.05],
      [-0.1 * len, -w],
    ),
  ];
}

/**
 * A flamingo's bill in profile, its base at the origin facing +x: deep
 * and straight for its first half, then bent sharply down to a blunt
 * tip; the lower mandible the deeper, as a filter feeder's is. The
 * upper mandible and the lower, as outlines.
 */
function bentProfile(len: number): { upper: Vec[]; lower: Vec[]; tip: Vec } {
  const d = 0.34 * len;
  const tip: Vec = [0.74 * len, -0.95 * d];
  return {
    tip,
    upper: [
      [-0.04 * len, 0.55 * d],
      [0.3 * len, 0.5 * d],
      [0.5 * len, 0.38 * d],
      [0.64 * len, 0.05 * d],
      [0.73 * len, -0.5 * d],
      tip,
      [0.66 * len, -0.62 * d],
      [0.56 * len, -0.22 * d],
      [0.44 * len, 0.02 * d],
      [0, 0.02 * d],
    ],
    lower: [
      [0, 0.02 * d],
      [0.44 * len, 0.02 * d],
      [0.56 * len, -0.22 * d],
      [0.66 * len, -0.62 * d],
      tip,
      [0.6 * len, -1.0 * d],
      [0.48 * len, -0.62 * d],
      [0.3 * len, -0.5 * d],
      [-0.02 * len, -0.55 * d],
    ],
  };
}

/** A beak's tip, past `from` of its length, for a tip colored apart. */
function tipRegion(len: number, from: number): P.Path {
  const far = 2 * len;
  return P.polyline(
    [
      [from * len, far],
      [far, far],
      [far, -far],
      [from * len, -far],
    ],
    true,
  );
}

function drawBeak(r: Rig, plumage: Plumage, open: number): Element {
  const { b } = r;
  const len = b.bill;
  const base =
    b.beak === "cone"
      ? 0.95 * len
      : b.beak === "pouched"
        ? 0.1 * len + 0.05
        : 0.16 * len + 0.06;
  const hinge: Vec = [0, 0];
  const gape = 28 * clamp(open);
  const tones = tonesOf(plumage.beak);
  const color = tones.base;
  const hook = b.beak === "hook";
  const front = b.face === "front";
  const d = hookDepth(len);
  const bent = b.beak === "bent" ? bentProfile(len) : null;
  const upperPts: Vec[] | null =
    bent !== null
      ? bent.upper
      : hook
        ? front
          ? hookFront(len)
          : hookProfile(len)
        : b.beak === "flat" || b.beak === "pouched"
          ? null
          : b.beak === "cone"
            ? [
                [0, base * 0.5],
                [0.6 * len, base * 0.34],
                [len, base * 0.02],
                [0, -base * 0.12],
              ]
            : [
                [0, base * 0.5],
                [len, base * 0.02],
                [0, -base * 0.12],
              ];
  const upper =
    upperPts === null
      ? path(
          P.smooth(
            [
              [0, base * 0.6],
              [len * 0.6, base * 0.42],
              [len, base * 0.2],
              [len * 0.98, -base * 0.1],
              [len * 0.5, -base * 0.12],
              [0, -base * 0.15],
            ],
            true,
          ),
          { key: "upper", ...filledFor(r.b)(color) },
        )
      : polygon(upperPts, {
          key: "upper",
          ...filledFor(r.b)(color),
          join: "round",
        });
  // A hook's lower mandible ends under the hook, deep at its base.
  const lowerPts: Vec[] =
    bent !== null
      ? bent.lower
      : hook && front
        ? [
            [-0.05 * len, 0.25 * d],
            [0.55 * len, 0],
            [-0.05 * len, -0.25 * d],
          ]
        : hook
          ? [
              [-0.06 * len, -0.18 * d],
              [0.7 * len, -0.3 * d],
              [0.6 * len, -0.44 * d],
              [0.2 * len, -0.54 * d],
              [-0.04 * len, -0.5 * d],
              [-0.1 * len, -0.36 * d],
            ]
          : b.beak === "cone"
            ? [
                [0, -base * 0.12],
                [len, base * 0.02],
                [0.72 * len, -base * 0.24],
                [0, -base * 0.5],
              ]
            : b.beak === "pouched"
              ? pouchUnder(len, base, clamp(open))
              : [
                  [0, -base * 0.1],
                  [len * 0.9, -base * 0.06],
                  [0, -base * (b.beak === "flat" ? 0.4 : 0.6)],
                ];
  const lowerColor =
    plumage.mandible === undefined ? tones.shade : body(plumage.mandible);
  const lower = polygon(lowerPts, {
    key: b.beak === "pouched" ? "pouch" : "lower",
    ...filledFor(r.b)(lowerColor),
    rotate: -gape,
    pivot: hinge,
  });
  const out: Element[] = [];
  if (open > 0.02) {
    out.push(
      polygon(
        [
          [0, -base * 0.1],
          turn([len * 0.75, -base * 0.06], -gape * 0.5),
          turn([len * 0.6, -base * 0.06], -gape),
        ],
        // At its nest, "gape" is its nestlings'.
        {
          key: b.nest === undefined ? "gape" : "parentGape",
          fill: "#5a2226",
          stroke: null,
        },
      ),
    );
  }
  out.push(lower, upper);
  if (plumage.billTip !== undefined && upperPts !== null) {
    // The tip in its own color over both mandibles, the lower turned
    // with the gape.
    const tip = tipRegion(len, bent !== null ? 0.55 : 0.62);
    const ink = body(plumage.billTip);
    out.push(
      group(
        {
          key: "lowerTip",
          clip: P.polyline(lowerPts, true),
          rotate: -gape,
          pivot: hinge,
        },
        [path(tip, { key: "fill", fill: ink, stroke: null })],
      ),
      group({ key: "upperTip", clip: P.polyline(upperPts, true) }, [
        path(tip, { key: "fill", fill: ink, stroke: null }),
      ]),
    );
  }
  return group({ key: "beak" }, out);
}

/** An eye: dark, with a glint, shut to a line as `eyes` falls. */
function eye(
  key: string,
  at: Vec,
  radius: number,
  open: number,
  plumage: Plumage,
): Element {
  const k = Math.max(0.08, clamp(open));
  // A dark bird's eye is ringed paler, or only its glint shows.
  const ring =
    isDark(plumage.back) && isDark(plumage.face)
      ? { stroke: mix(plumage.face, RIM, 0.5), width: EDGE * 0.8 }
      : { stroke: null };
  return group({ key, at }, [
    ...ringed(plumage, radius, k),
    ellipse(radius, radius * k, { key: "ball", fill: DARK, ...ring }),
    ...(k > 0.4
      ? [
          circle(radius * 0.32, {
            key: "glint",
            at: [radius * 0.3, radius * 0.35 * k],
            fill: SCLERA,
            stroke: null,
          }),
        ]
      : []),
  ]);
}

/** A ring round the eye, given one, closing with the lid. */
function ringed(plumage: Plumage, radius: number, k: number): Element[] {
  return plumage.eyeRing === undefined
    ? []
    : [
        ellipse(radius * 2.1, radius * Math.max(k, 0.35) * 2.1, {
          key: "eyeRing",
          fill: body(plumage.eyeRing),
          stroke: null,
        }),
      ];
}

/** A great round eye: the iris, the pupil, the lid coming down. */
function roundEye(
  key: string,
  at: Vec,
  radius: number,
  open: number,
  iris: string,
  plumage?: Plumage,
): Element {
  const k = Math.max(0.06, clamp(open));
  return group({ key, at }, [
    ...(plumage === undefined ? [] : ringed(plumage, radius, k)),
    ellipse(radius, radius * k, {
      key: "iris",
      fill: apart(iris, DARK),
      stroke: "#3a2a18",
      width: EDGE * 1.2,
    }),
    ellipse(radius * 0.55, radius * 0.55 * k, {
      key: "pupil",
      fill: DARK,
      stroke: null,
    }),
    ...(k > 0.4
      ? [
          circle(radius * 0.17, {
            key: "glint",
            at: [radius * 0.22, radius * 0.24 * k],
            fill: SCLERA,
            stroke: null,
          }),
        ]
      : []),
  ]);
}

/**
 * The marks on a head in profile that only some birds have, each drawn
 * when its color is given: an ear patch behind the eye running down to
 * the neck, a pale band from the beak over the eye and round to the
 * throat, and a dark stripe from the beak over the eye to the nape.
 */
function faceMarks(plumage: Plumage, R: number): Element[] {
  const out: Element[] = [];
  const band = (key: string, pts: Vec[], widths: number[], color: string) =>
    path(P.smooth(ribbon(pts, widths), true), {
      key,
      fill: body(color),
      stroke: null,
    });
  if (plumage.ear !== undefined) {
    out.push(
      band(
        "earPatch",
        [
          [0.02 * R, 0.12 * R],
          [-0.22 * R, -0.08 * R],
          [-0.36 * R, -0.5 * R],
          [-0.3 * R, -1.1 * R],
        ],
        [0.2 * R, 0.42 * R, 0.4 * R, 0.5 * R],
        plumage.ear,
      ),
    );
  }
  if (plumage.stripe !== undefined) {
    out.push(
      band(
        "stripe",
        [
          [0.82 * R, 0.34 * R],
          [0.4 * R, 0.56 * R],
          [-0.06 * R, 0.42 * R],
          [-0.3 * R, -0.04 * R],
          [-0.16 * R, -0.56 * R],
          [0.24 * R, -0.95 * R],
        ],
        [0.1 * R, 0.17 * R, 0.2 * R, 0.22 * R, 0.24 * R, 0.3 * R],
        plumage.stripe,
      ),
    );
  }
  if (plumage.crown !== undefined) {
    out.push(
      band(
        "crown",
        [
          [0.95 * R, 0.24 * R],
          [0.4 * R, 0.42 * R],
          [-0.3 * R, 0.5 * R],
          [-1.05 * R, 0.34 * R],
        ],
        [0.1 * R, 0.22 * R, 0.3 * R, 0.3 * R],
        plumage.crown,
      ),
    );
  }
  return out;
}

function drawHead(r: Rig, plumage: Plumage, back: Tones): Element {
  const { b } = r;
  const R = b.head;
  const out: Element[] = [];
  if (b.face === "front") {
    // Ear tufts behind the crown, then the head, then the disc.
    if (b.tufts) {
      out.push(
        polygon(
          [
            [-0.42 * R, 0.62 * R],
            [-0.62 * R, 1.22 * R],
            [-0.08 * R, 0.86 * R],
          ],
          { key: "tuftL", ...filledFor(r.b)(back.shade) },
        ),
        polygon(
          [
            [0.42 * R, 0.62 * R],
            [0.62 * R, 1.22 * R],
            [0.08 * R, 0.86 * R],
          ],
          { key: "tuftR", ...filledFor(r.b)(back.shade) },
        ),
      );
    }
    out.push(
      path(
        P.smooth(
          [
            [-R, -0.1 * R],
            [-0.85 * R, 0.62 * R],
            [0, 0.9 * R],
            [0.85 * R, 0.62 * R],
            [R, -0.1 * R],
            [0.6 * R, -0.75 * R],
            [-0.6 * R, -0.75 * R],
          ],
          true,
        ),
        { key: "skull", ...filledFor(r.b)(plumage.back) },
      ),
    );
    // The facial disc: two rounded halves meeting over the beak.
    const disc = (sx: 1 | -1): Vec[] => [
      [0, 0.52 * R],
      [sx * 0.48 * R, 0.62 * R],
      [sx * 0.86 * R, 0.1 * R],
      [sx * 0.6 * R, -0.58 * R],
      [0, -0.72 * R],
    ];
    out.push(
      path(P.smooth([...disc(1), ...disc(-1).reverse().slice(1, -1)], true), {
        key: "disc",
        fill: plumage.face,
        stroke: mix(plumage.back, DARK, 0.25),
        width: EDGE * 1.6,
      }),
    );
    out.push(
      ...(["eyeL", "eye"] as const).map((key, i) => {
        const at: Vec = [(i === 0 ? -0.36 : 0.36) * R, 0.08 * R];
        return b.iris !== null
          ? roundEye(key, at, 0.25 * R, b.eyes, b.iris)
          : eye(key, at, 0.17 * R, b.eyes, plumage);
      }),
    );
    // The beak points down between the eyes.
    out.push(
      group({ key: "bill", at: [0, -0.12 * R], rotate: -90 }, [
        drawBeak(r, plumage, b.mouth),
      ]),
    );
    return group({ key: "head", at: r.head, rotate: b.headTip * 0.5 }, out);
  }
  // In profile: the crown and face, an eye forward of center, the beak
  // at the front, turned together by `head`.
  if (b.tufts) {
    // A crest swept back from the crown.
    out.push(
      polygon(
        [
          [-0.1 * R, 0.85 * R],
          [-0.95 * R, 1.25 * R],
          [-0.55 * R, 0.62 * R],
        ],
        {
          key: "crest",
          ...filledFor(r.b)(
            plumage.crown === undefined ? plumage.face : body(plumage.crown),
          ),
          join: "round",
        },
      ),
    );
  }
  if (b.comb !== undefined) {
    // A comb of rounded points along the crown, its base behind the
    // skull.
    const points: Vec[] = [[-0.6 * R, 0.6 * R]];
    for (let i = 0; i < 4; i++) {
      const x = -0.52 * R + i * 0.32 * R;
      points.push([x, (1.36 - 0.08 * Math.abs(i - 1.5)) * R]);
      points.push([x + 0.12 * R, (1.48 - 0.08 * Math.abs(i - 1.5)) * R]);
      points.push([x + 0.24 * R, 1.12 * R]);
    }
    points.push([0.55 * R, 0.62 * R]);
    out.push(
      path(P.smooth(points, true), {
        key: "comb",
        ...filledFor(r.b)(b.comb),
      }),
    );
  }
  // A low, long skull keeps its height over the face it draws out.
  const s = b.skull ?? 1;
  out.push(
    s === 1
      ? circle(R, { key: "skull", ...filledFor(r.b)(plumage.face) })
      : ellipse(R * s, R * 0.88, {
          key: "skull",
          ...filledFor(r.b)(plumage.face),
        }),
  );
  if (
    plumage.cheek !== undefined ||
    plumage.throat !== undefined ||
    plumage.collar !== undefined ||
    plumage.ear !== undefined ||
    plumage.stripe !== undefined ||
    plumage.nape !== undefined ||
    plumage.crown !== undefined
  ) {
    const inner = P.circle(0, 0, R - (b.outline === undefined ? 0 : EDGE));
    const marks: Element[] = [];
    if (plumage.cheek !== undefined) {
      // The cheek and throat below the eye, then the stripe down from
      // the eye in the hood's color, between cheek and throat.
      marks.push(
        path(
          P.smooth(
            [
              [-0.78 * R, 0.02 * R],
              [-0.2 * R, -0.08 * R],
              [0.5 * R, 0.02 * R],
              [1.1 * R, -0.1 * R],
              [1.1 * R, -1.1 * R],
              [-1.1 * R, -1.1 * R],
            ],
            true,
          ),
          { key: "cheek", fill: plumage.cheek, stroke: null },
        ),
        path(
          P.smooth(
            ribbon(
              [
                [0.3 * R, 0.1 * R],
                [0.26 * R, -0.35 * R],
                [0.14 * R, -0.85 * R],
              ],
              [0.3 * R, 0.26 * R, 0.18 * R],
            ),
            true,
          ),
          { key: "malar", fill: plumage.face, stroke: null },
        ),
      );
    }
    if (plumage.throat !== undefined) {
      // From under the beak back below the eye.
      marks.push(
        path(
          P.smooth(
            [
              [1.1 * R, -0.04 * R],
              [0.5 * R, -0.12 * R],
              [0.02 * R, -0.36 * R],
              [-0.3 * R, -1.1 * R],
              [1.1 * R, -1.1 * R],
            ],
            true,
          ),
          { key: "throat", fill: plumage.throat, stroke: null },
        ),
      );
    }
    if (plumage.collar !== undefined) {
      // Under the head, tipped with it, so it stays where the neck is.
      marks.push(
        path(
          P.polyline(
            [
              [-0.95 * R, -0.62 * R],
              [0.95 * R, -0.62 * R],
              [0.95 * R, -0.8 * R],
              [-0.95 * R, -0.8 * R],
            ],
            true,
          ),
          { key: "collar", fill: plumage.collar, stroke: null },
        ),
      );
    }
    marks.push(...faceMarks(plumage, R));
    if (plumage.nape !== undefined) {
      marks.push(
        ellipse(0.34 * R, 0.42 * R, {
          key: "nape",
          at: [-0.86 * R, 0.3 * R],
          fill: body(plumage.nape),
          stroke: null,
        }),
      );
    }
    out.push(group({ key: "face", clip: inner }, marks));
  }
  const hung = b.wattles ?? b.comb;
  if (hung !== undefined) {
    // Wattles hanging under the beak.
    out.push(
      path(
        P.smooth(
          [
            [0.5 * R, -0.45 * R],
            [0.82 * R, -0.42 * R],
            [0.8 * R, -0.95 * R],
            [0.62 * R, -1.08 * R],
            [0.48 * R, -0.8 * R],
          ],
          true,
        ),
        { key: "wattles", ...filledFor(r.b)(hung) },
      ),
    );
  }
  out.push(
    b.iris !== null
      ? roundEye(
          "eye",
          [0.36 * R, 0.18 * R],
          0.22 * R * (b.eye ?? 1),
          b.eyes,
          b.iris,
          plumage.eyeRing === undefined ? undefined : plumage,
        )
      : eye(
          "eye",
          [0.36 * R, 0.18 * R],
          0.17 * R * (b.eye ?? 1),
          b.eyes,
          plumage,
        ),
  );
  if (b.lashes === true) {
    // Long lashes over the eye, lowered with its lid.
    const e = 0.2 * R * (b.eye ?? 1);
    const up = lerp(-0.2, 1, clamp(b.eyes));
    out.push(
      group(
        { key: "lashes", at: [0.36 * R, 0.18 * R] },
        [-0.5, 0.15, 0.8].map((x, i) =>
          curve(
            [
              [x * e, up * e * (1.02 - 0.3 * Math.abs(x))],
              [(x + 0.35) * e, up * e * (1.14 - 0.3 * Math.abs(x))],
              [(x + 0.7) * e, up * e * (1.2 - 0.4 * Math.abs(x))],
            ],
            { key: `lash${i}`, color: DARK, width: 0.065 * R },
          ),
        ),
      ),
    );
  }
  if (b.brow) {
    // A raptor's brow: a ridge over the eye, lower toward the beak,
    // covering the eye's top, so it looks out from under it.
    const under: Vec[] = [
      [0.04 * R, 0.36 * R],
      [0.36 * R, 0.3 * R],
      [0.64 * R, 0.26 * R],
    ];
    out.push(
      path(
        P.smooth(
          [
            [0, 0.44 * R],
            [0.4 * R, 0.52 * R],
            [0.7 * R, 0.36 * R],
            ...[...under].reverse(),
          ],
          true,
        ),
        { key: "brow", ...filledFor(r.b)(toned(plumage.face, -0.07)) },
      ),
      path(P.smooth(under, false), {
        key: "browLine",
        color: toned(plumage.face, -0.3, 0.012),
        width: EDGE * 1.6,
      }),
    );
  }
  if (plumage.knob !== undefined) {
    out.push(
      ellipse(0.24 * R, 0.2 * R, {
        key: "knob",
        at: [0.98 * R * (b.skull ?? 1), 0.2 * R],
        ...filledFor(r.b)(body(plumage.knob)),
      }),
      path(
        P.smooth(
          [
            [0.5 * R, 0.14 * R],
            [0.98 * R, 0.18 * R],
            [1.0 * R, -0.3 * R],
            [0.8 * R, -0.12 * R],
          ],
          true,
        ),
        { key: "lores", fill: body(plumage.knob), stroke: null },
      ),
    );
  }
  out.push(
    group({ key: "bill", at: [0.88 * R * (b.skull ?? 1), -0.08 * R] }, [
      drawBeak(r, plumage, b.mouth),
    ]),
  );
  return group({ key: "head", at: r.head, rotate: r.look }, out);
}

/** One leg, laid out: where it leaves the body, its ankle, its foot. */
interface LegLay {
  readonly key: "leg" | "legFar";
  readonly hip: Vec;
  /** The knee, in the feathers, where the tibiotarsus begins. */
  readonly knee: Vec;
  /** A long leg's ankle, where it bends back; none on a short leg. */
  readonly ankle: Vec | null;
  readonly foot: Vec;
  /** Its toes' angles, in degrees from +x. */
  readonly toes: readonly number[];
}

/** Where a stepping foot is, against where it stands: up, forward, down. */
function stepOffset(p: number, forward: number, up: number): Vec {
  const s = libm.sin(Math.PI * p);
  return [forward * s * (2 * p - 0.6), up * libm.pow(s, 0.8)];
}

/**
 * The legs laid out, far then near. A short leg is the shank under the
 * feathers, hip to foot; a long one, a wader's, the bare shin to the
 * ankle and the shank on to the foot, the ankle folding one way only,
 * back, as a bird's does. A step lifts one foot and sets it down where
 * it stood; at rest on one leg the near one is drawn up under the body.
 */
function legsOf(r: Rig): LegLay[] {
  const { b } = r;
  const tuck = r.pose.tuck;
  const front = b.face === "front";
  const oneLeg = r.pose.oneLeg ?? 0;
  const webbed = b.feet === "webbed";
  // Feet facing out of the picture stand apart; in profile one is
  // behind the other.
  const apart = front ? 0.16 : 0.07;
  const out: LegLay[] = [];
  for (const [i, dx] of [-apart, apart].entries()) {
    const hip = add(r.hips, [dx, 0]);
    const key = i === 0 ? "legFar" : "leg";
    const stepping = r.step?.near === (i === 1) ? r.step.p : null;
    // A bobbing walk carries the planted foot back too.
    const walked = r.walk === null ? null : (r.walk.k % 2 === 0) === (i === 1);
    const tucked = i === 1 ? oneLeg : 0;
    if (isLong(b) && !front) {
      const ground = GROUND + 0.02;
      const h = hip[1] - ground;
      // The shank about 0.4 of the leg that shows, as a heron's tarsus
      // is (notebooks/assets.md), the ankle bent a little at rest, so
      // the leg stands nearly straight and its joint still shows.
      // A runner's is as long as its shin and more, for a long stride.
      const runner = b.legs === "running";
      const stood = runner ? b.rise - 0.94 * b.across : h;
      const shin = runner ? 0.5 * stood : 0.6 * h;
      const shank = runner ? 0.55 * stood : 0.41 * h;
      let target: Vec = [hip[0] + 0.02, ground];
      if (walked !== null) {
        target = add(target, walkOffset(b.bob!, r.walk!, walked, 0.38 * h));
      } else if (stepping !== null) {
        target = add(target, stepOffset(stepping, 0.32 * h, 0.38 * h));
      }
      if (r.pose.run !== undefined) {
        const gone = runOffset(runPhase(b, i === 1), stood);
        target = lerp2(
          target,
          [hip[0] + gone[0], ground + gone[1]],
          r.pose.run,
        );
      }
      // In flight, trailing straight behind.
      target = lerp2(
        target,
        add(hip, turn([-(shin + shank), 0], r.tilt - 8)),
        tuck,
      );
      let { joint, end } = twoBone(hip, target, shin, shank, -1);
      // The knee, in the feathers up the shin's own line: the
      // tibiotarsus runs on from it to the ankle.
      const hidden = BONES.knee * b.across;
      let knee = add(
        hip,
        scaled(unit([hip[0] - joint[0], hip[1] - joint[1]]), hidden),
      );
      let top = hip;
      if (tucked > 0) {
        // Tucked up at rest, it folds as it bends, at the ankle, back:
        // the knee drawn up a little, the tibiotarsus swung back and
        // down about it, the ankle behind, the shank folded forward and
        // up under the belly. Each bone keeps its length as it turns.
        knee = add(knee, scaled(r.n, TUCK.lift * b.across * tucked));
        const shinAt = lerp(angleOf(hip, joint), TUCK.shin, tucked);
        const shankAt = lerp(angleOf(joint, end), TUCK.shank, tucked);
        top = add(knee, turn([hidden, 0], shinAt));
        joint = add(top, turn([shin, 0], shinAt));
        end = add(joint, turn([shank, 0], shankAt));
      }
      const down = r.pose.belly ?? 0;
      if (down > 0) {
        // Folded under it, the shank flat on the ground, the foot ahead.
        const heel: Vec = [hip[0] - 0.42 * b.along, ground + 0.03];
        joint = lerp2(joint, heel, down);
        end = lerp2(end, add(heel, [shank, 0]), down);
        knee = lerp2(knee, add(hip, [0.3 * b.along, 0]), down);
      }
      const lifted = end[1] - ground;
      const toes =
        tuck > 0.5
          ? [190, 200, 170]
          : tucked > 0.5
            ? [150, 170, 120]
            : lifted > 0.04
              ? [-70, -95, 115]
              : webbed
                ? [-22, 12, 160]
                : [-14, 8, 160];
      out.push({ key, hip: top, knee, ankle: joint, foot: end, toes });
      continue;
    }
    // Standing, the foot is under the hip on the ground; tucked, it
    // trails back under the tail. Toes that fan down over the perch
    // from the front end on the ground.
    let foot: Vec = [
      lerp(hip[0] + (front ? 0 : 0.02), hip[0] - 0.3, tuck),
      lerp(GROUND + (front ? 0.13 : 0.02), hip[1] - 0.06, tuck),
    ];
    if (walked !== null) {
      foot = add(foot, walkOffset(b.bob!, r.walk!, walked, 0.07));
    } else if (stepping !== null) {
      foot = add(foot, stepOffset(stepping, 0.12, 0.07));
    }
    if (tucked > 0) {
      foot = lerp2(foot, add(hip, [0.02, -0.02]), tucked);
    }
    // Toes: forward and one back in profile, fanned down over the perch
    // facing out; tucked, they trail back.
    const toes = front
      ? [-62, -90, -118]
      : tuck > 0.5
        ? [190, 200, 170]
        : webbed
          ? [-22, 12, 160]
          : [-14, 8, 160];
    // A short leg shows its shank alone, the ankle where it leaves the
    // feathers and the knee hidden forward and up from it.
    const knee = add(
      hip,
      turn([BONES.knee * b.across, 0], front ? 90 : r.tilt + BONES.short),
    );
    out.push({ key, hip, knee, ankle: null, foot, toes });
  }
  return out;
}

/**
 * A long leg tucked up at rest (notebooks/assets.md, "the flamingo's
 * leg"): how far the knee is drawn up, as a share of the body's
 * half-depth, and the angles, in degrees from +x, the shin and the
 * shank turn to, the ankle back and down, the shank forward and up.
 */
const TUCK = { lift: 0.2, shin: -128, shank: 34 } as const;

/** The direction from `a` to `c`, in degrees from +x. */
function angleOf(a: Vec, c: Vec): number {
  return (libm.atan2(c[1] - a[1], c[0] - a[0]) * 180) / Math.PI;
}

/** The point `t` of the way from `a` to `c`; `a` itself at 0. */
function lerp2(a: Vec, c: Vec, t: number): Vec {
  return t === 0 ? a : [lerp(a[0], c[0], t), lerp(a[1], c[1], t)];
}

/**
 * A runner's leg: the thigh bare and full, drawn down to a hard ankle,
 * the long shank scaled, and the foot on its toes.
 */
function runningLeg(
  b: AvianBuild,
  leg: LegLay,
  plumage: Plumage,
  far: boolean,
): Element {
  const filled = filledFor(b);
  const scale = tonesOf(plumage.legs);
  const skin = tonesOf(plumage.thigh ?? plumage.legs);
  const ink = far ? scale.shade : scale.base;
  const bare = far ? skin.shade : skin.base;
  const ankle = leg.ankle ?? leg.foot;
  const w = 0.42 * b.across;
  const k = b.across / BASE.across;
  const twoToed = b.feet === "twotoed";
  // Swung, the toes fold down behind the foot; leaving the ground they
  // roll up onto their tips, which stay on it until they lift.
  const swung = smoothstep((leg.foot[1] - GROUND - 0.02) / 0.12);
  const turned =
    leg.toes[0]! < -40
      ? ((angleOf(ankle, leg.foot) + 90) * 0.9 - 18) * swung
      : 0;
  const tips = (twoToed ? 0.28 : 0.22) * k;
  const drop = tips * libm.sin((Math.min(0, turned) * Math.PI) / 180);
  const foot: Vec = [leg.foot[0], Math.max(leg.foot[1], GROUND + 0.02 - drop)];
  // The toes' frame: the shank's foot at the origin, the ground under it.
  const toe = (
    key: string,
    len: number,
    thick: number,
    dx: number,
    color: string,
  ): Element =>
    path(
      P.smooth(
        [
          [dx - 0.05 * k, 0.045 * k],
          [dx + 0.3 * len, 0.06 * k * thick],
          [dx + 0.8 * len, 0.035 * k * thick],
          [dx + len, 0],
          [dx + 0.9 * len, -0.02],
          [dx + 0.3 * len, -0.02],
          [dx - 0.06 * k, -0.018],
        ],
        true,
      ),
      { key, ...filled(color) },
    );
  const nail = (len: number, thick: number, dx: number): Element =>
    polygon(
      [
        [dx + 0.8 * len, 0.034 * k * thick],
        [dx + 1.16 * len, -0.018],
        [dx + 0.82 * len, -0.02],
      ],
      { key: "toenail", ...filled(DARK), join: "round" },
    );
  const toes = twoToed
    ? [
        toe("toeSmall", 0.15 * k, 0.75, 0, toned(ink, -0.07)),
        toe("toeGreat", 0.24 * k, 1.15, 0, ink),
        nail(0.24 * k, 1.15, 0),
      ]
    : [
        toe("toeRear", -0.1 * k, 0.6, 0, toned(ink, -0.07)),
        toe("toeOuter", 0.16 * k, 0.8, 0, toned(ink, -0.07)),
        toe("toeMiddle", 0.22 * k, 1, 0, ink),
      ];
  const folded = ankle[1] < GROUND + 0.12;
  return group({ key: leg.key }, [
    group({ key: twoToed ? "toes" : "foot", at: foot, rotate: turned }, toes),
    path(capsule(ankle, add(foot, [0, 0.03 * k]), 0.062 * k, 0.04 * k), {
      key: "shank",
      ...filled(ink),
    }),
    // Folded under the body, the thigh is lost in its feathers.
    ...(folded
      ? []
      : [
          path(
            P.smooth(
              ribbon(
                [
                  leg.knee,
                  lerp2(leg.knee, ankle, 0.35),
                  lerp2(leg.knee, ankle, 0.72),
                  ankle,
                ],
                [2 * w, 1.85 * w, 0.8 * w, 0.13 * k],
              ),
              true,
            ),
            { key: "thigh", ...filled(bare) },
          ),
        ]),
    circle(0.07 * k, { key: "ankle", at: ankle, ...filled(ink) }),
  ]);
}

function drawLegs(r: Rig, plumage: Plumage): Element[] {
  const { b } = r;
  // A dark bird's dark legs are lightened a little, or they vanish on
  // the dark ground.
  const color =
    isDark(plumage.back) && isDark(plumage.legs)
      ? mix(plumage.legs, RIM, 0.3)
      : plumage.legs;
  const front = b.face === "front";
  const out: Element[] = [];
  if (b.legs === "running" && !front) {
    return legsOf(r).map((leg, i) => runningLeg(b, leg, plumage, i === 0));
  }
  for (const [i, leg] of legsOf(r).entries()) {
    const { foot } = leg;
    const ink = i === 0 && !front ? mix(color, DARK, 0.2) : color;
    const toes: Element[] = [];
    const tips: Vec[] = [];
    for (const [k, a] of leg.toes.entries()) {
      const len = front ? 0.11 : k === 2 ? 0.1 : 0.15;
      const tip = add(foot, turn([len, 0], a));
      tips.push(tip);
      toes.push(
        line(foot, tip, {
          key: `toe${k}`,
          color,
          width: front ? 0.05 : 0.035,
        }),
      );
      if (b.talons) {
        // A raptor's talon: a dark hook curling on from the toe.
        toes.push(
          curve(
            [
              tip,
              add(tip, turn([0.035, 0], a)),
              add(tip, turn([0.045, -0.035], a)),
            ],
            { key: `claw${k}`, color: DARK, width: 0.024 },
          ),
        );
      }
    }
    if (b.feet === "webbed" && !front) {
      // The web between the front toes, a step darker than the toes.
      toes.unshift(
        polygon([foot, tips[0]!, lerp2(tips[0]!, tips[1]!, 0.5), tips[1]!], {
          key: "web",
          fill: toned(color, -0.1),
          stroke: null,
        }),
      );
    }
    const bones: Element[] =
      leg.ankle === null
        ? [
            line(leg.hip, foot, {
              key: "shank",
              color: ink,
              width: front ? 0.1 : 0.045,
            }),
          ]
        : [
            line(leg.hip, leg.ankle, { key: "shin", color: ink, width: 0.05 }),
            line(leg.ankle, foot, { key: "shank", color: ink, width: 0.04 }),
            circle(0.032, {
              key: "ankle",
              at: leg.ankle,
              fill: ink,
              stroke: null,
            }),
          ];
    out.push(group({ key: leg.key }, [...bones, ...toes]));
  }
  return out;
}

/**
 * The near leg's bones above what shows, where the feathers hide them
 * (notebooks/assets.md, "the flamingo's leg"): from the hip joint the
 * femur runs forward and down to the knee, inside the body, and from
 * the knee the tibiotarsus runs down to where the leg leaves the
 * feathers. On a long leg it runs on, bare, to the ankle, the joint
 * that bends back partway down, so the knee lies up the shin's own
 * line; on a short leg the ankle is where the leg leaves the feathers,
 * and the bone rises forward from it to the knee. Judged from bird
 * skeletons: the knee BONES.knee of the body's half-depth up from where
 * the leg shows (a short leg's at BONES.short degrees over the body's
 * axis), and the femur BONES.femur of it too, rising back from the knee
 * BONES.femurUp degrees off the axis, so it stays inside the body.
 */
const BONES = { knee: 0.62, short: 20, femur: 0.5, femurUp: 55 } as const;

const BONE = "#efe6d2";

/** The near leg's hip joint, knee and where its tibiotarsus leaves the feathers. */
function bonesOf(r: Rig): { hip: Vec; knee: Vec; top: Vec } {
  const { b } = r;
  const leg = legsOf(r)[1]!;
  // The femur runs back and up from the knee to the hip joint.
  const hip = add(
    leg.knee,
    turn(
      [BONES.femur * b.across, 0],
      b.face === "front" ? 90 : r.tilt + 180 - BONES.femurUp,
    ),
  );
  return { hip, knee: leg.knee, top: leg.hip };
}

function unit(v: Vec): Vec {
  const d = Math.hypot(v[0], v[1]) || 1;
  return [v[0] / d, v[1] / d];
}

/** The leg's hidden bones drawn through the feathers, as an X-ray shows them. */
function drawBones(r: Rig): Element {
  const { hip, knee, top } = bonesOf(r);
  const edge = mix(BONE, DARK, 0.55);
  const bone = (key: string, a: Vec, c: Vec): Element =>
    group({ key }, [
      line(a, c, { key: "edge", color: edge, width: 0.06, cap: "round" }),
      line(a, c, { key: "shaft", color: BONE, width: 0.036, cap: "round" }),
    ]);
  // A joint's head over a disc of its edge, as a bone's shaft lies over
  // its edge: drawn, not outlined.
  const joint = (key: string, at: Vec, size: number): Element =>
    group({ key }, [
      circle(size + 0.006, { key: "edge", at, fill: edge, stroke: null }),
      circle(size - 0.006, { key: "head", at, fill: BONE, stroke: null }),
    ]);
  return group({ key: "bones" }, [
    bone("femur", hip, knee),
    bone("tibiotarsus", knee, top),
    joint("hipJoint", hip, 0.04),
    joint("knee", knee, 0.042),
  ]);
}

/** Barred or spotted breast marks, upright however the body leans. */
function breastMarks(r: Rig, plumage: Plumage): Element[] {
  const { b } = r;
  const out: Element[] = [];
  const ink = mix(plumage.back, DARK, 0.3);
  for (let i = 0; i < 8; i++) {
    const x = -0.45 * b.along + (i % 4) * 0.27 * b.along;
    const y =
      -0.62 * b.across + (Math.floor(i / 4) + (i % 2) * 0.5) * 0.3 * b.across;
    out.push(
      group({ key: `bar${i}`, at: [x, y], rotate: -r.tilt }, [
        b.markings === "bars"
          ? path(
              P.polyline([
                [-0.055, 0.035],
                [0, 0],
                [0.055, 0.035],
              ]),
              { key: "v", color: ink, width: 0.03 },
            )
          : circle(0.03, { key: "v", fill: ink, stroke: null }),
      ]),
    );
  }
  return out;
}

/** The drawing of a build, its outermost group keyed `rootKey`. */
/** A long neck, from the front of the body to the head, narrowing. */
function drawLongNeck(r: Rig, plumage: Plumage): Element {
  const { b } = r;
  const widths =
    b.loose === true
      ? [b.head * 2.1, b.head * 1.15, b.head * 0.95, b.head * 0.85]
      : // Its root no wider than the body has room for round it.
        [
          Math.min(b.head * 1.7, b.across * 0.76),
          b.head * 1.15,
          b.head * 0.82,
          b.head * 0.76,
          b.head * 0.72,
        ];
  return path(P.smooth(ribbon(r.neck!, widths), true), {
    key: "neck",
    ...filledFor(b)(
      b.plumage.neck === undefined ? plumage.face : body(b.plumage.neck),
    ),
  });
}

export function drawAvian(
  b: AvianBuild,
  rootKey = "bird",
  who = "Avian",
  /** Its strokes scale with it; the retired name keeps those it drew. */
  scaleWidth = false,
): Element[] {
  if (b.stage !== undefined && b.young !== undefined) {
    return drawYoung(b, b.stage, b.young, rootKey, who);
  }
  const r = solve(b, who);
  // The bird's tones: the body as its back is colored, the near wing a
  // step into light and the far one a step into shade, so the wings
  // show against the body without an outline; a dark bird lifted so it
  // shows on the dark ground.
  const tones = tonesOf(b.plumage.back);
  const plumage: Plumage = {
    ...b.plumage,
    back: tones.base,
    breast: body(b.plumage.breast),
    face: body(b.plumage.face),
  };
  const out: Element[] = [];
  const back = plumage.back;
  const feeding =
    b.nest === undefined
      ? null
      : {
          ...b.nest,
          beak: beakTip(r),
          lowest: beakTip(solve({ ...b, amount: NEST_LEAN }, who)),
          ground: GROUND,
        };
  if (b.perch) {
    out.push(
      line([-1.1, GROUND + 0.02], [feeding ? NEST_REACH : 1.0, GROUND - 0.03], {
        key: "perch",
        color: "#6b4a2c",
        width: 0.12,
      }),
    );
  }
  if (feeding !== null) {
    out.push(drawNest(feeding));
  }
  // The far wing, and the far leg, behind the body; tucked up in
  // flight, both legs are, and feet facing out stand before it.
  const legs = drawLegs(r, plumage);
  const tucked = r.pose.tuck > 0.5;
  const front = b.face === "front";
  const wingTones =
    b.plumage.wing === undefined ? tones : tonesOf(b.plumage.wing);
  // Wings of plumes lie close, the far one hidden until they are held out.
  if (b.loose !== true || r.spread > 0.05) {
    out.push(drawWing(r, "wingFar", wingTones.shade, true));
  }
  // A leg tucked up at rest is folded into the belly's feathers.
  // Bare thighs come out from under the flank's feathers.
  const folded =
    !tucked &&
    (b.legs === "running" ||
      (b.legs === "long" &&
        ((r.pose.oneLeg ?? 0) > 0.5 || (r.pose.belly ?? 0) > 0.5)));
  out.push(...(tucked ? legs : front ? [] : folded ? legs : legs.slice(0, 1)));
  // The tail: a wedge from the rump, back and down, its end notched,
  // square or drawn to a point.
  const tl = b.tail;
  const notch =
    b.tailTip === "notched" ? 0.08 : b.tailTip === "pointed" ? -0.16 : 0;
  const tailDir = tailDirOf(
    r,
    r.tilt + 180 + (front ? 6 : 14) - (b.tailUp ?? 0),
    tl - notch,
  );
  const t0 = add(r.rump, turn([0, 0.13], tailDir - 90));
  const t1 = add(r.rump, turn([0, -0.13], tailDir - 90));
  const tip = (side: number, w: number): Vec =>
    add(r.rump, add(turn([tl, 0], tailDir), turn([0, side * w], tailDir)));
  const wheel = b.tailTip === "fan" || b.tailTip === "train";
  if (wheel) {
    const drawn = drawWheel(
      r,
      b.plumage.tail ?? b.plumage.back,
      b.fan ?? 0,
      tailDir,
    );
    // Standing, it is behind the whole bird, the far leg and wing too.
    if ((b.fan ?? 0) > 0) {
      out.unshift(drawn);
    } else {
      out.push(drawn);
    }
  }
  if (b.tailTip === "plumes") {
    out.push(
      plumes("tail", 7, b.plumage.tail ?? b.plumage.back, (t) => ({
        at: add(r.rump, turn([0.1 * tl, 0], tailDir + 180)),
        length: tl * (0.8 + 0.2 * libm.sin(Math.PI * t)),
        angle: tailDir + lerp(-26, 50, t),
      })),
    );
  }
  out.push(
    ...(b.tailTip === "plumes" || wheel
      ? []
      : [
          path(
            P.polyline(
              [
                t0,
                tip(1, b.tailTip === "pointed" ? 0.1 : 0.18),
                add(r.rump, turn([tl - notch, 0], tailDir)),
                tip(-1, b.tailTip === "pointed" ? 0.1 : 0.18),
                t1,
              ],
              true,
            ),
            {
              key: "tail",
              ...filledFor(r.b)(
                plumage.tail === undefined ? back : body(plumage.tail),
              ),
              join: "round",
            },
          ),
        ]),
  );
  if (r.neck !== null) {
    // It comes up out of the feathers of the breast, which cover its root.
    out.push(drawLongNeck(r, plumage));
  }
  // The body, its breast paler, kept inside its outline if it has one.
  const inset = b.outline === undefined ? 0 : INTERIOR / 2;
  // Loose feathers stand out of its outline in soft tufts.
  const bodyPath =
    b.loose === true
      ? woolly(
          Array.from({ length: 16 }, (_, i): Vec => {
            const a = (i / 16) * 2 * Math.PI;
            return [b.along * libm.cos(a), b.across * libm.sin(a)];
          }),
          0.36 * b.across,
          0.035 * b.across,
        )
      : P.ellipse(0, 0, b.along, b.across);
  const breast: Element[] = [
    ellipse(b.along * 0.85, b.across * 0.8, {
      key: "patch",
      at: [b.along * 0.18, -b.across * 0.32],
      fill: plumage.breast,
      stroke: null,
    }),
  ];
  if (b.plumage.vent !== undefined) {
    breast.push(
      ellipse(b.along * 0.5, b.across * 0.5, {
        key: "vent",
        at: [-b.along * 0.62, -b.across * 0.62],
        fill: body(b.plumage.vent),
        stroke: null,
      }),
    );
  }
  if (b.plumage.band !== undefined) {
    // Across the upper breast, then back and down the flank to the back.
    breast.push(
      path(
        P.smooth(
          ribbon(
            [
              [b.along * 0.62, -b.across * 1.05],
              [b.along * 0.42, -b.across * 0.55],
              [b.along * 0.12, -b.across * 0.12],
              [-b.along * 0.3, b.across * 0.2],
            ],
            [0.1 * b.across, 0.2 * b.across, 0.22 * b.across, 0.2 * b.across],
          ),
          true,
        ),
        { key: "band", fill: body(b.plumage.band), stroke: null },
      ),
    );
  }
  if (b.markings !== "none") {
    breast.push(...breastMarks(r, plumage));
  }
  out.push(
    group({ key: "bodyGroup", at: r.body, rotate: r.tilt }, [
      path(bodyPath, { key: "body", ...filledFor(r.b)(back) }),
      // A dark bird's back is lit, so its top shows on the dark ground;
      // an outline, given, shows it instead.
      ...(b.outline === undefined && isDark(b.plumage.back)
        ? [litBand("bodyLight", "body", bodyPath, {}, tones, 0.4 * b.across)]
        : []),
      group(
        {
          key: "breast",
          clip: P.ellipse(0, 0, b.along - inset, b.across - inset),
        },
        breast,
      ),
    ]),
  );
  out.push(...(tucked || folded ? [] : front ? legs : legs.slice(1)));
  out.push(drawWing(r, "wing", wingTones.lit, false));
  if (b.lift !== undefined) {
    const air = drawLift(liftOf(r, wingTones.lit));
    out.unshift(...air.under);
    out.push(...air.over);
  }
  if (b.bones === true) {
    out.push(drawBones(r));
  }
  // Through the body over the wing, as the bones are.
  if (b.lay !== undefined) {
    out.push(
      ...drawLaying({
        t: b.lay,
        at: r.at,
        along: b.along,
        across: b.across,
        shell: b.eggColor!,
        ground: GROUND,
      }),
    );
  }
  // A stretched neck, from the shoulders up into the head, fading in
  // as it starts to stretch rather than appearing at once.
  // Underwater, the neck a penguin stretches out shows as well.
  const shown =
    r.pose.under === undefined ? b.neck : Math.max(b.neck, r.pose.under);
  if (r.neck === null && shown > 0.001) {
    const neckColor = front ? back : plumage.face;
    const from = r.at(b.along * 0.55, b.across * 0.35);
    out.push(
      line(from, r.head, {
        key: "neck",
        color: neckColor,
        width: b.head * 1.3,
        cap: "round",
        opacity: clamp(shown * 8),
      }),
    );
  }
  if (feeding !== null) {
    out.push(drawFood(feeding));
  }
  out.push(drawHead(r, plumage, tones));
  // The way down: from prey held out before the beak, into the gape,
  // through the throat, to the belly. The first stretch is outside,
  // so a rider at 0 is in full view, and goes in head first.
  const gape = gapeOf(r);
  const throat = add(r.head, [0, -b.head * 0.9]);
  const down: Vec[] =
    r.neck === null ? [throat] : r.neck.filter((_, i) => i % 4 === 0).reverse();
  out.push(
    path(
      P.smooth(
        [leadOf(r), gape, ...down, r.at(b.along * 0.15, 0), r.body],
        false,
      ),
      {
        key: "gullet",
        fill: null,
        stroke: DARK,
        width: 0.02,
        opacity: 0,
      },
    ),
  );
  return [
    group(
      {
        key: rootKey,
        trueColor: true,
        ...(scaleWidth ? { scaleWidth: true } : {}),
        ...(b.facing === "left" ? { scale: [-1, 1] as Vec } : {}),
      },
      // Given an outline, a cartoon's line: heavy round the whole bird,
      // under it, and thin where one part crosses another.
      b.outline === undefined ? out : [silhouette(out, b.outline), ...out],
    ),
  ];
}

/**
 * A bird before it is grown: the egg and the chick leaving it, then the
 * chick growing into the adult.
 */
function drawYoung(
  b: AvianBuild,
  stage: number,
  young: BirdYoung,
  rootKey: string,
  who: string,
): Element[] {
  const { stage: _s, young: _y, ...adult } = b;
  const grown: AvianBuild = { ...adult, facing: "right" };
  const chick = chickOf(grown, young);
  const t = clamp(stage - 2);
  const one = stage <= 2 ? chick : grownBy(chick, grown, t);
  const size = lerp(CHICK_SIZE, 1, t);
  // The egg tooth, on the beak's end until some days after it hatches.
  const tooth = 1 - smoothstep(t / 0.2);
  const tip = beakTip(solve(one, who));
  const bird = [
    group({ key: "chickSize", scale: size }, [
      group({ key: "chickAt", at: [0, -GROUND] }, [
        ...drawAvian(one, "chickBird", who),
        ...(tooth > 0
          ? [
              ellipse(0.026 * tooth, 0.02 * tooth, {
                key: "eggTooth",
                at: add(tip, [-0.035, 0.022]),
                fill: "#fffdf6",
                stroke: "#8a7a5c",
                width: 0.006,
              }),
            ]
          : []),
      ]),
    ]),
  ];
  const out =
    b.incubation !== undefined
      ? drawEggCut(b.incubation, young, GROUND)
      : stage >= 2
        ? [group({ key: "chick", at: [0.2 * (1 - t), GROUND] }, bird)]
        : drawHatching(stage, young, GROUND, b.plumage.beak, bird, b.outline);
  return [
    group(
      {
        key: rootKey,
        trueColor: true,
        scaleWidth: true,
        ...(b.facing === "left" ? { scale: [-1, 1] as Vec } : {}),
      },
      out,
    ),
  ];
}

/**
 * A pelican's lower mandible with its pouch of skin: slung a little
 * under the beak, and wide and deep as it scoops.
 */
function pouchUnder(len: number, base: number, open: number): Vec[] {
  const deep = lerp(0.1, 0.42, open) * len;
  const line = P.smooth([
    [len * 0.94, -base * 0.1],
    [len * 0.72, -base * 0.2 - 0.45 * deep],
    [len * 0.36, -base * 0.3 - deep],
    [0, -base * 0.3 - 0.75 * deep],
    [-0.1 * len, -base * 0.1],
  ]);
  return Array.from({ length: 17 }, (_, i) => P.pointAt(line, i / 16)!);
}

/** Where a tail's feathers open from, moved in under the body as it rises. */
function wheelRoot(r: Rig, t: number): Vec {
  return add(r.rump, scaled(add(r.body, scaled(r.rump, -1)), 0.55 * t));
}

/** A point on an opening tail: its tip at rest, then up on the wheel behind the back. */
function wheelTip(r: Rig, open: number, tailDir: number): Vec {
  const t = smoothstep(open);
  return add(
    wheelRoot(r, t),
    turn([r.b.tail * lerp(1, 0.75, t), 0], lerp(tailDir, 132, t)),
  );
}

/**
 * A tail raised in a wheel behind the bird as it displays, `open` 0 to
 * 1: from trailing in a sheaf behind it to a disc of feathers standing
 * over its back, turned to you. A train's feathers end in eyes.
 */
function drawWheel(
  r: Rig,
  color: string,
  open: number,
  tailDir: number,
): Element {
  const { b } = r;
  const eyed = b.tailTip === "train";
  const t = smoothstep(open);
  const tones = tonesOf(color);
  const rows = eyed ? 3 : 1;
  const out: Element[] = [];
  const root = wheelRoot(r, t);
  for (let row = 0; row < rows; row++) {
    const n = eyed ? 17 - row : 15;
    const length = b.tail * (eyed ? 1 - 0.2 * row : 1) * lerp(1, 0.92, t);
    for (let i = 0; i < n; i++) {
      const u = n === 1 ? 0.5 : i / (n - 1);
      const trailing = tailDir + lerp(-7, 7, u);
      const raised = lerp(196, -16, u);
      const angle = lerp(trailing, raised, t);
      const w = length * lerp(0.07, eyed ? 0.085 : 0.12, t);
      const shade =
        i % 2 === 0 ? tones.base : mix(tones.base, tones.shade, 0.5);
      const reach = length * lerp(0.82 + 0.18 * libm.sin(Math.PI * u), 1, t);
      out.push(
        group({ key: `feather${row}_${i}`, at: root, rotate: angle }, [
          path(
            P.smooth(
              [
                [0, 0.2 * w],
                [0.6 * reach, 0.9 * w],
                [0.93 * reach, w],
                [reach, 0],
                [0.93 * reach, -w],
                [0.6 * reach, -0.9 * w],
                [0, -0.2 * w],
              ],
              true,
            ),
            { key: "vane", ...filledFor(b)(shade) },
          ),
          ...(eyed
            ? (
                [
                  [0.95, 0.75, "#b98a3c"],
                  [0.68, 0.52, "#3a9a94"],
                  [0.4, 0.3, "#1f2f74"],
                ] as const
              ).map(([a, c, fill], k) =>
                ellipse(a * w, c * w, {
                  key: ["eyeOuter", "eyeMiddle", "eyeInner"][k]!,
                  at: [0.9 * reach, 0],
                  fill,
                  stroke: null,
                }),
              )
            : [
                path(
                  P.smooth(
                    ribbon(
                      [
                        [0.84 * reach, -0.86 * w],
                        [0.88 * reach, 0],
                        [0.84 * reach, 0.86 * w],
                      ],
                      [0.07 * reach, 0.07 * reach],
                    ),
                    true,
                  ),
                  { key: "barFeather", fill: tones.shade, stroke: null },
                ),
              ]),
        ]),
      );
    }
  }
  return group({ key: "tail" }, out);
}

/** Where the beak opens, in the figure's frame facing right. */
function gapeOf(r: Rig): Vec {
  const R = r.b.head;
  if (r.b.face === "front") {
    return add(r.head, [0, -0.2 * R]);
  }
  return add(r.head, turn([0.88 * R, -0.08 * R], r.look));
}

/**
 * Where prey is held before it is swallowed: out past the beak, and
 * for a face turned to the viewer, off to the side it faces.
 */
function leadOf(r: Rig): Vec {
  const R = r.b.head;
  if (r.b.face === "front") {
    return add(r.head, [1.5 * R, -0.45 * R]);
  }
  return add(beakTip(r), turn([0.9 * R, -0.2 * R], r.look));
}

/** The beak's tip, in the figure's frame facing right. */
function beakTip(r: Rig): Vec {
  const R = r.b.head;
  if (r.b.face === "front") {
    return add(r.head, [0, -0.12 * R - r.b.bill]);
  }
  // A hook's tip is below its bend.
  const tip: Vec =
    r.b.beak === "hook"
      ? [0.84 * r.b.bill, -0.82 * hookDepth(r.b.bill)]
      : r.b.beak === "bent"
        ? bentProfile(r.b.bill).tip
        : [r.b.bill, 0];
  return add(r.head, turn([0.88 * R + tip[0], -0.08 * R + tip[1]], r.look));
}

/** The points a lesson points at, facing as the build faces. */
export function avianAnchors(
  b: AvianBuild,
  who = "Avian",
): Record<string, Vec> {
  if (b.stage !== undefined && b.young !== undefined) {
    if (b.incubation !== undefined) {
      const side = b.facing === "left" ? -1 : 1;
      return Object.fromEntries(
        Object.entries(eggCutPlaces(b.incubation, GROUND)).map(([k, v]) => [
          k,
          [side * v[0], v[1]] as Vec,
        ]),
      );
    }
    if (b.stage < 1.7) {
      return {};
    }
    const { stage, young, ...adult } = b;
    const t = clamp(stage - 2);
    const chick = chickOf(adult, young);
    const size = lerp(CHICK_SIZE, 1, t);
    const side = b.facing === "left" ? -1 : 1;
    return Object.fromEntries(
      Object.entries(
        avianAnchors(t === 0 ? chick : grownBy(chick, adult, t), who),
      ).map(([k, v]) => [
        k,
        [
          v[0] * size + side * 0.2 * (1 - t),
          GROUND + (v[1] - GROUND) * size,
        ] as Vec,
      ]),
    );
  }
  const r = solve(b, who);
  const front = b.face === "front";
  const notch =
    b.tailTip === "notched" ? 0.08 : b.tailTip === "pointed" ? -0.16 : 0;
  const tailDir = tailDirOf(
    r,
    r.tilt + 180 + (front ? 6 : 14) - (b.tailUp ?? 0),
    b.tail - notch,
  );
  const wingAngle = r.tilt + 182 - r.raise - r.roll;
  const out: Record<string, Vec> = {
    beak: beakTip(r),
    mouth: gapeOf(r),
    eye: front
      ? add(r.head, [0.36 * b.head, 0.08 * b.head])
      : add(r.head, turn([0.36 * b.head, 0.18 * b.head], r.look)),
    head: add(r.head, [0, b.head * (front ? 0.9 : 1)]),
    wing: add(r.shoulder, turn([b.wing * 0.5, 0], wingAngle)),
    tail:
      (b.fan ?? 0) > 0
        ? wheelTip(r, b.fan!, tailDir)
        : add(
            r.rump,
            turn([b.tail * (b.tailTip === "plumes" ? 0.85 : 1), 0], tailDir),
          ),
    feet: standingFoot(r),
    belly: r.body,
    ...(r.neck === null ? {} : { neck: r.neck[r.neck.length >> 1]! }),
    ...(b.bones === true ? { knee: bonesOf(r).knee } : {}),
    ...(b.lift === undefined ? {} : liftAnchors(liftOf(r, b.plumage.back))),
  };
  return b.facing === "left"
    ? Object.fromEntries(
        Object.entries(out).map(([k, v]) => [k, [-v[0], v[1]] as Vec]),
      )
    : out;
}

/**
 * The way the tail points: back and down from the rump. A penguin's
 * stiff tail props it on the ground behind its feet, so standing it is
 * lifted, if it must be, to rest there and not pass through; swimming
 * or on its belly it trails straight.
 */
function tailDirOf(r: Rig, dir: number, length: number): number {
  const { b, pose } = r;
  if (b.flippers !== true) {
    return dir;
  }
  const off = Math.max(pose.under ?? 0, pose.belly ?? 0);
  const sin = (GROUND - r.rump[1]) / length;
  if (off >= 1 || sin <= -1 || libm.sin((dir * Math.PI) / 180) >= sin) {
    return dir;
  }
  const rest = 180 - (libm.asin(Math.max(sin, -1)) * 180) / Math.PI;
  return dir + (rest - dir) * (1 - off);
}

/**
 * Where the feet stand: under the hips on the ground, or for a bird
 * on one leg or mid-step, the foot on the ground, the near one first.
 */
function standingFoot(r: Rig): Vec {
  if (!isLong(r.b) && r.step === null && (r.pose.oneLeg ?? 0) === 0) {
    return [r.hips[0], GROUND + 0.02];
  }
  const legs = legsOf(r);
  const down = [...legs].reverse().find((l) => l.foot[1] < GROUND + 0.04);
  const foot = (down ?? legs[1]!).foot;
  return [foot[0], GROUND + 0.02];
}

/** Whether a build has a form whose box holds every mood and step. */
function grown(b: AvianBuild): boolean {
  return (
    b.tailTip === "fan" ||
    b.tailTip === "train" ||
    b.longNeck !== undefined ||
    isLong(b) ||
    b.flippers === true
  );
}

/**
 * The box of what a bird draws in one pose: its body, head, beak,
 * tail, wing tips, legs, feet and neck, as points padded by their size.
 */
function extentOf(r: Rig): [number, number, number, number] {
  const { b } = r;
  const pts: [Vec, number][] = [];
  const rad = (r.tilt * Math.PI) / 180;
  const ex =
    Math.abs(b.along * libm.cos(rad)) + Math.abs(b.across * libm.sin(rad));
  const ey =
    Math.abs(b.along * libm.sin(rad)) + Math.abs(b.across * libm.cos(rad));
  pts.push(
    [r.body, 0],
    [add(r.body, [ex, ey]), 0],
    [add(r.body, [-ex, -ey]), 0],
  );
  pts.push([r.head, b.head * (b.tufts ? 1.3 : 1.1)], [beakTip(r), 0.05]);
  const tailDir = tailDirOf(r, r.tilt + 194 - (b.tailUp ?? 0), b.tail + 0.16);
  pts.push([add(r.rump, turn([b.tail, 0], tailDir)), 0.1]);
  for (const far of [false, true]) {
    const angle = r.tilt + 182 - r.raise + (far ? 8 + r.roll : -r.roll);
    pts.push([add(r.shoulder, turn([b.wing, 0], angle)), 0.05]);
  }
  for (const leg of legsOf(r)) {
    pts.push([leg.foot, 0.16]);
    if (leg.ankle !== null) {
      pts.push([leg.ankle, 0.04]);
    }
  }
  for (const q of r.neck ?? []) {
    pts.push([q, b.head * 0.55]);
  }
  return [
    Math.min(...pts.map(([q, pad]) => q[0] - pad)),
    Math.min(...pts.map(([q, pad]) => q[1] - pad)),
    Math.max(...pts.map(([q, pad]) => q[0] + pad)),
    Math.max(...pts.map(([q, pad]) => q[1] + pad)),
  ];
}

/**
 * A grown form's box: the union of what it draws on the ground in
 * every mood, each pose that stands (perched, pecking, on one leg) and
 * through a step, so neither a mood nor a stride moves it.
 */
function grownBounds(b: AvianBuild): [number, number, number, number] {
  let box: [number, number, number, number] = [
    Infinity,
    Infinity,
    -Infinity,
    -Infinity,
  ];
  for (const mood of Object.values(AVIAN_MOOD)) {
    for (const pose of [
      "perch",
      "peck",
      b.legs === "running" ? "run" : "rest",
    ]) {
      for (const stride of pose === "perch" || pose === "run"
        ? [0, 0.25, 0.5, 0.75, 1.5]
        : [0]) {
        const e = extentOf(
          solve({
            ...b,
            pose,
            amount: 1,
            from: null,
            neck: mood.neck,
            headTip: mood.head,
            wings: mood.wings,
            mouth: mood.mouth,
            crouch: mood.crouch,
            flap: 0,
            stride,
          }),
        );
        box = [
          Math.min(box[0], e[0]),
          Math.min(box[1], e[1]),
          Math.max(box[2], e[2]),
          Math.max(box[3], e[3]),
        ];
      }
    }
  }
  if (b.tailTip === "fan" || b.tailTip === "train") {
    // Room for the wheel it raises.
    const r = solve({ ...b, pose: "perch", amount: 1, from: null });
    const x = lerp(r.rump[0], r.body[0], 0.55);
    const y = lerp(r.rump[1], r.body[1], 0.55);
    box = [
      Math.min(box[0], x - b.tail),
      box[1],
      Math.max(box[2], x + b.tail),
      Math.max(box[3], y + b.tail),
    ];
  }
  return [box[0] - 0.05, GROUND, box[2] + 0.05, box[3] + 0.05];
}

/**
 * The box of what elements draw, each mark boxed as the checks box it
 * (markBox): its path's own box placed where it is drawn, cut to the
 * shapes it is clipped to.
 */
function drawnBox(
  els: readonly Element[],
  m: Matrix = IDENTITY,
  window: Box | null = null,
): Box {
  let out = EMPTY_BOX;
  for (const el of els) {
    const at = multiply(m, placement(el));
    let box = EMPTY_BOX;
    if (el.kind === "group") {
      const clip = el.clip;
      const inside =
        Array.isArray(clip) &&
        clip.every((c) => Array.isArray((c as { pts?: unknown }).pts))
          ? transformBox(at, P.pathBounds(clip as P.Path))
          : null;
      const cut =
        inside === null || window === null
          ? (inside ?? window)
          : {
              x0: Math.max(inside.x0, window.x0),
              y0: Math.max(inside.y0, window.y0),
              x1: Math.min(inside.x1, window.x1),
              y1: Math.min(inside.y1, window.y1),
            };
      box = drawnBox(el.children, at, cut);
    } else if (el.kind === "path" && typeof el.d !== "string") {
      box = transformBox(at, P.pathBounds(el.d));
      if (window !== null && !isEmpty(box)) {
        box = {
          x0: Math.max(box.x0, window.x0),
          y0: Math.max(box.y0, window.y0),
          x1: Math.min(box.x1, window.x1),
          y1: Math.min(box.y1, window.y1),
        };
      }
    }
    if (!isEmpty(box)) {
      out = union(out, box);
    }
  }
  return out;
}

/** Flying birds' boxes by their builds, as working them out draws each many times. */
const FLIGHT_BOXES = new Map<string, Box>();

/**
 * The box of a bird flying, wherever its wings are in the stroke: the
 * bird drawn open-winged at each height the wings prop gives, and each
 * wing swept through every angle a wingbeat takes it to, from a full
 * spread to the upstroke's fold. The same at every count, so nothing
 * moves as it flaps.
 */
function flightBox(b: AvianBuild): Box {
  const key = JSON.stringify({ ...b, flap: 0, wings: 0 });
  const kept = FLIGHT_BOXES.get(key);
  if (kept !== undefined) {
    return kept;
  }
  let box = EMPTY_BOX;
  for (const wings of [0, 0.25, 0.5, 0.75, 1]) {
    box = union(box, drawnBox(drawAvian({ ...b, flap: 0, wings })));
  }
  // The wings swing 50 degrees either way about where the wings prop
  // holds them, 0 to 95 degrees raised.
  const r = solve({ ...b, flap: 0, wings: 0.5 });
  for (let raise = -50; raise <= 145; raise += 2.5) {
    for (const spread of [1 - FOLD, 0.8, 1]) {
      for (const far of [false, true]) {
        box = union(
          box,
          drawnBox([drawWing({ ...r, raise, spread }, "wing", "#000", far)]),
        );
      }
    }
  }
  if (FLIGHT_BOXES.size >= 64) {
    FLIGHT_BOXES.clear();
  }
  FLIGHT_BOXES.set(key, box);
  return box;
}

/**
 * The layout box: the perched bird's for its build, with room for its
 * tail behind and its beak before, the same in every pose. A grown
 * form's holds it in every mood and step too (grownBounds).
 */
export function avianBounds(
  b: AvianBuild,
): readonly [number, number, number, number] {
  if (b.lift !== undefined) {
    // The lens below the bird, sized by the perched bird's box, and the
    // bird above it, wherever its wings are in the stroke.
    const { lift: _l, facing: _f, ...alone } = b;
    const right: AvianBuild = { ...alone, facing: "right" };
    const box = lensBox(avianBounds(right), flightBox(right));
    return b.facing === "left" ? mirrored(box) : box;
  }
  if (b.incubation !== undefined) {
    // The egg cut open is framed on itself, as large as it can be.
    const box = eggCutBox(GROUND);
    return b.facing === "left" ? mirrored(box) : box;
  }
  if (b.stage !== undefined) {
    const { stage: _s, young: _y, ...adult } = b;
    return avianBounds(adult);
  }
  if (b.nest !== undefined) {
    // The bird's own box, with the nest before it and room behind for
    // the tail that rises as it leans in, whoever is being fed.
    const { nest: _n, facing: _f, ...alone } = b;
    const [x0, y0, x1, y1] = avianBounds({ ...alone, facing: "right" });
    const box: [number, number, number, number] = [
      x0 - 0.1,
      y0,
      Math.max(x1, NEST_REACH),
      y1,
    ];
    return b.facing === "left" ? mirrored(box) : box;
  }
  if (b.bob !== undefined) {
    // A bobbing walk's pace is a share of this box, so it is the box of
    // the same bird walking without, which a head thrust out leaves be.
    const { bob: _b, ...still } = b;
    return avianBounds(still);
  }
  if (grown(b)) {
    const box = grownBounds(b);
    return b.facing === "left" ? mirrored(box) : box;
  }
  const r = solve({
    ...b,
    pose: "perch",
    amount: 1,
    from: null,
    neck: 0,
    headTip: 0,
  });
  const rad = (r.tilt * Math.PI) / 180;
  const ext = (a: number) => Math.abs(b.along * a) + 0.04;
  const bodyX = ext(libm.cos(rad)) + Math.abs(b.across * libm.sin(rad));
  const tailEnd = add(
    r.rump,
    turn([b.tail, 0], r.tilt + 194 - (b.tailUp ?? 0)),
  );
  const front = b.face === "front";
  const tip = beakTip(r);
  const x0 = Math.min(-bodyX, tailEnd[0] - 0.1, r.head[0] - b.head) - 0.05;
  const x1 =
    Math.max(bodyX, tip[0] + 0.05, r.head[0] + b.head * (front ? 1 : 1.1)) +
    0.05;
  const y1 = r.head[1] + b.head * (b.tufts ? 1.3 : 1.05) + 0.05;
  const box: [number, number, number, number] = [x0, GROUND, x1, y1];
  return b.facing === "left" ? mirrored(box) : box;
}

// ----- Props ----------------------------------------------------------------

/** The build a bird takes with nothing given: a small songbird's. */
const BASE = {
  along: 0.6,
  across: 0.42,
  tilt: 26,
  head: 0.29,
  rise: 0.84,
  bill: 0.26,
  wing: 0.86,
  tail: 0.66,
} as const;

const proportions = z
  .object({
    length: z.number().positive().max(3).default(1),
    girth: z.number().positive().max(3).default(1),
    head: z.number().positive().max(3).default(1),
    beak: z.number().positive().max(5).default(1),
    wing: z.number().positive().max(3).default(1),
    tail: z.number().min(0).max(4).default(1),
    height: z.number().positive().max(4).default(1),
    /** A long neck's length; 1 is a neck too short to show. */
    neck: z.number().positive().max(40).default(1),
    eye: z.number().positive().max(3).default(1),
    skull: z.number().min(1).max(2).default(1),
  })
  .prefault({});

const colors = z
  .object({
    back: z.string().optional(),
    breast: z.string().optional(),
    face: z.string().optional(),
    legs: z.string().optional(),
    beak: z.string().optional(),
    tail: z.string().optional(),
    wing: z.string().optional(),
    cheek: z.string().optional(),
    throat: z.string().optional(),
    collar: z.string().optional(),
    neck: z.string().optional(),
    ear: z.string().optional(),
    eyeRing: z.string().optional(),
    stripe: z.string().optional(),
    crown: z.string().optional(),
    band: z.string().optional(),
    primaries: z.string().optional(),
    secondaries: z.string().optional(),
    mandible: z.string().optional(),
    billTip: z.string().optional(),
    thigh: z.string().optional(),
    vent: z.string().optional(),
    nape: z.string().optional(),
    bars: z.string().optional(),
    shoulder: z.string().optional(),
    knob: z.string().optional(),
  })
  .default({});

const props = z.object({
  /**
   * A species by name (species.ts): its build, under the props given
   * here.
   */
  asset: z.string().optional(),
  face: z.enum(FACES).default("side"),
  beak: z.enum(BEAKS).default("short"),
  tail: z.enum(BIRD_TAILS).default("notched"),
  tufts: z.boolean().default(false),
  /** A comb and wattles, in this color. */
  comb: z.string().optional(),
  /** Wattles alone, in this color. */
  wattles: z.string().optional(),
  /** Degrees the tail is carried up. */
  tailUp: z.number().min(-30).max(90).optional(),
  iris: z.string().optional(),
  brow: z.boolean().default(false),
  talons: z.boolean().default(false),
  markings: z.enum(BIRD_MARKINGS).default("none"),
  legs: z.enum(BIRD_LEGS).default("short"),
  feet: z.enum(BIRD_FEET).default("perching"),
  /** Stiff, narrow wings, a penguin's. */
  flippers: z.boolean().default(false),
  /**
   * Wingspan over length, bill to tail, as references give them both:
   * an open wing reaches half the span less the body's half-breadth.
   */
  span: z.number().positive().max(4).optional(),
  /** A long neck drawn back into the shoulders in flight, a heron's. */
  retract: z.boolean().default(false),
  /** Loose feathers: soft edges, and wings of hanging plumes. */
  loose: z.boolean().default(false),
  lashes: z.boolean().default(false),
  /** Degrees the body leans up from level when perched. */
  posture: z.number().min(-10).max(95).default(BASE.tilt),
  proportions,
  /** The back and wings; the rest follow from it unless given. */
  color: z.string().default("#7a6858"),
  plumage: colors,
  /** One color outlining every part. */
  outline: z.string().optional(),
  pose: z.string().default("perch"),
  /** How far from perched into the pose, 0 to 1. */
  amount: z.number().default(1),
  wings: z.number().optional(),
  flap: z.number().default(0),
  /** The air a flying wing turns, in a lens below the bird: lines of air let go past it, counted. */
  lift: z.number().min(0).optional(),
  /** The share of a wingbeat's lift its upstroke gives: a hummingbird's a quarter. */
  upstroke: z.number().min(0).max(0.5).optional(),
  mouth: z.number().optional(),
  eyes: z.number().default(1),
  head: z.number().optional(),
  neck: z.number().optional(),
  mood: z.string().default("calm"),
  /** How low it crouches, poised to strike, 0 to 1. */
  crouch: z.number().optional(),
  stride: z.number().default(0),
  /** A walk that bobs the head, held still and thrust forward each step. */
  bob: z.boolean().default(false),
  /** Strikes of the beak, counted, as a woodpecker's on a trunk. */
  peck: z.number().default(0),
  /** A fan tail or a train raised in display, 0 to 1. */
  fan: z.number().min(0).max(1).default(0),
  /** The leg's bones drawn through the feathers. */
  bones: z.boolean().default(false),
  /** Drawn in plumage only the male has: a drake, a peacock. */
  sex: z.literal("male").optional(),
  /** An egg formed down the oviduct and laid, 0 to 1. */
  lay: z.number().min(0).max(1).default(0),
  /** The wing drawn feather by feather, from the bones that carry them. */
  feathers: z.boolean().default(false),
  /** How many flight feathers each wing has. */
  remiges: z
    .strictObject({
      primaries: z.number().int().min(9).max(16).default(REMIGES.primaries),
      secondaries: z.number().int().min(6).max(40).default(REMIGES.secondaries),
    })
    .optional(),
  perch: z.boolean().default(false),
  /** Its stage by name, or as a number from 0, the egg, to 3, the adult. */
  stage: z
    .union([z.enum(BIRD_STAGES), z.number().min(0).max(3)])
    .default("adult"),
  /** The egg cut open while it is sat on, 0 laid to 1 hatching. */
  incubation: z.number().min(0).max(1).optional(),
  /** Its egg and its downy chick, for a bird whose chicks hatch able to stand. */
  young: z
    .strictObject({
      egg: z.string(),
      down: z.string(),
      cap: z.string().optional(),
    })
    .optional(),
  /** Its naked young, for a bird whose chicks hatch helpless in a nest. */
  nestlings: z
    .strictObject({
      /** Their bare skin. */
      skin: z.string(),
      /** The inside of their mouths. */
      gape: z.string(),
    })
    .optional(),
  /** At its nest, its nestlings begging. */
  nest: z.boolean().default(false),
  /** How many of them it has fed, a fraction being one fed now. */
  feed: z.number().min(0).max(NESTLINGS).default(0),
  facing: z.enum(["right", "left"]).default("right"),
});

type Props = z.infer<typeof props>;

/** A plumage from a back color, each other color given or taken from it. */
export function plumageFrom(
  back: string,
  given: { readonly [K in keyof Plumage]?: string | undefined } = {},
): Plumage {
  return {
    back,
    breast: given.breast ?? mix(back, "#fbf7ee", 0.55),
    face: given.face ?? back,
    legs: given.legs ?? "#a58670",
    beak: given.beak ?? "#e2b24a",
    ...(given.tail === undefined ? {} : { tail: given.tail }),
    ...(given.cheek === undefined ? {} : { cheek: given.cheek }),
    ...(given.wing === undefined ? {} : { wing: given.wing }),
    ...(given.throat === undefined ? {} : { throat: given.throat }),
    ...(given.collar === undefined ? {} : { collar: given.collar }),
    ...Object.fromEntries(
      MARKS.filter((k) => given[k] !== undefined).map((k) => [k, given[k]]),
    ),
  };
}

/** The plumage colors drawn only when given, beyond the first five. */
const MARKS = [
  "neck",
  "ear",
  "eyeRing",
  "stripe",
  "crown",
  "band",
  "primaries",
  "secondaries",
  "mandible",
  "billTip",
  "thigh",
  "vent",
  "nape",
  "bars",
  "shoulder",
  "knob",
] as const;

/** A stage by its name or its number, as a number from 0 to 3. */
const stageNumber = (v: Props["stage"]): number =>
  typeof v === "number" ? v : BIRD_STAGES.indexOf(v);

/** The build, and while a set moves its pose, the pose it left. */
function buildIn(p: Props, ctx: RenderContext | undefined): AvianBuild {
  const was = ctx?.between;
  if (was === undefined) {
    return buildOf(p);
  }
  const from = was.from as Props;
  const [s0, s1] = [stageNumber(from.stage), stageNumber(p.stage)];
  if (s0 !== s1) {
    // A stage moved is hatching and growing: what the grown bird is
    // asked to do waits until it is one.
    const { wings: _w, mouth: _m, head: _h, neck: _n, crouch: _c, ...rest } = p;
    return buildOf({
      ...rest,
      mood: "calm",
      pose: "perch",
      flap: 0,
      stride: 0,
      peck: 0,
      fan: 0,
      bones: false,
      feathers: false,
      stage: lerp(s0, s1, was.t),
    });
  }
  const b = buildOf(p);
  return { ...b, from: { pose: from.pose, amount: from.amount, t: was.t } };
}

/** The mood a bird is drawn in, refused in words if there is none. */
function moodOf(p: Props): AvianMood {
  const m = AVIAN_MOOD[p.mood];
  if (m === undefined) {
    throw new RenderError(
      `there is no mood "${p.mood}"${suggest(p.mood, AVIAN_MOODS)}; an Avian's moods are ${AVIAN_MOODS.join(", ")}`,
      "mood",
    );
  }
  return m;
}

/** What a bird before it is grown cannot do or is not drawn doing. */
function refuseYoung(p: Props, stage: number): void {
  const refuse = (prop: string, why: string): never => {
    throw new RenderError(why, prop);
  };
  if (p.young === undefined) {
    refuse(
      "stage",
      `this bird's young are not drawn, so it is always an adult: leave "stage" out, name a species whose build has its young (scene_library {"assets": "chick"}), or say what they look like, as {"young": {"egg": "#e8cfae", "down": "#f2d265"}}`,
    );
  }
  const what =
    stage < 0.5 ? "an egg" : stage < 1.5 ? "a hatching egg" : "a chick";
  for (const [k, off] of [
    ["pose", p.pose === "perch"],
    ["mood", p.mood === "calm"],
    ["face", p.face === "side"],
    ["flap", p.flap === 0],
    ["stride", p.stride === 0],
    ["peck", p.peck === 0],
    ["fan", p.fan === 0],
    ["bones", !p.bones],
    ["feathers", !p.feathers],
    ["lay", p.lay === 0],
  ] as const) {
    if (!off) {
      refuse(
        k,
        `${what} is drawn calm and from the side, where it is, and "${k}" is the grown bird's: leave "${k}" out, or give "stage": "adult"`,
      );
    }
  }
}

/** What this bird's body cannot do, refused in words naming the prop. */
function refusals(p: Props): void {
  if (p.peck !== 0 && p.pose !== "perch") {
    throw new RenderError(
      `"peck" counts strikes of a perched bird's beak: leave "pose" out; a bird feeding at the ground is "pose": "peck"`,
      "peck",
    );
  }
  if (p.fan > 0 && p.tail !== "fan" && p.tail !== "train") {
    throw new RenderError(
      `"fan" raises a tail that opens in a wheel, as a turkey's or a peacock's, and this bird's does not: leave "fan" out, or give "tail": "fan"`,
      "fan",
    );
  }
  if (p.fan > 0 && p.pose !== "perch") {
    throw new RenderError(
      `a bird fans its tail standing: leave "pose" out, or "fan"`,
      "fan",
    );
  }
  const stage = stageNumber(p.stage);
  if (p.incubation !== undefined && stage !== 0) {
    throw new RenderError(
      `"incubation" draws the egg cut open while it is sat on, from laid to hatching, and this bird is drawn ${stage < 3 ? "past its egg" : "grown"}: give "stage": "egg", or leave "incubation" out`,
      "incubation",
    );
  }
  if (stage < 3) {
    refuseYoung(p, stage);
  }
  const long = p.proportions.neck > 1 && p.face !== "front";
  if (p.retract && !long) {
    throw new RenderError(
      `"retract" draws a long neck back into the shoulders in flight: give "proportions": {"neck": …} above 1 too`,
      "retract",
    );
  }
  if (p.pose === "toboggan" && !p.flippers) {
    throw new RenderError(
      `"toboggan" is a penguin sliding on its belly, pushed by its feet: give "flippers": true, or another pose`,
      "pose",
    );
  }
  if (p.span !== undefined && p.flippers) {
    throw new RenderError(
      `"span" is how far wings open in flight, and flippers never open: leave it out`,
      "span",
    );
  }
  if (p.feathers && p.flippers) {
    throw new RenderError(
      `a flipper is a stiff blade under short, close feathers, with no long flight feathers to tell apart: leave "feathers" out`,
      "feathers",
    );
  }
  if (p.feathers && p.loose) {
    throw new RenderError(
      `this bird's wings are loose plumes, drawn one by one already: leave "feathers" out`,
      "feathers",
    );
  }
  if (p.lift !== undefined && p.pose !== "fly") {
    throw new RenderError(
      `"lift" draws the air a wing turns as the bird flies, and in the pose "${p.pose}" its wings turn none: give "pose": "fly"`,
      "lift",
    );
  }
  if (
    p.lift !== undefined &&
    (p.stage !== "adult" || p.incubation !== undefined)
  ) {
    throw new RenderError(
      `"lift" draws the air a grown bird's wing turns in flight: leave "stage" and "incubation" out, or leave "lift" out`,
      "lift",
    );
  }
  if (p.pose === "fly" && p.flippers) {
    throw new RenderError(
      `flippers are stiff wings that fly underwater and never lift a bird into the air: give "pose": "swim"`,
      "pose",
    );
  }
  const runner = p.legs === "running";
  if (
    runner &&
    (p.pose === "fly" || p.pose === "swim" || p.span !== undefined)
  ) {
    const prop = p.span === undefined ? "pose" : "span";
    throw new RenderError(
      `a bird on running legs, as an ostrich's, never ${p.pose === "swim" ? "swims" : "flies"}: ${prop === "span" ? `leave "span" out` : `give "pose": "run", or another pose`}`,
      prop,
    );
  }
  if (!runner && p.loose && (p.pose === "fly" || p.span !== undefined)) {
    const prop = p.span === undefined ? "pose" : "span";
    throw new RenderError(
      `loose feathers knit into no vane, and a wing of them never lifts a bird, as a dodo's never did: ${prop === "span" ? `leave "span" out` : `give "pose": "perch", or another pose`}`,
      prop,
    );
  }
  if (p.pose === "swim" && !p.flippers) {
    throw new RenderError(
      `"swim" draws a bird that dives and swims under water, as a penguin does on its flippers; one that dabbles, wades or only floats stays at the surface: give "flippers": true for one that dives, or another pose`,
      "pose",
    );
  }
  if (runner && p.pose === "rest") {
    throw new RenderError(
      `a bird on running legs rests lying down, not on one leg: give "pose": "lie"`,
      "pose",
    );
  }
  if ((p.pose === "run" || p.pose === "lie") && p.legs === "short") {
    throw new RenderError(
      `"${p.pose}" folds and swings legs that show: give "legs": "running" or "long", or another pose`,
      "pose",
    );
  }
  if (p.plumage.thigh !== undefined && !runner) {
    throw new RenderError(
      `"thigh" colors running legs' bare thighs, and a bird's others are feathered: give "legs": "running" too, or leave it out`,
      "plumage.thigh",
    );
  }
  if (
    p.stride !== 0 &&
    ["fly", "swim", "toboggan", "rest", "lie"].includes(p.pose)
  ) {
    throw new RenderError(
      `"stride" counts steps on the ground, and a bird ${p.pose === "rest" || p.pose === "lie" ? `${p.pose === "rest" ? "resting on one leg" : "lying down"} takes none` : `in the pose "${p.pose}" is off its feet`}: give "pose": "perch"${p.pose === "fly" || p.pose === "swim" ? `, or count wingbeats with "flap"` : ""}`,
      "stride",
    );
  }
  if (p.bob && (p.flippers || p.feet === "webbed")) {
    throw new RenderError(
      `a bird with webbed feet, a duck, a goose, a swan, a flamingo or a penguin, walks without bobbing its head: leave "bob" out, or name a bird that bobs, a pigeon, a chicken or a heron`,
      "bob",
    );
  }
  if (p.bob && (p.talons || p.beak === "hook" || p.beak === "pouched")) {
    throw new RenderError(
      `birds of prey, owls, parrots and pelicans walk without bobbing their heads: leave "bob" out, or name a bird that bobs, a pigeon, a chicken or a heron`,
      "bob",
    );
  }
  if (p.lay > 0 && ["fly", "swim", "toboggan", "run"].includes(p.pose)) {
    throw new RenderError(
      `a bird lays standing or sitting, on the ground or on its nest: give "pose": "perch", or "rest" or "lie" where it has them`,
      "lay",
    );
  }
  if (p.lay > 0 && p.sex === "male") {
    throw new RenderError(
      `this bird is drawn in the male's plumage, and a male lays no eggs: leave "lay" out, or name a species drawn as its hen (scene_library {"assets": "laying"})`,
      "lay",
    );
  }
  if (p.lay > 0 && p.young === undefined) {
    throw new RenderError(
      `this bird's eggs are not drawn, so it lays none here: name a species that lays (scene_library {"assets": "laying"}), or say what they look like, as {"young": {"egg": "#e8cfae", "down": "#f2d265"}}`,
      "lay",
    );
  }
  if (p.lay > 0 && p.face === "front") {
    throw new RenderError(
      `the oviduct runs back along the body to the vent under the tail, drawn from the side: give "face": "side"`,
      "lay",
    );
  }
  refuseNest(p);
  if (p.bob && p.stride !== 0 && p.face === "front") {
    throw new RenderError(
      `a bird facing you walks toward you, so its head's bob forward and back can't be seen: give "face": "side"`,
      "bob",
    );
  }
}

/** What a bird at its nest cannot do, and who has none here. */
function refuseNest(p: Props): void {
  if (!p.nest) {
    if (p.feed > 0) {
      throw new RenderError(
        `"feed" counts the nestlings fed in a nest, and none is drawn: give "nest": true too`,
        "feed",
      );
    }
    return;
  }
  if (p.nestlings === undefined) {
    throw new RenderError(
      p.young === undefined
        ? `this bird's nestlings are not drawn: leave "nest" out, name a species whose build has them (scene_library {"assets": "nestling"}), or say what they look like, as {"nestlings": {"skin": "#e0a08c", "gape": "#f2b03c"}}`
        : `this bird's chicks hatch downy and leave the nest to find their own food, so none is fed in it: leave "nest" out and give "stage": "chick", or name a species whose young are fed (scene_library {"assets": "nestling"})`,
      "nest",
    );
  }
  for (const [k, off] of [
    ["pose", p.pose === "perch"],
    ["stride", p.stride === 0],
    ["peck", p.peck === 0],
    ["flap", p.flap === 0],
    ["fan", p.fan === 0],
    ["lay", p.lay === 0],
    ["face", p.face === "side"],
  ] as const) {
    if (!off) {
      throw new RenderError(
        `a bird at its nest stands beside it, in profile, leaning in to feed its young: leave "${k}" out, or leave "nest" out`,
        k,
      );
    }
  }
}

/**
 * A strike of the beak as a share of a count: drawn back, below 0, then
 * thrown forward to 1 and back to rest.
 */
function struck(peck: number): number {
  const p = peck === 0 ? 0 : cycle(peck).phase;
  return p < 0.5
    ? -0.8 * smoothstep(p / 0.4)
    : p < 0.66
      ? lerp(-0.8, 1, smoothstep((p - 0.5) / 0.16))
      : 1 - smoothstep((p - 0.7) / 0.3);
}

function buildOf(p: Props): AvianBuild {
  const q = p.proportions;
  const mood = moodOf(p);
  refusals(p);
  const long = p.legs !== "short";
  const wings = p.wings ?? mood.wings;
  const crouch = p.crouch ?? mood.crouch;
  const build: AvianBuild = {
    along: BASE.along * q.length,
    across: BASE.across * q.girth,
    tilt: p.posture - 13 * struck(p.peck),
    head: BASE.head * q.head,
    // A wader's long legs stand the body twice as high.
    rise: BASE.rise * q.height * (long ? LONG_LEGS : 1),
    beak: p.beak,
    bill: BASE.bill * q.beak,
    face: p.face,
    ...(p.comb === undefined ? {} : { comb: named(p.comb, {}) }),
    ...(p.wattles === undefined ? {} : { wattles: named(p.wattles, {}) }),
    ...(p.tailUp === undefined ? {} : { tailUp: p.tailUp }),
    wing: BASE.wing * q.wing,
    tail: BASE.tail * q.tail,
    tailTip: p.tail,
    tufts: p.tufts,
    iris: p.iris ?? null,
    brow: p.brow,
    talons: p.talons,
    markings: p.markings,
    plumage: plumageFrom(p.plumage.back ?? p.color, p.plumage),
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    pose: p.pose,
    amount: p.amount,
    from: null,
    wings,
    flap: p.flap,
    ...(p.lift === undefined ? {} : { lift: p.lift }),
    ...(p.upstroke === undefined ? {} : { upstroke: p.upstroke }),
    mouth: p.mouth ?? mood.mouth,
    eyes: p.eyes,
    headTip: (p.head ?? mood.head) + 9 * struck(p.peck),
    neck: p.neck ?? mood.neck,
    perch: p.perch,
    facing: p.facing,
    ...(p.legs === "short" ? {} : { legs: p.legs }),
    ...(p.feet === "perching" ? {} : { feet: p.feet }),
    ...(p.loose ? { loose: true } : {}),
    ...(p.lashes ? { lashes: true } : {}),
    ...(q.eye === 1 ? {} : { eye: q.eye }),
    ...(q.skull === 1 ? {} : { skull: q.skull }),
    ...(p.flippers ? { flippers: true } : {}),
    ...(q.neck > 1 ? { longNeck: q.neck } : {}),
    ...(p.retract ? { retract: true } : {}),
    ...(crouch === 0 ? {} : { crouch }),
    ...(p.stride === 0 ? {} : { stride: p.stride }),
    ...(p.bones ? { bones: true } : {}),
    ...(p.feathers ? { feathers: true } : {}),
    ...(p.lay === 0
      ? {}
      : {
          lay: p.lay,
          ...(p.young === undefined
            ? {}
            : { eggColor: named(p.young.egg, {}) }),
        }),
    ...(p.remiges === undefined ? {} : { remiges: p.remiges }),
    ...(p.fan === 0 ? {} : { fan: p.fan }),
    ...(stageNumber(p.stage) >= 3 || p.young === undefined
      ? {}
      : {
          stage: stageNumber(p.stage),
          ...(p.incubation === undefined ? {} : { incubation: p.incubation }),
          young: {
            egg: named(p.young.egg, {}),
            down: named(p.young.down, {}),
            ...(p.young.cap === undefined
              ? {}
              : { cap: named(p.young.cap, {}) }),
          },
        }),
  };
  const built = p.span === undefined ? build : spanned(build, p.span);
  if (p.nest && p.nestlings !== undefined) {
    return {
      ...built,
      pose: "peck",
      amount: leanOf(p.feed),
      mouth: releaseOf(p.feed),
      nest: {
        feed: p.feed,
        skin: named(p.nestlings.skin, {}),
        gape: named(p.nestlings.gape, {}),
      },
    };
  }
  if (!p.bob) {
    return built;
  }
  // The pace is a share of its width, so moving it along by that share
  // each step keeps its planted foot and its held head still.
  const [x0, , x1] = avianBounds(built);
  return { ...built, bob: BOB.pace * (x1 - x0) };
}

/**
 * A build whose open wings reach as far as its wingspan says: half the
 * span less the body's half-breadth, both measured against the bird's
 * length from bill tip to tail tip, its neck out ahead as in flight.
 */
function spanned(b: AvianBuild, span: number): AvianBuild {
  const r = solve({
    ...b,
    pose: "fly",
    amount: 1,
    from: null,
    face: "side",
    retract: false,
    neck: 0,
    headTip: 0,
    crouch: 0,
  });
  const tail = add(r.rump, turn([b.tail, 0], r.tilt + 194 - (b.tailUp ?? 0)));
  const tip = beakTip(r);
  const length = Math.hypot(tip[0] - tail[0], tip[1] - tail[1]);
  return { ...b, reach: Math.max(b.wing, (span * length) / 2 - b.across) };
}

/** How much higher long legs stand the body than short ones. */
const LONG_LEGS = 2.2;

export const Avian = component({
  describe:
    'A bird. Built from its parts, in profile: asset names a species, a ready build, as scene_library {"assets": "…"} finds them; the props given beside it change its build. face: side, or front (a facial disc and both eyes turned to you, the beak pointing down, feet apart, whichever way its body faces); beak: short, hook, long, flat, bent (a filter bill, bent down at the middle), cone (a seed-cracker\'s), pouched (its pouch fills as the mouth opens); tail: notched, square, pointed, plumes (loose, drooping), fan or train (fan, 0 to 1, raises either in a wheel, the train one of eyes); tufts: true (ear tufts on a front face, a crest on a side one); comb: a color for a comb and wattles (wattles: them alone); tailUp: degrees the tail is carried up; iris: a color, for a great round eye; brow (shading the eye) and talons (hooked claws): true; markings: none, bars, spots on the breast. legs: short, long (a wader\'s, bending backward at the ankle), or running (an ostrich\'s: stout, the thighs bare; it never flies); feet: perching, webbed, twotoed (a runner\'s); loose: true (soft feathers, wings of plumes; it never flies); lashes: true; flippers: true (stiff, narrow wings, a penguin\'s); span: wingspan over length, bill to tail, as references give both, sets how far open wings reach in flight. posture: degrees the body leans up when perched (26, to 80 nearly upright). proportions scales length, girth, head, skull (its length), beak, wing, tail and height (legs) from 1, eye, and neck from 1 to a long S (20); retract: true folds a long neck back in flight. color is its back and wings; plumage gives breast, face, legs, beak, tail and wing colors, each taken from the back unless given, and cheek (pale under a dark hood, parted by a dark stripe from the eye, a falcon\'s), throat (a hummingbird\'s gorget), collar (a ring at the neck, a drake mallard\'s), neck, ear (a patch behind the eye), eyeRing, stripe (from the beak round the eye to the throat), crown (from the beak over the eye to the nape), band (across the breast), primaries (the flight feathers), secondaries (the inner ones, where they are another color), mandible (the lower), billTip, vent (under the tail), nape, shoulder and bars (on the folded wing), knob (on the beak) and thigh (running legs\' bare ones); outline: a color for a cartoon line, heavy round the bird and thin inside; without one, figures are flat, parts told apart by tone: use it sparingly, to stand a figure off a busy picture. pose: perch, peck (feeding, at the ground or the water), fly, swim (underwater, flippers only), rest (on one leg), toboggan (on the belly, flippers only), run and lie (on the belly, the neck along the ground), on long or running legs; amount (0 to 1) carries it in. mood: calm, alert, stalking, display; crouch (0 to 1) lowers it. peck counts strikes of a perched bird\'s beak. stride counts steps (animate a param from 0 to 3 for three), a bird on short legs rocking side to side, its wings swinging out. bob: true walks it bobbing its head, as a species whose kind does walks with stride, never on webbed feet or talons: each step, the head holds still against the ground as the body walks on under it, then thrusts forward ahead of it; a step carries it 0.14 of its width, so move it along that far a step and its planted foot and its held head stay where they are. wings (0 folded to 1 raised) and flap (count wingbeats: animate a param from 0 to 3 for three; in flight each goes down, then up with the wing partly folded) move the wings; lift (a count, with pose fly; animate it with flap) draws below the bird a lens on its wing cut across where a line marks it, and the air past it: lines of parcels let go together, a line a count, those over the top reaching the trailing edge first; streamlines turned down behind (downwash); pressure lower above, higher below; the lift, tilting forward on the downstroke (thrust), small on the upstroke (upstroke, a species gives: its share of the lift); and arrows for the way it flies, the air meeting the wing and the stroke; mouth (0 to 1) opens the beak; eyes (1 open, 0 shut); head tips the head up by degrees; neck (0 to 1) stretches it, as in a gulp; each given wins over the mood\'s. perch: true draws a branch under its feet. stage: egg, hatching, chick or adult (the default), or a number 0 to 3, for a bird whose young are drawn: animate it, or set a stage name over a few seconds: the chick chips round the blunt end of the egg with its egg tooth, pushes the end off, climbs out and grows up; egg and chick are drawn larger than beside the adult. young, which a species that has it gives, colors them: egg, down and cap (the crown and back). incubation (0 laid to 1 hatching, 21 days for a chicken), with stage egg, draws the egg cut open along its length, framed on itself: the shell, its membranes parted round the air cell at the blunt end, which grows; the white, and the yolk hung in it by the twisted chalazae, its germinal disc on top; from the second day the embryo on the yolk, a web of vessels spreading over it; the embryo grows on the yolk, downy from the tenth day, takes in the white (not drawn from the fifteenth day, when what is left lies under it), and from the eleventh comes into the hatching position: by the eighteenth it fills the egg but for the air cell, its neck bent down from its back to its head, tucked under its right wing with the beak toward the air cell, its legs drawn up under its head, the yolk sac outside at its belly until it draws it in on the nineteenth and twentieth days. A part is drawn only on the days it is there, so label it then. bones: true draws the leg\'s bones through the feathers, the femur and the knee inside the body above the ankle. sex: male marks a bird drawn in plumage only the male has. lay (0 to 1), for a hen whose young are given, forms an egg and lays it, drawn through the body: the yolk leaves the left ovary, the only one that works, the oviduct\'s infundibulum takes it in, the magnum adds the white, the isthmus the membranes, the shell gland the shell over most of a day, and it leaves by the vent under the tail; lay runs by the hours, so the egg lingers in the shell gland as it does. feathers: true draws the wings feather by feather, open or folded: primaries from the hand, secondaries from the forearm\'s ulna, the coverts over their roots and the alula at the wrist; with bones, the arm\'s bones too (humerus, radius, ulna, hand). remiges: {primaries, secondaries}, how many of each a wing has (10 and 10 unless its species gives them). nest: true stands it at its nest, for a species whose nestlings are given, three naked young gaping and begging; feed (0 to 3) counts the young fed, the parent handing each a worm, whose mouth then shuts. nestlings, which a species that has them gives, colors them: skin and gape (the inside of the mouth). facing: right or left. Anchors: beak (its tip), mouth, eye, head (its top), wing, tail (its tip, or on its wheel), feet, belly, neck (its middle) on a long neck, knee with bones, and with lift its parts and leadingEdge and trailingEdge. Keyed parts include head, beak, eye, wing, tail, body, breast, leg, and as built neck, ankle, knee and femur (with bones), web, earPatch, eyeRing, stripe, crown, band, primaries, secondaries, coverts and alula (with feathers), ovary, oviduct, infundibulum, magnum, isthmus, shellGland, vagina and egg (with lay), lens, cutLine, flight, oncoming, wingMotion, wingSection, streamlines, parcels, lowPressure, highPressure, downwash and lift (with lift), nest, chick, gape and food (with nest; chick is every nestling, and gape every mouth open now, so there is none once all are fed); of the young, egg, crack, eggTooth, shell, shellEnd, chick; cut open with incubation, shell, membrane, airCell, white, chalazae, yolk, germinalDisc, vessels, embryo. An invisible path keyed "gullet" runs from the mouth to the belly, so {"along": "bird.gullet", "param": "s", "orient": true} swallows prey head first.',
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["pose", "amount", "stage"],
  render: (p: Props, ctx) => drawAvian(buildIn(p, ctx), "bird", "Avian", true),
  anchors: (p: Props, ctx) => avianAnchors(buildIn(p, ctx)),
  absent: (p: Props): Record<string, string> => {
    const at = stageNumber(p.stage);
    return {
      // Laying draws its own egg, yolk, white and membrane.
      ...(p.lay > 0 ? {} : eggAbsent(p.incubation, at)),
      ...(p.bones ? {} : { knee: KNEE_HIDDEN, femur: KNEE_HIDDEN }),
      ...featherless(p),
      ...(p.lift === undefined
        ? Object.fromEntries(
            LIFT_PARTS.map((k) => [
              k,
              `${LIFT_NAMES[k]} is drawn only with the lens of air below a flying bird: give "pose": "fly" and "lift" (lines of air let go past its wing, counted)`,
            ]),
          )
        : (p.flap ?? 0) === 0
          ? {
              wingMotion: `the arrow of the wing's stroke is drawn only while the bird flaps: give "flap" (wingbeats, counted); gliding, the wing does not move up or down`,
            }
          : {}),
      ...(at < 1.7
        ? Object.fromEntries(
            [
              "beak",
              "mouth",
              "eye",
              "head",
              "wing",
              "tail",
              "feet",
              "belly",
              "neck",
            ].map((k) => [
              k,
              `the chick is in its egg or coming out of it, so its ${k} has no point yet: it has one from "stage": "chick" (2), and stage is ${Math.round(at * 100) / 100} here`,
            ]),
          )
        : {}),
    };
  },
  bounds: (p: Props) => avianBounds(buildOf(p)),
});

/** What is inside an egg, and why it is not drawn now. */
function eggAbsent(
  incubation: number | undefined,
  stage: number,
): Record<string, string> {
  if (incubation !== undefined) {
    return eggUnseen(incubation);
  }
  return Object.fromEntries(
    EGG_INSIDE.map((k) => [
      k,
      stage === 0
        ? `it is inside the egg: give "incubation" (0 laid to 1 hatching) to draw the egg cut open`
        : `it is inside the egg: give "stage": "egg" and "incubation" (0 laid to 1 hatching) to draw the egg cut open`,
    ]),
  );
}

/**
 * The parts drawn only in some states, at a nest, laying, or feather by
 * feather, and why each is not drawn now.
 */
function featherless(p: Props): Record<string, string> {
  const out: Record<string, string> = {};
  if (!p.nest) {
    // Its own gape shows in its open beak.
    const own = (p.mouth ?? moodOf(p).mouth) > 0.02;
    const names = [
      ...NESTED,
      ...(p.young === undefined ? ["chick"] : []),
      ...(own ? [] : ["gape"]),
    ];
    for (const k of names) {
      if (k === "gape") {
        out[k] =
          `the gape shows only in an open beak: give "mouth" (0 to 1) for this bird's own${p.nestlings === undefined ? "" : `, or "nest": true for its nestlings'`}`;
        continue;
      }
      out[k] =
        p.nestlings === undefined
          ? `this bird's nestlings are not drawn: name a species whose build has them (scene_library {"assets": "nestling"})`
          : `the ${k === "chick" ? "nestling" : k} is drawn only at the nest: give "nest": true, and "feed" (0 to 3) for how many of the young are fed`;
    }
  }
  if (p.nest && !anyGape(p.feed)) {
    out["gape"] =
      `all three nestlings are fed and have shut their mouths: one gapes while "feed" is 2.75 or less`;
  }
  if (p.nest && !hasWorm(p.feed)) {
    out["food"] =
      `the last worm is swallowed: the parent has one while "feed" is 2.6 or less`;
  }
  if (p.lay === 0) {
    for (const k of LAYING) {
      out[k] =
        `the ${k === "ovary" ? "ovary is" : k === "oviduct" ? "oviduct is" : `oviduct's ${k} is`} drawn only as the bird lays: give "lay" (0 to 1), and an egg forms on its way down`;
    }
  }
  if (p.flippers || p.loose) {
    return out;
  }
  if (!p.feathers) {
    const say = (what: string): string =>
      `the ${what} are drawn only with the wing feather by feather: give "feathers": true`;
    out["coverts"] = say("coverts over the flight feathers' roots");
    out["alula"] = say("alula's feathers, on the thumb,");
    if (
      p.plumage.primaries === undefined &&
      p.plumage.secondaries === undefined
    ) {
      out["primaries"] = say(
        "flight feathers of this bird, one color with its wing,",
      );
      out["secondaries"] = out["primaries"];
    }
  }
  if (!p.feathers || !p.bones) {
    for (const k of ["humerus", "radius", "ulna", "hand"]) {
      out[k] =
        `the wing's bones show through its feathers with "feathers": true and "bones": true together${p.feathers ? `: give "bones": true` : p.bones ? `: give "feathers": true` : ""}`;
    }
  }
  return out;
}

/** The parts drawn only at a nest. */
const NESTED = ["nest", "food"];

/** The parts drawn only as a bird lays. */
const LAYING = [
  "ovary",
  "oviduct",
  "infundibulum",
  "magnum",
  "isthmus",
  "shellGland",
  "vagina",
];

/** Why a bird's knee is not drawn, and how to draw it. */
const KNEE_HIDDEN = `a bird's knee and femur are inside its body, under the feathers; the joint that shows partway down the leg, bending back, is its ankle ("ankle" on a long leg): give "bones": true to draw the leg's bones through the feathers`;
