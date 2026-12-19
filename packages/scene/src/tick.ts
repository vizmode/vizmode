/**
 * Tick: a hard tick, an adult female, from above, from the side, or
 * feeding in skin cut through (notebooks/assets.md, "A tick, and how to
 * take one off"). Its body, the idiosoma, is one piece, ovoid, with a
 * small hard shield, the scutum, behind its mouthparts; the rest of its
 * skin stretches as it feeds. Its mouthparts, the capitulum, stand out
 * ahead: two palps, which sense, either side of two chelicerae, which
 * cut, over the hypostome, barbed like a harpoon, which anchors it in
 * the skin. It has eight legs, each of seven segments, and on the first
 * pair's tips Haller's organ, which smells a host.
 *
 * - `engorge` swells it with blood, 0 unfed to 1 full: the scutum and
 *   the legs keep their size, and the body grows round them.
 * - `mood: "questing"` puts it on a blade of grass, holding on by its
 *   third and fourth legs, its first held out to catch a passing host.
 * - `view: "bite"` cuts through the skin it feeds in, and `remove` takes
 *   it off as the CDC says to: fine tweezers close on it at the skin's
 *   surface and pull it straight away with steady, even pressure.
 *
 * x is along the body, the mouthparts to the right facing right; y is
 * across it from above, and up from the side.
 */

import { mirrored } from "./anatomy.ts";
import { lined, part } from "./cell-draw.ts";
import {
  darker,
  dots,
  facets,
  lighter,
  ramp,
  soft,
  strokes,
} from "./cell-geom.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { turning } from "./posing.ts";
import { drawnKeys } from "./unseen.ts";

export const TICK_VIEWS = ["above", "side", "bite"] as const;
export type TickView = (typeof TICK_VIEWS)[number];
export const TICK_MOODS = ["calm", "questing"] as const;

const PALETTE = {
  body: "#b4472e",
  /** Full of blood, a female's body may appear gray (OSU; UMaine: tan to gray or dark brown). */
  full: "#8c8784",
  scutum: "#2a1d17",
  legs: "#2b211c",
  mouthparts: "#3a2a22",
  hallers: "#c9b48f",
  epidermis: "#d99e86",
  dermis: "#f1d2c2",
  blood: "#b8323a",
  tweezers: "#9aa3ad",
  blade: "#6f9a46",
} as const;
export type TickColors = Readonly<Record<keyof typeof PALETTE, string>>;

export interface TickBuild {
  /** How many times longer a full female's body is than an unfed one's. */
  readonly engorged: number;
  readonly engorge: number;
  readonly mood: (typeof TICK_MOODS)[number];
  readonly view: TickView;
  /** Taken off with tweezers, 0 to 1; left out, it feeds. */
  readonly remove?: number;
  readonly facing: "right" | "left";
  readonly colors: TickColors;
  readonly outline?: string;
  readonly squash: number;
}

export interface Drawing {
  readonly els: Element[];
  readonly anchors: Record<string, Vec>;
  readonly pts: Vec[];
}

// ----- What is judged --------------------------------------------------------------
//
// Its sources give its parts and what each does, its length unfed and
// fed, how it quests and how to take it off. The shapes, angles and
// timings here are judged, and the notebook says so.

/** The body's half width along it, unfed, from its back (0) to its front (1), its length being 1. */
const UNFED: readonly Vec[] = [
  [0, 0],
  [0.03, 0.17],
  [0.12, 0.27],
  [0.3, 0.315],
  [0.5, 0.31],
  [0.7, 0.27],
  [0.86, 0.2],
  [0.96, 0.15],
  [1, 0.13],
];

/**
 * Full, over its length: as wide as 6 mm (OSU) on a body 3.3 times an
 * unfed one's 3 to 4 mm, so its half width at most 0.27 of its length.
 */
const FULL: readonly Vec[] = [
  [0, 0],
  [0.03, 0.15],
  [0.12, 0.23],
  [0.35, 0.27],
  [0.6, 0.26],
  [0.8, 0.205],
  [0.93, 0.13],
  [1, 0.06],
];

/** The scutum's half width, from its back (0) to its front (1). */
const SCUTUM: readonly Vec[] = [
  [0, 0],
  [0.08, 0.1],
  [0.3, 0.19],
  [0.6, 0.215],
  [0.85, 0.19],
  [1, 0.13],
];
/**
 * Where the scutum's back and the body's front are, along x: a deer
 * tick female's covers close to half the body's length (PMC8285092).
 */
const SCUTUM_FROM = 0;
const FRONT = 0.5;

/**
 * The capitulum from above: its base, the palps, the hypostome, by their
 * x. An Ixodes female's mouthparts are long and slender (Wikipedia,
 * "Ixodes"), its palps rectangular (PMC8285092); judged, the capitulum
 * a quarter of the body's length, as measured hard-tick females' are
 * under half their scutum's (PMC4807617).
 */
const CAP = {
  base: [0.47, 0.56],
  baseHalf: 0.085,
  palp: [0.53, 0.76],
  palpAt: 0.05,
  palpHalf: 0.026,
  hypo: [0.53, 0.775],
  hypoHalf: 0.02,
} as const;

