/**
 * The water cycle (notebooks/assets.md, "The water cycle"), in six views,
 * by "shows":
 *
 * - "cycle": one coast, and twenty-three drops that go around it, up from
 *   the sea and the land and back again (0 to 6);
 * - "close": evaporation, condensation, transpiration and infiltration,
 *   each before and after, by molecules or grains (0 to 7);
 * - "where": all the water there is, as a thousand squares (0 to 3);
 * - "flow": how much moves in a year, and how long water stays (0 to 3);
 * - "wrong": what most pictures of it get wrong (0 to 3);
 * - "people": wells, farms, dams, paving and a warmer world, and how sure
 *   each is (0 to 5).
 *
 * In "cycle" every drop has one place at every moment, `dropsAt`, and the
 * drawing, the clouds and the counts beside it are all read from that. A
 * drop is as much of a year's flow as makes them come out whole.
 */

import { lined } from "./cell-draw.ts";
import { TAU, dots, facets, ramp, soft, spoke, strokes } from "./cell-geom.ts";
import { shown } from "./child-side.ts";
import { component, z } from "./component.ts";
import { BUILDS, HUES, borrowed } from "./cycle-place.ts";
import { box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import { Plant } from "./plant.ts";
import { hashed, oval, through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const WATER_VIEWS = [
  "cycle",
  "close",
  "where",
  "flow",
  "wrong",
  "people",
] as const;
export type WaterView = (typeof WATER_VIEWS)[number];
export const LAST: Readonly<Record<WaterView, number>> = {
  cycle: 6,
  close: 7,
  where: 3,
  flow: 3,
  wrong: 3,
  people: 5,
};

export const HUE = {
  drop: "#1f6fb4",
  vapor: "#e9f4fb",
  snow: "#ffffff",
  cloud: "#f4f7fa",
  ice: "#59bcd8",
  saltGround: "#b39b7a",
  freshGround: "#8a6a45",
  sea: "#4387ae",
  lake: "#3aa0b8",
  land: "#6f9d4c",
  grain: "#c9ac7c",
  leaf: "#7cab52",
  guard: "#4f8a3a",
  oxygen: "#d9543f",
  hydrogen: "#f1f5f8",
  sun: "#f2b632",
  people: "#d9772b",
  wrong: "#c2453a",
  plate: "#8f8577",
  wall: "#8c8f94",
} as const;
const SMALL = 0.25;

// ----- What is known ----------------------------------------------------------------------------------

/**
 * Water in each place, in thousands of cubic kilometers (Dorigo and
 * others 2021, table 1). Rivers aren't in the table: they hold less than
 * any of these.
 */
export const STORES = {
  sea: 1_335_000,
  ice: 29_358,
  ground: 23_400,
  lakes: 176.4,
  frozenSoil: 20.8,
  soil: 17,
  air: 12.7,
  reservoirs: 6.4,
  snow: 3.7,
  living: 2.5,
} as const;
/** About how much of the water underground is fresh (Shiklomanov and Sokolov, in Stephens and others 2020). */
export const FRESH_GROUND = 0.48;
export const ALL = Object.values(STORES).reduce((sum, v) => sum + v, 0);

/**
 * What moves in a year, in thousands of cubic kilometers (Rodell and
 * others 2015, as van der Ent and Tuinenburg 2017 give it). What the wind
 * carries to the land, and what runs back, is the difference.
 */
export const FLOWS = {
  seaUp: 449.5,
  seaRain: 403.5,
  landRain: 116.5,
  landUp: 70.6,
} as const;
export const CARRIED = FLOWS.seaUp - FLOWS.seaRain;
export const RUNOFF = FLOWS.landRain - FLOWS.landUp;
/** What sinks to the water underground in a year (Mohan and others 2018, in Dorigo). */
export const RECHARGE = 13.6;

/** How long water stays, in years: what is there, divided by what leaves in a year. */
export const STAYS = [
  {
    key: "air",
    said: "in the air",
    store: STORES.air,
    flow: FLOWS.seaRain + FLOWS.landRain,
  },
  {
    key: "soil",
    said: "in the soil",
    store: STORES.soil,
    flow: FLOWS.landRain,
  },
  { key: "ground", said: "underground", store: STORES.ground, flow: RECHARGE },
  { key: "sea", said: "in the sea", store: STORES.sea, flow: FLOWS.seaUp },
] as const;
export const stayOf = (s: { store: number; flow: number }): number =>
  s.store / s.flow;
/** A time in words, to what is known of it. */
export const lasts = (years: number): string => {
  const days = years * 365.25;
  if (days < 21) {
    return `${Math.round(days)} days`;
  }
  if (years < 1) {
    return `${Math.round(days / 30.4)} months`;
  }
  return `${(Math.round(years / 100) * 100).toLocaleString("en-US")} years`;
};

/** How much a drop of "cycle" stands for, in thousands of cubic kilometers a year. */
export const DROP = 23;
export const COUNT = {
  seaUp: 20,
  seaRain: 18,
  landRain: 5,
  landUp: 3,
} as const;
/** All the drops there are: those that leave the sea in a year, and those that leave the land. */
export const DROPS = COUNT.seaUp + COUNT.landUp;

// ----- The coast --------------------------------------------------------------------------------------

export const PANEL = { x0: -7.45, x1: 3.35, y0: -3.0, y1: 2.82 };
export const SEA = -0.95;
/** Where the land ends and the sea begins. */
export const SHORE = 0.35;
const GROUND: readonly Vec[] = through(
  [
    [-8.2, 0.15],
    [-7.45, 0.45],
    [-6.7, 1.0],
    [-6.05, 1.5],
    [-5.5, 1.1],
    [-4.8, 0.42],
    [-3.9, -0.1],
    [-2.9, -0.42],
    [-1.6, -0.62],
    [-0.5, -0.76],
    [SHORE, SEA],
    [0.85, -1.45],
    [1.5, -2.05],
    [2.4, -2.4],
    [3.35, -2.52],
    [4.2, -2.55],
  ],
  10,
);
export function groundAt(x: number): number {
  const i = Math.max(
    1,
    GROUND.findIndex((p) => p[0] >= x),
  );
  const [a, b] = [GROUND[i - 1]!, GROUND[i]!];
  return lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0] || 1));
}
const along = (a: number, b: number, down = 0, n = 60): Vec[] =>
  Array.from({ length: n + 1 }, (_, i): Vec => {
    const x = lerp(a, b, i / n);
    return [x, groundAt(x) - down];
  });
/** The top of the water underground: under the land, and level with the river's end at the sea. */
const tableAt = (x: number): number =>
  lerp(groundAt(x) - 0.75, SEA, smoothstep(clamp((x + 2.2) / (SHORE + 2.2))));
const OAK_AT = -2.6;

/** The gaps in the ground, a few of them drawn: those under the water table are wet. */
const GAPS = Array.from({ length: 900 }, (_, i) => {
  const [x, y] = [
    PANEL.x0 + 0.1 + 0.2 * (i % 45) + 0.1 * hashed(i, 31),
    PANEL.y0 + 0.1 + 0.2 * Math.floor(i / 45) + 0.1 * hashed(i, 32),
  ];
  return [x, y, 0.03] as const;
}).filter(([x, y]) => x < SHORE && y < groundAt(x) - 0.14);
/** Where the ground's words are written: the gaps there give way to them. */
const GROUND_WORDS = {
  infiltration: [-3.44, -1.7, -1.9, -1.3],
  groundwater: [-3.45, -2.14, -1.35, -1.64],
} as const;
type GroundWord = keyof typeof GROUND_WORDS;
const inWord = (k: GroundWord, x: number, y: number): boolean => {
  const [x0, y0, x1, y1] = GROUND_WORDS[k];
  return x > x0 && x < x1 && y > y0 && y < y1;
};
const WET = GAPS.filter(([x, y]) => y < tableAt(x) - 0.04);
const DRY = GAPS.filter(([x, y]) => y > tableAt(x) + 0.04);

/** A cloud's shape: a flat foot and round tops, `w` wide. */
const puff = ([x, y]: Vec, w: number): (readonly [number, number, number])[] =>
  (
    [
      [-0.36, 0.02, 0.15],
      [-0.16, 0.09, 0.2],
      [0.08, 0.12, 0.23],
      [0.3, 0.05, 0.17],
      [-0.02, -0.02, 0.19],
      [0.17, -0.02, 0.17],
      [-0.25, -0.03, 0.14],
    ] as const
  ).map(([dx, dy, r]) => [x + dx * w, y + dy * w, r * w] as const);

interface Coast {
  /** How bright the sun's rays are. */
  readonly sun?: number;
  /** How much snow lies on the mountain. */
  readonly snow?: number;
  readonly tree?: boolean;
  readonly river?: boolean;
  /** Which word is written on the ground. */
  readonly word?: GroundWord | undefined;
}
const coast = ({
  sun = 1,
  snow = 1,
  tree = true,
  river = true,
  word: written,
}: Coast = {}): Element[] => {
  const clear = (all: typeof GAPS): typeof GAPS =>
    written === undefined
      ? all
      : all.filter(([x, y]) => !inWord(written, x, y));
  const { x0, x1, y0, y1 } = PANEL;
  const at: Vec = [x0 + 0.62, y1 - 0.55];
  const wet: Vec[] = Array.from({ length: 60 }, (_, i): Vec => {
    const x = lerp(x0, SHORE, i / 59);
    return [x, tableAt(x)];
  });
  return [
    group({ key: "sky" }, [
      facets([box(x0, y0, x1, y1)], HUES.skyLow, { key: "air" }),
      dots([[...at, 0.26]], "#ffd35a", {
        key: "sunDisk",
      }),
      strokes(
        Array.from({ length: 12 }, (_, i): Vec[] => {
          const a = (i / 12) * TAU;
          return [spoke(at, 0.33, a), spoke(at, 0.33 + 0.16 * sun, a)];
        }),
        "#f2b632",
        0.045,
        { key: "rays" },
      ),
    ]),
    group({ key: "sea" }, [
      facets([box(SHORE - 0.3, y0, x1, SEA)], HUES.sea, { key: "surface" }),
      facets([box(SHORE - 0.3, y0, x1, SEA - 0.85)], HUES.deep, {
        key: "depths",
      }),
    ]),
    group({ key: "land" }, [
      facets([[...along(x0, x1, 0, 120), [x1, y0], [x0, y0]]], HUES.soil, {
        key: "earth",
      }),
      // Wet ground: the same earth, with water in all its gaps.
      facets([[...wet, [SHORE + 0.1, y0], [x0, y0]]], "#8c8474", {
        key: "groundwater",
      }),
      dots(clear(WET), "#8ec3e0", { key: "wetGaps" }),
      dots(clear(DRY), "#c29f78", { key: "dryGaps" }),
      strokes(
        [along(x0, -6.7, -0.02), along(-5.4, SHORE + 0.02, -0.02)],
        HUES.grass,
        0.08,
        {
          key: "turf",
        },
      ),
      facets(
        [
          [
            ...along(-6.75, -5.35, -0.05, 20),
            ...along(-6.75, -5.35, 0.26, 20)
              .map(([x, y], i): Vec => [x, y + (i % 2) * 0.13])
              .toReversed(),
          ],
        ],
        HUE.snow,
        { key: "snowcap", opacity: lerp(0.55, 1, snow) },
      ),
    ]),
    ...(river
      ? [
          strokes([along(-5.15, SHORE + 0.05, -0.05)], HUE.lake, 0.1, {
            key: "river",
          }),
        ]
      : []),
    ...(tree
      ? [
          group(
            {
              key: "oak",
              at: [OAK_AT, groundAt(OAK_AT) - 0.02],
              scale: 0.42,
            },
            borrowed("water cycle oak", Plant, BUILDS.oak),
          ),
        ]
      : []),
  ];
};

