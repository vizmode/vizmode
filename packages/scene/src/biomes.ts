/**
 * Ecosystems, biomes and biodiversity (notebooks/assets.md, "Ecosystems
 * and biomes"): a pond as one ecosystem, and what taking the fish away
 * does on land; that an ecosystem has no set size; the world's biomes on
 * the chart of warmth and rain and on the map, as one set of tiles; why
 * the bands run as they do, and why a mountain repeats them; the sea by
 * depth; what biodiversity counts, how many species there are and where;
 * and what is changing, with how sure each number is.
 *
 * The world is 2,932 tiles of one area (biomes-tiles.ts), so a share of
 * the land is a count of them. A tile has a place on the map, and another
 * on the chart by its warmth and rain, and moves from one to the other.
 */

import { KIN } from "./biomes-kin.ts";
import type { Kin, KinKey } from "./biomes-kin.ts";
import { TILE_ROWS } from "./biomes-tiles.ts";
import { lined } from "./cell-draw.ts";
import { dots, facets, soft } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { borrowed } from "./cycle-place.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { drawnKeys } from "./unseen.ts";

export const BIOME_VIEWS = [
  "pond",
  "without",
  "sizes",
  "chart",
  "world",
  "bands",
  "mountain",
  "sea",
  "measure",
  "species",
  "trees",
  "change",
] as const;
export type BiomeView = (typeof BIOME_VIEWS)[number];
export const LAST: Readonly<Record<BiomeView, number>> = {
  pond: 1,
  without: 1,
  sizes: 3,
  chart: 7,
  world: 1,
  bands: 2,
  mountain: 1,
  sea: 2,
  measure: 2,
  species: 2,
  trees: 1,
  change: 3,
};
export interface BiomesBuild {
  readonly shows: BiomeView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- The land in tiles ------------------------------------------------------------------------

/** What each tile's letter stands for, and its color on the map and the chart. */
export const BIOMES = {
  F: { name: "tropical rainforest", color: "#1c7a4c" },
  D: { name: "tropical dry forest", color: "#93ad35" },
  S: { name: "savanna", color: "#e5b92e" },
  X: { name: "desert", color: "#dd8a4b" },
  M: { name: "Mediterranean scrub", color: "#b5467f" },
  G: { name: "temperate grassland", color: "#b9a878" },
  T: { name: "temperate forest", color: "#57b25f" },
  B: { name: "taiga", color: "#27808c" },
  U: { name: "tundra", color: "#8ea9cf" },
  H: { name: "mountain grassland", color: "#8a75b5" },
  I: { name: "ice and rock", color: "#cfd8dd" },
} as const;
export type BiomeKey = keyof typeof BIOMES;
const KEYS = Object.keys(BIOMES) as BiomeKey[];
export interface Tile {
  readonly col: number;
  readonly row: number;
  readonly biome: BiomeKey;
  /** Mean warmth in °C and rain in mm a year; none under ice. */
  readonly warmth?: number;
  readonly rain?: number;
}
const numberOf = (s: string, i: number): number => {
  const n = s.charCodeAt(i) - 35;
  // "~" stands for the backslash, which a string would have to escape.
  return n === 91 ? 57 : n;
};
export const TILES: readonly Tile[] = TILE_ROWS.flatMap((line) => {
  const [row, ...runs] = line.split(" ");
  return runs.flatMap((run) => {
    const at = run.indexOf(":");
    const out: Tile[] = [];
    for (
      let i = at + 1, col = Number(run.slice(0, at));
      i < run.length;
      col += 1
    ) {
      const biome = run[i] as BiomeKey;
      if (biome === "I") {
        out.push({ col, row: Number(row), biome });
        i += 1;
      } else {
        out.push({
          col,
          row: Number(row),
          biome,
          warmth: numberOf(run, i + 1) / 2 - 17,
          rain: numberOf(run, i + 2) * 50,
        });
        i += 3;
      }
    }
    return out;
  });
});
/** A tile's area, in thousands of square kilometers. */
export const TILE_AREA = 50;
const OF: Readonly<Record<BiomeKey, readonly Tile[]>> = Object.fromEntries(
  KEYS.map((k) => [k, TILES.filter((t) => t.biome === k)]),
) as never;
/** How much of the land a biome has, in hundredths. */
export const shareOf = (k: BiomeKey): number =>
  (100 * OF[k].length) / TILES.length;

/** Equal Earth's height of a latitude, on a sphere of radius 1 (Šavrič and others 2018). */
export function northing(lat: number): number {
  const t = libm.asin((Math.sqrt(3) / 2) * libm.sin((lat * Math.PI) / 180));
  const t2 = t * t;
  const t6 = t2 * t2 * t2;
  return t * (1.340264 - 0.081106 * t2 + t6 * (0.000893 + 0.003796 * t2));
}
/** A tile's side on that sphere. */
const SIDE = Math.sqrt(50_000) / 6371.0072;
/** The latitude of a row's middle. */
export function latitudeOf(row: number): number {
  const y = (row + 0.5) * SIDE;
  let [a, b] = [-90, 90];
  for (let i = 0; i < 30; i += 1) {
    const m = (a + b) / 2;
    if (northing(m) < y) {
      a = m;
    } else {
      b = m;
    }
  }
  return (a + b) / 2;
}
interface MapAt {
  readonly side: number;
  readonly at: Vec;
}
const onMap = (m: MapAt, t: Tile): Vec => [
  m.at[0] + (t.col + 0.5) * m.side,
  m.at[1] + (t.row + 0.5) * m.side,
];
const latAt = (m: MapAt, lat: number): number =>
  m.at[1] + (northing(lat) / SIDE) * m.side;
/** The land's mean warmth and rain in each ten degrees of latitude, ice left out. */
export interface Band {
  readonly from: number;
  readonly tiles: number;
  readonly warmth: number;
  readonly rain: number;
}
export const BANDS: readonly Band[] = (() => {
  const by = new Map<number, Tile[]>();
  for (const t of TILES) {
    if (t.biome !== "I") {
      const from = Math.floor(latitudeOf(t.row) / 10) * 10;
      by.set(from, [...(by.get(from) ?? []), t]);
    }
  }
  const mean = (all: readonly number[]): number =>
    all.reduce((a, b) => a + b, 0) / all.length;
  return [...by]
    .sort(([a], [b]) => b - a)
    .map(([from, all]) => ({
      from,
      tiles: all.length,
      warmth: mean(all.map((t) => t.warmth!)),
      rain: mean(all.map((t) => t.rain!)),
    }));
})();

// ----- What was measured ------------------------------------------------------------------------

/** One real place in each biome, its warmth and rain measured at a weather station, 1991 to 2020 (DWD's world averages). */
export interface Place {
  readonly biome: BiomeKey;
  readonly where: string;
  readonly warmth: number;
  readonly rain: number;
}
export const PLACES: readonly Place[] = [
  { biome: "F", where: "Manaus, Brazil", warmth: 27.4, rain: 2362 },
  { biome: "S", where: "Bamako, Mali", warmth: 28.0, rain: 947 },
  { biome: "X", where: "Tucson, Arizona", warmth: 21.5, rain: 269 },
  { biome: "M", where: "Marseille, France", warmth: 15.9, rain: 532 },
  { biome: "G", where: "Bismarck, North Dakota", warmth: 6.2, rain: 484 },
  { biome: "T", where: "Białystok, Poland", warmth: 7.7, rain: 610 },
  { biome: "B", where: "Fairbanks, Alaska", warmth: -2.0, rain: 296 },
  { biome: "U", where: "Utqiagvik, Alaska", warmth: -10.1, rain: 137 },
];
/** Three stations by one mountain, the Santa Catalinas of Arizona (NOAA's averages, 1991 to 2020): meters up, °C, and mm a year where it was measured. */
export const STATIONS = [
  { name: "Tucson", up: 777, warmth: 21.4, rain: 269.5 },
  { name: "Oracle", up: 1375, warmth: 16.8, rain: 551.2 },
  { name: "Willow Canyon", up: 2142, warmth: 13.3 },
] as const;
/** The sea (NOAA): its area in millions of square kilometers, and its mean depth in meters. */
export const SEA = { area: 360, deep: 3682, light: 200 } as const;
/** How thick the layer is that land life is taken to fill here, from roots to treetops, in meters. */
export const LAND_LAYER = 100;
/** Of 100 parts of the room for life: the land, the sea with light, and the sea below it, in cubic kilometers and as whole parts. */
export function room(): { land: number; lit: number; dark: number } {
  const land = (TILES.length * TILE_AREA * 1000 * LAND_LAYER) / 1000;
  const lit = (SEA.area * 1e6 * SEA.light) / 1000;
  const dark = (SEA.area * 1e6 * (SEA.deep - SEA.light)) / 1000;
  const all = land + lit + dark;
  return {
    land: (100 * land) / all,
    lit: (100 * lit) / all,
    dark: (100 * dark) / all,
  };
}
/** Living species named by 2020 (Li and others 2025), and estimates of all there are. */
export const NAMED = 1_962_217;
export const ESTIMATES = [
  {
    key: "few",
    from: 2e6,
    to: 8e6,
    says: "2 to 8 million",
    who: "Costello and others, 2013",
  },
  {
    key: "middle",
    from: 7.4e6,
    to: 10e6,
    says: "7.4 to 10 million",
    who: "Mora and others, 2011: bacteria aside",
  },
  {
    key: "many",
    from: 563e6,
    to: 2.2e9,
    says: "0.6 to 2.2 billion",
    who: "Li and Wiens, 2023: with what lives on each insect",
  },
  {
    key: "most",
    from: 1e12,
    to: 1e12,
    says: "a trillion or more",
    who: "Locey and Lennon, 2016: microbes alone",
  },
] as const;
/** Estimated tree species by continent, and in all (Cazzolla Gatti and others 2022). */
export const TREES = [
  { where: "South America", kinds: 31_112 },
  { where: "Europe and Asia", kinds: 16_264 },
  { where: "Africa", kinds: 11_875 },
  { where: "North America", kinds: 11_131 },
  { where: "Oceania", kinds: 8_235 },
] as const;
export const TREES_IN_ALL = 73_274;
export const TREES_EACH = 500;
/** What is left of each, in hundredths of what there was. */
export const CHANGES = [
  {
    key: "insectsLeft",
    left: 24,
    what: "Flying insects, by weight",
    where: "63 nature reserves in Germany, 1989 to 2016",
    sure: "The same traps each time. But it is one country, and the cause isn't known.",
  },
  {
    key: "leftStanding",
    left: 54,
    what: "Trees, by number",
    where: "the whole world, since people began to farm",
    sure: "Worked out from a model, not counted, so it is the least sure of the four.",
  },
  {
    key: "reefsLeft",
    left: 71,
    what: "Reefs whose mix of corals held",
    where: "Great Barrier Reef, Australia, through the heat of 2016",
    sure: "Followed for eight months, over 3,863 reefs. What came later isn't in it.",
  },
  {
    key: "cameBack",
    left: 93,
    what: "Humpback whales, back from 450",
    where: "the western South Atlantic, by 2019",
    sure: "Counts and a model: it could be 73 to 100. Hunted for over a century, then protected.",
  },
] as const;

// ----- Colors and words -----------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  card: "#f3f1ec",
  cardRim: "#d8d4ca",
  axis: "#8d8a83",
  line: "#5b616b",
  sky: "#dcebf3",
  water: "#8cc3da",
  deep: "#4f93b8",
  mud: "#8a7355",
  soil: "#a88a62",
  turf: "#86a95a",
  leaf: "#4d8a3f",
  leafDark: "#35702f",
  trunk: "#7a5c3e",
  sun: "#f2b632",
  more: "#137f7b",
  less: "#c5386c",
  dark: "#16384f",
  twilight: "#2c6a8e",
  lit: "#8ecbe0",
} as const;
const BEHIND = { container: false } as const;
type Side = "left" | "center" | "right";
const on = (
  key: string,
  says: readonly string[],
  [x, y]: Vec,
  align: Side = "left",
  size = 0.26,
  fill: string = INK,
): Element[] =>
  says.map((s, i) =>
    word(`${key}${i}`, s, [x, y - i * size * 1.42], size, align, fill),
  );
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
const shut = (line: readonly Vec[]): P.Path => P.polyline(line, true);
const blocks = (
  key: string,
  all: readonly Box[],
  fill: string,
  extra: Record<string, unknown> = {},
): Element[] =>
  all.length === 0
    ? []
    : [
        path(
          all.flatMap(([x0, y0, x1, y1]) => shut(box(x0, y0, x1, y1))),
          { key, fill, stroke: null, ...BEHIND, ...extra },
        ),
      ];