/** Where each leg's coxa is, from the front pair back, and each leg's length. */
const COXAE = [0.37, 0.27, 0.17, 0.06] as const;
const LEG_LONG = [0.78, 0.66, 0.66, 0.74] as const;
/** From above, each leg's direction off the body's axis, and how it bends, in degrees. */
const SPREAD = [38, 78, 112, 142] as const;
const BEND = [12, 4, -6, -12] as const;

/** From the side: how far up the belly is, standing, and how deep the body is: a flattened oval. */
const BELLY = 0.1;
const DEPTH = 0.24;
/** How far a leg rises from its coxa before it bends down, seen from the side. */
const RISE = 0.07;

/** The skin cut through: how deep each layer goes, in the tick's lengths (an unfed female's 3 to 4 mm), and how wide. */
const SKIN = { epidermis: 0.035, dermis: 0.55, wide: 1.25 } as const;
/** The angle its body stands at as it feeds, and how far the pull lifts it. */
const TILT = 32;
const LIFT = 0.62;

const DEG = Math.PI / 180;

const rot = ([x, y]: Vec, a: number): Vec => {
  const c = libm.cos(a);
  const s = libm.sin(a);
  return [x * c - y * s, x * s + y * c];
};
const plus = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1]];
const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1]];
const times = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k];
const len = (a: Vec): number => Math.hypot(a[0], a[1]);
const half = (a: Vec, b: Vec): Vec => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const lerp2 = (a: Vec, b: Vec, t: number): Vec => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
];

/** Its body's color, going gray as it fills. */
const skinOf = (c: TickColors, engorge: number): string =>
  mix(c.body, c.full, smoothstep(ramp(engorge, 0.15, 0.9)));

/** How deep the lit band along a hard part's top is. */
const LIT = 0.012;

/**
 * A hard part, lit along its top as flat illustration draws a dark part
 * (`litBand`): drawn in a lighter tone, then again in its own a little
 * lower, inside its shape, so a band along its top is left lit. A dark
 * leg or shield still reads on a dark page, and on a light one the band
 * is sheen; it is no outline.
 */
const hard = (loops: readonly (readonly Vec[])[], fill: string): Element => {
  const shape = loops.flatMap((l) => P.smooth(l, true));
  return group({}, [
    // The plate, which an outline lines where it crosses another part.
    path(shape, { key: "plate", fill: lighter(fill, 0.3), stroke: null }),
    group({ clip: shape }, [
      path(shape, { at: [0, -LIT], fill, stroke: null }),
    ]),
  ]);
};

/** A profile through its points, straight between them. */
function along(pts: readonly Vec[], u: number): number {
  const t = clamp(u, 0, 1);
  const i = Math.max(
    1,
    pts.findIndex(([x]) => x >= t),
  );
  const [x0, y0] = pts[i - 1]!;
  const [x1, y1] = pts[i]!;
  return x1 === x0 ? y1 : lerp(y0, y1, (t - x0) / (x1 - x0));
}

/** A rounded capsule from `a` to `b`, `ra` and `rb` its half widths there, wound one way. */
function capsule(a: Vec, b: Vec, ra: number, rb: number): Vec[] {
  const d = minus(b, a);
  const ang = libm.atan2(d[1], d[0]);
  const out: Vec[] = [];
  for (let k = 0; k <= 6; k++) {
    out.push(plus(b, rot([rb, 0], ang - Math.PI / 2 + (k / 6) * Math.PI)));
  }
  for (let k = 0; k <= 6; k++) {
    out.push(plus(a, rot([ra, 0], ang + Math.PI / 2 + (k / 6) * Math.PI)));
  }
  return out;
}

/** A leg's segments, as tapering capsules. */
function legShape(joints: readonly Vec[], thick = 1): Vec[][] {
  const out: Vec[][] = [];
  const n = joints.length - 1;
  for (let i = 0; i < n; i++) {
    const ra = lerp(0.034, 0.016, i / n) * thick;
    const rb = lerp(0.034, 0.016, (i + 1) / n) * thick;
    out.push(capsule(joints[i]!, joints[i + 1]!, ra, rb * 0.92));
  }
  return out;
}

/** A leg's seven segments along a line bent at `mid`: their joints. */
function jointsOf(from: Vec, mid: Vec, to: Vec): Vec[] {
  const at = (t: number): Vec => {
    const s = 1 - t;
    return [
      s * s * from[0] + 2 * s * t * mid[0] + t * t * to[0],
      s * s * from[1] + 2 * s * t * mid[1] + t * t * to[1],
    ];
  };
  return [0, 0.12, 0.3, 0.46, 0.64, 0.82, 1].map(at);
}

/** The hypostome's outline, from its root to its point. */
function hypostomeLoop(root: Vec, tip: Vec, w: number): Vec[] {
  const d = minus(tip, root);
  const l = len(d);
  const u = times(d, 1 / l);
  const n: Vec = [-u[1], u[0]];
  const at = (t: number, k: number): Vec =>
    plus(plus(root, times(u, l * t)), times(n, k));
  return [
    at(0, w),
    at(0.5, w * 0.92),
    at(0.85, w * 0.6),
    at(1, 0),
    at(0.85, -w * 0.6),
    at(0.5, -w * 0.92),
    at(0, -w),
  ];
}

