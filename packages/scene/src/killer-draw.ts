/**
 * A killer T cell among the cells of a tissue (killer-cell.ts): where it
 * is at any moment, what it reads on each cell, and how the infected one
 * it finds dies.
 *
 * A cell of the tissue is 1.6 units across and the T cell is to its
 * scale. What is on them and between them is not.
 */

import type { Element } from "./draw.ts";
import { mix } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import {
  DEG,
  TAU,
  add,
  dist,
  dots,
  facets,
  inside,
  mid,
  putAll,
  ramp,
  rings,
  roundOutline,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import { part } from "./cell-draw.ts";
import { crossed } from "./virus-infect.ts";

/** What is true at each whole number of the count. */
export const STEPS = [
  "it reads a healthy cell, whose peptides its receptors don't fit",
  "its receptors fit a piece of the virus on the infected cell, and it holds on",
  "its granules have opened into the gap, and granzymes are in by the pores",
  "the infected cell shrinks and blebs, its membrane whole",
  "it has broken into apoptotic bodies, and the T cell has let go, unharmed",
  "the T cell has found the next infected cell",
] as const;
export const LAST = STEPS.length - 1;

export const PAINTED = [
  "killerTCell",
  "killerNucleus",
  "cytoplasm",
  "membrane",
  "nucleus",
  "chromatin",
  "mitochondria",
  "receptors",
  "cd8",
  "mhc",
  "ownPeptides",
  "viralPeptides",
  "virus",
  "granules",
  "perforin",
  "granzymes",
] as const;
export type KillerColors = Readonly<Record<(typeof PAINTED)[number], string>>;

export interface KillerBuild {
  readonly at: number;
  readonly colors: KillerColors;
}

export interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

// ----- The cells -------------------------------------------------------------------

/** A cell of the tissue is 15 micrometers across, and the T cell 8.5. */
export const CELL = 0.8;
export const KILLER = CELL * (8.5 / 15);
/** The three cells, from left to right: healthy, infected, infected. */
export const ROW: readonly Vec[] = [
  [-1.9, -0.62],
  [0, -0.62],
  [1.9, -0.62],
];
/** Between the two membranes where they are pressed together. */
const GAP = 0.2;
/** From the middle of each to its side of the gap, pressed flat. */
const CELL_FLAT = 0.7;
const KILLER_FLAT = 0.3;
const SKIN = 0.028;

/** How far the T cell is pressed to the first infected cell, and to the next. */
export const pressedTo = (t: number): readonly [number, number] => [
  ramp(t, 0.72, 0.98) * (1 - ramp(t, 3.1, 3.35)),
  ramp(t, 4.72, 4.98),
];

/** Where the T cell is. */
export function killerAt(t: number): Vec {
  const over = (c: Vec): Vec => [c[0], c[1] + CELL + 0.25 + KILLER];
  const on = (c: Vec): Vec => [c[0], c[1] + CELL_FLAT + GAP + KILLER_FLAT];
  const [well, first, next] = ROW as [Vec, Vec, Vec];
  const free: Vec = [0.95, 1];
  const [p, q] = pressedTo(t);
  // It crawls from one to the next, a little above where it can read them.
  const go = ramp(t, 0.05, 0.75);
  const arc = 0.14 * libm.sin(Math.PI * go);
  const at = add(mid(over(well), over(first), go), [0, arc]);
  if (t < 3.1) {
    return mid(at, on(first), p);
  }
  if (t < 4) {
    const off = mid(on(first), over(first), 1 - p);
    return mid(off, free, ramp(t, 3.2, 3.95));
  }
  return mid(mid(free, over(next), ramp(t, 4.05, 4.75)), on(next), q);
}

/** A round cell, its one side (`way` 1 the top) pressed flat by `p`. */
function pressed(r: number, flat: number, p: number, way: 1 | -1): Vec[] {
  // Nearly a circle low down, and level, `flat` from its middle, above.
  const level = (up: number): number =>
    up / libm.pow(1 + libm.pow(up / flat, 7), 1 / 7);
  const fit = flat / level(r);
  return roundOutline(r, r, 0.4 * (1 - p), 120).map(([x, y]) => {
    const up = way * y;
    return up <= 0
      ? [x, y]
      : [
          x * (1 + 0.09 * p * ramp(up, 0, r)),
          way * lerp(up, fit * level(up), p),
        ];
  });
}

/** The T cell's outline now, and the same of it at `at`. */
export function killerOutline(t: number): Vec[] {
  const [p, q] = pressedTo(t);
  const at = killerAt(t);
  return pressed(KILLER, KILLER_FLAT, Math.max(p, q), -1).map((v) =>
    add(v, at),
  );
}

// ----- How the infected cell dies -----------------------------------------------------

/** What it breaks into, the middle first: where, how far off, how large. */
const PIECES: readonly { readonly a: number; readonly r: number }[] = [
  { a: 152, r: 0.15 },
  { a: 193, r: 0.18 },
  { a: 234, r: 0.15 },
  { a: 272, r: 0.185 },
  { a: 311, r: 0.145 },
  { a: 350, r: 0.18 },
  { a: 29, r: 0.15 },
];

export interface Dying {
  readonly center: Vec;
  /** The radius of the middle of it. */
  readonly r: number;
  readonly flat: number;
  readonly blebs: readonly { readonly at: Vec; readonly r: number }[];
  /** 0 whole, 1 as small as it gets before it breaks. */
  readonly shrunk: number;
  /** 0 one cell, 1 many bodies. */
  readonly apart: number;
}

export function dyingAt(t: number): Dying {
  const shrunk = ramp(t, 2.15, 2.95);
  const apart = ramp(t, 3.1, 3.95);
  const r = lerp(lerp(CELL, 0.62, shrunk), 0.3, apart);
  const flat = lerp(CELL_FLAT, 0.51, shrunk);
  const [, c] = ROW as [Vec, Vec, Vec];
  // The side the T cell holds stays where it is while the rest draws in.
  const held: Vec = [c[0], c[1] + CELL_FLAT - flat];
  const center = mid(held, [c[0], c[1] + 0.06], apart);
  return {
    center,
    r,
    flat,
    shrunk,
    apart,
    blebs: PIECES.map((b, k) => {
      const grown = ramp(t, 2.3 + 0.04 * k, 2.72 + 0.04 * k);
      const far = lerp(lerp(r * 0.9, 0.6, grown), 0.64, apart);
      return {
        at: spoke(center, far, b.a * DEG),
        r: b.r * grown * lerp(0.94, 1, apart),
      };
    }),
  };
}

/** The membranes of the first infected cell: one, until it breaks. */
export function dyingLoops(t: number): {
  readonly middle: Vec[];
  readonly bodies: Vec[][];
} {
  const d = dyingAt(t);
  const [p] = pressedTo(t);
  let middle = pressed(d.r, d.flat, p, 1).map((v) => add(v, d.center));
  const bodies: Vec[][] = [];
  for (const b of d.blebs) {
    if (b.r < 0.012) {
      continue;
    }
    if (middle.some((v) => dist(v, b.at) < b.r)) {
      middle = crossed(middle, b, "bud");
    } else if (!inside(middle, b.at)) {
      bodies.push(putAll(roundOutline(b.r, b.r, 0.5, 40), b.at, b.r * 40));
    }
  }
  return { middle, bodies };
}

// ----- What is in a cell ------------------------------------------------------------------

/** One thing in a cell: where, and the piece it is in once the cell breaks. */
interface Held {
  readonly p: Vec;
  /** 0 the middle, then the pieces in their order. */
  readonly of: number;
  readonly off: Vec;
}
const NUCLEUS: Vec = [0.02, -0.1];
const NUCLEUS_R = 0.34;
/** Dense chromatin, at shares of the nucleus's radius. */
const CLUMPS: readonly (Held & { readonly r: number })[] = [
  { p: [0.1, 0.62], of: 0, off: [0.05, 0.12], r: 0.2 },
  { p: [-0.58, 0.3], of: 0, off: [-0.14, 0.02], r: 0.22 },
  { p: [-0.5, -0.44], of: 2, off: [-0.06, 0.05], r: 0.18 },
  { p: [0.12, -0.64], of: 4, off: [0.05, 0.06], r: 0.21 },
  { p: [0.62, -0.2], of: 6, off: [-0.04, 0.05], r: 0.19 },
  { p: [0.02, 0.02], of: 0, off: [-0.02, -0.14], r: 0.2 },
];
const MITOCHONDRIA: readonly (Held & { readonly turn: number })[] = [
  { p: [-0.5, 0.2], of: 1, off: [0.02, 0], turn: 1.1 },
  { p: [0.34, -0.52], of: 5, off: [0, 0], turn: 0.5 },
  { p: [0.56, 0.12], of: 7, off: [0, -0.03], turn: -0.9 },
  { p: [-0.36, -0.5], of: 3, off: [0, 0], turn: -0.6 },
];
/** Viruses half made, and the pieces of their proteins among them. */
const HALF_MADE: readonly (Held & { readonly turn: number })[] = [
  { p: [-0.36, 0.42], of: 0, off: [0.15, -0.05], turn: 0.4 },
  { p: [0.63, -0.18], of: 6, off: [0.04, -0.07], turn: 2.2 },
  { p: [-0.62, -0.12], of: 2, off: [0.05, -0.07], turn: -1.2 },
  { p: [0.06, -0.63], of: 4, off: [-0.06, -0.06], turn: 1.4 },
];
const PROTEINS: readonly Held[] = [
  { p: [-0.2, 0.5], of: 0, off: [0.17, 0.11] },
  { p: [0.46, 0.36], of: 7, off: [0.05, 0.07] },
  { p: [-0.5, 0.02], of: 1, off: [-0.09, 0.0] },
  { p: [0.48, -0.36], of: 5, off: [-0.05, 0.08] },
  { p: [-0.16, -0.6], of: 3, off: [0.05, 0.08] },
  { p: [0.28, 0.5], of: 0, off: [-0.09, 0.18] },
];

/** Where a thing held in the dying cell is. */
function carried(h: Held, d: Dying, t: number, whole = CELL): Vec {
  const within = add(d.center, [
    (h.p[0] * d.r) / whole,
    (h.p[1] * d.r) / whole,
  ]);
  const body = h.of === 0 ? d.center : d.blebs[h.of - 1]!.at;
  return mid(within, add(body, h.off), ramp(t, 3.02, 3.42));
}

// ----- What is on it -------------------------------------------------------------------------

/** The four at the side a T cell reads, and which show the virus. */
const FEET = [-0.31, -0.19, 0.19, 0.31] as const;
const READ = [true, true, true, false] as const;
/** The rest, round it; on the dying cell one stands on each bleb. */
const ROUND: readonly boolean[] = [
  false,
  true,
  false,
  false,
  true,
  false,
  false,
];

interface Foot {
  readonly at: Vec;
  readonly turn: number;
}

/** The point of a loop's top, or its bottom, at `x` from its middle. */
function footAt(
  loop: readonly Vec[],
  c: Vec,
  x: number,
  way: 1 | -1,
  flat: number,
): Foot {
  let at: Vec = c;
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i]!;
    const b = loop[(i + 1) % loop.length]!;
    const [u, v] = [a[0] - c[0] - x, b[0] - c[0] - x];
    const p = mid(a, b, u / (u - v || 1));
    if (u * v <= 0 && u !== v && way * (p[1] - c[1]) > way * (at[1] - c[1])) {
      at = p;
    }
  }
  const out = libm.atan2(at[1] - c[1], at[0] - c[0]);
  return { at, turn: lerp(out - Math.PI / 2, way === 1 ? 0 : -Math.PI, flat) };
}