const PAGE: Box = [-7.4, -3.2, 7.4, 2.95];
const LEFT: Box = [-7.4, -3.2, -0.12, 2.95];
const RIGHT: Box = [0.12, -3.2, 7.4, 2.95];
const paper = (key: string, at: Box): Element =>
  group({ key }, [
    ...blocks("paper", [at], HUE.card),
    path(shut(box(...at)), {
      key: "paperRim",
      fill: null,
      stroke: HUE.cardRim,
      width: 0.03,
    }),
  ]);
const cards = (): Element[] => [
  paper("leftCard", LEFT),
  paper("rightCard", RIGHT),
];
const grid = (
  n: number,
  wide: number,
  [x, y]: Vec,
  dx: number,
  dy = dx,
): Vec[] =>
  Array.from({ length: n }, (_, i): Vec => [
    x + (i % wide) * dx,
    y - Math.floor(i / wide) * dy,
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
/** A number as people write it: 1,447. */
const count = (n: number): string => `${n}`.replace(/\B(?=(\d{3})+$)/g, ",");

/** A card that comes with a step, there before what is on it, so that no word is read on a half-gone card. */
const arrives = (key: string, at: Box, step: number, n: number): Element[] => {
  const k = clamp((step - n + 1) * 5);
  return k <= 0.01
    ? []
    : [group({ key: `${key}In`, opacity: k }, [paper(key, at)])];
};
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

// ----- Living things ------------------------------------------------------------------------------

/** A living thing with its feet, or its lowest point, at a place, and so tall; `flip` faces it left. */
const beast = (
  key: string,
  who: KinKey,
  [x, y]: Vec,
  tall: number,
  flip = false,
): Element => {
  const kin: Kin = KIN[who];
  const [x0, y0, x1, y1] = kin.box;
  const s = tall / (y1 - y0);
  return group(
    {
      key,
      at: [x - (flip ? -1 : 1) * ((s * (x0 + x1)) / 2), y - s * y0],
      scale: flip ? [-s, s] : s,
    },
    borrowed(`biomes ${who}`, kin.from, kin.build),
  );
};
const turned = (n: number, k: number): number => {
  const v = libm.sin(n * 12.9898 + k * 78.233) * 43758.5453;
  return v - Math.floor(v);
};
/** A round crown of leaves, its edge in lobes. */
const crown = ([x, y]: Vec, rx: number, ry: number, lobes = 9): Vec[] =>
  Array.from({ length: lobes * 2 }, (_, i): Vec => {
    const a = (Math.PI * i) / lobes;
    const r = i % 2 === 0 ? 1 : 0.86;
    return [x + rx * r * libm.cos(a), y + ry * r * libm.sin(a)];
  });
type Tree = readonly [x: number, foot: number, tall: number];
/** Trees of the rainforest: bare trunks, and wide crowns high up. */
const tallTrees = (key: string, at: readonly Tree[]): Element =>
  group({ key }, [
    lines(
      at.map(([x, y, h]): Vec[] => [
        [x, y],
        [x, y + h * 0.82],
      ]),
      0.1,
      { key: "trunks", stroke: HUE.trunk },
    ),
    soft(
      at.map(([x, y, h]) => crown([x, y + h * 0.84], h * 0.3, h * 0.17)),
      HUE.leafDark,
      { key: "crowns", ...BEHIND },
    ),
    soft(
      at.map(([x, y, h]) =>
        crown([x - h * 0.05, y + h * 0.88], h * 0.2, h * 0.1),
      ),
      HUE.leaf,
      { key: "tops", ...BEHIND },
    ),
  ]);
/** Trees with flat tops, as on a savanna. */
const flatTrees = (key: string, at: readonly Tree[]): Element =>
  group({ key }, [
    lines(
      at.flatMap(([x, y, h]): Vec[][] => [
        [
          [x, y],
          [x, y + h * 0.5],
          [x - h * 0.3, y + h * 0.84],
        ],
        [
          [x, y + h * 0.5],
          [x + h * 0.32, y + h * 0.84],
        ],
      ]),
      0.07,
      { key: "trunks", stroke: HUE.trunk },
    ),
    soft(
      at.map(([x, y, h]) => crown([x, y + h * 0.88], h * 0.6, h * 0.12, 11)),
      "#7d9440",
      { key: "crowns", ...BEHIND },
    ),
  ]);
/** Conifers, in tiers. */
const conifers = (
  key: string,
  at: readonly Tree[],
  fill = "#2e6350",
): Element =>
  group({ key }, [
    lines(
      at.map(([x, y, h]): Vec[] => [
        [x, y],
        [x, y + h * 0.3],
      ]),
      0.07,
      { key: "trunks", stroke: HUE.trunk },
    ),
    facets(
      at.flatMap(([x, y, h]): Vec[][] =>
        [0.14, 0.36, 0.58].map((up, i): Vec[] => {
          const w = h * (0.25 - i * 0.055);
          return [
            [x - w, y + h * up],
            [x + w, y + h * up],
            [x, y + h * (up + 0.42)],
          ];
        }),
      ),
      fill,
      { key: "crowns", ...BEHIND },
    ),
  ]);
/** Low round bushes. */
const bushes = (key: string, at: readonly Tree[], fill: string): Element =>
  soft(
    at.map(([x, y, h]) => crown([x, y + h * 0.42], h * 0.7, h * 0.5, 7)),
    fill,
    { key, ...BEHIND },
  );
/** Blades of grass along the ground. */
const grass = (
  key: string,
  [x0, x1]: readonly [number, number],
  y: number,
  tall: number,
  n: number,
  stroke: string,
): Element =>
  lines(
    Array.from({ length: n }, (_, i): Vec[] => {
      const x = lerp(x0, x1, (i + turned(i, 1)) / n);
      const lean = (turned(i, 2) - 0.5) * tall * 0.5;
      const h = tall * (0.6 + 0.4 * turned(i, 3));
      return [
        [x, y],
        [x + lean * 0.3, y + h * 0.6],
        [x + lean, y + h],
      ];
    }),
    0.03,
    { key, stroke },
  );

// ----- A pond ---------------------------------------------------------------------------------------

/** A sunfish, its nose at the right: `s` is its length. */
const fishes = (
  key: string,
  at: readonly (readonly [number, number, number])[],
): Element =>
  group({ key }, [
    soft(
      at.map(([x, y, s]) =>
        [
          [0.5, 0],
          [0.3, 0.2],
          [0, 0.27],
          [-0.25, 0.1],
          [-0.3, 0],
          [-0.25, -0.1],
          [0, -0.25],
          [0.3, -0.16],
        ].map(([u, v]): Vec => [x + u! * s, y + v! * s]),
      ),
      "#c98a3a",
      { key: "bodies", ...BEHIND },
    ),
    facets(
      at.map(([x, y, s]): Vec[] => [
        [x - 0.24 * s, y],
        [x - 0.5 * s, y + 0.2 * s],
        [x - 0.43 * s, y],
        [x - 0.5 * s, y - 0.2 * s],
      ]),
      "#a66d28",
      { key: "tails", ...BEHIND },
    ),
    dots(
      at.map(([x, y, s]) => [x + 0.33 * s, y + 0.05 * s, 0.035 * s] as const),
      INK,
      { key: "eyes", ...BEHIND },
    ),
  ]);
/** An ellipse turned by an angle, as points. */
const leafOf = (
  [x, y]: Vec,
  along: number,
  across: number,
  turn: number,
): Vec[] =>
  Array.from({ length: 12 }, (_, i): Vec => {
    const a = (Math.PI * i) / 6;
    const [u, v] = [along * libm.cos(a), across * libm.sin(a)];
    const [c, d] = [libm.cos(turn), libm.sin(turn)];
    return [x + u * c - v * d, y + u * d + v * c];
  });
/** Dragonflies seen from above, every other one flying left: too small here for the library's own. */
const dragonflies = (at: readonly Vec[]): Element => {
  const way = (i: number): number => (i % 2 === 0 ? 1 : -1);
  return group({ key: "dragonflies" }, [
    soft(
      at.flatMap(([x, y], i) =>
        [-1, 1].flatMap((up) =>
          [0.05, -0.05].map((u) =>
            leafOf(
              [x + way(i) * (u * 1.6), y + up * 0.17],
              0.17,
              0.035,
              up * way(i) * (Math.PI / 2 - u * 4),
            ),
          ),
        ),
      ),
      "#b9cbd3",
      { key: "wings", ...BEHIND },
    ),
    lines(
      at.map(([x, y], i): Vec[] => [
        [x - way(i) * 0.33, y],
        [x + way(i) * 0.1, y],
      ]),
      0.045,
      { key: "bodies", stroke: "#3b7fc0" },
    ),
    dots(
      at.map(([x, y], i) => [x + way(i) * 0.14, y, 0.055] as const),
      "#4f8a34",
      { key: "heads", ...BEHIND },
    ),
  ]);
};
/** Bees, as simply. */
const bees = (at: readonly Vec[]): Element =>
  group({ key: "bees" }, [
    soft(
      at.map(([x, y]) => leafOf([x - 0.01, y + 0.075], 0.075, 0.035, 0.5)),
      "#b9cbd3",
      { key: "wings", ...BEHIND },
    ),
    soft(
      at.map((p) => leafOf(p, 0.12, 0.06, 0)),
      "#d9962a",
      { key: "bodies", ...BEHIND },
    ),
    lines(
      at.flatMap(([x, y]): Vec[][] =>
        [-0.05, 0.005].map((u): Vec[] => [
          [x + u, y - 0.05],
          [x + u, y + 0.05],
        ]),
      ),
      0.022,
      { key: "stripes", stroke: INK },
    ),
    dots(
      at.map(([x, y]) => [x + 0.115, y, 0.04] as const),
      INK,
      { key: "heads", ...BEHIND },
    ),
  ]);
/** Yellow flowers on stems, and the seed heads below them that were set: `seeds` of them. */
const flowers = (at: readonly Vec[], seeds: number): Element[] => [
  lines(
    at.map(([x, y]): Vec[] => [
      [x, y],
      [x, y + 0.75],
    ]),
    0.035,
    { key: "stems", stroke: HUE.leaf },
  ),
  dots(
    at.flatMap(([x, y]) =>
      [0, 1, 2, 3, 4].map((i) => {
        const a = (2 * Math.PI * i) / 5 + 0.3;
        return [
          x + 0.09 * libm.cos(a),
          y + 0.82 + 0.09 * libm.sin(a),
          0.07,
        ] as const;
      }),
    ),
    HUE.sun,
    { key: "petals", ...BEHIND },
  ),
  ...beads(
    "seeds",
    at.slice(0, seeds).flatMap(([x, y]): Vec[] => [
      [x + 0.1, y + 0.42],
      [x - 0.1, y + 0.3],
    ]),
    0.06,
    "#7b4a26",
  ),
];
const POND = {
  x0: -3.4,
  shore: 1.15,
  x1: 3.45,
  top: 0,
  floor: -1.35,
  low: -2.0,
} as const;
const LILIES = [-3.05, -2.5, -1.95] as const;
/** The pond and its shore, 6.85 wide, the water's top at 0. */
const pondGround = (): Element[] => {
  const { x0, shore, x1, top, floor, low } = POND;
  return [
    facets(
      [
        [
          [x0, top],
          [shore, top],
          [shore - 0.55, floor],
          [x0, floor],
        ],
      ],
      HUE.water,
      { key: "water", ...BEHIND },
    ),
    facets(
      [
        [
          [x0, floor],
          [shore - 0.55, floor],
          [shore, top + 0.03],
          [shore + 0.35, top + 0.22],
          [x1, top + 0.22],
          [x1, low],
          [x0, low],
        ],
      ],
      HUE.soil,
      { key: "earth", ...BEHIND },
    ),
    facets(
      [
        [
          [x0, floor],
          [shore - 0.5, floor],
          [shore - 0.58, floor - 0.2],
          [x0, floor - 0.2],
        ],
      ],
      HUE.mud,
      { key: "mud", ...BEHIND },
    ),
    lines(
      LILIES.map((x): Vec[] => [
        [x + 0.1, floor],
        [x, top],
      ]),
      0.035,
      { key: "lilyStems", stroke: HUE.leafDark },
    ),
    soft(
      LILIES.map((x) => crown([x, top + 0.03], 0.27, 0.05, 8)),
      HUE.leaf,
      { key: "lilyPads", ...BEHIND },
    ),
    grass("reeds", [0.75, 1.35], top - 0.1, 1.05, 9, HUE.leafDark),
    grass("turf", [1.5, x1], top + 0.2, 0.22, 26, HUE.turf),
  ];
};
const FLOWERS: readonly Vec[] = [1.85, 2.2, 2.55, 2.9, 3.2].map((x): Vec => [
  x,
  0.22,
]);
const FLIES: readonly Vec[] = [
  [-0.3, 0.85],
  [-1.5, 1.25],
  [0.95, 1.6],
  [-2.6, 0.7],
  [2.0, 1.85],
];
const BEES: readonly Vec[] = [
  [2.45, 1.35],
  [1.75, 1.3],
  [3.1, 1.45],
  [2.75, 1.85],
  [1.45, 1.75],
];
/** What is there: how many of each are drawn says which way each goes, and no count. */
interface Lives {
  readonly fish: number;
  readonly flies: number;
  readonly bees: number;
  readonly seeds: number;
}
export const WITH_FISH: Lives = { fish: 3, flies: 1, bees: 5, seeds: 5 };
export const WITHOUT: Lives = { fish: 0, flies: 5, bees: 2, seeds: 2 };
const pond = (key: string, at: Vec, size: number, n: Lives): Element =>
  group({ key, at, scale: size }, [
    ...pondGround(),
    ...(n.fish === 0
      ? []
      : [
          fishes(
            "fish",
            (
              [
                [-1.25, -1.0, 0.7],
                [-0.15, -0.95, 0.55],
                [-2.5, -1.08, 0.5],
              ] as const
            ).slice(0, n.fish),
          ),
        ]),
    dragonflies(FLIES.slice(0, n.flies)),
    group({ key: "flowers" }, flowers(FLOWERS, n.seeds)),
    bees(BEES.slice(0, n.bees)),
  ]);
const POND_SAID = [
  "An ecosystem is the living things of a place, and the place itself. This one is a pond.",
  "Each changes the others. Plants need the light, and shade the water. Their dead leaves make mud.",
] as const;
function pondView({ step: t }: BiomesBuild): Element[] {
  const [s, at] = [1.36, [-2.55, -0.35] as Vec];
  const p = ([x, y]: Vec): Vec => [at[0] + x * s, at[1] + y * s];
  return [
    paper("card", PAGE),
    pond("whole pond", at, s, WITH_FISH),
    beast("frog", "frog", p([0.25, 0.0]), 0.55, true),
    soft([crown(p([0.25, 0.0]), 0.5, 0.07, 8)], HUE.leaf, {
      key: "frogPad",
      ...BEHIND,
    }),
    dots([[-6.6, 2.35, 0.38]], HUE.sun, { key: "sun", ...BEHIND }),
    group({ key: "living" }, [
      ...on("livingName", ["living things"], [2.75, 2.35], "left", 0.32),
      ...on(
        "livingSaid",
        [
          "water lilies and reeds",
          "fish and a frog",
          "a dragonfly, and bees",
          "flowers on the bank",
          "and, too small to see here,",
          "microbes in water and mud",
        ],
        [2.75, 1.87],
      ),
    ]),
    ...lit("place", comes(t, 1), [
      ...on("placeName", ["the place"], [2.75, -0.75], "left", 0.32),
      ...on("placeSaid", ["light, warmth, water, soil"], [2.75, -1.23]),
      arrow(
        "light",
        [
          [-6.1, 1.95],
          [-5.45, 0.05],
        ],
        HUE.sun,
        0.08,
      ),
      ...on("lightSaid", ["light feeds", "the plants"], [-5.55, 1.45]),
      arrow("shade", [p([-1.95, -0.12]), p([-1.95, -0.62])], HUE.dark, 0.07),
      ...on(
        "shadeSaid",
        ["their leaves", "shade the water"],
        p([-1.75, -0.28]),
      ),
      arrow("decay", [p([-3.25, -0.12]), p([-3.25, -1.38])], HUE.trunk, 0.07),
      ...on("decaySaid", ["dead leaves turn to mud"], p([-3.3, -1.82])),
      ...on("soilSaid", ["roots hold", "the soil"], p([1.75, -0.35])),
    ]),
    ...titled(t, POND_SAID, "What an ecosystem is"),
  ];
}
const WITHOUT_SAID = [
  "At real ponds in Florida, scientists asked what fish change. Follow it from water to land.",
  "No fish, and the flowers on the bank set fewer seeds. Take one thing away, and the rest shifts.",
] as const;
function without({ step: t }: BiomesBuild): Element[] {
  const side = (
    key: string,
    x: number,
    n: Lives,
    name: string,
    says: readonly string[],
  ): Element[] => [
    ...on(`${key}Name`, [name], [x - 3.35, 2.45], "left", 0.32),
    pond(`${key}Pond`, [x, 0.1], 0.98, n),
    ...on(`${key}Said`, says, [x - 3.35, -2.2], "left", 0.25),
  ];
  return [
    paper("leftCard", LEFT),
    group(
      { key: "fishIn" },
      side("with", -3.76, WITH_FISH, "a pond with fish", [
        "Fish eat young dragonflies, so few grow up.",
        "With few to hunt them, more bees visit,",
        "and the flowers set more seeds (brown).",
      ]),
    ),
    ...arrives("rightCard", RIGHT, t, 1),
    ...lit("fishOut", comes(t, 1), [
      ...side("bare", 3.76, WITHOUT, "a pond without fish", [
        "More dragonflies. They hunt bees and scare",
        "them off, so the flowers get fewer visits.",
        "How many are drawn shows which way, no counts.",
      ]),
    ]),
    ...titled(t, WITHOUT_SAID, "Take one thing away"),
  ];
}

// ----- No set size ------------------------------------------------------------------------------------

const SIZES_SAID = [
  "How big is an ecosystem? As big as what you ask about. A rotting log is one.",
  "So is the pond. Frogs and dragonflies leave it, and leaves fall in. Its edge isn't sharp.",
  "So is the forest around both. Each one sits inside a larger one.",
  "And so is a rainforest the size of a continent. The largest, with one kind of climate, are biomes.",
] as const;
/** The Amazon's rainforest: tiles in South America north of the tropic. */
export const AMAZON: readonly Tile[] = TILES.filter(
  (t) =>
    t.col >= -37 &&
    t.col <= -20 &&
    t.biome === "F" &&
    latitudeOf(t.row) < 12 &&
    latitudeOf(t.row) > -20,
);
const SOUTH: readonly Tile[] = TILES.filter(
  (t) =>
    t.col >= -40 &&
    t.col <= -14 &&
    latitudeOf(t.row) < 13 &&
    latitudeOf(t.row) > -57,
);
function sizes({ step: t }: BiomesBuild): Element[] {
  const wide = 3.55;
  const card = (i: number): Box => [
    -7.4 + i * (wide + 0.2),
    -3.2,
    -7.4 + i * (wide + 0.2) + wide,
    2.95,
  ];
  const mid = (i: number): number => (card(i)[0] + card(i)[2]) / 2;
  const named4 = (
    key: string,
    i: number,
    name: string,
    size: string,
  ): Element[] => [
    ...on(`${key}Name`, [name], [mid(i), 2.42], "center", 0.32),
    ...on(`${key}Size`, [size], [mid(i), -2.85], "center", 0.28),
  ];
  const [a, b, c, d] = [0, 1, 2, 3].map(mid) as [
    number,
    number,
    number,
    number,
  ];
  const side = 0.118;
  const amazon = new Set(AMAZON);
  const at: MapAt = { side, at: [d + 27.5 * side, 0.95] };
  return [
    paper("logCard", card(0)),
    group({ key: "smallest" }, [
      facets(
        [
          [
            [a - 1.4, -0.75],
            [a + 1.25, -0.75],
            [a + 1.25, 0.05],
            [a - 1.4, 0.05],
          ],
        ],
        HUE.trunk,
        { key: "bark", ...BEHIND },
      ),
      dots([[a + 1.25, -0.35, 0.4]], "#c9a87c", { key: "cut", ...BEHIND }),
      bushes(
        "moss",
        [
          [a - 0.9, -0.05, 0.3],
          [a - 0.35, -0.02, 0.35],
          [a + 0.3, -0.03, 0.28],
        ],
        "#7ba544",
      ),
      lines(
        [
          [
            [a + 0.75, 0.05],
            [a + 0.75, 0.4],
          ],
          [
            [a - 1.2, 0.05],
            [a - 1.2, 0.32],
          ],
        ],
        0.09,
        { key: "stalks", stroke: "#efe3c8" },
      ),
      soft(
        [
          crown([a + 0.75, 0.45], 0.24, 0.12),
          crown([a - 1.2, 0.37], 0.18, 0.1),
        ],
        "#c0563c",
        { key: "caps", ...BEHIND },
      ),
      grass("ground", [a - 1.6, a + 1.6], -0.95, 0.2, 22, HUE.turf),
      ...named4("log", 0, "a rotting log", "about 2 meters"),
    ]),
    ...arrives("pondCard", card(1), t, 1),
    ...lit("pondToo", comes(t, 1), [
      pond("small pond", [b, -0.05], 0.48, WITH_FISH),
      arrow(
        "out",
        [
          [b + 0.1, 0.75],
          [b + 0.75, 1.35],
        ],
        HUE.more,
        0.05,
      ),
      ...on("outSaid", ["frogs go out"], [b + 0.45, 1.5], "center", 0.25),
      arrow(
        "in",
        [
          [b - 1.1, 1.2],
          [b - 0.8, 0.3],
        ],
        HUE.trunk,
        0.05,
      ),
      ...on("inSaid", ["leaves fall in"], [b - 0.75, 1.9], "center", 0.25),
      ...named4("pond", 1, "a pond", "about 30 meters"),
    ]),
    ...arrives("forestCard", card(2), t, 2),
    ...lit("woodToo", comes(t, 2), [
      conifers(
        "back",
        [
          [c - 1.2, -0.5, 1.5],
          [c - 0.55, -0.45, 1.8],
          [c + 0.2, -0.5, 1.6],
          [c + 0.9, -0.45, 1.75],
          [c + 1.35, -0.55, 1.3],
        ],
        "#4c8467",
      ),
      bushes(
        "crowns",
        [
          [c - 0.95, -0.9, 0.95],
          [c + 0.1, -0.95, 1.05],
          [c + 1.0, -0.9, 0.95],
        ],
        HUE.leaf,
      ),
      ...blocks("floor", [[c - 1.65, -1.05, c + 1.65, -0.8]], HUE.soil),
      ...named4("forest", 2, "a forest", "about 10 kilometers"),
    ]),
    ...arrives("amazonCard", card(3), t, 3),
    ...lit("widest", comes(t, 3), [
      ...blocks(
        "land",
        SOUTH.filter((x) => !amazon.has(x)).map((x) =>
          square(onMap(at, x), side * 0.44),
        ),
        "#cfcabd",
      ),
      ...blocks(
        "rainforest",
        AMAZON.map((x) => square(onMap(at, x), side * 0.44)),
        BIOMES.F.color,
      ),
      ...named4("amazon", 3, "a biome", "about 3,000 kilometers"),
    ]),
    ...titled(t, SIZES_SAID, "No set size, and no sharp edge"),
  ];
}
const square = ([x, y]: Vec, r: number): Box => [x - r, y - r, x + r, y + r];

// ----- Warmth and rain ---------------------------------------------------------------------------------

export interface Plot {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
}
const COLD = -18;
const HOT = 31;
const WET = 4000;
export const plotted = (p: Plot, warmth: number, rain: number): Vec => [
  lerp(p.x0, p.x1, (warmth - COLD) / (HOT - COLD)),
  lerp(p.y0, p.y1, rain / WET),
];
const axes = (p: Plot): Element[] => [
  lines(
    [
      [
        [p.x0, p.y1],
        [p.x0, p.y0],
        [p.x1, p.y0],
      ],
      ...[-10, 0, 10, 20, 30].map((w): Vec[] => [
        plotted(p, w, 0),
        [plotted(p, w, 0)[0], p.y0 - 0.08],
      ]),
      ...[1000, 2000, 3000, 4000].map((r): Vec[] => [
        plotted(p, COLD, r),
        [p.x0 - 0.08, plotted(p, COLD, r)[1]],
      ]),
    ],
    0.025,
    { key: "axes", stroke: HUE.axis },
  ),
  ...[-10, 0, 10, 20, 30].flatMap((w) =>
    on(
      `warmth${w}`,
      [w < 0 ? `−${-w}` : `${w}`],
      [plotted(p, w, 0)[0], p.y0 - 0.34],
      "center",
      0.24,
    ),
  ),
  ...[1000, 2000, 3000, 4000].flatMap((r) =>
    on(
      `rain${r}`,
      [count(r)],
      [p.x0 - 0.15, plotted(p, COLD, r)[1] - 0.08],
      "right",
      0.24,
    ),
  ),
  ...on(
    "warmthName",
    ["warmth: average °C"],
    [(p.x0 + p.x1) / 2, p.y0 - 0.72],
    "center",
    0.25,
  ),
  ...on(
    "rainName",
    ["rain and snow: mm a year"],
    [p.x0 - 0.1, p.y1 + 0.18],
    "left",
    0.25,
  ),
];
/** Where a tile is, part of the way from the map to the chart. */
const between = (m: MapAt, p: Plot, t: Tile, u: number): Vec => {
  const [a, b] = [onMap(m, t), plotted(p, t.warmth!, t.rain!)];
  return [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
};
/** Drawn in this order, the widest spread first, so that none hides another whole. */
const ORDER: readonly BiomeKey[] = [
  "X",
  "S",
  "F",
  "T",
  "H",
  "B",
  "U",
  "G",
  "D",
  "M",
];
const WORLD_MAP: MapAt = { side: 0.0705, at: [1.72, -0.02] };
const WORLD_PLOT: Plot = { x0: -2.3, x1: 7.0, y0: -2.3, y1: 2.35 };
const WORLD_SAID = [
  "The land in 2,932 tiles of one size, colored by biome. They run in bands around the world.",
  "The same tiles, each moved to its own warmth and rain. Each biome gathers in its own corner.",
] as const;
function world({ step: t }: BiomesBuild): Element[] {
  const u = clamp(t);
  const go = u * u * (3 - 2 * u);
  const r = WORLD_MAP.side * lerp(0.46, 0.4, go);
  return [
    paper("card", PAGE),
    ...lit(
      "ice",
      1 - clamp(u * 3),
      blocks(
        "iceTiles",
        OF.I.map((x) => square(onMap(WORLD_MAP, x), r)),
        BIOMES.I.color,
      ),
    ),
    ...lit("plot", clamp(u * 2 - 1), axes(WORLD_PLOT)),
    group(
      { key: "tiles" },
      ORDER.flatMap((k) =>
        blocks(
          `${k}Tiles`,
          OF[k].map((x) => square(between(WORLD_MAP, WORLD_PLOT, x, go), r)),
          BIOMES[k].color,
        ),
      ),
    ),
    group({ key: "shares" }, [
      ...on("sharesName", ["of 100 parts of the land"], [-7.1, 2.48]),
      ...KEYS.flatMap((k, i) => {
        const y = 1.98 - i * 0.42;
        return [
          ...blocks(
            `${k}Swatch`,
            [[-7.1, y - 0.04, -6.86, y + 0.2]],
            BIOMES[k].color,
          ),
          ...on(
            `${k}Share`,
            [`${Math.round(shareOf(k))}`],
            [-6.35, y],
            "right",
          ),
          ...on(`${k}Said`, [BIOMES[k].name], [-6.2, y]),
        ];
      }),
    ]),
    ...on(
      "worldNote",
      ["Each tile is 50,000 square kilometers."],
      [-7.1, -2.95],
      "left",
      0.25,
    ),
    ...titled(t, WORLD_SAID, "Where the biomes are, and why"),
  ];
}

// ----- One place in each ----------------------------------------------------------------------------------

const CHART_PLOT: Plot = { x0: -6.35, x1: -0.55, y0: -2.3, y1: 2.15 };
/** Where the marker is on the chart at a step: at a place, or on its way to the next. */
export function placeAt(step: number): { warmth: number; rain: number } {
  const i = Math.min(Math.floor(step), PLACES.length - 2);
  const u = clamp(step - i);
  const go = u * u * (3 - 2 * u);
  const [a, b] = [PLACES[i]!, PLACES[i + 1]!];
  return {
    warmth: lerp(a.warmth, b.warmth, go),
    rain: lerp(a.rain, b.rain, go),
  };
}
const CHART_SAID = [
  "Hot and wet all year: forest in layers, green in every month.",
  "Just as hot, with half the rain, and a long dry season. Grass wins, with scattered trees.",
  "Too dry for grass to cover the ground. Plants store water, and wait.",
  "Mild, wet winters and dry summers. Tough-leaved shrubs, many of which grow back after fire.",
  "Hot summers, cold winters, and too dry for forest. Grass, with deep roots.",
  "A little more rain, and trees take over. They drop their leaves for winter.",
  "Long, hard winters. Needles and narrow crowns shed the snow.",
  "Too cold for trees. The soil below stays frozen, and plants keep low.",
] as const;
/** What grows and lives there, drawn on ground from 0.5 to 7.0 across, its top at -1.75. */
const FOOT = -1.75;
const [GX0, GX1] = [0.45, 7.05];
const ground = (fill: string, sky: string): Element[] => [
  ...blocks("sky", [[GX0, FOOT, GX1, 1.55]], sky),
  ...blocks("ground", [[GX0, FOOT - 0.35, GX1, FOOT]], fill),
];
const lives = (
  all: readonly (readonly [KinKey, number, number, number?, boolean?])[],
): Element[] =>
  all.map(([who, x, tall, y = FOOT, flip = false], i) =>
    beast(`${who}${i}Here`, who, [x, y], tall, flip),
  );
const SCENES: readonly (() => Element[])[] = [
  () => [
    ...ground("#6d5b3c", "#dcebdd"),
    tallTrees("trees", [
      [1.4, FOOT, 3.0],
      [2.5, FOOT, 2.5],
      [3.65, FOOT, 3.1],
      [5.0, FOOT, 2.6],
      [6.1, FOOT, 3.0],
    ]),
    bushes(
      "under",
      [
        [0.95, FOOT, 0.5],
        [2.0, FOOT, 0.42],
        [6.6, FOOT, 0.45],
        [4.15, FOOT, 0.38],
      ],
      "#3f8a45",
    ),
    ...lives([
      ["jaguar", 3.05, 0.72],
      ["sloth", 4.35, 0.85, -0.55],
      ["macaw", 5.75, 1.05, -0.95],
    ]),
  ],
  () => [
    ...ground("#b08a4a", "#eef0de"),
    flatTrees("trees", [
      [1.75, FOOT, 2.0],
      [5.95, FOOT, 1.75],
    ]),
    grass("grasses", [GX0 + 0.2, GX1 - 0.2], FOOT, 0.42, 90, "#c2a23c"),
    ...lives([
      ["giraffe", 2.7, 2.6],
      ["elephant", 4.3, 1.5],
      ["lion", 6.05, 0.78, FOOT, true],
    ]),
  ],
  () => [
    ...ground("#d2a877", "#f1ead9"),
    bushes(
      "scrub",
      [
        [1.0, FOOT, 0.32],
        [4.75, FOOT, 0.36],
        [6.65, FOOT, 0.3],
      ],
      "#8f9a5a",
    ),
    ...lives([
      ["saguaro", 2.15, 2.9],
      ["saguaro", 5.75, 2.1],
      ["rattlesnake", 3.85, 0.26],
    ]),
  ],
  () => [
    ...ground("#b79262", "#e6eff2"),
    bushes(
      "scrub",
      [
        [1.05, FOOT, 0.75],
        [1.95, FOOT, 0.55],
        [4.0, FOOT, 0.7],
        [6.45, FOOT, 0.8],
        [5.8, FOOT, 0.45],
      ],
      "#6f8a4c",
    ),
    lines(
      [
        [
          [2.95, FOOT],
          [3.0, 0.05],
        ],
      ],
      0.11,
      { key: "pineTrunk", stroke: HUE.trunk },
    ),
    soft([crown([3.0, 0.35], 1.0, 0.36, 10)], "#4a7a45", {
      key: "pineCrown",
      ...BEHIND,
    }),
    ...lives([["fox", 5.0, 0.72, FOOT, true]]),
  ],
  () => [
    ...ground("#7d6242", "#e4edf3"),
    grass("grasses", [GX0 + 0.2, GX1 - 0.2], FOOT, 0.7, 130, "#9a9a4b"),
    ...lives([
      ["sunflower", 1.35, 1.9],
      ["sunflower", 2.2, 1.55],
      ["skunk", 4.6, 0.72],
    ]),
  ],
  () => [
    ...ground("#7b5f41", "#e2eef0"),
    ...lives([
      ["oak", 1.95, 2.9],
      ["deer", 4.55, 1.55],
      ["oak", 6.1, 2.2],
    ]),
    bushes(
      "under",
      [
        [3.35, FOOT, 0.35],
        [6.75, FOOT, 0.3],
      ],
      "#5f9a4d",
    ),
  ],
  () => [
    ...ground("#74654f", "#e3ebf0"),
    conifers("trees", [
      [1.2, FOOT, 2.7],
      [1.95, FOOT, 2.1],
      [2.65, FOOT, 2.9],
      [5.5, FOOT, 2.3],
      [6.3, FOOT, 2.85],
    ]),
    ...lives([
      ["lynx", 3.55, 0.78],
      ["hare", 4.75, 0.5],
    ]),
  ],
  () => [
    ...ground("#8b8672", "#e6edf3"),
    ...blocks("frozen", [[GX0, FOOT - 0.35, GX1, FOOT - 0.17]], "#a9c6d8"),
    bushes(
      "cushions",
      [
        [1.0, FOOT, 0.2],
        [1.6, FOOT, 0.15],
        [3.0, FOOT, 0.2],
        [5.1, FOOT, 0.17],
        [6.5, FOOT, 0.22],
        [4.3, FOOT, 0.14],
      ],
      "#8d9a55",
    ),
    ...lives([
      ["polarBear", 2.5, 0.98],
      ["walrus", 5.55, 0.8],
    ]),
  ],
];
/** What is named under each picture. */
export const LIVES_HERE: readonly string[] = [
  "jaguar, sloth, scarlet macaw",
  "giraffe, elephant, lion",
  "saguaro cactus, rattlesnake",
  "red fox, under a pine",
  "sunflower, skunk",
  "oak, red deer",
  "lynx, snowshoe hare, under spruces",
  "polar bear and walrus, on the coast",
];
const signed = (n: number): string =>
  n < 0 ? `−${(-n).toFixed(1)}` : n.toFixed(1);
function chart({ step: t }: BiomesBuild): Element[] {
  const here = placeAt(t);
  const mark = plotted(CHART_PLOT, here.warmth, here.rain);
  const near = Math.round(t);
  return [
    ...cards(),
    group(
      { key: "allTiles", opacity: 0.45 },
      ORDER.flatMap((k) =>
        blocks(
          `${k}Dots`,
          OF[k].map((x) =>
            square(plotted(CHART_PLOT, x.warmth!, x.rain!), 0.024),
          ),
          BIOMES[k].color,
        ),
      ),
    ),
    group({ key: "scale" }, axes(CHART_PLOT)),
    group(
      { key: "places" },
      PLACES.map((p, i) => {
        const at = plotted(CHART_PLOT, p.warmth, p.rain);
        return group({ key: `place${i}` }, [
          dots([[...at, 0.11]], "#ffffff", { key: "ring", ...BEHIND }),
          dots([[...at, 0.08]], BIOMES[p.biome].color, {
            key: "dot",
            ...BEHIND,
          }),
        ]);
      }),
    ),
    group({ key: "marker" }, [
      path(P.circle(mark[0], mark[1], 0.2), {
        key: "circle",
        fill: null,
        stroke: INK,
        width: 0.06,
      }),
    ]),
    ...PLACES.flatMap((p, i) =>
      lit(`scene${i}`, clamp(1.4 - Math.abs(t - i) * 2.8), [
        ...on("biomeName", [BIOMES[p.biome].name], [0.45, 2.42], "left", 0.36),
        ...on(
          "placeSaid",
          [
            `${p.where}, 1991 to 2020: ${signed(p.warmth)} °C, ${count(p.rain)} mm`,
          ],
          [0.45, 1.88],
        ),
        ...SCENES[i]!(),
        ...on("livesSaid", [LIVES_HERE[i]!], [0.45, -2.5]),
        ...on(
          "sceneNote",
          ["Animals of the biome, not of that town, and not to one scale."],
          [0.45, -2.95],
          "left",
          0.24,
        ),
      ]),
    ),
    ...on(
      "chartNote",
      ["Faint dots: the map's tiles,", "in the color of their biome."],
      [-6.1, 1.7],
      "left",
      0.24,
    ),

    word(
      "title",
      "Warmth and rain decide what grows",
      [-7.45, 3.85],
      0.44,
      "left",
    ),
    word("subtitle", CHART_SAID[near]!, [-7.45, 3.35], 0.28, "left"),
  ];
}

// ----- Why they run in bands -----------------------------------------------------------------------------

const BAND_MAP: MapAt = { side: 0.056, at: [-2.75, -0.1] };
const BANDS_SAID = [
  "The sun stands high over the equator all year, and low toward the poles. So it gets colder each way.",
  "Rain runs in bands too. On land it peaks at the equator, and falls off around 30 degrees.",
  "Warm air rises at the equator, cools, and rains. Dry by then, it sinks around 30 degrees.",
] as const;
/** The land's mean warmth within ten degrees of a latitude. */
export const warmthAt = (lat: number): number => {
  const near = BANDS.filter((b) => b.from === lat || b.from === lat - 10);
  const tiles = near.reduce((n, b) => n + b.tiles, 0);
  return near.reduce((n, b) => n + b.warmth * b.tiles, 0) / tiles;
};
const RAIN_AT = { x0: 3.05, unit: 1.25 / 1700 } as const;
function bands({ step: t }: BiomesBuild): Element[] {
  const y = (lat: number): number => latAt(BAND_MAP, lat);
  const [w0, w1] = [-7.15, 1.6];
  return [
    paper("card", PAGE),
    group({ key: "tileMap" }, [
      ...blocks(
        "iceTiles",
        OF.I.map((x) => square(onMap(BAND_MAP, x), 0.026)),
        BIOMES.I.color,
      ),
      ...ORDER.flatMap((k) =>
        blocks(
          `${k}Tiles`,
          OF[k].map((x) => square(onMap(BAND_MAP, x), 0.026)),
          BIOMES[k].color,
        ),
      ),
    ]),
    lines(
      [60, 30, 0, -30].map((a): Vec[] => [
        [w0, y(a)],
        [w1, y(a)],
      ]),
      0.022,
      { key: "latitudes", stroke: HUE.line },
    ),
    ...[60, 30, 0, -30].flatMap((a) =>
      on(
        `lat${a}`,
        [
          a === 0 ? "equator" : `${Math.abs(a)}° ${a > 0 ? "north" : "south"}`,
          `${signed(warmthAt(a))} °C`,
        ],
        [w1 + 0.1, y(a) + 0.08],
        "left",
        0.24,
      ),
    ),
    ...lit("rainByBand", comes(t, 1), [
      ...on(
        "rainBandName",
        ["average rain on land,", "mm a year"],
        [RAIN_AT.x0, 2.5],
        "left",
        0.25,
      ),
      ...blocks(
        "rainBars",
        BANDS.filter((b) => b.from >= -60).map((b): Box => [
          RAIN_AT.x0,
          y(b.from) + 0.025,
          RAIN_AT.x0 + b.rain * RAIN_AT.unit,
          y(b.from + 10) - 0.025,
        ]),
        HUE.deep,
      ),
      ...[0, 20, -30, 50].flatMap((from) => {
        const b = BANDS.find((x) => x.from === from)!;
        return on(
          `rainSaid${from}`,
          [count(Math.round(b.rain / 10) * 10)],
          [
            RAIN_AT.x0 + b.rain * RAIN_AT.unit + 0.08,
            (y(from) + y(from + 10)) / 2 - 0.08,
          ],
          "left",
          0.24,
        );
      }),
    ]),
    ...lit("air", comes(t, 2), [
      arrow(
        "rises",
        [
          [5.2, y(0) - 0.25],
          [5.2, y(0) + 0.35],
        ],
        HUE.less,
        0.09,
      ),
      ...on(
        "risesSaid",
        ["warm air rises,", "cools, rains"],
        [5.45, y(0) + 0.05],
        "left",
        0.25,
      ),
      arrow(
        "sinksNorth",
        [
          [5.2, y(30) + 0.35],
          [5.2, y(30) - 0.25],
        ],
        HUE.deep,
        0.09,
      ),
      ...on(
        "sinksNorthSaid",
        ["dry air sinks,", "and warms"],
        [5.45, y(30) + 0.05],
        "left",
        0.25,
      ),
      arrow(
        "sinksSouth",
        [
          [5.2, y(-30) + 0.35],
          [5.2, y(-30) - 0.25],
        ],
        HUE.deep,
        0.09,
      ),
      ...on(
        "sinksSouthSaid",
        ["and here"],
        [5.45, y(-30) - 0.08],
        "left",
        0.25,
      ),
      ...on(
        "airNote",
        [
          "Coasts, winds and mountains bend the bands. Many great deserts lie near 30 degrees, but not all.",
        ],
        [-7.1, -2.95],
        "left",
        0.25,
      ),
    ]),
    ...titled(t, BANDS_SAID, "Why the biomes run in bands"),
  ];
}

// ----- Up a mountain ------------------------------------------------------------------------------------------

/** °C lost for each kilometer up, by the lowest and highest station. */
export const COOLING = (() => {
  const [a, b] = [STATIONS[0], STATIONS[2]];
  return ((a.warmth - b.warmth) * 1000) / (b.up - a.up);
})();
/** °C lost for each kilometer north on land, between the bands that begin at 30 and 50 degrees: 20 degrees of 111 km. */
export const COOLING_NORTH = (() => {
  const at = (from: number): number =>
    BANDS.find((b) => b.from === from)!.warmth;
  return (at(30) - at(50)) / (20 * 111);
})();
/** How far north on land is as much colder as the station on the mountain is. */
export const AS_FAR =
  Math.round((STATIONS[0].warmth - STATIONS[2].warmth) / COOLING_NORTH / 100) *
  100;
const upAt = (m: number): number => lerp(-2.35, 2.0, (m - 600) / (2800 - 600));
const SLOPE: readonly Vec[] = [
  [-7.1, upAt(740)],
  [-5.6, upAt(800)],
  [-4.4, upAt(1150)],
  [-3.2, upAt(1560)],
  [-1.9, upAt(2000)],
  [-0.6, upAt(2420)],
  [0.35, upAt(2700)],
];
/** The mountain's height at a place across. */
const slopeAt = (x: number): number => {
  const i = Math.max(0, SLOPE.findIndex(([a]) => a > x) - 1);
  const [a, b] = [SLOPE[i]!, SLOPE[i + 1]!];
  return lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0]));
};
const slopeX = (m: number): number => {
  const i = SLOPE.findIndex(([, y]) => y > upAt(m)) - 1;
  const [a, b] = [SLOPE[i]!, SLOPE[i + 1]!];
  return lerp(a[0], b[0], (upAt(m) - a[1]) / (b[1] - a[1]));
};
const MOUNTAIN_SAID = [
  "Desert at the foot of this mountain in Arizona, and fir forest near its top.",
  "Climbing it is like going north: each biome in turn, as the air cools.",
] as const;
function mountain({ step: t }: BiomesBuild): Element[] {
  const trees = (xs: readonly number[], h: number): Tree[] =>
    xs.map((x) => [x, slopeAt(x) - 0.03, h]);
  const station = (
    key: string,
    m: number,
    says: readonly string[],
    [x, y]: Vec,
  ): Element[] => {
    const at: Vec = [slopeX(m), upAt(m)];
    return [
      lines(
        [
          [
            [at[0], at[1] - 0.1],
            [at[0], y + 0.3],
          ],
        ],
        0.03,
        { key: `${key}Lead`, stroke: HUE.less },
      ),
      dots([[at[0], at[1], 0.1]], HUE.less, { key: `${key}Dot`, ...BEHIND }),
      ...on(`${key}Said`, says, [x, y], "left", 0.25),
    ];
  };
  return [
    paper("card", PAGE),
    facets([[...SLOPE, [0.35, -2.6], [-7.1, -2.6]]], "#cbb893", {
      key: "rock",
      ...BEHIND,
    }),
    group({ key: "slopeBands" }, [
      ...[-6.7, -6.05, -5.35].map((x, i) =>
        beast(
          `saguaro${i}`,
          "saguaro",
          [x, slopeAt(x) - 0.03],
          [0.95, 1.15, 0.8][i]!,
        ),
      ),
      grass(
        "grassland",
        [-4.75, -3.9],
        slopeAt(-4.35) - 0.02,
        0.3,
        16,
        "#a89a45",
      ),
      bushes("oaks", trees([-3.45, -2.95, -2.5], 0.42), "#6b8a47"),
      tallPines(trees([-2.05, -1.6, -1.15], 0.95)),
      conifers("firs", trees([-0.7, -0.3, 0.1], 1.0), "#2e6350"),
    ]),
    ...on("desertSaid", ["desert"], [-6.1, -0.45], "center", 0.27),
    ...on("grasslandSaid", ["grassland"], [-4.9, 0.1], "center", 0.27),
    ...on("oakSaid", ["oaks"], [-3.55, 0.6], "center", 0.27),
    ...on("pineSaid", ["pines"], [-2.3, 1.45], "center", 0.27),
    ...on("firSaid", ["firs"], [-0.95, 2.35], "center", 0.27),
    group({ key: "measuredAt" }, [
      ...station(
        "low",
        777,
        [`Tucson, 777 m: ${STATIONS[0].warmth} °C`],
        [-6.35, -2.5],
      ),
      ...station(
        "high",
        2142,
        ["Willow Canyon,", `2,142 m: ${STATIONS[2].warmth} °C`],
        [-2.1, -1.0],
      ),
    ]),
    ...lit("alike", comes(t, 1), [
      ...on("upName", ["going up"], [1.3, 2.35], "left", 0.34),
      ...on(
        "upSaid",
        [
          `${(STATIONS[0].warmth - STATIONS[2].warmth).toFixed(1)} °C colder in ${count(STATIONS[2].up - STATIONS[0].up)} meters:`,
          `about ${Math.round(COOLING)} °C for each kilometer up.`,
        ],
        [1.3, 1.85],
      ),
      ...on("northName", ["going north"], [1.3, 0.75], "left", 0.34),
      ...on(
        "northSaid",
        [
          "On land, between 30 and 60 degrees north,",
          `as much colder takes about ${count(AS_FAR)} kilometers.`,
        ],
        [1.3, 0.25],
      ),
      ...on(
        "upNote",
        [
          "So one meter up is like a kilometer north.",
          "Worked out from these two stations,",
          "and from the average of the map's tiles.",
        ],
        [1.3, -0.85],
      ),
    ]),
    ...on(
      "mountainNote",
      [
        "The Santa Catalina Mountains, as surveyed in the 1960s. Where one band ends is rough.",
      ],
      [-7.1, -2.98],
      "left",
      0.25,
    ),
    ...titled(t, MOUNTAIN_SAID, "A mountain repeats them upward"),
  ];
}
/** Pines with open crowns high on bare trunks. */
const tallPines = (at: readonly Tree[]): Element =>
  group({ key: "pines" }, [
    lines(
      at.map(([x, y, h]): Vec[] => [
        [x, y],
        [x, y + h * 0.75],
      ]),
      0.06,
      { key: "trunks", stroke: "#a0623c" },
    ),
    soft(
      at.map(([x, y, h]) => crown([x, y + h * 0.78], h * 0.22, h * 0.24, 7)),
      "#4f7f4a",
      { key: "crowns", ...BEHIND },
    ),
  ]);