/** The barbs along the hypostome's edges, pointing back, row by row. */
function barbs(root: Vec, tip: Vec, w: number, rows: number): Vec[][] {
  const out: Vec[][] = [];
  const d = minus(tip, root);
  const l = len(d);
  const u = times(d, 1 / l);
  const n: Vec = [-u[1], u[0]];
  for (let i = 1; i <= rows; i++) {
    const t = 0.18 + (0.7 * i) / rows;
    const c = plus(root, times(u, l * t));
    const k = w * (1 - 0.55 * t);
    for (const side of [-1, 1]) {
      const edge = plus(c, times(n, side * k));
      out.push([
        plus(edge, times(n, side * 0.012)),
        plus(minus(edge, times(u, 0.018)), times(n, side * 0.006)),
      ]);
    }
  }
  return out;
}

// ----- From above ------------------------------------------------------------------

interface Body {
  readonly loop: Vec[];
  /** The body's back end, along x. */
  readonly back: number;
  /** Its half width at x. */
  readonly width: (x: number) => number;
}

function bodyAbove(b: TickBuild): Body {
  const g = smoothstep(b.engorge);
  const long = lerp(1, b.engorged, g);
  const back = FRONT - long;
  const width = (x: number): number => {
    const u = (x - back) / long;
    // Its front, under the scutum, stays as it was; the rest grows round it.
    const fed = lerp(
      along(FULL, u) * b.engorged,
      along(UNFED, 1 - (FRONT - x)),
      ramp(x, FRONT - 0.32, FRONT),
    );
    return lerp(along(UNFED, u), fed, g);
  };
  const n = 40;
  const top: Vec[] = [];
  for (let i = 0; i <= n; i++) {
    const x = back + (long * i) / n;
    top.push([x, width(x)]);
  }
  return {
    loop: [
      ...top,
      ...top
        .slice(1, -1)
        .reverse()
        .map(([x, y]): Vec => [x, -y]),
    ],
    back,
    width,
  };
}

function scutumLoop(): Vec[] {
  const n = 20;
  const long = FRONT - SCUTUM_FROM;
  const top: Vec[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    top.push([SCUTUM_FROM + long * u, along(SCUTUM, u)]);
  }
  return [
    ...top,
    ...top
      .slice(0, -1)
      .reverse()
      .map(([x, y]): Vec => [x, -y]),
  ];
}

/** Grooves on an unfed body behind its scutum; lines along a full one's stretched skin. */
function skinLines(body: Body, g: number): Vec[][] {
  if (g <= 0.02) {
    return [-1, 1].map((s) => [
      [SCUTUM_FROM + 0.02, s * 0.1],
      [lerp(body.back, SCUTUM_FROM, 0.5), s * 0.12],
      [body.back + 0.1, s * 0.07],
    ]);
  }
  return [-0.55, -0.2, 0.2, 0.55].map((k) =>
    Array.from({ length: 9 }, (_, i): Vec => {
      const x = lerp(body.back + 0.12, SCUTUM_FROM - 0.02, i / 8);
      return [x, k * body.width(x) * lerp(1, 0.9, g)];
    }),
  );
}

function drawAbove(b: TickBuild): Drawing {
  const c = b.colors;
  const body = bodyAbove(b);
  const g = smoothstep(b.engorge);
  const legs: Vec[][] = [];
  const tips: Vec[] = [];
  let haller: Vec = [0, 0];
  for (const side of [1, -1]) {
    for (let k = 0; k < 4; k++) {
      const from: Vec = [COXAE[k]!, side * 0.1];
      const a = SPREAD[k]! * DEG;
      const l = LEG_LONG[k]!;
      const dir: Vec = [libm.cos(a), side * libm.sin(a)];
      const to = plus(from, times(rot(dir, side * BEND[k]! * DEG), l));
      const mid = plus(
        plus(from, times(dir, l * 0.5)),
        times([-dir[1] * side, dir[0] * side], l * 0.08),
      );
      const j = jointsOf(from, mid, to);
      legs.push(...legShape(j));
      tips.push(to);
      if (k === 0 && side === 1) {
        haller = j[6]!;
      }
    }
  }
  const root: Vec = [CAP.hypo[0], 0];
  const tip: Vec = [CAP.hypo[1], 0];
  const palps = [1, -1].map((s) =>
    capsule(
      [CAP.palp[0], s * CAP.palpAt],
      [CAP.palp[1], s * (CAP.palpAt + 0.006)],
      CAP.palpHalf * 0.8,
      CAP.palpHalf,
    ),
  );
  const chelicerae = [1, -1].map((s) =>
    capsule([CAP.hypo[0], s * 0.01], [0.71, s * 0.008], 0.009, 0.007),
  );
  const base = capsule(
    [CAP.base[0], 0],
    [CAP.base[1], 0],
    CAP.baseHalf,
    CAP.baseHalf * 0.8,
  );
  const skin = skinOf(c, b.engorge);
  const els: Element[] = [
    ...part("legs", [hard(legs, c.legs)]),
    ...part("hypostome", [
      soft([hypostomeLoop(root, tip, CAP.hypoHalf)], c.mouthparts),
      strokes(
        barbs(root, tip, CAP.hypoHalf, 6),
        lighter(c.mouthparts, 0.25),
        0.006,
      ),
    ]),
    ...part("chelicerae", [soft(chelicerae, lighter(c.mouthparts, 0.12))]),
    ...part("palps", [hard(palps, c.mouthparts)]),
    ...part("capitulum", [hard([base], c.mouthparts)]),
    ...part("body", [
      soft([body.loop], skin),
      strokes(skinLines(body, g), darker(skin, 0.13), 0.008, {
        opacity: g > 0.02 ? 0.6 * (1 - 0.5 * g) : 1,
      }),
    ]),
    ...part("scutum", [hard([scutumLoop()], c.scutum)]),
    ...part("hallersOrgan", [dots([[haller[0], haller[1], 0.017]], c.hallers)]),
  ];
  return {
    els,
    pts: [...body.loop, ...legs.flat(), ...palps.flat(), ...base, tip],
    anchors: {
      body: [(body.back + SCUTUM_FROM) / 2, 0],
      back: [body.back + 0.04, 0],
      scutum: [0.26, 0.12],
      capitulum: [(CAP.base[0] + CAP.base[1]) / 2, 0.06],
      mouthparts: [(CAP.hypo[0] + CAP.hypo[1]) / 2, 0],
      hypostome: [CAP.hypo[1] - 0.03, 0],
      palps: [0.7, CAP.palpAt + 0.02],
      chelicerae: [0.66, 0.01],
      legs: tips[1]!,
      leg1: tips[0]!,
      hallersOrgan: haller,
    },
  };
}

