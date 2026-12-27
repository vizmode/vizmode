/**
 * The Cambrian explosion: a sea floor from 555 to 505 million years ago,
 * and under it the phyla of animals known by their fossils, each a row
 * that starts in the stage its first is found in, over the strip of
 * Earth's whole time (notebooks/assets.md, "the history of life").
 * "course" counts five moments. An animal of each phylum stands in the
 * sea as its row starts, so the sea holds as many phyla as the chart.
 */

import { lined, part } from "./cell-draw.ts";
import {
  TAU,
  darker,
  facets,
  lighter,
  putAll,
  soft,
  strokes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import {
  AXIS,
  INK,
  box,
  lines,
  onStrip,
  wholeTime,
  word,
} from "./deep-time.ts";
import type { Strip } from "./deep-time.ts";
import { silhouetteOf } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { circle, group, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import * as A from "./fossil-animals.ts";
import type { Vec } from "./geometry.ts";
import { lerp, window } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { hashed, through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

// ----- What is known ---------------------------------------------------------------------------

/**
 * The stages of the Cambrian and when each began, in millions of years
 * ago (the International Commission on Stratigraphy's chart).
 */
export const STAGES = [
  { name: "Ediacaran", from: 635 },
  { name: "Fortunian", from: 538.8 },
  { name: "Stage 2", from: 529 },
  { name: "Stage 3", from: 521 },
  { name: "Stage 4", from: 514.5 },
  { name: "Wuliuan", from: 506.5 },
  { name: "Drumian", from: 504.5 },
  { name: "Guzhangian", from: 500.5 },
  { name: "Paibian", from: 497 },
  { name: "Jiangshanian", from: 494.2 },
  { name: "Stage 10", from: 491 },
] as const;
type Stage = (typeof STAGES)[number]["name"];
const CAMBRIAN = 538.8;
const ORDOVICIAN = 486.85;

/**
 * Each living phylum with a Cambrian fossil or an older, and the stage
 * of its first: Erwin and others 2011, Table S1, whose sipunculans are
 * counted with the annelids they are now placed in, and whose lobopods
 * with the velvet worms. `probable` is the stage of an older fossil that
 * is probably of it.
 */
export const PHYLA = [
  {
    phylum: "sponges",
    first: "Stage 2",
    probable: "Ediacaran",
    color: "#d9a05b",
  },
  {
    phylum: "mollusks",
    first: "Fortunian",
    probable: "Ediacaran",
    color: "#b3aa72",
  },
  { phylum: "cnidarians", first: "Fortunian", color: "#d9748a" },
  { phylum: "arrow worms", first: "Fortunian", color: "#dfa894" },
  { phylum: "horseshoe worms", first: "Fortunian", color: "#e39a5c" },
  { phylum: "lamp shells", first: "Stage 2", color: "#c9775c" },
  { phylum: "priapulids", first: "Stage 2", color: "#c97a86" },
  { phylum: "comb jellies", first: "Stage 3", color: "#b493d6" },
  { phylum: "annelids", first: "Stage 3", color: "#c2674f" },
  { phylum: "horsehair worms", first: "Stage 3", color: "#5f8f86" },
  { phylum: "loriciferans", first: "Stage 3", color: "#b9699b" },
  { phylum: "velvet worms", first: "Stage 3", color: "#8f7bb5" },
  { phylum: "arthropods", first: "Stage 3", color: "#c8553d" },
  { phylum: "acorn worms", first: "Stage 3", color: "#d99a4e" },
  { phylum: "echinoderms", first: "Stage 3", color: "#cc8a5a" },
  { phylum: "chordates", first: "Stage 3", color: "#6f97b8" },
  { phylum: "water bears", first: "Wuliuan", color: "#8fa386" },
  { phylum: "moss animals", first: "Jiangshanian", color: "#8fb0a0" },
] as const satisfies readonly {
  readonly phylum: string;
  readonly first: Stage;
  readonly probable?: Stage;
  readonly color: string;
}[];
export type Phylum = (typeof PHYLA)[number]["phylum"];

const began = (s: Stage): number => STAGES.find((x) => x.name === s)!.from;
/** When a phylum's row starts, in millions of years ago. */
export const firstOf = (p: (typeof PHYLA)[number]): number =>
  began("probable" in p ? p.probable : p.first);
/** How many phyla have a fossil, or a probable one, by a date. */
export const phylaBy = (ma: number): number =>
  PHYLA.filter((p) => firstOf(p) > ma).length;

/** The moment each count of "course" rests at, in millions of years ago. */
export const MOMENTS = [555, 535, 525, 518, 505] as const;
export const LAST = MOMENTS.length - 1;

/** The date at a count, in millions of years ago. */
export function dateAt(course: number): number {
  const i = Math.min(LAST - 1, Math.floor(course));
  return lerp(MOMENTS[i]!, MOMENTS[i + 1]!, course - i);
}
/** The count at a date: the inverse. */
const courseOf = (ma: number): number => {
  const i = Math.min(
    LAST - 1,
    Math.max(
      0,
      MOMENTS.findLastIndex((m) => m >= ma),
    ),
  );
  return i + (MOMENTS[i]! - ma) / (MOMENTS[i]! - MOMENTS[i + 1]!);
};

// ----- Who is in the sea, and when --------------------------------------------------------------

const W = 6.4;
/** The sea's top, the seabed's far edge, its cut edge and its bottom. */
const TOP = 4.35;
const FAR = 1.72;
const CUT = 1.0;
const FLOOR = 0.1;

interface Beast {
  readonly key: string;
  readonly phylum?: Phylum;
  /** Counts at which it comes, and goes, each over a moment. */
  readonly comes?: number;
  readonly goes?: number;
  readonly els: () => Element[];
  readonly at: Vec;
  readonly size: number;
  readonly left?: boolean;
  readonly turn?: number;
  /** Nearer ones are drawn later. */
  readonly near: number;
  /** Where a label points, from its middle or foot, in its own sizes. */
  readonly tip?: Vec;
}

/** How long an animal takes to come or go, in counts. */
const FADE = 0.07;
/** Counts just past a stage's start, one after another. */
const after = (s: Stage, i: number, of: number): number => {
  const a = courseOf(began(s));
  return lerp(a, Math.ceil(a) - FADE - 0.01, i / of);
};

const PRIAPULID: Vec[] = through(
  [
    [3.1, 0.3],
    [3.35, 0.42],
    [3.46, 0.72],
    [3.42, 1.12],
  ],
  6,
);
const ACORN: Vec[] = through(
  [
    [-0.52, 0.93],
    [-0.42, 0.5],
    [-0.06, 0.34],
    [0.4, 0.34],
    [0.72, 0.5],
    [0.8, 0.84],
  ],
  6,
);

/**
 * Every animal drawn. Those of one phylum that come one after another,
 * as Kimberella and then the first shells, overlap, so that their phylum
 * is never missing from the sea.
 */
const BEASTS: readonly Beast[] = [
  // The Ediacaran's, of no living phylum for sure
  {
    key: "charnia",
    goes: 0.62,
    els: () => A.charnia(),
    at: [-4.95, 1.42],
    size: 2.1,
    near: 1,
    tip: [0.05, 0.6],
  },
  {
    key: "charnia",
    goes: 0.55,
    els: () => A.charnia("#b98aa3", -0.1),
    at: [1.55, 1.58],
    size: 1.65,
    near: 0,
    tip: [0, 0.6],
  },
  {
    key: "charnia",
    goes: 0.7,
    els: () => A.charnia("#c98f9b", 0.05),
    at: [2.6, 1.32],
    size: 2.25,
    near: 2,
    tip: [0.02, 0.6],
  },
  {
    key: "dickinsonia",
    goes: 0.58,
    els: () => A.dickinsonia(),
    at: [-0.55, 1.3],
    size: 2.3,
    near: 3,
  },
  {
    key: "dickinsonia",
    goes: 0.66,
    els: () => A.dickinsonia("#a9927a"),
    at: [-3.3, 1.52],
    size: 1.35,
    near: 1,
  },
  // Their phylum lives
  {
    key: "sponge",
    phylum: "sponges",
    els: () => A.sponge(),
    at: [5.35, 1.35],
    size: 1.5,
    near: 2,
    tip: [0, 0.6],
  },
  {
    key: "kimberella",
    phylum: "mollusks",
    goes: 0.91,
    els: () => A.kimberella(),
    at: [-2.75, 1.08],
    size: 1.35,
    near: 4,
    tip: [0, 0.18],
  },
  {
    key: "firstShells",
    phylum: "mollusks",
    comes: 0.82,
    els: () => A.snailShell("#a08c58"),
    at: [-2.62, 1.06],
    size: 0.85,
    near: 4,
    tip: [0, 0.3],
  },
  {
    key: "polyp",
    phylum: "cnidarians",
    comes: after("Fortunian", 1, 4),
    els: () => A.anemone(),
    at: [-3.95, 1.38],
    size: 1.15,
    near: 2,
    tip: [0, 0.3],
  },
  {
    key: "tubeShells",
    phylum: "cnidarians",
    comes: after("Fortunian", 1, 4),
    els: () => A.tubes(),
    at: [-3.24, 1.42],
    size: 0.7,
    near: 3,
    tip: [-0.078, 0.49],
  },
  {
    key: "arrowWorm",
    phylum: "arrow worms",
    comes: after("Fortunian", 2, 4),
    els: () => A.arrowWorm(),
    at: [-0.35, 2.62],
    size: 1.2,
    near: 0,
    turn: 8,
  },
  {
    key: "horseshoeWorms",
    phylum: "horseshoe worms",
    comes: after("Fortunian", 3, 4),
    els: () => A.horseshoeWorms(),
    at: [1.75, 1.5],
    size: 1.0,
    near: 1,
    tip: [0, 0.4],
  },
  {
    key: "lampShell",
    phylum: "lamp shells",
    comes: after("Stage 2", 0, 2),
    els: () => A.lampShell(),
    at: [-5.85, 1.18],
    size: 0.98,
    near: 3,
    tip: [0, 0.65],
  },
  {
    key: "burrowWorm",
    phylum: "priapulids",
    comes: after("Stage 2", 1, 2),
    els: () => A.burrowWorm(PRIAPULID, 0.1),
    at: [0, 0],
    size: 1,
    near: 6,
    tip: [3.46, 0.75],
  },
  // Stage 3, as at Chengjiang
  {
    key: "trilobite",
    phylum: "arthropods",
    comes: after("Stage 3", 0, 10),
    els: () => A.trilobite(),
    at: [-1.42, 1.22],
    size: 1.5,
    near: 4,
  },
  {
    key: "anomalocaris",
    phylum: "arthropods",
    comes: after("Stage 3", 1, 10),
    els: () => A.anomalocaris(),
    at: [2.6, 3.3],
    size: 3.0,
    near: 5,
  },
  {
    key: "firstFish",
    phylum: "chordates",
    comes: after("Stage 3", 2, 10),
    els: () => A.firstFish(),
    at: [-2.55, 2.75],
    size: 1.3,
    near: 4,
  },
  {
    key: "firstFish",
    phylum: "chordates",
    comes: after("Stage 3", 2.4, 10),
    els: () => A.firstFish("#8aa6c4"),
    at: [-3.15, 3.3],
    size: 0.95,
    near: 1,
  },
  {
    key: "combJelly",
    phylum: "comb jellies",
    comes: after("Stage 3", 3, 10),
    els: () => A.combJelly(),
    at: [-5.3, 3.35],
    size: 1.25,
    near: 2,
  },
  {
    key: "hallucigenia",
    phylum: "velvet worms",
    comes: after("Stage 3", 4, 10),
    els: () => A.hallucigenia(),
    at: [0.82, 1.16],
    size: 1.3,
    near: 4,
    tip: [0, 0.23],
  },
  {
    key: "helicoplacus",
    phylum: "echinoderms",
    comes: after("Stage 3", 5, 10),
    goes: 3.72,
    els: () => A.helicoplacus(),
    at: [-5.25, 1.28],
    size: 1.0,
    near: 3,
    tip: [0, 0.5],
  },
  {
    key: "bristleWorm",
    phylum: "annelids",
    comes: after("Stage 3", 6, 10),
    els: () => A.bristleWorm(),
    at: [-4.2, 1.02],
    size: 1.25,
    near: 5,
    tip: [0, 0.1],
  },
  {
    key: "sirilorica",
    phylum: "loriciferans",
    comes: after("Stage 3", 7, 10),
    els: () => A.sirilorica(),
    at: [2.35, 1.2],
    size: 0.95,
    near: 5,
  },
  {
    key: "horsehairWorm",
    phylum: "horsehair worms",
    comes: after("Stage 3", 8, 10),
    els: () => A.horsehairWorm(),
    at: [4.45, 1.06],
    size: 1.15,
    near: 4,
    tip: [-0.28, 0.14],
  },
  {
    key: "acornWorm",
    phylum: "acorn worms",
    comes: after("Stage 3", 9, 10),
    els: () => A.acornWorm(ACORN, 0.085),
    at: [0, 0],
    size: 1,
    near: 6,
    tip: [-0.06, 0.34],
  },
  // The Burgess Shale
  {
    key: "wiwaxia",
    phylum: "mollusks",
    comes: 3.5,
    els: () => A.wiwaxia(),
    at: [-2.0, 1.52],
    size: 1.05,
    near: 2,
    tip: [0, 0.2],
  },
  {
    key: "gogia",
    phylum: "echinoderms",
    comes: 3.62,
    els: () => A.gogia(),
    at: [-4.92, 1.3],
    size: 1.36,
    near: 3,
    tip: [0, 0.5],
  },
  {
    key: "opabinia",
    phylum: "arthropods",
    comes: 3.7,
    els: () => A.opabinia(),
    at: [-0.75, 3.55],
    size: 1.85,
    near: 3,
  },
  {
    key: "pikaia",
    phylum: "chordates",
    comes: 3.78,
    els: () => A.pikaia(),
    at: [3.55, 2.2],
    size: 1.3,
    near: 3,
    turn: -6,
  },
];

/** How much of an animal is there at a count, 0 to 1. */
const presence = (b: Beast, course: number): number =>
  (b.comes === undefined ? 1 : window(course, b.comes, b.comes + FADE)) *
  (b.goes === undefined ? 1 : 1 - window(course, b.goes, b.goes + FADE));

/** The water bear is too small to see, so a lens shows it. */
const BEAR = { at: [5.55, 3.55] as Vec, r: 0.52, comes: 3.9 };

/** The phyla in the sea at a count, for the test that holds it to the chart. */
export const phylaDrawn = (course: number): ReadonlySet<Phylum> =>
  new Set([
    ...BEASTS.flatMap((b) =>
      b.phylum !== undefined && presence(b, course) > 0.5 ? [b.phylum] : [],
    ),
    ...(course > BEAR.comes + FADE / 2 ? (["water bears"] as const) : []),
  ]);

/** How much of a phylum's row shows: as its first animal comes. */
const rowShown = (phylum: Phylum, course: number): number =>
  phylum === "water bears"
    ? window(course, BEAR.comes, BEAR.comes + FADE)
    : Math.max(
        0,
        ...BEASTS.filter((b) => b.phylum === phylum).map((b) =>
          b.comes === undefined ? 1 : window(course, b.comes, b.comes + FADE),
        ),
      );

// ----- The seabed --------------------------------------------------------------------------------

const HUES = {
  shallow: "#a9d6da",
  deep: "#5c9bb0",
  sand: "#d3bd94",
  cut: "#b99d72",
  mat: "#75895a",
  burrow: "#7a5f42",
} as const;

const farEdge = (x: number): number =>
  FAR + 0.05 * libm.sin(0.9 * x + 0.6) + 0.03 * libm.sin(2.3 * x);
const cutEdge = (x: number): number =>
  CUT + 0.035 * libm.sin(1.1 * x + 2) + 0.02 * libm.sin(2.9 * x + 1);
const across = (a: number, b: number, n: number): number[] =>
  Array.from({ length: n }, (_, i) => lerp(a, b, i / (n - 1)));

/** Burrows into the seabed, each made at its own count: more, and deeper. */
const BURROWS = Array.from({ length: 24 }, (_, i) => {
  const x = lerp(-6.1, 6.1, (i * 0.618034 + 0.07) % 1);
  const deep = lerp(0.16, 0.66, i / 23) * (0.85 + 0.3 * hashed(i, 3));
  const lean = 0.5 * (hashed(i, 5) - 0.5);
  return {
    from: 0.36 + 2.5 * (i / 23),
    line: [
      [x, cutEdge(x)],
      [x + 0.4 * lean, CUT - 0.5 * deep],
      [x + lean, CUT - deep],
      [x + lean + 0.34 * (hashed(i, 9) - 0.5), CUT - deep - 0.03],
    ] as Vec[],
  };
}).filter(({ line }) =>
  line.every(([x]) => Math.abs(x - 3.35) > 0.38 && (x < -1.4 || x > 1.1)),
);

/**
 * Where the mat of microbes over the seabed is broken up, each place
 * opening from its own count until, by MATLESS, nothing of it is left.
 */
const MATLESS = 1.95;
const CLEARINGS = Array.from({ length: 48 }, (_, i) => ({
  at: [
    lerp(-W, W, (i + 0.5) / 48) + 0.2 * (hashed(i, 41) - 0.5),
    lerp(CUT, FAR, [0.12, 0.62, 0.36, 0.9][i % 4]!),
  ] as Vec,
  from: 0.35 + 0.9 * hashed(i, 21),
  shape: Array.from({ length: 9 }, (_, k): Vec => {
    const r = 0.8 + 0.4 * hashed(k, 50 + i);
    const a = (k / 9) * TAU;
    return [r * libm.cos(a), 0.42 * r * libm.sin(a)];
  }),
}));

function seabed(course: number): Element[] {
  const xs = across(-W, W, 40);
  const layer = (dy: number): Vec[] =>
    xs.map((x): Vec => [x, cutEdge(x) * 0.7 + 0.3 * CUT - dy]);
  const mat: Vec[] = [
    ...xs.map((x): Vec => [x, cutEdge(x) - 0.075]),
    ...[...xs].reverse().map((x): Vec => [x, farEdge(x) - 0.02]),
  ];
  const open = CLEARINGS.flatMap(({ at, from, shape }) => {
    const r = 0.95 * window(course, from, MATLESS, "linear");
    return r < 0.02 ? [] : [putAll(shape, at, 0, r)];
  });
  const holes = BURROWS.filter((b) => b.from < course);
  return [
    ...part("seabed", [
      facets(
        [[...xs.map((x): Vec => [x, farEdge(x)]), [W, FLOOR], [-W, FLOOR]]],
        HUES.sand,
        { key: "surface" },
      ),
      facets(
        [[...xs.map((x): Vec => [x, cutEdge(x)]), [W, FLOOR], [-W, FLOOR]]],
        HUES.cut,
        { key: "cut" },
      ),
      strokes(
        [0.17, 0.35, 0.55, 0.74].map((d) => layer(d)),
        darker(HUES.cut, 0.05),
        0.03,
        { key: "layers" },
      ),
      strokes(
        Array.from({ length: 26 }, (_, i): Vec[] => {
          const x = lerp(-6.2, 6, hashed(i, 31));
          const y = lerp(1.12, 1.6, hashed(i, 33));
          return [
            [x, y],
            [x + 0.12, y + 0.025],
            [x + 0.26, y],
          ];
        }),
        darker(HUES.sand, 0.05),
        0.02,
        { key: "ripples" },
      ),
    ]),
    ...(course >= MATLESS
      ? []
      : part("microbialMat", [
          facets([mat], HUES.mat, { key: "mat" }),
          strokes(
            Array.from({ length: 60 }, (_, i): Vec[] => {
              const x = lerp(-W, W, (i + hashed(i, 43)) / 60);
              const y = lerp(CUT + 0.05, FAR - 0.1, [0.2, 0.75, 0.48][i % 3]!);
              return [
                [x, y],
                [x + 0.16, y + 0.035],
                [x + 0.34, y - 0.005],
              ];
            }),
            lighter(HUES.mat, 0.06),
            0.02,
            { key: "wrinkles" },
          ),
          ...(open.length === 0
            ? []
            : [
                group({ key: "broken", clip: mat }, [
                  soft(open, HUES.sand, { key: "sand" }),
                ]),
              ]),
        ])),
    ...(holes.length === 0
      ? []
      : part("burrows", [
          strokes(
            holes.map((h) => through(h.line, 5)),
            HUES.burrow,
            0.075,
            { key: "tubes" },
          ),
        ])),
  ];
}

// ----- The chart ----------------------------------------------------------------------------------

const CHART = { x0: -W, x1: W, y0: -2.62, y1: -0.34 };
const FROM = 560;
const TO = 485;
const ROW = (CHART.y1 - CHART.y0) / PHYLA.length;
const STRIP: Strip = { x0: -W, x1: W, y0: -3.96, y1: -3.64 };
const xOf = (ma: number): number =>
  lerp(CHART.x0, CHART.x1, (FROM - ma) / (FROM - TO));
const rowBox = (i: number, from: number, to: number): Vec[] =>
  box(
    xOf(Math.min(FROM, from)),
    CHART.y0 + i * ROW + 0.018,
    xOf(to),
    CHART.y0 + (i + 1) * ROW - 0.018,
  );

function chart(course: number): Element[] {
  const now = dateAt(course);
  const shown = PHYLA.map((p) => rowShown(p.phylum, course));
  const count = shown.filter((s) => s > 0.5).length;
  const band = 0.27;
  const y = CHART.y0 - 0.06;
  return [
    ...part("firstFossils", [
      // What is still to come, faint.
      facets(
        PHYLA.map((p, i) => rowBox(i, Math.min(firstOf(p), now), TO)),
        AXIS,
        { key: "ahead", opacity: 0.2 },
      ),
      ...PHYLA.flatMap((p, i) => {
        const s = shown[i]!;
        if (s <= 0.01) {
          return [];
        }
        const sure = began(p.first);
        const row = { opacity: s };
        return [
          group({ key: p.phylum, ...(s > 0.99 ? {} : row) }, [
            ...(sure > now
              ? [facets([rowBox(i, sure, now)], p.color, { key: "row" })]
              : []),
            ...("probable" in p
              ? [
                  facets(
                    Array.from({ length: 40 }, (_, k): Vec[] => {
                      const a = FROM - 1.4 * k;
                      return rowBox(i, a, Math.max(a - 0.8, now, sure));
                    }).filter((b) => b[1]![0] - b[0]![0] > 0.01),
                    p.color,
                    { key: "probable" },
                  ),
                ]
              : []),
          ]),
        ];
      }),
    ]),
    ...part("count", [
      word(
        "date",
        `${Math.round(now)} million years ago`,
        [-6.2, -0.72],
        0.4,
        "left",
      ),
      word("number", `${count}`, [-6.2, -1.62], 0.95, "left"),
      word(
        "of1",
        "animal phyla known",
        [count > 9 ? -4.98 : -5.5, -1.24],
        0.29,
        "left",
      ),
      word(
        "of2",
        "by their fossils",
        [count > 9 ? -4.98 : -5.5, -1.6],
        0.29,
        "left",
      ),
    ]),
    ...part("timeline", [
      facets([box(CHART.x0, y - band, xOf(CAMBRIAN), y)], "#d8b27a", {
        key: "ediacaran",
      }),
      facets([box(xOf(CAMBRIAN), y - band, xOf(ORDOVICIAN), y)], "#8fb87a", {
        key: "cambrian",
      }),
      facets([box(xOf(ORDOVICIAN), y - band, CHART.x1, y)], "#5fae9b", {
        key: "ordovician",
      }),
      word(
        "ediacaranName",
        "Ediacaran",
        [xOf(549), y - 0.21],
        0.265,
        "center",
        INK,
      ),
      word(
        "cambrianName",
        "Cambrian",
        [xOf(513), y - 0.21],
        0.265,
        "center",
        INK,
      ),
      ...[540, 520, 500].map((d) =>
        word(`${d}`, `${d}`, [xOf(d), y - band - 0.27], 0.265),
      ),
      lines(
        [
          [
            [xOf(now), CHART.y0 - 0.03],
            [xOf(now), CHART.y0 + count * ROW + 0.08],
          ],
        ],
        0.04,
        { key: "now" },
      ),
    ]),
    ...part(
      "deepTime",
      wholeTime(STRIP, [FROM, TO], {
        x0: CHART.x0,
        x1: CHART.x1,
        y: y - band - 0.02,
      }),
    ),
  ];
}

// ----- The drawing ---------------------------------------------------------------------------------

export interface CambrianBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}

const SEA = P.rect(-W, FLOOR, 2 * W, TOP - FLOOR, 0.18);

function sea(course: number): Element[] {
  const here = BEASTS.map((b) => ({ b, s: presence(b, course) }))
    .filter(({ s }) => s > 0.01)
    .sort((x, y) => x.b.near - y.b.near);
  // One part to each kind, its animals together in it.
  const keys = [...new Set(here.map(({ b }) => b.key))];
  const lens = window(course, BEAR.comes, BEAR.comes + FADE);
  return [
    group({ key: "scene", clip: SEA }, [
      ...part("sea", [
        path(SEA, {
          key: "water",
          fill: {
            gradient: "linear",
            from: [0, TOP],
            to: [0, FAR],
            stops: [HUES.shallow, HUES.deep],
          },
          stroke: null,
        }),
      ]),
      ...seabed(course),
      ...keys.flatMap((key) =>
        part(
          key,
          here
            .filter(({ b }) => b.key === key)
            .map(({ b, s }, i) =>
              A.stand(`${i}`, b.els(), b.at, b.size, {
                opacity: s,
                ...(b.left === undefined ? {} : { left: b.left }),
                ...(b.turn === undefined ? {} : { turn: b.turn }),
              }),
            ),
        ),
      ),
      ...part(
        "tardigrade",
        [
          circle(BEAR.r, {
            at: BEAR.at,
            fill: "#dcebea",
            stroke: null,
            key: "lens",
          }),
          A.stand("bear", A.waterBear(), [BEAR.at[0], BEAR.at[1] + 0.02], 0.82),
          circle(BEAR.r, {
            at: BEAR.at,
            fill: null,
            stroke: "#46606b",
            width: 0.05,
            key: "rim",
          }),
        ],
        lens,
      ),
    ]),
  ];
}

/** How large it is placed, and how far up, to stand in the view above the captions. */
const FIT = 0.86;
const BOTTOM = STRIP.y0 - 0.38;
const LIFT = 0.47 - (FIT * (TOP + BOTTOM)) / 2;
const placed = ([x, y]: Vec): Vec => [FIT * x, FIT * y + LIFT];

export const drawCambrian = (b: CambrianBuild): Element[] => [
  group(
    {
      key: "cambrian",
      trueColor: true,
      scaleWidth: true,
      scale: FIT,
      at: [0, LIFT],
    },
    lined(
      [...sea(b.course), ...chart(b.course)],
      b.outline,
      [],
      ["cut", "lens"],
      // The scene is cut off by its panel, so the line goes round that.
      (color) =>
        silhouetteOf(
          [path(SEA, { key: "panel", fill: HUES.sand, stroke: null })],
          color,
        ),
    ),
  ),
];

export function cambrianAnchors(b: CambrianBuild): Record<string, Vec> {
  const c = b.course;
  const out: Record<string, Vec> = {
    chengjiang: [xOf(518), CHART.y0 - 0.2],
    burgessShale: [xOf(508), CHART.y0 - 0.2],
    cambrianStart: [xOf(CAMBRIAN), CHART.y0 - 0.06],
    wholeTime: [onStrip(STRIP, (FROM + TO) / 2), STRIP.y0],
  };
  for (const a of BEASTS) {
    if (presence(a, c) > 0.5 && out[a.key] === undefined) {
      const [tx, ty] = a.tip ?? [0, 0];
      out[a.key] = [a.at[0] + a.size * tx, a.at[1] + a.size * ty];
    }
  }
  return Object.fromEntries(
    Object.entries(out).map(([k, p]) => [k, placed(p)]),
  );
}

export const CAMBRIAN_BOUNDS: readonly [number, number, number, number] = [
  ...placed([-W - 0.02, BOTTOM]),
  ...placed([W + 0.02, TOP + 0.02]),
];

// ----- The component --------------------------------------------------------------------------------

const props = z.object({
  /** A Cambrian explosion by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 0 before it, 555 million years ago; 1 the first shells, 535; 2 lamp shells and sponges, 525; 3 most phyla, 518; 4 the Burgess Shale, 505. */
  course: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): CambrianBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, before the explosion, to ${LAST}, the Burgess Shale, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const cambrianBuild = (given: Record<string, unknown>): CambrianBuild =>
  buildOf(props.parse(given));

/** Why each part not drawn at a count is not. */
function absentOf(b: CambrianBuild): Record<string, string> {
  const here = drawnKeys(drawCambrian(b));
  const why: Record<string, string> = {
    microbialMat: `burrowing and grazing animals have broken it up at this count: it is whole at "course" 0`,
    burrows: `none is dug yet: they are drawn from "course" 1`,
    tardigrade: `none is known so early: it is drawn at "course" ${LAST}`,
  };
  for (const { key, comes, goes } of BEASTS) {
    if (goes !== undefined && b.course > goes) {
      why[key] =
        `it is gone by this count: it is drawn at "course" ${Math.floor(goes)}`;
    } else if (comes !== undefined && b.course < comes + FADE) {
      why[key] =
        `none is known so early: it is drawn from "course" ${Math.ceil(comes)}`;
    }
  }
  return Object.fromEntries(Object.entries(why).filter(([k]) => !here.has(k)));
}

export const CambrianExplosion = component({
  describe:
    "The Cambrian explosion: the sea floor filling with new animals over 50 million years, above a chart of when each animal phylum's first fossil is found.",
  props,
  presets: "asset",
  render: (p: Props) => drawCambrian(buildOf(p)),
  anchors: (p: Props) => cambrianAnchors(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => CAMBRIAN_BOUNDS,
});
