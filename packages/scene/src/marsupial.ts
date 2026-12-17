/**
 * Marsupial: a kangaroo or a koala built from its parts, seen from the
 * side (notebooks/assets.md, "Marsupial").
 *
 * A marsupial bears its young tiny, after a month's gestation, and
 * carries it in a pouch on her belly, where it fastens on a teat and
 * grows. The pouch's opening is a parameter of the build: a kangaroo's
 * opens forward, toward her head, so a joey looks out over its lip; a
 * koala's opens backward, toward her rear, held shut by a sphincter, so
 * her joey looks out downward. `joey` takes one through its stages:
 * newborn on the teat, furred in the pouch, its head out, and out of
 * the pouch, at her foot or on her back. `section` cuts the pouch's near
 * wall away to show its lining, the teats and the joey inside.
 *
 * The body is a tube in 3D, as Monotreme's and Salamander's are (tube.ts):
 * stations from the nose to the tail's tip, laid in the body's own
 * plane by the direction each faces, so the same body sits up, hops,
 * grazes or hugs a tree. The limbs are two bones each, solved onto what
 * they stand on or grip, the far ones drawn behind the body a step
 * darker. Lengths are over the head and body, the field measure.
 *
 * A kangaroo hops on its hind legs, both together, its tail held out
 * behind to balance; slowly, it walks on five: its forefeet and tail
 * planted while the hind legs swing forward together (O'Connor and
 * others 2014). A koala sits in a tree, clings to it, sleeps in it, or
 * walks on the ground between trees, gripping with two fingers against
 * three.
 */

import { isDark, mirrored, painted, silhouette, toned } from "./anatomy.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { circle, ellipse, group, mix, named, path, polygon } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, cycle, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { turning } from "./posing.ts";
import { suggest } from "./suggest.ts";
import type {
  Camera,
  Drawn,
  Piece,
  SegmentStyle,
  Station,
  V3,
} from "./tube.ts";
import {
  add3,
  capsule,
  cross3,
  depthOf,
  drawOrder,
  drawSegments,
  facingAt,
  len3,
  lerp3,
  norm3,
  piecesBetween,
  profile,
  project,
  scale3,
  strip,
  sub3,
  surface,
  tonerOf,
  twoBone3,
} from "./tube.ts";

/** The head and body's length, the nose to the tail's root, in the drawing's units. */
const HB = 2;
const TOL = HB / 1000;
const RAD = Math.PI / 180;
const DARK = "#17120f";
const GLINT = "#fbfaf7";
const CLAW = "#2a2420";
const LINING = "#d39892";
const NEWBORN = "#e6a49c";
const BARK = "#7d6b58";

/** Degrees above the ground the side view looks from: low, so the far feet show beside the near. */
const ELEVATION = 10;
const CAM: Camera = {
  cos: libm.cos(ELEVATION * RAD),
  sin: libm.sin(ELEVATION * RAD),
};

const polygonFit = (
  pts: readonly Vec[],
  opts?: Parameters<typeof polygon>[1],
): ReturnType<typeof polygon> => polygon(P.simplifiedLoop(pts, TOL), opts);

// ----- The build --------------------------------------------------------------

export const MARSUPIAL_FORMS = ["kangaroo", "koala"] as const;
export type MarsupialForm = (typeof MARSUPIAL_FORMS)[number];
export const MARSUPIAL_OPENINGS = ["forward", "backward"] as const;

/** Each form's moods: what each does with its body. */
export const MARSUPIAL_MOODS: Readonly<
  Record<MarsupialForm, readonly string[]>
> = {
  kangaroo: ["calm", "alert", "grazing", "hopping"],
  koala: ["calm", "sleeping", "clinging", "walking"],
};

/** What is measured on the animal, each over its head and body length. */
export interface MarsupialProportions {
  /** The head, the nose to the back of the skull. */
  readonly head: number;
  readonly neck: number;
  /** The trunk's greatest depth, back to belly. */
  readonly girth: number;
  readonly tail: number;
  /** The forelimb, shoulder to wrist. */
  readonly arm: number;
  readonly thigh: number;
  readonly shank: number;
  /** The hind foot, heel to the tip of its longest toe. */
  readonly foot: number;
  readonly ear: number;
}

export interface MarsupialColors {
  readonly fur: string;
  readonly belly: string;
  readonly nose: string;
}

export interface MarsupialBuild {
  readonly form: MarsupialForm;
  readonly sex: "male" | "female";
  readonly opening: (typeof MARSUPIAL_OPENINGS)[number];
  readonly cheeks: boolean;
  readonly q: MarsupialProportions;
  readonly colors: MarsupialColors;
  readonly outline?: string;
  readonly mood: string;
  readonly hop: number;
  readonly walk: number;
  /** The joey's stage, 0 none to 4 out of the pouch. */
  readonly joey: number;
  readonly section: boolean;
  readonly facing: "right" | "left";
  /** A joey's own build: drawn small, curled in the pouch. */
  readonly young?: { readonly stage: number };
  readonly turn?: { squash: number; about: number; shift: number };
}

// ----- The body's plan ---------------------------------------------------------

/** Where things lie along the midline, in head and body lengths from the nose. */
interface Plan {
  readonly h: number;
  readonly n: number;
  /** The shoulder's and the hip's roots. */
  readonly sh: number;
  readonly hip: number;
  /** The tail's tip: 1 plus the tail. */
  readonly end: number;
  readonly s: readonly number[];
}

function planOf(b: MarsupialBuild): Plan {
  const h = b.q.head;
  const n = b.q.neck;
  const s: number[] = [];
  for (let i = 0; i <= 14; i++) {
    s.push(h * (1 - libm.cos((Math.PI * i) / 28)));
  }
  for (let i = 1; i <= 5; i++) {
    s.push(h + (n * i) / 5);
  }
  for (let i = 1; i <= 28; i++) {
    s.push(lerp(h + n, 1, i / 28));
  }
  const tail = Math.max(0.02, b.q.tail);
  const tn = b.form === "kangaroo" ? 26 : 4;
  for (let i = 1; i <= tn; i++) {
    s.push(1 + (tail * i) / tn);
  }
  return {
    h,
    n,
    sh: h + n + 0.05,
    hip: 0.86,
    end: 1 + tail,
    s,
  };
}

/** The half depth at s, in head and body lengths. */
function depthAt(b: MarsupialBuild, pl: Plan, s: number): number {
  const g = b.q.girth / 0.26;
  if (b.form === "kangaroo") {
    if (s <= pl.h) {
      // A long muzzle, the skull deepest behind the eyes.
      return (
        profile([
          [0, 0.017],
          [0.06, 0.026],
          [0.3, 0.036],
          [0.6, 0.05],
          [0.8, 0.056],
          [1, 0.05],
        ])(s / pl.h) *
        (b.q.head / 0.21)
      );
    }
    if (s <= pl.h + pl.n) {
      return lerp(0.046, 0.05, (s - pl.h) / pl.n) * g;
    }
    if (s <= 1) {
      // Pear-shaped: a narrow chest, the weight in the belly and hips.
      return (
        profile([
          [0, 0.47],
          [0.15, 0.61],
          [0.55, 0.85],
          [0.8, 1],
          [0.93, 0.89],
          [1, 0.68],
        ])((s - pl.h - pl.n) / (1 - pl.h - pl.n)) *
        (b.q.girth / 2)
      );
    }
    const u = (s - 1) / (pl.end - 1);
    // The tail thick at its root, tapering to a rounded tip.
    return (
      profile([
        [0, 0.07],
        [0.15, 0.05],
        [0.6, 0.026],
        [0.94, 0.013],
        [1, 0.006],
      ])(u) * g
    );
  }
  if (s <= pl.h) {
    // A broad, round head.
    return (
      profile([
        [0, 0.04],
        [0.12, 0.064],
        [0.4, 0.094],
        [0.7, 0.104],
        [0.9, 0.096],
        [1, 0.085],
      ])(s / pl.h) *
      (b.q.head / 0.24)
    );
  }
  if (s <= pl.h + pl.n) {
    return 0.58 * (b.q.girth / 2);
  }
  if (s <= 1) {
    return (
      profile([
        [0, 0.66],
        [0.3, 0.9],
        [0.62, 1],
        [0.86, 0.93],
        [1, 0.66],
      ])((s - pl.h - pl.n) / (1 - pl.h - pl.n)) *
      (b.q.girth / 2)
    );
  }
  // A stub of a tail, hidden in the rump's fur.
  return lerp(0.45, 0.06, (s - 1) / (pl.end - 1)) * (b.q.girth / 2);
}

/** The half width over the half depth at s. */
function widthRatio(b: MarsupialBuild, pl: Plan, s: number): number {
  if (b.form === "kangaroo") {
    return s <= pl.h ? 0.82 : s <= 1 ? 0.86 : 0.92;
  }
  return s <= pl.h ? 1.12 : 0.96;
}

// ----- Stances ----------------------------------------------------------------------

/** Where a limb's end goes, and how its paw lies. */
interface Goal {
  /** The wrist or ankle. */
  readonly end: V3;
  /** From the end to the paw's ball or knuckles. */
  readonly paw: V3;
  /** From the ball on to the digits' tips. */
  readonly toe: V3;
  /** Which way the elbow or knee bends. */
  readonly pole: V3;
  /** How far the digits curl round what they grip, 0 flat to 1. */
  readonly grip: number;
}

interface Roots {
  readonly shoulder: readonly [V3, V3];
  readonly hip: readonly [V3, V3];
  readonly st: readonly Station[];
  readonly pl: Plan;
}

/** What the tail does: free at its angles, or bent down to lie along the ground. */
interface TailPose {
  /** The direction toward the head at its root and at its tip, in degrees. */
  readonly base: number;
  readonly tip: number;
  /** Lying on the ground with this much under it (0 on it), or null held free. */
  readonly ground: number | null;
}

/** A tree the koala sits in or clings to: a trunk, and a branch it sits on. */
export interface Tree {
  /** The trunk's axis, its x, and its radius; it stands from `z0` to `z1`. */
  readonly x: number;
  readonly r: number;
  readonly z0: number;
  readonly z1: number;
  /** The branch it sits on: from the trunk at `bz`, back and up at `ba` degrees, `bl` long, `br` thick. */
  readonly branch?: {
    readonly z: number;
    readonly a: number;
    readonly l: number;
    readonly r: number;
  };
}

interface Stance {
  /** The directions toward the head of the trunk, neck and head, in degrees above level. */
  readonly trunk: number;
  readonly neck: number;
  readonly head: number;
  /** The hip joint's height. */
  readonly hipZ: number;
  readonly tail: TailPose;
  /** Ears turned back from upright, in degrees. */
  readonly ears: number;
  readonly shut: boolean;
  readonly tree: Tree | null;
  readonly goals: (r: Roots) => {
    readonly fore: readonly [Goal, Goal];
    readonly hind: readonly [Goal, Goal];
  };
}

const X: V3 = [1, 0, 0];

const dir = (deg: number): V3 => [libm.cos(deg * RAD), 0, libm.sin(deg * RAD)];
const shifted = (p: V3, dx: number, dz: number): V3 => [
  p[0] + dx,
  p[1],
  p[2] + dz,
];