// ----- Twenty-three drops -----------------------------------------------------------------------------

export type Form = "water" | "vapor" | "droplet" | "snow";
export interface DropAt {
  readonly at: Vec;
  readonly form: Form;
  readonly place: "sea" | "air" | "land";
}
const seaSeat = (i: number): Vec => [
  0.98 + 0.47 * (i % 5) + 0.12 * (Math.floor(i / 5) % 2),
  SEA - 0.17 - 0.2 * Math.floor(i / 5) - (i % 5 === 0 ? 0 : 0.02 * (i % 3)),
];
/** In the soil: two by the tree's roots and one in the open. */
const SOIL: readonly Vec[] = [
  [OAK_AT - 0.22, groundAt(OAK_AT - 0.22) - 0.3],
  [OAK_AT + 0.24, groundAt(OAK_AT + 0.24) - 0.34],
  [-1.25, groundAt(-1.25) - 0.22],
];
/** Two that the wind takes inland, and the three that rise from the land. */
const OVER = 2;
const CLOUDS = {
  sea: [2.02, 1.82] as Vec,
  blown: [0.35, 2.2] as Vec,
  land: [-4.55, 2.22] as Vec,
};
/** Where the cloud the wind blows is: from over the sea to the land's. */
const blownTo = (step: number): Vec => {
  const t = smoothstep(clamp(step - 2));
  return [
    lerp(CLOUDS.blown[0], CLOUDS.land[0] + 0.75, t),
    lerp(CLOUDS.blown[1], CLOUDS.land[1] - 0.06, t),
  ];
};
const inCloud = (c: Vec, i: number, n: number, wide: number): Vec => {
  const a = i * 2.39996;
  const r = Math.sqrt((i + 0.5) / n);
  return [
    c[0] + wide * r * libm.cos(a),
    c[1] + 0.16 * wide * r * libm.sin(a) + 0.04,
  ];
};
/** Where the five that fall on the land come down: on the peak as snow, on the slope, and on the plain. */
const FALLS: readonly Vec[] = [-6.05, -4.35, -3.3, -2.0, -1.25].map(
  (x): Vec => [x, groundAt(x) + 0.05],
);
/** A way through places, evenly in length. */
const through2 = (way: readonly Vec[], u: number): Vec => {
  const long = way
    .slice(1)
    .map((p, i) => Math.hypot(p[0] - way[i]![0], p[1] - way[i]![1]));
  let left = u * long.reduce((a, b) => a + b, 0);
  for (const [i, l] of long.entries()) {
    if (left <= l || i === long.length - 1) {
      const t = l === 0 ? 0 : Math.min(1, left / l);
      return [
        lerp(way[i]![0], way[i + 1]![0], t),
        lerp(way[i]![1], way[i + 1]![1], t),
      ];
    }
    left -= l;
  }
  return way.at(-1)!;
};
/** A drop's ways, one for each step: where it goes from a whole count to the next. */
const WAYS: readonly (readonly (readonly Vec[])[])[] = (() => {
  const all: Vec[][][] = [];
  // From the sea: eighteen to the cloud over it and back, two blown inland.
  for (let i = 0; i < COUNT.seaUp; i++) {
    const from = seaSeat(i);
    const blown = i < OVER;
    const up: Vec = blown
      ? [0.55 + 0.35 * i, 0.55 + 0.3 * i]
      : [0.85 + 2.2 * hashed(i, 3), -0.55 + 1.75 * hashed(i, 4)];
    if (blown) {
      const c = inCloud(CLOUDS.blown, i, OVER, 0.22);
      const to = blownTo(3);
      const d: Vec = [
        to[0] + c[0] - CLOUDS.blown[0],
        to[1] + c[1] - CLOUDS.blown[1],
      ];
      // The one falls as snow on the peak and runs down the river; the
      // other falls on the slope, sinks, and comes out at the shore.
      const peak = FALLS[0]!;
      const slope = FALLS[1]!;
      const melted: Vec = [-4.6, groundAt(-4.6) + 0.05];
      const sunk: Vec = [-3.55, tableAt(-3.55) - 0.2];
      all.push(
        i === 0
          ? [
              [from, up],
              [up, c],
              [c, d],
              [d, [peak[0] + 0.1, 1.95], peak],
              [peak, ...along(-5.9, -4.6, -0.05, 10), melted],
              [melted, ...along(-4.5, SHORE + 0.1, -0.05, 40), seaSeat(0)],
            ]
          : [
              [from, up],
              [up, c],
              [c, d],
              [d, slope],
              [slope, [slope[0] + 0.1, slope[1] - 0.35], sunk],
              [
                sunk,
                [-2.2, tableAt(-2.2) - 0.25],
                [-0.9, tableAt(-0.9) - 0.22],
                [0.15, SEA - 0.22],
                seaSeat(1),
              ],
            ],
      );
      continue;
    }
    const c = inCloud(CLOUDS.sea, i - OVER, COUNT.seaRain, 0.95);
    const drift: Vec = [c[0] + 0.05, c[1] - 0.03];
    const back = seaSeat(i);
    all.push([
      [from, up],
      [up, c],
      [c, drift],
      [drift, [back[0], SEA], back],
      [back, back],
      [back, back],
    ]);
  }
  // From the land: two through the tree, one from the bare soil.
  for (let i = 0; i < COUNT.landUp; i++) {
    const from = SOIL[i]!;
    const tree = i < 2;
    const up: Vec = tree
      ? [OAK_AT - 0.55 + 1.05 * i, 1.0 + 0.15 * i]
      : [-1.35, 0.55];
    const c = inCloud(CLOUDS.land, i, 3, 0.35);
    const fall = FALLS[2 + i]!;
    const way: Vec[] = tree
      ? [
          from,
          [OAK_AT, groundAt(OAK_AT) - 0.05],
          [OAK_AT, groundAt(OAK_AT) + 0.55],
          [OAK_AT - 0.2 + 0.4 * i, groundAt(OAK_AT) + 0.75],
          up,
        ]
      : [from, [from[0], groundAt(from[0])], up];
    all.push([way, [up, c], [c, c], [c, fall], [fall, from], [from, from]]);
  }
  return all;
})();
/** When a drop sets out and arrives within a step: not all at once. */
const turnOf = (i: number, k: number): readonly [number, number] => {
  const late = 0.28 * hashed(i, 20 + k);
  return [late, late + 0.68];
};
/** Every drop, where it is and what it is, at a step. None is ever added or lost. */
export function dropsAt(step: number): DropAt[] {
  const k = Math.min(Math.floor(step), LAST.cycle - 1);
  const t = step - k;
  return WAYS.map((ways, i) => {
    const [a, b] = k === 2 ? [0, 1] : turnOf(i, k);
    const u = smoothstep(clamp((t - a) / (b - a)));
    const at =
      k === 2 && i < OVER
        ? ((): Vec => {
            const c = ways[2]![0]!;
            const to = blownTo(step);
            return [
              to[0] + c[0] - CLOUDS.blown[0],
              to[1] + c[1] - CLOUDS.blown[1],
            ];
          })()
        : through2(ways[k]!, u);
    const place =
      at[0] > SHORE - 0.02 && at[1] < SEA + 0.005
        ? "sea"
        : at[0] <= SHORE + 0.02 && at[1] <= groundAt(at[0]) + 0.07
          ? "land"
          : "air";
    const inTree =
      i >= COUNT.seaUp && i < COUNT.seaUp + 2 && k === 0 && u < 0.86;
    const form: Form =
      i === 0 && ((k === 3 && u > 0.02) || (k === 4 && u < 0.12))
        ? "snow"
        : inTree || place !== "air"
          ? "water"
          : k === 0 || (k === 1 && u < 0.9)
            ? "vapor"
            : k <= 2 || (k === 3 && u < 0.03) || (k === 1 && u >= 0.9)
              ? "droplet"
              : "water";
    return { at, form, place: inTree ? "land" : place };
  });
}
export const tally = (step: number): Record<DropAt["place"], number> => {
  const all = dropsAt(step);
  const of = (p: DropAt["place"]): number =>
    all.filter((d) => d.place === p).length;
  return { sea: of("sea"), air: of("air"), land: of("land") };
};

/** A drop, its point up. */
const tear = ([x, y]: Vec, r: number): Vec[] =>
  [
    [0, 1.5],
    [0.5, 0.62],
    [0.92, -0.05],
    [0.72, -0.72],
    [0, -1],
    [-0.72, -0.72],
    [-0.92, -0.05],
    [-0.5, 0.62],
  ].map(([dx, dy]): Vec => [x + dx! * r, y + dy! * r]);
const R = 0.085;
const drawnDrops = (all: readonly DropAt[]): Element[] =>
  all.map(({ at, form }, i) => {
    const key = `drop${i}`;
    switch (form) {
      case "vapor":
        return group({ key }, [
          dots([[...at, 0.095]], HUE.drop, { key: "rim", opacity: 0.5 }),
          dots([[...at, 0.065]], HUE.vapor, { key: "gas" }),
        ]);
      case "snow":
        return group({ key }, [
          dots([[...at, 0.11]], HUE.drop, { key: "rim", opacity: 0.5 }),
          strokes(
            [0, 1, 2].map((s) => {
              const a = (s / 6) * TAU;
              return [spoke(at, 0.1, a), spoke(at, -0.1, a)];
            }),
            HUE.snow,
            0.035,
            { key: "flake" },
          ),
        ]);
      case "droplet":
        return dots([[...at, 0.06]], HUE.drop, { key });
      default:
        return soft([tear(at, R)], HUE.drop, { key });
    }
  });
/** A cloud as big as the drops in it. */
const cloudOf = (key: string, c: Vec, n: number, wide: number): Element[] =>
  n < 0.05
    ? []
    : [
        group({ key }, [
          dots(puff(c, wide * Math.sqrt(n)), HUE.cloud, {
            key: "puffs",
            opacity: clamp(n * 3),
          }),
        ]),
      ];
