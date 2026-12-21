/**
 * Bat: a bat built from its parts, its wing a hand (notebooks/assets.md,
 * "Bat").
 *
 * A bat's wing is its arm and hand: the humerus, the forearm (the
 * radius), a short thumb with a claw that stays free of the wing, and
 * four long fingers, digits II to V, each a metacarpal and two or three
 * phalanges. The membrane is skin stretched between them: in front of
 * the arm from the shoulder to the wrist (the propatagium), between the
 * fingers (the dactylopatagium), from the fifth finger to the body and
 * the ankle (the plagiopatagium), and between the legs and the tail (the
 * uropatagium), held out by a spur from the ankle, the calcar.
 *
 * The animal is drawn in 3D, orthographically, from below (the default,
 * as a wing is shown in a field guide), above, the side or the front.
 * Each wing lies in a plane through the line of the shoulders, turned up
 * or down about it (`stroke`), and its bones lie in that plane at angles
 * that open as the wing spreads (`spread`). A flight stroke (`flap`)
 * swings the wings down and up, folding them a little on the way up.
 * Roosting, the bat hangs head down by its feet, its wings folded.
 *
 * Echolocation: `call` counts calls, each a pulse of sound spreading
 * from the mouth, and, where there is prey ahead (`prey`), its echo
 * coming back from it. A fruit bat's clicks find its way, and their echo
 * comes back from what lies ahead (`range`).
 *
 * Lengths are in forearms: the forearm is 1.
 */

import { mirrored, painted, silhouette, toned } from "./anatomy.ts";
import { hull } from "./chelonian.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path, polygon } from "./draw.ts";
import { CALL_COLOR, ECHO_COLOR, wavefront } from "./echo.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, cycle, lerp } from "./kit.ts";
import { unseenIn } from "./unseen.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { turning } from "./posing.ts";
import { suggest } from "./suggest.ts";
import type { V3 } from "./tube.ts";
import { add3, dot3, norm3, scale3, sub3 } from "./tube.ts";

// ----- The build ---------------------------------------------------------------

export const BAT_VIEWS = ["below", "above", "side", "front"] as const;
export type BatView = (typeof BAT_VIEWS)[number];

export const BAT_EARS = ["pointed", "rounded"] as const;
export const BAT_TAILS = ["long", "short"] as const;

/** How the bat holds itself: each a number 0 to 1, but stroke -1 to 1. */
export interface BatFeeling {
  /** How far the wings are open: 0 folded, 1 spread. */
  readonly spread: number;
  /** The wings' angle about the line of the shoulders, over 60 degrees: up positive. */
  readonly stroke: number;
  /** How far it has turned head down to hang by its feet. */
  readonly hang: number;
}

export const BAT_MOOD_TABLE: Readonly<Record<string, BatFeeling>> = {
  flying: { spread: 1, stroke: 0.35, hang: 0 },
  gliding: { spread: 1, stroke: 0.04, hang: 0 },
  roosting: { spread: 0, stroke: -1.35, hang: 1 },
};
export const BAT_MOODS = Object.keys(BAT_MOOD_TABLE);

export interface BatColors {
  readonly fur: string;
  readonly belly: string;
  readonly membrane: string;
  readonly skin: string;
  readonly collar?: string;
}

/** What is measured on the animal, each over its forearm. */
export interface BatProportions {
  readonly body: number;
  readonly head: number;
  readonly muzzle: number;
  readonly ear: number;
  readonly tragus: number;
  readonly eye: number;
  readonly humerus: number;
  readonly thumb: number;
  readonly digit2: number;
  readonly digit3: number;
  readonly digit4: number;
  readonly digit5: number;
  readonly leg: number;
  readonly foot: number;
  readonly calcar: number;
  readonly tail: number;
}

export interface BatBuild {
  readonly q: BatProportions;
  readonly ears: (typeof BAT_EARS)[number];
  readonly tail: (typeof BAT_TAILS)[number];
  /** A claw on the second finger, as a fruit bat has. */
  readonly indexClaw: boolean;
  /** It echolocates by clicks of its tongue, in pairs, not calls from its larynx. */
  readonly clicks: boolean;
  readonly colors: BatColors;
  readonly outline?: string;
  readonly feeling: BatFeeling;
  readonly flap: number;
  readonly call: number;
  /** How far ahead the prey is, in forearms, or none. */
  readonly prey: number | undefined;
  /** How far a call is drawn to reach, in forearms. */
  readonly range: number;
  readonly view: BatView;
  readonly facing: "right" | "left";
  readonly turn?: { squash: number; about: number; shift: number };
}

// ----- Bones, in the plane of each wing --------------------------------------------

/**
 * Each bone's direction in the wing's plane, in degrees from straight
 * out from the body, forward positive: folded, then spread. Judged
 * from photographs of the spread wing and of the folded bat, and set so
 * the spread wingspan is the measured one (notebooks/assets.md).
 */
const ANGLES = {
  humerus: [-112, -24],
  forearm: [84, 20],
  thumb: [80, 70],
  digit2: [-94, 12],
  digit3: [-96, 2],
  digit4: [-99, -30],
  digit5: [-102, -62],
} as const;

/** How far each phalanx turns from the one before, toward the trailing edge, in degrees, spread. */
const CURL = { digit2: -2, digit3: -3, digit4: -5, digit5: -7 } as const;

/**
 * How far the first phalanx of each finger turns back on its metacarpal
 * as the wing folds, in degrees, so a folded finger lies doubled along
 * the forearm rather than reaching past the elbow: judged from
 * photographs of roosting bats.
 */
const FOLD = { digit2: 0, digit3: 150, digit4: 150, digit5: 150 } as const;

/** Each finger's bones as shares of its length: the metacarpal first (notebooks/assets.md). */
const SPLITS = {
  digit2: [0.94, 0.06],
  digit3: [0.545, 0.193, 0.165, 0.097],
  digit4: [0.616, 0.185, 0.199],
  digit5: [0.643, 0.187, 0.17],
} as const;

type Finger = keyof typeof SPLITS;
const FINGERS: readonly Finger[] = ["digit2", "digit3", "digit4", "digit5"];

const DEG = Math.PI / 180;

interface Trunk {
  /** Its half length, width and depth. */
  readonly a: number;
  readonly w: number;
  readonly h: number;
}

/** How far the head's back lies inside the trunk's front, over the head's length: judged. */
const NECK = 0.15;

/** The trunk: the head and body's length less the head's reach past it. */
function trunkOf(b: BatBuild): Trunk {
  const a = Math.max(b.q.body * 0.2, (b.q.body - (1 - NECK) * b.q.head) / 2);
  return { a, w: a * 0.56, h: a * 0.46 };
}

/** A wing's joints in its own plane: u out from the body, v forward. */
interface WingPlan {
  readonly shoulder: Vec;
  readonly elbow: Vec;
  readonly wrist: Vec;
  readonly thumb: Vec;
  readonly fingers: Readonly<Record<Finger, readonly Vec[]>>;
}

const toward = (from: Vec, deg: number, len: number): Vec => [
  from[0] + len * libm.cos(deg * DEG),
  from[1] + len * libm.sin(deg * DEG),
];

