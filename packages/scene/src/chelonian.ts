/**
 * Chelonian: a turtle or a tortoise, built from its parts, seen from the
 * side and a little above or from straight above (notebooks/assets.md,
 * "Cetacean and Chelonian").
 *
 * A turtle is a rigid box with flexible parts coming out of it, and it
 * is modeled so. The shell never bends: its carapace is a convex dome
 * over a plan outline (an oval, or a sea turtle's teardrop), standing
 * on a bridge over the flat plastron, and its scutes are regions of
 * that dome, each cut where the dome turns from the viewer, which is
 * exact for a convex body. The neck, the legs and the tail come out of
 * the shell's openings, the neck a chain of round sections ending in an
 * egg-shaped head, the legs two bones each, a sea turtle's forelimbs
 * flat blades (tube.ts's Blade).
 *
 * What is drawn over what follows from where each part lies: the far
 * legs and the tail first, the shell's dark inside, the head and neck
 * in the front opening, the near legs, the bridge between them, then
 * the carapace over all their roots.
 *
 * Six numbers carry its moods: neck (out of the shell), lift (the head
 * raised), legs (out), stand (the shell raised off the ground on them),
 * splay (the legs stretched out, as a basking turtle's are) and swim
 * (the legs held as for swimming).
 */

import {
  inkOn,
  isDark,
  mirrored,
  painted,
  silhouette,
  toned,
} from "./anatomy.ts";
import { ellipsoid, stepOf } from "./arthropod.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { circle, group, mix, named, path, polygon } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, cycle, lerp, smoothstep } from "./kit.ts";
import * as P from "./path.ts";
import { turning } from "./posing.ts";
import { keptPart } from "./memo.ts";
import { Slots, lastOf } from "./slots.ts";
import { suggest } from "./suggest.ts";
import type { Blade, Camera, V3 } from "./tube.ts";
import {
  VIEWS,
  add3,
  bladeNormal,
  bladeOutline,
  bladePoint,
  cameraOf,
  capsule,
  clipWhere,
  cross3,
  dot3,
  insidePolygon,
  lerp3,
  norm3,
  project,
  rotate3,
  scale3,
  sub3,
  toViewer,
  tonerOf,
  twoBone3,
} from "./tube.ts";
import { unseenIn } from "./unseen.ts";
import { lookBetween, sharesAt, stageIndex } from "./life-stages.ts";
import * as libm from "./libm.ts";
import type { Beach, TurtleLook, TurtleYoung } from "./turtle-life.ts";
import {
  TURTLE_ADULT,
  TURTLE_STAGES,
  drawHatching,
  drawNest,
} from "./turtle-life.ts";

const SCLERA = "#efe6cf";
const PUPIL = "#16120f";

// ----- The build ------------------------------------------------------------

export const CHELONIAN_SHELLS = ["domed", "flat", "sea"] as const;
export const CHELONIAN_FEET = [
  "columns",
  "claws",
  "webbed",
  "flippers",
] as const;
export const CHELONIAN_NECKS = ["hidden", "side", "fixed"] as const;
export const CHELONIAN_SCUTES = [
  "plain",
  "rings",
  "rays",
  "lines",
  "spots",
] as const;
const HEAD_MARKS = ["none", "stripes", "spots", "plates"] as const;

/** A mood, as the numbers that make it. */
export interface ChelonianFeeling {
  /** The neck out of the shell, 0 drawn in. */
  readonly neck: number;
  /** The head raised. */
  readonly lift: number;
  /** The legs out of the shell, 0 drawn in. */
  readonly legs: number;
  /** The shell raised off the ground on its legs. */
  readonly stand: number;
  /** The legs stretched out, as a basking turtle's are. */
  readonly splay: number;
  /** The legs held as for swimming, free of the ground. */
  readonly swim: number;
}

export const CHELONIAN_MOOD_TABLE: Readonly<Record<string, ChelonianFeeling>> =
  {
    calm: { neck: 0.6, lift: 0.2, legs: 1, stand: 0.45, splay: 0, swim: 0 },
    alert: { neck: 1, lift: 0.9, legs: 1, stand: 0.85, splay: 0, swim: 0 },
    withdrawn: { neck: 0, lift: 0, legs: 0, stand: 0, splay: 0, swim: 0 },
    basking: { neck: 0.9, lift: 0.55, legs: 1, stand: 0, splay: 1, swim: 0 },
    swimming: { neck: 0.85, lift: 0.1, legs: 1, stand: 0.5, splay: 0, swim: 1 },
  };
export const CHELONIAN_MOODS = Object.keys(CHELONIAN_MOOD_TABLE);

interface Proportions {
  readonly width: number;
  readonly height: number;
  readonly neck: number;
  readonly head: number;
  readonly legs: number;
  readonly tail: number;
  readonly eye: number;
  readonly flippers: number;
}

export interface ChelonianColors {
  readonly carapace: string;
  readonly seams: string;
  readonly accent: string;
  readonly plastron: string;
  readonly skin: string;
  readonly beak: string;
  readonly ear?: string;
  readonly iris: string;
  readonly headAccent: string;
}

export interface ChelonianBuild {
  readonly shell: (typeof CHELONIAN_SHELLS)[number];
  readonly feet: (typeof CHELONIAN_FEET)[number];
  readonly neck: (typeof CHELONIAN_NECKS)[number];
  readonly hinge: boolean;
  readonly scutes: (typeof CHELONIAN_SCUTES)[number];
  readonly headMarks: (typeof HEAD_MARKS)[number];
  readonly q: Proportions;
  readonly colors: ChelonianColors;
  readonly outline?: string;
  readonly feeling: ChelonianFeeling;
  readonly stride: number;
  readonly stroke: number;
  readonly view: (typeof VIEWS)[number];
  readonly facing: "right" | "left";
  /** What its young look like, for a species that has them. */
  readonly young?: TurtleYoung;
  /** Where it is in its life, from 0 (an egg); grown, left out. */
  readonly stage?: number;
  /** How large it is drawn beside the adult, in the adult's box. */
  readonly size?: number;
  /** The grown turtle, while it is drawn at another stage: its box is the adult's. */
  readonly grown?: ChelonianBuild;
  readonly turn?: {
    readonly squash: number;
    readonly about: number;
    readonly shift: number;
  };
}

// ----- The shell ------------------------------------------------------------

/**
 * A shell: its half width (its half length is 1), the dome's height
 * over the rim and the rim's over the plastron, the dome's profile
 * (1 - ρ^p)^e, and how its width runs from back (-1) to front (1).
 */
interface ShellShape {
  readonly b: number;
  readonly H: number;
  readonly zr: number;
  readonly p: number;
  readonly e: number;
  readonly w: (X: number) => number;
}

const SHELLS: Readonly<Record<(typeof CHELONIAN_SHELLS)[number], ShellShape>> =
  {
    // A tortoise's: high, its sides steep.
    domed: { b: 0.74, H: 0.86, zr: 0.18, p: 2.6, e: 0.45, w: () => 1 },
    // A pond turtle's: low and oval, a little wider behind.
    flat: { b: 0.7, H: 0.3, zr: 0.15, p: 2, e: 0.55, w: (X) => 1 - 0.07 * X },
    // A sea turtle's: low, a teardrop broad in front.
    sea: { b: 0.8, H: 0.26, zr: 0.09, p: 2, e: 0.6, w: (X) => 1 + 0.3 * X },
  };

/** The marginal scutes' inner edge, as a share of the way out. */
const RIM = 0.84;
const MARGINALS = 24;

interface Shell {
  readonly sh: ShellShape;
  readonly b: number;
  readonly H: number;
  readonly zr: number;
  /** The plastron's height off the ground. */
  readonly base: number;
  /** How far out in the plan a share of the way over the dome lies. */
  readonly rOf: (sigma: number) => number;
}

/**
 * The plan's radius at each share of the way over the dome from its top
 * to its rim, measured along it: scutes are laid out by the way over
 * the dome, as they grow on it, so a high dome's steep sides hold its
 * marginals as a band round the bottom, as a tortoise's do, and not
 * most of its side.
 */
function overDome(sh: ShellShape, H: number): (sigma: number) => number {
  const n = 64;
  const z = (r: number): number =>
    H * libm.pow(1 - libm.pow(Math.min(1, r), sh.p), sh.e);
  const arc = [0];
  for (let i = 1; i <= n; i++) {
    const r0 = (i - 1) / n;
    const r1 = i / n;
    arc.push(arc[i - 1]! + Math.hypot(r1 - r0, z(r1) - z(r0)));
  }
  const total = arc[n]!;
  return (sigma: number): number => {
    const t = clamp(sigma) * total;
    let i = 1;
    while (i < n && arc[i]! < t) {
      i++;
    }
    const f = (t - arc[i - 1]!) / (arc[i]! - arc[i - 1]! || 1);
    return (i - 1 + f) / n;
  };
}

/** A point laid out by the way over the dome, as a point of the plan. */
function planOf(s: Shell, X: number, Y: number): [number, number] {
  const sigma = rhoOf(s, X, Y);
  if (sigma < 1e-9) {
    return [X, Y];
  }
  const k = s.rOf(sigma) / sigma;
  return [X * k, Y * k];
}

/** How far out (0 the middle, 1 the rim) a point of the plan is. */
function rhoOf(s: Shell, X: number, Y: number): number {
  return Math.hypot(X, Y / s.sh.w(X));
}

/** A point on the carapace over the plan point (X, Y), each -1 to 1. */
function shellAt(s: Shell, X: number, Y: number): V3 {
  const r = Math.min(1, rhoOf(s, X, Y));
  return [
    X,
    s.b * Y,
    s.base + s.zr + s.H * libm.pow(1 - libm.pow(r, s.sh.p), s.sh.e),
  ];
}

/** A point of the plan ρ out at angle φ, 0 the front, toward the left. */
function ringAt(s: Shell, rho: number, phi: number): [number, number] {
  const X = rho * libm.cos(phi);
  return [X, s.sh.w(X) * rho * libm.sin(phi)];
}