/** How much of each cloud there is: the share of its drops that are in it. */
const clouds = (step: number, all: readonly DropAt[]): Element[] => {
  const share = (from: number, to: number): number => {
    const mine = all.slice(from, to);
    return step < 1 || step > 4
      ? 0
      : mine.filter((d) => d.form === "droplet").length / mine.length;
  };
  return [
    ...cloudOf("seaCloud", CLOUDS.sea, share(OVER, COUNT.seaUp), 2.45),
    ...cloudOf("landCloud", CLOUDS.land, share(COUNT.seaUp, DROPS), 1.35),
    ...cloudOf("blownCloud", blownTo(Math.min(step, 3)), share(0, OVER), 1.05),
  ];
};

// ----- Words ------------------------------------------------------------------------------------------

type Said = readonly [title: string, one: string, two: string];
export const SAID: Readonly<Record<WaterView, readonly Said[]>> = {
  cycle: [
    [
      "Water goes around",
      "Twenty-three drops: twenty lie in the sea, and three in the soil. Watch where they go.",
      "No drop is ever added, and none is lost. It is the same water, over and over.",
    ],
    [
      "The sun lifts it up",
      "Warmed by the sun, water leaves the sea as a gas that you can't see. That is evaporation.",
      "Plants drink from the soil and let water out through their leaves. That is transpiration.",
    ],
    [
      "High up it is cold, and clouds form",
      "The gas turns back into tiny drops of water. That is condensation.",
      "A cloud is made of those drops. They are so small that the air holds them up.",
    ],
    [
      "The wind carries some over the land",
      "Most of the cloud stays over the sea, and only two drops in twenty blow inland.",
      "Without them no river would run for long: they are what the land gets from the sea.",
    ],
    [
      "It falls, pulled down by gravity",
      "The tiny drops join until they are too heavy to stay up. Rain and snow are precipitation.",
      "Eighteen fall back into the sea, and five on the land. Where it is cold enough, it snows.",
    ],
    [
      "Down the hill, and into the ground",
      "Snow melts, and water runs downhill in streams and rivers. That is runoff.",
      "Some sinks in instead, between the grains of the soil. That is infiltration.",
    ],
    [
      "Back where it began",
      "One drop came down the river, and one came slowly underground. Three stay in the soil for the plants.",
      "Twenty in the sea and three in the soil, as at the start. So it can all happen again.",
    ],
  ],
  close: [
    [
      "Evaporation: before",
      "Water is made of molecules, and all of them jostle. The sun's warmth makes them jostle harder.",
      "A few at the top are moving faster than the rest: the ones with streaks.",
    ],
    [
      "Evaporation: after",
      "The fastest broke free of the others and flew off into the air. Now they are water vapor, a gas.",
      "They took warmth with them, and left their salt behind. That is why rain isn't salty.",
    ],
    [
      "Condensation: before",
      "High up, in cold air, molecules of water vapor fly around on their own.",
      "With them float specks of dust, far too small to see.",
    ],
    [
      "Condensation: after",
      "The cold slows them down, and when they meet the dust they stick to it, and to each other.",
      "That makes a tiny drop. A cloud is a great many of them.",
    ],
    [
      "Transpiration: before",
      "Water stands in a thin tube, all the way from the root to the leaf. Its molecules hold on to each other.",
      "Underneath, the leaf has small openings that it can close, called stomata.",
    ],
    [
      "Transpiration: after",
      "Some flew out through the opening. The others were pulled up behind them, like beads on a string.",
      "Of the water that the land gives back to the air, plants give off more than half.",
    ],
    [
      "Infiltration: before",
      "Rain has just fallen on sandy ground. Between the grains there are gaps, with air in them.",
      "",
    ],
    [
      "Infiltration: after",
      "The water sank through the gaps until it could go no deeper, and filled them from the bottom up.",
      "That is groundwater: not a lake, but wet sand or rock. The top of the wet part is the water table.",
    ],
  ],
  where: [
    [
      "All the water on Earth, as 1,000 squares",
      "962 of them are the sea, and that is salty.",
      "Each square is 1,388,000 cubic kilometers of water.",
    ],
    [
      "What isn't sea",
      "21 squares are ice, nearly all of it on Antarctica and Greenland. 17 are water underground.",
      "About half of the water underground is fresh. The rest is salty.",
    ],
    [
      "And everything else",
      "All the lakes, clouds, soil, snow and living things fit in a speck, a sixth of one square.",
      "Here is the speck again, 1,200 times as big. Rivers aren't counted: they hold little at any one time.",
    ],
    [
      "How much of it can we drink?",
      "About 29 squares of 1,000 are fresh, but 21 of those are frozen, and most of the rest lies deep.",
      "Of all the water underground, only 1 to 5 parts in 100 are young water that rain soon makes up again.",
    ],
  ],
  flow: [
    [
      "How much moves in a year",
      "Arrows are as wide as what they carry, in thousands of cubic kilometers a year.",
      "Nearly nine tenths of the water that goes up comes from the sea.",
    ],
    [
      "What goes in comes out",
      "The sea loses 450 to the air and gets back 404 as rain and 46 from the land.",
      "The land gets 117 and gives back 71 to the air. The other 46 runs to the sea.",
    ],
    [
      "How long does water stay in the air?",
      "Divide what is there by what leaves in a year. The air holds 12.7, and 520 falls.",
      "That is 0.024 of a year, or 9 days. So the air is emptied and filled 41 times a year.",
    ],
    [
      "Days in the air, thousands of years in the sea",
      "The same sum for four places. The sea is so large that a drop stays there about 3,000 years.",
      "These are averages: near the top of the sea a drop may leave tomorrow, and deep down it takes far longer.",
    ],
  ],
  wrong: [
    [
      "You may have seen a picture like this",
      "A mountain, a river, a cloud that rains on the land, and a lake under the ground.",
      "Three things in it are wrong, or missing. Can you find them?",
    ],
    [
      "There is no lake down there",
      "In nearly all places groundwater fills the small gaps between grains, and cracks in the rock.",
      "Of more than 500 college students asked, 35 to 45 in 100 first thought that it lay in caves or lakes.",
    ],
    [
      "Most rain falls on the sea",
      "Of 50 drops of rain, 39 fall on the sea and 11 on the land.",
      "The sea covers most of the Earth, and most of the water rises from it.",
    ],
    [
      "Where are the people?",
      "In 2019 Benjamin Abbott and others looked at 464 pictures of the water cycle from around the world.",
      "15 in 100 showed people using water, and 2 in 100 showed a changing climate or pollution.",
    ],
  ],
  people: [
    [
      "Wells",
      "Under the High Plains of the United States, farms pump water faster than rain makes it up.",
      "From about 1950 to 2019 the water sank 5 meters on average, and 81 at the worst place, in Texas.",
    ],
    [
      "Farms",
      "The Aral Sea, in Central Asia, was fed by two rivers. Their water went to irrigate fields.",
      "From 1960 to 2009 the sea lost 88 percent of its area. Since 2005 its small northern part has risen.",
    ],
    [
      "Dams",
      "A dam holds back a river, for power, farms and towns. By 2008 dams had held back 10,800 cubic kilometers.",
      "That water, kept on land, made the sea's rise about 30 millimeters less than it would have been.",
    ],
    [
      "Paving",
      "Rain can't sink into a roof or a road, so more of it runs off at once.",
      "In the United States, paving 1 more percent of a river's land raised its yearly flood by about 3.3 percent.",
    ],
    [
      "A warmer world",
      "Air can hold about 7 percent more water vapor for each degree Celsius that it warms.",
      "So when it rains hard, it can rain harder. The air over the sea has grown moister since 1988.",
    ],
    [
      "How sure is each?",
      "That each of these happens, and that people cause it, is well shown. How much is less sure, and differs by place.",
      "",
    ],
  ],
};

/** How clear step `k`'s own words and marks are. */
const only = (step: number, k: number, last: number): number =>
  (k === 0 ? 1 : ramp(step, k - 0.35, k - 0.05)) *
  (k === last ? 1 : 1 - ramp(step, k + 0.3, k + 0.6));
const written = (shows: WaterView, step: number): Element[] =>
  SAID[shows].flatMap(([title, one, two], i) =>
    shown(`words${i}`, only(step, i, LAST[shows]), () => [
      word("title", title, [-7.45, 3.88], 0.36, "left"),
      word("said", one, [-7.45, 3.46], 0.28, "left"),
      ...(two === ""
        ? []
        : [word("saidToo", two, [-7.45, 3.09], 0.28, "left")]),
    ]),
  );
const note = (key: string, s: string): Element =>
  word(key, s, [-7.45, -3.28], SMALL, "left");
/** Words on the picture's own colors. */
const INK = "#22333d";
const onScene = (
  key: string,
  s: string,
  at: Vec,
  align: "left" | "center" | "right" = "center",
): Element => word(key, s, at, SMALL, align, INK);

const arrowHead = (to: Vec, angle: number, size = 0.13): Vec[] => [
  spoke(to, size, angle + TAU * 0.4),
  to,
  spoke(to, size, angle - TAU * 0.4),
];
/** A thin arrow through places. */
const pointer = (
  key: string,
  way: readonly Vec[],
  color: string,
  width = 0.045,
): Element => {
  const [a, b] = [way.at(-2)!, way.at(-1)!];
  return lines(
    [way, arrowHead(b, libm.atan2(b[1] - a[1], b[0] - a[0]))],
    width,
    { key, stroke: color },
  );
};

// ----- The cycle --------------------------------------------------------------------------------------

/** How clear a name is that is gone before the drops move on. */
const brief = (step: number, k: number): number =>
  only(step, k, LAST.cycle) * (1 - ramp(step, k + 0.06, k + 0.2));