function wingPlan(b: BatBuild, spread: number): WingPlan {
  const t = trunkOf(b);
  const at = (k: keyof typeof ANGLES): number =>
    lerp(ANGLES[k][0], ANGLES[k][1], spread);
  const shoulder: Vec = [t.w * 0.75, t.a * 0.45];
  const elbow = toward(shoulder, at("humerus"), b.q.humerus);
  const wrist = toward(elbow, at("forearm"), 1);
  const thumb = toward(wrist, at("thumb"), b.q.thumb);
  const fingers = Object.fromEntries(
    FINGERS.map((f) => {
      const pts: Vec[] = [wrist];
      let a = at(f);
      for (const [i, share] of SPLITS[f].entries()) {
        if (i > 0) {
          a += CURL[f] * spread + (i === 1 ? FOLD[f] * (1 - spread) : 0);
        }
        pts.push(toward(pts.at(-1)!, a, share * b.q[f]));
      }
      return [f, pts];
    }),
  ) as Record<Finger, Vec[]>;
  return { shoulder, elbow, wrist, thumb, fingers };
}

/** A leg's joints and its calcar, in the body's plane: u out, v forward. */
interface LegPlan {
  readonly hip: Vec;
  readonly knee: Vec;
  readonly ankle: Vec;
  readonly toes: Vec;
  readonly calcar: Vec;
}

function legPlan(b: BatBuild): LegPlan {
  const t = trunkOf(b);
  const hip: Vec = [t.w * 0.5, -t.a * 0.8];
  // A bat's legs are turned out at the hip, so the knees point out and
  // back and the feet back; the calcar runs in from the ankle along the
  // tail membrane's edge.
  const knee = toward(hip, -42, b.q.leg * 0.8);
  const ankle = toward(knee, -78, b.q.leg);
  const toes = toward(ankle, -92, b.q.foot);
  const calcar = toward(ankle, -150, b.q.calcar);
  return { hip, knee, ankle, toes, calcar };
}

// ----- The pose in the world ------------------------------------------------------

/** Where the bat is now: its wings' spread and stroke, and how far it hangs. */
interface Pose {
  readonly spread: number;
  /** The wings' angle about the line of the shoulders, in radians. */
  readonly theta: number;
  readonly hang: number;
}

/** The stroke's swing either side of the mood's, over 60 degrees: judged. */
const SWING = 0.75;

/** How much an upstroke folds the wing, judged from films of flight. */
const UPFOLD = 0.32;

function poseOf(b: BatBuild): Pose {
  const f = b.feeling;
  let spread = f.spread;
  let stroke = f.stroke;
  if (b.flap !== 0) {
    const p = cycle(b.flap).phase;
    // Down first, from the mood's stroke, then up past it and back:
    // the upstroke, from the bottom (a quarter) to the top (three
    // quarters), folds the wing a little.
    stroke = f.stroke - SWING * libm.sin(2 * Math.PI * p);
    spread =
      f.spread * (1 - UPFOLD * Math.max(0, libm.sin(2 * Math.PI * (p - 0.25))));
  }
  return { spread, theta: stroke * 60 * DEG, hang: f.hang };
}

/**
 * A point of the body's frame in the world: x forward, y to the bat's
 * left, z up, turned head down about the feet as it hangs.
 */
function placed(b: BatBuild, pose: Pose, p: V3): V3 {
  if (pose.hang === 0) {
    return p;
  }
  const pivot = feetAt(b);
  const beta = (pose.hang * Math.PI) / 2;
  const q = sub3(p, pivot);
  const c = libm.cos(beta);
  const s = libm.sin(beta);
  return add3(pivot, [q[0] * c + q[2] * s, q[1], -q[0] * s + q[2] * c]);
}

/** Where the feet grip as it hangs: behind the toes, at the middle. */
function feetAt(b: BatBuild): V3 {
  const l = legPlan(b);
  return [l.toes[1], 0, 0];
}

/** A point of wing `s` (1 the bat's left, -1 its right) in the body's frame. */
function wingPoint(b: BatBuild, pose: Pose, s: 1 | -1, p: Vec): V3 {
  const u0 = trunkOf(b).w * 0.75;
  const out = p[0] - u0;
  return [
    p[1],
    s * (u0 + out * libm.cos(pose.theta)),
    out * libm.sin(pose.theta),
  ];
}

/** A point of the legs' plane, which turns with the wings a quarter as far. */
function legPoint(b: BatBuild, pose: Pose, s: 1 | -1, p: Vec): V3 {
  const u0 = trunkOf(b).w * 0.5;
  const out = p[0] - u0;
  const th = pose.theta * 0.25;
  return [
    p[1],
    s * (u0 + out * libm.cos(th)),
    out * libm.sin(th) - trunkOf(b).h * 0.3,
  ];
}

// ----- The camera ------------------------------------------------------------------

/** An orthographic camera: the page's right and up, and the way toward the viewer. */
interface Camera {
  readonly r: V3;
  readonly u: V3;
  readonly d: V3;
}

/** Degrees above the bat the side and front views look from: judged. */
const ELEVATION = 20;

function cameraOf(view: BatView): Camera {
  const e = ELEVATION * DEG;
  const c = libm.cos(e);
  const s = libm.sin(e);
  switch (view) {
    case "below":
      return { r: [0, 1, 0], u: [1, 0, 0], d: [0, 0, -1] };
    case "above":
      return { r: [0, -1, 0], u: [1, 0, 0], d: [0, 0, 1] };
    case "side":
      return { r: [1, 0, 0], u: [0, s, c], d: [0, -c, s] };
    case "front":
      return { r: [0, 1, 0], u: [-s, 0, c], d: [c, 0, s] };
  }
}

const onPage = (k: Camera, p: V3): Vec => [dot3(p, k.r), dot3(p, k.u)];
const depth = (k: Camera, p: V3): number => dot3(p, k.d);

// ----- The drawing ------------------------------------------------------------------

/** An ellipsoid along x: its middle, half length, half width and half height. */
interface Blob {
  readonly c: V3;
  readonly a: number;
  readonly w: number;
  readonly h: number;
  /** Its pitch, nose up, in radians. */
  readonly pitch?: number;
}

function blobPoints(b: BatBuild, pose: Pose, e: Blob): V3[] {
  const out: V3[] = [];
  const cp = libm.cos(e.pitch ?? 0);
  const sp = libm.sin(e.pitch ?? 0);
  for (let i = 0; i <= 12; i++) {
    const t = -1 + (2 * i) / 12;
    const r = Math.sqrt(Math.max(0, 1 - t * t));
    for (let j = 0; j < 16; j++) {
      const a = (j / 16) * 2 * Math.PI;
      const x = e.a * t;
      const y = e.w * r * libm.cos(a);
      const zz = e.h * r * libm.sin(a);
      out.push(
        placed(b, pose, add3(e.c, [x * cp - zz * sp, y, x * sp + zz * cp])),
      );
    }
  }
  return out;
}

/** An ellipsoid's outline on the page. */
function blobOutline(b: BatBuild, pose: Pose, k: Camera, e: Blob): Vec[] {
  return hull(blobPoints(b, pose, e).map((p) => onPage(k, p)));
}