/** A hind foot with its ball on the ground at x, its heel raised `heel` degrees. */
function footDown(b: MarsupialBuild, x: number, y: number, heel: number): Goal {
  const F = b.q.foot * HB;
  const r = 0.012 * HB;
  const ball: V3 = [x, y, r];
  const toBall = BALL[b.form] * F;
  const end = add3(
    ball,
    scale3([-libm.cos(heel * RAD), 0, libm.sin(heel * RAD)], toBall),
  );
  return {
    end,
    paw: norm3(sub3(ball, end)),
    toe: X,
    pole: X,
    grip: 0,
  };
}

/** How far along a hind foot, from the heel, its toes start. */
const BALL: Readonly<Record<MarsupialForm, number>> = {
  kangaroo: 0.7,
  koala: 0.55,
};

/** A forefoot planted flat on the ground at x. */
function handDown(x: number, y: number, pole: V3 = [-1, 0, -0.3]): Goal {
  return {
    end: [x, y, 0.016 * HB],
    paw: norm3([1, 0, -0.35]),
    toe: X,
    pole,
    grip: 0,
  };
}

/** A paw held free, its end at p, pointing along `paw`. */
function held(p: V3, paw: V3, pole: V3, grip = 0.4): Goal {
  const d = norm3(paw);
  return { end: p, paw: d, toe: d, pole, grip };
}

const KANGAROO_STEP = 0.7;
const HOP_DUTY = 0.36;
const HOP_HEIGHT = 0.16;

/** A bump from 0 to 1 and back over [a, b] of a cycle, phase wrapped. */
function bump(phase: number, a: number, b: number): number {
  const u = (((phase - a) % 1) + 1) % 1;
  const span = (((b - a) % 1) + 1) % 1;
  return u < span ? libm.sin((Math.PI * u) / span) : 0;
}

/**
 * Where a foot is along the body through one stride, in place: planted
 * from `on` to `off` of the cycle, sliding back by `reach`, then swung
 * forward. Returns how far ahead of its middle, and how high it lifts.
 */
function stepping(
  phase: number,
  on: number,
  off: number,
  reach: number,
): [number, number] {
  const span = (((off - on) % 1) + 1) % 1;
  const u = (((phase - on) % 1) + 1) % 1;
  if (u < span) {
    return [reach * (0.5 - u / span), 0];
  }
  const t = (u - span) / (1 - span);
  return [reach * (-0.5 + smoothstep(t)), libm.sin(Math.PI * t)];
}

function kangarooStance(
  b: MarsupialBuild,
  mood: string,
  phase: number,
): Stance {
  const H = HB;
  if (mood === "pouched") {
    // A joey in the pouch: sitting up, its legs folded under it and its
    // tail curled forward between them.
    return {
      trunk: 78,
      neck: 70,
      head: 15,
      hipZ: 0.12 * H,
      tail: { base: 100, tip: 170, ground: null },
      ears: 30,
      shut: (b.young?.stage ?? 4) < 1.8,
      tree: null,
      goals: (r) => ({
        fore: [0, 1].map((i) =>
          held(
            shifted(r.shoulder[i]!, 0.07 * H, -0.08 * H),
            [0.4, 0, -1],
            [-1, 0, -0.4],
          ),
        ) as unknown as [Goal, Goal],
        hind: [0, 1].map((i) => {
          const hip = r.hip[i]!;
          return held(shifted(hip, 0.05 * H, -0.08 * H), [0.5, 0, 1], X, 0);
        }) as unknown as [Goal, Goal],
      }),
    };
  }
  if (mood === "hopping") {
    const psi = phase - Math.round(phase);
    const d = HOP_DUTY;
    const stance = Math.abs(psi) <= d / 2;
    const tau = stance
      ? 0
      : (psi > 0 ? psi - d / 2 : psi + 1 - d / 2) / (1 - d);
    const reach = 0.24 * H;
    const hipZ = stance
      ? (0.42 - 0.04 * (1 - libm.pow((2 * psi) / d, 2))) * H
      : 0.42 * H + HOP_HEIGHT * H * 4 * tau * (1 - tau);
    // The tail swings up as the legs swing forward, and down as they push back.
    const tailBase = -4 + 10 * libm.cos(2 * Math.PI * phase);
    return {
      trunk: 28 + 4 * libm.sin(2 * Math.PI * phase),
      neck: 45,
      head: 0,
      hipZ,
      tail: { base: tailBase, tip: tailBase - 12, ground: null },
      ears: 25,
      shut: false,
      tree: null,
      goals: (r) => {
        const hind = [0, 1].map((i) => {
          const y = r.hip[i]![1];
          const lag = i === 0 ? 0 : 0.03 * H;
          if (stance) {
            const x = -(psi / (d / 2)) * (reach / 2) * 2 + lag;
            return footDown(
              b,
              x,
              y,
              lerp(30, 58, smoothstep((psi / (d / 2) + 1) / 2)),
            );
          }
          // In the air: from pushing off behind to reaching forward to land,
          // relative to the hip.
          const off = footDown(b, -reach + lag, y, 58);
          const land = footDown(b, reach + lag, y, 30);
          const lift = hipZ - 0.42 * H;
          const u = smoothstep(tau);
          const end = lerp3(off.end, land.end, u);
          return {
            ...land,
            end: [
              end[0] - 0.08 * H * libm.sin(Math.PI * tau),
              y,
              end[2] + lift + 0.05 * H * libm.sin(Math.PI * tau),
            ] as V3,
            paw: norm3(lerp3(off.paw, land.paw, u)),
            // The toes flat on the ground as they leave it, hanging down
            // only once clear of it, and flat again to land.
            toe: dir(-40 * libm.sin(Math.PI * tau)),
          };
        });
        return {
          fore: [0, 1].map((i) =>
            held(
              shifted(r.shoulder[i]!, (0.08 + 0.02 * i) * H, -0.13 * H),
              [0.5, 0, -1],
              [-1, 0, -0.5],
            ),
          ) as unknown as [Goal, Goal],
          hind: hind as unknown as [Goal, Goal],
        };
      },
    };
  }
  if (mood === "grazing") {
    // On five: the forefeet and the tail down, the hind feet flat. A
    // walk (O'Connor and others 2014, figure 1): the forefeet plant at
    // the stride's start, the tail at a fifth of it, and the hind legs
    // swing forward together between 0.18 and 0.42 while the forefeet
    // and the tail hold the body up; the forefeet leave at 0.55, the
    // tail at 0.7. At rest on whole counts, all five down (0.5).
    const walking = b.walk !== 0;
    const psi = walking ? (((phase + 0.5) % 1) + 1) % 1 : 0.5;
    const S = KANGAROO_STEP * H;
    const [fx, fl] = stepping(psi, 0, 0.55, 0.55 * S);
    const [hx, hl] = stepping(psi, 0.42, 0.18, 0.76 * S);
    const [, tl] = stepping(psi, 0.2, 0.7, 0.5 * S);
    const vault = bump(psi, 0.12, 0.48);
    return {
      trunk: -16 - 4 * vault,
      neck: -40,
      head: -66,
      hipZ: (0.33 + 0.05 * vault) * H,
      tail: { base: 40 + 8 * tl, tip: -4, ground: 0.07 * H * tl },
      ears: 15,
      shut: false,
      tree: null,
      goals: (r) => ({
        fore: [0, 1].map((i) => {
          const sh = r.shoulder[i]!;
          return {
            ...handDown(
              sh[0] + 0.05 * H + fx + (i === 1 ? 0.04 * H : 0),
              sh[1],
            ),
            end: [
              sh[0] + 0.05 * H + fx + (i === 1 ? 0.04 * H : 0),
              sh[1],
              0.016 * H + 0.06 * H * fl,
            ] as V3,
          };
        }) as unknown as [Goal, Goal],
        hind: [0, 1].map((i) => {
          const g = footDown(
            b,
            0.18 * H + hx + (i === 1 ? 0.05 * H : 0),
            r.hip[i]![1],
            4,
          );
          return { ...g, end: shifted(g.end, 0, 0.07 * H * hl) };
        }) as unknown as [Goal, Goal],
      }),
    };
  }
  const alert = mood === "alert";
  return {
    trunk: alert ? 72 : 52,
    neck: alert ? 86 : 72,
    head: alert ? 4 : -6,
    hipZ: (alert ? 0.5 : 0.3) * H,
    tail: { base: alert ? 84 : 66, tip: -3, ground: 0 },
    ears: alert ? 0 : 14,
    shut: false,
    tree: null,
    goals: (r) => ({
      fore: [0, 1].map((i) => {
        const sh = r.shoulder[i]!;
        return alert
          ? held(
              shifted(sh, (0.1 + 0.02 * i) * H, -0.1 * H),
              [0.6, 0, -1],
              [-1, 0, -0.6],
            )
          : held(
              shifted(sh, (0.06 + 0.03 * i) * H, -0.21 * H),
              [0.3, 0, -1],
              [-1, 0, 0.2],
            );
      }) as unknown as [Goal, Goal],
      hind: [0, 1].map((i) =>
        // Resting, it sits back on its heels, the whole foot down; alert,
        // it rises onto its toes.
        footDown(
          b,
          (alert ? 0.12 : 0.18) * H + (i === 1 ? 0.05 * H : 0),
          r.hip[i]![1],
          alert ? 30 : 5,
        ),
      ) as unknown as [Goal, Goal],
    }),
  };
}

const KOALA_STEP = 0.4;
const KOALA_DUTY = 0.65;

