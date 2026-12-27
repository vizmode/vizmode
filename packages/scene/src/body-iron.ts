/**
 * Iron in the body, and what happens when there isn't enough
 * (notebooks/assets.md, "Iron"): the order in which it runs down; what it
 * is for; where it is, by amount; how it goes around and is used again;
 * why too little makes a person tired; what uses it up; and the kinds of
 * anemia that aren't for want of iron.
 *
 * Where a bead stands for an amount, how many are drawn follows from the
 * milligrams (`HELD`, `DAILY`, `TAKES`), and is never drawn by eye.
 */

import { lined } from "./cell-draw.ts";
import { TAU, dots, hoops, rings, soft, tubes } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import { ORGANS } from "./left-right.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { hashed } from "./plant-geom.ts";
import { cellOutline } from "./sickle-cell.ts";
import { drawnKeys } from "./unseen.ts";

export const IRON_VIEWS = [
  "stages",
  "job",
  "body",
  "around",
  "tired",
  "causes",
  "kinds",
] as const;
export type IronView = (typeof IRON_VIEWS)[number];
export const LAST: Readonly<Record<IronView, number>> = {
  stages: 3,
  job: 3,
  body: 2,
  around: 3,
  tired: 3,
  causes: 3,
  kinds: 2,
};
export interface IronBuild {
  readonly shows: IronView;
  readonly step: number;
  /** How many days the iron has gone around for, in "around". */
  readonly days: number;
  readonly outline?: string | undefined;
}

// ----- What was measured ------------------------------------------------------------

/** Milligrams to a bead, but in "around", where a bead is one. */
export const BEAD = 25;
const beads = (mg: number): number => Math.round(mg / BEAD);
/**
 * Where iron is, in milligrams: red cells and those being made hold 2 to
 * 3 grams, other tissues about 0.3 and the blood's transferrin 2 to 4
 * milligrams (Nemeth and Ganz 2021, Camaschella and others 2020); stores
 * as averaged in US adults (Cook and others 1986).
 */
export const HELD = {
  cells: 2500,
  men: 776,
  women: 309,
  tissues: 300,
  moving: 3,
} as const;
/** Milligrams a day: used again, and let in or lost, each from and to. */
export const DAILY = { again: [20, 25], through: [1, 2] } as const;
/** Drawn between the two. */
export const AGAIN = 22;
/** What takes iron, in milligrams: half a liter of blood given, a pregnancy, and what periods add to a day's need. */
export const TAKES = { given: 225, pregnancy: 1000, periods: 0.5 } as const;
export const PERIODS = beads(TAKES.periods * 365);
/** The example in "tired": oxygen in a liter, and liters sent out in the same time. */
export const EXAMPLE = {
  usual: { oxygen: 12, liters: 4 },
  less: { oxygen: 8, liters: 5 },
} as const;
/** The stages: iron in the stores, on the carriers' twelve places, and the red cells. */
export const STAGES = [
  { stored: 28, moving: 4, cells: 7, small: 0 },
  { stored: 1, moving: 4, cells: 7, small: 0 },
  { stored: 0, moving: 1, cells: 7, small: 2 },
  { stored: 0, moving: 1, cells: 5, small: 5 },
] as const;

// ----- Colors and words -------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  card: "#f3f1ec",
  cardRim: "#d8d4ca",
  line: "#3d4450",
  iron: "#a8431a",
  ironRim: "#ffe6cf",
  red: "#d2434a",
  redPale: "#f0bdb6",
  redRim: "#8e2229",
  oxygen: "#ffe36e",
  oxygenRim: "#8a6a12",
  heme: "#f3c3a6",
  hemeRim: "#b06a48",
  carrier: "#3f9c9a",
  carrierRim: "#1f6462",
  empty: "#ffffff",
  store: "#c9b8e4",
  storeRim: "#7a5ba6",
  plasma: "#f6e8bd",
  plasmaRim: "#c9ad5d",
  bone: "#efe4cc",
  boneRim: "#b7a57d",
  marrow: "#dfa09a",
  eater: "#cfd9e6",
  eaterRim: "#6d83a0",
  gut: "#eec3a8",
  gutRim: "#a9714f",
  liver: "#9a4a36",
  liverRim: "#632b1d",
  hormone: "#5b6bc0",
  heart: "#a83f55",
  heartRim: "#66202f",
} as const;
const BEHIND = { container: false } as const;

const shut = (line: readonly Vec[]): P.Path => P.polyline(line, true);
const titles = (title: string, line: string): Element[] => [
  word("title", title, [-7.45, 3.85], 0.44, "left"),
  word("subtitle", line, [-7.45, 3.35], 0.29, "left"),
];
/** Lines of words, one under another; an empty one leaves its room. */
const small = (
  key: string,
  says: readonly string[],
  [x, y]: Vec,
  align: "left" | "center" | "right" = "left",
  size = 0.25,
  fill: string = HUE.said,
): Element[] =>
  says.flatMap((s, i) =>
    s === ""
      ? []
      : [word(`${key}${i}`, s, [x, y - i * size * 1.42], size, align, fill)],
  );
/** Words on a pale ground, the same in both themes. */
const on = (
  key: string,
  says: readonly string[],
  at: Vec,
  align: "left" | "center" | "right" = "center",
  size = 0.25,
): Element[] => small(key, says, at, align, size, INK);
/** How plain something is that comes with a step: there once the step is under way. */
const comes = (step: number, n: number): number =>
  n === 0 ? 1 : clamp((step - n + 1) * 2 - 0.4);
const lit = (key: string, k: number, els: readonly Element[]): Element[] =>
  k <= 0.01 || els.length === 0 ? [] : [group({ key, opacity: clamp(k) }, els)];
/** A paragraph for each step so far, one under another. */
const told = (
  step: number,
  says: readonly (readonly string[])[],
  [x, y]: Vec,
  size = 0.25,
): Element[] => {
  let top = y;
  return says.flatMap((all, n) => {
    const at = top;
    top -= (all.length + 0.62) * size * 1.42;
    return lit(
      `told${n}`,
      comes(step, n),
      small("t", all, [x, at], "left", size),
    );
  });
};
type Box = readonly [x0: number, y0: number, x1: number, y1: number];
const card = (key: string, [x0, y0, x1, y1]: Box): Element =>
  group({ key }, [
    path(shut(box(x0, y0, x1, y1)), {
      key: "paper",
      fill: HUE.card,
      stroke: null,
      ...BEHIND,
    }),
    path(shut(box(x0, y0, x1, y1)), {
      key: "frame",
      fill: null,
      stroke: HUE.cardRim,
      width: 0.025,
    }),
  ]);
