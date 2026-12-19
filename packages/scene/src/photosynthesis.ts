/**
 * Photosynthesis: how a leaf makes sugar, at two sizes. A block of a
 * leaf cut across, with the light over it, the vein that brings water
 * and takes sugar, and the stoma its gases pass through; and one
 * chloroplast cut open, where it is done. `make` follows the same
 * molecules in both, so that a story can go from one to the other at
 * any count.
 *
 * Every atom is drawn and none is lost. Three of carbon dioxide and six
 * of water give one sugar of three carbons, three of oxygen and three
 * of new water, the least that comes out whole. An oxygen atom keeps
 * the color of where it came from, water's blue and carbon dioxide's
 * red, so the oxygen let go is seen to be water's. Which atom goes
 * where is the net count's, not each step's chemistry.
 */

import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import {
  DEG,
  TAU,
  add,
  darker,
  dots,
  facets,
  hoops,
  mid,
  ramp,
  rings,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import { lined, part } from "./cell-draw.ts";
import { evenly, hashed, oval } from "./plant-geom.ts";
import { cell, walls } from "./plant-sections.ts";
import { drawnKeys } from "./unseen.ts";

export const PHOTOSYNTHESIS_VIEWS = ["leaf", "chloroplast"] as const;
type View = (typeof PHOTOSYNTHESIS_VIEWS)[number];

/** The places `make` rests at. */
export const MAKE_STEPS: readonly string[] = [
  "water and carbon dioxide on their way in, and light falling",
  "both in, the water where the light is caught",
  "the water split by the light: its oxygen paired, its hydrogen on carriers",
  "the oxygen gone, the hydrogen and the carbon dioxide brought together",
  "a sugar made and on its way out, and new water left behind",
];
const LAST = MAKE_STEPS.length - 1;

export interface PhotosynthesisBuild {
  readonly view: View;
  readonly make: number;
  readonly color: string;
  readonly outline?: string | undefined;
}

export const HUES = {
  /** An oxygen atom that came in water, and one that came in carbon dioxide. */
  waters: "#2374bb",
  carbons: "#cf4436",
  carbon: "#4b4b4b",
  hydrogen: "#ffffff",
  rim: "#5d6670",
  light: "#efb21f",
  air: "#eef4f3",
  wall: "#f3f0dc",
  xylem: "#b4546a",
  phloem: "#e6d27a",
  guard: "#86b552",
  wet: "#b5dcf3",
  starch: "#f4f1dc",
  /** A carrier that is loaded, and one that is spent. */
  nadph: "#e58a2c",
  atp: "#ffd23f",
  spent: "#d5d3c4",
} as const;

// ----- The atoms -------------------------------------------------------------------

const WATERS = 6;
const CARBONS = 3;
/** Atoms' radii, and where each sits in its molecule, before its scale. */
export const R = { oxygen: 0.085, carbon: 0.085, hydrogen: 0.052 } as const;
export const IN_WATER: readonly Vec[] = [
  [-0.083, -0.062],
  [0.083, -0.062],
];
export const IN_CO2 = 0.142;
export const IN_O2 = 0.074;
/** The sugar, glyceraldehyde: its three carbons, the oxygen on each, its six hydrogens. */
export const SUGAR = {
  carbon: [
    [-0.15, -0.03],
    [0, 0.04],
    [0.15, -0.03],
  ],
  oxygen: [
    [-0.23, 0.1],
    [0, 0.19],
    [0.26, -0.13],
  ],
  hydrogen: [
    [-0.23, -0.12],
    [0.1, 0.24],
    [0.01, -0.07],
    [0.13, -0.15],
    [0.24, 0.05],
    [0.36, -0.1],
  ],
} as const satisfies Record<string, readonly Vec[]>;

/** Where things go in a view: each way is a line for each of `make`'s steps. */
interface Ways {
  readonly scale: number;
  readonly water: readonly (readonly Vec[])[];
  readonly carbonDioxide: readonly (readonly Vec[][])[];
  /** From where each pair of water's oxygens forms, out. */
  readonly oxygen: readonly (readonly Vec[])[];
  /** Each carrier of two hydrogens, where it is loaded and where it is spent. */
  readonly carriers: readonly (readonly [Vec, Vec])[];
  /** From where the sugar forms, out. */
  readonly sugar: readonly Vec[];
  readonly newWater: readonly Vec[];
}

type Element6 =
  | "oxygenOfWater"
  | "oxygenOfCarbonDioxide"
  | "carbon"
  | "hydrogen";
type Molecule =
  | "water"
  | "carbonDioxide"
  | "oxygen"
  | "hydrogen"
  | "sugar"
  | "newWater";

export interface Atom {
  readonly element: Element6;
  /** What it is part of at this count, and which one of those. */
  readonly of: Molecule;
  readonly which: number;
  readonly at: Vec;
}

/** A place along a line, by its length. */
export function along(line: readonly Vec[], t: number): Vec {
  const n = 24;
  const pts = evenly(line, n);
  const u = clamp(t) * n;
  const i = Math.min(Math.floor(u), n - 1);
  return mid(pts[i]!, pts[i + 1]!, u - i);
}

export const eased = (t: number, a: number, b: number): number =>
  smoothstep(ramp(t, a, b));

/** How far the water has split, and the sugar has formed, at a count. */
const splitAt = (make: number): number => eased(make, 1.15, 1.85);
const joinAt = (make: number): number => eased(make, 3.1, 3.55);
/** How far the carriers are on their way to the sugar, and how full. */
const carriedAt = (make: number): number =>
  eased(make, 2.15, 3) * (1 - eased(make, 3.5, 4));
const loadAt = (make: number): number => splitAt(make) * (1 - joinAt(make));

/** Every atom at a count: 3 of carbon, 12 of oxygen and 12 of hydrogen. */
function atomsIn(w: Ways, make: number): Atom[] {
  const k = w.scale;
  const off = (c: Vec, d: Vec): Vec => [c[0] + d[0] * k, c[1] + d[1] * k];
  const [split, join] = [splitAt(make), joinAt(make)];
  const out: Atom[] = [];
  const sugar = along(w.sugar, eased(make, 3.5, 4));
  const carrier = (i: number): Vec =>
    mid(w.carriers[i]![0], w.carriers[i]![1], carriedAt(make));
  for (let i = 0; i < WATERS; i++) {
    const c = along(w.water[i]!, eased(make, 0, 1));
    const pair = Math.floor(i / 2);
    const gas = along(w.oxygen[pair]!, eased(make, 2, 3));
    out.push({
      element: "oxygenOfWater",
      of: split > 0.5 ? "oxygen" : "water",
      which: split > 0.5 ? pair : i,
      at: mid(c, off(gas, [(i % 2 === 0 ? -1 : 1) * IN_O2, 0]), split),
    });
    for (const [j, d] of IN_WATER.entries()) {
      const h = 2 * i + j;
      const held = off(carrier(i), [(j === 0 ? -1 : 1) * 0.07, 0.075]);
      // Half go into the sugar, and half into new water.
      const end =
        h % 2 === 0
          ? off(sugar, SUGAR.hydrogen[i]!)
          : off(w.newWater[Math.floor(i / 2)]!, IN_WATER[i % 2]!);
      out.push({
        element: "hydrogen",
        of:
          join > 0.5
            ? h % 2 === 0
              ? "sugar"
              : "newWater"
            : split > 0.5
              ? "hydrogen"
              : "water",
        which: join > 0.5 ? (h % 2 === 0 ? 0 : Math.floor(i / 2)) : i,
        at: mid(mid(off(c, d), held, split), end, join),
      });
    }
  }
  for (let m = 0; m < CARBONS; m++) {
    const step = Math.min(Math.floor(make), 2);
    const c = along(w.carbonDioxide[m]![step]!, smoothstep(clamp(make - step)));
    out.push({
      element: "carbon",
      of: join > 0.5 ? "sugar" : "carbonDioxide",
      which: join > 0.5 ? 0 : m,
      at: mid(c, off(sugar, SUGAR.carbon[m]!), join),
    });
    for (const side of [-1, 1]) {
      out.push({
        element: "oxygenOfCarbonDioxide",
        of: join > 0.5 ? (side < 0 ? "sugar" : "newWater") : "carbonDioxide",
        which: join > 0.5 && side < 0 ? 0 : m,
        at: mid(
          off(c, [side * IN_CO2, 0]),
          side < 0 ? off(sugar, SUGAR.oxygen[m]!) : w.newWater[m]!,
          join,
        ),
      });
    }
  }
  return out;
}

/** The atoms of one kind of molecule, as one part. */
function molecules(atoms: readonly Atom[], of: Molecule, k: number): Element[] {
  const mine = atoms.filter((a) => a.of === of);
  if (mine.length === 0) {
    return [];
  }
  const disks = (element: Element6, r: number): [number, number, number][] =>
    mine.filter((a) => a.element === element).map(({ at }) => [...at, r * k]);
  const kinds: [string, [number, number, number][], string][] = [
    ["carbon", disks("carbon", R.carbon), HUES.carbon],
    ["fromWater", disks("oxygenOfWater", R.oxygen), HUES.waters],
    [
      "fromCarbonDioxide",
      disks("oxygenOfCarbonDioxide", R.oxygen),
      HUES.carbons,
    ],
    ["hydrogens", disks("hydrogen", R.hydrogen), HUES.hydrogen],
  ];
  return part(
    of,
    kinds.flatMap(([key, all, fill]) =>
      all.length === 0
        ? []
        : [
            dots(all, fill, { key }),
            hoops(
              all,
              key === "hydrogens" ? HUES.rim : darker(fill, 0.12),
              0.014 * k,
            ),
          ],
    ),
  );
}

const DRAWN: readonly Molecule[] = [
  "newWater",
  "water",
  "oxygen",
  "hydrogen",
  "carbonDioxide",
  "sugar",
];

/** A part of many molecules is pointed at on one of them. */
function pointed(atoms: readonly Atom[]): Record<string, Vec> {
  const out: Record<string, Vec> = {};
  for (const of of DRAWN) {
    const mine = atoms.filter((a) => a.of === of);
    // On its largest atom, where it has more than hydrogen.
    const one = mine.find((a) => a.element !== "hydrogen") ?? mine[0];
    if (one !== undefined) {
      out[of] = one.at;
    }
  }
  return out;
}

/** An arrow's head, at a point and along an angle. */
export const headAt = (p: Vec, a: number, size: number): Vec[] => [
  spoke(p, size, a),
  spoke(p, 0.75 * size, a + 125 * DEG),
  spoke(p, 0.75 * size, a - 125 * DEG),
];

/** Rays of light, each with its head at its end. */
function rays(
  lines: readonly (readonly [Vec, Vec])[],
  color: string,
  width: number,
  key?: string,
): Element[] {
  const head = width * 3.2;
  return [
    strokes(
      lines.map(([a, b]) => {
        const angle = libm.atan2(b[1] - a[1], b[0] - a[0]);
        return [a, spoke(b, -head * 0.7, angle)];
      }),
      color,
      width,
      key === undefined ? {} : { key },
    ),
    facets(
      lines.map(([a, b]) => {
        const angle = libm.atan2(b[1] - a[1], b[0] - a[0]);
        return headAt(spoke(b, -head, angle), angle, head);
      }),
      color,
    ),
  ];
}

// ----- One chloroplast, cut open -----------------------------------------------------

const LENS = { half: 2.8, tall: 1.46 } as const;
/** The granum the water is followed to: its middle, half its width, its disks. */
const GRANUM = { x: -1.3, half: 0.78, disks: 5, pitch: 0.34 } as const;
const CYCLE = { at: [1.36, -0.1] as Vec, r: 0.62 } as const;

const diskY = (i: number): number =>
  ((GRANUM.disks - 1) / 2 - i) * GRANUM.pitch;

/** The chloroplast's outline, `d` in from its edge. */
const lens = (d: number): Vec[] =>
  Array.from({ length: 40 }, (_, i): Vec => {
    const t = (i / 40) * TAU;
    const c = libm.cos(t);
    return [
      (LENS.half - d) * c,
      (LENS.tall - d) * libm.sin(t) * (1 - 0.1 * c * c),
    ];
  });

/** A flat sac seen from its edge: a round-ended bar. */
export const sac = (x: number, y: number, half: number, tall: number): Vec[] =>
  Array.from({ length: 18 }, (_, i): Vec => {
    const a = ((i % 9) / 8 - 0.5) * 180 * DEG;
    const side = i < 9 ? 1 : -1;
    return [
      x + side * (half - tall + tall * libm.cos(a)),
      y + side * tall * libm.sin(a),
    ];
  });

/** Where carbon dioxide waits, and new water is left, over the cycle. */
const OVER_CYCLE: readonly Vec[] = [
  [0.78, 0.88],
  [1.28, 0.9],
  [1.77, 0.78],
];

const CHLOROPLAST_WAYS: Ways = (() => {
  // Two waters to each of the three middle disks, and one pair of
  // oxygens from each.
  const water = Array.from({ length: WATERS }, (_, i): Vec[] => {
    const pair = Math.floor(i / 2);
    const right = i % 2;
    return [
      [-3.18 + 0.34 * right, -0.98 - 0.27 * pair],
      [-2.5, -0.62],
      [GRANUM.x - 0.2 + 0.4 * right, diskY(pair + 1) + 0.015],
    ];
  });
  const oxygen = [0, 1, 2].map((j): Vec[] => [
    [GRANUM.x, diskY(j + 1)],
    [-2.42, 0.62 - 0.1 * j],
    [-3.12 + 0.36 * (j === 1 ? 1 : 0), 1.52 - 0.23 * j],
  ]);
  const carbonDioxide = [0, 1, 2].map((m): Vec[][] => {
    const out: Vec = [2.5 + 0.28 * m, 1.58 - 0.26 * m];
    const at = OVER_CYCLE[m]!;
    const joined = add(CYCLE.at, [0, 0.27 - 0.27 * m]);
    return [
      [out, at],
      [at, at],
      [at, joined],
    ];
  });
  const carriers = Array.from({ length: WATERS }, (_, i): [Vec, Vec] => {
    const at: Vec = [-0.24 + 0.34 * (i % 2), 0.6 - 0.27 * Math.floor(i / 2)];
    return [at, add(at, [0.36, 0])];
  });
  return {
    scale: 1,
    water,
    carbonDioxide,
    oxygen,
    carriers,
    sugar: [CYCLE.at, [2.2, -0.7], [2.98, -1.34]],
    newWater: OVER_CYCLE,
  };
})();

/** ATP, nine of them, beside the carriers of hydrogen. */
const ATP_HOME = Array.from({ length: 9 }, (_, i): Vec => [
  -0.28 + 0.21 * (i % 3),
  -0.28 - 0.2 * Math.floor(i / 3),
]);

function chloroplast(b: PhotosynthesisBuild): Drawing {
  const w = CHLOROPLAST_WAYS;
  const atoms = atomsIn(w, b.make);
  const membrane = darker(b.color, 0.2);
  const stroma = mix(b.color, "#f4f7dc", 0.66);
  const lumen = mix(b.color, "#ffffff", 0.82);
  const load = loadAt(b.make);
  const gone = carriedAt(b.make);
  const main = Array.from(
    { length: GRANUM.disks },
    (_, i): [number, number] => [GRANUM.x, diskY(i)],
  );
  const small: [number, number, number, number][] = [
    ...[-0.2, 0, 0.2].map((y): [number, number, number, number] => [
      -2.36,
      y - 0.02,
      0.21,
      0.075,
    ]),
    ...[-0.3, -0.1, 0.1].map((y): [number, number, number, number] => [
      2.4,
      y,
      0.2,
      0.075,
    ]),
    ...[0, 0.2].map((y): [number, number, number, number] => [
      0.2,
      -1.08 + y,
      0.34,
      0.075,
    ]),
  ];
  const bottom = diskY(GRANUM.disks - 1);
  const lamellae: Vec[][] = [
    [
      [-2.36, -0.02],
      [-2.1, 0.02],
      [GRANUM.x - 0.6, 0],
    ],
    [
      [GRANUM.x + 0.5, bottom],
      [-0.4, -0.86],
      [0.2, -0.88],
    ],
    [
      [0.4, -1.08],
      [1.2, -1.03],
      [1.98, -0.72],
      [2.4, -0.3],
    ],
  ];
  const nadph = w.carriers.map(([home, there]) => mid(home, there, gone));
  const atp = ATP_HOME.map((p) => add(p, [0.42 * gone, 0.06 * gone]));
  // Three arrows round: the cycle that builds the sugar.
  const arcs = [0, 1, 2].map((i): Vec[] =>
    Array.from({ length: 9 }, (_, j) =>
      spoke(CYCLE.at, CYCLE.r, (80 - 120 * i - 11.5 * j) * DEG),
    ),
  );
  return {
    els: [
      ...part("cytoplasm", [
        facets(
          [cell(-3.5, -1.75, 7, 3.6, 0.16)],
          mix("#eef1dd", "#ffffff", 0.35),
          { key: "sheet" },
        ),
      ]),
      ...part("envelope", [
        soft([lens(0)], membrane, { key: "outer" }),
        soft([lens(0.05)], mix(membrane, "#ffffff", 0.6)),
        soft([lens(0.1)], membrane),
      ]),
      ...part("stroma", [soft([lens(0.15)], stroma, { key: "fluid" })]),
      ...part("starchGrains", [
        soft([oval([0.06, 1.1], 0.22, 0.1, 14)], HUES.starch, { key: "grain" }),
      ]),
      ...part("lamellae", [strokes(lamellae, membrane, 0.075)]),
      ...part("grana", [
        facets(
          small.map(([x, y, half, tall]) => sac(x, y, half, tall)),
          membrane,
        ),
        facets(
          small.map(([x, y, half, tall]) =>
            sac(x, y, half - 0.05, tall - 0.05),
          ),
          lumen,
        ),
      ]),
      ...part("thylakoids", [
        facets(
          main.map(([x, y]) => sac(x, y, GRANUM.half, 0.158)),
          membrane,
          { key: "membranes" },
        ),
        facets(
          main.map(([x, y]) => sac(x, y, GRANUM.half - 0.04, 0.118)),
          lumen,
          { key: "lumens" },
        ),
      ]),
      ...part("light", [
        ...rays(
          [-0.42, 0, 0.42].map((x): [Vec, Vec] => [
            [GRANUM.x + x - 0.3, 1.8],
            [GRANUM.x + x - 0.06, diskY(0) + 0.17],
          ]),
          HUES.light,
          0.06,
        ),
      ]),
      ...part("calvinCycle", [
        strokes(arcs, darker(b.color, 0.1), 0.06),
        facets(
          arcs.map((arc, i) =>
            headAt(arc.at(-1)!, (80 - 120 * i - 92 - 90) * DEG, 0.13),
          ),
          darker(b.color, 0.1),
        ),
      ]),
      ...part("atp", [
        dots(
          atp.map(([x, y]) => [x, y, 0.076]),
          mix(HUES.spent, HUES.atp, load),
          { key: "energy" },
        ),
        hoops(
          atp.map(([x, y]) => [x, y, 0.076]),
          mix("#a8a695", "#9a6d00", load),
          0.018,
        ),
      ]),
      ...part("nadph", [
        facets(
          nadph.map(([x, y]) => sac(x, y, 0.14, 0.068)),
          mix(HUES.spent, HUES.nadph, load),
          { key: "carrier" },
        ),
        walls(
          nadph.map(([x, y]) => sac(x, y, 0.14, 0.068)),
          mix("#a8a695", "#8a4a0c", load),
          0.016,
        ),
      ]),
      ...DRAWN.flatMap((of) => molecules(atoms, of, w.scale)),
    ],
    anchors: {
      ...pointed(atoms),
      envelope: lens(0.04)[33]!,
      stroma: [0.5, 0.2],
      thylakoids: [GRANUM.x + GRANUM.half - 0.02, diskY(4)],
      grana: [2.4, -0.1],
      lamellae: [1.2, -1.03],
      calvinCycle: spoke(CYCLE.at, CYCLE.r, -20 * DEG),
      light: [GRANUM.x + 0.16, 1.5],
      nadph: nadph[1]!,
      atp: atp[5]!,
      starchGrains: [0.06, 1.1],
    },
  };
}

// ----- A leaf, cut across -------------------------------------------------------------

const LEAF = {
  half: 2.5,
  /** The levels: skin, the tall cells, the loose cells, skin. */
  top: 1.45,
  tall: 1.2,
  loose: 0.12,
  foot: -1.2,
  under: -1.45,
} as const;
const STOMA = { x: 0.9, half: 0.11 } as const;
const VEIN: Vec = [-1.42, -0.42];
/** The cell its water is followed to: the fifth of the tall ones. */
const PALISADE = 8;
const WIDE = (2 * LEAF.half) / PALISADE;
const MAKER = 4;
const makerX = -LEAF.half + (MAKER + 0.5) * WIDE;

/** The loose cells: middle, and half across each way. */
const LOOSE: readonly (readonly [number, number, number, number])[] = [
  [-2.3, -0.1, 0.17, 0.17],
  [-2.27, -0.82, 0.2, 0.26],
  [-0.42, -0.17, 0.27, 0.21],
  [-0.5, -0.86, 0.27, 0.23],
  [0.14, -0.6, 0.28, 0.22],
  [1.36, -0.2, 0.28, 0.22],
  [1.62, -0.82, 0.3, 0.25],
  [2.16, -0.34, 0.26, 0.3],
];

/** Cells with their walls, drawn as walls and no outline: boxes, and round ones. */
const boxes = (
  loops: readonly Vec[][],
  fill: string,
  wall: string,
  width: number,
): Element[] => [
  facets(loops, fill, { key: "cells" }),
  walls(loops, wall, width),
];
const rounds = (
  key: string,
  loops: readonly Vec[][],
  fill: string,
  wall: string,
  width: number,
): Element[] => [soft(loops, fill, { key }), rings(loops, wall, width)];

const LEAF_WAYS: Ways = (() => {
  const water = Array.from({ length: WATERS }, (_, i): Vec[] => [
    [VEIN[0] - 0.21 + 0.21 * (i % 3), VEIN[1] + 0.23 - 0.2 * Math.floor(i / 3)],
    [-0.8, 0.1],
    [makerX - 0.105 + 0.21 * (i % 2), 0.9 - 0.23 * Math.floor(i / 2)],
  ]);
  const gas: Vec[] = [
    [STOMA.x, -1.75],
    [STOMA.x, -1.1],
    [0.74, -0.3],
  ];
  const oxygen = [0, 1, 2].map((j): Vec[] => [
    [makerX, 0.62 - 0.17 * j],
    [0.72, -0.1],
    [STOMA.x, -1.1],
    [STOMA.x, -1.6],
    [STOMA.x - 0.62 - 0.22 * (j % 2), -1.66 - 0.19 * j],
  ]);
  const carbonDioxide = [0, 1, 2].map((m): Vec[][] => {
    const inside: Vec = [0.72 + 0.12 * (m % 2), -0.04 - 0.21 * m];
    return [
      [[STOMA.x + 0.5 + 0.2 * (m % 2), -1.66 - 0.2 * m], ...gas, inside],
      [inside, inside],
      [inside, [makerX, 0.28 + 0.17 * m]],
    ];
  });
  return {
    scale: 0.74,
    water,
    carbonDioxide,
    oxygen,
    carriers: Array.from({ length: WATERS }, (_, i): [Vec, Vec] => {
      const at: Vec = [
        makerX - 0.105 + 0.21 * (i % 2),
        0.99 - 0.12 * Math.floor(i / 2),
      ];
      return [at, at];
    }),
    sugar: [
      [makerX, 0.46],
      [-0.5, 0.08],
      [VEIN[0], VEIN[1] - 0.3],
    ],
    newWater: [0, 1, 2].map((m): Vec => [makerX, 0.92 - 0.17 * m]),
  };
})();

function leaf(b: PhotosynthesisBuild): Drawing {
  const w = LEAF_WAYS;
  const atoms = atomsIn(w, b.make);
  const flesh = mix(b.color, "#f4f7dc", 0.62);
  const edge = darker(b.color, 0.14);
  const skin = darker(HUES.wall, 0.03);
  const seam = darker(HUES.wall, 0.34);
  const row = (
    y: number,
    tall: number,
    from: number,
    to: number,
    n: number,
  ) => {
    const wide = (to - from) / n;
    return Array.from({ length: n }, (_, i) =>
      cell(from + i * wide + 0.012, y, wide - 0.024, tall, 0.05),
    );
  };
  const { half, top, under, foot } = LEAF;
  const pore = STOMA.half + 0.16;
  const tall = Array.from({ length: PALISADE }, (_, i) => {
    const down = 0.06 * hashed(i, 3);
    return cell(
      -LEAF.half + i * WIDE + 0.03,
      LEAF.loose + down,
      WIDE - 0.06,
      LEAF.tall - LEAF.loose - down - 0.02,
      0.17,
    );
  });
  const loose = LOOSE.map(([x, y, rx, ry], i) =>
    Array.from({ length: 12 }, (_, j): Vec => {
      const a = (j / 12) * TAU;
      const r = 1 + 0.1 * libm.sin(3 * a + 5 * hashed(i, 2));
      return [x + rx * r * libm.cos(a), y + ry * r * libm.sin(a)];
    }),
  );
  const plastids: Vec[][] = [];
  for (let i = 0; i < PALISADE; i++) {
    const x = -LEAF.half + (i + 0.5) * WIDE;
    for (const side of [-1, 1]) {
      for (let j = 0; j < 5; j++) {
        plastids.push(
          oval([x + side * 0.225, 0.32 + 0.17 * j], 0.042, 0.07, 12),
        );
      }
    }
  }
  for (const [i, [x, y, rx, ry]] of LOOSE.entries()) {
    for (let j = 0; j < 6; j++) {
      const a = (j / 6) * TAU + i;
      plastids.push(
        oval(
          [x + 0.72 * rx * libm.cos(a), y + 0.72 * ry * libm.sin(a)],
          0.065,
          0.042,
          12,
          a + 90 * DEG,
        ),
      );
    }
  }
  const sheath = Array.from({ length: 12 }, (_, i) =>
    oval(spoke(VEIN, 0.52, (i / 12) * TAU), 0.125, 0.125, 12),
  );
  const vessels = [
    [-0.17, 0.22, 0.12],
    [0.04, 0.25, 0.1],
    [0.21, 0.19, 0.095],
    [-0.05, 0.06, 0.12],
    [0.15, 0.03, 0.09],
    [-0.23, 0.02, 0.085],
  ].map(([x, y, r]) => oval(add(VEIN, [x!, y!]), r!, r!, 16));
  const sieve = [
    [-0.2, -0.17],
    [-0.02, -0.16],
    [0.16, -0.17],
    [-0.12, -0.31],
    [0.07, -0.32],
  ].map(([x, y]) => oval(add(VEIN, [x!, y!]), 0.085, 0.075, 12));
  const guards = [-1, 1].map((side) =>
    oval([STOMA.x + side * (STOMA.half + 0.09), -1.33], 0.09, 0.14, 20),
  );
  const strands: [Vec, Vec][] = [];
  const green: [Vec, Vec][] = [];
  const colors = [
    { color: "#d9402f", x: -0.17, ends: 0.78 },
    { color: "#3866d6", x: 0.17, ends: 0.62 },
  ] as const;
  // Three beams of white light, each its red, its green and its blue.
  const beams = [-1.9, -0.62, 1.5];
  for (const x of beams) {
    strands.push([
      [x - 0.34, 2.28],
      [x, 1.5],
    ]);
    green.push([
      [x + 0.02, 1.5],
      [x + 0.4, 2.22],
    ]);
  }
  return {
    els: [
      ...part("air", [
        facets([cell(-LEAF.half, -2.2, 2 * LEAF.half, 3.6, 0.06)], HUES.air, {
          key: "sheet",
        }),
      ]),
      ...part("epidermis", [
        ...boxes(
          [
            ...row(LEAF.tall, top - LEAF.tall, -half, half, 7),
            ...row(under, foot - under, -half, STOMA.x - pore, 5),
            ...row(under, foot - under, STOMA.x + pore, half, 2),
          ],
          skin,
          seam,
          0.018,
        ),
      ]),
      ...part("cuticle", [
        strokes(
          [
            [
              [-LEAF.half + 0.02, LEAF.top + 0.02],
              [LEAF.half - 0.02, LEAF.top + 0.02],
            ],
          ],
          "#c9b26a",
          0.045,
        ),
      ]),
      ...part("palisade", [
        ...boxes(tall, flesh, edge, 0.028),
        // The cell the molecules are followed into.
        walls([tall[MAKER]!], darker(b.color, 0.3), 0.045),
      ]),
      ...part("spongy", [...rounds("cells", loose, flesh, edge, 0.026)]),
      ...part("bundleSheath", [
        ...rounds("cells", sheath, mix(flesh, "#ffffff", 0.35), edge, 0.02),
        soft([oval(VEIN, 0.43, 0.43, 24)], mix(flesh, "#ffffff", 0.55)),
      ]),
      ...part("xylem", [
        ...rounds("tubes", vessels, HUES.wet, HUES.xylem, 0.032),
      ]),
      ...part("phloem", [
        ...rounds(
          "tubes",
          sieve,
          HUES.phloem,
          darker(HUES.phloem, 0.25),
          0.018,
        ),
      ]),
      ...part("chloroplasts", [soft(plastids, darker(b.color, 0.06))]),
      ...part("stoma", [
        ...rounds(
          "guardCells",
          guards,
          HUES.guard,
          darker(HUES.guard, 0.28),
          0.024,
        ),
      ]),
      ...part("light", [
        ...rays(strands, HUES.light, 0.07),
        ...colors.flatMap(({ color, x, ends }) =>
          rays(
            beams.map((at): [Vec, Vec] => [
              [at + x * 0.35, 1.42],
              [at + x, ends],
            ]),
            color,
            0.035,
          ),
        ),
      ]),
      ...part("greenLight", rays(green, "#3f9c3a", 0.05)),
      ...DRAWN.flatMap((of) => molecules(atoms, of, w.scale)),
    ],
    anchors: {
      ...pointed(atoms),
      air: [1.1, -0.5],
      epidermis: [-2.1, 1.32],
      cuticle: [2.1, LEAF.top + 0.02],
      palisade: [2.2, 0.66],
      spongy: [1.62, -0.82],
      bundleSheath: spoke(VEIN, 0.52, 240 * DEG),
      xylem: add(VEIN, [-0.105, 0.13]),
      phloem: add(VEIN, [0.16, -0.17]),
      chloroplasts: [makerX + 0.225, 0.66],
      stoma: [STOMA.x + STOMA.half + 0.09, -1.33],
      light: [beams[1]! - 0.2, 1.96],
      greenLight: [beams[1]! + 0.24, 1.92],
    },
  };
}

// ----- The component --------------------------------------------------------------

interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

const draw = (b: PhotosynthesisBuild): Drawing =>
  b.view === "leaf" ? leaf(b) : chloroplast(b);

/** Every atom of a view at a count, for its tests. */
export const photosynthesisAtoms = (b: PhotosynthesisBuild): Atom[] =>
  atomsIn(b.view === "leaf" ? LEAF_WAYS : CHLOROPLAST_WAYS, b.make);

/** What an outline the author asks for runs round, and the shapes inside it. */
const SOLID: Readonly<Record<View, readonly string[]>> = {
  leaf: ["air"],
  chloroplast: ["envelope"],
};
const INKED = ["cells", "membranes", "outer"];

export function drawPhotosynthesis(b: PhotosynthesisBuild): Element[] {
  return [
    group(
      { key: "photosynthesis", trueColor: true, scaleWidth: true },
      lined(draw(b).els, b.outline, SOLID[b.view], INKED),
    ),
  ];
}

const REACH: Readonly<Record<View, readonly [number, number, number, number]>> =
  {
    leaf: [-LEAF.half - 0.03, -2.22, LEAF.half + 0.03, 2.32],
    chloroplast: [-3.52, -1.77, 3.52, 1.87],
  };

/** The layout box: the view's, the same at every count. */
export const photosynthesisBounds = (
  b: PhotosynthesisBuild,
): readonly [number, number, number, number] => REACH[b.view];

/** Every part some view draws at some count, in words. */
const NAMES: Readonly<Record<string, string>> = {
  light: "light",
  greenLight: "the green light a leaf gives back",
  water: "water",
  carbonDioxide: "carbon dioxide",
  oxygen: "oxygen",
  hydrogen: "the water's hydrogen",
  sugar: "the sugar",
  newWater: "the new water",
  cytoplasm: "the cell round it",
  envelope: "the envelope",
  stroma: "the stroma",
  starchGrains: "a starch grain",
  lamellae: "the lamellae",
  grana: "the other grana",
  thylakoids: "the thylakoids",
  calvinCycle: "the Calvin cycle",
  atp: "ATP",
  nadph: "NADPH",
  air: "the air in the leaf",
  epidermis: "the epidermis",
  cuticle: "the cuticle",
  palisade: "the palisade cells",
  spongy: "the spongy cells",
  bundleSheath: "the bundle sheath",
  xylem: "the xylem",
  phloem: "the phloem",
  chloroplasts: "the chloroplasts",
  stoma: "a stoma",
};

function absentOf(b: PhotosynthesisBuild): Record<string, string> {
  const here = drawnKeys(draw(b).els);
  const out: Record<string, string> = {};
  for (const key of Object.keys(NAMES)) {
    if (here.has(key)) {
      continue;
    }
    const counts = MAKE_STEPS.flatMap((_, make) =>
      drawnKeys(draw({ ...b, make }).els).has(key) ? [make] : [],
    );
    if (counts.length > 0) {
      out[key] =
        `${NAMES[key]} is not there at this count: it is drawn at "make" ${counts.join(", ")}`;
      continue;
    }
    const view = PHOTOSYNTHESIS_VIEWS.find((v) => v !== b.view)!;
    out[key] =
      `${NAMES[key]} is not drawn at this size: "view" "${view}" draws it`;
  }
  return out;
}

const props = z.object({
  /** Photosynthesis by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** The leaf cut across, or one chloroplast cut open. */
  view: z.enum(PHOTOSYNTHESIS_VIEWS).optional(),
  /** One sugar made, 0 to 4; MAKE_STEPS has the stops. */
  make: z.number().optional(),
  /** The green of its chloroplasts. */
  color: z.string().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): PhotosynthesisBuild {
  if (p.make !== undefined && (p.make < 0 || p.make > LAST)) {
    throw new RenderError(
      `"make" runs from 0 to ${LAST}, not ${p.make}`,
      "make",
    );
  }
  return {
    view: p.view ?? "leaf",
    make: p.make ?? 0,
    color: p.color === undefined ? "#4f9a3c" : named(p.color, {}),
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

/** The build its props make, for its tests. */
export const photosynthesisBuild = (
  given: Record<string, unknown>,
): PhotosynthesisBuild => buildOf(props.parse(given));

export const Photosynthesis = component({
  describe:
    "How a leaf makes sugar from light, water and carbon dioxide: view is leaf (cut across, with its vein and a stoma) or chloroplast (one cut open). make follows the same atoms in both, 0 to 4: 0 on their way in, 1 in, 2 the water split by light, 3 its oxygen gone, 4 a sugar made. An oxygen atom that came in water is blue and one that came in carbon dioxide red, so the oxygen let go is seen to be water's.",
  props,
  presets: "asset",
  render: (p: Props) => drawPhotosynthesis(buildOf(p)),
  anchors: (p: Props) => draw(buildOf(p)).anchors,
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: (p: Props) => photosynthesisBounds(buildOf(p)),
});
