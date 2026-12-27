/**
 * How a cell takes itself apart (notebooks/assets.md, "Apoptosis"): the
 * signal from outside and the one from inside, the caspases both lead to,
 * the link between them, the balance at the mitochondrion, what the cell
 * does beside one that bursts, and where the body uses it.
 *
 * Nothing here comes from nowhere. Each cytochrome c is one of `CYTO`, in
 * the space between a mitochondrion's two membranes until a pore is open,
 * and it leaves by a pore. `leakAt` says how far each has gone, in every
 * view, and in "balance" that and all the words come from one number.
 */

import { lined, part } from "./cell-draw.ts";
import {
  TAU,
  dots,
  facets,
  hoops,
  rings,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { HUE as FEVER } from "./fever.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { PALETTE as KILLER } from "./killer-cell.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { eased } from "./photosynthesis.ts";
import { hashed, oval } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const DEATH_VIEWS = ["ways", "link", "balance", "cell", "body"] as const;
export type DeathView = (typeof DEATH_VIEWS)[number];
export const DEATH_WAYS = ["both", "outside", "inside"] as const;
export type DeathWay = (typeof DEATH_WAYS)[number];
/** The last step of each view, which is where it is drawn unless told. "balance" goes by its own number. */
export const LAST_OF: Readonly<Record<DeathView, number>> = {
  ways: 5,
  link: 3,
  balance: 0,
  cell: 4,
  body: 2,
};

export interface DeathBuild {
  readonly shows: DeathView;
  readonly step: number;
  readonly way: DeathWay;
  readonly openers: number;
  readonly outline?: string | undefined;
}

// ----- Colors and words -----------------------------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  // A cell as in the drawing of a killer T cell, which this one may meet.
  body: KILLER.cytoplasm,
  edge: KILLER.membrane,
  nucleus: KILLER.nucleus,
  dna: KILLER.chromatin,
  bean: KILLER.mitochondria,
  other: KILLER.killerTCell,
  otherCore: KILLER.killerNucleus,
  // A signal and what it fits, as in the drawing of the cell cycle.
  ligand: "#efb53c",
  receptor: "#3f7fa3",
  damage: "#cf4a36",
  // A mitochondrion and its cytochrome c, as in the drawing of respiration.
  outer: "#d9774e",
  space: "#fbdcc8",
  matrix: "#f5c9b2",
  cyto: "#d0583f",
  cytoRim: "#7d2a1c",
  idle: "#a9adb6",
  starter: "#23958c",
  cutter: "#a63d7a",
  holder: "#4f7fc4",
  opener: "#6a4fb3",
  bid: "#9c86d6",
  wheel: "#8fae5a",
  guard: "#5b6470",
  smac: "#e08a2e",
  strand: "#b08968",
  bits: "#7a4a35",
  tissue: "#f6ece0",
  inflamed: "#f2b3a6",
  white: FEVER.whiteCell,
  whiteRim: FEVER.whiteCellRim,
  // A small vessel, as in the drawing of sepsis.
  plasma: "#e2bdb9",
  vessel: "#d0898e",
  red: "#c25d68",
  skin: FEVER.skin,
  web: "#f0cdbb",
} as const;
const BEHIND = { container: false } as const;
const DIM = 0.35;
const titles = (title: string, line: string): Element[] => [
  word("title", title, [-7.45, 3.85], 0.44, "left"),
  word("subtitle", line, [-7.45, 3.35], 0.31, "left"),
];
/** Lines of small print, one under another. */
const small = (
  key: string,
  says: readonly string[],
  at: Vec,
  align: "left" | "center" | "right" = "left",
  size = 0.25,
  fill: string = HUE.said,
): Element[] =>
  says.map((s, i) =>
    word(`${key}${i}`, s, [at[0], at[1] - i * size * 1.42], size, align, fill),
  );
/** Words on a cell, which is pale in both themes. */
const on = (
  key: string,
  says: readonly string[],
  at: Vec,
  align: "left" | "center" | "right" = "center",
  size = 0.24,
): Element[] => small(key, says, at, align, size, INK);
const NOTES: Vec = [-7.45, -2.98];
const mix2 = (p: Vec, q: Vec, t: number): Vec => [
  lerp(p[0], q[0], t),
  lerp(p[1], q[1], t),
];

// ----- What the pictures share --------------------------------------------------------------------------------------

/** A caspase: round, its mouth shut until it is switched on. */
export interface Caspase {
  readonly at: Vec;
  readonly r: number;
  /** Which way its mouth faces, in turns. */
  readonly faces: number;
  /** 0 off, 1 on. */
  readonly on: number;
}
const jaws = (c: Caspase): Vec[] => {
  if (c.on < 0.02) {
    return oval(c.at, c.r, c.r, 28);
  }
  const half = 0.1 * c.on;
  return [
    ...Array.from({ length: 25 }, (_, i) =>
      spoke(c.at, c.r, TAU * (c.faces + half + ((1 - 2 * half) * i) / 24)),
    ),
    spoke(c.at, c.r * 0.05, TAU * c.faces),
  ];
};
/** Caspases of one kind: gray while they are off. */
const caspases = (all: readonly Caspase[], color: string): Element[] =>
  all.map((c, i) =>
    group({ key: `n${i}` }, [
      ...(c.on < 0.99
        ? [facets([jaws(c)], HUE.idle, { key: "off", ...BEHIND })]
        : []),
      ...(c.on > 0.01
        ? [
            facets([jaws(c)], color, {
              key: "jaws",
              ...BEHIND,
              opacity: clamp(c.on),
            }),
          ]
        : []),
    ]),
  );

/** An arrow, of one line and its head. */
const arrow = (key: string, from: Vec, to: Vec, stroke: string): Element => {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const d = Math.hypot(dx, dy);
  const [u, v] = [(dx / d) * 0.17, (dy / d) * 0.17];
  return lines(
    [
      [from, to],
      [
        [to[0] - u - v * 0.7, to[1] - v + u * 0.7],
        to,
        [to[0] - u + v * 0.7, to[1] - v - u * 0.7],
      ],
    ],
    0.055,
    { key, stroke },
  );
};

/** A mitochondrion cut along: where, how large, and where its pores are, in turns round it. */
export interface Mito {
  readonly at: Vec;
  readonly a: number;
  readonly b: number;
  readonly pores: readonly number[];
}
/** The layers of one, as shares of its size: its outer membrane's outside and inside, and its inner membrane. */
const LAYER = { outside: 1, inside: 0.93, inner: 0.7 } as const;
/** Between the two membranes, where cytochrome c is kept. */
const BETWEEN = 0.815;
const onMito = (m: Mito, turn: number, k: number): Vec => [
  m.at[0] + m.a * k * libm.cos(TAU * turn),
  m.at[1] + m.b * k * libm.sin(TAU * turn),
];
/** How many cytochrome c each mitochondrion here is drawn with. */
export const CYTO = 12;
/** How many the wheel has places for, one to a spoke. */
export const SPOKES = 7;
/** How far one has gone, 0 kept and 1 let go, for how far all of them have. */
const goneAt = (out: number, i: number): number =>
  eased(out, (0.45 * i) / CYTO, 0.55 + (0.45 * i) / CYTO);
/** Where a cytochrome c is: round between the membranes to its nearest pore, out by it, and on. */
export function leakAt(m: Mito, i: number, out: number, to: Vec): Vec {
  const home = (i + 0.5) / CYTO;
  const gone = goneAt(out, i);
  if (gone <= 0) {
    return onMito(m, home, BETWEEN);
  }
  const ways = m.pores.map((p) => {
    const d = (((p - home + 0.5) % 1) + 1) % 1;
    return d - 0.5;
  });
  const way = ways.reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a));
  const pore = home + way;
  const [round, through] = [clamp(gone / 0.45), clamp((gone - 0.45) / 0.15)];
  if (gone < 0.6) {
    return onMito(m, home + way * round, lerp(BETWEEN, 1.14, through));
  }
  return mix2(onMito(m, pore, 1.14), to, (gone - 0.6) / 0.4);
}
/** Whether a place is outside a mitochondrion. */
export const outsideOf = (m: Mito, [x, y]: Vec): boolean =>
  Math.hypot((x - m.at[0]) / m.a, (y - m.at[1]) / m.b) > 1;

const cytos = (at: readonly Vec[], r: number): Element[] =>
  part("cytochromeC", [
    dots(
      at.map(([x, y]): [number, number, number] => [x, y, r]),
      HUE.cyto,
      { key: "all" },
    ),
    hoops(
      at.map(([x, y]): [number, number, number] => [x, y, r]),
      HUE.cytoRim,
      0.02,
      { key: "rims" },
    ),
  ]);

