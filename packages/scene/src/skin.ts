/**
 * Skin: a block of hairy skin cut down through, from its surface to its
 * fat, and beside it the outer layer some twenty times larger, cell by
 * cell (notebooks/anatomy.md, "the skin's layers"). "rise" follows one cell
 * from the bottom, where it is made, to the surface, where it flakes off.
 * "burn" goes down through both, a layer a count, and "ink" is a
 * tattoo's, from the needle to decades on.
 *
 * Composed from published measurements, in millimeters by `MM`, and from
 * no scan. The block's layers are at their true thickness beside one
 * another, so the outer one is the thin line it is. What Fever and
 * Healing draw of skin keeps the names and colors they give it.
 */

import { lined, part } from "./cell-draw.ts";
import {
  TAU,
  darker,
  dots,
  facets,
  ramp,
  ribbon,
  soft,
  strokes,
  tubes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, text } from "./draw.ts";
import { HUE as FEVER } from "./fever.ts";
import { RenderError } from "./flatten.ts";
import { HUES as BLOOD } from "./gas-exchange.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { hashed, through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

// ----- What is measured, in millimeters -------------------------------------------

/** Scene units to a millimeter, in the block. */
export const MM = 1.05;
/** The arm's skin: its dead outer cells, its living ones under them, and its dermis. */
export const HORNY = 0.024;
export const LIVING = 0.047;
export const DERMIS = 1.185;
const EPIDERMIS = HORNY + LIVING;
/** Across each kind of sweat gland's coil, and its tube. */
export const ECCRINE = { coil: 0.6, tube: 0.035 } as const;
export const APOCRINE = { coil: 0.8, tube: 0.09 } as const;
/** How many times larger than the block the outer layer is drawn beside it. */
export const ENLARGED = 20;

/** The places `rise` rests at. */
export const RISE_STEPS: readonly string[] = [
  "a new cell, made in the bottom layer",
  "two weeks on: pushed up through the living layers, flattening, filling with keratin",
  "six or seven weeks on: dead, flat and without a nucleus, flaking off the surface",
];
const LAST = RISE_STEPS.length - 1;

/** The places `burn` rests at. */
export const BURN_STEPS: readonly string[] = [
  "whole skin",
  "superficial (first degree): the epidermis alone, red and painful, as a sunburn",
  "superficial partial thickness (second degree): into the top of the dermis, blistered and very painful",
  "deep partial thickness (second degree): most of the dermis, its vessels and endings there gone",
  "full thickness (third degree): all of the dermis to the fat, stiff, and painless",
];
const DEEPEST = BURN_STEPS.length - 1;

/** The places `ink` rests at. */
export const INK_STEPS: readonly string[] = [
  "no tattoo",
  "just done: ink down the needles' paths, through the epidermis into the top of the dermis",
  "healed, weeks on: the epidermis shed with the ink in it, and the ink under it held in cells of the dermis",
  "decades on: the ink deeper and spread, so the lines blur",
];
const OLDEST = INK_STEPS.length - 1;
/**
 * How far down each count has gone, in millimeters: to the base of a
 * layer where the burn is named for it, and between, through the fine
 * collagen at the dermis's top and most of the coarse under it.
 */
export const BURN_DEPTH: readonly number[] = [
  0,
  EPIDERMIS,
  0.3,
  0.9,
  EPIDERMIS + DERMIS + 0.08,
];
export function burnAt(burn: number): number {
  const i = Math.min(DEEPEST - 1, Math.floor(burn));
  return lerp(BURN_DEPTH[i]!, BURN_DEPTH[i + 1]!, burn - i);
}

const HUES = {
  skin: FEVER.skin,
  dermis: BLOOD.fibers,
  fiber: BLOOD.fiber,
  fat: "#f3dca0",
  fatEdge: "#d9b96a",
  hair: "#4a3426",
  follicle: "#d99a84",
  bulb: "#b9705c",
  gland: FEVER.gland,
  apocrine: "#a9718c",
  oil: "#e3a548",
  oilCell: "#f6d792",
  muscle: FEVER.muscle,
  nerve: "#f2c14e",
  nerveEdge: "#a67c1e",
  basal: "#d9937c",
  grainy: "#dca287",
  grain: "#7a4a5e",
  horny: "#f0dcc0",
  hornyEdge: "#cfae86",
  wall: "#b97963",
  nucleus: "#7a4f8f",
  melanocyte: "#7a5236",
  melanin: "#4a2f22",
  sentry: "#5f9b8b",
  followed: "#3f78b5",
  ink: "#4b4034",
  // Burned: red, then pale, then brown and stiff.
  sore: "#dc4336",
  pale: "#ecdcb4",
  charred: "#6d5140",
  blister: "#f6e3a6",
  tattoo: "#1f2b45",
  keeper: FEVER.whiteCell,
  keeperRim: FEVER.whiteCellRim,
  keeperNucleus: FEVER.whiteNucleus,
} as const;

export interface SkinBuild {
  readonly rise: number;
  readonly burn: number;
  readonly ink: number;
  readonly scaleBar: boolean;
  readonly outline?: string | undefined;
}

// ----- The block: millimeters across, and millimeters down from the surface ---------

const LEFT = -2.5;
const SURFACE = 1.12;
const ACROSS = 2.72;
const DEEP = 2.4;
const at = (x: number, down: number): Vec => [
  LEFT + x * MM,
  SURFACE - down * MM,
];
const line = (pts: readonly (readonly [number, number])[], per = 6): Vec[] =>
  through(
    pts.map(([x, d]) => at(x, d)),
    per,
  );