function koalaStance(b: MarsupialBuild, mood: string, phase: number): Stance {
  const H = HB;
  if (mood === "pouched") {
    // A joey in the pouch, curled: its head down to its chest, its limbs drawn in.
    return {
      trunk: 70,
      neck: 30,
      head: -30,
      hipZ: 0.12 * H,
      tail: { base: 0, tip: 0, ground: null },
      ears: 20,
      shut: (b.young?.stage ?? 4) < 1.8,
      tree: null,
      goals: (r) => ({
        fore: [0, 1].map((i) =>
          held(
            shifted(r.shoulder[i]!, 0.1 * H, -0.08 * H),
            [0.5, 0, -1],
            [-1, 0, -0.4],
          ),
        ) as unknown as [Goal, Goal],
        hind: [0, 1].map((i) =>
          held(shifted(r.hip[i]!, 0.12 * H, 0.02 * H), [0.6, 0, 0.6], X, 0.3),
        ) as unknown as [Goal, Goal],
      }),
    };
  }
  if (mood === "walking") {
    // On all fours, the feet in a lateral sequence: hind, fore, other hind, other fore (judged).
    const S = KOALA_STEP * H;
    return {
      trunk: 6,
      neck: 18,
      head: -8,
      hipZ: 0.33 * H,
      tail: { base: 20, tip: 20, ground: null },
      ears: 10,
      shut: false,
      tree: null,
      goals: (r) => {
        const off = (k: number): [number, number] =>
          b.walk === 0
            ? [0, 0]
            : stepping(phase, k, k + KOALA_DUTY, KOALA_DUTY * S);
        return {
          fore: [0, 1].map((i) => {
            const sh = r.shoulder[i]!;
            const [x, l] = off(i === 0 ? 0.25 : 0.75);
            const g = handDown(
              sh[0] + 0.04 * H + x + (i === 1 ? 0.05 * H : 0),
              sh[1],
              [-1, 0, 0.2],
            );
            return {
              ...g,
              end: shifted(g.end, 0, 0.05 * H * l),
              paw: norm3([1, 0, -0.5]),
            };
          }) as unknown as [Goal, Goal],
          hind: [0, 1].map((i) => {
            const hp = r.hip[i]!;
            const [x, l] = off(i === 0 ? 0 : 0.5);
            return {
              end: [
                hp[0] + 0.04 * H + x + (i === 1 ? 0.05 * H : 0),
                hp[1],
                0.03 * H + 0.05 * H * l,
              ] as V3,
              paw: X,
              toe: X,
              pole: X,
              grip: 0,
            };
          }) as unknown as [Goal, Goal],
        };
      },
    };
  }
  const clinging = mood === "clinging";
  const sleeping = mood === "sleeping";
  const tree: Tree = clinging
    ? { x: 0.36 * H, r: 0.15 * H, z0: -0.3 * H, z1: 1.25 * H }
    : {
        x: 0.4 * H,
        r: 0.15 * H,
        z0: -0.45 * H,
        z1: 1.1 * H,
        branch: { z: -0.16 * H, a: 12, l: 0.75 * H, r: 0.07 * H },
      };
  return {
    trunk: clinging ? 86 : sleeping ? 70 : 78,
    neck: clinging ? 70 : sleeping ? 10 : 66,
    head: clinging ? 22 : sleeping ? -58 : 8,
    hipZ: 0.05 * H,
    tail: { base: 70, tip: 70, ground: null },
    ears: sleeping ? 35 : 10,
    shut: sleeping,
    tree,
    goals: (r) => {
      // Each paw on the trunk's side facing it, its digits round it.
      const onTree = (y: number, zz: number): V3 => [
        tree.x - 0.62 * tree.r,
        y,
        zz,
      ];
      const sh = r.shoulder;
      const hp = r.hip;
      const fore = [0, 1].map((i) => {
        const zz = clinging
          ? sh[i]![2] + (i === 0 ? 0.2 : 0.3) * H
          : sleeping
            ? sh[i]![2] - (i === 0 ? 0.06 : 0.0) * H
            : sh[i]![2] + (i === 0 ? 0.06 : 0.16) * H;
        return held(
          onTree(sh[i]![1] * 1.4, zz),
          [1, 0, 0.25],
          [-0.3, 0, -1],
          1,
        );
      });
      const hind = [0, 1].map((i) => {
        const zz = clinging
          ? hp[i]![2] + (i === 0 ? 0.02 : 0.1) * H
          : hp[i]![2] - (i === 0 ? 0.12 : 0.05) * H;
        return held(onTree(hp[i]![1] * 1.3, zz), [1, 0, 0.5], [1, 0, 0.3], 1);
      });
      return {
        fore: fore as unknown as [Goal, Goal],
        hind: hind as unknown as [Goal, Goal],
      };
    },
  };
}

function stanceOf(b: MarsupialBuild, mood: string, phase: number): Stance {
  return b.form === "kangaroo"
    ? kangarooStance(b, mood, phase)
    : koalaStance(b, mood, phase);
}

// ----- The body in 3D ---------------------------------------------------------------

interface Limb {
  readonly key: string;
  readonly name: "fore" | "hind";
  /** -1 the animal's right, near the viewer; 1 its left, far. */
  readonly side: -1 | 1;
  readonly root: V3;
  readonly joint: V3;
  readonly end: V3;
  readonly goal: Goal;
  /** Radii at the root, the joint and the end. */
  readonly r: readonly [number, number, number];
}

interface Body {
  readonly st: Station[];
  readonly pl: Plan;
  readonly stance: Stance;
  readonly limbs: Limb[];
}

/** The direction toward the head at s, with the tail bent so it ends `tipBend` along. */
function angleAt(
  b: MarsupialBuild,
  pl: Plan,
  sn: Stance,
  s: number,
  bend: number,
): number {
  const tt = pl.h + pl.n;
  if (s <= 1.04) {
    return profile([
      [0, sn.head],
      [0.55 * pl.h, sn.head],
      [pl.h + 0.5 * pl.n, sn.neck],
      [tt + 0.1, sn.trunk],
      [0.9, sn.trunk],
      [1.04, sn.tail.base],
    ])(s);
  }
  const u = (s - 1.04) / Math.max(1e-6, pl.end - 1.04);
  return lerp(sn.tail.base, sn.tail.tip, smoothstep(u / Math.max(0.02, bend)));
}

function stationsOf(
  b: MarsupialBuild,
  pl: Plan,
  sn: Stance,
  bend: number,
): Station[] {
  const pts: V3[] = [[0, 0, 0]];
  const angles: number[] = [angleAt(b, pl, sn, 0, bend)];
  for (let i = 1; i < pl.s.length; i++) {
    const a = angleAt(b, pl, sn, (pl.s[i - 1]! + pl.s[i]!) / 2, bend) * RAD;
    const ds = (pl.s[i]! - pl.s[i - 1]!) * HB;
    const [px, , pz] = pts[i - 1]!;
    pts.push([px - ds * libm.cos(a), 0, pz - ds * libm.sin(a)]);
    angles.push(angleAt(b, pl, sn, pl.s[i]!, bend));
  }
  return pts.map((p, i) => {
    const a = angles[i]! * RAD;
    const t: V3 = [libm.cos(a), 0, libm.sin(a)];
    const u: V3 = [-libm.sin(a), 0, libm.cos(a)];
    const s = pl.s[i]!;
    const ry = depthAt(b, pl, s) * HB;
    return { p, t, u, l: cross3(u, t), rx: ry * widthRatio(b, pl, s), ry };
  });
}

function stationAt(pl: Plan, st: readonly Station[], s: number): Station {
  let best = 0;
  for (let i = 1; i < pl.s.length; i++) {
    if (Math.abs(pl.s[i]! - s) < Math.abs(pl.s[best]! - s)) {
      best = i;
    }
  }
  return st[best]!;
}

/** The body's section at s, between the stations either side. */
function stationBetween(pl: Plan, st: readonly Station[], s: number): Station {
  let i = 1;
  while (i < pl.s.length - 1 && pl.s[i]! < s) {
    i++;
  }
  const s0 = pl.s[i - 1]!;
  const s1 = pl.s[i]!;
  const t = clamp((s - s0) / Math.max(1e-9, s1 - s0));
  const a = st[i - 1]!;
  const c = st[i]!;
  return {
    p: lerp3(a.p, c.p, t),
    t: norm3(lerp3(a.t, c.t, t)),
    u: norm3(lerp3(a.u, c.u, t)),
    l: a.l,
    rx: lerp(a.rx, c.rx, t),
    ry: lerp(a.ry, c.ry, t),
  };
}

/** The stations moved so the hip joint stands at x 0 and the stance's height. */
function placed(pl: Plan, st: Station[], hipZ: number): Station[] {
  const x = stationAt(pl, st, pl.hip);
  const joint = add3(x.p, scale3(x.u, -0.3 * x.ry));
  const d: V3 = [-joint[0], 0, hipZ - joint[2]];
  return st.map((q) => ({ ...q, p: add3(q.p, d) }));
}

/** How low the tail's underside comes, from the ground. */
function tailClearance(pl: Plan, st: readonly Station[]): number {
  let low = Infinity;
  for (let i = 0; i < st.length; i++) {
    if (pl.s[i]! > 1.05) {
      low = Math.min(low, st[i]!.p[2] - st[i]!.ry);
    }
  }
  return low;
}

function bodyOf(b: MarsupialBuild, mood: string, phase: number): Body {
  const pl = planOf(b);
  const sn = stanceOf(b, mood, phase);
  let st = placed(pl, stationsOf(b, pl, sn, 1), sn.hipZ);
  if (sn.tail.ground !== null) {
    // Bend the tail down only so far that it comes to the ground (or the
    // clearance) and runs on along it.
    const want = sn.tail.ground;
    let lo = 0.02;
    let hi = 1;
    if (tailClearance(pl, st) < want) {
      for (let k = 0; k < 22; k++) {
        const mid = (lo + hi) / 2;
        const trial = placed(pl, stationsOf(b, pl, sn, mid), sn.hipZ);
        if (tailClearance(pl, trial) < want) {
          hi = mid;
        } else {
          lo = mid;
        }
      }
      st = placed(pl, stationsOf(b, pl, sn, lo), sn.hipZ);
    }
  }
  // Nothing goes into the ground.
  st = st.map((q) =>
    q.p[2] < q.ry ? { ...q, p: [q.p[0], q.p[1], q.ry] as V3 } : q,
  );
  return { st, pl, stance: sn, limbs: limbsOf(b, pl, st, sn) };
}

const KANGAROO_LIMBS = {
  fore: [0.032, 0.024, 0.018],
  hind: [0.088, 0.04, 0.022],
} as const;
const KOALA_LIMBS = {
  fore: [0.052, 0.042, 0.034],
  hind: [0.07, 0.05, 0.036],
} as const;

function limbsOf(
  b: MarsupialBuild,
  pl: Plan,
  st: readonly Station[],
  sn: Stance,
): Limb[] {
  const shX = stationAt(pl, st, pl.sh);
  const hipX = stationAt(pl, st, pl.hip);
  const rootAt = (
    x: Station,
    down: number,
    outward: number,
    side: -1 | 1,
  ): V3 =>
    add3(
      x.p,
      add3(scale3(x.u, -down * x.ry), scale3(x.l, side * outward * x.rx)),
    );
  const koala = b.form === "koala";
  const shoulder = ([-1, 1] as const).map((sd) => rootAt(shX, 0.35, 0.62, sd));
  const hip = ([-1, 1] as const).map((sd) => rootAt(hipX, 0.3, 0.55, sd));
  const goals = sn.goals({
    shoulder: [shoulder[0]!, shoulder[1]!],
    hip: [hip[0]!, hip[1]!],
    st,
    pl,
  });
  const radii = koala ? KOALA_LIMBS : KANGAROO_LIMBS;
  const out: Limb[] = [];
  for (const name of ["fore", "hind"] as const) {
    const [a, c] =
      name === "fore"
        ? [0.48 * b.q.arm * HB, 0.52 * b.q.arm * HB]
        : [b.q.thigh * HB, b.q.shank * HB];
    for (const [i, side] of [
      [0, -1],
      [1, 1],
    ] as const) {
      const root = (name === "fore" ? shoulder : hip)[i]!;
      const goal = (name === "fore" ? goals.fore : goals.hind)[i];
      const ik = twoBone3(root, goal.end, a, c, goal.pole);
      out.push({
        key: `${name}leg${side === 1 ? "Far" : ""}`,
        name,
        side,
        root,
        joint: ik.joint,
        end: ik.end,
        goal,
        r: radii[name].map(
          (v) => v * HB * (b.q.girth / (koala ? 0.36 : 0.26)),
        ) as unknown as [number, number, number],
      });
    }
  }
  return out;
}

