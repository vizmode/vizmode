/**
 * Person: a simple, friendly figure with named joints and a face that
 * shows a mood, for explainers about people and how they feel.
 *
 * The figure is the biped body plan dressed (biped.ts): the same
 * skeleton Rig's "biped" plan poses, solved by the same code
 * (skeleton.ts). Each limb is two bones that turn about their joints,
 * and the upper body turns about the hips, so a pose is a set of joint
 * angles. Presets give the common ones, `amount` lets a param carry
 * the figure from standing into one, `joints` adds degrees on top, so
 * any joint can be driven by a param directly, `reach` bends a limb so
 * its hand or foot lands on a point, and `stride` counts the steps of
 * a walk. Each segment is drawn upright in its own frame and turned
 * into place, and while a set changes the pose the joints turn from
 * where they were, so an arm swings round its shoulder instead of
 * shrinking across.
 *
 * Feet stay on the ground: the hips settle to whatever height the legs
 * reach down to, so a sitting figure sinks rather than floating, and
 * the layout box is the standing figure's, fixed, so a waving arm never
 * moves the neighbors.
 *
 * It is drawn as flat illustration draws a figure, without an outline
 * round each part: the near arm and hand carry a little more light than
 * the body, the far arm and leg a step less, and the neck sits in the
 * head's shade (anatomy.ts). Dark hair is lit along its crown so the
 * head's top shows on the dark ground. `outline` asks for a cartoon's
 * line instead: heavy round the figure, thin where parts cross.
 *
 * The figure keeps its true colors in a light theme (`trueColor`):
 * restated, a light skin tone turned tan and dark eyes turned white.
 */

import type { Age, Aging } from "./aging.ts";
import type { Tones } from "./anatomy.ts";
import {
  INTERIOR,
  inkOn,
  isDark,
  litBand,
  painted,
  silhouette,
  tonesOf,
} from "./anatomy.ts";
import {
  MOST_YEARS,
  ageBetween,
  aging,
  stoopJoints,
  stoopShort,
} from "./aging.ts";
import type { BipedBuild, BipedPose, Facing, Foreshortened } from "./biped.ts";
import {
  BIPED_EFFECTORS,
  FRONT,
  JOINTS,
  JOINT_BONES,
  POSES,
  bipedGround,
  bipedSkeleton,
  bipedStride,
  headCenter,
  lengthsOf,
  poseFor,
  standingHeight,
} from "./biped.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element, Opts } from "./draw.ts";
import {
  circle,
  curve,
  edgeOf,
  named,
  ellipse,
  mix,
  group,
  line,
  path,
  rect,
  text,
  turn,
} from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { radial } from "./gradient.ts";
import { smoothstep } from "./kit.ts";
import * as P from "./path.ts";
import {
  checkReaches,
  reachPoints,
  reachProp,
  turning,
  warnMisses,
} from "./posing.ts";
import type { Miss, Placed, Skeleton, Solved } from "./skeleton.ts";
import { forward, posed, solve, wrapDegrees } from "./skeleton.ts";
import { suggest } from "./suggest.ts";
import * as libm from "./libm.ts";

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

/** The width of a lock drawn in gray hair; a silver streak is wider. */
const LOCK = 0.028;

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

const props = z.object({
  pose: z.string().default("stand"),
  /** How far from standing into the pose, 0 to 1. */
  amount: z.number().default(1),
  /** Degrees added to the pose's joints. */
  joints: z.record(z.string(), z.number()).default({}),
  /** Hands and feet put on points, the limb bending to reach. */
  reach: reachProp,
  /** Steps of a walk, counted: 1 is a stride of both legs. */
  stride: z.number().default(0),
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
  /** Years, or "adult" or "child" as before. */
  age: z
    .union([z.enum(["adult", "child"]), z.number()], {
      error: `"age" is years, such as 8, 45 or 80, or "adult" or "child"`,
    })
    .default("adult"),
  /** A name under the feet. */
  label: z.string().optional(),
  /** The name's size. */
  labelSize: z.number().positive().default(0.3),
  /** A cartoon's line in this color: heavy round the figure, thin inside. */
  outline: z.string().optional(),
});

type Props = z.infer<typeof props>;