// ----- From the side ---------------------------------------------------------------

interface Profile {
  readonly loop: Vec[];
  readonly top: (x: number) => number;
  readonly belly: (x: number) => number;
  readonly back: number;
}

/** Its body from the side, its belly `lift` over the ground. */
function bodySide(b: TickBuild, lift: number): Profile {
  const g = smoothstep(b.engorge);
  const above = bodyAbove(b);
  const back = above.back;
  const long = FRONT - back;
  // Unfed it is flat; full, about as deep as it is wide.
  const deep = (x: number): number =>
    lerp(
      DEPTH *
        libm.pow(libm.sin(Math.PI * lerp(0.04, 0.96, (x - back) / long)), 0.55),
      above.width(x) * 1.25,
      g,
    );
  // An oval: its back domed, its belly a little rounded.
  const top = (x: number): number => lift + deep(x) * 0.7;
  const belly = (x: number): number => lift - deep(x) * 0.3;
  const n = 36;
  const upper: Vec[] = [];
  const lower: Vec[] = [];
  for (let i = 0; i <= n; i++) {
    const x = back + (long * i) / n;
    upper.push([x, top(x)]);
    lower.push([x, belly(x)]);
  }
  return {
    loop: [...upper, ...lower.slice(1, -1).reverse()],
    top,
    belly,
    back,
  };
}

/** The scutum seen from the side: a hard cap over the body's front. */
function scutumSide(prof: Profile): Vec[] {
  const n = 12;
  const outer: Vec[] = [];
  const inner: Vec[] = [];
  for (let i = 0; i <= n; i++) {
    const x = lerp(SCUTUM_FROM, FRONT - 0.005, i / n);
    const y = prof.top(x);
    outer.push([x, y + 0.005]);
    inner.push([x, y - lerp(0.022, 0.03, i / n)]);
  }
  return [...outer, ...inner.reverse()];
}

interface Legs {
  readonly near: Vec[][];
  readonly far: Vec[][];
  readonly tips: Vec[];
  readonly haller: Vec;
}

/**
 * Legs from the side, each from its coxa under the body out and down to
 * its foot, the far ones a little apart. A leg reaches out to the side
 * as much as down, so from the side it rises a little from its coxa and
 * bends down, low beside the body, never over it.
 */
function legsSide(
  hips: readonly Vec[],
  feet: readonly Vec[],
  ups: readonly Vec[],
  apart: number,
): Legs {
  const near: Vec[][] = [];
  const far: Vec[][] = [];
  const tips: Vec[] = [];
  let haller: Vec = [0, 0];
  for (let k = 0; k < 4; k++) {
    const l = LEG_LONG[k]!;
    for (const which of [0, 1]) {
      const hip = plus(hips[k]!, which === 1 ? [0, 0.02] : [0, 0]);
      const foot = plus(
        feet[k]!,
        which === 1 ? [apart * (k < 2 ? 1 : -1), 0.02] : [0, 0],
      );
      const reach = Math.min(1, len(minus(foot, hip)) / l);
      const j = jointsOf(
        hip,
        plus(
          plus(hip, times(minus(foot, hip), 0.3)),
          times(ups[k]!, 2 * RISE * lerp(1, 0.4, reach)),
        ),
        foot,
      );
      (which === 0 ? near : far).push(...legShape(j, which === 0 ? 0.6 : 0.55));
      if (which === 0) {
        tips.push(foot);
        if (k === 0) {
          haller = j[6]!;
        }
      }
    }
  }
  return { near, far, tips, haller };
}

interface Mouth {
  readonly base: Vec[];
  readonly palp: Vec[];
  readonly palpFar: Vec[];
  readonly hypo: Vec[];
  readonly barbs: Vec[][];
  readonly chel: Vec[];
  readonly tip: Vec;
  readonly palpTip: Vec;
}

/** How long the palps are, from the side, from their root on the capitulum's base. */
const PALP = 0.19;