/** A bone from a to z on the page, r0 thick at a and r1 at z. */
function bone(a: Vec, zz: Vec, r0: number, r1: number): Vec[] {
  const ang = libm.atan2(zz[1] - a[1], zz[0] - a[0]);
  const pts: Vec[] = [];
  for (let i = 0; i <= 6; i++) {
    const t = ang + Math.PI / 2 + (Math.PI * i) / 6;
    pts.push([a[0] + r0 * libm.cos(t), a[1] + r0 * libm.sin(t)]);
  }
  for (let i = 0; i <= 6; i++) {
    const t = ang - Math.PI / 2 + (Math.PI * i) / 6;
    pts.push([zz[0] + r1 * libm.cos(t), zz[1] + r1 * libm.sin(t)]);
  }
  return pts;
}

/** The trailing edge between two fingertips, bowed in toward the body, as a taut membrane's is. */
function bowed(a: Vec, c: Vec, toward: Vec, bow: number): Vec[] {
  const m: Vec = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
  const mid: Vec = [
    m[0] + (toward[0] - m[0]) * bow,
    m[1] + (toward[1] - m[1]) * bow,
  ];
  return Array.from({ length: 7 }, (_, i): Vec => {
    const t = (i + 1) / 8;
    const s = 1 - t;
    return [
      s * s * a[0] + 2 * s * t * mid[0] + t * t * c[0],
      s * s * a[1] + 2 * s * t * mid[1] + t * t * c[1],
    ];
  });
}

/** Everything placed: the joints in the world, before the camera. */
interface Solved {
  readonly pose: Pose;
  /** The middles of the trunk, head and muzzle, placed. */
  readonly centers: Readonly<Record<"trunk" | "head" | "muzzle", V3>>;
  readonly trunk: Blob;
  readonly head: Blob;
  readonly muzzle: Blob;
  readonly wings: Readonly<Record<"left" | "right", WingWorld>>;
  readonly legs: Readonly<Record<"left" | "right", LegWorld>>;
  readonly tail: readonly V3[];
  readonly ears: Readonly<Record<"left" | "right", readonly V3[]>>;
  readonly tragi: Readonly<Record<"left" | "right", readonly V3[]>>;
  readonly eyes: Readonly<Record<"left" | "right", V3>>;
  readonly mouth: V3;
  readonly ahead: V3;
}

interface WingWorld {
  readonly shoulder: V3;
  readonly elbow: V3;
  readonly wrist: V3;
  readonly thumb: V3;
  readonly fingers: Readonly<Record<Finger, readonly V3[]>>;
}

interface LegWorld {
  readonly hip: V3;
  readonly knee: V3;
  readonly ankle: V3;
  readonly toes: V3;
  readonly calcar: V3;
}

function solve(b: BatBuild): Solved {
  const pose = poseOf(b);
  const t = trunkOf(b);
  const at = (p: V3): V3 => placed(b, pose, p);
  const plan = wingPlan(b, pose.spread);
  const lp = legPlan(b);
  // The head from the back of the skull to the nose: a cranium and a
  // muzzle, the muzzle the share of its length `muzzle` says.
  const H = b.q.head;
  const m = clamp(b.q.muzzle, 0.1, 0.7);
  const trunk: Blob = { c: [0, 0, 0], a: t.a, w: t.w, h: t.h };
  const x0 = t.a - NECK * H;
  const head: Blob = {
    c: [x0 + 0.5 * (1 - m) * H * 1.15, 0, t.h * 0.25],
    a: 0.55 * (1 - m) * H * 1.05,
    w: 0.3 * H,
    h: 0.28 * H,
  };
  const ma = 0.6 * m * H;
  const muzzle: Blob = {
    c: [x0 + H - ma, 0, t.h * 0.12],
    a: ma,
    w: 0.17 * H,
    h: 0.15 * H,
    pitch: -0.15,
  };
  const wingOf = (s: 1 | -1): WingWorld => {
    const w = (p: Vec): V3 => at(wingPoint(b, pose, s, p));
    return {
      shoulder: w(plan.shoulder),
      elbow: w(plan.elbow),
      wrist: w(plan.wrist),
      thumb: w(plan.thumb),
      fingers: Object.fromEntries(
        FINGERS.map((f) => [f, plan.fingers[f].map(w)]),
      ) as Record<Finger, V3[]>,
    };
  };
  const legOf = (s: 1 | -1): LegWorld => {
    const l = (p: Vec): V3 => at(legPoint(b, pose, s, p));
    return {
      hip: l(lp.hip),
      knee: l(lp.knee),
      ankle: l(lp.ankle),
      toes: l(lp.toes),
      calcar: l(lp.calcar),
    };
  };
  const tailLen = b.q.tail;
  const tail = Array.from({ length: 6 }, (_, i): V3 =>
    at([-t.a * 0.85 - (tailLen * i) / 5, 0, -t.h * 0.3]),
  );
  // An ear stands up and back from the top of the head, a little out.
  const earOf = (s: 1 | -1, len: number, wide: number): V3[] => {
    const base: V3 = [
      head.c[0] - head.a * 0.2,
      s * head.w * 0.55,
      head.c[2] + head.h * 0.55,
    ];
    const up = norm3([-0.35, s * 0.45, 1]);
    const back: V3 = [-1, 0, 0];
    const tip = add3(base, scale3(up, len));
    const round = b.ears === "rounded" ? 0.5 : 0.25;
    return [
      add3(base, scale3(back, -wide * 0.5)),
      add3(add3(base, scale3(up, len * 0.6)), scale3(back, -wide * 0.35)),
      add3(tip, scale3(back, wide * (0.1 - round * 0.2))),
      add3(
        add3(base, scale3(up, len * (0.75 + round * 0.15))),
        scale3(back, wide * 0.45),
      ),
      add3(base, scale3(back, wide * 0.55)),
    ].map(at);
  };
  const earLen = b.q.ear;
  const ears = {
    left: earOf(1, earLen, earLen * 0.62),
    right: earOf(-1, earLen, earLen * 0.62),
  };
  const tragusOf = (s: 1 | -1): V3[] =>
    b.q.tragus <= 0 ? [] : earOf(s, b.q.tragus, b.q.tragus * 0.3);
  const tragi = { left: tragusOf(1), right: tragusOf(-1) };
  const eyeOf = (s: 1 | -1): V3 =>
    at([
      head.c[0] + head.a * 0.55,
      s * head.w * 0.7,
      head.c[2] + head.h * 0.35,
    ]);
  const mouth = at([
    muzzle.c[0] + muzzle.a * 0.95,
    0,
    muzzle.c[2] - muzzle.h * 0.2,
  ]);
  return {
    pose,
    centers: { trunk: at(trunk.c), head: at(head.c), muzzle: at(muzzle.c) },
    trunk,
    head,
    muzzle,
    wings: { left: wingOf(1), right: wingOf(-1) },
    legs: { left: legOf(1), right: legOf(-1) },
    tail,
    ears,
    tragi,
    eyes: { left: eyeOf(1), right: eyeOf(-1) },
    mouth,
    ahead: sub3(at([1, 0, 0]), at([0, 0, 0])),
  };
}

/** The colors a drawing paints in, by what each part is. */
interface Paint {
  readonly membrane: string;
  readonly under: string;
  readonly bone: string;
  readonly claw: string;
  readonly fur: string;
  readonly belly: string;
  readonly skin: string;
  readonly ear: string;
}