const PLACES = [
  { key: "air", said: "in the air" },
  { key: "land", said: "on the land" },
  { key: "sea", said: "in the sea" },
] as const;
export const TALLY_X = 3.95;
const cycle = (step: number): Element[] => {
  const all = dropsAt(step);
  const n = tally(step);
  const onLand = all[0]!.form === "snow" && all[0]!.place === "land" ? 1 : 0;
  return [
    ...coast({
      sun: step <= 2 ? 1 : 0.55,
      snow: onLand,
      word:
        brief(step, 5) > 0.01
          ? "infiltration"
          : only(step, 6, 6) > 0.01
            ? "groundwater"
            : undefined,
    }),
    group({ key: "clouds" }, clouds(step, all)),
    group({ key: "moving" }, drawnDrops(all)),
    ...shown("names1", brief(step, 1), () => [
      onScene("evaporation", "evaporation", [2.0, 1.55]),
      onScene("transpiration", "transpiration", [-2.5, 1.5]),
    ]),
    ...shown("names2", only(step, 2, 6), () => [
      onScene("condensation", "condensation", [2.05, 0.9]),
    ]),
    ...shown("names3", only(step, 3, 6), () => [
      pointer(
        "wind",
        [
          [0.55, 1.45],
          [-2.6, 1.45],
        ],
        INK,
      ),
      onScene("windSaid", "wind", [-1.0, 1.58]),
    ]),
    ...shown("names4", only(step, 4, 6), () => [
      onScene("precipitation", "precipitation", [2.05, 0.95]),
      pointer(
        "gravity",
        [
          [-0.65, 1.7],
          [-0.65, 0.5],
        ],
        INK,
      ),
      onScene("gravitySaid", "gravity", [-0.5, 1.02], "left"),
    ]),
    ...shown("names5", brief(step, 5), () => [
      onScene("runoff", "runoff", [-4.3, 0.55], "left"),

      word(
        "infiltration",
        "infiltration",
        [-3.34, -1.58],
        SMALL,
        "left",
        "#ffffff",
      ),
    ]),
    ...shown("names6", only(step, 6, 6), () => [
      onScene("riverSaid", "river", [-0.75, -0.42]),

      word(
        "groundwaterSaid",
        "groundwater",
        [-2.4, -2.0],
        0.3,
        "center",
        "#ffffff",
      ),
    ]),
    // The sea is full at every step: the count is of the drops followed.
    word(
      "ofThese",
      `of these ${all.length} drops:`,
      [TALLY_X, 2.72],
      0.26,
      "left",
    ),
    ...PLACES.flatMap(({ key, said }, i) => {
      const y = 2.3 - 1.45 * i;
      const count = n[key];
      return [
        word(`${key}Said`, `${said}: ${count}`, [TALLY_X, y], 0.3, "left"),
        ...(count === 0
          ? []
          : [
              group({ key: `${key}Count` }, [
                soft(
                  Array.from({ length: count }, (_, k) =>
                    tear(
                      [
                        TALLY_X + 0.12 + 0.3 * (k % 12),
                        y - 0.36 - 0.34 * Math.floor(k / 12),
                      ],
                      R,
                    ),
                  ),
                  HUE.drop,
                  { key: "counted" },
                ),
              ]),
            ]),
      ];
    }),
    word("allSaid", `together: ${all.length}`, [TALLY_X, -2.2], 0.3, "left"),
    note(
      "cycleNote",
      "Each drop is 23,000 cubic kilometers. 23 go up in a year, and the sea holds 58,000. The pale dots are gas, unseen.",
    ),
  ];
};

// ----- Close up ---------------------------------------------------------------------------------------

/** A molecule of water: one oxygen and two hydrogens. */
const molecules = (
  key: string,
  at: readonly (readonly [Vec, number])[],
  r: number,
): Element =>
  group({ key }, [
    dots(
      at.flatMap(([c, a]) =>
        [0.91, -0.91].map((d) => {
          const [x, y] = spoke(c, 1.02 * r, a + d);
          return [x, y, 0.62 * r] as const;
        }),
      ),
      HUE.hydrogen,
      { key: "hydrogen" },
    ),
    dots(
      at.map(([[x, y]]) => [x, y, r] as const),
      HUE.oxygen,
      { key: "oxygen" },
    ),
  ]);
export const BOX = { x0: -7.45, x1: 2.6, y0: -3.0, y1: 2.82 };
/** How far the change in a pair of steps has come: 0 at the even one, 1 at the odd. */
export const turned = (step: number, pair: number): number =>
  smoothstep(clamp(step - 2 * pair));
const easedFrom = (a: Vec, b: Vec, t: number, lift = 0): Vec => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t) + lift * 4 * t * (1 - t),
];

const POOL = { across: 16, down: 5, gap: 0.6, top: -0.35 };
/** Every molecule of the pool, and where the ones that break free go. */
export const FREE = [3, 6, 9, 12, 14, 1] as const;
export function pool(t: number): { at: Vec; free: boolean; turn: number }[] {
  return Array.from({ length: POOL.across * POOL.down }, (_, i) => {
    const row = Math.floor(i / POOL.across);
    const col = i % POOL.across;
    const from: Vec = [
      BOX.x0 +
        0.38 +
        POOL.gap * (col + (row % 2) * 0.35) +
        0.16 * (hashed(i, 41) - 0.5),
      POOL.top - 0.3 - 0.52 * row + 0.14 * (hashed(i, 42) - 0.5),
    ];
    const k = row === 0 ? FREE.indexOf(col as 3) : -1;
    const to: Vec = [
      BOX.x0 + 1.1 + 1.55 * Math.max(0, k) + 0.6 * hashed(i, 43),
      0.75 + 1.6 * hashed(i, 44),
    ];
    return {
      at: k < 0 ? from : easedFrom(from, to, t),
      free: k >= 0,
      turn: TAU * hashed(i, 45) + (k < 0 ? 0 : 3 * t),
    };
  });
}
export const DUST: Vec = [-2.4, 0.0];
export const STAY_GAS = 4;
/** The cold air's molecules: most end on the dust, in rings around it. */
export function gas(t: number): { at: Vec; stuck: boolean; turn: number }[] {
  const n = 28;
  return Array.from({ length: n }, (_, i) => {
    const from: Vec = [
      BOX.x0 + 0.45 + 1.42 * (i % 7) + 0.5 * hashed(i, 51),
      BOX.y1 - 0.75 - 1.45 * Math.floor(i / 7) + 0.5 * (hashed(i, 52) - 0.5),
    ];
    const clear =
      Math.hypot(from[0] - DUST[0], from[1] - DUST[1]) < 0.75
        ? ([from[0], from[1] + 0.85] as Vec)
        : from;
    const k = i - STAY_GAS;
    const ring = k < 9 ? 0 : 1;
    const at = ring === 0 ? k / 9 : (k - 9) / 15;
    return k < 0
      ? { at: clear, stuck: false, turn: TAU * hashed(i, 53) }
      : {
          at: easedFrom(
            clear,
            spoke(DUST, 0.62 + 0.46 * ring, TAU * at + 0.2 * ring),
            t,
          ),
          stuck: true,
          turn: lerp(TAU * hashed(i, 53), TAU * at, t),
        };
  });
}
/** From the stem's tube into the leaf, and out through the opening. */
const TUBE: readonly Vec[] = through(
  [
    [-6.3, -3.2],
    [-6.3, -1.2],
    [-6.25, 0.9],
    [-5.6, 1.62],
    [-3.6, 1.66],
    [-2.3, 1.45],
    [-1.75, 0.75],
    [-1.7, -0.3],
    [-1.55, -1.4],
    [-0.9, -2.3],
  ],
  12,
);
export const LEAVE = 5;
const BEADS = 32;
const OUT = 0.735;
/** The molecules along their one way: all move up by as many places as have left. */
export function beads(t: number): { at: Vec; out: boolean; turn: number }[] {
  const apart = (OUT - 0.02) / BEADS;
  return Array.from({ length: BEADS }, (_, i) => {
    const u = 0.02 + apart * (i + 0.5) + apart * LEAVE * t;
    const left = u > OUT;
    const k = i - (BEADS - LEAVE);
    // Once out it is a gas, and flies apart.
    const at = through2(TUBE, left ? OUT + 1.45 * (u - OUT) : u);
    return {
      at: left
        ? ([
            at[0] + 0.75 * (k - 2) * clamp((-0.35 - at[1]) / 1.4),
            at[1],
          ] as Vec)
        : at,
      out: left,
      turn: TAU * hashed(i, 61) + 2 * t,
    };
  });
}
/** Sand: grains in rows, a little uneven, and the gaps between them. */
const SAND = { gap: 0.74, r: 0.315, rows: 6, top: 0.95 };
const RISE = (SAND.gap * Math.sqrt(3)) / 2;
const grainAt = (row: number, col: number): Vec => [
  BOX.x0 + 0.35 + SAND.gap * (col + (row % 2) / 2),
  SAND.top - RISE * row,
];
/** Gap `c` under row `row`: odd and even ones point up and down by turns. */
const gapAt = (row: number, c: number): { at: Vec; down: boolean } => {
  const up = (c + row) % 2 === 0;
  return {
    at: [
      BOX.x0 + 0.35 + (SAND.gap / 2) * (c + 1),
      SAND.top - RISE * row - RISE * (up ? 1 / 3 : 2 / 3),
    ],
    down: !up,
  };
};
export const RAINED = 24;
/** The top of the water once it has sunk. */
export const TABLE = SAND.top - RISE * 4;
/** Each bit of water: where it lay on the sand, and its way down through the gaps. */
const SEEPS: readonly (readonly Vec[])[] = (() => {
  const layer = SAND.rows - 2;
  const at = (row: number, c: number): Vec => gapAt(row, c).at;
  const taken = new Map<number, number>();
  return Array.from({ length: RAINED }, (_, i) => {
    let c = i + 1;
    const way: Vec[] = [at(layer, c)];
    for (let row = layer; row >= 0; row--) {
      // A gap with a grain right over it is left sideways, and any other
      // straight up, between two grains.
      if (gapAt(row, c).down) {
        c += c === 1 || (row % 2 === 0 && c < RAINED) ? 1 : -1;
        way.push(at(row, c));
      }
      way.push([at(row, c)[0], SAND.top - RISE * row]);
      if (row > 0) {
        way.push(at(row - 1, c));
      }
    }
    // Those that go in by one way wait over each other.
    const before = taken.get(c) ?? 0;
    taken.set(c, before + 1);
    const x = at(0, c)[0];
    way.push([x, SAND.top + 0.3 + 0.3 * before]);
    return way.toReversed();
  });
})();
export const seeped = (t: number): Vec[] =>
  SEEPS.map((way, i) => {
    const late = 0.2 * hashed(i, 71);
    return through2(way, smoothstep(clamp((t - late) / 0.78)));
  });
