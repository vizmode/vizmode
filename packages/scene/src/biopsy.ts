/**
 * What happens to a biopsy sample (notebooks/assets.md, "What happens to a
 * biopsy sample"): its way from the pot to the pathologist's report, a
 * slice of it before and after staining, usual tissue beside tissue that
 * looks different, how thin a slice is, and why some samples take longer.
 *
 * There is one tissue, made in micrometers (`tissueOf`), and every field
 * of view is a circle of it, so what is seen closer is the same place,
 * enlarged. A slice and a hair are drawn to one scale (`THIN`).
 */

import { lined, part } from "./cell-draw.ts";
import { dots, facets, rings, soft, strokes, TAU } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { eased } from "./photosynthesis.ts";
import { hashed } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const BIOPSY_VIEWS = [
  "way",
  "slice",
  "compare",
  "thin",
  "wait",
] as const;
export type BiopsyView = (typeof BIOPSY_VIEWS)[number];
/** What each whole count of `step` adds to the way. */
export const STEPS: readonly string[] = [
  "taken, in a preservative",
  "set in wax",
  "sliced",
  "on glass",
  "stained",
  "read",
];
export const STEP_LAST = STEPS.length - 1;

export interface BiopsyBuild {
  readonly shows: BiopsyView;
  readonly step: number;
  readonly stain: number;
  readonly closer: number;
  readonly stack: number;
  readonly more: number;
  readonly outline: string | undefined;
}

const HUE = {
  glass: "#cfe3ea",
  frost: "#a9bfc9",
  edge: "#7d96a3",
  fresh: "#d98f86",
  pale: "#e6dfd6",
  pink: "#eba4bd",
  rose: "#dc7fa3",
  blue: "#5a4a9c",
  wax: "#f2ead2",
  cassette: "#8fb7a3",
  steel: "#9aa6b0",
  liquid: "#cfe6ee",
  lid: "#c98a4b",
  body: "#5f7485",
  paper: "#f6f3ea",
  ink: "#9aa3ab",
  hair: "#7a5a44",
  core: "#93705a",
  gone: "#8d98a3",
} as const;
const SAY = { blue: "#7a68c4", pink: "#cf6590", hair: "#a07a60" } as const;

// ----- The tissue, in micrometers ----------------------------------------------------------------------

/** How far across a field is, and how far across the closer one, in micrometers. */
export const FIELD = { wide: 480, close: 120 } as const;
const SPACING = 112;

export interface Gland {
  readonly at: Vec;
  readonly rim: readonly Vec[];
  readonly hole: readonly Vec[];
  readonly walls: readonly (readonly Vec[])[];
  readonly nuclei: readonly (readonly Vec[])[];
}
export interface Tissue {
  readonly glands: readonly Gland[];
  /** Cells between the glands: `[x, y, r]`. */
  readonly between: readonly (readonly [number, number, number])[];
  readonly fibers: readonly (readonly Vec[])[];
}
const around = (at: Vec, r: (a: number) => number, n: number): Vec[] =>
  Array.from({ length: n }, (_, i): Vec => {
    const a = (i / n) * TAU;
    return [at[0] + r(a) * libm.cos(a), at[1] + r(a) * libm.sin(a)];
  });