function paintOf(b: BatBuild): Paint {
  const c = b.colors;
  return {
    membrane: c.membrane,
    under: toned(c.membrane, 0.05),
    bone: mix(c.membrane, c.belly, 0.45),
    claw: toned(c.membrane, -0.12),
    fur: c.fur,
    belly: c.belly,
    skin: c.skin,
    ear: toned(c.skin, -0.04),
  };
}

/** One wing's membranes, bones and claws, on the page. */
function drawWing(
  b: BatBuild,
  k: Camera,
  sv: Solved,
  side: "left" | "right",
  paint: Paint,
): Element {
  const w = sv.wings[side];
  const leg = sv.legs[side];
  const P2 = (p: V3): Vec => onPage(k, p);
  const fp = (f: Finger): Vec[] => w.fingers[f].map(P2);
  const fill = painted(b.outline);
  const body = P2(sv.centers.trunk);
  // Which face of the membrane shows: its underside from below.
  const normal = norm3([
    0,
    -libm.sin(sv.pose.theta) * (side === "left" ? 1 : -1),
    libm.cos(sv.pose.theta),
  ]);
  const showsUnder = dot3(normal, k.d) < 0;
  const skin = showsUnder ? paint.under : paint.membrane;
  const tip3 = fp("digit3").at(-1)!;
  const tip4 = fp("digit4").at(-1)!;
  const tip5 = fp("digit5").at(-1)!;
  const tip2 = fp("digit2").at(-1)!;
  const shoulder = P2(w.shoulder);
  const elbow = P2(w.elbow);
  const wrist = P2(w.wrist);
  const ankle = P2(leg.ankle);
  // The propatagium, from the shoulder to the wrist in front of the arm.
  const pro: Vec[] = [
    shoulder,
    ...bowed(shoulder, wrist, elbow, -0.35).toReversed().toReversed(),
    wrist,
    elbow,
  ];
  // The dactylopatagium: between the second and third fingers, and the
  // third and fourth, and the fourth and fifth.
  const dact: Vec[][] = [
    [
      ...fp("digit2"),
      ...bowed(tip2, tip3, wrist, 0.05),
      ...fp("digit3").toReversed(),
    ],
    [
      ...fp("digit3"),
      ...bowed(tip3, tip4, wrist, 0.22),
      ...fp("digit4").toReversed(),
    ],
    [
      ...fp("digit4"),
      ...bowed(tip4, tip5, wrist, 0.2),
      ...fp("digit5").toReversed(),
    ],
  ];
  // The plagiopatagium, from the fifth finger to the flank and the ankle.
  const flank: Vec = P2(
    placed(b, sv.pose, [
      -sv.trunk.a * 0.55,
      (side === "left" ? 1 : -1) * sv.trunk.w * 0.8,
      0,
    ]),
  );
  const plagio: Vec[] = [
    ...fp("digit5"),
    ...bowed(tip5, ankle, body, 0.28),
    ankle,
    P2(leg.knee),
    P2(leg.hip),
    flank,
    shoulder,
    elbow,
  ];
  const membranes = group({ key: "membranes" }, [
    polygon(plagio, { key: "plagiopatagium", ...fill(skin) }),
    path(
      dact.flatMap((d) => P.polyline(d, true)),
      { key: "dactylopatagium", ...fill(toned(skin, 0.02)) },
    ),
    polygon(pro, { key: "propatagium", ...fill(toned(skin, -0.02)) }),
  ]);
  const r = 0.034;
  const bones: Element[] = [
    polygon(bone(shoulder, elbow, r * 1.4, r * 1.2), {
      key: "humerus",
      ...fill(paint.bone),
    }),
    polygon(bone(elbow, wrist, r * 1.15, r * 0.95), {
      key: "forearm",
      ...fill(paint.bone),
    }),
    path(
      FINGERS.flatMap((f) =>
        P.polyline(bone(wrist, fp(f)[1]!, r * 0.8, r * 0.6), true),
      ),
      { key: "metacarpals", ...fill(paint.bone) },
    ),
    path(
      FINGERS.flatMap((f) => {
        const pts = fp(f);
        return pts
          .slice(1, -1)
          .flatMap((p, i) =>
            P.polyline(
              bone(p, pts[i + 2]!, r * (0.6 - 0.12 * i), r * (0.48 - 0.12 * i)),
              true,
            ),
          );
      }),
      { key: "phalanges", ...fill(paint.bone) },
    ),
  ];
  const thumb = P2(w.thumb);
  const claws: Vec[][] = [clawAt(wrist, thumb, r * 1.3)];
  if (b.indexClaw) {
    const d2 = fp("digit2");
    claws.push(clawAt(d2.at(-2)!, tip2, r));
  }
  return group({ key: `${side}Wing` }, [
    membranes,
    group({ key: "bones" }, bones),
    polygon(bone(wrist, thumb, r * 0.9, r * 0.7), {
      key: "thumb",
      ...fill(paint.bone),
    }),
    path(
      claws.flatMap((c) => P.polyline(c, true)),
      { key: "claws", ...fill(paint.claw) },
    ),
  ]);
}

/** A hooked claw at the end of a bone from a to its tip. */
function clawAt(a: Vec, tip: Vec, r: number): Vec[] {
  const dx = tip[0] - a[0];
  const dy = tip[1] - a[1];
  const l = Math.hypot(dx, dy) || 1;
  const ux = dx / l;
  const uy = dy / l;
  return [
    [tip[0] - uy * r, tip[1] + ux * r],
    [
      tip[0] + ux * r * 2.4 - uy * r * 0.6,
      tip[1] + uy * r * 2.4 + ux * r * 0.6,
    ],
    [tip[0] + uy * r, tip[1] - ux * r],
  ];
}