// ----- The pouch --------------------------------------------------------------------

/** How far along the trunk the pouch runs, from its cranial end to its caudal one. */
const POUCH: Readonly<Record<MarsupialForm, readonly [number, number]>> = {
  kangaroo: [0.44, 0.88],
  koala: [0.4, 0.84],
};

/** A joey's length over hers, at each whole stage (judged; notebooks/assets.md). */
const JOEY: Readonly<Record<MarsupialForm, readonly number[]>> = {
  kangaroo: [0, 0.026, 0.3, 0.38, 0.46],
  koala: [0, 0.028, 0.24, 0.3, 0.36],
};

export function joeyLength(form: MarsupialForm, stage: number): number {
  const t = JOEY[form];
  const s = clamp(stage, 0, 4);
  const i = Math.min(3, Math.floor(s));
  return lerp(t[i]!, t[i + 1]!, s - i);
}

/** Whether the joey is out of the pouch, at her foot or on her back. */
const outOf = (stage: number): boolean => stage >= 3.5;

interface Pouch {
  /** Its outline: the flank's line, then the bulging belly back. */
  readonly flank: V3[];
  readonly bulge: V3[];
  /** The deepest point inside, the opening's middle, and the lip's two ends. */
  readonly bottom: V3;
  readonly mouth: V3;
  readonly lip: readonly [V3, V3];
  /** The teats on the body wall inside. */
  readonly teats: V3[];
}

function pouchOf(b: MarsupialBuild, body: Body): Pouch | null {
  if (b.sex !== "female" || b.young !== undefined) {
    return null;
  }
  const { pl, st } = body;
  const [ua, ub] = POUCH[b.form];
  const t0 = pl.h + pl.n;
  const sOf = (u: number) => lerp(lerp(t0, 1, ua), lerp(t0, 1, ub), u);
  const forward = b.opening === "forward";
  const inside = b.joey > 0 && !outOf(b.joey);
  const jl = inside ? joeyLength(b.form, b.joey) : b.joey >= 3.5 ? 0.12 : 0;
  // Slack when empty; swelling with the joey it holds.
  const B = (0.02 + 0.45 * jl) * HB;
  const peak = forward ? 0.62 : 0.38;
  const flank: V3[] = [];
  const bulge: V3[] = [];
  const N = 16;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const x = stationBetween(pl, st, sOf(u));
    flank.push(surface(x, -BELLY, 1.0));
    const swell =
      u < peak
        ? libm.sin((Math.PI / 2) * (u / peak))
        : libm.cos((Math.PI / 2) * ((u - peak) / (1 - peak)));
    // The open end keeps a gape.
    const gape = forward ? 0.45 * (1 - u) * (1 - u) : 0.45 * u * u;
    const out = B * Math.max(gape, libm.pow(Math.max(0, swell), 0.8));
    bulge.push(add3(surface(x, -168, 1.0), scale3(x.u, -out)));
  }
  const o = forward ? 0 : N;
  const deep = forward ? Math.round(0.85 * N) : Math.round(0.15 * N);
  const lip: [V3, V3] = [flank[o]!, bulge[o]!];
  const wall = (u: number) =>
    surface(stationBetween(pl, st, sOf(u)), -172, 1.0);
  const teatsAt = b.form === "kangaroo" ? [0.5, 0.66] : [0.45];
  return {
    flank,
    bulge,
    bottom: lerp3(flank[deep]!, bulge[deep]!, 0.5),
    mouth: lerp3(lip[0], lip[1], 0.5),
    lip,
    teats: teatsAt.map((u) => wall(forward ? u : 1 - u)),
  };
}

// ----- The joey -------------------------------------------------------------------

/** A joey's build at a stage: her form, small, from pink and naked to furred. */
function youngBuild(b: MarsupialBuild): MarsupialBuild {
  const s = clamp(b.joey, 1, 4);
  const f = smoothstep((s - 1.15) / 0.8);
  const kangaroo = b.form === "kangaroo";
  const q = b.q;
  // A newborn is mostly head and forelimbs; its hind limbs are buds.
  const legs = lerp(0.35, 0.9, smoothstep((s - 1) / 2));
  return {
    ...b,
    sex: "male",
    joey: 0,
    section: false,
    hop: 0,
    walk: 0,
    cheeks: b.cheeks && f > 0.5,
    young: { stage: s },
    q: {
      ...q,
      head: q.head * lerp(1.5, 1.22, smoothstep((s - 1) / 3)),
      tail: kangaroo
        ? q.tail * lerp(0.35, 0.85, smoothstep((s - 1) / 3))
        : q.tail,
      thigh: q.thigh * legs,
      shank: q.shank * legs,
      foot: q.foot * legs,
      ear: q.ear * lerp(0.1, kangaroo ? 0.8 : 1, f),
    },
    colors: {
      // Its fur paler than hers, short and new, so it reads apart from her.
      fur: mix(NEWBORN, mix(b.colors.fur, b.colors.belly, 0.25), f),
      belly: mix(NEWBORN, b.colors.belly, f),
      nose: mix(toned(NEWBORN, -0.15), b.colors.nose, f),
    },
  };
}

interface JoeyPlaced {
  /** In her drawing: the joey's own drawing, scaled, turned and moved. */
  readonly at: Vec;
  readonly rotate: number;
  readonly scale: number;
  readonly flip: boolean;
  readonly young: MarsupialBuild;
  readonly mood: string;
  /** Clipped to beyond the pouch's lip, as only what is out shows. */
  readonly clip: Vec[] | P.Path | null;
  /** Drawn behind her (beside her, at her foot), or over her. */
  readonly behind: boolean;
}

function joeyOf(
  b: MarsupialBuild,
  body: Body,
  pouch: Pouch | null,
): JoeyPlaced | null {
  if (
    b.sex !== "female" ||
    b.joey <= 0 ||
    b.young !== undefined ||
    pouch === null
  ) {
    return null;
  }
  const young = youngBuild(b);
  const jl = joeyLength(b.form, b.joey);
  const kangaroo = b.form === "kangaroo";
  if (outOf(b.joey)) {
    const mood = kangaroo ? "calm" : "walking";
    const yb = solveBody(young, mood, 0);
    // Out of the pouch: a kangaroo's young at her foot, ahead of her; a
    // koala's on her back.
    const u = smoothstep((b.joey - 3.5) / 0.5);
    if (kangaroo) {
      const hands = body.limbs.filter((l) => l.name === "fore");
      const front = Math.max(...hands.map((l) => l.end[0]));
      const target: Vec = [front + 0.05 * HB, 0];
      const from: Vec = project(CAM, pouch.mouth);
      return {
        at: [lerp(from[0], target[0], u), lerp(from[1], target[1], u)],
        rotate: 0,
        scale: jl,
        flip: false,
        young,
        mood,
        clip: null,
        behind: u > 0.5,
      };
    }
    const backAt = stationAt(
      body.pl,
      body.st,
      lerp(body.pl.h + body.pl.n, 1, 0.55),
    );
    const back = add3(
      surface(backAt, 0, 1.0),
      scale3(backAt.u, 0.11 * jl * HB),
    );
    const a = (libm.atan2(backAt.t[2], backAt.t[0]) * 180) / Math.PI;
    // Its hip on her back, its belly to her.
    const own = lerpV(yb.hipJoint, yb.nose, 0.3);
    const p = project(CAM, back);
    const from = project(CAM, pouch.mouth);
    const rotate = lerp(-90, a, u);
    const [ox, oy] = turned(own, rotate, jl, false);
    return {
      at: [lerp(from[0], p[0], u) - ox, lerp(from[1], p[1], u) - oy],
      rotate,
      scale: jl,
      flip: false,
      young,
      mood,
      clip: null,
      behind: false,
    };
  }
  // In the pouch: its rump to the bottom, its nose toward the opening; at
  // stage 1 at a teat, at 3 its head out past the lip.
  const yb = solveBody(young, "pouched", 0);
  const nose = yb.nose;
  const rump = yb.rump;
  // Out of the opening and away from her belly.
  const mx = stationBetween(
    body.pl,
    body.st,
    0.5 * (POUCH[b.form][0] + POUCH[b.form][1]) * (1 - body.pl.h - body.pl.n) +
      body.pl.h +
      body.pl.n,
  );
  const A = norm3(
    add3(norm3(sub3(pouch.mouth, pouch.bottom)), scale3(mx.u, -0.9)),
  );
  const A2: Vec = [A[0], A[2] * CAM.cos + A[1] * CAM.sin];
  const headLen = young.q.head * HB * jl;
  const mouth = project(CAM, pouch.mouth);
  const teat = project(CAM, pouch.teats[0]!);
  const bottom = project(CAM, pouch.bottom);
  const s = b.joey;
  const out = (k: number): Vec => [mouth[0] + A2[0] * k, mouth[1] + A2[1] * k];
  const inside = lerpV(bottom, mouth, 0.8);
  const target: Vec =
    s <= 2
      ? lerpV(teat, inside, s - 1)
      : s <= HEAD_OUT
        ? lerpV(inside, mouth, smoothstep((s - 2) / (HEAD_OUT - 2)))
        : s <= 3
          ? out(1.05 * headLen * smoothstep((s - HEAD_OUT) / (3 - HEAD_OUT)))
          : out(1.05 * headLen + (s - 3) * 1.2 * headLen);
  // Its body along the pouch, from the bottom up to where its nose is.
  const axis: Vec = [target[0] - bottom[0], target[1] - bottom[1]];
  const flip = axis[0] < 0;
  const own: Vec = [
    flip ? -(nose[0] - rump[0]) : nose[0] - rump[0],
    nose[1] - rump[1],
  ];
  const rotate =
    ((libm.atan2(axis[1], axis[0]) - libm.atan2(own[1], own[0])) * 180) /
    Math.PI;
  // Where its nose lands, from its own nose turned, scaled and flipped.
  const [nx, ny] = turned(nose, rotate, jl, flip);
  return {
    at: [target[0] - nx, target[1] - ny],
    rotate,
    scale: jl,
    flip,
    young,
    mood: "pouched",
    clip: b.section
      ? [
          ...P.polyline(
            ccwLoop(
              [...pouch.flank, ...pouch.bulge.toReversed()].map((p) =>
                project(CAM, p),
              ),
            ),
            true,
          ),
          ...P.polyline(ccwLoop(beyond(pouch)), true),
        ]
      : beyond(pouch),
    behind: false,
  };
}

/** A loop turned counterclockwise, so loops clipped together unite. */
function ccwLoop(pts: Vec[]): Vec[] {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    const q = pts[(i + 1) % pts.length]!;
    area += p[0] * q[1] - q[0] * p[1];
  }
  return area < 0 ? pts.toReversed() : pts;
}

/** A point of a joey's own drawing, flipped, scaled and turned as it is placed. */
function turned(p: Vec, rotate: number, scale: number, flip: boolean): Vec {
  const c = libm.cos(rotate * RAD);
  const n = libm.sin(rotate * RAD);
  const x = (flip ? -p[0] : p[0]) * scale;
  const y = p[1] * scale;
  return [c * x - n * y, n * x + c * y];
}