/** Checks the names a person's props give, in words for the author. */
function checked(p: Props): { pose: BipedPose; face: Face } {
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
  checkReaches(p.reach, REACHES, "Person");
  if (
    typeof p.age === "number" &&
    !(Number.isFinite(p.age) && p.age >= 0 && p.age <= MOST_YEARS)
  ) {
    throw new RenderError(
      `"age" is ${p.age}; give years from 0 to ${MOST_YEARS}, such as 8, 45 or 80, or "adult" or "child"`,
      "age",
    );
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

/** The points a reach moves: each hand and foot. */
const REACHES = Object.keys(BIPED_EFFECTORS);

/** A limb, solved: where its joints are and which way its segments point. */
interface Limb {
  /** Picture side: -1 left, 1 right. */
  readonly side: -1 | 1;
  readonly root: Vec;
  readonly mid: Vec;
  readonly end: Vec;
  /**
   * The two segments' turns from hanging down, degrees counter-clockwise,
   * as the joints sum them.
   */
  readonly a1: number;
  readonly a2: number;
  /** Drawn lengths of the two segments. */
  readonly l1: number;
  readonly l2: number;
}

interface Rig {
  readonly build: BipedBuild;
  /** What its age does to it: the build above, and the signs of years. */
  readonly aging: Aging;
  readonly facing: Facing;
  /** -1 facing left, 1 right, 0 the viewer. */
  readonly dir: number;
  readonly ground: number;
  readonly pelvis: Vec;
  /** The whole body's turn about its hips: on its back, 90. */
  readonly tilt: number;
  /** The torso's turn, the whole body's included. */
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
  /** Each reach that stops short of its point, as the props ask. */
  readonly misses?: readonly Miss[];
  /** How wide it is drawn while it turns round: 1 at rest. */
  readonly squash: number;
}

function add(a: Vec, b: Vec): Vec {
  return [a[0] + b[0], a[1] + b[1]];
}

/** The walk's offsets for a facing, mirrored for the left as a pose is. */
function strideFor(count: number, facing: Facing): Record<string, number> {
  const right = bipedStride(count, facing === "front" ? "front" : "right");
  if (facing !== "left") {
    return right;
  }
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(right)) {
    const swapped = k.endsWith("L")
      ? `${k.slice(0, -1)}R`
      : k.endsWith("R")
        ? `${k.slice(0, -1)}L`
        : k;
    out[swapped] = k === "torso" || k === "head" ? -v : v;
  }
  return out;
}

/** A figure's skeleton and where the solve put its bones. */
interface Solve {
  readonly skeleton: Skeleton;
  readonly solved: Solved;
  readonly short: Foreshortened;
}

/** Each of two sets of lengths, `t` of the way from the first. */
function mixLengths(
  a: Foreshortened,
  c: Foreshortened,
  t: number,
): Foreshortened {
  const m = (x: number, y: number): number => x + t * (y - x);
  return {
    upperL: m(a.upperL, c.upperL),
    upperR: m(a.upperR, c.upperR),
    thighL: m(a.thighL, c.thighL),
    thighR: m(a.thighR, c.thighR),
    shinL: m(a.shinL, c.shinL),
    shinR: m(a.shinR, c.shinR),
  };
}

/**
 * How far a figure must rise for its body to rest on the ground rather
 * than sink through it: its torso, its head and its knees as drawn. Its
 * feet stand on the ground by the skeleton's own settling, and its arms
 * go where a pose or a reach sends them, so neither lifts it. Standing,
 * sitting or walking, nothing but the feet comes near the ground; lying,
 * kneeling or crouching, the body comes down onto it.
 */
function restLift(
  b: BipedBuild,
  facing: Facing,
  placed: ReadonlyMap<string, Placed>,
): number {
  const ground = bipedGround(b).y;
  const torso = placed.get("torso")!;
  const head = placed.get("head")!;
  // The torso's rounded box as drawn: the lowest of its corners' round
  // ends, turned with it.
  const w = b.torsoW * (facing === "front" ? 1 : 0.82);
  const h = b.shoulders + b.torsoLow + 0.04;
  const round = w * 0.28;
  const lean = torso.angle - 90;
  const middle = add(
    torso.root,
    turn([0, (b.shoulders + 0.04 - b.torsoLow) / 2], lean),
  );
  let low = Infinity;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const c = add(
        middle,
        turn([sx * (w / 2 - round), sy * (h / 2 - round)], lean),
      );
      low = Math.min(low, c[1] - round);
    }
  }
  low = Math.min(low, headCenter(b, head.root, head.angle)[1] - b.r);
  for (const thigh of ["thighL", "thighR"]) {
    low = Math.min(low, placed.get(thigh)!.end[1] - b.legW / 2);
  }
  // A shin laid along the ground, as a kneeling one is, rests on it
  // too; one standing up ends in a shoe, which stands on its sole.
  for (const shin of ["shinL", "shinR"]) {
    const at = placed.get(shin)!;
    if (Math.abs(wrapDegrees(at.angle + 90)) > 50) {
      low = Math.min(low, at.end[1] - b.legW / 2);
    }
  }
  return Math.max(0, ground - low);
}

/** A solve raised, if need be, so its body rests on the ground. */
function lifted(
  skeleton: Skeleton,
  s: Solved,
  b: BipedBuild,
  facing: Facing,
): Solved {
  const dy = restLift(b, facing, s.bones);
  if (dy === 0) {
    return s;
  }
  const origin: Vec = [s.origin[0], s.origin[1] + dy];
  return {
    ...s,
    origin,
    bones: forward(skeleton.bones, s.offsets, origin),
  };
}