/**
 * The capitulum from the side, from its root on the body's front along
 * `dir`. Feeding, `flat` 1, the palps lie out flat on the skin at the
 * height `skin`, one ahead and one behind, and only the hypostome and
 * chelicerae go in.
 */
function mouthSide(root: Vec, dir: Vec, flat = 0, skin = 0): Mouth {
  const u = times(dir, 1 / len(dir));
  const n: Vec = [-u[1], u[0]];
  const at = (t: number, k: number): Vec =>
    plus(plus(root, times(u, t)), times(n, k));
  const hypoRoot = at(0.05, -0.01);
  const tip = at(0.25, -0.016);
  const palpRoot = at(0.05, 0.016);
  const palpFarRoot = at(0.05, 0.022);
  const onSkin = (way: number, root: Vec): Vec => [
    root[0] + way * PALP * 0.95,
    skin + 0.022,
  ];
  const palpTip: Vec = lerp2(at(0.23, 0.012), onSkin(1, palpRoot), flat);
  const palpFarTip: Vec = lerp2(
    at(0.22, 0.024),
    onSkin(-0.8, palpFarRoot),
    flat,
  );
  return {
    base: capsule(at(-0.03, 0), at(0.06, 0), 0.05, 0.04),
    palp: capsule(palpRoot, palpTip, 0.02, 0.024),
    palpFar: capsule(palpFarRoot, palpFarTip, 0.018, 0.021),
    hypo: hypostomeLoop(hypoRoot, tip, 0.018),
    barbs: barbs(hypoRoot, tip, 0.018, 6).filter((_, i) => i % 2 === 0),
    chel: capsule(at(0.05, 0), at(0.21, -0.008), 0.009, 0.007),
    tip,
    palpTip,
  };
}

/** The parts every side view draws, back to front, with the `under` drawn first. */
function sideParts(
  c: TickColors,
  g: number,
  body: Vec[],
  scutum: Vec[],
  m: Mouth,
  legs: Legs,
  mouthIn: boolean,
): { back: Element[]; front: Element[] } {
  const skin = skinOf(c, g);
  const hypo = part("hypostome", [
    soft([m.hypo], c.mouthparts),
    strokes(m.barbs, lighter(c.mouthparts, 0.25), 0.006),
  ]);
  const chel = part("chelicerae", [
    soft([m.chel], lighter(c.mouthparts, 0.12)),
  ]);
  return {
    back: [
      ...part("legsFar", [hard(legs.far, darker(c.legs, 0.08))]),
      ...part("palpsFar", [soft([m.palpFar], darker(c.mouthparts, 0.08))]),
      ...(mouthIn ? [...hypo, ...chel] : []),
    ],
    front: [
      ...part("body", [soft([body], skin)]),
      ...part("scutum", [hard([scutum], c.scutum)]),
      ...(mouthIn ? [] : [...hypo, ...chel]),
      ...part("capitulum", [hard([m.base], c.mouthparts)]),
      ...part("palps", [hard([m.palp], c.mouthparts)]),
      ...part("legs", [hard(legs.near, c.legs)]),
      ...part("hallersOrgan", [
        dots([[legs.haller[0], legs.haller[1], 0.016]], c.hallers),
      ]),
    ],
  };
}

/** Every point of the mouthparts and legs drawn from the side, for the room they take. */
const mouthPts = (m: Mouth, legs: Legs): Vec[] => [
  ...m.base,
  ...m.palp,
  ...m.palpFar,
  ...m.hypo,
  ...m.chel,
  ...legs.near.flat(),
  ...legs.far.flat(),
];

/** A blade of grass along a line from `foot` to `tip`, bowed a little. */
function bladeOf(foot: Vec, tip: Vec): Vec[] {
  const d = minus(tip, foot);
  const n: Vec = times([-d[1], d[0]], 1 / len(d));
  const line = Array.from({ length: 11 }, (_, i): Vec => {
    const t = i / 10;
    return plus(plus(foot, times(d, t)), times(n, 0.12 * t * (1 - t)));
  });
  const w = (t: number): number => lerp(0.05, 0.006, libm.pow(t, 1.4));
  const left = line.map((p, i) => plus(p, times(n, w(i / 10))));
  const right = line.map((p, i) => minus(p, times(n, w(i / 10))));
  return [...left, ...right.reverse()];
}