/** The half of the picture beyond the pouch's lip, away from its inside. */
function beyond(pouch: Pouch): Vec[] {
  const a = project(CAM, pouch.lip[0]);
  const c = project(CAM, pouch.lip[1]);
  const m: Vec = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
  const inner = project(CAM, pouch.bottom);
  let nx = -(c[1] - a[1]);
  let ny = c[0] - a[0];
  const d = Math.hypot(nx, ny);
  nx /= d;
  ny /= d;
  if ((inner[0] - m[0]) * nx + (inner[1] - m[1]) * ny > 0) {
    nx = -nx;
    ny = -ny;
  }
  const tx = (c[0] - a[0]) / d;
  const ty = (c[1] - a[1]) / d;
  const far = 10;
  return [
    [m[0] - tx * far, m[1] - ty * far],
    [m[0] + tx * far, m[1] + ty * far],
    [m[0] + tx * far + nx * far, m[1] + ty * far + ny * far],
    [m[0] - tx * far + nx * far, m[1] - ty * far + ny * far],
  ];
}

/** Every element of a drawing without its keys: a joey's parts are the joey. */
function unkeyed(els: readonly Element[]): Element[] {
  return els.map((el): Element => {
    const { key: _drop, ...rest } = el;
    return el.kind === "group"
      ? ({ ...rest, children: unkeyed(el.children) } as Element)
      : rest;
  });
}

// ----- Solving ----------------------------------------------------------------------

interface Solved {
  readonly body: Body;
  readonly nose: Vec;
  readonly rump: Vec;
  readonly hipJoint: Vec;
}

function solveBody(b: MarsupialBuild, mood: string, phase: number): Solved {
  const body = bodyOf(b, mood, phase);
  const { st, pl } = body;
  const hipX = stationAt(pl, st, pl.hip);
  return {
    body,
    nose: project(CAM, st[0]!.p),
    rump: project(CAM, surface(stationAt(pl, st, 0.98), 180)),
    hipJoint: project(CAM, add3(hipX.p, scale3(hipX.u, -0.3 * hipX.ry))),
  };
}

/** The phase of the stance a build is drawn in. */
function phaseOf(b: MarsupialBuild): number {
  return cycle(b.hop !== 0 ? b.hop : b.walk).phase;
}

// ----- Drawing ----------------------------------------------------------------------

type Tone = (color: string, k: number) => string;

function toneAt(body: Body, p: V3): number {
  return (
    clamp(
      (depthOf(CAM, p) - depthOf(CAM, [0, 0, 0.6 * HB])) / (0.2 * HB),
      -1,
      1,
    ) * 0.6
  );
}

const BELLY = 122;

/** The pale fur of the underside, and a red kangaroo's cheek markings, at s. */
function stripsAt(b: MarsupialBuild, pl: Plan, s: number): Piece[] {
  const out: Piece[] = [];
  const t0 = pl.h + 0.3 * pl.n;
  if (s >= t0 && s <= 1.02) {
    const w = b.form === "koala" && s < pl.h + pl.n + 0.25 ? 150 : BELLY;
    out.push(strip("belly", "belly", b.colors.belly, w, 360 - w));
  }
  if (b.form === "kangaroo" && b.cheeks && s <= pl.h) {
    const u = s / pl.h;
    if (u >= 0.16 && u <= 0.66) {
      // A white stripe from the mouth's corner back under the eye, and a
      // dark patch on the muzzle above it.
      const k = (u - 0.16) / 0.5;
      const mid = lerp(-112, -84, k);
      const half = 9 * libm.sin(Math.PI * clamp(k * 1.1, 0, 1));
      out.push(
        strip(
          "cheeks",
          "stripe",
          toned(b.colors.belly, 0.12),
          mid - half,
          mid + half,
        ),
      );
    }
    if (u >= 0.08 && u <= 0.34) {
      const k = (u - 0.08) / 0.26;
      const half = 14 * libm.sin(Math.PI * k);
      out.push(
        strip(
          "cheeks",
          "patch",
          toned(b.colors.fur, -0.32),
          -78 - half,
          -78 + half,
        ),
      );
    }
  }
  return out;
}

function piecesOn(b: MarsupialBuild, pl: Plan, j: number): Piece[] {
  return piecesBetween(
    stripsAt(b, pl, pl.s[j]!),
    stripsAt(b, pl, pl.s[j + 1]!),
  );
}

/** The near ear or the far one: a kangaroo's long and pointed, a koala's round and fringed. */
function drawEar(
  b: MarsupialBuild,
  body: Body,
  side: -1 | 1,
  tone: Tone,
  k: number,
): Element {
  const { st, pl, stance } = body;
  const x = stationAt(pl, st, (b.form === "kangaroo" ? 0.86 : 0.74) * pl.h);
  const fur = tone(b.colors.fur, k);
  if (b.form === "kangaroo") {
    const base = surface(x, side * 28, 0.92);
    const L = b.q.ear * HB;
    // Up from the head, turned back by the stance.
    const up = norm3(
      add3(
        scale3(x.u, libm.cos((stance.ears + 12) * RAD)),
        scale3(x.t, -libm.sin((stance.ears + 12) * RAD)),
      ),
    );
    const across = norm3(cross3(up, [0, 1, 0]));
    const leaf = (w: number, l: number, lift: number): Vec[] => {
      const pts: Vec[] = [];
      for (let i = 0; i <= 12; i++) {
        const u = i / 12;
        const half =
          w * L * libm.sin(Math.PI * libm.pow(u, 0.75)) * (1 - 0.15 * u);
        pts.push(
          project(
            CAM,
            add3(
              base,
              add3(scale3(up, (lift + l * u) * L), scale3(across, half)),
            ),
          ),
        );
      }
      for (let i = 12; i >= 0; i--) {
        const u = i / 12;
        const half = 0.6 * w * L * libm.sin(Math.PI * libm.pow(u, 0.75));
        pts.push(
          project(
            CAM,
            add3(
              base,
              add3(scale3(up, (lift + l * u) * L), scale3(across, -half)),
            ),
          ),
        );
      }
      return pts;
    };
    return group({ key: side > 0 ? "earFar" : "ear" }, [
      polygonFit(leaf(0.24, 1, 0), {
        key: "pinna",
        ...painted(b.outline)(fur),
      }),
      polygonFit(leaf(0.14, 0.82, 0.1), {
        key: "inner",
        fill: tone(toned(b.colors.belly, -0.08), k),
        stroke: null,
      }),
    ]);
  }
  const r = b.q.ear * HB;
  const up = norm3(
    add3(
      scale3(x.u, libm.cos((stance.ears + 20) * RAD)),
      scale3(x.t, -libm.sin((stance.ears + 20) * RAD)),
    ),
  );
  const root = surface(x, side * 55, 1.0);
  const c = project(CAM, add3(root, scale3(up, 0.55 * r)));
  // Toward the head's middle, where the ear's root is: the fringe of long
  // white hairs stands round its outer edge.
  const mid = project(CAM, x.p);
  const toward = Math.hypot(mid[0] - c[0], mid[1] - c[1]);
  const ix = ((mid[0] - c[0]) / toward) * 0.2 * r;
  const iy = ((mid[1] - c[1]) / toward) * 0.2 * r;
  const tufts: Vec[] = [];
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * 2 * Math.PI;
    const rr = r * (1 + 0.1 * Math.abs(libm.sin(5.5 * a)));
    tufts.push([rr * libm.cos(a), rr * libm.sin(a)]);
  }
  return group({ key: side > 0 ? "earFar" : "ear", at: c }, [
    polygon(tufts, {
      key: "fringe",
      ...painted(b.outline)(tone(b.colors.belly, k)),
    }),
    circle(0.74 * r, { key: "pinna", at: [ix, iy], fill: fur, stroke: null }),
    circle(0.4 * r, {
      key: "inner",
      at: [1.5 * ix, 1.5 * iy],
      fill: tone(mix(b.colors.fur, DARK, 0.25), k),
      stroke: null,
    }),
  ]);
}

/** The eye, the nose and the mouth over the head. */
function drawFace(
  b: MarsupialBuild,
  body: Body,
  tone: Tone,
  k: number,
): Element[] {
  const { st, pl, stance } = body;
  const head = st.slice(0, 15);
  const out: Element[] = [];
  const kangaroo = b.form === "kangaroo";
  const sAt = (u: number) => stationAt(pl, st, u * pl.h);
  // The mouth's line along the lower jaw.
  const lips: Vec[] = [];
  for (let u = 0.03; u <= (kangaroo ? 0.34 : 0.22); u += 0.03) {
    lips.push(project(CAM, surface(sAt(u), -128, 1.0)));
  }
  out.push(
    path(P.smooth(lips), {
      key: "mouth",
      color: toned(tone(b.colors.fur, k), -0.4),
      width: 0.006 * HB,
      cap: "round",
      opacity: 0.7,
    }),
  );
  if (kangaroo) {
    // The bare, dark nose at the muzzle's tip.
    const x = sAt(0.04);
    const c = project(CAM, surface(x, -40, 0.9));
    const a = (libm.atan2(x.t[2], x.t[0]) * 180) / Math.PI;
    out.push(
      ellipse(0.55 * head[3]!.ry, 0.5 * head[3]!.ry, {
        key: "nose",
        at: c,
        rotate: a,
        fill: tone(b.colors.nose, k),
        stroke: null,
      }),
    );
  } else {
    // A koala's nose: broad, dark and leathery, down the front of the face.
    const x = sAt(0.1);
    const a = (libm.atan2(x.t[2], x.t[0]) * 180) / Math.PI;
    const c = project(CAM, surface(x, -18, 0.92));
    const ry = 1.15 * x.ry;
    out.push(
      group({ key: "nose", at: c, rotate: a }, [
        ellipse(0.48 * ry, ry * 0.72, {
          key: "leather",
          ...painted(b.outline)(tone(b.colors.nose, k)),
        }),
        ellipse(0.16 * ry, 0.3 * ry, {
          key: "shine",
          at: [0.1 * ry, 0.22 * ry],
          fill: toned(b.colors.nose, 0.25),
          stroke: null,
          opacity: 0.6,
        }),
      ]),
    );
  }
  const x = sAt(kangaroo ? 0.6 : 0.44);
  const R = (kangaroo ? 0.2 : 0.13) * x.ry;
  const c = project(CAM, surface(x, kangaroo ? -52 : -44, 1.0));
  const a = (libm.atan2(x.t[2], x.t[0]) * 180) / Math.PI;
  const fa = facingAt(CAM, x, -52);
  const squash = Math.max(0.5, Math.sqrt(Math.max(0, fa)));
  if (stance.shut) {
    out.push(
      path(
        P.smooth([
          [-R, 0],
          [0, -0.35 * R],
          [R, 0],
        ]),
        {
          key: "eye",
          at: c,
          rotate: a,
          color: toned(tone(b.colors.fur, k), -0.5),
          width: 0.005 * HB,
          cap: "round",
        },
      ),
    );
  } else {
    out.push(
      group({ key: "eye", at: c, rotate: a }, [
        ellipse(R * 1.25 * squash, R * 0.85, {
          key: "iris",
          fill: "#2a1d14",
          stroke: null,
        }),
        circle(0.32 * R, {
          key: "glint",
          at: [0.35 * R, 0.25 * R],
          fill: GLINT,
          stroke: null,
        }),
      ]),
    );
  }
  return out;
}

