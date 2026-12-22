/**
 * The nitrogen cycle: a coast cut open, air mostly nitrogen that no
 * plant can use, and the bacteria that take it out of the air, turn it
 * over in the soil and put it back, each under a lens, with arrows as wide
 * as what moves in a year (notebooks/assets.md, "the cycles of matter").
 * "course" counts the steps, up to 5 as they were before people made
 * fertilizer, and at 6 as they are now.
 */

import { silhouetteOf } from "./anatomy.ts";
import { lined, part } from "./cell-draw.ts";
import { TAU, dots, facets, soft, strokes } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import {
  HUES,
  KEY_AT,
  PANEL,
  SEA,
  TOP,
  W,
  amount,
  atom,
  cow,
  flow,
  onArrow,
  upright,
  groundAt,
  grown,
  lens,
  merged,
  n2,
  nh4,
  no3,
  place,
  reading,
  rods,
  rotters,
  tuft,
  type Way,
} from "./cycle-place.ts";
import { box } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { lerp, window } from "./kit.ts";
import * as libm from "./libm.ts";
import { hashed, oval } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

// ----- What is known ---------------------------------------------------------------------------

/**
 * What moves in a year, in millions of tonnes of nitrogen: without people,
 * and what they add. On land without people, from Vitousek and others
 * (2013): 58 fixed and 5 by lightning, 50 back to the air from soils and
 * wet ground, 15 to the sea. Now, from IPCC 2013, table 6.9: 60 fixed by
 * crops, 124 by industry, 109 back to the air from land, 45 to the sea,
 * 160 fixed at sea. What plants take up is Peng and others' (2023).
 */
export const FLOWS = {
  fixation: [58, 60],
  lightning: [5, 0],
  fixationAtSea: [160, 0],
  recycling: [950, 0],
  denitrification: [50, 59],
  runoff: [15, 30],
  industry: [0, 124],
  fertilizer: [0, 100],
} as const;
export type FlowName = keyof typeof FLOWS;
/** What goes back to the air from the sea: how little and how much it may be. */
export const FROM_SEA = [100, 400] as const;

/** How wide an arrow is for a million tonnes a year. */
export const SCALE = 0.00063;
export const LAST = 6;

const now = (c: number): number => window(c, 5.3, 5.95);
const there = (c: number, at: number): number => window(c, at - 0.85, at - 0.1);
const said = (name: FlowName, c: number): string =>
  `${Math.round(FLOWS[name][0] + FLOWS[name][1] * now(c))}`;

// ----- Where things are ----------------------------------------------------------------------------

const PLANT = -1.9;
const POND = 1.75;
const WORKS = 0.84;
const FIXERS = { at: [-0.12, -1.18] as Vec, r: 0.56 };
/** How deep the soil is drawn: every step on land goes on in it, none in rock. */
const SOIL = 2.78;
const ROTTERS = { at: [-5.3, -1.22] as Vec, r: 0.56 };
const NITRIFIERS = { at: [-3.3, -2.0] as Vec, r: 0.56 };
const DENITRIFIERS = { at: [POND + 0.02, -1.5] as Vec, r: 0.56 };
const NODULE: Vec = [-1.02, -0.52];

/** The loop of what is used again, from what falls on the ground to a root. */
const LOOP: readonly Vec[] = [
  [-5.62, -0.1],
  [-5.55, -0.92],
  [-4.9, -1.8],
  [-3.5, -2.1],
  [-2.45, -1.72],
  [-2.02, -0.86],
];