/** A line with a head. */
const arrow = (
  key: string,
  line: readonly Vec[],
  stroke: string,
  width = 0.05,
): Element => {
  const [a, b] = [line.at(-2)!, line.at(-1)!];
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const head = 0.08 + width * 1.4;
  const [u, v] = [((b[0] - a[0]) / d) * head, ((b[1] - a[1]) / d) * head];
  return lines(
    [
      line,
      [
        [b[0] - u - v * 0.75, b[1] - v + u * 0.75],
        b,
        [b[0] - u + v * 0.75, b[1] - v - u * 0.75],
      ],
    ],
    width,
    { key, stroke },
  );
};
const at2 = (a: Vec, b: Vec, t: number): Vec => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
];
/** Dots and their rims, as one part each. */
const discs = (
  key: string,
  at: readonly Vec[],
  r: number,
  fill: string,
  rim: string,
  width: number,
): Element[] => {
  const all = at.map(([x, y]) => [x, y, r] as const);
  return at.length === 0
    ? []
    : [
        dots(all, fill, { key, ...BEHIND }),
        hoops(all, rim, width, { key: `${key}Rim` }),
      ];
};
/** Iron: the same bead in every view. */
const iron = (at: readonly Vec[], r: number, key = "iron"): Element[] =>
  discs(key, at, r, HUE.iron, HUE.ironRim, r * 0.24);
const oxygen = (at: readonly Vec[], r: number, key = "oxygen"): Element[] =>
  discs(key, at, r, HUE.oxygen, HUE.oxygenRim, r * 0.2);
/** So many places in rows, from the top left. */
const rows = (n: number, wide: number, [x, y]: Vec, apart: number): Vec[] =>
  Array.from({ length: n }, (_, i): Vec => [
    x + (i % wide) * apart,
    y - Math.floor(i / wide) * apart,
  ]);

// ----- The things drawn ------------------------------------------------------------------

/** A red cell, paler the less hemoglobin is in it. */
interface Cell {
  readonly at: Vec;
  readonly r: number;
  readonly pale?: number;
  readonly bent?: number;
  readonly turn?: number;
}
const paled = (pale: number): string => mix(HUE.red, HUE.redPale, pale);
/** Cells of one look as one shape, so that many cost what one does. */
const looks = (key: string, all: readonly Cell[]): Element => {
  const pale = all[0]!.pale ?? 0;
  const edges = all.map(({ at, r, bent = 0, turn = 0 }) =>
    cellOutline(at, r, bent, turn),
  );
  const flat = all.filter((c) => (c.bent ?? 0) <= 0.3);
  return group({ key }, [
    soft(edges, paled(pale), { key: "body", ...BEHIND }),
    ...(flat.length === 0
      ? []
      : [
          dots(
            flat.map(
              ({ at, r }) => [at[0], at[1], r * lerp(0.42, 0.6, pale)] as const,
            ),
            paled(0.28 + pale * 0.72),
            { key: "middle", ...BEHIND },
          ),
        ]),
    rings(edges, HUE.redRim, 0.025, { key: "rim" }),
  ]);
};
const cell = (key: string, one: Cell): Element => looks(key, [one]);
const cells = (all: readonly Cell[]): Element[] =>
  [...new Set(all.map((c) => c.pale ?? 0))].map((pale, i) =>
    looks(
      `cells${i}`,
      all.filter((c) => (c.pale ?? 0) === pale),
    ),
  );

/** The seven places in a store, or in a ring of any size. */
const SEVEN: readonly Vec[] = [
  [0, 0],
  ...Array.from({ length: 6 }, (_, i): Vec => [
    libm.cos((i / 6) * TAU),
    libm.sin((i / 6) * TAU),
  ]),
];
/** Ferritin: shells that iron is kept in, each with as many beads as it is given. */
const stores = (
  at: readonly Vec[],
  r: number,
  held: readonly number[],
): Element[] => [
  ...discs("shell", at, r, HUE.store, HUE.storeRim, 0.05),
  ...iron(
    at.flatMap(([x, y], i) =>
      SEVEN.slice(0, held[i]).map(([u, v]): Vec => [
        x + u * r * 0.56,
        y + v * r * 0.56,
      ]),
    ),
    r * 0.23,
  ),
];
const store = (key: string, at: Vec, r: number): Element =>
  group({ key }, stores([at], r, [7]));
/** Transferrin: a carrier with a place for iron at either end, some of them full. */
const carriers = (
  at: readonly Vec[],
  r: number,
  full: readonly number[],
): Element[] => {
  const place = (i: number): Vec => {
    const [x, y] = at[Math.floor(i / 2)]!;
    return [x + (i % 2 === 0 ? -r : r), y];
  };
  const all = Array.from({ length: at.length * 2 }, (_, i) => i);
  return [
    dots(
      all.map((i) => [...place(i), r] as const),
      HUE.carrier,
      { key: "carrier", ...BEHIND },
    ),
    dots(
      all.map((i) => [...place(i), r * 0.55] as const),
      HUE.empty,
      { key: "places", ...BEHIND },
    ),
    ...iron(all.filter((i) => full.includes(i)).map(place), r * 0.55),
  ];
};

// ----- How it runs down ------------------------------------------------------------------