/** Solves the figure's skeleton for its props, each reach at its point. */
function solveFigure(p: Props, targets: Readonly<Record<string, Vec>>): Solve {
  const { pose } = checked(p);
  const age = aging(p.age);
  const b = age.build;
  const t = p.amount;
  const stand = poseFor("stand", p.facing);
  const short = stooped(
    mixLengths(lengthsOf(stand), lengthsOf(pose), t),
    stoopShort(age.stoop, p.facing),
  );
  const skeleton = bipedSkeleton(b, p.facing, short);
  const joints = posed(
    stand.joints,
    pose.joints,
    t,
    withStoop(p.joints, stoopJoints(age.stoop, p.facing, p.pose, t)),
  );
  const gait = strideFor(p.stride, p.facing);
  const offsets: Record<string, number> = {};
  for (const [j, name] of Object.entries(JOINT_BONES)) {
    offsets[name] = (joints[j] ?? 0) + (gait[name] ?? 0);
  }
  const reach: Record<string, { to: Vec }> = {};
  for (const [k, to] of Object.entries(targets)) {
    reach[k] = { to };
  }
  const solved = lifted(
    skeleton,
    solve(skeleton, offsets, { ground: bipedGround(b), reach }),
    b,
    p.facing,
  );
  return { skeleton, solved, short };
}

/** Thighs foreshortened by `k` more, as knees that give facing the viewer. */
function stooped(short: Foreshortened, k: number): Foreshortened {
  return k === 1
    ? short
    : { ...short, thighL: short.thighL * k, thighR: short.thighR * k };
}

/** Degrees given on the joints, with a stoop's added. */
function withStoop(
  joints: Readonly<Record<string, number>>,
  stoop: Readonly<Record<string, number>>,
): Readonly<Record<string, number>> {
  if (Object.keys(stoop).length === 0) {
    return joints;
  }
  const out: Record<string, number> = { ...joints };
  for (const [k, v] of Object.entries(stoop)) {
    out[k] = (out[k] ?? 0) + v;
  }
  return out;
}

/** Where a set is moving a figure from, for `rig`. */
interface Was {
  readonly from: Props;
  readonly targets: Readonly<Record<string, Vec>>;
  readonly t: number;
}

/**
 * Solves the figure's joints for its props. While a set moves its
 * pose, joints or reach, its joints turn from where they were rather
 * than its drawing morphing, so a limb swings about its joint and
 * stays joined; and it is settled on the ground at every step, so its
 * feet never sink through the ground nor its body float as it sits or
 * lies down.
 */
export function rig(
  p: Props,
  targets: Readonly<Record<string, Vec>> = {},
  was?: Was,
): Rig {
  const age = aging(p.age);
  const b = age.build;
  const now = solveFigure(p, targets);
  let solved = now.solved;
  // A set that changes the age has blended it before it gets here, so
  // both ends are solved at the age it has reached (figureIn).
  if (was !== undefined && was.from.facing === p.facing) {
    const before = solveFigure(was.from, was.targets);
    const skeleton = bipedSkeleton(
      b,
      p.facing,
      mixLengths(before.short, now.short, was.t),
    );
    const offsets: Record<string, number> = {};
    for (const bone of skeleton.bones) {
      const x = before.solved.offsets[bone.name] ?? 0;
      const y = now.solved.offsets[bone.name] ?? 0;
      offsets[bone.name] = x + (y - x) * was.t;
    }
    solved = lifted(
      skeleton,
      solve(skeleton, offsets, { ground: bipedGround(b) }),
      b,
      p.facing,
    );
  }
  const o = solved.offsets;
  const at = (name: string): Placed => solved.bones.get(name)!;
  const tilt = o.hips ?? 0;
  const lean = tilt + o.torso!;
  const limb = (
    side: -1 | 1,
    upper: string,
    lower: string,
    base: number,
  ): Limb => {
    const u = at(upper);
    const l = at(lower);
    const a1 = base + side * o[upper]!;
    return {
      side,
      root: u.root,
      mid: u.end,
      end: l.end,
      a1,
      a2: a1 + side * o[lower]!,
      l1: u.length,
      l2: l.length,
    };
  };
  const side = p.facing !== "front";
  return {
    build: b,
    aging: age,
    facing: p.facing,
    dir: p.facing === "right" ? 1 : p.facing === "left" ? -1 : 0,
    ground: bipedGround(b).y,
    pelvis: at("hips").root,
    tilt,
    lean,
    neck: at("torso").end,
    headCenter: headCenter(b, at("head").root, at("head").angle),
    headTurn: lean + o.head!,
    armL: limb(-1, "upperArmL", "forearmL", lean),
    armR: limb(1, "upperArmR", "forearmR", lean),
    legL: limb(-1, "thighL", "shinL", tilt),
    legR: limb(1, "thighR", "shinR", tilt),
    torsoW: b.torsoW * (side ? 0.82 : 1),
    ...(now.solved.misses === undefined ? {} : { misses: now.solved.misses }),
    squash: 1,
  };
}

// ----- Drawing ------------------------------------------------------------

/**
 * One segment of a limb: a thick, round-ended stroke drawn upright from
 * its joint and turned into place. Given an outline, two of these per
 * segment, the line under the fill, draw a limb with an edge.
 */