// ----- Marks ----------------------------------------------------------------------------------

/** How far a receptor stands out, and what it reads: they meet in the gap. */
const TALL = GAP / 2 + 0.004;
/** A presenting molecule, a cup on a stalk, and a receptor, a fork. */
export const CUP: readonly (readonly Vec[])[] = [
  [
    [0, 0],
    [0, 0.45],
  ],
  [
    [-0.36, 0.94],
    [-0.27, 0.52],
    [0, 0.45],
    [0.27, 0.52],
    [0.36, 0.94],
  ],
];
export const FORK: readonly (readonly Vec[])[] = [
  [
    [0, 0],
    [0, 0.42],
  ],
  [
    [-0.36, 0.98],
    [0, 0.42],
    [0.36, 0.98],
  ],
];
/** A piece of the virus, which the fork fits, and one of the cell's own. */
export const POINT: readonly Vec[] = [
  [-0.24, 0.6],
  [0.24, 0.6],
  [0, 1.34],
];
export const ROUNDED: readonly Vec[] = roundOutline(0.22, 0.2, 0, 12).map(
  ([x, y]): Vec => [x, y + 0.78],
);
/** The co-receptor beside it, which reaches for the cup's stalk. */
const BESIDE: readonly Vec[] = [
  [0.56, 0],
  [0.6, 0.7],
  [0.5, 1.3],
  [0.22, 1.5],
];
const mirrored = (pts: readonly Vec[], s: number): Vec[] =>
  pts.map(([x, y]) => [s * x, y]);