/** The membranes of a mitochondrion, its holders, and its pores as far as they are open. */
function mito(m: Mito, open: number): Element[] {
  const loop = (k: number) => oval(m.at, m.a * k, m.b * k, 56);
  // The inner membrane, folded in from either side by turns.
  const folds = [-0.42, -0.21, 0, 0.21, 0.42].map((x, i): Vec[] => {
    const s = i % 2 === 0 ? 1 : -1;
    const edge =
      LAYER.inner * Math.sqrt(1 - (x * x) / (LAYER.inner * LAYER.inner));
    return [1, 0.4, -0.35].map((y): Vec => [
      m.at[0] + m.a * x,
      m.at[1] + m.b * s * edge * y,
    ]);
  });
  const wide = m.a * 0.085;
  return [
    facets([loop(LAYER.outside)], HUE.outer, { key: "outer", ...BEHIND }),
    facets([loop(LAYER.inside)], HUE.space, { key: "space", ...BEHIND }),
    facets([loop(LAYER.inner)], HUE.matrix, { key: "matrix", ...BEHIND }),
    rings([loop(LAYER.inner)], HUE.outer, 0.035, { key: "inner" }),
    strokes(folds, HUE.outer, wide + 0.06, { key: "folds" }),
    strokes(folds, HUE.space, wide, { key: "within" }),
    dots(
      [0.17, 0.25, 0.33].map((t): [number, number, number] => [
        ...onMito(m, t, 0.99),
        0.095,
      ]),
      HUE.holder,
      { key: "holders" },
    ),
    ...(open > 0.02
      ? m.pores.map((p, i) => {
          const [from, to] = [onMito(m, p, 0.9), onMito(m, p, 1.04)];
          return lines([[from, to]], 0.2 * open, {
            key: `pore${i}`,
            stroke: HUE.body,
            cap: "butt",
          });
        })
      : []),
  ];
}
/** The openers that make a pore's two sides: loose until it opens. */
const openersAt = (m: Mito, come: number, loose: readonly Vec[]): Vec[] =>
  loose.map((from, i) => {
    const p = m.pores[Math.floor(i / 2)]!;
    const side = i % 2 === 0 ? -1 : 1;
    const [x, y] = onMito(m, p, 0.97);
    return mix2(from, [x + side * 0.17, y], come);
  });
const openers = (at: readonly Vec[], r = 0.1): Element[] =>
  part("openers", [
    dots(
      at.map(([x, y]): [number, number, number] => [x, y, r]),
      HUE.opener,
      { key: "all" },
    ),
  ]);

/** The wheel: seven arms, scattered until each has a cytochrome c at its end. */
export interface Wheel {
  readonly at: Vec;
  readonly r: number;
}
export const tipOf = (w: Wheel, i: number): Vec =>
  spoke(w.at, w.r, TAU * (0.25 + i / SPOKES));
const spokesOf = (w: Wheel, made: number): Vec[][] =>
  Array.from({ length: SPOKES }, (_, i) => {
    const turn = 0.25 + i / SPOKES;
    const loose: Vec = [
      w.at[0] + (hashed(i, 3) - 0.5) * 2.1 * w.r,
      w.at[1] + (hashed(i, 8) - 0.5) * 1.8 * w.r,
    ];
    const c = mix2(loose, spoke(w.at, w.r * 0.62, TAU * turn), made);
    const a = TAU * lerp(hashed(i, 21), turn, made);
    const half = w.r * 0.26;
    return [spoke(c, half, a + TAU / 2), spoke(c, half, a)];
  });
const wheel = (w: Wheel, made: number): Element[] =>
  part("wheel", [
    ...(made > 0.6
      ? [
          hoops([[...w.at, w.r * 0.42]], HUE.wheel, w.r * 0.13, {
            key: "hub",
            opacity: clamp((made - 0.6) / 0.4),
          }),
        ]
      : []),
    lines(spokesOf(w, made), w.r * 0.2, { key: "arms", stroke: HUE.wheel }),
  ]);

/** A death receptor through a membrane: a stem, and a cup that fits a signal. */
const receptor = ([x, y]: Vec, turn: number, k = 1): Vec[][] => {
  const go = (along: number, side: number): Vec => {
    const [c, s] = [libm.cos(TAU * turn), libm.sin(TAU * turn)];
    return [x + k * (along * c - side * s), y + k * (along * s + side * c)];
  };
  return [
    [go(-0.3, 0), go(0.12, 0)],
    [
      go(0.33, 0.15),
      go(0.2, 0.13),
      go(0.12, 0),
      go(0.2, -0.13),
      go(0.33, -0.15),
    ],
  ];
};

// ----- Two ways in, one end ------------------------------------------------------------------------------------------

const CELL = { at: [1.52, 0.05] as Vec, a: 5.9, b: 2.66 } as const;
/** The cell's edge: nearly straight sides, its corners well rounded. */
const CELL_LOOP = Array.from({ length: 96 }, (_, i): Vec => {
  const [c, s] = [libm.cos((TAU * i) / 96), libm.sin((TAU * i) / 96)];
  const square = (v: number): number =>
    Math.sign(v) * libm.pow(Math.abs(v), 0.3);
  return [CELL.at[0] + CELL.a * square(c), CELL.at[1] + CELL.b * square(s)];
});
const WALL = CELL.at[0] - CELL.a;
const DOCKS = [0.95, 0.45, -0.05] as const;
export const WAYS_MITO: Mito = {
  at: [3.0, 1.38],
  a: 1.3,
  b: 0.82,
  pores: [0.69, 0.81],
};
export const WAYS_WHEEL: Wheel = { at: [3.95, -1.25], r: 0.88 };
const NUCLEUS: readonly [number, number, number] = [5.95, 1.1, 0.95];
/** Where the caspases that do the cutting meet both ways. */
export const MIDDLE: Vec = [0.55, -0.35];
const LOOSE_8: readonly Vec[] = [
  [-2.45, 1.75],
  [-1.6, 0.95],
  [-1.15, 1.8],
];
const LOOSE_OPENERS: readonly Vec[] = [
  [1.4, 2.05],
  [1.4, 1.35],
  [4.5, 2.15],
  [4.6, 0.75],
];
/** Where those the wheel has no place for end up. */
const STRAY: readonly Vec[] = [
  [1.95, 0.12],
  [2.3, -0.2],
  [2.65, 0.12],
  [3.05, -0.14],
  [4.75, -0.12],
];
/** Three of the cell's own long proteins, to be cut. */
const STRANDS = [-1.72, -1.98, -2.24] as const;
const CUTS = [-2.75, -1.55, -0.35, 0.85] as const;

export interface Ways_ {
  readonly outside: number;
  readonly inside: number;
  /** How near the other cell has come, 0 to 1. */
  readonly met: number;
  readonly eights: readonly Caspase[];
  readonly damage: number;
  readonly come: number;
  readonly open: number;
  readonly cytos: readonly Vec[];
  readonly made: number;
  readonly nine: Caspase;
  readonly middle: readonly Caspase[];
  /** How far those have gone to what they cut, and how far the cutting has gone. */
  readonly down: number;
  readonly cut: number;
}
/** Everything in "ways" at a step: a way not taken stays as it was at rest. */
export function waysAt(step: number, way: DeathWay): Ways_ {
  const outside = way === "inside" ? 0 : step;
  const inside = way === "outside" ? 0 : step;
  const gathers = eased(outside, 1.05, 1.75);
  const open = eased(inside, 1.15, 1.45);
  const out = eased(inside, 1.4, 2);
  const seats = eased(inside, 2.05, 2.6);
  const made = eased(inside, 2.05, 2.7);
  const on = eased(step, 3.2, 3.8);
  const cut = eased(step, 4.35, 4.9);
  const down = eased(step, 4.02, 4.4);
  return {
    outside,
    inside,
    met: eased(outside, 0.1, 0.8),
    eights: DOCKS.map((y, i) => ({
      at: mix2(LOOSE_8[i]!, [WALL + 0.98, y], gathers),
      r: 0.21,
      faces: 0,
      on: eased(outside, 1.75, 2),
    })),
    damage: eased(inside, 0.1, 0.8),
    come: eased(inside, 1.02, 1.3),
    open,
    cytos: Array.from({ length: CYTO }, (_, i): Vec => {
      const seat = SEAT[i]!;
      const drift: Vec =
        seat < SPOKES
          ? [
              tipOf(WAYS_WHEEL, seat)[0],
              lerp(tipOf(WAYS_WHEEL, seat)[1], 0.05, 0.45),
            ]
          : STRAY[seat - SPOKES]!;
      const free = leakAt(WAYS_MITO, i, out, drift);
      return seat < SPOKES ? mix2(free, tipOf(WAYS_WHEEL, seat), seats) : free;
    }),
    made,
    nine: {
      at: mix2([5.75, -1.75], WAYS_WHEEL.at, eased(inside, 2.4, 2.8)),
      r: 0.24,
      faces: 0.5,
      on: eased(inside, 2.75, 3),
    },
    middle: CUTS.map((x, i): Caspase => {
      const rest: Vec = [
        MIDDLE[0] + (i % 2 === 0 ? -0.4 : 0.4),
        MIDDLE[1] + (i < 2 ? 0.36 : -0.36),
      ];
      return {
        at: mix2(rest, [x, -1.42], down),
        r: 0.31,
        faces: lerp(i % 2 === 0 ? 0.5 : 1, 0.75, down),
        on,
      };
    }),
    down,
    cut,
  };
}
/** Which place each cytochrome c ends in: seven at the wheel, and the rest loose. Those at the foot go first. */
const SEAT: readonly number[] = [7, 1, 8, 9, 10, 2, 3, 4, 5, 6, 0, 11];