/** The air's nitrogen, clear of what is drawn on the sky. */
const AIR: readonly (readonly [number, number, number])[] = (() => {
  const busy: readonly (readonly [number, number, number, number])[] = [
    [-6.4, 2.3, -4.3, 3.65],
    [-6.3, 0, -4.7, 2.5],
    [-5.6, 0, -2.6, 1.55],
    [-2.95, 0, -0.98, 2],
    [-1.05, 0, -0.35, 3.65],
    [0.6, 0, 1.4, 3.65],
    [-0.6, 0, 1.4, 1.75],
    [1.45, -0.2, 2.1, 3.65],
    [3.2, -0.2, 3.95, 3.65],
    [4.7, -0.2, 5.5, 3.65],
    [4.1, 3.05, 6.1, 3.65],
  ];
  const out: [number, number, number][] = [];
  for (let i = 0; i < 700 && out.length < 34; i++) {
    const x = lerp(-6.2, 6.2, (i * 0.618034 + 0.2) % 1);
    const y = lerp(0.55, 3.42, (i * 0.754878 + 0.4) % 1);
    if (
      busy.every(([a, b, c, d]) => x < a || x > c || y < b || y > d) &&
      out.every(([u, v]) => Math.hypot(u - x, v - y) > 0.42)
    ) {
      out.push([x, y, TAU * hashed(i, 3)]);
    }
  }
  return out;
})();

// ----- The bean plant ------------------------------------------------------------------------------

const STALK: readonly Vec[] = [
  [PLANT, 0],
  [PLANT + 0.05, 0.55],
  [PLANT - 0.04, 1.1],
  [PLANT + 0.03, 1.62],
];
/** Each leaf: where its stalk leaves the stem, and where its three leaflets meet. */
const LEAVES: readonly (readonly [Vec, Vec, number])[] = [
  [[PLANT + 0.03, 0.34], [PLANT - 0.52, 0.52], 0.95],
  [[PLANT + 0.05, 0.52], [PLANT + 0.5, 0.74], 1],
  [[PLANT, 0.82], [PLANT - 0.5, 1.06], 1],
  [[PLANT - 0.04, 1.05], [PLANT + 0.42, 1.3], 0.92],
  [[PLANT - 0.02, 1.3], [PLANT - 0.32, 1.56], 0.8],
  [[PLANT + 0.03, 1.6], [PLANT + 0.12, 1.74], 0.72],
];
const leaflet = (p: Vec, a: number, k: number): Vec[] =>
  (
    [
      [0, 0],
      [0.1, 0.09],
      [0.22, 0.085],
      [0.34, 0],
      [0.22, -0.085],
      [0.1, -0.09],
    ] as const
  ).map(([x, y]): Vec => [
    p[0] + k * (x * libm.cos(a) - y * libm.sin(a)),
    p[1] + k * (x * libm.sin(a) + y * libm.cos(a)),
  ]);
const ROOTS: readonly (readonly Vec[])[] = [
  [
    [PLANT, 0.02],
    [PLANT + 0.03, -0.45],
    [PLANT - 0.03, -0.95],
    [PLANT + 0.05, -1.35],
  ],
  [
    [PLANT + 0.02, -0.18],
    [PLANT + 0.42, -0.36],
    [NODULE[0] - 0.02, NODULE[1] + 0.02],
    [PLANT + 1.15, -0.72],
  ],
  [
    [PLANT, -0.24],
    [PLANT - 0.36, -0.42],
    [PLANT - 0.66, -0.78],
  ],
  [
    [PLANT, -0.6],
    [PLANT + 0.34, -0.86],
    [PLANT + 0.6, -1.24],
  ],
];
const NODULES: readonly (readonly [number, number, number])[] = [
  [...NODULE, 0.085],
  [PLANT + 0.44, -0.43, 0.075],
  [PLANT + 0.62, -0.37, 0.065],
  [PLANT + 0.25, -0.25, 0.06],
  [PLANT - 0.3, -0.33, 0.07],
  [PLANT - 0.5, -0.64, 0.065],
  [PLANT + 0.36, -0.95, 0.065],
  [PLANT + 0.03, -0.5, 0.07],
];

