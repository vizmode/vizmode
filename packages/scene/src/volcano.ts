/**
 * How a volcano erupts (notebooks/assets.md, "How a volcano erupts"): one
 * cut open, from its magma to the layers it is built of; the gas that
 * drives it; runny magma beside sticky; what makes the difference; four
 * volcanoes to one scale; what comes out and how far it goes; what is
 * watched; a large eruption and the weather; and what to do.
 *
 * One number, the step, moves the magma, its bubbles, what comes out and
 * the new layer together (`cutOpen`), for both kinds of magma. How many
 * bubbles there are at a depth, and how thick a magma is, are worked out
 * from published formulas. Nothing flashes: what glows keeps its color.
 */

import { lined, part } from "./cell-draw.ts";
import { dots, facets } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, box, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import {
  arrow,
  comes,
  fill,
  head,
  into,
  listed,
  pen,
  saidAt,
  small,
  titles,
} from "./plates.ts";
import { drawnKeys } from "./unseen.ts";
import { PROFILES } from "./volcano-shapes.ts";

export const VOLCANO_VIEWS = [
  "inside",
  "gas",
  "kinds",
  "sticky",
  "shapes",
  "reach",
  "watch",
  "cooling",
  "act",
] as const;
export type VolcanoView = (typeof VOLCANO_VIEWS)[number];
export const LAST: Readonly<Record<VolcanoView, number>> = {
  inside: 3,
  gas: 3,
  kinds: 2,
  sticky: 4,
  shapes: 3,
  reach: 3,
  watch: 2,
  cooling: 2,
  act: 2,
};
export interface VolcanoBuild {
  readonly shows: VolcanoView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- Colors and words -------------------------------------------------------------------------------------------

export const HUE = {
  said: "#8a8f98",
  line: "#7b8490",
  rock: "#c3b29a",
  lavaRock: "#86716a",
  lavaRockToo: "#9a857c",
  ashRock: "#d9cdb8",
  plug: "#6e5c56",
  melt: "#d8432b",
  crystal: "#f0dcc8",
  gas: "#fbeecb",
  ash: "#8d9098",
  ashLight: "#b4b7bd",
  hotFlow: "#b0603f",
  mud: "#8b6b3d",
  drink: "#8cc0dd",
  glass: "#64808f",
  cap: "#a9865c",
  sun: "#e0a63a",
  mist: "#e6dcb0",
  air: "#d3e4ec",
  earth: "#6b9c86",
  cool: "#2f7fc4",
  works: "#2f8a6b",
  fools: "#7a62c8",
  urgent: "#c22f45",
  onUrgent: "#ffffff",
  plea: "#e0455a",
  card: "#f3f1ec",
  cardRim: "#d8d4ca",
  person: "#4f7f9c",
  house: "#a9865c",
} as const;
const BEHIND = { container: false } as const;
type Box = readonly [x0: number, y0: number, x1: number, y1: number];

/** Said under a picture of an eruption. */
export const LEAVE =
  "Told to leave because of a volcano? Leave at once. In danger now: call your local emergency number.";
export const UP =
  "In a valley below a volcano, and a mudflow may be coming? Go up to high ground at once.";
const plea = (key: string, says: string, y: number): Element =>
  word(key, says, [-7.45, y], 0.27, "left", HUE.plea);
/** A number from 0 to 1 that looks like chance and is the same each time. */
const chance = (i: number, of: number): number => {
  const n = (i + 1) * of;
  return n - Math.floor(n);
};
/** Steps that spread dots evenly over a plane, one each way. */
const GOLD = 0.7548776662;
const SILVER = 0.569840291;
/** The same along a line. */
const ALONG = 0.6180339887;

// ----- Magma, worked out ------------------------------------------------------------------------------------------

/** What a liquid rock is made of, in parts of 100 by weight, how hot it is in degrees Celsius, and the water in it. */
export interface Melt {
  readonly oxides: Readonly<Record<keyof typeof MOLAR, number>>;
  readonly celsius: number;
  readonly water: number;
}
const MOLAR = {
  SiO2: 60.084,
  TiO2: 79.866,
  Al2O3: 101.961,
  FeO: 71.844,
  MnO: 70.937,
  MgO: 40.304,
  CaO: 56.077,
  Na2O: 61.979,
  K2O: 94.196,
  P2O5: 141.945,
} as const;
const WATER = 18.015;
/** Glass of lava from Kīlauea's long eruption (sample 1261), its heat by its magnesium, and the water its magma brings; and the melt of Mount St. Helens on May 18, 1980, kept in a crystal (sample KC518PFB 33A2). */
export const KILAUEA: Melt = {
  oxides: {
    SiO2: 50.91,
    TiO2: 2.75,
    Al2O3: 13.59,
    FeO: 11.27,
    MnO: 0.2,
    MgO: 6.56,
    CaO: 11.15,
    Na2O: 2.6,
    K2O: 0.46,
    P2O5: 0.23,
  },
  celsius: 1146,
  water: 0.32,
};
export const HELENS: Melt = {
  oxides: {
    SiO2: 68.48,
    TiO2: 0.37,
    Al2O3: 12.84,
    FeO: 2.18,
    MnO: 0.06,
    MgO: 0.63,
    CaO: 1.74,
    Na2O: 6.36,
    K2O: 1.89,
    P2O5: 0.16,
  },
  celsius: 930,
  water: 4.6,
};
/** How much of a melt is silica, its water left out. */
export const silicaOf = ({ oxides }: Melt): number =>
  (100 * oxides.SiO2) / Object.values(oxides).reduce((a, b) => a + b, 0);
/** How thick a melt is, as the power of ten of its viscosity in pascal seconds (Giordano and others 2008). */
export function thickness({ oxides, celsius, water }: Melt): number {
  const keys = Object.keys(MOLAR) as (keyof typeof MOLAR)[];
  const sum = keys.reduce((a, k) => a + oxides[k], 0);
  const mol = keys.map((k) => ((oxides[k] / sum) * (100 - water)) / MOLAR[k]);
  const all = mol.reduce((a, b) => a + b, 0) + water / WATER;
  const [si, ti, al, fe, mn, mg, ca, na, k, p] = mol.map(
    (m) => (100 * m) / all,
  ) as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const v = (100 * water) / WATER / all;
  const ta = ti + al;
  const fm = fe + mn + mg;
  const nk = na + k;
  const ln = libm.log(1 + v);
  const b =
    159.6 * (si + ti) -
    173.3 * al +
    72.1 * (fe + mn + p) +
    75.7 * mg -
    39.0 * ca -
    84.1 * (na + v) +
    141.5 * (v + ln) -
    2.43 * (si + ti) * fm -
    0.91 * (si + ta + p) * (nk + v) +
    17.6 * al * nk;
  const c =
    2.75 * si +
    15.7 * ta +
    8.3 * fm +
    10.2 * ca -
    12.3 * nk -
    99.5 * ln +
    0.3 * (al + fm + ca - p) * (nk + v);
  return -4.55 + b / (celsius + 273.15 - c);
}
/** How many times as thick as Kīlauea's, as a power of ten. */
export const thicker = (m: Melt): number => thickness(m) - thickness(KILAUEA);

const GAS_CONSTANT = 8.314;
/** The weight of rock above, in megapascals. */
export const pressureAt = (km: number): number => 0.1 + 2500 * 9.81 * km * 1e-3;
/** How much water such a melt can hold, in parts of 100 by weight (Liu and others 2005). */
export function holds(mpa: number, celsius: number): number {
  const root = Math.sqrt(mpa);
  return (
    (354.94 * root + 9.623 * mpa - 1.5223 * mpa * root) / (celsius + 273.15) +
    0.0012439 * mpa * root
  );
}
/** How much of rising magma is bubbles at a depth, and how many times as much room it takes as deep down. */
export function bubblesAt(
  km: number,
  { water, celsius }: Pick<Melt, "water" | "celsius"> = HELENS,
): { readonly share: number; readonly room: number } {
  const mpa = pressureAt(km);
  const out = Math.max(0, water - holds(mpa, celsius)) / 100;
  const steam =
    (out * GAS_CONSTANT * (celsius + 273.15)) / (mpa * 1e6 * WATER * 1e-3);
  const liquid = (1 - out) / 2350;
  return { share: steam / (steam + liquid), room: (steam + liquid) * 2350 };
}

// ----- A volcano cut open -----------------------------------------------------------------------------------------

type Magma = "sticky" | "runny";
interface Cut {
  readonly at: Vec;
  readonly k: number;
  readonly magma: Magma;
  /** How deep the block of rock goes, and where the chamber is in it. */
  readonly deep: number;
  readonly chamber: number;
}
const MOUNT = {
  sticky: { wide: 3.0, high: 1.75, crater: 0.27, bowl: 0.2, pipe: 0.11 },
  runny: { wide: 3.45, high: 0.62, crater: 0.34, bowl: 0.1, pipe: 0.1 },
} as const;
const CHAMBER = { wide: 1.55, high: 0.46 } as const;
const HALF = 3.7;
/** How high the mountain is at a distance from its middle; `size` is how grown it is. */
export function slope(magma: Magma, u: number, size = 1): number {
  const m = MOUNT[magma];
  const out = Math.min(1, Math.abs(u) / (m.wide * size));
  return (
    m.high *
    size *
    (magma === "sticky" ? libm.pow(1 - out, 1.5) : 1 - out * out)
  );
}
/** The same with the crater in its top. */
function topOf(magma: Magma, u: number, size: number): number {
  const m = MOUNT[magma];
  const a = Math.abs(u) / m.crater;
  return a >= 1
    ? slope(magma, u, size)
    : slope(magma, m.crater, size) - m.bowl * (1 - a * a);
}
/** How far up the magma is, from its chamber at 0 to the vent at 1. */
export const risenAt = (step: number): number =>
  0.72 * into(step, 1) + 0.28 * into(step, 2) - 0.45 * into(step, 3);
interface Pieces {
  readonly below: Element[];
  readonly layers: Element[];
  readonly chamber: Element[];
  readonly pipe: Element[];
  readonly out: Element[];
  /** Places for labels. */
  readonly p: (u: number, v: number) => Vec;
  readonly vent: Vec;
}
function cutOpen(c: Cut, step: number): Pieces {
  const { magma, at, k } = c;
  const m = MOUNT[magma];
  const p = (u: number, v: number): Vec => [at[0] + u * k, at[1] + v * k];
  const outOf = into(step, 2);
  const after = into(step, 3);
  const grown = 1 + 0.07 * after;
  const shell = (size: number, crater: boolean): Vec[] => {
    const w = m.wide * size;
    return Array.from({ length: 121 }, (_, i) => {
      const u = lerp(-w, w, i / 120);
      return p(
        u,
        crater
          ? topOf(magma, u, size)
          : Math.min(slope(magma, u, size), topOf(magma, u, 1)),
      );
    });
  };
  const sizes = [1, 0.87, 0.74, 0.61, 0.48, 0.35];
  const ventV = topOf(magma, 0, grown);
  const floorV = c.chamber + CHAMBER.high * 0.9;
  const level = lerp(floorV, ventV, risenAt(step));
  const pipeOf = (v0: number, v1: number): Vec[] => {
    const flare = (v: number): number =>
      m.pipe *
      (1 +
        0.5 * clamp((v - ventV + 0.3) / 0.3) +
        0.8 * clamp(1 - (v - floorV) / 0.35));
    const vs = Array.from({ length: 17 }, (_, i) => lerp(v0, v1, i / 16));
    return [
      ...vs.map((v) => p(-flare(v), v)),
      ...vs.toReversed().map((v) => p(flare(v), v)),
    ];
  };
  // Crystals fill most of the chamber; the liquid gathers at its top.
  const across = 0.2;
  const crystals: Vec[][] = [];
  for (let row = -3; row <= 3; row++) {
    for (let col = -9; col <= 9; col++) {
      const u = (col + (row % 2 === 0 ? 0 : 0.5)) * across;
      const v = row * across * 0.866;
      const r = across * 0.5;
      const edge =
        ((Math.abs(u) + r) / CHAMBER.wide) *
          ((Math.abs(u) + r) / CHAMBER.wide) +
        ((Math.abs(v) + r * 0.8) / CHAMBER.high) *
          ((Math.abs(v) + r * 0.8) / CHAMBER.high);
      if (edge > 1 || v > CHAMBER.high * 0.52) {
        continue;
      }
      const turn = chance(row * 31 + col + 400, GOLD) * 1.05;
      crystals.push(
        Array.from({ length: 6 }, (_, i) => {
          const a = turn + (i * Math.PI) / 3;
          const long =
            r * (0.9 + 0.2 * chance(row * 31 + col * 7 + i + 400, SILVER));
          return p(u + long * libm.cos(a), c.chamber + v + long * libm.sin(a));
        }),
      );
    }
  }
  const bubbles = Array.from({ length: 26 }, (_, i) => {
    const h = (i + 0.5) / 26;
    const v = lerp(floorV + 0.15, ventV - 0.05, h);
    const r =
      (magma === "sticky" ? 0.018 + 0.062 * h * h : 0.014 + 0.034 * h * h) *
      clamp((level - v) / 0.18);
    const side = (chance(i, ALONG) - 0.5) * 1.3 * (m.pipe - r * 0.6);
    return [...p(side, v), r * k] as const;
  }).filter((b) => b[2] > 1e-4);
  return {
    p,
    vent: p(0, ventV),
    below: [
      fill(
        "rockGround",
        [box(at[0] - HALF * k, at[1] - c.deep * k, at[0] + HALF * k, at[1])],
        HUE.rock,
      ),
    ],
    layers: [
      ...(after > 0.01
        ? [
            fill(
              "newest",
              [shell(grown, true)],
              magma === "sticky" ? HUE.ashLight : HUE.plug,
            ),
          ]
        : []),
      ...sizes.map((size, i) =>
        fill(
          `old${i}`,
          [shell(size, i === 0)],
          magma === "sticky"
            ? i % 2 === 0
              ? HUE.ashRock
              : HUE.lavaRock
            : i % 2 === 0
              ? HUE.lavaRock
              : HUE.lavaRockToo,
        ),
      ),
    ],
    chamber: [
      fill(
        "hotLiquid",
        [
          Array.from({ length: 72 }, (_, i) => {
            const a = (i * Math.PI) / 36;
            return p(
              CHAMBER.wide * libm.cos(a),
              c.chamber + CHAMBER.high * libm.sin(a),
            );
          }),
        ],
        HUE.melt,
      ),
      fill("crystals", crystals, HUE.crystal),
    ],
    pipe: [
      fill("hardened", [pipeOf(floorV, ventV)], HUE.plug),
      ...(level > floorV + 0.02
        ? [fill("rising", [pipeOf(floorV, level)], HUE.melt)]
        : []),
      ...(bubbles.length > 0
        ? [dots(bubbles, HUE.gas, { key: "bubbles", ...BEHIND })]
        : []),
    ],
    out:
      outOf < 0.01
        ? []
        : magma === "sticky"
          ? thrown(p, k, ventV, outOf, after)
          : flowing(p, k, ventV, outOf, after),
  };
}
const faded = (
  key: string,
  els: readonly Element[],
  after: number,
): Element[] => part(key, els, 1 - after);
/** Ash in a column that spreads with the wind, and a hot flow down one side. */
function thrown(
  p: (u: number, v: number) => Vec,
  k: number,
  from: number,
  g: number,
  after: number,
): Element[] {
  const puff = (i: number, n: number): readonly [number, number, number] => {
    const h = (i + 0.5) / n;
    const grow = clamp((g * 1.25 - h) / 0.25);
    if (h < 0.36) {
      const up = h / 0.36;
      const wide = 0.1 + 0.3 * up;
      return [
        ...p(
          (chance(i, GOLD) - 0.5) * 2 * wide + 0.1 * up,
          from + 0.04 + up * 1.31,
        ),
        (0.13 + 0.2 * up) * k * grow,
      ];
    }
    // Out from the top of the column, farther with the wind than against it.
    const along = (h - 0.36) / 0.64;
    const wind = i % 3 === 0 ? -0.95 : 2.7;
    return [
      ...p(0.1 + wind * along, from + 1.42 + 0.2 * (chance(i, SILVER) - 0.5)),
      (0.24 + 0.1 * chance(i, SILVER)) * k * grow,
    ];
  };
  const puffs = Array.from({ length: 64 }, (_, i) => puff(i, 64)).filter(
    (q) => q[2] > 1e-3,
  );
  const down = Array.from({ length: 44 }, (_, i) => {
    const h = (i + 0.5) / 44;
    const u = -lerp(MOUNT.sticky.crater, MOUNT.sticky.wide * 1.12, h);
    const r = (0.08 + 0.15 * h) * clamp((g * 1.25 - h) / 0.25);
    return [
      ...p(u, slope("sticky", u) + r * (0.5 + 0.7 * chance(i, GOLD))),
      r * k,
    ] as const;
  }).filter((q) => q[2] > 1e-3);
  const falls = Array.from(
    { length: 34 },
    (_, i): readonly [number, number, number] => {
      const u = lerp(0.9, 3.3, chance(i, GOLD));
      return [
        ...p(u, lerp(slope("sticky", u) + 0.1, from + 1.15, chance(i, SILVER))),
        0.022 * k * clamp((g - 0.6) / 0.4),
      ];
    },
  ).filter((q) => q[2] > 1e-3);
  return faded(
    "thrownOut",
    [
      ...(falls.length > 0
        ? [dots(falls, HUE.ash, { key: "ashFalls", ...BEHIND })]
        : []),
      ...(puffs.length > 0
        ? [
            dots(puffs, HUE.ash, { key: "ashCloud", ...BEHIND }),
            dots(
              puffs.map(([x, y, r]) => [x + r * 0.16, y + r * 0.2, r * 0.66]),
              HUE.ashLight,
              { key: "ashBright", ...BEHIND },
            ),
          ]
        : []),
      ...(down.length > 0
        ? [dots(down, HUE.hotFlow, { key: "hotAsh", ...BEHIND })]
        : []),
    ],
    after,
  );
}
/** Lava in a fountain, and running down both sides; it stays where it stops. */
function flowing(
  p: (u: number, v: number) => Vec,
  k: number,
  from: number,
  g: number,
  after: number,
): Element[] {
  const rim = MOUNT.runny.crater;
  const sheet = (side: 1 | -1, far: number): Vec[] => {
    const us = Array.from({ length: 41 }, (_, i) =>
      lerp(0, rim + (far - rim) * g, i / 40),
    );
    const thick = (i: number): number =>
      0.075 * Math.min(1, (40 - i) / 14) * clamp(g * 4);
    const on = (u: number): number => topOf("runny", u, 1);
    return [
      ...us.map((u) => p(side * u, on(u) - 0.01)),
      ...us.map((u, i) => p(side * u, on(u) + thick(i))).toReversed(),
    ];
  };
  const sheets = [sheet(1, 2.9), sheet(-1, 2.1)];
  const arcs = Array.from({ length: 9 }, (_, i): Vec[] => {
    const lean = (i - 4) / 4;
    const high = (1.05 - 0.45 * Math.abs(lean)) * g;
    return Array.from({ length: 15 }, (_, j) => {
      const s = (j / 14) * 1.7;
      return p(lean * 0.42 * s * g, from + 0.04 + high * (2 * s - s * s));
    });
  });
  return [
    fill("lavaRuns", sheets, HUE.melt),
    ...(after > 0.01
      ? part("lavaCools", [fill("cooled", sheets, HUE.plug)], after)
      : []),
    ...faded("fountain", [pen(arcs, HUE.melt, 0.055 * k, "lavaArcs")], after),
  ];
}

// ----- Cut open ---------------------------------------------------------------------------------------------------

export const INSIDE_SAID = [
  "Quiet. Magma, which is molten rock, waits some kilometers down.",
  "It rises. The weight on it is less, and the gas in it comes out as bubbles.",
  "It erupts. The bubbles tear the magma into ash, and the hot gas carries it up.",
  "It stops. A new layer lies on the old ones: this is how the mountain was built.",
] as const;
const FIRST: Cut = {
  at: [-3.3, -0.85],
  k: 1.05,
  magma: "sticky",
  deep: 2.0,
  chamber: -1.4,
};
const NAMES_X = 1.55;
function inside({ step: t }: VolcanoBuild): Element[] {
  const c = cutOpen(FIRST, t);
  const label = (
    key: string,
    name: string,
    says: readonly string[],
    y: number,
    to: Vec,
    plain = 1,
  ): Element[] =>
    part(
      key,
      [
        pen([[to, [NAMES_X - 0.15, y + 0.1]]], HUE.line, 0.03, "leads"),
        head(name, [NAMES_X, y]),
        ...small("says", says, [NAMES_X, y - 0.36]),
      ],
      plain,
    );
  return [
    ...part("rockBelow", c.below),
    ...part("oldLayers", c.layers),
    ...part("magmaChamber", c.chamber),
    ...part("magmaPipe", c.pipe),
    ...part("comesOut", c.out),
    ...label(
      "ashAndGas",
      "Ash and hot gas",
      [
        "Ash isn't burnt: it is magma torn to bits of glass.",
        "Brown: a hot flow of ash, gas and rock.",
      ],
      2.68,
      c.p(2.5, topOf("sticky", 0, 1) + 1.45),
      comes(t, 2) * (1 - comes(t, 3)),
    ),
    ...label(
      "craterNamed",
      "Crater, and vent",
      ["The bowl at the top, and the opening in it."],
      1.46,
      c.p(0.2, topOf("sticky", 0.2, 1)),
    ),
    ...label(
      "layersNamed",
      "Layers",
      ["Ash (pale) and lava (dark) of older eruptions."],
      0.62,
      c.p(1.05, slope("sticky", 1.05) - 0.12),
    ),
    ...label(
      "pipeNamed",
      "Conduit",
      ["The pipe the magma comes up by; dark, it has set."],
      -0.28,
      c.p(0.05, -0.2),
    ),
    ...label(
      "chamberNamed",
      "Magma chamber",
      [
        "Not a lake of fire: mostly crystals (pale), with",
        "hot liquid (red) between them. At Mount St. Helens",
        "it is about 7 to 10 km down, far deeper than drawn.",
      ],
      -1.18,
      c.p(1.25, FIRST.chamber + 0.1),
    ),
    plea("leaveNow", LEAVE, -3.31),
    ...titles("A volcano cut open", INSIDE_SAID[saidAt(t)]!),
  ];
}

// ----- The gas ----------------------------------------------------------------------------------------------------

export const GAS_SAID = [
  "Under great weight, the water in magma stays dissolved, like the gas in a capped bottle.",
  "As magma rises the weight is less, and the water comes out as bubbles of steam.",
  "The higher it is the more they swell, and they push the magma up faster.",
  "Near the top it is mostly bubbles, and bursts into ash.",
] as const;
/** The magma's pipe in Mount St. Helens, its depths to scale. */
export const PIPE = {
  x0: -2.15,
  x1: -0.55,
  top: 2.3,
  perKm: 0.6,
  deep: 8,
} as const;
const yOf = (km: number): number => PIPE.top - km * PIPE.perKm;
/** Where three quarters of the magma is bubbles, in km, which is about when it breaks up. */
export const BREAKS = 0.6;
/** How high the magma's top is at each step, in km down. */
export const TOPS = [6.2, 3, 1.4, 0] as const;
export const topKm = (step: number): number => {
  const i = Math.min(TOPS.length - 2, Math.floor(step));
  return lerp(TOPS[i]!, TOPS[i + 1]!, into(step, i + 1));
};
/** The bubbles in the pipe: their share of the picture at a depth is their share of the magma there. */
export const CELL = 0.2;
export function froth(top: number): (readonly [number, number, number])[] {
  const out: (readonly [number, number, number])[] = [];
  const columns = Math.round((PIPE.x1 - PIPE.x0) / CELL);
  const rows = Math.floor((yOf(BREAKS) - yOf(PIPE.deep)) / CELL);
  for (let j = 0; j < rows; j++) {
    const y = yOf(PIPE.deep) + (j + 0.5) * CELL;
    const km = (PIPE.top - y) / PIPE.perKm;
    const r =
      CELL *
      Math.sqrt(bubblesAt(km).share / Math.PI) *
      clamp((yOf(top) - y) / CELL);
    if (r < 0.004) {
      continue;
    }
    const loose = Math.max(0, CELL / 2 - r) * 0.8;
    for (let i = 0; i < columns; i++) {
      const n = j * 17 + i;
      out.push([
        PIPE.x0 + (i + 0.5) * CELL + (chance(n, GOLD) * 2 - 1) * loose,
        y + (chance(n, SILVER) * 2 - 1) * loose,
        r,
      ]);
    }
  }
  return out;
}
function bottle(t: number): Element[] {
  const [x, y] = [-5.55, -0.35];
  const open = into(t, 1);
  const at = (ls: readonly Vec[]): Vec[] =>
    ls.map(([u, v]): Vec => [x + u, y + v]);
  const wall: Vec[] = at([
    [-0.27, 2.45],
    [-0.27, 1.75],
    [-0.62, 1.25],
    [-0.62, 0.08],
    [-0.5, 0],
    [0.5, 0],
    [0.62, 0.08],
    [0.62, 1.25],
    [0.27, 1.75],
    [0.27, 2.45],
  ]);
  const fizz = Array.from({ length: 34 }, (_, i) => {
    const h = chance(i, GOLD);
    const wide = h < 0.68 ? 0.5 : lerp(0.44, 0.16, (h - 0.68) / 0.32);
    return [
      x + (chance(i, SILVER) * 2 - 1) * wide,
      y + 0.12 + h * 1.75,
      (0.025 + 0.055 * h) * clamp(open * 1.5 - 0.5 * h),
    ] as const;
  }).filter((b) => b[2] > 1e-3);
  return [
    fill(
      "drink",
      [
        at([
          [-0.27, 2.05],
          [-0.27, 1.75],
          [-0.62, 1.25],
          [-0.62, 0.08],
          [-0.5, 0],
          [0.5, 0],
          [0.62, 0.08],
          [0.62, 1.25],
          [0.27, 1.75],
          [0.27, 2.05],
        ]),
      ],
      HUE.drink,
    ),
    ...(fizz.length > 0
      ? [dots(fizz, HUE.gas, { key: "fizz", ...BEHIND })]
      : []),
    pen([wall], HUE.glass, 0.05, "bottleGlass"),
    fill(
      "bottleCap",
      [
        box(
          x - 0.33 + 0.95 * open,
          y + 2.42 - 0.35 * open,
          x + 0.33 + 0.95 * open,
          y + 2.62 - 0.35 * open,
        ),
      ],
      HUE.cap,
    ),
  ];
}
function gas({ step: t }: VolcanoBuild): Element[] {
  const top = topKm(t);
  const bursts = into(t, 3);
  const bubbles = froth(top);
  const X = 0.8;
  const reads = [
    {
      key: "allDissolved",
      n: 0,
      km: 8,
      y: -1.02,
      name: "8 km down: no bubbles",
      says: [
        `All the water is dissolved, ${HELENS.water} parts in 100 by weight.`,
      ],
    },
    {
      key: "aFifth",
      n: 1,
      km: 3,
      y: 0.13,
      name: "3 km: a fifth of it is bubbles",
      says: ["Less weight, so the liquid can hold less water."],
    },
    {
      key: "aHalf",
      n: 2,
      km: 1.4,
      y: 1.28,
      name: "1.4 km: half",
      says: ["The same steam takes more room with less weight on it."],
    },
    {
      key: "tornApart",
      n: 3,
      km: BREAKS,
      y: 2.42,
      name: "About 600 m: three quarters, and it bursts",
      says: ["Bits of it fly out with the steam. That is ash."],
    },
  ] as const;
  return [
    ...part("sodaBottle", bottle(t)),
    ...part("bottleWords", [
      ...small(
        "says",
        [
          "Capped, a soda keeps its gas",
          "in it, unseen. Open it: the",
          "pressure drops, and bubbles",
          "come. Magma does the same,",
          "and its gas is mostly steam.",
        ],
        [-7.45, -0.85],
      ),
    ]),
    ...part("pipeRock", [
      fill(
        "rockGround",
        [box(PIPE.x0 - 0.5, yOf(PIPE.deep), PIPE.x1 + 0.5, PIPE.top)],
        HUE.rock,
      ),
      fill(
        "hardened",
        [box(PIPE.x0, yOf(PIPE.deep), PIPE.x1, PIPE.top)],
        HUE.plug,
      ),
      ...[0, 2, 4, 6, 8].map((km) =>
        word(
          `deep${km}`,
          km === 0 ? "0" : `${km} km`,
          [PIPE.x0 - 0.6, yOf(km) - (km === 0 ? 0.16 : 0.08)],
          0.25,
          "right",
        ),
      ),
    ]),
    ...part("magmaFroth", [
      fill(
        "rising",
        [box(PIPE.x0, yOf(PIPE.deep), PIPE.x1, yOf(Math.max(top, BREAKS)))],
        HUE.melt,
      ),
      ...(bubbles.length > 0
        ? [dots(bubbles, HUE.gas, { key: "bubbles", ...BEHIND })]
        : []),
    ]),
    ...part(
      "ashBits",
      [
        fill("steam", [box(PIPE.x0, yOf(BREAKS), PIPE.x1, PIPE.top)], HUE.gas),
        dots(
          Array.from({ length: 90 }, (_, i) => {
            const h = chance(i, GOLD);
            return [
              lerp(PIPE.x0 + 0.06, PIPE.x1 - 0.06, chance(i, SILVER)),
              lerp(yOf(BREAKS) + 0.04, PIPE.top + 0.5 * bursts, h),
              0.02 + 0.018 * chance(i, 0.27),
            ] as const;
          }),
          HUE.ash,
          { key: "bits", ...BEHIND },
        ),
      ],
      bursts,
    ),
    ...reads.flatMap(({ key, n, km, y, name, says }) =>
      part(
        key,
        [
          pen(
            [
              [
                [PIPE.x1, yOf(km) + (km === 8 ? 0.06 : 0)],
                [X - 0.15, y + 0.1],
              ],
            ],
            HUE.line,
            0.03,
            "leads",
          ),
          head(name, [X, y]),
          ...small("says", says, [X, y - 0.36]),
        ],
        comes(t, n),
      ),
    ),
    ...part("littleGas", [
      head("Kīlauea, in Hawaii, has far less gas", [X, -1.94]),
      ...small(
        "says",
        [
          `${KILAUEA.water} parts of water in 100, nearly all of it kept in until`,
          "the last 150 m. It slips out of the thin lava, which flows.",
        ],
        [X, -2.3],
      ),
    ]),
    word(
      "workedOut",
      "For the magma of Mount St. Helens in 1980. The bubbles are worked out from how much water such magma can hold.",
      [-7.45, -3.25],
      0.25,
      "left",
      HUE.said,
    ),
    ...titles("Why it erupts: the gas", GAS_SAID[saidAt(t)]!),
  ];
}

// ----- Runny and sticky, side by side -----------------------------------------------------------------------------

export const KINDS_SAID = [
  "Two volcanoes, and one difference: how easily their magma flows.",
  "In both it rises, and the gas in it makes bubbles.",
  "Runny, the gas gets out and lava flows. Sticky, it can't get out, and bursts.",
] as const;
const RUNNY: Cut = {
  at: [-3.87, -0.2],
  k: 0.92,
  magma: "runny",
  deep: 1.35,
  chamber: -0.82,
};
const STICKY: Cut = { ...RUNNY, at: [3.88, -0.2], magma: "sticky" };
/** So many times, in round words. */
const times = (power: number): string => {
  const n = libm.pow(10, power);
  const unit = libm.pow(10, Math.floor(power));
  return (Math.round(n / unit) * unit).toLocaleString("en-US", {
    maximumFractionDigits: 0,
  });
};
function kinds({ step: t }: VolcanoBuild): Element[] {
  const side = (key: string, c: Cut): Element[] => {
    const x = cutOpen(c, t);
    return part(key, [
      ...x.below,
      group({ key: "layersHere" }, x.layers),
      ...x.chamber,
      ...x.pipe,
      ...x.out,
    ]);
  };
  const row = (m: Melt): string =>
    `${Math.round(silicaOf(m))} parts of silica in 100, ${m.celsius.toLocaleString("en-US")} °C, ${m.water} parts of water.`;
  return [
    ...side("hawaiiKind", RUNNY),
    ...side("helensKind", STICKY),
    ...part("runnySays", [
      head("Runny: Kīlauea, Hawaii", [-7.25, -1.84]),
      ...small(
        "says",
        [
          row(KILAUEA),
          "The gas slips out. Lava leaps up in a fountain, and runs",
          "for kilometers in thin sheets, which build a low, wide",
          "mountain. From 1983 to 2018 it erupted nearly all the time.",
        ],
        [-7.25, -2.2],
      ),
    ]),
    ...part("stickySays", [
      head("Sticky: Mount St. Helens", [0.48, -1.84]),
      ...small(
        "says",
        [
          row(HELENS),
          `Deep down about ${times(thicker(HELENS))} times as thick as Kīlauea's, and far`,
          "thicker once its gas has left. In 1980 it threw out ash for",
          "nine hours, more than 24 km high.",
        ],
        [0.48, -2.2],
      ),
    ]),
    ...titles("Lava that flows, ash that is thrown", KINDS_SAID[saidAt(t)]!),
  ];
}

// ----- What makes magma sticky ------------------------------------------------------------------------------------

/** From Kīlauea's magma to that of Mount St. Helens, one thing changed at a time. */
export const CHANGES: readonly {
  readonly key: string;
  readonly name: string;
  readonly says: string;
  readonly melt: Melt;
}[] = [
  {
    key: "asKilauea",
    name: "Kīlauea's magma",
    says: "51 parts of silica, 1,146 °C, 0.3 of water.",
    melt: KILAUEA,
  },
  {
    key: "moreSilica",
    name: "More silica",
    says: "72 parts. Silica links up into chains.",
    melt: { ...KILAUEA, oxides: HELENS.oxides },
  },
  {
    key: "lessHeat",
    name: "And cooler",
    says: "930 °C. Cold syrup is thicker too.",
    melt: { ...HELENS, water: KILAUEA.water },
  },
  {
    key: "wetMagma",
    name: "And water dissolved in it",
    says: "4.6 parts (blue). It thins the magma.",
    melt: HELENS,
  },
  {
    key: "gasLeaves",
    name: "Then the water leaves",
    says: "As bubbles. 0.1 is left, as near the top.",
    melt: { ...HELENS, water: 0.1 },
  },
];
export const STICKY_SAID = [
  "Silica, heat and water decide. Start with the runny magma of Kīlauea.",
  "Silica is what most rock is made of. More of it makes magma much thicker.",
  "Less heat makes it thicker again.",
  "Water dissolved in it makes it runnier: that is Mount St. Helens, deep down.",
  "But near the top the water comes out as steam. What is left hardly flows, and the steam is trapped.",
] as const;
export const BARS = { x0: -1.15, per: 1.5, y: 2.2, each: 0.9 } as const;
function sticky({ step: t }: VolcanoBuild): Element[] {
  const foot = BARS.y - CHANGES.length * BARS.each + 0.32;
  return [
    ...part("thickScale", [
      pen(
        Array.from({ length: 6 }, (_, i): Vec[] => [
          [BARS.x0 + i * BARS.per, 2.62],
          [BARS.x0 + i * BARS.per, foot],
        ]),
        HUE.line,
        0.02,
        "marks",
      ),
      ...["the same", "10 times", "100", "1,000", "10,000", "100,000"].map(
        (says, i) =>
          word(
            `mark${i}`,
            says,
            [BARS.x0 + i * BARS.per, foot - 0.34],
            0.25,
            "center",
          ),
      ),
      word(
        "asThick",
        "How many times as thick as Kīlauea's. Each line is ten times the one before.",
        [7.45, foot - 0.7],
        0.25,
        "right",
        HUE.said,
      ),
    ]),
    ...CHANGES.flatMap(({ key, name, says, melt }, i) => {
      const y = BARS.y - i * BARS.each;
      const long =
        Math.max(0.06, thicker(melt) * BARS.per) * (i === 0 ? 1 : into(t, i));
      return part(
        key,
        [
          fill(
            "thickBar",
            [box(BARS.x0, y - 0.3, BARS.x0 + Math.max(0.06, long), y + 0.16)],
            i === 3 ? HUE.drink : HUE.melt,
          ),
          head(
            i === 0 ? name : `${name}: about ${times(thicker(melt))} times`,
            [-7.45, y],
          ),
          ...small("says", [says], [-7.45, y - 0.36]),
        ],
        comes(t, i),
      );
    }),
    word(
      "workedOut",
      "Worked out from what each magma is made of, for its liquid alone. Crystals in it make it thicker still.",
      [-7.45, -3.3],
      0.25,
      "left",
      HUE.said,
    ),
    ...titles("Runny or sticky: what decides", STICKY_SAID[saidAt(t)]!),
  ];
}

// ----- Four shapes to one scale -----------------------------------------------------------------------------------

/** How many kilometers a unit of the picture is. */
export const KM = 8;
export const SHAPES_SAID = [
  "A shield: runny lava, flow on flow, spread wide and low.",
  "A cone of layers: thick lava and ash pile up steeply, close to the vent.",
  "A caldera: the top fell in when the magma under it had poured out.",
  "A cinder cone: blobs of lava from one vent, often from a single eruption.",
] as const;
/** A measured cut, as a shape whose foot is at `at`. */
export function profile(
  key: keyof typeof PROFILES,
  at: Vec,
  more = 1,
  foot = Math.min(...PROFILES[key].m),
): Vec[] {
  const { km, m } = PROFILES[key];
  const u = (v: number): number => (v / KM) * more;
  return [
    [at[0] + u(km), at[1]],
    [at[0], at[1]],
    ...m.map((h, i): Vec => [
      at[0] + u((km * i) / (m.length - 1)),
      at[1] + u(Math.max(0, h - foot) / 1000),
    ]),
  ];
}
/** The lake's level in the measured heights, and its greatest depth, in meters. */
export const LAKE = 1881;
export const DEPTH = 594;
function shapes({ step: t }: VolcanoBuild): Element[] {
  const wide = (k: keyof typeof PROFILES): number => PROFILES[k].km / KM;
  const up = -0.1;
  const lakeFoot = Math.min(...PROFILES.crater.m);
  const lake = (() => {
    const { km, m } = PROFILES.crater;
    const wet = m
      .map((h, i) => [i, h] as const)
      .filter(
        ([i, h]) =>
          Math.abs(h - LAKE) < 2 && i > m.length * 0.25 && i < m.length * 0.75,
      )
      .map(([i]) => i);
    const x = (i: number): number => -2.2 + (km * i) / (m.length - 1) / KM;
    return [x(wet[0]!), x(wet.at(-1)!)] as const;
  })();
  const lakeY = up + (LAKE - lakeFoot) / 1000 / KM;
  const said = (
    key: string,
    name: string,
    says: readonly string[],
    at: Vec,
    n: number,
    more: readonly Element[],
  ): Element[] =>
    part(
      key,
      [...more, head(name, at), ...small("says", says, [at[0], at[1] - 0.38])],
      comes(t, n),
    );
  return [
    ...said(
      "shieldVolcano",
      "A shield: Mauna Loa, Hawaii",
      [
        "4,169 m above the sea, and its flanks go on 5 km down to the sea floor. The long slope at the right is Kīlauea, a shield too.",
      ],
      [-7.45, 1.45],
      0,
      [
        fill("seaLine", [box(-7.45, 1.84, 7.45, 1.9)], HUE.drink),
        fill(
          "shieldShape",
          [profile("maunaLoa", [-wide("maunaLoa") / 2, 1.9], 1, 0)],
          HUE.lavaRock,
        ),
      ],
    ),
    ...said(
      "layeredCone",
      "A cone of layers: Mount Rainier",
      [
        "4,392 m above the sea, in the",
        "state of Washington, and under",
        "ice. Mount Fuji and Mount St.",
        "Helens are of this kind.",
      ],
      [-7.45, up - 0.5],
      1,
      [fill("coneShape", [profile("rainier", [-7.3, up])], HUE.lavaRockToo)],
    ),
    ...said(
      "collapsedTop",
      "A caldera: Crater Lake",
      [
        "In Oregon. About 7,700 years ago",
        "a high volcano erupted so much",
        "that its top sank in. The basin is",
        "8 to 10 km across; the lake in it is",
        "up to 594 m deep.",
      ],
      [-2.4, up - 0.5],
      2,
      [
        fill("basinShape", [profile("crater", [-2.2, up])], HUE.lavaRockToo),
        fill(
          "lake",
          [
            [
              [lake[0], lakeY],
              [lake[0] + 0.3, lakeY - DEPTH / 1000 / KM],
              [lake[1] - 0.3, lakeY - DEPTH / 1000 / KM],
              [lake[1], lakeY],
            ],
          ],
          HUE.cool,
        ),
      ],
    ),
    ...said(
      "cinderCone",
      "A cinder cone: Sunset Crater",
      [
        "In Arizona. At this scale it is the",
        "speck on the left; beside it, ten",
        "times larger. It grew in about the",
        "year 1085.",
      ],
      [2.65, up - 0.5],
      3,
      [
        fill("speckShape", [profile("sunset", [2.75, up])], HUE.lavaRock),
        fill("cinderShape", [profile("sunset", [3.7, up], 10)], HUE.lavaRock),
      ],
    ),
    ...part("sameScale", [
      pen(
        [
          [
            [-7.4, -2.85],
            [-7.4 + 10 / KM, -2.85],
          ],
        ],
        HUE.said,
        0.06,
        "tenKm",
      ),
      word("tenSays", "10 km", [-6.0, -2.94], 0.25, "left"),
      ...small(
        "says",
        [
          "Measured heights, all to one scale, up as well as across. Volcanoes are far flatter than they",
          "are mostly drawn, and than the cut ones here.",
        ],
        [-5.1, -2.94],
      ),
    ]),
    ...titles("Four shapes, to one scale", SHAPES_SAID[saidAt(t)]!),
  ];
}

// ----- What comes out ---------------------------------------------------------------------------------------------

export const REACH_SAID = [
  "Lava is the slowest. People can usually walk away from it.",
  "Flows of hot ash and gas race down the sides. They are why people are asked to leave early.",
  "Mudflows run far down the valleys, even long after an eruption.",
  "Ash goes the farthest, with the wind.",
] as const;
export const AXIS = { x0: -1.3, per: 2.62 } as const;
/** Where a distance is, each step ten times the one before. */
export const farX = (km: number): number =>
  AXIS.x0 + (libm.log(km) / Math.LN10) * AXIS.per;
export const REACHES = [
  {
    key: "lavaReach",
    name: "Lava",
    says: ["Burns and buries what it reaches."],
    km: 50,
    far: "up to tens of km",
    fast: "on gentle ground mostly under 1 km an hour",
    hue: HUE.melt,
  },
  {
    key: "hotReach",
    name: "Hot flows (pyroclastic flows)",
    says: [
      "Ash, rock and gas, hundreds of degrees",
      "hot. No one can count on outrunning one.",
    ],
    km: 8,
    beyond: 27,
    far: "8 km at Mount St. Helens in 1980; its blast, 27 km",
    fast: "80 to 130 km an hour there",
    hue: HUE.hotFlow,
  },
  {
    key: "mudReach",
    name: "Mudflows (lahars)",
    says: [
      "Ash and rock with melted snow or rain,",
      "like wet concrete, along the rivers.",
    ],
    km: 80,
    far: "more than 80 km",
    fast: "about 30 to 65 km an hour",
    hue: HUE.mud,
  },
  {
    key: "ashReach",
    name: "Ash",
    says: [
      "Bad to breathe and for engines. A heavy",
      "load of it can bring down a roof.",
    ],
    km: 1500,
    far: "in 1980 seen to fall 1,500 km from Mount St. Helens",
    fast: "as fast as the wind",
    hue: HUE.ash,
  },
] as const;
function reach({ step: t }: VolcanoBuild): Element[] {
  const foot = -2.2;
  return [
    ...part("farScale", [
      pen(
        [1, 10, 100, 1000].flatMap((km): Vec[][] => [
          ...REACHES.map((_, i): Vec[] => [
            [farX(km), 2.54 - i * 1.16],
            [farX(km), 2.1 - i * 1.16],
          ]),
          [
            [farX(km), foot + 0.14],
            [farX(km), foot],
          ],
        ]),
        HUE.line,
        0.02,
        "marks",
      ),
      ...[1, 10, 100, 1000].map((km) =>
        word(
          `mark${km}`,
          `${km.toLocaleString("en-US")} km`,
          [farX(km), foot - 0.32],
          0.25,
          "center",
        ),
      ),
      word(
        "tenfold",
        "Each line is ten times the one before.",
        [-7.45, foot - 0.32],
        0.25,
        "left",
        HUE.said,
      ),
    ]),
    ...REACHES.flatMap((r, i) => {
      const y = 2.2 - i * 1.16;
      const g = i === 0 ? 1 : into(t, i);
      const to = (km: number): number => lerp(AXIS.x0, farX(km), g);
      return part(
        r.key,
        [
          ...("beyond" in r
            ? [
                fill(
                  "blastBar",
                  [box(to(r.km), y + 0.02, to(r.beyond), y + 0.14)],
                  r.hue,
                ),
              ]
            : []),
          fill("farBar", [box(AXIS.x0, y - 0.06, to(r.km), y + 0.22)], r.hue),
          head(r.name, [-7.45, y]),
          ...small("says", r.says, [-7.45, y - 0.36]),
          ...small("goes", [r.far, r.fast], [AXIS.x0 + 0.12, y - 0.38]),
        ],
        comes(t, i),
      );
    }),
    plea("goUp", UP, -2.95),
    plea("leaveNow", LEAVE, -3.31),
    ...titles("What comes out, and how far it goes", REACH_SAID[saidAt(t)]!),
  ];
}

// ----- What is watched --------------------------------------------------------------------------------------------

export const WATCH_SAID = [
  "Rising magma has to make room for itself, and that can be measured.",
  "Where a volcano is well watched, its eruption can often be foreseen by days or weeks.",
  "It can also fool people: signs with no eruption, and eruptions with few signs.",
] as const;
/** Of 194 eruptions from 1990 to 2013, in parts of 100, how many had any warning level raised before them (Winson and others 2014). */
export const WARNED = 19;
function watch({ step: t }: VolcanoBuild): Element[] {
  const W = 4.7;
  const xs = [-7.45, -2.4, 2.65] as const;
  const y = 2.4;
  const mid = 0.72;
  const quakes: Vec[] = Array.from({ length: 236 }, (_, i): Vec => {
    const s = i / 235;
    const near = [0.18, 0.34, 0.47, 0.58, 0.67, 0.75, 0.82, 0.88, 0.94].reduce(
      (a, c, n) => {
        const d = s - c;
        return a + (d < 0 ? 0 : (0.1 + 0.025 * n) * libm.exp(-d * 60));
      },
      0.008,
    );
    return [xs[0] + s * W, mid + near * (i % 2 === 0 ? 1 : -1)];
  });
  const bulge = (up: number): Vec[] =>
    Array.from({ length: 61 }, (_, i): Vec => {
      const u = (i / 60) * 2 - 1;
      const hill = 0.72 * libm.pow(1 - Math.abs(u), 1.3);
      const d = (u + 0.38) / 0.17;
      return [xs[1] + W / 2 + u * 2.1, 0.3 + hill + up * libm.exp(-d * d)];
    });
  return [
    ...listed(
      "smallQuakes",
      "Small earthquakes",
      ["More of them, as rock cracks and", "magma pushes by. (Not a record.)"],
      [xs[0], y],
      W,
      HUE.hotFlow,
      1,
      [pen([quakes], HUE.hotFlow, 0.03, "trace")],
    ),
    ...listed(
      "groundSwells",
      "The ground swells",
      [
        "Mount St. Helens in spring 1980:",
        "its side grew out (red) by 2 m a day.",
      ],
      [xs[1], y],
      W,
      HUE.hotFlow,
      1,
      [
        fill("swollen", [bulge(0.24)], HUE.melt),
        fill("asBefore", [bulge(0)], HUE.lavaRockToo),
      ],
    ),
    ...listed(
      "gasChanges",
      "The gas changes",
      ["Other gases, or more of them, seep", "out. Springs can turn warmer."],
      [xs[2], y],
      W,
      HUE.hotFlow,
      1,
      [
        fill(
          "hillShape",
          [
            Array.from({ length: 41 }, (_, i): Vec => {
              const u = (i / 40) * 2 - 1;
              return [
                xs[2] + W / 2 + u * 2.1,
                0.3 + 0.62 * libm.pow(1 - Math.abs(u), 1.3),
              ];
            }),
          ],
          HUE.lavaRockToo,
        ),
        dots(
          Array.from({ length: 11 }, (_, i) => {
            const h = i / 10;
            return [
              xs[2] + W / 2 + (h - 0.1) * 0.9 + 0.09 * (chance(i, GOLD) - 0.5),
              0.86 + h * 0.44,
              0.05 + 0.08 * h,
            ] as const;
          }),
          HUE.ashLight,
          { key: "seeps", ...BEHIND },
        ),
      ],
    ),
    ...listed(
      "foreseen",
      "It has worked",
      [
        "Mount Pinatubo, in the Philippines, woke in spring 1991.",
        "It was watched, and tens of thousands of people had left",
        "before its great eruption on June 15.",
        "At Mount St. Helens seven eruptions in a row, from 1981,",
        "were foreseen 3 days to 3 weeks ahead.",
      ],
      [-7.45, -0.5],
      7.2,
      HUE.works,
      comes(t, 1),
    ),
    ...listed(
      "fooled",
      "It can fool",
      [
        "Long Valley, in California, rose by nearly 80 cm from the",
        "late 1970s on, and shook. It hasn't erupted.",
        "Of 194 eruptions from 1990 to 2013, an official warning",
        `had been raised before about ${WARNED} in 100. Well watched`,
        "volcanoes did better.",
        "Blasts of steam can come with no sign at all.",
      ],
      [0.25, -0.5],
      7.2,
      HUE.fools,
      comes(t, 2),
    ),
    plea("leaveNow", LEAVE, -3.31),
    ...titles("What is watched before an eruption", WATCH_SAID[saidAt(t)]!),
  ];
}

// ----- A large eruption and the weather ---------------------------------------------------------------------------

export const COOLING_SAID = [
  "In June 1991 Mount Pinatubo, in the Philippines, threw ash and gas 35 km up.",
  "The ash fell. The gas became a thin mist around the whole Earth.",
  "The mist sent some sunlight back, and for a year or two the Earth was cooler.",
] as const;
/** Kilometers up, in the first picture. */
export const UPWARD = { y0: -0.95, per: 2.9 / 40 } as const;
/** How much cooler, in degrees Celsius. */
export const COOLER = 0.5;
function cooling({ step: t }: VolcanoBuild): Element[] {
  const W = 4.7;
  const [a, b, c] = [-7.45, -2.4, 2.65] as const;
  const upY = (km: number): number => UPWARD.y0 + km * UPWARD.per;
  const puffs = Array.from({ length: 60 }, (_, i) => {
    const h = i / 59;
    return h < 0.45
      ? ([
          a + 2.3 + (chance(i, ALONG) - 0.5) * 0.36,
          lerp(upY(1.7), upY(29), h / 0.45),
          0.12 + 0.12 * h,
        ] as const)
      : ([
          a + 2.3 + ((h - 0.45) / 0.55) * (i % 2 === 0 ? 1.95 : -1.2),
          upY(31.3) + 0.12 * (chance(i, ALONG) - 0.5),
          0.2,
        ] as const);
  });
  const E: Vec = [b + W / 2, 0.45];
  const R = 0.98;
  const veil = comes(t, 1);
  const sent = comes(t, 2);
  const T = { x: c + 1.5, y: 1.95, per: 3.4 } as const;
  const drop = COOLER * (t <= 1 ? 0 : into(t, 2));
  return [
    ...part("highUp", [
      fill("sky", [box(a + 0.85, UPWARD.y0, a + W, upY(40))], HUE.air),
      dots(puffs, HUE.ash, { key: "ashCloud", ...BEHIND }),
      dots(
        puffs.map(([x, y, r]) => [x + r * 0.16, y + r * 0.2, r * 0.62]),
        HUE.ashLight,
        { key: "ashBright", ...BEHIND },
      ),
      fill(
        "mountainShape",
        [
          [
            [a + 1.7, UPWARD.y0],
            [a + 2.9, UPWARD.y0],
            [a + 2.3, upY(1.7)],
          ],
        ],
        HUE.lavaRock,
      ),
      ...[0, 10, 20, 30, 40].map((km) =>
        word(
          `up${km}`,
          km === 0 ? "0" : `${km} km`,
          [a + 0.75, upY(km) - (km === 40 ? 0.2 : km === 0 ? 0 : 0.08)],
          0.25,
          "right",
        ),
      ),
    ]),
    ...part("highSays", [
      ...small(
        "says",
        [
          "Above the weather, where no rain",
          "washes anything out. With the ash",
          "went nearly 20 million tons of the",
          "gas sulfur dioxide.",
        ],
        [a, -1.38],
      ),
    ]),
    ...part(
      "mistAround",
      [
        dots([[...E, R + 0.24]], HUE.mist, { key: "mistBand", ...BEHIND }),
        dots([[...E, R + 0.1]], HUE.air, { key: "airBand", ...BEHIND }),
        dots([[...E, R]], HUE.earth, { key: "earthDisc", ...BEHIND }),
        word("earthSays", "Earth", [E[0], E[1] - 0.08], 0.27, "center", INK),
      ],
      veil,
    ),
    ...part(
      "sunlight",
      [
        pen(
          [-0.1, 0.25, 0.6].map((d): Vec[] => [
            [b + 0.05, E[1] + d],
            [E[0] - Math.sqrt(R * R - d * d), E[1] + d],
          ]),
          HUE.sun,
          0.06,
          "inComing",
        ),
        word("sunSays", "sunlight", [b, E[1] + 0.72], 0.25, "left"),
      ],
      veil,
    ),
    ...part(
      "sentBack",
      [
        ...arrow(
          "goesBack",
          [E[0] - 0.92, E[1] + 0.84],
          [E[0] - 1.3, E[1] + 1.5],
          HUE.sun,
          0.05,
        ),
        word(
          "backSays",
          "some goes back",
          [E[0] - 0.98, E[1] + 1.36],
          0.25,
          "left",
        ),
      ],
      sent,
    ),
    ...part(
      "mistSays",
      small(
        "says",
        [
          "The gas and water made droplets of",
          "acid, far too fine to fall soon. In",
          "about 22 days they had gone once",
          "around the Earth (not to scale).",
        ],
        [b, -1.38],
      ),
      veil,
    ),
    ...part(
      "coolerYears",
      [
        pen(
          [
            [
              [T.x - 0.5, T.y],
              [T.x + 2.9, T.y],
            ],
          ],
          HUE.line,
          0.03,
          "before",
        ),
        word("beforeSays", "as before", [T.x + 0.75, T.y + 0.12], 0.25, "left"),
        ...(drop > 0.02
          ? [
              fill(
                "coolBar",
                [box(T.x - 0.35, T.y - drop * T.per, T.x + 0.35, T.y)],
                HUE.cool,
              ),
            ]
          : []),
        word(
          "coolSays",
          "0.5 °C cooler",
          [T.x + 0.55, T.y - COOLER * T.per + 0.05],
          0.29,
          "left",
        ),
        word(
          "coolMore",
          "on average",
          [T.x + 0.55, T.y - COOLER * T.per - 0.31],
          0.25,
          "left",
          HUE.said,
        ),
      ],
      sent,
    ),
    ...part(
      "coolerSays",
      small(
        "says",
        [
          "By about half a degree at the most,",
          "by September 1992. After 1993 it",
          "had passed. Only large eruptions",
          "that reach so high do this.",
        ],
        [c, -1.38],
      ),
      sent,
    ),
    ...small(
      "notWarming",
      [
        "Volcanoes don't cause today's warming. All of them together give off less than 1 part in 100 of the",
        "carbon dioxide that people do.",
      ],
      [-7.45, -2.95],
    ),
    ...titles("A large eruption can cool the Earth", COOLING_SAID[saidAt(t)]!),
  ];
}

// ----- What to do -------------------------------------------------------------------------------------------------

export const CARDS = [
  {
    key: "leaveEarly",
    name: "1  Leave when told",
    says: [
      "Go as soon as you are told to, or",
      "earlier. Take the way the authorities",
      "say, and take your pets.",
    ],
  },
  {
    key: "outOfValleys",
    name: "2  Keep out of valleys",
    says: [
      "Hot flows and mudflows follow them.",
      "A mudflow coming? Go up to high",
      "ground. Don't wait to see it.",
    ],
  },
  {
    key: "outOfAsh",
    name: "3  Keep out of the ash",
    says: [
      "Not told to leave? Stay in. Close",
      "windows, doors and vents. Outside,",
      "wear a good mask, such as an N95.",
    ],
  },
] as const;
const CARD = { x: -7.45, w: 4.82, apart: 5.04, y0: -0.72, y1: 2.62 } as const;
/** Someone walking, to the right. */
function walker([x, y]: Vec, mask = false): Element[] {
  const k = 0.88;
  const at = (ls: readonly Vec[]): Vec[] =>
    ls.map(([u, v]): Vec => [x + u * k, y + v * k]);
  const limb = (key: string, ls: readonly (readonly Vec[])[], w: number) =>
    pen(ls.map(at), HUE.person, w * k, key);
  return [
    limb(
      "legs",
      [
        [
          [0, 0.5],
          [-0.2, 0.26],
          [-0.34, 0.03],
        ],
        [
          [0, 0.5],
          [0.17, 0.27],
          [0.24, 0.03],
        ],
      ],
      0.13,
    ),
    limb(
      "back",
      [
        [
          [0, 0.52],
          [0.04, 0.88],
        ],
      ],
      0.22,
    ),
    limb(
      "arms",
      [
        [
          [0.04, 0.9],
          [0.24, 0.72],
          [0.38, 0.8],
        ],
        [
          [0.03, 0.9],
          [-0.17, 0.72],
          [-0.24, 0.54],
        ],
      ],
      0.09,
    ),
    dots([[x + 0.08 * k, y + 1.16 * k, 0.155 * k]], HUE.person, {
      key: "face",
    }),
    ...(mask
      ? [
          fill(
            "mask",
            [
              at([
                [0.1, 1.17],
                [0.245, 1.14],
                [0.22, 1.02],
                [0.1, 1.02],
              ]),
            ],
            INK,
          ),
        ]
      : []),
  ];
}
function cardArt(key: (typeof CARDS)[number]["key"], x: number): Element[] {
  const y = 0.58;
  const ground = (ls: readonly Vec[]): Element =>
    fill("groundShape", [ls.map(([u, v]): Vec => [x + u, y + v])], HUE.ashRock);
  const hill = (u0: number, w: number, h: number): Vec[] => [
    [x + u0 - w, y],
    [x + u0 + w, y],
    [x + u0 + 0.12, y + h],
    [x + u0 - 0.12, y + h],
  ];
  if (key === "leaveEarly") {
    return [
      ground([
        [0.2, -0.1],
        [4.62, -0.1],
        [4.62, 0],
        [0.2, 0],
      ]),
      fill("smallMount", [hill(1.2, 0.95, 0.8)], HUE.lavaRock),
      dots(
        [
          [x + 1.2, y + 0.9, 0.11],
          [x + 1.34, y + 1.03, 0.14],
          [x + 1.54, y + 1.1, 0.15],
        ],
        HUE.ashLight,
        { key: "smoke", ...BEHIND },
      ),
      ...walker([x + 2.95, y]),
      ...arrow(
        "awayFrom",
        [x + 3.55, y + 0.6],
        [x + 4.45, y + 0.6],
        HUE.urgent,
        0.09,
      ),
    ];
  }
  if (key === "outOfValleys") {
    return [
      ground([
        [0.2, -0.1],
        [4.62, -0.1],
        [4.62, 0.42],
        [3.2, 0.42],
        [2.2, 0.05],
        [1.2, 0.05],
        [0.2, 0.55],
      ]),
      fill(
        "mudShape",
        [
          [
            [x + 1.2, y + 0.05],
            [x + 2.2, y + 0.05],
            [x + 2.45, y + 0.19],
            [x + 1.01, y + 0.19],
          ],
        ],
        HUE.mud,
      ),
      ...walker([x + 3.95, y + 0.42]),
      ...arrow(
        "upFrom",
        [x + 2.35, y + 0.5],
        [x + 3.1, y + 0.95],
        HUE.urgent,
        0.09,
      ),
    ];
  }
  return [
    ground([
      [0.2, -0.1],
      [4.62, -0.1],
      [4.62, 0],
      [0.2, 0],
    ]),
    dots(
      Array.from(
        { length: 40 },
        (_, i) =>
          [
            x + lerp(0.3, 4.5, chance(i, GOLD)),
            y + lerp(0.12, 1.42, chance(i, SILVER)),
            0.024,
          ] as const,
      ),
      HUE.ash,
      { key: "falls", ...BEHIND },
    ),
    fill(
      "houseShape",
      [
        [
          [x + 0.9, y],
          [x + 2.3, y],
          [x + 2.3, y + 0.75],
          [x + 2.48, y + 0.75],
          [x + 1.6, y + 1.32],
          [x + 0.72, y + 0.75],
          [x + 0.9, y + 0.75],
        ],
      ],
      HUE.house,
    ),
    fill(
      "shut",
      [
        box(x + 1.05, y + 0.32, x + 1.4, y + 0.65),
        box(x + 1.72, y, x + 2.08, y + 0.62),
      ],
      HUE.card,
    ),
    ...walker([x + 3.5, y], true),
  ];
}
const lit = (step: number, i: number): number =>
  lerp(0.4, 1, clamp(step - i + 1));
function act({ step: t }: VolcanoBuild): Element[] {
  return [
    word(
      "title",
      "When a volcano erupts: what to do",
      [-7.45, 3.85],
      0.42,
      "left",
    ),
    group({ key: "rightNow" }, [
      facets([box(-7.45, 2.82, 7.45, 3.48)], HUE.urgent, { key: "bar" }),
      word(
        "first",
        "Told to leave? Leave now. In danger: call your local emergency number.",
        [-7.25, 3.04],
        0.33,
        "left",
        HUE.onUrgent,
      ),
    ]),
    ...CARDS.map(({ key, name, says }, i) => {
      const x = CARD.x + i * CARD.apart;
      const at: Box = [x, CARD.y0, x + CARD.w, CARD.y1];
      return group({ key }, [
        facets([box(...at)], HUE.card, { key: "paper", ...BEHIND }),
        pen([[...box(...at), [at[0], at[1]]]], HUE.cardRim, 0.03, "paperRim"),
        word("name", name, [x + 0.2, CARD.y1 - 0.46], 0.34, "left", INK),
        group({ key: "art", opacity: lit(t, i) }, cardArt(key, x)),
        ...small("says", says, [x + 0.2, 0.18], INK),
      ]);
    }),
    ...part("moreToDo", [
      word("head", "Also", [-7.45, -1.15], 0.29, "left"),
      ...small(
        "left",
        [
          "• Listen to alerts, and do what the authorities say.",
          "• Keep away from places downwind, where ash falls.",
          "• Don't drive in heavy ash: it clogs engines.",
        ],
        [-7.45, -1.53],
      ),
      ...small(
        "right",
        [
          "• With asthma or other lung trouble, take extra care.",
          "• Don't climb on a roof to clear ash.",
          "• Go back only when the authorities say it is safe.",
        ],
        [0.35, -1.53],
      ),
      word(
        "before",
        "Live near a volcano? Learn its warnings, and the way out, while it is quiet.",
        [-7.45, -2.68],
        0.27,
        "left",
        HUE.plea,
      ),
    ]),
    word(
      "source",
      "From Ready.gov and the US Geological Survey. Where local advice differs, follow that.",
      [-7.45, -3.08],
      0.25,
      "left",
      HUE.said,
    ),
  ];
}

// ----- The component ----------------------------------------------------------------------------------------------

const VIEW: Readonly<
  Record<VolcanoView, (b: VolcanoBuild) => readonly Element[]>
> = { inside, gas, kinds, sticky, shapes, reach, watch, cooling, act };
const SILHOUETTE: Readonly<Record<VolcanoView, readonly string[]>> = {
  inside: ["rockBelow", "oldLayers"],
  gas: ["pipeRock"],
  kinds: ["hawaiiKind", "helensKind"],
  sticky: ["asKilauea"],
  shapes: ["shieldVolcano"],
  reach: ["lavaReach"],
  watch: ["groundSwells"],
  cooling: ["highUp"],
  act: CARDS.map((c) => c.key),
};
const INKED = [
  "rockGround",
  "old0",
  "newest",
  "thickBar",
  "shieldShape",
  "farBar",
  "asBefore",
  "sky",
  "paper",
] as const;
export const drawVolcano = (b: VolcanoBuild): Element[] => [
  group(
    { key: "volcanoDrawn", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SILHOUETTE[b.shows], INKED),
  ),
];
export const VOLCANO_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function volcanoAnchors(b: VolcanoBuild): Record<string, Vec> {
  const { step: t } = b;
  const from = (n: number, to: Record<string, Vec>): Record<string, Vec> =>
    comes(t, n) > 0.3 ? to : {};
  switch (b.shows) {
    case "inside": {
      const c = cutOpen(FIRST, t);
      return {
        rockBelow: c.p(-3, -1),
        oldLayers: c.p(-1.2, slope("sticky", 1.2) - 0.1),
        magmaChamber: c.p(-0.6, FIRST.chamber),
        magmaPipe: c.p(0, -0.4),
        craterNamed: c.vent,
        ...(into(t, 2) > 0.3 && into(t, 3) < 0.7
          ? { comesOut: c.p(0.1, topOf("sticky", 0, 1) + 0.8) }
          : {}),
      };
    }
    case "gas":
      return {
        sodaBottle: [-5.55, 0.5],
        pipeRock: [PIPE.x0 - 0.25, 0],
        magmaFroth: [
          (PIPE.x0 + PIPE.x1) / 2,
          yOf(Math.max(topKm(t), BREAKS) + 0.4),
        ],
        ...from(3, { ashBits: [(PIPE.x0 + PIPE.x1) / 2, PIPE.top] }),
        littleGas: [0.8, -1.84],
      };
    case "kinds":
      return {
        hawaiiKind: [RUNNY.at[0], RUNNY.at[1] + 0.3],
        helensKind: [STICKY.at[0] + 0.5, STICKY.at[1] + 0.6],
        runnySays: [-7.25, -1.74],
        stickySays: [0.48, -1.74],
      };
    case "sticky":
      return Object.fromEntries(
        CHANGES.flatMap(({ key, melt }, i): [string, Vec][] =>
          comes(t, i) > 0.3
            ? [
                [
                  key,
                  [
                    BARS.x0 +
                      Math.max(
                        0.06,
                        thicker(melt) * BARS.per * (i === 0 ? 1 : into(t, i)),
                      ),
                    BARS.y - i * BARS.each - 0.07,
                  ],
                ],
              ]
            : [],
        ),
      );
    case "shapes":
      return {
        shieldVolcano: [-2.6, 2.3],
        ...from(1, { layeredCone: [-5.2, 0.2] }),
        ...from(2, { collapsedTop: [0, 0.05] }),
        ...from(3, { cinderCone: [5.3, 0.15] }),
      };
    case "reach":
      return Object.fromEntries(
        REACHES.flatMap(({ key, km }, i): [string, Vec][] =>
          comes(t, i) > 0.3
            ? [
                [
                  key,
                  [
                    lerp(AXIS.x0, farX(km), i === 0 ? 1 : into(t, i)),
                    2.28 - i * 1.16,
                  ],
                ],
              ]
            : [],
        ),
      );
    case "watch":
      return {
        smallQuakes: [-3.5, 0.72],
        groundSwells: [-0.85, 0.6],
        gasChanges: [5.3, 1.1],
        ...from(1, { foreseen: [-7.3, -0.14] }),
        ...from(2, { fooled: [0.4, -0.14] }),
      };
    case "cooling":
      return {
        highUp: [-5.15, 1],
        ...from(1, { mistAround: [-0.05, 0.9], sunlight: [-2.2, 1.5] }),
        ...from(2, { coolerYears: [4.15, 1.2] }),
      };
    default:
      return {
        rightNow: [0, 3.4],
        ...Object.fromEntries(
          CARDS.map(({ key }, i): [string, Vec] => [
            key,
            [CARD.x + i * CARD.apart + 2.4, CARD.y1 - 0.1],
          ]),
        ),
        moreToDo: [-7.3, -1.05],
      };
  }
}

const IN = (view: string): string => `is drawn with "shows": "${view}"`;
const MAIN = `${IN("inside")}, the default`;
const DRAWN: Readonly<Record<string, string>> = {
  rockBelow: MAIN,
  oldLayers: MAIN,
  magmaChamber: MAIN,
  magmaPipe: MAIN,
  comesOut: `${MAIN}, at step 2`,
  ashAndGas: `${MAIN}, at step 2`,
  craterNamed: MAIN,
  layersNamed: MAIN,
  pipeNamed: MAIN,
  chamberNamed: MAIN,
  sodaBottle: IN("gas"),
  bottleWords: IN("gas"),
  pipeRock: IN("gas"),
  magmaFroth: IN("gas"),
  ashBits: `${IN("gas")} at step 3`,
  allDissolved: IN("gas"),
  aFifth: `${IN("gas")} from step 1`,
  aHalf: `${IN("gas")} from step 2`,
  tornApart: `${IN("gas")} at step 3`,
  littleGas: IN("gas"),
  hawaiiKind: IN("kinds"),
  helensKind: IN("kinds"),
  runnySays: IN("kinds"),
  stickySays: IN("kinds"),
  thickScale: IN("sticky"),
  ...Object.fromEntries(
    CHANGES.map(({ key }, i) => [
      key,
      i === 0 ? IN("sticky") : `${IN("sticky")} from step ${i}`,
    ]),
  ),
  shieldVolcano: IN("shapes"),
  layeredCone: `${IN("shapes")} from step 1`,
  collapsedTop: `${IN("shapes")} from step 2`,
  cinderCone: `${IN("shapes")} at step 3`,
  sameScale: IN("shapes"),
  farScale: IN("reach"),
  ...Object.fromEntries(
    REACHES.map(({ key }, i) => [
      key,
      i === 0 ? IN("reach") : `${IN("reach")} from step ${i}`,
    ]),
  ),
  smallQuakes: IN("watch"),
  groundSwells: IN("watch"),
  gasChanges: IN("watch"),
  foreseen: `${IN("watch")} from step 1`,
  fooled: `${IN("watch")} at step 2`,
  highUp: IN("cooling"),
  highSays: IN("cooling"),
  mistAround: `${IN("cooling")} from step 1`,
  sunlight: `${IN("cooling")} from step 1`,
  mistSays: `${IN("cooling")} from step 1`,
  sentBack: `${IN("cooling")} at step 2`,
  coolerYears: `${IN("cooling")} at step 2`,
  coolerSays: `${IN("cooling")} at step 2`,
  rightNow: IN("act"),
  ...Object.fromEntries(CARDS.map(({ key }) => [key, IN("act")])),
  moreToDo: IN("act"),
};

const props = z.object({
  asset: z.string().optional(),
  /** "inside" a volcano cut open, its magma, conduit, crater and layers, through an eruption; "gas" why it erupts, the bubbles growing on the way up, beside a bottle being opened; "kinds" runny magma beside sticky, Kīlauea and Mount St. Helens, through the same eruption; "sticky" how silica, heat and water decide which; "shapes" a shield, a cone of layers, a caldera and a cinder cone, real ones to one scale; "reach" lava, hot flows, mudflows and ash, how fast and how far; "watch" what is measured before an eruption, and how it can fool; "cooling" a large eruption and the weather; "act" what to do. */
  shows: z.enum(VOLCANO_VIEWS).default("inside"),
  /** "inside": 0 quiet, 1 magma rises, 2 it erupts, 3 after. "gas": the magma's top at 0 about 6 km down, 1 3 km, 2 1.4 km, 3 out. "kinds": 0 quiet, 1 magma rises, 2 both erupt. "sticky": 0 Kīlauea's, 1 more silica, 2 cooler, 3 water in it, 4 the water leaves. "shapes": 0 a shield, 1 a cone of layers, 2 a caldera, 3 a cinder cone. "reach": 0 lava, 1 hot flows, 2 mudflows, 3 ash. "watch": 0 the signs, 1 it has worked, 2 it can fool. "cooling": 0 up, 1 around the Earth, 2 cooler. "act": 0 to 2 lights the picture of each card, with every word there throughout. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): VolcanoBuild {
  const last = LAST[p.shows];
  const step = p.step ?? last;
  if (step < 0 || step > last) {
    throw new RenderError(
      `with "shows": "${p.shows}", "step" goes from 0 to ${last}, and not ${step}`,
      "step",
    );
  }
  return {
    shows: p.shows,
    step,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

export const Volcano = component({
  describe:
    "How a volcano erupts: one cut open, the gas that drives it, lava or ash, volcanoes to one scale, what comes out and how far, how it is watched, the weather after, and what to do.",
  props,
  presets: "asset",
  render: (p: Props) => drawVolcano(buildOf(p)),
  anchors: (p: Props) => volcanoAnchors(buildOf(p)),
  bounds: () => VOLCANO_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawVolcano(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