/** The cell's DNA: strands, and where they are broken. */
function strandsIn([x, y, r]: readonly [number, number, number]): Vec[][] {
  return [0.42, 0, -0.42].map((v) =>
    Array.from({ length: 9 }, (_, j): Vec => {
      const u = (j / 8 - 0.5) * 1.25;
      return [x + u * r, y + (v + 0.13 * libm.sin(j * 1.9 + v * 5)) * r];
    }),
  );
}
const bolt = ([x, y]: Vec, k: number): Vec[] => [
  [x - 0.1 * k, y + 0.26 * k],
  [x + 0.07 * k, y + 0.05 * k],
  [x - 0.06 * k, y - 0.03 * k],
  [x + 0.1 * k, y - 0.26 * k],
];

export const WAYS_SAID: Readonly<Record<DeathWay, readonly string[]>> = {
  both: [
    "The main parts are already there, switched off. The signal can come from outside or inside.",
    "Outside: another cell's signal meets a death receptor. Inside: the cell finds damage, here to its DNA.",
    "Outside: caspase-8 is switched on. Inside: a mitochondrion opens, and cytochrome c gets out.",
    "Inside: cytochrome c and seven arms make a wheel, which switches on a second starter, caspase-9.",
    "Here they meet: both starters switch on the same caspases, the ones that do the cutting.",
    "Caspase-3 and -7 cut the cell's proteins, and free the enzyme that cuts its DNA, either way.",
  ],
  outside: [
    "The way in from outside, by itself. The main parts are already there, switched off.",
    "Another cell carries the signal. It fits the death receptors on this one.",
    "Inside, the receptors gather caspase-8, and close together it is switched on.",
    "Caspase-8 is a starter: it does little of the cutting itself.",
    "It switches on the caspases that do the cutting.",
    "Caspase-3 and -7 cut the cell's proteins, and free the enzyme that cuts its DNA.",
  ],
  inside: [
    "The way in from inside, by itself. The main parts are already there, switched off.",
    "No other cell is needed. This one finds damage in itself, here to its DNA.",
    "Proteins that open the mitochondrion's outer membrane win, and cytochrome c gets out.",
    "Seven cytochrome c and seven arms make a wheel, and the wheel switches on caspase-9.",
    "Caspase-9 switches on the caspases that do the cutting.",
    "Caspase-3 and -7 cut the cell's proteins, and free the enzyme that cuts its DNA.",
  ],
};

function ways(b: DeathBuild): Element[] {
  const s = waysAt(b.step, b.way);
  const now = Math.round(b.step);
  const out = b.way === "inside" ? DIM : 1;
  const within = b.way === "outside" ? DIM : 1;
  const x = lerp(-6.45, -6.25, s.met);
  const switched = eased(b.step, 3.02, 3.4);
  const pieces = (from: number, to: number): Vec[][] =>
    STRANDS.map((y): Vec[] => [
      [from, y],
      [to, y],
    ]);
  const gap = 0.13 * s.cut;
  const ends = [-3.75, ...CUTS, 1.6];
  return [
    ...part("cell", [
      soft([CELL_LOOP], HUE.body, { key: "body", ...BEHIND }),
      rings([CELL_LOOP], HUE.edge, 0.09, { key: "edge" }),
    ]),
    ...part(
      "sender",
      [
        lines(
          DOCKS.map((y): Vec[] => [
            [x + 0.9, 0.45 + (y - 0.45) * 0.8],
            [x + 1.52, y],
          ]),
          0.07,
          { key: "stalks", stroke: HUE.ligand },
        ),
        dots(
          DOCKS.map((y): [number, number, number] => [x + 1.52, y, 0.12]),
          HUE.ligand,
          { key: "signals" },
        ),
        dots([[x, 0.45, 1.08]], HUE.other, { key: "whole", ...BEHIND }),
        dots([[x - 0.1, 0.5, 0.56]], HUE.otherCore, {
          key: "core",
          ...BEHIND,
        }),
      ],
      out,
    ),
    ...part(
      "receptors",
      [
        lines(
          DOCKS.flatMap((y) => receptor([WALL, y], 0.5)),
          0.08,
          { key: "all", stroke: HUE.receptor },
        ),
      ],
      out,
    ),
    ...part("caspase8", caspases(s.eights, HUE.starter), out),
    ...part(
      "nucleus",
      [
        dots([[...NUCLEUS]], HUE.nucleus, { key: "whole", ...BEHIND }),
        strokes(strandsIn(NUCLEUS), HUE.dna, 0.06, { key: "dna" }),
        ...(s.cut > 0.02
          ? [
              lines(
                [-0.36, -0.1, 0.16, 0.42].map((u): Vec[] => [
                  [NUCLEUS[0] + u * 0.95, NUCLEUS[1] - 0.6],
                  [NUCLEUS[0] + u * 0.95, NUCLEUS[1] + 0.6],
                ]),
                0.09,
                { key: "cuts", stroke: HUE.nucleus, opacity: s.cut },
              ),
            ]
          : []),
        ...(s.damage > 0.02
          ? [
              lines(
                [
                  bolt([NUCLEUS[0] - 0.3, NUCLEUS[1] + 0.4], 1),
                  bolt([NUCLEUS[0] + 0.25, NUCLEUS[1] - 0.02], 1),
                ],
                0.06,
                { key: "damage", stroke: HUE.damage, opacity: s.damage },
              ),
            ]
          : []),
      ],
      Math.max(within, s.cut),
    ),
    ...part("mitochondrion", mito(WAYS_MITO, s.open), within),
    ...openers(openersAt(WAYS_MITO, s.come, LOOSE_OPENERS)).map((e) => ({
      ...e,
      opacity: within,
    })),
    ...part(
      "tells",
      [arrow("way", [4.95, 1.38], [4.45, 1.38], HUE.damage)],
      s.damage,
    ),
    ...wheel(WAYS_WHEEL, s.made).map((e) => ({ ...e, opacity: within })),
    ...part("caspase9", caspases([s.nine], HUE.starter), within),
    ...cytos(s.cytos, 0.085).map((e) => ({ ...e, opacity: within })),
    ...part("proteins", [
      lines(
        ends
          .slice(1)
          .flatMap((to, i) =>
            pieces(
              ends[i]! + (i === 0 ? 0 : gap),
              to - (i === ends.length - 2 ? 0 : gap),
            ),
          ),
        0.07,
        { key: "strands", stroke: HUE.strand },
      ),
    ]),
    ...part("cutters", caspases(s.middle, HUE.cutter)),
    ...(b.way === "inside"
      ? []
      : part(
          "firstSwitch",
          [
            arrow(
              "way",
              [WALL + 1.4, 0.35],
              mix2([MIDDLE[0] - 0.95, -0.2], [-1.25, -0.95], s.down),
              HUE.starter,
            ),
          ],
          switched,
        )),
    ...(b.way === "outside"
      ? []
      : part(
          "secondSwitch",
          [
            arrow(
              "way",
              [2.92, -1.0],
              mix2([MIDDLE[0] + 1.0, -0.55], [1.55, -1.2], s.down),
              HUE.starter,
            ),
          ],
          switched,
        )),
    ...small(
      "senderSaid",
      ["another cell,", "with the signal"],
      [-6.3, -1.0],
      "center",
    ),
    ...on("receptorSaid", ["death", "receptors"], [WALL + 0.35, 1.72], "left"),
    ...(s.outside > 1.98
      ? on("eightSaid", ["caspase-8"], [WALL + 0.62, -0.52], "left")
      : []),
    ...on("nucleusSaid", ["DNA"], [NUCLEUS[0], 2.2]),
    ...on("mitoSaid", ["mitochondrion"], [WAYS_MITO.at[0], 2.36]),
    ...(s.inside > 1.9
      ? on("cytoSaid", ["cytochrome c"], [4.95, -0.18], "left")
      : []),
    ...(b.step > 2.98 && b.way !== "outside"
      ? on("wheelSaid", ["the wheel,", "with caspase-9"], [5.0, -1.2], "left")
      : []),
    ...on(
      "middleSaid",
      [
        `caspase-3 and -7, ${b.step < 3.8 ? "off" : b.step < 4.4 ? "on" : "cutting"}`,
      ],
      mix2([MIDDLE[0], MIDDLE[1] + 0.86], [0.25, -0.75], s.down),
    ),
    ...on(
      "proteinSaid",
      ["the cell's", "own proteins"],
      [1.75, -1.98],
      "left",
      0.24,
    ),
    ...(b.way === "outside"
      ? []
      : small(
          "note",
          [
            "The wheel is as found in human cells. Nothing is to scale, and a few stand for many.",
          ],
          NOTES,
        )),
    ...(b.way === "outside"
      ? small(
          "note",
          [
            "Nothing is to scale, and a few stand for many. In life the mitochondrion opens as well: that link isn't drawn here.",
          ],
          NOTES,
        )
      : []),
    ...titles(
      b.way === "both"
        ? "Two ways to start apoptosis, and one way it ends"
        : b.way === "outside"
          ? "The extrinsic pathway: the signal comes from outside"
          : "The intrinsic pathway: the signal comes from inside",
      WAYS_SAID[b.way][now]!,
    ),
  ];
}