function glandAt(at: Vec, id: number, uneven: number): Gland {
  const [p, q] = [hashed(id, 1) * TAU, hashed(id, 2) * TAU];
  const size = 44 * (1 + uneven * 0.3 * (hashed(id, 3) - 0.6));
  const out = (a: number): number =>
    size *
    (1 +
      0.025 * libm.sin(3 * a + p) +
      uneven * (0.13 * libm.sin(2 * a + p) + 0.08 * libm.sin(3 * a + q)));
  const hole = (a: number): number => out(a) * 0.36;
  const n = Math.round((TAU * size) / 11.5);
  const cells = Array.from({ length: n }, (_, i) => ((i + 0.5) / n) * TAU);
  return {
    at,
    rim: around(at, out, 28),
    hole: around(at, hole, 16),
    walls: cells.map((a) => {
      const b = a + Math.PI / n;
      return [0.42, 0.97].map((k): Vec => [
        at[0] + k * out(b) * libm.cos(b),
        at[1] + k * out(b) * libm.sin(b),
      ]);
    }),
    // Each cell's nucleus lies near the gland's outer edge, long the way the cell is.
    nuclei: cells.map((a, i) => {
      const r = out(a) * (0.79 + 0.05 * (hashed(id * 40 + i, 4) - 0.5));
      const [u, v] = [libm.cos(a), libm.sin(a)];
      return Array.from({ length: 10 }, (_, k): Vec => {
        const t = (k / 10) * TAU;
        const [x, y] = [5 * libm.cos(t), 3.2 * libm.sin(t)];
        return [at[0] + (r + x) * u - y * v, at[1] + (r + x) * v + y * u];
      });
    }),
  };
}
/** Tissue with round glands evenly set, or one that looks different: glands uneven, and more small round cells between them. */
export function tissueOf(different: boolean): Tissue {
  const uneven = different ? 1 : 0;
  const reach = FIELD.wide / 2 + 60;
  const glands: Gland[] = [];
  for (let j = -3; j <= 3; j++) {
    for (let i = -3; i <= 3; i++) {
      const id = (j + 8) * 20 + i + 8;
      const loose = 6 + 12 * uneven;
      const [x, y] = [
        (i + (j % 2 === 0 ? 0 : 0.5)) * SPACING + 34,
        j * SPACING * 0.88 + 22,
      ];
      const at: Vec = [
        x + loose * (hashed(id, 5) - 0.5),
        y + loose * (hashed(id, 6) - 0.5),
      ];
      if (Math.hypot(x, y) < reach) {
        glands.push(glandAt(at, id, uneven));
      }
    }
  }
  const step = different ? 11 : 21;
  const n = Math.ceil(FIELD.wide / 2 / step) + 1;
  const between: [number, number, number][] = [];
  for (let j = -n; j <= n; j++) {
    for (let i = -n; i <= n; i++) {
      const id = (j + 60) * 130 + i + 60;
      const [x, y] = [
        (i + 0.7 * (hashed(id, 7) - 0.5)) * step,
        (j + 0.7 * (hashed(id, 8) - 0.5)) * step,
      ];
      const clear = glands.every(
        (g) => Math.hypot(x - g.at[0], y - g.at[1]) > gap(g, x, y) + 5,
      );
      if (clear && Math.hypot(x, y) < FIELD.wide / 2 + 5) {
        between.push([x, y, 2.7 + 0.5 * hashed(id, 9)]);
      }
    }
  }
  const fibers = Array.from({ length: 46 }, (_, i): Vec[] => {
    const [x, y, a] = [
      (hashed(i, 11) - 0.5) * FIELD.wide,
      (hashed(i, 12) - 0.5) * FIELD.wide,
      hashed(i, 13) * TAU,
    ];
    const [u, v] = [26 * libm.cos(a), 26 * libm.sin(a)];
    return [
      [x - u, y - v],
      [x + 0.2 * v, y - 0.2 * u],
      [x + u, y + v],
    ];
  });
  return { glands, between, fibers };
}
/** How far a gland's edge is from its middle, toward a place. */
function gap(g: Gland, x: number, y: number): number {
  const a = libm.atan2(y - g.at[1], x - g.at[0]);
  const n = g.rim.length;
  const [px, py] = g.rim[((Math.round((a / TAU) * n) % n) + n) % n]!;
  return Math.hypot(px - g.at[0], py - g.at[1]);
}
const USUAL = tissueOf(false);
const DIFFERENT = tissueOf(true);

/** The colors of a slice: pale before staining, blue-purple and pink after. */
const dyes = (stain: number) => ({
  ground: mix(HUE.pale, "#f6d3de", stain),
  fiber: mix(mix(HUE.pale, HUE.edge, 0.12), HUE.rose, stain),
  cell: mix(mix(HUE.pale, HUE.edge, 0.05), HUE.pink, stain),
  wall: mix(mix(HUE.pale, HUE.edge, 0.16), HUE.rose, stain),
  nucleus: mix(mix(HUE.pale, HUE.edge, 0.13), HUE.blue, stain),
  hole: mix("#f3f0ea", "#fffafb", stain),
});