/** The legs, feet, tail, calcars and the membrane between them. */
function drawHind(b: BatBuild, k: Camera, sv: Solved, paint: Paint): Element[] {
  const P2 = (p: V3): Vec => onPage(k, p);
  const fill = painted(b.outline);
  const L = sv.legs.left;
  const R = sv.legs.right;
  const tail = sv.tail.map(P2);
  const tailTip = tail.at(-1)!;
  const r = 0.026;
  // The uropatagium: from each hip down the leg to the ankle, along the
  // calcar, and to the tail's tip; a short tail's narrow band along the
  // legs.
  const long = b.tail === "long";
  const edge = (from: Vec, to: Vec): Vec[] =>
    bowed(from, to, P2(sv.centers.trunk), long ? 0.12 : 0.3);
  const uro: Vec[] = [
    P2(L.hip),
    P2(L.knee),
    P2(L.ankle),
    P2(L.calcar),
    ...edge(P2(L.calcar), tailTip),
    tailTip,
    ...edge(tailTip, P2(R.calcar)),
    P2(R.calcar),
    P2(R.ankle),
    P2(R.knee),
    P2(R.hip),
  ];
  const toesOf = (l: LegWorld): Vec[][] => {
    const a = P2(l.ankle);
    const t = P2(l.toes);
    const side: Vec = [-(t[1] - a[1]) * 0.18, (t[0] - a[0]) * 0.18];
    return [-1, -0.5, 0, 0.5, 1].map((f) =>
      clawAt(a, [t[0] + side[0] * f, t[1] + side[1] * f], r * 0.55),
    );
  };
  return [
    polygon(uro, { key: "uropatagium", ...fill(paint.under) }),
    path(
      [L, R].flatMap((l) => [
        ...P.polyline(bone(P2(l.hip), P2(l.knee), r * 1.3, r * 1.1), true),
        ...P.polyline(bone(P2(l.knee), P2(l.ankle), r * 1.1, r * 0.9), true),
      ]),
      { key: "legs", ...fill(toned(paint.fur, -0.05)) },
    ),
    path(
      [L, R].flatMap((l) =>
        P.polyline(bone(P2(l.ankle), P2(l.toes), r * 1.1, r * 0.8), true),
      ),
      { key: "feet", ...fill(paint.skin) },
    ),
    path(
      [L, R].flatMap((l) => toesOf(l).flatMap((c) => P.polyline(c, true))),
      { key: "toeClaws", ...fill(paint.claw) },
    ),
    path(
      [L, R].flatMap((l) =>
        P.polyline(bone(P2(l.ankle), P2(l.calcar), r * 0.5, r * 0.25), true),
      ),
      { key: "calcar", ...fill(paint.bone) },
    ),
    path(
      tail
        .slice(1)
        .flatMap((p, i) =>
          P.polyline(
            bone(tail[i]!, p, r * (0.8 - 0.1 * i), r * (0.7 - 0.1 * i)),
            true,
          ),
        ),
      { key: "tail", ...fill(paint.bone) },
    ),
  ];
}

/** The trunk, head, ears, eyes and muzzle. */
/** The eyes drawn: those not behind the head, as from below it hides them. */
function eyesShown(k: Camera, sv: Solved): ("left" | "right")[] {
  return (["left", "right"] as const).filter(
    (s) => depth(k, sv.eyes[s]) >= depth(k, sv.centers.head) - sv.head.w * 0.2,
  );
}

function drawBody(b: BatBuild, k: Camera, sv: Solved, paint: Paint): Element[] {
  const P2 = (p: V3): Vec => onPage(k, p);
  const fill = painted(b.outline);
  const pose = sv.pose;
  const belly = b.view === "below";
  const out: Element[] = [
    path(P.smooth(blobOutline(b, pose, k, sv.trunk), true), {
      key: "body",
      ...fill(belly ? paint.belly : paint.fur),
    }),
  ];
  if (b.colors.collar !== undefined && b.view !== "above") {
    out.push(
      path(
        P.smooth(
          blobOutline(b, pose, k, {
            c: [sv.trunk.a * 0.7, 0, sv.trunk.h * 0.1],
            a: sv.trunk.a * 0.3,
            w: sv.trunk.w * 0.9,
            h: sv.trunk.h * 0.9,
          }),
          true,
        ),
        { key: "collar", ...fill(b.colors.collar) },
      ),
    );
  }
  // Ears behind the head when it is seen from in front or below.
  const earsBehind = depth(k, sv.ears.left[2]!) < depth(k, sv.centers.head);
  const earEls: Element[] = [
    path(
      (["left", "right"] as const).flatMap((s) =>
        P.polyline(sv.ears[s].map(P2), true),
      ),
      { key: "ears", ...fill(paint.ear) },
    ),
  ];
  if (b.q.tragus > 0) {
    earEls.push(
      path(
        (["left", "right"] as const).flatMap((s) =>
          P.polyline(sv.tragi[s].map(P2), true),
        ),
        { key: "tragus", ...fill(toned(paint.ear, 0.12)) },
      ),
    );
  }
  const headEls: Element[] = [
    path(P.smooth(blobOutline(b, pose, k, sv.head), true), {
      key: "head",
      ...fill(belly ? mix(paint.fur, paint.belly, 0.5) : paint.fur),
    }),
    path(P.smooth(blobOutline(b, pose, k, sv.muzzle), true), {
      key: "muzzle",
      ...fill(mix(paint.fur, paint.skin, 0.45)),
    }),
  ];
  const eyeR = b.q.eye / 2;
  const shown = eyesShown(k, sv);
  if (shown.length > 0) {
    headEls.push(
      path(
        shown.flatMap((s) => {
          const [x, y] = P2(sv.eyes[s]);
          return P.ellipse(x, y, eyeR, eyeR);
        }),
        { key: "eyes", fill: "#140f0c", stroke: null },
      ),
    );
  }
  out.push(...(earsBehind ? [...earEls, ...headEls] : [...headEls, ...earEls]));
  return out;
}

/** How far apart a call's wavefronts are, over the distance it is drawn to reach. */
const GAP = 0.12;

/**
 * Each call's wavefronts, behind its first in gaps: a call from the
 * larynx is drawn as a train of three, a pair of tongue clicks as two
 * close together.
 */
const frontsOf = (b: BatBuild): readonly number[] =>
  b.clicks ? [0, 0.4] : [0, 1, 2];

/**
 * What a call's echo comes back from: the prey, or, for a fruit bat, the
 * way ahead. Its clicks "speed up dramatically when the bat approaches an
 * object. This allows it to effectively navigate in darkness" (Wikipedia,
 * "Egyptian fruit bat").
 */
const echoes = (b: BatBuild): boolean => b.prey !== undefined || b.clicks;

/** Whether a call and its echo are drawn now. */
function soundOf(b: BatBuild): {
  readonly call: boolean;
  readonly echo: boolean;
} {
  const p = b.call === 0 ? 0 : cycle(b.call).phase;
  return {
    call: p > 0 && p < 0.5 + (Math.max(...frontsOf(b)) * GAP) / 2,
    echo: echoes(b) && p > 0.5,
  };
}

/** The sound of a call, its echo and the prey it comes back from. */
function drawSound(b: BatBuild, k: Camera, sv: Solved): Element[] {
  const out: Element[] = [];
  const mouth = onPage(k, sv.mouth);
  const [hx, hy] = onPage(k, sv.ahead);
  const hl = Math.hypot(hx, hy);
  const along: Vec = hl < 0.25 ? [0, 0] : [hx / hl, hy / hl];
  const D = b.prey ?? b.range;
  const preyAt: Vec = [mouth[0] + along[0] * D, mouth[1] + along[1] * D];
  if (b.prey !== undefined) {
    out.push(drawPrey(preyAt, b.view));
  }
  if (b.call === 0) {
    return out;
  }
  const p = cycle(b.call).phase;
  if (p === 0) {
    return out;
  }
  const out1: P.Subpath[] = [];
  const back: P.Subpath[] = [];
  const gap = GAP;
  // The call spreads at the speed of sound, reaching the prey at half a
  // count; its echo comes back over the second half.
  const reach = Math.min(1, p * 2) * D;
  for (const i of frontsOf(b)) {
    const r = reach - i * gap * D;
    if (p < 0.5 + i * gap * 0.5) {
      out1.push(...wavefront(mouth, r, along, i));
    }
  }
  if (echoes(b) && p > 0.5) {
    const away: Vec = [-along[0], -along[1]];
    const back0 = (p - 0.5) * 2 * D;
    for (const i of frontsOf(b)) {
      back.push(...wavefront(preyAt, back0 - i * gap * D, away, i));
    }
  }
  const width = 0.035;
  if (out1.length > 0) {
    out.push(
      path(out1, {
        key: "call",
        fill: null,
        stroke: CALL_COLOR,
        width,
        cap: "round",
        opacity: 0.9,
      }),
    );
  }
  if (back.length > 0) {
    out.push(
      path(back, {
        key: "echo",
        fill: null,
        stroke: ECHO_COLOR,
        width: width * 0.8,
        cap: "round",
        opacity: 0.9,
      }),
    );
  }
  return out;
}