/** How squarely the carapace over (X, Y) faces the viewer. */
function facingOn(cam: Camera, s: Shell, X: number, Y: number): number {
  const r = rhoOf(s, X, Y);
  const k = r > 0.985 ? 0.985 / r : 1;
  const x = X * k;
  const y = Y * k;
  const d = 1e-3;
  const zx = (shellAt(s, x + d, y)[2] - shellAt(s, x - d, y)[2]) / (2 * d);
  const zy =
    (shellAt(s, x, y + d)[2] - shellAt(s, x, y - d)[2]) / (2 * d * s.b);
  return dot3(norm3([-zx, -zy, 1]), toViewer(cam));
}

const mixXY = (
  a: readonly [number, number],
  b: readonly [number, number],
  t: number,
): readonly [number, number] => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];

/** A plan polygon with no edge longer than `step`, so it follows the dome. */
function dense(
  pts: readonly (readonly [number, number])[],
  step = 0.05,
): (readonly [number, number])[] {
  return pts.flatMap((p, i) => {
    const q = pts[(i + 1) % pts.length]!;
    const n = Math.max(
      1,
      Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / step),
    );
    return Array.from({ length: n }, (_, k) => mixXY(p, q, k / n));
  });
}

/**
 * A region of the carapace as the camera sees it: kept inside the
 * shell's rim (and inside `inner`, when given), cut where the dome
 * turns away, which for a convex dome is exactly what shows. Null when
 * none of it shows.
 */
function onShell(
  cam: Camera,
  s: Shell,
  pts: readonly (readonly [number, number])[],
  inner?: number,
): Vec[] | null {
  let kept = clipWhere(dense(pts), (p) => 1.0001 - rhoOf(s, p[0], p[1]), mixXY);
  if (inner !== undefined) {
    kept = clipWhere(kept, (p) => inner - rhoOf(s, p[0], p[1]), mixXY);
  }
  kept = clipWhere(
    kept,
    (p) => facingOn(cam, s, ...planOf(s, p[0], p[1])),
    mixXY,
  );
  if (kept.length < 3) {
    return null;
  }
  return kept.map(([X, Y]) => project(cam, shellAt(s, ...planOf(s, X, Y))));
}

/** The vertebral scutes' half width at X: widest mid-scute, narrower at their seams. */
function vertebralEdge(X: number): number {
  const k = ((clamp(X, -RIM, RIM) + RIM) / (2 * RIM)) * 5;
  const f = k - Math.floor(k);
  return 0.3 * (0.78 + 0.22 * libm.sin(Math.PI * f));
}

/** The seams between costal scutes, front to back. */
const COSTALS = [RIM, 0.44, 0.08, -0.3, -RIM - 0.1];

interface Scute {
  readonly key: string;
  readonly group: "vertebral" | "costal" | "marginal";
  readonly pts: readonly (readonly [number, number])[];
  /** Where its growth rings center: its first-grown part. */
  readonly areola: readonly [number, number];
  readonly inner?: number;
}

function scutesOf(s: Shell): Scute[] {
  const out: Scute[] = [];
  const along = (
    x0: number,
    x1: number,
    f: (x: number) => number,
  ): [number, number][] =>
    Array.from({ length: 9 }, (_, i) => {
      const x = lerp(x0, x1, i / 8);
      return [x, f(x)];
    });
  // Five vertebrals down the middle, front to back.
  for (let k = 0; k < 5; k++) {
    const x0 = RIM - (k * 2 * RIM) / 5 + (k === 0 ? 0.3 : 0);
    const x1 = RIM - ((k + 1) * 2 * RIM) / 5 - (k === 4 ? 0.3 : 0);
    out.push({
      key: `v${k}`,
      group: "vertebral",
      pts: [
        ...along(x0, x1, (x) => -vertebralEdge(x)),
        ...along(x1, x0, vertebralEdge),
      ],
      areola: [(x0 + x1) / 2 - 0.05, 0],
      inner: RIM,
    });
  }
  // Four costals a side, staggered against the vertebrals.
  for (const side of [-1, 1] as const) {
    for (let k = 0; k < 4; k++) {
      const x0 = COSTALS[k]! + (k === 0 ? 0.3 : 0);
      const x1 = COSTALS[k + 1]!;
      out.push({
        key: `${side < 0 ? "r" : "l"}${k}`,
        group: "costal",
        pts: [
          ...along(x0, x1, (x) => side * vertebralEdge(x)),
          [x1, side * 1.4],
          [x0, side * 1.4],
        ],
        areola: [(x0 + x1) / 2 - 0.04, side * 0.62 * s.sh.w((x0 + x1) / 2)],
        inner: RIM,
      });
    }
  }
  // The marginals round the rim, the nuchal at the front.
  for (let i = 0; i < MARGINALS; i++) {
    const p0 = ((i - 0.5) * 2 * Math.PI) / MARGINALS;
    const p1 = ((i + 0.5) * 2 * Math.PI) / MARGINALS;
    const arc = (rho: number, a: number, z0: number): [number, number][] =>
      Array.from({ length: 4 }, (_, j) => ringAt(s, rho, lerp(a, z0, j / 3)));
    out.push({
      key: `m${i}`,
      group: "marginal",
      pts: [...arc(1, p0, p1), ...arc(RIM, p1, p0)],
      areola: ringAt(s, 0.97, (p0 + p1) / 2),
    });
  }
  return out;
}

// ----- The pose -------------------------------------------------------------

/** One leg: its root in the shell, its joint and its foot, or a flipper's blade. */
interface Leg {
  readonly key: string;
  readonly side: -1 | 1;
  readonly fore: boolean;
  readonly root: V3;
  readonly joint: V3;
  readonly foot: V3;
  /** Which way the foot points. */
  readonly toes: V3;
  readonly blade?: Blade;
}

/** An ellipsoid by its center, its axes (forward, up, left) and their radii. */
export interface Ell {
  readonly c: V3;
  readonly f: V3;
  readonly u: V3;
  readonly l: V3;
  readonly a: number;
  readonly h: number;
  readonly w: number;
}

export function ellAt(e: Ell, along: number, round: number, grow = 1): V3 {
  const r = Math.sqrt(Math.max(0, 1 - along * along));
  const t = (round * Math.PI) / 180;
  return add3(
    e.c,
    add3(
      scale3(e.f, e.a * along * grow),
      add3(
        scale3(e.u, e.h * r * libm.cos(t) * grow),
        scale3(e.l, e.w * r * libm.sin(t) * grow),
      ),
    ),
  );
}

export function ellFacing(
  cam: Camera,
  e: Ell,
  along: number,
  round: number,
): number {
  const r = Math.sqrt(Math.max(0, 1 - along * along));
  const t = (round * Math.PI) / 180;
  const n = norm3(
    add3(
      scale3(e.f, along / e.a),
      add3(
        scale3(e.u, (r * libm.cos(t)) / e.h),
        scale3(e.l, (r * libm.sin(t)) / e.w),
      ),
    ),
  );
  return dot3(n, toViewer(cam));
}

export const ellOutline = (cam: Camera, e: Ell): Vec[] =>
  ellipsoid(
    cam,
    e.c,
    [scale3(e.f, e.a), scale3(e.u, e.h), scale3(e.l, e.w)],
    28,
  );

interface Solved {
  readonly cam: Camera;
  readonly s: Shell;
  readonly neck: readonly V3[];
  readonly neckR: readonly number[];
  readonly cranium: Ell;
  readonly snout: Ell;
  readonly legs: readonly Leg[];
  readonly tail: readonly [V3, V3];
  /** How far the box turtle's front lobe has closed. */
  readonly closed: number;
}

/** The plastron's height off the ground when standing, by feet. */
const CLEAR: Readonly<Record<(typeof CHELONIAN_FEET)[number], number>> = {
  columns: 0.34,
  claws: 0.2,
  webbed: 0.18,
  flippers: 0,
};