function segment(
  key: string,
  at: Vec,
  rotate: number,
  length: number,
  width: number,
  color: string,
  /** A pen's width added, which no scale widens: an outline's. */
  pen = 0,
): Element {
  return line([0, 0], [0, -length], {
    key,
    at,
    rotate,
    width,
    color,
    ...(pen === 0 ? {} : { pen }),
  });
}

/**
 * A limb: both segments, then what it ends in. Given an outline, its
 * thin line goes under both segments, so none shows at the joint.
 */
function drawLimb(
  name: string,
  l: Limb,
  width: number,
  fill: string,
  parts: readonly [string, string],
  end: Element,
  outline: string | undefined,
): Element {
  const [p1, p2] = parts;
  const edges =
    outline === undefined
      ? []
      : [
          segment(`${p1}Edge`, l.root, l.a1, l.l1, width, outline, INTERIOR),
          segment(`${p2}Edge`, l.mid, l.a2, l.l2, width, outline, INTERIOR),
        ];
  return group({ key: name }, [
    ...edges,
    segment(p1, l.root, l.a1, l.l1, width, fill),
    segment(p2, l.mid, l.a2, l.l2, width, fill),
    end,
  ]);
}

/** The color hair grays toward, and the white it ends at. */
const GRAY_HAIR = HAIR.gray!;
const WHITE_HAIR = HAIR.white!;

/** Hair of a color, grayed and whitened as the years have. */
function grayed(color: string, a: Aging): string {
  const gray = a.gray === 0 ? color : mix(color, GRAY_HAIR, a.gray);
  return a.white === 0 ? gray : mix(gray, WHITE_HAIR, a.white);
}