const COLUMN = { x: -4.35, w: 2.83, apart: 2.98 } as const;
const columnAt = (i: number): number => COLUMN.x + i * COLUMN.apart;
const ROW = { stores: 1.5, moving: 0.12, cells: -1.28 } as const;
const HEADS: readonly (readonly [string, string])[] = [
  ["Enough iron", ""],
  ["1. The stores", "run out"],
  ["2. Too little", "is on the move"],
  ["3. Anemia: fewer,", "small, pale cells"],
];
const FALLS = ["", "ferritin falls", "saturation falls", "hemoglobin falls"];
const KEYS = ["enough", "first", "second", "third"] as const;
const SEVEN_AT: readonly Vec[] = [
  [-0.95, 0.3],
  [-0.32, 0.34],
  [0.32, 0.28],
  [0.95, 0.33],
  [-0.64, -0.3],
  [0, -0.27],
  [0.64, -0.31],
];
/** The red cells of a stage: as usual, then some small, then few, small and pale. */
export const cellsAt = (stage: number, [x, y]: Vec): Cell[] => {
  const s = STAGES[stage]!;
  return SEVEN_AT.slice(0, s.cells).map(([u, v], i): Cell => {
    const at: Vec = [x + u, y + v];
    if (stage === 3) {
      return {
        at: [
          x + [-0.9, -0.3, 0.32, 0.92, 0.02][i]!,
          y + [0.3, 0.36, 0.28, 0.34, -0.12][i]!,
        ],
        r: [0.2, 0.17, 0.21, 0.18, 0.2][i]!,
        pale: 0.85,
      };
    }
    if (i < s.cells - s.small) {
      return { at, r: 0.27 };
    }
    return { at, r: 0.21, pale: 0.35 };
  });
};
function column(i: 0 | 1 | 2 | 3): Element[] {
  const s = STAGES[i];
  const x0 = columnAt(i);
  const x = x0 + COLUMN.w / 2;
  const row = [ROW.stores, ROW.moving, ROW.cells][i - 1];
  return [
    card("ground", [x0, -2.05, x0 + COLUMN.w, 2.15]),
    lines(
      [0.8, -0.52].map((y): Vec[] => [
        [x0, y],
        [x0 + COLUMN.w, y],
      ]),
      0.02,
      { key: "rules", stroke: HUE.cardRim },
    ),
    ...small(
      "head",
      i === 0 ? ["", HEADS[0]![0]] : HEADS[i]!,
      [x, 2.78],
      "center",
      0.27,
    ),
    group(
      { key: "stores" },
      stores(
        [0, 1, 2, 3].map((k): Vec => [x - 0.99 + k * 0.66, ROW.stores + 0.14]),
        0.29,
        [0, 1, 2, 3].map((k) => Math.min(7, Math.max(0, s.stored - k * 7))),
      ),
    ),
    group(
      { key: "moving" },
      carriers(
        Array.from({ length: 6 }, (_, k): Vec => [
          x + ((k % 3) - 1) * 0.82,
          ROW.moving + 0.36 - Math.floor(k / 3) * 0.4,
        ]),
        0.16,
        [1, 4, 6, 11].slice(0, s.moving),
      ),
    ),
    group({ key: "redCells" }, cells(cellsAt(i, [x, ROW.cells + 0.12]))),
    ...(row === undefined
      ? []
      : [
          group({ key: "falls" }, [
            arrow(
              "down",
              [
                [x - 1.12, row - 0.3],
                [x - 1.12, row - 0.6],
              ],
              HUE.line,
              0.045,
            ),
            ...on("which", [FALLS[i]!], [x - 0.95, row - 0.47], "left", 0.24),
          ]),
        ]),
  ];
}
function stages(b: IronBuild): Element[] {
  const { step: t } = b;
  const [from, to] = [columnAt(1), columnAt(2) + COLUMN.w];
  return [
    ...titles(
      "Iron runs down in order",
      "The stores go first, and the red cells last",
    ),
    ...(
      [
        [
          "stored",
          "Iron in the stores",
          ["kept in ferritin", "Test: ferritin"],
        ],
        [
          "moved",
          "Iron on the move",
          ["carried by transferrin", "Test: how full it is,", "its saturation"],
        ],
        ["held", "Iron in red cells", ["in hemoglobin", "Test: hemoglobin"]],
      ] as const
    ).flatMap(([key, head, says], i) => {
      const y = [1.86, 0.58, -0.98][i]!;
      return [
        word(key, head, [-7.45, y], 0.29, "left"),
        ...small(`${key}Says`, says, [-7.45, y - 0.38], "left", 0.24),
      ];
    }),
    group({ key: KEYS[0] }, column(0)),
    ...([1, 2, 3] as const).flatMap((i) =>
      lit(KEYS[i], comes(t, i), column(i)),
    ),
    ...lit("notYet", comes(t, 2), [
      lines(
        [
          [
            [from, -2.17],
            [from, -2.28],
            [to, -2.28],
            [to, -2.17],
          ],
        ],
        0.035,
        { key: "span", stroke: HUE.said },
      ),
      ...small(
        "says",
        ["Short of iron, and not anemic yet"],
        [(from + to) / 2, -2.54],
        "center",
        0.27,
      ),
    ]),
    ...small(
      "order",
      [
        "This is the order, and not a count. The steps overlap: a few small cells can come early.",
        "In a long illness ferritin can look usual even when iron is short.",
      ],
      [-7.45, -2.9],
      "left",
      0.24,
    ),
  ];
}

// ----- What it is for ------------------------------------------------------------------------

/** A red cell with its hemoglobin as dots: the fewer, the paler it looks. */
const dotted = (
  key: string,
  [x, y]: Vec,
  r: number,
  n: number,
  dot: number,
): { readonly at: readonly Vec[]; readonly el: Element } => {
  const at = Array.from({ length: n }, (_, k): Vec => {
    const a = k * 2.399963;
    const out = r * 0.9 * Math.sqrt((k + 0.5) / n);
    return [x + out * libm.cos(a), y + out * libm.sin(a)];
  });
  const edge = [cellOutline([x, y], r, 0, 0)];
  return {
    at,
    el: group({ key }, [
      soft(edge, HUE.redPale, { key: "body", ...BEHIND }),
      dots(
        at.map(([u, v]) => [u, v, dot] as const),
        HUE.red,
        { key: "molecules", ...BEHIND },
      ),
      rings(edge, HUE.redRim, r > 1 ? 0.04 : 0.03, { key: "rim" }),
    ]),
  };
};
const BIG = { at: [-5.55, -0.25] as Vec, r: 1.75 };
const MOLECULE = { at: [-0.95, -0.25] as Vec, r: 0.98 };
/** The four chains' middles. */
export const CHAINS: readonly Vec[] = [
  [-1, 1],
  [1, 1],
  [1, -1],
  [-1, -1],
].map(([u, v]): Vec => [
  MOLECULE.at[0] + u! * 0.88,
  MOLECULE.at[1] + v! * 0.86,
]);
const chainLine = ([x, y]: Vec, n: number): Vec[] =>
  Array.from({ length: 18 }, (_, k): Vec => {
    const a = (k / 18) * TAU;
    const r = MOLECULE.r * (1 + 0.07 * libm.sin(3 * a + n * 1.7));
    return [x + r * libm.cos(a), y + r * libm.sin(a)];
  });