// ----- The link, and which cells need it -------------------------------------------------------------------------------

/** The two kinds of cell: how much caspase-8 each switches on, and whether its cutters are held back. */
export const KINDS = [
  {
    id: "direct",
    x: -7.4,
    name: "A white blood cell (a lymphocyte)",
    eights: 3,
  },
  { id: "linked", x: 0.4, name: "A liver cell", eights: 1 },
] as const;
type Kind = (typeof KINDS)[number];
const PANEL = 7;
const TOP = 1.72;
const LINK_MITO: Mito = {
  at: [4.55, 0.55],
  a: 1.2,
  b: 0.72,
  pores: [0.69, 0.81],
};
const LINK_WHEEL: Wheel = { at: [5.35, -1.55], r: 0.62 };
export interface Link {
  readonly eight: number;
  readonly held: number;
  readonly on: number;
  readonly bid: number;
  readonly open: number;
  readonly out: number;
  readonly made: number;
}
export function linkAt(step: number, kind: Kind["id"]): Link {
  const linked = kind === "linked";
  return {
    eight: 1,
    held: linked ? 1 - eased(step, 2.5, 2.72) : 0,
    on: linked ? eased(step, 2.75, 3) : eased(step, 0.3, 0.8),
    bid: linked ? eased(step, 1.05, 1.5) : 0,
    open: linked ? eased(step, 1.6, 1.85) : 0,
    out: linked ? eased(step, 1.8, 2.35) : 0,
    made: linked ? eased(step, 2.2, 2.6) : 0,
  };
}
export const LINK_SAID = [
  "The same signal meets two kinds of cell. In both, caspase-8 is switched on, but far less in the second.",
  "In the first that is enough. In the second the cutters are held back, and nothing more happens yet.",
  "There the link is needed: caspase-8 cuts a protein called BID, and a part of it opens the mitochondrion.",
  "What gets out takes the hold off and makes the wheel. The first way has gone on through the second.",
] as const;

/** Where the cutters are in each cell of "link", from its left edge. */
const ROW = [0.75, 1.5, 2.25] as const;
/** SMAC: kept with the cytochrome c, let out by the same pores, and then by the cutters. */
const smacsAt = (m: Mito, left: number, out: number): Vec[] =>
  ROW.map((x, i): Vec => {
    const home: Vec = [
      m.at[0] + 0.33 * (i - 1),
      m.at[1] - 0.56 + 0.06 * Math.abs(i - 1),
    ];
    const pore = onMito(m, m.pores[i === 0 ? 0 : 1]!, 1.2);
    return out <= 0.5
      ? mix2(home, pore, out * 2)
      : mix2(pore, [left + x + 0.12, -0.78], (out - 0.5) * 2);
  });

function linkCell(k: Kind, step: number): Element[] {
  const s = linkAt(step, k.id);
  const linked = k.id === "linked";
  const X = (x: number): number => k.x + x;
  const docks = [1.05, 1.5, 1.95];
  const cutters = ROW.map((x): Caspase => ({
    at: [X(x), -1.35],
    r: 0.29,
    faces: 0.75,
    on: s.on,
  }));
  const m: Mito = { ...LINK_MITO, at: [X(LINK_MITO.at[0]), LINK_MITO.at[1]] };
  const w: Wheel = {
    ...LINK_WHEEL,
    at: [X(LINK_WHEEL.at[0]), LINK_WHEEL.at[1]],
  };
  const bidAt: Vec = [X(2.75), 0.98];
  const cytoAt = Array.from({ length: CYTO }, (_, i): Vec => {
    const seat = SEAT[i]!;
    const to: Vec =
      seat < SPOKES
        ? tipOf(w, seat)
        : [X(3.3 + 0.42 * (seat - SPOKES)), -0.55 - 0.2 * (seat % 2)];
    return leakAt(m, i, s.out, to);
  });
  const smacs = smacsAt(m, X(0), s.out);
  return [
    facets([box(k.x, -2.55, k.x + PANEL, TOP)], HUE.body, {
      key: "body",
      ...BEHIND,
    }),
    lines(
      [
        [
          [k.x, TOP],
          [k.x + PANEL, TOP],
        ],
      ],
      0.13,
      { key: "edge", stroke: HUE.edge, cap: "butt" },
    ),
    lines(
      docks.flatMap((x) => receptor([X(x), TOP], 0.25)),
      0.08,
      { key: "receptors", stroke: HUE.receptor },
    ),
    dots(
      docks.map((x): [number, number, number] => [X(x), TOP + 0.33, 0.12]),
      HUE.ligand,
      { key: "signals" },
    ),
    ...part(
      "caspase8",
      caspases(
        docks.map((x, i) => ({
          at: [X(x), 1.08] as Vec,
          r: 0.2,
          faces: 0.75,
          on: linked && i < 2 ? 0 : s.eight,
        })),
        HUE.starter,
      ),
    ),
    ...part("cutters", caspases(cutters, HUE.cutter)),
    ...(linked
      ? [
          ...part(
            "held",
            [
              lines(
                cutters.map(({ at: [x, y] }): Vec[] => [
                  [x - 0.36, y - 0.2],
                  [x - 0.36, y - 0.42],
                  [x + 0.36, y - 0.42],
                  [x + 0.36, y - 0.2],
                ]),
                0.1,
                { key: "clamps", stroke: HUE.guard },
              ),
            ],
            s.held,
          ),
          ...part("mitochondrion", mito(m, s.open)),
          ...part("bid", [
            dots([[bidAt[0], bidAt[1], 0.13]], HUE.idle, { key: "stays" }),
            dots(
              [
                [
                  ...mix2([bidAt[0] + 0.2, bidAt[1]], [X(3.62), 1.18], s.bid),
                  0.13,
                ],
              ],
              HUE.bid,
              { key: "goes" },
            ),
          ]),
          ...openers(
            openersAt(m, eased(step, 1.5, 1.75), [
              [X(3.15), 0.25],
              [X(3.15), -0.05],
              [X(6.05), 0.25],
              [X(6.05), -0.05],
            ]),
          ),
          ...wheel(w, s.made),
          ...part(
            "caspase9",
            caspases(
              [
                {
                  at: mix2([X(6.5), -1.0], w.at, s.made),
                  r: 0.18,
                  faces: 0.5,
                  on: eased(step, 2.6, 2.8),
                },
              ],
              HUE.starter,
            ),
          ),
          ...cytos(cytoAt, 0.075),
          ...part("smac", [
            facets(
              smacs.map(([x, y]) => oval([x, y], 0.1, 0.1, 4)),
              HUE.smac,
              { key: "all" },
            ),
          ]),
        ]
      : []),
  ];
}

function link(b: DeathBuild): Element[] {
  const now = Math.round(b.step);
  const [left, right] = KINDS;
  const [L, R] = [left.x, right.x];
  return [
    ...KINDS.map((k) => group({ key: k.id }, linkCell(k, b.step))),
    ...KINDS.map((k) =>
      word(`${k.id}Said`, k.name, [k.x + PANEL / 2, 2.5], 0.3, "center"),
    ),
    ...part(
      "enough",
      [arrow("way", [L + 1.5, 0.72], [L + 1.5, -0.9], HUE.starter)],
      eased(b.step, 0.1, 0.4),
    ),
    ...on(
      "eightSaid",
      ["caspase-8:", "much of it on"],
      [L + 2.35, 1.1],
      "left",
    ),
    ...on(
      "cutterSaid",
      [b.step > 0.8 ? "caspase-3 and -7, on" : "caspase-3 and -7, off"],
      [L + 2.8, -1.42],
      "left",
    ),
    ...(now >= 1
      ? on(
          "enoughSaid",
          [
            "Enough by itself.",
            "Its mitochondria open as well,",
            "but it can do without them.",
          ],
          [L + 2.8, -0.05],
          "left",
        )
      : []),
    ...on("littleSaid", ["little of it on"], [R + 1.5, 0.52], "center", 0.24),
    ...on(
      "heldSaid",
      [b.step > 2.95 ? "caspase-3 and -7, on" : "held back by XIAP"],
      [R + 1.5, -2.2],
      "center",
    ),
    ...on("bidSaid", ["BID"], [R + 2.8, 0.52], "center"),
    ...part(
      "linkWay",
      [arrow("way", [R + 2.2, 1.02], [R + 2.56, 0.99], HUE.starter)],
      eased(b.step, 1.02, 1.2),
    ),
    ...part(
      "lastWay",
      [arrow("way", [R + 4.5, -1.5], [R + 2.75, -1.4], HUE.starter)],
      eased(b.step, 2.7, 2.95),
    ),
    ...(b.step > 2.4
      ? on(
          "outSaid",
          ["cytochrome c", "and SMAC"],
          [R + 6.92, -0.38],
          "right",
          0.24,
        )
      : []),
    ...small(
      "note",
      [
        "Shown in mice, and in cells grown in a lab. Liver cells and the insulin-making cells of the pancreas are",
        "of the second kind, and so are most cancer cells. Lymphocytes are of the first.",
      ],
      NOTES,
    ),
    ...titles(
      "The link: in some cells the first way can't finish alone",
      LINK_SAID[now]!,
    ),
  ];
}