// ----- The sea -----------------------------------------------------------------------------------------------------

const DEEPEST = 6000;
const depthAt = (m: number): number => lerp(2.3, -2.75, m / DEEPEST);
const SEA_SAID = [
  "The sea's zones are set by light and depth. This is to scale: see how thin the lit layer is.",
  "Plants and algae live in the light. Below it, nearly all food sinks from above, or is hunted.",
  "Count the room there is for life, not the area. Most of it is sea, and most of that is dark.",
] as const;
const ZONES = [
  {
    key: "sunlit",
    from: 0,
    to: 200,
    color: HUE.lit,
    name: "sunlight",
    ends: "to 200 m",
  },
  {
    key: "twilight",
    from: 200,
    to: 1000,
    color: HUE.twilight,
    name: "twilight",
    ends: "to 1,000 m",
  },
  {
    key: "midnight",
    from: 1000,
    to: 4000,
    color: "#1d4a66",
    name: "midnight",
    ends: "to 4,000 m",
  },
  {
    key: "abyss",
    from: 4000,
    to: 6000,
    color: HUE.dark,
    name: "the abyss",
    ends: "to 6,000 m",
  },
] as const;
function sea({ step: t }: BiomesBuild): Element[] {
  const [x0, x1] = [-4.6, -0.45];
  const r = room();
  const whole = [Math.round(r.land), Math.round(r.lit)] as const;
  const cells = grid(100, 10, [0.75, 1.6], 0.37);
  const white = "#ffffff";
  return [
    paper("leftCard", LEFT),
    group({ key: "zones" }, [
      ...ZONES.flatMap((q) =>
        blocks(q.key, [[x0, depthAt(q.to), x1, depthAt(q.from)]], q.color),
      ),
      ...on(
        "sunlitSaid",
        ["sunlight, to 200 m"],
        [x0 - 0.15, depthAt(100) - 0.02],
        "right",
        0.25,
      ),
      ...on(
        "twilightSaid",
        ["twilight, to 1,000 m"],
        [x0 - 0.15, depthAt(700)],
        "right",
        0.25,
      ),
      ...on(
        "midnightSaid",
        ["midnight, to 4,000 m"],
        [x0 - 0.15, depthAt(2500)],
        "right",
        0.25,
      ),
      ...on(
        "abyssSaid",
        ["the abyss, to 6,000 m"],
        [x0 - 0.15, depthAt(5000)],
        "right",
        0.25,
      ),
      lines(
        [
          [
            [x0, depthAt(SEA.deep)],
            [x1, depthAt(SEA.deep)],
          ],
        ],
        0.03,
        { key: "average", stroke: HUE.sun },
      ),
      ...on(
        "averageSaid",
        [`average depth, ${count(SEA.deep)} m`],
        [x1 - 0.12, depthAt(SEA.deep) + 0.1],
        "right",
        0.25,
        white,
      ),
    ]),
    ...lit("divers", comes(t, 1), [
      beast("tuna", "tuna", [-1.0, depthAt(170)], 0.32),
      ...on(
        "tunaSaid",
        ["bluefin tuna"],
        [-1.75, depthAt(0) + 0.1],
        "right",
        0.25,
      ),
      beast("squid", "squid", [-3.55, depthAt(960)], 0.13),
      ...on(
        "squidSaid",
        ["giant squid,", "seen at 900 m"],
        [-4.45, depthAt(1000) - 0.32],
        "left",
        0.24,
        white,
      ),
      beast("whale", "spermWhale", [-1.6, depthAt(985)], 0.42),
      ...on(
        "whaleSaid",
        ["sperm whale,", "dives to 985 m"],
        [-2.35, depthAt(1000) - 0.32],
        "left",
        0.24,
        white,
      ),
      beast("angler", "anglerfish", [-3.7, depthAt(2900)], 0.5),
      ...on(
        "anglerSaid",
        ["an anglerfish,", "with its own light"],
        [-2.95, depthAt(2650)],
        "left",
        0.24,
        white,
      ),
    ]),
    ...arrives("rightCard", RIGHT, t, 2),
    ...lit("roomFor", comes(t, 2), [
      ...on(
        "roomName",
        ["of 100 parts of the room for life"],
        [0.45, 2.42],
        "left",
        0.3,
      ),
      ...beads("landRoom", cells.slice(0, whole[0]), 0.15, HUE.turf),
      ...beads(
        "litRoom",
        cells.slice(whole[0], whole[0] + whole[1]),
        0.15,
        HUE.lit,
      ),
      ...beads("darkRoom", cells.slice(whole[0] + whole[1]), 0.15, "#1d4a66"),
      ...beads("landKey", [[4.85, 1.63]], 0.11, HUE.turf),
      ...on("landKeySaid", [`${whole[0]}: land`], [5.1, 1.55]),
      ...beads("litKey", [[4.85, 1.18]], 0.11, HUE.lit),
      ...on("litKeySaid", [`${whole[1]}: lit sea`], [5.1, 1.1]),
      ...beads("darkKey", [[4.85, 0.73]], 0.11, "#1d4a66"),
      ...on(
        "darkKeySaid",
        [`${100 - whole[0] - whole[1]}: dark sea`],
        [5.1, 0.65],
      ),
      ...on(
        "roomNote",
        [
          "Worked out from the sea's area and average depth, with",
          "life on land as a layer 100 m thick. Yet of the species",
          "named by 2011, only about 1 in 6 lives in the sea.",
        ],
        [0.45, -2.25],
        "left",
        0.25,
      ),
    ]),
    ...titled(t, SEA_SAID, "The sea's own zones"),
  ];
}