function solve(b: ChelonianBuild): Solved {
  const cam = cameraOf(b.view);
  const sh = SHELLS[b.shell];
  const f = b.feeling;
  const q = b.q;
  const base = CLEAR[b.feet] * q.legs * f.stand * (1 - f.splay);
  const H = sh.H * q.height;
  const s: Shell = {
    sh,
    b: sh.b * q.width,
    H,
    zr: sh.zr,
    base,
    rOf: overDome(sh, H),
  };
  const mid = s.base + 0.5 * s.zr;

  // The neck from the front opening, the head on it.
  const ext = b.neck === "fixed" ? Math.max(0.55, f.neck) : f.neck;
  const NL = 0.55 * q.neck;
  const hl = 0.34 * q.head * (b.shell === "sea" ? 1.18 : 1);
  const hh = 0.17 * q.head * (b.shell === "sea" ? 1.12 : 1);
  const hw = 0.19 * q.head * (b.shell === "sea" ? 1.12 : 1);
  const N0: V3 = [0.62, 0, mid + 0.04];
  const alpha = ((-6 + 58 * f.lift) * Math.PI) / 180;
  const dir: V3 = [libm.cos(alpha), 0, libm.sin(alpha)];
  // Drawn in, the head's back lies inside the shell behind the opening.
  const reach = lerp(-0.12, NL, ext);
  let E = add3(N0, scale3(dir, reach));
  const beta = ((-14 + 30 * f.lift) * Math.PI) / 180;
  let hd: V3 = norm3([libm.cos(beta), 0, libm.sin(beta)]);
  // A side-necked turtle folds its neck sideways under the rim's front.
  const fold = b.neck === "side" ? smoothstep((0.4 - ext) / 0.4) : 0;
  if (fold > 0) {
    const sideE: V3 = [0.78, -0.42 * s.b, mid - 0.02];
    const sideD = norm3([0.35, -1, 0]);
    E = lerp3(E, sideE, fold);
    hd = norm3(lerp3(hd, sideD, fold));
  }
  const ctl = add3(
    N0,
    add3(scale3(dir, Math.max(0, reach) * 0.5), [
      0,
      fold * -0.2 * s.b,
      -0.06 * ext,
    ]),
  );
  const neck: V3[] = Array.from({ length: 7 }, (_, i) => {
    const t = i / 6;
    return add3(
      add3(scale3(N0, (1 - t) * (1 - t)), scale3(ctl, 2 * t * (1 - t))),
      scale3(E, t * t),
    );
  });
  const neckR = neck.map(
    (_, i) => lerp(0.11, 0.085, i / 6) * q.head * (b.shell === "sea" ? 1.2 : 1),
  );
  const hu = norm3(sub3([0, 0, 1], scale3(hd, hd[2])), [0, 0, 1]);
  const hlft = cross3(hu, hd);
  const C = add3(E, scale3(hd, hl * 0.42));
  const cranium: Ell = {
    c: C,
    f: hd,
    u: hu,
    l: hlft,
    a: hl * 0.5,
    h: hh * 0.5,
    w: hw * 0.5,
  };
  const snout: Ell = {
    c: add3(C, add3(scale3(hd, hl * 0.3), scale3(hu, -hh * 0.06))),
    f: hd,
    u: hu,
    l: hlft,
    a: hl * 0.26,
    h: hh * 0.36,
    w: hw * 0.34,
  };

  // The legs.
  const legs: Leg[] = [];
  for (const fore of [true, false]) {
    for (const side of [-1, 1] as const) {
      const key = `${fore ? (b.feet === "flippers" ? "flipper" : "foreleg") : "hindleg"}${side === 1 ? "Far" : ""}`;
      const root: V3 = fore
        ? [0.48, side * 0.6 * s.b, mid]
        : [-0.56, side * 0.52 * s.b, mid];
      if (b.feet === "flippers") {
        legs.push(flipperOf(b, key, side, fore, root));
        continue;
      }
      // Diagonal pairs step together: near fore with far hind.
      const set: 0 | 1 = fore === (side === -1) ? 0 : 1;
      const L1 = (b.feet === "columns" ? 0.27 : 0.22) * q.legs;
      const L2 = (b.feet === "columns" ? 0.28 : 0.22) * q.legs;
      const out = side * (fore ? 0.14 : 0.1);
      const walk = stepOf(b.stride, set);
      const paddle = stepOf(b.stroke, set);
      const stance: V3 = [
        root[0] + (fore ? 0.1 : -0.04) + walk.along * 0.34 * q.legs,
        root[1] + out,
        walk.lift * 0.12 * q.legs,
      ];
      const swim: V3 = fore
        ? [
            root[0] + 0.28 + paddle.along * 0.3,
            root[1] + side * 0.26,
            root[2] - 0.12,
          ]
        : [
            root[0] - 0.32 + paddle.along * 0.26,
            root[1] + side * 0.2,
            root[2] - 0.06,
          ];
      const splay: V3 = fore
        ? [root[0] + 0.3, root[1] + side * 0.24, 0.02]
        : [root[0] - 0.42, root[1] + side * 0.12, 0.04];
      const tucked: V3 = [
        root[0] + (fore ? 0.12 : -0.1),
        root[1] - side * 0.04,
        s.base + 0.04,
      ];
      const pose = lerp3(
        lerp3(lerp3(stance, splay, f.splay), swim, f.swim),
        tucked,
        1 - f.legs,
      );
      const pole: V3 = [fore ? -0.3 : 0.4, side, 0.5];
      const { joint, end } = twoBone3(root, pose, L1, L2, pole);
      const toes = norm3([fore ? 1 : 0.6, side * 0.35, 0]);
      legs.push({ key, side, fore, root, joint, foot: end, toes });
    }
  }
  const tl = 0.24 * q.tail;
  const t0: V3 = [-0.9, 0, mid];
  const tail: [V3, V3] = [
    t0,
    add3(t0, [-tl * (0.4 + 0.6 * f.legs), 0, -tl * 0.35]),
  ];
  const closed = b.hinge ? clamp(1 - 1.6 * Math.max(ext, f.legs)) : 0;
  return { cam, s, neck, neckR, cranium, snout, legs, tail, closed };
}

/** A sea turtle's flipper, long in front and short behind, stroking on its count. */
function flipperOf(
  b: ChelonianBuild,
  key: string,
  side: -1 | 1,
  fore: boolean,
  root: V3,
): Leg {
  const f = b.feeling;
  const p = cycle(b.stroke).phase;
  // The fore flippers beat together, down and back, then up and forward.
  const beat = b.stroke === 0 ? 0 : libm.sin(2 * Math.PI * p);
  const sweep = b.stroke === 0 ? 0 : (1 - libm.cos(2 * Math.PI * p)) / 2;
  let S: V3 = fore
    ? norm3([-0.5 - 0.35 * sweep + 0.25 * f.swim, side, -0.16 + 0.12 * f.swim])
    : norm3([-1, side * 0.55, -0.12]);
  if (fore) {
    // Raised higher than lowered, as a sea turtle flies: the near
    // flipper's tip clears the shell rather than lying across it.
    S = rotate3(S, [1, 0, 0], -side * (beat < 0 ? 72 : 38) * beat);
  }
  const C0: V3 = [-1, 0, 0];
  const C = norm3(sub3(C0, scale3(S, dot3(C0, S))));
  const span = (fore ? 0.95 : 0.4) * b.q.flippers;
  const shape: (readonly [number, number])[] = fore
    ? [
        [0, -0.04],
        [0.25, -0.1],
        [0.6, -0.08],
        [0.88, 0.01],
        [1, 0.1],
        [0.9, 0.18],
        [0.6, 0.22],
        [0.3, 0.26],
        [0, 0.3],
      ]
    : [
        [0, -0.05],
        [0.4, -0.2],
        [0.82, -0.2],
        [1, 0.02],
        [0.86, 0.26],
        [0.4, 0.32],
        [0, 0.22],
      ];
  const blade: Blade = { root, S, C, span, shape, thick: 0.08 };
  const tip = bladePoint(blade, 1, 0.1);
  return {
    key,
    side,
    fore,
    root,
    joint: bladePoint(blade, 0.5, 0.1),
    foot: tip,
    toes: S,
    blade,
  };
}

// ----- Drawing --------------------------------------------------------------