function job(b: IronBuild): Element[] {
  const { step: t } = b;
  const whole = dotted("cell", BIG.at, BIG.r, 90, 0.105);
  const one = whole.at[52]!;
  const [mx, my] = MOLECULE.at;
  const shown = comes(t, 1);
  return [
    ...titles(
      "What iron is for",
      "It sits in hemoglobin, and holds the oxygen that blood carries",
    ),
    whole.el,
    ...small(
      "cellSays",
      [
        "A red cell, packed with",
        "hemoglobin (red dots,",
        "far too few drawn)",
      ],
      [BIG.at[0], -2.42],
      "center",
    ),
    ...lit("zoom", shown, [
      hoops([[...one, 0.15]], HUE.line, 0.035, { key: "ring" }),
      lines(
        [
          [
            [one[0] + 0.05, one[1] + 0.15],
            [mx - 1.55, my + 1.78],
          ],
          [
            [one[0] + 0.05, one[1] - 0.15],
            [mx - 1.55, my - 1.78],
          ],
        ],
        0.025,
        { key: "lines", stroke: HUE.said },
      ),
    ]),
    ...lit("molecule", shown, [
      ...CHAINS.map((c, n) =>
        group({ key: `chain${n}` }, [
          soft(
            [chainLine(c, n)],
            n % 2 === 0 ? HUE.red : mix(HUE.red, "#ffffff", 0.16),
            {
              key: "globe",
              ...BEHIND,
            },
          ),
          rings([chainLine(c, n)], HUE.redRim, 0.035, { key: "rim" }),
          path(shut(box(c[0] - 0.36, c[1] - 0.36, c[0] + 0.36, c[1] + 0.36)), {
            key: "heme",
            fill: HUE.heme,
            stroke: null,
            ...BEHIND,
          }),
          path(shut(box(c[0] - 0.36, c[1] - 0.36, c[0] + 0.36, c[1] + 0.36)), {
            key: "hemeRim",
            fill: null,
            stroke: HUE.hemeRim,
            width: 0.03,
            join: "round",
          }),
          ...iron([c], 0.17),
        ]),
      ),
      ...lit(
        "held",
        comes(t, 2),
        oxygen(
          CHAINS.flatMap((c): Vec[] => [
            [c[0] + 0.24, c[1] + 0.24],
            [c[0] + 0.45, c[1] + 0.38],
          ]),
          0.15,
        ),
      ),
    ]),
    ...lit(
      "moleculeSays",
      shown,
      small(
        "s",
        ["One hemoglobin, enlarged:", "four chains, each with one iron"],
        [mx, -2.42],
        "center",
      ),
    ),
    ...told(
      t,
      [
        ["Most of the body's iron is in here."],
        ["Each iron (brown) sits in a", "small plate, the heme."],
        [
          "It can hold one oxygen (two yellow",
          "balls): it takes it on in the lungs,",
          "and lets go where the body needs it.",
        ],
        [
          "With too little iron, less hemoglobin",
          "is made, and red cells come out",
          "small and pale.",
        ],
      ],
      [2.0, 2.55],
    ),
    ...lit("made", comes(t, 3), [
      dotted("plenty", [3.2, -2.05], 0.62, 30, 0.065).el,
      dotted("scarce", [5.75, -2.05], 0.45, 7, 0.065).el,
      ...small("usualSays", ["Enough iron"], [3.2, -3.0], "center"),
      ...small("paleSays", ["Too little"], [5.75, -3.0], "center"),
    ]),
  ];
}

// ----- Where it is ------------------------------------------------------------------------------

const GRAIN = { r: 0.15, apart: 0.4 } as const;
function body(b: IronBuild): Element[] {
  const { step: t } = b;
  return [
    ...titles(
      "Where the body's iron is",
      "One bead is 25 milligrams (mg). There are about 3 to 4 grams in all",
    ),
    group({ key: "inCells" }, [
      card("ground", [-7.45, -2.45, -2.95, 2.85]),
      cell("one", { at: [-6.95, 2.4], r: 0.27 }),
      ...on("head", ["In red cells"], [-6.5, 2.5], "left", 0.29),
      ...on("says", ["2 to 3 grams, drawn as 2½"], [-6.5, 2.12], "left", 0.24),
      ...iron(rows(beads(HELD.cells), 10, [-7.0, 1.55], GRAIN.apart), GRAIN.r),
    ]),
    ...lit("inStores", comes(t, 1), [
      card("ground", [-2.65, -2.45, 1.85, 2.85]),
      store("one", [-2.15, 2.4], 0.27),
      ...on("head", ["In stores"], [-1.7, 2.5], "left", 0.29),
      ...on(
        "says",
        ["in ferritin, most in the liver"],
        [-1.7, 2.12],
        "left",
        0.24,
      ),
      ...iron(
        rows(beads(HELD.men), 9, [-2.0, 1.2], GRAIN.apart),
        GRAIN.r,
        "men",
      ),
      ...on("menSay", ["Men: 776 mg"], [-2.15, 1.62], "left"),
      ...iron(
        rows(beads(HELD.women), 9, [-2.0, -1.14], GRAIN.apart),
        GRAIN.r,
        "women",
      ),
      ...on("womenSay", ["Women 18 to 44: 309 mg"], [-2.15, -0.72], "left"),
      ...on("whose", ["averages of US adults"], [-2.15, -2.1], "left", 0.24),
    ]),
    ...lit("inTissues", comes(t, 2), [
      card("ground", [2.15, 0.3, 7.45, 2.85]),
      ...on("head", ["In muscles and other cells"], [2.4, 2.5], "left", 0.29),
      ...on("says", ["about 0.3 grams"], [2.4, 2.12], "left", 0.24),
      ...iron(rows(beads(HELD.tissues), 8, [2.6, 1.55], GRAIN.apart), GRAIN.r),
    ]),
    ...lit("inPlasma", comes(t, 2), [
      card("ground", [2.15, -2.45, 7.45, 0.02]),
      ...on("head", ["On the move in the blood"], [2.4, -0.33], "left", 0.29),
      ...on(
        "says",
        [
          "about 3 milligrams: this speck is an",
          "eighth of a bead, carried by transferrin",
        ],
        [2.4, -0.71],
        "left",
        0.24,
      ),
      ...discs(
        "iron",
        [[2.75, -1.75]],
        GRAIN.r * Math.sqrt(HELD.moving / BEAD),
        HUE.iron,
        HUE.ironRim,
        0.01,
      ),
      hoops([[2.75, -1.75, GRAIN.r]], HUE.said, 0.02, { key: "whole" }),
      ...on(
        "again",
        ["It is swapped for new many", "times a day."],
        [3.15, -1.65],
        "left",
        0.24,
      ),
    ]),
    ...small(
      "so",
      ["Most of it is in red cells, so losing blood is losing iron."],
      [-7.45, -2.95],
      "left",
      0.27,
    ),
  ];
}

// ----- Around and around ---------------------------------------------------------------------------

