/**
 * Atherosclerosis: how an artery clogs, and how that comes to a heart
 * attack or a stroke (notebooks/assets.md, "how an artery clogs"). The
 * artery is drawn twice, cut along its length and cut across through the
 * plaque, with the heart or the brain it feeds beside it.
 *
 * `clog` counts it: cholesterol in under the lining, white cells full of
 * it, a core of fat under a fibrous cap, the cap broken, a clot on it, and
 * what is past the block dying. The fat is within the wall, and the wall
 * swells outward round it, so that the channel is nearly as wide until
 * the cap breaks. The blood, platelets and threads are Clot's.
 */

import { lined, part } from "./cell-draw.ts";
import {
  TAU,
  add,
  darker,
  dots,
  facets,
  hoops,
  mid,
  put,
  rings,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import type { Plate, Red } from "./clot.ts";
import { HUES as CLOT, platelets, redCells } from "./clot.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, named } from "./draw.ts";
import type { Organ } from "./fed-organ.ts";
import { ORGANS, drawFed } from "./fed-organ.ts";
import { HUE as FEVER } from "./fever.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { eased } from "./photosynthesis.ts";
import { hashed } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

/** The places `clog` rests at, with the heart fed. */
export const CLOG_STEPS = [
  "a healthy artery",
  "cholesterol, carried in LDL, has got in under the lining, and white cells come in after it",
  "the white cells have eaten it and are foam cells: a fatty streak",
  "a core of fat under a fibrous cap, the wall swollen outward round it, and the channel nearly as wide",
  "the cap has broken, and the blood meets what is under it",
  "a clot on the break, filling the channel: the blood is stopped",
  "the muscle past the block dying, while the heart beats on",
] as const;
/** The two at the end with the brain fed, by one of the neck's arteries. */
export const STROKE_STEPS = [
  "a clot on the break, and a piece of it breaking off",
  "the piece stuck in an artery of the brain, and what that artery feeds dying",
] as const;
const LAST = CLOG_STEPS.length - 1;

/** The places `stent` rests at. */
export const STENT_STEPS = [
  "no stent",
  "a balloon with the stent folded on it, threaded in along a wire",
  "the balloon filled: the stent opened, and the plaque pressed into the wall",
  "the balloon gone, and the stent left holding the channel open",
] as const;
const STENTED = STENT_STEPS.length - 1;

export interface ClogBuild {
  readonly clog: number;
  readonly feeds: Organ;
  readonly narrow: boolean;
  readonly statin: boolean;
  readonly effort: number;
  readonly stent: number;
  readonly outline?: string | undefined;
}

const HUE = {
  ...CLOT,
  wall: "#f3e1cb",
  muscle: "#d98d82",
  outer: CLOT.collagen,
  cap: "#c99f72",
  core: "#f6d978",
  crystal: "#fffbe6",
  ldl: "#e2a21b",
  whiteCell: FEVER.whiteCell,
  whiteCellRim: FEVER.whiteCellRim,
  whiteNucleus: FEVER.whiteNucleus,
  foam: "#f7e3a0",
  stent: "#6f7a88",
  balloon: "#8fb4d9",
  mark: CLOT.bar,
} as const;

// ----- The course of it -------------------------------------------------------------------

/** A plaque whose cap is thick, or kept from breaking, goes no further. */
const stands = (b: ClogBuild): number =>
  b.narrow || b.statin ? Math.min(b.clog, 3) : b.clog;

const openedAt = (b: ClogBuild): number => eased(b.stent, 1.1, 1.9);
const balloonAt = (b: ClogBuild): number =>
  eased(b.stent, 0.5, 0.95) * (1 - eased(b.stent, 2.1, 2.7));

/** The artery where the plaque is thickest, in the drawing's units. */
export interface Shape {
  /** How far its floor is raised into the channel. */
  readonly raised: number;
  /** How far its muscle is pushed outward. */
  readonly swollen: number;
  /** The fibrous cap's thickness, and how far the core under it has formed. */
  readonly cap: number;
  readonly core: number;
}
export function shapeAt(b: ClogBuild): Shape {
  const t = stands(b);
  const early = 0.26 * eased(t, 0.2, 1) + 0.22 * eased(t, 1, 2);
  const grown = eased(t, 2, 3);
  const open = openedAt(b);
  const before = 0.05 * eased(t, 1, 2);
  const into = b.narrow ? 1.36 : b.statin ? 0.3 : 0.38;
  const out = b.narrow ? 0.45 : b.statin ? 0.74 : 0.95;
  const raised = lerp(before, into, grown);
  const left = lerp(raised, Math.min(raised, 0.06), open);
  return {
    raised: left,
    // What a stent presses out of the channel goes into the wall.
    swollen: lerp(early, out, grown) + 0.3 * (raised - left),
    // A stent presses a thick cap thin, round a wider channel.
    cap: b.narrow ? lerp(0.95, 0.42, open) : b.statin ? 0.25 : 0.12,
    core: grown,
  };
}

/** How far the cap has broken, 0 to 1. */
export const brokenAt = (b: ClogBuild): number => eased(stands(b), 3.15, 3.9);
/** How much of the clot has formed, 0 to 1. */
const formedAt = (b: ClogBuild): number => eased(stands(b), 4.05, 4.95);
/** How much of it is gone, pressed aside and dissolved as a stent goes in. */
const clearedAt = (b: ClogBuild): number => eased(b.stent, 1.15, 1.75);
/** How much of the clot is in the channel, 0 to 1. */
export const clotAt = (b: ClogBuild): number =>
  formedAt(b) * (1 - clearedAt(b));
/** Whether a clot fills the channel: the heart's artery, not the neck's. */
const fills = (b: ClogBuild): boolean => b.feeds === "heart";
/** How much of the blood gets by, 0 to 1. */
export const passes = (b: ClogBuild): number =>
  (fills(b) ? 1 - eased(clotAt(b), 0.55, 0.98) : 1) *
  (1 - eased(b.stent, 1.1, 1.6) * (1 - eased(b.stent, 2.1, 2.6)));
/** How much of what is past the block has died, and does not come back. */
export const dyingAt = (b: ClogBuild): number => eased(stands(b), 5.35, 6);
/** How short of blood the muscle is on an effort, its artery narrow. */
export const shortAt = (b: ClogBuild): number =>
  b.feeds === "heart" && b.narrow && stands(b) > 2
    ? b.effort * eased(stands(b), 2.3, 3) * (1 - openedAt(b))
    : 0;

/** How far the blood has gone by, which slows as the channel is blocked. */
function goneAt(b: ClogBuild): number {
  const t = stands(b);
  const slow = fills(b) ? Math.max(0, Math.min(t, 5) - 4) : 0;
  const run = fills(b) ? Math.min(t, 5) - (slow * slow) / 2 : t;
  return (
    2.4 * run +
    1.2 * Math.max(0, b.clog - t) +
    3 * b.effort +
    1.6 * Math.min(b.stent, 1) * (t < 4.5 ? 1 : 0) +
    2 * Math.max(0, b.stent - 2)
  );
}

// ----- Where things are ---------------------------------------------------------------------

const LEFT = -4.75;
const RIGHT = 1.35;
const ROOF = 2.5;
const BOTTOM = -2.5;
const TOP = 1.75;
const FLOOR = -0.25;
const LINING = 0.11;
const INNER = 0.1;
const MUSCLE = 0.3;
const OUTER = 0.17;
const HEALTHY = FLOOR - LINING - INNER - MUSCLE - OUTER;
/** The middle of the plaque, where it is cut across, and half its length. */
const X0 = -1.7;
const HALF = 2.35;
const BREAK = { x: X0 + 0.12, half: 0.24 } as const;
/** Red cells and platelets, beside what they are in Clot. */
const SMALL = 0.4;

/** How much of the plaque there is here, 1 in its middle and 0 past its ends. */
const humpAt = (x: number): number => {
  const u = clamp(Math.abs(x - X0) / HALF);
  return 0.5 + 0.5 * libm.cos(Math.PI * u);
};
/** The plaque is shorter where it stands into the channel. */
const floorAt = (s: Shape, x: number): number =>
  FLOOR + s.raised * libm.pow(humpAt(x), 1.3);
const musclesAt = (s: Shape, x: number): number =>
  FLOOR - LINING - INNER - s.swollen * humpAt(x);

const N = 60;
const xs = (a: number, z: number, n = N): number[] =>
  Array.from({ length: n + 1 }, (_, i) => lerp(a, z, i / n));
/** What is between two lines, the upper left to right and the lower back. */
const between = (
  a: number,
  z: number,
  upper: (x: number) => number,
  lower: (x: number) => number,
): Vec[] => [
  ...xs(a, z).map((x): Vec => [x, upper(x)]),
  ...xs(z, a).map((x): Vec => [x, lower(x)]),
];
const slab = (x0: number, x1: number, y0: number, y1: number): Vec[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

/** The cut across, beside it: smaller, about the same artery. */
const ACROSS: Vec = [3.1, 1.2];
const ACROSS_SIZE = 0.57;
const ACROSS_MID = 0.28;
interface Round {
  readonly at: Vec;
  readonly r: number;
}
/** A ring of the cut across from the heights the wall has above and below. */
const roundOf = (top: number, bottom: number): Round => ({
  at: [ACROSS[0], ACROSS[1] + ACROSS_SIZE * ((top + bottom) / 2 - ACROSS_MID)],
  r: (ACROSS_SIZE * (top - bottom)) / 2,
});
const loopOf = (c: Round, n = 48): Vec[] =>
  Array.from({ length: n }, (_, i) => spoke(c.at, c.r, (i / n) * TAU));
/** How far a ring is from a point inside it, at `a` radians. */
const reach = (c: Round, from: Vec, a: number): number => {
  const [dx, dy] = [from[0] - c.at[0], from[1] - c.at[1]];
  const p = dx * libm.cos(a) + dy * libm.sin(a);
  return -p + Math.sqrt(Math.max(0, p * p - dx * dx - dy * dy + c.r * c.r));
};

const ORGAN_AT: Vec = [3.1, -1.36];
const ORGAN_TALL = 2.15;

// ----- The blood ----------------------------------------------------------------------------

/**
 * Places in the stream: the blood goes faster where the channel is
 * narrow, as much of it passing every place, so what floats is spread out.
 */
function stream(
  s: Shape,
): (share: number, up: number) => { at: Vec; free: boolean } {
  const at = xs(LEFT - 0.5, RIGHT + 0.5, 160);
  const sums = [0];
  for (let i = 1; i < at.length; i++) {
    sums.push(sums[i - 1]! + (TOP - floorAt(s, (at[i]! + at[i - 1]!) / 2)));
  }
  const total = sums.at(-1)!;
  return (share, up) => {
    const want = (((share % 1) + 1) % 1) * total;
    let i = 1;
    while (i < at.length - 1 && sums[i]! < want) {
      i++;
    }
    const u = (want - sums[i - 1]!) / (sums[i]! - sums[i - 1]!);
    const x = lerp(at[i - 1]!, at[i]!, u);
    const low = floorAt(s, x);
    return { at: [x, lerp(low + 0.2, TOP - 0.2, up)], free: true };
  };
}
const LANES = 3;
const EACH = 6;

// ----- The clot ------------------------------------------------------------------------------

/** How high the clot stands over the floor here, and how far it reaches. */
const clotTop = (b: ClogBuild, s: Shape, x: number): number => {
  const room = TOP - floorAt(s, x);
  const u = clamp(Math.abs(x - BREAK.x) / 0.85);
  return fills(b) ? room : Math.min(room, 1.25 * Math.sqrt(1 - u * u));
};
const CLOT_HALF = 1.05;
/** How many of its platelets fill the break. */
const IN_BREAK = 5;
/** Where platelets come to rest, those in the break first and then nearest. */
function clotSites(b: ClogBuild, s: Shape): Vec[] {
  const rows = fills(b) ? 7 : 6;
  const deep = LINING + s.cap;
  const out: Vec[] = [];
  for (let j = 0; j < rows; j++) {
    const v = (j + 0.5) / rows;
    // Its ends are uneven, bulging where the blood was last to get by.
    const ends = fills(b) ? CLOT_HALF * (0.78 + 0.22 * v) : CLOT_HALF;
    for (let i = -5; i <= 5; i++) {
      const x = 0.235 * (i + (j % 2) * 0.5);
      const at = BREAK.x + x;
      const high = clotTop(b, s, at);
      const n = out.length;
      if (
        Math.abs(x) < ends + 0.22 * (hashed(n, 6) - 0.5) &&
        (fills(b) || v * 1.3 < high)
      ) {
        out.push([
          at + 0.07 * (hashed(n, 4) - 0.5),
          floorAt(s, at) +
            (fills(b) ? lerp(0.08, high - 0.08, v) : 0.08 + v * 1.25) +
            0.07 * (hashed(n, 5) - 0.5),
        ]);
      }
    }
  }
  const from: Vec = [BREAK.x, floorAt(s, BREAK.x)];
  const far = (p: Vec): number => Math.hypot(p[0] - from[0], p[1] - from[1]);
  return [
    ...(
      [
        [-0.1, 0.95],
        [0.1, 0.9],
        [0, 0.45],
        [0.14, 0.2],
        [-0.14, 0.1],
      ] as const
    )
      .slice(0, IN_BREAK)
      .map(([x, v]): Vec => [BREAK.x + x, from[1] - v * deep]),
    ...out.toSorted((p, q) => far(p) - far(q)),
  ];
}

/** A wavy thread from one place to another. */
const thread = (a: Vec, z: Vec, n: number): Vec[] =>
  Array.from({ length: 11 }, (_, i): Vec => {
    const u = i / 10;
    const off =
      0.05 * libm.sin(8 * u + 2.1 * n) +
      0.22 * (hashed(n, 21) - 0.5) * libm.sin(Math.PI * u);
    const [dx, dy] = [z[0] - a[0], z[1] - a[1]];
    const l = Math.hypot(dx, dy);
    return [a[0] + dx * u - (dy / l) * off, a[1] + dy * u + (dx / l) * off];
  });
const cutShort = (line: readonly Vec[], u: number): Vec[] =>
  line.slice(0, Math.max(2, Math.round(u * line.length)));

// ----- Drawn ---------------------------------------------------------------------------------

interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

/** A white cell, with the droplets of fat it has eaten. */
interface White {
  readonly at: Vec;
  readonly r: number;
  /** How full of fat it is, 0 to 1. */
  readonly full: number;
  readonly k: number;
  /** Drawn out as it squeezes through. */
  readonly thin?: number;
}

const whiteLoop = (w: White): Vec[] =>
  Array.from({ length: 14 }, (_, i): Vec => {
    const a = (i / 14) * TAU;
    const r = w.r * (1 + 0.09 * libm.sin(3 * a + w.k));
    const thin = w.thin ?? 1;
    return [
      w.at[0] + r * thin * libm.cos(a),
      w.at[1] + (r / thin) * libm.sin(a),
    ];
  });
const whites = (all: readonly White[]): Element[] =>
  all.length === 0
    ? []
    : [
        ...all.map((w, i) =>
          soft([whiteLoop(w)], mix(HUE.whiteCell, HUE.foam, w.full), {
            key: `body${i}`,
          }),
        ),
        rings(all.map(whiteLoop), HUE.whiteCellRim, 0.02, { key: "rim" }),
        dots(
          all.flatMap((w) =>
            Array.from({ length: 7 }, (_, j) => {
              const p = spoke(
                w.at,
                (j === 0 ? 0.1 : 0.62) * w.r,
                (j / 6) * TAU + w.k,
              );
              return [...p, 0.17 * w.r * w.full] as const;
            }),
          ),
          HUE.ldl,
          { key: "droplets" },
        ),
        dots(
          all.map(
            (w) =>
              [
                w.at[0] + 0.32 * w.r * w.full,
                w.at[1] + 0.2 * w.r * w.full,
                lerp(0.46, 0.34, w.full) * w.r,
              ] as const,
          ),
          HUE.whiteNucleus,
          { key: "nuclei" },
        ),
      ];

function drawing(b: ClogBuild): Drawing {
  const t = stands(b);
  const s = shapeAt(b);
  const broken = brokenAt(b);
  const clot = clotAt(b);
  const formed = formedAt(b);
  const left = 1 - clearedAt(b);
  const floor = (x: number): number => floorAt(s, x);
  const muscle = (x: number): number => musclesAt(s, x);
  const under = (x: number): number => floor(x) - LINING;

  // ----- The wall's layers, each along and then across.
  const channel = roundOf(TOP, floor(X0));
  const lining = roundOf(TOP + LINING, under(X0));
  const inner = roundOf(TOP + LINING + INNER, muscle(X0));
  const muscles = roundOf(TOP + LINING + INNER + MUSCLE, muscle(X0) - MUSCLE);
  const outer = roundOf(
    TOP + LINING + INNER + MUSCLE + OUTER,
    muscle(X0) - MUSCLE - OUTER,
  );
  const before = roundOf(TOP + FLOOR - HEALTHY, HEALTHY);
  const isSwollen = s.swollen > 0.4;

  const capped = eased(t, 2.15, 2.95);
  // The core, under the cap: what is left between the cap and the muscle.
  const capBottom = (x: number): number => under(x) - s.cap;
  const coreBottom = (x: number): number => muscle(x) + 0.07;
  const ends = xs(X0 - HALF, X0 + HALF, 80).filter(
    (x) => capBottom(x) - coreBottom(x) > 0.02,
  );
  const coreHalf =
    ends.length === 0 ? 0 : s.core * Math.min(X0 - ends[0]!, 1.75);
  const coreShown = s.core > 0.12 && coreHalf > 0.2;
  const taper = (x: number): number => {
    const u = clamp(Math.abs(x - X0) / coreHalf);
    return Math.sqrt(1 - u * u);
  };
  const coreMid = (x: number): number => (capBottom(x) + coreBottom(x)) / 2;
  const coreUp = (x: number): number =>
    lerp(coreMid(x), capBottom(x), Math.min(1, 1.6 * taper(x)) * s.core);
  const coreDown = (x: number): number =>
    lerp(coreMid(x), coreBottom(x), Math.min(1, 1.6 * taper(x)) * s.core);

  // The crescents of the cut across, by the way out from the channel.
  const crescent = (
    from: (a: number) => number,
    to: (a: number) => number,
    half: number,
  ): Vec[] => {
    const turns = Array.from(
      { length: 37 },
      (_, i) => -TAU / 4 + half * (i / 18 - 1),
    ).filter((a) => to(a) - from(a) > 0.004);
    return turns.length < 3
      ? []
      : [
          ...turns.map((a) => spoke(channel.at, from(a), a)),
          ...turns.toReversed().map((a) => spoke(channel.at, to(a), a)),
        ];
  };
  const lineOut = (a: number): number => reach(lining, channel.at, a);
  const innerOut = (a: number): number => reach(inner, channel.at, a);
  // Both thin out toward their ends, round the side of the channel.
  const thins = (a: number, half: number): number => {
    const u = clamp(Math.abs(a + TAU / 4) / half);
    return Math.sqrt(1 - u * u);
  };
  const capA = (a: number): number =>
    Math.min(
      lineOut(a) +
        ACROSS_SIZE * s.cap * capped * Math.min(1, 1.5 * thins(a, 1.95)),
      innerOut(a),
    );
  const coreOut = (a: number): number => innerOut(a) - ACROSS_SIZE * 0.07;
  const CORE_TURN = 1.45;
  const coreEdge =
    (to: (a: number) => number) =>
    (a: number): number =>
      lerp(
        (capA(a) + coreOut(a)) / 2,
        to(a),
        s.core * Math.min(1, 1.35 * thins(a, CORE_TURN)),
      );
  const coreAcross = crescent(coreEdge(capA), coreEdge(coreOut), CORE_TURN);
  const capAcross = crescent(lineOut, capA, 1.95);

  // ----- What is in the wall.
  const inWall = (x: number, v: number): Vec => [
    x,
    lerp(muscle(x) + 0.05, under(x) - 0.05, v),
  ];
  const acrossAt = (a: number, v: number): Vec =>
    spoke(channel.at, lerp(innerOut(a), lineOut(a), v), a);
  const getIn = (k: number): number => 0.12 + 0.5 * hashed(k, 41);
  const eaten = (k: number): number =>
    k % 4 === 0
      ? 0
      : eased(t, 1 + 0.6 * hashed(k, 42), 1.5 + 0.5 * hashed(k, 42));
  const fewer = b.statin ? 0.5 : 1;
  const count = Math.round(26 * fewer);
  const ldlIn = Array.from({ length: count }, (_, k): Vec[] => {
    const x = X0 + (hashed(k, 43) - 0.5) * 2.7;
    const u = eased(t, getIn(k), getIn(k) + 0.35);
    const to = inWall(x, 0.15 + 0.7 * hashed(k, 44));
    const from: Vec = [x - 0.5, floor(x) + 0.3];
    return u === 0 || eaten(k) === 1 || s.core > 0.6 ? [] : [mid(from, to, u)];
  }).flat();
  const ldlAcross = Array.from({ length: Math.round(12 * fewer) }, (_, k) =>
    acrossAt(-TAU / 4 + (hashed(k, 45) - 0.5) * 1.7, 0.2 + 0.6 * hashed(k, 46)),
  ).filter((_, k) => t > getIn(k) + 0.3 && eaten(k) < 1 && s.core < 0.6);

  const full = eased(t, 1.1, 1.9);
  const WHITES = [-0.95, -0.35, 0.3, 0.95] as const;
  const comes = WHITES.map((dx, k): White[] => {
    const start = 0.45 + 0.13 * k;
    const u = eased(t, start, start + 0.55);
    if (u === 0) {
      return [];
    }
    const x = X0 + dx;
    const r = 0.15 + 0.05 * full;
    // It rolls along the lining, squeezes through it, and stops under it.
    const on: Vec = [x - 0.25, floor(x) + 0.14];
    const start0: Vec = [x - 1.6, floor(x) + 0.75];
    const rest = inWall(x, 0.5);
    const at = u < 0.5 ? mid(start0, on, 2 * u) : mid(on, rest, 2 * u - 1);
    const thin = 1 - 0.35 * libm.sin(Math.PI * clamp(2 * u - 1));
    return [{ at, r, full, k: 2 * k, thin }];
  }).flat();
  // Later most have died into the core, and more are at its shoulders.
  const SHOULDERS: readonly (readonly [number, number])[] = [
    [-1.62, 0.42],
    [-1.3, 0.72],
    [1.3, 0.72],
    [1.62, 0.42],
    ...(b.statin || b.narrow ? [] : ([[0.95, 0.83]] as const)),
  ];
  const gathered = eased(t, 2.1, 2.9);
  const foam: White[] =
    gathered === 0
      ? comes
      : [
          ...comes
            .map((w) => ({ ...w, r: w.r * (1 - eased(t, 2.1, 2.7)) }))
            .filter((w) => w.r > 0.03),
          ...SHOULDERS.map(([dx, v], k) => ({
            at: inWall(X0 + dx, v),
            r: 0.16 * gathered,
            full: 1,
            k: 3 * k,
          })).filter((w) => w.r > 0.03),
        ];
  const foamAcross: White[] =
    t < 0.95
      ? []
      : gathered === 0
        ? [-0.45, 0, 0.45].map((da, k) => ({
            at: acrossAt(-TAU / 4 + da, 0.5),
            r: 0.095,
            full,
            k,
          }))
        : [-1.05, 1.05].map((da, k) => ({
            at: acrossAt(-TAU / 4 + da, 0.5),
            r: 0.09,
            full: 1,
            k,
          }));

  const crystals = [0, 1, 2, 3, 4, 5, 6].map((k): Vec[] => {
    const x = X0 + (k / 6 - 0.5) * 1.5 * coreHalf;
    const c: Vec = [
      x,
      lerp(coreBottom(x), capBottom(x), 0.3 + 0.4 * hashed(k, 51)),
    ];
    const a = 1.1 * (hashed(k, 52) - 0.5);
    return (
      [
        [-0.17, 0],
        [0, 0.022],
        [0.17, 0],
        [0, -0.022],
      ] as const
    ).map((p) => put(p, c, a));
  });

  // Muscle cells that have crept in make the cap's fibers.
  const capHalf = Math.min(1.95, coreHalf + 0.35);
  const capDeep = (x: number): number => {
    const u = clamp(Math.abs(x - X0) / capHalf);
    return s.cap * capped * Math.min(1, 1.8 * Math.sqrt(1 - u * u));
  };
  const capBand = (a: number, z: number): Vec[] =>
    between(
      a,
      z,
      (x) => under(x) + 0.01,
      (x) => Math.max(under(x) - capDeep(x), muscle(x) + 0.02),
    );
  const gap = BREAK.half * broken;
  const capLoops =
    broken === 0
      ? [capBand(X0 - capHalf, X0 + capHalf)]
      : [
          capBand(X0 - capHalf, BREAK.x - gap),
          capBand(BREAK.x + gap, X0 + capHalf),
        ];
  const strands = [0.3, 0.72].flatMap((v, n) =>
    (broken === 0
      ? [[X0 - capHalf + 0.1, X0 + capHalf - 0.1]]
      : [
          [X0 - capHalf + 0.1, BREAK.x - gap - 0.03],
          [BREAK.x + gap + 0.03, X0 + capHalf - 0.1],
        ]
    ).map(([a, z]) =>
      xs(a!, z!, 24).map((x): Vec => [
        x,
        Math.max(
          under(x) - v * capDeep(x) + 0.012 * libm.sin(9 * x + 2 * n),
          muscle(x) + 0.03,
        ),
      ]),
    ),
  );

  // ----- The lining's cells, end to end, and the muscle's.
  const liningLoops =
    broken === 0
      ? [between(LEFT, RIGHT, floor, under)]
      : [
          between(LEFT, BREAK.x - gap, floor, under),
          between(BREAK.x + gap, RIGHT, floor, under),
        ];
  const nuclei = [-4.2, -3.3, -2.45, -0.75, 0.1, 0.9].map((x): Vec => [
    x,
    floor(x) - LINING / 2,
  ]);
  const roofNuclei = [-4, -3, -2, -1, 0, 1].map((x): Vec => [
    x,
    TOP + LINING / 2,
  ]);
  const spindles = (y: (x: number) => number, n: number): Vec[][] =>
    Array.from({ length: 10 }, (_, i): Vec[] => {
      const x = lerp(LEFT + 0.25, RIGHT - 0.25, (i + 0.45 * (n % 2)) / 9.45);
      const at: Vec = [x, y(x)];
      const slope = (y(x + 0.05) - y(x - 0.05)) / 0.1;
      return (
        [
          [-0.24, 0],
          [0, 0.035],
          [0.24, 0],
          [0, -0.035],
        ] as const
      ).map((p) => put(p, at, libm.atan2(slope, 1)));
    });

  // ----- The blood.
  // The piece that breaks off a clot in the neck's artery.
  const leaves = fills(b)
    ? 0
    : eased(t, 4.75, 5) * (1 - eased(b.stent, 1.3, 2.5));
  const pieceGone = fills(b) ? 0 : eased(t, 5, 5.35);
  const pieceAt: Vec = [
    BREAK.x + 1.05 + 2.6 * pieceGone,
    floor(BREAK.x + 1) + 0.75 + 0.25 * pieceGone,
  ];
  const place = stream(s);
  const gone = goneAt(b) / 13;
  const stopped = fills(b) ? clot : 0;
  const balloon = balloonAt(b);
  const open = openedAt(b);
  const clear = ([x, y]: Vec, w: number): boolean =>
    (stopped < 0.05 || Math.abs(x - BREAK.x) > 1.2 * stopped + w) &&
    (pieceGone === 1 ||
      leaves === 0 ||
      Math.hypot(x - pieceAt[0], y - pieceAt[1]) > 0.28 + w) &&
    (balloon < 0.05 ||
      Math.abs(x - X0) > 1.72 + w ||
      (open < 0.1 && Math.abs(y - (TOP + floor(x)) / 2) > 0.08 + w));
  const lumpAt = (x: number): number =>
    fills(b)
      ? 0
      : clot * (clotTop(b, s, x) + (clotTop(b, s, x) > 0 ? 0.08 : 0));
  const red = Array.from({ length: LANES * EACH }, (_, n): Red => {
    const lane = n % LANES;
    const { at } = place(
      (Math.floor(n / LANES) + 0.33 * lane + 0.2 * hashed(n, 61)) / EACH + gone,
      (lane + 0.3 + 0.4 * hashed(n, 62)) / LANES,
    );
    const low = floor(at[0]) + lumpAt(at[0]) + 0.16;
    return {
      at: [at[0], Math.max(at[1], Math.min(low, TOP - 0.16 - 0.1 * lane))],
      a: 0.5 * (hashed(n, 63) - 0.5) + 2 * gone * (hashed(n, 64) - 0.5),
      face: 0.1 + 0.55 * hashed(n, 65) * (1 - 0.8 * clamp(s.raised)),
    };
  }).filter(({ at }) => clear(at, 0.2));
  const loose = Array.from({ length: 7 }, (_, n): Plate => {
    const { at } = place(
      (n + 0.5 * hashed(n, 71)) / 7 + 1.03 * gone,
      n % 2 === 0 ? 0.97 : 0.06 + 0.4 * hashed(n, 72),
    );
    return {
      at,
      a: 3 * hashed(n, 73) + gone * 4 * (hashed(n, 74) - 0.5),
      spiky: 0,
      k: 1.15,
    };
  }).filter(
    ({ at }) => clear(at, 0.12) && at[1] > floor(at[0]) + lumpAt(at[0]) + 0.08,
  );
  const ldlBlood = Array.from(
    { length: Math.round(22 * (b.statin ? 0.4 : 1)) },
    (_, n) =>
      place(
        (n + 0.8 * hashed(n, 75)) / (22 * (b.statin ? 0.4 : 1)) + 1.01 * gone,
        hashed(n, 76),
      ).at,
  ).filter((p) => clear(p, 0.06) && p[1] > floor(p[0]) + lumpAt(p[0]) + 0.06);
  const acrossCells: readonly Vec[] =
    channel.r < 0.36
      ? [[0, 0]]
      : fills(b) || clot < 0.3
        ? [
            [-0.45, 0.3],
            [0.4, 0.42],
            [0.02, -0.28],
            [0.52, -0.22],
          ]
        : [
            [-0.36, 0.42],
            [0.42, 0.4],
          ];
  const redAcross =
    (fills(b) && clot > 0.3) || balloon > 0.3
      ? []
      : acrossCells.map(([x, y], i): Red => ({
          at: add(channel.at, [x * channel.r, y * channel.r]),
          a: i,
          face: 0.2 + 0.2 * i,
        }));

  // ----- The clot.
  const sites = clotSites(b, s);
  const stuck = sites.flatMap((p, k): Plate[] => {
    const from = lerp(0, 0.62, k / sites.length);
    const u = eased(formed, from, from + 0.3);
    return u === 0
      ? []
      : [
          {
            at: mid([p[0] - 1.4, Math.min(p[1] + 0.5, TOP - 0.2)], p, u),
            a: 3 * hashed(k, 81) + 2 * (1 - u),
            spiky: eased(u, 0.6, 1),
            k: 1.15,
          },
        ];
  });
  const threads = Array.from({ length: fills(b) ? 24 : 14 }, (_, n) => {
    const from = lerp(0.3, 0.75, hashed(n, 82));
    const u = eased(formed, from, from + 0.25);
    const x = BREAK.x + (fills(b) ? 1.5 : 0.75) * (((n * 0.618) % 1) - 0.5);
    const middle: Vec = [
      x,
      floor(x) + lerp(0.15, 0.85, hashed(n, 83)) * clotTop(b, s, x),
    ];
    const turn = 2 * (hashed(n, 84) - 0.5);
    const half = (fills(b) ? 0.34 : 0.2) + 0.2 * hashed(n, 85);
    const end = (d: number): Vec => {
      const p = spoke(middle, d, turn);
      const low = floor(p[0]) + 0.03;
      const most = Math.max(0, clotTop(b, s, p[0]) - 0.06);
      return [p[0], clamp(p[1], low, low + most)];
    };
    return u === 0 ? [] : [cutShort(thread(end(-half), end(half), n), u)];
  }).flat();
  const caught = (
    fills(b)
      ? ([
          [-0.75, 0.5],
          [-0.35, 0.82],
          [0.2, 0.62],
          [0.72, 0.36],
          [0.6, 0.85],
          [-0.2, 0.3],
        ] as const)
      : ([
          [-0.3, 0.45],
          [0.25, 0.3],
        ] as const)
  ).flatMap(([dx, v], i): Red[] => {
    const u = eased(formed, 0.35 + 0.06 * i, 0.7 + 0.05 * i);
    const x = BREAK.x + dx;
    return u === 0
      ? []
      : [
          {
            at: mid([x - 1.2, 1.2], [x, floor(x) + v * clotTop(b, s, x)], u),
            a: 2 * hashed(i, 87),
            face: 0.25,
          },
        ];
  });
  const clotAcross = (): Vec[] => {
    const r = channel.r - 0.05;
    const out: Vec[] = [];
    for (let j = -6; j <= 6; j++) {
      for (let i = -6; i <= 6; i++) {
        const p: Vec = [(i + (j % 2) * 0.5) * 0.17, j * 0.148];
        const low = fills(b) || p[1] < -0.02 * channel.r;
        if (Math.hypot(p[0], p[1]) < r - 0.02 && low) {
          out.push(add(channel.at, p));
        }
      }
    }
    const foot = spoke(channel.at, channel.r, -TAU / 4 + 0.2);
    const far = (p: Vec): number => Math.hypot(p[0] - foot[0], p[1] - foot[1]);
    return [
      spoke(channel.at, channel.r + 0.11, -TAU / 4 + 0.2),
      ...out.toSorted((p, q) => far(p) - far(q)),
    ];
  };
  const across = formed === 0 ? [] : clotAcross();
  const stuckAcross = across
    .slice(0, Math.round(formed * across.length))
    .map((at, k): Plate => ({ at, a: 3 * hashed(k, 88), spiky: 1, k: 0.75 }));
  const threadsAcross =
    formed < 0.4
      ? []
      : Array.from({ length: 9 }, (_, n) => {
          const r = channel.r - 0.05;
          const a = fills(b) ? (n / 9) * TAU : -TAU / 4 + 1.3 * (n / 4 - 1);
          const z = fills(b)
            ? a + 2 + 1.2 * hashed(n, 89)
            : -TAU / 2 - a + 0.4 * hashed(n, 89);
          return thread(spoke(channel.at, r, a), spoke(channel.at, r, z), n);
        });
  const piece: Plate[] =
    leaves < 0.1 || pieceGone === 1
      ? []
      : [
          [-0.14, -0.06],
          [0.12, -0.1],
          [0, 0.12],
          [0.22, 0.1],
        ].map(([x, y], k) => ({
          at: add(pieceAt, [x!, y!]),
          a: k + 2 * pieceGone,
          spiky: 1,
          k: 1.15 * leaves,
        }));

  // ----- The break, and the fat that spills.
  const tear: Vec[] = [
    [BREAK.x - gap - 0.04, floor(BREAK.x - gap) + 0.01],
    [BREAK.x - gap * 0.75, under(BREAK.x) - s.cap * 0.6],
    [BREAK.x - gap * 1.05, capBottom(BREAK.x) - 0.1 * broken],
    [BREAK.x + gap * 0.2, capBottom(BREAK.x) - 0.2 * broken],
    [BREAK.x + gap * 0.95, capBottom(BREAK.x) - 0.08 * broken],
    [BREAK.x + gap * 0.7, under(BREAK.x) - s.cap * 0.5],
    [BREAK.x + gap + 0.04, floor(BREAK.x + gap) + 0.01],
  ];
  const tornTurn = -TAU / 4 + 0.2;
  const tearAcross: Vec[] = [
    spoke(channel.at, channel.r - 0.01, tornTurn - 0.2 * broken),
    spoke(channel.at, capA(tornTurn) + 0.03 * broken, tornTurn - 0.13 * broken),
    spoke(channel.at, capA(tornTurn) + 0.1 * broken, tornTurn),
    spoke(channel.at, capA(tornTurn) + 0.03 * broken, tornTurn + 0.13 * broken),
    spoke(channel.at, channel.r - 0.01, tornTurn + 0.2 * broken),
  ];
  const spilled =
    broken < 0.4 || formed > 0.5
      ? []
      : Array.from({ length: 7 }, (_, k) => {
          const u = eased(broken, 0.35 + 0.05 * k, 0.9 + 0.015 * k);
          return [
            BREAK.x + lerp(0, 0.16 * k - 0.2, u),
            lerp(
              capBottom(BREAK.x),
              floor(BREAK.x) + 0.08 + 0.3 * hashed(k, 91),
              u,
            ),
            0.045,
          ] as const;
        });

  // ----- The stent.
  const threaded = eased(b.stent, 0.1, 0.95);
  const STENT = 1.55;
  const slide = -3.4 * (1 - threaded);
  const line = (x: number): number => (TOP + floor(x)) / 2;
  const half = (x: number): number =>
    lerp(0.15, (TOP - floor(x)) / 2 - 0.02, open);
  const struts =
    b.stent < 0.1
      ? []
      : ([1, -1] as const).flatMap((sign) =>
          [0, 1, 2].map((row): Vec[] =>
            Array.from({ length: 17 }, (_, i): Vec => {
              const x = X0 + slide + lerp(-STENT, STENT, i / 16);
              const v =
                -1 + (2 / 3) * (row + 0.5 + sign * (i % 2 === 0 ? 0.5 : -0.5));
              return [x, line(x) + half(x) * clamp(v, -1, 1)];
            }),
          ),
        );
  const inflated = (x: number): number =>
    lerp(0.1, (TOP - floor(x)) / 2 - 0.06, open * (b.stent > 2 ? balloon : 1));
  const balloonLoop = between(
    X0 + slide - STENT - 0.15,
    X0 + slide + STENT + 0.15,
    (x) => line(x) + inflated(x) * ballooned(x - X0 - slide, STENT + 0.15),
    (x) => line(x) - inflated(x) * ballooned(x - X0 - slide, STENT + 0.15),
  );
  const withdrawn = eased(b.stent, 2.5, 2.95);
  const wire =
    b.stent < 0.05 || withdrawn === 1
      ? []
      : [
          xs(
            LEFT,
            lerp(LEFT, X0 + STENT + 0.7, threaded * (1 - withdrawn)),
            20,
          ).map((x): Vec => [x, line(x)]),
        ];
  const mesh = Array.from({ length: 12 }, (_, i) =>
    spoke(
      channel.at,
      open > 0 ? lerp(0.1, channel.r - 0.03, open) : 0.1,
      (i / 12) * TAU,
    ),
  );

  // ----- What it feeds.
  const beats = 3 * b.clog + 6 * b.effort + 2 * b.stent;
  const squeeze = libm.pow(libm.sin(Math.PI * beats), 2);
  const fed = drawFed({
    organ: b.feeds,
    at: ORGAN_AT,
    tall: ORGAN_TALL,
    squeeze,
    short: Math.max(
      shortAt(b),
      fills(b) ? 0.8 * (1 - passes(b)) * (t > 4 ? 1 : 0) : 0,
    ),
    dying: dyingAt(b),
    piece: fills(b) || t < 5.02 ? undefined : eased(t, 5.05, 5.45),
    flows: fills(b) ? passes(b) > 0.3 || (b.stent > 0 && t < 4.5) : t < 5.4,
  });

  const within = (key: string, els: readonly Element[]): Element =>
    group({ key, clip: slab(LEFT, RIGHT, BOTTOM, ROOF) }, els);
  const bed = (y0: number, y1: number): Vec[] => slab(LEFT, RIGHT, y0, y1);
  const dashes = (line0: readonly Vec[], width: number, key: string): Element =>
    strokes([line0], HUE.mark, width, { key, dash: [0.07, 0.07] });
  const inView = (p: Vec): boolean => p[0] > LEFT + 0.2 && p[0] < RIGHT - 0.2;
  const firstOf = (
    key: string,
    all: readonly { readonly at: Vec }[],
  ): Record<string, Vec> => {
    const p = all.find((c) => inView(c.at))?.at;
    return p === undefined ? {} : { [key]: p };
  };
  const when = (
    key: string,
    is: boolean,
    p: Vec | undefined,
  ): Record<string, Vec> => (is && p !== undefined ? { [key]: p } : {});
  // The LDL to point to: no cell lies over it, and it is in the wall if any is.
  const ldlClear = [...ldlIn, ...ldlBlood].filter(
    (p) =>
      foam.every(
        (w) => Math.hypot(w.at[0] - p[0], w.at[1] - p[1]) > w.r + 0.08,
      ) && red.every((c) => Math.hypot(c.at[0] - p[0], c.at[1] - p[1]) > 0.3),
  );
  const ldlSeen = [
    ...ldlClear.filter((p) => p[1] < under(p[0])),
    ...ldlClear,
    ...ldlBlood,
  ];
  const wallInner = (x: number): number => muscle(x);
  return {
    els: [
      ...part("tissue", [
        facets([bed(BOTTOM, ROOF)], HUE.tissue, { key: "bed" }),
      ]),
      ...part("outerLayer", [
        facets(
          [
            bed(TOP, TOP + LINING + INNER + MUSCLE + OUTER),
            between(
              LEFT,
              RIGHT,
              () => FLOOR - LINING,
              (x) => muscle(x) - MUSCLE - OUTER,
            ),
          ],
          HUE.outer,
          { key: "along" },
        ),
        facets([loopOf(outer)], HUE.outer, { key: "across" }),
      ]),
      ...part("muscleLayer", [
        facets(
          [
            bed(TOP, TOP + LINING + INNER + MUSCLE),
            between(
              LEFT,
              RIGHT,
              () => FLOOR - LINING,
              (x) => muscle(x) - MUSCLE,
            ),
          ],
          HUE.muscle,
          { key: "along" },
        ),
        soft(
          [
            ...spindles((x) => muscle(x) - 0.1, 0),
            ...spindles((x) => muscle(x) - 0.21, 1),
            ...spindles(() => TOP + LINING + INNER + 0.1, 1),
            ...spindles(() => TOP + LINING + INNER + 0.21, 0),
          ],
          darker(HUE.muscle, 0.12),
          { key: "cells" },
        ),
        facets([loopOf(muscles)], HUE.muscle, { key: "across" }),
      ]),
      ...part("innerLayer", [
        facets(
          [
            bed(TOP, TOP + LINING + INNER),
            between(LEFT, RIGHT, () => FLOOR - LINING, wallInner),
            between(LEFT, RIGHT, under, () => FLOOR - LINING),
          ],
          HUE.wall,
          { key: "along" },
        ),
        facets([loopOf(inner)], HUE.wall, { key: "across" }),
      ]),
      ...(coreShown
        ? part("core", [
            facets(
              [
                between(X0 - coreHalf, X0 + coreHalf, coreUp, coreDown),
                ...(coreAcross.length === 0 ? [] : [coreAcross]),
              ],
              HUE.core,
              { key: "fat" },
            ),
            ...(s.core > 0.7
              ? [facets(crystals, HUE.crystal, { key: "crystals" })]
              : []),
          ])
        : []),
      ...(capped > 0.05
        ? part("cap", [
            facets(
              [...capLoops, ...(capAcross.length === 0 ? [] : [capAcross])],
              HUE.cap,
              { key: "band" },
            ),
            strokes(strands, darker(HUE.cap, 0.16), 0.02, { key: "fibers" }),
          ])
        : []),
      ...part("lining", [
        facets([...liningLoops, bed(TOP, TOP + LINING)], HUE.lining, {
          key: "along",
        }),
        dots(
          [...nuclei, ...roofNuclei].map((p) => [...p, 0.042] as const),
          darker(HUE.lining, 0.24),
          { key: "nuclei" },
        ),
        facets([loopOf(lining)], HUE.lining, { key: "across" }),
      ]),
      ...part("plasma", [
        facets([between(LEFT, RIGHT, () => TOP, floor)], HUE.plasma, {
          key: "along",
        }),
        facets([loopOf(channel)], HUE.plasma, { key: "across" }),
      ]),
      ...(broken < 0.05
        ? []
        : part("break", [
            soft([tear], HUE.plasma, { key: "along" }),
            soft([tearAcross], HUE.plasma, { key: "across" }),
            ...(spilled.length === 0
              ? []
              : [
                  dots(spilled, HUE.core, { key: "spilled" }),
                  hoops(spilled, darker(HUE.core, 0.25), 0.014),
                ]),
          ])),
      ...(ldlIn.length + ldlBlood.length === 0
        ? []
        : part("ldl", [
            within("particles", [
              dots(
                [...ldlBlood, ...ldlIn].map((p) => [...p, 0.042] as const),
                HUE.ldl,
                { key: "fat" },
              ),
              hoops(
                [...ldlBlood, ...ldlIn].map((p) => [...p, 0.042] as const),
                darker(HUE.ldl, 0.18),
                0.014,
              ),
            ]),
            ...(ldlAcross.length === 0
              ? []
              : [
                  dots(
                    ldlAcross.map((p) => [...p, 0.028] as const),
                    HUE.ldl,
                    { key: "across" },
                  ),
                ]),
          ])),
      ...part(full < 0.5 ? "whiteCells" : "foamCells", [
        ...(foam.length === 0 ? [] : [within("along", whites(foam))]),
        ...(foamAcross.length === 0
          ? []
          : [group({ key: "across" }, whites(foamAcross))]),
      ]),
      ...(b.stent < 0.1
        ? []
        : part("stent", [
            within("mesh", [
              strokes(struts, HUE.stent, 0.034, { key: "struts" }),
            ]),
            ...(threaded < 0.7
              ? []
              : [
                  dots(
                    mesh.map((p) => [...p, lerp(0.02, 0.032, open)] as const),
                    HUE.stent,
                    { key: "across" },
                  ),
                ]),
          ])),
      ...part("redCells", [
        within("passing", redCells(red, SMALL)),
        ...(redAcross.length === 0
          ? []
          : [group({ key: "across" }, redCells(redAcross, 0.24))]),
      ]),
      ...part("platelets", [within("loose", platelets(loose, SMALL))]),
      ...(caught.length * left === 0
        ? []
        : part("trappedCells", [
            group({ key: "held", opacity: left }, [
              within("caught", redCells(caught, SMALL)),
            ]),
          ])),
      ...(stuck.length + piece.length === 0
        ? []
        : part("plug", [
            // What fills the break itself stays there under a stent.
            within("sealed", platelets(stuck.slice(0, IN_BREAK), SMALL)),
            group(
              { key: "sealedAcross" },
              platelets(stuckAcross.slice(0, 1), SMALL),
            ),
            ...(left === 0
              ? []
              : [
                  group({ key: "held", opacity: left }, [
                    within(
                      "stuck",
                      platelets([...stuck.slice(IN_BREAK), ...piece], SMALL),
                    ),
                    group(
                      { key: "across" },
                      platelets(stuckAcross.slice(1), SMALL),
                    ),
                  ]),
                ]),
          ])),
      ...(threads.length * left === 0
        ? []
        : part(
            "fibrin",
            [
              within("net", [
                strokes(threads, HUE.fibrin, 0.022, { key: "threads" }),
              ]),
              ...(threadsAcross.length === 0
                ? []
                : [
                    strokes(threadsAcross, HUE.fibrin, 0.016, {
                      key: "across",
                    }),
                  ]),
            ],
            left,
          )),
      ...(balloon < 0.05
        ? []
        : part(
            "balloon",
            [
              within("along", [
                soft([balloonLoop], HUE.balloon, { key: "skin" }),
                ...(wire.length === 0
                  ? []
                  : [
                      strokes(wire, darker(HUE.stent, 0.2), 0.03, {
                        key: "wire",
                      }),
                    ]),
              ]),
              ...(threaded < 0.7
                ? []
                : [
                    dots(
                      [
                        [
                          ...channel.at,
                          Math.min(
                            channel.r - 0.06,
                            ACROSS_SIZE * inflated(X0),
                          ),
                        ] as const,
                      ],
                      HUE.balloon,
                      { key: "across" },
                    ),
                  ]),
            ],
            0.82,
          )),
      ...(isSwollen
        ? part("wallBefore", [
            dashes(
              [
                [X0 - HALF, HEALTHY],
                [X0 + HALF, HEALTHY],
              ],
              0.03,
              "along",
            ),
            strokes(
              [[...loopOf(before), loopOf(before)[0]!]],
              HUE.mark,
              0.026,
              { key: "across", dash: [0.07, 0.07] },
            ),
          ])
        : []),
      ...part("cutLine", [
        strokes(
          [
            [
              [X0, ROOF + 0.02],
              [X0, ROOF - 0.14],
            ],
            [
              [X0, BOTTOM - 0.02],
              [X0, BOTTOM + 0.14],
            ],
          ],
          "#23262c",
          0.05,
        ),
      ]),
      ...part(b.feeds, fed.organ),
      ...part("shortOfBlood", dyingAt(b) > 0.9 ? [] : fed.short),
      ...part(fills(b) ? "dyingMuscle" : "dyingBrain", fed.dying),
      ...part("arteries", fed.arteries),
      ...part("lodgedPiece", fed.piece),
      ...part("thisArtery", fed.ring),
    ],
    anchors: {
      plasma: [0.7, 0.4],
      channel: [0.6, 0.75],
      tissue: [LEFT + 0.5, BOTTOM + 0.3],
      lining: [LEFT + 0.75, FLOOR - LINING / 2],
      muscleLayer: [LEFT + 0.7, FLOOR - LINING - INNER - MUSCLE / 2],
      outerLayer: [LEFT + 0.65, HEALTHY + OUTER / 2],
      innerLayer: [RIGHT - 0.35, FLOOR - LINING - INNER / 2],
      cutLine: [X0, ROOF - 0.06],
      crossSection: channel.at,
      ...when("core", coreShown, [X0 + 0.5, coreMid(X0 + 0.5)]),
      ...when("cap", capped > 0.05, [
        X0 - 0.6,
        under(X0 - 0.6) - capDeep(X0 - 0.6) / 2,
      ]),
      ...when("break", broken >= 0.05, [BREAK.x, under(BREAK.x)]),
      ...when("wallBefore", isSwollen, [X0 + 0.9, HEALTHY]),
      ...firstOf(
        "ldl",
        ldlSeen.map((at) => ({ at })),
      ),
      ...firstOf(full < 0.5 ? "whiteCells" : "foamCells", foam),
      ...firstOf("redCells", red),
      ...firstOf("platelets", loose),
      ...(left === 0 ? {} : firstOf("trappedCells", caught)),
      ...firstOf("plug", left === 0 ? stuck : stuck.toReversed()),
      ...firstOf(
        "fibrin",
        (left === 0 ? [] : threads).map((l) => ({
          at: l[Math.floor(l.length / 2)]!,
        })),
      ),
      ...when("stent", b.stent >= 0.1, struts[0]?.[12]),
      ...when("balloon", balloon >= 0.05, [X0 + slide, line(X0 + slide)]),
      [b.feeds]: fed.anchors.organ,
      arteries: fed.anchors.arteries,
      thisArtery: fed.anchors.ring,
      ...when(
        "shortOfBlood",
        fed.short.length > 0 && dyingAt(b) <= 0.9,
        fed.anchors.area,
      ),
      ...when(
        fills(b) ? "dyingMuscle" : "dyingBrain",
        fed.dying.length > 0,
        fed.anchors.area,
      ),
      ...when("lodgedPiece", fed.piece.length > 0, fed.anchors.piece),
    },
  };
}
/** A balloon's fullness at `x` from its middle, round at its ends. */
const ballooned = (x: number, half: number): number =>
  libm.pow(Math.max(0, 1 - libm.pow(Math.abs(x) / half, 6)), 0.5);

// ----- The component ----------------------------------------------------------------------------

const props = z.object({
  /** An artery by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 1 cholesterol in the wall, 2 foam cells, 3 a capped plaque, 4 the cap broken, 5 a clot, 6 what is past it dying. */
  clog: z.number().default(0),
  /** "brain": one of the neck's arteries, whose clot sends a piece on, a stroke. */
  feeds: z.enum(ORGANS).default("heart"),
  /** A plaque with a thick cap that narrows the channel: angina, on an effort. It goes no further than 3. */
  narrow: z.boolean().default(false),
  /** Less LDL in the blood: a smaller core, a thicker cap. It goes no further than 3. */
  statin: z.boolean().default(false),
  /** How hard the heart works, from 0 at rest to 1. */
  effort: z.number().default(0),
  /** 1 threaded in on its balloon, 2 opened, 3 the balloon gone. */
  stent: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): ClogBuild {
  if (p.clog < 0 || p.clog > LAST) {
    throw new RenderError(
      `"clog" counts the steps from a healthy artery to what is past the block dying, from 0 to ${LAST}, not ${p.clog}`,
      "clog",
    );
  }
  if (p.stent < 0 || p.stent > STENTED) {
    throw new RenderError(
      `"stent" counts the steps of putting one in, from 0, none, to ${STENTED}, not ${p.stent}`,
      "stent",
    );
  }
  if (p.effort < 0 || p.effort > 1) {
    throw new RenderError(
      `"effort" is how hard the heart works, from 0 at rest to 1, not ${p.effort}`,
      "effort",
    );
  }
  return {
    clog: p.clog,
    feeds: p.feeds,
    narrow: p.narrow,
    statin: p.statin,
    effort: p.effort,
    stent: p.stent,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
/** The build its props make, for its tests. */
export const clogBuild = (given: Record<string, unknown>): ClogBuild =>
  buildOf(props.parse(given));
export const drawClog = (b: ClogBuild): Element[] => drawing(b).els;
export const clogAnchors = (b: ClogBuild): Readonly<Record<string, Vec>> =>
  drawing(b).anchors;

function absentOf(b: ClogBuild): Record<string, string> {
  const here = drawnKeys(drawing(b).els);
  const held = b.narrow || b.statin;
  const why3 = held
    ? `with "${b.narrow ? "narrow" : "statin"}" the cap holds, so nothing after "clog" 3 happens`
    : undefined;
  const why: Readonly<Record<string, string>> = {
    whiteCells: `they come in from "clog" 0.5, and are foam cells from 1.5`,
    foamCells: `white cells are full of fat, and foam cells, from "clog" 1.5`,
    core: `the core of fat forms from "clog" 2 to 3`,
    cap: `the fibrous cap grows from "clog" 2 to 3`,
    wallBefore: `the wall has not swollen much at this count: it has from "clog" 3`,
    break: why3 ?? `the cap breaks from "clog" 3 to 4`,
    plug: why3 ?? `there is no clot at this count: it forms from "clog" 4 to 5`,
    fibrin:
      why3 ?? `there is no clot at this count: it forms from "clog" 4 to 5`,
    trappedCells:
      why3 ?? `there is no clot at this count: it forms from "clog" 4 to 5`,
    stent: `none is put in: give "stent", 1 to 3`,
    balloon: `it is there as a stent is put in: "stent" 1 and 2`,
    heart: `"feeds" is the brain here`,
    brain: `"feeds" is the heart here`,
    shortOfBlood:
      b.feeds === "brain"
        ? `it is drawn of the heart: leave out "feeds"`
        : `the muscle has blood enough: give "narrow" with "effort" 1, or "clog" 5`,
    dyingMuscle:
      b.feeds === "brain"
        ? `"feeds" is the brain here, where it is "dyingBrain"`
        : (why3 ??
          `nothing has died at this count: it does from "clog" 5 to 6`),
    dyingBrain:
      b.feeds === "heart"
        ? `"feeds" is the heart here, where it is "dyingMuscle"`
        : (why3 ??
          `nothing has died at this count: it does from "clog" 5 to 6`),
    lodgedPiece:
      b.feeds === "heart"
        ? `a piece is drawn going on to the brain: give "feeds": "brain"`
        : (why3 ?? `a piece goes on to the brain from "clog" 5`),
  };
  return Object.fromEntries(Object.entries(why).filter(([k]) => !here.has(k)));
}

export const Atherosclerosis = component({
  describe:
    "How an artery clogs within its wall, along and across, and the heart or brain it feeds: a plaque, its cap broken, a clot, a heart attack or a stroke; angina, statins and a stent.",
  props,
  presets: "asset",
  render: (p: Props): Element[] => {
    const b = buildOf(p);
    return [
      group(
        { key: "atherosclerosis", trueColor: true, scaleWidth: true },
        lined(
          drawClog(b),
          b.outline,
          ["tissue", "outerLayer", "heart", "brain"],
          ["bed", "body"],
        ),
      ),
    ];
  },
  anchors: (p: Props) => clogAnchors(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => [LEFT - 0.02, BOTTOM - 0.04, 4.6, ROOF + 0.12] as const,
});
