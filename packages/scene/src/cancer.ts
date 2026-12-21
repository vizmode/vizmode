/**
 * Cancer: how one starts, grows and spreads (notebooks/assets.md, "how a
 * cancer grows and spreads"). A lining of tall cells stands on its
 * basement membrane, with a blood vessel in the tissue below it; beside
 * it is the line of descent, and a piece of bone.
 *
 * `grow` counts it: a change in one cell's genes, which all its offspring
 * have; a second, a third and a fourth, each in one of those offspring; a
 * lump over the membrane, and then through it; a vessel grown to it; a
 * cell carried off in the blood; the same cells grown in the bone. With
 * `benign` the lump grows on, and the membrane holds. No cell comes from
 * elsewhere, and none is ever repainted: a cell in the bone has the
 * colors and the marks of those it came from.
 */

import { lined, part } from "./cell-draw.ts";
import {
  add,
  dist,
  dots,
  facets,
  mid,
  rings,
  soft,
  stretch,
  strokes,
} from "./cell-geom.ts";
import type { Core, Site } from "./cell-pack.ts";
import {
  BODY,
  CHANGES,
  bodies,
  boxed,
  colorOf,
  cores,
  markAt,
  marks,
  packed,
} from "./cell-pack.ts";
import type { Red } from "./clot.ts";
import { HUES as CLOT, redCells } from "./clot.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { along, eased } from "./photosynthesis.ts";
import { hashed, through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

/** The places `grow` rests at. */
export const GROW_STEPS = [
  "a healthy lining on its basement membrane",
  "one change in one cell's genes, and its offspring all have it",
  "a second change in one of them, whose offspring pile up: a small lump",
  "a third, and a larger lump, still over the membrane",
  "a fourth: its cells break through the membrane, which makes it cancer",
  "a blood vessel grown to it, called by its signals",
  "a cell of it carried off in the blood",
  "that cell's offspring growing in the bone: the same cancer, not a cancer of bone",
] as const;
/** What the later steps are with a benign lump. */
export const BENIGN_STEPS =
  "the lump larger, the membrane pushed but whole, and no cell of it anywhere else";
const LAST = GROW_STEPS.length - 1;

export interface CancerBuild {
  readonly grow: number;
  readonly benign: boolean;
  readonly outline?: string | undefined;
}

const HUE = {
  ...BODY,
  fiber: CLOT.fiber,
  vessel: CLOT.lining,
  plasma: CLOT.plasma,
  signal: "#3f9488",
  marrow: "#eab7a4",
  marrowCell: "#b9768c",
  fat: "#fbefc8",
  between: "#e0b89c",
  boneCell: "#a8936a",
  line: CLOT.bar,
} as const;

// ----- Where things are --------------------------------------------------------------------

/** The piece of lining, and beside it the line of descent and the bone. */
const LEFT = -4.7;
const RIGHT = 1.25;
const BOTTOM = -2.5;
const TOP = 2.5;
const SIDE = 1.62;
const END = 4.7;
const BONE_TOP = -0.2;

/** Where the first changed cell stands, and how the lining's cells are. */
const X0 = -2.1;
const COLUMN = 0.42;
const TALL = 0.95;
const SKIN = 0.085;
const REACH = 0.262;

/** The middle of the break in the membrane, and half its width. */
const BREACH = { x: X0 + 1, half: 0.6 } as const;
const VESSEL = { y: -2.14, half: 0.25 } as const;
const WALL = 0.055;

// ----- The lump -------------------------------------------------------------------------------

/** One cell of the lump: its place, when it parts from another, and which. */
interface Lumped {
  readonly at: Vec;
  readonly born: number;
  readonly from: number;
  /** How many changes it has, once those have come. */
  readonly changes: number;
}

/** How long a cell takes to part from the one it came of. */
const PARTING = 0.16;
const STEP = 0.4;
const ROW = 0.35;
const lattice: readonly Vec[] = Array.from({ length: 7 }, (_, j) => j)
  .flatMap((j) =>
    Array.from({ length: 15 }, (_, i): Vec => {
      const odd = Math.abs(j) % 2 === 1 ? 0.5 : 0;
      const n = 20 * (j + 6) + i;
      return [
        (i - 7 + odd) * STEP + 0.07 * (hashed(n, 3) - 0.5),
        0.23 + j * ROW + 0.06 * (hashed(n, 5) - 0.5),
      ];
    }),
  )
  .map(([x, y]): Vec => (Math.hypot(x, y - 0.23) < 0.15 ? [0, 0.23] : [x, y]));

const oval = ([x, y]: Vec, a: number, b: number): number =>
  Math.sqrt((x * x) / (a * a) + (y * y) / (b * b));

/** How far a benign lump has pushed the membrane down, at its deepest. */
export const pushedAt = (b: CancerBuild): number =>
  b.benign ? 0.62 * eased(b.grow, 2.2, 6.8) : 0;
const pushedHere = (deep: number, x: number): number => {
  const u = clamp(Math.abs(x - X0) / 1.95);
  return -deep * libm.pow(0.5 + 0.5 * libm.cos(Math.PI * u), 0.85);
};
/** As high as a lump stands, whose lower cells go down with the membrane. */
const HIGH = 2.3;

/** When the lump has reached a place, from 0 to LAST, or never. */
function reachedAt(p: Vec, benign: boolean): number {
  const first = oval(p, 0.86, 1.45);
  if (first <= 1) {
    return 1.26 + 0.66 * clamp((first - 0.2) / 0.8);
  }
  const r = oval(p, benign ? 1.69 : 1.62, benign ? 2.1 : 2.02);
  if (r > 1) {
    return Infinity;
  }
  // A benign one is slower, and goes on growing.
  return 2.1 + (benign ? 4.5 : 0.8) * clamp((r - 0.45) / 0.55);
}

const nearestOlder = (
  all: readonly { readonly at: Vec; readonly born: number }[],
  i: number,
): number => {
  let best = 0;
  for (let j = 0; j < i; j++) {
    if (dist(all[j]!.at, all[i]!.at) < dist(all[best]!.at, all[i]!.at)) {
      best = j;
    }
  }
  return best;
};
function lumpOf(benign: boolean): readonly Lumped[] {
  const all = lattice
    .map((at) => {
      // Each has parted from its own by the whole count after it.
      const born = reachedAt(at, benign);
      return { at, born: Math.min(born, Math.ceil(born) - PARTING) };
    })
    .filter((c) => c.born < Infinity)
    .toSorted((p, q) => p.born - q.born);
  const out: Lumped[] = [];
  for (const [i, c] of all.entries()) {
    const from = nearestOlder(all, i);
    // The third change comes in one cell at the lump's right, and is had
    // by the cells that come of it.
    const third =
      !benign && c.born > 2 && (out[from]!.changes > 2 || c.at[0] > 0.05);
    out.push({ ...c, from, changes: third ? 3 : 2 });
  }
  return out;
}
const LUMP = lumpOf(false);
const BENIGN = lumpOf(true);

/** The cells through the membrane, from where they cross: place, when, from. */
const THROUGH: readonly (readonly [number, number, number, number])[] = [
  [-0.18, -0.12, 3.2, -1],
  [0.2, -0.1, 3.3, -1],
  [0.02, -0.46, 3.42, 0],
  [0.4, -0.44, 3.52, 1],
  [-0.37, -0.48, 3.56, 2],
  [0.22, -0.8, 3.64, 2],
  [-0.2, -0.82, 3.68, 2],
  [0.78, -0.47, 3.7, 3],
  [0.6, -0.82, 3.74, 5],
  [-0.74, -0.53, 3.76, 4],
  [-0.62, -0.88, 3.8, 6],
  [1.18, -0.62, 3.72, 7],
];
/** Those that go into the vessel: which it parts from, and when. */
const LEAVES = [
  { from: 5, at: 5.02, place: [0.02, -1.04] },
  { from: 6, at: 5.24, place: [-0.42, -1.02] },
] as const;

/** A cell's place as it parts from the one it came of. */
const placed = (from: Vec, to: Vec, t: number, born: number): Vec =>
  mid(from, to, eased(t, born, born + PARTING));

interface Cell extends Site {
  readonly changes: number;
  readonly k: number;
  readonly splits?: number;
  readonly turn?: number;
}

/** The lump's cells now, their places from X0 on and up from the membrane. */
export function lumpCells(b: CancerBuild): Cell[] {
  const t = b.grow;
  const all = b.benign ? BENIGN : LUMP;
  const deep = pushedAt(b);
  const room = lerp(0.95, REACH + 0.05 * deep, eased(t, 1.25, 1.85));
  const places: Vec[] = [];
  const out: Cell[] = [];
  for (const [k, c] of all.entries()) {
    places.push(k === 0 ? c.at : placed(places[c.from]!, c.at, t, c.born));
    if (c.born > t && k > 0) {
      break;
    }
    // Some are drawn dividing, more of them where more changes add up.
    const often = b.benign ? 0.07 : 0.17;
    const splits =
      k > 2 && hashed(k, 31) < often
        ? 0.55 * eased(t, c.born + 0.1, c.born + 0.4)
        : 0;
    out.push({
      at: add(places[k]!, [
        X0,
        pushedHere(deep, X0 + places[k]![0]) *
          clamp(1 - (places[k]![1] - 0.23) / HIGH),
      ]),
      r: room,
      changes:
        c.changes === 3
          ? lerp(2, 3, eased(t, 2.1, 2.3))
          : lerp(1, 2, eased(t, 1.1, 1.25)),
      k,
      splits,
      turn: 3 * hashed(k, 33),
    });
  }
  return t < 1 ? [] : out;
}
/** How many cells of the lump there are, the two over it that came first too. */
export const lumpSize = (b: CancerBuild): number => lumpCells(b).length;

/** The cells that are through the membrane, or on their way. */
export function throughAt(b: CancerBuild): Cell[] {
  const t = b.grow;
  if (b.benign || t <= THROUGH[0]![2]) {
    return [];
  }
  const places: Vec[] = [];
  return THROUGH.flatMap(([x, y, born, from], k): Cell[] => {
    const to: Vec = [BREACH.x + x, y];
    const start: Vec = from < 0 ? [BREACH.x + x, 0.2] : places[from]!;
    places.push(placed(start, to, t, born));
    return t < born
      ? []
      : [
          {
            at: places[k]!,
            r: REACH,
            changes: 4,
            k,
            splits: [3, 10].includes(k) ? 0.5 * eased(t, 3.8, 4) : 0,
            turn: 0.8 + k,
          },
        ];
  });
}
/** How far the membrane is broken, 0 to 1. */
export const brokenAt = (b: CancerBuild): number =>
  b.benign ? 0 : eased(b.grow, 3.1, 3.6);

// ----- The lining ------------------------------------------------------------------------------

interface Column {
  readonly x0: number;
  readonly x1: number;
  readonly k: number;
  readonly changes: number;
}
/** The changed cell's offspring either side of it, and when each is there. */
const OFFSPRING: Readonly<Record<number, number>> = {
  "-1": 0.42,
  "1": 0.55,
  "-2": 0.68,
  "2": 0.78,
};
/** The lining's cells, pushed aside as the changed ones come between them. */
function columnsAt(b: CancerBuild, lump: readonly Cell[]): Column[] {
  const t = b.grow;
  const low = lump.filter((c) => c.at[1] < 1 && c.at[1] > -0.05);
  const out: Column[] = [];
  for (const s of [-1, 1] as const) {
    const pushed =
      t < 1.2
        ? COLUMN / 2
        : Math.max(COLUMN / 2, ...low.map((c) => s * (c.at[0] - X0) + 0.17));
    let x = X0 + s * pushed;
    for (let k = 1; k <= 12; k++) {
      const there = OFFSPRING[s * k];
      const wide =
        COLUMN *
        (there === undefined ? 1 : eased(t, there, there + 0.18)) *
        (1 + 0.12 * (hashed(s * k + 20, 7) - 0.5));
      const next = x + s * wide;
      out.push({
        x0: Math.min(x, next),
        x1: Math.max(x, next),
        k: s * k,
        changes: there === undefined ? 0 : 1,
      });
      x = next;
    }
  }
  return [
    ...out,
    ...(lump.length > 0
      ? []
      : [
          {
            x0: X0 - COLUMN / 2,
            x1: X0 + COLUMN / 2,
            k: 0,
            changes: eased(t, 0.15, 0.35),
          },
        ]),
  ].filter((c) => c.x1 - c.x0 > 0.03 && c.x1 > LEFT && c.x0 < RIGHT);
}

// ----- The vessels --------------------------------------------------------------------------------

/** The new vessel's way: up from the old one, under the cells, and back. */
const LOOP: readonly Vec[] = through(
  (
    [
      [-1.5, VESSEL.y + 0.1],
      [-1.42, -1.62],
      [-1.02, -1.3],
      [-0.4, -1.34],
      [0.2, -1.28],
      [0.82, -1.22],
      [1.3, -1.36],
      [1.52, -1.72],
      [1.62, VESSEL.y + 0.1],
    ] as const
  ).map(([x, y]): Vec => [BREACH.x + x, y]),
  6,
);
/** Shoots off it, to the cells further out. */
const SHOOTS: readonly (readonly Vec[])[] = [
  [
    [BREACH.x + 1.3, -1.36],
    [BREACH.x + 1.55, -1.02],
    [BREACH.x + 1.5, -0.66],
  ],
  [
    [BREACH.x - 1.02, -1.3],
    [BREACH.x - 1.18, -0.94],
    [BREACH.x - 1.08, -0.62],
  ],
];
const LOOP_HALF = 0.15;
/** How far the new vessel has grown, 0 to 1. */
export const vesselAt = (b: CancerBuild): number =>
  b.benign ? 0 : eased(b.grow, 4.15, 4.8);

function vesselLines(u: number): Vec[][] {
  if (u <= 0) {
    return [];
  }
  const shoots = clamp((u - 0.75) / 0.25);
  return [
    ...(u >= 0.7
      ? [[...LOOP]]
      : [
          stretch(LOOP, 0, (0.52 * u) / 0.7),
          stretch(LOOP, 1 - (0.5 * u) / 0.7, 1),
        ]),
    ...(shoots < 0.1
      ? []
      : SHOOTS.map((l) => stretch(through(l, 5), 0, shoots))),
  ];
}

// ----- Carried off ----------------------------------------------------------------------------------

const IN_BONE: Vec = [3.22, -1.22];
/** The way of the cell that settles, from the lump to the bone. */
const WAY: readonly (readonly [number, Vec])[] = [
  [5.16, [BREACH.x + 0.02, -1.04]],
  [5.36, [BREACH.x + 0.1, -1.3]],
  [5.72, [BREACH.x + 1.34, -1.42]],
  [5.84, [BREACH.x + 1.62, VESSEL.y + 0.02]],
  [6, [0.92, VESSEL.y + 0.02]],
  [6.36, [2.7, VESSEL.y + 0.02]],
  [6.52, [3.05, VESSEL.y + 0.26]],
  [6.64, IN_BONE],
];
/** The other goes the same way behind it, and dies in the blood. */
const BEHIND = 0.24;
export const wayAt = (t: number): Vec => {
  const i = WAY.findIndex(([at]) => t < at);
  if (i <= 0) {
    return (i === 0 ? WAY[0] : WAY.at(-1))![1];
  }
  const [[a, p], [z, q]] = [WAY[i - 1]!, WAY[i]!];
  if (a === 5.36) {
    // Along the new vessel, whose middle it keeps to.
    const u = (t - a) / (z - a);
    return along(LOOP, lerp(0.56, 0.87, u));
  }
  return mid(p, q, (t - a) / (z - a));
};
/** The cells grown in the bone: place from the first, when, and from which. */
const SETTLED: readonly (readonly [number, number, number, number])[] = [
  [0, 0, 6.6, 0],
  [0.38, 0.06, 6.7, 0],
  [0.16, 0.38, 6.75, 0],
  [-0.22, 0.33, 6.79, 0],
  [-0.39, -0.02, 6.82, 0],
  [0.54, 0.4, 6.85, 1],
  [0.76, 0.06, 6.87, 1],
  [0.2, -0.33, 6.8, 0],
  [-0.44, -0.4, 6.9, 4],
];
export function settledAt(b: CancerBuild): Cell[] {
  const t = b.grow;
  if (b.benign || t < SETTLED[0]![2]) {
    return [];
  }
  const places: Vec[] = [];
  return SETTLED.flatMap(([x, y, born, from], k): Cell[] => {
    const to = add(IN_BONE, [x, y]);
    places.push(
      k === 0 ? wayAt(t) : mid(places[from]!, to, eased(t, born, born + 0.1)),
    );
    return t < born
      ? []
      : [
          {
            at: places[k]!,
            r: REACH,
            changes: 4,
            k,
            splits: k === 5 ? 0.5 * eased(t, 6.9, 7) : 0,
            turn: 0.4,
          },
        ];
  });
}

// ----- The line of descent ----------------------------------------------------------------------------

const ROWS = [2.26, 1.86, 1.46, 1.06, 0.66, 0.2] as const;
const ROOT = 1.86;
const now = (t: number): number => ROOT + 0.37 * t;
/** When each change comes, and when the cell that settles leaves. */
export const CAME = [0.3, 1.15, 2.15, 3.1] as const;
const PARTS = 5.1;
const TIP = 0.165;

interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

/** The lining's cells as a tree: each row the cells with one change more. */
function descent(b: CancerBuild): Drawing & {
  readonly tips: readonly Core[];
} {
  const t = b.grow;
  const rows = CAME.slice(0, b.benign ? 2 : 4).filter((at) => t > at + 0.02);
  const forks = !b.benign && t > PARTS + 0.1;
  const x = now(t);
  const lines: Vec[][] = [
    [
      [ROOT - 0.12, ROWS[0]],
      [x, ROWS[0]],
    ],
    ...rows.map((at, k): Vec[] => [
      [now(at), ROWS[k]!],
      [now(at), ROWS[k + 1]!],
      [x, ROWS[k + 1]!],
    ]),
    ...(forks
      ? [
          [
            [now(PARTS), ROWS[4]],
            [now(PARTS), ROWS[5]],
            [x, ROWS[5]],
          ] as Vec[],
        ]
      : []),
  ];
  const tips: Core[] = [
    ...[0, ...rows.map((_, k) => k + 1)].map((changes) => ({
      at: [x + 0.1, ROWS[changes]!] as Vec,
      r: 0.62 * TIP,
      changes,
    })),
    ...(forks
      ? [{ at: [x + 0.1, ROWS[5]] as Vec, r: 0.62 * TIP, changes: 4 }]
      : []),
  ];
  const step = (at: number, k: number): Vec => [
    now(at),
    (ROWS[k]! + ROWS[k + 1]!) / 2,
  ];
  const bony = forks ? eased(t, 6.5, 6.8) : 0;
  return {
    tips,
    anchors: { descent: [(now(rows.at(-1) ?? 0) + x) / 2, ROWS[rows.length]!] },
    els: [
      ...lines.map((l, i) =>
        strokes(
          l.slice(1).map((p, j) => [l[j]!, p]),
          HUE.line,
          0.035,
          { key: `line${i}` },
        ),
      ),
      ...(bony < 0.05
        ? []
        : [
            dots([[x + 0.1, ROWS[5], lerp(TIP, 0.25, bony)]], HUE.bone, {
              key: "inBone",
            }),
          ]),
      ...tips.flatMap((c, i) => [
        dots([[...c.at, TIP] as const], colorOf(c.changes), {
          key: `tip${i}`,
        }),
        rings(
          [
            Array.from({ length: 14 }, (_, k): Vec => {
              const a = (k / 14) * 2 * Math.PI;
              return add(c.at, [TIP * libm.cos(a), TIP * libm.sin(a)]);
            }),
          ],
          HUE.membrane,
          0.018,
          { key: `rim${i}` },
        ),
      ]),
      ...cores(tips),
      ...rows.flatMap((at, k) => [
        dots([[...step(at, k), 0.085] as const], HUE.nucleus, {
          key: `step${k}`,
        }),
        dots([[...step(at, k), 0.052] as const], CHANGES[k]!, {
          key: `came${k}`,
        }),
      ]),
    ],
  };
}

// ----- Drawn -----------------------------------------------------------------------------------------------

const slab = (x0: number, x1: number, y0: number, y1: number): Vec[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
const xs = (a: number, z: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => lerp(a, z, i / n));

/** Bone's beams, and the marrow's cells between them. */
const BEAMS: readonly (readonly Vec[])[] = [
  [
    [1.5, -0.1],
    [4.8, -0.1],
    [4.8, -0.52],
    [4.3, -0.5],
    [4.14, -0.78],
    [3.95, -0.52],
    [3.2, -0.44],
    [2.6, -0.5],
    [2.44, -0.95],
    [2.5, -1.4],
    [2.3, -1.48],
    [2.2, -1.0],
    [2.12, -0.54],
    [1.5, -0.5],
  ],
  [
    [4.8, -1.02],
    [4.45, -1.1],
    [4.32, -1.5],
    [4.42, -1.72],
    [4.8, -1.66],
  ],
  [
    [1.5, -1.2],
    [1.82, -1.28],
    [1.98, -1.62],
    [1.8, -1.78],
    [1.5, -1.72],
  ],
];
const OSTEOCYTES: readonly Vec[] = [
  [1.95, -0.34],
  [2.75, -0.32],
  [3.5, -0.3],
  [4.5, -0.32],
  [2.34, -0.86],
  [2.39, -1.28],
  [4.6, -1.36],
  [1.72, -1.5],
];
const MARROW: readonly (readonly [number, number, number])[] = Array.from(
  { length: 60 },
  (_, n) =>
    [
      SIDE + 0.12 + 2.85 * ((n * 0.754878) % 1),
      -0.5 - 1.32 * ((n * 0.56984) % 1),
      0.05 + 0.02 * hashed(n, 41),
    ] as const,
);
const FAT: readonly (readonly [number, number, number])[] = [
  [2.02, -0.86, 0.17],
  [3.94, -1.28, 0.2],
  [2.78, -1.66, 0.15],
  [3.74, -0.72, 0.13],
];

const FIBERS: readonly (readonly Vec[])[] = Array.from(
  { length: 22 },
  (_, n) => {
    const x = lerp(LEFT - 0.2, RIGHT, (n * 0.7549) % 1);
    const y = -0.25 - 1.5 * ((n * 0.5698) % 1);
    const long = 0.5 + 0.5 * hashed(n, 51);
    const tilt = 0.3 * (hashed(n, 52) - 0.5);
    return [0, 0.33, 0.67, 1].map((u): Vec => [
      x + long * u,
      y + tilt * u + 0.05 * libm.sin(5 * u + n),
    ]);
  },
);

function drawing(b: CancerBuild): Drawing {
  const t = b.grow;
  const lump = lumpCells(b);
  const through0 = throughAt(b);
  const settled = settledAt(b);
  const broken = brokenAt(b);
  const grown = vesselAt(b);
  const deep = pushedAt(b);
  const floor = (x: number): number => pushedHere(deep, x);

  // ----- Those on their way in the blood.
  const riders: Cell[] = LEAVES.flatMap((l, i) => {
    const gone = i === 0 ? t : t - BEHIND;
    const dying = i === 0 ? 0 : eased(t, 6.05, 6.4);
    if (
      b.benign ||
      t < l.at ||
      dying === 1 ||
      (i === 0 && settled.length > 0)
    ) {
      return [];
    }
    const out: Vec = add([BREACH.x, 0], [...l.place]);
    const start = THROUGH[l.from]!;
    const from: Vec = [BREACH.x + start[0], start[1]];
    const at =
      gone < WAY[0]![0]
        ? mid(from, out, eased(t, l.at, l.at + 0.14))
        : mid(out, wayAt(gone), eased(gone, WAY[0]![0], WAY[1]![0]));
    return [{ at, r: lerp(0.2, 0.09, dying), changes: 4, k: i, splits: 0 }];
  });

  // ----- Every cell's outline.
  const columns = columnsAt(b, lump);
  // The first keeps to the room of the tall cell it was until it divides.
  const far = Math.max(0, ...lump.map((c) => Math.abs(c.at[0] - X0)));
  const wide = COLUMN / 2 - 0.012 + far + 0.08 * clamp(far / 0.2);
  const high = Math.max(TALL, ...lump.map((c) => c.at[1] + REACH + 0.1));
  const lumped = packed([...lump, ...through0], (loop, i) => {
    if (i < lump.length) {
      const c = lump[i]!;
      const crossing =
        broken > 0.3 && Math.abs(c.at[0] - BREACH.x) < BREACH.half + 0.1;
      const under = crossing ? -0.3 : floor(c.at[0]) + 0.012;
      return boxed(loop, [X0 - wide, under, X0 + wide, high]);
    }
    const c = through0[i - lump.length]!;
    return c.at[1] > -0.3 ? loop : boxed(loop, [LEFT, -3, RIGHT, -SKIN - 0.02]);
  });
  const lumpLoops = lump.map((c, i) => ({
    loop: lumped[i]!,
    changes: Math.round(c.changes),
  }));
  const throughLoops = through0.map((_, i) => ({
    loop: lumped[lump.length + i]!,
    changes: 4,
  }));
  const columnLoops = columns.map((c) => ({
    loop: [
      ...xs(c.x0 + 0.012, c.x1 - 0.012, 3).map((x): Vec => [
        x,
        floor(x) + 0.012,
      ]),
      [c.x1 - 0.012 - 0.01 * hashed(c.k, 13), 0.5] as Vec,
      [c.x1 - 0.012, TALL + 0.03 * (hashed(c.k, 11) - 0.5)] as Vec,
      [(c.x0 + c.x1) / 2, TALL + 0.03] as Vec,
      [c.x0 + 0.012, TALL + 0.03 * (hashed(c.k, 12) - 0.5)] as Vec,
      [c.x0 + 0.012 + 0.01 * hashed(c.k, 14), 0.5] as Vec,
    ],
    changes: Math.round(c.changes),
  }));
  const loose = (all: readonly Cell[]) =>
    packed(all).map((loop) => ({ loop, changes: 4 }));

  // ----- Their nuclei: larger in the cells with more changes.
  const size = (n: number): number => 0.1 + 0.011 * n;
  const columnCores: Core[] = columns.map((c) => ({
    at: [
      (c.x0 + c.x1) / 2,
      0.3 + 0.05 * hashed(c.k, 15) + floor((c.x0 + c.x1) / 2),
    ],
    r: size(c.changes) * clamp((c.x1 - c.x0) / COLUMN),
    changes: c.changes,
    tall: 1.45,
  }));
  const cellCores = (all: readonly Cell[]): Core[] =>
    all.map((c) => ({
      at: c.at,
      r: size(c.changes) * Math.min(1, c.r / 0.2),
      changes: c.changes,
      splits: c.splits ?? 0,
      turn: c.turn ?? 0,
    }));
  // While it fills a tall cell's room, its nucleus stays where theirs are.
  const lumpCores = cellCores(lump).map((c) =>
    lump.length === 1 ? { ...c, at: [X0, 0.32] as Vec, tall: 1.45 } : c,
  );
  const inTissue = [
    ...columnCores,
    ...lumpCores,
    ...cellCores(through0),
  ].filter((c) => c.at[0] > LEFT - 0.2 && c.at[0] < RIGHT + 0.2);
  const elsewhere = [...cellCores(riders), ...cellCores(settled)];
  const tree = descent(b);

  // ----- The membrane, whole or broken.
  const gap = broken * BREACH.half;
  const bandOf = (a: number, z: number): Vec[] => [
    ...xs(a, z, 40).map((x): Vec => [x, floor(x)]),
    ...xs(z, a, 40).map((x): Vec => [x, floor(x) - SKIN]),
  ];
  const bands =
    gap < 0.02
      ? [bandOf(LEFT, RIGHT)]
      : [[...bandOf(LEFT, BREACH.x - gap)], [...bandOf(BREACH.x + gap, RIGHT)]];

  // ----- The blood.
  const flow = 1.1 * t;
  const red = (x0: number, x1: number, n: number, salt: number): Red[] =>
    Array.from({ length: n }, (_, i): Red => {
      const u =
        ((i + 0.4 * hashed(i, salt)) / n + (flow * 0.9) / (x1 - x0)) % 1;
      return {
        at: [
          lerp(x0 - 0.2, x1 + 0.2, u),
          VESSEL.y + 0.16 * (hashed(i, salt + 1) - 0.5),
        ],
        a: 0.6 * (hashed(i, salt + 2) - 0.5) + u,
        face: 0.15 + 0.5 * hashed(i, salt + 3),
      };
    }).filter((c) => riders.every((r) => dist(r.at, c.at) > r.r + 0.17));
  const inLoop: Red[] =
    grown < 1
      ? []
      : Array.from({ length: 6 }, (_, i): Red => {
          const u = (i / 6 + 0.27 * flow) % 1;
          return { at: along(LOOP, u), a: 3 * u + i, face: 0.2 };
        }).filter((c) => riders.every((r) => dist(r.at, c.at) > r.r + 0.15));
  const lines = vesselLines(grown);
  const signals = Array.from({ length: 16 }, (_, n) => {
    const out = eased(t, 3.7 + 0.015 * n, 4 + 0.02 * n);
    const a = lerp(-2.75, -0.4, (n * 0.618) % 1);
    const far = lerp(0.2, 1.25, hashed(n, 61)) * out;
    const p: Vec = [
      BREACH.x + 0.1 + (0.75 + far) * 1.15 * libm.cos(a),
      -0.55 + (0.62 + far * 0.75) * libm.sin(a),
    ];
    return { p, out };
  }).filter(
    ({ p, out }) =>
      !b.benign && out > 0.1 && p[1] < -0.2 && p[1] > VESSEL.y + 0.34,
  );

  // What is between the lump and the cells either side of it, low down.
  const piled = lump.length > 1;
  const edge = (s: 1 | -1): number =>
    s *
    Math.min(
      ...columns
        .filter((c) => c.k * s > 0)
        .map((c) => s * (s > 0 ? c.x0 : c.x1)),
    );
  const [near, other] = [edge(-1), edge(1)];
  const backing: Vec[] = [
    ...xs(near, other, 24).map((x): Vec => [x, floor(x)]),
    [other, TALL - 0.4],
    [near, TALL - 0.4],
  ];

  const tissue = facets(
    [
      [
        ...xs(LEFT, RIGHT, 40).map((x): Vec => [x, floor(x) - SKIN / 2]),
        [RIGHT, BOTTOM],
        [LEFT, BOTTOM],
      ],
    ],
    HUE.tissue,
    { key: "bed" },
  );
  const here = (key: string, els: readonly Element[]): Element =>
    group({ key, clip: slab(LEFT, RIGHT, BOTTOM, TOP) }, els);
  const there = (key: string, els: readonly Element[]): Element =>
    group({ key, clip: slab(SIDE, END, BOTTOM, BONE_TOP) }, els);
  const pipes = (half: number): Vec[][] => [
    slab(LEFT, RIGHT, VESSEL.y - half, VESSEL.y + half),
    slab(SIDE, END, VESSEL.y - half, VESSEL.y + half),
  ];
  const at0 = (cells: readonly Cell[], pick: number): Vec | undefined =>
    cells.length === 0
      ? undefined
      : cells[Math.min(pick, cells.length - 1)]!.at;
  const changed = columnLoops.filter((c) => c.changes > 0);
  // The healthy cell furthest from the edge it is cut at.
  const healthy = columnCores
    .filter((c) => c.changes === 0)
    .reduce((a, c) => {
      const room = (p: Core): number =>
        Math.min(p.at[0] - LEFT, RIGHT - p.at[0], 0.6);
      return room(c) > room(a) ? c : a;
    });
  const firstChanged = columns.find((c) => c.changes > 0.5 && c.k === -1);
  const only = columns.find((c) => c.k === 0 && c.changes > 0.5);
  const when = (key: string, p: Vec | undefined): Record<string, Vec> =>
    p === undefined ? {} : { [key]: p };
  const clearRed = (all: readonly Red[]): Vec | undefined =>
    all.find((c) => c.at[0] > LEFT + 0.2 && c.at[0] < RIGHT - 0.2)?.at;
  const reds = red(LEFT, RIGHT, 9, 71);
  return {
    els: [
      ...part("tissue", [
        tissue,
        here("fibers", [strokes(FIBERS, HUE.fiber, 0.022, { key: "strands" })]),
      ]),
      ...part("marrow", [
        there("within", [
          facets([slab(SIDE, END, BOTTOM, BONE_TOP)], HUE.marrow, {
            key: "ground",
          }),
          dots(MARROW, HUE.marrowCell, { key: "cells" }),
          dots(FAT, HUE.fat, { key: "fat" }),
        ]),
      ]),
      ...part("bone", [
        there("within", [
          soft(BEAMS, HUE.bone, { key: "beams" }),
          dots(
            OSTEOCYTES.map((p) => [...p, 0.035] as const),
            HUE.boneCell,
            { key: "cells" },
          ),
        ]),
      ]),
      ...part("bloodVessel", [
        facets(pipes(VESSEL.half), HUE.vessel, { key: "wall" }),
      ]),
      ...(lines.length === 0
        ? []
        : part("newVessels", [
            here("wall", [
              strokes(lines, HUE.vessel, 2 * LOOP_HALF, { key: "tubes" }),
            ]),
          ])),
      ...part("plasma", [
        facets(pipes(VESSEL.half - WALL), HUE.plasma, { key: "along" }),
        ...(lines.length === 0
          ? []
          : [
              here("within", [
                strokes(lines, HUE.plasma, 2 * (LOOP_HALF - 0.04), {
                  key: "tubes",
                }),
              ]),
            ]),
      ]),
      ...part("wayThere", [
        dots(
          [-0.1, 0, 0.1].map(
            (x) => [(RIGHT + SIDE) / 2 + x, VESSEL.y, 0.028] as const,
          ),
          HUE.line,
        ),
      ]),
      ...part("redCells", [
        here("passing", redCells([...reds, ...inLoop], 0.27)),
        there("inBone", redCells(red(SIDE, END, 5, 81), 0.27)),
      ]),
      ...(signals.length === 0
        ? []
        : part("signal", [
            dots(
              signals.map(({ p, out }) => [...p, 0.036 * out] as const),
              HUE.signal,
              { key: "sent" },
            ),
          ])),
      ...part("basementMembrane", [
        facets(bands, HUE.basementMembrane, { key: "band" }),
      ]),
      ...part("epithelium", [
        here("cells", bodies(columnLoops.filter((c) => c.changes === 0))),
      ]),
      ...(changed.length + (piled ? 0 : lump.length) === 0
        ? []
        : part("changedCells", [
            here("cells", [
              ...bodies([...changed, ...(piled ? [] : lumpLoops)]),
            ]),
          ])),
      ...(!piled
        ? []
        : part("lump", [
            here("between", [facets([backing], HUE.between, { key: "fluid" })]),
            here("cells", bodies(lumpLoops)),
          ])),
      ...(throughLoops.length === 0
        ? []
        : part("cancerCells", [here("cells", bodies(throughLoops))])),
      ...(settled.length === 0
        ? []
        : part("settled", [there("cells", bodies(loose(settled)))])),
      ...(riders.length === 0
        ? []
        : part("travelingCell", [
            group({ key: "cells", clip: slab(LEFT, END, BOTTOM, TOP) }, [
              ...bodies(loose(riders)),
            ]),
          ])),
      ...part("descent", tree.els),
      ...part("nuclei", [
        here("here", cores(inTissue)),
        ...(elsewhere.length === 0
          ? []
          : [group({ key: "elsewhere" }, cores(elsewhere))]),
      ]),
      ...(t < 0.17
        ? []
        : part("changes", [
            here("here", marks(inTissue)),
            ...(elsewhere.length === 0
              ? []
              : [group({ key: "elsewhere" }, marks(elsewhere))]),
            group({ key: "descent" }, marks(tree.tips)),
          ])),
    ],
    anchors: {
      tissue: [LEFT + 0.4, -1.1],
      basementMembrane: [LEFT + 1.1, -SKIN / 2],
      epithelium: [healthy.at[0], 0.75],
      bone: [4.5, -0.34],
      marrow: [4.12, -1.72],
      wayThere: [(RIGHT + SIDE) / 2, VESSEL.y],
      bloodVessel: [LEFT + 0.6, VESSEL.y + VESSEL.half - WALL / 2],
      plasma: [LEFT + 0.2, VESSEL.y],
      nuclei: healthy.at,
      ...tree.anchors,
      ...when("redCells", clearRed(reds)),
      ...when(
        "changedCells",
        firstChanged !== undefined
          ? [(firstChanged.x0 + firstChanged.x1) / 2, 0.75]
          : only === undefined
            ? undefined
            : [X0, 0.75],
      ),
      ...when("lump", lump.length > 1 ? add([X0, 0], [0.1, 1]) : undefined),
      ...when("cancerCells", at0(through0, 6)),
      ...when("settled", at0(settled, 0)),
      ...when("travelingCell", at0(riders, 0)),
      ...when("signal", signals[0]?.p),
      ...when("newVessels", grown > 0 ? along(LOOP, 0.16 * grown) : undefined),
      ...when("changes", t < 0.17 ? undefined : markAt(tree.tips.at(-1)!, 0)),
    },
  };
}

// ----- The component -----------------------------------------------------------------------------------------

const props = z.object({
  /** A cancer by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 1 to 4 each a change in one line of cells, 2 and 3 a lump, 4 through the membrane, 5 a vessel grown to it, 6 a cell carried off, 7 grown in bone. */
  grow: z.number().default(0),
  /** A lump that stops at two changes: it grows on, and the membrane holds. */
  benign: z.boolean().default(false),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): CancerBuild {
  if (p.grow < 0 || p.grow > LAST) {
    throw new RenderError(
      `"grow" counts the steps from a healthy lining to cells of it growing in the bone, from 0 to ${LAST}, not ${p.grow}`,
      "grow",
    );
  }
  return {
    grow: p.grow,
    benign: p.benign,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
/** The build its props make, for its tests. */
export const cancerBuild = (given: Record<string, unknown>): CancerBuild =>
  buildOf(props.parse(given));
export const drawCancer = (b: CancerBuild): Element[] => drawing(b).els;
export const cancerAnchors = (b: CancerBuild): Readonly<Record<string, Vec>> =>
  drawing(b).anchors;

function absentOf(b: CancerBuild): Record<string, string> {
  const here = drawnKeys(drawing(b).els);
  const held = b.benign
    ? `with "benign" the lump stays over its membrane, so nothing of it goes anywhere else`
    : undefined;
  const why: Readonly<Record<string, string>> = {
    changes: `no gene has changed yet: the first does from "grow" 0 to 1`,
    changedCells: `no cell has changed yet: the first does from "grow" 0 to 1`,
    lump: `the lump grows from "grow" 1 to 2`,
    cancerCells:
      held ??
      `no cell is through the membrane yet: they are from "grow" 3 to 4`,
    signal: held ?? `its signals go out from "grow" 4`,
    newVessels: held ?? `the new vessel grows from "grow" 4 to 5`,
    travelingCell:
      held ??
      (b.grow < 5.5
        ? `no cell is in the blood yet: one is at "grow" 6`
        : `the cell has settled, as "settled"`),
    settled:
      held ?? `no cell has settled yet: they grow in the bone at "grow" 7`,
  };
  return Object.fromEntries(Object.entries(why).filter(([k]) => !here.has(k)));
}

export const Cancer = component({
  describe:
    "How a cancer starts, grows and spreads. Changes adding up in one line of the body's own cells, a lump, through the basement membrane, a vessel grown to it, a cell carried off to the bone; and a benign lump, which stays.",
  props,
  presets: "asset",
  render: (p: Props): Element[] => {
    const b = buildOf(p);
    return [
      group(
        { key: "cancer", trueColor: true, scaleWidth: true },
        lined(
          drawCancer(b),
          b.outline,
          ["tissue", "marrow"],
          ["bed", "ground"],
        ),
      ),
    ];
  },
  anchors: (p: Props) => cancerAnchors(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => [LEFT - 0.02, BOTTOM - 0.02, END + 0.02, TOP + 0.02] as const,
});