const pairTally = (
  key: string,
  rows: readonly (readonly [string, number])[],
): Element[] => [
  ...rows.map(([s, n], i) =>
    word(`${key}${i}`, `${s}: ${n}`, [3.1, 1.3 - 0.5 * i], 0.3, "left"),
  ),
  word(
    `${key}All`,
    `together: ${rows.reduce((sum, [, n]) => sum + n, 0)}`,
    [3.1, 1.3 - 0.5 * rows.length - 0.15],
    0.3,
    "left",
  ),
];
const close = (step: number): Element[] => {
  const seen = (pair: number): number =>
    (pair === 0 ? 1 : ramp(step, 2 * pair - 0.45, 2 * pair - 0.1)) *
    (pair === 3 ? 1 : 1 - ramp(step, 2 * pair + 1.15, 2 * pair + 1.5));
  return [
    ...shown("evaporating", seen(0), () => {
      const t = turned(step, 0);
      const all = pool(t);
      const gone = all.filter((m) => m.free && m.at[1] > POOL.top).length;
      return [
        facets([box(BOX.x0, BOX.y0, BOX.x1, BOX.y1)], HUES.skyLow, {
          key: "closeAir",
        }),
        facets([box(BOX.x0, BOX.y0, BOX.x1, POOL.top)], HUES.sea, {
          key: "closeWater",
        }),
        strokes(
          all
            .filter((m) => m.free)
            .map(({ at }) => [
              [at[0], at[1] - 0.2],
              [at[0], at[1] - 0.46],
            ]),
          HUE.sun,
          0.06,
          { key: "streaks" },
        ),
        molecules(
          "waterMolecules",
          all.map((m) => [m.at, m.turn] as const),
          0.12,
        ),
        ...[0, 1, 2].map((i) =>
          pointer(
            `warmth${i}`,
            [
              [-5.6 + 3 * i, 2.75],
              [-5.35 + 3 * i, 2.3],
            ],
            "#d98a12",
            0.06,
          ),
        ),
        ...pairTally("evaporated", [
          ["in the water", all.length - gone],
          ["in the air", gone],
        ]),
      ];
    }),
    ...shown("condensing", seen(1), () => {
      const t = turned(step, 1);
      const all = gas(t);
      const stuck = all.filter(
        (m) =>
          m.stuck && Math.hypot(m.at[0] - DUST[0], m.at[1] - DUST[1]) < 1.3,
      ).length;
      return [
        facets([box(BOX.x0, BOX.y0, BOX.x1, BOX.y1)], "#b9cfe0", {
          key: "closeAir",
        }),
        dots([[...DUST, 1.32]], HUES.sea, { key: "newDrop", opacity: 0.6 * t }),
        soft(
          [
            Array.from({ length: 9 }, (_, i) =>
              spoke(DUST, 0.3 + 0.12 * hashed(i, 54), (i / 9) * TAU),
            ),
          ],
          HUES.humus,
          { key: "dust" },
        ),
        molecules(
          "gasMolecules",
          all.map((m) => [m.at, m.turn] as const),
          0.12,
        ),
        ...pairTally("condensed", [
          ["on the dust", t > 0.3 ? stuck : 0],
          ["in the air", all.length - (t > 0.3 ? stuck : 0)],
        ]),
      ];
    }),
    ...shown("transpiring", seen(2), () => {
      const all = beads(turned(step, 2));
      const out = all.filter((m) => m.out).length;
      const leaf: Vec[] = through(
        [
          [-7.0, -3.0],
          [-7.0, 0.6],
          [-6.85, 1.9],
          [-5.9, 2.42],
          [-2, 2.45],
          [1.2, 2.35],
          [2.1, 1.4],
          [2.0, 0.35],
          [1.2, -0.12],
          [-2, -0.2],
          [-4.6, -0.2],
          [-5.45, -0.6],
          [-5.6, -3.0],
        ],
        6,
      );
      return [
        facets([box(BOX.x0, BOX.y0, BOX.x1, BOX.y1)], HUES.skyLow, {
          key: "closeAir",
        }),
        facets([leaf], HUE.leaf, { key: "leaf" }),
        // Cells: a close row under the upper skin, and a loose layer below.
        facets(
          [
            ...Array.from({ length: 11 }, (_, i) =>
              oval([-4.75 + 0.55 * i, 2.16], 0.24, 0.13, 16),
            ),
            ...[-4.5, -3.75, -3.0, -0.35, 0.4, 1.15].flatMap((x, i) => [
              oval([x, 0.95 + 0.1 * (i % 2)], 0.3, 0.22, 18),
              oval([x + 0.2, 0.35 + 0.08 * (i % 2)], 0.3, 0.2, 18),
            ]),
          ],
          HUE.guard,
          { key: "cells", opacity: 0.5 },
        ),
        facets(
          [oval([-1.68, 0.42], 0.52, 0.5, 30), box(-1.95, -0.28, -1.43, 0.2)],
          HUES.skyLow,
          {
            key: "opening",
          },
        ),
        strokes(
          [TUBE.filter(([x, y]) => y > -2.74 && (x < -3 || y > 0.8))],
          HUES.sea,
          0.46,
          { key: "tube" },
        ),
        soft(
          [
            oval([-2.14, -0.06], 0.22, 0.26, 20),
            oval([-1.24, -0.06], 0.22, 0.26, 20),
          ],
          HUE.guard,
          { key: "guards" },
        ),
        molecules(
          "leafMolecules",
          all.map((m) => [m.at, m.turn] as const),
          0.115,
        ),
        onScene("stomaSaid", "an open stoma", [-2.55, -0.55], "right"),
        onScene("stemSaid", "up from the root", [-5.4, -2.3], "left"),
        ...pairTally("transpired", [
          ["in the plant", all.length - out],
          ["in the air", out],
        ]),
      ];
    }),
    ...shown("infiltrating", seen(3), () => {
      const t = turned(step, 3);
      const all = seeped(t);
      const under = all.filter(([, y]) => y < SAND.top + 0.2).length;
      return [
        facets([box(BOX.x0, BOX.y0, BOX.x1, BOX.y1)], HUES.skyLow, {
          key: "closeAir",
        }),
        facets([box(BOX.x0, BOX.y0, BOX.x1, SAND.top)], "#efe3cd", {
          key: "gaps",
        }),
        facets([box(BOX.x0, SAND.top - RISE * 5.42, BOX.x1, TABLE)], HUES.sea, {
          key: "filled",
          opacity: ramp(t, 0.8, 1),
        }),
        facets(
          [box(BOX.x0, BOX.y0, BOX.x1, SAND.top - RISE * 5.42)],
          "#6d5b49",
          {
            key: "clay",
          },
        ),
        facets(
          Array.from({ length: SAND.rows }, (_, row) =>
            Array.from({ length: 16 }, (_, k) => {
              const [x, y] = grainAt(row, k - 1);
              // Cut off where the picture ends.
              return oval([x, y], SAND.r, SAND.r, 26).map(([px, py]): Vec => [
                clamp(px, BOX.x0, BOX.x1),
                py,
              ]);
            }).filter(
              (l) =>
                Math.max(...l.map((p) => p[0])) -
                  Math.min(...l.map((p) => p[0])) >
                0.02,
            ),
          ).flat(),
          HUE.grain,
          { key: "grains" },
        ),
        soft(
          all.map((c) => tear(c, 0.1)),
          HUE.drop,
          { key: "water" },
        ),
        ...shown("waterTable", ramp(t, 0.85, 1), () => [
          lines(
            [
              [
                [BOX.x0, TABLE],
                [BOX.x1 + 0.3, TABLE],
              ],
            ],
            0.045,
            { key: "table", stroke: HUE.drop },
          ),
          word(
            "tableSaid",
            "the water table",
            [BOX.x1 + 0.5, TABLE - 0.09],
            0.28,
            "left",
          ),
        ]),
        word(
          "claySaid",
          "clay, which lets very little through",
          [-2.4, BOX.y0 + 0.13],
          SMALL,
          "center",
          "#ffffff",
        ),
        ...pairTally("sunk", [
          ["on top", all.length - under],
          ["between grains", under],
        ]),
      ];
    }),
    note(
      "closeNote",
      step < 5.5
        ? "Sketches, with molecules drawn far too big. Red is oxygen, and white is hydrogen."
        : "A sketch. Real grains are of all shapes and sizes, and rock holds water in its cracks as well.",
    ),
  ];
};

// ----- Where it is ------------------------------------------------------------------------------------

export const GRID = { across: 40, down: 25, cell: 0.226, x: -7.45, y: 2.72 };
/** How many squares of a thousand each is, to a whole one. */
export const SQUARES = {
  sea: Math.round((1000 * STORES.sea) / ALL),
  ice: Math.round((1000 * STORES.ice) / ALL),
  ground: Math.round((1000 * STORES.ground) / ALL),
  freshGround: Math.round((1000 * FRESH_GROUND * STORES.ground) / ALL),
} as const;
const REST = [
  ["lakes", "lakes"],
  ["frozenSoil", "ice in the soil"],
  ["soil", "wet soil"],
  ["air", "the air"],
  ["reservoirs", "behind dams"],
  ["snow", "snow"],
  ["living", "living things"],
] as const;
export const SPECK = REST.reduce((sum, [k]) => sum + STORES[k], 0);
/** The speck's side, by the squares' own scale. */
export const SPECK_SIDE = GRID.cell * Math.sqrt((1000 * SPECK) / ALL);
export const BIG = 3.25;
const REST_HUES: Readonly<Record<(typeof REST)[number][0], string>> = {
  lakes: HUE.lake,
  frozenSoil: "#a08c9a",
  soil: HUES.soil,
  air: "#9db8cf",
  reservoirs: HUE.people,
  snow: "#c3dbe6",
  living: HUE.land,
};
const cellAt = (i: number): Vec => [
  GRID.x + GRID.cell * (i % GRID.across),
  GRID.y - GRID.cell * (Math.floor(i / GRID.across) + 1),
];
const cells = (from: number, n: number): Vec[][] =>
  Array.from({ length: n }, (_, k) => {
    const [x, y] = cellAt(from + k);
    const g = 0.014;
    return box(x + g, y + g, x + GRID.cell - g, y + GRID.cell - g);
  });
const where = (step: number): Element[] => {
  const { sea, ice, ground, freshGround } = SQUARES;
  const salt = ground - freshGround;
  const rest = ramp(step, 0.45, 0.85);
  const drink = ramp(step, 2.5, 2.85);
  const big = ramp(step, 1.5, 1.85) * (1 - ramp(step, 2.15, 2.4));
  const keys = rest * (1 - ramp(step, 1.15, 1.4) * (1 - ramp(step, 2.5, 2.8)));
  const x = 2.55;
  const top = 1.9;
  // The speck lies in the corner of the last square.
  const [lx, ly] = cellAt(999);
  const wide = (BIG * STORES.lakes) / SPECK;
  let y = top;
  return [
    group({ key: "squares" }, [
      facets(cells(0, sea), HUE.sea, {
        key: "seaSquares",
        opacity: lerp(1, 0.25, rest),
      }),
      facets(cells(sea, salt), HUE.saltGround, { key: "saltGroundSquares" }),
      facets(cells(sea + salt, freshGround), HUE.freshGround, {
        key: "freshGroundSquares",
      }),
      facets(cells(sea + ground, ice), HUE.ice, { key: "iceSquares" }),
      facets(
        [
          box(
            lx + GRID.cell - 0.014 - SPECK_SIDE,
            ly + 0.014,
            lx + GRID.cell - 0.014,
            ly + 0.014 + SPECK_SIDE,
          ),
        ],
        HUE.people,
        { key: "speck" },
      ),
    ]),
    ...shown("seaNamed", 1 - ramp(step, 0.3, 0.6), () => [
      facets([box(x, 1.2, x + 0.3, 1.5)], HUE.sea, { key: "seaKey" }),
      word("seaSaid", "the sea: 962", [x + 0.45, 1.24], 0.32, "left"),
      word("restSaid", "everything else: 38", [x, 0.6], 0.32, "left"),
    ]),
    ...shown("keys", keys, () =>
      (
        [
          [HUE.ice, `ice: ${ice}`],
          [HUE.freshGround, `underground, fresh: ${freshGround}`],
          [HUE.saltGround, `underground, salty: ${salt}`],
          [HUE.sea, `the sea: ${sea}`],
        ] as const
      ).flatMap(([hue, said], i) => [
        facets([box(x, 1.2 - 0.6 * i, x + 0.3, 1.5 - 0.6 * i)], hue, {
          key: `key${i}`,
        }),
        word(`key${i}Said`, said, [x + 0.45, 1.24 - 0.6 * i], 0.3, "left"),
      ]),
    ),
    ...shown("fresh", drink, () => {
      const [ax, ay] = cellAt(sea + salt);
      return [
        word(
          "freshSaid",
          `fresh: ${freshGround} + ${ice} = ${freshGround + ice} of 1,000`,
          [x, -1.45],
          0.3,
          "left",
        ),
        lines(
          [
            [
              [ax, ay + GRID.cell],
              [GRID.x + GRID.cell * GRID.across, ay + GRID.cell],
              [GRID.x + GRID.cell * GRID.across, ay - GRID.cell + GRID.cell],
            ],
          ],
          0.04,
          { key: "freshLine", stroke: HUE.drop },
        ),
      ];
    }),
    ...shown("magnified", big, () => [
      lines(
        [
          [
            [lx + GRID.cell - 0.014, ly + 0.014 + SPECK_SIDE],
            [x, top],
          ],
          [
            [lx + GRID.cell - 0.014, ly + 0.014],
            [x, top - BIG],
          ],
        ],
        0.025,
        { key: "rays" },
      ),
      facets([box(x, top - BIG, x + wide, top)], REST_HUES.lakes, {
        key: "lakesPart",
      }),
      word(
        "lakesSaid",
        "lakes",
        [x + wide / 2, top - BIG / 2],
        0.32,
        "center",
        "#ffffff",
      ),
      ...REST.slice(1).flatMap(([k, said], i) => {
        const h = (BIG * STORES[k]) / (SPECK - STORES.lakes);
        const from = y;
        y -= h;
        const at = top - 0.42 - 0.5 * i;
        return [
          facets([box(x + wide, y, x + BIG, from)], REST_HUES[k], {
            key: `${k}Part`,
          }),
          lines(
            [
              [
                [x + BIG, (from + y) / 2],
                [x + BIG + 0.16, at + 0.09],
              ],
            ],
            0.02,
            { key: `${k}Lead` },
          ),
          word(`${k}Said`, said, [x + BIG + 0.22, at], SMALL, "left"),
        ];
      }),
    ]),
    note(
      "whereNote",
      "Areas to one scale, from Dorigo and others (2021). Water underground is the least sure: 16 to 30 million cubic kilometers.",
    ),
  ];
};