function bean(): Element[] {
  const side = (m: Vec, s: Vec): number => libm.atan2(m[1] - s[1], m[0] - s[0]);
  return [
    ...part("roots", [strokes(ROOTS, "#d6b67e", 0.055, { key: "threads" })]),
    ...part("nodules", [
      dots(NODULES, "#d98a86", { key: "knobs" }),
      dots(
        NODULES.map(
          ([x, y, r]) => [x - 0.25 * r, y + 0.28 * r, 0.42 * r] as const,
        ),
        "#efb6ae",
      ),
    ]),
    ...part("bean", [
      strokes(
        [STALK, ...LEAVES.map(([s, m]): Vec[] => [s, m])],
        "#5b8f3e",
        0.05,
        { key: "stalks" },
      ),
      ...LEAVES.flatMap(([s, m, k], i) => {
        const a = side(m, s);
        const three = [
          leaflet(m, a, 1.1 * k),
          leaflet(m, a + 1.35, k),
          leaflet(m, a - 1.35, k),
        ];
        return [
          soft(three, i % 2 === 0 ? "#4d8f3c" : "#5ba046"),
          strokes(
            three.map((l): Vec[] => [
              l[0]!,
              [lerp(l[0]![0], l[3]![0], 0.85), lerp(l[0]![1], l[3]![1], 0.85)],
            ]),
            "#8cc46c",
            0.013,
          ),
        ];
      }),
      soft(
        [
          [PLANT + 0.13, 0.22, -1.25],
          [PLANT - 0.15, 0.62, -1.9],
          [PLANT + 0.14, 0.86, -1.2],
        ].map(([x, y, a]) => oval([x!, y!], 0.17, 0.042, 14, a)),
        "#a9cb62",
        { key: "pods" },
      ),
    ]),
  ];
}

// ----- The lenses ----------------------------------------------------------------------------------------

type Set = readonly (readonly [number, number, number])[];
const each = (all: Set, draw: (p: Vec, turn: number) => Element[]): Element[] =>
  merged(all.flatMap(([x, y, a]) => draw([x, y], a)));

/** A nodule's cell, packed with bacteria that fix nitrogen. */
const fixers = (): Element[] => [
  soft([oval([0.1, -0.01], 0.38, 0.37, 20)], "#eab3aa", { key: "cell" }),
  ...rods(
    [
      [-0.12, 0.18, 0.5],
      [0.12, 0.26, -0.3],
      [0.3, 0.06, 1.2],
      [0.02, 0.02, 0.1],
      [-0.15, -0.12, -0.8],
      [0.08, -0.24, 0.35],
      [0.3, -0.2, -0.6],
    ],
    0.24,
    0.1,
    "#a8485a",
    "#d98791",
  ),
  ...each(
    [
      [-0.34, 0.27, 0.4],
      [-0.41, 0.02, 1.4],
    ],
    n2(0.045),
  ),
  ...each(
    [
      [-0.32, -0.28, 0],
      [-0.05, -0.41, 0.6],
    ],
    nh4(0.045),
  ),
];
/** Bacteria that turn ammonium to nitrate. */
const nitrifiers = (): Element[] => [
  ...rods(
    [
      [-0.12, 0.2, 0.3],
      [0.14, 0, -0.2],
      [-0.16, -0.18, 0.1],
    ],
    0.34,
    0.17,
    "#3f7f9c",
    "#8dc3d6",
  ),
  ...each(
    [
      [-0.42, 0.12, 0.3],
      [-0.4, -0.06, 1.1],
      [-0.24, 0.36, 0.7],
    ],
    nh4(0.048),
  ),
  ...each(
    [
      [0.42, 0.1, 0.2],
      [0.36, -0.22, 1],
      [0.12, -0.38, 0.5],
      [0.26, 0.32, 1.6],
    ],
    no3(0.045),
  ),
];
/** Bacteria in wet ground without air, which turn nitrate to nitrogen gas. */
const denitrifiers = (): Element[] => [
  facets([box(-0.6, -0.6, 0.6, 0.6)], "#b9d3dc", { key: "water" }),
  ...rods(
    [
      [-0.12, 0.02, 0.5],
      [0.18, 0.1, -0.4],
      [0.04, -0.22, 0.1],
    ],
    0.32,
    0.13,
    "#7d5c9c",
    "#b9a0cf",
  ),
  ...each(
    [
      [-0.42, -0.08, 0.2],
      [-0.32, -0.3, 1],
      [0.24, -0.35, 0.5],
    ],
    no3(0.045),
  ),
  ...each(
    [
      [-0.2, 0.36, 0.9],
      [0.1, 0.42, 0.1],
      [0.34, 0.27, 1.9],
    ],
    n2(0.05),
  ),
];