// ----- The balance at the mitochondrion ----------------------------------------------------------------------------------

/** How many proteins hold the membrane closed, how many openers there are, and how many free ones make a pore here. */
export const HOLDERS = 6;
export const OPENERS = 12;
export const PER_PORE = 3;
/** Openers with no holder left to hold them. */
export const freeOf = (n: number): number => Math.max(0, n - HOLDERS);
/** How far each pore has opened. */
export const poresOf = (n: number): number[] =>
  Array.from({ length: (OPENERS - HOLDERS) / PER_PORE }, (_, i) =>
    eased(freeOf(n), PER_PORE * (i + 1) - 0.3, PER_PORE * (i + 1)),
  );
/** How far the cytochrome c has got out: once a pore is open, all of it goes. */
export const outOf = (n: number): number =>
  eased(freeOf(n), PER_PORE, PER_PORE + 1);
const SKIN = { top: 0.42, foot: -0.12 } as const;
const HOLDER_X = Array.from({ length: HOLDERS }, (_, i) => -6.85 + i * 0.88);
const PORE_X = [-0.75, 1.45] as const;
const [B0, B1] = [-7.4, 2.75];
/** Where an opener waits, and where it goes once it is switched on. */
export function openerAt(i: number, n: number): Vec {
  const wait: Vec = [-6.95 + i * 0.83, 1.86];
  const come = eased(n, i, i + 0.92);
  const free = i - HOLDERS;
  const to: Vec =
    free < 0
      ? [HOLDER_X[i]! + 0.36, 0.15]
      : [
          PORE_X[Math.floor(free / PER_PORE)]! + [-0.38, 0.38, 0.76][free % 3]!,
          0.15,
        ];
  return mix2(wait, to, come);
}
/** Where each cytochrome c is, for the one number. */
export function cytoAt(i: number, n: number): Vec {
  const out = outOf(n);
  const home: Vec = [
    -6.8 + (i % 6) * 1.6 + (i < 6 ? 0 : 0.8),
    i < 6 ? -0.75 : -1.2,
  ];
  const gone = goneAt(out, i);
  const pore: Vec = [PORE_X[0], -0.5];
  const above: Vec = [PORE_X[0], 1.0];
  const to: Vec = [-6.6 + i * 0.75 + (i > 6 ? 0.1 : 0), 1.16 + 0.28 * (i % 2)];
  return gone < 0.4
    ? mix2(home, pore, gone / 0.4)
    : gone < 0.65
      ? mix2(pore, above, (gone - 0.4) / 0.25)
      : mix2(above, to, (gone - 0.65) / 0.35);
}
/** Whether a place in "balance" is outside the mitochondrion. */
export const isOut = ([, y]: Vec): boolean => y > SKIN.top;
export const countOut = (n: number): number =>
  Array.from({ length: CYTO }, (_, i) => cytoAt(i, n)).filter(isOut).length;
/** What the one number says. */
export function balanceSaid(n: number): { state: string; line: string } {
  const out = countOut(n);
  if (freeOf(n) === 0) {
    return n < HOLDERS
      ? {
          state: "Closed",
          line: "Proteins such as BCL-2 hold the openers, so the membrane stays closed, and the cell lives.",
        }
      : {
          state: "Closed, just",
          line: "Every holder has an opener to hold. One more would have nothing to hold it.",
        };
  }
  if (poresOf(n)[0]! < 1) {
    return {
      state: "Closed, just",
      line: "There are more openers than holders now. The free ones gather in the membrane.",
    };
  }
  return out < CYTO
    ? {
        state: "Open",
        line: `Free openers, such as BAX and BAK, have made a pore, and cytochrome c ${out === 0 ? "can get" : "is getting"} out.`,
      }
    : {
        state: "Open",
        line: "All the cytochrome c is out. In single cells that took about five minutes, however strong the signal.",
      };
}
/** The tilt of the scale, in turns: level when the openers equal the holders. */
export const tiltOf = (n: number): number =>
  0.07 * clamp((n - HOLDERS) / HOLDERS, -1, 1);

function balance(b: DeathBuild): Element[] {
  const n = b.openers;
  const whole = Math.floor(n + 1e-9);
  const pores = poresOf(n);
  const said = balanceSaid(n);
  const at = Array.from({ length: OPENERS }, (_, i) => openerAt(i, n));
  const out = countOut(n);
  // The scale: holders on the left, openers on the right.
  const post: Vec = [5.15, 0.35];
  const [l, r] = [
    spoke(post, 1.35, TAU * (0.5 - tiltOf(n))),
    spoke(post, 1.35, -TAU * tiltOf(n)),
  ];
  const heap = (
    [x, y]: Vec,
    many: number,
    size: number,
  ): [number, number, number][] =>
    Array.from({ length: many }, (_, i): [number, number, number] => [
      x + ((i % 4) - 1.5) * 0.24,
      y - 0.62 + Math.floor(i / 4) * 0.24,
      size,
    ]);
  const pan = ([x, y]: Vec): Vec[] => [
    [x - 0.55, y - 0.75],
    [x, y],
    [x + 0.55, y - 0.75],
    [x - 0.55, y - 0.75],
  ];
  const skins = [B0, PORE_X[0], PORE_X[1], B1];
  return [
    facets([box(B0, -2.55, B1, 2.45)], HUE.body, { key: "cytosol", ...BEHIND }),
    ...part("membrane", [
      facets([box(B0, -2.55, B1, SKIN.foot)], HUE.space, {
        key: "space",
        ...BEHIND,
      }),
      facets([box(B0, -2.55, B1, -1.95)], HUE.matrix, {
        key: "matrix",
        ...BEHIND,
      }),
      facets(
        skins.slice(1).map((to, i) => {
          const half = (k: number): number =>
            k === 0 || k === 3 ? 0 : 0.24 * pores[k - 1]!;
          return box(
            skins[i]! + half(i),
            SKIN.foot,
            to - half(i + 1),
            SKIN.top,
          );
        }),
        HUE.outer,
        { key: "outer" },
      ),
      lines(
        [
          [
            [B0, -1.95],
            [B1, -1.95],
          ],
        ],
        0.16,
        { key: "inner", stroke: HUE.outer, cap: "butt" },
      ),
    ]),
    ...part("holders", [
      facets(
        HOLDER_X.map((x): Vec[] => [...box(x - 0.2, -0.2, x + 0.16, 0.5)]),
        HUE.holder,
        { key: "all" },
      ),
    ]),
    ...openers(at, 0.17),
    ...cytos(
      Array.from({ length: CYTO }, (_, i) => cytoAt(i, n)),
      0.12,
    ),
    ...on(
      "waitSaid",
      ["openers not switched on yet"],
      [B1 - 0.12, 2.17],
      "right",
      0.24,
    ).filter(() => whole < OPENERS),
    ...on(
      "betweenSaid",
      ["between its two membranes"],
      [B1 - 0.12, -1.65],
      "right",
      0.24,
    ),
    ...on(
      "matrixSaid",
      ["inside the mitochondrion"],
      [B1 - 0.12, -2.35],
      "right",
      0.24,
    ),
    ...part("scale", [
      lines([pan(l), pan(r)], 0.035, { key: "pans", stroke: HUE.said }),
      lines(
        [
          [l, r],
          [post, [post[0], -1.35]],
          [
            [post[0] - 0.5, -1.35],
            [post[0] + 0.5, -1.35],
          ],
        ],
        0.07,
        { key: "beam" },
      ),
      dots(heap(l, HOLDERS, 0.11), HUE.holder, { key: "holders" }),
      ...(whole > 0
        ? [dots(heap(r, whole, 0.11), HUE.opener, { key: "openers" })]
        : []),
    ]),
    word("state", said.state, [post[0], 2.2], 0.42),
    word("holdersSaid", `${HOLDERS} holders`, [post[0] - 1.1, 1.45], 0.25),
    word(
      "openersSaid",
      `${whole} opener${whole === 1 ? "" : "s"}`,
      [post[0] + 1.35, 1.45],
      0.25,
    ),
    word("cytoSaid", "cytochrome c outside", [post[0], -1.82], 0.28),
    word("cytoCount", `${out} of ${CYTO}`, [post[0], -2.32], 0.38),
    ...small(
      "note",
      [
        "The numbers are examples. A signal from inside, such as damage, puts more on the openers' side.",
        "Just how these proteins hold and free each other is still debated. Real pores vary in size.",
      ],
      NOTES,
    ),
    ...titles(
      "The balance at the mitochondrion: held closed, or opened",
      said.line,
    ),
  ];
}

// ----- What the cell does, beside one that bursts --------------------------------------------------------------------------