// ----- How much moves ---------------------------------------------------------------------------------

/** How wide an arrow is for a thousand cubic kilometers a year. */
export const WIDTH = 0.0021;
const fat = (
  key: string,
  from: Vec,
  to: Vec,
  carries: number,
  hue: string,
): Element => {
  const w = (WIDTH * carries) / 2;
  const d = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const [ux, uy] = [(to[0] - from[0]) / d, (to[1] - from[1]) / d];
  const head = Math.max(0.16, w * 0.9);
  const wing = Math.max(0.12, w * 1.35);
  const at = (a: number, b: number): Vec => [
    from[0] + ux * a - uy * b,
    from[1] + uy * a + ux * b,
  ];
  return facets(
    [
      [
        at(0, w),
        at(d - head, w),
        at(d - head, wing),
        at(d, 0),
        at(d - head, -wing),
        at(d - head, -w),
        at(0, -w),
      ],
    ],
    hue,
    { key },
  );
};
const whole = (v: number): string => `${Math.round(v)}`;
/** The axis of times, in tenfold steps from a day to ten thousand years. */
export const AGES = { x0: -5.0, x1: 6.2, from: 1 / 365.25, to: 10_000 };
export const ageX = (years: number): number =>
  lerp(
    AGES.x0,
    AGES.x1,
    libm.log(years / AGES.from) / libm.log(AGES.to / AGES.from),
  );
const flow = (step: number): Element[] => {
  const scene = 1 - ramp(step, 1.3, 1.6);
  return [
    ...shown("scene", scene, () => [
      ...coast({ tree: true }),
      group({ key: "arrows" }, [
        fat("seaUp", [1.2, SEA + 0.02], [1.2, 2.2], FLOWS.seaUp, "#f7efd8"),
        fat(
          "seaRain",
          [2.55, 2.2],
          [2.55, SEA + 0.02],
          FLOWS.seaRain,
          HUE.drop,
        ),
        fat("landRain", [-4.35, 2.2], [-4.35, 0.25], FLOWS.landRain, HUE.drop),
        fat("landUp", [-1.45, -0.55], [-1.45, 1.7], FLOWS.landUp, "#f7efd8"),
        fat("carried", [0.3, 2.3], [-3.6, 2.3], CARRIED, "#f7efd8"),
        fat("runoff", [-1.6, -1.25], [0.75, -1.25], RUNOFF, HUE.drop),
      ]),
      onScene("seaUpSaid", whole(FLOWS.seaUp), [1.2, 2.4]),
      onScene("seaRainSaid", whole(FLOWS.seaRain), [2.55, 2.4]),
      onScene("landRainSaid", whole(FLOWS.landRain), [-4.35, 2.4]),
      onScene("landUpSaid", whole(FLOWS.landUp), [-1.45, 1.82]),
      onScene("carriedSaid", whole(CARRIED), [-1.6, 2.45]),
      onScene("runoffSaid", whole(RUNOFF), [-1.75, -1.34], "right"),
    ]),
    ...shown("keyPart", scene * (1 - ramp(step, 0.35, 0.65)), () => [
      word("k0", "pale: up, as gas", [3.7, 1.6], 0.28, "left"),
      word("k1", "blue: down, as water", [3.7, 1.1], 0.28, "left"),
      word("k1b", "46: carried to the land,", [3.7, -1.2], 0.28, "left"),
      word("k1c", "and 46 back to the sea", [3.7, -1.6], 0.28, "left"),
      word(
        "k2",
        `up in all: ${whole(FLOWS.seaUp + FLOWS.landUp)}`,
        [3.7, 0.2],
        0.28,
        "left",
      ),
      word(
        "k3",
        `down in all: ${whole(FLOWS.seaRain + FLOWS.landRain)}`,
        [3.7, -0.3],
        0.28,
        "left",
      ),
    ]),
    ...shown("balance", scene * ramp(step, 0.55, 0.9), () => [
      word("b0", "the sea", [3.7, 1.9], 0.3, "left"),
      word("b1", `out: ${whole(FLOWS.seaUp)}`, [3.7, 1.45], 0.28, "left"),
      word(
        "b2",
        `in: ${whole(FLOWS.seaRain)} + ${whole(RUNOFF)} = ${Math.round(FLOWS.seaRain) + Math.round(RUNOFF)}`,
        [3.7, 1.0],
        0.28,
        "left",
      ),
      word("b3", "the land", [3.7, 0.1], 0.3, "left"),
      word("b4", `in: ${whole(FLOWS.landRain)}`, [3.7, -0.35], 0.28, "left"),
      word(
        "b5",
        `out: ${whole(FLOWS.landUp)} + ${whole(RUNOFF)} = ${Math.round(FLOWS.landUp) + Math.round(RUNOFF)}`,
        [3.7, -0.8],
        0.28,
        "left",
      ),
    ]),
    ...shown("sum", only(step, 2, 3), () => {
      const air = STAYS[0];
      const k = 3.0 / air.flow;
      const [x0, base] = [-5.6, -1.9];
      return [
        facets([box(x0, base, x0 + 1.6, base + k * air.store)], "#9db8cf", {
          key: "airStore",
        }),
        facets([box(x0 + 3.4, base, x0 + 5.0, base + k * air.flow)], HUE.drop, {
          key: "airFlow",
        }),
        word("storeSaid", "in the air now", [x0 + 0.8, base - 0.4], 0.28),
        word("storeIs", String(air.store), [x0 + 0.8, base + 0.28], 0.3),
        word("flowSaid", "falls in a year", [x0 + 4.2, base - 0.4], 0.28),
        word("flowIs", whole(air.flow), [x0 + 4.2, base + 3.15], 0.3),
        word(
          "sum0",
          `${air.store} ÷ ${whole(air.flow)} = ${stayOf(air).toFixed(3)} of a year`,
          [1.6, 0.35],
          0.34,
          "left",
        ),
        word("sum1", `= ${lasts(stayOf(air))}`, [1.6, -0.25], 0.34, "left"),
        word(
          "sum2",
          "stay = what is there ÷ what leaves",
          [1.6, 1.15],
          0.3,
          "left",
        ),
      ];
    }),
    ...shown("ages", ramp(step, 2.55, 2.9), () => {
      const y = -2.1;
      return [
        lines(
          [
            [
              [AGES.x0, y],
              [AGES.x1, y],
            ],
            ...(
              [
                1 / 365.25,
                10 / 365.25,
                100 / 365.25,
                1,
                10,
                100,
                1000,
                10_000,
              ] as const
            ).map((v): Vec[] => [
              [ageX(v), y],
              [ageX(v), y - 0.09],
            ]),
          ],
          0.03,
          { key: "axis" },
        ),
        ...(
          [
            [1 / 365.25, "1 day"],
            [10 / 365.25, "10 days"],
            [1, "1 year"],
            [10, "10"],
            [100, "100"],
            [1000, "1,000"],
            [10_000, "10,000 years"],
          ] as const
        ).map(([v, s], i) => word(`age${i}`, s, [ageX(v), y - 0.4], SMALL)),
        ...STAYS.flatMap((s, i) => {
          const at = 1.75 - 0.95 * i;
          const x = ageX(stayOf(s));
          const hue = ["#7f9db8", HUES.soil, HUE.freshGround, HUE.sea][i]!;
          return [
            facets([box(AGES.x0, at - 0.13, x, at + 0.13)], hue, {
              key: `${s.key}Stay`,
            }),
            word(
              `${s.key}Place`,
              s.said,
              [AGES.x0 - 0.15, at - 0.1],
              0.28,
              "right",
            ),
            word(
              `${s.key}Lasts`,
              lasts(stayOf(s)),
              [x + 0.15, at - 0.1],
              0.28,
              "left",
            ),
          ];
        }),
      ];
    }),
    note(
      "flowNote",
      step < 2.5
        ? "Thousands of cubic kilometers, for about 2000 to 2010 (Rodell and others 2015). Most are known to within 4 to 7 percent."
        : "Worked out here as what is there divided by what moves through. Each step along the line is ten times as long.",
    ),
  ];
};

// ----- What pictures get wrong ------------------------------------------------------------------------