// ----- What people build -----------------------------------------------------------------------------

function works(c: number): Element[] {
  const y = groundAt(WORKS);
  const at = (x0: number, y0: number, x1: number, y1: number): Vec[] =>
    box(WORKS + x0, y + y0, WORKS + x1, y + y1);
  return part(
    "factory",
    [
      facets([at(-0.36, -0.02, 0.02, 0.36)], "#8b979e", { key: "hall" }),
      facets([at(-0.38, 0.36, 0.04, 0.42)], "#6c777e", { key: "roof" }),
      facets(
        [-0.27, -0.17, -0.07].map((x) => at(x - 0.032, 0.14, x + 0.032, 0.25)),
        "#f1d78c",
        { key: "windows" },
      ),
      // The tall vessel where nitrogen and hydrogen are pressed together.
      facets(
        [at(0.08, -0.02, 0.12, 0.16), at(0.24, -0.02, 0.28, 0.16)],
        "#4a545b",
        {
          key: "feet",
        },
      ),
      soft([oval([WORKS + 0.18, y + 0.57], 0.115, 0.47, 24)], "#d9dde0", {
        key: "vessel",
      }),
      facets(
        [0.28, 0.55, 0.82].map((h) => at(0.07, h, 0.29, h + 0.03)),
        "#99a4ab",
        { key: "hoops" },
      ),
    ],
    window(c, 5.02, 5.25),
  );
}

// ----- The picture ------------------------------------------------------------------------------------

const cloud = (): Element =>
  soft(
    [
      oval([-5.95, 2.86], 0.42, 0.25, 16),
      oval([-5.55, 3.02], 0.46, 0.33, 18),
      oval([-5.12, 2.88], 0.42, 0.26, 16),
      oval([-5.53, 2.76], 0.72, 0.2, 18),
    ],
    "#7f8c98",
    { key: "cloud" },
  );
const BOLT: readonly Vec[] = [
  [-5.32, 2.64],
  [-5.52, 2.1],
  [-5.34, 2.14],
  [-5.5, 1.62],
  [-5.08, 2.28],
  [-5.27, 2.25],
  [-5.12, 2.64],
];

const LITTER = Array.from({ length: 8 }, (_, i): readonly [number, number] => [
  -2.95 + 0.27 * i + 0.09 * hashed(i, 21),
  hashed(i, 23),
]);

/** Where each arrow runs, and how far along it has come. */
const waysAt = (c: number) =>
  ({
    recycling: {
      // What falls goes to the first lens by count 3, and on to a root by 4.
      along: LOOP,
      there: 0.42 * there(c, 3) + 0.58 * there(c, 4),
    },
    eating: {
      along: [
        [-2.56, 1.2],
        [-2.9, 1.42],
        [-3.35, 1.34],
        [-3.56, 1.08],
      ],
      there: there(c, 2),
    },
    leaching: {
      along: [
        [-2.72, -2.2],
        [-0.9, -2.36],
        [0.6, -2.1],
        [1.28, -1.74],
      ],
      there: window(c, 4.1, 4.5),
    },
    fixation: {
      along: [
        [-0.7, 3.08],
        [-0.72, 1.6],
        [-0.8, 0.3],
        [NODULE[0] + 0.06, NODULE[1] + 0.08],
      ],
      there: there(c, 1),
    },
    fixationAtSea: { along: upright(3.58, 3.08, -0.38), there: there(c, 1) },
    denitrification: { along: upright(POND, 0.02, 3.08), there: there(c, 5) },
    runoff: {
      along: [
        [POND + 0.3, -0.32],
        [2.5, -0.62],
        [3.02, -0.66],
      ],
      there: there(c, 5),
    },
    industry: {
      along: upright(WORKS + 0.18, 3.08, 1.1),
      there: window(c, 5.35, 5.95),
    },
    fertilizer: {
      along: [
        [WORKS - 0.2, 0.46],
        [WORKS - 0.32, 1.2],
        [WORKS - 0.66, 1.42],
        [0.02, 1.02],
      ],
      there: window(c, 5.35, 5.95),
    },
  }) satisfies Record<string, Way>;