const TOP = 1.72;
const LOW = -1.35;
const SIDE = 3.05;
const HALF: Vec = [1.3, 0.6];
/** A belt that moves a day's iron from one end to the other in a day. */
export interface Belt {
  readonly from: Vec;
  readonly to: Vec;
  readonly a: number;
}
export const BELTS: Readonly<Record<string, Belt>> = {
  toBlood: { from: [-SIDE + 1.1, TOP], to: [SIDE - 1.1, TOP], a: AGAIN },
  toEaters: { from: [SIDE, TOP - 0.4], to: [SIDE, LOW + 0.4], a: AGAIN },
  toCarriers: { from: [SIDE - 1.1, LOW], to: [-SIDE + 1.1, LOW], a: AGAIN },
  toMarrow: { from: [-SIDE, LOW + 0.4], to: [-SIDE, TOP - 0.4], a: AGAIN },
};
const IN: Belt = { from: [-6.35, LOW], to: [-SIDE - 1.1, LOW], a: 2 };
const OUT: Belt = { from: [SIDE + 1.1, TOP], to: [6.55, TOP], a: 2 };
/** Where a day's milligrams lie on a belt. */
export function onBelt({ from, to, a }: Belt, days: number): Vec[] {
  const wide = a > 5 ? 2 : 1;
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const d = Math.hypot(dx, dy);
  return Array.from({ length: a }, (_, i): Vec => {
    const at = (Math.floor(i / wide) + 0.5) / (a / wide) + days;
    const [x, y] = at2(from, to, at - Math.floor(at));
    const off = wide === 1 ? 0 : i % 2 === 0 ? 0.115 : -0.115;
    return [x - (dy / d) * off, y + (dx / d) * off];
  });
}
const belt = (key: string, b: Belt, days: number): Element => {
  const at = onBelt(b, days);
  const wide = b.a > 5 ? 0.5 : 0.3;
  const [dx, dy] = [b.to[0] - b.from[0], b.to[1] - b.from[1]];
  const d = Math.hypot(dx, dy);
  const [u, v] = [dx / d, dy / d];
  // Heads by the belt say which way it goes.
  const heads = (b.a > 5 ? [0.35, 0.65] : [0.55]).map((k): Vec[] => {
    const [x, y] = at2(b.from, b.to, k);
    const out = wide / 2 + 0.14;
    const [p, q] = [x - v * out, y + u * out];
    return [
      [p - u * 0.12 - v * 0.09, q - v * 0.12 + u * 0.09],
      [p, q],
      [p - u * 0.12 + v * 0.09, q - v * 0.12 - u * 0.09],
    ];
  });
  return group({ key }, [
    lines([[b.from, b.to]], wide, {
      key: "way",
      stroke: "#e4e0d6",
      cap: "butt",
    }),
    ...iron(at, 0.09),
    lines(heads, 0.045, { key: "heads", stroke: HUE.said }),
  ]);
};
const capsule = ([x, y]: Vec, [w, h]: Vec): Vec[] =>
  Array.from({ length: 40 }, (_, k): Vec => {
    const a = (k / 40) * TAU;
    const [c, s] = [libm.cos(a), libm.sin(a)];
    const soften = (n: number): number =>
      Math.sign(n) * Math.sqrt(Math.sqrt(Math.abs(n)) * Math.abs(n));
    return [x + w * soften(c), y + h * soften(s)];
  });
const station = (
  at: Vec,
  fill: string,
  rim: string,
  size: Vec = HALF,
): Element[] => [
  soft([capsule(at, size)], fill, { key: "place", ...BEHIND }),
  rings([capsule(at, size)], rim, 0.05, { key: "placeRim" }),
];
const LIVER = { at: [-6.2, 1.1] as Vec, k: 0.0034 };
const liverLine = (): Vec[] => organAt(ORGANS.liver, LIVER.at, LIVER.k);
function around(b: IronBuild): Element[] {
  const { step: t, days } = b;
  const gut = -6.75;
  return [
    ...titles(
      "Iron goes around and around",
      "One bead is 1 milligram, and each belt carries one day's iron",
    ),
    ...Object.entries(BELTS).map(([key, x]) => belt(key, x, days)),
    ...lit("letIn", comes(t, 1), [
      belt("in", IN, days),
      soft([capsule([gut, LOW], [0.55, 0.74])], HUE.gut, {
        key: "wall",
        ...BEHIND,
      }),
      rings([capsule([gut, LOW], [0.55, 0.74])], HUE.gutRim, 0.05, {
        key: "wallRim",
      }),
      ...on("gut", ["Gut"], [gut, LOW], "center", 0.25),
      ...small(
        "says",
        ["1 to 2 milligrams", "a day come in"],
        [-7.45, -2.42],
        "left",
      ),
    ]),
    ...lit("lost", comes(t, 2), [
      belt("out", OUT, days),
      ...small(
        "says",
        [
          "1 to 2 milligrams",
          "a day are lost, in",
          "worn-out skin and gut",
          "cells and a little blood.",
          "",
          "The body has no",
          "controlled way to",
          "get rid of iron.",
        ],
        [4.75, 1.02],
        "left",
        0.24,
      ),
    ]),
    group({ key: "marrow" }, [
      ...station([-SIDE, TOP], HUE.bone, HUE.boneRim),
      soft([capsule([-SIDE, TOP], [1.05, 0.38])], HUE.marrow, {
        key: "inner",
        ...BEHIND,
      }),
      ...cells(
        [-0.7, -0.24, 0.24, 0.7].map((x, i): Cell => ({
          at: [-SIDE + x, TOP + (i % 2 === 0 ? 0.08 : -0.08)],
          r: 0.18 + i * 0.01,
        })),
      ),
    ]),
    group({ key: "blood" }, [
      ...station([SIDE, TOP], HUE.plasma, HUE.plasmaRim),
      ...cells(
        (
          [
            [-0.85, 0.1],
            [-0.42, -0.2],
            [-0.1, 0.24],
            [0.32, -0.12],
            [0.7, 0.2],
            [0.88, -0.24],
          ] as Vec[]
        ).map(([x, y]): Cell => ({ at: [SIDE + x, TOP + y], r: 0.21 })),
      ),
    ]),
    group({ key: "eaters" }, [
      ...station([SIDE, LOW], HUE.eater, HUE.eaterRim),
      cell("eaten", { at: [SIDE - 0.62, LOW + 0.05], r: 0.24 }),
      cell("half", { at: [SIDE, LOW - 0.05], r: 0.18, pale: 0.6 }),
      ...iron(
        [
          [SIDE + 0.42, LOW + 0.15],
          [SIDE + 0.62, LOW - 0.12],
          [SIDE + 0.82, LOW + 0.12],
        ],
        0.09,
      ),
    ]),
    group({ key: "carriers" }, [
      ...station([-SIDE, LOW], HUE.plasma, HUE.plasmaRim),
      ...carriers(
        [
          [-SIDE - 0.62, LOW + 0.17],
          [-SIDE + 0.12, LOW + 0.21],
          [-SIDE - 0.3, LOW - 0.21],
          [-SIDE + 0.6, LOW - 0.17],
        ],
        0.17,
        [1, 2, 5],
      ),
    ]),
    ...small(
      "marrowSays",
      ["Bone marrow makes red cells"],
      [-SIDE, 2.62],
      "center",
    ),
    ...small(
      "bloodSays",
      ["Red cells live about 4 months"],
      [SIDE, 2.62],
      "center",
    ),
    ...small(
      "eatersSay",
      ["Cells in the spleen and liver", "take the old ones apart"],
      [SIDE, -2.22],
      "center",
    ),
    ...small(
      "carriersSay",
      ["Transferrin carries", "their iron in the blood"],
      [-SIDE + 0.1, -2.22],
      "center",
    ),
    ...small(
      "daily",
      [
        "20 to 25 milligrams",
        "a day are used again,",
        "from old red cells",
        "to new ones.",
      ],
      [0, 0.72],
      "center",
      0.27,
    ),
    ...lit("control", comes(t, 3), [
      soft([liverLine()], HUE.liver, { key: "liver", ...BEHIND }),
      rings([liverLine()], HUE.liverRim, 0.04, { key: "liverRim" }),
      lines(
        [
          [
            [gut, 0.52],
            [gut, LOW + 0.86],
          ],
          [
            [gut - 0.22, LOW + 0.86],
            [gut + 0.22, LOW + 0.86],
          ],
        ],
        0.06,
        { key: "holds", stroke: HUE.hormone },
      ),
      ...small("name", ["Liver"], [-6.2, 2.25], "center"),
      ...small("says", ["hepcidin"], [gut + 0.2, -0.02]),
      ...small(
        "less",
        [
          "The liver's hormone hepcidin holds iron back in the gut. When iron is short the liver makes less of it, and more comes in.",
        ],
        [-7.45, -3.17],
        "left",
        0.24,
      ),
    ]),
  ];
}

