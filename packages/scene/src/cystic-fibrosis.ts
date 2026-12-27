/**
 * How cystic fibrosis works (notebooks/assets.md, "Cystic fibrosis"):
 * CFTR, a door for chloride in the surface of cells, and what becomes of
 * an airway's liquid and mucus with too little of it; two ideas of how
 * that goes wrong; the lungs over time; the other organs; why the sweat
 * is salty; how it is passed on; the kinds of change in the gene; and
 * how long people live, then and now.
 *
 * Chloride is counted: what leaves a cell is in the liquid, and what the
 * sweat duct takes back isn't in the drop (`OUT`, `TAKEN`). Bars are as
 * tall as the ages written on them (`US`, `UK`).
 */

import { lined, part } from "./cell-draw.ts";
import {
  TAU,
  dist,
  dots,
  facets,
  ribbon,
  soft,
  stretch,
  strokes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { along, eased, headAt } from "./photosynthesis.ts";
import { through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const CF_VIEWS = [
  "channel",
  "debate",
  "lungs",
  "body",
  "sweat",
  "inherited",
  "kinds",
  "years",
] as const;
export type CfView = (typeof CF_VIEWS)[number];
export const LAST: Readonly<Record<CfView, number>> = {
  channel: 3,
  debate: 3,
  lungs: 3,
  body: 4,
  sweat: 3,
  inherited: 3,
  kinds: 5,
  years: 3,
};
export interface CfBuild {
  readonly shows: CfView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- Colors and words -------------------------------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  /** The airway's own colors, as airway.ts has them. */
  cell: "#f1c6b6",
  cellEdge: "#c98a78",
  nucleus: "#b79ac6",
  cilia: "#a8705f",
  mucus: "#cddc9a",
  mucusEdge: "#97a85c",
  lung: "#e7aaa0",
  liquid: "#bfdcec",
  door: "#6a5aa8",
  /** As stomach-acid.ts has it. */
  chloride: "#3f8f4f",
  germ: "#5a4634",
  white: "#f2f3f7",
  whiteCore: "#a89cc4",
  inflamed: "#d9766c",
  air: "#fbf1ec",
  speck: "#6d6a66",
  body: "#ecd2c1",
  gland: "#dfa9bb",
  gut: "#e3a58f",
  pancreas: "#e6c27a",
  vas: "#7b8490",
  works: "#4f86b8",
  changed: "#c9742a",
  band: "#fbf1dc",
  us: "#7b8490",
  uk: "#2f7a9c",
} as const;
const BEHIND = { container: false } as const;

const titles = (title: string, line: string): Element[] => [
  word("title", title, [-7.45, 3.85], 0.44, "left"),
  word("subtitle", line, [-7.45, 3.35], 0.31, "left"),
];
/** Lines of words, one under another. */
const small = (
  key: string,
  says: readonly string[],
  [x, y]: Vec,
  align: "left" | "center" | "right" = "left",
  size = 0.25,
  fill: string = HUE.said,
): Element[] =>
  says.map((s, i) =>
    word(`${key}${i}`, s, [x, y - i * size * 1.36], size, align, fill),
  );
/** A heading with lines under it. */
const passage = (
  key: string,
  head: string,
  says: readonly string[],
  [x, y]: Vec,
  plain = 1,
): Element[] =>
  part(
    key,
    [
      word("head", head, [x, y], 0.29, "left"),
      ...small("says", says, [x, y - 0.38]),
    ],
    plain,
  );
/** What is said while a step is on its way is what it is on its way to. */
const saidAt = (step: number): number => Math.ceil(step - 1e-6);
/** How plain something is that comes with a step: there once the step is under way. */
const comes = (step: number, n: number): number =>
  n === 0 ? 1 : clamp((step - n + 1) * 2 - 0.4);
/** How far a step has got, 0 to 1. */
const into = (step: number, n: number, a = 0.1, b = 0.95): number =>
  eased(step - n + 1, a, b);
const between = (a: Vec, b: Vec, t: number): Vec => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
];
const round = (c: Vec, rx: number, ry = rx): Vec[] =>
  Array.from({ length: 40 }, (_, i) => [
    c[0] + rx * libm.cos((i * TAU) / 40),
    c[1] + ry * libm.sin((i * TAU) / 40),
  ]);
/** Upright and rounded at the corners. */
const block = (
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  q = 0.12,
): Vec[] =>
  (
    [
      [x1 - q, y1 - q, 0],
      [x0 + q, y1 - q, 1],
      [x0 + q, y0 + q, 2],
      [x1 - q, y0 + q, 3],
    ] as const
  ).flatMap(([x, y, k]) =>
    Array.from({ length: 6 }, (_, i): Vec => {
      const a = ((k + i / 5) * TAU) / 4;
      return [x + q * libm.cos(a), y + q * libm.sin(a)];
    }),
  );
/** An arrow whose tip is at `to`. */
const arrow = (
  key: string,
  from: Vec,
  to: Vec,
  color: string,
  width = 0.06,
): Element => {
  const size = width * 3;
  const a = libm.atan2(to[1] - from[1], to[0] - from[0]);
  const neck: Vec = [to[0] - size * libm.cos(a), to[1] - size * libm.sin(a)];
  return group({ key }, [
    lines([[from, neck]], width, { key: "shaft", stroke: color }),
    facets([headAt(neck, a, size)], color, { key: "tip", ...BEHIND }),
  ]);
};

// ----- The door ---------------------------------------------------------------------------------------------------

/** How far open a door is: its two halves apart, close, or together. */
export const DOORS = { open: 0.075, narrow: 0.022, shut: 0 } as const;
/** CFTR in a membrane: two halves with a way between them. `across` turns it for a wall that stands upright. */
function door(
  key: string,
  [x, y]: Vec,
  way: keyof typeof DOORS = "open",
  across = false,
  size = 1,
): Element {
  const to = (dx: number, dy: number): Vec =>
    across ? [x + dy * size, y + dx * size] : [x + dx * size, y + dy * size];
  const out = 0.062 + DOORS[way];
  return group({ key }, [
    facets(
      [-1, 1].map((s) =>
        ribbon(
          [to(s * out, -0.16), to(s * out, 0), to(s * out, 0.16)],
          () => 0.062 * size,
        ),
      ),
      HUE.door,
      { key: "halves", ...BEHIND },
    ),
    ...(way === "shut"
      ? [
          lines([[to(-0.13, 0.02), to(0.13, 0.02)]], 0.07 * size, {
            key: "lid",
            stroke: mix(HUE.door, INK, 0.45),
          }),
        ]
      : []),
  ]);
}
/** Where a door would be, and isn't. */
const missing = (key: string, [x, y]: Vec): Element =>
  lines(
    [
      [
        ...block(x - 0.16, y - 0.2, x + 0.16, y + 0.2, 0.08),
        [x + 0.16, y + 0.12],
      ],
    ],
    0.025,
    {
      key,
      stroke: HUE.door,
      dash: [0.05, 0.06],
    },
  );
const salt = (key: string, at: readonly Vec[], r = 0.075): Element =>
  dots(
    at.map(([x, y]) => [x, y, r] as const),
    HUE.chloride,
    { key, ...BEHIND },
  );
const keyTo = (x: number, y: number): Element[] => [
  door("keyDoor", [x, y + 0.08], "open", false, 0.8),
  word("keyDoorSaid", "CFTR", [x + 0.25, y], 0.25, "left"),
  salt("keySalt", [[x + 1.25, y + 0.08]]),
  word("keySaltSaid", "chloride", [x + 1.42, y], 0.25, "left"),
];

// ----- An airway's lining -----------------------------------------------------------------------------------------

interface Lining {
  readonly x: number;
  /** How many cells, and how wide each is. */
  readonly n: number;
  readonly wide: number;
  readonly top: number;
  readonly deep: number;
  /** Which cells have a door. */
  readonly doors: readonly number[];
  /** How far the cilia are pressed down, 0 to 1. */
  readonly bent: number;
  /** How deep the liquid is. */
  readonly liquid: number;
}
const CILIA = 0.5;
const middleOf = (l: Lining, i: number): number => l.x + l.wide * (i + 0.5);
const surface = (
  x0: number,
  x1: number,
  y: number,
  high: number,
  seed: number,
): Vec[] =>
  Array.from({ length: 41 }, (_, i): Vec => {
    const u = i / 40;
    return [
      lerp(x0, x1, u),
      y + high * (libm.sin(u * 9 + seed) + 0.5 * libm.sin(u * 17 + seed * 2)),
    ];
  });
/** The cells with their cilia and doors, and the liquid on them. */
function lining(l: Lining): Element[] {
  const x1 = l.x + l.n * l.wide;
  const cells = Array.from({ length: l.n }, (_, i) => i);
  return [
    ...(l.liquid > 0.01
      ? [
          facets(
            [
              [
                [l.x, l.top - 0.14],
                ...surface(l.x, x1, l.top + l.liquid, 0.008, 1),
                [x1, l.top - 0.14],
              ],
            ],
            HUE.liquid,
            { key: "liquid", ...BEHIND },
          ),
        ]
      : []),
    lines(
      cells.flatMap((i) =>
        [-0.42, -0.33, -0.24, 0.24, 0.33, 0.42].map((u): Vec[] => {
          const x = middleOf(l, i) + u * l.wide;
          const high = CILIA * lerp(1, 0.5, l.bent);
          return [0, 0.35, 0.7, 1].map((v): Vec => [
            Math.min(x + (0.05 + 0.24 * l.bent) * v * v, x1 - 0.02),
            l.top + high * v,
          ]);
        }),
      ),
      0.032,
      { key: "cilia", stroke: HUE.cilia },
    ),
    facets(
      cells.map((i) =>
        block(
          l.x + i * l.wide + 0.02,
          l.top - l.deep,
          l.x + (i + 1) * l.wide - 0.02,
          l.top,
        ),
      ),
      HUE.cell,
      { key: "cells", ...BEHIND },
    ),
    lines(
      cells.map((i) => {
        const loop = block(
          l.x + i * l.wide + 0.02,
          l.top - l.deep,
          l.x + (i + 1) * l.wide - 0.02,
          l.top,
        );
        return [...loop, loop[0]!];
      }),
      0.03,
      { key: "membranes", stroke: HUE.cellEdge },
    ),
    soft(
      cells.map((i) =>
        round(
          [middleOf(l, i), l.top - l.deep * 0.72],
          l.wide * 0.2,
          l.deep * 0.14,
        ),
      ),
      HUE.nucleus,
      { key: "nuclei", ...BEHIND },
    ),
    ...part(
      "doors",
      l.doors.map((i) => door(`d${i}`, [middleOf(l, i), l.top])),
    ),
  ];
}
/** Mucus lying on a lining, from one height to another. */
const mucusOn = (
  x0: number,
  x1: number,
  low: number,
  high: number,
  thick: number,
): Element[] => {
  const over = surface(x0, x1, high, 0.03, 2.2);
  const fill = mix(HUE.mucus, HUE.mucusEdge, 0.45 * thick);
  return [
    facets(
      [[...surface(x0, x1, low, 0.012, 0.4), ...over.toReversed()]],
      fill,
      {
        key: "layer",
        ...BEHIND,
      },
    ),
    lines([over], 0.04, { key: "skin", stroke: HUE.mucusEdge }),
  ];
};

// ----- The channel ------------------------------------------------------------------------------------------------

export const CELLS = 5;
/** Which cells have a door, and how many of a cell's three chloride go out by it. */
export const WITH = { working: [0, 1, 2, 3, 4], few: [2] } as const;
export const OUT = { each: 3, by: 2 } as const;
const PANEL = { left: -7.45, right: 0.55, wide: 6.9, top: 0.3, deep: 1.6 };
const DEPTH = { working: 0.62, few: 0.42 } as const;
export const CHANNEL_SAID = [
  "Salt is sodium and chloride. CFTR is a door in a cell's surface that lets chloride through.",
  "Chloride goes out through it, and water follows: that keeps the airway's surface wet.",
  "Mucus lies on the liquid and catches dust and germs.",
  "Cilia sweep loose mucus out of the lungs. Mucus that is thick and sticky stays.",
] as const;
/** Where each chloride is: in its cell, on its way out, or in the liquid. */
export function chlorideAt(
  l: { readonly x: number; readonly top: number; readonly wide: number },
  doors: readonly number[],
  t: number,
): Vec[] {
  const u = into(t, 1);
  return Array.from({ length: CELLS }, (_, i) => i).flatMap((i) => {
    const c = l.x + l.wide * (i + 0.5);
    return (
      [
        [-0.42, -0.4],
        [0.42, -0.55],
        [-0.4, -0.8],
      ] as const
    ).map(([dx, dy], k): Vec => {
      const from: Vec = [c + dx, l.top + dy];
      if (k >= OUT.by || !doors.includes(i)) {
        return from;
      }
      const s = k === 0 ? -1 : 1;
      return along(
        [
          from,
          [c, l.top - 0.28],
          [c, l.top + 0.24],
          [c + s * 0.12, l.top + 0.32],
        ],
        clamp(u * 1.25 - k * 0.2),
      );
    });
  });
}
function channel({ step: t }: CfBuild): Element[] {
  const { wide, top, deep } = PANEL;
  const each = wide / CELLS;
  const mucus = comes(t, 2);
  const swept = into(t, 3);
  const panel = (which: "working" | "few"): Element[] => {
    const x = which === "working" ? PANEL.left : PANEL.right;
    const doors = WITH[which];
    const works = which === "working";
    const liquid = DEPTH[which] * into(t, 1);
    const low = top + DEPTH[which] - 0.02;
    const high = low + (works ? 0.3 : 0.72);
    const specks = [0.5, 1.35, 2.3, 3.2].map((d, i): Vec => [
      x + d + (works ? swept * 3.1 : 0),
      low + (works ? 0.16 : 0.3 + 0.1 * (i % 2)),
    ]);
    return part(which, [
      word(
        "head",
        works ? "With CFTR working" : "With too little CFTR",
        [x, 2.62],
        0.29,
        "left",
      ),
      ...lining({
        x,
        n: CELLS,
        wide: each,
        top,
        deep,
        doors,
        bent: works ? 0 : mucus,
        liquid,
      }),
      salt("chloride", chlorideAt({ x, top, wide: each }, doors, t)),
      ...part(
        "mucus",
        [
          ...mucusOn(x, x + wide, low, high, works ? 0 : 1),
          dots(
            specks.map(([a, b]) => [a, b, 0.07] as const),
            HUE.speck,
            { key: "specks", ...BEHIND },
          ),
        ],
        mucus,
      ),
      ...part(
        "sweep",
        works
          ? [
              arrow("arrow", [x + 0.05, 1.72], [x + 2.4, 1.72], HUE.said),
              word("said", "swept along", [x + 2.6, 1.64], 0.25, "left"),
            ]
          : [word("said", "it stays", [x + 0.05, 1.68], 0.25, "left")],
        comes(t, 3),
      ),
    ]);
  };
  return [
    ...panel("working"),
    ...panel("few"),
    ...keyTo(4.6, 2.62),
    ...part("mucusSaid", [word("said", "mucus", [0, 1.12], 0.25)], comes(t, 2)),
    ...part(
      "liquidSaid",
      [word("said", "liquid", [0, 0.42], 0.25)],
      comes(t, 1),
    ),
    ...part(
      "whatFor",
      small(
        "says",
        [
          "It lets bicarbonate through too, which is",
          "thought to help mucus come loose. A cell",
          "has many such doors. One is drawn for each.",
        ],
        [PANEL.left, -1.75],
      ),
    ),
    ...part(
      "lack",
      small(
        "says",
        [
          "Cystic fibrosis (CF) is what follows when too",
          "little CFTR works. Less chloride, bicarbonate",
          "and water come out, and mucus gets thick.",
          "How the liquid goes wrong is still debated.",
        ],
        [PANEL.right, -1.75],
      ),
      comes(t, 1),
    ),
    ...titles(
      "CFTR, a door for salt in the surface of cells",
      CHANNEL_SAID[saidAt(t)]!,
    ),
  ];
}

// ----- Two ideas --------------------------------------------------------------------------------------------------

const THIRD = {
  xs: [-7.45, -2.4, 2.65],
  wide: 4.6,
  top: 0.5,
  deep: 0.95,
} as const;
export const DEBATE_SAID = [
  "One idea: there is too little liquid, so mucus sinks onto the cilia and stops them.",
  "Another: there is liquid enough, but mucus won't come loose from the glands that make it.",
  "Both may be true: mucus that is too concentrated clings in both places.",
  "Whether the liquid is also too acid is debated: pigs and children gave different answers.",
] as const;
/** A net of strands in mucus: the more concentrated, the closer. */
const net = (
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  by: number,
): Element => {
  const n = Math.round((x1 - x0) / by);
  return strokes(
    Array.from({ length: n - 1 }, (_, i): Vec[] => {
      const x = lerp(x0, x1, (i + 0.5) / n);
      return [0, 0.25, 0.5, 0.75, 1].map((v): Vec => [
        x + by * (0.5 + 0.45 * libm.sin(v * 9 + i * 1.7)),
        lerp(y0, y1, v),
      ]);
    }),
    HUE.mucusEdge,
    0.025,
    { key: "net" },
  );
};
function debate({ step: t }: CfBuild): Element[] {
  const { xs, wide, top, deep } = THIRD;
  const n = 4;
  const each = wide / n;
  const base = (x: number, bent: number, liquid: number): Element[] =>
    lining({ x, n, wide: each, top, deep, doors: [], bent, liquid });
  const [a, b, c] = xs;
  /** A gland's duct, between two cells of the middle panel. */
  const mouth = b + each * 2;
  return [
    ...part("littleLiquid", [
      word("head", "Too little liquid", [a, 2.62], 0.29, "left"),
      ...base(a, 1, 0.24),
      ...part("mucus", mucusOn(a, a + wide, top + 0.24, top + 0.85, 1)),
      word("where", "Human airway cells in a dish", [a, 1.86], 0.25, "left"),
      ...small(
        "says",
        [
          "Liquid was taken up too fast,",
          "its layer sank, and mucus stopped.",
          "Newborn pigs with CF had as much",
          "liquid as others, so it is debated",
          "whether this comes first.",
        ],
        [a, -1.0],
      ),
    ]),
    ...part(
      "tiedMucus",
      [
        word("head", "Mucus that won't come loose", [b, 2.62], 0.29, "left"),
        ...base(b, 0, 0.62),
        facets(
          [
            [
              [mouth - 0.13, top + 0.02],
              [mouth + 0.13, top + 0.02],
              [mouth + 0.13, top - deep - 0.02],
              [mouth - 0.13, top - deep - 0.02],
            ],
          ],
          HUE.gland,
          { key: "duct", ...BEHIND },
        ),
        ...part("mucus", [
          soft(
            [
              through(
                [
                  [mouth + 0.07, top - deep + 0.14],
                  [mouth + 0.08, top + 0.35],
                  [mouth + 0.25, top + 0.72],
                  [mouth + 0.9, top + 0.72],
                  [mouth + 1.75, top + 0.62],
                  [mouth + 2.05, top + 0.85],
                  [mouth + 1.5, top + 1.08],
                  [mouth + 0.6, top + 1.05],
                  [mouth - 0.02, top + 0.82],
                  [mouth - 0.3, top + 0.95],
                  [mouth - 0.8, top + 0.98],
                  [mouth - 0.75, top + 0.76],
                  [mouth - 0.2, top + 0.62],
                  [mouth - 0.08, top + 0.35],
                  [mouth - 0.07, top - deep + 0.14],
                ],
                4,
                true,
              ),
            ],
            mix(HUE.mucus, HUE.mucusEdge, 0.45),
            { key: "strand", ...BEHIND },
          ),
        ]),
        word("where", "Newborn pigs with CF", [b, 1.86], 0.25, "left"),
        ...small(
          "says",
          [
            "There was liquid enough. Strands",
            "of mucus stayed tied to the ducts",
            "of the glands, and little moved.",
          ],
          [b, -1.0],
        ),
      ],
      comes(t, 1),
    ),
    ...part(
      "concentrated",
      [
        word("head", "Or both", [c, 2.62], 0.29, "left"),
        facets([block(c, top - 0.75, c + 2.1, top + 0.95, 0.14)], HUE.mucus, {
          key: "loose",
          ...BEHIND,
        }),
        net(c + 0.05, top - 0.6, c + 2.05, top + 0.8, 0.5),
        facets(
          [block(c + 2.5, top - 0.75, c + wide, top + 0.95, 0.14)],
          mix(HUE.mucus, HUE.mucusEdge, 0.45),
          { key: "dense", ...BEHIND },
        ),
        group({ key: "close" }, [
          net(c + 2.55, top - 0.6, c + wide - 0.05, top + 0.8, 0.17),
        ]),
        word("usual", "usual", [c + 1.05, -0.55], 0.25),
        word("inCf", "in CF", [c + 3.55, -0.55], 0.25),
        word("where", "Pig airways and human ones", [c, 1.86], 0.25, "left"),
        ...small(
          "says",
          [
            "Mucus was too concentrated,",
            "with less water for its strands.",
            "That could hold it in the glands",
            "and on the surface alike.",
          ],
          [c, -1.0],
        ),
      ],
      comes(t, 2),
    ),
    ...part(
      "acid",
      small(
        "says",
        [
          "In newborn pigs with CF the liquid was more acid, and it killed about half as many germs.",
          "In 30 children with CF it was no more acid than in 21 children without.",
        ],
        [-7.45, -2.94],
      ),
      comes(t, 3),
    ),
    ...titles(
      "How does the liquid go wrong? It is still debated",
      DEBATE_SAID[saidAt(t)]!,
    ),
  ];
}

// ----- The lungs --------------------------------------------------------------------------------------------------

const TUBE = { x0: -7.45, x1: 0.75, y: 0.95 } as const;
export const GERMS = 14;
/** After which germs the white cells are. */
export const WHITE_AT = [0, 1, 3, 4, 6, 7, 9, 10, 11] as const;
/** Bronchiectasis on CT in infants found by screening, in percent (Sly 2013). */
export const WIDENED = [
  { key: "atThreeMonths", age: "at 3 months", share: 29.3 },
  { key: "atThreeYears", age: "at 3 years", share: 61.5 },
] as const;
const SHARE_LONG = 5.2;
export const LUNGS_SAID = [
  "Mucus isn't cleared from the airways, and it gathers.",
  "Germs that are breathed in stay in the mucus, and grow there.",
  "The body fights them. The airway swells, and the inflammation goes on.",
  "Over years this damages the airway's wall. How fast differs from person to person.",
] as const;
/** How much of the widening is at a share of the tube's length: 1 in its middle. */
const hump = (u: number, wide: number): number => {
  const d = (u - 0.62) / wide;
  return libm.exp(-(d * d));
};
/** Half the width of the way through, at a share of the tube's length. */
export function halfAt(u: number, t: number): number {
  const swollen = into(t, 2);
  const wide = into(t, 3);
  const there = hump(u, 0.2);
  return (
    0.86 - 0.16 * swollen + wide * there * (0.52 + 0.05 * libm.sin(u * 60))
  );
}
function lungs({ step: t }: CfBuild): Element[] {
  const { x0, x1, y } = TUBE;
  const us = Array.from({ length: 61 }, (_, i) => i / 60);
  const x = (u: number): number => lerp(x0, x1, u);
  const swollen = into(t, 2);
  const wall = (u: number): number =>
    0.24 + 0.14 * swollen - 0.2 * into(t, 3) * hump(u, 0.2);
  const mucus = (u: number, s: number): number =>
    0.27 +
    0.07 * libm.sin(u * 11 + s * 2) +
    0.05 * libm.sin(u * 23 + s) +
    (s < 0 ? 0.4 * into(t, 3) * hump(u, 0.15) : 0);
  const side = (s: number, d: (u: number) => number): Vec[] =>
    us.map((u): Vec => [x(u), y + s * d(u)]);
  const inner = (u: number): number => halfAt(u, t);
  const outer = (u: number): number => halfAt(u, t) + wall(u);
  /** The middle of the mucus: at one of fourteen places along, on either side. */
  const inMucus = (at: number, i: number): Vec => {
    const u = 0.04 + (0.92 * (at + 0.5)) / GERMS;
    const s = i % 2 === 0 ? -1 : 1;
    return [x(u), y + s * (inner(u) - mucus(u, s) * 0.48)];
  };
  /** Between two germs of a side. */
  const whites = WHITE_AT.map((i) => inMucus(i + 1, i));
  return [
    ...part("airway", [
      facets(
        [[...side(1, outer), ...side(-1, outer).toReversed()]],
        mix(HUE.lung, HUE.inflamed, swollen),
        { key: "wall", ...BEHIND },
      ),
      facets([[...side(1, inner), ...side(-1, inner).toReversed()]], HUE.air, {
        key: "way",
        ...BEHIND,
      }),
      ...part("mucus", [
        facets(
          [-1, 1].map((s) => [
            ...side(s, inner),
            ...side(s, (u) => inner(u) - mucus(u, s)).toReversed(),
          ]),
          mix(HUE.mucus, HUE.mucusEdge, 0.3),
          { key: "layer", ...BEHIND },
        ),
        lines(
          [-1, 1].map((s) => side(s, (u) => inner(u) - mucus(u, s))),
          0.035,
          { key: "skin", stroke: HUE.mucusEdge },
        ),
      ]),
      ...part(
        "germs",
        [
          facets(
            Array.from({ length: GERMS }, (_, i) => {
              const [a, b] = inMucus(i, i);
              const w = i * 1.9;
              const d: Vec = [0.075 * libm.cos(w), 0.04 * libm.sin(w)];
              return ribbon(
                [
                  [a - d[0], b - d[1]],
                  [a, b],
                  [a + d[0], b + d[1]],
                ],
                () => 0.042,
              );
            }),
            HUE.germ,
            { key: "rods", ...BEHIND },
          ),
        ],
        comes(t, 1),
      ),
      ...part(
        "whiteCells",
        [
          dots(
            whites.map(([a, b]) => [a, b, 0.13] as const),
            mix(HUE.whiteCore, INK, 0.25),
            { key: "rims", ...BEHIND },
          ),
          dots(
            whites.map(([a, b]) => [a, b, 0.11] as const),
            HUE.white,
            { key: "bodies", ...BEHIND },
          ),
          dots(
            whites.map(([a, b]) => [a + 0.02, b, 0.052] as const),
            HUE.whiteCore,
            { key: "cores", ...BEHIND },
          ),
        ],
        comes(t, 2),
      ),
    ]),
    word(
      "airwaySaid",
      "An airway, cut open along its length",
      [x0, 2.62],
      0.25,
      "left",
    ),
    ...passage(
      "stays",
      "Mucus stays",
      ["It lines the airways, and blocks", "small ones."],
      [1.35, 2.62],
    ),
    ...passage(
      "grow",
      "Germs stay with it",
      [
        "They are hard to get rid of.",
        "Newborn pigs with CF failed to clear",
        "germs within hours of birth.",
      ],
      [1.35, 1.42],
      comes(t, 1),
    ),
    ...passage(
      "fight",
      "Inflammation",
      [
        "White blood cells come, many of them.",
        "What they let go of harms the wall too.",
        "Which comes first, germs or",
        "inflammation, is debated.",
      ],
      [1.35, -0.12],
      comes(t, 2),
    ),
    ...passage(
      "damage",
      "Damage",
      [
        "Widened airways hold more mucus,",
        "and it goes around again. The lungs",
        "are the main cause of illness and death.",
      ],
      [1.35, -1.98],
      comes(t, 3),
    ),
    ...part(
      "scans",
      [
        word(
          "head",
          "Widened airways seen on CT scans of babies with CF",
          [x0, -1.3],
          0.27,
          "left",
        ),
        ...WIDENED.flatMap((w, i) =>
          part(w.key, [
            facets(
              [
                box(
                  x0 + 1.55,
                  -1.92 - i * 0.46,
                  x0 + 1.55 + (SHARE_LONG * w.share) / 100,
                  -1.62 - i * 0.46,
                ),
              ],
              HUE.inflamed,
              { key: "bar", ...BEHIND },
            ),
            word("age", w.age, [x0, -1.86 - i * 0.46], 0.25, "left"),
            word(
              "share",
              `${Math.round(w.share)}%`,
              [x0 + 1.7 + (SHARE_LONG * w.share) / 100, -1.86 - i * 0.46],
              0.25,
              "left",
            ),
          ]),
        ),
        ...small(
          "whose",
          [
            "127 babies found by screening in Australia,",
            "in a study published in 2013",
          ],
          [x0, -2.84],
        ),
      ],
      comes(t, 3),
    ),
    ...titles("In the lungs, over time", LUNGS_SAID[saidAt(t)]!),
  ];
}

// ----- The body ---------------------------------------------------------------------------------------------------

const HALF_BODY: readonly Vec[] = [
  [0, 2.98],
  [0.3, 2.88],
  [0.45, 2.55],
  [0.42, 2.18],
  [0.3, 1.88],
  [0.24, 1.7],
  [0.26, 1.5],
  [0.55, 1.33],
  [1.05, 1.2],
  [1.36, 0.94],
  [1.46, 0.5],
  [1.46, 0.05],
  [1.18, 0.02],
  [1.08, 0.3],
  [1.02, -0.2],
  [0.93, -0.85],
  [0.96, -1.45],
  [1.1, -2.05],
  [1.14, -2.65],
  [1.08, -3.2],
  [0.3, -3.2],
  [0.2, -2.86],
];
const BODY = through(
  [
    ...HALF_BODY,
    [0, -2.78],
    ...HALF_BODY.slice(1)
      .toReversed()
      .map(([x, y]): Vec => [-x, y]),
  ],
  5,
  true,
);
const LUNG: readonly Vec[] = [
  [0.2, 0.95],
  [0.48, 1.0],
  [0.74, 0.6],
  [0.84, 0.05],
  [0.82, -0.32],
  [0.5, -0.2],
  [0.22, -0.3],
  [0.16, 0.3],
];
const PANCREAS = through(
  [
    [-0.36, -0.95],
    [-0.1, -0.78],
    [0.3, -0.72],
    [0.66, -0.56],
    [0.72, -0.68],
    [0.36, -0.9],
    [0.0, -0.98],
    [-0.2, -1.14],
    [-0.38, -1.1],
  ],
  5,
  true,
);
const GUT = through(
  [
    [-0.42, -1.32],
    [0.45, -1.3],
    [0.5, -1.52],
    [-0.45, -1.56],
    [-0.48, -1.78],
    [0.46, -1.76],
    [0.48, -1.98],
    [-0.3, -2.02],
  ],
  6,
);
const VAS: readonly (readonly Vec[])[] = [-1, 1].map((s) =>
  through(
    [
      [s * 0.13, -2.92],
      [s * 0.36, -2.78],
      [s * 0.56, -2.46],
      [s * 0.44, -2.24],
      [s * 0.2, -2.26],
      [s * 0.06, -2.5],
    ],
    6,
  ),
);
const SWEATS: readonly Vec[] = [
  [-0.2, 2.74],
  [0.02, 2.8],
  [0.23, 2.72],
  [-1.27, 0.5],
  [-1.32, 0.22],
  [1.27, 0.5],
  [1.32, 0.22],
];
export const ORGANS = [
  {
    key: "lungs",
    head: "The lungs",
    says: [
      "Thick mucus stays, germs with it.",
      "This is the main cause of illness",
      "and death.",
    ],
    at: [-7.45, 2.35],
    from: [-3.35, 2.2],
    spot: [-0.55, 0.55],
  },
  {
    key: "pancreas",
    head: "The pancreas",
    says: [
      "Its ducts can be blocked before birth,",
      "so juices that digest food don't come.",
      "In the UK 80 in 100 people with CF",
      "take enzymes for that. Later some get",
      "diabetes, as the pancreas is scarred.",
    ],
    at: [2.6, 1.02],
    from: [2.45, 0.6],
    spot: [0.55, -0.68],
  },
  {
    key: "gut",
    head: "The gut",
    says: [
      "What is in it is thick and moves slowly.",
      "Some babies are born with it blocked.",
    ],
    at: [-7.45, 0.1],
    from: [-2.65, -0.35],
    spot: [-0.4, -1.42],
  },
  {
    key: "sweatGlands",
    head: "The sweat glands",
    says: [
      "Nothing is blocked, but the sweat is",
      "salty. A test of it finds CF.",
    ],
    at: [2.6, 2.45],
    from: [2.45, 2.5],
    spot: [0.3, 2.72],
  },
  {
    key: "vasDeferens",
    head: "The vas deferens",
    says: [
      "In 98 of 100 men with CF these tubes,",
      "which carry sperm, are missing. Sperm",
      "are still made, and with help men can",
      "become fathers: 35 did in the UK in",
      "2024, and 111 women with CF had babies.",
    ],
    at: [-7.45, -1.35],
    from: [-2.6, -2.05],
    spot: [-0.55, -2.5],
  },
] as const;
export const BODY_SAID = [
  "CFTR works in many organs. In the lungs its lack does the most harm.",
  "In the pancreas thick fluid blocks the ducts that lead to the gut.",
  "The gut can be slow, or blocked, for the same reason.",
  "In the sweat glands it is the other way around: too much salt is left in the sweat.",
  "In men the tubes that carry sperm are nearly always missing.",
] as const;
function body({ step: t }: CfBuild): Element[] {
  const drawn: Record<string, Element[]> = {
    lungs: [
      strokes(
        [
          [
            [0, 1.6],
            [0, 1.0],
            [0, 0.72],
          ],
          [
            [0, 0.76],
            [-0.18, 0.6],
            [-0.36, 0.42],
          ],
          [
            [0, 0.76],
            [0.18, 0.6],
            [0.36, 0.42],
          ],
        ],
        mix(HUE.lung, INK, 0.25),
        0.1,
        { key: "airways" },
      ),
      soft([LUNG, LUNG.map(([x, y]): Vec => [-x, y])], HUE.lung, {
        key: "lobes",
        ...BEHIND,
      }),
    ],
    pancreas: [facets([PANCREAS], HUE.pancreas, { key: "leaf", ...BEHIND })],
    gut: [
      strokes([GUT], mix(HUE.gut, INK, 0.2), 0.25, { key: "edge" }),
      strokes([GUT], HUE.gut, 0.19, { key: "tube" }),
    ],
    sweatGlands: [
      dots(
        SWEATS.map(([x, y]) => [x, y, 0.055] as const),
        mix(HUE.liquid, HUE.uk, 0.55),
        { key: "drops", ...BEHIND },
      ),
    ],
    vasDeferens: [
      dots(
        [
          [-0.12, -3.0, 0.11],
          [0.12, -3.0, 0.11],
        ],
        mix(HUE.body, INK, 0.3),
        { key: "testes", ...BEHIND },
      ),
      lines(VAS, 0.045, {
        key: "absent",
        stroke: HUE.vas,
        dash: [0.09, 0.08],
      }),
    ],
  };
  return [
    ...part("person", [facets([BODY], HUE.body, { key: "skin", ...BEHIND })]),
    ...ORGANS.flatMap((o, i) => [
      ...part(o.key, drawn[o.key]!, i === 0 ? 1 : comes(t, i)),
      ...part(
        `${o.key}Said`,
        [
          word("head", o.head, o.at, 0.29, "left"),
          ...small("says", o.says, [o.at[0], o.at[1] - 0.38]),
          lines([[o.from, o.spot]], 0.022, { key: "lead", stroke: HUE.said }),
        ],
        comes(t, i),
      ),
    ]),
    ...titles("More than the lungs", BODY_SAID[saidAt(t)]!),
  ];
}

// ----- The sweat --------------------------------------------------------------------------------------------------

/** The example's chloride: ten to begin with, each 10 mmol/L of the sweat, and how many the duct takes back. */
export const SWEAT = { made: 10, each: 10 } as const;
export const TAKEN = { working: 8, few: 2 } as const;
/** Above 60 mmol/L is CF's side of the sweat test; under 30 is usual. */
export const TEST = { usual: 30, cf: 60 } as const;
const GLAND = { working: -6.0, few: -2.0, skin: 1.9, turn: -0.85 } as const;
export const SWEAT_SAID = [
  "Deep in the skin a coiled tube makes sweat that is nearly as salty as the blood.",
  "On the way up CFTR takes the chloride back in, and the sodium goes with it.",
  "With too little CFTR the salt can't get back in, and it comes out with the sweat.",
  "It is the same door, but here the salt goes in, and in the airway it goes out.",
] as const;
const longOf = (line: readonly Vec[]): number =>
  line.slice(1).reduce((n, p, i) => n + dist(line[i]!, p), 0);
/** The middle of a gland's tube, from the end of its coil up to the skin. */
const tubeOf = (x: number): Vec[] => [
  ...through(
    [
      [x - 0.95, -2.62],
      [x + 0.2, -2.66],
      [x + 0.98, -2.4],
      [x + 0.75, -2.06],
      [x - 0.1, -2.04],
      [x - 0.95, -1.86],
      [x - 0.8, -1.44],
      [x - 0.2, -1.36],
      [x, -1.0],
    ],
    7,
  ),
  [x, 0],
  [x, GLAND.skin + 0.1],
];
const DOOR_YS = [1.25, 0.65, 0.05, -0.55] as const;
/** The doors a duct has, as the side and the height of each. */
export const DUCT_DOORS: Readonly<
  Record<"working" | "few", readonly (readonly [number, number])[]>
> = {
  working: DOOR_YS.flatMap((y) => [
    [-1, y],
    [1, y],
  ]),
  few: [
    [-1, 0.65],
    [1, -0.55],
  ],
};
/** Where each chloride of a gland is, `u` of the way from the coil to where it goes: all go at one pace. */
export function sweatAt(which: "working" | "few", u: number): Vec[] {
  const x = GLAND[which];
  const line = tubeOf(x);
  const doors = DUCT_DOORS[which];
  const left = SWEAT.made - TAKEN[which];
  const long = longOf(line);
  const ways = Array.from({ length: SWEAT.made }, (_, i): Vec[] => {
    const from = 0.03 + (i / SWEAT.made) * 0.5;
    const k = i - left;
    if (k < 0) {
      const many = Math.min(4, left);
      return [
        ...stretch(line, from, 1),
        [x, 2.25],
        [
          x + ((i % 4) - (many - 1) / 2) * 0.24,
          2.44 - (left > 4 ? (Math.floor(i / 4) - 0.5) * 0.24 : 0),
        ],
      ];
    }
    const [s, y] = doors[k]!;
    return [
      ...stretch(line, from, 1 - (GLAND.skin + 0.1 - y) / long),
      [x + s * 0.42, y],
      [x + s * 0.72, y + 0.12],
    ];
  });
  const most = Math.max(...ways.map(longOf));
  return ways.map((way) => along(way, (u * most) / longOf(way)));
}
function sweat({ step: t }: CfBuild): Element[] {
  const gland = (which: "working" | "few"): Element[] => {
    const x = GLAND[which];
    const u = into(t, which === "working" ? 1 : 2, 0.05, 0.98);
    const left = SWEAT.made - TAKEN[which];
    const line = tubeOf(x);
    const [a, b] = [stretch(line, 0, 0.62), stretch(line, 0.6, 1)];
    return part(which, [
      facets([box(x - 1.4, GLAND.skin, x + 1.4, GLAND.skin + 0.22)], HUE.body, {
        key: "skin",
        ...BEHIND,
      }),
      strokes([b], HUE.cell, 0.56, { key: "ductWall" }),
      strokes([a], HUE.gland, 0.46, { key: "coilWall" }),
      strokes([b], HUE.liquid, 0.4, { key: "duct" }),
      strokes([a], HUE.liquid, 0.3, { key: "coil" }),
      ...part(
        "drop",
        [
          soft([round([x, 2.44], 0.62, 0.31)], HUE.liquid, {
            key: "water",
            ...BEHIND,
          }),
        ],
        clamp(u * 8 - 3.2),
      ),
      ...part(
        "doors",
        DUCT_DOORS[which].map(([s, y], i) =>
          door(`d${i}`, [x + s * 0.24, y], "open", true, 0.68),
        ),
      ),
      salt("chloride", sweatAt(which, u)),
      ...part(
        "strength",
        [
          word(
            "said",
            `${left * SWEAT.each} mmol/L`,
            [x + 0.75, 2.36],
            0.26,
            "left",
          ),
        ],
        clamp(u * 10 - 9),
      ),
      word(
        "head",
        which === "working" ? "With CFTR working" : "With too little CFTR",
        [x, -3.28],
        0.27,
      ),
    ]);
  };
  const mid = (GLAND.working + GLAND.few) / 2;
  return [
    ...gland("working"),
    ...gland("few"),
    word("ductSaid", "duct", [mid, 0.55], 0.25),
    word("coilSaid", "coil", [mid, -2.1], 0.25),
    ...keyTo(0.85, 2.36),
    ...passage(
      "comesUp",
      "On the way up",
      [
        "The duct lets salt back into the body, but not",
        "water. What reaches the skin has little salt left.",
      ],
      [0.75, 1.62],
      comes(t, 1),
    ),
    ...passage(
      "test",
      "The sweat test",
      [
        "It measures the chloride in sweat. Above 60 mmol/L",
        "points to CF, and below 30 is usual.",
        "Each dot stands for 10 mmol/L, in an example.",
      ],
      [0.75, 0.35],
      comes(t, 2),
    ),
    ...part(
      "twoWays",
      [
        word("head", "One door, two directions", [0.75, -1.25], 0.29, "left"),
        facets([block(0.8, -2.35, 2.0, -1.92, 0.1)], HUE.cell, {
          key: "cell",
          ...BEHIND,
        }),
        facets([box(0.8, -1.92, 2.0, -1.55)], HUE.liquid, {
          key: "liquid",
          ...BEHIND,
        }),
        door("out", [1.25, -1.92], "open", false, 0.9),
        arrow("goesOut", [1.68, -2.25], [1.68, -1.62], HUE.chloride),
        ...small(
          "airway",
          [
            "Airway: out, onto the surface. With too",
            "little CFTR, too little comes out.",
          ],
          [2.2, -1.75],
        ),
        facets([box(0.8, -3.2, 1.35, -2.6)], HUE.liquid, {
          key: "sweat",
          ...BEHIND,
        }),
        facets([box(1.35, -3.2, 2.0, -2.6)], HUE.cell, {
          key: "wall",
          ...BEHIND,
        }),
        door("in", [1.35, -2.75], "open", true, 0.8),
        arrow("goesIn", [0.98, -3.05], [1.8, -3.05], HUE.chloride),
        ...small(
          "sweatDuct",
          [
            "Sweat duct: in, from the sweat. With",
            "too little CFTR, it stays in the sweat.",
          ],
          [2.2, -2.8],
        ),
      ],
      comes(t, 3),
    ),
    ...titles("Why the sweat is salty", SWEAT_SAID[saidAt(t)]!),
  ];
}

// ----- How it is passed on ----------------------------------------------------------------------------------------

/** Each child's two copies: true where a copy is changed, the first from one parent and the second from the other. */
export const CHILDREN = [
  { key: "neither", copies: [false, false], says: ["none changed"] },
  {
    key: "fromOne",
    copies: [false, true],
    says: ["one changed:", "a carrier"],
  },
  {
    key: "fromOther",
    copies: [true, false],
    says: ["one changed:", "a carrier"],
  },
  { key: "both", copies: [true, true], says: ["both changed:", "CF"] },
] as const;
/** People tested for a changed copy in North America: one in how many had one (Zvereff 2014). */
export const TESTED = {
  all: 109830,
  one: 36,
  white: 27,
  hispanic: 48,
  black: 79,
};
const PARENT_X = [-6.0, -2.3] as const;
const CHILD_X = [-6.65, -4.9, -3.15, -1.4] as const;
export const INHERITED_SAID = [
  "Everyone has two copies of the CFTR gene, one from each parent. A carrier has one changed.",
  "Each egg or sperm gets one of a parent's two copies, and which one is chance.",
  "So with two carriers there are four pairs, each as likely as the others.",
  "The chance of CF is 1 in 4 for each child anew. What came before doesn't change it.",
] as const;
/** One copy of the gene; a changed one has a pale band and another color. */
const copy = (key: string, [x, y]: Vec, changed: boolean, size = 1): Element =>
  group({ key }, [
    facets(
      [
        block(
          x - 0.11 * size,
          y - 0.33 * size,
          x + 0.11 * size,
          y + 0.33 * size,
          0.1 * size,
        ),
      ],
      changed ? HUE.changed : HUE.works,
      { key: changed ? "changed" : "works", ...BEHIND },
    ),
    ...(changed
      ? [
          facets(
            [
              box(
                x - 0.11 * size,
                y - 0.03 * size,
                x + 0.11 * size,
                y + 0.09 * size,
              ),
            ],
            HUE.band,
            { key: "band", ...BEHIND },
          ),
        ]
      : []),
  ]);
const holder = (c: Vec, r: number): Element[] => [
  soft([round(c, r)], HUE.body, { key: "cell", ...BEHIND }),
];
function inherited({ step: t }: CfBuild): Element[] {
  const PARENT_Y = 1.85;
  const GAMETE_Y = 0.42;
  const CHILD_Y = -1.25;
  const gameteX = (p: number, k: number): number =>
    PARENT_X[p]! + (k === 0 ? -0.52 : 0.52);
  const parted = into(t, 1);
  return [
    ...part(
      "ways",
      [
        lines(
          CHILDREN.flatMap(({ copies }, i) =>
            copies.map((changed, p): Vec[] => [
              [gameteX(p, changed ? 1 : 0), GAMETE_Y - 0.36],
              [CHILD_X[i]! + (p === 0 ? -0.18 : 0.18), CHILD_Y + 0.56],
            ]),
          ),
          0.022,
          { key: "lines", stroke: HUE.said },
        ),
      ],
      comes(t, 2),
    ),
    ...PARENT_X.flatMap((x, p) =>
      part(p === 0 ? "oneParent" : "otherParent", [
        ...holder([x, PARENT_Y], 0.6),
        copy("c0", [x - 0.2, PARENT_Y], false),
        copy("c1", [x + 0.2, PARENT_Y], true),
        word("said", "a carrier", [x + 0.75, PARENT_Y - 0.08], 0.25, "left"),
      ]),
    ),
    ...part(
      "eggsAndSperm",
      PARENT_X.flatMap((x, p) =>
        [0, 1].map((k) => {
          const c = between(
            [x + (k === 0 ? -0.2 : 0.2), PARENT_Y],
            [gameteX(p, k), GAMETE_Y],
            parted,
          );
          return group({ key: `g${p}${k}` }, [
            ...holder(c, 0.34),
            copy("c", c, k === 1, 0.72),
          ]);
        }),
      ),
      comes(t, 1),
    ),
    ...part(
      "eggSaid",
      [
        word(
          "said",
          "egg or sperm",
          [(PARENT_X[0] + PARENT_X[1]) / 2, GAMETE_Y - 0.08],
          0.25,
        ),
      ],
      comes(t, 1),
    ),
    ...part(
      "children",
      CHILDREN.map(({ key, copies, says }, i) =>
        group({ key }, [
          ...holder([CHILD_X[i]!, CHILD_Y], 0.56),
          copy("c0", [CHILD_X[i]! - 0.18, CHILD_Y], copies[0], 0.92),
          copy("c1", [CHILD_X[i]! + 0.18, CHILD_Y], copies[1], 0.92),
          word("chance", "1 in 4", [CHILD_X[i]!, CHILD_Y - 0.92], 0.27),
          ...small("says", says, [CHILD_X[i]!, CHILD_Y - 1.28], "center", 0.24),
        ]),
      ),
      comes(t, 2),
    ),
    ...passage(
      "carrier",
      "A carrier",
      [
        "One working copy is usually enough, so",
        "a carrier doesn't have CF. CF comes when",
        "both copies are changed. The two changes",
        "needn't be the same.",
      ],
      [1.0, 2.62],
    ),
    ...passage(
      "howMany",
      "How many people are carriers",
      [
        "Of 109,830 people tested in North America,",
        "1 in 36: of white people 1 in 27, of Hispanic",
        "people 1 in 48, of Black people 1 in 79.",
      ],
      [1.0, 0.72],
      comes(t, 1),
    ),
    ...passage(
      "eachChild",
      "For each child of two carriers",
      ["1 in 4 for CF, 2 in 4 to be a carrier,", "and 1 in 4 for neither."],
      [1.0, -0.82],
      comes(t, 2),
    ),
    ...passage(
      "noOnesOdds",
      "What it doesn't tell",
      [
        "This is the rule for two carriers, and not",
        "the odds in any family. It takes a test to",
        "know who is a carrier.",
      ],
      [1.0, -2.02],
      comes(t, 3),
    ),
    ...titles("How cystic fibrosis is passed on", INHERITED_SAID[saidAt(t)]!),
  ];
}

// ----- The kinds of change ----------------------------------------------------------------------------------------

type Place = keyof typeof DOORS | "missing";
/** What each kind of change leaves at the surface, and how many of nine chloride get out in the example. */
export const KINDS: readonly {
  readonly key: string;
  readonly from: number;
  readonly head: string;
  readonly named: string;
  readonly doors: readonly [Place, Place, Place];
  readonly out: number;
  readonly says: readonly string[];
  readonly helps: readonly string[];
}[] = [
  {
    key: "working",
    from: 0,
    head: "Working",
    named: "",
    doors: ["open", "open", "open"],
    out: 6,
    says: ["Made, sent to the", "surface, and open."],
    helps: ["What modulators", "can do:"],
  },
  {
    key: "noneMade",
    from: 1,
    head: "None made",
    named: "class I",
    doors: ["missing", "missing", "missing"],
    out: 0,
    says: ["The gene's words", "stop too soon."],
    helps: ["There is nothing", "for them to act on."],
  },
  {
    key: "lost",
    from: 2,
    head: "Lost on the way",
    named: "class II",
    doors: ["missing", "missing", "missing"],
    out: 0,
    says: ["Folded wrong, and", "broken down, as", "F508del is."],
    helps: ["Some help it fold", "and get there."],
  },
  {
    key: "shut",
    from: 3,
    head: "There, but shut",
    named: "class III",
    doors: ["shut", "shut", "shut"],
    out: 1,
    says: ["It gets there, but", "it seldom opens."],
    helps: ["Some hold it", "open longer."],
  },
  {
    key: "narrow",
    from: 4,
    head: "Too narrow",
    named: "class IV",
    doors: ["narrow", "narrow", "narrow"],
    out: 2,
    says: ["It opens, but lets", "little through."],
    helps: ["Holding it open", "helps with some."],
  },
  {
    key: "tooFew",
    from: 4,
    head: "Too few",
    named: "classes V and VI",
    doors: ["missing", "open", "missing"],
    out: 2,
    says: ["Few are made, or", "they don't last at", "the surface."],
    helps: ["They help with", "some of these."],
  },
];
export const PER_KIND = 9;
/** People with CF aged 6 and over in the UK in 2024, by their changes; the last had none that a modulator is listed for. */
export const LISTED = [4458, 3785, 568, 360] as const;
export const KINDS_SAID = [
  "A cell reads the CFTR gene, makes the door, folds it and sends it to the surface.",
  "Changes in the gene go wrong at different places. With some, no door is made.",
  "F508del is the most common change: 89 in 100 people with CF in the UK have a copy of it.",
  "With others the door gets to the surface, but it seldom opens.",
  "Or it lets too little through, or there are too few. Many changes are of more than one kind.",
  "Modulators are medicines that act on CFTR itself. They don't suit every change.",
] as const;
const columnX = (i: number): number => -6.25 + 2.5 * i;
function kinds({ step: t }: CfBuild): Element[] {
  const TOP = 1.45;
  const LOW = -0.6;
  const last = comes(t, 5);
  return [
    ...KINDS.flatMap((k, i) => {
      const x = columnX(i);
      const at = [-0.6, 0, 0.6].map((d): Vec => [x + d, TOP]);
      const inside = Array.from({ length: PER_KIND }, (_, j): Vec => [
        x - 0.72 + 0.18 * j,
        TOP - 0.42 - 0.13 * (j % 2),
      ]);
      const outside = Array.from({ length: k.out }, (_, j): Vec => [
        x + (j - (k.out - 1) / 2) * 0.27,
        TOP + 0.36 + 0.06 * (j % 2),
      ]);
      return part(
        k.key,
        [
          word("head", k.head, [x, 2.66], 0.27),
          ...(k.named === "" ? [] : [word("class", k.named, [x, 2.28], 0.24)]),
          facets([block(x - 1.08, LOW, x + 1.08, TOP, 0.2)], HUE.cell, {
            key: "cell",
            ...BEHIND,
          }),
          lines(
            [
              [
                [x - 0.9, TOP],
                [x + 0.9, TOP],
              ],
            ],
            0.07,
            {
              key: "membrane",
              stroke: HUE.cellEdge,
            },
          ),
          soft([round([x, -0.2], 0.56, 0.32)], HUE.nucleus, {
            key: "nucleus",
            ...BEHIND,
          }),
          copy("gene", [x, -0.2], i > 0, 0.72),
          ...(k.key === "noneMade"
            ? []
            : k.key === "lost"
              ? part("brokenDown", [
                  facets(
                    (
                      [
                        [-0.5, 0.42, 0.3],
                        [-0.28, 0.3, 1.5],
                        [-0.36, 0.56, 2.4],
                        [0.3, 0.36, 0.9],
                        [0.5, 0.52, 2.0],
                        [0.52, 0.28, 2.9],
                      ] as const
                    ).map(([dx, dy, a]) =>
                      ribbon(
                        [-1, 0, 1].map((v): Vec => [
                          x + dx + v * 0.07 * libm.cos(a),
                          dy + v * 0.07 * libm.sin(a),
                        ]),
                        () => 0.045,
                      ),
                    ),
                    HUE.door,
                    { key: "bits", ...BEHIND },
                  ),
                ])
              : part("onItsWay", [
                  door("made", [x, 0.47], "narrow", false, 0.75),
                ])),
          ...part(
            "surface",
            k.doors.map((d, j) =>
              d === "missing"
                ? missing(`d${j}`, at[j]!)
                : door(`d${j}`, at[j]!, d),
            ),
          ),
          salt(
            "chloride",
            [...inside.slice(0, PER_KIND - k.out), ...outside],
            0.07,
          ),
          ...small("says", k.says, [x, -1.0], "center", 0.24),
          ...part(
            "modulators",
            small("helps", k.helps, [x, -2.12], "center", 0.24),
            last,
          ),
        ],
        comes(t, k.from),
      );
    }),
    ...part(
      "notEvery",
      small(
        "says",
        [
          "In the UK in 2024, 360 of 9,171 people aged 6 or over had no change that a modulator is listed for: 4 in 100.",
          "They ease the disease. They don't undo damage to the lungs, and many countries don't have them.",
        ],
        [-7.45, -2.92],
        "left",
        0.24,
      ),
      last,
    ),
    ...titles("The changes are of several kinds", KINDS_SAID[saidAt(t)]!),
  ];
}

// ----- The years --------------------------------------------------------------------------------------------------

/** Median survival ages in years, as estimated for each time in the US (McBennett 2022); 1954's was 4 to 5. */
export const US = [
  { key: "us1954", when: ["1954"], age: 4.5, says: "4 to 5" },
  { key: "us1978", when: ["about", "1978"], age: 11, says: "11" },
  { key: "us2012", when: ["2010–", "2014"], age: 40, says: "40" },
] as const;
/** The UK registry's median predicted survival ages, with their 95% intervals. */
export const UK = [
  { key: "uk2009", when: ["2007–", "2011"], age: 43.5, low: 41.9, high: 45.9 },
  { key: "uk2013", when: ["2011–", "2015"], age: 47.0, low: 44.3, high: 48.2 },
  { key: "uk2017", when: ["2015–", "2019"], age: 49.1, low: 47.0, high: 51.4 },
  { key: "uk2020", when: ["2018–", "2022"], age: 56.1, low: 54.4, high: 59.0 },
  { key: "uk2022", when: ["2020–", "2024"], age: 66.2, low: 64.1, high: 71.2 },
] as const;
export const SCALE = { low: -1.95, year: 4.1 / 80 } as const;
const BAR = 0.66;
export const YEARS_SAID = [
  "Not long ago few people with CF lived to grow up.",
  "Today, in the UK, half of the babies born with CF are predicted to live past 66.",
  "A median is a middle: half live longer than it, and half don't.",
  "It is worked out for a whole group. It says of no one how long that person will live.",
] as const;
export const HUNDRED = 100;
function years({ step: t }: CfBuild): Element[] {
  const y = (age: number): number => SCALE.low + age * SCALE.year;
  const usX = (i: number): number => -6.75 + 0.95 * i;
  const ukX = (i: number): number => -3.05 + 0.95 * i;
  const bar = (
    key: string,
    x: number,
    age: number,
    says: string,
    when: readonly string[],
    fill: string,
    interval?: readonly [number, number],
  ): Element[] =>
    part(key, [
      facets([box(x - BAR / 2, y(0), x + BAR / 2, y(age))], fill, {
        key: "bar",
        ...BEHIND,
      }),
      ...(interval === undefined
        ? []
        : [
            // On the bar it is light, and above it as gray as the words.
            ...[
              { key: "below", v: interval[0], stroke: "#e8f1f6" },
              { key: "above", v: interval[1], stroke: HUE.said },
            ].map(({ key: k, v, stroke }) =>
              lines(
                [
                  [
                    [x, y(age)],
                    [x, y(v)],
                  ],
                  [
                    [x - 0.1, y(v)],
                    [x + 0.1, y(v)],
                  ],
                ],
                0.035,
                { key: k, stroke },
              ),
            ),
          ]),
      word("age", says, [x, y(interval?.[1] ?? age) + 0.12], 0.26),
      ...small("when", when, [x, y(0) - 0.34], "center", 0.24),
    ]);
  const dot = (i: number): readonly [number, number, number] => [
    2.55 + 0.19 * (i % 25),
    1.12 - 0.21 * Math.floor(i / 25),
    0.075,
  ];
  return [
    word(
      "axis",
      "Age that half live past, in years",
      [-7.45, 2.66],
      0.25,
      "left",
    ),
    ...part("inTheUs", [
      ...US.flatMap((u, i) =>
        bar(u.key, usX(i), u.age, u.says, u.when, HUE.us),
      ),
      word("head", "United States", [-7.1, 1.05], 0.27, "left"),
    ]),
    ...part(
      "inTheUk",
      [
        ...UK.flatMap((u, i) =>
          bar(u.key, ukX(i), u.age, u.age.toFixed(1), u.when, HUE.uk, [
            u.low,
            u.high,
          ]),
        ),
        word("head", "United Kingdom", [-3.4, 1.75], 0.27, "left"),
      ],
      comes(t, 1),
    ),
    ...small(
      "whose",
      [
        "US: McBennett and others, 2022. UK: its CF registry's report for 2024,",
        "with 95% intervals. The two are worked out differently.",
      ],
      [-7.45, -3.02],
      "left",
      0.24,
    ),
    ...passage(
      "then",
      "What changed",
      [
        "Care by teams who know CF, antibiotics,",
        "enzymes, richer food, and lately",
        "modulators.",
      ],
      [2.45, 2.62],
    ),
    ...part(
      "hundred",
      [
        dots(
          Array.from({ length: HUNDRED / 2 }, (_, i) => dot(i)),
          HUE.uk,
          { key: "past", ...BEHIND },
        ),
        dots(
          Array.from({ length: HUNDRED / 2 }, (_, i) => dot(i + HUNDRED / 2)),
          HUE.us,
          { key: "notPast", ...BEHIND },
        ),
        ...small(
          "says",
          [
            "Of 100 babies born with CF, 50 would",
            "live past 66 and 50 would not. Some of",
            "those would die decades earlier.",
          ],
          [2.45, 0.02],
        ),
      ],
      comes(t, 2),
    ),
    ...passage(
      "doesNotSay",
      "What it leaves out",
      [
        "It takes today's death rates as lasting, so",
        "better care to come isn't in it. For people",
        "already 30 it is higher. It is likely lower",
        "for those whom modulators don't suit.",
      ],
      [2.45, -1.2],
      comes(t, 3),
    ),
    ...titles("How long people live, then and now", YEARS_SAID[saidAt(t)]!),
  ];
}

// ----- The component ----------------------------------------------------------------------------------------------

const VIEW: Readonly<Record<CfView, (b: CfBuild) => readonly Element[]>> = {
  channel,
  debate,
  lungs,
  body,
  sweat,
  inherited,
  kinds,
  years,
};
const SILHOUETTE: Readonly<Record<CfView, readonly string[]>> = {
  channel: ["working", "few"],
  debate: ["littleLiquid", "tiedMucus", "concentrated"],
  lungs: ["airway"],
  body: ["person"],
  sweat: ["working", "few"],
  inherited: ["oneParent", "otherParent", "eggsAndSperm", "children"],
  kinds: KINDS.map((k) => k.key),
  years: ["inTheUs", "inTheUk"],
};
const INKED = [
  "cells",
  "cell",
  "layer",
  "strand",
  "loose",
  "dense",
  "wall",
  "skin",
  "bar",
  "lobes",
  "leaf",
] as const;
export const drawCf = (b: CfBuild): Element[] => [
  group(
    { key: "fibrosisDrawn", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SILHOUETTE[b.shows], INKED),
  ),
];
export const CF_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function cfAnchors(b: CfBuild): Record<string, Vec> {
  const { step: t } = b;
  switch (b.shows) {
    case "channel":
      return {
        working: [PANEL.left + 0.7, -0.9],
        few: [PANEL.right + 0.7, -0.9],
      };
    case "debate":
      return {
        littleLiquid: [THIRD.xs[0] + 0.5, 0],
        ...(t > 0.6 ? { tiedMucus: [THIRD.xs[1] + 0.5, 0] as Vec } : {}),
        ...(t > 1.6 ? { concentrated: [THIRD.xs[2] + 0.5, 0.2] as Vec } : {}),
      };
    case "lungs":
      return {
        airway: [TUBE.x0 + 0.4, TUBE.y + halfAt(0.05, t) + 0.1],
        ...(t > 2.6 ? { scans: [TUBE.x0 + 1.8, -1.78] as Vec } : {}),
      };
    case "body":
      return Object.fromEntries([
        ["person", [0, 1.7]],
        ...ORGANS.flatMap((o, i): [string, Vec][] =>
          comes(t, i) > 0.3 ? [[o.key, [o.spot[0], o.spot[1]]]] : [],
        ),
      ]) as Record<string, Vec>;
    case "sweat":
      return {
        working: [GLAND.working, 0.35],
        few: [GLAND.few, 0.35],
        ...(t > 2.6 ? { twoWays: [1.0, -2.2] as Vec } : {}),
      };
    case "inherited":
      return {
        oneParent: [PARENT_X[0], 2.3],
        otherParent: [PARENT_X[1], 2.3],
        ...(t > 0.6 ? { eggsAndSperm: [PARENT_X[0] - 0.52, 0.42] as Vec } : {}),
        ...(t > 1.6 ? { children: [CHILD_X[0], -1.25] as Vec } : {}),
      };
    case "kinds":
      return Object.fromEntries(
        KINDS.flatMap((k, i): [string, Vec][] =>
          comes(t, k.from) > 0.3 ? [[k.key, [columnX(i) - 0.9, 0.1]]] : [],
        ),
      );
    default:
      return {
        inTheUs: [-6.75 + 1.9, -1.4],
        ...(t > 0.6 ? { inTheUk: [-3.05, -1.0] as Vec } : {}),
        ...(t > 1.6 ? { hundred: [2.55, 1.12] as Vec } : {}),
      };
  }
}

const IN = (view: string): string => `is drawn with "shows": "${view}"`;
const BOTH = `${IN("channel")}, the default, and in "sweat"`;
const DRAWN: Readonly<Record<string, string>> = {
  few: BOTH,
  littleLiquid: IN("debate"),
  tiedMucus: `${IN("debate")} from step 1`,
  concentrated: `${IN("debate")} from step 2`,
  airway: IN("lungs"),
  scans: `${IN("lungs")} at step 3`,
  person: IN("body"),
  lungs: IN("body"),
  pancreas: `${IN("body")} from step 1`,
  gut: `${IN("body")} from step 2`,
  sweatGlands: `${IN("body")} from step 3`,
  vasDeferens: `${IN("body")} at step 4`,
  twoWays: `${IN("sweat")} at step 3`,
  oneParent: IN("inherited"),
  otherParent: IN("inherited"),
  eggsAndSperm: `${IN("inherited")} from step 1`,
  children: `${IN("inherited")} from step 2`,
  noneMade: `${IN("kinds")} from step 1`,
  lost: `${IN("kinds")} from step 2`,
  shut: `${IN("kinds")} from step 3`,
  narrow: `${IN("kinds")} from step 4`,
  tooFew: `${IN("kinds")} from step 4`,
  inTheUs: IN("years"),
  inTheUk: `${IN("years")} from step 1`,
  hundred: `${IN("years")} from step 2`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "channel" CFTR in an airway's cells, working and with too little of it; "debate" two ideas of how the liquid goes wrong; "lungs" an airway over time; "body" the other organs; "sweat" why the sweat is salty; "inherited" how two carriers pass it on; "kinds" the kinds of change in the gene, and what modulators do; "years" how long people live, then and now. */
  shows: z.enum(CF_VIEWS).default("channel"),
  /** "channel": 0 the doors, 1 chloride and water, 2 mucus, 3 swept or stuck. "debate": 0 too little liquid, 1 mucus that won't come loose, 2 both, 3 whether it is acid. "lungs": 0 mucus, 1 germs, 2 inflammation, 3 damage. "body": 0 the lungs, 1 the pancreas, 2 the gut, 3 the sweat glands, 4 the vas deferens. "sweat": 0 the coil, 1 salt taken back, 2 salt that stays, 3 the two directions. "inherited": 0 two carriers, 1 eggs and sperm, 2 four pairs, 3 what it doesn't tell. "kinds": 0 working, 1 none made, 2 lost on the way, 3 shut, 4 narrow or few, 5 modulators. "years": 0 decades ago, 1 lately, 2 what a median says, 3 what it leaves out. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): CfBuild {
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

export const CysticFibrosis = component({
  describe:
    "Cystic fibrosis: the CFTR channel, thick mucus, the lungs and other organs, salty sweat, how it is inherited, the kinds of gene change, and how long people live.",
  props,
  presets: "asset",
  render: (p: Props) => drawCf(buildOf(p)),
  anchors: (p: Props) => cfAnchors(buildOf(p)),
  bounds: () => CF_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawCf(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