export const SHOWN = { of: 100, people: 15 } as const;
export const RAIN_50 = Math.round(
  (50 * FLOWS.seaRain) / (FLOWS.seaRain + FLOWS.landRain),
);
const wrong = (step: number): Element[] => {
  const scene = 1 - ramp(step, 2.3, 2.6);
  const lake = 1 - ramp(step, 0.45, 0.8);
  const rain = ramp(step, 1.5, 1.85);
  const cloudAt: Vec = [-4.4, 2.15];
  const cave: Vec[] = through(
    [
      [-5.6, -2.0],
      [-4.9, -1.35],
      [-3.4, -1.2],
      [-1.9, -1.4],
      [-1.4, -2.0],
      [-2.4, -2.5],
      [-4.4, -2.55],
      [-5.6, -2.0],
    ],
    8,
  );
  return [
    ...shown("scene", scene, () => [
      ...coast(),
      ...shown("lake", lake, () => [
        facets([cave], "#4a3c30", { key: "cave" }),
        facets([cave.filter(([, y]) => y <= -1.72)], HUE.lake, {
          key: "underLake",
        }),
      ]),
      ...shown("noLake", ramp(step, 0.6, 0.9) * (1 - rain), () => {
        const c: Vec = [-3.5, -1.75];
        const inside: (readonly [number, number, number])[] = [];
        for (let row = -3; row <= 3; row++) {
          for (let col = -4; col <= 4; col++) {
            const x = c[0] + 0.36 * (col + (Math.abs(row) % 2) / 2);
            const y = c[1] + 0.31 * row;
            if (Math.hypot(x - c[0], y - c[1]) < 0.9) {
              inside.push([x, y, 0.15]);
            }
          }
        }
        return [
          dots([[...c, 1.12]], HUES.steel, { key: "lensRim" }),
          dots([[...c, 1.05]], HUES.sea, { key: "lensWater" }),
          dots(inside, HUE.grain, { key: "lensGrains" }),
        ];
      }),
      group({ key: "oneCloud" }, [
        dots(puff(cloudAt, 1.7), HUE.cloud, { key: "puffs" }),
      ]),
      ...shown("fewDrops", 1 - rain, () => [
        soft(
          Array.from({ length: 9 }, (_, i) =>
            tear([-5.1 + 0.17 * i, 1.55 - 0.22 * (i % 3)], 0.07),
          ),
          HUE.drop,
          { key: "shower" },
        ),
      ]),
      ...shown("rain", rain, () => [
        dots(puff([1.9, 2.02], 2.2), HUE.cloud, { key: "seaPuffs" }),
        group({ key: "seaDrops" }, [
          soft(
            Array.from({ length: RAIN_50 }, (_, i) =>
              tear(
                [
                  0.72 + 0.29 * (i % 9) + 0.12 * (Math.floor(i / 9) % 2),
                  1.42 - 0.47 * Math.floor(i / 9),
                ],
                0.08,
              ),
            ),
            HUE.drop,
            { key: "onSea" },
          ),
        ]),
        group({ key: "landDrops" }, [
          soft(
            Array.from({ length: 50 - RAIN_50 }, (_, i) =>
              tear(
                [
                  -5.15 + 0.27 * (i % 6) + 0.1 * Math.floor(i / 6),
                  1.5 - 0.4 * Math.floor(i / 6),
                ],
                0.08,
              ),
            ),
            HUE.drop,
            { key: "onLand" },
          ),
        ]),
      ]),
    ]),
    ...shown("hunt", only(step, 0, 3), () => [
      word("h0", "1. Where is the water", [3.7, 1.2], 0.28, "left"),
      word("h0b", "under the ground?", [3.98, 0.82], 0.28, "left"),
      word("h1", "2. Where does it rain?", [3.7, 0.2], 0.28, "left"),
      word("h2", "3. Who is missing?", [3.7, -0.42], 0.28, "left"),
    ]),
    ...shown("lensWords", only(step, 1, 3), () => [
      word("lensSaid", "up close: grains,", [3.7, 0.9], 0.28, "left"),
      word("lensToo", "with water between them", [3.7, 0.5], 0.28, "left"),
    ]),
    ...shown("rainSaid", only(step, 2, 3), () => [
      word("r0", `on the sea: ${RAIN_50}`, [3.7, 0.9], 0.32, "left"),
      word("r1", `on the land: ${50 - RAIN_50}`, [3.7, 0.35], 0.32, "left"),
    ]),
    ...shown("gallery", ramp(step, 2.55, 2.9), () => {
      const [w, h] = [0.56, 0.44];
      const at = (i: number): Vec => [
        -7.45 + 0.68 * (i % 20),
        1.9 - 0.62 * Math.floor(i / 20),
      ];
      // Scattered among them.
      const has = (i: number): boolean =>
        (i * 37 + 11) % SHOWN.of < SHOWN.people;
      const all = Array.from({ length: SHOWN.of }, (_, i) => i);
      const frames = (is: readonly number[]): Vec[][] =>
        is.map((i) => {
          const [x, y] = at(i);
          return box(x, y, x + w, y + h);
        });
      return [
        facets(frames(all), HUES.skyLow, { key: "pictures" }),
        facets(
          all.map((i) => {
            const [x, y] = at(i);
            return [
              [x, y],
              [x, y + 0.14],
              [x + 0.15, y + 0.3],
              [x + 0.33, y + 0.12],
              [x + w, y + 0.08],
              [x + w, y],
            ] as Vec[];
          }),
          HUE.land,
          { key: "hillsides" },
        ),
        group({ key: "withPeople" }, [
          dots(
            all.filter(has).map((i) => {
              const [x, y] = at(i);
              return [x + 0.42, y + 0.33, 0.055] as const;
            }),
            HUE.people,
            { key: "heads" },
          ),
          facets(
            all.filter(has).map((i) => {
              const [x, y] = at(i);
              return box(x + 0.36, y + 0.06, x + 0.48, y + 0.27);
            }),
            HUE.people,
            { key: "bodies" },
          ),
        ]),
        word(
          "g0",
          "100 pictures, and the 15 that show people",
          [-7.45, -1.3],
          0.3,
          "left",
        ),
        word(
          "g1",
          "By their count, the fresh water that people take up now equals half of what",
          [-7.45, -1.95],
          0.28,
          "left",
        ),
        word(
          "g2",
          "all the rivers carry to the sea.",
          [-7.45, -2.35],
          0.28,
          "left",
        ),
      ];
    }),
    note(
      "wrongNote",
      step < 2.5
        ? "The coast is a sketch. What the students thought is from Bair (2008), and where rain falls from Rodell and others (2015)."
        : "Abbott and others, Nature Geoscience, 2019. The little pictures stand for theirs, and aren't copies.",
    ),
  ];
};

// ----- What people change -----------------------------------------------------------------------------

/** Meters the water sank under the High Plains, about 1950 to 2019: on average, and at most (McGuire and Strauch 2024). */
export const SANK = { average: 16.5 * 0.3048, most: 265 * 0.3048 } as const;
export const METER = 0.04;
/** The Aral Sea's area in 1960, in square kilometers, and how much of it was left in 2009 (Micklin 2016). */
export const ARAL = { was: 67_499, left: 0.12 } as const;
export const ARAL_SIDE = 3.9;
/** Percent more flood for each percent of the land paved, and the range it is likely in (Blum and others 2020). */
export const PAVED = { more: 3.3, low: 1.9, high: 4.7 } as const;
/** Percent more vapor that air can hold for each degree. */
export const HOLDS = 7;
const SURE: readonly (readonly [string, string, string])[] = [
  [
    "Wells",
    "measured, in thousands of wells",
    "sure: it began when the pumping did",
  ],
  [
    "Farms",
    "measured, by maps and satellites",
    "sure that irrigation was the main cause",
  ],
  ["Dams", "added up, dam by dam", "a fair estimate, not a measurement"],
  [
    "Paving",
    "worked out from 280 river gauges",
    "sure that it adds; by how much varies, 1.9 to 4.7",
  ],
  [
    "Warming",
    "measured since 1988, over the sea",
    "sure of the vapor, and that people did it",
  ],
];
const people = (step: number): Element[] => [
  ...shown("wells", only(step, 0, 5), () => {
    const top = 1.5;
    const was = 0.9;
    const well = (
      key: string,
      x: number,
      sank: number,
      said: string,
    ): Element[] => {
      const now = was - METER * sank;
      return [
        facets([box(x - 2.5, now, x + 2.5, was)], "#d9c6a2", {
          key: `${key}Dry`,
        }),
        facets([box(x - 0.07, now - 0.12, x + 0.07, top + 0.35)], HUES.steel, {
          key: `${key}Pipe`,
        }),
        facets([box(x - 0.25, top + 0.3, x + 0.25, top + 0.5)], HUE.people, {
          key: `${key}Pump`,
        }),
        lines(
          [
            [
              [x - 2.5, was],
              [x + 2.5, was],
            ],
          ],
          0.04,
          { key: `${key}Was`, stroke: HUE.drop },
        ),
        onScene(
          `${key}Said`,
          said,
          [x + 0.2, sank > 20 ? now + 0.18 : now - 0.38],
          "left",
        ),
      ];
    };
    return [
      facets([box(-7.45, top, 7.45, 2.82)], HUES.skyLow, { key: "wellSky" }),
      facets([box(-7.45, was, 7.45, top)], HUES.soil, { key: "wellSoil" }),
      facets([box(-7.45, -3.0, 7.45, was)], "#8fa9b8", { key: "wetGround" }),
      ...well(
        "average",
        -4.0,
        SANK.average,
        `on average: ${whole(SANK.average)} meters`,
      ),
      ...well("most", 2.4, SANK.most, `the most: ${whole(SANK.most)} meters`),
      onScene(
        "wasSaid",
        "where the water stood about 1950",
        [7.2, was + 0.14],
        "right",
      ),
    ];
  }),
  ...shown("farms", only(step, 1, 5), () => {
    const left = ARAL_SIDE * Math.sqrt(ARAL.left);
    const base = -1.95;
    return [
      facets([box(-6.6, base, -6.6 + ARAL_SIDE, base + ARAL_SIDE)], HUE.lake, {
        key: "aralWas",
      }),
      lines(
        [
          [
            ...box(0.6, base, 0.6 + ARAL_SIDE, base + ARAL_SIDE),
            [0.6, base] as Vec,
          ],
        ],
        0.03,
        { key: "aralLine" },
      ),
      facets([box(0.6, base, 0.6 + left, base + left)], HUE.lake, {
        key: "aralLeft",
      }),
      word("was0", "1960", [-4.65, base - 0.45], 0.3),
      word("was1", "67,500 square kilometers", [-4.65, base - 0.85], 0.28),
      word("left0", "2009", [2.55, base - 0.45], 0.3),
      word("left1", "88 percent gone", [2.55, base - 0.85], 0.28),
    ];
  }),
  ...shown("dams", only(step, 2, 5), () => [
    facets([box(-7.45, -2.6, 7.45, 2.6)], HUES.skyLow, { key: "damSky" }),
    facets([box(-7.45, -1.7, 0.35, 1.5)], HUE.lake, { key: "held" }),
    facets([box(0.9, -1.7, 7.45, -1.25)], HUE.lake, { key: "below" }),
    facets(
      [
        [
          [0.1, -1.7],
          [0.1, 1.95],
          [0.6, 1.95],
          [1.7, -1.7],
        ],
      ],
      HUE.wall,
      { key: "damWall" },
    ),
    facets([box(-7.45, -2.6, 7.45, -1.7)], HUES.soil, { key: "damBed" }),
    onScene(
      "heldSaid",
      "held back: 10,800 cubic kilometers in all",
      [-3.6, 0.05],
    ),
    onScene("belowSaid", "what goes on down the river", [4.6, -0.95]),
  ]),
  ...shown("paving", only(step, 3, 5), () => {
    const side = (key: string, x: number, paved: boolean): Element[] => {
      const n = 12;
      const sinks = paved ? 2 : 9;
      return [
        facets([box(x - 3.3, -1.1, x + 3.3, 2.7)], HUES.skyLow, {
          key: `${key}Sky`,
        }),
        facets([box(x - 3.3, -2.3, x + 3.3, -0.2)], HUES.soil, {
          key: `${key}Soil`,
        }),
        facets(
          [box(x - 3.3, -0.3, x + 3.3, -0.14)],
          paved ? HUE.wall : HUES.grass,
          { key: `${key}Top` },
        ),
        ...(paved
          ? [
              facets([box(x - 2.6, -0.14, x - 1.3, 1.1)], "#b98d6a", {
                key: "house",
              }),
              facets(
                [
                  [
                    [x - 2.8, 1.1],
                    [x - 1.95, 1.75],
                    [x - 1.1, 1.1],
                  ],
                ],
                "#8a5a48",
                { key: "roof" },
              ),
            ]
          : []),
        soft(
          Array.from({ length: n }, (_, i) => {
            const at = x - 2.75 + 0.5 * i;
            return tear(
              i < sinks
                ? [at, -0.75 - 0.35 * (i % 3)]
                : [at - (paved ? 0.0 : 0), 0.0],
              0.1,
            );
          }),
          HUE.drop,
          { key: `${key}Drops` },
        ),
        word(
          `${key}Said`,
          paved ? "paved: most runs off" : "open: most sinks in",
          [x, -2.68],
          0.28,
        ),
      ];
    };
    return [...side("open", -4.1, false), ...side("paved", 4.1, true)];
  }),
  ...shown("warmer", only(step, 4, 5), () => {
    const side = (
      key: string,
      x: number,
      n: number,
      said: string,
    ): Element[] => [
      facets(
        [box(x - 3.0, -2.2, x + 3.0, 2.5)],
        key === "cool" ? "#b9cfe0" : "#eccfae",
        {
          key: `${key}Air`,
        },
      ),
      dots(
        Array.from(
          { length: n },
          (_, i) =>
            [
              x - 2.72 + 0.5 * (i % 11) + 0.2 * (hashed(i, 91) - 0.5) + 0.2,
              2.2 - 0.44 * Math.floor(i / 11) + 0.16 * (hashed(i, 92) - 0.5),
              0.085,
            ] as const,
        ),
        HUE.drop,
        { key: `${key}Vapor` },
      ),
      word(`${key}Said`, said, [x, -2.65], 0.28),
    ];
    return [
      ...side("cool", -4.0, 100, "full air: 100 molecules of water"),
      ...side("warm", 4.0, 100 + HOLDS, `1 °C warmer: room for ${100 + HOLDS}`),
    ];
  }),
  ...shown("sure", ramp(step, 4.55, 4.9), () =>
    SURE.flatMap(([a, b, c], i) => {
      const y = 1.95 - 0.92 * i;
      return [
        facets([box(-5.65, y - 0.34, 7.45, y + 0.42)], HUE.plate, {
          key: `row${i}`,
          opacity: 0.14,
        }),
        facets([box(-7.45, y - 0.34, -5.65, y + 0.42)], HUE.sea, {
          key: `name${i}`,
        }),
        word(`sure${i}`, a, [-7.25, y - 0.06], 0.3, "left", "#ffffff"),
        word(`how${i}`, b, [-5.4, y - 0.06], 0.28, "left"),
        word(`so${i}`, c, [-0.1, y - 0.06], 0.28, "left"),
      ];
    }),
  ),
  note(
    "peopleNote",
    [
      "To scale, up and down. McGuire and Strauch, US Geological Survey, 2024. Some places rose.",
      "Areas to one scale, but not the sea's shape. Micklin 2016.",
      "A sketch. Chao, Wu and Li 2008.",
      "A sketch of the cause: the drops aren't counts. Blum and others 2020, from 39 years of floods.",
      "Counts to scale. Real air holds less than it could, most of the time. Stephens and others 2020; Santer and others 2007.",
      "These are changes that were measured, not what to do about them.",
    ][Math.min(5, Math.round(step))]!,
  ),
];

