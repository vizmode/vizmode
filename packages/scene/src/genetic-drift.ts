/**
 * Genetic drift (notebooks/assets.md, "Genetic drift"): one generation's
 * luck; a small population beside a large one; many runs, since one shows
 * nothing; the chance that a version takes over; a bottleneck and a
 * founding, as measured; what stays the same when nothing acts, as a
 * square (Hardy and Weinberg), and what it is for; and drift beside
 * selection.
 *
 * Every population here is one kind of thing, `History`, drawn by one
 * rule, `history`, from a seed. The seeds are the first whole numbers,
 * and none was picked for what it gives. So the picture plays the same
 * every time, and what it says of a run is counted from what is drawn.
 */

import { lined } from "./cell-draw.ts";
import { dots, facets } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { drawnKeys } from "./unseen.ts";

export const DRIFT_VIEWS = [
  "luck",
  "sizes",
  "runs",
  "vials",
  "odds",
  "bottleneck",
  "founders",
  "square",
  "yardstick",
  "selection",
] as const;
export type DriftView = (typeof DRIFT_VIEWS)[number];
export const LAST: Readonly<Record<DriftView, number>> = {
  luck: 2,
  sizes: 4,
  runs: 2,
  vials: 3,
  odds: 2,
  bottleneck: 2,
  founders: 2,
  square: 3,
  yardstick: 1,
  selection: 2,
};
export interface DriftBuild {
  readonly shows: DriftView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- Luck, played the same every time ------------------------------------------------------

/** Numbers from 0 to 1 from a seed, the same ones every time (mulberry32). */
function chances(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A generation: each copy of the gene, blue or not, two to an animal one after the other; and which copy of the generation before each was made from. */
export interface Generation {
  readonly blue: readonly boolean[];
  readonly from: readonly number[];
}
export type History = readonly Generation[];
export interface Plan {
  readonly animals: number;
  /** How many of the copies are blue at the start. */
  readonly blue: number;
  readonly generations: number;
  /** How many more copies a blue one leaves than a gold one: 0.1 is a tenth more. */
  readonly gain?: number;
}
/**
 * A population that keeps its size. Each young animal has two parents,
 * picked at random from all of the generation before, and gets one of
 * each one's two copies, picked at random. With a `gain`, a gold copy that
 * is picked is passed over now and then.
 */
export function* generations(
  seed: number,
  { animals, blue: start, gain = 0 }: Omit<Plan, "generations">,
): Generator<Generation, never> {
  const copies = animals * 2;
  const next = chances(seed);
  // The first generation's copies are dealt out to its animals.
  const deal = Array.from({ length: copies }, (_, i) => i < start);
  for (let i = copies - 1; i > 0; i -= 1) {
    const j = Math.floor(next() * (i + 1));
    [deal[i], deal[j]] = [deal[j]!, deal[i]!];
  }
  let now: Generation = { blue: deal, from: [] };
  for (;;) {
    yield now;
    const { blue } = now;
    const pick = (not = -1): number => {
      for (;;) {
        const i = Math.floor(next() * copies);
        if (
          i >> 1 !== not &&
          (gain === 0 || blue[i]! || next() * (1 + gain) < 1)
        ) {
          return i;
        }
      }
    };
    const from: number[] = [];
    for (let a = 0; a < animals; a += 1) {
      const one = pick();
      from.push(one, pick(one >> 1));
    }
    now = { blue: from.map((i) => blue[i]!), from };
  }
}
/** So many generations of one, and the one it starts from. */
export function history(seed: number, plan: Plan): History {
  const all: Generation[] = [];
  for (const g of generations(seed, plan)) {
    all.push(g);
    if (all.length > plan.generations) {
      return all;
    }
  }
  return all;
}
export const blues = (g: Generation): number =>
  g.blue.reduce((n, b) => n + (b ? 1 : 0), 0);
export type Fate = "blue" | "gold" | "both";
export const fateOf = (blue: number, copies: number): Fate =>
  blue === copies ? "blue" : blue === 0 ? "gold" : "both";
/** Many runs of one plan, seeds 1, 2, 3 and on: how many copies are blue in each generation. */
const kept = new Map<string, readonly (readonly number[])[]>();
export function runsOf(n: number, plan: Plan): readonly (readonly number[])[] {
  const name = JSON.stringify([n, plan]);
  const had = kept.get(name);
  if (had !== undefined) {
    return had;
  }
  const all = Array.from({ length: n }, (_, i) =>
    history(i + 1, plan).map(blues),
  );
  kept.set(name, all);
  return all;
}
const keptHistory = new Map<string, History>();
const played = (seed: number, plan: Plan): History => {
  const name = JSON.stringify([seed, plan]);
  const had = keptHistory.get(name) ?? history(seed, plan);
  keptHistory.set(name, had);
  return had;
};
/** Which version a run ends with, once only one is left. */
const keptWinners = new Map<string, readonly Fate[]>();
export function winners(
  n: number,
  animals: number,
  blue: number,
): readonly Fate[] {
  const name = `${n} ${animals} ${blue}`;
  const had = keptWinners.get(name);
  if (had !== undefined) {
    return had;
  }
  const all = Array.from({ length: n }, (_, i): Fate => {
    for (const g of generations(i + 1, { animals, blue })) {
      const fate = fateOf(blues(g), animals * 2);
      if (fate !== "both") {
        return fate;
      }
    }
    return "both";
  });
  keptWinners.set(name, all);
  return all;
}
export const tally = (all: readonly Fate[], fate: Fate): number =>
  all.filter((f) => f === fate).length;

export const SMALL: Plan = { animals: 10, blue: 10, generations: 20 };
export const LARGE: Plan = { animals: 200, blue: 200, generations: 20 };
export const RUNS = 20;
export const LONG = 30;
/** Buri's plan (1956): so many vials, each of 8 male and 8 female flies, half their copies of each version. */
export const VIALS = 107;
export const VIAL: Plan = { animals: 16, blue: 16, generations: 20 };
export const VIAL_STOPS = [0, 1, 6, 20] as const;
export const ODDS = [1, 10, 18] as const;
export const GAIN = 0.1;
export const PULL = 40;

// ----- What was measured ------------------------------------------------------------------------

/** Northern elephant seals (Hoelzel and others 2024): about so many left in 1892, over so many now, and of 100,000 letters of DNA, how many differ between a seal's two copies, on average, before and now. */
export const SEALS = {
  left: 20,
  now: 220_000,
  before: 142,
  after: 18,
  each: 1000,
} as const;
/** Pairs of lizards put on so many islands (Kolbe and others 2012). */
export const ISLANDS = 7;
/** Icelanders of over a thousand years ago whose DNA was read (Helgason and others 2009). */
export const SETTLERS = 68;
/** People of the 1000 Genomes Project by their two copies at rs17822931: C, for wet earwax, is blue here, and T, for dry, is gold. One group of its 26, and all of them. */
export const EARWAX = {
  group: { both: 20, mixed: 46, none: 27 },
  all: { both: 1447, mixed: 607, none: 450 },
} as const;
export interface Counted {
  readonly both: number;
  readonly mixed: number;
  readonly none: number;
}
/** What the square gives for the same copies. */
export function square(c: Counted): {
  readonly people: number;
  readonly p: number;
  readonly q: number;
  readonly expected: Counted;
} {
  const people = c.both + c.mixed + c.none;
  const p = (2 * c.both + c.mixed) / (2 * people);
  const q = 1 - p;
  return {
    people,
    p,
    q,
    expected: {
      both: p * p * people,
      mixed: 2 * p * q * people,
      none: q * q * people,
    },
  };
}

// ----- Colors and words -----------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  card: "#f3f1ec",
  cardRim: "#d8d4ca",
  axis: "#8d8a83",
  blue: "#2f7fc4",
  gold: "#e2a21c",
  mixed: "#dcd5bd",
  body: "#4a4640",
  still: "#a09b91",
  land: "#cdd9b4",
  seal: "#8b7463",
  glass: "#8f959d",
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
const only = (step: number, n: number): number =>
  Math.min(comes(step, n), leaves(step, n + 1));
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

// ----- Animals, each with its two copies ------------------------------------------------------

const ARC = Array.from({ length: 11 }, (_, i): Vec => {
  const a = Math.PI / 2 + (Math.PI * i) / 10;
  return [libm.cos(a), libm.sin(a)];
});
/** Half of a round thing, its left or its right. */
const half = ([x, y]: Vec, r: number, right: boolean, tall = 1): Vec[] =>
  ARC.map(([c, s]): Vec => [x + (right ? -c : c) * r, y + s * r * tall]);
/** Where one of an animal's two copies is drawn. */
const copyAt = ([x, y]: Vec, r: number, right: boolean): Vec => [
  x + (right ? 0.45 : -0.45) * r,
  y,
];
/** Beetles: a copy of the gene is shown as a wing case, in its version's color. */
const beetles = (
  key: string,
  at: readonly Vec[],
  r: number,
  blue: readonly boolean[],
): Element => {
  const cases = (which: boolean): P.Path =>
    at.flatMap((p, i) =>
      [0, 1].flatMap((k) =>
        blue[2 * i + k] === which ? shut(half(p, r, k === 1, 1.15)) : [],
      ),
    );
  const paint = (name: string, d: P.Path, fill: string): Element[] =>
    d.length === 0
      ? []
      : [path(d, { key: name, fill, stroke: null, ...BEHIND })];
  return group({ key }, [
    dots(
      at.map(([x, y]) => [x, y + r * 1.12, r * 0.45] as const),
      HUE.body,
      { key: "heads", ...BEHIND },
    ),
    ...paint("blue", cases(true), HUE.blue),
    ...paint("gold", cases(false), HUE.gold),
    lines(
      at.map(([x, y]): Vec[] => [
        [x, y + r * 1.15],
        [x, y - r * 1.15],
      ]),
      r * 0.12,
      { key: "seams", stroke: HUE.card },
    ),
  ]);
};
/** Both of a thing's two copies, as a round split in two. */
const pairs = (
  key: string,
  at: readonly Vec[],
  r: number,
  blue: (i: number, k: number) => boolean,
): Element =>
  group(
    { key },
    [true, false].flatMap((which) => {
      const d = at.flatMap((p, i) =>
        [0, 1].flatMap((k) =>
          blue(i, k) === which ? shut(half(p, r, k === 1)) : [],
        ),
      );
      return d.length === 0
        ? []
        : [
            path(d, {
              key: which ? "blue" : "gold",
              fill: which ? HUE.blue : HUE.gold,
              stroke: null,
              ...BEHIND,
            }),
          ];
    }),
  );

// ----- Charts of a share over generations ----------------------------------------------------

interface Chart {
  readonly x0: number;
  readonly x1: number;
  /** Where none are blue, and where all are. */
  readonly y0: number;
  readonly y1: number;
  readonly generations: number;
}
const shareAt = (c: Chart, g: number, share: number): Vec => [
  lerp(c.x0, c.x1, g / c.generations),
  lerp(c.y0, c.y1, share),
];
const frameOf = (c: Chart): Element =>
  group({ key: "chart" }, [
    lines(
      [0, 0.5, 1].map((s): Vec[] => [
        shareAt(c, 0, s),
        shareAt(c, c.generations, s),
      ]),
      0.02,
      { key: "levels", stroke: "#c4bfb3" },
    ),
    ...on("all", ["all blue"], [c.x0 - 0.15, c.y1 - 0.08], "right", 0.24),
    ...on(
      "half",
      ["half"],
      [c.x0 - 0.15, lerp(c.y0, c.y1, 0.5) - 0.08],
      "right",
      0.24,
    ),
    ...on("none", ["all gold"], [c.x0 - 0.15, c.y0 - 0.08], "right", 0.24),
    ...on("first", ["0"], [c.x0, c.y0 - 0.36], "center", 0.24),
    ...on(
      "last",
      [`${c.generations} generations`],
      [c.x1, c.y0 - 0.36],
      "right",
      0.24,
    ),
  ]);
/** A run's line up to a time, part of a generation too. */
const runLine = (
  c: Chart,
  run: readonly number[],
  copies: number,
  to: number,
): Vec[] => {
  const whole = Math.min(Math.floor(to), c.generations);
  const line = run.slice(0, whole + 1).map((b, g) => shareAt(c, g, b / copies));
  const rest = to - whole;
  if (rest > 1e-6 && whole < c.generations) {
    line.push(
      shareAt(c, to, lerp(run[whole]!, run[whole + 1]!, rest) / copies),
    );
  }
  return line;
};
const FATES: readonly Fate[] = ["blue", "gold", "both"];
const FATE_HUE: Readonly<Record<Fate, string>> = {
  blue: HUE.blue,
  gold: HUE.gold,
  both: HUE.still,
};
/** Many runs on one chart, each in the color of what it came to. */
const manyRuns = (
  c: Chart,
  all: readonly (readonly number[])[],
  copies: number,
  told: boolean,
): Element[] =>
  FATES.flatMap((f) => {
    const these = all.filter((r) => fateOf(r[c.generations]!, copies) === f);
    return these.length === 0
      ? []
      : [
          lines(
            these.map((r) => runLine(c, r, copies, c.generations)),
            0.035,
            { key: `${f}Runs`, stroke: told ? FATE_HUE[f] : HUE.still },
          ),
        ];
  });
const fatesSaid = (
  all: readonly (readonly number[])[],
  g: number,
  copies: number,
): string => {
  const fates = all.map((r) => fateOf(r[g]!, copies));
  return `${tally(fates, "blue")} all blue, ${tally(fates, "gold")} all gold, ${tally(fates, "both")} still both`;
};

// ----- One generation's luck ----------------------------------------------------------------------

const LUCK_SAID = [
  "Ten beetles. Each carries two copies of one gene, shown here as its two wing cases.",
  "Each young beetle gets one copy from each of two parents. Which ones is luck.",
  "No beetle was better than another. The shares changed by luck alone: that is genetic drift.",
] as const;
const ROW = (y: number): Vec[] => grid(10, 10, [-6.12, y], 1.36);
const PARENTS_Y = 1.55;
const YOUNG_Y = -1.15;
const BEETLE = 0.4;
/** The line from a parent's copy to the young's it became. */
const threadOf = (from: number, to: number): Vec[] => {
  const a = copyAt(ROW(PARENTS_Y)[from >> 1]!, BEETLE, from % 2 === 1);
  const b = copyAt(ROW(YOUNG_Y)[to >> 1]!, BEETLE, to % 2 === 1);
  return [
    [a[0], a[1] - 0.5],
    [b[0], b[1] + 0.68],
  ];
};
function luck({ step: t }: DriftBuild): Element[] {
  const [old, young] = played(1, SMALL) as [Generation, Generation];
  const [up, down] = [ROW(PARENTS_Y), ROW(YOUNG_Y)];
  const passed = new Set(young.from.map((i) => i >> 1));
  const without = SMALL.animals - passed.size;
  const threads = (blue: boolean): Vec[][] =>
    young.from.flatMap((from, i) =>
      old.blue[from] === blue ? [threadOf(from, i)] : [],
    );
  const copies = SMALL.animals * 2;
  return [
    paper("card", PAGE),
    group({ key: "parents" }, [
      beetles("beetles", up, BEETLE, old.blue),
      ...on(
        "parentsSaid",
        [`parents: ${blues(old)} of ${copies} copies are blue`],
        [-7.1, 2.48],
      ),
    ]),
    ...lit("passed", comes(t, 1), [
      lines(threads(true), 0.04, { key: "blueThreads", stroke: HUE.blue }),
      lines(threads(false), 0.04, { key: "goldThreads", stroke: HUE.gold }),
    ]),
    ...lit("young", comes(t, 1), [
      beetles("beetles", down, BEETLE, young.blue),
    ]),
    ...lit("count", comes(t, 2), [
      ...on(
        "youngSaid",
        [`young: ${blues(young)} of ${copies} copies are blue`],
        [-7.1, -2.2],
      ),
      ...on(
        "withoutSaid",
        [`${without} of the ten parents passed on nothing, by luck.`],
        [-7.1, -2.75],
      ),
    ]),
    ...titled(t, LUCK_SAID, "Genetic drift: change by luck"),
  ];
}

// ----- A small population beside a large one --------------------------------------------------------

const SIZES_SAID = [
  "Two populations, one small and one large. Both start with half their copies blue.",
  "Five generations on. Both follow the same rule: parents are picked by luck.",
  "Ten generations. The small one swings widely. In the large one, luck nearly evens out.",
  "Fifteen generations. Nothing pulls either way. It is luck on luck.",
  "Twenty. Drift works in both, but it is far stronger where there are few.",
] as const;
/** The generation at a step: five to a step. */
export const generationAt = (step: number): number =>
  Math.round(step * 5 * 1e6) / 1e6;
function sizes({ step: t }: DriftBuild): Element[] {
  const at = generationAt(t);
  const g = Math.floor(at + 1e-6);
  const side = (
    key: string,
    plan: Plan,
    x: number,
    spots: readonly Vec[],
    r: number,
  ): Element[] => {
    const run = played(1, plan);
    const copies = plan.animals * 2;
    const chart: Chart = {
      x0: x + 1.25,
      x1: x + 6.9,
      y0: -2.6,
      y1: -0.75,
      generations: plan.generations,
    };
    const told = run.map(blues);
    return [
      group({ key }, [
        ...on(
          `${key}Name`,
          [`${plan.animals} beetles`],
          [x + 0.3, 2.48],
          "left",
          0.3,
        ),
        beetles("beetles", spots, r, run[g]!.blue),
        ...on(
          `${key}Said`,
          [`blue: ${told[g]!} of ${copies} copies`],
          [x + 6.95, 2.48],
          "right",
        ),
        frameOf(chart),
        lines([runLine(chart, told, copies, at)], 0.06, {
          key: "share",
          stroke: HUE.blue,
        }),
        ...beads(
          "now",
          [runLine(chart, told, copies, at).at(-1)!],
          0.1,
          HUE.blue,
        ),
      ]),
    ];
  };
  return [
    ...cards(),
    ...side(
      "few",
      SMALL,
      LEFT[0],
      grid(10, 5, [LEFT[0] + 1.3, 1.65], 1.17),
      0.36,
    ),
    ...side(
      "many",
      LARGE,
      RIGHT[0],
      grid(200, 25, [RIGHT[0] + 0.42, 2.02], 0.268, 0.29),
      0.095,
    ),
    ...titled(t, SIZES_SAID, "Few or many: where luck counts"),
  ];
}

// ----- Many runs --------------------------------------------------------------------------------------

const RUNS_SAID = [
  "One run shows only one run's luck. Would it go the same way again?",
  "The same start, 20 times over. In small populations each run goes its own way.",
  "Many small ones have lost a version for good. The large ones still have both.",
] as const;
function runs({ step: t }: DriftBuild): Element[] {
  const side = (key: string, plan: Plan, x: number): Element[] => {
    const copies = plan.animals * 2;
    const all = runsOf(RUNS, { ...plan, generations: LONG });
    const c: Chart = {
      x0: x + 1.25,
      x1: x + 6.9,
      y0: -1.65,
      y1: 1.95,
      generations: LONG,
    };
    return [
      group({ key }, [
        ...on(
          `${key}Name`,
          [`${plan.animals} beetles`],
          [x + 0.3, 2.48],
          "left",
          0.3,
        ),
        frameOf(c),
        ...lit(
          "gray",
          Math.min(comes(t, 1), leaves(t, 2)),
          manyRuns(c, all, copies, false),
        ),
        ...lit("told", comes(t, 2), manyRuns(c, all, copies, true)),
        ...lit("one", leaves(t, 2), [
          lines([runLine(c, all[0]!, copies, LONG)], 0.07, {
            key: "share",
            stroke: HUE.body,
          }),
        ]),
        ...lit(
          "fates",
          comes(t, 2),
          on(
            `${key}Fates`,
            [`of ${RUNS} runs:`, fatesSaid(all, LONG, copies)],
            [x + 0.3, -2.45],
          ),
        ),
      ]),
    ];
  };
  return [
    ...cards(),
    ...side("few", SMALL, LEFT[0]),
    ...side("many", LARGE, RIGHT[0]),
    ...titled(t, RUNS_SAID, "Run it again, and again"),
  ];
}

// ----- Vials of flies --------------------------------------------------------------------------------

const VIALS_SAID = [
  "It was tried with real flies: 107 vials, 16 flies in each, half their copies of each version.",
  "Each generation, 16 of the young start the next. After one, the vials already differ.",
  "Six generations. How full of blue a vial is drawn is its share of blue copies.",
  "Twenty. In some vials one version is gone, and it can't come back by itself.",
] as const;
/** The generation drawn at a step. */
export const vialGeneration = (step: number): number => {
  const i = Math.min(Math.floor(step), VIAL_STOPS.length - 2);
  return Math.round(lerp(VIAL_STOPS[i]!, VIAL_STOPS[i + 1]!, step - i));
};
function vials({ step: t }: DriftBuild): Element[] {
  const g = vialGeneration(t);
  const copies = VIAL.animals * 2;
  const all = runsOf(VIALS, VIAL);
  const [w, h] = [0.36, 0.84];
  const at = grid(VIALS, 27, [-7.07, 2.6], 0.53, 1.13);
  const level = (i: number): number =>
    at[i]![1] - h + (h * all[i]![g]!) / copies;
  const some = all.flatMap((run, i) => (run[g]! > 0 ? [i] : []));
  const rest = all.flatMap((run, i) => (run[g]! < copies ? [i] : []));
  return [
    paper("card", PAGE),
    group({ key: "vials" }, [
      ...blocks(
        "gold",
        rest.map((i): Box => [at[i]![0], level(i), at[i]![0] + w, at[i]![1]]),
        HUE.gold,
      ),
      ...blocks(
        "blue",
        some.map((i): Box => [
          at[i]![0],
          at[i]![1] - h,
          at[i]![0] + w,
          level(i),
        ]),
        HUE.blue,
      ),
      lines(
        at.map(([x, y]): Vec[] => [
          [x, y + 0.08],
          [x, y - h],
          [x + w, y - h],
          [x + w, y + 0.08],
        ]),
        0.03,
        { key: "glass", stroke: HUE.glass },
      ),
    ]),
    group({ key: "vialCount" }, [
      ...on(
        "vialSaid",
        [`generation ${g}: ${fatesSaid(all, g, copies)}`],
        [-7.1, -2.2],
        "left",
        0.28,
      ),
      ...on(
        "vialPlan",
        [
          "The plan is Peter Buri's, of the 1950s. The counts are a computer's run of it, not his.",
        ],
        [-7.1, -2.75],
      ),
    ]),
    ...titled(t, VIALS_SAID, "Tried with flies: 107 vials"),
  ];
}

// ----- The chance to take over ---------------------------------------------------------------------

const ODDS_SAID = [
  "In the end one version takes over. For a brand-new one, 1 copy of 20, the odds are poor.",
  "Start with half the copies, and it takes over about half the time.",
  "With no help from anything, a version's chance to take over is its share of the copies now.",
] as const;
function odds({ step: t }: DriftBuild): Element[] {
  const copies = SMALL.animals * 2;
  return [
    paper("card", PAGE),
    ...ODDS.flatMap((start, i) => {
      const x = -6.85 + i * 5.0;
      const all = winners(100, SMALL.animals, start);
      const spots = grid(100, 10, [x + 0.15, 0.95], 0.4, 0.32);
      const blue = tally(all, "blue");
      const key = ["fresh", "even", "common"][i]!;
      const begin = grid(copies, copies, [x + 0.05, 1.95], 0.2);
      return lit(key, comes(t, i), [
        ...on(
          `${key}Start`,
          [
            `starts as ${start} of ${copies} copies: ${(start * 100) / copies}%`,
          ],
          [x - 0.05, 2.35],
        ),
        ...beads("beganBlue", begin.slice(0, start), 0.085, HUE.blue),
        ...beads("beganGold", begin.slice(start), 0.085, HUE.gold),
        ...on(`${key}Runs`, ["100 runs, a dot for each:"], [x - 0.05, 1.35]),
        ...beads("endedBlue", spots.slice(0, blue), 0.13, HUE.blue),
        ...beads("endedGold", spots.slice(blue), 0.13, HUE.gold),
        ...on(
          `${key}Said`,
          [`blue took over in ${blue}`],
          [x - 0.05, -2.45],
          "left",
          0.3,
        ),
      ]);
    }),
    ...lit(
      "oddsNote",
      comes(t, 2),
      on(
        "oddsSaid",
        ["Theory says 5, 50 and 90 of 100. Runs scatter around that, by luck."],
        [-6.9, -2.95],
      ),
    ),
    ...titled(t, ODDS_SAID, "Which version takes over?"),
  ];
}

// ----- A bottleneck -------------------------------------------------------------------------------------

/** An elephant seal lying, its nose hanging, facing right: `s` is its length. */
const SEAL: readonly Vec[] = [
  [-0.5, 0.02],
  [-0.44, 0.09],
  [-0.36, 0.05],
  [-0.2, 0.13],
  [0.02, 0.2],
  [0.2, 0.24],
  [0.3, 0.33],
  [0.39, 0.35],
  [0.46, 0.29],
  [0.5, 0.18],
  [0.46, 0.14],
  [0.41, 0.18],
  [0.36, 0.16],
  [0.33, 0.06],
  [0.26, -0.02],
  [0.05, -0.04],
  [-0.2, -0.03],
  [-0.38, 0.0],
];
const seals = (key: string, at: readonly Vec[], s: number): Element =>
  path(
    at.flatMap(([x, y]) =>
      P.smooth(
        SEAL.map(([u, v]): Vec => [x + u * s, y + v * s]),
        true,
      ),
    ),
    { key, fill: HUE.seal, stroke: null, ...BEHIND },
  );
const BOTTLENECK_SAID = [
  "Northern elephant seals were hunted from the early 1800s. DNA from before shows their variety.",
  "By 1892 only about 20 were left. What those 20 carried is all that could be passed on.",
  "The seals came back, over 220,000 of them. The lost variety didn't.",
] as const;
function bottleneck({ step: t }: DriftBuild): Element[] {
  const dotsOf = (key: string, n: number, y: number): Element[] =>
    beads(key, grid(n, 24, [RIGHT[0] + 0.48, y], 0.275), 0.09, HUE.seal);
  return [
    ...cards(),
    ...lit("beforehand", only(t, 0), [
      ...on("huntedName", ["before the hunting"], [-7.1, 2.48], "left", 0.3),
      seals("seals", grid(20, 20, [-6.93, 1.2], 0.34), 0.3),
      ...on(
        "huntedSaid",
        [
          "Never counted: a rough estimate is 20,000.",
          "Each seal drawn here is 1,000.",
        ],
        [-7.1, -2.4],
      ),
    ]),
    ...lit("fewLeft", only(t, 1), [
      ...on("fewLeftName", ["1892: about 20 left"], [-7.1, 2.48], "left", 0.3),
      seals("seals", grid(SEALS.left, 5, [-6.4, 1.45], 1.32, 1.0), 1.1),
      ...on("fewLeftSaid", ["Each seal drawn here is one."], [-7.1, -2.75]),
    ]),
    ...lit("cameBack", comes(t, 2), [
      ...on("cameBackName", ["now: over 220,000"], [-7.1, 2.48], "left", 0.3),
      seals(
        "seals",
        grid(SEALS.now / SEALS.each, 20, [-6.93, 2.02], 0.34, 0.4),
        0.3,
      ),
      ...on("cameBackSaid", ["Each seal drawn here is 1,000."], [-7.1, -2.75]),
    ]),
    group({ key: "variety" }, [
      ...on(
        "varietyName",
        [
          "Letters that differ between a seal's two",
          "copies of its DNA, in each 100,000:",
        ],
        [RIGHT[0] + 0.35, 2.48],
      ),
      ...on(
        "beforeSaid",
        [`before: ${SEALS.before} (5 seals)`],
        [RIGHT[0] + 0.35, 1.55],
      ),
      ...dotsOf("before", SEALS.before, 1.2),
      ...lit("varietyNow", comes(t, 2), [
        ...on(
          "afterSaid",
          [`now: ${SEALS.after} (180 seals)`],
          [RIGHT[0] + 0.35, -1.05],
        ),
        ...dotsOf("after", SEALS.after, -1.4),
        ...on(
          "lostSaid",
          [
            "Seals now have more genes with both copies",
            "broken. The more inbred raise fewer young.",
          ],
          [RIGHT[0] + 0.35, -2.2],
        ),
      ]),
    ]),
    ...titled(t, BOTTLENECK_SAID, "A bottleneck: only a few to pass it on"),
  ];
}

// ----- Founders ------------------------------------------------------------------------------------------

/** A lizard from above, its body split into its two copies: head up, legs sprawled, and a tail as long as the rest. `s` is its length. */
const lizards = (
  key: string,
  at: readonly Vec[],
  s: number,
  blue: (i: number, k: number) => boolean,
): Element =>
  group({ key }, [
    lines(
      at.map(([x, y]): Vec[] =>
        [
          [0, 0],
          [0.03, -0.16],
          [0.07, -0.3],
          [0.05, -0.42],
          [-0.02, -0.52],
        ].map(([u, v]): Vec => [x + u! * s, y + v! * s]),
      ),
      s * 0.05,
      { key: "tails", stroke: HUE.body },
    ),
    lines(
      at.flatMap(([x, y]): Vec[][] =>
        [-1, 1].flatMap((d): Vec[][] => [
          [
            [x, y + s * 0.22],
            [x + d * s * 0.15, y + s * 0.18],
            [x + d * s * 0.19, y + s * 0.27],
          ],
          [
            [x, y + s * 0.02],
            [x + d * s * 0.15, y + s * 0.05],
            [x + d * s * 0.2, y - s * 0.06],
          ],
        ]),
      ),
      s * 0.032,
      { key: "legs", stroke: HUE.body },
    ),
    facets(
      at.map(([x, y]): Vec[] =>
        [
          [-0.055, 0.27],
          [-0.075, 0.35],
          [-0.03, 0.47],
          [0, 0.49],
          [0.03, 0.47],
          [0.075, 0.35],
          [0.055, 0.27],
        ].map(([u, v]): Vec => [x + u! * s, y + v! * s]),
      ),
      HUE.body,
      { key: "heads", ...BEHIND },
    ),
    ...[true, false].flatMap((which) => {
      const d = at.flatMap(([x, y], i) =>
        [0, 1].flatMap((k) =>
          blue(i, k) === which
            ? shut(half([x, y + s * 0.12], s * 0.085, k === 1, 2.15))
            : [],
        ),
      );
      return d.length === 0
        ? []
        : [
            path(d, {
              key: which ? "blue" : "gold",
              fill: which ? HUE.blue : HUE.gold,
              stroke: null,
              ...BEHIND,
            }),
          ];
    }),
  ]);
const SOURCE = 16;
/** The lizards of the large island, and the pair picked for each small one. */
export const pickedPairs = (): {
  source: readonly boolean[];
  pairs: readonly (readonly [number, number])[];
} => {
  const source = history(1, {
    animals: SOURCE,
    blue: SOURCE,
    generations: 0,
  })[0]!.blue;
  const next = chances(1);
  const left = Array.from({ length: SOURCE }, (_, i) => i);
  const take = (): number =>
    left.splice(Math.floor(next() * left.length), 1)[0]!;
  return {
    source,
    pairs: Array.from({ length: ISLANDS }, () => [take(), take()] as const),
  };
};
const isle = (
  key: string,
  all: readonly (readonly [number, number, number, number])[],
): Element =>
  path(
    all.flatMap(([x, y, w, h]) => P.ellipse(x, y, w, h)),
    { key, fill: HUE.land, stroke: null, ...BEHIND },
  );
const FOUNDERS_SAID = [
  "Seven small islands in the Bahamas. Scientists put one pair of lizards, picked by luck, on each.",
  "A pair carries only four copies of a gene. By luck, some islands start with a different mix.",
  "It shows in people too. Iceland was settled about 1,100 years ago by a small population.",
] as const;
function founders({ step: t }: DriftBuild): Element[] {
  const { source, pairs: picked } = pickedPairs();
  const at = Array.from({ length: ISLANDS }, (_, i): Vec => [
    -6.25 + i * 2.083,
    -0.75,
  ]);
  const home = grid(SOURCE, SOURCE, [-5.6, 1.6], 0.747);
  const taken = picked.flat();
  const share = (p: readonly [number, number]): number =>
    p.flatMap((i) => [source[2 * i]!, source[2 * i + 1]!]).filter(Boolean)
      .length;
  return [
    paper("card", PAGE),
    ...lit("founderPairs", leaves(t, 2), [
      isle("largeIsland", [[0, 1.6, 6.7, 0.95]]),
      lizards("home", home, 1.25, (i, k) => source[2 * i + k]!),
      isle(
        "smallIslands",
        at.map(([x, y]) => [x, y, 0.9, 0.85] as const),
      ),
      lizards(
        "pairs",
        at.flatMap(([x, y]): Vec[] => [
          [x - 0.33, y + 0.04],
          [x + 0.33, y + 0.04],
        ]),
        1.4,
        (i, k) => source[2 * taken[i]! + k]!,
      ),
      ...lit("islandShares", comes(t, 1), [
        ...picked.flatMap((p, i) =>
          on(
            `share${i}`,
            [`${share(p)} of 4 blue`],
            [at[i]![0], -2.0],
            "center",
          ),
        ),
      ]),
      ...on(
        "islandsSaid",
        [
          "The islands and the pairs are real. The colors, and which pair went where, are a computer's draw.",
        ],
        [-7.1, -2.75],
      ),
    ]),
    ...lit("settlers", comes(t, 2), [
      ...on(
        "settlersSaid",
        [
          "DNA read from 68 people",
          "who lived in Iceland",
          "about 1,000 years ago",
        ],
        [-6.9, 0.65],
        "left",
        0.3,
      ),
      ...beads("early", [[-2.35, 0.1]], 0.3, HUE.body),
      lines(
        [
          [
            [-2.0, 0.28],
            [0.6, 1.35],
          ],
        ],
        0.07,
        { key: "nearer", stroke: HUE.body },
      ),
      ...beads("abroad", [[0.85, 1.45]], 0.3, HUE.body),
      ...on(
        "abroadSaid",
        [
          "is closer to that of people in",
          "Scotland, Ireland and Scandinavia now",
        ],
        [1.4, 1.55],
      ),
      lines(
        [
          [
            [-2.0, -0.05],
            [2.15, -1.3],
          ],
        ],
        0.07,
        { key: "further", stroke: HUE.still },
      ),
      ...beads("descendants", [[2.45, -1.38]], 0.3, HUE.still),
      ...on(
        "descendantsSaid",
        ["than to that of Icelanders now,", "their own descendants."],
        [3.0, -1.28],
      ),
      ...on(
        "icelandSaid",
        [
          "Few people, so drift was faster there. It is DNA that mothers pass on. Lengths aren't to scale.",
        ],
        [-7.1, -2.75],
      ),
    ]),
    ...titled(t, FOUNDERS_SAID, "Founders: a few begin it all"),
  ];
}

// ----- Hardy and Weinberg's square --------------------------------------------------------------------

const SQUARE_SAID = [
  "93 people, and one gene: the one that makes earwax wet or dry. Each has two copies.",
  "Count the copies, not the people: 86 of 186 are blue, and 100 are gold.",
  "If copies pair up at random, the areas of a square say how many people have which two.",
  "The square's areas beside the people counted. Hardy and Weinberg both showed this in 1908.",
] as const;
const tenth = (n: number): string => n.toFixed(1);
const SQ = { x: 1.55, top: 1.85, size: 3.6 } as const;
function squared({ step: t }: DriftBuild): Element[] {
  const c = EARWAX.group;
  const { people, p, q, expected } = square(c);
  const at = grid(people, 12, [-6.85, 1.85], 0.56, 0.5);
  const cut = [SQ.x + SQ.size * p, SQ.top - SQ.size * p] as const;
  const [x0, x1, y0, y1] = [SQ.x, SQ.x + SQ.size, SQ.top - SQ.size, SQ.top];
  const inside = (
    key: string,
    name: string,
    n: number,
    x: number,
    y: number,
    fill: string = INK,
  ): Element[] =>
    on(key, [name, `${tenth(n)} people`], [x, y + 0.1], "center", 0.27, fill);
  return [
    paper("leftCard", LEFT),
    ...lit("rightSide", comes(t, 1), [paper("rightCard", RIGHT)]),
    group({ key: "people" }, [
      ...on("peopleName", [`${people} people`], [-7.1, 2.48], "left", 0.3),
      pairs("copies", at, 0.2, (i, k) =>
        i < c.both ? true : i < c.both + c.mixed ? k === 0 : false,
      ),
      ...on(
        "peopleSaid",
        [
          `${c.both} two blue, ${c.mixed} one of each, ${c.none} two gold`,
          "Two gold copies: dry earwax. Any blue: wet.",
        ],
        [-7.1, -2.45],
      ),
    ]),
    ...lit("shares", comes(t, 1), [
      ...on(
        "sharesSaid",
        [`blue: p = ${p.toFixed(2)}   gold: q = ${q.toFixed(2)}`],
        [RIGHT[0] + 0.35, 2.48],
        "left",
        0.3,
      ),
    ]),
    ...lit("copies", only(t, 1), [
      ...beads(
        "blueCopies",
        grid(2 * people, 20, [RIGHT[0] + 0.48, 1.75], 0.332).slice(
          0,
          2 * c.both + c.mixed,
        ),
        0.125,
        HUE.blue,
      ),
      ...beads(
        "goldCopies",
        grid(2 * people, 20, [RIGHT[0] + 0.48, 1.75], 0.332).slice(
          2 * c.both + c.mixed,
        ),
        0.125,
        HUE.gold,
      ),
      ...on(
        "copiesSaid",
        [
          `the ${2 * people} copies: ${2 * c.both + c.mixed} are blue, ${2 * c.none + c.mixed} gold`,
        ],
        [RIGHT[0] + 0.35, -2.45],
      ),
    ]),
    ...lit("areas", comes(t, 2), [
      ...blocks("bothBlue", [[x0, cut[1], cut[0], y1]], HUE.blue),
      ...blocks(
        "oneOfEach",
        [
          [cut[0], cut[1], x1, y1],
          [x0, y0, cut[0], cut[1]],
        ],
        HUE.mixed,
      ),
      ...blocks("bothGold", [[cut[0], y0, x1, cut[1]]], HUE.gold),
      ...inside(
        "inBoth",
        "p²",
        expected.both,
        (x0 + cut[0]) / 2,
        (y1 + cut[1]) / 2,
        "#ffffff",
      ),
      ...inside(
        "inMixedTop",
        "pq",
        expected.mixed / 2,
        (cut[0] + x1) / 2,
        (y1 + cut[1]) / 2,
      ),
      ...inside(
        "inMixedSide",
        "pq",
        expected.mixed / 2,
        (x0 + cut[0]) / 2,
        (y0 + cut[1]) / 2,
      ),
      ...inside(
        "inNone",
        "q²",
        expected.none,
        (cut[0] + x1) / 2,
        (y0 + cut[1]) / 2,
      ),
      ...on("sideP", ["p"], [x0 - 0.2, (y1 + cut[1]) / 2 - 0.08], "right"),
      ...on("sideQ", ["q"], [x0 - 0.2, (y0 + cut[1]) / 2 - 0.08], "right"),
      ...on("topP", ["p"], [(x0 + cut[0]) / 2, y1 + 0.12], "center"),
      ...on("topQ", ["q"], [(cut[0] + x1) / 2, y1 + 0.12], "center"),
    ]),
    ...lit("compared", comes(t, 3), [
      ...on(
        "expectedSaid",
        [
          `by the square: ${tenth(expected.both)}, ${tenth(expected.mixed)} and ${tenth(expected.none)}`,
          `counted: ${c.both}, ${c.mixed} and ${c.none}`,
          "Chosen for its close fit. Many groups miss by more.",
        ],
        [RIGHT[0] + 0.35, -2.2],
      ),
    ]),
    ...titled(t, SQUARE_SAID, "When nothing acts: Hardy-Weinberg"),
  ];
}

// ----- A yardstick ----------------------------------------------------------------------------------------

const YARDSTICK_SAID = [
  "If all five of these hold, the shares stay as they are, generation after generation.",
  "No real population keeps all five. So it is a yardstick: a miss says something is going on.",
] as const;
export const CONDITIONS = [
  ["no version helps or harms", "no selection"],
  ["no new versions appear", "no mutation"],
  ["nobody comes or goes", "no migration"],
  ["mates are picked at random", "random mating"],
  ["so many that luck evens out", "no drift"],
] as const;
function yardstick({ step: t }: DriftBuild): Element[] {
  const { p } = square(EARWAX.group);
  const all = square(EARWAX.all);
  const R = RIGHT[0];
  const wide = (n: number): number => (n / 1500) * 3.7;
  const kinds = [
    ["two blue", all.expected.both, EARWAX.all.both],
    ["one of each", all.expected.mixed, EARWAX.all.mixed],
    ["two gold", all.expected.none, EARWAX.all.none],
  ] as const;
  const bar = (
    key: string,
    i: number,
    n: number,
    low: number,
    fill: string,
  ): Element[] => [
    ...blocks(key, [[R + 2.0, low, R + 2.0 + wide(n), low + 0.3]], fill),
    ...on(
      `${key}N`,
      [count(Math.round(n))],
      [R + 2.1 + wide(n), low + 0.07],
      "left",
      0.24,
    ),
  ];
  return [
    ...cards(),
    group({ key: "conditions" }, [
      ...on("conditionsName", ["five conditions"], [-7.1, 2.48], "left", 0.3),
      ...CONDITIONS.flatMap(([says, term], i) => [
        ...on(
          `condition${i}`,
          [`${i + 1}`],
          [-6.85, 1.6 - i * 0.95],
          "center",
          0.34,
          HUE.said,
        ),
        ...on(
          `conditionSaid${i}`,
          [says],
          [-6.4, 1.68 - i * 0.95],
          "left",
          0.28,
        ),
        ...on(
          `conditionTerm${i}`,
          [term],
          [-6.4, 1.32 - i * 0.95],
          "left",
          0.24,
          "#6d6a63",
        ),
      ]),
    ]),
    ...lit("staysPut", leaves(t, 1), [
      ...on(
        "staysName",
        ["the shares of blue and gold copies"],
        [R + 0.35, 2.48],
      ),
      ...[0, 1, 2, 3].flatMap((g) => {
        const y = 1.2 - g * 1.0;
        const [a, b] = [R + 2.2, R + 6.9];
        return [
          ...on(
            `generation${g}`,
            [
              g === 0
                ? "now"
                : g === 1
                  ? "their young"
                  : g === 2
                    ? "grandchildren"
                    : "and on",
            ],
            [R + 0.35, y + 0.17],
            "left",
            0.25,
          ),
          ...blocks(
            `blueShare${g}`,
            [[a, y, lerp(a, b, p), y + 0.5]],
            HUE.blue,
          ),
          ...blocks(
            `goldShare${g}`,
            [[lerp(a, b, p), y, b, y + 0.5]],
            HUE.gold,
          ),
        ];
      }),
    ]),
    ...lit("pooled", comes(t, 1), [
      ...on(
        "pooledName",
        [
          `${count(all.people)} people of 26 groups, from`,
          "around the world, as if they were one",
        ],
        [R + 0.35, 2.48],
      ),
      ...kinds.flatMap(([says, by, seen], i) => {
        const y = 0.95 - i * 0.98;
        return [
          ...on(`kind${i}`, [says], [R + 1.85, y + 0.0], "right", 0.25),
          ...bar(`bySquare${i}`, i, by, y + 0.1, "#c9c4b8"),
          ...bar(`counted${i}`, i, seen, y - 0.24, HUE.body),
        ];
      }),
      ...blocks("keySquare", [[R + 0.35, -1.88, R + 0.6, -1.66]], "#c9c4b8"),
      ...on("keySquareSaid", ["by the square"], [R + 0.7, -1.85], "left", 0.24),
      ...blocks("keyCounted", [[R + 2.65, -1.88, R + 2.9, -1.66]], HUE.body),
      ...on(
        "keyCountedSaid",
        ["people counted"],
        [R + 3.0, -1.85],
        "left",
        0.24,
      ),
      ...on(
        "pooledSaid",
        [
          "Too few have one of each, since nobody picks",
          "a mate at random from the whole world.",
        ],
        [R + 0.35, -2.45],
      ),
    ]),
    ...titled(t, YARDSTICK_SAID, "Hardy-Weinberg as a yardstick"),
  ];
}

// ----- Drift beside selection ------------------------------------------------------------------------------

const SELECTION_SAID = [
  "Drift alone: no version helps. The runs wander, and neither way is favored.",
  "Now a blue copy leaves a tenth more: selection. It pulls toward blue, though luck can still win.",
  "On the seven islands both happened at once. Selection moved them all, and luck's mark stayed.",
] as const;
export const PULLED: readonly (readonly [string, Plan])[] = [
  ["few", { ...SMALL, generations: PULL }],
  ["many", { ...LARGE, generations: PULL }],
];
function selection({ step: t }: DriftBuild): Element[] {
  const side = (i: number, gain: number): Element[] => {
    const [key, plan] = PULLED[i]!;
    const x = i === 0 ? LEFT[0] : RIGHT[0];
    const copies = plan.animals * 2;
    const all = runsOf(RUNS, gain === 0 ? plan : { ...plan, gain });
    const c: Chart = {
      x0: x + 1.25,
      x1: x + 6.9,
      y0: -1.65,
      y1: 1.95,
      generations: PULL,
    };
    return [
      group({ key }, [
        frameOf(c),
        ...manyRuns(c, all, copies, true),
        ...on(
          `${key}Fates`,
          [`of ${RUNS} runs:`, fatesSaid(all, PULL, copies)],
          [x + 0.3, -2.45],
        ),
      ]),
    ];
  };
  const legs = Array.from({ length: ISLANDS }, (_, i): Vec[] => [
    [-3.9, 2.1 - i * 0.36],
    [2.6, 0.35 - i * 0.36],
  ]);
  return [
    // The one card comes over the two before they go, so the page never shows through.
    ...(t < 1.2 ? cards() : []),
    ...lit("card", clamp((t - 1) * 5), [paper("page", PAGE)]),
    ...lit("twoCards", leaves(t, 2), [
      ...PULLED.flatMap(([key, plan], i) =>
        on(
          `${key}Name`,
          [`${plan.animals} beetles`],
          [(i === 0 ? LEFT : RIGHT)[0] + 0.3, 2.48],
          "left",
          0.3,
        ),
      ),
      ...lit("driftAlone", leaves(t, 1), [...side(0, 0), ...side(1, 0)]),
      ...lit("withPull", comes(t, 1), [...side(0, GAIN), ...side(1, GAIN)]),
    ]),
    ...lit("bothAtOnce", comes(t, 2), [
      ...on("legsName", ["longer", "hind legs"], [-6.9, 1.95]),
      ...on("legsLow", ["shorter"], [-6.9, -1.95]),
      lines(
        [
          [
            [-4.3, 2.35],
            [-4.3, -2.1],
            [3.0, -2.1],
          ],
        ],
        0.03,
        { key: "axes", stroke: HUE.axis },
      ),
      ...on("legsTime", ["generations"], [3.0, -2.45], "right"),
      lines(legs, 0.06, { key: "sevenIslands", stroke: HUE.body }),
      ...on(
        "pullSaid",
        ["All seven go down:", "selection, on islands", "with narrow perches."],
        [3.5, 1.9],
      ),
      ...on(
        "driftSaid",
        ["They stay apart:", "the founders' luck."],
        [3.5, -0.35],
      ),
      ...on(
        "legsNote",
        [
          "A sketch. From the study: which way the lines go, and that they stay apart.",
        ],
        [-7.1, -2.85],
      ),
    ]),
    ...titled(t, SELECTION_SAID, "Drift beside selection"),
  ];
}

// ----- The component --------------------------------------------------------------------------------------------------------------

const VIEW: Readonly<Record<DriftView, (b: DriftBuild) => readonly Element[]>> =
  {
    luck,
    sizes,
    runs,
    vials,
    odds,
    bottleneck,
    founders,
    square: squared,
    yardstick,
    selection,
  };
const SOLID = ["card", "leftCard", "rightCard", "rightSide"];
const INKED = ["paper"];
export const drawGeneticDrift = (b: DriftBuild): Element[] => [
  group(
    { key: "whole", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SOLID, INKED),
  ),
];
export const DRIFT_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function driftAnchors(b: DriftBuild): Record<string, Vec> {
  const { step: t } = b;
  const from = (n: number, all: Record<string, Vec>): Record<string, Vec> =>
    t > n - 0.7 ? all : {};
  const at = (n: number, all: Record<string, Vec>): Record<string, Vec> =>
    t > n - 0.7 && t < n + 0.15 ? all : {};
  const until = (n: number, all: Record<string, Vec>): Record<string, Vec> =>
    t < n - 0.85 ? all : {};
  const [l, r] = [LEFT[0] + 0.8, RIGHT[0] + 0.8].map((x): Vec => [x, 2.55]) as [
    Vec,
    Vec,
  ];
  switch (b.shows) {
    case "luck":
      return {
        parents: ROW(PARENTS_Y)[0]!,
        ...from(1, {
          passed: threadOf(played(1, SMALL)[1]!.from[0]!, 0)[0]!,
          young: ROW(YOUNG_Y)[0]!,
        }),
        ...from(2, { count: [-4.5, -2.1] }),
      };
    case "sizes":
    case "runs":
      return { few: l, many: r };
    case "vials":
      return { vials: [-6.9, 2.2], vialCount: [-4.5, -2.1] };
    case "odds":
      return {
        fresh: [-5.0, -0.5],
        ...from(1, { even: [0, -0.5] }),
        ...from(2, { common: [5, -0.5] }),
      };
    case "bottleneck":
      return {
        ...at(0, { beforehand: [-3.87, 1.23] }),
        ...at(1, { fewLeft: [-3.75, 0.5] }),
        ...from(2, { cameBack: [-3.75, 0.2] }),
        variety: [3.5, 0.5],
      };
    case "founders":
      return {
        ...until(2, { founderPairs: [0, 1.6] }),
        ...from(2, { settlers: [-2.35, 0.1] }),
      };
    case "square":
      return {
        people: [-3.75, 0.2],
        ...from(1, { shares: [1.5, 2.55] }),
        ...from(2, { areas: [SQ.x + SQ.size / 2, SQ.top - SQ.size / 2] }),
        ...from(3, { compared: [2.0, -2.1] }),
      };
    case "yardstick":
      return {
        conditions: [-5.0, 0.6],
        ...until(1, { staysPut: [4.6, 0.4] }),
        ...from(1, { pooled: [4.0, 0.1] }),
      };
    default:
      return {
        ...until(1, { driftAlone: [-2.6, 0.15] }),
        ...at(1, { withPull: [-2.6, 0.8] }),
        ...from(2, { bothAtOnce: [-0.65, 0.15] }),
      };
  }
}

const WITH = (view: string): string => `is drawn with "shows": "${view}"`;
const DRAWN: Readonly<Record<string, string>> = {
  parents: `${WITH("luck")}, the default`,
  passed: `${WITH("luck")}, the default, from step 1`,
  young: `${WITH("luck")}, the default, from step 1`,
  count: `${WITH("luck")}, the default, at step 2`,
  few: 'is drawn with "shows": "sizes" or "runs"',
  many: 'is drawn with "shows": "sizes" or "runs"',
  vials: WITH("vials"),
  vialCount: WITH("vials"),
  fresh: WITH("odds"),
  even: `${WITH("odds")} from step 1`,
  common: `${WITH("odds")} at step 2`,
  beforehand: `${WITH("bottleneck")} at step 0`,
  fewLeft: `${WITH("bottleneck")} at step 1`,
  cameBack: `${WITH("bottleneck")} at step 2`,
  variety: WITH("bottleneck"),
  founderPairs: `${WITH("founders")} at step 0, and at step 1`,
  settlers: `${WITH("founders")} at step 2`,
  people: WITH("square"),
  shares: `${WITH("square")} from step 1`,
  areas: `${WITH("square")} from step 2`,
  compared: `${WITH("square")} at step 3`,
  conditions: WITH("yardstick"),
  staysPut: `${WITH("yardstick")} at step 0`,
  pooled: `${WITH("yardstick")} at step 1`,
  driftAlone: `${WITH("selection")} at step 0`,
  withPull: `${WITH("selection")} at step 1`,
  bothAtOnce: `${WITH("selection")} at step 2`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "luck" one generation of ten beetles, changed by luck alone; "sizes" a small population beside a large one, over 20 generations; "runs" the same start 20 times over; "vials" the plan of Buri's experiment with flies; "odds" the chance that a version takes over; "bottleneck" the northern elephant seal; "founders" lizards on seven islands, and Iceland; "square" Hardy and Weinberg's square, with 93 people counted; "yardstick" its five conditions, and what a miss says; "selection" drift beside selection. */
  shows: z.enum(DRIFT_VIEWS).default("luck"),
  /** "luck": 0 the parents, 1 the young, 2 the count. "sizes": 0 to 4, five generations a step. "runs": 0 one run, 1 twenty, 2 what each came to. "vials": generations 0, 1, 6 and 20 at 0 to 3. "odds": 0 a new version, 1 one at half, 2 one at nine tenths. "bottleneck": 0 before the hunting, 1 about 20 left, 2 now. "founders": 0 the pairs, 1 how they differ, 2 Iceland. "square": 0 the people, 1 their copies, 2 the square, 3 the square beside the count. "yardstick": 0 the shares stay, 1 all the people as one. "selection": 0 drift alone, 1 with selection, 2 both on the islands. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): DriftBuild {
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
export const GeneticDrift = component({
  describe:
    "Genetic drift, change by luck: small populations beside large ones, many runs, a bottleneck, founders, and Hardy and Weinberg's square, what stays the same when nothing acts.",
  props,
  presets: "asset",
  render: (p: Props) => drawGeneticDrift(buildOf(p)),
  anchors: (p: Props) => driftAnchors(buildOf(p)),
  bounds: () => DRIFT_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(
      drawGeneticDrift(buildOf({ ...p, outline: undefined })),
    );
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