function drawSide(b: TickBuild): Drawing {
  const c = b.colors;
  const g = smoothstep(b.engorge);
  const quest = b.mood === "questing";
  // Full, it is too heavy to hold up: its belly comes down to the ground.
  const low = Math.min(...bodySide(b, 0).loop.map((p) => p[1]));
  const lift = lerp(BELLY, 0.02, g) - low;
  const prof = bodySide(b, lift);
  // Questing, it stands head up on a blade, holding on behind.
  const turn = quest ? 58 * DEG : 0;
  const centre: Vec = [0, lift];
  const place = (p: Vec): Vec => plus(centre, rot(minus(p, centre), turn));
  const up = rot([0, 1], turn);

  const hips: Vec[] = COXAE.map((x) => place([x, prof.belly(x) + 0.012]));
  const ground = lift - 0.11;
  const feet: Vec[] = quest
    ? [
        place([FRONT + 0.5, lift + 0.32]),
        place([0.62, lift - 0.3]),
        place([-0.12, ground]),
        place([-0.4, ground]),
      ]
    : [
        [COXAE[0] + 0.3, 0],
        [COXAE[1] + 0.12, 0],
        [COXAE[2] - 0.12, 0],
        [COXAE[3] - 0.3, 0],
      ];
  const legs = legsSide(hips, feet, [up, up, up, up], 0.06);
  const frontY = lerp(prof.top(FRONT - 0.01), prof.belly(FRONT - 0.01), 0.55);
  const root = place([FRONT - 0.02, frontY]);
  const m = mouthSide(root, rot([1, -0.18], turn));
  const blade = quest
    ? bladeOf(place([-0.75, ground - 0.05]), place([0.12, ground - 0.05]))
    : [];
  const body = prof.loop.map(place);
  const { back, front } = sideParts(
    c,
    g,
    body,
    scutumSide(prof).map(place),
    m,
    legs,
    false,
  );
  const at = (x: number, down = 0): Vec => place([x, prof.top(x) - down]);
  return {
    els: [
      ...(quest ? part("blade", [soft([blade], c.blade)]) : []),
      ...back,
      ...front,
    ],
    pts: [...body, ...mouthPts(m, legs), ...blade],
    anchors: {
      body: at(lerp(prof.back, FRONT, 0.35), 0.04),
      back: at(prof.back + 0.05),
      scutum: at(0.3),
      capitulum: half(m.base[0]!, m.base[7]!),
      mouthparts: half(root, m.tip),
      hypostome: m.tip,
      palps: m.palpTip,
      chelicerae: half(m.chel[0]!, m.chel[7]!),
      legs: legs.tips[1]!,
      leg1: legs.tips[0]!,
      hallersOrgan: legs.haller,
      ...(quest ? { blade: blade[3]! } : {}),
    },
  };
}

// ----- In the skin -----------------------------------------------------------------

/** Two prongs of fine tweezers held up and ahead, their tips either side of `at`. */
function tweezersOf(at: Vec, shut: number): Vec[][] {
  const axis = rot([1, 0], 68 * DEG);
  const n: Vec = [-axis[1], axis[0]];
  const open = lerp(0.09, 0.03, shut);
  return [-1, 1].map((s) => {
    const tip = plus(at, times(n, s * open));
    const heel = plus(
      plus(at, times(axis, 1.1)),
      times(n, s * lerp(0.17, 0.13, shut)),
    );
    return [
      plus(tip, times(n, -s * 0.004)),
      plus(heel, times(n, -s * 0.02)),
      plus(heel, times(n, s * 0.02)),
      plus(tip, times(n, s * 0.014)),
    ];
  });
}