const steps = (a: number, b: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));

/** From one ridge of the outer layer's base to the next, and how far it dips: low, as in thin skin. */
const RIDGE = { every: 0.17, dip: 0.01 } as const;
const baseAt = (x: number): number =>
  EPIDERMIS + RIDGE.dip * libm.cos((x / RIDGE.every) * TAU);

/** The hair's root, from its mouth down and back to its bulb in the fat. */
const ROOT: readonly (readonly [number, number])[] = [
  [1.42, 0],
  [1.39, 0.3],
  [1.3, 0.85],
  [1.2, 1.4],
  [1.14, 1.8],
];
const SHAFT: readonly (readonly [number, number])[] = [
  ...ROOT.toReversed(),
  [1.46, -0.1],
  [1.56, -0.2],
  [1.74, -0.28],
];
/** The hair's muscle, from below its oil gland up to the dermis's top. */
const MUSCLE: readonly (readonly [number, number])[] = [
  [1.29, 1.02],
  [1.5, 0.72],
  [1.74, 0.4],
  [1.9, 0.14],
];
/** The oil gland's lobes, and where it opens into the root. */
const LOBES = [
  [1.58, 0.36, 0.1],
  [1.6, 0.52, 0.11],
  [1.48, 0.6, 0.09],
] as const;

/** A tube wound up on itself, as a ball of yarn is. */
function coil(
  x: number,
  down: number,
  across: number,
  tube: number,
  turns: number,
): Vec[] {
  const r = (across - tube) / 2;
  const n = turns * 14;
  return Array.from({ length: n + 1 }, (_, i): Vec => {
    const a = (i / n) * TAU;
    // Loops a little over half the ball wide, laid round its middle.
    const k = 0.4 + 0.08 * libm.sin(3 * a + 1);
    return at(
      x + r * (k * libm.cos(a) + (1 - k) * libm.cos(turns * a + 0.7)),
      down + 0.86 * r * (k * libm.sin(a) + (1 - k) * libm.sin(turns * a + 0.7)),
    );
  });
}

const SWEAT = { x: 2.3, down: 1.5 } as const;
const SCENT = { x: 0.5, down: 1.78 } as const;

// ----- The outer layer, enlarged: millimeters again, up from the bottom of it -------

const K = MM * ENLARGED;
const INSET = { left: 0.72, right: 2.5 } as const;
/** Where the outer layer's surface is, enlarged. */
const TOP = 0.86;
const BED = TOP - EPIDERMIS * K;
const LOW = BED - 0.66;
/** Where a papilla of the dermis stands up into it. */
const PAPILLA = 1.36;
/** The bottom layer's cells, and the rows above them, as shares of the living part. */
const ROWS = [0, 0.24, 0.43, 0.6, 0.74, 0.87, 1] as const;
const SPINY = [1, 2, 3] as const;
const GRAINY = [4, 5] as const;
/** About this many flat dead cells lie on one another. */
export const DEAD_ROWS = 15;

/** The bed the bottom cells stand on: down into the dermis, and up over a papilla. */
const bedAt = (x: number): number =>
  BED + RIDGE.dip * K * libm.cos(((x - PAPILLA) / (RIDGE.every * K)) * TAU);
const LIVE_TOP = TOP - HORNY * K;
/** How high a share of the living part is, over the bed at `x`. */
const riseAt = (x: number, s: number): number =>
  lerp(bedAt(x), LIVE_TOP, s) - 0.03 * libm.sin(x * 3) * s * (1 - s);

/** One living cell's outline, in its row. */
function cellIn(row: number, k: number, wide: number): Vec[] {
  const x0 = INSET.left + (k + 0.5 * (row % 2) - 0.5) * wide;
  const x1 = x0 + wide;
  const g = 0.012;
  const [a, b] = [ROWS[row]!, ROWS[row + 1]!];
  const clip = (x: number) => clamp(x, INSET.left, INSET.right);
  const [l, r] = [clip(x0 + g), clip(x1 - g)];
  const m = (l + r) / 2;
  if (r - l < 0.05) {
    return [];
  }
  const inset = Math.min(0.04, (r - l) / 4);
  return [
    [l, riseAt(l, lerp(a, b, 0.3)) + g],
    [l + inset, riseAt(l, a) + g],
    [m, riseAt(m, a) + g],
    [r - inset, riseAt(r, a) + g],
    [r, riseAt(r, lerp(a, b, 0.3)) + g],
    [r, riseAt(r, lerp(a, b, 0.7)) - g],
    [r - inset, riseAt(r, b) - g],
    [m, riseAt(m, b) - g],
    [l + inset, riseAt(l, b) - g],
    [l, riseAt(l, lerp(a, b, 0.7)) - g],
  ];
}
const widthIn = (row: number): number =>
  [0.2, 0.27, 0.3, 0.34, 0.42, 0.52][row]!;
/** The cells of a row, each with its middle. */
function rowOf(row: number): { loop: Vec[]; at: Vec }[] {
  const wide = widthIn(row);
  const n = Math.ceil((INSET.right - INSET.left) / wide) + 1;
  return Array.from({ length: n }, (_, k) => cellIn(row, k, wide))
    .filter((l) => l.length > 0)
    .map((loop) => ({
      loop,
      at: [
        loop.reduce((s, p) => s + p[0], 0) / loop.length,
        loop.reduce((s, p) => s + p[1], 0) / loop.length,
      ],
    }));
}
/** Where the pigment cell sits among the bottom cells, and the sentry above. */
const PIGMENT_AT = 5;
const SENTRY: Vec = [1.02, riseAt(1.02, 0.52)];
/** The cell `rise` follows goes up from here. */
const FOLLOWED = 1.24;