/** A moth, the prey: wings spread either side of a body. */
function drawPrey(at: Vec, view: BatView): Element {
  const s = 0.3;
  const [x, y] = at;
  const wings: Vec[][] =
    view === "side"
      ? [
          [
            [x, y],
            [x - s * 0.4, y + s],
            [x - s * 1.1, y + s * 0.6],
          ],
        ]
      : [
          [
            [x, y],
            [x - s * 1.1, y + s * 0.5],
            [x - s * 0.8, y - s * 0.6],
          ],
          [
            [x, y],
            [x + s * 1.1, y + s * 0.5],
            [x + s * 0.8, y - s * 0.6],
          ],
        ];
  return group({ key: "prey" }, [
    path(
      wings.flatMap((w) => P.polyline(w, true)),
      { key: "wings", fill: "#b59a72", stroke: null },
    ),
    path(P.ellipse(x, y, s * 0.18, s * 0.5), {
      key: "body",
      fill: "#6e5a40",
      stroke: null,
    }),
  ]);
}

/** The ledge it hangs from. */
function drawPerch(b: BatBuild, k: Camera, sv: Solved): Element {
  const feet = [sv.legs.left.toes, sv.legs.right.toes].map((p) => onPage(k, p));
  const y = Math.max(...feet.map((p) => p[1])) + 0.02;
  const x0 = Math.min(...feet.map((p) => p[0])) - 0.5;
  const x1 = Math.max(...feet.map((p) => p[0])) + 0.5;
  return polygon(
    [
      [x0, y],
      [x1, y],
      [x1, y + 0.08],
      [x0, y + 0.08],
    ],
    { key: "perch", ...painted(b.outline)("#8a7a66") },
  );
}

export function drawBat(b: BatBuild, rootKey = "bat"): Element[] {
  const k = cameraOf(b.view);
  const sv = solve(b);
  const paint = paintOf(b);
  const wings = (["left", "right"] as const).map((s) => ({
    el: drawWing(b, k, sv, s, paint),
    d:
      depth(k, sv.wings[s].wrist) +
      depth(k, sv.wings[s].fingers.digit3.at(-1)!),
  }));
  const bodyDepth = 2 * depth(k, sv.centers.trunk);
  const sorted = wings.toSorted((p, q) => p.d - q.d);
  const far = sorted.filter((w) => w.d < bodyDepth - 1e-9);
  const near = sorted.filter((w) => w.d >= bodyDepth - 1e-9);
  const hind = drawHind(b, k, sv, paint);
  const body = drawBody(b, k, sv, paint);
  // From above the hind parts lie under the body; from below, over it.
  const hindFirst = b.view !== "below";
  const els: Element[] = [
    ...(sv.pose.hang >= 0.5 ? [drawPerch(b, k, sv)] : []),
    ...far.map((w) => w.el),
    ...(hindFirst ? hind : []),
    ...body,
    ...(hindFirst ? [] : hind),
    ...near.map((w) => w.el),
    ...drawSound(b, k, sv),
  ];
  const flip = b.facing === "left" ? -1 : 1;
  const q = b.turn?.squash ?? 1;
  const out =
    b.outline === undefined ? els : [silhouette(els, b.outline), ...els];
  return [
    group(
      {
        key: rootKey,
        trueColor: true,
        scaleWidth: true,
        ...(flip === 1 && q === 1 ? {} : { scale: [flip * q, 1] as Vec }),
        ...(b.turn === undefined
          ? {}
          : { at: [b.turn.shift * flip, 0] as Vec }),
      },
      out,
    ),
  ];
}

// ----- Anchors, measures and the box ------------------------------------------------

/** The wing a label points at: the nearer, or from below or above the one on the page's right. */
function shownWing(k: Camera, sv: Solved): "left" | "right" {
  const d = (s: "left" | "right") => depth(k, sv.wings[s].wrist);
  if (Math.abs(d("left") - d("right")) > 1e-6) {
    return d("left") > d("right") ? "left" : "right";
  }
  return onPage(k, sv.wings.left.wrist)[0] >= onPage(k, sv.wings.right.wrist)[0]
    ? "left"
    : "right";
}

const centroid = (pts: readonly Vec[]): Vec => [
  pts.reduce((s, p) => s + p[0], 0) / pts.length,
  pts.reduce((s, p) => s + p[1], 0) / pts.length,
];