const SIDES = { apoptosis: [-3.88, 0], necrosis: [3.88, 0] } as const;
const FULL = 1.35;
/** The pieces round the middle: where, in turns, and how large. */
const PIECES = [0.04, 0.17, 0.3, 0.42, 0.55, 0.69, 0.84].map((turn, i) => ({
  turn,
  r: [0.4, 0.34, 0.42, 0.36, 0.4, 0.35, 0.38][i]!,
}));
export interface Dying {
  /** The middle, and each piece round it: circles, joined until they part. */
  readonly middle: readonly [number, number, number];
  readonly pieces: readonly (readonly [number, number, number])[];
  readonly eaten: number;
}
export function dyingAt(step: number): Dying {
  const [cx, cy] = SIDES.apoptosis;
  const shrunk = eased(step, 0.1, 0.9);
  const grown = eased(step, 1.05, 1.9);
  const apart = eased(step, 2.1, 2.9);
  const eaten = eased(step, 3.35, 3.95);
  const r = lerp(lerp(FULL, 1.0, shrunk), 0.42, apart);
  const into = (p: Vec, left: boolean, i: number): Vec =>
    mix2(p, spoke(EATERS[left ? 0 : 1]!, 0.5, TAU * (i / 4 + 0.1)), eaten);
  const middle = into([cx, cy], true, 3);
  const k = lerp(1, 0.72, eaten);
  return {
    middle: [...middle, r * k],
    pieces: PIECES.map((p, i) => {
      const far = lerp(lerp(r - p.r * 0.75, r - 0.02, grown), 1.12, apart);
      const at = spoke([cx, cy], far, TAU * p.turn);
      const left = i >= 2 && i <= 4;
      return [
        ...into(at, left, left ? i - 2 : [0, 1, 0, 0, 0, 2, 3][i]!),
        p.r * lerp(0.5, 1, grown) * k,
      ];
    }),
    eaten,
  };
}
const EATERS: readonly Vec[] = [
  [-5.25, 0],
  [-2.5, 0],
];
const EATER_FROM: readonly Vec[] = [
  [-6.15, 0],
  [-1.6, 0],
];
export interface Bursting {
  readonly r: number;
  /** How far the membrane has torn. */
  readonly torn: number;
  readonly spilled: number;
  readonly inflamed: number;
}
export const burstingAt = (step: number): Bursting => ({
  r: lerp(FULL, 1.62, eased(step, 0.1, 0.95)),
  torn: eased(step, 1.05, 1.5),
  spilled: eased(step, 1.4, 2.9),
  inflamed: eased(step, 3.05, 3.9),
});
export const CELL_SAID = [
  "Two cells of the same kind, both well. One will take itself apart, and one will be badly injured.",
  "The first shrinks, and its DNA is cut and packed close. The second swells.",
  "The first buds all over, its membrane whole. The second's membrane tears, and what is in it leaks out.",
  "The first is in pieces, each wrapped in membrane. The second's contents have spilled around it.",
  "Other cells eat the pieces, usually quietly. The spill can bring white blood cells and inflammation.",
] as const;
/** What is in a cell besides its nucleus: where, and how it is turned. */
const HELD: readonly (readonly [number, number, number])[] = [
  [-0.85, 0.42, 0.1],
  [0.72, 0.68, 0.4],
  [0.92, -0.25, 0.2],
  [-0.62, -0.78, 0.45],
  [0.32, -0.98, 0.05],
  [-0.95, -0.22, 0.3],
  [-0.12, 0.98, 0.02],
];
const bean = (x: number, y: number, turn: number, k = 1): Vec[] =>
  oval([x, y], 0.2 * k, 0.095 * k, 20, turn * TAU);

function apoptotic(step: number): Element[] {
  const d = dyingAt(step);
  const all = [d.middle, ...d.pieces];
  const packed = eased(step, 0.15, 0.95);
  const shares = eased(step, 1.4, 2.2);
  const [mx, my, mr] = d.middle;
  const nr = lerp(0.56, 0.4, packed) * lerp(1, 0.72, d.eaten);
  const clumps = Array.from({ length: 8 }, (_, i): [number, number, number] => {
    const own = spoke([mx, my], i === 0 ? 0 : nr * 0.66, TAU * (i / 7));
    const p = all[i]!;
    const at = mix2(own, [p[0], p[1]], i === 0 ? 0 : shares);
    return [...at, lerp(0.085, 0.13, packed) * lerp(1, 0.8, d.eaten)];
  });
  const carry = (i: number): Vec[] => {
    const [x, y, turn] = HELD[i]!;
    const p = all[i + 1]!;
    const near: Vec = [mx + (x * mr) / FULL, my + (y * mr) / FULL];
    const at = mix2(near, [p[0] + 0.17 * p[2], p[1] - p[2] * 0.52], shares);
    return bean(
      at[0],
      at[1],
      turn,
      lerp(1, 0.62, shares) * lerp(1, 0.72, d.eaten),
    );
  };
  return [
    ...part(
      "eaters",
      EATERS.flatMap((to, i) => {
        const at = mix2(EATER_FROM[i]!, to, d.eaten);
        const r = lerp(0.72, 1.18, d.eaten);
        return [
          dots([[...at, r]], HUE.white, { key: `body${i}`, ...BEHIND }),
          hoops([[...at, r]], HUE.whiteRim, 0.05, { key: `rim${i}` }),
          dots(
            [[at[0] + (i === 0 ? -0.05 : 0.05), at[1] + r * 0.72, 0.24]],
            HUE.whiteRim,
            { key: `core${i}`, ...BEHIND },
          ),
        ];
      }),
      eased(step, 3.02, 3.3),
    ),
    ...part("apoptosis", [
      dots(all, HUE.edge, { key: "rim", ...BEHIND }),
      dots(
        all.map(([x, y, r]): [number, number, number] => [x, y, r - 0.045]),
        HUE.body,
        { key: "body", ...BEHIND },
      ),
      ...(shares < 0.98
        ? [
            dots([[mx, my, nr]], HUE.nucleus, {
              key: "nucleus",
              ...BEHIND,
              opacity: 1 - shares,
            }),
          ]
        : []),
      dots(clumps, HUE.dna, { key: "dna" }),
      facets(
        HELD.map((_, i) => carry(i)),
        HUE.bean,
        { key: "beans" },
      ),
    ]),
  ];
}
/** Where the membrane tears, in turns, and how wide. */
const TEARS = [0.02, 0.36, 0.62] as const;
/** What spills: small bits, from inside the cell to all round it. */
const SPILL = Array.from({ length: 34 }, (_, i) => ({
  from: 0.72 + 0.2 * hashed(i, 5),
  to: 0.75 + 1.35 * hashed(i, 9),
  turn: TEARS[i % 3]! + 0.24 * (hashed(i, 14) - 0.5),
  tear: TEARS[i % 3]!,
}));
/** Where each of them is. */
function spillAt(step: number): [number, number, number][] {
  const s = burstingAt(step);
  const [cx, cy] = SIDES.necrosis;
  return SPILL.map((p) => {
    const start = spoke([cx, cy], p.from * s.r, TAU * p.tear);
    const [ux, uy] = spoke([0, 0], 1, TAU * p.turn);
    const end: Vec = [
      cx + ux * (s.r + 0.95 * (p.to - 0.6)),
      cy + Math.max(-1.85, uy * (s.r + 0.35 * (p.to - 0.6))),
    ];
    return [...mix2(start, end, s.spilled), 0.05];
  });
}
function necrotic(step: number): Element[] {
  const s = burstingAt(step);
  const [cx, cy] = SIDES.necrosis;
  const wide = 0.075 * s.torn;
  const arcs = TEARS.map((t, i): Vec[] => {
    const from = t + wide;
    const to = TEARS[(i + 1) % 3]! + (i === 2 ? 1 : 0) - wide;
    return Array.from({ length: 25 }, (_, j) =>
      spoke([cx, cy], s.r - 0.022, TAU * lerp(from, to, j / 24)),
    );
  });
  const beans = HELD.map(([x, y, turn], i) => {
    const k = s.r / FULL;
    const out = i % 2 === 0 ? 0.55 * s.spilled : 0.12 * s.spilled;
    return bean(
      cx + x * k * (1 + out),
      cy + y * k * (1 + out * 0.7),
      turn,
      lerp(1, 1.3, eased(step, 0.1, 0.95)),
    );
  });
  return [
    ...part(
      "inflamed",
      [
        facets([box(0.35, -2.55, 7.4, 2.3)], HUE.inflamed, {
          key: "ground",
          ...BEHIND,
        }),
      ],
      s.inflamed,
    ),
    ...part("necrosis", [
      dots([[cx, cy, s.r - 0.02]], HUE.body, {
        key: "body",
        ...BEHIND,
        opacity: lerp(1, 0.45, s.spilled),
      }),
      lines(arcs, 0.045, { key: "rim", stroke: HUE.edge }),
      dots([[cx, cy, 0.56 * lerp(1, 1.2, s.torn)]], HUE.nucleus, {
        key: "nucleus",
        ...BEHIND,
        opacity: lerp(1, 0.55, s.spilled),
      }),
      dots(
        Array.from({ length: 8 }, (_, i): [number, number, number] => [
          ...spoke([cx, cy], i === 0 ? 0 : 0.37, TAU * (i / 7)),
          0.085,
        ]),
        HUE.dna,
        { key: "dna", opacity: lerp(1, 0.55, s.spilled) },
      ),
      facets(beans, HUE.bean, { key: "beans" }),
    ]),
    ...part(
      "spill",
      [dots(spillAt(step), HUE.bits, { key: "bits" })],
      eased(step, 1.35, 1.6),
    ),
  ];
}
const whiteCell = (key: string, [x, y]: Vec, r: number): Element =>
  group({ key }, [
    dots([[x, y, r]], HUE.white, { key: "body", ...BEHIND }),
    hoops([[x, y, r]], HUE.whiteRim, 0.035, { key: "rim" }),
    dots(
      [
        [x - 0.3 * r, y + 0.12 * r, 0.3 * r],
        [x + 0.12 * r, y - 0.18 * r, 0.3 * r],
        [x + 0.36 * r, y + 0.26 * r, 0.26 * r],
      ],
      HUE.whiteRim,
      { key: "core", ...BEHIND },
    ),
  ]);