/** Where the followed cell is, how wide and tall, and how much nucleus it has. */
function followedAt(rise: number): {
  at: Vec;
  wide: number;
  tall: number;
  nucleus: number;
} {
  const up = clamp(rise);
  const dead = clamp(rise - 1);
  const living = riseAt(FOLLOWED, lerp(0.12, 0.96, up));
  const off = ramp(dead, 0.86, 1);
  return {
    at: [
      FOLLOWED + 0.2 * off,
      lerp(living, TOP, Math.min(1, dead / 0.86)) + 0.16 * off,
    ],
    wide: lerp(lerp(0.17, 0.44, up), 0.5, dead),
    tall: lerp(lerp(0.21, 0.1, up), 0.035, Math.min(1, 3 * dead)),
    nucleus: 1 - ramp(rise, 0.8, 1.05),
  };
}

// ----- A tattoo's ink ---------------------------------------------------------------

/** How far down the needle leaves ink, and where the cells that keep it are, in millimeters. */
const NEEDLE = { tracks: [0.36, 0.5, 0.64, 0.78, 0.92], deep: 0.32 } as const;
const KEPT = Array.from(
  { length: 11 },
  (_, k) =>
    [0.34 + 0.06 * k, 0.1 + 0.17 * hashed(k, 41)] as readonly [number, number],
);
/** Each grain of ink in the block: across, down and its size, or none once shed. */
function grainsAt(ink: number): [number, number, number][] {
  const shown = ramp(ink, 0, 1);
  const healed = ramp(ink, 1, 2);
  const old = clamp(ink - 2);
  return Array.from({ length: 130 }, (_, i): [number, number, number] => {
    const track = NEEDLE.tracks[i % NEEDLE.tracks.length]!;
    const d0 = NEEDLE.deep * hashed(i, 43);
    const x0 = track + 0.022 * (hashed(i, 47) - 0.5);
    if (d0 < EPIDERMIS) {
      // In the epidermis, it goes up with the cells and off.
      return [x0, d0 * (1 - healed), 0.011 * shown * (1 - healed)];
    }
    const [cx, cd] = KEPT[i % KEPT.length]!;
    const a = TAU * hashed(i, 53);
    const r = 0.026 * hashed(i, 59);
    const [x1, d1] = [cx + r * libm.cos(a), cd + r * libm.sin(a)];
    const x2 = 0.64 + 1.35 * (x1 - 0.64);
    return [
      lerp(lerp(x0, x1, healed), x2, old),
      lerp(lerp(d0, d1, healed), d1 + 0.04 + 0.2 * hashed(i % 11, 61), old),
      0.011 * shown * (1 - 0.2 * old),
    ];
  }).filter(([, , r]) => r > 1e-4);
}

/** What burned tissue looks like at a count: its color, and how much it hides. */
function burnedAs(burn: number): { color: string; opacity: number } {
  const colors = [HUES.sore, HUES.sore, HUES.sore, HUES.pale, HUES.charred];
  const hides = [0, 0.5, 0.45, 0.8, 0.88];
  const i = Math.min(DEEPEST - 1, Math.floor(burn));
  return {
    color: mix(colors[i]!, colors[i + 1]!, burn - i),
    opacity: lerp(hides[i]!, hides[i + 1]!, burn - i),
  };
}
/** The burn's floor across the block, no straight line. */
const floorAt = (x: number, burn: number): number =>
  burnAt(burn) *
  (1 +
    0.05 * ramp(burn, 1, 2) * libm.sin(x * 5.3 + 1) * (burn < 3.5 ? 1 : 0.4));
/** Where the blister lifts, and how high its roof is at `x`, for a count. */
const BLISTER = { from: 0.14, to: 1.2, high: 0.26 } as const;
function blisterAt(x: number, burn: number): number {
  const up = ramp(burn, 1.3, 2) * (1 - ramp(burn, 2.3, 3));
  const u = (x - BLISTER.from) / (BLISTER.to - BLISTER.from);
  return up * BLISTER.high * libm.pow(Math.max(0, libm.sin(Math.PI * u)), 0.6);
}

interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