/** Free viruses, between the cells, where no T cell can read them. */
const FREE: readonly Vec[] = [
  [-0.95, 0.16],
  [0.95, 0.24],
  [0.95, -1.4],
  [2.72, 0.36],
  [-2.74, 0.4],
];
const FREE_R = 0.062;

/** Granules at rest in the T cell, round its nucleus; the first three open. */
const GRANULES: readonly Vec[] = [
  [-0.18, -0.31],
  [0.02, -0.37],
  [0.22, -0.28],
  [-0.34, -0.13],
  [0.36, -0.08],
  [-0.35, 0.12],
  [0.33, 0.17],
  [-0.2, 0.3],
];
const GATHERED: readonly Vec[] = [
  [-0.1, -0.245],
  [0, -0.245],
  [0.1, -0.245],
  [-0.21, -0.2],
  [0.21, -0.2],
  [-0.3, -0.1],
  [0.31, -0.09],
  [-0.35, 0.06],
];
const OPENED = 3;
const GRANULE_R = 0.042;

/** The pores in the infected cell's membrane, either side of the middle. */
const PORES = [-0.064, 0.064] as const;
const PORE = 0.034;

/** Where each granzyme is at 2, from the middle of the pressed side. */
const GRANZYMES: readonly Vec[] = [
  [-0.07, 0.07],
  [0.02, 0.11],
  [0.09, 0.06],
  [-0.08, -0.1],
  [0.07, -0.09],
  [-0.02, -0.17],
  [-0.2, -0.13],
  [0.19, -0.14],
  [-0.12, -0.21],
  [0.12, -0.22],
  [-0.32, -0.19],
  [0.32, -0.2],
  [0.02, -0.26],
];