function hairShape(
  style: Props["hair"],
  r: number,
  dir: number,
  tones: Tones,
  outline: string | undefined,
  age: Aging,
): { back: Element[]; front: Element[] } {
  if (style === "none") {
    return { back: [], front: [] };
  }
  const paint = painted(outline);
  const k = r / 0.34;
  const color = tones.base;
  const o = paint(color);
  // What hangs behind the head is a step into shade.
  const behind = paint(tones.shade);
  // Turned to one side, the hair over the face's side of the head
  // hides in dark hair but shows once it grays: a lock hooked down
  // past the brow, long hair wrapped under the chin. As it grays, the
  // hair there draws back, so it frames the face rather than ringing
  // it. Facing the viewer, nothing moves.
  const tidy = dir === 0 ? 0 : age.temples;
  // The cap: over the top of the head, from one temple to the other,
  // with a fringe across the forehead. Turned away from the way the
  // figure faces, so the face shows.
  const a0 = -12 + (dir > 0 ? 44 * tidy : 0);
  const a1 = 192 - (dir < 0 ? 44 * tidy : 0);
  const cap: Vec[] = [];
  for (let i = 0; i <= 12; i++) {
    const a = ((a0 + ((a1 - a0) * i) / 12) * Math.PI) / 180;
    cap.push([1.08 * r * libm.cos(a), 1.08 * r * libm.sin(a)]);
  }
  // Back from the left temple to the right, along the hairline, which
  // climbs with the years, most in the middle.
  const up = age.recede * r;
  // The hairline's end on the face's side climbs above the brow.
  const temple = (x: number, y: number): Vec => [
    x + (Math.sign(x) * 0.7 * r - x) * tidy,
    y + (0.62 * r - y) * tidy,
  ];
  const fringe: Vec[] = [
    dir < 0
      ? temple(-0.9 * r, 0.2 * r + 0.1 * up)
      : [-0.9 * r, 0.2 * r + 0.1 * up],
    [-0.55 * r, 0.5 * r + 0.2 * up],
    [-0.1 * r, 0.42 * r + 0.24 * up],
    [0.35 * r, 0.56 * r + 0.2 * up],
    dir > 0
      ? temple(0.9 * r, 0.22 * r + 0.1 * up)
      : [0.9 * r, 0.22 * r + 0.1 * up],
  ];
  const shift = -dir * 0.08 * k;
  // Gray comes in at the temples first. Facing the viewer the cap
  // lightens out from the crown, most at its sides, where it meets the
  // face; turned, a gradient would read as a shine, so streaks of
  // silver run back along the side of the head instead (below).
  const silver = mix(color, WHITE_HAIR, 0.85 * age.temples);
  const capFill: Opts =
    age.temples === 0 || dir !== 0
      ? o
      : {
          ...o,
          fill: radial([0, 0.95 * r], 1.2 * r, [
            [0, color],
            [0.4, color],
            [0.92, silver],
          ]),
        };
  const capAt: Vec = [shift, 0.02 * k];
  const capPath = curve([...cap, ...fringe], {
    key: "hairCap",
    closed: true,
    at: capAt,
    rotate: dir * 8,
    ...capFill,
  });
  // Dark hair is lit along its crown, so the head's top shows on the
  // dark ground, as a sheen on a light one. An outline, given, does
  // that instead.
  const sheen =
    outline === undefined && isDark(color)
      ? [
          litBand(
            "hairLight",
            "hairCap",
            P.smooth([...cap, ...fringe], true),
            { at: capAt, rotate: dir * 8 },
            tones,
            0.3 * r,
            dir * 8,
          ),
        ]
      : [];
  // Gray hair turned to one side keeps the look of hair, not of a
  // cap: a few locks drawn in it, from the crown back.
  const strands = dir !== 0 && age.gray > 0;
  const lock = (
    key: string,
    pts: readonly Vec[],
    at: Vec,
    rotate = 0,
    look: Opts = { color: inkOn(color), width: LOCK, opacity: 0.55 * age.gray },
  ) =>
    curve(
      pts.map(([x, y]): Vec => [dir * x * r, y * r]),
      { key, at, rotate, ...look },
    );
  // Turned, the temples gray as streaks back from the hairline, which
  // fade into the rest as all of it grays.
  const streak = dir === 0 ? 0 : age.temples * (1 - age.gray);
  const streaks =
    streak === 0
      ? []
      : (
          [
            [
              [-0.2, 0.6],
              [-0.52, 0.56],
              [-0.8, 0.34],
            ],
            [
              [-0.3, 0.74],
              [-0.62, 0.67],
              [-0.9, 0.48],
            ],
          ] satisfies Vec[][]
        ).map((pts, i) =>
          lock(`temple${i + 1}`, pts, capAt, dir * 8, {
            color: mix(color, WHITE_HAIR, 0.62),
            width: LOCK * 1.375,
            opacity: streak,
          }),
        );
  const capLocks = [
    ...streaks,
    ...(strands
      ? [
          lock(
            "strand1",
            [
              [0.55, 0.8],
              [0.05, 0.97],
              [-0.5, 0.82],
              [-0.85, 0.45],
            ],
            capAt,
            dir * 8,
          ),
          lock(
            "strand2",
            [
              [0.25, 0.62],
              [-0.25, 0.72],
              [-0.68, 0.35],
            ],
            capAt,
            dir * 8,
          ),
        ]
      : []),
  ];
  if (style === "short") {
    return { back: [], front: [capPath, ...sheen, ...capLocks] };
  }
  if (style === "long") {
    const backAt: Vec = [shift * 1.5 - dir * 0.3 * r * tidy, -0.25 * r];
    const back = rect((2.3 - 0.6 * tidy) * r, 1.9 * r, {
      key: "hairBack",
      radius: 0.9 * r,
      at: backAt,
      // Lightening out from the same crown as the cap, so the two read
      // as one head of hair; turned, it hangs behind, as dark as the
      // crown until all of it grays.
      ...(age.temples === 0 || dir !== 0
        ? behind
        : {
            ...behind,
            fill: radial([-shift * 1.5, 1.2 * r], 2.2 * r, [
              [0, tones.shade],
              [0.6, tones.shade],
              [1, mix(tones.shade, silver, 0.4)],
            ]),
          }),
    });
    // Its locks fall down the back of the head.
    const backLocks = strands
      ? [
          lock(
            "lock1",
            [
              [-0.55, 0.2],
              [-0.7, -0.35],
              [-0.6, -0.8],
            ],
            backAt,
          ),
          lock(
            "lock2",
            [
              [-0.2, -0.55],
              [-0.3, -0.9],
            ],
            backAt,
          ),
        ]
      : [];
    return {
      back: [back, ...backLocks],
      front: [capPath, ...sheen, ...capLocks],
    };
  }
  if (style === "bun") {
    const bun = circle(0.42 * r, {
      key: "bun",
      at: [-dir * 0.45 * r, 1.12 * r],
      ...behind,
    });
    return { back: [bun], front: [capPath, ...sheen, ...capLocks] };
  }
  // Curly: a ring of curls over the top and sides, those at the sides
  // graying first.
  const curls: Element[] = [];
  // Turned, the curls on the face's side keep above the eye, and climb
  // above the brow as the hair grays. Drawn without an outline, a curl
  // over the eye reads as a patch on it.
  const climb = dir === 0 ? 0 : Math.max(tidy, 0.75);
  const c0 = -10 + (dir > 0 ? 50 * climb : 0);
  const c1 = 190 - (dir < 0 ? 50 * climb : 0);
  for (let i = 0; i < 9; i++) {
    const a = ((c0 + ((c1 - c0) * i) / 8) * Math.PI) / 180;
    // From the lowest curl on each side up: salt through the pepper,
    // less of it each curl higher.
    const tint = [0.55, 0.4, 0.2][Math.min(i, 8 - i)] ?? 0;
    curls.push(
      circle(0.3 * r, {
        key: `curl${i}`,
        at: [shift + 0.98 * r * libm.cos(a), 0.06 * k + 0.98 * r * libm.sin(a)],
        ...(tint === 0 || age.temples === 0
          ? o
          : paint(mix(color, silver, tint))),
      }),
    );
  }
  return { back: [], front: [group({ key: "curls" }, curls)] };
}