function drawing(b: SkinBuild): Drawing {
  const pen = { cap: "round", join: "round" } as const;
  const blood = { membrane: BLOOD.capillary, lumen: BLOOD.rich };
  const low = EPIDERMIS + DERMIS;

  // ----- The block.
  const dermisLow = (x: number) => low + 0.05 * libm.sin(x * 4.1 + 0.6);
  const fatCells = Array.from({ length: 26 * 13 }, (_, i) => {
    const [c, r] = [i % 26, Math.floor(i / 26)];
    const x = 0.055 + c * 0.106 + (r % 2) * 0.053 + 0.012 * hashed(i, 3);
    const d = low + 0.03 + r * 0.093 + 0.012 * hashed(i, 5);
    return [x, d, 0.05 - 0.006 * hashed(i, 7)] as const;
  })
    .filter(
      ([x, d, r]) =>
        d > dermisLow(x) + r && d + r < DEEP && x > r && x + r < ACROSS,
    )
    .map(([x, d, r]) => [...at(x, d), r * MM] as const);
  const fibers = Array.from({ length: 58 }, (_, k) => {
    // Fine and loose at the top, in coarse bundles below.
    const d = lerp(0.14, low - 0.06, hashed(k, 13));
    const x = lerp(0.12, ACROSS - 0.12, hashed(k, 11));
    const a = (hashed(k, 17) - 0.5) * (d < 0.28 ? 2.6 : 1);
    const half = Math.min(d < 0.28 ? 0.05 : 0.11, x, ACROSS - x);
    return [-1, -0.3, 0.4, 1].map((s, i) =>
      at(
        x + half * s * libm.cos(a),
        clamp(
          d + half * s * libm.sin(a) + 0.012 * (i % 2),
          EPIDERMIS + 0.03,
          low,
        ),
      ),
    );
  });
  // One loop to a papilla.
  const loops = Array.from(
    { length: Math.floor(ACROSS / RIDGE.every) },
    (_, k) => (k + 0.5) * RIDGE.every,
  ).filter((x) => Math.abs(x - 1.41) > 0.1 && Math.abs(x - 2.33) > 0.05);
  const vessels: Vec[][] = [
    line([
      [0, 1.2],
      [0.9, 1.23],
      [1.9, 1.18],
      [ACROSS, 1.21],
    ]),
    line([
      [0, 0.25],
      [0.9, 0.235],
      [1.9, 0.255],
      [ACROSS, 0.24],
    ]),
    line([
      [0.12, 1.2],
      [0.16, 0.75],
      [0.11, 0.25],
    ]),
    line([
      [2.6, 1.2],
      [2.56, 0.75],
      [2.62, 0.25],
    ]),
    line([
      [0.98, 1.22],
      [1.0, 1.65],
      [1.13, 1.78],
    ]),
  ];
  const singed = ramp(b.burn, 1, 2.4);
  const root = line(ROOT);
  const [bulbX, bulbDown] = ROOT.at(-1)!;
  const bulb = Array.from({ length: 24 }, (_, i): Vec => {
    const a = (i / 24) * TAU;
    return at(
      bulbX + 0.13 * libm.cos(a),
      bulbDown + 0.03 + (libm.sin(a) < 0 ? 0.2 : 0.13) * libm.sin(a),
    );
  });
  const papilla = [
    at(bulbX - 0.045, bulbDown + 0.17),
    at(bulbX - 0.05, bulbDown + 0.06),
    at(bulbX, bulbDown - 0.03),
    at(bulbX + 0.05, bulbDown + 0.06),
    at(bulbX + 0.045, bulbDown + 0.17),
  ];
  const outer = [
    ...steps(0, ACROSS, 2).map((x) => at(x, 0)),
    ...steps(ACROSS, 0, 130).map((x) => at(x, baseAt(x))),
  ];
  const ducts = {
    sweat: line([
      [SWEAT.x + 0.04, SWEAT.down - 0.2],
      [SWEAT.x - 0.02, 1.05],
      [SWEAT.x + 0.05, 0.6],
      [SWEAT.x + 0.01, 0.2],
      [SWEAT.x + 0.03, 0.06],
      [SWEAT.x + 0.02, 0.015],
    ]),
    scent: line([
      [SCENT.x + 0.1, SCENT.down - 0.28],
      [0.72, 1.1],
      [0.95, 0.6],
      [1.22, 0.24],
      [1.385, 0.15],
    ]),
  };
  const nerve: Vec[][] = [
    line([
      [1.72, DEEP],
      [1.74, 1.9],
      [1.7, 1.5],
      [1.82, 1.1],
    ]),
    line([
      [1.82, 1.1],
      [1.98, 0.75],
      [2.02, 0.4],
      [2.0, 0.2],
    ]),
  ];
  const twigs: Vec[][] = [
    // Free endings, in among the outer layer's lower cells.
    ...[1.94, 2.02, 2.1, 2.18].map((x, k) =>
      line([
        [2.0 + 0.01 * k, 0.21],
        [lerp(2.0, x, 0.8), 0.14],
        [x, 0.045],
      ]),
    ),
    // Round the hair's root, under its oil gland, which feels it move.
    line([
      [1.82, 1.1],
      [1.62, 1.0],
      [1.42, 0.83],
    ]),
    ...[0.76, 0.81, 0.86].map((d) =>
      line([
        [1.215 + (0.85 - d) * 0.15, d - 0.02],
        [1.31 + (0.85 - d) * 0.15, d + 0.02],
        [1.405 + (0.85 - d) * 0.15, d - 0.01],
      ]),
    ),
  ];
  const burnt = burnedAs(b.burn);
  const lifted = steps(BLISTER.from, BLISTER.to, 32);
  const block = group({ key: "block" }, [
    ...part("fat", [
      facets(
        [
          [
            ...steps(0, ACROSS, 24).map((x) => at(x, dermisLow(x))),
            at(ACROSS, DEEP),
            at(0, DEEP),
          ],
        ],
        mix(HUES.fat, HUES.fatEdge, 0.45),
        { key: "body" },
      ),
      dots(fatCells, HUES.fat, { key: "cells" }),
    ]),
    ...part("dermis", [
      facets(
        [
          [
            at(0, EPIDERMIS / 2),
            at(ACROSS, EPIDERMIS / 2),
            ...steps(ACROSS, 0, 24).map((x) => at(x, dermisLow(x))),
          ],
        ],
        HUES.dermis,
        { key: "body" },
      ),
      strokes(fibers, HUES.fiber, 0.014, { key: "fibers", ...pen }),
    ]),
    ...part("skinVessels", [
      ...tubes(vessels, 0.05, 0.012, blood, { cap: "butt", join: "round" }),
      strokes(
        loops.map((x) => [
          at(x - 0.02, 0.24),
          at(x - 0.016, 0.1),
          at(x, baseAt(x) + 0.012),
          at(x + 0.016, 0.1),
          at(x + 0.02, 0.24),
        ]),
        BLOOD.rich,
        0.011,
        { key: "capillaries", ...pen },
      ),
    ]),
    ...part("epidermis", [
      facets([outer], HUES.skin, { key: "body" }),
      strokes(
        [[0, ACROSS / 2, ACROSS].map((x) => at(x, HORNY / 2))],
        HUES.hornyEdge,
        HORNY * MM,
        {
          key: "horn",
          cap: "butt",
        },
      ),
    ]),
    ...part("apocrineGland", [
      ...tubes(
        [coil(SCENT.x, SCENT.down, APOCRINE.coil, APOCRINE.tube, 6)],
        APOCRINE.tube * MM,
        0.022,
        {
          membrane: HUES.apocrine,
          lumen: mix(BLOOD.plasma, HUES.apocrine, 0.2),
        },
        pen,
      ),
      group(
        { key: "duct" },
        tubes(
          [ducts.scent],
          0.05,
          0.015,
          { membrane: HUES.apocrine, lumen: BLOOD.plasma },
          pen,
        ),
      ),
    ]),
    ...part("sweatGland", [
      ...tubes(
        [coil(SWEAT.x, SWEAT.down, ECCRINE.coil, ECCRINE.tube, 11)],
        ECCRINE.tube * MM,
        0.009,
        { membrane: HUES.gland, lumen: BLOOD.plasma },
        pen,
      ),
      group(
        { key: "duct" },
        tubes(
          [ducts.sweat],
          0.032,
          0.009,
          { membrane: HUES.gland, lumen: BLOOD.plasma },
          pen,
        ),
      ),
    ]),
    ...part("hairMuscle", [
      facets(
        [ribbon(line(MUSCLE), (u) => 0.055 * (0.55 + libm.sin(Math.PI * u)))],
        HUES.muscle,
        { key: "body" },
      ),
      strokes(
        [-0.016, 0.016].map((d) =>
          line(MUSCLE.map(([x, y]) => [x + d, y + d])),
        ),
        darker(HUES.muscle, 0.12),
        0.009,
        { key: "fibers", ...pen },
      ),
    ]),
    ...part("oilGland", [
      soft(
        [
          ...LOBES.map(([x, d, r]) =>
            Array.from({ length: 12 }, (_, i): Vec => {
              const a = (i / 12) * TAU;
              return at(x + r * libm.cos(a), d + r * libm.sin(a));
            }),
          ),
        ],
        HUES.oil,
        { key: "body" },
      ),
      strokes(
        [
          line([
            [1.56, 0.42],
            [1.48, 0.33],
            [1.4, 0.26],
          ]),
        ],
        HUES.oil,
        0.07,
        { key: "duct", ...pen },
      ),
      dots(
        LOBES.flatMap(([x, d, r]) =>
          [0, 1, 2, 3, 4, 5, 6].map((i) => {
            const a = (i / 6) * TAU;
            const k = i === 6 ? 0 : 0.6 * r;
            return [
              ...at(x + k * libm.cos(a), d + k * libm.sin(a)),
              0.27 * r * MM,
            ] as const;
          }),
        ),
        HUES.oilCell,
        { key: "cells" },
      ),
    ]),
    ...part("hairFollicle", [
      strokes([root], HUES.follicle, 0.145 * MM, { key: "body", cap: "butt" }),
      soft([bulb], HUES.bulb, { key: "bulb" }),
      soft([papilla], HUES.dermis, { key: "quick" }),
      strokes(
        [
          line([
            [bulbX, bulbDown - 0.1],
            // Singed down to the skin as it burns.
            ...SHAFT.slice(1).map(([x, d]) =>
              d < 0
                ? ([lerp(x, ROOT[0]![0], singed), d * (1 - singed)] as const)
                : ([x, d] as const),
            ),
          ]),
        ],
        HUES.hair,
        0.07 * MM,
        {
          key: "hair",
          ...pen,
        },
      ),
    ]),
    // Over the rest, for it ends in among the outer layer's cells.
    ...part("nerveEndings", [
      strokes(nerve, HUES.nerveEdge, 0.044, { key: "edge", cap: "butt" }),
      strokes(nerve, HUES.nerve, 0.028, { key: "body", cap: "butt" }),
      strokes(twigs, HUES.nerveEdge, 0.02, { key: "twigEdges", ...pen }),
      strokes(twigs, HUES.nerve, 0.012, { key: "twigs", ...pen }),
    ]),
    ...part(
      "ink",
      b.ink <= 0.01
        ? []
        : [
            dots(
              grainsAt(b.ink).map(
                ([x, d, g]) => [...at(x, d), g * MM] as const,
              ),
              HUES.tattoo,
            ),
          ],
    ),
    ...part(
      "burned",
      b.burn <= 0.01
        ? []
        : [
            facets(
              [
                [
                  ...steps(0, ACROSS, 2).map((x) => at(x, 0)),
                  ...steps(ACROSS, 0, 90).map((x) =>
                    at(x, b.burn <= 1 ? baseAt(x) : floorAt(x, b.burn)),
                  ),
                ],
              ],
              burnt.color,
              { key: "body", opacity: burnt.opacity },
            ),
          ],
    ),
    ...part(
      "blister",
      blisterAt(0.67, b.burn) <= 0.01
        ? []
        : [
            facets(
              [
                [
                  ...lifted.map((x) => at(x, -blisterAt(x, b.burn))),
                  ...lifted.toReversed().map((x) => at(x, EPIDERMIS + 0.01)),
                ],
              ],
              HUES.blister,
              { key: "fluid" },
            ),
            strokes(
              [lifted.map((x) => at(x, EPIDERMIS / 2 - blisterAt(x, b.burn)))],
              mix(HUES.skin, HUES.sore, 0.35),
              EPIDERMIS * MM,
              { key: "roof", cap: "butt" },
            ),
          ],
    ),
  ]);
  // ----- The outer layer, enlarged.
  const xs = steps(INSET.left, INSET.right, 40);
  const under: Vec[] = [
    ...xs.map((x): Vec => [x, bedAt(x)]),
    [INSET.right, LOW],
    [INSET.left, LOW],
  ];
  const layer = (from: number, to: number): Vec[] => [
    ...xs.map((x): Vec => [x, riseAt(x, ROWS[to]!)]),
    ...xs.toReversed().map((x): Vec => [x, riseAt(x, ROWS[from]!)]),
  ];
  const dead = Array.from({ length: DEAD_ROWS }, (_, k) =>
    lerp(LIVE_TOP, TOP, (k + 0.5) / DEAD_ROWS),
  );
  const plates = dead.map((y, k): Vec[] =>
    steps(INSET.left, INSET.right, 9).map((x, i): Vec => [
      x,
      y + 0.006 * libm.sin(i * 1.9 + k * 2.3),
    ]),
  );
  const bottom = rowOf(0).filter((_, k) => k !== PIGMENT_AT);
  const pigment = rowOf(0)[PIGMENT_AT]!.at;
  const nucleiOf = (cells: readonly { at: Vec }[], r: number) =>
    cells.map(({ at: p }) => [p[0], p[1], r] as const);
  const arms: Vec[][] = (
    [
      [-0.5, 0.2],
      [-0.27, 0.34],
      [0.04, 0.38],
      [0.28, 0.28],
      [0.46, 0.06],
    ] as const
  ).map(([dx, dy]) => [
    pigment,
    [pigment[0] + 0.45 * dx, pigment[1] + 0.35 * dy],
    [pigment[0] + 0.75 * dx, pigment[1] + 0.8 * dy],
    [pigment[0] + dx, pigment[1] + dy],
  ]);
  // Pigment lies as a cap over the nucleus, on the side the sun is.
  const caps = [...bottom, ...rowOf(1)].flatMap(({ at: [x, y] }, k) =>
    Math.abs(x - pigment[0]) > 0.62
      ? []
      : [-2, -1, 0, 1, 2].map(
          (i) =>
            [
              x + 0.024 * i,
              y + 0.058 - 0.006 * i * i + 0.006 * hashed(k, i + 9),
              0.0125,
            ] as const,
        ),
  );
  const grains = GRAINY.flatMap((row) =>
    rowOf(row).flatMap(({ loop, at: [x, y] }, k) => {
      const w = Math.max(...loop.map((p) => p[0])) - x;
      return Array.from(
        { length: 9 },
        (_, i) =>
          [
            x + w * 0.8 * (2 * hashed(k * 9 + i, 31 + row) - 1),
            y + 0.03 * (2 * hashed(k * 9 + i, 37 + row) - 1),
            0.009,
          ] as const,
      );
    }),
  );
  const f = followedAt(b.rise);
  const followed: Vec[] = Array.from({ length: 16 }, (_, i): Vec => {
    const a = (i / 16) * TAU;
    const [c, s] = [libm.cos(a), libm.sin(a)];
    const r = libm.pow(
      libm.pow(Math.abs(c), 3) + libm.pow(Math.abs(s), 3),
      -1 / 3,
    );
    return [f.at[0] + (f.wide / 2) * r * c, f.at[1] + (f.tall / 2) * r * s];
  });
  const sentryArms: Vec[][] = [0.3, 1.3, 2.3, 3.4, 4.6, 5.5].map((a) => [
    SENTRY,
    [SENTRY[0] + 0.07 * libm.cos(a), SENTRY[1] + 0.05 * libm.sin(a)],
    [SENTRY[0] + 0.15 * libm.cos(a + 0.2), SENTRY[1] + 0.1 * libm.sin(a + 0.2)],
  ]);
  const thin = darker(HUES.skin, 0.1);
  // Ink among the cells, as far up as they have carried it, until it is off.
  const held = ramp(b.ink, 1, 2);
  const loose = Array.from({ length: 46 }, (_, i) => {
    const x = 1.16 + 0.95 * hashed(i, 73);
    const y = lerp(LOW + 0.42, TOP - 0.02, hashed(i, 79));
    const up = y + held * (TOP - BED) * 1.1;
    const on = ramp(b.ink, 0, 1) * (y < bedAt(x) ? 1 - held : 1);
    return [
      x,
      y < bedAt(x) ? y : up,
      up > TOP && y > bedAt(x) ? 0 : 0.016 * on,
    ] as const;
  }).filter(([, , r]) => r > 1e-4);
  const keepers = [
    [0.98, BED - 0.16],
    [1.86, BED - 0.06],
  ] as const;
  const blobAt = (x: number, y: number, k: number, grown = 1): Vec[] =>
    Array.from({ length: 14 }, (_, i): Vec => {
      const a = (i / 14) * TAU;
      const g = grown * (1 + 0.12 * libm.sin(3 * a + k * 2));
      return [x + 0.17 * g * libm.cos(a), y + 0.1 * g * libm.sin(a)];
    });
  const enlarged = group({ key: "enlarged" }, [
    ...part("papilla", [
      facets([under], HUES.dermis, { key: "body" }),
      ...tubes(
        [
          [
            [PAPILLA - 0.09, LOW],
            [PAPILLA - 0.08, BED - 0.2],
            [PAPILLA - 0.04, BED + 0.06],
            [PAPILLA, BED + 0.1],
            [PAPILLA + 0.04, BED + 0.06],
            [PAPILLA + 0.08, BED - 0.2],
            [PAPILLA + 0.09, LOW],
          ],
        ],
        0.1,
        0.024,
        blood,
        { cap: "butt", join: "round" },
      ),
    ]),
    ...part("basalLayer", [
      facets([layer(0, 1)], HUES.wall, { key: "body" }),
      soft(
        bottom.map((c) => c.loop),
        HUES.basal,
        { key: "cells" },
      ),
      dots(nucleiOf(bottom, 0.045), HUES.nucleus, { key: "nuclei" }),
    ]),
    ...part("spinyLayer", [
      facets([layer(1, 4)], thin, { key: "body" }),
      soft(
        SPINY.flatMap((r) => rowOf(r).map((c) => c.loop)),
        HUES.skin,
        { key: "cells" },
      ),
      dots(
        SPINY.flatMap((r) => nucleiOf(rowOf(r), 0.04)),
        HUES.nucleus,
        { key: "nuclei" },
      ),
    ]),
    ...part("grainyLayer", [
      facets([layer(4, 6)], darker(HUES.grainy, 0.1), { key: "body" }),
      soft(
        GRAINY.flatMap((r) => rowOf(r).map((c) => c.loop)),
        HUES.grainy,
        { key: "cells" },
      ),
      dots(grains, HUES.grain, { key: "grains" }),
    ]),
    ...part("hornyLayer", [
      facets(
        [
          [
            [INSET.left, LIVE_TOP],
            [INSET.right, LIVE_TOP],
            [INSET.right, TOP],
            [INSET.left, TOP],
          ],
        ],
        HUES.horny,
        { key: "body" },
      ),
      strokes(plates, HUES.hornyEdge, 0.009, { key: "cells", ...pen }),
    ]),
    ...part("melanocyte", [
      strokes(arms, HUES.melanocyte, 0.026, { key: "arms", ...pen }),
      dots([[...pigment, 0.085]], HUES.melanocyte, { key: "body" }),
      dots([[...pigment, 0.038]], HUES.horny, { key: "nucleus" }),
    ]),
    ...part("melanin", [dots(caps, HUES.melanin)]),
    ...part("immuneCell", [
      strokes(sentryArms, HUES.sentry, 0.022, { key: "arms", ...pen }),
      dots([[...SENTRY, 0.05]], HUES.sentry, { key: "body" }),
    ]),
    ...part("risingCell", [
      soft([followed], HUES.followed, { key: "body" }),
      ...(f.nucleus <= 0.02
        ? []
        : [
            dots([[...f.at, 0.04]], HUES.horny, {
              key: "nucleus",
              opacity: f.nucleus,
            }),
          ]),
    ]),
    ...part("looseInk", loose.length === 0 ? [] : [dots(loose, HUES.tattoo)]),
    ...part(
      "inkCells",
      held <= 0.01
        ? []
        : [
            soft(
              keepers.map(([x, y], k) => blobAt(x, y, k)),
              HUES.keeperRim,
              {
                key: "rim",
              },
            ),
            soft(
              keepers.map(([x, y], k) => blobAt(x, y, k, 0.86)),
              HUES.keeper,
              { key: "body" },
            ),
            dots(
              keepers.map(([x, y]) => [x - 0.05, y, 0.045] as const),
              HUES.keeperNucleus,
              { key: "nuclei" },
            ),
            dots(
              keepers.flatMap(([x, y], k) =>
                Array.from({ length: 11 }, (_, i) => {
                  const a = TAU * hashed(i + 11 * k, 67);
                  const g = 0.062 * hashed(i + 11 * k, 71);
                  return [
                    x + 0.055 + g * libm.cos(a),
                    y + 0.75 * g * libm.sin(a),
                    0.017,
                  ] as const;
                }),
              ),
              HUES.tattoo,
              { key: "grains" },
            ),
          ],
      held,
    ),
    ...part(
      "burnedCells",
      b.burn <= 0.01
        ? []
        : [
            facets(
              [
                [
                  [INSET.left, TOP],
                  [INSET.right, TOP],
                  ...xs
                    .toReversed()
                    .map((x): Vec => [
                      x,
                      b.burn <= 1
                        ? bedAt(x)
                        : Math.max(
                            LOW,
                            Math.min(bedAt(x), TOP - burnAt(b.burn) * K),
                          ),
                    ]),
                ],
              ],
              burnt.color,
              { key: "body", opacity: burnt.opacity },
            ),
          ],
    ),
  ]);

  // ----- What the enlarged part is of.
  const spot = { x: ACROSS - 0.045, d: EPIDERMIS / 2 } as const;
  const half = (INSET.right - INSET.left) / ENLARGED / 2;
  const [sx, sy] = at(spot.x, spot.d);
  const tall = (TOP - LOW) / ENLARGED;
  const y1 = sy + EPIDERMIS * MM * 0.5;
  const zoom = part("enlargement", [
    strokes(
      [
        [
          [sx + half, y1],
          [(sx + half + INSET.left) / 2, (y1 + TOP) / 2],
          [INSET.left, TOP],
        ],
        [
          [sx + half, y1 - tall],
          [(sx + half + INSET.left) / 2, (y1 - tall + LOW) / 2],
          [INSET.left, LOW],
        ],
      ],
      BLOOD.bar,
      0.014,
      { key: "lines", ...pen },
    ),
  ]);
  const bar = (
    x0: number,
    x1: number,
    y: number,
    says: string,
    ink: string = HUES.ink,
  ): Element[] => [
    strokes(
      [
        [
          [x0, y],
          [(x0 + x1) / 2, y],
          [x1, y],
        ],
      ],
      ink,
      0.035,
      { key: `bar ${says}` },
    ),
    text(says, {
      key: `says ${says}`,
      at: [(x0 + x1) / 2, y + 0.07],
      size: 0.2,
      fill: ink,
      align: "center",
    }),
  ];
  return {
    els: [
      block,
      enlarged,
      ...zoom,
      ...(b.scaleBar
        ? part("scaleBar", [
            ...bar(
              LEFT + 1.98 * MM,
              LEFT + 2.48 * MM,
              SURFACE - 2.3 * MM,
              "0.5 mm",
            ),
            ...bar(
              2 - 0.01 * K,
              2 + 0.01 * K,
              LOW + 0.1,
              "0.02 mm",
              mix(HUES.ink, HUES.horny, ramp(b.burn, 3.2, 3.8)),
            ),
          ])
        : []),
    ],
    anchors: {
      // Where a label to a cell with arms ends, on its body, not the tip of
      // an arm against the next cell; and to what else reaches far.
      melanocyte: pigment,
      immuneCell: SENTRY,
      nerveEndings: at(2.0, 0.21),
      hairFollicle: at(1.2, 1.4),
      pore: at(SWEAT.x + 0.02, 0),
      hairBulb: at(bulbX, bulbDown + 0.06),
      freeEndings: at(2.06, 0.1),
      surface: [1.62, TOP],
      bed: [PAPILLA, bedAt(PAPILLA)],
    },
  };
}