interface Round {
  readonly at: Vec;
  readonly r: number;
}
/** What is seen down a microscope: a circle of the tissue, `across` micrometers wide. */
function field(
  key: string,
  t: Tissue,
  seen: Round,
  across: number,
  stain: number,
): Element[] {
  const k = (2 * seen.r) / across;
  const to = ([x, y]: Vec): Vec => [seen.at[0] + k * x, seen.at[1] + k * y];
  const near = (x: number, y: number, r: number): boolean =>
    Math.hypot(x, y) < across / 2 + r;
  const c = dyes(stain);
  const glands = t.glands.filter((g) => near(...g.at, 62));
  const nuclei = glands
    .flatMap((g) => g.nuclei)
    .filter((l) => near(l[0]![0], l[0]![1], 8));
  const between = t.between.filter(([x, y, r]) => near(x, y, r));
  return part(key, [
    dots([[...seen.at, seen.r]], c.ground, { key: "body" }),
    group({ key: "inside", clip: P.circle(seen.at[0], seen.at[1], seen.r) }, [
      strokes(
        t.fibers.filter((l) => near(...l[1]!, 30)).map((l) => l.map(to)),
        c.fiber,
        1.6 * k,
        { opacity: 0.55 },
      ),
      ...part("glands", [
        soft(
          glands.map((g) => g.rim.map(to)),
          c.cell,
        ),
      ]),
      lines(
        glands
          .flatMap((g) => g.walls)
          .filter((l) => near(...l[0]!, 40))
          .map((l) => l.map(to)),
        0.9 * k,
        { stroke: c.wall, opacity: 0.8 },
      ),
      soft(
        glands.map((g) => g.hole.map(to)),
        c.hole,
      ),
      ...part("nuclei", [
        soft(
          nuclei.map((l) => l.map(to)),
          c.nucleus,
        ),
      ]),
      ...part("between", [
        dots(
          between.map(([x, y, r]) => [...to([x, y]), r * k] as const),
          c.nucleus,
        ),
      ]),
    ]),
    rings([around(seen.at, () => seen.r, 32)], HUE.edge, 0.05),
  ]);
}
/** How much of a closer field is seen in the wider one: a circle of its size. */
const spot = (seen: Round): Round => ({
  at: seen.at,
  r: (seen.r * FIELD.close) / FIELD.wide,
});

// ----- The sample, and what holds it -------------------------------------------------------------------

/** The outline of the sample, its longest way about 1; every slice of it has the same. */
export const SAMPLE: readonly Vec[] = around(
  [0, 0],
  (a) =>
    0.5 *
    (1 -
      0.34 * Math.abs(libm.sin(a)) +
      0.06 * libm.sin(3 * a + 1) +
      0.04 * libm.sin(5 * a)),
  24,
);
const sample = (at: Vec, k: number, squash = 1): Vec[] =>
  SAMPLE.map(([x, y]): Vec => [at[0] + k * x, at[1] + k * squash * y]);
/** A slice of it, speckled where its cells are; `other` is another stain's color. */
function slice(
  at: Vec,
  k: number,
  stain: number,
  key: string,
  other?: string,
): Element[] {
  const c =
    other === undefined
      ? dyes(stain)
      : {
          ground: mix(HUE.pale, other, 0.25),
          cell: mix(HUE.pale, other, 0.4),
          nucleus: other,
        };
  const inner = Array.from(
    { length: 40 },
    (_, i): readonly [number, number, number] => {
      const [a, r] = [i * 2.399963, 0.42 * Math.sqrt((i + 0.5) / 40)];
      return [
        at[0] + k * r * libm.cos(a),
        at[1] + 0.68 * k * r * libm.sin(a),
        0.024 * k,
      ];
    },
  );
  return part(key, [
    soft([sample(at, k)], mix(c.ground, c.cell, 0.7), { key: "body" }),
    dots(inner, mix(c.cell, c.nucleus, 0.6)),
  ]);
}
/** A glass slide with a slice on it, lying `w` wide. */
function slide(
  key: string,
  at: Vec,
  w: number,
  stain: number,
  other?: string,
): Element[] {
  const h = 0.34 * w;
  const [x, y] = [at[0] - w / 2, at[1] - h / 2];
  return part(key, [
    facets([box(x, y, x + w, y + h)], HUE.glass, { key: "body" }),
    facets([box(x, y, x + 0.2 * w, y + h)], HUE.frost),
    lines([[...box(x, y, x + w, y + h), [x, y]]], 0.03, { stroke: HUE.edge }),
    ...slice([x + 0.6 * w, at[1]], 0.42 * w, stain, "onIt", other),
  ]);
}

// ----- The way it goes -----------------------------------------------------------------------------------

