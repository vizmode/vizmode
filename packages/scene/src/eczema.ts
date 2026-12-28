/**
 * What eczema is (notebooks/assets.md, "What eczema is"): the wall at the
 * top of the skin and how it leaks, what the immune system does, the itch
 * and the scratching that keep each other going, where it shows by age, how
 * it looks on dark brown and on white skin, who has it and how often it
 * eases, what one gene explains, what treatment aims at, whether it can be
 * prevented, and when to get help.
 *
 * `wall` draws the top of the skin in every view: its gaps are given once,
 * and the cells, the fats and what goes through all follow them.
 */

import { lined } from "./cell-draw.ts";
import { TAU, dots, facets, hoops, soft, strokes } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const ECZEMA_VIEWS = [
  "barrier",
  "messages",
  "itch",
  "where",
  "looks",
  "who",
  "gene",
  "treatment",
  "prevention",
  "help",
] as const;
export type EczemaView = (typeof ECZEMA_VIEWS)[number];
export const LAST: Readonly<Record<EczemaView, number>> = {
  barrier: 3,
  messages: 2,
  itch: 3,
  where: 2,
  looks: 3,
  who: 2,
  gene: 2,
  treatment: 2,
  prevention: 0,
  help: 0,
};
export interface EczemaBuild {
  readonly shows: EczemaView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- What was measured ------------------------------------------------------------------

/** Of 100 children who had an itchy rash in the skin's folds in the past year, in the countries with fewest and most (Odhiambo and others 2009). */
export const BY_COUNTRY = [
  {
    key: "younger",
    ages: "6 and 7 years old",
    least: { place: "India", of100: 0.9 },
    most: { place: "Ecuador", of100: 22.5 },
  },
  {
    key: "older",
    ages: "13 and 14 years old",
    least: { place: "China", of100: 0.2 },
    most: { place: "Colombia", of100: 24.6 },
  },
] as const;
/** Of 20 children with eczema, those who still have it: 20 in 100 after 8 years, and fewer than 5 in 100 after 20 (Kim and others 2016). */
export const STILL = { found: 20, eight: 4, twenty: 1 } as const;
/** Of 100 people, those with a changed filaggrin gene (MedlinePlus Genetics). */
export const CHANGED = {
  eczema: { from: 20, to: 30 },
  without: { from: 8, to: 10 },
} as const;
/** Of 100 babies who carry the change, those with eczema by 1 year (Kelleher and others 2015). */
export const CARRIERS = 30;
/** Of 100 cases, those that would not have come without the change, among children in Germany (Weidinger and others 2008). */
export const SHARE = 13.5;
/** How a study's two ways of scoring compared Black children's odds of severe eczema with white children's (Ben-Gashir and Hay 2002). */
export const ODDS = { withRedness: 0.84, allowing: 5.93 } as const;
/** Of 100 adults, those whose skin was clear or almost clear after 16 weeks (Simpson and others 2016). */
export const CLEARED = { blocked: 38, dummy: 10 } as const;
/** For every 3 people who had a flare without a moisturizer, how many did with one (van Zuuren and others 2017). */
export const FLARES = { without: 3, with: 1 } as const;
/** How far a doctor's score of the eczema fell in children (Norén and others 2018). */
export const FELL = { habit: 31.7, alone: 19.7 } as const;
/** Of 100 babies, those with eczema at 2 years (Chalmers and others 2020). */
export const AT_TWO = { moisturizer: 23, without: 25 } as const;

// ----- Colors and words -----------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  card: "#f3f1ec",
  cardRim: "#d8d4ca",
  cell: "#cfa27a",
  cellLine: "#a97a52",
  fats: "#f0cf52",
  living: "#eeb9ab",
  nucleus: "#c2786a",
  deep: "#f9e3dc",
  water: "#2a86c8",
  outside: "#7646ad",
  message: "#e06a10",
  helper: "#2f8f63",
  lookout: "#1d8c99",
  nerve: "#34507a",
  eczema: "#c5386c",
  pale: "#b5afa4",
  gene: "#4f5fc9",
  better: "#137f7b",
  roused: "#7d8a1f",
  body: "#a9a398",
  nail: "#efe9df",
  cream: "#8fc7bd",
} as const;
const BEHIND = { container: false } as const;

const shut = (line: readonly Vec[]): P.Path => P.polyline(line, true);
type Side = "left" | "center" | "right";
/** Lines of words, one under another. */
const small = (
  key: string,
  says: readonly string[],
  [x, y]: Vec,
  align: Side = "left",
  size = 0.25,
  fill: string = HUE.said,
): Element[] =>
  says.map((s, i) =>
    word(`${key}${i}`, s, [x, y - i * size * 1.42], size, align, fill),
  );
/** The same, on a card. */
const on = (
  key: string,
  says: readonly string[],
  at: Vec,
  align: Side = "left",
  size = 0.25,
): Element[] => small(key, says, at, align, size, INK);
const titled = (
  step: number,
  all: readonly string[],
  title: string,
): Element[] => [
  word("title", title, [-7.45, 3.85], 0.44, "left"),
  word(
    "subtitle",
    all[Math.min(all.length - 1, Math.round(step))]!,
    [-7.45, 3.35],
    0.28,
    "left",
  ),
];
/** How plain something is that comes with a step: there once the step is under way. */
const comes = (step: number, n: number): number =>
  n === 0 ? 1 : clamp((step - n + 1) * 2 - 0.4);
/** The other way: gone before what comes at this step begins to show. */
const leaves = (step: number, n: number): number =>
  clamp(1 - (step - n + 1) * 5);
const lit = (key: string, k: number, els: readonly Element[]): Element[] =>
  k <= 0.01 || els.length === 0 ? [] : [group({ key, opacity: clamp(k) }, els)];
type Box = readonly [x0: number, y0: number, x1: number, y1: number];
const block = (
  key: string,
  [x0, y0, x1, y1]: Box,
  fill: string,
  extra: Record<string, unknown> = {},
): Element =>
  path(shut(box(x0, y0, x1, y1)), { key, fill, stroke: null, ...extra });