/** The convex hull of points, counterclockwise. */
export function hull(pts: readonly Vec[]): Vec[] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) {
    return p;
  }
  const cross = (o: Vec, a: Vec, c: Vec): number =>
    (a[0] - o[0]) * (c[1] - o[1]) - (a[1] - o[1]) * (c[0] - o[0]);
  const lower: Vec[] = [];
  for (const x of p) {
    while (
      lower.length >= 2 &&
      cross(lower[lower.length - 2]!, lower[lower.length - 1]!, x) <= 0
    ) {
      lower.pop();
    }
    lower.push(x);
  }
  const upper: Vec[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const x = p[i]!;
    while (
      upper.length >= 2 &&
      cross(upper[upper.length - 2]!, upper[upper.length - 1]!, x) <= 0
    ) {
      upper.pop();
    }
    upper.push(x);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/** Points all round the carapace's rim and over its dome. */
function carapacePoints(s: Shell): V3[] {
  const out: V3[] = [];
  for (let r = 0; r <= 4; r++) {
    for (let i = 0; i < 48; i++) {
      const [X, Y] = ringAt(s, r / 4, (2 * Math.PI * i) / 48);
      out.push(shellAt(s, X, Y));
    }
  }
  return out;
}

/** The plastron's outline, under the carapace, inset from its rim. */
function plastronPoints(s: Shell, lift = (_X: number) => 0): V3[] {
  return Array.from({ length: 40 }, (_, i) => {
    const [X, Y] = ringAt(s, 1, (2 * Math.PI * i) / 40);
    const x = 0.9 * X;
    return [x, 0.8 * Y * s.b, s.base + lift(x)] as V3;
  });
}

function drawCarapace(
  b: ChelonianBuild,
  sv: Solved,
  tone: (c: string, k: number) => string,
): Element {
  const { cam, s } = sv;
  const c = b.colors;
  const els: Element[] = [
    polygon(hull(carapacePoints(s).map((p) => project(cam, p))), {
      key: "shape",
      ...painted(b.outline)(tone(c.seams, 0)),
    }),
  ];
  // The seams are lines of their own over the horn, as the grooves
  // between scutes are, never an outline round each scute.
  const seam = 0.009;
  const groups: Record<string, Element[]> = {
    vertebral: [],
    costal: [],
    marginal: [],
  };
  const seams: Element[] = [];
  const pattern: Element[] = [];
  const ink = tone(c.accent, 0);
  for (const sc of scutesOf(s)) {
    const o = onShell(cam, s, sc.pts, sc.inner);
    if (o === null) {
      continue;
    }
    // Each scute a little lighter or darker than the next, as horn is.
    const hue =
      sc.group === "marginal" ? -0.04 : sc.group === "vertebral" ? 0.03 : 0;
    groups[sc.group]!.push(
      polygon(o, {
        key: sc.key,
        fill: tone(toned(c.carapace, hue), 0),
        stroke: null,
      }),
    );
    seams.push(
      path(P.polyline(o, true), {
        key: sc.key,
        color: tone(c.seams, 0),
        width: seam,
        join: "round",
        fill: null,
      }),
    );
    const marks = scuteMarks(b, cam, s, sc, ink, tone);
    if (marks.length > 0) {
      pattern.push(group({ key: sc.key }, marks));
    }
  }
  els.push(
    group({ key: "scutes" }, [
      group({ key: "vertebral" }, groups.vertebral!),
      group({ key: "costal" }, groups.costal!),
      group({ key: "marginal" }, groups.marginal!),
      group({ key: "seams" }, seams),
    ]),
  );
  if (pattern.length > 0) {
    els.push(group({ key: "pattern" }, pattern));
  }
  return group({ key: "carapace" }, els);
}

/** A scute's pattern: growth rings, rays, lines or spots, as the species' are. */
function scuteMarks(
  b: ChelonianBuild,
  cam: Camera,
  s: Shell,
  sc: Scute,
  ink: string,
  tone: (c: string, k: number) => string,
): Element[] {
  const out: Element[] = [];
  const [ax, ay] = sc.areola;
  const toward = (k: number) =>
    sc.pts.map(([x, y]) => [lerp(ax, x, k), lerp(ay, y, k)] as const);
  switch (b.scutes) {
    case "plain":
      return out;
    case "rings": {
      // Growth rings round the areola, a shade off the horn.
      const ring = tone(
        toned(b.colors.carapace, isDark(b.colors.carapace) ? 0.16 : -0.16),
        0,
      );
      for (const [i, k] of [0.42, 0.7].entries()) {
        const o = onShell(cam, s, toward(k), sc.inner);
        if (o !== null) {
          out.push(
            path(P.polyline(o, true), {
              key: `ring${i}`,
              color: ring,
              width: 0.01,
              fill: null,
            }),
          );
        }
      }
      return out;
    }
    case "rays": {
      // Streaks of uneven length out from the areola to the scute's
      // edge, as marbling is.
      const n = sc.group === "marginal" ? 2 : 7;
      const wide = 0.022;
      for (let i = 0; i < n; i++) {
        const j = Math.floor(((i + 0.5) / n) * sc.pts.length);
        const [ex, ey] = sc.pts[j]!;
        const dx = ex - ax;
        const dy = ey - ay;
        const len = Math.hypot(dx, dy) || 1;
        const nx = (-dy / len) * wide;
        const ny = (dx / len) * wide;
        const end = 0.55 + 0.37 * ((i * 0.618 + sc.key.length * 0.3) % 1);
        const ray: [number, number][] = [
          [ax + 0.2 * dx + 0.3 * nx, ay + 0.2 * dy + 0.3 * ny],
          [ax + end * dx + nx, ay + end * dy + ny],
          [ax + end * dx - nx, ay + end * dy - ny],
          [ax + 0.2 * dx - 0.3 * nx, ay + 0.2 * dy - 0.3 * ny],
        ];
        const o = onShell(cam, s, ray, sc.inner);
        if (o !== null) {
          out.push(
            polygon(o, {
              key: `ray${i}`,
              fill: ink,
              stroke: null,
              opacity: 0.6,
            }),
          );
        }
      }
      return out;
    }
    case "lines": {
      // A slider's bold bars: down each costal, across each vertebral,
      // out across each marginal.
      const bars: (readonly (readonly [number, number])[])[] = [];
      const w = 0.028;
      const xs = sc.pts.map((p) => p[0]);
      const x0 = Math.min(...xs);
      const x1 = Math.max(...xs);
      if (sc.group === "costal") {
        const side = Math.sign(ay) || 1;
        for (const f of [0.3, 0.68]) {
          const x = lerp(x0, x1, f);
          bars.push([
            [x - w, side * (vertebralEdge(x) + 0.06)],
            [x - w + 0.05, side * 1.4],
            [x + w + 0.05, side * 1.4],
            [x + w, side * (vertebralEdge(x) + 0.06)],
          ]);
        }
      } else if (sc.group === "vertebral") {
        const x = lerp(x0, x1, 0.5);
        const e = vertebralEdge(x) - 0.06;
        bars.push([
          [x - w, -e],
          [x - w, e],
          [x + w, e],
          [x + w, -e],
        ]);
      } else {
        const ph = libm.atan2(ay, ax);
        bars.push([
          ringAt(s, RIM + 0.02, ph - 0.03),
          ringAt(s, 0.99, ph - 0.03),
          ringAt(s, 0.99, ph + 0.03),
          ringAt(s, RIM + 0.02, ph + 0.03),
        ]);
      }
      for (const [i, bar] of bars.entries()) {
        const o = onShell(cam, s, bar, sc.inner);
        if (o !== null) {
          out.push(polygon(o, { key: `bar${i}`, fill: ink, stroke: null }));
        }
      }
      return out;
    }
    case "spots": {
      // Bright flecks and blotches strewn unevenly from the areola out,
      // some drawn out along their way.
      const n = sc.group === "marginal" ? 1 : 5;
      const seed =
        sc.key.charCodeAt(0) * 0.37 +
        sc.key.length * 0.11 +
        Number(sc.key.slice(1));
      for (let i = 0; i < n; i++) {
        const h = (x: number): number =>
          ((((seed + i * 0.618 + x) * 7.31) % 1) + 1) % 1;
        const j = Math.floor(h(0.1) * sc.pts.length);
        const [ex, ey] = sc.pts[j]!;
        const far = 0.3 + 0.5 * h(0.4);
        const cx = lerp(ax, ex, far);
        const cy = lerp(ay, ey, far);
        const r = sc.group === "marginal" ? 0.026 : 0.022 + 0.03 * h(0.7);
        const stretch = 1 + 1.4 * h(0.9);
        const ang = libm.atan2(ey - ay, ex - ax);
        const spot = Array.from({ length: 9 }, (_, k) => {
          const a = (2 * Math.PI * k) / 9;
          const rr = r * (0.8 + 0.35 * h(k * 0.13));
          const u = rr * stretch * libm.cos(a);
          const v = rr * libm.sin(a);
          return [
            cx + u * libm.cos(ang) - v * libm.sin(ang),
            cy + u * libm.sin(ang) + v * libm.cos(ang),
          ] as const;
        });
        const o = onShell(cam, s, spot, sc.inner);
        if (o !== null) {
          out.push(polygon(o, { key: `spot${i}`, fill: ink, stroke: null }));
        }
      }
      return out;
    }
  }
}

/** The bridge between the legs on the side the camera sees, as drawn; empty from above. */
function bridgeOutline(sv: Solved): Vec[] {
  const { cam, s } = sv;
  if (cam.sin > 0.95) {
    return [];
  }
  const top: V3[] = [];
  const bottom: V3[] = [];
  for (let i = 0; i <= 12; i++) {
    const X = lerp(0.46, -0.5, i / 12);
    const Y = -s.sh.w(X) * Math.sqrt(1 - X * X);
    top.push(shellAt(s, X, Y));
    bottom.push([0.9 * X, 0.8 * Y * s.b, s.base]);
  }
  return [...top, ...bottom.reverse()].map((p) => project(cam, p));
}

/** The bridge joining carapace and plastron between the legs. */
function drawBridge(
  b: ChelonianBuild,
  sv: Solved,
  tone: (c: string, k: number) => string,
): Element | null {
  const o = bridgeOutline(sv);
  return o.length === 0
    ? null
    : polygon(o, {
        key: "plastron",
        ...painted(b.outline)(tone(b.colors.plastron, -0.25)),
      });
}

/** Points round all a leg draws: its joints, widened by its girth, or its blade. */
function legReach(b: ChelonianBuild, sv: Solved, leg: Leg): Vec[] {
  if (leg.blade !== undefined) {
    return bladeOutline(sv.cam, leg.blade);
  }
  // Each joint as wide as it is drawn, and a little more; each toe's tip.
  const col = b.feet === "columns";
  const r0 = 1.15 * (col ? 0.1 : 0.07) * b.q.legs;
  const r1 = 1.25 * (col ? 0.11 : 0.055) * b.q.legs;
  const round = (p: V3, r: number): Vec[] => {
    const c = project(sv.cam, p);
    return Array.from({ length: 8 }, (_, i) => {
      const a = (2 * Math.PI * i) / 8;
      return [c[0] + r * libm.cos(a), c[1] + r * libm.sin(a)] as Vec;
    });
  };
  return [
    ...round(leg.root, r0),
    ...round(leg.joint, r0),
    ...round(leg.foot, r1),
    ...toesOf(b, leg).flatMap(([, to]) => round(to, 0.025)),
  ];
}

/** Each toe's root and tip: a column's four, five clawed or webbed. */
function toesOf(b: ChelonianBuild, leg: Leg): [V3, V3][] {
  const col = b.feet === "columns";
  const r1 = (col ? 0.11 : 0.055) * b.q.legs;
  const fwd = leg.toes;
  const across = norm3(cross3([0, 0, 1], fwd));
  const toeLen =
    (col ? 0.06 : b.feet === "webbed" ? (leg.fore ? 0.11 : 0.14) : 0.07) *
    b.q.legs;
  const toes = col ? 4 : 5;
  return Array.from({ length: toes }, (_, i) => {
    const t = (i / (toes - 1) - 0.5) * (b.feet === "webbed" ? 1.5 : 1.1);
    const d = norm3(add3(fwd, scale3(across, t)));
    return [
      add3(leg.foot, scale3(d, r1 * 0.6)),
      add3(leg.foot, scale3(d, r1 * 0.6 + toeLen)),
    ];
  });
}

/** What a near leg covers for certain: its two segments, a flipper's blade. */
function legShapes(b: ChelonianBuild, sv: Solved, leg: Leg): Vec[][] {
  if (leg.blade !== undefined) {
    return [bladeOutline(sv.cam, leg.blade)];
  }
  const col = b.feet === "columns";
  const r0 = (col ? 0.1 : 0.07) * b.q.legs;
  const r1 = (col ? 0.11 : 0.055) * b.q.legs;
  const [a, j, e] = [leg.root, leg.joint, leg.foot].map((p) =>
    project(sv.cam, p),
  );
  const upper = 0.9 * r0 * 0.95;
  const lower = 0.9 * Math.min(r0 * 0.95, r1);
  return [
    hull([...ring(a!, upper), ...ring(j!, upper)]),
    hull([...ring(j!, lower), ...ring(e!, lower)]),
  ];
}

/** Twelve points round a circle. */
export function ring(c: Vec, r: number): Vec[] {
  return Array.from({ length: 12 }, (_, i) => {
    const t = (2 * Math.PI * i) / 12;
    return [c[0] + r * libm.cos(t), c[1] + r * libm.sin(t)] as Vec;
  });
}

/** A box turtle's front lobe, swung up on its hinge to close the shell. */
function drawHinge(
  b: ChelonianBuild,
  sv: Solved,
  tone: (c: string, k: number) => string,
): Element | null {
  const { cam, s, closed } = sv;
  if (closed < 0.02) {
    return null;
  }
  const lift = (x: number): number =>
    closed * s.zr * 1.05 * smoothstep((x - 0.2) / 0.62);
  const lobe = plastronPoints(s, lift).filter((p) => p[0] > 0.18);
  return group({ key: "hinge" }, [
    polygon(hull(lobe.map((p) => project(cam, p))), {
      key: "lobe",
      ...painted(b.outline)(tone(b.colors.plastron, 0)),
    }),
  ]);
}

/** The neck and head. */
/** The shapes that hide what lies behind them, as drawn. */
function coverOf(sv: Solved): {
  readonly inside: Vec[];
  readonly shellShape: Vec[];
  readonly bridgeShape: Vec[];
} {
  const { cam, s } = sv;
  return {
    // The shell's dark inside, seen through its openings.
    inside: hull(
      [...carapacePoints(s), ...plastronPoints(s)].map((p) => project(cam, p)),
    ),
    shellShape: hull(carapacePoints(s).map((p) => project(cam, p))),
    bridgeShape: bridgeOutline(sv),
  };
}

/** Whether every point lies inside one of the shapes. */
const hiddenBy =
  (...shapes: readonly Vec[][]) =>
  (pts: readonly Vec[]): boolean =>
    pts.every((q) =>
      shapes.some((sh) => sh.length > 2 && insidePolygon(sh, q)),
    );

/** The head's outline, its cranium and snout. */
function headOutline(sv: Solved): Vec[] {
  const { cam, cranium, snout } = sv;
  return hull([...ellOutline(cam, cranium), ...ellOutline(cam, snout)]);
}

function drawHead(
  b: ChelonianBuild,
  sv: Solved,
  tone: (c: string, k: number) => string,
  hidden: (pts: readonly Vec[]) => boolean,
): Element[] {
  const { cam, neck, neckR, cranium, snout } = sv;
  const c = b.colors;
  const skin = tone(c.skin, 0);
  const pts = neck.map((p) => project(cam, p));
  const neckEls: Element[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    neckEls.push(
      capsule(
        pts[i]!,
        pts[i + 1]!,
        neckR[i]!,
        neckR[i + 1]!,
        `n${i}`,
        skin,
        b.outline,
      ),
    );
  }
  if (b.headMarks === "stripes") {
    // A slider's fine yellow lines run down the neck.
    for (const [i, off] of [-0.55, 0, 0.55].entries()) {
      const line = pts.map((p, j) => {
        const q = pts[Math.min(pts.length - 1, j + 1)]!;
        const r = pts[Math.max(0, j - 1)]!;
        const dx = q[0] - r[0];
        const dy = q[1] - r[1];
        const len = Math.hypot(dx, dy) || 1;
        return [
          p[0] - (dy / len) * off * neckR[j]!,
          p[1] + (dx / len) * off * neckR[j]!,
        ] as Vec;
      });
      neckEls.push(
        path(P.smooth(line), {
          key: `stripe${i}`,
          color: tone(c.headAccent, 0),
          width: 0.014,
          cap: "round",
        }),
      );
    }
  }
  const neckShape = pts.flatMap((p, i) =>
    Array.from({ length: 8 }, (_, k) => {
      const a = (2 * Math.PI * k) / 8;
      return [
        p[0] + neckR[i]! * libm.cos(a),
        p[1] + neckR[i]! * libm.sin(a),
      ] as Vec;
    }),
  );
  const shape = headOutline(sv);
  // The neck may be hidden by the head drawn over it as well.
  const neckHidden = neckShape.every(
    (q) => insidePolygon(shape, q) || hidden([q]),
  );
  const out: Element[] = neckHidden ? [] : [group({ key: "neck" }, neckEls)];
  if (hidden(shape)) {
    return out;
  }
  const headEls: Element[] = [
    polygon(shape, {
      key: "shape",
      ...painted(b.outline)(skin),
    }),
  ];
  const sides = cam.sin > 0.95 ? ([-1, 1] as const) : ([-1] as const);
  // The beak's horn round the mouth, below the line of the jaws.
  const mouthLine = (side: -1 | 1): V3[] => [
    ellAt(snout, 0.96, side * 120),
    ellAt(snout, 0.5, side * 112),
    ellAt(cranium, 0.1, side * 118),
    ellAt(cranium, -0.08, side * 122),
  ];
  if (c.beak !== c.skin && cam.sin < 0.95) {
    const lower = mouthLine(-1);
    const beak = [
      ...lower,
      ellAt(cranium, -0.02, -160),
      ellAt(snout, 0.2, 180),
      ellAt(snout, 0.8, 178),
    ].map((p) => project(cam, p));
    const upper = [
      ellAt(snout, 0.98, 0),
      ellAt(snout, 0.7, -60),
      ellAt(snout, 0.55, -110),
      ...lower.slice(0, 2),
    ].map((p) => project(cam, p));
    headEls.push(
      group({ key: "beak" }, [
        polygon(hull(beak), {
          key: "lower",
          fill: tone(c.beak, 0),
          stroke: null,
        }),
        polygon(hull(upper), {
          key: "upper",
          fill: tone(c.beak, 0),
          stroke: null,
        }),
      ]),
    );
  }
  if (b.headMarks === "stripes") {
    const lines: Element[] = [];
    for (const [i, round] of [-128, -100, -66].entries()) {
      const pts2 = [0.85, 0.4, 0, -0.5, -0.95]
        .map((u) =>
          u > 0.35
            ? ellAt(snout, (u - 0.35) / 0.65, round)
            : ellAt(cranium, (u / 0.35) * 0.95, round),
        )
        .filter((_, j) => j > 0 || round < -90);
      lines.push(
        path(P.smooth(pts2.map((p) => project(cam, p))), {
          key: `s${i}`,
          color: tone(c.headAccent, 0),
          width: 0.012,
          cap: "round",
        }),
      );
    }
    headEls.push(group({ key: "pattern" }, lines));
  }
  if (b.headMarks === "spots") {
    const spots: Element[] = [];
    for (const [i, [u, r]] of (
      [
        [0.5, -50],
        [0.1, -75],
        [-0.3, -40],
        [-0.45, -95],
        [0.25, -20],
        [-0.1, 20],
      ] as const
    ).entries()) {
      if (ellFacing(cam, cranium, u, r) < 0.1) {
        continue;
      }
      const at = project(cam, ellAt(cranium, u, r));
      spots.push(
        circle(0.016 * b.q.head, {
          key: `spot${i}`,
          at,
          fill: tone(c.headAccent, 0),
          stroke: null,
        }),
      );
    }
    headEls.push(group({ key: "pattern" }, spots));
  }
  if (b.headMarks === "plates") {
    // The large scales over a sea turtle's head, as pale seams.
    const seams: Vec[][] = [];
    for (const u of [0.45, -0.15]) {
      const row: Vec[] = [];
      for (let r = -100; r <= 100; r += 20) {
        if (ellFacing(cam, cranium, u, r) > 0.05) {
          row.push(project(cam, ellAt(cranium, u, r)));
        }
      }
      if (row.length > 1) {
        seams.push(row);
      }
    }
    for (const r of [-55, 0, 55]) {
      const col: Vec[] = [];
      for (let u = -0.6; u <= 0.85; u += 0.15) {
        if (ellFacing(cam, cranium, u, r) > 0.05) {
          col.push(project(cam, ellAt(cranium, u, r)));
        }
      }
      if (col.length > 1) {
        seams.push(col);
      }
    }
    headEls.push(
      path(
        seams.flatMap((l) => P.polyline(l)),
        {
          key: "pattern",
          color: tone(c.headAccent, 0),
          width: 0.007,
          cap: "round",
          opacity: 0.85,
        },
      ),
    );
  }
  if (c.ear !== undefined) {
    // The bright patch behind the eye: a slider's red ear.
    for (const side of sides) {
      const ring = Array.from({ length: 10 }, (_, i) => {
        const a = (2 * Math.PI * i) / 10;
        return [
          -0.4 + 0.36 * libm.cos(a),
          side * (86 - 24 * libm.sin(a)),
        ] as const;
      });
      if (ring.every(([u, r]) => ellFacing(cam, cranium, u, r) < 0.05)) {
        continue;
      }
      const o = ring.map(([u, r]) => project(cam, ellAt(cranium, u, r)));
      headEls.push(
        polygon(o, {
          key: side < 0 ? "ear" : "earFar",
          fill: tone(c.ear, 0),
          stroke: null,
        }),
      );
    }
  }
  if (mouthShows(cam)) {
    const line = mouthLine(-1).map((p) => project(cam, p));
    headEls.push(
      path(P.smooth(line), {
        key: "mouth",
        color: inkOn(skin),
        width: 0.009,
        cap: "round",
        opacity: 0.8,
      }),
    );
  }
  headEls.push(...drawEyes(b, sv, tone));
  out.push(group({ key: "head" }, headEls));
  return out;
}

function eyeAt(e: Ell, side: -1 | 1): V3 {
  return ellAt(e, 0.42, side * 62);
}

function drawEyes(
  b: ChelonianBuild,
  sv: Solved,
  tone: (c: string, k: number) => string,
): Element[] {
  const { cam, cranium } = sv;
  const out: Element[] = [];
  const r = 0.03 * b.q.eye * b.q.head;
  for (const side of [-1, 1] as const) {
    const f = ellFacing(cam, cranium, 0.42, side * 62);
    if (f < 0.12) {
      continue;
    }
    const at = project(cam, eyeAt(cranium, side));
    const squash = clamp(0.45 + 0.6 * f, 0.5, 1);
    const ring = isDark(b.colors.skin) && isDark(b.colors.iris);
    out.push(
      group({ key: side < 0 ? "eye" : "eyeFar", at }, [
        ...(ring
          ? [
              circle(r * 1.25, {
                key: "ring",
                fill: tone(SCLERA, 0),
                stroke: null,
                scale: [squash, 1] as Vec,
              }),
            ]
          : []),
        circle(r, {
          key: "iris",
          fill: tone(b.colors.iris, 0),
          stroke: null,
          scale: [squash, 1] as Vec,
        }),
        circle(r * 0.55, {
          key: "pupil",
          fill: PUPIL,
          stroke: null,
          scale: [squash, 1] as Vec,
        }),
        circle(r * 0.2, {
          key: "glint",
          at: [r * 0.25, r * 0.3],
          fill: "#ffffff",
          stroke: null,
        }),
      ]),
    );
  }
  return out;
}

/** A leg: two capsules and a foot, or a flipper's blade. */
function drawLeg(
  b: ChelonianBuild,
  sv: Solved,
  leg: Leg,
  tone: (c: string, k: number) => string,
): Element {
  const { cam } = sv;
  const c = b.colors;
  const k = leg.side === 1 && cam.sin < 0.9 ? -0.45 : 0;
  const skin = tone(c.skin, k);
  if (leg.blade !== undefined) {
    const n = bladeNormal(leg.blade);
    const up = dot3(n, [0, 0, 1]) >= 0 ? n : scale3(n, -1);
    const face = dot3(up, toViewer(cam)) >= 0;
    return group({ key: leg.key }, [
      polygon(bladeOutline(cam, leg.blade), {
        key: "blade",
        ...painted(b.outline)(
          face ? skin : tone(mix(c.skin, c.plastron, 0.5), k),
        ),
      }),
    ]);
  }
  const col = b.feet === "columns";
  const r0 = (col ? 0.1 : 0.07) * b.q.legs;
  const r1 = (col ? 0.11 : 0.055) * b.q.legs;
  const a = project(cam, leg.root);
  const j = project(cam, leg.joint);
  const e = project(cam, leg.foot);
  const els: Element[] = [
    capsule(a, j, r0, r0 * 0.95, "upper", skin, b.outline),
    capsule(j, e, r0 * 0.95, r1, "lower", skin, b.outline),
  ];
  // The foot: a round pad of nails, clawed toes or a webbed fan.
  const nails: Element[] = [];
  const nail = tone(
    col
      ? toned(c.skin, isDark(c.skin) ? 0.2 : -0.2)
      : toned(c.skin, isDark(c.skin) ? 0.25 : -0.3),
    k,
  );
  const tips: Vec[] = [];
  for (const [i, [from, to]] of toesOf(b, leg).entries()) {
    tips.push(project(cam, to));
    if (b.feet !== "webbed") {
      nails.push(
        capsule(
          project(cam, from),
          project(cam, to),
          col ? 0.022 : 0.012,
          col ? 0.016 : 0.004,
          `c${i}`,
          nail,
        ),
      );
    }
  }
  if (b.feet === "webbed") {
    els.push(
      polygon(hull([e, ...tips]), {
        key: "web",
        ...painted(b.outline)(tone(toned(c.skin, -0.04), k)),
      }),
    );
    for (let i = 0; i < tips.length; i++) {
      const tp = tips[i]!;
      nails.push(
        capsule(
          [lerp(e[0], tp[0], 0.86), lerp(e[1], tp[1], 0.86)],
          tp,
          0.009,
          0.003,
          `c${i}`,
          nail,
        ),
      );
    }
  } else {
    const fwd = leg.toes;
    const across = norm3(cross3([0, 0, 1], fwd));
    els.push(
      polygon(
        ellipsoid(
          cam,
          leg.foot,
          [scale3(fwd, r1 * 1.15), [0, 0, r1 * 0.45], scale3(across, r1)],
          16,
        ),
        { key: "foot", ...painted(b.outline)(skin) },
      ),
    );
  }
  els.push(group({ key: "claws" }, nails));
  if (b.headMarks === "stripes") {
    els.push(
      path(P.polyline([a, j, e]), {
        key: "stripe",
        color: tone(c.headAccent, k),
        width: 0.012,
        cap: "round",
        opacity: 0.9,
      }),
    );
  }
  return group({ key: leg.key }, els);
}

/** What a walk and a swimming stroke move: the legs. */
interface Counts {
  readonly stride: number;
  readonly stroke: number;
}

/** A drawing with the legs left as slots, drawn at the counts. */
interface Drawn {
  readonly els: Element[];
  readonly slots: Slots<Counts>;
}

/**
 * A turtle's elements at rest, with its legs as slots drawn at the
 * counts: a walk or a stroke moves only the legs, and the shell, the
 * head and the tail hold still.
 */
function drawnOf(b: ChelonianBuild, shell?: Element): Drawn {
  const sv = solve(b);
  const { cam, s, tail } = sv;
  const tone = tonerOf();
  const c = b.colors;
  const slots = new Slots<Counts>();
  const out: Element[] = [];
  // A flipper raised above the shell's rim on the near side is in front of it.
  const rimZ = s.base + s.zr + 0.05;
  const overShell = (l: Leg): boolean =>
    l.blade !== undefined &&
    cam.sin < 0.95 &&
    bladePoint(l.blade, 0.6, 0.1)[2] > rimZ;
  // A part wholly hidden behind what is drawn over it is left out: a
  // part that draws, never seen, would be named and found nowhere.
  const { inside, shellShape, bridgeShape } = coverOf(sv);
  const tp = tail.map((p) => project(cam, p));
  const tailShape = hull([
    ...ring(tp[0]!, 0.9 * 0.06 * b.q.tail),
    ...ring(tp[1]!, 0.9 * 0.012),
  ]);
  // The legs at the counts: the far ones, the near ones under the
  // shell's rim and those raised over it.
  const legsAt = lastOf(
    (at: Counts) => {
      const now =
        at.stride === b.stride && at.stroke === b.stroke
          ? sv
          : solve({ ...b, ...at });
      const far = now.legs.filter((l) => l.side === 1);
      const near = now.legs.filter((l) => l.side === -1);
      // A near leg hides a far one too: its two segments, each as narrow
      // as it is drawn at its narrower end.
      const nearShapes = [
        ...near.flatMap((l) => legShapes(b, now, l)),
        tailShape,
      ];
      return {
        far: far
          .filter((l) => !hiddenBy(inside, ...nearShapes)(legReach(b, now, l)))
          .map((l) => drawLeg(b, now, l, tone)),
        under: near
          .filter((l) => !overShell(l))
          .map((l) => drawLeg(b, now, l, tone)),
        over: near.filter(overShell).map((l) => drawLeg(b, now, l, tone)),
      };
    },
    (x, y) => x.stride === y.stride && x.stroke === y.stroke,
  );
  const rest = legsAt({ stride: b.stride, stroke: b.stroke });
  out.push(slots.slot((at) => legsAt(at).far, rest.far));
  if (!hiddenBy(inside)(tp)) {
    out.push(
      capsule(
        tp[0]!,
        tp[1]!,
        0.06 * b.q.tail,
        0.012,
        "tail",
        tone(c.skin, 0),
        b.outline,
      ),
    );
  }
  // The shell's dark inside, seen through its openings.
  out.push(
    polygon(inside, {
      key: "inside",
      fill: tone(mix(c.skin, "#100c08", 0.65), 0),
      stroke: null,
    }),
  );
  out.push(...drawHead(b, sv, tone, hiddenBy(shellShape, bridgeShape)));
  out.push(slots.slot((at) => legsAt(at).under, rest.under));
  const bridge = drawBridge(b, sv, tone);
  if (bridge !== null) {
    out.push(bridge);
  }
  const hinge = drawHinge(b, sv, tone);
  if (hinge !== null) {
    out.push(hinge);
  }
  out.push(shell ?? drawCarapace(b, sv, tone));
  out.push(slots.slot((at) => legsAt(at).over, rest.over));
  return { els: out, slots };
}

export function drawChelonian(
  b: ChelonianBuild,
  rootKey = "chelonian",
): Element[] {
  return drawPosed(b, drawnOf(b), rootKey);
}

/** The beach a turtle's eggs lie in: the grown one's box. */
function beachOf(b: ChelonianBuild): Beach {
  const [x0, y0, x1, y1] = chelonianBounds({ ...b, facing: "right" });
  return { x0, y0, x1, y1 };
}

/** Where a young turtle drawn smaller is held: the middle of the adult's box. */
function middleOf(b: ChelonianBuild): Vec {
  const { x0, y0, x1, y1 } = beachOf(b);
  return [(x0 + x1) / 2, (y0 + y1) / 2];
}

/** What is drawn of a turtle at its stage: its nest, its egg, itself. */
function stagedParts(b: ChelonianBuild, turtle: readonly Element[]): Element[] {
  if (b.stage === undefined || b.young === undefined) {
    return [...turtle];
  }
  const size = b.size ?? 1;
  const sized: Element[] =
    size === 1
      ? [...turtle]
      : [group({ key: "young", scale: size, pivot: middleOf(b) }, [...turtle])];
  if (b.stage >= 2) {
    return sized;
  }
  const beach = beachOf(b);
  const { eggColor } = b.young;
  const inside = mix(eggColor, "#6b5238", 0.45);
  return sharesAt(b.stage, 3).flatMap((share, i) => {
    if (share < 0.01) {
      return [];
    }
    const els =
      i === 0
        ? drawNest(beach, eggColor, b.outline)
        : i === 1
          ? drawHatching(beach, eggColor, inside, turtle, b.outline)
          : sized;
    return share > 0.99
      ? els
      : [group({ key: `${TURTLE_STAGES[i]}Stage`, opacity: share }, els)];
  });
}

/** A drawing at rest posed at the build's counts, in its root group. */
function drawPosed(
  b: ChelonianBuild,
  d: Drawn,
  rootKey = "chelonian",
): Element[] {
  const out = stagedParts(
    b,
    d.slots.posed(d.els, { stride: b.stride, stroke: b.stroke }),
  );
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

function turnedX(turn: NonNullable<ChelonianBuild["turn"]>, x: number): number {
  return turn.squash * (x + turn.shift) + (1 - turn.squash) * turn.about;
}

// ----- Anchors and the layout box -------------------------------------------

export function chelonianAnchors(b: ChelonianBuild): Record<string, Vec> {
  if (b.stage !== undefined && b.stage < 1.5) {
    return {};
  }
  const sv = solve(b);
  const { cam, s, cranium, snout, legs, tail } = sv;
  // The eye and the mouth on the side the camera sees, as drawn.
  const foot = legs.find((l) => l.key === "foreleg" || l.key === "flipper")!;
  const out: Record<string, Vec> = {
    nose: project(cam, ellAt(snout, 1, 0)),
    mouth: project(cam, ellAt(snout, 0.5, -112)),
    eye: project(cam, eyeAt(cranium, -1)),
    head: project(cam, ellAt(cranium, 0, 0)),
    shell: project(cam, shellAt(s, 0, 0)),
    foot: project(cam, foot.foot),
    tail: project(cam, tail[1]),
  };
  // A part drawn into the shell or hidden by the view has no anchor
  // (absentOf says when it shows).
  const drawn = drawnIn(b);
  for (const away of [
    ...Object.keys(absentIn(sv)),
    ...VIEWED.filter((p) => !drawn.has(p)),
  ]) {
    delete out[away];
  }
  const flip = b.facing === "left" ? -1 : 1;
  const q = b.turn?.squash ?? 1;
  const size = b.size ?? 1;
  const [mx, my] = size === 1 ? [0, 0] : middleOf(b);
  return Object.fromEntries(
    Object.entries(out).map(([key, at]) => {
      const v: Vec =
        size === 1 ? at : [mx + (at[0] - mx) * size, my + (at[1] - my) * size];
      const fx = flip * v[0] * q;
      return [
        key,
        [b.turn === undefined ? fx : fx + turnedX(b.turn, 0), v[1]] as Vec,
      ];
    }),
  );
}

/** Every point a drawing of the build reaches. */
function reach(b: ChelonianBuild): Vec[] {
  const sv = solve(b);
  const { cam, s, neck, neckR, cranium, snout, legs, tail } = sv;
  const pts: Vec[] = [
    ...carapacePoints(s).map((p) => project(cam, p)),
    ...plastronPoints(s).map((p) => project(cam, p)),
    ...ellOutline(cam, cranium),
    ...ellOutline(cam, snout),
    ...tail.map((p) => project(cam, p)),
  ];
  neck.forEach((p, i) => {
    const c = project(cam, p);
    const r = neckR[i]!;
    pts.push([c[0] - r, c[1] - r], [c[0] + r, c[1] + r]);
  });
  for (const l of legs) {
    if (l.blade !== undefined) {
      pts.push(...bladeOutline(cam, l.blade));
      continue;
    }
    for (const p of [l.joint, l.foot]) {
      const c = project(cam, p);
      const r = 0.2 * b.q.legs;
      pts.push([c[0] - r, c[1] - r], [c[0] + r, c[1] + r]);
    }
  }
  return pts;
}

/**
 * The layout box: every mood, mid-stride and mid-stroke both ways, so
 * it holds the animal whatever it does and never moves.
 */
export function chelonianBounds(
  drawn: ChelonianBuild,
): readonly [number, number, number, number] {
  const b: ChelonianBuild =
    drawn.grown === undefined
      ? drawn
      : { ...drawn.grown, facing: drawn.facing };
  const pts: Vec[] = [];
  for (const [mood, feeling] of Object.entries(CHELONIAN_MOOD_TABLE)) {
    if (!moodAllowed(b, mood)) {
      continue;
    }
    for (const [stride, stroke] of [
      [0, 0],
      [0.25, 0.25],
      [0.75, 0.75],
    ] as const) {
      pts.push(
        ...reach({
          ...b,
          feeling,
          stride: b.feet === "flippers" ? 0 : stride,
          stroke: b.feet === "columns" ? 0 : stroke,
        }),
      );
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

function moodAllowed(
  b: Pick<ChelonianBuild, "feet" | "neck">,
  mood: string,
): boolean {
  return (
    !(mood === "swimming" && b.feet === "columns") &&
    !(mood === "withdrawn" && b.neck === "fixed")
  );
}

// ----- Props ----------------------------------------------------------------

const proportions = z
  .object({
    width: z.number().positive().max(3).default(1),
    height: z.number().positive().max(3).default(1),
    neck: z.number().positive().max(3).default(1),
    head: z.number().positive().max(3).default(1),
    legs: z.number().positive().max(3).default(1),
    tail: z.number().positive().max(3).default(1),
    eye: z.number().positive().max(3).default(1),
    flippers: z.number().positive().max(3).default(1),
  })
  .prefault({});

/** What a turtle looks like at a stage of its life, over its own build (turtle-life.ts). */
const look = z.strictObject({
  color: z.string(),
  accent: z.string(),
  seams: z.string(),
  plastron: z.string(),
  skin: z.string(),
  beak: z.string(),
  headAccent: z.string(),
  width: z.number().positive().max(3).optional(),
  height: z.number().positive().max(3).optional(),
  head: z.number().positive().max(3).optional(),
  eye: z.number().positive().max(3).optional(),
  flippers: z.number().positive().max(3).optional(),
  size: z.number().min(0.5).max(1).default(1),
});

type LookProps = z.infer<typeof look>;

const young = z.strictObject({
  eggColor: z.string(),
  hatchling: look,
  juvenile: look,
});

const props = z.object({
  /** A species by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  shell: z.enum(CHELONIAN_SHELLS).default("domed"),
  feet: z.enum(CHELONIAN_FEET).optional(),
  neck: z.enum(CHELONIAN_NECKS).optional(),
  hinge: z.boolean().default(false),
  scutes: z.enum(CHELONIAN_SCUTES).default("plain"),
  headMarks: z.enum(HEAD_MARKS).default("none"),
  proportions,
  color: z.string().default("#6b5a43"),
  seams: z.string().optional(),
  accent: z.string().optional(),
  plastron: z.string().optional(),
  skin: z.string().optional(),
  beak: z.string().optional(),
  ear: z.string().optional(),
  iris: z.string().optional(),
  headAccent: z.string().optional(),
  outline: z.string().optional(),
  mood: z.string().default("calm"),
  neckOut: z.number().optional(),
  lift: z.number().optional(),
  legs: z.number().optional(),
  stand: z.number().optional(),
  splay: z.number().optional(),
  swim: z.number().optional(),
  stride: z.number().default(0),
  stroke: z.number().default(0),
  view: z.enum(VIEWS).default("side"),
  facing: z.enum(["right", "left"]).default("right"),
  /** What it looks like before it is grown. */
  young: young.optional(),
  /** Its stage by name, or as a number from 0, the egg, to 4, the adult. */
  stage: z
    .union([z.enum(TURTLE_STAGES), z.number().min(0).max(4)])
    .default("adult"),
});

type Props = z.infer<typeof props>;

function chelonianFeeling(
  p: Props,
  feet: ChelonianBuild["feet"],
  neck: ChelonianBuild["neck"],
): ChelonianFeeling {
  const m = CHELONIAN_MOOD_TABLE[p.mood];
  if (m === undefined || !CHELONIAN_MOODS.includes(p.mood)) {
    throw new RenderError(
      `there is no mood "${p.mood}"${suggest(p.mood, CHELONIAN_MOODS)}; a Chelonian's moods are ${CHELONIAN_MOODS.join(", ")}`,
      "mood",
    );
  }
  if (p.mood === "swimming" && feet === "columns") {
    throw new RenderError(
      `a tortoise's column legs walk and never swim: give "feet": "claws", "webbed" or "flippers" to swim, or another mood`,
      "mood",
    );
  }
  if (p.mood === "withdrawn" && neck === "fixed") {
    throw new RenderError(
      `a sea turtle cannot draw its head or flippers into its shell ("neck": "fixed"): give "neck": "hidden" or "side", or another mood`,
      "mood",
    );
  }
  return {
    neck: clamp(p.neckOut ?? m.neck),
    lift: clamp(p.lift ?? m.lift),
    legs: clamp(p.legs ?? m.legs),
    stand: clamp(p.stand ?? m.stand),
    splay: clamp(p.splay ?? m.splay),
    swim: clamp(p.swim ?? m.swim),
  };
}

/** A look given as a build's "young" gives it, over the adult's proportions. */
function lookOf(l: LookProps, q: Proportions): TurtleLook {
  return {
    carapace: named(l.color, {}),
    accent: named(l.accent, {}),
    seams: named(l.seams, {}),
    plastron: named(l.plastron, {}),
    skin: named(l.skin, {}),
    beak: named(l.beak, {}),
    headAccent: named(l.headAccent, {}),
    width: l.width ?? q.width,
    height: l.height ?? q.height,
    head: l.head ?? q.head,
    eye: l.eye ?? q.eye,
    flippers: l.flippers ?? q.flippers,
    size: l.size,
  };
}

/** What a turtle not at its adult stage can't take, or a build with no young. */
function refuseStage(p: Props, stage: number): void {
  if (stage === TURTLE_ADULT) {
    return;
  }
  if (p.young === undefined) {
    throw new RenderError(
      'a turtle is drawn through its life only where its build gives its "young": leave "stage" out, or name a species that has them (scene_library {"assets": "sea turtle life cycle"})',
      "stage",
    );
  }
  if (stage >= 1.5) {
    return;
  }
  const given =
    (["stroke", "stride"] as const).find((k) => p[k] !== 0) ??
    (p.mood === "calm" ? undefined : "mood");
  if (given !== undefined) {
    throw new RenderError(
      `"${given}" is for a turtle out of its egg, and this is ${stage < 0.5 ? "a nest of eggs" : "one tearing its egg"}: leave "${given}" out, or give "stage" 2 (hatchling) or more`,
      given,
    );
  }
}

/** A grown turtle's build at a stage of its life: its look there, over it. */
function atStage(b: ChelonianBuild, p: Props, stage: number): ChelonianBuild {
  if (stage === TURTLE_ADULT || p.young === undefined) {
    return b;
  }
  const young: TurtleYoung = {
    eggColor: named(p.young.eggColor, {}),
    hatchling: lookOf(p.young.hatchling, b.q),
    juvenile: lookOf(p.young.juvenile, b.q),
  };
  const { carapace, accent, seams, plastron, skin, beak, headAccent } =
    b.colors;
  const colors = { carapace, accent, seams, plastron, skin, beak, headAccent };
  const { width, height, head, eye, flippers } = b.q;
  const adult = { ...colors, width, height, head, eye, flippers, size: 1 };
  const look =
    stage < 3
      ? lookBetween(young.hatchling, young.juvenile, clamp(stage - 2))
      : lookBetween(young.juvenile, adult, stage - 3);
  return {
    ...b,
    q: {
      ...b.q,
      width: look.width,
      height: look.height,
      head: look.head,
      eye: look.eye,
      flippers: look.flippers,
    },
    colors: {
      ...b.colors,
      carapace: look.carapace,
      accent: look.accent,
      seams: look.seams,
      plastron: look.plastron,
      skin: look.skin,
      beak: look.beak,
      headAccent: look.headAccent,
    },
    young,
    stage,
    size: look.size,
    grown: b,
  };
}

function buildOf(p: Props, stageOver?: number): ChelonianBuild {
  const stage = stageOver ?? stageIndex(p.stage, TURTLE_STAGES);
  refuseStage(p, stage);
  return atStage(grownOf(p), p, stage);
}

function grownOf(p: Props): ChelonianBuild {
  const feet =
    p.feet ??
    (p.shell === "sea"
      ? "flippers"
      : p.shell === "domed"
        ? "columns"
        : "webbed");
  const neck = p.neck ?? (feet === "flippers" ? "fixed" : "hidden");
  if (p.stride !== 0 && feet === "flippers") {
    throw new RenderError(
      `"stride" counts steps of a walk, and flippers stroke: count "stroke" instead`,
      "stride",
    );
  }
  if (p.stroke !== 0 && feet === "columns") {
    throw new RenderError(
      `"stroke" counts swimming strokes, and a tortoise's column legs only walk: count "stride" instead`,
      "stroke",
    );
  }
  if (p.hinge && feet === "flippers") {
    throw new RenderError(
      `"hinge" closes a box turtle's shell, and a sea turtle's never closes: leave "hinge" out`,
      "hinge",
    );
  }
  const carapace = named(p.color, {});
  const skin =
    p.skin === undefined ? mix(carapace, "#7d7362", 0.5) : named(p.skin, {});
  return {
    shell: p.shell,
    feet,
    neck,
    hinge: p.hinge,
    scutes: p.scutes,
    headMarks: p.headMarks,
    q: p.proportions,
    colors: {
      carapace,
      seams:
        p.seams === undefined
          ? toned(carapace, isDark(carapace) ? 0.14 : -0.22)
          : named(p.seams, {}),
      accent:
        p.accent === undefined
          ? mix(carapace, "#e3c46a", 0.6)
          : named(p.accent, {}),
      plastron:
        p.plastron === undefined
          ? mix(carapace, "#e0cf96", 0.6)
          : named(p.plastron, {}),
      skin,
      beak: p.beak === undefined ? skin : named(p.beak, {}),
      ...(p.ear === undefined ? {} : { ear: named(p.ear, {}) }),
      iris: p.iris === undefined ? "#3a3026" : named(p.iris, {}),
      headAccent:
        p.headAccent === undefined
          ? mix(skin, "#e8d170", 0.7)
          : named(p.headAccent, {}),
    },
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    feeling: chelonianFeeling(p, feet, neck),
    stride: p.stride,
    stroke: p.stroke,
    view: p.view,
    facing: p.facing,
  };
}

function buildIn(p: Props, ctx: RenderContext | undefined): ChelonianBuild {
  const was = ctx?.between;
  if (was === undefined) {
    return buildOf(p);
  }
  const from = was.from as Props;
  const { facing, squash } = turning(from.facing, p.facing, was.t);
  // A stage moved goes by the stages between, in order; what only a
  // hatched turtle does waits until it is one.
  const s0 = stageIndex(from.stage, TURTLE_STAGES);
  const s1 = stageIndex(p.stage, TURTLE_STAGES);
  const stage = s0 === s1 ? undefined : lerp(s0, s1, was.t);
  const q: Props =
    stage !== undefined && stage < 1.5
      ? { ...p, mood: "calm", stroke: 0, stride: 0 }
      : p;
  if (squash === 1) {
    return buildOf(q, stage);
  }
  const b = buildOf({ ...q, facing }, stage);
  const middle = (box: readonly number[]): number => (box[0]! + box[2]!) / 2;
  const about = middle(chelonianBounds(buildOf(p)));
  return {
    ...b,
    turn: { squash, about, shift: about - middle(chelonianBounds(b)) },
  };
}

/** The drawings a render keeps apart from the counts, by their elements. */
const KEPT = new WeakMap<readonly Element[], Drawn>();

/**
 * A turtle's render. A walk or a stroke moves only its legs, so it is
 * drawn at rest, kept apart from the counts, and posed at them. Most
 * drives move only the head, the legs and the tail: the carapace, with
 * every scute and mark, most of what a turtle draws, is kept apart from
 * them too. Standing or splaying moves the shell, and draws it again.
 */
function renderChelonian(p: Props, ctx: RenderContext): Element[] {
  const b = buildIn(p, ctx);
  const carapace = keptPart(
    "carapace",
    {
      ...p,
      stride: 0,
      stroke: 0,
      neckOut: undefined,
      lift: undefined,
      legs: undefined,
      swim: undefined,
    },
    ctx,
    (q, c) => {
      const rb = buildIn(q, c);
      return [drawCarapace(rb, solve(rb), tonerOf())];
    },
  );
  const shell = carapace[0]!;
  const kept = keptPart(
    "chelonian",
    { ...p, stride: 0, stroke: 0 },
    ctx,
    (q, c) => {
      const d = drawnOf(buildIn(q, c), shell);
      KEPT.set(d.els, d);
      return d.els;
    },
  );
  return drawPosed(b, KEPT.get(kept) ?? drawnOf(b, shell));
}

/** Whether the head is wholly behind the shell, and left out of the drawing. */
function headHidden(sv: Solved): boolean {
  const { shellShape, bridgeShape } = coverOf(sv);
  return hiddenBy(shellShape, bridgeShape)(headOutline(sv));
}

/** Whether the mouth's line is drawn on the head: from the side, not from above. */
const mouthShows = (cam: Camera): boolean => cam.sin < 0.95;

/** The parts the view may hide. */
const VIEWED = ["mouth"];

/**
 * Which of the parts the view may hide the drawing draws, by its own
 * tests: the mouth's line, on a head that shows (drawHead).
 */
function drawnIn(b: ChelonianBuild): Set<string> {
  const sv = solve(b);
  return new Set(mouthShows(sv.cam) && !headHidden(sv) ? ["mouth"] : []);
}

/**
 * The parts not drawn now, each with when it shows: those the view
 * hides, and those drawn into the shell.
 */
function absentOf(b: ChelonianBuild): Record<string, string> {
  if (b.stage !== undefined && b.stage < 1.5 && b.grown !== undefined) {
    return Object.fromEntries(
      Object.keys(chelonianAnchors(b.grown)).map((k) => [
        k,
        `${b.stage! < 0.5 ? "a nest of eggs" : "a turtle still in its egg"} has no "${k}" to name: give "stage" 2 (hatchling) or more`,
      ]),
    );
  }
  return unseenIn(
    VIEWED,
    b.view,
    VIEWS,
    (view) => drawnIn({ ...b, view }),
    absentIn(solve(b)),
  );
}

/**
 * The parts drawn into the shell now, each with when it shows: a part
 * wholly behind the shell is left out of the drawing (drawnOf), so a
 * name for it finds nothing.
 */
function absentIn(sv: Solved): Record<string, string> {
  const { inside } = coverOf(sv);
  const out: Record<string, string> = {};
  if (headHidden(sv)) {
    const why = `the head is drawn into the shell, out of sight, and shows as the neck comes out: raise "neckOut", or give a mood other than "withdrawn"`;
    for (const part of ["head", "eye", "mouth", "nose"]) {
      out[part] = why;
    }
  }
  if (hiddenBy(inside)(sv.tail.map((p) => project(sv.cam, p)))) {
    out["tail"] =
      `the tail is drawn in under the shell, out of sight, and shows as the legs come out: raise "legs", or give a mood other than "withdrawn"`;
  }
  return out;
}

export const Chelonian = component({
  describe:
    "A turtle or tortoise. Built from its parts, a rigid shell of horn scutes, a domed carapace over a flat plastron, the head, legs and tail coming out of its openings: asset names a species, as scene_library {\"assets\": \"…\"} finds them; props beside it change its build. shell: domed (a tortoise's), flat (a pond turtle's) or sea (a teardrop); feet: columns (a tortoise's), claws, webbed or flippers, by shell if left out. neck: hidden (drawn straight back), side (folded sideways under the rim) or fixed (a sea turtle's, never drawn in). hinge: a box turtle's plastron, closing the shell when withdrawn. scutes: rings (growth rings), rays, lines or spots, in accent; headMarks: stripes (on head, neck and legs), spots or plates, in headAccent. proportions scales width, height, neck, head, legs, tail, eye and flippers from 1. color (the carapace), seams, accent, plastron, skin, beak, ear (a patch behind the eye), iris, headAccent. mood: calm, alert (head up, standing tall), withdrawn (head and legs drawn in), basking (stretched out, head raised) or swimming; or drive neckOut, lift, legs, stand, splay and swim (0 to 1), each winning over the mood. stride counts steps of the walk, diagonal legs together, and stroke swimming strokes, a sea turtle's flippers beating together: animate a param from 0 to 3 for three. stage: egg (a clutch buried in sand), hatching (one egg torn open), hatchling, juvenile or adult (the default), or a number 0 to 4, for a species whose young are drawn: animate it, or set a stage name over a few seconds; none is to scale. young, which such a species gives, says what they look like. Anchors: nose, mouth, eye, head, shell, foot, tail; the head's and the tail's only while they show out of the shell. Keyed parts: head, eye, beak, ear, mouth, neck, carapace, scutes, vertebral, costal, marginal, pattern, plastron, hinge, foreleg, hindleg (each with Far), flipper, flipperFar, tail; of the young sand, nest, egg, hatchling.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["facing", "stage"],
  render: renderChelonian,
  anchors: (p: Props, ctx) => chelonianAnchors(buildIn(p, ctx)),
  absent: (p: Props, ctx) => absentOf(buildIn(p, ctx)),
  bounds: (p: Props) => chelonianBounds(buildOf(p)),
});