function scene(c: number): Element[] {
  const people = now(c);
  const wide = (name: FlowName): { width: number; people: number } => ({
    width: SCALE * FLOWS[name][0],
    people: SCALE * FLOWS[name][1] * people,
  });
  const gas = n2(0.036);
  const ways = waysAt(c);
  const fixed = ways.fixation.there;
  const back = ways.runoff.there;
  const up = ways.industry.there;
  const looped = ways.recycling.there;
  const used = (p: Vec, turn: number): Element[] =>
    p[0] < -4.6 && p[1] > -1.5
      ? atom(HUES.N, 0.04)(p)
      : p[0] < -3.3
        ? nh4(0.038)(p, turn)
        : no3(0.036)(p, turn);
  return [
    group({ key: "scene", clip: PANEL }, [
      ...place({ soil: SOIL, sunny: false }),
      ...part("airNitrogen", [
        group({ key: "molecules" }, each(AIR, n2(0.052))),
      ]),
      ...part("storm", [cloud()]),
      ...(fixed > 0.02
        ? part("lightning", [
            facets([BOLT], "#ffdf5a", { key: "bolt" }),
            ...flow({
              key: "rain",
              along: upright(-5.94, 2.52, 0.16),
              width: 0,
              there: fixed,
              course: c,
              unsized: true,
            }),
          ])
        : []),
      ...part("marsh", [
        soft(
          [
            [
              [POND - 0.5, 0.02],
              [POND, 0.03],
              [POND + 0.4, 0.0],
              [POND + 0.24, -0.13],
              [POND, -0.17],
              [POND - 0.3, -0.13],
            ],
          ],
          "#5f9db4",
          { key: "pool" },
        ),
        tuft("reeds", POND - 0.38, 0.16, 0.46),
        tuft("reedsRight", POND + 0.34, 0.14, 0.36),
      ]),
      ...flow({
        key: "recycling",
        ...ways.recycling,
        ...wide("recycling"),
        rider: used,
        riders: 26,
        course: c,
      }),
      ...bean(),
      tuft("grass", -2.98, 0.36, 0.26),
      ...part("animal", [cow(-4.25, 0.55)]),
      ...part(
        "droppings",
        [
          soft(
            [
              [
                [-5.8, 0.06],
                [-5.72, 0.16],
                [-5.6, 0.24],
                [-5.48, 0.16],
                [-5.4, 0.06],
              ],
            ],
            "#6a4a2c",
            { key: "pat" },
          ),
        ],
        window(c, 2.1, 2.35),
      ),
      ...part(
        "litter",
        [
          soft(
            LITTER.map(([x, h]) =>
              oval([x, groundAt(x) + 0.05], 0.075, 0.034, 8, 0.6 * (h - 0.5)),
            ),
            "#b9762f",
            { key: "leaves" },
          ),
        ],
        window(c, 2.1, 2.35),
      ),
      ...flow({
        key: "eating",
        ...ways.eating,
        width: 0,
        course: c,
        unsized: true,
      }),
      ...lens(
        "fixingBacteria",
        FIXERS.at,
        FIXERS.r,
        NODULE,
        window(c, 0.1, 0.5),
        fixers(),
      ),
      ...lens(
        "decomposers",
        ROTTERS.at,
        ROTTERS.r,
        ROTTERS.at,
        window(c, 2.3, 2.7),
        [
          ...rotters(),
          ...each(
            [
              [0.12, -0.41, 0.2],
              [0.4, -0.2, 0.8],
            ],
            nh4(0.045),
          ),
        ],
      ),
      ...lens(
        "nitrifyingBacteria",
        NITRIFIERS.at,
        NITRIFIERS.r,
        NITRIFIERS.at,
        window(c, 3.1, 3.5),
        nitrifiers(),
      ),
      ...flow({
        key: "leaching",
        ...ways.leaching,
        width: SCALE * (FLOWS.denitrification[0] + FLOWS.runoff[0]),
        people: SCALE * (FLOWS.denitrification[1] + FLOWS.runoff[1]) * people,
        rider: no3(0.034),
        riders: 7,
        course: c,
      }),
      ...lens(
        "denitrifyingBacteria",
        DENITRIFIERS.at,
        DENITRIFIERS.r,
        [POND, -0.12],
        window(c, 4.2, 4.6),
        denitrifiers(),
      ),
      ...part("seaBacteria", [
        strokes(
          [2.98, 3.32, 4.1, 4.42, 5.75, 6.1].flatMap((x, i) =>
            [-0.045, 0, 0.045].map((d): Vec[] => [
              [x - 0.12, -0.42 - 0.1 * (i % 2) + 0.8 * d],
              [x, -0.41 - 0.1 * (i % 2) + d],
              [x + 0.12, -0.42 - 0.1 * (i % 2) + 0.7 * d],
            ]),
          ),
          "#7d6a26",
          0.024,
          { key: "tufts" },
        ),
      ]),
      ...works(c),
      ...(people <= 0 && c <= 5.05
        ? []
        : part(
            "wheat",
            [-0.42, -0.2, 0.02, 0.24].map((x, i) =>
              grown(
                `${i}`,
                "wheat",
                WHEAT,
                x,
                0.23 + 0.015 * (i % 2),
                i % 2 === 1,
              ),
            ),
            window(c, 5.05, 5.4),
          )),
      ...part(
        "bloom",
        [
          soft(
            [
              [
                [2.45, SEA + 0.015],
                [3.0, SEA + 0.03],
                [3.9, SEA + 0.02],
                [4.3, SEA],
                [3.7, SEA - 0.1],
                [3.1, SEA - 0.14],
                [2.6, SEA - 0.1],
              ],
            ],
            "#6fae3e",
            { key: "scum" },
          ),
        ],
        window(c, 5.6, 5.95),
      ),
      ...flow({
        key: "fixation",
        ...ways.fixation,
        ...wide("fixation"),
        rider: gas,
        riders: 7,
        course: c,
      }),
      ...flow({
        key: "fixationAtSea",
        ...ways.fixationAtSea,
        ...wide("fixationAtSea"),
        rider: gas,
        riders: 8,
        course: c,
      }),
      ...flow({
        key: "denitrification",
        ...ways.denitrification,
        ...wide("denitrification"),
        rider: gas,
        riders: 7,
        course: c,
      }),
      ...fromSea(c, back),
      ...flow({
        key: "runoff",
        ...ways.runoff,
        ...wide("runoff"),
        rider: no3(0.03),
        riders: 3,
        course: c,
      }),
      ...flow({
        key: "industry",
        ...ways.industry,
        ...wide("industry"),
        rider: gas,
        riders: 6,
        course: c,
      }),
      ...flow({
        key: "fertilizer",
        ...ways.fertilizer,
        ...wide("fertilizer"),
        rider: nh4(0.034),
        riders: 3,
        course: c,
      }),
      ...part("amounts", [
        ...(fixed > 0.05
          ? [
              amount("fixationSize", said("fixation", c), [-0.7, 3.22]),
              amount("seaSize", said("fixationAtSea", c), [3.58, 3.22]),
            ]
          : []),
        ...(fixed > 0.95
          ? [amount("lightningSize", said("lightning", c), [-4.9, 1.72])]
          : []),
        ...(looped > 0.95
          ? [
              amount(
                "recyclingSize",
                said("recycling", c),
                [-3.98, -1.5],
                false,
                0.38,
              ),
            ]
          : []),
        ...(back > 0.95
          ? [
              amount("denitrificationSize", said("denitrification", c), [
                POND,
                3.22,
              ]),
              amount("fromSeaSize", "100 to 400", [5.1, 3.22]),
              amount("runoffSize", said("runoff", c), [2.62, -1.02]),
            ]
          : []),
        ...(up > 0.95
          ? [
              amount(
                "industrySize",
                said("industry", c),
                [WORKS + 0.13, 3.22],
                true,
              ),
              amount(
                "fertilizerSize",
                said("fertilizer", c),
                [0.2, 1.62],
                true,
              ),
            ]
          : []),
      ]),
    ]),
    reading(
      "Arrows: million tonnes of nitrogen a year",
      "added by people",
      people,
    ),
  ];
}

