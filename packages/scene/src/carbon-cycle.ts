/**
 * The carbon cycle: a coast cut open, with the carbon each place holds
 * counted out in balls of a hundred billion tonnes, and arrows as wide as
 * what moves in a year (notebooks/assets.md, "the cycles of matter").
 * "course" counts the ways carbon goes, one after another, up to 5 as they
 * were before people burned coal, oil and gas, and at 6 as they are now.
 */

import { silhouetteOf } from "./anatomy.ts";
import { lined, part } from "./cell-draw.ts";
import { dots, facets, hoops, soft, strokes } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import {
  BUILDS,
  HUES,
  KEY_AT,
  MIXED,
  PANEL,
  TOP,
  W,
  amount,
  co2,
  cow,
  flow,
  onArrow,
  upright,
  groundAt,
  grown,
  lens,
  merged,
  place,
  reading,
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
import { TAU, hashed, oval, through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

// ----- What is known ---------------------------------------------------------------------------

/**
 * Carbon held in each place about 1750, in billions of tonnes (IPCC 2021,
 * figure 5.12), and what people have moved since (Global Carbon Budget
 * 2025, table 8). The frozen ground's 1,200 and the rocks' are not drawn.
 */
export const STORES = {
  air: 591,
  plants: 450,
  soil: 1700,
  surfaceSea: 900,
  deepSea: 37_100,
  coal: 580,
  oil: 230,
  gas: 118,
} as const;
export const MOVED = { dug: 495, air: 290, sea: 200 } as const;

/**
 * What moves in a year, in billions of tonnes of carbon: about 1750, and
 * what is added to it now (IPCC 2021, figure 5.12; what people give off
 * themselves from the Global Carbon Budget 2025, the mean of 2015 to 2024).
 */
export const FLOWS = {
  photosynthesis: [113, 29],
  respiration: [111.1, 25.6],
  intoSea: [54, 25.5],
  outOfSea: [54.6, 23],
  burial: [0.2, 0],
  volcano: [0.1, 0],
  fossilFuel: [0, 9.8],
  clearing: [0, 1.4],
} as const;
export type FlowName = keyof typeof FLOWS;

/** How wide an arrow is for a billion tonnes a year. */
export const SCALE = 0.0062;
/** How much carbon a ball stands for, in billions of tonnes. */
export const BALL = 100;
export const LAST = 6;

const balls = (tonnes: number): number => tonnes / BALL;
/** Balls dug up by now, of each fuel: coal 46%, oil 35%, gas 15% of the whole. */
const DUG = { coal: 2, oil: 2, gas: 1 } as const;

/** When the balls people dig up leave where they lay. */
const DIG = 5.3;
/** How far people's part has come. */
const now = (c: number): number => window(c, 5.3, 5.95);
/** How far each way has come: its arrow grows over its own count. */
const there = (c: number, at: number): number => window(c, at - 0.85, at - 0.1);

/** Where what the land breathes out goes up, between the tree and the cow. */
const AIRWAY = -2.36;

/** A yearly amount as it is written. */
const said = (name: FlowName, c: number): string => {
  const [a, b] = FLOWS[name];
  const v = a + b * now(c);
  return v >= 20 ? `${Math.round(v)}` : v.toFixed(1);
};

// ----- Balls ----------------------------------------------------------------------------------------

const R = 0.046;
const RIM = "#efe7d3";
const held = (key: string, at: readonly Vec[], r = R): Element[] =>
  at.length === 0
    ? []
    : [
        group({ key }, [
          dots(
            at.map(([x, y]) => [x, y, r] as const),
            HUES.C,
          ),
          hoops(
            at.map(([x, y]) => [x, y, r] as const),
            RIM,
            0.011,
          ),
        ]),
      ];

/** Where what sinks to the seabed goes down. */
const SINKS = 4.3;
/** Places for `n` balls in the deep sea, in close rows, a little uneven. */
function packed(n: number): Vec[] {
  const [x0, x1, top] = [2.85, 6.33, MIXED - 0.06];
  const rows = (d: number, shift: number): Vec[] => {
    const out: Vec[] = [];
    for (let y = -2.7 + shift * d; y <= top; y += 0.87 * d) {
      const j = Math.round((y + 2.7) / (0.87 * d));
      for (let x = x0 + ((j % 2) / 2) * d; x <= x1; x += d) {
        if (y > groundAt(x) + 0.09 && Math.abs(x - SINKS) > 0.13) {
          out.push([x, y]);
        }
      }
    }
    return out;
  };
  // Closer, a step at a time, until exactly as many fit.
  for (let i = 0; i < 4000; i++) {
    const d = 0.16 - 0.0002 * Math.floor(i / 10);
    const all = rows(d, (i % 10) / 10);
    if (all.length === n) {
      return all.map(([x, y], k): Vec => [
        x + 0.09 * d * (hashed(k, 3) - 0.5),
        y + 0.09 * d * (hashed(k, 5) - 0.5),
      ]);
    }
  }
  return [];
}
export const DEEP: readonly Vec[] = packed(balls(STORES.deepSea));
export const SURFACE: readonly Vec[] = [
  [2.88, -0.52],
  [3.2, -0.44],
  [3.7, -0.5],
  [4.04, -0.42],
  [4.62, -0.47],
  [5.04, -0.6],
  [5.36, -0.4],
  [5.82, -0.47],
  [6.2, -0.57],
];
const LENS = { at: [-1.75, -0.98] as Vec, r: 0.6 };
export const SOIL: readonly Vec[] = [
  [-6.1, -0.45],
  [-5.75, -0.9],
  [-5.42, -0.4],
  [-5.0, -1.12],
  [-4.84, -0.4],
  [-3.62, -0.4],
  [-3.4, -1.05],
  [-3.02, -0.66],
  [-2.72, -0.3],
  [-2.68, -1.16],
  [-0.72, -0.42],
  [-0.86, -1.18],
  [-0.38, -0.86],
  [0.1, -0.5],
  [0.68, -1.04],
  [1.02, -0.62],
  [1.86, -0.52],
];
/** The air's six balls, and where the three that people added come to. */
export const AIR: readonly Vec[] = [
  [-5.35, 2.2],
  [-3.3, 2.75],
  [-1.45, 2.6],
  [0.35, 2.7],
  [2.75, 2.35],
  [5.95, 2.72],
];
const ADDED_AIR: readonly Vec[] = [
  [0.95, 3.2],
  [2.55, 3.15],
  [4.25, 2.6],
];
const ADDED_SEA: readonly Vec[] = [
  [4.88, -0.4],
  [5.62, -0.33],
];
/** The tree's four and a half. */
const TREE: readonly Vec[] = [
  [-4.64, 1.0],
  [-4.4, 1.38],
  [-3.85, 1.25],
  [-3.45, 0.85],
];
const HALF: Vec = [-4.22, 0.62];

// ----- What lies under the ground -----------------------------------------------------------------

const seamY = (x: number): number => -2.22 + 0.05 * libm.sin(0.9 * x + 1);
const COAL_X = [-6.4, -0.75] as const;
const seam = (up: number): Vec[] =>
  Array.from({ length: 81 }, (_, i): Vec => {
    const x = lerp(COAL_X[0], COAL_X[1], i / 80);
    const thin = Math.sqrt(Math.min(1, (COAL_X[1] - x) / 0.6));
    return [x, seamY(x) + up * thin];
  });
const COAL: readonly Vec[] = Array.from(
  { length: balls(STORES.coal) + DUG.coal + 0.2 },
  (_, i): Vec => {
    const x = -5.95 + 0.66 * i;
    return [x, seamY(x)];
  },
);
/** The arch of rock that holds oil, with gas over it. */
const TRAP: Vec = [1.42, -2.02];
/** The height of the fold `up` over the trap's middle, falling away to its sides. */
const fold = (x: number, up: number): number => {
  const u = (x - TRAP[0]) / 1.3;
  return TRAP[1] + up - 0.85 * (1 - libm.exp(-2.2 * u * u));
};
/** What is under the fold between two heights. */
const pool = (top: number, low: number): Vec[] => {
  const half = Array.from({ length: 41 }, (_, i) => TRAP[0] - 1.2 + 0.06 * i);
  const inside = half.filter((x) => fold(x, 0.26) > low);
  return [
    ...inside.map((x): Vec => [x, Math.min(top, fold(x, 0.26))]),
    [inside.at(-1)!, low],
    [inside[0]!, low],
  ];
};
const OIL: readonly Vec[] = [
  [0.92, -2.3],
  [1.25, -2.31],
  [1.58, -2.31],
  [1.91, -2.3],
];
const GAS: readonly Vec[] = [
  [1.25, -2.02],
  [1.58, -2.02],
];

const CAP: readonly Vec[] = (() => {
  const xs = Array.from({ length: 41 }, (_, i) => TRAP[0] - 1.2 + 0.06 * i);
  const thick = (i: number): number =>
    0.15 * libm.sin((Math.PI * (i + 0.4)) / 40.8);
  return [
    ...xs.map((x, i): Vec => [x, fold(x, 0.26) + thick(i)]),
    ...xs.map((x): Vec => [x, fold(x, 0.26)]).reverse(),
  ];
})();

const STACK: Vec = [1.93, 1.32];
const SHAFT = 0.36;

/** The five balls dug up: where each lay, the ways up, and where it goes. */
const DUG_FROM: readonly Vec[] = [
  COAL.at(-1)!,
  COAL.at(-2)!,
  OIL[1]!,
  OIL[2]!,
  GAS[1]!,
];
const WAYS: readonly (readonly Vec[])[] = DUG_FROM.map((p, i) => {
  const coal = i < 2;
  const up = coal ? SHAFT : 1.42;
  const to = i < 3 ? ADDED_AIR[i]! : ADDED_SEA[i - 3]!;
  const over: Vec[] =
    i < 3
      ? [[lerp(STACK[0], to[0], 0.5), lerp(STACK[1], to[1], 0.6)]]
      : [
          [2.3, 2.1],
          [to[0] - 0.3, 1.5],
          [to[0], 0.4],
        ];
  return through(
    [p, [up, p[1] + 0.02], [up, 0.12], [STACK[0], 0.3], STACK, ...over, to],
    8,
  );
});
const onWay = (way: readonly Vec[], u: number): Vec => {
  const s = u * (way.length - 1);
  const k = Math.min(way.length - 2, Math.floor(s));
  return [
    lerp(way[k]![0], way[k + 1]![0], s - k),
    lerp(way[k]![1], way[k + 1]![1], s - k),
  ];
};

function buried(c: number): Element[] {
  const gone = c > DIG ? 1 : 0;
  return [
    ...part("coal", [
      facets([[...seam(0.12), ...seam(-0.12).reverse()]], "#4b4744", {
        key: "seam",
      }),
      ...held("coalHeld", gone > 0 ? COAL.slice(0, -DUG.coal) : COAL),
    ]),
    ...part("oilAndGas", [
      facets([pool(9, -2.17)], "#e6d5a4", { key: "gas" }),
      facets([pool(-2.17, -2.44)], "#5b4a3a", { key: "oil" }),
      facets([CAP], "#8a7d6b", { key: "caprock" }),
      ...held("oilHeld", gone > 0 ? [OIL[0]!, OIL[3]!] : OIL),
      ...held("gasHeld", gone > 0 ? [GAS[0]!] : GAS),
    ]),
    ...(gone > 0
      ? part(
          "dugUp",
          [
            hoops(
              DUG_FROM.map(([x, y]) => [x, y, R] as const),
              HUES.people,
              0.024,
              { key: "empty" },
            ),
          ],
          gone,
        )
      : []),
  ];
}

// ----- What people build ---------------------------------------------------------------------------

const STUMPS = [0.64, 0.87, 1.08] as const;
/** How far the young trees have been cut down, one after another. */
const felled = (c: number): number => window(c, 5.2, 5.5);
/** How far the tree at place `i` has tipped over, in degrees. */
const tipped = (down: number, i: number): number =>
  -86 * window(down, 0.25 * i, 0.5 + 0.25 * i);

function works(c: number): Element[] {
  const y = groundAt(1.5);
  const shaft = (x: number, to: number): Vec[] =>
    box(x - 0.035, to, x + 0.035, y + 0.05);
  return part(
    "powerStation",
    [
      facets(
        [shaft(SHAFT, seamY(SHAFT) - 0.05), shaft(1.42, -2.0)],
        "#3f474d",
        {
          key: "shafts",
        },
      ),
      facets(
        [box(-0.72, seamY(-0.7) - 0.05, SHAFT, seamY(-0.7) + 0.05)],
        "#3f474d",
        { key: "drift" },
      ),
      // The pit's winding tower.
      strokes(
        [
          [
            [SHAFT - 0.15, y],
            [SHAFT - 0.02, y + 0.5],
          ],
          [
            [SHAFT + 0.15, y],
            [SHAFT + 0.02, y + 0.5],
          ],
          [
            [SHAFT - 0.1, y + 0.2],
            [SHAFT + 0.1, y + 0.2],
          ],
        ],
        "#343d43",
        0.035,
        { key: "tower" },
      ),
      hoops([[SHAFT, y + 0.52, 0.085]], "#343d43", 0.03, { key: "wheel" }),
      // The station: its hall, its boiler house and its chimney.
      facets(
        [
          [
            [1.85, y],
            [2.02, y],
            [1.985, STACK[1]],
            [1.875, STACK[1]],
          ],
        ],
        "#d9d2c8",
        { key: "chimney" },
      ),
      facets(
        [0, 1].map((i) => {
          const at = STACK[1] - 0.1 - 0.22 * i;
          const half = 0.057 + 0.006 * i;
          return box(1.93 - half, at - 0.09, 1.93 + half, at);
        }),
        "#c0503c",
        { key: "bands" },
      ),
      facets([box(1.24, y - 0.02, 1.62, y + 0.34)], "#8b979e", { key: "hall" }),
      facets(
        [
          [
            [1.2, y + 0.34],
            [1.43, y + 0.46],
            [1.66, y + 0.34],
          ],
        ],
        "#6c777e",
        { key: "roof" },
      ),
      facets([box(1.6, y - 0.02, 1.87, y + 0.56)], "#77838a", {
        key: "boilerHouse",
      }),
      facets(
        [1.31, 1.42, 1.53].map((x) =>
          box(x - 0.032, y + 0.13, x + 0.032, y + 0.24),
        ),
        "#f1d78c",
        { key: "windows" },
      ),
    ],
    window(c, 5.02, 5.25),
  );
}

/** Young trees by the shore, cut down as people clear the land. */
function clearing(c: number): Element[] {
  const down = felled(c);
  const y = (x: number): number => groundAt(x);
  return [
    ...(down < 1
      ? part("youngTrees", [
          ...STUMPS.map((x, i) =>
            group(
              {
                key: `${i}`,
                at: [x, y(x)],
                rotate: tipped(down, i),
                ...(down < 0.75 ? {} : { opacity: 4 * (1 - down) }),
              },
              [
                strokes(
                  [
                    [
                      [0, -0.02],
                      [0, 0.24],
                    ],
                  ],
                  "#6e4f38",
                  0.05,
                ),
                facets(
                  [0, 1, 2].map((j): Vec[] => [
                    [-0.17 + 0.035 * j, 0.13 + 0.16 * j],
                    [0.17 - 0.035 * j, 0.13 + 0.16 * j],
                    [0, 0.42 + 0.16 * j],
                  ]),
                  i === 1 ? "#4c8a55" : "#3f7a4a",
                ),
              ],
            ),
          ),
        ])
      : []),
    // A stump stands in front of the tree that comes off it.
    ...(down > 0
      ? part("stumps", [
          facets(
            STUMPS.map((x) =>
              box(x - 0.04, y(x) - 0.02, x + 0.04, y(x) + 0.09),
            ),
            "#7a5a3e",
            { key: "wood" },
          ),
          soft(
            STUMPS.map((x) => oval([x, y(x) + 0.09], 0.042, 0.015, 10)),
            "#e0c08e",
            { key: "cut" },
          ),
        ])
      : []),
  ];
}

// ----- What lives there -----------------------------------------------------------------------------

/** Leaves lying on the ground, more as they fall. */
const LITTER = Array.from({ length: 11 }, (_, i): readonly [number, number] => [
  -5.7 + 0.33 * i + 0.1 * hashed(i, 21),
  hashed(i, 23),
]);
const FALLING = [
  [-3.5, 0.62],
  [-5.35, 0.45],
  [-2.95, 0.34],
] as const;

const leaves = (all: readonly (readonly [number, number, number])[]): Element =>
  soft(
    all.map(([x, y, a]) => oval([x, y], 0.075, 0.034, 8, a)),
    "#b9762f",
    { key: "leaves" },
  );

/** The sea's drifting green, far larger than life. */
const DRIFT: readonly Vec[] = [
  [2.96, -0.31],
  [3.42, -0.62],
  [4.02, -0.62],
  [4.5, -0.3],
  [4.78, -0.62],
  [5.54, -0.6],
  [6.04, -0.3],
];

/** A volcano on an island beyond the sea. */
const VENT: Vec = [6.02, 0.72];
const volcano = (): Element[] => {
  const at = (all: readonly Vec[]): Vec[] =>
    all.map(([x, y]) => [VENT[0] + x, VENT[1] + y]);
  return part("volcano", [
    soft(
      [
        at([
          [-0.78, -1.02],
          [-0.42, -0.62],
          [-0.12, -0.02],
          [0.1, 0],
          [0.36, -0.5],
          [0.8, -1.02],
        ]),
      ],
      "#8f9a9c",
      { key: "cone" },
    ),
    soft(
      [
        at([
          [-0.23, -0.22],
          [-0.12, -0.02],
          [0.1, 0],
          [0.21, -0.18],
          [0.1, -0.13],
          [0, -0.22],
          [-0.11, -0.12],
        ]),
      ],
      "#eef2f2",
      { key: "snow" },
    ),
  ]);
};

// ----- The picture ------------------------------------------------------------------------------------

/** How far the ball dug up at place `i` has come on its way. */
const flight = (c: number, i: number): number =>
  window(c, 5.35 + 0.03 * i, 5.83 + 0.03 * i);
/** How far what people give off has risen. */
const rising = (c: number): number => window(c, 5.35, 5.95);

/** Where each arrow runs, and how far along it has come. */
const waysAt = (c: number) =>
  ({
    eating: {
      along: [
        [0.14, 0.32],
        [0.06, 0.86],
        [-0.3, 1.1],
        [-0.66, 0.9],
      ],
      there: there(c, 2),
    },
    photosynthesis: { along: upright(-4.24, 3.1, 1.62), there: there(c, 1) },
    respiration: { along: upright(AIRWAY, 0.06, 3.08), there: there(c, 3) },
    intoSea: { along: upright(3.55, 3.08, -0.36), there: there(c, 4) },
    outOfSea: { along: upright(5.05, -0.28, 3.08), there: there(c, 4) },
    burial: {
      along: upright(SINKS, -0.5, groundAt(SINKS) + 0.02),
      there: there(c, 5),
    },
    eruption: { along: upright(VENT[0], 0.8, 1.7), there: there(c, 5) },
    emissions: {
      along: [
        [STACK[0], STACK[1] + 0.04],
        [1.94, 2.0],
        [2.05, 3.0],
      ],
      there: rising(c),
    },
    landCleared: { along: upright(0.87, 0.2, 1.5), there: rising(c) },
  }) satisfies Record<string, Way>;

function scene(c: number): Element[] {
  const people = now(c);
  const wide = (name: FlowName): { width: number; people: number } => ({
    width: SCALE * FLOWS[name][0],
    people: SCALE * FLOWS[name][1] * people,
  });
  const gas = co2(0.03);
  const eaten = there(c, 2);
  const given = there(c, 3);
  const ways = waysAt(c);
  const up = ways.emissions.there;
  return [
    group({ key: "scene", clip: PANEL }, [
      ...place({ soil: 1.32, beyond: volcano() }),
      ...buried(c),
      ...part("tree", [
        strokes(
          [
            [
              [-4.3, -0.02],
              [-4.42, -0.4],
              [-4.9, -0.78],
            ],
            [
              [-4.24, -0.02],
              [-4.22, -0.5],
              [-4.36, -1.02],
            ],
            [
              [-4.2, -0.02],
              [-4.0, -0.42],
              [-3.5, -0.76],
            ],
          ],
          "#8a705a",
          0.055,
          { key: "roots" },
        ),
        grown("pine", "pine", BUILDS.pine, -5.98, 0.42),
        grown("oak", "oak", BUILDS.oak, -4.24, 0.47),
        ...held("livingCarbon", TREE),
        path([...halfBall(HALF, R)], {
          key: "half",
          fill: HUES.C,
          stroke: null,
        }),
        path([...halfBall(HALF, R)], {
          key: "halfRim",
          fill: null,
          stroke: RIM,
          width: 0.011,
        }),
      ]),
      ...held("soilCarbon", SOIL),
      ...held("deepCarbon", DEEP),
      ...held("surfaceCarbon", SURFACE),
      ...clearing(c),
      ...works(c),
      tuft("grass", 0.06, 0.34, 0.24),
      ...part("animal", [cow(-1.05, 0.42)]),
      ...part("drifting", [
        soft(
          DRIFT.map(([x, y], i) => oval([x, y], 0.1, 0.042, 12, 0.7 * i)),
          "#4f9a57",
          { key: "cells" },
        ),
        dots(
          DRIFT.map(([x, y]) => [x, y, 0.02] as const),
          "#cbe59a",
        ),
      ]),
      ...part(
        "litter",
        [
          leaves([
            ...LITTER.slice(0, Math.ceil(11 * eaten)).map(
              ([x, h]) => [x, groundAt(x) + 0.05, 0.6 * (h - 0.5)] as const,
            ),
            ...FALLING.filter(() => eaten > 0.3).map(
              ([x, y], i) =>
                [
                  x + 0.05 * libm.sin(6.283185 * c + i),
                  y,
                  0.7 + i + 0.3 * libm.sin(6.283185 * c),
                ] as const,
            ),
          ]),
        ],
        Math.min(1, 5 * eaten),
      ),
      ...lens(
        "decomposers",
        LENS.at,
        LENS.r,
        [AIRWAY + 0.1, 0.0],
        window(c, 1.3, 1.85),
        rotters(),
      ),
      // What the ways carry.
      ...flow({
        key: "eating",
        ...ways.eating,
        width: 0,
        course: c,
        unsized: true,
      }),
      ...flow({
        key: "photosynthesis",
        ...ways.photosynthesis,
        ...wide("photosynthesis"),
        rider: gas,
        riders: 11,
        course: c,
      }),
      ...flow({
        key: "respiration",
        ...ways.respiration,
        ...wide("respiration"),
        rider: gas,
        riders: 14,
        course: c,
      }),
      ...(given > 0
        ? part("breath", [
            ...flow({
              key: "ofTree",
              along: [
                [-3.6, 1.42],
                [-3.2, 1.62],
                [-2.78, 1.62],
              ],
              width: 0,
              there: given,
              course: c,
              unsized: true,
            }),
            ...flow({
              key: "ofAnimal",
              along: [
                [-1.2, 0.86],
                [-1.45, 1.22],
                [-1.98, 1.3],
              ],
              width: 0,
              there: given,
              course: c,
              unsized: true,
            }),
          ])
        : []),
      ...flow({
        key: "intoSea",
        ...ways.intoSea,
        ...wide("intoSea"),
        rider: gas,
        riders: 9,
        course: c,
      }),
      ...flow({
        key: "outOfSea",
        ...ways.outOfSea,
        ...wide("outOfSea"),
        rider: gas,
        riders: 9,
        course: c,
      }),
      ...flow({
        key: "burial",
        ...ways.burial,
        width: 0,
        course: c,
        unsized: true,
      }),
      ...flow({
        key: "eruption",
        ...ways.eruption,
        width: 0,
        course: c,
        unsized: true,
      }),
      ...flow({
        key: "emissions",
        ...ways.emissions,
        ...wide("fossilFuel"),
        rider: gas,
        riders: 4,
        course: c,
      }),
      ...flow({
        key: "landCleared",
        ...ways.landCleared,
        ...wide("clearing"),
        rider: gas,
        riders: 2,
        course: c,
      }),
      ...part("airCarbon", [
        group(
          { key: "molecules" },
          merged(AIR.flatMap((p, i) => co2(R)(p, 2 * hashed(i, 31)))),
        ),
      ]),
      ...(c > DIG
        ? part("added", [
            group(
              { key: "balls" },
              merged(
                WAYS.flatMap((way, i) => {
                  const u = flight(c, i);
                  const p = onWay(way, u);
                  return [
                    ...(i < 3 && u > 0.62
                      ? co2(R)(p, 2 * hashed(i, 37)).slice(0, 2)
                      : []),
                    dots([[...p, R + 0.012]], HUES.people),
                  ];
                }),
              ),
            ),
          ])
        : []),
      ...part("amounts", [
        ...(there(c, 1) > 0.05
          ? [
              amount(
                "photosynthesisSize",
                said("photosynthesis", c),
                [-4.24, 3.22],
              ),
            ]
          : []),
        ...(given > 0.95
          ? [amount("respirationSize", said("respiration", c), [AIRWAY, 3.22])]
          : []),
        ...(there(c, 4) > 0.95
          ? [
              amount("intoSeaSize", said("intoSea", c), [3.55, 3.22]),
              amount("outOfSeaSize", said("outOfSea", c), [5.05, 3.22]),
            ]
          : []),
        ...(up > 0.95
          ? [
              amount("fossilSize", said("fossilFuel", c), [2.05, 3.22], true),
              amount("clearingSize", said("clearing", c), [0.87, 1.62], true),
            ]
          : []),
        ...(there(c, 5) > 0.95
          ? [
              amount("eruptionSize", said("volcano", c), [VENT[0], 1.8]),
              amount("burialSize", said("burial", c), [SINKS, -2.82]),
            ]
          : []),
      ]),
    ]),
    reading(
      "Each ball: 100 billion tonnes of carbon.  Arrows: billion tonnes a year",
      "added by people",
      people,
    ),
  ];
}

/** A ball cut down its middle: half of what a ball stands for. */
function halfBall([x, y]: Vec, r: number) {
  const pts = Array.from({ length: 13 }, (_, i): Vec => {
    const a = Math.PI / 2 + (i / 12) * Math.PI;
    return [x + r * libm.cos(a), y + r * libm.sin(a)];
  });
  return [facets([pts], HUES.C)].flatMap((e) =>
    e.kind === "path" && typeof e.d !== "string" ? e.d : [],
  );
}

// ----- The drawing --------------------------------------------------------------------------------------

export interface CarbonBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}

const LIFT = 0.47 - (TOP + KEY_AT - 0.1) / 2;
const placed = ([x, y]: Vec): Vec => [x, y + LIFT];

export const drawCarbonCycle = (b: CarbonBuild): Element[] => [
  group(
    { key: "carbonCycle", trueColor: true, scaleWidth: true, at: [0, LIFT] },
    lined(scene(b.course), b.outline, [], ["rock", "field"], (color) =>
      silhouetteOf(
        [path(PANEL, { key: "panel", fill: HUES.rock, stroke: null })],
        color,
      ),
    ),
  ),
];

export const CARBON_BOUNDS: readonly [number, number, number, number] = [
  ...placed([-W - 0.02, KEY_AT - 0.1]),
  ...placed([W + 0.02, TOP + 0.02]),
];

export function carbonAnchors(b: CarbonBuild): Record<string, Vec> {
  const here = drawnKeys(drawCarbonCycle(b));
  const [fallen] = LITTER[0]!;
  const ways = waysAt(b.course);
  const lean = (tipped(felled(b.course), 2) * TAU) / 360;
  const all: Record<string, Vec> = {
    airCarbon: AIR[3]!,
    tree: [-3.98, 1.3],
    livingCarbon: TREE[1]!,
    animal: [-1.3, 0.62],
    litter: [fallen, groundAt(fallen) + 0.05],
    decomposers: [LENS.at[0], LENS.at[1] - 0.12 * window(b.course, 1.3, 1.85)],
    soilCarbon: SOIL[11]!,
    drifting: DRIFT[0]!,
    surfaceCarbon: SURFACE[7]!,
    deepCarbon: DEEP[200]!,
    coal: [-3.64, seamY(-3.64)],
    oilAndGas: [1.09, -2.36],
    volcano: [VENT[0] + 0.04, VENT[1] - 0.45],
    photosynthesis: onArrow(ways.photosynthesis, 0.33),
    eating: onArrow(ways.eating, 0.45),
    respiration: onArrow(ways.respiration, 0.48),
    intoSea: onArrow(ways.intoSea, 0.46),
    outOfSea: onArrow(ways.outOfSea, 0.53),
    burial: onArrow(ways.burial, 0.5),
    eruption: onArrow(ways.eruption, 0.6),
    youngTrees: [
      STUMPS[2] - 0.4 * libm.sin(lean),
      groundAt(STUMPS[2]) + 0.4 * libm.cos(lean),
    ],
    stumps: [0.87, 0.05],
    powerStation: [1.73, 0.3],
    emissions: onArrow(ways.emissions, 0.4),
    landCleared: onArrow(ways.landCleared, 0.6),
    dugUp: [DUG_FROM[0]![0] + R, DUG_FROM[0]![1]],
    added: onWay(WAYS[0]!, flight(b.course, 0)),
  };
  return Object.fromEntries(
    Object.entries(all)
      .filter(([k]) => here.has(k))
      .map(([k, p]) => [k, placed(p)]),
  );
}

function absentOf(b: CarbonBuild): Record<string, string> {
  const here = drawnKeys(drawCarbonCycle(b));
  const people = `it is what people do, not the natural cycle: it is drawn at "course" 6`;
  const why: Record<string, string> = {
    photosynthesis: `no carbon moves yet: it is drawn from "course" 1`,
    eating: `the leaves' carbon hasn't been eaten yet: it is drawn from "course" 2`,
    litter: `nothing has fallen yet: it is drawn from "course" 2`,
    decomposers: `nothing has fallen for them to rot yet: they are drawn from "course" 2`,
    respiration: `nothing gives its carbon back yet: it is drawn from "course" 3`,
    intoSea: `only the land's carbon moves yet: it is drawn from "course" 4`,
    outOfSea: `only the land's carbon moves yet: it is drawn from "course" 4`,
    burial: `the slow way through rock comes later: it is drawn from "course" 5`,
    eruption: `the slow way through rock comes later: it is drawn from "course" 5`,
    youngTrees: `people have cut them down: they are drawn up to "course" 5`,
    stumps: people,
    powerStation: people,
    emissions: people,
    landCleared: people,
    dugUp: people,
    added: people,
  };
  return Object.fromEntries(Object.entries(why).filter(([k]) => !here.has(k)));
}

// ----- The component --------------------------------------------------------------------------------------

const props = z.object({
  /** A carbon cycle by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 0 the carbon each place holds; 1 leaves take it in; 2 it is eaten, or falls and rots; 3 what lives gives it back; 4 the sea's trade with the air; 5 the slow way through rock; 6 what people add. */
  course: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): CarbonBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, the carbon each place holds, to ${LAST}, what people add, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const carbonBuild = (given: Record<string, unknown>): CarbonBuild =>
  buildOf(props.parse(given));

export const CarbonCycle = component({
  describe:
    "The carbon cycle: a coast cut open, the carbon in air, life, soil, sea and rock counted in balls, and arrows as wide as what moves in a year, first without people and then with what they add.",
  props,
  presets: "asset",
  render: (p: Props) => drawCarbonCycle(buildOf(p)),
  anchors: (p: Props) => carbonAnchors(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => CARBON_BOUNDS,
});