export const drawSkin = (b: SkinBuild): Element[] => [
  group(
    { key: "skin", trueColor: true, scaleWidth: true },
    lined(drawing(b).els, b.outline, ["block", "enlarged"], ["body"]),
  ),
];

export const SKIN_BOUNDS: readonly [number, number, number, number] = [
  LEFT - 0.1,
  SURFACE - DEEP * MM - 0.1,
  INSET.right + 0.1,
  SURFACE + 0.4,
];

// ----- The component --------------------------------------------------------------

const props = z.object({
  /** A piece of skin by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** One cell followed, from 0, made at the bottom, to 2, flaking off (RISE_STEPS). */
  rise: z.number().default(0),
  /** How deep a burn goes, from 0, none, to 4, through to the fat (BURN_STEPS). */
  burn: z.number().default(0),
  /** A tattoo, from 0, none, through 1, just done, and 2, healed, to 3, decades on (INK_STEPS). */
  ink: z.number().default(0),
  scaleBar: z.boolean().default(true),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): SkinBuild {
  if (p.rise < 0 || p.rise > LAST) {
    throw new RenderError(
      `"rise" follows one cell up the outer layer, from 0, made at the bottom, to ${LAST}, flaking off, not ${p.rise}`,
      "rise",
    );
  }
  if (p.burn < 0 || p.burn > DEEPEST) {
    throw new RenderError(
      `"burn" counts how deep a burn goes, from 0, whole skin, to ${DEEPEST}, through the dermis to the fat, not ${p.burn}`,
      "burn",
    );
  }
  if (p.ink < 0 || p.ink > OLDEST) {
    throw new RenderError(
      `"ink" takes a tattoo from 0, none, to ${OLDEST}, decades on, not ${p.ink}`,
      "ink",
    );
  }
  return {
    rise: p.rise,
    burn: p.burn,
    ink: p.ink,
    scaleBar: p.scaleBar,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const skinBuild = (given: Record<string, unknown>): SkinBuild =>
  buildOf(props.parse(given));

export const Skin = component({
  describe:
    "Skin cut down through, composed from measurements. The thin outer layer, the dermis with its vessels, nerve endings, a hair's root with its oil gland and muscle, the two kinds of sweat gland, and the fat; beside it the outer layer about twenty times larger, cell by cell, with a cell that rises from the bottom, flattens, and flakes off; a burn, as deep as it goes; and where a tattoo's ink sits.",
  props,
  presets: "asset",
  render: (p: Props) => drawSkin(buildOf(p)),
  anchors: (p: Props) => drawing(buildOf(p)).anchors,
  absent: (p: Props): Record<string, string> => {
    const drawn = drawnKeys(drawing(buildOf(p)).els);
    const why: Record<string, string> = {
      burned: `the skin is whole: give "burn": 1 or more`,
      burnedCells: `the skin is whole: give "burn": 1 or more`,
      blister: `there is none but in a burn into the dermis's top: give "burn": 2`,
      ink: `there is no tattoo: give "ink": 1 or more`,
      looseInk: `it is there only until the tattoo heals: give "ink": 1`,
      inkCells: `no cell holds ink yet: give "ink": 2 or 3`,
      scaleBar: `it is left out: give "scaleBar": true`,
    };
    return Object.fromEntries(
      Object.entries(why).filter(([k]) => !drawn.has(k)),
    );
  },
  bounds: () => SKIN_BOUNDS,
});
