/**
 * How heartworm infects a dog: the worm Dirofilaria immitis goes from a
 * dog that has it to a mosquito and from the mosquito to another dog,
 * and grows up in that dog's lungs' arteries and heart.
 *
 * Adult females in an infected dog release microfilariae into its blood
 * (FDA); a mosquito biting it takes them up, and in it they grow into
 * infective larvae over 10 to 14 days (American Heartworm Society; FDA),
 * that long when it is warmer than 27 °C, and up to four weeks when it
 * is cooler (Merck Veterinary Manual), first in its Malpighian tubules
 * and then in its head and mouthparts (Serrão and others, 2001; CDC).
 * Biting another dog, it leaves them on the skin and they go in by the
 * wound (AHS). In the dog they molt in 3 to 12 days, molt again into
 * young adults at 50 to 70 days, and reach the arteries of the lungs at
 * 70 to 120 days (Merck), and are adults about six months after the bite
 * (AHS; six to seven, FDA). Adults live in the lungs' arteries, and in
 * the right ventricle when there are many (Merck; CDC); the females are
 * 10 to 12 inches long, and the males 4 to 6 (FDA), and they live 5 to 7
 * years in a dog (AHS).
 *
 * A preventive kills the larvae, the infective ones the mosquito leaves
 * and the next stage in the dog; in as little as 51 days they can molt
 * into a young adult it can't reliably kill (AHS). Given each month, it
 * kills what came in since the last. It is no treatment for adults:
 * given on and on, it kills them slowly and unpredictably, over a year
 * or more, while they harm the lungs' arteries, and the American
 * Heartworm Society calls that a salvage procedure, not a treatment; a dog with
 * adults needs a veterinarian's treatment, which kills them with
 * melarsomine (AHS, "The AHS protocol vs. slow kill"; Merck).
 *
 * The dog and the mosquito are the library's (rigs/specs/dog.json,
 * rigs/specs/yellow_fever_mosquito.json): the yellow fever mosquito is
 * one of the mosquitoes heartworm develops in, a weak carrier (Serrão and
 * others, 2001). The heart is a sketch of one, not drawn from a dog's
 * anatomy: rounded and conical, tilted to its tip, the right ventricle in
 * front, and the trunk of the lungs' artery leaving it and splitting to
 * the two lungs. The worms in the lenses are drawn far larger than they
 * are, and how many is judged.
 */

import { silhouetteOf } from "./anatomy.ts";
import { lined } from "./cell-draw.ts";
import { BACKGROUND } from "./color.ts";
import { component, z } from "./component.ts";
import { borrowed } from "./cycle-place.ts";
import type { Element } from "./draw.ts";
import { circle, group, line, named, path, text } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { Insect } from "./insect.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { Quadruped } from "./quadruped.ts";
import { drawnKeys } from "./unseen.ts";