// ----- What biodiversity counts ----------------------------------------------------------------------------------

/** Twenty animals of four kinds in each place. */
export const EVEN = [5, 5, 5, 5] as const;
export const UNEVEN = [17, 1, 1, 1] as const;
/** The chance that two picked at random are of two kinds, in hundredths (Simpson 1949). */
export function differ(kinds: readonly number[]): number {
  const n = kinds.reduce((a, b) => a + b, 0);
  return 100 * (1 - kinds.reduce((a, k) => a + k * (k - 1), 0) / (n * (n - 1)));
}
const KIND = ["#c5386c", "#2a86c8", "#e0a11d", "#3f9a5b"] as const;
/** Small beetles, one color to a kind. */
const beetle = (
  key: string,
  at: readonly Vec[],
  r: number,
  fill: string,
  spots = 0,
): Element =>
  group({ key }, [
    dots(
      at.map(([x, y]) => [x, y + r * 0.95, r * 0.5] as const),
      INK,
      { key: "heads", ...BEHIND },
    ),
    dots(
      at.map(([x, y]) => [x, y, r] as const),
      fill,
      { key: "backs", ...BEHIND },
    ),
    lines(
      at.map(([x, y]): Vec[] => [
        [x, y + r * 0.95],
        [x, y - r * 0.95],
      ]),
      r * 0.13,
      { key: "seams", stroke: HUE.card },
    ),
    ...(spots === 0
      ? []
      : [
          dots(
            at.flatMap(([x, y]) =>
              (spots === 1
                ? [
                    [-0.45, 0],
                    [0.45, 0],
                  ]
                : [
                    [-0.45, 0.35],
                    [0.45, 0.35],
                    [-0.45, -0.35],
                    [0.45, -0.35],
                  ]
              ).map(([u, v]) => [x + u! * r, y + v! * r, r * 0.17] as const),
            ),
            INK,
            { key: "spots", ...BEHIND },
          ),
        ]),
  ]);