/**
 * Lines the years bring to a face, in the head's own frame, `amount`
 * from 0 to 1: creases fanning from the outer corners of the eyes,
 * folds from the nose to the corners of the mouth, and across the
 * forehead, where the hairline leaves room. Drawn under the hair.
 */
function drawLines(
  amount: number,
  recede: number,
  r: number,
  dir: number,
  color: string,
): Element[] {
  if (amount === 0) {
    return [];
  }
  const k = r / 0.34;
  const dx = dir * 0.11 * k;
  const w = 0.014 * k;
  const out: Element[] = [];
  const o = (key: string, opacity: number): Opts => ({
    key,
    color,
    width: w,
    opacity,
  });
  // Under each eye a soft pouch, and at the outer corner a crease, the
  // far eye's hidden as the face turns away. Where the eyes sit is as
  // drawFace puts them.
  const eye = Math.min(1, amount * 1.4);
  for (const s of [-1, 1] as const) {
    const side = s < 0 ? "L" : "R";
    const spread = dir === 0 ? 0.125 : s === dir ? 0.115 : 0.1;
    const x = dx + s * spread * k;
    out.push(
      path(
        new P.PathBuilder()
          .moveTo(-0.045 * k, 0)
          .quadTo(0, -0.03 * k, 0.045 * k, 0)
          .build(),
        { ...o(`bag${side}`, eye * 0.8), at: [x, -0.068 * k] },
      ),
    );
    if (dir === 0 || s === dir) {
      // Turned, the near eye sits close to the head's edge, so its
      // crease is shorter, to stay on the face.
      const [c0, c1] = dir === 0 ? [0.075, 0.115] : [0.05, 0.08];
      out.push(
        line(
          [x + s * c0 * k, -0.008 * k],
          [x + s * c1 * k, -0.028 * k],
          o(`crow${side}`, eye * 0.8),
        ),
      );
    }
  }
  // Folds from beside the nose round to the corners of the mouth.
  const fold = smoothstep((amount - 0.25) / 0.75);
  if (fold > 0) {
    for (const s of [-1, 1] as const) {
      const near = dir === 0 || s === dir ? 1 : 0.7;
      out.push(
        curve(
          [
            [dx + s * 0.075 * near * k, -0.06 * k],
            [dx + s * 0.12 * near * k, -0.12 * k],
            [dx + s * 0.13 * near * k, -0.18 * k],
          ],
          o(`fold${s < 0 ? "L" : "R"}`, fold * 0.85),
        ),
      );
    }
  }
  // Across the forehead, above the brows: two lines, the hairline
  // covering them unless it has climbed.
  const brow = smoothstep((amount - 0.15) / 0.85) * (0.35 + 0.65 * recede);
  if (brow > 0) {
    for (const [i, y] of [0.25, 0.3].entries()) {
      // Within the head at its height, turned or not.
      const half = Math.sqrt(
        Math.max(0, libm.pow(0.95 * r, 2) - libm.pow(y * k, 2)),
      );
      const x0 = Math.max(-0.1 * k, -half - dx);
      const x1 = Math.min(0.1 * k, half - dx);
      if (x1 - x0 < 0.04 * k) {
        continue;
      }
      out.push(
        path(
          new P.PathBuilder()
            .moveTo(x0, 0)
            .quadTo((x0 + x1) / 2, 0.07 * (x1 - x0), x1, 0)
            .build(),
          { ...o(`forehead${i + 1}`, brow), at: [dx, y * k] },
        ),
      );
    }
  }
  return out;
}