const paper = ([x0, y0, x1, y1]: Box): Element[] => [
  block("paper", [x0, y0, x1, y1], HUE.card, BEHIND),
  path(shut(box(x0, y0, x1, y1)), {
    key: "paperRim",
    fill: null,
    stroke: HUE.cardRim,
    width: 0.03,
  }),
];
/** A line with a head. */
const arrow = (
  key: string,
  line: readonly Vec[],
  stroke: string,
  width = 0.06,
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
const rows = (n: number, wide: number, [x, y]: Vec, apart: number): Vec[] =>
  Array.from({ length: n }, (_, i): Vec => [
    x + (i % wide) * apart,
    y - Math.floor(i / wide) * apart,
  ]);
const beads = (
  key: string,
  at: readonly Vec[],
  r: number,
  fill: string,
): Element[] =>
  at.length === 0
    ? []
    : [
        dots(
          at.map(([x, y]) => [x, y, r] as const),
          fill,
          { key, ...BEHIND },
        ),
      ];
const hollow = (
  key: string,
  at: readonly Vec[],
  r: number,
  stroke: string,
): Element[] =>
  at.length === 0
    ? []
    : [
        hoops(
          at.map(([x, y]) => [x, y, r * 0.84] as const),
          stroke,
          r * 0.32,
          { key },
        ),
      ];
/** A hundred beads: so many filled, so many more ringed, and the rest pale. */
const hundred = (
  key: string,
  at: Vec,
  apart: number,
  full: number,
  ringed = 0,
  fill: string = HUE.eczema,
): Element => {
  const all = rows(100, 10, at, apart);
  const r = apart * 0.38;
  return group({ key }, [
    ...beads("rest", all.slice(full + ringed), r, HUE.pale),
    ...hollow("some", all.slice(full, full + ringed), r, fill),
    ...beads("counted", all.slice(0, full), r, fill),
  ]);
};
const blob = ([x, y]: Vec, r: number, squash = 1): Vec[] =>
  Array.from({ length: 14 }, (_, i): Vec => {
    const a = (i / 14) * TAU;
    const d =
      r * (1 + 0.1 * libm.sin(a * 2 + x * 3 + y) + 0.07 * libm.sin(a * 3 - x));
    return [x + d * libm.cos(a), y + d * squash * libm.sin(a)];
  });
const round = ([x, y]: Vec, r: number, squash = 1, n = 26): Vec[] =>
  Array.from({ length: n }, (_, i): Vec => {
    const a = (i / n) * TAU;
    return [x + r * libm.cos(a), y + r * squash * libm.sin(a)];
  });
const drop = ([x, y]: Vec, r: number): Vec[] => [
  [x, y + r * 1.7],
  [x + r * 0.62, y + r * 0.55],
  [x + r * 0.85, y - r * 0.25],
  [x + r * 0.45, y - r * 0.9],
  [x - r * 0.45, y - r * 0.9],
  [x - r * 0.85, y - r * 0.25],
  [x - r * 0.62, y + r * 0.55],
];
/** What lands on the skin: a grain with corners. */
const grain = ([x, y]: Vec, r: number): Vec[] =>
  Array.from({ length: 10 }, (_, i): Vec => {
    const a = (i / 10) * TAU + x;
    const d = i % 2 === 0 ? r : r * 0.62;
    return [x + d * libm.cos(a), y + d * libm.sin(a)];
  });
const drops = (at: readonly Vec[], r = 0.1): Element[] =>
  at.length === 0
    ? []
    : [
        soft(
          at.map((p) => drop(p, r)),
          HUE.water,
          { key: "drops", ...BEHIND },
        ),
      ];
const grains = (at: readonly Vec[], r = 0.15): Element[] =>
  at.length === 0
    ? []
    : [
        facets(
          at.map((p) => grain(p, r)),
          HUE.outside,
          { key: "grains", ...BEHIND },
        ),
      ];
const messages = (at: readonly Vec[], r = 0.065): Element[] => [
  dots(
    at.map(([x, y]) => [x, y, r] as const),
    HUE.message,
    { key: "messages", ...BEHIND },
  ),
];

// ----- The wall --------------------------------------------------------------------------------

/** A way through the wall: where it is at the top, how far it leans as it goes down, and half its width. */
interface Gap {
  readonly x: number;
  readonly lean: number;
  readonly half: number;
  /** How many rows are gone at the top of it. */
  readonly torn?: number;
  readonly tornHalf?: number;
}
interface Wall {
  readonly x0: number;
  readonly x1: number;
  readonly top: number;
  readonly rows: number;
  /** From one row to the next. */
  readonly pitch: number;
  readonly long: number;
  readonly gaps: readonly Gap[];
}
export const gapAt = (g: Gap, row: number): number =>
  g.x + g.lean * row + 0.07 * libm.sin(row * 1.9 + g.x);
/** Each row's stretches of wall, a cell and the fats round it in each, with the gaps left out. */
export function stretches(w: Wall): {
  row: number;
  a: number;
  b: number;
}[] {
  const out: { row: number; a: number; b: number }[] = [];
  for (let row = 0; row < w.rows; row++) {
    for (let k = -1; ; k++) {
      const from = w.x0 + (k + (row % 2) * 0.5) * w.long;
      if (from >= w.x1) {
        break;
      }
      let pieces: [number, number][] = [
        [Math.max(from, w.x0), Math.min(from + w.long, w.x1)],
      ];
      for (const g of w.gaps) {
        const half =
          row < (g.torn ?? 0) ? (g.tornHalf ?? g.half) - row * 0.12 : g.half;
        const [c0, c1] = [gapAt(g, row) - half, gapAt(g, row) + half];
        pieces = pieces.flatMap(([a, b]): [number, number][] => [
          [a, Math.min(b, c0)],
          [Math.max(a, c1), b],
        ]);
      }
      for (const [a, b] of pieces) {
        if (b - a > 0.001) {
          out.push({ row, a, b });
        }
      }
    }
  }
  return out;
}
/** The top of the skin, cut through: flat cells with fats between them, on living cells. */
function wall(key: string, w: Wall, living: number, floor: number): Element {
  const under = w.top - w.rows * w.pitch;
  const cells = stretches(w);
  const at = (row: number): number => w.top - (row + 0.5) * w.pitch;
  const lens = (row: number, a: number, b: number): Vec[] => {
    const [y, h, c] = [at(row), w.pitch * 0.34, Math.min(0.09, (b - a) / 4)];
    return [
      [a, y],
      [a + c, y + h],
      [b - c, y + h],
      [b, y],
      [b - c, y - h],
      [a + c, y - h],
    ];
  };
  const across = Math.max(2, Math.round((w.x1 - w.x0) / 0.74));
  const wide = (w.x1 - w.x0) / across;
  const tall = 0.5;
  const alive = Array.from({ length: living * across }, (_, i): Vec => [
    w.x0 + ((i % across) + 0.5) * wide,
    under - 0.04 - (Math.floor(i / across) + 0.5) * tall,
  ]);
  return group({ key }, [
    block("deep", [w.x0, floor, w.x1, under], HUE.deep),
    facets(
      cells.map(({ row, a, b }) =>
        box(
          a,
          at(row) - w.pitch * 0.52,
          b,
          at(row) + w.pitch * (row === 0 ? 0.36 : 0.52),
        ),
      ),
      HUE.fats,
      { key: "fats", ...BEHIND },
    ),
    facets(
      cells
        .filter(({ a, b }) => b - a > 0.2)
        .map(({ row, a, b }) => lens(row, a + 0.035, b - 0.035)),
      HUE.cell,
      { key: "flat" },
    ),
    ...(living === 0
      ? []
      : [
          soft(
            alive.map(([x, y]): Vec[] => {
              const [a, b] = [wide * 0.47, tall * 0.47];
              return [
                [x - a, y - b * 0.7],
                [x - a, y + b * 0.7],
                [x - a * 0.7, y + b],
                [x + a * 0.7, y + b],
                [x + a, y + b * 0.7],
                [x + a, y - b * 0.7],
                [x + a * 0.7, y - b],
                [x - a * 0.7, y - b],
              ];
            }),
            HUE.living,
            { key: "living" },
          ),
          dots(
            alive.map(([x, y]) => [x, y, 0.095] as const),
            HUE.nucleus,
            { key: "nuclei", ...BEHIND },
          ),
        ]),
  ]);
}
const legend = (
  key: string,
  at: Vec,
  mark: (p: Vec) => Element[],
  says: string,
): Element =>
  group({ key }, [
    ...mark(at),
    ...small("says", [says], [at[0] + 0.32, at[1] - 0.09]),
  ]);

// ----- The barrier ------------------------------------------------------------------------------------

const SIDES = { usual: -7.4, leaky: 0.3, wide: 7.1 } as const;
const wallOf = (x0: number, gaps: readonly Gap[]): Wall => ({
  x0,
  x1: x0 + SIDES.wide,
  top: 1.15,
  rows: 6,
  pitch: 0.27,
  long: 1.18,
  gaps,
});
const USUAL = wallOf(SIDES.usual, []);
const LEAKY = wallOf(SIDES.leaky, [
  { x: 1.75, lean: 0.09, half: 0.15 },
  { x: 3.95, lean: -0.08, half: 0.17 },
  { x: 6.05, lean: 0.07, half: 0.15 },
]);
/** A way out along a gap, from the living cells to the air. */
const wayOut = (w: Wall, g: Gap, from: number, to: number): Vec[] =>
  through(
    [
      from,
      ...Array.from(
        { length: w.rows },
        (_, i) => w.top - (w.rows - i - 0.5) * w.pitch,
      ),
      to,
    ].map((y): Vec => [
      gapAt(g, clamp((w.top - y) / w.pitch - 0.5, 0, w.rows - 1)),
      y,
    ]),
  );
const ON_TOP = [0.75, 1.95, 3.05, 4.35, 5.4, 6.35] as const;
const face = (key: string, [x, y]: Vec, r: number, sore: boolean): Element =>
  group({ key }, [
    facets([round([x, y], r)], HUE.body, { key: "head", ...BEHIND }),
    ...(sore
      ? [
          soft(
            [
              blob([x - r * 0.52, y - r * 0.22], r * 0.27),
              blob([x + r * 0.52, y - r * 0.22], r * 0.27),
            ],
            HUE.eczema,
            { key: "sore", ...BEHIND },
          ),
        ]
      : []),
    dots(
      [
        [x - r * 0.36, y + r * 0.2, r * 0.09],
        [x + r * 0.36, y + r * 0.2, r * 0.09],
      ],
      INK,
      { key: "eyes", ...BEHIND },
    ),
    strokes(
      [
        [
          [x - r * 0.24, y - r * 0.42],
          [x, y - r * 0.52],
          [x + r * 0.24, y - r * 0.42],
        ],
      ],
      INK,
      r * 0.08,
      { key: "mouth", ...BEHIND },
    ),
  ]);
const BARRIER_SAID = [
  "The top of the skin is a wall of flat, dead cells with fats between them. In eczema the fats pack differently.",
  "The wall holds water in. In people with eczema it lets more out, even where the skin looks clear.",
  "It also keeps things out. Where it leaks, germs, dust and other irritants can get in.",
  "The leak can come first. In a study of 1,903 babies in Ireland, it was there before any eczema.",
] as const;
function barrier({ step: t }: EczemaBuild): Element[] {
  const mid = (x0: number): number => x0 + SIDES.wide / 2;
  const name = (x0: number, first: string, last: string): Element[] => [
    ...lit("named", leaves(t, 3), [
      ...small("name", [first], [mid(x0), 2.6], "center", 0.32),
    ]),
    ...lit("renamed", comes(t, 3), [
      ...small("name", [last], [mid(x0), 2.6], "center", 0.32),
    ]),
  ];
  const w = comes(t, 1);
  const o = comes(t, 2) * leaves(t, 3);
  const out = (g: Gap, k: number): Element =>
    arrow(`out${k}`, wayOut(LEAKY, g, -0.7, 2.0), HUE.water, 0.055);
  const water = (x0: number): Element[] =>
    drops(
      [0.4, 1.15, 1.9, 2.65, 3.4, 4.15, 4.9, 5.65, 6.4].map((d, i): Vec => [
        x0 + d + 0.13,
        i % 2 === 0 ? -1.76 : -1.98,
      ]),
    );
  return [
    group({ key: "usual" }, [
      wall("wall", USUAL, 2, -2.15),
      ...name(USUAL.x0, "Usual skin", "Babies whose skin leaked least"),
      ...lit("wet", w, [
        ...water(USUAL.x0),
        arrow(
          "out",
          [
            [USUAL.x0 + 3.55, 1.24],
            [USUAL.x0 + 3.55, 1.72],
          ],
          HUE.water,
          0.055,
        ),
      ]),
      ...lit(
        "landed",
        o,
        grains(ON_TOP.map((d): Vec => [USUAL.x0 + d, 1.28 + (d % 0.1)])),
      ),
    ]),
    group({ key: "leaky" }, [
      wall("wall", LEAKY, 2, -2.15),
      ...name(LEAKY.x0, "Skin with eczema", "Babies whose skin leaked most"),
      ...lit("water", w, [
        ...water(LEAKY.x0),
        ...LEAKY.gaps.map((g, i) => out(g, i)),
      ]),
      ...lit(
        "germs",
        o,
        grains([
          [LEAKY.x0 + 0.6, 1.3],
          [LEAKY.x0 + 2.55, 1.32],
          [LEAKY.x0 + 4.7, 1.3],
          [2.35, -0.92],
          [3.35, -1.15],
          [6.62, -0.95],
        ]),
      ),
    ]),
    ...lit("key", leaves(t, 3), [
      legend(
        "flatCells",
        [-7.2, -2.62],
        ([x, y]) => [
          soft([round([x, y], 0.2, 0.42)], HUE.cell, { key: "mark" }),
        ],
        "flat, dead cells",
      ),
      legend(
        "fatsBetween",
        [-4.55, -2.62],
        ([x, y]) => [
          block("mark", [x - 0.18, y - 0.07, x + 0.18, y + 0.07], HUE.fats),
        ],
        "fats",
      ),
      legend(
        "livingCells",
        [-3.1, -2.62],
        ([x, y]) => [
          soft([round([x, y], 0.17)], HUE.living, { key: "mark" }),
          dots([[x, y, 0.06]], HUE.nucleus, { key: "nucleus" }),
        ],
        "living cells",
      ),
      ...lit("waterKey", w, [
        legend(
          "waterLost",
          [-0.85, -2.62],
          (p) => drops([p]),
          "water, and its way out",
        ),
      ]),
      ...lit("outsideKey", o, [
        legend(
          "fromOutside",
          [3.45, -2.62],
          (p) => grains([p]),
          "germs, dust and irritants",
        ),
      ]),
      ...small(
        "gapsAre",
        ["The gaps stand for a leak. In life they aren't open cracks."],
        [-7.4, -3.12],
      ),
    ]),
    ...lit("babies", comes(t, 3), [
      ...(
        [
          ["leaksLeast", USUAL.x0, false, "no eczema yet", "eczema less often"],
          ["leaksMost", LEAKY.x0, true, "no eczema yet", "eczema more often"],
        ] as const
      ).map(([key, x, sore, first, then]) =>
        group({ key }, [
          face("atBirth", [x + 0.4, -2.72], 0.33, false),
          ...small("first", ["2 days old:", first], [x + 0.88, -2.66]),
          arrow(
            "later",
            [
              [x + 2.82, -2.74],
              [x + 3.48, -2.74],
            ],
            HUE.said,
          ),
          face("atOne", [x + 4.05, -2.72], 0.38, sore),
          ...small("then", ["1 year old:", then], [x + 4.6, -2.66]),
        ]),
      ),
    ]),
    ...titled(t, BARRIER_SAID, "Eczema (atopic dermatitis): skin that leaks"),
  ];
}

// ----- What the immune system does ------------------------------------------------------------------------

const THROUGH: Gap = { x: -6.4, lean: 0.07, half: 0.17 };
const SECOND: Gap = { x: 0.75, lean: -0.05, half: 0.15 };
const SECTION: Wall = {
  x0: -7.4,
  x1: 7.4,
  top: 2.1,
  rows: 5,
  pitch: 0.24,
  long: 1.18,
  gaps: [THROUGH, SECOND],
};
const LOOKOUT: Vec = [-6.05, 0.32];
const HELPERS: readonly Vec[] = [
  [-3.45, -0.78],
  [-2.65, -1.15],
  [-3.5, -1.55],
];
/** A star-shaped cell with arms. */
const star = ([x, y]: Vec, r: number): Vec[] =>
  Array.from({ length: 14 }, (_, i): Vec => {
    const a = (i / 14) * TAU + 0.3;
    const d = i % 2 === 0 ? r : r * 0.42;
    return [x + d * libm.cos(a), y + d * libm.sin(a)];
  });
const NERVE: readonly (readonly Vec[])[] = [
  through([
    [4.45, -3.1],
    [4.3, -2.0],
    [4.45, -1.2],
    [4.25, -0.4],
    [4.4, 0.3],
    [4.2, 0.72],
  ]),
  through([
    [4.45, -1.2],
    [4.9, -0.55],
    [4.85, 0.1],
    [5.07, 0.6],
  ]),
  through([
    [4.3, -0.75],
    [3.75, -0.2],
    [3.65, 0.35],
    [3.43, 0.66],
  ]),
];
const nerveLine = (width = 0.07): Element =>
  strokes(NERVE, HUE.nerve, width, { key: "nerve" });
const MESSAGES_SAID = [
  "Something gets in through a gap. A lookout, one of the skin's own immune cells, picks it up.",
  "The lookout calls helper T cells, another kind of immune cell. They send out messages.",
  "The messages also weaken the wall, and they act on nerves that feel itch.",
] as const;
const scattered = (at: Vec, n: number, wide: number, tall: number): Vec[] =>
  Array.from({ length: n }, (_, i): Vec => [
    at[0] + (((i * 0.7549 + 0.4) % 1) - 0.5) * wide,
    at[1] + (((i * 0.5698 + 0.3) % 1) - 0.5) * tall,
  ]);
function immune({ step: t }: EczemaBuild): Element[] {
  return [
    wall("section", SECTION, 2, -3.2),
    group({ key: "lookout" }, [
      soft([star(LOOKOUT, 0.56)], HUE.lookout, { key: "cell" }),
      ...grains(
        [
          [-6.35, 2.34],
          [-6.24, 1.45],
          [-5.98, 0.36],
        ],
        0.16,
      ),
      ...on("name", ["a lookout cell"], [-6.05, -0.75], "center"),
    ]),
    ...lit("second", comes(t, 1), [
      arrow(
        "calls",
        [
          [-5.05, -0.35],
          [-4.1, -0.95],
        ],
        HUE.lookout,
        0.06,
      ),
      group({ key: "senders" }, [
        dots(
          HELPERS.map(([x, y]) => [x, y, 0.33] as const),
          HUE.helper,
          { key: "cell" },
        ),
        ...on("name", ["helper T cells"], [-3.15, -2.2], "center"),
      ]),
      group({ key: "sent" }, [
        ...messages(scattered([-1.05, -1.1], 16, 1.6, 1.3)),
        ...on("name", ["messages"], [-1.05, -2.2], "center"),
      ]),
    ]),
    ...lit("third", comes(t, 2), [
      group({ key: "weaker" }, [
        arrow(
          "up",
          [
            [0.05, -0.75],
            [0.5, -0.12],
          ],
          HUE.message,
        ),
        ...on(
          "says",
          [
            "The wall's cells make",
            "less filaggrin, a protein",
            "the wall needs.",
          ],
          [0.7, -0.68],
        ),
        ...on(
          "seen",
          ["Seen in human skin", "kept alive in a lab."],
          [0.7, -1.95],
        ),
      ]),
      group({ key: "nerve" }, [
        nerveLine(),
        ...messages(
          [
            [3.08, 0.42],
            [3.86, 0.5],
            [4.55, 0.4],
            [5.42, 0.42],
            [3.62, -0.42],
            [5.25, -0.42],
          ],
          0.065,
        ),
        ...on("says", ["a nerve that feels itch"], [4.75, -1.2]),
        ...on(
          "seen",
          ["Seen in nerve cells", "of mice and people."],
          [4.75, -1.95],
        ),
      ]),
    ]),
    ...titled(t, MESSAGES_SAID, "Eczema: what the immune system does"),
  ];
}

// ----- The itch and the scratching -------------------------------------------------------------------------------

const ROUND = { w: 6.55, h: 2.72, x: [-7.4, 0.85], y: [0.2, -3.2] } as const;
const roundBox = (i: number): Box => {
  const x = ROUND.x[i === 1 || i === 2 ? 1 : 0];
  const y = ROUND.y[i < 2 ? 0 : 1];
  return [x, y, x + ROUND.w, y + ROUND.h];
};
const miniWall = ([x0, y0]: Box, gaps: readonly Gap[], living = 1): Element =>
  wall(
    "wall",
    {
      x0: x0 + 0.2,
      x1: x0 + 2.9,
      top: y0 + 1.7,
      rows: 4,
      pitch: 0.2,
      long: 0.84,
      gaps,
    },
    living,
    y0 + 0.2,
  );
/** A fingertip, its nail on the skin at `at`, from the upper right. */
const finger = (key: string, [x, y]: Vec, k = 1): Element => {
  const p = (l: readonly Vec[]): Vec[] =>
    l.map(([a, b]): Vec => [x + a * k, y + b * k]);
  return group({ key }, [
    soft(
      [
        p([
          [0.06, 0.12],
          [0.0, 0.34],
          [0.16, 0.62],
          [0.55, 0.94],
          [1.0, 1.2],
          [1.32, 1.02],
          [1.34, 0.72],
          [0.9, 0.36],
          [0.48, 0.1],
          [0.22, 0.03],
        ]),
      ],
      HUE.body,
      { key: "tip" },
    ),
    soft(
      [
        p([
          [-0.06, 0.0],
          [-0.08, 0.2],
          [0.02, 0.45],
          [0.2, 0.56],
          [0.2, 0.36],
          [0.08, 0.14],
        ]),
      ],
      HUE.nail,
      { key: "nail" },
    ),
  ]);
};
const ITCH_SAID = [
  "The itch can come before the rash. Messages from immune cells act on nerves in the skin.",
  "The itch leads to scratching, even in sleep.",
  "Scratching breaks the wall, so it leaks more.",
  "In mice, scratching also stirs up immune cells, and so it goes on.",
] as const;
function itch({ step: t }: EczemaBuild): Element[] {
  const card = (
    key: string,
    i: number,
    name: string,
    how: readonly string[],
    seen: readonly string[],
    picture: (b: Box) => readonly Element[],
  ): Element => {
    const b = roundBox(i);
    const [x, y] = [b[0] + 3.12, b[3]];
    return group({ key }, [
      ...paper(b),
      ...picture(b),
      ...on("name", [name], [x, y - 0.5], "left", 0.32),
      ...on("how", how, [x, y - 0.95]),
      ...on("seen", seen, [x, y - 0.95 - how.length * 0.355 - 0.12]),
    ]);
  };
  const small4: readonly Vec[] = [
    [0.55, 0.62],
    [1.05, 0.42],
    [1.9, 0.5],
    [2.45, 0.68],
  ];
  const [across, back] = [1.56, -1.84];
  return [
    card(
      "onNerves",
      0,
      "It itches",
      ["Messages act on", "nerves that feel itch."],
      ["Seen in mice, and in", "nerve cells from people."],
      (b) => [
        miniWall(b, []),
        strokes(
          [
            through([
              [b[0] + 1.5, b[1] + 0.22],
              [b[0] + 1.42, b[1] + 0.5],
              [b[0] + 1.55, b[1] + 0.86],
            ]),
            through([
              [b[0] + 1.42, b[1] + 0.5],
              [b[0] + 1.1, b[1] + 0.68],
              [b[0] + 1.08, b[1] + 0.88],
            ]),
            through([
              [b[0] + 1.45, b[1] + 0.56],
              [b[0] + 1.85, b[1] + 0.7],
              [b[0] + 1.95, b[1] + 0.88],
            ]),
          ],
          HUE.nerve,
          0.055,
          { key: "nerve" },
        ),
        ...messages(
          small4.map(([x, y]): Vec => [b[0] + x, b[1] + y]),
          0.06,
        ),
      ],
    ),
    ...lit("second", comes(t, 1), [
      arrow(
        "to2",
        [
          [-0.7, across],
          [0.7, across],
        ],
        HUE.said,
        0.09,
      ),
      card(
        "aScratch",
        1,
        "Scratching",
        [
          "Seen in people: 10 adults",
          "with eczema scratched",
          "about 46 times a night.",
        ],
        [],
        (b) => [
          miniWall(b, []),
          finger("finger", [b[0] + 1.3, b[1] + 1.68], 0.74),
          lines(
            [0, 1, 2].map((i): Vec[] => [
              [b[0] + 0.45, b[1] + 1.82 + i * 0.14],
              [b[0] + 1.0 - i * 0.06, b[1] + 1.82 + i * 0.14],
            ]),
            0.035,
            { key: "strokes", stroke: HUE.body },
          ),
        ],
      ),
    ]),
    ...lit("third", comes(t, 2), [
      arrow(
        "to3",
        [
          [4.12, 0.1],
          [4.12, -0.38],
        ],
        HUE.said,
        0.09,
      ),
      card(
        "aBreak",
        2,
        "The wall breaks",
        [
          "Seen in people: when 40",
          "healthy people's forearms",
          "were scraped 80 times,",
          "they lost more water.",
        ],
        [],
        (b) => {
          const g: Gap = {
            x: b[0] + 1.5,
            lean: 0.02,
            half: 0.12,
            torn: 3,
            tornHalf: 0.62,
          };
          return [
            miniWall(b, [g]),
            arrow(
              "out",
              [
                [b[0] + 1.5, b[1] + 0.8],
                [b[0] + 1.5, b[1] + 2.25],
              ],
              HUE.water,
              0.055,
            ),
            ...drops(
              [
                [b[0] + 0.7, b[1] + 0.32],
                [b[0] + 2.35, b[1] + 0.32],
              ],
              0.08,
            ),
          ];
        },
      ),
    ]),
    ...lit("fourth", comes(t, 3), [
      arrow(
        "to4",
        [
          [0.7, back],
          [-0.7, back],
        ],
        HUE.said,
        0.09,
      ),
      arrow(
        "round",
        [
          [-4.12, -0.38],
          [-4.12, 0.1],
        ],
        HUE.said,
        0.09,
      ),
      card(
        "moreMessages",
        3,
        "More messages",
        [
          "Seen in mice: scratching",
          "set off pain nerves, which",
          "stirred up immune cells",
          "called mast cells.",
        ],
        [],
        (b) => [
          miniWall(b, [
            {
              x: b[0] + 1.5,
              lean: 0.02,
              half: 0.12,
              torn: 3,
              tornHalf: 0.62,
            },
          ]),
          dots(
            [
              [b[0] + 0.6, b[1] + 0.45, 0.16],
              [b[0] + 1.5, b[1] + 0.4, 0.16],
              [b[0] + 2.45, b[1] + 0.47, 0.16],
            ],
            HUE.roused,
            { key: "cells", ...BEHIND },
          ),
          strokes(
            [
              through([
                [b[0] + 2.05, b[1] + 0.22],
                [b[0] + 1.98, b[1] + 0.5],
                [b[0] + 1.62, b[1] + 0.72],
                [b[0] + 1.55, b[1] + 0.92],
              ]),
            ],
            HUE.nerve,
            0.055,
            { key: "nerve" },
          ),
          ...messages(
            (
              [
                [0.9, 0.7],
                [1.05, 0.38],
                [1.25, 0.62],
                [2.2, 0.7],
                [2.75, 0.62],
                [2.5, 0.72],
              ] satisfies Vec[]
            ).map(([x, y]): Vec => [b[0] + x, b[1] + y]),
            0.06,
          ),
        ],
      ),
    ]),
    ...titled(t, ITCH_SAID, "Eczema: the itch that feeds itself"),
  ];
}

// ----- Where it shows -------------------------------------------------------------------------------------------------

/** One side of a line of circles, with round ends: a limb. */
function limb(line: readonly Vec[], girth: readonly number[]): Vec[] {
  const pts = through(line, 5);
  const at = (i: number): number => {
    const f = (i / (pts.length - 1)) * (girth.length - 1);
    const j = Math.min(girth.length - 2, Math.floor(f));
    return girth[j]! + (girth[j + 1]! - girth[j]!) * (f - j);
  };
  const turn = (i: number): number => {
    const [a, b] = [
      pts[Math.max(0, i - 1)]!,
      pts[Math.min(pts.length - 1, i + 1)]!,
    ];
    return libm.atan2(b[1] - a[1], b[0] - a[0]);
  };
  const put = ([x, y]: Vec, a: number, r: number): Vec => [
    x + r * libm.cos(a),
    y + r * libm.sin(a),
  ];
  const n = pts.length - 1;
  const right = pts.map((p, i) => put(p, turn(i) - TAU / 4, at(i)));
  const left = pts.map((p, i) => put(p, turn(i) + TAU / 4, at(i))).toReversed();
  const cap = (i: number, a: number): Vec[] =>
    [1, 2, 3, 4, 5].map((k) => put(pts[i]!, a + (k / 6) * (TAU / 2), at(i)));
  return [
    ...right,
    ...cap(n, turn(n) - TAU / 4),
    ...left,
    ...cap(0, turn(0) + TAU / 4),
  ];
}
interface Figure {
  /** The head's middle, and how wide and tall it is. */
  readonly head: readonly [y: number, r: number, squash: number];
  readonly neck: number;
  readonly arm: readonly Vec[];
  readonly armGirth: readonly number[];
  readonly leg: readonly Vec[];
  readonly legGirth: readonly number[];
  /** Half the trunk, from the neck down. */
  readonly trunk: readonly Vec[];
}
export const BABY: Figure = {
  head: [1.42, 0.74, 1.08],
  neck: 0.3,
  arm: [
    [0.5, 0.36],
    [0.86, 0.02],
    [1.06, -0.42],
    [1.24, -0.72],
  ],
  armGirth: [0.2, 0.22, 0.165, 0.19],
  leg: [
    [0.36, -1.08],
    [0.62, -1.45],
    [0.54, -1.95],
    [0.68, -2.22],
  ],
  legGirth: [0.3, 0.3, 0.2, 0.21],
  trunk: [
    [0.26, 0.74],
    [0.52, 0.56],
    [0.62, 0.2],
    [0.68, -0.4],
    [0.66, -0.95],
    [0.4, -1.32],
  ],
};
export const CHILD: Figure = {
  head: [1.95, 0.43, 1.16],
  neck: 0.16,
  arm: [
    [0.4, 1.08],
    [0.6, 0.45],
    [0.76, -0.16],
    [0.84, -0.46],
  ],
  armGirth: [0.13, 0.12, 0.082, 0.105],
  leg: [
    [0.21, -0.42],
    [0.27, -1.12],
    [0.25, -1.92],
    [0.33, -2.16],
  ],
  legGirth: [0.21, 0.155, 0.095, 0.11],
  trunk: [
    [0.14, 1.34],
    [0.36, 1.22],
    [0.44, 1.0],
    [0.38, 0.35],
    [0.43, -0.42],
    [0.26, -0.66],
  ],
};
export const ADULT: Figure = {
  head: [2.3, 0.32, 1.26],
  neck: 0.14,
  arm: [
    [0.48, 1.5],
    [0.68, 0.72],
    [0.84, -0.04],
    [0.92, -0.38],
  ],
  armGirth: [0.14, 0.12, 0.08, 0.11],
  leg: [
    [0.23, -0.4],
    [0.29, -1.2],
    [0.26, -2.1],
    [0.34, -2.36],
  ],
  legGirth: [0.23, 0.165, 0.09, 0.11],
  trunk: [
    [0.13, 1.78],
    [0.42, 1.65],
    [0.52, 1.4],
    [0.4, 0.55],
    [0.47, -0.36],
    [0.28, -0.66],
  ],
};
const mirrored = (l: readonly Vec[]): Vec[] =>
  l.map(([x, y]): Vec => [-x, y]).toReversed();
const turned = (l: readonly Vec[]): Vec[] => {
  const area = l.reduce((s, [x, y], i) => {
    const [u, v] = l[(i + 1) % l.length]!;
    return s + x * v - u * y;
  }, 0);
  return area < 0 ? l.toReversed() : [...l];
};
const figure = (f: Figure, [x, y]: Vec): Element => {
  const [hy, hr, squash] = f.head;
  const arm = limb(f.arm, f.armGirth);
  const leg = limb(f.leg, f.legGirth);
  const top = f.trunk[0]![1];
  const parts: Vec[][] = [
    round([0, hy], hr, squash, 34),
    box(-f.neck, top - 0.1, f.neck, hy - hr * squash * 0.6),
    through([...f.trunk, ...mirrored(f.trunk)], 5, true),
    arm,
    mirrored(arm),
    leg,
    mirrored(leg),
  ];
  return facets(
    parts.map((l) => turned(l).map(([a, b]): Vec => [a + x, b + y])),
    HUE.body,
    { key: "body" },
  );
};
interface Spot {
  readonly at: Vec;
  readonly r: number;
  readonly squash?: number;
}
const both = (s: Spot): Spot[] => [s, { ...s, at: [-s.at[0], s.at[1]] }];
const spots = (all: readonly Spot[], [x, y]: Vec): Element =>
  soft(
    all.map((s) => blob([s.at[0] + x, s.at[1] + y], s.r, s.squash ?? 1)),
    HUE.eczema,
    { key: "patches" },
  );
/** Where it often shows, on each figure, from the front and from behind. */
export const PLACES = {
  baby: [
    ...both({ at: [0.4, 1.2], r: 0.18 }),
    { at: [0, 2.0], r: 0.28, squash: 0.45 },
    ...both({ at: [1.22, -0.69], r: 0.125 }),
    ...both({ at: [0.67, -2.2], r: 0.135 }),
  ],
  childFront: [
    { at: [0, 1.38], r: 0.13, squash: 0.7 },
    ...both({ at: [0.6, 0.45], r: 0.1 }),
  ],
  childBack: [...both({ at: [0.27, -1.12], r: 0.125 })],
  adultFront: [
    ...both({ at: [0.68, 0.72], r: 0.1 }),
    ...both({ at: [0.84, -0.05], r: 0.062 }),
    ...both({ at: [0.26, -2.08], r: 0.08 }),
    ...both({ at: [0.125, 2.38], r: 0.08, squash: 0.55 }),
  ],
  adultBack: [...both({ at: [0.29, -1.2], r: 0.13 })],
} satisfies Record<string, readonly Spot[]>;
const STAND = {
  baby: [-5.95, -0.3],
  childFront: [-1.95, -0.36],
  childBack: [0.35, -0.36],
  adultFront: [4.15, -0.14],
  adultBack: [6.45, -0.14],
} as const satisfies Record<string, Vec>;
const eyes = (f: Figure, [x, y]: Vec): Element => {
  const [hy, hr] = f.head;
  return dots(
    [-1, 1].map(
      (s) => [x + s * hr * 0.38, y + hy + hr * 0.06, hr * 0.085] as const,
    ),
    INK,
    { key: "eyes", ...BEHIND },
  );
};
const WHERE_SAID = [
  "In babies: often the face, scalp, hands and feet. It isn't caught from anyone.",
  "In children: often the bends of the elbows and knees, and the front of the neck.",
  "In teenagers and adults: also the wrists, ankles and eyelids. It can show anywhere on the body.",
] as const;
function where({ step: t }: EczemaBuild): Element[] {
  const under = (key: string, says: string, x: number): Element[] =>
    small(key, [says], [x, -3.12], "center");
  return [
    group({ key: "baby" }, [
      figure(BABY, STAND.baby),
      eyes(BABY, STAND.baby),
      spots(PLACES.baby, STAND.baby),
      ...under("name", "babies", STAND.baby[0]),
    ]),
    ...lit("second", comes(t, 1), [
      group({ key: "child" }, [
        figure(CHILD, STAND.childFront),
        eyes(CHILD, STAND.childFront),
        spots(PLACES.childFront, STAND.childFront),
        ...under("front", "children, front", STAND.childFront[0]),
        group({ key: "behind" }, [
          figure(CHILD, STAND.childBack),
          spots(PLACES.childBack, STAND.childBack),
        ]),
        ...under("back", "behind", STAND.childBack[0]),
      ]),
    ]),
    ...lit("third", comes(t, 2), [
      group({ key: "adult" }, [
        figure(ADULT, STAND.adultFront),
        spots(PLACES.adultFront, STAND.adultFront),
        eyes(ADULT, STAND.adultFront),
        ...under("front", "teenagers, adults", STAND.adultFront[0]),
        group({ key: "behind" }, [
          figure(ADULT, STAND.adultBack),
          spots(PLACES.adultBack, STAND.adultBack),
        ]),
        ...under("back", "behind", STAND.adultBack[0]),
      ]),
    ]),
    ...titled(t, WHERE_SAID, "Eczema: where it often shows, by age"),
  ];
}

// ----- How it looks -----------------------------------------------------------------------------------------------------

/** The inside of an elbow, as if in a photograph. The two are alike in all but color. */
const PHOTO = { w: 7.1, y0: -0.72, y1: 2.45 } as const;
interface Skin {
  readonly skin: string;
  readonly shade: string;
  readonly flare: string;
  readonly core: string;
  readonly flake: string;
  readonly thick: string;
  readonly thickToo: string;
  readonly crack: string;
}
const DARK: Skin = {
  skin: "#77492f",
  shade: "#5f3823",
  flare: "#563039",
  core: "#46252f",
  flake: "#b3a096",
  thick: "#472a1e",
  thickToo: "#a3795f",
  crack: "#2b1811",
};
const WHITE: Skin = {
  skin: "#f1cdb7",
  shade: "#d9a78e",
  flare: "#e2868a",
  core: "#cf5a62",
  flake: "#fbf1ea",
  thick: "#c86b66",
  thickToo: "#dd9a8c",
  crack: "#8d3b3b",
};
const ARM: readonly Vec[] = [
  ...through([
    [-3.7, 1.42],
    [-2.0, 1.3],
    [-0.4, 1.02],
    [0.7, 1.12],
    [2.0, 1.38],
    [3.7, 1.32],
  ]),
  ...through([
    [3.7, -0.62],
    [2.0, -0.86],
    [0.6, -1.08],
    [-0.5, -1.1],
    [-2.0, -1.2],
    [-3.7, -1.1],
  ]),
];
const FLARE: readonly Vec[] = [
  [-1.5, 0.1],
  [-1.2, 0.5],
  [-0.6, 0.58],
  [-0.1, 0.78],
  [0.5, 0.6],
  [1.1, 0.66],
  [1.42, 0.2],
  [1.2, -0.25],
  [0.7, -0.42],
  [0.2, -0.75],
  [-0.4, -0.58],
  [-0.9, -0.62],
  [-1.35, -0.3],
];
const SPECKS: readonly Vec[] = [
  [-1.9, 0.62],
  [-2.05, -0.2],
  [1.85, 0.55],
  [1.75, -0.35],
  [-1.6, -0.75],
];
const FOLDS: readonly (readonly Vec[])[] = [
  [
    [-0.12, 0.98],
    [0.08, 0.4],
    [0.0, -0.2],
    [0.14, -0.96],
  ],
  [
    [0.3, 0.9],
    [0.36, 0.4],
    [0.32, 0.0],
  ],
];
/** Whether a place is on the patch, a little in from its edge. */
const onPatch = ([x, y]: Vec): boolean => {
  const edge = FLARE.map(([a, b]): Vec => [a * 0.94, b * 0.92]);
  let inside = false;
  edge.forEach(([x0, y0], i) => {
    const [x1, y1] = edge[(i + 1) % edge.length]!;
    if (y0 > y !== y1 > y && x < x0 + ((y - y0) * (x1 - x0)) / (y1 - y0)) {
      inside = !inside;
    }
  });
  return inside;
};
/** The lines of thickened skin: a broken net, drawn from its knots. */
const NET: readonly (readonly Vec[])[] = (() => {
  const knot = (i: number, j: number): Vec => [
    i * 0.23 + j * 0.09 + 0.035 * libm.sin(i * 2.3 + j * 1.7),
    j * 0.17 - i * 0.03 + 0.03 * libm.sin(i * 1.9 - j * 2.1),
  ];
  const out: Vec[][] = [];
  for (let i = -8; i <= 8; i++) {
    for (let j = -6; j <= 6; j++) {
      const a = knot(i, j);
      for (const b of [knot(i + 1, j), knot(i, j + 1)]) {
        if (onPatch(a) && onPatch(b)) {
          const at = (k: number): Vec => [
            a[0] + (b[0] - a[0]) * k,
            a[1] + (b[1] - a[1]) * k,
          ];
          out.push([at(0.1), at(0.9)]);
        }
      }
    }
  }
  return out;
})();
function photo(key: string, x0: number, c: Skin, t: number): Element {
  const [cx, cy] = [x0 + PHOTO.w / 2, 0.85];
  const put = (l: readonly Vec[]): Vec[] =>
    l.map(([x, y]): Vec => [x + cx, y + cy]);
  const flared = comes(t, 1);
  const thick = comes(t, 2);
  return group({ key }, [
    block("paper", [x0, PHOTO.y0, x0 + PHOTO.w, PHOTO.y1], HUE.card, BEHIND),
    group(
      {
        key: "photo",
        clip: shut(box(x0, PHOTO.y0, x0 + PHOTO.w, PHOTO.y1)),
      },
      [
        facets([put(ARM)], c.skin, { key: "arm" }),
        strokes(FOLDS.map(put), c.shade, 0.05, { key: "folds" }),
        ...lit("flare", flared * (1 - thick), [
          soft([put(FLARE)], c.flare, { key: "patch" }),
          soft(
            SPECKS.map((p) => put(blob(p, 0.13))),
            c.flare,
            { key: "specks" },
          ),
          soft(
            (
              [
                [-0.65, 0.08],
                [0.25, 0.22],
                [0.75, 0.05],
                [0.0, -0.32],
              ] satisfies Vec[]
            ).map((p, i) => put(blob(p, 0.3 - i * 0.03, 0.7))),
            c.core,
            { key: "core" },
          ),
          soft(
            scattered([0, 0.04], 15, 2.1, 0.9).map((p) =>
              put(blob(p, 0.07, 0.6)),
            ),
            c.flake,
            { key: "flakes" },
          ),
        ]),
        ...lit("long", thick, [
          soft([put(FLARE)], c.thick, { key: "patch" }),
          soft(
            (
              [
                [-0.85, 0.18],
                [0.62, 0.32],
                [0.3, -0.38],
                [-1.75, 0.35],
              ] satisfies Vec[]
            ).map((p, i) => put(blob(p, 0.27 - i * 0.02, 0.75))),
            c.thickToo,
            { key: "lighter" },
          ),
          lines(NET.map(put), 0.028, { key: "lines", stroke: c.crack }),
        ]),
      ],
    ),
    path(shut(box(x0, PHOTO.y0, x0 + PHOTO.w, PHOTO.y1)), {
      key: "photoRim",
      fill: null,
      stroke: HUE.cardRim,
      width: 0.03,
    }),
  ]);
}
const LOOKS_SAID = [
  "The inside of an elbow, drawn on two skins, with no eczema.",
  "A flare looks different on each. Redness is easy to miss on darker skin.",
  "Skin that is scratched for a long time gets thicker, and its color can change.",
  "In a UK study of 137 children, going by redness could hide severe eczema in Black children.",
] as const;
const ODDS_ROW = { x: -2.35, per: 0.78 } as const;
function looks({ step: t }: EczemaBuild): Element[] {
  const labels = (
    key: string,
    x: number,
    name: string,
    flare: string,
    long: string,
  ): Element[] => [
    ...small(`${key}Name`, [name], [x, 2.62], "left", 0.28),
    ...lit(`${key}Flare`, comes(t, 1) * leaves(t, 2), [
      ...small("says", [flare], [x, -1.1]),
    ]),
    ...lit(`${key}Long`, comes(t, 2), [...small("says", [long], [x, -1.1])]),
  ];
  const odds = (
    key: string,
    y: number,
    says: string,
    n: number,
    says2: string,
    fill: string,
  ): Element =>
    group({ key }, [
      ...small("says", [says], [ODDS_ROW.x - 0.2, y - 0.09], "right"),
      block(
        "bar",
        [ODDS_ROW.x, y - 0.15, ODDS_ROW.x + n * ODDS_ROW.per, y + 0.15],
        fill,
      ),
      ...small(
        "number",
        [says2],
        [ODDS_ROW.x + n * ODDS_ROW.per + 0.15, y - 0.09],
      ),
    ]);
  return [
    photo("brownArm", -7.4, DARK, t),
    photo("whiteArm", 0.3, WHITE, t),
    ...labels(
      "dark",
      -7.4,
      "dark brown skin",
      "darker, purple or gray, with dry flakes",
      "thicker and cracked, darker in places and lighter in others",
    ),
    ...labels(
      "white",
      0.3,
      "white skin",
      "pink or red, with dry flakes",
      "thicker and cracked, pink, red or darker",
    ),
    ...lit("misled", comes(t, 3), [
      ...small(
        "what",
        [
          "Black children's odds of severe eczema, compared with white children's:",
        ],
        [-7.4, -1.72],
      ),
      odds(
        "asScored",
        -2.15,
        "scored with redness",
        ODDS.withRedness,
        "0.8 times, no clear difference",
        HUE.pale,
      ),
      odds(
        "allowing",
        -2.62,
        "after allowing for redness",
        ODDS.allowing,
        "5.9 times, and likely between 2 and 18",
        HUE.eczema,
      ),
    ]),
    ...titled(t, LOOKS_SAID, "Eczema on dark brown and on white skin"),
  ];
}

// ----- Who has it, and how often it eases ----------------------------------------------------------------------------------

const RANGE = { x: -7.2, per: 0.21 } as const;
const rangeAt = (of100: number): number => RANGE.x + of100 * RANGE.per;
const WHO_SAID = [
  "In a survey of children around the world, it was rare in some countries and common in others.",
  "When 45 studies followed children with eczema, most didn't have it 8 years later.",
  "But it can come back, or start later: counted by age, about as many young adults have it as children.",
] as const;
const CROWD = { x: 2.98, apart: 0.36, wide: 10 } as const;
function who({ step: t }: EczemaBuild): Element[] {
  const kept = (
    key: string,
    y: number,
    says: readonly string[],
    n: number,
    ringed = false,
  ): Element => {
    const all = rows(STILL.found, CROWD.wide, [CROWD.x, y], 0.34);
    return group({ key }, [
      ...small("says", says, [0.3, y - 0.06]),
      ...beads("eased", all.slice(n), 0.13, HUE.pale),
      ...(ringed
        ? hollow("fewer", all.slice(0, n), 0.13, HUE.eczema)
        : beads("still", all.slice(0, n), 0.13, HUE.eczema)),
    ]);
  };
  return [
    group({ key: "survey" }, [
      ...small(
        "what",
        ["Of every 100 children, how many had signs"],
        [-7.4, 2.55],
      ),
      ...small(
        "what2",
        ["of it in the past year: fewest and most"],
        [-7.4, 2.2],
      ),
      ...BY_COUNTRY.flatMap((c, i): Element[] => {
        const y = 0.95 - i * 1.95;
        const [a, b] = [rangeAt(c.least.of100), rangeAt(c.most.of100)];
        return [
          group({ key: c.key }, [
            ...small("ages", [c.ages], [-7.4, y + 0.42]),
            block("bar", [a, y - 0.12, b, y + 0.12], HUE.pale),
            dots(
              [
                [a, y, 0.17],
                [b, y, 0.17],
              ],
              HUE.eczema,
              { key: "ends", ...BEHIND },
            ),
            ...small(
              "least",
              [c.least.place, `${c.least.of100}`],
              [a - 0.17, y - 0.5],
            ),
            ...small(
              "most",
              [c.most.place, `${c.most.of100}`],
              [b + 0.17, y - 0.5],
              "right",
            ),
          ]),
        ];
      }),
      ...small("from", ["A survey of over a million children"], [-7.4, -2.75]),
    ]),
    ...lit("second", comes(t, 1), [
      group({ key: "eases" }, [
        ...small("what", ["Of 20 children with eczema"], [0.3, 2.55]),
        kept("atFirst", 2.02, ["when it was found"], STILL.found),
        kept(
          "afterEight",
          1.02,
          ["8 years later: 4", "still had it"],
          STILL.eight,
        ),
        kept(
          "afterTwenty",
          0.02,
          ["20 years later:", "fewer than 1"],
          STILL.twenty,
          true,
        ),
      ]),
    ]),
    ...lit("third", comes(t, 2), [
      group({ key: "byAge" }, [
        ...small(
          "what",
          ["Share of everyone who has it, in 7 other studies"],
          [0.3, -1.12],
        ),
        lines(
          [
            [
              [0.75, -1.75],
              [6.35, -1.81],
            ],
          ],
          0.09,
          { key: "line", stroke: HUE.eczema },
        ),
        dots(
          [
            [0.75, -1.75, 0.15],
            [6.35, -1.81, 0.15],
          ],
          HUE.eczema,
          { key: "bar", ...BEHIND },
        ),
        ...small("young", ["at age 12"], [0.45, -2.3]),
        ...small("grown", ["up to age 26"], [6.95, -2.3], "right"),
        ...small("same", ["about the same"], [3.55, -2.3], "center"),
      ]),
    ]),
    ...titled(t, WHO_SAID, "Eczema: who has it, and how often it eases"),
  ];
}

// ----- Cards of beads --------------------------------------------------------------------------------------------------------

const CARDS = { x: -7.4, w: 4.75, apart: 5.02, y0: -3.2, y1: 2.85 } as const;
const cardBox = (i: number): Box => [
  CARDS.x + i * CARDS.apart,
  CARDS.y0,
  CARDS.x + i * CARDS.apart + CARDS.w,
  CARDS.y1,
];
const inCard = (i: number): number => CARDS.x + i * CARDS.apart + 0.25;
const GENE_SAID = [
  "One gene makes filaggrin, a protein the wall needs. A change in it is more common in people with eczema.",
  "Most people with eczema don't have the change, and most babies with it had no eczema by 1 year old.",
  "So the change explains only a part. Other genes and our surroundings matter too.",
] as const;
function gene({ step: t }: EczemaBuild): Element[] {
  const [a, b, c] = [inCard(0), inCard(1), inCard(2)];
  const { eczema, without } = CHANGED;
  return [
    group({ key: "carry" }, [
      ...paper(cardBox(0)),
      ...on("name", ["Who has the change"], [a, 2.4], "left", 0.3),
      hundred(
        "withEczema",
        [a + 0.08, 1.45],
        0.195,
        eczema.from,
        eczema.to - eczema.from,
        HUE.gene,
      ),
      hundred(
        "withoutEczema",
        [a + 2.36, 1.45],
        0.195,
        without.from,
        without.to - without.from,
        HUE.gene,
      ),
      ...on("one", ["with eczema"], [a, 1.8]),
      ...on("two", ["without it"], [a + 2.28, 1.8]),
      ...on("n", ["20 to 30", "in every 100"], [a, -1.0]),
      ...on("m", ["8 to 10", "in every 100"], [a + 2.28, -1.0]),
      ...on("ring", ["The rings show the range."], [a, -2.1]),
    ]),
    ...lit("second", comes(t, 1), [
      group({ key: "carriers" }, [
        ...paper(cardBox(1)),
        ...on("name", ["Babies with the change"], [b, 2.4], "left", 0.3),
        hundred("babies", [b + 0.12, 1.6], 0.25, CARRIERS),
        ...on(
          "n",
          [
            "In a study in Ireland, 30 in",
            "every 100 babies with it had",
            "eczema by 1 year old.",
            "The other 70 didn't.",
          ],
          [b, -1.35],
        ),
      ]),
    ]),
    ...lit("third", comes(t, 2), [
      group({ key: "share" }, [
        ...paper(cardBox(2)),
        ...on("name", ["The share it explains"], [c, 2.4], "left", 0.3),
        hundred("cases", [c + 0.12, 1.6], 0.25, Math.round(SHARE), 0, HUE.gene),
        ...on(
          "n",
          [
            "About 14 of every 100 cases,",
            "among 3,099 children in Germany.",
            "In 262 Black children in the US",
            "with eczema, 9 different changes",
            "were found, each of them rare.",
          ],
          [c, -1.35],
        ),
      ]),
    ]),
    ...titled(t, GENE_SAID, "Eczema and the filaggrin gene"),
  ];
}

const TREATED_SAID = [
  "There is no cure, but it can be eased. One aim is to help the wall hold water in.",
  "Another aim is to calm the immune system's messages.",
  "A third is to break the cycle of itch and scratching.",
] as const;
function treatment({ step: t }: EczemaBuild): Element[] {
  const [a, b, c] = [inCard(0), inCard(1), inCard(2)];
  const at = (i: number): Box => [cardBox(i)[0] + 0.05, 0.02, 0, 0];
  const mini = (i: number, gaps: readonly Gap[]): Element => {
    const [x0, y0] = at(i);
    return wall(
      "wall",
      {
        x0: x0 + 0.2,
        x1: x0 + 4.45,
        top: y0 + 1.5,
        rows: 4,
        pitch: 0.2,
        long: 0.84,
        gaps,
      },
      0,
      y0 + 0.1,
    );
  };
  const scale = 0.105;
  return [
    group({ key: "mend" }, [
      ...paper(cardBox(0)),
      ...on("name", ["Help the wall"], [a, 2.4], "left", 0.3),
      mini(0, [
        { x: a + 1.1, lean: 0.06, half: 0.11 },
        { x: a + 3.0, lean: -0.05, half: 0.11 },
      ]),
      block("film", [a, 1.52, a + 4.25, 1.68], HUE.cream),
      ...on("film", ["a moisturizer"], [a, 1.86]),
      ...drops(
        [0.5, 1.5, 2.5, 3.6].map((d): Vec => [a + d, 0.3]),
        0.09,
      ),
      ...on("lead", ["People who had a flare:"], [a, -0.45]),
      ...beads(
        "flaredWithout",
        rows(3, 3, [a + 0.15, -0.95], 0.42),
        0.15,
        HUE.eczema,
      ),
      ...on("w", ["for every 3 without one,"], [a + 1.4, -1.04]),
      ...beads(
        "flaredWith",
        rows(1, 3, [a + 0.15, -1.45], 0.42),
        0.15,
        HUE.eczema,
      ),
      ...on("m", ["about 1 with one"], [a + 1.4, -1.54]),
      ...on(
        "from",
        [
          "From 6 studies of 607 people.",
          "No moisturizer was found to",
          "be better than another.",
        ],
        [a, -2.15],
      ),
    ]),
    ...lit("second", comes(t, 1), [
      group({ key: "calm" }, [
        ...paper(cardBox(1)),
        ...on("name", ["Calm the messages"], [b, 2.4], "left", 0.3),
        dots([[b + 0.5, 0.95, 0.38]], HUE.helper, { key: "cell" }),
        ...messages([
          [b + 1.15, 1.2],
          [b + 1.25, 0.85],
          [b + 1.5, 1.05],
          [b + 1.6, 0.7],
          [b + 1.75, 1.25],
        ]),
        lines(
          [
            [
              [b + 2.2, 1.5],
              [b + 2.2, 0.4],
            ],
          ],
          0.11,
          { key: "blocked", stroke: INK },
        ),
        strokes(
          [
            through([
              [b + 4.1, 0.3],
              [b + 3.7, 0.65],
              [b + 3.2, 0.8],
              [b + 2.75, 1.15],
            ]),
            through([
              [b + 3.2, 0.8],
              [b + 2.95, 0.65],
              [b + 2.65, 0.6],
            ]),
          ],
          HUE.nerve,
          0.06,
          { key: "nerve" },
        ),
        ...on("two", ["a medicine blocks two of them"], [b, 1.86]),
        ...on("lead", ["Clear skin, or almost, at 16 weeks:"], [b, -0.05]),
        hundred(
          "blockedGroup",
          [b + 0.07, -0.4],
          0.15,
          CLEARED.blocked,
          0,
          HUE.better,
        ),
        hundred(
          "dummyGroup",
          [b + 2.27, -0.4],
          0.15,
          CLEARED.dummy,
          0,
          HUE.better,
        ),
        ...on("n", [`${CLEARED.blocked} of 100 with it`], [b, -2.13]),
        ...on("m", [`${CLEARED.dummy} with placebo`], [b + 2.2, -2.13]),
        ...on(
          "from",
          ["A trial of 671 adults, paid for", "by the makers of the medicine."],
          [b, -2.62],
        ),
      ]),
    ]),
    ...lit("third", comes(t, 2), [
      group({ key: "break" }, [
        ...paper(cardBox(2)),
        ...on("name", ["Break the habit"], [c, 2.4], "left", 0.3),
        mini(2, []),
        finger("finger", [c + 2.75, 1.53], 0.62),
        lines(
          [
            [
              [c + 2.6, 2.25],
              [c + 3.75, 1.62],
            ],
          ],
          0.09,
          { key: "not", stroke: INK },
        ),
        ...on("lead", ["How far a skin score fell:"], [c, -0.45]),
        block("bar", [c, -1.1, c + FELL.habit * scale, -0.8], HUE.better),
        ...on("w", ["32 points, learning a new habit"], [c, -1.4]),
        block("barToo", [c, -1.95, c + FELL.alone * scale, -1.65], HUE.pale),
        ...on("m", ["20 points without that"], [c, -2.25]),
        ...on(
          "from",
          ["39 children, in two groups.", "All used the same cream."],
          [c, -2.7],
        ),
      ]),
    ]),
    ...titled(t, TREATED_SAID, "Eczema: what treatment aims at"),
  ];
}

const PREVENTION_SAID = [
  "In a UK trial, a moisturizer put on babies every day in their first year didn't prevent it.",
] as const;
function prevention({ step: t }: EczemaBuild): Element[] {
  const one = (key: string, x: number, n: number, says: string): Element =>
    group({ key }, [
      ...small("says", [says], [x, 2.5], "left", 0.3),
      hundred("all", [x + 0.17, 1.95], 0.4, n),
      ...small("n", [`${n} in every 100 had eczema at 2 years old`], [x, -2.2]),
    ]);
  return [
    one("moisturized", -6.6, AT_TWO.moisturizer, "a moisturizer every day"),
    one("notMoisturized", 1.0, AT_TWO.without, "without it"),
    ...small(
      "from",
      [
        "1,394 babies, each with a parent, brother or sister who had eczema, asthma or hay fever.",
      ],
      [-7.4, -2.78],
    ),
    ...small(
      "from2",
      [
        "The difference could be chance. Skin infections were more common with the moisturizer.",
      ],
      [-7.4, -3.13],
    ),
    ...titled(t, PREVENTION_SAID, "Can eczema be prevented?"),
  ];
}

const HELP_SAID = [
  "This is what the NHS, the UK's health service, says.",
] as const;
function help({ step: t }: EczemaBuild): Element[] {
  const at = (i: number): Box => {
    const [x, y] = [-7.4 + (i % 2) * 7.7, 0.32 - Math.floor(i / 2) * 1.68];
    return [x, y - 0.75, x + 7.1, y + 0.75];
  };
  const patch = (x: number, y: number, r: number): Element =>
    soft([blob([x, y], r, 0.82)], HUE.eczema, { key: "patch" });
  const row = (
    key: string,
    i: number,
    says: readonly string[],
    mark: (x: number, y: number) => Element[],
  ): Element => {
    const b = at(i);
    const y = (b[1] + b[3]) / 2;
    return group({ key }, [
      ...paper(b),
      ...mark(b[0] + 0.9, y),
      ...on(
        "says",
        says,
        [b[0] + 1.95, y + (says.length - 1) * 0.19 - 0.09],
        "left",
        0.27,
      ),
    ]);
  };
  return [
    group({ key: "seeADoctor" }, [
      ...small(
        "lead",
        ["See a doctor about signs of eczema,"],
        [-7.4, 2.5],
        "left",
        0.3,
      ),
      ...small(
        "says",
        ["or about eczema that treatment isn't helping."],
        [-7.4, 2.08],
        "left",
        0.3,
      ),
    ]),
    ...small(
      "quickly",
      ["Ask for help quickly if there is eczema and any one of these"],
      [-7.4, 1.36],
      "left",
      0.3,
    ),
    row(
      "weeping",
      0,
      ["it's blistered, crusty or leaking,", "or has spots filled with pus"],
      (x, y) => [
        patch(x, y, 0.52),
        dots(
          [
            [x - 0.2, y + 0.12, 0.09],
            [x + 0.15, y + 0.2, 0.07],
            [x + 0.05, y - 0.15, 0.1],
            [x + 0.3, y - 0.05, 0.06],
          ],
          HUE.fats,
          { key: "pus", ...BEHIND },
        ),
      ],
    ),
    row("sore", 1, ["it's painful, swollen or warm"], (x, y) => [
      patch(x, y - 0.22, 0.42),
      strokes(
        [-0.32, 0, 0.32].map((d): Vec[] => [
          [x + d, y + 0.26],
          [x + d + 0.07, y + 0.36],
          [x + d - 0.05, y + 0.46],
          [x + d + 0.02, y + 0.56],
        ]),
        HUE.message,
        0.05,
        { key: "warmth" },
      ),
    ]),
    row("growing", 2, ["it suddenly gets worse or bigger"], (x, y) => [
      patch(x, y, 0.27),
      hoops([[x, y, 0.55]], HUE.eczema, 0.05, { key: "wider" }),
    ]),
    row(
      "feverish",
      3,
      ["there is a fever, or", "the person feels ill"],
      (x, y) => [
        facets(
          [
            limb(
              [
                [x, y - 0.4],
                [x, y],
                [x, y + 0.55],
              ],
              [0.13, 0.11, 0.11],
            ),
            round([x, y - 0.4], 0.21),
          ].map(turned),
          HUE.pale,
          { key: "glass" },
        ),
        facets(
          [
            limb(
              [
                [x, y - 0.4],
                [x, y],
                [x, y + 0.36],
              ],
              [0.06, 0.05, 0.05],
            ),
            round([x, y - 0.4], 0.14),
          ].map(turned),
          HUE.eczema,
          { key: "patch", ...BEHIND },
        ),
      ],
    ),
    ...small(
      "why",
      ["These can be signs that it is infected, or of something more serious."],
      [-7.4, -2.75],
    ),
    ...titled(t, HELP_SAID, "Eczema: when to get help"),
  ];
}

// ----- The component --------------------------------------------------------------------------------------------------------------

const VIEW: Readonly<
  Record<EczemaView, (b: EczemaBuild) => readonly Element[]>
> = {
  barrier,
  messages: immune,
  itch,
  where,
  looks,
  who,
  gene,
  treatment,
  prevention,
  help,
};
const SILHOUETTE: Readonly<Record<EczemaView, readonly string[]>> = {
  barrier: ["usual", "leaky"],
  messages: ["section"],
  itch: ["onNerves", "aScratch", "aBreak", "moreMessages"],
  where: ["baby", "child", "adult"],
  looks: ["brownArm", "whiteArm"],
  who: ["survey", "eases", "byAge"],
  gene: ["carry", "carriers", "share"],
  treatment: ["mend", "calm", "break"],
  prevention: ["moisturized", "notMoisturized"],
  help: ["weeping", "sore", "growing", "feverish"],
};
const INKED = ["flat", "patches", "patch", "arm", "bar", "paper", "counted"];
export const drawEczema = (b: EczemaBuild): Element[] => [
  group(
    { key: "whole", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SILHOUETTE[b.shows], INKED),
  ),
];
export const ECZEMA_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function eczemaAnchors(b: EczemaBuild): Record<string, Vec> {
  const { step: t } = b;
  const from = (n: number, all: Record<string, Vec>): Record<string, Vec> =>
    t > n - 0.7 ? all : {};
  const stood = (at: Vec, [x, y]: Vec): Vec => [at[0] + x, at[1] + y];
  const topOf = ([x0, , x1, y1]: Box): Vec => [(x0 + x1) / 2, y1];
  switch (b.shows) {
    case "barrier":
      return {
        usual: [USUAL.x0 + 3.55, 0.9],
        leaky: [LEAKY.x0 + 3.0, 0.9],
        ...from(1, { water: [LEAKY.x0 + 2.03, -1.6] as Vec }),
        ...(t > 1.3 && t < 2.2 ? { germs: [2.35, -0.92] as Vec } : {}),
        ...from(3, { babies: [LEAKY.x0 + 4.05, -2.4] as Vec }),
      };
    case "messages":
      return {
        lookout: LOOKOUT,
        ...from(1, {
          senders: HELPERS[1]!,
          sent: [-1.05, -1.1],
        }),
        ...from(2, { weaker: [0.5, -0.12], nerve: NERVE[0]!.at(-1)! }),
      };
    case "itch":
      return {
        onNerves: topOf(roundBox(0)),
        ...from(1, { aScratch: topOf(roundBox(1)) }),
        ...from(2, { aBreak: topOf(roundBox(2)) }),
        ...from(3, { moreMessages: topOf(roundBox(3)) }),
      };
    case "where":
      return {
        baby: stood(STAND.baby, PLACES.baby[0]!.at),
        ...from(1, {
          child: stood(STAND.childFront, PLACES.childFront[1]!.at),
        }),
        ...from(2, {
          adult: stood(STAND.adultFront, PLACES.adultFront[0]!.at),
        }),
      };
    case "looks":
      return {
        brownArm: [-3.85, 0.85],
        whiteArm: [3.85, 0.85],
        ...from(3, { misled: [ODDS_ROW.x, -2.62] }),
      };
    case "who":
      return {
        survey: [rangeAt(BY_COUNTRY[0].most.of100), 0.95],
        ...from(1, { eases: [CROWD.x, 1.02] }),
        ...from(2, { byAge: [6.35, -1.81] }),
      };
    case "gene":
      return {
        carry: topOf(cardBox(0)),
        ...from(1, { carriers: topOf(cardBox(1)) }),
        ...from(2, { share: topOf(cardBox(2)) }),
      };
    case "treatment":
      return {
        mend: topOf(cardBox(0)),
        ...from(1, { calm: topOf(cardBox(1)) }),
        ...from(2, { break: topOf(cardBox(2)) }),
      };
    case "prevention":
      return { moisturized: [-6.43, 1.95], notMoisturized: [1.17, 1.95] };
    default:
      return {
        weeping: [-6.5, 0.62],
        sore: [1.2, 0.4],
        growing: [-6.5, -1.0],
        feverish: [1.2, -1.0],
      };
  }
}

const WITH = (view: string): string => `is drawn with "shows": "${view}"`;
const DRAWN: Readonly<Record<string, string>> = {
  usual: `${WITH("barrier")}, the default`,
  leaky: `${WITH("barrier")}, the default`,
  water: `${WITH("barrier")} from step 1`,
  germs: `${WITH("barrier")} at step 2`,
  babies: `${WITH("barrier")} at step 3`,
  lookout: WITH("messages"),
  senders: `${WITH("messages")} from step 1`,
  sent: `${WITH("messages")} from step 1`,
  weaker: `${WITH("messages")} at step 2`,
  nerve: `${WITH("messages")} at step 2`,
  onNerves: WITH("itch"),
  aScratch: `${WITH("itch")} from step 1`,
  aBreak: `${WITH("itch")} from step 2`,
  moreMessages: `${WITH("itch")} at step 3`,
  baby: WITH("where"),
  child: `${WITH("where")} from step 1`,
  adult: `${WITH("where")} at step 2`,
  brownArm: WITH("looks"),
  whiteArm: WITH("looks"),
  misled: `${WITH("looks")} at step 3`,
  survey: WITH("who"),
  eases: `${WITH("who")} from step 1`,
  byAge: `${WITH("who")} at step 2`,
  carry: WITH("gene"),
  carriers: `${WITH("gene")} from step 1`,
  share: `${WITH("gene")} at step 2`,
  mend: WITH("treatment"),
  calm: `${WITH("treatment")} from step 1`,
  break: `${WITH("treatment")} at step 2`,
  moisturized: WITH("prevention"),
  notMoisturized: WITH("prevention"),
  weeping: WITH("help"),
  sore: WITH("help"),
  growing: WITH("help"),
  feverish: WITH("help"),
};

const props = z.object({
  asset: z.string().optional(),
  /** "barrier" usual skin beside skin that leaks; "messages" what the immune system does; "itch" how the itch and the scratching keep each other going; "where" where it often shows, by age; "looks" how it looks on dark brown and on white skin; "who" who has it, and how often it eases; "gene" what the filaggrin gene explains; "treatment" what treatment aims at, with a trial of each; "prevention" a trial from birth; "help" when to get help. */
  shows: z.enum(ECZEMA_VIEWS).default("barrier"),
  /** "barrier": 0 the wall, 1 the water it loses, 2 what gets in, 3 babies whose skin leaked first. "messages": 0 something gets in, 1 the immune cells' messages, 2 what they do. "itch": 0 the itch, 1 scratching, 2 the wall breaks, 3 round again. "where": 0 babies, 1 children, 2 teenagers and adults. "looks": 0 clear skin, 1 a flare, 2 after long scratching, 3 how redness misled a study. "who": 0 around the world, 1 years later, 2 counted by age. "gene": 0 who has the change, 1 babies with it, 2 the share it explains. "treatment": 0 the wall, 1 the messages, 2 the scratching. "prevention" and "help" have one state, 0. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): EczemaBuild {
  const last = LAST[p.shows];
  const step = p.step ?? last;
  if (step < 0 || step > last) {
    throw new RenderError(
      last === 0
        ? `with "shows": "${p.shows}" there is one state, so "step" stays 0, and not ${step}`
        : `with "shows": "${p.shows}", "step" goes from 0 to ${last}, and not ${step}`,
      "step",
    );
  }
  return {
    shows: p.shows,
    step,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const Eczema = component({
  describe:
    "What eczema (atopic dermatitis) is: how the skin's barrier leaks, why it itches, where it shows by age and how it looks on dark brown and white skin, who has it, and what treatment aims at.",
  props,
  presets: "asset",
  render: (p: Props) => drawEczema(buildOf(p)),
  anchors: (p: Props) => eczemaAnchors(buildOf(p)),
  bounds: () => ECZEMA_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawEczema(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