const CELLS: readonly Vec[] = [
  [-5.1, 1.5],
  [0, 1.5],
  [5.1, 1.5],
  [-5.1, -1.6],
  [0, -1.6],
  [5.1, -1.6],
];
export const WAY: readonly (readonly [string, string])[] = [
  ["1. Taken", "and put in a preservative"],
  ["2. Set in wax", "so it is firm enough to cut"],
  ["3. Sliced", "very thin, with a blade"],
  ["4. Laid on glass", "still nearly colorless"],
  ["5. Stained", "so its cells can be seen"],
  ["6. Read by a pathologist", "who writes to your doctor"],
];
function pot([x, y]: Vec): Element[] {
  const [w, h] = [0.72, 1.15];
  return [
    ...part("preservative", [
      facets([box(x - w, y - 0.75, x + w, y - 0.75 + h)], HUE.liquid, {
        key: "body",
      }),
      lines(
        [
          [
            [x - w, y + 0.62],
            [x - w, y - 0.75],
            [x + w, y - 0.75],
            [x + w, y + 0.62],
          ],
        ],
        0.05,
        { stroke: HUE.edge },
      ),
    ]),
    ...part("lid", [
      facets([box(x - w - 0.08, y + 0.62, x + w + 0.08, y + 0.92)], HUE.lid, {
        key: "body",
      }),
    ]),
    ...part("piece", [
      soft([sample([x, y - 0.4], 0.66)], HUE.fresh, { key: "body" }),
    ]),
  ];
}
const block = ([x, y]: Vec, k: number): Element[] => [
  facets([box(x - k, y - 0.78 * k, x + k, y - 0.5 * k)], HUE.cassette),
  facets(
    [box(x - 0.86 * k, y - 0.5 * k, x + 0.86 * k, y + 0.62 * k)],
    HUE.wax,
    { key: "body" },
  ),
  soft([sample([x, y + 0.06 * k], 0.95 * k)], mix(HUE.fresh, HUE.wax, 0.35)),
  lines(
    [
      [
        ...box(x - 0.86 * k, y - 0.5 * k, x + 0.86 * k, y + 0.62 * k),
        [x - 0.86 * k, y - 0.5 * k],
      ],
    ],
    0.03,
    { stroke: HUE.edge },
  ),
];
/** The block going down past a blade, and the slices coming off it in a ribbon. */
function cutting([x, y]: Vec): Element[] {
  const [w, h] = [0.66, 0.44];
  const ribbon = [0, 1, 2].map((i): Vec => [
    x + 0.02 + i * w,
    y - 0.36 - 0.1 * i,
  ]);
  return [
    ...part("block", block([x - 1.05, y + 0.12], 0.78)),
    ...part("blade", [
      facets(
        [
          [
            [x - 0.36, y + 0.02],
            [x + 0.18, y + 0.95],
            [x + 0.42, y + 0.8],
          ],
        ],
        HUE.steel,
        { key: "body" },
      ),
    ]),
    ...part("slices", [
      facets(
        ribbon.map(([a, b]) => [
          [a - w / 2 + 0.02, b - h / 2 + 0.05],
          [a + w / 2 - 0.02, b - h / 2 - 0.05],
          [a + w / 2 - 0.02, b + h / 2 - 0.05],
          [a - w / 2 + 0.02, b + h / 2 + 0.05],
        ]),
        HUE.wax,
        { key: "body" },
      ),
      soft(
        ribbon.map((p) => sample(p, 0.46)),
        mix(HUE.pale, HUE.fresh, 0.35),
      ),
    ]),
  ];
}
/** A microscope from the side, looked down from the upper left. */
function microscope([x, y]: Vec, k: number): Element[] {
  const at = (a: number, b: number): Vec => [x + k * a, y + k * b];
  return part("scope", [
    soft(
      [
        [
          at(-0.62, -0.8),
          at(0.62, -0.8),
          at(0.66, -0.66),
          at(0.5, -0.58),
          at(-0.5, -0.58),
          at(-0.66, -0.66),
        ],
      ],
      HUE.body,
      { key: "body" },
    ),
    strokes(
      [[at(0.42, -0.62), at(0.62, -0.1), at(0.5, 0.42), at(0.12, 0.62)]],
      HUE.body,
      0.2 * k,
    ),
    lines([[at(-0.42, -0.24), at(0.5, -0.24)]], 0.1 * k, { stroke: HUE.steel }),
    lines([[at(-0.32, 0.92), at(0.02, 0.34)]], 0.24 * k, { stroke: HUE.steel }),
    lines([[at(-0.4, 1.06), at(-0.3, 0.89)]], 0.32 * k, { stroke: HUE.body }),
    lines([[at(0.02, 0.32), at(0.02, 0.02)]], 0.17 * k, { stroke: HUE.body }),
    facets([box(...at(-0.3, -0.18), ...at(0.3, -0.13))], HUE.rose),
  ]);
}
function report([x, y]: Vec, k: number): Element[] {
  const row = (i: number, to: number): Vec[] => [
    [x - 0.32 * k, y + (0.36 - 0.2 * i) * k],
    [x + to * k, y + (0.36 - 0.2 * i) * k],
  ];
  return part("report", [
    facets(
      [box(x - 0.46 * k, y - 0.62 * k, x + 0.46 * k, y + 0.62 * k)],
      HUE.paper,
      { key: "body" },
    ),
    lines(
      [
        [
          ...box(x - 0.46 * k, y - 0.62 * k, x + 0.46 * k, y + 0.62 * k),
          [x - 0.46 * k, y - 0.62 * k],
        ],
      ],
      0.03,
      { stroke: HUE.edge },
    ),
    lines(
      [row(0, 0.05), row(1, 0.32), row(2, 0.28), row(3, 0.32), row(4, 0.12)],
      0.05 * k,
      { stroke: HUE.ink },
    ),
  ]);
}
/** How much of a step is there yet: none until the one before it is told. */
const told = (b: BiopsyBuild, i: number): number =>
  i === 0 ? 1 : eased(b.step, i - 0.7, i - 0.2);