const MEASURE_SAID = [
  "Biodiversity is the variety of life. It is counted at three levels.",
  "Two places, each with 20 beetles of 4 kinds. Are they equally diverse?",
  "Counting kinds isn't enough. How evenly they share the place counts too.",
] as const;
function measure({ step: t }: BiomesBuild): Element[] {
  const spotsOf = [2, 0, 1, 0] as const;
  const place = (
    key: string,
    x: number,
    kinds: readonly number[],
    name: string,
  ): Element[] => {
    const all = grid(20, 5, [x + 1.35, 1.5], 1.15, 0.95);
    // Dealt out so that the kinds are mixed: every seventh spot in turn.
    const spots = all.map((_, i) => all[(i * 7) % 20]!);
    let from = 0;
    return [
      ...on(`${key}Name`, [name], [x + 0.35, 2.42], "left", 0.32),
      group(
        { key },
        kinds.map((n, k) => {
          const these = spots.slice(from, from + n);
          from += n;
          return beetle(`kind${k}`, these, 0.24, KIND[k]!, spotsOf[k]);
        }),
      ),
      ...lit(`${key}Measured`, comes(t, 2), [
        ...on(
          `${key}Said`,
          [
            `Pick two at random: they are of two kinds`,
            `${Math.round(differ(kinds))} times in 100.`,
          ],
          [x + 0.35, -2.35],
        ),
      ]),
    ];
  };
  const [a, b, c] = [-4.95, 0, 4.95];
  return [
    ...(t < 0.2 ? [paper("card", PAGE)] : cards()),
    ...lit("levels", leaves(t, 1), [
      beetle(
        "genesA",
        [
          [a - 0.9, 0.5],
          [a + 0.1, 0.9],
        ],
        0.36,
        KIND[0],
        2,
      ),
      beetle("genesB", [[a + 0.9, 0.2]], 0.36, "#dd6f95", 2),
      beetle("genesC", [[a - 0.1, -0.35]], 0.36, "#8f2149", 2),
      ...on("genesName", ["within a kind"], [a, 2.2], "center", 0.32),
      ...on(
        "genesSaid",
        ["No two are quite alike,", "as their genes differ."],
        [a, -1.6],
        "center",
      ),
      ...KIND.map((f, k) =>
        beetle(
          `kinds${k}`,
          [[b - 0.95 + (k % 2) * 1.9, 0.75 - Math.floor(k / 2) * 1.05]],
          0.36,
          f,
          spotsOf[k],
        ),
      ),
      ...on("kindsName", ["how many kinds"], [b, 2.2], "center", 0.32),
      ...on(
        "kindsSaid",
        ["Species: the level", "most often counted."],
        [b, -1.6],
        "center",
      ),
      pond("aPond", [c - 0.05, 0.75], 0.42, WITH_FISH),
      conifers("aForest", [
        [c - 1.1, -0.95, 0.75],
        [c - 0.65, -0.95, 0.9],
        [c - 0.2, -0.95, 0.7],
      ]),
      bushes(
        "aScrub",
        [
          [c + 0.6, -0.95, 0.4],
          [c + 1.15, -0.95, 0.3],
        ],
        "#8f9a5a",
      ),
      ...on("systemsName", ["ecosystems"], [c, 2.2], "center", 0.32),
      ...on(
        "systemsSaid",
        ["How many sorts of place", "there are to live in."],
        [c, -1.6],
        "center",
      ),
    ]),
    ...lit("twoPlaces", comes(t, 1), [
      ...place("even", LEFT[0], EVEN, "one place"),
      ...place("uneven", RIGHT[0], UNEVEN, "another"),
    ]),
    ...titled(t, MEASURE_SAID, "Biodiversity: what is counted"),
  ];
}