// ----- The whole ------------------------------------------------------------------------------------------

export interface WaterCycleBuild {
  readonly shows: WaterView;
  readonly step: number;
  readonly outline?: string | undefined;
}
const drawing = ({ shows, step }: WaterCycleBuild): Element[] => {
  switch (shows) {
    case "cycle":
      return cycle(step);
    case "close":
      return close(step);
    case "where":
      return where(step);
    case "flow":
      return flow(step);
    case "wrong":
      return wrong(step);
    default:
      return people(step);
  }
};
/** Under an outline, what is solid, and the fills inked inside it. */
const SOLID = [
  "sky",
  "sea",
  "land",
  "evaporating",
  "condensing",
  "transpiring",
  "infiltrating",
  "squares",
  "scene",
  "sum",
  "ages",
  "gallery",
  "wells",
  "farms",
  "dams",
  "paving",
  "warmer",
  "sure",
];
const INKED = [
  "earth",
  "closeAir",
  "seaSquares",
  "airFlow",
  "seaStay",
  "pictures",
  "wetGround",
  "aralWas",
  "held",
  "openSoil",
  "coolAir",
  ...SURE.map((_, i) => `name${i}`),
];
export const drawWaterCycle = (b: WaterCycleBuild): Element[] => [
  group(
    { key: "waterCycle", trueColor: true, scaleWidth: true },
    lined(
      [...drawing(b), ...written(b.shows, b.step)],
      b.outline,
      SOLID,
      INKED,
    ),
  ),
];
export const WATER_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function waterAnchors({
  shows,
  step,
}: WaterCycleBuild): Record<string, Vec> {
  switch (shows) {
    case "cycle":
      return {
        sea: [2.9, SEA - 1.2],
        river: [-3.4, groundAt(-3.4) + 0.05],
        groundwater: [-5.4, tableAt(-5.4) - 0.5],
        oak: [OAK_AT, groundAt(OAK_AT) + 1.0],
        snowcap: [-6.05, groundAt(-6.05)],
      };
    case "close":
      return step < 1.15
        ? { evaporating: [-2.4, POOL.top] }
        : step >= 1.9 && step < 3.15
          ? { dust: DUST }
          : step >= 3.9 && step < 5.15
            ? { opening: [-1.7, 0] }
            : step >= 5.9
              ? { grains: grainAt(1, 5) }
              : {};
    case "where":
      return { squares: [-4, 1] };
    case "flow":
      return step <= 1.3
        ? {
            seaUp: [1.2, 0.6],
            seaRain: [2.55, 0.6],
            landRain: [-4.35, 1.2],
            landUp: [-1.45, 0.8],
            carried: [-1.6, 2.35],
            runoff: [-0.4, -1.25],
          }
        : {};
    case "wrong":
      return step < 0.4 ? { lake: [-3.5, -1.9] } : {};
    default:
      return {};
  }
}

/** When each part that comes and goes is drawn. */
const VIEW = (v: WaterView, more = ""): string =>
  `is drawn with "shows": "${v}"${more}`;
const DRAWN: Readonly<Record<string, string>> = {
  moving: VIEW("cycle", ", the default"),
  sea: VIEW("cycle", ', the default, and with "flow" and "wrong"'),
  oak: VIEW("cycle", ', the default, and with "flow" and "wrong"'),
  river: VIEW("cycle", ', the default, and with "flow" and "wrong"'),
  snowcap: VIEW("cycle", ', the default, and with "flow" and "wrong"'),
  groundwater: VIEW("cycle", ', the default, and with "flow" and "wrong"'),
  seaCloud: VIEW("cycle", ", the default, from step 2 to 3"),
  landCloud: VIEW("cycle", ", the default, from step 2 to 3"),
  blownCloud: VIEW("cycle", ", the default, from step 2 to 3"),
  evaporating: VIEW("close", " at steps 0 and 1"),
  condensing: VIEW("close", " at steps 2 and 3"),
  dust: VIEW("close", " at steps 2 and 3"),
  transpiring: VIEW("close", " at steps 4 and 5"),
  opening: VIEW("close", " at steps 4 and 5"),
  infiltrating: VIEW("close", " at steps 6 and 7"),
  grains: VIEW("close", " at steps 6 and 7"),
  squares: VIEW("where"),
  magnified: VIEW("where", " at step 2"),
  seaUp: VIEW("flow", " at steps 0 and 1"),
  seaRain: VIEW("flow", " at steps 0 and 1"),
  landRain: VIEW("flow", " at steps 0 and 1"),
  landUp: VIEW("flow", " at steps 0 and 1"),
  carried: VIEW("flow", " at steps 0 and 1"),
  runoff: VIEW("flow", " at steps 0 and 1"),
  ages: VIEW("flow", " at step 3"),
  lake: VIEW("wrong", " at step 0"),
  rain: VIEW("wrong", " at step 2"),
  gallery: VIEW("wrong", " at step 3"),
  wells: VIEW("people", " at step 0"),
  farms: VIEW("people", " at step 1"),
  dams: VIEW("people", " at step 2"),
  paving: VIEW("people", " at step 3"),
  warmer: VIEW("people", " at step 4"),
  sure: VIEW("people", " at step 5"),
};

const props = z.object({
  asset: z.string().optional(),
  /** "cycle" twenty-three drops going around one coast; "close" evaporation, condensation, transpiration and infiltration by molecules and grains; "where" all the water there is, as 1,000 squares; "flow" how much moves in a year, and how long it stays; "wrong" what most pictures get wrong; "people" wells, farms, dams, paving and warming, and how sure each is. */
  shows: z.enum(WATER_VIEWS).default("cycle"),
  /** "cycle": 0 at rest, 1 up, 2 clouds, 3 wind, 4 falling, 5 downhill and into the ground, 6 back. "close", before and after: 0 and 1 evaporation, 2 and 3 condensation, 4 and 5 transpiration, 6 and 7 infiltration. "where": 0 the sea, 1 ice and underground, 2 the rest magnified, 3 what is fresh. "flow": 0 a year, 1 in and out, 2 nine days in the air, 3 four places. "wrong": 0 the usual picture, 1 no lake, 2 rain on the sea, 3 no people. "people": 0 wells, 1 farms, 2 dams, 3 paving, 4 warming, 5 how sure. The first unless given. */
  step: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): WaterCycleBuild {
  const last = LAST[p.shows];
  if (p.step < 0 || p.step > last) {
    throw new RenderError(
      `with "shows": "${p.shows}", "step" goes from 0 to ${last}, and not ${p.step}`,
      "step",
    );
  }
  return {
    shows: p.shows,
    step: p.step,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const WaterCycle = component({
  describe:
    "The water cycle: drops going from the sea to clouds, rain, rivers and the ground and back, each change close up, where Earth's water is, how long it stays, and what people change.",
  props,
  presets: "asset",
  render: (p: Props) => drawWaterCycle(buildOf(p)),
  anchors: (p: Props) => waterAnchors(buildOf(p)),
  bounds: () => WATER_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(
      drawWaterCycle(buildOf({ ...p, outline: undefined })),
    );
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