function way(b: BiopsyBuild): Element[] {
  const draw: readonly ((at: Vec) => Element[])[] = [
    pot,
    (at) => part("waxBlock", block(at, 0.98)),
    cutting,
    (at) => slide("unstained", at, 2.9, 0),
    (at) => slide("stained", at, 2.9, 1),
    ([x, y]) => [
      ...microscope([x - 0.55, y - 0.05], 0.86),
      ...report([x + 0.95, y - 0.12], 0.98),
    ],
  ];
  return CELLS.flatMap(([x, y], i) => {
    const there = told(b, i);
    const [one, two] = WAY[i]!;
    return part(
      `step${i + 1}`,
      [
        ...draw[i]!([x, y + 0.35]),
        word("name", one, [x, y - 0.85], 0.32, "center"),
        word("too", two, [x, y - 1.2], 0.25, "center"),
        ...(i % 3 === 0
          ? []
          : [
              lines(
                [
                  [
                    [x - 2.95, y + 0.35],
                    [x - 2.25, y + 0.35],
                  ],
                  [
                    [x - 2.43, y + 0.49],
                    [x - 2.25, y + 0.35],
                    [x - 2.43, y + 0.21],
                  ],
                ],
                0.045,
                { stroke: HUE.gone },
              ),
            ]),
      ],
      there,
    );
  });
}

// ----- A slice, before and after, at two magnifications ------------------------------------------------

const LOW: Round = { at: [-1.35, -0.15], r: 2.15 };
const HIGH: Round = { at: [4.95, -0.15], r: 2.15 };
const FROM: Vec = [-5.8, 0.35];
const link = (from: Round, to: Round): Element =>
  lines(
    [
      [
        [from.at[0], from.at[1] + from.r],
        [to.at[0], to.at[1] + to.r],
      ],
      [
        [from.at[0], from.at[1] - from.r],
        [to.at[0], to.at[1] - to.r],
      ],
    ],
    0.022,
    { stroke: HUE.gone, opacity: 0.8 },
  );
const ringOf = (r: Round): Element =>
  rings([around(r.at, () => r.r, 20)], "#3b4650", 0.045);
/** How many times closer the second field is. */
export const CLOSER = FIELD.wide / FIELD.close;
function sliced(b: BiopsyBuild): Element[] {
  const on: Round = { at: [FROM[0] + 0.27, FROM[1]], r: 0.1 };
  return [
    ...slide("slide", FROM, 2.8, b.stain),
    word(
      "slideSaid",
      "a slice on glass",
      [FROM[0], FROM[1] - 0.85],
      0.26,
      "center",
    ),
    // Each lead goes behind the field it leads to.
    ...part("whereSeen", [ringOf(on), link(on, LOW)]),
    ...field("seen", USUAL, LOW, FIELD.wide, b.stain),
    ...part("whereCloser", [ringOf(spot(LOW)), link(spot(LOW), HIGH)]),
    ...field("closer", USUAL, HIGH, FIELD.close, b.stain),
    word(
      "seenSaid",
      "under the microscope",
      [LOW.at[0], -2.65],
      0.26,
      "center",
    ),
    word(
      "closerSaid",
      `the same place, ${CLOSER} times closer`,
      [HIGH.at[0], -2.65],
      0.26,
      "center",
    ),
    ...(b.stain >= 0.05
      ? [
          word(
            "blueSaid",
            "blue-purple: the nucleus of each cell",
            [-7.45, -3.2],
            0.27,
            "left",
            SAY.blue,
          ),
          word(
            "pinkSaid",
            "pink: the rest of the cell, and what lies between cells",
            [-1.3, -3.2],
            0.27,
            "left",
            SAY.pink,
          ),
        ]
      : []),
  ];
}

// ----- Usual tissue beside tissue that looks different ---------------------------------------------------

const LEFT: Round = { at: [-4.6, -0.05], r: 2.35 };
const RIGHT: Round = { at: [0.9, -0.05], r: 2.35 };
/** How far across the field is, on the way from the wide one to the close. */
export const acrossAt = (closer: number): number =>
  FIELD.wide / (1 + (CLOSER - 1) * closer);