// ----- Why it tires -------------------------------------------------------------------------------------

const middleOf = (line: readonly Vec[]): Vec => {
  const mid = (all: readonly number[]): number =>
    (Math.min(...all) + Math.max(...all)) / 2;
  return [mid(line.map((p) => p[0])), mid(line.map((p) => p[1]))];
};
/** One of the library's organs, its y turned up. */
const organAt = (line: readonly Vec[], at: Vec, k: number): Vec[] => {
  const [cx, cy] = middleOf(line);
  return line.map(([x, y]): Vec => [
    at[0] + (x - cx) * k,
    at[1] - (y - cy) * k,
  ]);
};
const heartLine = (): Vec[] => organAt(ORGANS.heart, [4.2, -2.05], 0.0036);
/** The stubs of its great vessels: the aorta over the lung artery, and the vein beside them. */
const VESSELS: readonly (readonly Vec[])[] = [
  [
    [3.72, -1.6],
    [3.7, -0.98],
  ],
  [
    [4.02, -1.6],
    [4.08, -1.18],
    [4.35, -1.0],
    [4.62, -1.14],
    [4.7, -1.42],
  ],
  [
    [4.28, -1.6],
    [4.42, -1.4],
    [4.72, -1.3],
  ],
];
const JAR = { w: 1.3, h: 1.55, apart: 1.62, x: -7.3 } as const;
const jar = (key: string, x: number, y: number, n: number, pale: number) =>
  group({ key }, [
    path(shut(box(x, y, x + JAR.w, y + JAR.h)), {
      key: "glass",
      fill: "#e8eef2",
      stroke: null,
      ...BEHIND,
    }),
    path(shut(box(x + 0.06, y + 0.06, x + JAR.w - 0.06, y + JAR.h - 0.12)), {
      key: "blood",
      fill: paled(pale),
      stroke: null,
      ...BEHIND,
    }),
    path(shut(box(x, y, x + JAR.w, y + JAR.h)), {
      key: "glassRim",
      fill: null,
      stroke: "#8e9aa5",
      width: 0.035,
      join: "round",
    }),
    ...oxygen(rows(n, 3, [x + 0.33, y + JAR.h - 0.35], 0.32), 0.115),
  ]);
function tired(b: IronBuild): Element[] {
  const { step: t } = b;
  const { usual, less } = EXAMPLE;
  const more = comes(t, 2);
  const row = (
    key: string,
    y: number,
    of: { readonly oxygen: number; readonly liters: number },
    pale: number,
  ): Element[] => [
    jar("jar0", JAR.x, y, of.oxygen, pale),
    ...lit(
      "sent",
      more,
      Array.from({ length: of.liters - 1 }, (_, i) =>
        jar(`${key}${i + 1}`, JAR.x + (i + 1) * JAR.apart, y, of.oxygen, pale),
      ),
    ),
  ];
  return [
    ...titles(
      "Why too little iron can make you tired",
      "Each liter of blood carries less oxygen. An example, and not a measurement",
    ),
    group({ key: "usual" }, [
      ...small(
        "head",
        ["Usual blood: say 12 shares of oxygen in each liter"],
        [JAR.x, 2.72],
        "left",
        0.27,
      ),
      ...row("u", 0.88, usual, 0),
    ]),
    ...lit("less", comes(t, 1), [
      ...small(
        "head",
        ["A third less hemoglobin: 8 shares in each liter"],
        [JAR.x, 0.32],
        "left",
        0.27,
      ),
      ...row("l", -1.52, less, 0.5),
    ]),
    ...lit("sums", comes(t, 3), [
      ...small(
        "usual",
        [`${usual.liters} liters: ${usual.liters * usual.oxygen} shares`],
        [JAR.x + usual.liters * JAR.apart, 1.66],
        "left",
        0.27,
      ),
      ...small(
        "less",
        [`${less.liters} liters: ${less.liters * less.oxygen} shares`],
        [JAR.x + less.liters * JAR.apart, -0.74],
        "left",
        0.27,
      ),
    ]),
    ...told(
      t,
      [
        ["Hemoglobin's iron holds the oxygen."],
        ["Less hemoglobin, so less oxygen."],
        [
          "The heart makes up for part of it:",
          "it pumps more in the same time.",
        ],
        [
          "Less oxygen still gets there: tired,",
          "short of breath, and most of all in",
          "hard work.",
        ],
      ],
      [3.0, 2.72],
      0.24,
    ),
    ...lit("pumping", more, [
      ...tubes(
        VESSELS,
        0.27,
        0.04,
        { membrane: HUE.heartRim, lumen: "#cf7a86" },
        { cap: "butt" },
      ),
      soft([heartLine()], HUE.heart, { key: "heart", ...BEHIND }),
      rings([heartLine()], HUE.heartRim, 0.04, { key: "heartRim" }),
      arrow(
        "out",
        [
          [5.15, -1.85],
          [5.9, -1.85],
        ],
        HUE.said,
        0.1,
      ),
      ...small("name", ["more blood"], [6.1, -1.85], "left"),
    ]),
    ...lit(
      "why",
      comes(t, 3),
      small(
        "s",
        [
          "Muscles and other cells use iron too, so a person who is short of it may feel",
          "it before they are anemic. Being tired has many other causes as well.",
        ],
        [-7.3, -2.1],
        "left",
        0.25,
      ),
    ),
  ];
}

// ----- What uses it up ---------------------------------------------------------------------------------

const FINE = { r: 0.115, apart: 0.31 } as const;
const held = (key: string, mg: number, wide: number, at: Vec): Element[] =>
  iron(rows(beads(mg), wide, at, FINE.apart), FINE.r, key);