/** Where what the sea gives back goes up. */
const FROM_SEA_UP: readonly Vec[] = [
  [5.1, -1.7],
  [5.1, 0.6],
  [5.1, 3.08],
];

/** What the sea gives back: as little as is thought, and pale as far as the most. */
function fromSea(c: number, come: number): Element[] {
  const along = FROM_SEA_UP;
  const most = flow({
    key: "perhaps",
    along,
    width: SCALE * FROM_SEA[1],
    there: come,
    course: c,
  });
  return part("denitrificationAtSea", [
    ...most.map((e) => (e.kind === "group" ? { ...e, opacity: 0.45 } : e)),
    ...flow({
      key: "sure",
      along: [along[0]!, along[1]!, [5.1, 2.94]],
      width: SCALE * FROM_SEA[0],
      there: come,
      rider: n2(0.036),
      riders: 9,
      course: c,
    }),
  ]);
}

const WHEAT = {
  form: "grass",
  size: 90,
  stem: { width: 0.55, color: "#b9a24e", nodes: 8, tillers: 3 },
  leaf: {
    length: 25,
    width: 1.5,
    petiole: 12,
    venation: "parallel",
    veins: 100,
    arrangement: "alternate",
    margin: "entire",
    color: "#a8a04a",
  },
  flower: {
    type: "spikelet",
    inflorescence: "spike",
    length: 10,
    width: 1.4,
    spikelets: 19,
    florets: 4,
    awn: 4,
    color: "#d9b24e",
  },
  fruit: {
    type: "grain",
    length: 0.73,
    width: 0.36,
    color: "#c89a50",
    seeds: 45,
  },
} as const;