function cell(b: DeathBuild): Element[] {
  const now = Math.round(b.step);
  const s = burstingAt(b.step);
  const come = (from: Vec, to: Vec): Vec => mix2(from, to, s.inflamed);
  return [
    facets(
      [box(-7.4, -2.55, -0.35, 2.3), box(0.35, -2.55, 7.4, 2.3)],
      HUE.tissue,
      { key: "tissue", ...BEHIND },
    ),
    ...apoptotic(b.step),
    ...necrotic(b.step),
    ...part(
      "whiteCells",
      [
        whiteCell("w0", come([0.75, 1.9], [1.35, 1.5]), 0.3),
        whiteCell("w1", come([7.0, 1.9], [6.4, 1.45]), 0.3),
        whiteCell("w2", come([0.75, -2.15], [1.4, -1.6]), 0.3),
        whiteCell("w3", come([7.0, -2.15], [6.35, -1.65]), 0.3),
      ],
      eased(b.step, 3.02, 3.3),
    ),
    word(
      "apoptosisSaid",
      "Apoptosis: the cell takes itself apart",
      [SIDES.apoptosis[0], 2.58],
      0.3,
    ),
    word(
      "necrosisSaid",
      "Necrosis: the cell bursts",
      [SIDES.necrosis[0], 2.58],
      0.3,
    ),
    ...(now === 3
      ? on("wrapped", ["every piece is wrapped"], [SIDES.apoptosis[0], -2.25])
      : now === 4
        ? on(
            "quiet",
            ["the pieces are eaten whole"],
            [SIDES.apoptosis[0], -2.25],
          )
        : []),
    ...(now === 3
      ? on("spilt", ["its contents are loose"], [SIDES.necrosis[0], -2.25])
      : now === 4
        ? on("loud", ["inflamed"], [SIDES.necrosis[0], -2.25])
        : []),
    ...small(
      "note",
      [
        "Usually quiet, not always: pieces left uneaten can burst later, and some dying cells do raise an alarm.",
        "There are other orderly ways for a cell to die, and in some of them it bursts. They aren't drawn here.",
      ],
      NOTES,
    ),
    ...titles(
      "Taking itself apart, or bursting: what the cell does",
      CELL_SAID[now]!,
    ),
  ];
}

// ----- Where the body uses it ------------------------------------------------------------------------------------------------

const PALM: Vec = [-4.9, -1.25];
/** The fingers: which way each points, in turns, how long and how wide. */
const FINGERS = [
  { turn: 0.43, long: 1.6, half: 0.32 },
  { turn: 0.335, long: 2.15, half: 0.3 },
  { turn: 0.262, long: 2.35, half: 0.31 },
  { turn: 0.19, long: 2.2, half: 0.3 },
  { turn: 0.115, long: 1.85, half: 0.27 },
] as const;
/** How far up between the fingers the webs reach, 1 nearly to their tips. */
export const webAt = (step: number): number =>
  lerp(0.98, 0.5, eased(step, 1, 1.9));
const webs = (step: number, grow = 0): Vec[][] =>
  FINGERS.slice(1).map((f, i) => {
    const g = FINGERS[i]!;
    const w = webAt(step);
    // Its edge sags between the fingers, the more the farther it has gone.
    const sag = lerp(0.05, 0.3, eased(step, 1, 1.9));
    return [
      PALM,
      ...Array.from({ length: 13 }, (_, j): Vec => {
        const u = j / 12;
        const long = lerp(g.long, f.long, u) * w * (1 - sag * 4 * u * (1 - u));
        return spoke(PALM, long + grow, TAU * lerp(g.turn, f.turn, u));
      }),
    ];
  });
/** The cells dying in the webs: where, and how far each has gone. */
export const webCells = (step: number): { at: Vec; gone: number }[] =>
  FINGERS.slice(1).flatMap((f, i) => {
    const g = FINGERS[i]!;
    const turn = (TAU * (g.turn + f.turn)) / 2;
    const long = Math.min(g.long, f.long);
    return [0.92, 0.79, 0.66].map((k, j) => ({
      at: spoke(PALM, long * k * 0.95, turn + 0.03 * (j - 1)),
      gone: eased(step, 0.35 + 0.1 * j, 1.65 + 0.1 * j),
    }));
  });
const VESSEL = { x0: 0.55, x1: 7.4, y: 1.25, half: 0.72 } as const;
const HOLD: Vec = [4.2, -1.42];
export const BODY_SAID = [
  "Before birth, a hand begins with webs between its fingers. In the blood, a white blood cell is on duty.",
  "The cells between the fingers die by apoptosis. So does the white blood cell, its short life over.",
  "The fingers are free, and nothing is spilled. The white blood cell has been eaten by another cell.",
] as const;

function body(b: DeathBuild): Element[] {
  const now = Math.round(b.step);
  const t = b.step;
  const rods = (extra: number): Element[] =>
    FINGERS.map((f, i) =>
      lines([[PALM, spoke(PALM, f.long, TAU * f.turn)]], 2 * (f.half + extra), {
        key: `finger${i}`,
        stroke: extra > 0 ? HUE.edge : HUE.skin,
      }),
    );
  const palm = (r: number): Vec[] => oval(PALM, 0.98 + r, 0.92 + r, 48);
  const arm = (r: number): Vec[] =>
    box(PALM[0] - 0.62 - r, -2.55, PALM[0] + 0.62 + r, PALM[1]);
  const broken = eased(t, 0.5, 1);
  const eaten = eased(t, 1.35, 1.95);
  const goes = eased(t, 1.05, 1.6);
  const at: Vec = mix2([3.35, VESSEL.y], HOLD, goes);
  // One cell throughout: smaller, and with buds, once it is dying.
  const bits = [
    [...at, lerp(0.46, 0.33, broken)] as const,
    ...Array.from({ length: 6 }, (_, i): [number, number, number] => [
      ...spoke(at, lerp(0.2, 0.36, broken), TAU * (i / 6 + 0.04)),
      0.17,
    ]),
  ];
  return [
    ...part("hand", [
      facets(webs(t, 0.05), HUE.edge, { key: "webRim", ...BEHIND }),
      ...rods(0.05).map((e) => ({ ...e, key: `rim${e.key}` })),
      facets([palm(0.05), arm(0.05)], HUE.edge, { key: "palmRim", ...BEHIND }),
      facets(webs(t), HUE.web, { key: "webs", ...BEHIND }),
      ...rods(0),
      facets([palm(0)], HUE.skin, { key: "palm", ...BEHIND }),
      facets([arm(0)], HUE.skin, { key: "arm", ...BEHIND }),
    ]),
    ...part(
      "webCells",
      webCells(t)
        .filter((c) => c.gone > 0.02 && c.gone < 0.98)
        .map((c, i) =>
          dots(
            Array.from({ length: 4 }, (_, j): [number, number, number] => [
              ...spoke(c.at, 0.11 * c.gone, TAU * (j / 4)),
              0.055,
            ]),
            HUE.dna,
            { key: `c${i}` },
          ),
        ),
    ),
    ...part("vessel", [
      facets(
        [
          box(
            VESSEL.x0,
            VESSEL.y - VESSEL.half,
            VESSEL.x1,
            VESSEL.y + VESSEL.half,
          ),
        ],
        HUE.plasma,
        { key: "lumen", ...BEHIND },
      ),
      lines(
        [-1, 1].map((s): Vec[] => [
          [VESSEL.x0, VESSEL.y + s * VESSEL.half],
          [VESSEL.x1, VESSEL.y + s * VESSEL.half],
        ]),
        0.1,
        { key: "walls", stroke: HUE.vessel, cap: "butt" },
      ),
      facets(
        (
          [
            [1.2, 0.2, 0.1],
            [2.1, -0.22, 0.3],
            [4.7, 0.25, 0.05],
            [5.7, -0.2, 0.4],
            [6.8, 0.15, 0.15],
          ] as const
        ).map(([x, y, turn]) => oval([x, VESSEL.y + y], 0.27, 0.15, 20, turn)),
        HUE.red,
        { key: "red", ...BEHIND },
      ),
    ]),
    ...part(
      "eater",
      [
        dots([[...HOLD, 1.0]], HUE.white, { key: "body", ...BEHIND }),
        hoops([[...HOLD, 1.0]], HUE.whiteRim, 0.05, { key: "rim" }),
        dots([[HOLD[0] + 0.62, HOLD[1] - 0.3, 0.26]], HUE.whiteRim, {
          key: "core",
          ...BEHIND,
        }),
      ],
      eased(t, 1.02, 1.3),
    ),
    ...part(
      "whiteCell",
      [
        dots(bits, HUE.whiteRim, { key: "rim", ...BEHIND }),
        dots(
          bits.map(([x, y, r]): [number, number, number] => [x, y, r - 0.035]),
          HUE.white,
          { key: "body", ...BEHIND },
        ),
        dots(
          [bits[1]!, bits[3]!, bits[5]!].map(
            ([x, y], i): [number, number, number] => [
              ...mix2(spoke(at, 0.16, TAU * (i / 3 + 0.1)), [x, y], broken),
              lerp(0.14, 0.09, broken),
            ],
          ),
          HUE.whiteRim,
          { key: "core", ...BEHIND },
        ),
      ],
      lerp(1, 0.6, eaten),
    ),
    word(
      "handSaid",
      "Between the fingers, before birth",
      [-7.45, 2.55],
      0.3,
      "left",
    ),
    word(
      "bloodSaid",
      "White blood cells whose work is done",
      [VESSEL.x0, 2.55],
      0.3,
      "left",
    ),
    ...small(
      "dayNote",
      [
        "Neutrophils, the",
        "most common kind,",
        "last less than a day",
        "in the blood.",
      ],
      [VESSEL.x0, -0.35],
    ),
    ...(now === 2
      ? small(
          "eaterSaid",
          ["in the liver, spleen", "or bone marrow"],
          [5.4, -1.15],
        )
      : []),
    ...small(
      "webNote",
      [
        "Seen in human embryos.",
        "How it is set off is",
        "known mostly from",
        "mice and chicks.",
      ],
      [-2.75, -1.35],
    ),
    ...small(
      "note",
      [
        '"Either too little or too much" of it, in the words of a review of 2007 (Elmore), is a factor in many',
        "human conditions, among them autoimmune disorders and many types of cancer.",
      ],
      NOTES,
    ),
    ...titles(
      "Where the body uses it: cells that aren't needed any more",
      BODY_SAID[now]!,
    ),
  ];
}