/** Where those inside go on to, in a whole cell, clear of its nucleus. */
const SPREAD: readonly Vec[] = [
  [-0.12, 0.36],
  [0.12, 0.33],
  [0.02, 0.43],
  [-0.4, 0.14],
  [0.42, 0.06],
  [-0.46, -0.26],
  [0.44, -0.24],
  [-0.08, -0.54],
  [0.24, -0.5],
  [-0.36, 0.34],
];

interface Reading {
  readonly foot: Foot;
  readonly viral: boolean;
}

export function drawKiller(b: KillerBuild): Drawing {
  const c = b.colors;
  const t = b.at;
  const pen = { cap: "round", join: "round" } as const;
  const [p, q] = pressedTo(t);
  const [well, first, next] = ROW as [Vec, Vec, Vec];
  const d = dyingAt(t);
  const { middle, bodies } = dyingLoops(t);
  const whole = t < 3.5;

  // ----- The cells' outlines, and what stands on them.
  const still = (at: Vec, press: number): Vec[] =>
    pressed(CELL, CELL_FLAT, press, 1).map((v) => add(v, at));
  const wellLoop = still(well, 0);
  const nextLoop = still(next, q);
  const on = (
    loop: readonly Vec[],
    at: Vec,
    press: number,
    infected: boolean,
  ): Reading[] => [
    ...FEET.map((x, i) => ({
      foot: footAt(loop, at, x, 1, press),
      viral: infected && READ[i]!,
    })),
    ...PIECES.map((piece, k) => ({
      foot: {
        at: spoke(at, CELL, piece.a * DEG),
        turn: piece.a * DEG - Math.PI / 2,
      },
      viral: infected && ROUND[k]!,
    })),
  ];
  const plain = pressed(d.r, d.flat, p, 1).map((v) => add(v, d.center));
  const dying: Reading[] = [
    ...FEET.map((x, i) => ({
      foot: footAt(plain, d.center, x * lerp(1, 0.75, d.apart), 1, p),
      viral: READ[i]!,
    })),
    ...d.blebs.map((bleb, k) => {
      const a = PIECES[k]!.a * DEG;
      const out = Math.max(d.r, dist(bleb.at, d.center) + bleb.r);
      return {
        foot: { at: spoke(d.center, out, a), turn: a - Math.PI / 2 },
        viral: ROUND[k]!,
      };
    }),
  ];
  const readings = [
    ...on(wellLoop, well, 0, false),
    ...dying,
    ...on(nextLoop, next, q, true),
  ];

  // ----- What each cell holds.
  const n0 = NUCLEUS_R;
  const condensed = d.shrunk;
  const nucleusOf = (at: Vec): [number, number, number] => [
    at[0] + NUCLEUS[0],
    at[1] + NUCLEUS[1],
    n0,
  ];
  const clumpsOf = (at: Vec): [number, number, number][] =>
    CLUMPS.map((k) => [
      at[0] + NUCLEUS[0] + k.p[0] * n0,
      at[1] + NUCLEUS[1] + k.p[1] * n0,
      k.r * n0,
    ]);
  const k1 = d.r / CELL;
  const dyingNucleus: Vec = add(d.center, [NUCLEUS[0] * k1, NUCLEUS[1] * k1]);
  const nr = lerp(n0, 0.235, condensed);
  const leaving = ramp(t, 3.02, 3.42);
  const clumps = CLUMPS.map((k): [number, number, number] => {
    const at = mid(
      add(dyingNucleus, [k.p[0] * nr, k.p[1] * nr]),
      add(k.of === 0 ? d.center : d.blebs[k.of - 1]!.at, k.off),
      leaving,
    );
    return [at[0], at[1], lerp(k.r * n0, 0.072, condensed)];
  });
  const bean = (at: Vec, turn: number): Vec[] =>
    putAll(roundOutline(0.095, 0.046, 1.6, 20), at, turn);
  const places = (
    of: readonly (Held & { readonly turn?: number })[],
    kinds: readonly ("well" | "dying" | "next")[],
  ): { at: Vec; turn: number }[] =>
    kinds.flatMap((kind) =>
      of.map((h) => ({
        at:
          kind === "dying"
            ? carried(h, d, t)
            : add(kind === "well" ? well : next, h.p),
        turn: h.turn ?? 0,
      })),
    );

  // ----- The T cell, its receptors all alike.
  const at = killerAt(t);
  const press = Math.max(p, q);
  const mine = killerOutline(t);
  const nucleus: Vec = add(at, [0, 0.03 + 0.06 * press]);
  const feet: Foot[] = [
    ...FEET.map((x) => footAt(mine, at, x * lerp(0.92, 1, press), -1, press)),
    ...[14, 52, 90, 128, 166].map((a): Foot => ({
      at: spoke(at, KILLER, a * DEG),
      turn: a * DEG - Math.PI / 2,
    })),
  ];
  // The first two that stand by the edge carry theirs on the other side.
  const side = (i: number): number => (i < 2 ? 1 : -1);

  // ----- Its granules: three open into the gap, the rest stay for the next.
  const gathers = ramp(t, 1.05, 1.5) * (1 - ramp(t, 3.2, 3.8));
  const opens = ramp(t, 1.5, 1.78);
  const granules = GRANULES.flatMap((g, i): [number, number, number][] => {
    const r = i < OPENED ? GRANULE_R * (1 - opens) : GRANULE_R;
    // Pressed flat, the cell has less room below its nucleus.
    const low: Vec = [g[0], Math.max(g[1], lerp(g[1], -0.235, press))];
    const near = mid(low, GATHERED[i]!, gathers);
    const v = add(at, i < OPENED ? add(near, [0, -0.055 * opens]) : near);
    return r < 0.004 ? [] : [[v[0], v[1], r]];
  });

  // ----- The pores, and what goes in by them.
  const side0: Vec = [first[0], first[1] + CELL_FLAT];
  const pores = ramp(t, 1.62, 1.82) * (1 - ramp(t, 2.25, 2.55));
  const gaps = PORES.map((x) => ({
    at: add(side0, [x, 0]),
    half: PORE * pores,
  }));
  const granzymes = GRANZYMES.flatMap((g, i): [number, number, number][] => {
    const from = add(side0, [(i % OPENED) * 0.1 - 0.1, GAP]);
    const inGap = g[1] > 0;
    const late = 0.012 * i;
    const out = ramp(t, 1.52 + late, 1.76 + late);
    const gate: Vec = inGap ? add(side0, g) : add(side0, [PORES[i % 2]!, 0.05]);
    let v = mid(from, gate, out);
    if (!inGap) {
      const through = ramp(t, 1.78 + late / 2, 1.86 + late / 2);
      const past = add(side0, [PORES[i % 2]!, -0.05]);
      v = mid(v, past, through);
      v = mid(v, add(side0, g), ramp(t, 1.85 + late / 2, 1.92 + late / 2));
      // Then on through the cell, and drawn in with it.
      const [x, y] = SPREAD[i - 3]!;
      v = mid(v, add(d.center, [x * k1, y * k1]), ramp(t, 2.1, 2.8));
    }
    const r =
      0.0165 *
      ramp(t, 1.5 + late, 1.56 + late) *
      (1 - (inGap ? ramp(t, 2.2, 2.5) : ramp(t, 3.02, 3.3)));
    return r < 0.002 ? [] : [[v[0], v[1], r]];
  });

  // ----- What is drawn of the virus: whole outside, half made within.
  const halves = places(HALF_MADE, ["dying", "next"]);
  const bits = places(PROTEINS, ["dying", "next"]);
  const arc = Array.from({ length: 12 }, (_, i): Vec =>
    spoke([0, 0], 0.058, (i / 11) * 3.7),
  );
  const tri: readonly Vec[] = [
    [-0.022, -0.016],
    [0.022, -0.016],
    [0, 0.034],
  ];

  const stand = (
    shape: readonly (readonly Vec[])[],
    of: readonly Foot[],
  ): Vec[][] =>
    of.flatMap((f) => shape.map((l) => putAll(l, f.at, f.turn, TALL)));
  const cell = (loops: readonly (readonly Vec[])[]): Element[] => [
    soft(loops, c.cytoplasm),
    rings(loops, c.membrane, SKIN),
  ];
  const main: Element[] = [
    soft([middle], c.cytoplasm),
    rings([middle], c.membrane, SKIN),
  ];
  const nuclei = [
    ...(whole || t < 3.42
      ? [[dyingNucleus[0], dyingNucleus[1], nr * (1 - ramp(t, 3.02, 3.36))]]
      : []),
    nucleusOf(well),
    nucleusOf(next),
  ].filter((n) => n[2]! > 0.01) as [number, number, number][];
  const apartNow = d.apart > 0.97;

  return {
    els: [
      ...part("viralParticles", [
        dots(
          FREE.map((f) => [f[0], f[1], FREE_R]),
          c.virus,
        ),
        facets(
          FREE.flatMap((f, i) =>
            Array.from({ length: 9 }, (_, k) => {
              const a = (k / 9) * TAU + i;
              return putAll(
                tri,
                spoke(f, FREE_R + 0.008, a),
                a - Math.PI / 2,
                0.9,
              );
            }),
          ),
          c.viralPeptides,
        ),
      ]),
      ...part("healthyCell", cell([wellLoop])),
      ...part("nextCell", cell([nextLoop])),
      ...part("infectedCell", apartNow ? [] : main),
      ...part("apoptoticBodies", [
        ...(bodies.length === 0 ? [] : cell(bodies)),
        ...(apartNow ? main : []),
      ]),
      ...part(
        "blebs",
        d.shrunk < 0.2 || apartNow
          ? []
          : [
              dots(
                d.blebs
                  .filter((x) => x.r > 0.03)
                  .map((x) => [x.at[0], x.at[1], x.r * 0.74]),
                mix(c.cytoplasm, "#ffffff", 0.45),
                { opacity: 1 - ramp(d.apart, 0.1, 0.9) },
              ),
            ],
      ),
      ...part("mitochondria", [
        soft(
          places(MITOCHONDRIA, ["well", "dying", "next"]).map((m) =>
            bean(m.at, m.turn),
          ),
          c.mitochondria,
        ),
      ]),
      ...part("nuclei", [
        dots(nuclei, c.nucleus),
        dots([...clumpsOf(well), ...clumpsOf(next)], c.chromatin),
      ]),
      ...part("chromatin", [
        dots(clumps, mix(c.chromatin, "#000000", 0.12 * condensed)),
      ]),
      ...part("viralParts", [
        strokes(
          halves.map((h) => putAll(arc, h.at, h.turn)),
          c.virus,
          0.026,
          pen,
        ),
        facets(
          bits.map((h, i) => putAll(tri, h.at, i * 1.7)),
          c.viralPeptides,
        ),
      ]),
      ...part("mhc", [
        strokes(
          stand(
            CUP,
            readings.map((r) => r.foot),
          ),
          c.mhc,
          0.02,
          pen,
        ),
      ]),
      ...part("ownPeptides", [
        soft(
          stand(
            [ROUNDED],
            readings.filter((r) => !r.viral).map((r) => r.foot),
          ),
          c.ownPeptides,
        ),
      ]),
      ...part("viralPeptides", [
        facets(
          stand(
            [POINT],
            readings.filter((r) => r.viral).map((r) => r.foot),
          ),
          c.viralPeptides,
        ),
      ]),
      ...part("cd8", [
        strokes(
          feet.map((f, i) =>
            putAll(mirrored(BESIDE, side(i)), f.at, f.turn, TALL),
          ),
          c.cd8,
          0.014,
          pen,
        ),
      ]),
      ...part("receptors", [
        strokes(stand(FORK, feet), c.receptors, 0.022, pen),
      ]),
      ...part("killerTCell", [
        soft([mine], c.killerTCell),
        dots([[nucleus[0], nucleus[1], KILLER * 0.56]], c.killerNucleus),
      ]),
      ...part("granules", [
        dots(granules, c.granules),
        dots(
          granules.map(([x, y, r]) => [x, y, r * 0.45]),
          c.granzymes,
        ),
      ]),
      ...part(
        "perforin",
        pores < 0.05
          ? []
          : [
              // Each is open through the membrane, its wall either side.
              facets(
                gaps.map((g): Vec[] => [
                  add(g.at, [-g.half, 0.018]),
                  add(g.at, [-g.half, -0.018]),
                  add(g.at, [g.half, -0.018]),
                  add(g.at, [g.half, 0.018]),
                ]),
                c.cytoplasm,
              ),
              strokes(
                gaps.flatMap((g) =>
                  [-1, 1].map((s): Vec[] => [
                    add(g.at, [s * g.half, 0.038 * pores]),
                    add(g.at, [s * g.half, -0.042 * pores]),
                  ]),
                ),
                c.perforin,
                0.018,
                pen,
              ),
            ],
      ),
      ...part(
        "granzymes",
        granzymes.length === 0 ? [] : [dots(granzymes, c.granzymes)],
      ),
    ],
    anchors: {
      killer: [...at],
      contact: add(side0, [0, GAP / 2]),
      infected: [...d.center],
      healthy: [...well],
      next: [...next],
    },
  };
}

/** The room it takes, the same from the first moment to the last. */
export const ROOM: readonly [number, number, number, number] = [
  -2.9, -1.62, 2.9, 1.62,
];