// ----- The drawing --------------------------------------------------------------------------------------

export interface NitrogenBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}

const LIFT = 0.47 - (TOP + KEY_AT - 0.1) / 2;
const placed = ([x, y]: Vec): Vec => [x, y + LIFT];

export const drawNitrogenCycle = (b: NitrogenBuild): Element[] => [
  group(
    { key: "nitrogenCycle", trueColor: true, scaleWidth: true, at: [0, LIFT] },
    lined(scene(b.course), b.outline, [], ["rock", "field"], (color) =>
      silhouetteOf(
        [path(PANEL, { key: "panel", fill: HUES.rock, stroke: null })],
        color,
      ),
    ),
  ),
];

export const NITROGEN_BOUNDS: readonly [number, number, number, number] = [
  ...placed([-W - 0.02, KEY_AT - 0.1]),
  ...placed([W + 0.02, TOP + 0.02]),
];

export function nitrogenAnchors(b: NitrogenBuild): Record<string, Vec> {
  const here = drawnKeys(drawNitrogenCycle(b));
  const [fallen] = LITTER[4]!;
  const [x, y, turn] = AIR[2]!;
  const ways = waysAt(b.course);
  const all: Record<string, Vec> = {
    airNitrogen: [x + 0.037 * libm.cos(turn), y + 0.037 * libm.sin(turn)],
    storm: [-5.55, 3.0],
    lightning: [-5.32, 2.2],
    bean: [PLANT - 0.62, 1.06],
    nodules: [NODULES[3]![0], NODULES[3]![1]],
    animal: [-4.5, 0.85],
    droppings: [-5.6, 0.14],
    litter: [fallen, groundAt(fallen) + 0.05],
    marsh: [POND + 0.12, -0.08],
    fixingBacteria: [FIXERS.at[0] + 0.02, FIXERS.at[1] + 0.02],
    decomposers: [
      ROTTERS.at[0],
      ROTTERS.at[1] - 0.12 * window(b.course, 2.3, 2.7),
    ],
    nitrifyingBacteria: [NITRIFIERS.at[0] + 0.14, NITRIFIERS.at[1]],
    denitrifyingBacteria: [
      DENITRIFIERS.at[0] - 0.12,
      DENITRIFIERS.at[1] + 0.02,
    ],
    seaBacteria: [4.42, -0.51],
    fixation: onArrow(ways.fixation, 0.18),
    fixationAtSea: onArrow(ways.fixationAtSea, 0.46),
    eating: onArrow(ways.eating, 0.8),
    recycling: onArrow(ways.recycling, 0.04),
    leaching: onArrow(ways.leaching, 0.42),
    denitrification: onArrow(ways.denitrification, 0.48),
    denitrificationAtSea: onArrow(
      { along: FROM_SEA_UP, there: ways.denitrification.there },
      0.67,
    ),
    runoff: onArrow(ways.runoff, 0.8),
    factory: [WORKS - 0.17, 0.08],
    wheat: [0.02, 0.45],
    industry: onArrow(ways.industry, 0.4),
    fertilizer: onArrow(ways.fertilizer, 0.35),
    bloom: [3.1, SEA - 0.04],
  };
  return Object.fromEntries(
    Object.entries(all)
      .filter(([k]) => here.has(k))
      .map(([k, p]) => [k, placed(p)]),
  );
}