function drawBite(b: TickBuild): Drawing {
  const c = b.colors;
  const g = smoothstep(b.engorge);
  const r = b.remove;
  // Taken off: the tweezers come in, close at the skin and pull it
  // straight away, steadily, and the hypostome slides out.
  const come = r === undefined ? 0 : smoothstep(ramp(r, 0, 0.2));
  const shut = r === undefined ? 0 : smoothstep(ramp(r, 0.2, 0.35));
  const pull = r === undefined ? 0 : smoothstep(ramp(r, 0.4, 1));
  const lifted = LIFT * pull;
  // The skin tents a little under the pull while the barbs still hold.
  const tent = 0.05 * ramp(pull, 0, 0.45) * (1 - ramp(pull, 0.45, 0.55));
  const prof = bodySide(b, 0);
  const tilt = TILT * DEG * (1 - 0.6 * pull);
  // Its mouthparts below its front, the body tilted up behind them and
  // the capitulum's base resting on the skin, so only the hypostome and
  // chelicerae are in it.
  const anchor: Vec = [FRONT - 0.02, prof.belly(FRONT - 0.02) + 0.02];
  const dir = rot([1, 0], -tilt - 58 * DEG * (1 - pull));
  const sits = -Math.min(...mouthSide([0, 0], dir).base.map((p) => p[1]));
  const place = (p: Vec): Vec =>
    plus([0, sits + 0.004 + lifted], rot(minus(p, anchor), -tilt));
  const root = place(anchor);
  const m = mouthSide(root, dir, 1 - pull, lifted);
  // Its legs reach down to the skin until it is pulled away.
  const hips: Vec[] = COXAE.map((x) => place([x, prof.belly(x) + 0.03]));
  const feet: Vec[] = [0.42, 0.18, -0.12, -0.42].map((dx, k) => {
    const h = hips[k]!;
    const reach = LEG_LONG[k]! * 0.7;
    const down = Math.sqrt(Math.max(0, reach * reach - dx * dx));
    return [h[0] + dx, Math.max(lerp(0, h[1] - 0.25, pull), h[1] - down)];
  });
  const legs = legsSide(
    hips,
    feet,
    [0, 1, 2, 3].map(() => [0, 1]),
    0.05,
  );

  const W = SKIN.wide;
  const surface = (x: number): number => tent * libm.exp(-(x * x) / 0.02);
  const top: Vec[] = Array.from({ length: 41 }, (_, i): Vec => {
    const x = -W + (2 * W * i) / 40;
    return [x, surface(x)];
  });
  const epidermis: Vec[] = [
    ...top,
    ...top
      .slice()
      .reverse()
      .map(([x, y]): Vec => [x, y - SKIN.epidermis]),
  ];
  const dermis: Vec[] = [
    ...top.map(([x, y]): Vec => [x, y - SKIN.epidermis]),
    [W, -SKIN.dermis],
    [-W, -SKIN.dermis],
  ];
  const vessel: Vec[] = Array.from({ length: 9 }, (_, i): Vec => [
    -W + 0.15 + ((2 * W - 0.3) * i) / 8,
    -0.32 + 0.03 * libm.sin(i * 1.3),
  ]);
  const out = pull > 0.55;
  const tweezed = r !== undefined && come > 0.01;
  const grip = half(root, m.palpTip);
  // As close to the skin as they can grip it (CDC).
  const prongs = tweezersOf(
    plus(root, [0.03, 0.035 - sits + 0.7 * (1 - come)]),
    shut,
  );
  const body = prof.loop.map(place);
  const { back, front } = sideParts(
    c,
    g,
    body,
    scutumSide(prof).map(place),
    m,
    legs,
    true,
  );
  // Where the hypostome went in.
  const mark: Vec = [0.06, -0.012];
  const at = (x: number, down = 0): Vec => place([x, prof.top(x) - down]);
  return {
    els: [
      ...part("dermis", [
        facets([dermis], c.dermis),
        strokes([vessel], c.blood, 0.035, { opacity: 0.7 }),
      ]),
      ...part("epidermis", [facets([epidermis], c.epidermis)]),
      ...back,
      ...front,
      ...(out
        ? part("biteMark", [dots([[mark[0], mark[1], 0.016]], c.blood)])
        : []),
      ...(tweezed ? part("tweezers", [soft(prongs, c.tweezers)], come) : []),
    ],
    pts: [
      [-W, -SKIN.dermis],
      [W, 0.2],
      ...body,
      ...mouthPts(m, legs),
      ...(r === undefined ? [] : prongs.flat()),
    ],
    anchors: {
      body: at(lerp(prof.back, FRONT, 0.35), 0.05),
      back: at(prof.back + 0.05),
      scutum: at(0.3),
      capitulum: root,
      mouthparts: grip,
      hypostome: half(m.tip, root),
      palps: m.palpTip,
      chelicerae: half(m.chel[0]!, m.chel[7]!),
      legs: legs.tips[1]!,
      leg1: legs.tips[0]!,
      hallersOrgan: legs.haller,
      skin: [-1.2, surface(-1.2)],
      epidermis: [1.2, -SKIN.epidermis / 2],
      dermis: [1.2, -0.42],
      ...(tweezed && come > 0.5 ? { tweezers: prongs[1]![3]! } : {}),
      ...(out ? { biteMark: mark } : {}),
    },
  };
}

// ----- The whole --------------------------------------------------------------------

export function drawTick(b: TickBuild): Drawing {
  return b.view === "bite"
    ? drawBite(b)
    : b.view === "side"
      ? drawSide(b)
      : drawAbove(b);
}

const BOUNDS = new Map<string, [number, number, number, number]>();

/** Its room: the same through every state its props can animate. */
function boundsRight(b: TickBuild): [number, number, number, number] {
  const key = JSON.stringify([
    b.view,
    b.mood,
    b.engorged,
    b.remove !== undefined,
  ]);
  let box = BOUNDS.get(key);
  if (box === undefined) {
    const pts: Vec[] = [];
    const base: TickBuild = { ...b, facing: "right", squash: 1 };
    for (const engorge of b.mood === "questing"
      ? [0]
      : [0, 0.25, 0.5, 0.75, 1]) {
      for (const remove of b.remove === undefined
        ? [undefined]
        : [0, 0.2, 0.4, 0.6, 0.8, 1]) {
        pts.push(
          ...drawTick({
            ...base,
            engorge,
            ...(remove === undefined ? {} : { remove }),
          }).pts,
        );
      }
    }
    const pad = 0.06;
    box = [
      Math.min(...pts.map((p) => p[0])) - pad,
      Math.min(...pts.map((p) => p[1])) - pad,
      Math.max(...pts.map((p) => p[0])) + pad,
      Math.max(...pts.map((p) => p[1])) + pad,
    ];
    if (BOUNDS.size > 64) {
      BOUNDS.clear();
    }
    BOUNDS.set(key, box);
  }
  return box;
}

export function tickBounds(
  b: TickBuild,
): readonly [number, number, number, number] {
  const box = boundsRight(b);
  return b.facing === "left" ? mirrored(box) : box;
}

const middleOf = (b: TickBuild): number => {
  const [x0, , x1] = tickBounds(b);
  return (x0 + x1) / 2;
};

/** A place in the drawing facing right, where it is as it faces or turns. */
function turned(b: TickBuild, [x, y]: Vec): Vec {
  const way = b.facing === "left" ? -1 : 1;
  const about = middleOf({ ...b, facing: "right" });
  return [middleOf(b) + way * b.squash * (x - about), y];
}

function figure(b: TickBuild): Element[] {
  const { els } = drawTick(b);
  const way = b.facing === "left" ? -1 : 1;
  return [
    group(
      {
        key: "scene",
        trueColor: true,
        scaleWidth: true,
        ...(way * b.squash === 1
          ? {}
          : {
              at: [turned(b, [0, 0])[0], 0] as Vec,
              scale: [way * b.squash, 1] as Vec,
            }),
      },
      lined(els, b.outline, ["body", "scutum", "legs"], ["plate"]),
    ),
  ];
}