// ----- How many species ------------------------------------------------------------------------------------------

const tenAt = (n: number): number =>
  lerp(-6.5, 6.4, (libm.log(n) / libm.log(10) - 6) / (12.4 - 6));
const SPECIES_SAID = [
  "About 2 million living species have names. Giving them took more than 250 years.",
  "Two careful estimates, with bacteria mostly left out, come to several million.",
  "Count bacteria and other microbes, and it could be billions, or a trillion. Nobody knows yet.",
] as const;
const TENS = [
  [1e6, "1 million"],
  [1e7, "10 million"],
  [1e8, "100 million"],
  [1e9, "1 billion"],
  [1e10, "10 billion"],
  [1e11, "100 billion"],
  [1e12, "1 trillion"],
] as const;
function species({ step: t }: BiomesBuild): Element[] {
  const low = -2.1;
  return [
    paper("card", PAGE),
    group({ key: "tens" }, [
      lines(
        [
          [
            [tenAt(1e6), low],
            [6.9, low],
          ],
          ...TENS.map(([n]): Vec[] => [
            [tenAt(n), low - 0.08],
            [tenAt(n), low + 0.18],
          ]),
        ],
        0.02,
        { key: "marks", stroke: HUE.axis },
      ),
      ...TENS.flatMap(([n, s], i) =>
        on(`ten${i}`, [s], [tenAt(n), low - 0.38], "center", 0.24),
      ),
      ...on(
        "tensNote",
        ["Each line is ten times the one before."],
        [-7.1, -2.98],
        "left",
        0.25,
      ),
    ]),
    group({ key: "named" }, [
      ...blocks("namedBar", [[tenAt(1e6), 1.75, tenAt(NAMED), 2.15]], INK),
      ...on(
        "namedSaid",
        [`named so far: ${count(NAMED)}`],
        [tenAt(NAMED) + 0.15, 1.87],
        "left",
        0.28,
      ),
    ]),
    ...ESTIMATES.flatMap((e, i) => {
      const y = 0.95 - i * 0.78;
      const [a, b] = [tenAt(e.from), tenAt(e.to)];
      const left = i >= 2;
      return lit(`${e.key}Estimate`, comes(t, i < 2 ? 1 : 2), [
        ...(e.key === "most"
          ? [
              arrow(
                "mostBar",
                [
                  [a, y + 0.15],
                  [a + 0.65, y + 0.15],
                ],
                HUE.more,
                0.12,
              ),
            ]
          : blocks(`${e.key}Bar`, [[a, y, b, y + 0.3]], HUE.more)),
        ...on(
          `${e.key}Said`,
          [e.says],
          [left ? a - 0.15 : b + 0.15, y + 0.17],
          left ? "right" : "left",
          0.28,
        ),
        ...on(
          `${e.key}Who`,
          [e.who],
          [left ? a - 0.15 : b + 0.15, y - 0.16],
          left ? "right" : "left",
          0.24,
          "#6d6a63",
        ),
      ]);
    }),
    ...titled(t, SPECIES_SAID, "How many species are there?"),
  ];
}