// ----- The drawing --------------------------------------------------------------------------------------------------------------

const VIEW: Readonly<Record<DeathView, (b: DeathBuild) => Element[]>> = {
  ways,
  link,
  balance,
  cell,
  body,
};
export const drawDeath = (b: DeathBuild): Element[] => [
  group(
    { key: "apoptosisPathways", trueColor: true, scaleWidth: true },
    lined(
      VIEW[b.shows](b),
      b.outline,
      [
        "cell",
        "sender",
        "direct",
        "linked",
        "cytosol",
        "apoptosis",
        "necrosis",
        "hand",
        "vessel",
      ],
      ["outer", "off", "jaws", "beans", "palm", "dna", "red"],
    ),
  ),
];
export const DEATH_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function deathAnchors(b: DeathBuild): Record<string, Vec> {
  // A part has a place only while it is there.
  const there = (seen: number, key: string, at: Vec): Record<string, Vec> =>
    seen > 0.05 ? { [key]: at } : {};
  if (b.shows === "ways") {
    const s = waysAt(b.step, b.way);
    return {
      sender: [lerp(-6.45, -6.25, s.met), 0.45],
      receptors: [WALL, DOCKS[0]],
      caspase8: s.eights[0]!.at,
      nucleus: [NUCLEUS[0], NUCLEUS[1]],
      mitochondrion: WAYS_MITO.at,
      openers: openersAt(WAYS_MITO, s.come, LOOSE_OPENERS)[0]!,
      cytochromeC: s.cytos[0]!,
      wheel:
        s.made > 0.99
          ? tipOf(WAYS_WHEEL, 0)
          : spokesOf(WAYS_WHEEL, s.made)[0]![1]!,
      caspase9: s.nine.at,
      cutters: s.middle[0]!.at,
      proteins: [-3, STRANDS[1]],
    };
  }
  if (b.shows === "link") {
    const [L, R] = [KINDS[0].x, KINDS[1].x];
    return {
      direct: [L + 1.5, 0],
      linked: [R + 1.5, 0],
      bid: [R + 2.75, 0.98],
      ...there(linkAt(b.step, "linked").held, "held", [R + 1.5, -1.77]),
      smac: smacsAt(
        { ...LINK_MITO, at: [R + LINK_MITO.at[0], LINK_MITO.at[1]] },
        R,
        linkAt(b.step, "linked").out,
      )[1]!,
    };
  }
  if (b.shows === "balance") {
    return {
      membrane: [2.4, 0.15],
      holders: [HOLDER_X[0]!, 0.15],
      openers: openerAt(0, b.openers),
      cytochromeC: cytoAt(0, b.openers),
      scale: [5.15, 0.35],
    };
  }
  if (b.shows === "cell") {
    const d = dyingAt(b.step);
    return {
      apoptosis: [d.middle[0], d.middle[1]],
      necrosis: [...SIDES.necrosis],
      ...there(eased(b.step, 3.02, 3.3), "eaters", EATERS[0]!),
      ...there(eased(b.step, 1.35, 1.6), "spill", [
        spillAt(b.step)[0]![0],
        spillAt(b.step)[0]![1],
      ]),
      ...there(
        eased(b.step, 3.02, 3.3),
        "whiteCells",
        mix2([0.75, 1.9], [1.35, 1.5], burstingAt(b.step).inflamed),
      ),
    };
  }
  return {
    hand: PALM,
    vessel: [1, VESSEL.y],
    whiteCell: mix2([3.35, VESSEL.y], HOLD, eased(b.step, 1.05, 1.6)),
    ...there(eased(b.step, 1.02, 1.3), "eater", HOLD),
  };
}

const IN = (shows: string): string => `is drawn with "shows": "${shows}"`;
const DRAWN: Readonly<Record<string, string>> = {
  sender: IN("ways"),
  receptors: IN("ways"),
  caspase8: `${IN("ways")} or "link"`,
  nucleus: IN("ways"),
  mitochondrion: `${IN("ways")} or "link"`,
  openers: `${IN("ways")}, "link" or "balance"`,
  cytochromeC: `${IN("ways")}, "link" or "balance"`,
  wheel: `${IN("ways")} or "link"`,
  caspase9: `${IN("ways")} or "link"`,
  cutters: `${IN("ways")} or "link"`,
  proteins: IN("ways"),
  firstSwitch: `is drawn in "ways" from step 4, with "way": "both" or "outside"`,
  secondSwitch: `is drawn in "ways" from step 4, with "way": "both" or "inside"`,
  direct: IN("link"),
  linked: IN("link"),
  bid: IN("link"),
  held: `is drawn in "link" from step 0 to 2`,
  smac: IN("link"),
  membrane: IN("balance"),
  holders: IN("balance"),
  scale: IN("balance"),
  apoptosis: IN("cell"),
  necrosis: IN("cell"),
  spill: `is drawn in "cell" from step 2`,
  eaters: `is drawn in "cell" at step 4`,
  whiteCells: `is drawn in "cell" at step 4`,
  hand: IN("body"),
  webCells: `is drawn in "body" at step 1`,
  vessel: IN("body"),
  whiteCell: IN("body"),
  eater: `is drawn in "body" at step 2`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "ways" the signal from outside and the one from inside, and where they meet; "link" the way from the first to the second, in the cells that need it; "balance" what opens a mitochondrion; "cell" what the cell does, beside one that bursts; "body" where the body uses it. */
  shows: z.enum(DEATH_VIEWS).default("ways"),
  /** "ways": 0 at rest, 1 the signals, 2 caspase-8 on and the mitochondrion open, 3 the wheel, 4 where they meet, 5 the cutting. "link": 0 to 3. "cell": 0 to 4. "body": 0 to 2. The last unless given. */
  step: z.number().optional(),
  /** "ways": both, or one by itself. */
  way: z.enum(DEATH_WAYS).default("both"),
  /** "balance": how many openers are switched on, 0 to 12, against 6 that hold it closed. */
  openers: z.number().default(10),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): DeathBuild {
  const last = LAST_OF[p.shows];
  const step = p.step ?? last;
  if (p.shows === "balance" && p.step !== undefined) {
    throw new RenderError(
      `"shows": "balance" goes by "openers", from 0 to ${OPENERS}, and has no "step"`,
      "step",
    );
  }
  if (step < 0 || step > last) {
    throw new RenderError(
      `with "shows": "${p.shows}", "step" goes from 0 to ${last}, and not ${step}`,
      "step",
    );
  }
  if (p.openers < 0 || p.openers > OPENERS) {
    throw new RenderError(
      `"openers" goes from 0 to ${OPENERS}, and not ${p.openers}`,
      "openers",
    );
  }
  return {
    shows: p.shows,
    step,
    way: p.way,
    openers: p.openers,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

export const ApoptosisPathways = component({
  describe:
    "Apoptosis, or programmed cell death: the extrinsic way in and the intrinsic one, the caspases both lead to, what opens a mitochondrion, and the cell beside one that bursts.",
  props,
  presets: "asset",
  render: (p: Props) => drawDeath(buildOf(p)),
  anchors: (p: Props) => deathAnchors(buildOf(p)),
  bounds: () => DEATH_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawDeath(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