function absentOf(b: NitrogenBuild): Record<string, string> {
  const here = drawnKeys(drawNitrogenCycle(b));
  const people = `it is what people do, not the natural cycle: it is drawn at "course" 6`;
  const why: Record<string, string> = {
    lightning: `nothing takes nitrogen from the air yet: it is drawn from "course" 1`,
    fixation: `nothing takes nitrogen from the air yet: it is drawn from "course" 1`,
    fixationAtSea: `nothing takes nitrogen from the air yet: it is drawn from "course" 1`,
    fixingBacteria: `they are not at work yet: they are drawn from "course" 1`,
    eating: `the plant hasn't been eaten yet: it is drawn from "course" 2`,
    droppings: `nothing has fallen yet: they are drawn from "course" 3`,
    litter: `nothing has fallen yet: it is drawn from "course" 3`,
    decomposers: `nothing has fallen for them to rot yet: they are drawn from "course" 3`,
    recycling: `nothing has fallen for the soil to use again yet: it is drawn from "course" 3`,
    nitrifyingBacteria: `no ammonium has reached them yet: they are drawn from "course" 4`,
    leaching: `no nitrate is lost from the soil yet: it is drawn from "course" 5`,
    denitrifyingBacteria: `no nitrate has reached them yet: they are drawn from "course" 5`,
    denitrification: `nothing goes back to the air yet: it is drawn from "course" 5`,
    denitrificationAtSea: `nothing goes back to the air yet: it is drawn from "course" 5`,
    runoff: `no nitrate is lost from the soil yet: it is drawn from "course" 5`,
    factory: people,
    wheat: people,
    industry: people,
    fertilizer: people,
    bloom: people,
  };
  return Object.fromEntries(Object.entries(why).filter(([k]) => !here.has(k)));
}

// ----- The component --------------------------------------------------------------------------------------

const props = z.object({
  /** A nitrogen cycle by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 0 the air's nitrogen, which no plant can use; 1 bacteria and lightning fix it; 2 it is eaten; 3 what falls rots to ammonium; 4 other bacteria make nitrate, and roots take it up; 5 others still give it back to the air; 6 what people add. */
  course: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): NitrogenBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, the nitrogen of the air, to ${LAST}, what people add, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const nitrogenBuild = (given: Record<string, unknown>): NitrogenBuild =>
  buildOf(props.parse(given));

export const NitrogenCycle = component({
  describe:
    "The nitrogen cycle: a coast cut open, the bacteria that take nitrogen from the air, turn it over and give it back under lenses, and arrows as wide as what moves in a year, people's share apart.",
  props,
  presets: "asset",
  render: (p: Props) => drawNitrogenCycle(buildOf(p)),
  anchors: (p: Props) => nitrogenAnchors(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => NITROGEN_BOUNDS,
});