function causes(b: IronBuild): Element[] {
  const { step: t } = b;
  const at = [-7.45, -3.7, 0.05, 3.8] as const;
  const w = 3.6;
  const ground = (i: number): Element =>
    card("ground", [at[i]!, -1.95, at[i]! + w, 2.85]);
  const head = (i: number, s: string): Element[] =>
    on("head", [s], [at[i]! + 0.2, 2.47], "left", 0.29);
  const says = (key: string, i: number, y: number, all: readonly string[]) =>
    on(key, all, [at[i]! + 0.2, y], "left", 0.24);
  return [
    ...titles("Why iron runs short", "One bead is 25 milligrams (mg) of iron"),
    group({ key: "stored" }, [
      ground(0),
      ...head(0, "What is in store"),
      ...says("women", 0, 2.0, ["Women 18 to 44: 309 mg"]),
      ...held("womenHold", HELD.women, 10, [at[0] + 0.36, 1.66]),
      ...says("men", 0, 0.85, ["Men: 776 mg"]),
      ...held("menHold", HELD.men, 10, [at[0] + 0.36, 0.51]),
      ...says("whose", 0, -1.05, [
        "Averages of US adults.",
        "Many people have far less.",
      ]),
    ]),
    ...lit("lost", comes(t, 1), [
      ground(1),
      ...head(1, "More is lost"),
      ...says("given", 1, 2.0, ["Half a liter of blood given"]),
      ...held("givenTakes", TAKES.given, 10, [at[1] + 0.36, 1.66]),
      ...says("periods", 1, 1.16, [
        "Periods, in a year: about",
        "this many (worked out), and",
        "more when they are heavy",
      ]),
      ...held("periodsTake", TAKES.periods * 365, 10, [at[1] + 0.36, 0.17]),
      ...says("gutBleeds", 1, -0.4, [
        "Bleeding in the stomach or",
        "gut, often too slow to be",
        "noticed: an ulcer, medicines",
        "such as aspirin, a cancer.",
      ]),
    ]),
    ...lit("needed", comes(t, 2), [
      ground(2),
      ...head(2, "More is needed"),
      ...says("pregnancy", 2, 2.0, ["Pregnancy: about 1,000 mg"]),
      ...held("pregnancyTakes", TAKES.pregnancy, 10, [at[2] + 0.36, 1.66]),
      ...says("growth", 2, -0.05, [
        "Growing: babies, small",
        "children and teenagers make",
        "new blood and new muscle.",
      ]),
    ]),
    ...lit("comesIn", comes(t, 3), [
      ground(3),
      ...head(3, "Less comes in"),
      ...says("month", 3, 2.0, [
        "In a month, as a rule, 1 to 2",
        "beads come in (worked out)",
      ]),
      ...iron([[at[3] + 0.36, 1.32]], FINE.r, "monthBrings"),
      hoops([[at[3] + 0.36 + FINE.apart, 1.32, FINE.r]], HUE.iron, 0.03, {
        key: "orTwo",
      }),
      ...says("food", 3, 0.75, ["Too little of it in the food"]),
      ...says("taking", 3, 0.2, [
        "A gut that takes in less, as",
        "in celiac disease or after",
        "some operations",
      ]),
    ]),
    ...lit(
      "cause",
      comes(t, 3),
      small(
        "s",
        [
          "In an adult, finding the cause is part of the care: it can be bleeding",
          "that nobody has noticed.",
        ],
        [-7.45, -2.4],
        "left",
        0.27,
      ),
    ),
  ];
}

// ----- Not one thing -----------------------------------------------------------------------------------

const KIND = { w: 2.86, apart: 3.01 } as const;
const spread = (n: number, seed: number): Vec[] => {
  const grid: Vec[] = [
    [-0.85, 0.85],
    [0, 0.95],
    [0.85, 0.8],
    [-0.5, 0.12],
    [0.45, 0.1],
    [-0.88, -0.62],
    [0, -0.68],
    [0.88, -0.6],
  ];
  return grid
    .slice(0, n)
    .map(([x, y], i): Vec => [
      x + (hashed(i, seed) - 0.5) * 0.1,
      y + (hashed(i, seed + 1) - 0.5) * 0.1,
    ]);
};
export const KINDS: readonly {
  readonly key: string;
  readonly head: readonly string[];
  readonly says: readonly string[];
  readonly cells: readonly Cell[];
}[] = [
  {
    key: "usual",
    head: ["", "Usual"],
    says: ["for comparison"],
    cells: spread(8, 1).map((at): Cell => ({ at, r: 0.34 })),
  },
  {
    key: "lowIron",
    head: ["Too little", "iron"],
    says: ["fewer, small and", "pale: most common"],
    cells: spread(6, 3).map((at, i): Cell => ({
      at,
      r: 0.22 + (i % 3) * 0.02,
      pale: 0.85,
    })),
  },
  {
    key: "sickled",
    head: ["Sickle cell", "disease"],
    says: ["inherited: cells bend,", "and die sooner"],
    cells: spread(6, 5).map((at, i): Cell =>
      i % 3 === 2
        ? { at, r: 0.32 }
        : { at, r: 0.33, bent: 1, turn: hashed(i, 9) * 5 },
    ),
  },
  {
    key: "bigCells",
    head: ["Too little B12", "or folate"],
    says: ["few, and large"],
    cells: (
      [
        [-0.72, 0.75],
        [0.6, 0.72],
        [-0.08, -0.1],
        [0.78, -0.62],
      ] as Vec[]
    ).map((at): Cell => ({ at, r: 0.46 })),
  },
  {
    key: "illness",
    head: ["Long", "illness"],
    says: ["fewer, looking usual:", "iron is held in stores"],
    cells: spread(5, 7).map((at): Cell => ({ at, r: 0.34 })),
  },
];
function kinds(b: IronBuild): Element[] {
  const { step: t } = b;
  const panel = (n: number): Element[] => {
    const { head, says, cells: all } = KINDS[n]!;
    const x0 = -7.45 + n * KIND.apart;
    const x = x0 + KIND.w / 2;
    return [
      card("ground", [x0, -1.12, x0 + KIND.w, 2.05]),
      ...small("head", head, [x, 2.72], "center", 0.27),
      ...cells(all.map((c) => ({ ...c, at: [x + c.at[0], 0.42 + c.at[1]] }))),
      ...(n === 4
        ? [
            store("locked0", [x - 0.4, -0.5], 0.31),
            store("locked1", [x + 0.4, -0.5], 0.31),
          ]
        : []),
      ...small("says", says, [x, -1.42], "center", 0.24),
    ];
  };
  return [
    ...titles(
      "Anemia isn't one thing",
      "The blood carries less oxygen than it should, for one reason or another",
    ),
    group({ key: KINDS[0]!.key }, panel(0)),
    group({ key: KINDS[1]!.key }, panel(1)),
    ...[2, 3, 4].flatMap((n) => lit(KINDS[n]!.key, comes(t, 1), panel(n))),
    ...lit(
      "notAll",
      comes(t, 1),
      small(
        "s",
        [
          "There are others too, and a person can have more than one. It takes tests to find out which.",
        ],
        [-7.45, -2.25],
        "left",
        0.25,
      ),
    ),
    ...lit(
      "tooMuch",
      comes(t, 2),
      small(
        "s",
        [
          "Too much iron does harm: the body can't get rid of it, and it builds up",
          "in the liver, the pancreas and the heart.",
        ],
        [-7.45, -2.78],
        "left",
        0.27,
      ),
    ),
  ];
}