function compared(b: BiopsyBuild): Element[] {
  const across = acrossAt(b.closer);
  return [
    ...field("usual", USUAL, LEFT, across, 1),
    ...field("different", DIFFERENT, RIGHT, across, 1),
    word("usualSaid", "usual tissue", [LEFT.at[0], -2.85], 0.3, "center"),
    word(
      "differentSaid",
      "tissue that looks different",
      [RIGHT.at[0], -2.85],
      0.3,
      "center",
    ),
    ...(b.closer > 0.95
      ? [
          word(
            "closeSaid",
            `the same places, ${CLOSER} times closer`,
            [(LEFT.at[0] + RIGHT.at[0]) / 2, -3.25],
            0.26,
            "center",
          ),
        ]
      : []),
    ...[
      "On the right the glands,",
      "the rings of cells, are",
      "uneven, and there are more",
      "small cells between them.",
    ].map((s, i) => word(`what${i}`, s, [3.75, 1.75 - 0.37 * i], 0.27, "left")),
    ...[
      "Tissue can look different",
      "for many reasons. A",
      "pathologist works out which,",
      "with the rest of what is",
      "known about the person.",
    ].map((s, i) => word(`why${i}`, s, [3.75, -0.15 - 0.37 * i], 0.27, "left")),
  ];
}

// ----- How thin a slice is -----------------------------------------------------------------------------

/** Both to one scale, in micrometers: a slice, and a hair from a person's head, cut across. `k` is how much of the drawing a micrometer is. */
export const THIN = { slice: 4, hair: 80, k: 0.058 } as const;
export const STACK_LAST = THIN.hair / THIN.slice;
const HAIR: Round = { at: [-4.2, -0.4], r: (THIN.hair * THIN.k) / 2 };
const PILE = { x0: -0.6, x1: 3.0, y: HAIR.at[1] - HAIR.r } as const;
function thin(b: BiopsyBuild): Element[] {
  const n = Math.floor(b.stack + 1e-9);
  const tall = THIN.slice * THIN.k;
  const top = PILE.y + n * tall;
  const gap = 0.018;
  return [
    ...part("hair", [
      dots([[...HAIR.at, HAIR.r]], HUE.hair, { key: "body" }),
      dots([[...HAIR.at, HAIR.r * 0.88]], HUE.core),
      dots([[...HAIR.at, HAIR.r * 0.16]], HUE.hair),
    ]),
    ...part("slices", [
      facets(
        Array.from({ length: n }, (_, i) =>
          box(
            PILE.x0,
            PILE.y + i * tall + gap / 2,
            PILE.x1,
            PILE.y + (i + 1) * tall - gap / 2,
          ),
        ),
        HUE.pink,
        { key: "body" },
      ),
    ]),
    lines(
      [
        [
          [HAIR.at[0], PILE.y],
          [PILE.x1 + 0.35, PILE.y],
        ],
        [
          [HAIR.at[0], PILE.y + 2 * HAIR.r],
          [PILE.x1 + 0.35, PILE.y + 2 * HAIR.r],
        ],
      ],
      0.022,
      { stroke: HUE.gone, dash: [0.09, 0.07] },
    ),
    word(
      "hairSaid",
      "a hair, cut across",
      [HAIR.at[0], PILE.y - 0.4],
      0.28,
      "center",
      SAY.hair,
    ),
    word(
      "sliceSaid",
      n === 1 ? "one slice" : `${n} slices, one on another`,
      [(PILE.x0 + PILE.x1) / 2, PILE.y - 0.4],
      0.28,
      "center",
      SAY.pink,
    ),
    word("scaleSaid", "drawn to one scale", [-7.45, 2.45], 0.26, "left"),
    lines(
      [
        [
          [PILE.x1 + 0.12, top - tall / 2],
          [PILE.x1 + 0.5, top - tall / 2],
        ],
      ],
      0.022,
      { stroke: HUE.gone },
    ),
    ...[`one slice: about ${THIN.slice} thousandths`, "of a millimeter"].map(
      (s, i) =>
        word(
          `thick${i}`,
          s,
          [PILE.x1 + 0.6, top - tall / 2 - 0.36 * i],
          0.27,
          "left",
          SAY.pink,
        ),
    ),
  ];
}

// ----- How long it may take ------------------------------------------------------------------------------