/** A limb: its two bones, and its paw. */
function drawLimb(
  b: MarsupialBuild,
  limb: Limb,
  tone: Tone,
  k: number,
  near: boolean,
): Element {
  const fur = tone(b.colors.fur, k);
  const [r0, r1, r2] = limb.r;
  const root = project(CAM, limb.root);
  const joint = project(CAM, limb.joint);
  const end = project(CAM, limb.end);
  const parts: Element[] = [
    capsule(root, joint, r0, r1, "upper", fur, b.outline),
    capsule(joint, end, r1, r2, "lower", fur, b.outline),
  ];
  parts.push(...pawOf(b, limb, tone, k, near));
  return group({ key: limb.key }, parts);
}

/** A digit's stroke from a to its claw. */
function digit(
  a: V3,
  d: V3,
  len: number,
  w: number,
  color: string,
  claw: boolean,
  key: string,
): Element[] {
  const tip = add3(a, scale3(d, len));
  const els: Element[] = [
    path(P.polyline([project(CAM, a), project(CAM, tip)]), {
      key,
      color,
      width: w,
      cap: "round",
    }),
  ];
  if (claw) {
    const ct = add3(
      tip,
      scale3(norm3(add3(d, [0, 0, -0.4])), 0.5 * len + 0.6 * w),
    );
    els.push(
      path(P.polyline([project(CAM, tip), project(CAM, ct)]), {
        key: `${key}Claw`,
        color: CLAW,
        width: 0.55 * w,
        cap: "round",
      }),
    );
  }
  return els;
}

function pawOf(
  b: MarsupialBuild,
  limb: Limb,
  tone: Tone,
  k: number,
  near: boolean,
): Element[] {
  const fur = tone(b.colors.fur, k);
  const g = limb.goal;
  const r2 = limb.r[2];
  const out: Element[] = [];
  const kangaroo = b.form === "kangaroo";
  const young = b.young !== undefined;
  if (limb.name === "hind") {
    const F = b.q.foot * HB;
    const ball = add3(limb.end, scale3(g.paw, BALL[b.form] * F));
    out.push(
      capsule(
        project(CAM, limb.end),
        project(CAM, ball),
        0.95 * r2,
        0.8 * r2,
        "foot",
        fur,
        b.outline,
      ),
    );
    if (kangaroo) {
      // The long fourth toe and its claw; beside it, the second and third
      // toes joined in one, a grooming claw.
      const claws: Element[] = [];
      claws.push(...digit(ball, g.toe, 0.24 * F, 1.4 * r2, fur, !young, "toe"));
      if (near && !young) {
        const s = add3(
          ball,
          add3(scale3(cross3(g.toe, [0, 1, 0]), -0.5 * r2), [0, -0.4 * r2, 0]),
        );
        out.push(
          group(
            { key: "groomingClaw" },
            digit(
              s,
              norm3(add3(g.toe, [0, 0, 0.12])),
              0.13 * F,
              0.45 * r2,
              toned(fur, -0.1),
              true,
              "toes",
            ),
          ),
        );
      }
      out.push(group({ key: "claws" }, claws));
    } else {
      // Five toes: the first broad and clawless, turned against the rest,
      // the second and third joined.
      const d = g.toe;
      const across = norm3(cross3(d, [0, 1, 0]));
      const grip = g.grip;
      const digits: Element[] = [];
      for (let i = 0; i < 3; i++) {
        const fan = norm3(add3(d, scale3(across, (i - 1) * 0.35 - 0.7 * grip)));
        digits.push(
          ...digit(
            add3(ball, scale3(across, (i - 1) * 0.3 * r2)),
            fan,
            0.4 * F,
            0.55 * r2,
            fur,
            !young,
            `d${i}`,
          ),
        );
      }
      out.push(group({ key: "claws" }, digits));
      const thumb = norm3(add3(scale3(d, 0.4), scale3(across, 1 + 0.4 * grip)));
      out.push(
        capsule(
          project(CAM, ball),
          project(CAM, add3(ball, scale3(thumb, 0.35 * F))),
          0.6 * r2,
          0.45 * r2,
          "firstToe",
          fur,
          b.outline,
        ),
      );
    }
    return out;
  }
  // A forepaw: a kangaroo's small, with five short claws; a koala's large,
  // two fingers against three round what it grips.
  const handLen = (kangaroo ? 0.055 : 0.1) * HB * (young ? 1 : 1);
  const knuckle = add3(limb.end, scale3(g.paw, 0.5 * handLen));
  out.push(
    capsule(
      project(CAM, limb.end),
      project(CAM, knuckle),
      0.95 * r2,
      0.85 * r2,
      "hand",
      fur,
      b.outline,
    ),
  );
  const across = norm3(cross3(g.toe, [0, 1, 0]));
  if (kangaroo) {
    const digits: Element[] = [];
    for (let i = 0; i < 3; i++) {
      const fan = norm3(add3(g.toe, scale3(across, (i - 1) * 0.3)));
      digits.push(
        ...digit(knuckle, fan, 0.35 * handLen, 0.55 * r2, fur, !young, `d${i}`),
      );
    }
    out.push(group({ key: "claws" }, digits));
    return out;
  }
  const grip = g.grip;
  const fingers: Element[] = [];
  for (let i = 0; i < 3; i++) {
    const fan = norm3(add3(g.toe, scale3(across, (i - 1) * 0.28 - 0.9 * grip)));
    fingers.push(
      ...digit(
        add3(knuckle, scale3(across, (i - 1) * 0.25 * r2)),
        fan,
        0.55 * handLen,
        0.5 * r2,
        fur,
        !young,
        `d${i}`,
      ),
    );
  }
  out.push(group({ key: "claws" }, fingers));
  const thumbs: Element[] = [];
  for (let i = 0; i < 2; i++) {
    const fan = norm3(add3(g.toe, scale3(across, 0.9 + 0.5 * grip + 0.25 * i)));
    thumbs.push(
      ...digit(
        add3(knuckle, scale3(across, 0.4 * r2)),
        fan,
        0.45 * handLen,
        0.5 * r2,
        fur,
        !young,
        `t${i}`,
      ),
    );
  }
  if (near) {
    out.push(group({ key: "thumbs" }, thumbs));
  } else {
    out.push(...thumbs);
  }
  return out;
}

/** The tree: its trunk, and the branch a sitting koala's rump rests on. */
function drawTree(tree: Tree, tone: Tone): Element[] {
  const bark = tone(BARK, 0);
  const shade = tone(toned(BARK, -0.12), 0);
  const els: Element[] = [];
  const left = tree.x - tree.r;
  const right = tree.x + tree.r;
  const trunk: Vec[] = [
    [left, tree.z0 * CAM.cos],
    [right, tree.z0 * CAM.cos],
    [right, tree.z1 * CAM.cos],
    [left, tree.z1 * CAM.cos],
  ];
  els.push(polygon(trunk, { key: "trunk", fill: bark, stroke: null }));
  // Long strips of bark, darker, down the trunk.
  const lines: Vec[][] = [];
  for (const f of [-0.55, -0.1, 0.4]) {
    lines.push([
      [tree.x + f * tree.r, (tree.z0 + 0.05) * CAM.cos],
      [tree.x + (f + 0.06) * tree.r, tree.z1 * CAM.cos],
    ]);
  }
  els.push(
    path(
      lines.flatMap((l) => P.polyline(l)),
      { key: "bark", color: shade, width: 0.008 * HB, cap: "round" },
    ),
  );
  if (tree.branch !== undefined) {
    const br = tree.branch;
    const a = (180 - br.a) * RAD;
    const from: Vec = [tree.x, br.z * CAM.cos];
    const to: Vec = [
      tree.x + br.l * libm.cos(a),
      br.z * CAM.cos + br.l * libm.sin(a) * CAM.cos,
    ];
    els.push(
      capsule(from, to, br.r, 0.8 * br.r, "branch", tone(toned(BARK, 0.04), 0)),
    );
  }
  return [group({ key: "tree" }, els)];
}

/** The pouch from outside, or cut open with its lining and teats. */
function drawPouch(
  b: MarsupialBuild,
  pouch: Pouch,
  tone: Tone,
  k: number,
  cut: boolean,
): Element[] {
  const outline = [...pouch.flank, ...pouch.bulge.toReversed()].map((p) =>
    project(CAM, p),
  );
  const lipA = project(CAM, pouch.lip[0]);
  const lipB = project(CAM, pouch.lip[1]);
  const belly = tone(b.colors.belly, k);
  const lip = path(
    P.smooth([
      lipA,
      [lerp(lipA[0], lipB[0], 0.5) + 0.0, lerp(lipA[1], lipB[1], 0.5)],
      lipB,
    ]),
    {
      key: "opening",
      color: toned(belly, -0.45),
      width: 0.007 * HB,
      cap: "round",
    },
  );
  if (!cut) {
    return [
      group({ key: "pouch" }, [
        polygonFit(outline, { key: "skin", ...painted(b.outline)(belly) }),
        path(P.smooth(pouch.bulge.map((p) => project(CAM, p))), {
          key: "fold",
          color: toned(belly, -0.16),
          width: 0.005 * HB,
          cap: "round",
          opacity: 0.7,
        }),
        lip,
      ]),
    ];
  }
  // The near wall cut away: the lining within, the teats on the body wall,
  // and the cut wall a rim round it.
  const lining = tone(LINING, k);
  const teats: Element[] = pouch.teats.map((t, i) =>
    group({ key: `t${i}`, at: project(CAM, t) }, [
      ellipse(0.016 * HB, 0.011 * HB, {
        fill: toned(lining, -0.42),
        stroke: null,
      }),
      ellipse(0.009 * HB, 0.006 * HB, {
        fill: toned(lining, -0.12),
        stroke: null,
      }),
    ]),
  );
  return [
    group({ key: "pouch" }, [
      polygonFit(outline, {
        key: "lining",
        fill: toned(lining, -0.14),
        stroke: null,
      }),
      path(P.smooth(pouch.bulge.map((p) => project(CAM, p))), {
        key: "wall",
        color: belly,
        width: 0.016 * HB,
        cap: "round",
      }),
      lip,
    ]),
    group({ key: "teats" }, teats),
  ];
}

interface Layers {
  readonly back: Element[];
  readonly far: Element[];
  readonly body: Element[];
  readonly front: Element[];
}