// ----- The component --------------------------------------------------------------------

const VIEW: Readonly<Record<IronView, (b: IronBuild) => readonly Element[]>> = {
  stages,
  job,
  body,
  around,
  tired,
  causes,
  kinds,
};
const SILHOUETTE: Readonly<Record<IronView, readonly string[]>> = {
  stages: KEYS,
  job: ["cell", "molecule"],
  body: ["inCells", "inStores", "inTissues", "inPlasma"],
  around: ["marrow", "blood", "eaters", "carriers"],
  tired: ["usual", "less"],
  causes: ["stored", "lost", "needed", "comesIn"],
  kinds: KINDS.map((k) => k.key),
};
const INKED = [
  "body",
  "shell",
  "globe",
  "place",
  "blood",
  "wall",
  "iron",
  "womenHold",
] as const;
export const drawBodyIron = (b: IronBuild): Element[] => [
  group(
    { key: "whole", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SILHOUETTE[b.shows], INKED),
  ),
];
export const IRON_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.65, 4.25,
];

/** Where a label for each part ends. */
export function ironAnchors(b: IronBuild): Record<string, Vec> {
  const { step: t } = b;
  const from = (n: number, all: Record<string, Vec>): Record<string, Vec> =>
    t > n - 0.7 ? all : {};
  switch (b.shows) {
    case "stages": {
      const head = (i: number): Vec => [columnAt(i) + COLUMN.w / 2, 2.15];
      return {
        enough: head(0),
        ...from(1, { first: head(1) }),
        ...from(2, { second: head(2), notYet: [columnAt(2) - 0.07, -2.28] }),
        ...from(3, { third: head(3) }),
      };
    }
    case "job":
      return {
        cell: [BIG.at[0], BIG.at[1] + BIG.r],
        ...from(1, {
          molecule: [MOLECULE.at[0], MOLECULE.at[1] + 1.4],
        }),
        ...from(2, { held: [CHAINS[1]![0] + 0.45, CHAINS[1]![1] + 0.38] }),
        ...from(3, { made: [5.75, -2.05] }),
      };
    case "body":
      return {
        inCells: [-5.2, 2.85],
        ...from(1, { inStores: [-0.4, 2.85] }),
        ...from(2, { inTissues: [4.8, 2.85], inPlasma: [2.75, -1.75] }),
      };
    case "around":
      return {
        marrow: [-SIDE, TOP + HALF[1]],
        blood: [SIDE, TOP + HALF[1]],
        eaters: [SIDE, LOW - HALF[1]],
        carriers: [-SIDE, LOW - HALF[1]],
        ...from(1, { letIn: [(IN.from[0] + IN.to[0]) / 2, LOW] }),
        ...from(2, { lost: [(OUT.from[0] + OUT.to[0]) / 2, TOP] }),
        ...from(3, { control: LIVER.at }),
      };
    case "tired":
      return {
        usual: [JAR.x + JAR.w / 2, 0.88 + JAR.h],
        ...from(1, { less: [JAR.x + JAR.w / 2, -1.52 + JAR.h] }),
      };
    case "causes":
      return {
        stored: [-5.65, 2.85],
        ...from(1, { lost: [-1.9, 2.85] }),
        ...from(2, { needed: [1.85, 2.85] }),
        ...from(3, { comesIn: [5.6, 2.85] }),
      };
    default: {
      const head = (n: number): Vec => [
        -7.45 + n * KIND.apart + KIND.w / 2,
        2.05,
      ];
      return {
        usual: head(0),
        lowIron: head(1),
        ...from(1, { sickled: head(2), bigCells: head(3), illness: head(4) }),
      };
    }
  }
}

const WITH = (view: string): string => `is drawn with "shows": "${view}"`;
const DRAWN: Readonly<Record<string, string>> = {
  enough: `${WITH("stages")}, the default`,
  first: `${WITH("stages")}, the default, from step 1`,
  second: `${WITH("stages")}, the default, from step 2`,
  third: `${WITH("stages")}, the default, at step 3`,
  notYet: `${WITH("stages")}, the default, from step 2`,
  cell: WITH("job"),
  molecule: `${WITH("job")} from step 1`,
  held: `${WITH("job")} from step 2`,
  made: `${WITH("job")} at step 3`,
  inCells: WITH("body"),
  inStores: `${WITH("body")} from step 1`,
  inTissues: `${WITH("body")} at step 2`,
  inPlasma: `${WITH("body")} at step 2`,
  marrow: WITH("around"),
  blood: WITH("around"),
  eaters: WITH("around"),
  carriers: WITH("around"),
  letIn: `${WITH("around")} from step 1`,
  lost: `${WITH("around")} from step 2, and with "causes" from step 1`,
  control: `${WITH("around")} at step 3`,
  usual: `${WITH("tired")}, and with "kinds"`,
  less: `${WITH("tired")} from step 1`,
  stored: WITH("causes"),
  needed: `${WITH("causes")} from step 2`,
  comesIn: `${WITH("causes")} at step 3`,
  lowIron: WITH("kinds"),
  sickled: `${WITH("kinds")} from step 1`,
  bigCells: `${WITH("kinds")} from step 1`,
  illness: `${WITH("kinds")} from step 1`,
  tooMuch: `${WITH("kinds")} at step 2`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "stages" how iron runs down, and which blood test falls when; "job" what iron is for; "body" where it is, by amount; "around" how it is used again; "tired" why too little tires; "causes" what uses it up; "kinds" anemias that aren't for want of iron. */
  shows: z.enum(IRON_VIEWS).default("stages"),
  /** "stages": 0 enough, 1 the stores run out, 2 too little on the move, 3 anemia. "job": 0 a red cell, 1 one hemoglobin, 2 its oxygen, 3 with too little iron. "body": 0 red cells, 1 stores, 2 the rest. "around": 0 the loop, 1 what comes in, 2 what is lost, 3 how it is held to that. "tired": 0 a liter, 1 with a third less hemoglobin, 2 the heart sends more, 3 the sums. "causes": 0 what is in store, 1 lost, 2 needed, 3 less coming in. "kinds": 0 usual and too little iron, 1 three others, 2 too much iron. The last unless given. */
  step: z.number().optional(),
  /** In "around", how many days the iron has gone around for: raise it to move the beads, each belt's length in a day. */
  days: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): IronBuild {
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
    days: p.days,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

export const BodyIron = component({
  describe:
    "Iron in the body, and what happens when there isn't enough: what it is for, where it is, how it is used again, the order it runs down in, why that tires, what uses it up, and kinds of anemia.",
  props,
  presets: "asset",
  render: (p: Props) => drawBodyIron(buildOf(p)),
  anchors: (p: Props) => ironAnchors(buildOf(p)),
  bounds: () => IRON_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawBodyIron(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