// ----- Where there are most -----------------------------------------------------------------------------------------

const TREES_SAID = [
  "Take trees. Of about 73,000 kinds on Earth, some two in five grow in South America.",
  "Most groups of living things have the most kinds in the tropics. Why is still debated.",
] as const;
const WHY = [
  ["More warmth and light", "More grows, so more can live on it."],
  ["More time", "Ice sheets never covered its lowlands."],
  [
    "A faster pace",
    "Life runs faster when it is warm,",
    "and new kinds may form faster too.",
  ],
] as const;
function treesView({ step: t }: BiomesBuild): Element[] {
  return [
    paper("leftCard", LEFT),
    group({ key: "byContinent" }, [
      ...on(
        "kindsOfTreeName",
        ["kinds of tree, estimated, 2022"],
        [-7.1, 2.48],
        "left",
        0.3,
      ),
      ...TREES.flatMap(({ where, kinds }, i) => {
        const y = 1.8 - i * 0.88;
        const n = Math.round(kinds / TREES_EACH);
        return [
          ...on(`tree${i}`, [where], [-7.1, y + 0.02]),
          ...beads(
            `treeDots${i}`,
            grid(n, 32, [-4.65, y + 0.26], 0.132, 0.17),
            0.055,
            BIOMES.F.color,
          ),
          ...on(
            `treeCount${i}`,
            [count(kinds)],
            [-7.1, y - 0.36],
            "left",
            0.24,
            "#6d6a63",
          ),
        ];
      }),
      ...on(
        "treeNote",
        [
          `Each dot is ${TREES_EACH} kinds. Some grow on two continents,`,
          `so these add up to more than ${count(TREES_IN_ALL)}.`,
        ],
        [-7.1, -2.65],
        "left",
        0.25,
      ),
    ]),
    ...arrives("rightCard", RIGHT, t, 1),
    ...lit("why", comes(t, 1), [
      ...on(
        "whyName",
        ["three ideas, and no agreement"],
        [0.45, 2.48],
        "left",
        0.3,
      ),
      ...WHY.flatMap(([name, ...says], i) => [
        ...on(`why${i}`, [name], [0.45, 1.65 - i * 1.3], "left", 0.3),
        ...on(`whySaid${i}`, says, [0.45, 1.25 - i * 1.3]),
      ]),
      ...on(
        "whyNote",
        [
          "They don't rule each other out. One textbook of",
          "2010 listed 32 ideas.",
        ],
        [0.45, -2.6],
        "left",
        0.25,
      ),
    ]),
    ...titled(t, TREES_SAID, "Where there is most, and why"),
  ];
}