/** More of the same stain, then two others. */
const OTHERS: readonly (string | undefined)[] = [
  undefined,
  "#8a5a2c",
  "#2f7f8c",
];
function wait(b: BiopsyBuild): Element[] {
  const more = eased(b.more, 0.1, 0.9);
  const [y, low] = [1.15, -1.55];
  const arrow = (from: Vec, to: Vec, up = false): Element =>
    lines(
      [
        [from, to],
        up
          ? [[to[0] - 0.15, to[1] - 0.2], to, [to[0] + 0.15, to[1] - 0.2]]
          : [[to[0] - 0.2, to[1] + 0.15], to, [to[0] - 0.2, to[1] - 0.15]],
      ],
      0.05,
      { stroke: HUE.gone },
    );
  return [
    ...slide("stained", [-6, y], 2.3, 1),
    arrow([-4.65, y], [-3.75, y]),
    ...microscope([-2.75, y - 0.05], 0.86),
    arrow([-1.75, y], [0.25, y]),
    ...report([1.15, y], 1.15),
    word("slideSaid", "ready to read", [-6, y - 1.15], 0.26, "center"),
    word("firstSaid", "the first look", [-2.75, y - 1.15], 0.26, "center"),
    word("reportSaid", "the report", [1.15, y - 1.15], 0.26, "center"),
    ...part(
      "moreTests",
      [
        lines(
          [
            [
              [-2.75, y - 1.4],
              [-2.75, low - 0.05],
            ],
          ],
          0.05,
          { stroke: HUE.gone },
        ),
        arrow([-2.75, low - 0.05], [-2.15, low - 0.05]),
        ...OTHERS.flatMap((hue, i) =>
          slide(
            `again${i + 1}`,
            [-1.15 + 0.3 * i, low + 0.3 - 0.36 * i],
            1.7,
            1,
            hue,
          ),
        ),
        arrow([0.55, low - 0.05], [1.15, low - 0.05]),
        arrow([1.15, low - 0.05], [1.15, y - 1.4], true),
        word(
          "moreSaid",
          "some need more slices, other stains or other tests",
          [-2.75, low - 1.3],
          0.26,
          "left",
        ),
      ],
      more,
    ),
    ...[
      "The NHS says results can",
      "take a few weeks or more,",
      "and that it varies between",
      "hospitals, and with why",
      "the biopsy was needed.",
    ].map((s, i) => word(`nhs${i}`, s, [3.15, 1.75 - 0.38 * i], 0.28, "left")),
    ...["Ask the care team when", "to expect yours."].map((s, i) =>
      word(`ask${i}`, s, [3.15, -0.55 - 0.38 * i], 0.28, "left"),
    ),
  ];
}

// ----- The words -----------------------------------------------------------------------------------------

function said(b: BiopsyBuild): readonly [string, string] {
  if (b.shows === "way") {
    return [
      "A small piece of tissue is taken, so its cells can be looked at",
      "Much of the work is getting it ready to be seen, which normally takes several days.",
    ];
  }
  if (b.shows === "slice") {
    return b.stain < 0.05
      ? [
          "Before it is stained, there is little to see",
          "A slice this thin is nearly colorless.",
        ]
      : [
          b.stain < 0.95
            ? "As the dyes go in, its cells begin to show"
            : "Stained, its cells can be seen",
          "Two dyes are most often used, and each colors different parts.",
        ];
  }
  if (b.shows === "compare") {
    return [
      "What a pathologist looks for: the cells, and how they are arranged",
      "An example, drawn. A picture like this can't tell anyone their own result.",
    ];
  }
  if (b.shows === "thin") {
    const n = Math.floor(b.stack + 1e-9);
    return [
      "A slice is far thinner than a hair",
      n === STACK_LAST
        ? `It takes ${STACK_LAST} of them to be as thick as this one. Hairs differ.`
        : "Thin enough for light to shine through.",
    ];
  }
  return [
    "Some samples take longer than others",
    "A longer wait doesn't mean bad news.",
  ];
}
const words = (b: BiopsyBuild): Element[] => {
  const [one, two] = said(b);
  return [
    word("title", one, [-7.45, 3.85], 0.44, "left"),
    word("titleToo", two, [-7.45, 3.35], 0.31, "left"),
  ];
};