const clamp = (v: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (t: number): number => {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
};

/** The last step of "course". */
const LAST = 6;

// ----- The times --------------------------------------------------------------------------------------------

/** Days in the mosquito for microfilariae to grow into infective larvae (AHS; FDA). */
export const IN_MOSQUITO = [10, 14] as const;
/**
 * Each stage in the dog, days after the bite: from when to when it
 * begins, as each source gives it.
 */
export const IN_DOG = {
  // The infective larva the mosquito leaves, from the bite (AHS).
  infective: [0, 0],
  // The next larva, after its molt at 3 to 12 days (Merck).
  larva: [3, 12],
  // The young adult, the last molt, at 50 to 70 days (Merck).
  young: [50, 70],
  // In the lungs' arteries, at 70 to 120 days (Merck).
  arteries: [70, 120],
  // Adults, about six months after the bite (AHS), six to seven (FDA).
  adult: [183, 213],
} as const;
/** The day after which larvae can be out of a preventive's reach (AHS). */
export const OUT_OF_REACH = 51;
/** How long adults live in a dog, years (AHS). */
export const ADULT_YEARS = [5, 7] as const;
/** Days the timeline runs: seven months. */
const SPAN = 213;

// ----- Colors -----------------------------------------------------------------------------------------------

const INK = "#c9d1da";
const EDGE = "#5d6976";
const WORM = "#eee6d2";
const BLOOD = "#7a2630";
const CELL = "#b8424f";
/** A lens's glass is the ground, so what it shows lies on nothing. */
const LENS = BACKGROUND;
const ARROW = "#c2622d";
const GUARD = "#5fae8a";
const HEART = "#97343f";
/** The right ventricle, in front, told apart from the rest of the heart. */
const VENTRICLE = "#c4525d";
const ATRIUM = "#7f2b35";
const AORTA = "#b8424f";
const LUNG = "#c98f93";
/** The lungs' artery carries blood low in oxygen, drawn blue-violet as the library's anatomy draws it. */
const ARTERY = "#7a5a93";
const MOSQUITO_BODY = "#6b5a4b";
const MOSQUITO_MOUTH = "#8f8579";

// ----- Layout -----------------------------------------------------------------------------------------------

const SICK_AT: Vec = [-6.1, 1.55];
const SICK_SIZE = 0.6;
const YOURS_AT: Vec = [5.55, 1.55];
const YOURS_SIZE = 0.75;
const MOSQUITO_AT: Vec = [-1.2, 3.24];
const MOSQUITO_SIZE = 0.75;
/** A lens: where it is and how big. */
interface Lens {
  readonly at: Vec;
  readonly r: number;
}
/** The lenses: the infected dog's blood, inside the mosquito, your dog's heart, the subject, largest. */
const BLOOD_LENS: Lens = { at: [-3.75, 1.4], r: 0.95 };
const INSIDE_LENS: Lens = { at: [-1.2, 1.4], r: 0.95 };
const HEART_LENS: Lens = { at: [1.95, 1.6], r: 1.3 };
/** The timeline's rows and axis. */
const ROW0 = -0.95;
const ROW = 0.36;
const AXIS_Y = -2.8;
const T0 = -6.4;
const T1 = 4.4;
const dayX = (d: number): number => T0 + (d / SPAN) * (T1 - T0);
/** Where the library's dog and mosquito stand, under their middle, at a size of 1. */
const DOG_FEET = -0.95;

// ----- The library's animals --------------------------------------------------------------------------------

/** The library's dog (rigs/specs/dog.json). */
export const DOG = {
  legs: "long",
  head: "round",
  ears: "floppy",
  tail: "brush",
  feet: "paws",
  modeled: true,
  muzzleEnd: "pad",
  gape: 30,
  proportions: {
    height: 1.0,
    length: 0.95,
    girth: 0.9,
    neck: 0.95,
    neckWidth: 0.85,
    head: 1.0,
    snout: 0.7,
    jaw: 1.15,
    muzzle: 1.2,
    tail: 0.95,
    tailWidth: 0.8,
    limbs: 0.85,
    taper: 0.6,
    belly: -0.16,
    sway: 0.04,
    arch: 0.15,
    profile: -0.5,
    ears: 1.05,
    rise: 58,
    tilt: 6,
    carriage: 78,
    flex: 0.85,
  },
  color: "tan",
  accent: "tan",
  muzzleColor: "#f0dcc0",
  belly: "#eed3ae",
  walks: { lag: 0.16, down: 0.58 },
  runs: "rotary",
  underside: "tapered",
} as const;

/** The library's yellow fever mosquito (rigs/specs/yellow_fever_mosquito.json). */
export const MOSQUITO = {
  antennae: "thread",
  mouth: "piercing",
  wings: "halteres",
  abdomen: "long",
  markings: "bands",
  proportions: { legs: 1.8, girth: 0.6, wings: 0.9 },
  color: "#2a2826",
  accent: "#e8e6e0",
  rings: "#ecebe6",
} as const;

/**
 * The library's animals, drawn once as the module loads: their
 * components keep their parts by the node being drawn, and these are
 * drawn inside another's.
 */
const DRAWN_DOG = {
  right: borrowed("heartworm-dog-right", Quadruped, {
    ...DOG,
    facing: "right",
  }),
  left: borrowed("heartworm-dog-left", Quadruped, { ...DOG, facing: "left" }),
};
const DRAWN_MOSQUITO = borrowed("heartworm-mosquito", Insect, MOSQUITO);
/** The mosquito's thorax, where its name points. */
const THORAX = Insect.anchors!(
  Insect.props.parse(MOSQUITO),
  undefined as never,
).thorax!;

function dog(
  key: string,
  at: Vec,
  size: number,
  facing: "right" | "left",
  opacity = 1,
): Element {
  return group({ key, opacity }, [
    group({ key: "body", at, scale: size }, [...DRAWN_DOG[facing]]),
    line(
      [at[0] - 1.7 * size, at[1] + DOG_FEET * size],
      [at[0] + 1.7 * size, at[1] + DOG_FEET * size],
      { key: "ground", color: EDGE, width: 0.03, cap: "round" },
    ),
  ]);
}

function mosquito(opacity: number): Element {
  return group(
    { key: "mosquito", at: MOSQUITO_AT, scale: MOSQUITO_SIZE, opacity },
    [...DRAWN_MOSQUITO],
  );
}

// ----- Worms ------------------------------------------------------------------------------------------------

/** Where a worm's line crosses its middle: on it, for a label. */
function wormMiddle(at: Vec, len: number, turn: number, waves: number): Vec {
  const a = (turn * Math.PI) / 180;
  const w = 0.08 * len * libm.sin(Math.PI * waves);
  return [at[0] - libm.sin(a) * w, at[1] + libm.cos(a) * w];
}

/** A worm as a wavy line from its middle, `len` long, turned by degrees, waving `waves` times. */
function worm(
  key: string,
  at: Vec,
  len: number,
  turn: number,
  waves: number,
  width: number,
  opacity = 1,
): Element {
  const a = (turn * Math.PI) / 180;
  const u: Vec = [libm.cos(a), libm.sin(a)];
  const n: Vec = [-u[1], u[0]];
  const pts = Array.from({ length: 25 }, (_, i): Vec => {
    const s = i / 24 - 0.5;
    const w = 0.08 * len * libm.sin(2 * Math.PI * waves * (s + 0.5));
    return [
      at[0] + u[0] * s * len + n[0] * w,
      at[1] + u[1] * s * len + n[1] * w,
    ];
  });
  // Heartworms are white in either theme, as they are in a dog.
  return group({ key, trueColor: true }, [
    path(P.smooth(pts), {
      key: "body",
      color: WORM,
      width,
      fill: null,
      cap: "round",
      opacity,
    }),
  ]);
}

/** A stable number in [0, 1). */
function hashed(i: number, j: number): number {
  const s = libm.sin(i * 12.9898 + j * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/** A lens: a ring round a close view, clipped to it, and its words under it. */
function lensEl(
  key: string,
  { at, r }: Lens,
  inside: readonly Element[],
  words: readonly string[],
  opacity: number,
): Element {
  return group({ key, opacity }, [
    circle(r, { key: "glass", at, fill: LENS, stroke: null }),
    group({ key: "view", clip: P.circle(at[0], at[1], r - 0.02) }, [
      group({ at }, inside),
    ]),
    circle(r, { key: "rim", at, fill: null, stroke: EDGE, width: 0.03 }),
    ...words.map((w, i) =>
      text(w, {
        key: `words${i}`,
        at: [at[0], at[1] - r - 0.2 - i * 0.27],
        size: 0.22,
        fill: INK,
        align: "center",
        valign: "middle",
      }),
    ),
  ]);
}

/** A point in a lens, from its middle. */
const inLens = ({ at }: Lens, [x, y]: Vec): Vec => [at[0] + x, at[1] + y];

/** Where a microfilaria lies in the lens of blood, from its middle, and its turn. */
const microfilariaAt = (i: number): Vec => [
  (hashed(i, 5) - 0.5) * 1.15,
  (hashed(i, 6) - 0.5) * 1.15,
];
const microfilariaTurn = (i: number): number => hashed(i, 7) * 180;
const MICROFILARIA_LONG = 0.5;

/** Blood in a lens: red cells and, among them, microfilariae. */
function bloodView(worms: number): Element[] {
  const cells: Element[] = [];
  for (let i = 0; i < 10; i++) {
    cells.push(
      path(
        P.ellipse(
          (hashed(i, 1) - 0.5) * 1.5,
          (hashed(i, 2) - 0.5) * 1.5,
          0.16,
          0.11,
        ),
        { key: `cell${i}`, fill: CELL, stroke: null, opacity: 0.8 },
      ),
    );
  }
  const ws: Element[] = [];
  for (let i = 0; i < worms; i++) {
    ws.push(
      worm(
        `microfilaria${i}`,
        microfilariaAt(i),
        MICROFILARIA_LONG,
        microfilariaTurn(i),
        2,
        0.035,
      ),
    );
  }
  return [
    circle(BLOOD_LENS.r, { key: "plasma", fill: BLOOD, stroke: null }),
    group({ key: "cells" }, cells),
    group({ key: "microfilariae" }, ws),
  ];
}

/**
 * The larvae in the mosquito, as they have grown, `grown` 0 to 1: from
 * its abdomen's tubules, small, to its head and mouthparts, infective,
 * each on its own way so each is seen. Their middles, lengths, turns and
 * widths, from the lens's middle.
 */
const LARVAE: readonly (readonly [Vec, Vec, number, number])[] = [
  // From the tubules, to the thorax.
  [[-0.62, -0.02], [0.05, 0.11], 0, 8],
  // To the head.
  [[-0.4, -0.16], [0.4, -0.03], -8, -12],
  // To the proboscis's base.
  [[-0.2, 0.06], [0.8, -0.2], 8, -25],
];
function larvaAt(grown: number, i: number): [Vec, number, number, number] {
  const [from, to, t0, t1] = LARVAE[i]!;
  const g = smooth((grown - i * 0.08) / 0.8);
  return [
    [lerp(from[0], to[0], g), lerp(from[1], to[1], g)],
    lerp(0.2, 0.3, g),
    lerp(t0, t1, g),
    lerp(0.025, 0.035, g),
  ];
}

/**
 * Inside the mosquito, seen from the side: its abdomen with its
 * Malpighian tubules, its thorax, its head and proboscis, and the larvae
 * growing in it over its 10 to 14 days.
 */
function insideView(grown: number): Element[] {
  const ws: Element[] = LARVAE.map((_, i) => {
    const [middle, len, turn, width] = larvaAt(grown, i);
    return worm(`larva${i}`, middle, len, turn, 1.5, width);
  });
  const tubules: Element[] = [0, 1, 2].map((i) =>
    path(
      P.smooth([
        [-0.25, -0.05 + i * 0.05],
        [-0.5, 0.06 - i * 0.08],
        [-0.75, -0.02 + i * 0.03],
      ]),
      {
        key: `tubule${i}`,
        color: "#8a7663",
        width: 0.025,
        fill: null,
        cap: "round",
      },
    ),
  );
  return [
    path(P.ellipse(-0.5, -0.02, 0.48, 0.27), {
      key: "abdomen",
      fill: MOSQUITO_BODY,
      stroke: null,
    }),
    path(P.ellipse(0.1, 0.05, 0.25, 0.24), {
      key: "thorax",
      fill: MOSQUITO_BODY,
      stroke: null,
    }),
    path(P.ellipse(0.43, -0.02, 0.15, 0.15), {
      key: "head",
      fill: MOSQUITO_BODY,
      stroke: null,
    }),
    line([0.56, -0.08], [0.94, -0.27], {
      key: "proboscis",
      color: MOSQUITO_MOUTH,
      width: 0.06,
      cap: "round",
    }),
    group({ key: "tubules" }, tubules),
    group({ key: "larvae" }, ws),
  ];
}

/**
 * Where each adult worm lies in the heart's lens, from its middle, and
 * its turn: one in each branch of the lungs' artery, one in its trunk,
 * and two in the right ventricle, where they go when there are many.
 */
const ADULTS: readonly (readonly [Vec, number])[] = [
  [[0.47, 0.69], -14],
  [[-0.5, 0.69], 194],
  [[-0.08, 0.5], 86],
  [[-0.3, -0.22], 72],
  [[-0.12, -0.56], 58],
];
/** An adult's length in the lens, as it has grown. */
const adultLong = (grown: number): number => lerp(0.2, 0.46, grown);

/** The heart: rounded and conical, its tip down and to one side. */
const HEART_OUTLINE: readonly Vec[] = [
  [-0.42, 0.28],
  [-0.62, 0.0],
  [-0.6, -0.35],
  [-0.38, -0.7],
  [0.0, -0.98],
  [0.22, -1.05],
  [0.42, -0.85],
  [0.58, -0.45],
  [0.6, -0.05],
  [0.45, 0.25],
  [0.0, 0.36],
];
/** The right ventricle, in front: from the base to near the tip, to the groove between the ventricles. */
const RIGHT_VENTRICLE: readonly Vec[] = [
  [-0.3, 0.22],
  [0.08, 0.24],
  [0.2, -0.1],
  [0.2, -0.5],
  [0.12, -0.86],
  [-0.12, -0.84],
  [-0.38, -0.66],
  [-0.56, -0.34],
  [-0.55, -0.04],
  [-0.42, 0.12],
];
/** The trunk of the lungs' artery, from the right ventricle up to where it splits. */
const TRUNK: readonly Vec[] = [
  [-0.08, 0.18],
  [-0.07, 0.42],
  [-0.05, 0.6],
];
const BRANCHES: readonly (readonly Vec[])[] = [
  [
    [-0.05, 0.6],
    [0.35, 0.73],
    [0.88, 0.56],
  ],
  [
    [-0.05, 0.6],
    [-0.42, 0.73],
    [-0.9, 0.56],
  ],
];

/**
 * Your dog's heart, the trunk of the lungs' artery from its right
 * ventricle splitting to the lungs either side, and the aorta behind,
 * with adult worms in the artery and the ventricle; a sketch of a
 * heart, not drawn from a dog's anatomy.
 */
function heartView(grown: number): Element[] {
  const ws: Element[] = ADULTS.map(([at, turn], i) =>
    worm(`adult${i}`, at, adultLong(grown), turn, 2, lerp(0.03, 0.045, grown)),
  );
  return [
    path(P.ellipse(-1.02, 0.0, 0.42, 0.82), {
      key: "lungLeft",
      fill: LUNG,
      stroke: null,
    }),
    path(P.ellipse(1.02, 0.0, 0.42, 0.82), {
      key: "lungRight",
      fill: LUNG,
      stroke: null,
    }),
    path(
      P.smooth([
        [0.18, 0.25],
        [0.24, 0.78],
        [0.02, 1.0],
        [-0.26, 0.94],
        [-0.34, 0.62],
      ]),
      { key: "aorta", color: AORTA, width: 0.2, fill: null, cap: "round" },
    ),
    // The right atrium, behind the ventricle, at the heart's side.
    path(P.ellipse(-0.52, 0.12, 0.2, 0.19), {
      key: "atrium",
      fill: ATRIUM,
      stroke: null,
    }),
    path(P.smooth(HEART_OUTLINE, true), {
      key: "heart",
      fill: HEART,
      stroke: null,
    }),
    path(P.smooth(RIGHT_VENTRICLE, true), {
      key: "rightVentricle",
      fill: VENTRICLE,
      stroke: null,
    }),
    ...BRANCHES.map((pts, i) =>
      path(P.smooth(pts), {
        key: `branch${i}`,
        color: ARTERY,
        width: 0.15,
        fill: null,
        cap: "round",
      }),
    ),
    path(P.smooth(TRUNK), {
      key: "trunk",
      color: ARTERY,
      width: 0.2,
      fill: null,
      cap: "round",
    }),
    group({ key: "adults" }, ws),
  ];
}

// ----- Arrows -----------------------------------------------------------------------------------------------

/** An arrow's head: how long, and how wide either side. */
const HEAD_LONG = 0.2;
const HEAD_HALF = 0.1;

/** A point on a quadratic curve from `from` to `to` bowed up by `bow`. */
function onCurve(from: Vec, to: Vec, bow: number, t: number): Vec {
  const c: Vec = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2 + 2 * bow];
  const a = (1 - t) * (1 - t);
  const b = 2 * t * (1 - t);
  const d = t * t;
  return [
    a * from[0] + b * c[0] + d * to[0],
    a * from[1] + b * c[1] + d * to[1],
  ];
}

/**
 * A curved arrow's shaft and head: the shaft runs from `from` along the
 * curve to the middle of the head's base, and the head's tip is `to`,
 * pointing along the curve's direction there.
 */
export function arrowOf(
  from: Vec,
  to: Vec,
  bow: number,
): { shaft: Vec[]; head: [Vec, Vec, Vec] } {
  const c: Vec = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2 + 2 * bow];
  // The curve's direction at its end.
  const dl = Math.hypot(to[0] - c[0], to[1] - c[1]);
  const u: Vec = [(to[0] - c[0]) / dl, (to[1] - c[1]) / dl];
  const n: Vec = [-u[1], u[0]];
  const base: Vec = [to[0] - u[0] * HEAD_LONG, to[1] - u[1] * HEAD_LONG];
  // Where the curve comes nearest the head's base, by bisection on its distance from the tip.
  let lo = 0;
  let hi = 1;
  for (let k = 0; k < 40; k++) {
    const mid = (lo + hi) / 2;
    const p = onCurve(from, to, bow, mid);
    if (Math.hypot(p[0] - to[0], p[1] - to[1]) > HEAD_LONG) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const shaft = Array.from({ length: 24 }, (_, i) =>
    onCurve(from, to, bow, (lo * i) / 23),
  );
  shaft[shaft.length - 1] = base;
  return {
    shaft,
    head: [
      to,
      [base[0] + n[0] * HEAD_HALF, base[1] + n[1] * HEAD_HALF],
      [base[0] - n[0] * HEAD_HALF, base[1] - n[1] * HEAD_HALF],
    ],
  };
}

/** A curved arrow from one point to another, bowed up by `bow`, and its words at `wordsAt`. */
function arrowEl(
  key: string,
  [from, to, bow, wordsAt]: Arrow,
  words: string,
  opacity: number,
): Element {
  const { shaft, head } = arrowOf(from, to, bow);
  return group({ key, opacity }, [
    path(P.smooth(shaft), {
      key: "shaft",
      color: ARROW,
      width: 0.045,
      fill: null,
      cap: "butt",
    }),
    path(P.polyline(head, true), { key: "point", fill: ARROW, stroke: null }),
    text(words, {
      key: "words",
      at: wordsAt,
      size: 0.22,
      fill: INK,
      align: "center",
      valign: "middle",
    }),
  ]);
}

// ----- The timeline -----------------------------------------------------------------------------------------

/** The stages on the timeline, each a bar over the days it begins in: its row, its words. */
const STAGES: readonly (readonly [keyof typeof IN_DOG, string])[] = [
  ["infective", "infective larvae go in at the bite"],
  ["larva", "they molt, 3 to 12 days in"],
  ["young", "molt again: young adults, 50 to 70 days"],
  ["arteries", "reach the lungs' arteries, 70 to 120 days"],
  ["adult", "adults, 6 to 7 months"],
];

/**
 * Your dog's months, from the bite: each stage's bar, over the days in
 * which it begins, and nothing after, since a stage ends as the next
 * begins; and with `prevent`, 0 to 1, the time a monthly preventive
 * kills them in, behind the rows.
 */
function timeline(prevent: number, shown: number): Element {
  const marks: Element[] = [];
  if (prevent > 0) {
    const x0 = dayX(0) - 0.12;
    const x1 = dayX(OUT_OF_REACH);
    marks.push(
      group({ key: "prevention", opacity: prevent }, [
        path(P.rect(x0, AXIS_Y + 0.06, x1 - x0, ROW0 + 0.26 - AXIS_Y - 0.06), {
          key: "reach",
          fill: GUARD,
          stroke: null,
          opacity: 0.2,
        }),
        text("a monthly preventive", {
          key: "kills",
          at: [x0 + 0.12, ROW0 - 3 * ROW],
          size: 0.22,
          fill: GUARD,
          align: "left",
          valign: "middle",
        }),
        text("kills these", {
          key: "killsThese",
          at: [x0 + 0.12, ROW0 - 4 * ROW],
          size: 0.22,
          fill: GUARD,
          align: "left",
          valign: "middle",
        }),
        text(
          "past 51 days, out of its reach; it is no treatment for adults: a dog with them needs a vet",
          {
            key: "beyond",
            at: [x1 + 0.12, ROW0 + 0.45],
            size: 0.22,
            fill: GUARD,
            align: "left",
            valign: "middle",
          },
        ),
      ]),
    );
  }
  marks.push(
    line([dayX(0), AXIS_Y], [dayX(SPAN) + 0.1, AXIS_Y], {
      key: "axis",
      color: EDGE,
      width: 0.025,
    }),
  );
  for (let m = 0; m <= 7; m++) {
    const x = dayX(m * 30.44);
    marks.push(
      line([x, AXIS_Y], [x, AXIS_Y - 0.08], {
        key: `tick${m}`,
        color: EDGE,
        width: 0.025,
      }),
      text(String(m), {
        key: `month${m}`,
        at: [x, AXIS_Y - 0.26],
        size: 0.22,
        fill: INK,
        align: "center",
        valign: "middle",
      }),
    );
  }
  marks.push(
    text("months in your dog, from the bite", {
      key: "title",
      at: [dayX(SPAN / 2), AXIS_Y - 0.58],
      size: 0.24,
      fill: INK,
      align: "center",
      valign: "middle",
    }),
    text("each bar: the days in which that stage begins", {
      key: "key",
      at: [dayX(SPAN / 2), AXIS_Y - 0.9],
      size: 0.22,
      fill: INK,
      align: "center",
      valign: "middle",
    }),
  );
  const bars: Element[] = STAGES.map(([stage, words], i) => {
    const [d0, d1] = IN_DOG[stage];
    const y = ROW0 - i * ROW;
    const killed = prevent > 0.5 && d1 < OUT_OF_REACH;
    const last = i === STAGES.length - 1;
    return group({ key: stage, opacity: smooth((shown - i * 0.15) / 0.4) }, [
      line([dayX(d0), y], [dayX(d1) + (d1 === d0 ? 0.001 : 0), y], {
        key: "begins",
        color: WORM,
        width: 0.14,
        cap: "round",
        opacity: killed ? 0.35 : 1,
      }),
      // Each stage's words follow its bar on its line; the last's come
      // before it, and how long adults live goes on past its end.
      text(words, {
        key: "words",
        at: last ? [dayX(d0) - 0.17, y] : [dayX(d1) + 0.2, y],
        size: 0.22,
        fill: INK,
        align: last ? "right" : "left",
        valign: "middle",
      }),
    ]);
  });
  marks.push(group({ key: "stages" }, bars));
  marks.push(
    text(`then live ${ADULT_YEARS[0]} to ${ADULT_YEARS[1]} years`, {
      key: "lifespan",
      at: [dayX(SPAN) + 0.25, ROW0 - 4 * ROW],
      size: 0.22,
      fill: INK,
      align: "left",
      valign: "middle",
      opacity: smooth((shown - 0.6) / 0.4),
    }),
  );
  return group({ key: "inYourDog" }, marks);
}

// ----- The drawing ------------------------------------------------------------------------------------------

export interface HeartwormBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}

/** A thin line from a lens to what it looks into. */
function tie(key: string, from: Vec, to: Vec, opacity: number): Element {
  return line(from, to, { key, color: EDGE, width: 0.025, opacity });
}

/** A point on one of the library's animals, from its anchor. */
const onAnimal = (at: Vec, size: number, [x, y]: Vec): Vec => [
  at[0] + size * x,
  at[1] + size * y,
];
/** Where each dog is bitten: on its back, over its saddle. */
const SICK_BITTEN = onAnimal(SICK_AT, SICK_SIZE, [0.04, 0.52]);
const YOURS_BITTEN = onAnimal(YOURS_AT, YOURS_SIZE, [-0.04, 0.52]);
/** The mosquito's thorax, where its name points. */
const MOSQUITO_THORAX = onAnimal(MOSQUITO_AT, MOSQUITO_SIZE, THORAX);

/** An arrow: from, to, its bow, and where its words go. */
type Arrow = readonly [Vec, Vec, number, Vec];
/** The first bite takes them up: from the infected dog's back to the mosquito. */
const TAKEN_UP: Arrow = [
  SICK_BITTEN,
  [MOSQUITO_AT[0] - 1.62 * MOSQUITO_SIZE, MOSQUITO_AT[1] + 0.2],
  0.32,
  [-4.75, 3.45],
];
/** The second leaves them: from the mosquito's mouthparts to your dog's back. */
const BITE: Arrow = [
  [MOSQUITO_AT[0] + 1.2 * MOSQUITO_SIZE, MOSQUITO_AT[1] + 0.25],
  YOURS_BITTEN,
  0.4,
  [2.15, 3.88],
];

function laidOut(b: HeartwormBuild): Element[] {
  const c = b.course;
  const at = (n: number): number => (c < n ? 0 : smooth((c - n) / 0.5));
  const out: Element[] = [
    dog("infectedDog", SICK_AT, SICK_SIZE, "right"),
    text("a dog with heartworm", {
      key: "infectedWord",
      at: [SICK_AT[0], SICK_AT[1] + DOG_FEET * SICK_SIZE - 0.3],
      size: 0.24,
      fill: INK,
      align: "center",
      valign: "middle",
    }),
    tie(
      "bloodTie",
      onAnimal(SICK_AT, SICK_SIZE, [0.5, 0.0]),
      [BLOOD_LENS.at[0] - BLOOD_LENS.r, BLOOD_LENS.at[1]],
      1,
    ),
    lensEl(
      "blood",
      BLOOD_LENS,
      bloodView(5),
      ["in its blood: microfilariae,", "the adults' young"],
      1,
    ),
  ];
  if (c > 0) {
    out.push(
      mosquito(at(0)),
      arrowEl("takenUp", TAKEN_UP, "a bite takes them up", at(0)),
    );
  }
  if (c > 1) {
    out.push(
      tie(
        "insideTie",
        [MOSQUITO_THORAX[0], MOSQUITO_AT[1] - 0.12],
        [INSIDE_LENS.at[0], INSIDE_LENS.at[1] + INSIDE_LENS.r],
        at(1),
      ),
      lensEl(
        "inMosquito",
        INSIDE_LENS,
        insideView(c >= 3 ? 1 : smooth(c - 2)),
        [
          `${IN_MOSQUITO[0]} to ${IN_MOSQUITO[1]} days in it:`,
          "they grow infective",
        ],
        at(1),
      ),
    );
  }
  if (c > 2) {
    out.push(
      dog("yourDog", YOURS_AT, YOURS_SIZE, "left", at(2)),
      text("your dog", {
        key: "yourWord",
        at: [YOURS_AT[0], YOURS_AT[1] + DOG_FEET * YOURS_SIZE - 0.3],
        size: 0.24,
        fill: INK,
        align: "center",
        valign: "middle",
        opacity: at(2),
      }),
      arrowEl("bite", BITE, "a bite leaves them; they go in", at(2)),
    );
  }
  if (c > 3) {
    out.push(timeline(c > 5 ? smooth((c - 5) / 0.5) : 0, smooth(c - 3)));
  }
  if (c > 4) {
    out.push(
      tie(
        "heartTie",
        onAnimal(YOURS_AT, YOURS_SIZE, [-0.55, 0.1]),
        [HEART_LENS.at[0] + HEART_LENS.r, HEART_LENS.at[1]],
        at(4),
      ),
      lensEl(
        "inHeart",
        HEART_LENS,
        heartView(smooth(c - 4)),
        ["in its lungs' arteries and heart:", "adults, up to a foot long"],
        at(4),
      ),
    );
  }
  return out;
}

/** The picture and the timeline, as they are laid out. */
const LAID = [-7.35, -4.05, 7.35, 4.05] as const;
/** Drawn a little smaller and raised, as the other figures of courses are. */
const FIT = 0.92;
const LIFT = 0.47 - (FIT * (LAID[1] + LAID[3])) / 2;
const placed = ([x, y]: Vec): Vec => [FIT * x, FIT * y + LIFT];

export const HEARTWORM_BOUNDS = [
  ...placed([LAID[0], LAID[1]]),
  ...placed([LAID[2], LAID[3]]),
] as unknown as readonly [number, number, number, number];

/** What an outline draws a thin line round inside: the lenses' glass. */
const INKED = ["glass", "plasma", "heart"];

/** What an outline goes round: the lenses drawn at a count, solid. */
function framesOf(b: HeartwormBuild): Element[] {
  const lenses: Lens[] = [BLOOD_LENS];
  if (b.course > 1) {
    lenses.push(INSIDE_LENS);
  }
  if (b.course > 4) {
    lenses.push(HEART_LENS);
  }
  return lenses.map(({ at, r }, i) =>
    circle(r, { key: `lensFrame${i}`, at, fill: "#000000", stroke: null }),
  );
}

export function drawHeartworm(b: HeartwormBuild): Element[] {
  return [
    group(
      { key: "heartworm", at: [0, LIFT], scale: FIT, scaleWidth: true },
      lined(laidOut(b), b.outline, [], INKED, (color) =>
        silhouetteOf(framesOf(b), color),
      ),
    ),
  ];
}

/** Each part drawn only from a count, and what it is. */
const LATER: readonly (readonly [number, string, readonly string[]])[] = [
  [1, "the mosquito", ["mosquito", "takenUp"]],
  [2, "the larvae growing in the mosquito", ["inMosquito", "larvae"]],
  [3, "your dog and the bite", ["yourDog", "bite"]],
  [
    4,
    "the stages in your dog",
    ["inYourDog", "infective", "larva", "young", "arteries", "adult"],
  ],
  [5, "the adults in your dog's heart", ["inHeart", "adults"]],
  [6, "what a monthly preventive kills", ["prevention"]],
];

function anchorsOf(b: HeartwormBuild): Record<string, Vec> {
  const c = b.course;
  const laid: Record<string, Vec> = {
    infectedDog: [SICK_AT[0], SICK_AT[1]],
    blood: inLens(BLOOD_LENS, [0, BLOOD_LENS.r - 0.12]),
    microfilariae: inLens(
      BLOOD_LENS,
      wormMiddle(microfilariaAt(0), MICROFILARIA_LONG, microfilariaTurn(0), 2),
    ),
  };
  if (c >= 1) {
    laid.mosquito = MOSQUITO_THORAX;
    // Each bite is where it is: on the dog bitten.
    laid.takenUp = TAKEN_UP[0];
  }
  if (c >= 2) {
    laid.inMosquito = inLens(INSIDE_LENS, [-0.5, -0.02]);
    const [middle, len, turn] = larvaAt(c >= 3 ? 1 : smooth(c - 2), 0);
    laid.larvae = inLens(INSIDE_LENS, wormMiddle(middle, len, turn, 1.5));
  }
  if (c >= 3) {
    laid.yourDog = YOURS_AT;
    // On the arrow's head, a little back from its tip on your dog's back.
    const { head } = arrowOf(BITE[0], BITE[1], BITE[2]);
    laid.bite = [
      lerp(head[0][0], (head[1][0] + head[2][0]) / 2, 0.35),
      lerp(head[0][1], (head[1][1] + head[2][1]) / 2, 0.35),
    ];
  }
  if (c >= 4) {
    laid.inYourDog = [dayX(0), AXIS_Y];
    STAGES.forEach(([stage], i) => {
      laid[stage] = [dayX(IN_DOG[stage][0]), ROW0 - i * ROW];
    });
    if (c >= 6) {
      laid.prevention = [dayX(OUT_OF_REACH / 2), AXIS_Y + 0.2];
    }
  }
  if (c >= 5) {
    laid.inHeart = inLens(HEART_LENS, [0.35, -0.5]);
    laid.adults = inLens(
      HEART_LENS,
      wormMiddle(ADULTS[0]![0], adultLong(1), ADULTS[0]![1], 2),
    );
  }
  return Object.fromEntries(
    Object.entries(laid).map(([k, v]) => [k, placed(v)]),
  );
}

function absentOf(b: HeartwormBuild): Record<string, string> {
  const here = drawnKeys(drawHeartworm(b));
  const later: [string, string][] = LATER.flatMap(([course, what, parts]) =>
    parts
      .filter((k) => !here.has(k))
      .map((k): [string, string] => [
        k,
        `${what} is drawn from "course" ${course}`,
      ]),
  );
  return Object.fromEntries(later);
}

// ----- The component ----------------------------------------------------------------------------------------

const props = z.object({
  /** The heartworm's cycle by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 0 a dog with heartworm; 1 a mosquito bites it; 2 the larvae grow in the mosquito; 3 it bites your dog; 4 the larvae grow in your dog; 5 adults in its heart; 6 what a monthly preventive kills. */
  course: z.number().default(0),
  /** A cartoon line round the lenses. */
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): HeartwormBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, a dog with heartworm, to ${LAST}, what a monthly preventive kills, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

export const Heartworm = component({
  describe:
    "How heartworm infects a dog: from a dog's blood to a mosquito, two weeks growing in it, a bite, and six months in your dog to adults in its lungs' arteries and heart, and what a preventive kills.",
  props,
  presets: "asset",
  render: (p: Props) => drawHeartworm(buildOf(p)),
  anchors: (p: Props) => anchorsOf(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => HEARTWORM_BOUNDS,
});