export function batAnchors(b: BatBuild): Record<string, Vec> {
  const k = cameraOf(b.view);
  const sv = solve(b);
  const P2 = (p: V3): Vec => onPage(k, p);
  const s = shownWing(k, sv);
  const w = sv.wings[s];
  const leg = sv.legs[s];
  const f = (d: Finger) => w.fingers[d].map(P2);
  const mid = (a: Vec, c: Vec): Vec => [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
  const flip = b.facing === "left" ? -1 : 1;
  const tip3 = f("digit3").at(-1)!;
  const anchors: Record<string, Vec> = {
    head: P2(sv.centers.head),
    mouth: P2(sv.mouth),
    muzzle: P2(sv.centers.muzzle),
    ear: centroid(sv.ears[s].map(P2)),
    body: P2(sv.centers.trunk),
    humerus: mid(P2(w.shoulder), P2(w.elbow)),
    elbow: P2(w.elbow),
    forearm: mid(P2(w.elbow), P2(w.wrist)),
    wrist: P2(w.wrist),
    thumb: P2(w.thumb),
    metacarpals: mid(P2(w.wrist), f("digit3")[1]!),
    phalanges: f("digit3")[2]!,
    digit2: f("digit2").at(-1)!,
    digit3: tip3,
    digit4: f("digit4").at(-1)!,
    digit5: f("digit5").at(-1)!,
    wingtip: tip3,
    propatagium: centroid([P2(w.shoulder), P2(w.elbow), P2(w.wrist)]),
    dactylopatagium: centroid([P2(w.wrist), f("digit3")[2]!, f("digit4")[2]!]),
    plagiopatagium: centroid([
      f("digit5")[1]!,
      P2(leg.ankle),
      P2(w.elbow),
      P2(w.shoulder),
    ]),
    uropatagium: centroid([
      P2(sv.legs.left.knee),
      P2(sv.legs.right.knee),
      P2(sv.tail[3]!),
    ]),
    calcar: mid(P2(leg.ankle), P2(leg.calcar)),
    foot: P2(leg.toes),
    leg: mid(P2(leg.knee), P2(leg.ankle)),
    tail: P2(sv.tail[3]!),
  };
  // The eye on the near side, or the other where only it is drawn; none
  // where the head hides both (absentOf says where they show).
  const eyes = eyesShown(k, sv);
  const eye = eyes.includes(s) ? s : eyes[0];
  if (eye !== undefined) {
    anchors["eye"] = P2(sv.eyes[eye]);
  }
  if (b.q.tragus > 0) {
    anchors["tragus"] = centroid(sv.tragi[s].map(P2));
  }
  const now = soundOf(b);
  if (now.call || now.echo || b.prey !== undefined) {
    const [hx, hy] = P2(sv.ahead);
    const hl = Math.hypot(hx, hy);
    const along: Vec = hl < 0.25 ? [0, 0] : [hx / hl, hy / hl];
    const m = anchors["mouth"]!;
    const D = b.prey ?? b.range;
    const on = (t: number): Vec => [
      m[0] + along[0] * D * t,
      m[1] + along[1] * D * t,
    ];
    if (now.call) {
      anchors["call"] = on(0.35);
    }
    if (b.prey !== undefined) {
      anchors["prey"] = on(1);
    }
    if (now.echo) {
      anchors["echo"] = on(0.7);
    }
  }
  return Object.fromEntries(
    Object.entries(anchors).map(([key, [x, y]]) => [key, [x * flip, y] as Vec]),
  );
}

/** The measures read off the drawing, for the species' references. */
export function batMeasures(b: BatBuild): { wingspan: number } {
  const plan = wingPlan(b, 1);
  const pose: Pose = { spread: 1, theta: 0, hang: 0 };
  const tip = wingPoint(b, pose, 1, plan.fingers.digit3.at(-1)!);
  const far = Math.max(
    ...FINGERS.flatMap((d) =>
      plan.fingers[d].map((p) => wingPoint(b, pose, 1, p)[1]),
    ),
    tip[1],
  );
  return { wingspan: 2 * far };
}

function reach(b: BatBuild): Vec[] {
  const k = cameraOf(b.view);
  const sv = solve(b);
  const P2 = (p: V3): Vec => onPage(k, p);
  const pts: Vec[] = [];
  for (const s of ["left", "right"] as const) {
    const w = sv.wings[s];
    pts.push(P2(w.shoulder), P2(w.elbow), P2(w.wrist), P2(w.thumb));
    for (const f of FINGERS) {
      pts.push(...w.fingers[f].map(P2));
    }
    const l = sv.legs[s];
    pts.push(P2(l.knee), P2(l.ankle), P2(l.toes), P2(l.calcar));
    pts.push(...sv.ears[s].map(P2));
  }
  pts.push(...sv.tail.map(P2));
  pts.push(...blobOutline(b, sv.pose, k, sv.trunk));
  pts.push(...blobOutline(b, sv.pose, k, sv.head));
  pts.push(...blobOutline(b, sv.pose, k, sv.muzzle));
  if (sv.pose.hang >= 0.5) {
    const feet = [sv.legs.left.toes, sv.legs.right.toes].map(P2);
    const y = Math.max(...feet.map((p) => p[1])) + 0.1;
    pts.push(
      [Math.min(...feet.map((p) => p[0])) - 0.5, y],
      [Math.max(...feet.map((p) => p[0])) + 0.5, y],
    );
  }
  return pts;
}

/** The box of the animal in every mood and through its stroke, so it holds still whatever it does. */
export function batBounds(
  b: BatBuild,
): readonly [number, number, number, number] {
  const base: BatBuild = { ...b, flap: 0, call: 0, facing: "right" };
  const pts: Vec[] = [];
  for (const feeling of [...Object.values(BAT_MOOD_TABLE), b.feeling]) {
    const at = { ...base, feeling };
    pts.push(...reach(at));
    if (feeling.hang === 0) {
      for (const flap of [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875]) {
        pts.push(...reach({ ...at, flap }));
      }
    }
  }
  if (b.call !== 0 || b.prey !== undefined) {
    const sv = solve({ ...base, feeling: BAT_MOOD_TABLE["flying"]! });
    const k = cameraOf(b.view);
    const m = onPage(k, sv.mouth);
    const D = (b.prey ?? b.range) + 0.35;
    pts.push([m[0] - D, m[1] - D], [m[0] + D, m[1] + D]);
  }
  const pad = 0.05;
  const box: [number, number, number, number] = [
    Math.min(...pts.map((p) => p[0])) - pad,
    Math.min(...pts.map((p) => p[1])) - pad,
    Math.max(...pts.map((p) => p[0])) + pad,
    Math.max(...pts.map((p) => p[1])) + pad,
  ];
  return b.facing === "left" ? mirrored(box) : box;
}

// ----- Props --------------------------------------------------------------------------

const proportions = z
  .object({
    body: z.number().positive().max(4).default(1.3),
    head: z.number().positive().max(2).default(0.42),
    muzzle: z.number().positive().max(0.7).default(0.3),
    ear: z.number().min(0).max(2).default(0.37),
    tragus: z.number().min(0).max(1).default(0.22),
    eye: z.number().positive().max(0.3).default(0.05),
    humerus: z.number().positive().max(2).default(0.62),
    thumb: z.number().positive().max(1).default(0.166),
    digit2: z.number().positive().max(3).default(0.9),
    digit3: z.number().positive().max(3).default(1.669),
    digit4: z.number().positive().max(3).default(1.43),
    digit5: z.number().positive().max(3).default(1.336),
    leg: z.number().positive().max(2).default(0.455),
    foot: z.number().positive().max(1).default(0.25),
    calcar: z.number().min(0).max(2).default(0.47),
    tail: z.number().min(0).max(3).default(0.97),
  })
  .prefault({});

const props = z.object({
  /** A species by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  ears: z.enum(BAT_EARS).default("pointed"),
  tail: z.enum(BAT_TAILS).default("long"),
  indexClaw: z.boolean().default(false),
  clicks: z.boolean().default(false),
  proportions,
  color: z.string().default("#7a5a3e"),
  belly: z.string().optional(),
  membrane: z.string().optional(),
  skin: z.string().optional(),
  collar: z.string().optional(),
  outline: z.string().optional(),
  mood: z.string().default("flying"),
  spread: z.number().optional(),
  stroke: z.number().optional(),
  hang: z.number().optional(),
  flap: z.number().default(0),
  call: z.number().default(0),
  prey: z.number().positive().max(12).optional(),
  range: z.number().positive().max(12).default(3),
  view: z.enum(BAT_VIEWS).default("below"),
  facing: z.enum(["right", "left"]).default("right"),
});

type Props = z.infer<typeof props>;

function feelingOf(p: Props): BatFeeling {
  const m = BAT_MOOD_TABLE[p.mood];
  if (m === undefined || !BAT_MOODS.includes(p.mood)) {
    throw new RenderError(
      `there is no mood "${p.mood}"${suggest(p.mood, BAT_MOODS)}; a Bat's moods are ${BAT_MOODS.join(", ")}`,
      "mood",
    );
  }
  return {
    spread: clamp(p.spread ?? m.spread),
    stroke: clamp(p.stroke ?? m.stroke, -1.5, 1.5),
    hang: clamp(p.hang ?? m.hang),
  };
}

function buildOf(p: Props): BatBuild {
  const feeling = feelingOf(p);
  if (p.flap !== 0 && feeling.hang > 0) {
    throw new RenderError(
      `"flap" counts wingbeats in flight, and a bat hanging to roost folds its wings: give "mood": "flying", or leave "flap" out`,
      "flap",
    );
  }
  if (
    p.hang !== undefined &&
    p.hang > 0 &&
    p.view !== "side" &&
    p.view !== "front"
  ) {
    throw new RenderError(
      `a bat hanging to roost is drawn from the side or the front: give "view": "side" or "front"`,
      "view",
    );
  }
  if (feeling.hang > 0 && p.view !== "side" && p.view !== "front") {
    throw new RenderError(
      `a roosting bat hangs head down, and is drawn from the side or the front: give "view": "side" or "front"`,
      "view",
    );
  }
  // Only the rousettes click their tongues to echolocate, and they are
  // fruit bats, which eat fruit: the Egyptian fruit bat "is a frugivore"
  // (Wikipedia, "Egyptian fruit bat"). Their clicks find the way, and
  // come back from what lies ahead, with no insect there.
  if (p.prey !== undefined && p.clicks) {
    throw new RenderError(
      `a bat that clicks its tongue to echolocate is a fruit bat, which eats fruit and hunts no insect: leave "prey" out; "call" counts its clicks, which echo back from what lies "range" ahead`,
      "prey",
    );
  }
  if (p.prey !== undefined && feeling.hang > 0) {
    throw new RenderError(
      `"prey" is an insect ahead of a bat in flight, and a roosting bat hunts nothing: leave "prey" out, or give "mood": "flying"`,
      "prey",
    );
  }
  const fur = named(p.color, {});
  const membrane =
    p.membrane === undefined ? toned(fur, -0.2) : named(p.membrane, {});
  return {
    q: p.proportions,
    ears: p.ears,
    tail: p.tail,
    indexClaw: p.indexClaw,
    clicks: p.clicks,
    colors: {
      fur,
      belly: p.belly === undefined ? toned(fur, 0.12) : named(p.belly, {}),
      membrane,
      skin: p.skin === undefined ? mix(membrane, fur, 0.4) : named(p.skin, {}),
      ...(p.collar === undefined ? {} : { collar: named(p.collar, {}) }),
    },
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    feeling,
    flap: p.flap,
    call: p.call,
    prey: p.prey,
    range: p.range,
    view: p.view,
    facing: p.facing,
  };
}

function buildIn(p: Props, ctx: RenderContext | undefined): BatBuild {
  const was = ctx?.between;
  if (was === undefined) {
    return buildOf(p);
  }
  const from = was.from as Props;
  const { facing, squash } = turning(from.facing, p.facing, was.t);
  if (squash === 1) {
    return buildOf(p);
  }
  const b = buildOf({ ...p, facing });
  const middle = (box: readonly number[]): number => (box[0]! + box[2]!) / 2;
  const about = middle(batBounds(buildOf(p)));
  return {
    ...b,
    turn: { squash, about, shift: about - middle(batBounds(b)) },
  };
}

/**
 * The parts a bat draws at other moments but not now, each with when it
 * shows, and its eyes where the view hides them.
 */
function absentOf(b: BatBuild): Record<string, string> {
  return unseenIn(
    ["eye"],
    b.view,
    // Hanging, it is drawn from the side or the front only.
    b.feeling.hang > 0 ? (["side", "front"] as const) : BAT_VIEWS,
    (view) =>
      new Set(
        eyesShown(cameraOf(view), solve({ ...b, view })).length > 0
          ? ["eye"]
          : [],
      ),
    momentAbsent(b),
  );
}

/** The parts a bat draws at other moments but not now, each with when it shows. */
function momentAbsent(b: BatBuild): Record<string, string> {
  const out: Record<string, string> = {};
  const now = soundOf(b);
  const at = Math.round(b.call * 100) / 100;
  if (!now.call) {
    out["call"] =
      b.call === 0
        ? `a call is drawn while "call" counts calls: animate it from 0 to 1 for one, and each spreads from the mouth`
        : `a call is drawn over the first half of each count of "call", as it spreads from the mouth to the prey, and call is ${at} here`;
  }
  if (!now.echo) {
    out["echo"] = !echoes(b)
      ? `an echo comes back from prey: give "prey", how many forearms ahead an insect flies, and count calls with "call"`
      : `an echo is drawn over the second half of each count of "call", as it comes back from ${b.prey === undefined ? "what lies ahead" : "the prey"}, and call is ${at} here`;
  }
  if (b.prey === undefined) {
    out["prey"] =
      `prey is drawn when "prey" gives how many forearms ahead of the bat an insect flies`;
  }
  if (b.feeling.hang < 0.5) {
    out["perch"] =
      `the perch is drawn while the bat hangs to roost: give "mood": "roosting", from the side or the front`;
  }
  return out;
}

export const Bat = component({
  describe:
    'A bat, its wing a hand. The humerus, the forearm, a clawed thumb and four long fingers (digit2 to digit5) with the membrane stretched between them, the propatagium before the arm, the dactylopatagium between the fingers, the plagiopatagium from the fifth finger to the body and the ankle, the uropatagium between the legs and tail, held out by the calcar. asset names a species, as scene_library {"assets": "…"} finds them; props beside it change its build. view: below (the default, the wing as a field guide shows it), above, side or front. ears: pointed or rounded; tail: long (in its membrane) or short; indexClaw: true (a fruit bat\'s claw on the second finger); clicks: true (it echolocates by pairs of tongue clicks, not calls from its larynx). proportions, over the forearm: body, head, muzzle, ear, tragus, eye, humerus, thumb, digit2 to digit5, leg, foot, calcar, tail. color (fur), belly, membrane, skin, collar. mood: flying, gliding or roosting (hanging head down by its feet, wings folded; from the side or front); or drive spread (0 folded to 1), stroke (the wings\' angle up or down, -1.5 to 1.5) and hang (0 to 1). flap counts wingbeats, the wings swinging down and up, folding a little on the way up: animate a param from 0 to 3 for three. call counts echolocation calls: each a pulse from the mouth, and with prey (an insect that many forearms ahead) its echo coming back; range is how far a call is drawn without prey, and from there a fruit bat\'s clicks (clicks: true) echo back, as off the way ahead. facing: right or left. Anchors: head, mouth, muzzle, eye, ear, tragus, body, humerus, elbow, forearm, wrist, thumb, metacarpals, phalanges, digit2, digit3, digit4, digit5, wingtip, propatagium, dactylopatagium, plagiopatagium, uropatagium, calcar, leg, foot, tail, call, echo, prey. Keyed parts: body, head, muzzle, ears, tragus, eyes, collar, leftWing and rightWing (each with membranes, propatagium, dactylopatagium, plagiopatagium, bones, humerus, forearm, metacarpals, phalanges, thumb, claws), uropatagium, legs, feet, toeClaws, calcar, tail, call, echo, prey, perch.',
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["facing"],
  render: (p: Props, ctx) => drawBat(buildIn(p, ctx)),
  anchors: (p: Props, ctx) => batAnchors(buildIn(p, ctx)),
  absent: (p: Props, ctx) => absentOf(buildIn(p, ctx)),
  bounds: (p: Props) => batBounds(buildOf(p)),
});

/** The build a species' props make, for its measures. */
export function batBuild(p: Record<string, unknown>): BatBuild {
  return buildOf(props.parse(p));
}