const VIEW: Readonly<Record<BiopsyView, (b: BiopsyBuild) => Element[]>> = {
  way,
  slice: sliced,
  compare: compared,
  thin,
  wait,
};
export const drawBiopsy = (b: BiopsyBuild): Element[] => [
  group(
    { key: "biopsy", trueColor: true, scaleWidth: true },
    lined(
      [...VIEW[b.shows](b), ...words(b)],
      b.outline,
      [
        ...STEPS.map((_, i) => `step${i + 1}`),
        "slide",
        "seen",
        "closer",
        "usual",
        "different",
        "hair",
        "slices",
        "stained",
        "scope",
        "report",
        "moreTests",
      ],
      ["body"],
    ),
  ),
];
export const BIOPSY_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function biopsyAnchors(b: BiopsyBuild): Record<string, Vec> {
  const here = drawnKeys(drawBiopsy({ ...b, outline: undefined }));
  const up = (i: number, x = 0, y = 0): Vec => [
    CELLS[i]![0] + x,
    CELLS[i]![1] + 0.35 + y,
  ];
  const all: Record<BiopsyView, Record<string, Vec>> = {
    way: {
      piece: up(0, 0, -0.4),
      preservative: up(0, 0.5, 0.1),
      waxBlock: up(1, 0.6, 0.4),
      blade: up(2, 0.15, 0.6),
      slices: up(2, 0.7, -0.45),
      unstained: up(3, 0.3),
      stained: up(4, 0.3),
      scope: up(5, -0.5, 0.3),
      report: up(5, 0.95),
    },
    slice: {
      slide: FROM,
      seen: [LOW.at[0], LOW.at[1] + 1.4],
      closer: [HIGH.at[0], HIGH.at[1] + 1.4],
      nuclei: HIGH.at,
      whereCloser: [LOW.at[0] + spot(LOW).r, LOW.at[1]],
    },
    compare: { usual: LEFT.at, different: RIGHT.at },
    thin: { hair: HAIR.at, slices: [0.5, PILE.y + 0.1] },
    wait: {
      stained: [-6, 1.15],
      scope: [-2.75, 1.4],
      report: [1.15, 1.15],
      moreTests: [-0.85, -1.6],
    },
  };
  return Object.fromEntries(
    Object.entries(all[b.shows]).filter(([k]) => here.has(k)),
  );
}

const IN = (shows: BiopsyView, when = ""): string =>
  `is drawn with "shows": "${shows}"${when}`;
const DRAWN: Readonly<Record<string, string>> = {
  piece: IN("way"),
  preservative: IN("way"),
  waxBlock: IN("way", ', from "step" 1'),
  blade: IN("way", ', from "step" 2'),
  slices: `${IN("way", ', from "step" 2')}, or "thin"`,
  unstained: IN("way", ', from "step" 3'),
  stained: `${IN("way", ', from "step" 4')}, or "wait"`,
  scope: `${IN("way", ', at "step" 5')}, or "wait"`,
  report: `${IN("way", ', at "step" 5')}, or "wait"`,
  slide: IN("slice"),
  seen: IN("slice"),
  closer: IN("slice"),
  whereSeen: IN("slice"),
  whereCloser: IN("slice"),
  nuclei: `${IN("slice")} or "compare"`,
  glands: `${IN("slice")} or "compare"`,
  usual: IN("compare"),
  different: IN("compare"),
  hair: IN("thin"),
  moreTests: IN("wait", ', from "more" 0.5'),
};

const props = z.object({
  asset: z.string().optional(),
  /** "way" what is done to it, step by step; "slice" one slice, before and after staining; "compare" usual tissue beside tissue that looks different; "thin" a slice beside a hair; "wait" why some take longer. */
  shows: z.enum(BIOPSY_VIEWS).default("way"),
  /** "way": 0 taken, 1 set in wax, 2 sliced, 3 on glass, 4 stained, 5 read. */
  step: z.number().default(STEP_LAST),
  /** "slice": 0 before staining, 1 stained. */
  stain: z.number().default(1),
  /** "compare": 0 a wide field, 1 the same places closer. */
  closer: z.number().default(0),
  /** "thin": how many slices lie one on another, from 1. */
  stack: z.number().default(STACK_LAST),
  /** "wait": 0 the first look and the report, 1 more tests too. */
  more: z.number().default(1),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): BiopsyBuild {
  const ranges = [
    ["step", 0, STEP_LAST, STEPS[0], STEPS.at(-1)],
    ["stain", 0, 1, "not stained", "stained"],
    ["closer", 0, 1, "a wide field", "a close one"],
    ["stack", 1, STACK_LAST, "one slice", "as many as a hair is thick"],
    ["more", 0, 1, "no more tests", "more tests"],
  ] as const;
  for (const [key, first, last, from, to] of ranges) {
    if (p[key] < first || p[key] > last) {
      throw new RenderError(
        `"${key}" goes from ${first}, ${from}, to ${last}, ${to}, and not ${p[key]}`,
        key,
      );
    }
  }
  return {
    shows: p.shows,
    step: p.step,
    stain: p.stain,
    closer: p.closer,
    stack: p.stack,
    more: p.more,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

export const Biopsy = component({
  describe:
    "What happens to a biopsy sample: preserved, set in wax, sliced, stained and read under a microscope; how thin a slice is, how tissue looks, and why some samples take longer.",
  props,
  presets: "asset",
  render: (p: Props) => drawBiopsy(buildOf(p)),
  anchors: (p: Props) => biopsyAnchors(buildOf(p)),
  bounds: () => BIOPSY_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawBiopsy({ ...p, outline: undefined }));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