/** Her drawing, or a joey's, unflipped: from behind her to in front of her. */
function figure(b: MarsupialBuild, mood: string, phase: number): Element[] {
  const sv = solveBody(b, mood, phase);
  const { body } = sv;
  const { st, pl, stance } = body;
  const tone = tonerOf();
  const n = st.length;
  const items: Drawn[] = [];
  for (let j = 0; j < n - 1; j++) {
    const a = st[j]!;
    const c = st[j + 1]!;
    items.push({
      index: n - j,
      a: project(CAM, a.p),
      b: project(CAM, c.p),
      r: Math.max(a.rx, a.ry, c.rx, c.ry),
      da: depthOf(CAM, a.p),
      db: depthOf(CAM, c.p),
      at: pl.s[j]! * HB,
      reach: 0.5 * HB + (pl.s[j + 1]! - pl.s[j]!) * HB,
    });
  }
  const { order, over } = drawOrder(items);
  const styles: SegmentStyle[] = [];
  for (let j = 0; j < n - 1; j++) {
    const s = (pl.s[j]! + pl.s[j + 1]!) / 2;
    styles.push({
      part: s < pl.h ? "head" : s > 1.04 ? "tail" : "body",
      skin: b.colors.fur,
      pieces: piecesOn(b, pl, j),
      tone: toneAt(body, st[j]!.p),
    });
  }
  const segs = drawSegments(CAM, st, styles, order, over, tone, b.outline, {
    tol: TOL,
  });
  const headK = toneAt(body, st[8]!.p);
  const limbK = (l: Limb) =>
    toneAt(body, l.root) + (l.side === 1 ? -0.6 : 0.15);
  const far = body.limbs.filter((l) => l.side === 1);
  const near = body.limbs.filter((l) => l.side === -1);
  const pouch = pouchOf(b, body);
  // A joey in the pouch, its head not yet out, is not drawn at all.
  const joey = joeyShows(b) ? joeyOf(b, body, pouch) : null;
  const L: Layers = { back: [], far: [], body: [], front: [] };
  let joeyEl: Element | null = null;
  L.far.push(drawEar(b, body, 1, tone, headK - 0.5));
  for (const l of far) {
    L.far.push(drawLimb(b, l, tone, limbK(l), false));
  }
  // The tree before her, behind her near limbs: she hugs it.
  if (stance.tree !== null) {
    L.far.push(...drawTree(stance.tree, tone));
  }
  for (const j of order) {
    L.body.push(segs.get(j)!);
  }
  const hindNear = near.find((l) => l.name === "hind")!;
  const foreNear = near.find((l) => l.name === "fore")!;
  // The pouch bulges out past the near thigh, so it is drawn over it;
  // cut open, its inside shows whole.
  L.body.push(drawLimb(b, hindNear, tone, limbK(hindNear), true));
  if (pouch !== null) {
    L.body.push(
      ...drawPouch(b, pouch, tone, toneAt(body, pouch.bottom), b.section),
    );
  }
  if (joey !== null) {
    const drawn = figure(joey.young, joey.mood, 0);
    const el = group(
      {
        key: "joey",
        scaleWidth: true,
        at: joey.at,
        rotate: joey.rotate,
        scale: joey.flip ? [-joey.scale, joey.scale] : joey.scale,
      },
      unkeyed(drawn),
    );
    const placedEl =
      joey.clip === null
        ? el
        : group({ key: "joeyOut", container: false, clip: joey.clip }, [el]);
    if (joey.behind) {
      L.back.push(placedEl);
    } else {
      joeyEl = placedEl;
    }
  }
  L.front.push(...drawFace(b, body, tone, headK));
  L.front.push(drawEar(b, body, -1, tone, headK));
  L.front.push(drawLimb(b, foreNear, tone, limbK(foreNear), true));
  // A joey looking out of the pouch, or on her back, is nearer than her arm.
  if (joeyEl !== null) {
    L.front.push(joeyEl);
  }
  return [...L.back, ...L.far, ...L.body, ...L.front];
}

export function drawMarsupial(b: MarsupialBuild): Element[] {
  const out = figure(b, b.mood, phaseOf(b));
  const flip = b.facing === "left" ? -1 : 1;
  const q = b.turn?.squash ?? 1;
  return [
    group(
      {
        key: "marsupial",
        trueColor: true,
        scaleWidth: true,
        ...(flip === 1 && q === 1 ? {} : { scale: [flip * q, 1] as Vec }),
        ...(b.turn === undefined ? {} : { at: [turnedX(b.turn, 0), 0] as Vec }),
      },
      b.outline === undefined ? out : [silhouette(out, b.outline), ...out],
    ),
  ];
}

function turnedX(turn: NonNullable<MarsupialBuild["turn"]>, x: number): number {
  return (x - turn.about) * turn.squash + turn.about + turn.shift * turn.squash;
}

// ----- Anchors, measures and the box -----------------------------------------------