// ----- Props -------------------------------------------------------------------------

const props = z.object({
  /** A species by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** How many times longer a full female's body is than an unfed one's. */
  engorged: z.number().min(1).max(6).optional(),
  engorge: z.number().default(0),
  mood: z.enum(TICK_MOODS).default("calm"),
  /** From above, unless it quests, which is drawn from the side. */
  view: z.enum(TICK_VIEWS).optional(),
  remove: z.number().optional(),
  facing: z.enum(["right", "left"]).default("right"),
  colors: z
    .strictObject(
      Object.fromEntries(
        Object.keys(PALETTE).map((k) => [k, z.string().optional()]),
      ) as Record<keyof typeof PALETTE, z.ZodOptional<z.ZodString>>,
    )
    .prefault({}),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

const viewOf = (p: Props): TickView =>
  p.view ?? (p.mood === "questing" ? "side" : "above");

function refuse(p: Props): void {
  if (p.engorge < 0 || p.engorge > 1) {
    throw new RenderError(
      `"engorge" goes from an unfed tick, 0, to one full of blood, 1, not ${p.engorge}`,
      "engorge",
    );
  }
  if (p.remove !== undefined) {
    if (viewOf(p) !== "bite") {
      throw new RenderError(
        `"remove" takes a feeding tick off the skin with tweezers, and the skin is drawn only in "view": "bite": give it`,
        "remove",
      );
    }
    if (p.remove < 0 || p.remove > 1) {
      throw new RenderError(
        `"remove" goes from the tick feeding, 0, through the tweezers closing at the skin and pulling it straight away, to its being off, 1, not ${p.remove}`,
        "remove",
      );
    }
  }
  if (p.mood === "questing") {
    if (viewOf(p) !== "side") {
      throw new RenderError(
        `"mood": "questing" puts it on a blade of grass, waiting for a host, drawn from the side: give "view": "side", or leave "view" out`,
        "mood",
      );
    }
    if (p.engorge > 0) {
      throw new RenderError(
        `a tick quests for a host before it feeds, and drops off once it is full: leave "engorge" out, or the mood`,
        "engorge",
      );
    }
  }
}

function buildOf(p: Props): TickBuild {
  refuse(p);
  return {
    engorged: p.engorged ?? 3,
    engorge: p.engorge,
    mood: p.mood,
    view: viewOf(p),
    ...(p.remove === undefined ? {} : { remove: p.remove }),
    facing: p.facing,
    colors: {
      ...PALETTE,
      ...Object.fromEntries(
        Object.entries(p.colors).flatMap(([k, v]) =>
          v === undefined ? [] : [[k, named(v, {})]],
        ),
      ),
    },
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    squash: 1,
  };
}

/** The build a tick's props make, for its tests. */
export const tickBuild = (given: Record<string, unknown>): TickBuild =>
  buildOf(props.parse(given));

function buildIn(p: Props, ctx: RenderContext | undefined): TickBuild {
  const was = ctx?.between;
  if (was === undefined) {
    return buildOf(p);
  }
  const { facing, squash } = turning(
    (was.from as Props).facing,
    p.facing,
    was.t,
  );
  return { ...buildOf({ ...p, facing }), squash };
}

/** What isn't drawn now, and the moment that draws it. */
function absentOf(b: TickBuild): Record<string, string> {
  const here = drawnKeys(drawTick(b).els);
  const out: Record<string, string> = {};
  for (const k of ["epidermis", "dermis"]) {
    if (!here.has(k)) {
      out[k] = `the skin it feeds in is drawn cut through: give "view": "bite"`;
    }
  }
  if (!here.has("tweezers")) {
    out["tweezers"] =
      b.view === "bite"
        ? `the tweezers come in to take it off: give "remove" from 0`
        : `the tweezers take it off the skin: give "view": "bite" and "remove" from 0`;
  }
  if (!here.has("biteMark")) {
    out["biteMark"] =
      `the mark is left once the hypostome is out of the skin: give "view": "bite" and "remove" above 0.7`;
  }
  if (!here.has("blade")) {
    out["blade"] =
      `it waits on a blade of grass, questing: give "mood": "questing"`;
  }
  for (const k of ["legsFar", "palpsFar"]) {
    if (!here.has(k)) {
      out[k] =
        `from above the far side's are the other side's: give "view": "side" or "bite"`;
    }
  }
  return out;
}

export const Tick = component({
  describe:
    "A hard tick from above or the side, questing on a blade of grass, swelling as it feeds, or in the skin cut through and taken off with tweezers.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["facing"],
  render: (p: Props, ctx): Element[] => figure(buildIn(p, ctx)),
  anchors: (p: Props, ctx) => {
    const b = buildIn(p, ctx);
    return Object.fromEntries(
      Object.entries(drawTick(b).anchors).map(([k, v]) => [k, turned(b, v)]),
    );
  },
  absent: (p: Props, ctx) => absentOf(buildIn(p, ctx)),
  bounds: (p: Props) => tickBounds(buildOf(p)),
});