// ----- What is changing -------------------------------------------------------------------------------------------

const CHANGE_SAID = [
  "Each number is of one place and one time. Ask of each: where, when, and how sure?",
  "Trees: a number for the whole world has to be worked out, and is less sure.",
  "Reefs can change fast. This is one reef system, in one hot year.",
  "And some come back. These whales had fallen to about 450.",
] as const;
function change({ step: t }: BiomesBuild): Element[] {
  const [b0, b1] = [-7.1, -3.3];
  return [
    paper("card", PAGE),
    ...CHANGES.flatMap((c, i) => {
      const y = 2.32 - i * 1.33;
      return lit(c.key, comes(t, i), [
        ...blocks("before", [[b0, y - 0.1, b1, y + 0.35]], "#d3cec1"),
        ...blocks(
          "left",
          [[b0, y - 0.1, lerp(b0, b1, c.left / 100), y + 0.35]],
          c.left === 93 ? HUE.more : HUE.less,
        ),
        ...on(
          "leftSaid",
          [`${c.left} of every 100`],
          [b0, y - 0.5],
          "left",
          0.27,
        ),
        ...on("whatSaid", [c.what], [-2.9, y + 0.15], "left", 0.3),
        ...on("whereSaid", [c.where], [-2.9, y - 0.24], "left", 0.25),
        ...on("sureSaid", [c.sure], [-2.9, y - 0.6], "left", 0.25, "#6d6a63"),
      ]);
    }),
    ...on(
      "changeNote",
      ["The whole bar is what there was, and the colored part what there is."],
      [-7.1, -3.05],
      "left",
      0.24,
    ),
    ...titled(t, CHANGE_SAID, "What is changing, and how sure it is"),
  ];
}

// ----- The component --------------------------------------------------------------------------------------------------------------

const VIEW: Readonly<
  Record<BiomeView, (b: BiomesBuild) => readonly Element[]>
> = {
  pond: pondView,
  without,
  sizes,
  chart,
  world,
  bands,
  mountain,
  sea,
  measure,
  species,
  trees: treesView,
  change,
};
const SOLID = ["card", "leftCard", "rightCard", "logCard"];
const INKED = ["paper"];
export const drawBiomes = (b: BiomesBuild): Element[] => [
  group(
    { key: "whole", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SOLID, INKED),
  ),
];
export const BIOMES_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function biomeAnchors(b: BiomesBuild): Record<string, Vec> {
  const { step: t } = b;
  const from = (n: number, all: Record<string, Vec>): Record<string, Vec> =>
    t > n - 0.7 ? all : {};
  switch (b.shows) {
    case "pond":
      return { living: [3.3, 2.4], ...from(1, { place: [3.2, -0.65] }) };
    case "without":
      return { fishIn: [-5.0, -0.7], ...from(1, { fishOut: [1.0, 2.6] }) };
    case "sizes":
      return {
        smallest: [-5.6, -0.4],
        ...from(1, { pondToo: [-1.9, 2.52] }),
        ...from(2, { woodToo: [1.9, 2.52] }),
        ...from(3, { widest: [5.6, 2.52] }),
      };
    case "chart":
      return {
        marker: plotted(CHART_PLOT, placeAt(t).warmth, placeAt(t).rain),
        places: plotted(CHART_PLOT, PLACES[0]!.warmth, PLACES[0]!.rain),
      };
    case "world": {
      const u = clamp(t);
      return {
        tiles: between(WORLD_MAP, WORLD_PLOT, OF.X[0]!, u * u * (3 - 2 * u)),
        shares: [-6.98, 2.06],
      };
    }
    case "bands":
      return {
        tileMap: onMap(BAND_MAP, OF.X[0]!),
        ...from(1, {
          rainByBand: [3.3, (latAt(BAND_MAP, 0) + latAt(BAND_MAP, 10)) / 2],
        }),
        ...from(2, { air: [5.2, latAt(BAND_MAP, 0)] }),
      };
    case "mountain":
      return {
        slopeBands: [-0.3, slopeAt(-0.3) + 0.3],
        measuredAt: [slopeX(2142), upAt(2142)],
        ...from(1, { alike: [1.8, 2.47] }),
      };
    case "sea":
      return {
        zones: [-2.5, depthAt(5000)],
        ...from(1, { divers: [-3.7, depthAt(2900) + 0.22] }),
        ...from(2, { roomFor: [1.86, 0.49] }),
      };
    case "measure":
      return t < 0.15
        ? { levels: [0.95, 0.85] }
        : from(1, {
            twoPlaces: grid(20, 5, [LEFT[0] + 1.35, 1.5], 1.15, 0.95)[6]!,
          });
    case "species":
      return {
        named: [tenAt(1.4e6), 1.95],
        ...from(1, { middleEstimate: [tenAt(8.7e6), 0.32] }),
        ...from(2, { mostEstimate: [tenAt(1e12) + 0.3, -1.24] }),
      };
    case "trees":
      return { byContinent: [-4.65, 2.01], ...from(1, { why: [1.2, 1.75] }) };
    default:
      return Object.assign(
        {},
        ...CHANGES.map((c, i) =>
          from(i, { [c.key]: [-6.9, 2.42 - i * 1.33] as Vec }),
        ),
      ) as Record<string, Vec>;
  }
}

const WITH = (view: string): string => `is drawn with "shows": "${view}"`;
const SHOWN: Readonly<Record<string, string>> = {
  living: `${WITH("pond")}, the default`,
  place: `${WITH("pond")}, the default, at step 1`,
  fishIn: WITH("without"),
  fishOut: `${WITH("without")} at step 1`,
  smallest: WITH("sizes"),
  pondToo: `${WITH("sizes")} from step 1`,
  woodToo: `${WITH("sizes")} from step 2`,
  widest: `${WITH("sizes")} at step 3`,
  marker: WITH("chart"),
  places: WITH("chart"),
  tiles: WITH("world"),
  shares: WITH("world"),
  tileMap: WITH("bands"),
  rainByBand: `${WITH("bands")} from step 1`,
  air: `${WITH("bands")} at step 2`,
  slopeBands: WITH("mountain"),
  measuredAt: WITH("mountain"),
  alike: `${WITH("mountain")} at step 1`,
  zones: WITH("sea"),
  divers: `${WITH("sea")} from step 1`,
  roomFor: `${WITH("sea")} at step 2`,
  levels: `${WITH("measure")} at step 0`,
  twoPlaces: `${WITH("measure")} from step 1`,
  named: WITH("species"),
  middleEstimate: `${WITH("species")} from step 1`,
  mostEstimate: `${WITH("species")} at step 2`,
  byContinent: WITH("trees"),
  why: `${WITH("trees")} at step 1`,
  insectsLeft: WITH("change"),
  leftStanding: `${WITH("change")} from step 1`,
  reefsLeft: `${WITH("change")} from step 2`,
  cameBack: `${WITH("change")} at step 3`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "pond" what an ecosystem is; "without" the same pond with no fish, and what that does on land; "sizes" a log, a pond, a forest and a biome; "chart" one real place in each of eight biomes, on the chart of warmth and rain; "world" the land in tiles on a map, which move to that chart; "bands" why biomes run in bands; "mountain" the same bands up a mountain; "sea" the sea's zones, and the room for life; "measure" what biodiversity counts, and how; "species" how many are named, and estimates of the rest; "trees" where there are most kinds, and ideas of why; "change" four changes, each with its place, year and how sure it is. */
  shows: z.enum(BIOME_VIEWS).default("pond"),
  /** "pond": 0 the living things, 1 the place. "without": 0 with fish, 1 without. "sizes": one more at each, 0 to 3. "chart": 0 Manaus, 1 Bamako, 2 Tucson, 3 Marseille, 4 Bismarck, 5 Białystok, 6 Fairbanks, 7 Utqiagvik; between, the marker on its way. "world": 0 the map, 1 the chart; between, the tiles on their way. "bands": 0 the map, 1 rain by latitude, 2 the air. "mountain": 0 the mountain, 1 as going north. "sea": 0 the zones, 1 who lives there, 2 the room for life. "measure": 0 three levels, 1 two places, 2 how they compare. "species": 0 named, 1 estimates, 2 with microbes. "trees": 0 by continent, 1 why. "change": one more at each, 0 to 3. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): BiomesBuild {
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
export const Biomes = component({
  describe:
    "Ecosystems, the world's biomes and biodiversity: a pond and what its fish change, biomes by warmth and rain on a chart and a map, the sea's zones, how many species there are, and what is changing.",
  props,
  presets: "asset",
  render: (p: Props) => drawBiomes(buildOf(p)),
  anchors: (p: Props) => biomeAnchors(buildOf(p)),
  bounds: () => BIOMES_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawBiomes(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(SHOWN).filter(([k]) => !here.has(k)),
    );
  },
});