export function marsupialAnchors(b: MarsupialBuild): Record<string, Vec> {
  const sv = solveBody(b, b.mood, phaseOf(b));
  const { body } = sv;
  const { st, pl } = body;
  const sAt = (s: number) => stationAt(pl, st, s);
  const mid = sAt(lerp(pl.h + pl.n, 1, 0.55));
  const fore = body.limbs.find((l) => l.key === "foreleg")!;
  const hind = body.limbs.find((l) => l.key === "hindleg")!;
  const kangaroo = b.form === "kangaroo";
  const out: Record<string, Vec> = {
    nose: sv.nose,
    eye: project(CAM, surface(sAt((kangaroo ? 0.6 : 0.44) * pl.h), -52)),
    ear: project(CAM, surface(sAt((kangaroo ? 0.86 : 0.74) * pl.h), 0, 1.3)),
    head: project(CAM, surface(sAt(0.7 * pl.h), 0)),
    back: project(CAM, surface(mid, 0)),
    belly: project(CAM, surface(mid, 180)),
    hand: project(CAM, add3(fore.end, scale3(fore.goal.paw, 0.03 * HB))),
    // On the long hind foot at the ball, where the toes start, not at the
    // heel by the ankle: the same point pawOf draws the toes from.
    foot: project(
      CAM,
      add3(hind.end, scale3(hind.goal.paw, BALL[b.form] * b.q.foot * HB)),
    ),
  };
  if (kangaroo) {
    out["tail"] = project(CAM, st.at(-1)!.p);
  }
  const pouch = pouchOf(b, body);
  if (pouch !== null) {
    out["pouch"] = project(CAM, lerp3(pouch.bottom, pouch.mouth, 0.4));
    const joey = joeyOf(b, body, pouch);
    if (joey !== null && joeyShows(b)) {
      const ys = solveBody(joey.young, joey.mood, 0);
      // Its head, in her drawing.
      const own = lerpV(ys.nose, ys.hipJoint, outOf(b.joey) ? 0.25 : 0.12);
      const [x, y] = turned(own, joey.rotate, joey.scale, joey.flip);
      out["joey"] = [joey.at[0] + x, joey.at[1] + y];
    }
  }
  if (body.stance.tree !== null) {
    const t = body.stance.tree;
    out["tree"] = [t.x + 0.5 * t.r, lerp(t.z0, t.z1, 0.85) * CAM.cos];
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

const lerpV = (a: Vec, c: Vec, t: number): Vec => [
  lerp(a[0], c[0], t),
  lerp(a[1], c[1], t),
];

/** Whether the joey is drawn where it can be seen: out, its head out, or the pouch cut open. */
function joeyShows(b: MarsupialBuild): boolean {
  return b.sex === "female" && b.joey > 0 && (b.section || b.joey >= HEAD_OUT);
}

/** The stage at which the joey's head first clears the lip. */
const HEAD_OUT = 2.6;

/** What the drawing measures at rest, over the head and body length. */
export function marsupialMeasures(b: MarsupialBuild): Record<string, number> {
  const pl = planOf(b);
  const body = bodyOf(b, b.form === "kangaroo" ? "calm" : "walking", 0);
  let run = 0;
  let tail = 0;
  for (let i = 1; i < body.st.length; i++) {
    const d = len3(sub3(body.st[i]!.p, body.st[i - 1]!.p)) / HB;
    if (pl.s[i]! <= 1 + 1e-9) {
      run += d;
    } else {
      tail += d;
    }
  }
  const head = pl.s.findIndex((s) => s >= pl.h);
  let girth = 0;
  for (let i = head; i < body.st.length; i++) {
    if (pl.s[i]! <= 1) {
      girth = Math.max(girth, (2 * body.st[i]!.ry) / HB);
    }
  }
  return {
    length: run,
    tail,
    head: pl.h,
    girth,
    foot: b.q.foot,
    ear: b.q.ear,
  };
}

/** A placement as a map from an element's own coordinates to its parent's. */
function placing(el: Element): (p: Vec) => Vec {
  const where = el.at ?? [0, 0];
  const pivot = el.pivot ?? [0, 0];
  const sc = el.scale ?? 1;
  const [sx, sy] = typeof sc === "number" ? [sc, sc] : sc;
  const a = (el.rotate ?? 0) * RAD;
  const c = libm.cos(a);
  const s = libm.sin(a);
  return (p) => {
    const x = (p[0] - pivot[0]) * sx;
    const y = (p[1] - pivot[1]) * sy;
    return [
      where[0] + pivot[0] + c * x - s * y,
      where[1] + pivot[1] + s * x + c * y,
    ];
  };
}

/** Every point a drawing's paths pass through or bend toward, widened by their strokes. */
function drawnPoints(
  els: readonly Element[],
  to: (p: Vec) => Vec,
  scale: number,
  out: Vec[],
): void {
  for (const el of els) {
    const place = placing(el);
    const here = (p: Vec): Vec => to(place(p));
    const sc = el.scale ?? 1;
    const k =
      scale *
      (typeof sc === "number"
        ? Math.abs(sc)
        : Math.max(Math.abs(sc[0]), Math.abs(sc[1])));
    if (el.kind === "group") {
      drawnPoints(el.children, here, k, out);
    } else if (el.kind === "path" && typeof el.d !== "string") {
      const w =
        el.fill === null || el.fill === undefined
          ? ((el.width ?? 0) * k) / 2
          : 0;
      for (const sub of el.d) {
        for (let i = 0; i + 1 < sub.pts.length; i += 2) {
          const p = here([sub.pts[i]!, sub.pts[i + 1]!]);
          if (w > 0) {
            out.push([p[0] - w, p[1] - w], [p[0] + w, p[1] + w]);
          } else {
            out.push(p);
          }
        }
      }
    }
  }
}

/** The phases a mood's motion is drawn through, for its box. */
function phasesOf(b: MarsupialBuild): number[] {
  const moving =
    (b.form === "kangaroo" && (b.mood === "hopping" || b.mood === "grazing")) ||
    (b.form === "koala" && b.mood === "walking");
  return moving ? [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875] : [0];
}

const BOXES = new Map<string, readonly [number, number, number, number]>();

/**
 * The layout box: what it draws, held still through a hop or a step, so
 * a mood whose motion runs keeps one box; the joey only while drawn, and
 * the tree only while she is in it.
 */
export function marsupialBounds(
  b: MarsupialBuild,
): readonly [number, number, number, number] {
  const base: MarsupialBuild = { ...b, facing: "right" };
  delete (base as { turn?: unknown }).turn;
  const key = JSON.stringify(base);
  let box = BOXES.get(key);
  if (box === undefined) {
    const pts: Vec[] = [];
    for (const ph of phasesOf(b)) {
      const one: MarsupialBuild = {
        ...base,
        hop: b.mood === "hopping" ? 1 + ph : 0,
        walk: phasesOf(b).length > 1 && b.mood !== "hopping" ? 1 + ph : 0,
      };
      drawnPoints(figure(one, one.mood, ph), (p) => p, 1, pts);
    }
    const pad = 0.03;
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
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

// ----- Parts named only while drawn -----------------------------------------------

function absentOf(b: MarsupialBuild): Record<string, string> {
  const out: Record<string, string> = {};
  const kangaroo = b.form === "kangaroo";
  const inPouch = ["pouch", "opening", "lining", "teats", "joey"];
  if (b.sex === "male") {
    for (const k of inPouch) {
      out[k] = `a male has no pouch and carries no joey: give "sex": "female"`;
    }
  } else {
    for (const k of ["lining", "teats"]) {
      if (!b.section) {
        out[k] =
          `the ${k === "teats" ? "teats are" : "lining is"} inside the pouch: give "section": true to cut its near wall away`;
      }
    }
    if (b.joey <= 0) {
      out["joey"] =
        `she carries no joey: give "joey", from 1 (newborn, on a teat) to 4 (out of the pouch, ${kangaroo ? "at her foot" : "on her back"})`;
    } else if (!joeyShows(b)) {
      out["joey"] =
        `the joey is inside the pouch, out of sight: give "section": true to cut the pouch open, or "joey" from ${HEAD_OUT} up for its head out`;
    }
  }
  if (!kangaroo) {
    out["tail"] = `a koala's tail is a stub hidden in the fur of its rump`;
    out["groomingClaw"] =
      `a koala's grooming claw is on its hind foot's joined second and third toes, too small to draw here; the "claws" are drawn`;
  } else {
    out["thumbs"] =
      `a kangaroo's forepaws have no opposable digits: a koala's have two, "form": "koala"`;
  }
  const tree = stanceOf(b, b.mood, 0).tree;
  if (tree === null) {
    out["tree"] = kangaroo
      ? `a kangaroo is drawn on the ground, with no tree`
      : `the tree is drawn while she is in it: mood "calm", "sleeping" or "clinging"`;
  }
  return out;
}

// ----- Props --------------------------------------------------------------------------

const DEFAULTS: Readonly<Record<MarsupialForm, MarsupialProportions>> = {
  kangaroo: {
    head: 0.21,
    neck: 0.12,
    girth: 0.26,
    tail: 0.8,
    arm: 0.28,
    thigh: 0.27,
    shank: 0.4,
    foot: 0.3,
    ear: 0.13,
  },
  koala: {
    head: 0.24,
    neck: 0.05,
    girth: 0.36,
    tail: 0.03,
    arm: 0.44,
    thigh: 0.22,
    shank: 0.22,
    foot: 0.13,
    ear: 0.075,
  },
};

const proportions = z
  .object({
    head: z.number().min(0.1).max(0.35).optional(),
    neck: z.number().min(0.02).max(0.2).optional(),
    girth: z.number().min(0.15).max(0.5).optional(),
    tail: z.number().min(0.01).max(1.2).optional(),
    arm: z.number().min(0.15).max(0.6).optional(),
    thigh: z.number().min(0.1).max(0.4).optional(),
    shank: z.number().min(0.1).max(0.6).optional(),
    foot: z.number().min(0.06).max(0.45).optional(),
    ear: z.number().min(0.03).max(0.2).optional(),
  })
  .prefault({});

const props = z.object({
  /** A species by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  form: z.enum(MARSUPIAL_FORMS).default("kangaroo"),
  sex: z.enum(["male", "female"]).default("male"),
  opening: z.enum(MARSUPIAL_OPENINGS).optional(),
  cheeks: z.boolean().default(false),
  proportions,
  color: z.string().optional(),
  belly: z.string().optional(),
  noseColor: z.string().optional(),
  outline: z.string().optional(),
  mood: z.string().default("calm"),
  hop: z.number().default(0),
  walk: z.number().default(0),
  joey: z.number().default(0),
  section: z.boolean().default(false),
  facing: z.enum(["right", "left"]).default("right"),
});

type Props = z.infer<typeof props>;

const COLOR: Readonly<Record<MarsupialForm, string>> = {
  kangaroo: "#a4603c",
  koala: "#8d8b88",
};

const a = (form: MarsupialForm): string =>
  form === "kangaroo" ? "a kangaroo" : "a koala";

function refuse(p: Props): void {
  const moods = MARSUPIAL_MOODS[p.form];
  const other: MarsupialForm = p.form === "kangaroo" ? "koala" : "kangaroo";
  if (!moods.includes(p.mood)) {
    throw new RenderError(
      MARSUPIAL_MOODS[other].includes(p.mood)
        ? `${a(p.form)} has no mood "${p.mood}", ${a(other)}'s: its moods are ${moods.join(", ")}`
        : `there is no mood "${p.mood}"${suggest(p.mood, [...moods])}; ${a(p.form)}'s moods are ${moods.join(", ")}`,
      "mood",
    );
  }
  for (const k of ["hop", "walk"] as const) {
    if (p[k] < 0) {
      throw new RenderError(`"${k}" counts from 0, not ${p[k]}`, k);
    }
  }
  if (p.hop !== 0) {
    if (p.form === "koala") {
      throw new RenderError(
        `"hop" counts a kangaroo's hops, and a koala walks on all fours: give "mood": "walking" and count "walk" instead`,
        "hop",
      );
    }
    if (p.mood !== "hopping") {
      throw new RenderError(
        `"hop" counts hops: give "mood": "hopping" with it`,
        "hop",
      );
    }
  }
  if (p.walk !== 0) {
    if (p.form === "kangaroo" && p.mood !== "grazing") {
      throw new RenderError(
        p.mood === "hopping"
          ? `"walk" counts a kangaroo's slow steps on five, its forefeet and tail planted while its hind legs swing, and it is hopping: count "hop" instead, or give "mood": "grazing"`
          : `"walk" counts a kangaroo's slow steps on five, its forefeet and tail planted while its hind legs swing: give "mood": "grazing" with it`,
        "walk",
      );
    }
    if (p.form === "koala" && p.mood !== "walking") {
      throw new RenderError(
        `"walk" counts a koala's steps on the ground: give "mood": "walking" with it`,
        "walk",
      );
    }
  }
  if (p.joey < 0 || p.joey > 4) {
    throw new RenderError(
      `"joey" runs from 0 (none) through 1 (newborn, on a teat), 2 (furred, in the pouch) and 3 (its head out) to 4 (out of the pouch), not ${p.joey}`,
      "joey",
    );
  }
  if (p.joey !== 0 && p.sex !== "female") {
    throw new RenderError(
      `"joey" is carried in a female's pouch, and a male has none: give "sex": "female"`,
      "joey",
    );
  }
  if (p.section && p.sex !== "female") {
    throw new RenderError(
      `"section" cuts a female's pouch open, and a male has none: give "sex": "female"`,
      "section",
    );
  }
  if (p.joey >= 3.5 && p.form === "kangaroo" && p.mood === "hopping") {
    throw new RenderError(
      `a joey at stage ${p.joey} is out of the pouch, at her foot, and it cannot keep up with her hops: give "joey" below 3.5, or another mood`,
      "joey",
    );
  }
  if (p.cheeks && p.form === "koala") {
    throw new RenderError(
      `"cheeks" draws a red kangaroo's white cheek stripe and dark muzzle patch: give "form": "kangaroo", or leave "cheeks" out`,
      "cheeks",
    );
  }
}

function buildOf(p: Props): MarsupialBuild {
  refuse(p);
  const d = DEFAULTS[p.form];
  const q = Object.fromEntries(
    Object.entries(d).map(([k, v]) => [
      k,
      (p.proportions as Record<string, number | undefined>)[k] ?? v,
    ]),
  ) as unknown as MarsupialProportions;
  const fur = named(p.color ?? COLOR[p.form], {});
  return {
    form: p.form,
    sex: p.sex,
    opening: p.opening ?? (p.form === "kangaroo" ? "forward" : "backward"),
    cheeks: p.cheeks,
    q,
    colors: {
      fur,
      belly:
        p.belly === undefined ? mix(fur, "#efe7da", 0.6) : named(p.belly, {}),
      nose:
        p.noseColor === undefined
          ? isDark(fur)
            ? "#4a403a"
            : "#2b2522"
          : named(p.noseColor, {}),
    },
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    mood: p.mood,
    hop: p.hop,
    walk: p.walk,
    joey: p.joey,
    section: p.section,
    facing: p.facing,
  };
}

function buildIn(p: Props, ctx: RenderContext | undefined): MarsupialBuild {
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
  const about = middle(marsupialBounds(buildOf(p)));
  return {
    ...b,
    turn: { squash, about, shift: about - middle(marsupialBounds(b)) },
  };
}

/** The build a species' props make, for its measures and tests. */
export function marsupialBuild(given: Record<string, unknown>): MarsupialBuild {
  return buildOf(props.parse(given));
}

export const Marsupial = component({
  describe:
    "A kangaroo or a koala, the mammals that carry their young in a pouch, built from its parts, from the side. asset names a species, as scene_library {\"assets\": \"…\"} finds them; props beside it change its build. form: kangaroo (long hind legs and feet, a long thick tail, small forepaws, long ears) or koala (a round head, round fringed ears, a broad dark nose, long arms, hands gripping with two fingers against three, no tail to see). sex: male (the default) or female, who has a pouch; opening: forward (a kangaroo's, toward her head) or backward (a koala's, toward her rear). cheeks: true, a red kangaroo's white cheek stripe and dark muzzle patch. proportions, over the head and body: head, neck, girth, tail, arm, thigh, shank, foot, ear. color, belly, noseColor. mood: a kangaroo's calm (sitting back on its heels and tail), alert (up on its toes), grazing (on its forefeet, hind feet and tail) or hopping; a koala's calm (sitting in a tree, hugging its trunk), sleeping, clinging or walking (on the ground). hop counts hops, both hind feet together, the tail swinging to balance (mood hopping); walk counts a kangaroo's slow steps on five, the tail planted as a fifth leg (mood grazing), or a koala's on the ground (mood walking); animate each from 0 to 3 for three. joey (a female's): 1 newborn on a teat, 2 furred in the pouch, 3 its head out, 4 out of the pouch, at her foot or on her back; animate it between. section: true cuts the pouch's near wall away, its lining, teats and joey inside. facing: right or left. Anchors: nose, eye, ear, head, back, belly, hand, foot, tail, pouch, joey, tree. Keyed parts: head, body, belly, tail, cheeks, nose, eye, mouth, ear, earFar, foreleg, forelegFar, hindleg, hindlegFar, hand, foot, claws, thumbs, groomingClaw, pouch, opening, lining, teats, joey, tree.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["facing"],
  render: (p: Props, ctx) => drawMarsupial(buildIn(p, ctx)),
  anchors: (p: Props, ctx) => marsupialAnchors(buildIn(p, ctx)),
  absent: (p: Props, ctx) => absentOf(buildIn(p, ctx)),
  bounds: (p: Props) => marsupialBounds(buildOf(p)),
});