/** The face, in the head's own frame. */
function drawFace(
  f: Face,
  r: number,
  dir: number,
  brow: string,
  tidy = 0,
): Element[] {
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
    // Turned, the near brow keeps inside the head as its hair grays.
    const reach = s === dir ? 0.19 - 0.05 * tidy : 0.19;
    const outer: Vec = [dx + s * reach * k, y - 0.01 * k * f.brows];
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

/** The figure's joints as the context finds them: reaches read, a set's blend applied. */
function figureIn(p: Props, ctx: RenderContext | undefined): Rig {
  const was = ctx?.between;
  if (was === undefined) {
    return rig(p, reachPoints(p.reach, ctx));
  }
  const from = was.from as Props;
  // Turning round, it is drawn facing one way or the other, narrowed;
  // growing older or younger, both ends are drawn at the age reached.
  const { facing, squash } = turning(from.facing, p.facing, was.t);
  const age = ageBetween(from.age, p.age, was.t);
  const g = rig({ ...p, facing, age }, reachPoints(p.reach, ctx), {
    from: { ...from, facing, age },
    targets: reachPoints(from.reach, ctx),
    t: was.t,
  });
  return squash === 1 ? g : { ...g, squash };
}

function drawPerson(p: Props, ctx: RenderContext | undefined): Element[] {
  const { face } = checked(p);
  const g = figureIn(p, ctx);
  warnMisses(g.misses, p.reach, ctx);
  const b = g.build;
  const skin = named(p.skin, SKIN);
  const hairColor = grayed(named(p.hairColor, HAIR), g.aging);
  const shirt = named(p.color, {});
  const pants = named(p.pants, {});
  // No outline unless one is given: parts are told apart by tone. What
  // is near carries a little more light than the body, what is far a
  // step less, so an arm across the body shows by the step in value.
  const outline = p.outline === undefined ? undefined : named(p.outline, {});
  const paint = painted(outline);
  const skinT = tonesOf(skin);
  const shirtT = tonesOf(shirt);
  const pantsT = tonesOf(pants);
  const shoesT = tonesOf(SHOES);
  // Facing one way, the arm and leg on the far side go behind the body.
  const far = g.dir > 0 ? "R" : g.dir < 0 ? "L" : null;
  const hand = (key: string, l: Limb, near: boolean): Element =>
    circle(b.hand, {
      key,
      at: l.end,
      ...paint(near ? skinT.lit : skinT.shade),
    });
  // A shoe points the way the figure faces, or out to its own side.
  const foot = (key: string, l: Limb, near: boolean): Element => {
    const toe = g.dir === 0 ? l.side * 0.35 : g.dir;
    return ellipse(b.footX, b.footY, {
      key,
      at: [l.end[0] + toe * b.footX * 0.45, l.end[1]],
      rotate: l.a2 * 0.3,
      ...paint(near ? shoesT.base : shoesT.shade),
    });
  };
  const leg = (side: "L" | "R"): Element => {
    const l = side === "L" ? g.legL : g.legR;
    const near = side !== far;
    // The trousers' round end stops inside the shoe, whose sole is what
    // stands on the ground.
    const hem = {
      ...l,
      l2: Math.max(0.01, l.l2 - (b.legW - b.footY) / 2),
    };
    return drawLimb(
      `leg${side}`,
      hem,
      b.legW,
      near ? pantsT.base : pantsT.shade,
      [`thigh${side}`, `shin${side}`],
      foot(`foot${side}`, l, near),
      outline,
    );
  };
  // The far leg first, behind the near one.
  const legs = far === "R" ? [leg("R"), leg("L")] : [leg("L"), leg("R")];
  const arm = (side: "L" | "R"): Element => {
    const l = side === "L" ? g.armL : g.armR;
    const near = side !== far;
    return drawLimb(
      `arm${side}`,
      l,
      b.armW,
      near ? shirtT.lit : shirtT.shade,
      [`upperArm${side}`, `forearm${side}`],
      hand(`hand${side}`, l, near),
      outline,
    );
  };
  const torsoH = b.shoulders + b.torsoLow + 0.04;
  const torso = rect(g.torsoW, torsoH, {
    key: "torso",
    radius: g.torsoW * 0.28,
    at: add(g.pelvis, turn([0, (b.shoulders + 0.04 - b.torsoLow) / 2], g.lean)),
    rotate: g.lean,
    ...paint(shirtT.base),
  });
  // The neck is in the head's shade.
  const neck = rect(b.r * 0.62, b.neck + b.r * 0.6, {
    key: "neck",
    at: add(g.neck, turn([0, (b.neck + b.r * 0.4) / 2], g.headTurn)),
    rotate: g.headTurn,
    ...paint(skinT.shade),
  });
  const hair = hairShape(
    p.hair,
    b.r,
    g.dir,
    tonesOf(hairColor),
    outline,
    g.aging,
  );
  const head = group(
    { key: "headGroup", at: g.headCenter, rotate: g.headTurn },
    [
      ...hair.back,
      circle(b.r, { key: "head", ...paint(skinT.base) }),
      ...drawLines(
        g.aging.lines,
        g.aging.recede,
        b.r,
        g.dir,
        mix(skin, edgeOf(skin), 0.75),
      ),
      ...hair.front,
      ...drawFace(
        face,
        b.r,
        g.dir,
        edgeOf(hairColor),
        g.dir === 0 ? 0 : g.aging.temples,
      ),
    ],
  );
  const drawn: Element[] = [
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
  // Given an outline, a cartoon's line: heavy round the whole figure,
  // under it, and thin where one part crosses another.
  const body =
    outline === undefined ? drawn : [silhouette(drawn, outline), ...drawn];
  // Its limbs are strokes, so they scale with it, as its shapes do.
  const out: Element[] = [
    group(
      {
        key: "figure",
        trueColor: true,
        scaleWidth: true,
        ...(g.squash === 1 ? {} : { scale: [g.squash, 1] as Vec }),
      },
      body,
    ),
  ];
  if (p.label !== undefined) {
    out.push(
      text(p.label, {
        key: "label",
        size: p.labelSize,
        at: [0, g.ground - 0.12],
        align: "center",
        valign: "top",
        color: "ink",
      }),
    );
  }
  return out;
}

/** The age a figure is drawn at: its own, or where a set has blended it to. */
function ageNow(p: Props, ctx: RenderContext | undefined): Age {
  const was = ctx?.between;
  return was === undefined
    ? p.age
    : ageBetween((was.from as Props).age, p.age, was.t);
}

/** Room under the feet a label of the usual size takes. */
const LABEL_ROOM = 0.5;

/** Room under the feet a label takes, growing with its size. */
function labelRoom(size: number): number {
  return (LABEL_ROOM * size) / 0.3;
}

/**
 * How wide a label is set, with a little room either side: measured
 * where the context can shape text, and judged from its characters
 * (0.6 em each) where it cannot.
 */
function labelWidth(
  label: string,
  size: number,
  ctx: RenderContext | undefined,
): number {
  const pad = size * 0.3;
  if (typeof ctx?.measure === "function") {
    const b = ctx.measure(
      text(label, { size, at: [0, 0], align: "center", valign: "top" }),
    );
    return b.x1 - b.x0 + pad;
  }
  return label.length * size * 0.6 + pad;
}

export const Person = component({
  describe:
    'A simple, friendly person whose pose and face params can drive. pose: stand, wave, point, cheer, shrug, hug, crossed, hips, walk, sit, think, kneel, crouch, lie (on its back on the ground, wider than its box), ride (astride); amount (0 to 1) carries them from standing into it, and it rests on the ground in each. joints adds degrees to armL, elbowL, armR, elbowR, legL, kneeL, legR, kneeR (from hanging down, positive out to their own side of the picture), head, lean and tilt (the whole body), counter-clockwise. reach puts handL, handR, footL or footR on a point, [x, y] in its own frame or a named one ("cup", "shelf.top"), bending the limb to it. stride counts the steps of a walk: animate a param from 0 to 4 for four strides. facing: front, left or right. mood: neutral, happy, joyful, calm, sad, crying, worried, afraid, surprised, angry, tired; face overrides smile (-1 to 1), mouth (open, 0 to 1), brows (-1 angry to 1 worried), raise (0 to 1) and eyes (1 open, under 0.3 closed). skin: light, medium, tan, brown, dark or a color; hair: short, long, bun, curly, none; hairColor: black, brown, blonde, red, gray, white or a color; color: the shirt; pants; outline: a color for a cartoon line, heavy round the figure and thin inside; figures are drawn flat without one, parts told apart by tone, so use it sparingly, for a figure that must stand off a busy picture; age: years (0 to 120: 8 a child, 25 grown, graying, lined and stooping from the forties on, blending smoothly when set) or adult or child; label: a name under the feet, labelSize its size (0.3), larger to keep it readable on a figure scaled down. Anchors: head (its top), face, eyes, mouth, chest, shoulderL, shoulderR, seat (where it sits, set down by {"on": "mount"} in its place), handL, handR, elbowL, elbowR, kneeL, kneeR, footL, footR; keyed parts include head, torso, armL, armR, legL, legR, handL, handR, mouth.',
  props,
  nodeProps: ["reach.*"],
  blends: ["pose", "amount", "joints", "reach", "facing", "age"],
  fixes: { outline: "outline", sizes: { label: "labelSize" } },
  render: (p: Props, ctx) => drawPerson(p, ctx),
  anchors: (p: Props, ctx) => {
    const g = figureIn(p, ctx);
    const b = g.build;
    const k = b.r / 0.34;
    const inHead = (v: Vec): Vec => add(g.headCenter, turn(v, g.headTurn));
    const dx = g.dir * 0.11 * k;
    // The top of each shoulder, out on the torso's rounded corner, where
    // a child sits clear of the head.
    const shoulder = (side: -1 | 1): Vec => {
      const w = g.torsoW;
      const round = w * 0.28;
      const x = w * 0.42;
      const drop =
        round -
        Math.sqrt(libm.pow(round, 2) - libm.pow(x - (w / 2 - round), 2));
      return add(g.pelvis, turn([side * x, b.shoulders + 0.04 - drop], g.lean));
    };
    return {
      head: inHead([0, b.r]),
      face: g.headCenter,
      eyes: inHead([dx, 0]),
      mouth: inHead([dx, -0.16 * k]),
      chest: add(g.pelvis, turn([0, b.shoulders * 0.62], g.lean)),
      shoulderL: shoulder(-1),
      shoulderR: shoulder(1),
      // Under the hips, where it sits on something: "on" sets it there.
      seat: add(g.pelvis, turn([0, -b.legW / 2], g.tilt)),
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
  bounds: (p: Props, ctx) => {
    const b = aging(ageNow(p, ctx)).build;
    const h = standingHeight(b) / 2;
    // A name wider than the figure widens its box, so a Row of people
    // keeps their names apart, and a fit keeps them in the frame.
    const half =
      p.label === undefined
        ? b.half
        : Math.max(b.half, labelWidth(p.label, p.labelSize, ctx) / 2);
    return [
      -half,
      p.label === undefined ? -h : -h - labelRoom(p.labelSize),
      half,
      h,
    ];
  },
});

/** For tests: the rig's limbs and the props' defaults applied. */
export function personRig(raw: unknown): Rig {
  return rig(props.parse(raw));
}
