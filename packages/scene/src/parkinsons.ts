/**
 * What Parkinson's disease is (notebooks/assets.md, "Parkinson's
 * disease"): where in the brain it is; what is lost, the cells, the
 * dopamine, the walking and the words moved by one count; how much is
 * gone when it starts to show; the clumps in cells; how it can show; who
 * gets it; what treatments aim at; and how it goes over years, with when
 * to get help.
 *
 * The brain and the basal ganglia are the anatomy figures' own
 * (parkinsons-shapes.ts). Dots and bars are as many, or as long, as the
 * numbers beside them (`GONE`, `TREMOR`, `BEFORE`, `BY_AGE`, `GENES`,
 * `EXERCISE`, `DEMENTIA`).
 */

import { BODY } from "./autoimmune.ts";
import { lined, part } from "./cell-draw.ts";
import { dots, facets, inside, strokes } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named } from "./draw.ts";
import { decodeLoop } from "./figure.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import { BRAIN, GANGLIA } from "./parkinsons-shapes.ts";
import { eased } from "./photosynthesis.ts";
import { through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const PARKINSONS_VIEWS = [
  "lost",
  "where",
  "gone",
  "clumps",
  "signs",
  "who",
  "treated",
  "years",
] as const;
export type ParkinsonsView = (typeof PARKINSONS_VIEWS)[number];
export const LAST: Readonly<Record<ParkinsonsView, number>> = {
  lost: 4,
  where: 3,
  gone: 2,
  clumps: 2,
  signs: 3,
  who: 2,
  treated: 3,
  years: 2,
};
export interface ParkinsonsBuild {
  readonly shows: ParkinsonsView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- Colors and words -------------------------------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  ink: "#4b3a30",
  brain: "#ead9d2",
  brainLine: "#b79d94",
  inner: "#dcc7bf",
  deep: "#e3d1ca",
  hollow: "#c3d3df",
  stem: "#d8bfae",
  /** The cells that make dopamine are dark in life. */
  nigra: "#c9a78f",
  cell: "#5b3a29",
  lostCell: "#dcc3b2",
  striatum: "#7fa6cf",
  other: "#d9d2cf",
  dopamine: "#c22f78",
  likeness: "#e08a2c",
  ending: "#c9a78f",
  receiver: "#a9c4e0",
  receptor: "#3f6fa8",
  gap: "#f3eee9",
  protein: "#7350b8",
  nucleus: "#b98f78",
  steps: "#3f8f86",
  counted: "#3f8f86",
  shakes: "#c8763a",
  body: "#ecd2c1",
  mark: "#a8453c",
  notMoving: "#5a6fb0",
  age: "#5f7f98",
  gene: "#7350b8",
  wire: "#2f7fa8",
  surer: "#3f8f86",
  lessSure: "#9cc7c1",
  mind: "#5a6fb0",
  none: "#aeb9c4",
  track: "#d3d8de",
  now: "#b3261e",
  later: "#6b8fb0",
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
  fill: string = HUE.said,
): Element[] =>
  says.map((s, i) =>
    word(`${key}${i}`, s, [x, y - i * 0.34], 0.25, align, fill),
  );
const head = (says: string, at: Vec): Element =>
  word("head", says, at, 0.29, "left");
/** A heading with lines under it. */
const passage = (
  key: string,
  heading: string,
  says: readonly string[],
  [x, y]: Vec,
  plain = 1,
): Element[] =>
  part(
    key,
    [head(heading, [x, y]), ...small("says", says, [x, y - 0.38])],
    plain,
  );
/** What is said while a step is on its way is what it is on its way to. */
const saidAt = (step: number): number => Math.ceil(step - 1e-6);
/** How plain something is that comes with a step: there once the step is under way. */
const comes = (step: number, n: number): number =>
  n === 0 ? 1 : clamp((step - n + 1) * 2 - 0.4);
/** How far a step has got, 0 to 1. */
const into = (step: number, n: number): number => eased(step - n + 1, 0.1, 0.9);
const leader = (key: string, from: Vec, to: Vec, stroke?: string): Element =>
  lines([[from, to]], 0.025, {
    key: `${key}Leader`,
    ...(stroke === undefined ? {} : { stroke }),
  });
const EACH = 0.145;
/** A hundred as ten rows of ten dots, those counted in their color, the rest gray. */
function hundred(key: string, n: number, fill: string, [x, y]: Vec): Element {
  const some = (from: number, to: number, hue: string, k: string): Element =>
    dots(
      Array.from(
        { length: to - from },
        (_, j) =>
          [
            x + EACH * ((from + j) % 10),
            y - EACH * Math.floor((from + j) / 10),
            0.06,
          ] as const,
      ),
      hue,
      { key: k, ...BEHIND },
    );
  return group({ key }, [
    some(0, n, fill, "counted"),
    some(n, 100, HUE.none, "rest"),
  ]);
}
const bar = (
  key: string,
  [x, y]: Vec,
  long: number,
  fill: string,
  says: string,
): Element[] => [
  facets([box(x, y - 0.11, x + long, y + 0.11)], fill, { key, ...BEHIND }),
  word(`${key}Says`, says, [x + long + 0.1, y - 0.09], 0.25, "left"),
];
const arrow = (
  key: string,
  line: readonly Vec[],
  color: string,
  width = 0.06,
): Element => {
  const [a, b] = [line.at(-2)!, line.at(-1)!];
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const [ux, uy] = [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
  const s = width * 3;
  return group({ key }, [
    strokes([line], color, width, { key: "shaft" }),
    facets(
      [
        [
          [b[0] + ux * s, b[1] + uy * s],
          [b[0] - uy * s * 0.7, b[1] + ux * s * 0.7],
          [b[0] + uy * s * 0.7, b[1] - ux * s * 0.7],
        ],
      ],
      color,
      { key: "tip", ...BEHIND },
    ),
  ]);
};

// ----- The figures' shapes ----------------------------------------------------------------------------------------

/** A figure's loops with a point of it at `at`, `k` units to one of its own. */
const placed = (
  loops: readonly string[],
  [ox, oy]: Vec,
  at: Vec,
  k: number,
): Vec[][] =>
  loops.map((l) =>
    decodeLoop(l).map(([x, y]): Vec => [
      at[0] + (x - ox) * k,
      at[1] - (y - oy) * k,
    ]),
  );
const BRAIN_MIDDLE: Vec = [500, 440];
const GANGLIA_MIDDLE: Vec = [600, 430];
const LOBES = [
  "frontal_lobe",
  "parietal_lobe",
  "temporal_lobe",
  "occipital_lobe",
] as const;
/** The brain cut down the middle, its front to the left. */
function brainCut(key: string, at: Vec, k: number, lit: number): Element {
  const loops = (...parts: readonly (keyof typeof BRAIN)[]): Vec[][] =>
    parts.flatMap((p) => placed(BRAIN[p], BRAIN_MIDDLE, at, k));
  return group({ key }, [
    facets(loops(...LOBES, "cingulate_gyrus"), HUE.brain, {
      key: "lobes",
      ...BEHIND,
    }),
    facets(
      loops("third_ventricle", "cerebral_aqueduct", "fourth_ventricle"),
      HUE.hollow,
      { key: "hollows", ...BEHIND },
    ),
    facets(
      loops(
        "white_matter_of_cerebral_hemisphere",
        "septum_of_telencephalon",
        "fornix",
        "hypothalamus",
        "parahippocampal_gyrus",
        "pineal_body",
      ),
      HUE.deep,
      { key: "between", ...BEHIND },
    ),
    facets(loops("cerebellum", "corpus_callosum", "thalamus"), HUE.inner, {
      key: "innerParts",
      ...BEHIND,
    }),
    facets(loops("pons", "medulla_oblongata"), HUE.stem, {
      key: "stem",
      ...BEHIND,
    }),
    facets(loops("midbrain"), mix(HUE.stem, HUE.mark, lit), {
      key: "midbrainCut",
      ...BEHIND,
    }),
    lines(
      loops(
        ...LOBES,
        "cingulate_gyrus",
        "corpus_callosum",
        "cerebellum",
        "pons",
        "medulla_oblongata",
        "midbrain",
      ).map((l) => [...l, l[0]!]),
      0.02,
      { key: "folds", stroke: HUE.brainLine },
    ),
  ]);
}
const STRIATUM = ["caudate_nucleus", "putamen"] as const;
/** The basal ganglia from the front. */
function ganglia(key: string, at: Vec, k: number, blue: number): Element {
  const loops = (...parts: readonly (keyof typeof GANGLIA)[]): Vec[][] =>
    parts.flatMap((p) => placed(GANGLIA[p], GANGLIA_MIDDLE, at, k));
  return group({ key }, [
    facets(
      loops(
        "thalamus",
        "globus_pallidus",
        "red_nucleus",
        "subthalamic_nucleus",
      ),
      HUE.other,
      { key: "others", ...BEHIND },
    ),
    facets(loops(...STRIATUM), mix(HUE.other, HUE.striatum, blue), {
      key: "striatum",
      ...BEHIND,
    }),
    facets(loops("substantia_nigra"), HUE.cell, {
      key: "nigraShape",
      ...BEHIND,
    }),
    lines(
      loops(
        ...STRIATUM,
        "thalamus",
        "globus_pallidus",
        "red_nucleus",
        "subthalamic_nucleus",
        "substantia_nigra",
      ).map((l) => [...l, l[0]!]),
      0.018,
      { key: "borders", stroke: HUE.brainLine },
    ),
  ]);
}

// ----- What is lost -----------------------------------------------------------------------------------------------

/** What is left at a step: of the cells and of the dopamine, and how the walking goes, each 0 to 1. */
export interface Left {
  readonly cells: number;
  readonly dopamine: number;
  /** How long a step is and how many there are, against before. */
  readonly walk: number;
}
/** Of the cells at each whole step. The third is what one study worked out for when signs begin (`GONE`). */
const CELLS = [1, 0.8, 0.52, 0.32, 0.16] as const;
/** Of the dopamine: the cells' far ends go before the cells do. */
const DOPAMINE = [1, 0.7, 0.45, 0.2, 0.08] as const;
/** Below this much dopamine, walking changes. */
const ENOUGH = 0.6;
const along = (of: readonly number[], t: number): number =>
  of.reduce(
    (v, _, n) => (n === 0 ? v : v + (of[n]! - of[n - 1]!) * into(t, n)),
    of[0]!,
  );
export const leftAt = (t: number): Left => {
  const dopamine = along(DOPAMINE, t);
  return {
    cells: along(CELLS, t),
    dopamine,
    walk: lerp(0.35, 1, clamp(dopamine / ENOUGH)),
  };
};
/** The words for what is left, read from the same numbers that draw it. */
export const wordsFor = ({ cells, dopamine, walk }: Left) => ({
  cells:
    cells > 0.95
      ? "all there"
      : cells > 0.65
        ? "some are gone"
        : cells > 0.45
          ? "about half are gone"
          : cells > 0.25
            ? "most are gone"
            : "few are left",
  dopamine:
    dopamine > 0.95
      ? "plenty"
      : dopamine > 0.6
        ? "less"
        : dopamine > 0.35
          ? "about half"
          : dopamine > 0.12
            ? "little"
            : "very little",
  walking:
    walk > 0.98
      ? "as usual"
      : walk > 0.75
        ? "a little slower"
        : walk > 0.5
          ? "slower, in smaller steps"
          : "slow, in short steps",
});
export const LOST_SAID = [
  "Cells deep in the brain make dopamine, which helps movement run smoothly.",
  "The cells die slowly. At first nothing shows in how someone moves.",
  "When about half of them are gone, movement starts to change.",
  "With little dopamine, movement gets slower and smaller.",
  "Years later, few of the cells are left.",
] as const;
const NIGRA_AT: Vec = [-5.4, 1.25];
const NIGRA_K = 0.0096;
const NIGRA_MIDDLE: Vec = [604, 690];
const NIGRA = placed(GANGLIA.substantia_nigra, NIGRA_MIDDLE, NIGRA_AT, NIGRA_K);
const PER_SIDE = 50;
/** A hundred cells, half on each side, in the order they are lost. */
const NIGRA_CELLS: readonly Vec[] = (() => {
  const sides = NIGRA.map((loop) => {
    const [xs, ys] = [loop.map((p) => p[0]), loop.map((p) => p[1])];
    const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
    const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
    const out: Vec[] = [];
    for (const gap of [0.17, 0.15, 0.13, 0.115, 0.1]) {
      out.length = 0;
      for (let n = 0; n < 2400 && out.length < PER_SIDE; n++) {
        const p: Vec = [
          lerp(x0, x1, (0.5 + n * 0.7548776662466927) % 1),
          lerp(y0, y1, (0.5 + n * 0.5698402909980532) % 1),
        ];
        if (
          inside(loop, p) &&
          loop.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.075) &&
          out.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > gap)
        ) {
          out.push(p);
        }
      }
      if (out.length === PER_SIDE) {
        break;
      }
    }
    return out;
  });
  return Array.from({ length: PER_SIDE }, (_, i) =>
    sides.flatMap((s) => (s[i] === undefined ? [] : [s[i]])),
  ).flat();
})();
export const CELL_COUNT = NIGRA_CELLS.length;
const S_AT: Vec = [-2.95, -3.15];
/** How many grains of dopamine cross when there is plenty. */
export const GRAINS = 40;
const RECEPTORS = 7;
/** Where a cell from the nigra meets one of the striatum, `dopamine` of it in the gap; `like` more in its likeness. */
function meeting(
  key: string,
  [x, y]: Vec,
  dopamine: number,
  like = 0,
): Element {
  const w = 2.9;
  const n = Math.round(GRAINS * dopamine);
  const spread = (i: number, dx: number): Vec => [
    x + w * (0.09 + 0.82 * ((0.5 + (i + dx) * 0.6180339887498949) % 1)),
    y + 0.84 + 0.5 * ((0.5 + (i + dx) * (i + dx) * 0.2357) % 1),
  ];
  return group({ key }, [
    facets([box(x, y, x + w, y + 2.6)], HUE.gap, { key: "gap", ...BEHIND }),
    facets(
      [
        through(
          [
            [x + 1.15, y + 2.6],
            [x + 1.05, y + 2.25],
            [x + 0.3, y + 2.0],
            [x + 0.3, y + 1.55],
            [x + 0.9, y + 1.44],
            [x + 2.0, y + 1.44],
            [x + 2.6, y + 1.55],
            [x + 2.6, y + 2.0],
            [x + 1.85, y + 2.25],
            [x + 1.75, y + 2.6],
          ],
          5,
        ),
      ],
      HUE.ending,
      { key: "ending", ...BEHIND },
    ),
    facets([box(x, y, x + w, y + 0.62)], HUE.receiver, {
      key: "receiver",
      ...BEHIND,
    }),
    facets(
      Array.from({ length: RECEPTORS }, (_, i) => {
        const at = x + (w * (i + 0.5)) / RECEPTORS;
        return box(at - 0.09, y + 0.52, at + 0.09, y + 0.74);
      }),
      HUE.receptor,
      { key: "receptors", ...BEHIND },
    ),
    dots(
      Array.from({ length: n }, (_, i) => [...spread(i, 0), 0.05] as const),
      HUE.dopamine,
      { key: "grains", ...BEHIND },
    ),
    ...(like === 0
      ? []
      : [
          dots(
            Array.from(
              { length: like },
              (_, i) => [...spread(i, 60), 0.05] as const,
            ),
            HUE.likeness,
            { key: "added", ...BEHIND },
          ),
        ]),
  ]);
}
/** How long a step is when walking is as usual. */
export const STRIDE = 1.15;
const W_AT: Vec = [0.75, -1.4];
/** How far someone gets in the same time: fewer steps, each shorter. */
export const stepsOf = (walk: number): readonly Vec[] => {
  const count = Math.max(3, Math.round(6 * lerp(0.75, 1, walk)));
  return Array.from({ length: count }, (_, i): Vec => [
    W_AT[0] + 0.25 + STRIDE * walk * i,
    W_AT[1] + (i % 2 === 0 ? 0.2 : -0.2),
  ]);
};
const foot = ([x, y]: Vec): Vec[] =>
  through(
    [
      [x - 0.22, y],
      [x - 0.16, y + 0.07],
      [x, y + 0.055],
      [x + 0.14, y + 0.09],
      [x + 0.22, y],
      [x + 0.14, y - 0.09],
      [x, y - 0.055],
      [x - 0.16, y - 0.07],
    ],
    3,
    true,
  );
function lost({ step: t }: ParkinsonsBuild): Element[] {
  const left = leftAt(t);
  const now = wordsFor(leftAt(saidAt(t)));
  const kept = Math.round(CELL_COUNT * left.cells);
  const row = (key: keyof typeof now, says: string, i: number): Element[] => [
    word(`${key}Row`, says, [0.75, 2.12 - 0.4 * i], 0.25, "left"),
    word(`${key}Now`, now[key], [3.3, 2.12 - 0.4 * i], 0.27, "left"),
  ];
  return [
    group({ key: "nigraCells" }, [
      facets(NIGRA, HUE.nigra, { key: "ground", ...BEHIND }),
      dots(
        NIGRA_CELLS.slice(kept).map((p) => [...p, 0.05] as const),
        HUE.lostCell,
        { key: "goneCells", ...BEHIND },
      ),
      dots(
        NIGRA_CELLS.slice(0, kept).map((p) => [...p, 0.055] as const),
        HUE.cell,
        { key: "leftCells", ...BEHIND },
      ),
    ]),
    word("nigraName", "The substantia nigra", [-7.45, 2.55], 0.29, "left"),
    ...small(
      "nigraSays",
      ["100 dark cells stand for all of them.", "Pale ones are gone."],
      [-7.45, 0.08],
    ),
    meeting("dopamineGap", [-7.45, S_AT[1]], left.dopamine),
    ...small(
      "gapSays",
      [
        "Up close: the far end of",
        "a cell lets dopamine go",
        "(pink), and the next cell,",
        "in the striatum, takes",
        "up the message.",
      ],
      [-4.3, -1.05],
    ),
    group({ key: "now" }, [
      word("head", "What is happening", [0.75, 2.55], 0.29, "left"),
      ...row("cells", "The cells", 0),
      ...row("dopamine", "Dopamine", 1),
      ...row("walking", "Walking", 2),
    ]),
    group({ key: "walkingSteps" }, [
      word(
        "head",
        "Walking for the same few seconds",
        [0.75, -0.55],
        0.29,
        "left",
      ),
      facets(stepsOf(left.walk).map(foot), HUE.steps, {
        key: "feet",
        ...BEHIND,
      }),
    ]),
    ...small(
      "example",
      [
        "An example. How fast it goes differs a lot from",
        "one person to the next, and treatment can ease",
        "movement.",
      ],
      [0.75, -2.35],
    ),
    ...titles("What is lost in Parkinson's disease", LOST_SAID[saidAt(t)]!),
  ];
}

// ----- Where it is ------------------------------------------------------------------------------------------------

export const WHERE_SAID = [
  "Parkinson's disease starts to show when cells in the midbrain die.",
  "The cells lie in the substantia nigra, a small dark area on each side.",
  "They reach up to the striatum, and let dopamine go there.",
  "In the striatum, dopamine helps keep movement smooth.",
] as const;
const B_AT: Vec = [-5.15, -0.1];
const B_K = 0.0049;
const G_AT: Vec = [3.5, 0.17];
const G_K = 0.0062;
const onB = ([x, y]: Vec): Vec => [
  B_AT[0] + (x - BRAIN_MIDDLE[0]) * B_K,
  B_AT[1] - (y - BRAIN_MIDDLE[1]) * B_K,
];
const onG = ([x, y]: Vec): Vec => [
  G_AT[0] + (x - GANGLIA_MIDDLE[0]) * G_K,
  G_AT[1] - (y - GANGLIA_MIDDLE[1]) * G_K,
];
function where({ step: t }: ParkinsonsBuild): Element[] {
  const ways = [
    [
      [440, 655],
      [330, 560],
      [250, 430],
    ],
    [
      [462, 650],
      [430, 500],
      [410, 380],
    ],
  ] as const;
  const flip = ([x, y]: Vec): Vec => [1207 - x, y];
  return [
    brainCut("brainInside", B_AT, B_K, 0.75),
    word(
      "brainHead",
      "The brain, cut down the middle",
      [-7.45, 2.55],
      0.29,
      "left",
    ),
    word("midbrainName", "midbrain", [-6.35, -2.55], 0.25, "center"),
    leader("midbrain", [-6.0, -2.32], onB([470, 530])),
    word("frontName", "front", onB([40, 740]), 0.25, "left"),
    ...part(
      "deepParts",
      [
        ganglia("fromFront", G_AT, G_K, into(t, 2)),
        head("Deep inside, from the front", [0.2, 2.55]),
        word("nigraName", "substantia nigra", [3.52, -2.55], 0.25, "center"),
        leader("nigraLeft", [3.1, -2.32], onG([470, 750])),
        leader("nigraRight", [3.94, -2.32], onG([737, 750])),
      ],
      comes(t, 1),
    ),
    ...part(
      "pathway",
      [
        ...[...ways, ...ways.map((w) => w.map((p) => flip(p)))].map((w, i) =>
          arrow(`way${i}`, through(w.map(onG), 6), HUE.dopamine),
        ),
        word("striatumName", "striatum", [0.75, 1.75], 0.25, "center"),
        leader("striatum", [1.05, 1.62], onG([215, 330])),
      ],
      comes(t, 2),
    ),
    ...part(
      "does",
      [
        ...small(
          "says",
          [
            "There dopamine passes on signals that help make movement",
            "smooth. With less of it, movement slows.",
          ],
          [0.2, -2.95],
        ),
      ],
      comes(t, 3),
    ),
    ...titles(
      "Where Parkinson's disease is in the brain",
      WHERE_SAID[saidAt(t)]!,
    ),
  ];
}

// ----- How much is gone when it shows ------------------------------------------------------------------------------

/** How much is gone when movement signs begin, of 100, by what was counted (Fearnley and Lees 1991; Scherman and others 1989; Marek and others 1996). */
export const GONE = {
  cells: 48,
  endings: 50,
  scanAcross: 53,
  scanSame: 38,
} as const;
export const PER_GONE = 0.055;
export const GONE_SAID = [
  "In brains studied after death, about half was gone when signs began.",
  "Scans of people whose signs had just begun point the same way.",
  "Other estimates go from half to 80 of 100.",
] as const;
function gone({ step: t }: ParkinsonsBuild): Element[] {
  const x = -7.45;
  /** What was gone, on a track of all hundred, with the number after it. */
  const gauge = (
    key: string,
    [at, y]: Vec,
    long: number,
    fill: string,
    says: string,
  ): Element[] => [
    facets([box(at, y - 0.11, at + 100 * PER_GONE, y + 0.11)], HUE.track, {
      key: `${key}Of`,
      ...BEHIND,
    }),
    facets([box(at, y - 0.11, at + long, y + 0.11)], fill, { key, ...BEHIND }),
    word(
      `${key}Says`,
      says,
      [at + 100 * PER_GONE + 0.1, y - 0.09],
      0.25,
      "left",
    ),
  ];
  return [
    ...part("afterDeath", [
      head("Studied after death: of 100, how many were gone", [x, 2.55]),
      ...small(
        "cellsName",
        [
          "cells of the substantia nigra (worked out in a 1991 study, 20 people with Parkinson's)",
        ],
        [x, 2.12],
      ),
      ...gauge(
        "cellsGone",
        [x, 1.8],
        GONE.cells * PER_GONE,
        HUE.cell,
        `${GONE.cells}`,
      ),
      ...small(
        "endingsName",
        [
          "the cells' ends in the striatum (worked out in a 1989 study, 57 people with Parkinson's)",
        ],
        [x, 1.32],
      ),
      ...gauge(
        "endingsGone",
        [x, 1.0],
        GONE.endings * PER_GONE,
        HUE.dopamine,
        `about ${GONE.endings}`,
      ),
    ]),
    ...part(
      "onScans",
      [
        head(
          "On scans of 8 people with signs on one side only (a 1996 study)",
          [x, 0.35],
        ),
        ...small(
          "acrossName",
          ["ends in the striatum that moves that side"],
          [x, -0.08],
        ),
        ...gauge(
          "across",
          [x, -0.4],
          GONE.scanAcross * PER_GONE,
          HUE.dopamine,
          `${GONE.scanAcross}`,
        ),
        ...small(
          "sameName",
          ["ends in the other one, whose side showed nothing yet"],
          [x, -0.88],
        ),
        ...gauge(
          "same",
          [x, -1.2],
          GONE.scanSame * PER_GONE,
          HUE.dopamine,
          `${GONE.scanSame}`,
        ),
      ],
      comes(t, 1),
    ),
    ...passage(
      "range",
      "Why the numbers differ",
      [
        "They count different things: cells, their far ends, or what a scan can see. The UK health service says around 50 of 100, and",
        "a 2015 review says 60 to 80. In all of these, much is gone before movement changes.",
      ],
      [x, -1.95],
      comes(t, 2),
    ),
    ...titles("How much is gone when it starts to show", GONE_SAID[saidAt(t)]!),
  ];
}

// ----- The clumps -------------------------------------------------------------------------------------------------

export const CLUMPS_SAID = [
  "Nerve cells use a protein called alpha-synuclein, mostly near their ends.",
  "In Parkinson's disease it is found in clumps, called Lewy bodies.",
  "What the clumps do is not known yet.",
] as const;
function clumps({ step: t }: ParkinsonsBuild): Element[] {
  const free = Array.from({ length: 26 }, (_, i): Vec => [
    -0.05 + 1.0 * ((0.5 + i * 0.6180339887498949) % 1),
    -1.02 + 0.62 * ((0.5 + i * i * 0.2357) % 1),
  ]);
  return [
    group({ key: "nerveCell" }, [
      facets(
        [
          through(
            [
              [-7.2, 2.3],
              [-6.35, 1.55],
              [-5.6, 1.75],
              [-5.1, 2.55],
              [-4.85, 2.5],
              [-4.75, 1.6],
              [-3.95, 0.9],
              [-2.6, 0.3],
              [-1.2, -0.3],
              [-0.3, -0.35],
              [0.5, -0.15],
              [1.05, -0.5],
              [0.95, -1.05],
              [0.3, -1.25],
              [-0.35, -0.95],
              [-1.3, -0.6],
              [-2.7, 0.02],
              [-4.0, 0.3],
              [-4.9, -0.35],
              [-5.2, -1.2],
              [-5.45, -1.2],
              [-5.65, -0.35],
              [-6.5, 0.0],
              [-7.3, -0.5],
              [-7.35, -0.25],
              [-6.75, 0.55],
              [-6.7, 1.15],
              [-7.35, 2.1],
            ],
            5,
            true,
          ),
        ],
        HUE.nigra,
        { key: "cellBody", ...BEHIND },
      ),
      dots([[-5.75, 0.8, 0.42]], HUE.nucleus, { key: "nucleus", ...BEHIND }),
      dots(
        free.map((p) => [...p, 0.05] as const),
        HUE.protein,
        { key: "protein", ...BEHIND },
      ),
    ]),
    word("cellName", "a nerve cell", [-7.45, 2.65], 0.25, "left"),
    word("endName", "its far end", [0.4, 0.15], 0.25, "center"),
    ...small(
      "proteinSays",
      ["alpha-synuclein (purple) seems", "to help cells signal to each other"],
      [-1.6, -1.75],
    ),
    ...part(
      "lewyBody",
      [
        dots([[-4.75, 0.72, 0.34]], mix(HUE.protein, "#ffffff", 0.45), {
          key: "halo",
          ...BEHIND,
        }),
        dots([[-4.75, 0.72, 0.22]], HUE.protein, { key: "core", ...BEHIND }),
        word("lewyName", "a clump: a Lewy body", [-3.6, 1.95], 0.25, "left"),
        leader("lewy", [-3.7, 1.95], [-4.55, 0.98]),
      ],
      comes(t, 1),
    ),
    ...passage(
      "known",
      "Known",
      [
        "Most people with Parkinson's disease",
        "have them in cells of the brain.",
        "They hold the protein, and also fats and",
        "misshapen parts of the cell (2019 study).",
      ],
      [2.6, 2.55],
      comes(t, 1),
    ),
    ...passage(
      "unknown",
      "Not known",
      [
        "Why they form.",
        "Whether they harm the cell, or are part",
        "of how it responds to harm.",
        "What sets it all off.",
      ],
      [2.6, 0.45],
      comes(t, 2),
    ),
    ...titles("The clumps in the cells", CLUMPS_SAID[saidAt(t)]!),
  ];
}

// ----- How it can show --------------------------------------------------------------------------------------------

/** Of 100 people whose Parkinson's disease was confirmed after death, how many had shaken at rest (Hughes and others 1993). */
export const TREMOR = { shook: 77 } as const;
/** How many times as often each was first noted 5 years before Parkinson's was found, against people without it (Schrag and others 2015). */
export const BEFORE = [
  { key: "constipated", says: "constipation", times: 2.24 },
  { key: "lowMood", says: "depression", times: 1.76 },
  { key: "tired", says: "tiredness", times: 1.56 },
  { key: "anxious", says: "anxiety", times: 1.41 },
] as const;
export const PER_TIMES = 0.95;
export const SIGNS_SAID = [
  "Four signs are seen in movement. They often begin on one side.",
  "Not everyone shakes.",
  "Much of it isn't movement at all.",
  "Some of these can come years before the signs in movement.",
] as const;
const P_AT: Vec = [-5.95, -0.25];
const onP = ([x, y]: Vec): Vec => [P_AT[0] + x * 0.95, P_AT[1] + y * 0.95];
function signs({ step: t }: ParkinsonsBuild): Element[] {
  const spot = (key: string, at: Vec, fill: string): Element =>
    dots([[...onP(at), 0.11]], fill, { key, ...BEHIND });
  return [
    facets([BODY.map(onP)], HUE.body, { key: "person", ...BEHIND }),
    ...part("movement", [
      spot("handSpot", [1.02, -0.2], HUE.shakes),
      spot("armSpot", [0.85, 0.7], HUE.mark),
      spot("legSpot", [0.36, -1.2], HUE.mark),
      spot("footSpot", [-0.28, -3.0], HUE.mark),
      head("In movement", [-4.2, 2.55]),
      ...small("slowName", ["slowness, small movements"], [-4.2, 2.1]),
      leader("slow", [-4.3, 2.18], onP([0.85, 0.7])),
      ...small("shakeName", ["shaking, mostly at rest"], [-4.2, 0.45]),
      leader("shake", [-4.3, 0.53], onP([1.02, -0.2])),
      ...small("stiffName", ["stiff muscles"], [-4.2, -0.75]),
      leader("stiff", [-4.3, -0.67], onP([0.36, -1.2])),
      ...small("balanceName", ["trouble with balance"], [-4.2, -2.75]),
      leader("balance", [-4.3, -2.67], onP([-0.28, -3.0])),
    ]),
    ...part(
      "notAll",
      [
        head("Shaking at rest", [0.1, 2.55]),
        hundred("shook", TREMOR.shook, HUE.shakes, [0.17, 2.2]),
        ...small(
          "shookSays",
          [
            `${TREMOR.shook} of 100 had it, and ${100 - TREMOR.shook} did not,`,
            "among 100 people whose illness was",
            "confirmed after death (a 1993 study).",
          ],
          [1.75, 1.85],
        ),
      ],
      comes(t, 1),
    ),
    ...part(
      "elsewhere",
      [
        spot("headSpot", [0, 2.62], HUE.notMoving),
        spot("gutSpot", [0, 0.1], HUE.notMoving),
        head("And not in movement", [0.1, 0.35]),
        ...small(
          "says",
          [
            "Sleep: trouble sleeping, or sleepiness by day.",
            "Smell: weaker, or gone. Mood: depression, anxiety.",
            "The gut: constipation. Also tiredness, pain, and",
            "trouble with thinking and memory.",
          ],
          [0.1, -0.03],
        ),
      ],
      comes(t, 2),
    ),
    ...part(
      "before",
      [
        head("Five years before: how many times as often", [0.1, -1.6]),
        ...BEFORE.flatMap(({ key, says, times }, i) => {
          const at: Vec = [
            0.1 + 3.75 * (i % 2),
            -2.0 - 0.38 * Math.floor(i / 2),
          ];
          return [
            word(`${key}Name`, says, [at[0], at[1] - 0.09], 0.25, "left"),
            ...bar(
              key,
              [at[0] + 1.6, at[1]],
              (times - 1) * PER_TIMES,
              HUE.notMoving,
              `${times.toFixed(1)}×`,
            ),
          ];
        }),
        ...small(
          "caution",
          [
            "UK records of 4,769 people, and 25,544 without it (2015). All",
            "are common, and most people who have them never get it.",
          ],
          [0.1, -2.9],
        ),
      ],
      comes(t, 3),
    ),
    ...titles("How Parkinson's disease can show", SIGNS_SAID[saidAt(t)]!),
  ];
}

// ----- Who gets it ------------------------------------------------------------------------------------------------

/** People with it of every 100,000, by age (Pringsheim and others 2014). */
export const BY_AGE = [
  { key: "forties", age: "40 to 49", of: 41 },
  { key: "fifties", age: "50 to 59", of: 107 },
  { key: "sixties", age: "60 to 69", of: 428 },
  { key: "seventies", age: "70 to 79", of: 1087 },
  { key: "eighties", age: "80 and over", of: 1903 },
] as const;
export const PER_THOUSAND = 0.22;
/** Of 100 people with it who joined a study, how many had a change found in one of seven genes tied to it (Cook and others 2024). */
export const GENES = { found: 13 } as const;
export const WHO_SAID = [
  "It gets more common with age. Even over 80, about 19 of 1,000 have it.",
  "In some people a change in a gene plays a part.",
  "In most people the cause isn't known.",
] as const;
function who({ step: t }: ParkinsonsBuild): Element[] {
  return [
    ...part("byAge", [
      head("How many of 1,000 people have it, by age", [-7.45, 2.55]),
      ...BY_AGE.flatMap(({ key, age, of }, i) => {
        const y = 2.05 - 0.45 * i;
        return [
          word(`${key}Name`, age, [-7.45, y - 0.09], 0.25, "left"),
          ...bar(
            key,
            [-5.8, y],
            (of / 100) * PER_THOUSAND,
            HUE.age,
            (of / 100).toFixed(1),
          ),
        ];
      }),
      ...small(
        "from",
        [
          "47 studies from around the world, taken together",
          "(2014). Men get it slightly more often than women.",
          "It can start before 50, but mostly comes later.",
        ],
        [-7.45, -0.45],
      ),
    ]),
    ...part(
      "genes",
      [
        head("A change in one of seven genes", [0.4, 2.55]),
        hundred("geneFound", GENES.found, HUE.gene, [0.47, 2.2]),
        ...small(
          "geneSays",
          [
            `found in ${GENES.found} of 100, among`,
            "8,301 people with it in North",
            "America who chose to be",
            "tested (a 2024 study).",
          ],
          [2.1, 2.0],
        ),
        ...small(
          "geneCaution",
          [
            "Most of these were in one gene that raises the",
            "chance, and doesn't cause it by itself.",
          ],
          [0.4, 0.35],
        ),
      ],
      comes(t, 1),
    ),
    ...passage(
      "causes",
      "What else is known",
      [
        "Most researchers think genes and surroundings both matter.",
        "Work with some pesticides goes with a higher chance, but",
        "what that shows isn't settled. A close relative with it raises",
        "the chance too, but most people with Parkinson's have none.",
        "It can't be caught from someone.",
      ],
      [0.4, -0.75],
      comes(t, 2),
    ),
    ...titles("Who gets Parkinson's disease", WHO_SAID[saidAt(t)]!),
  ];
}

// ----- What treatments aim at -------------------------------------------------------------------------------------

/** By how many points each kind of exercise eased the signs in movement, against none, and how sure that is (Ernst and others 2024). */
export const EXERCISE = [
  { key: "dance", says: "dance", points: 10.2, sure: true },
  { key: "gait", says: "walking, balance", points: 7.5, sure: true },
  { key: "mixed", says: "several kinds", points: 5.9, sure: true },
  { key: "endurance", says: "endurance", points: 5.8, sure: false },
  { key: "strength", says: "strength", points: 5.0, sure: false },
] as const;
/** The smallest change on that score that people notice. */
export const NOTICED = 2.5;
export const PER_POINT = 0.18;
/** Hours a day of good movement gained in 6 months with deep brain stimulation (Weaver and others 2009). */
export const STIMULATED = { gained: 4.6, medicines: 0 } as const;
export const TREATED_SAID = [
  "Most medicines bring back dopamine, or something that acts like it.",
  "For some, a thin wire carries small electrical signals into the brain.",
  "Many kinds of exercise ease the signs in movement.",
  "These ease the signs. None has been shown to stop the disease yet.",
] as const;
const T_X = [-7.45, -2.4, 2.65] as const;
function treated({ step: t }: ParkinsonsBuild): Element[] {
  const [a, b, c] = T_X;
  const DB: Vec = [b + 1.65, 1.08];
  const DK = 0.0029;
  const onD = ([x, y]: Vec): Vec => [
    DB[0] + (x - BRAIN_MIDDLE[0]) * DK,
    DB[1] - (y - BRAIN_MIDDLE[1]) * DK,
  ];
  return [
    ...part("moreDopamine", [
      head("More dopamine", [a, 2.55]),
      meeting("eased", [a, -0.25], leftAt(3).dopamine, 20),
      ...small(
        "says",
        [
          "Dopamine (pink), and what a",
          "medicine adds (orange).",
          "At first it often helps a great deal.",
          "Later it can wear off sooner, or",
          "bring movements that aren't wanted.",
        ],
        [a, -0.7],
      ),
    ]),
    ...part(
      "stimulation",
      [
        head("Deep brain stimulation", [b, 2.55]),
        brainCut("brainWired", DB, DK, 0),
        strokes(
          [[onD([552, 45]), onD([500, 330]), onD([470, 478])]],
          HUE.wire,
          0.06,
          { key: "wire" },
        ),
        dots([[...onD([470, 482]), 0.09]], HUE.wire, {
          key: "target",
          ...BEHIND,
        }),
        ...small(
          "says",
          [
            "In a US trial of 255 people (2009),",
            `it gave ${STIMULATED.gained} more hours a day of good`,
            "movement after 6 months, and the",
            "best medicines alone gave none.",
            "It also brought more serious harms.",
          ],
          [b, -0.7],
        ),
      ],
      comes(t, 1),
    ),
    ...part(
      "exercise",
      [
        head("Exercise", [c, 2.55]),
        ...EXERCISE.flatMap(({ key, says, points, sure }, i) => {
          const y = 2.1 - 0.42 * i;
          return [
            word(`${key}Name`, says, [c, y - 0.09], 0.25, "left"),
            ...bar(
              key,
              [c + 2.1, y],
              points * PER_POINT,
              sure ? HUE.surer : HUE.lessSure,
              points.toFixed(1),
            ),
          ];
        }),
        lines(
          [
            [
              [c + 2.1 + NOTICED * PER_POINT, 2.3],
              [c + 2.1 + NOTICED * PER_POINT, 0.22],
            ],
          ],
          0.025,
          { key: "noticed", dash: [0.07, 0.07] },
        ),
        ...small(
          "says",
          [
            "Points off a score of the signs in",
            "movement, compared with not training.",
            "2.5 (dashed) is the least that matters",
            "to people. Pale: less sure. A 2024",
            "review: 60 trials, 2,721 people.",
          ],
          [c, -0.7],
        ),
      ],
      comes(t, 2),
    ),
    ...part(
      "notYet",
      [
        word(
          "notYetSays",
          "No treatment has been shown to slow or stop the loss of cells yet. Others are being studied.",
          [-7.45, -2.85],
          0.29,
          "left",
        ),
      ],
      comes(t, 3),
    ),
    ...titles("What treatments aim at", TREATED_SAID[saidAt(t)]!),
  ];
}

// ----- Over the years ---------------------------------------------------------------------------------------------

/** Of 100, how many had dementia 10 years on, in two groups (Gallagher and others 2024). */
export const DEMENTIA = { early: 9, clinic: 27 } as const;
export const YEARS_SAID = [
  "It changes slowly, and differently in everyone.",
  "Thinking and memory can change too, but later or less often than once said.",
  "Some things can't wait. Others are a reason to see a doctor.",
] as const;
function years({ step: t }: ParkinsonsBuild): Element[] {
  const band = (x: number, fill: string): Element =>
    facets([box(x, -0.72, x + 6.9, -0.65)], fill, { key: "band", ...BEHIND });
  return [
    ...part("slowly", [
      head("Over the years", [-7.45, 2.55]),
      ...small(
        "says",
        [
          "It is mild at first, and gets worse over years.",
          "Most people with it now live a normal or nearly",
          "normal length of life. In time, everyday things",
          "can need more help. Treatment and support can",
          "make daily life easier.",
        ],
        [-7.45, 2.17],
      ),
      facets(
        [
          [
            [-7.45, 0.08],
            [-1.5, 0.22],
            [-1.5, -0.06],
          ],
        ],
        HUE.steps,
        { key: "road", ...BEHIND },
      ),
      ...small("mild", ["mild"], [-7.45, -0.3]),
      ...small("overYears", ["years or decades"], [-5.1, -0.3], "center"),
      ...small("more", ["needs more help"], [-1.5, -0.3], "right"),
    ]),
    ...part(
      "thinking",
      [
        head("Dementia after ten years", [0.1, 2.55]),
        hundred("earlyGroup", DEMENTIA.early, HUE.mind, [0.17, 2.2]),
        ...small(
          "earlySays",
          ["9 of 100, in 417", "people aged 62", "on average"],
          [1.7, 2.0],
        ),
        hundred("clinicGroup", DEMENTIA.clinic, HUE.mind, [3.87, 2.2]),
        ...small(
          "clinicSays",
          ["27 of 100, in 389", "people aged 69", "at a US clinic"],
          [5.35, 2.0],
        ),
        ...small(
          "caution",
          [
            "A 2024 study. The second group was older, so the two",
            "can't be compared directly. In it, half had it by 15 years.",
          ],
          [0.1, 0.45],
        ),
      ],
      comes(t, 1),
    ),
    ...part(
      "help",
      [
        group({ key: "atOnce" }, [
          band(-7.45, HUE.now),
          head("Get help right away", [-7.45, -1.1]),
          ...small(
            "says",
            [
              "Medicines for it stopped suddenly or cut back, and then a",
              "very high fever, bad confusion or trouble breathing: call",
              "the emergency number.",
              "Tell the doctor right away if they were stopped, or if",
              "they bring confusion, seeing or hearing things that aren't",
              "there, fainting, vomiting, or urges hard to control.",
            ],
            [-7.45, -1.48],
          ),
        ]),
        group({ key: "soon" }, [
          band(0.1, HUE.later),
          head("See a doctor", [0.1, -1.1]),
          ...small(
            "says",
            [
              "Signs that may be Parkinson's disease.",
              "Signs that get worse, or new ones.",
              "When care at home is no longer enough.",
              "(From MedlinePlus, US National Library of Medicine, and",
              "a 2026 study of what stopping the medicines can do.)",
            ],
            [0.1, -1.48],
          ),
        ]),
      ],
      comes(t, 2),
    ),
    ...titles("How it goes over the years", YEARS_SAID[saidAt(t)]!),
  ];
}

// ----- The component ----------------------------------------------------------------------------------------------

const VIEW: Readonly<
  Record<ParkinsonsView, (b: ParkinsonsBuild) => readonly Element[]>
> = { lost, where, gone, clumps, signs, who, treated, years };
const SILHOUETTE: Readonly<Record<ParkinsonsView, readonly string[]>> = {
  lost: ["nigraCells"],
  where: ["brainInside"],
  gone: ["afterDeath"],
  clumps: ["nerveCell"],
  signs: ["person"],
  who: ["byAge"],
  treated: ["moreDopamine"],
  years: ["slowly"],
};
const INKED = [
  "ground",
  "lobes",
  "cellsGone",
  "cellBody",
  "person",
  "forties",
  "ending",
  "road",
] as const;
export const drawParkinsons = (b: ParkinsonsBuild): Element[] => [
  group(
    { key: "parkinsonsDrawn", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SILHOUETTE[b.shows], INKED),
  ),
];
export const PARKINSONS_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function parkinsonsAnchors(b: ParkinsonsBuild): Record<string, Vec> {
  const { step: t } = b;
  const from = (n: number, to: Record<string, Vec>): Record<string, Vec> =>
    comes(t, n) > 0.3 ? to : {};
  switch (b.shows) {
    case "lost":
      return {
        nigraCells: [-6.9, 1.6],
        dopamineGap: [-6.0, -2.9],
        now: [0.85, 2.63],
        walkingSteps: [1.0, -1.2],
      };
    case "where":
      return {
        brainInside: onB([300, 180]),
        ...from(1, { deepParts: onG([470, 700]) }),
        ...from(2, { pathway: onG([300, 520]) }),
        ...from(3, { does: [0.3, -2.87] }),
      };
    case "gone":
      return {
        afterDeath: [-7.0, 1.8],
        ...from(1, { onScans: [-7.0, -0.4] }),
        ...from(2, { range: [-7.35, -1.87] }),
      };
    case "clumps":
      return {
        nerveCell: [-6.2, 0.4],
        ...from(1, { lewyBody: [-4.75, 0.72], known: [2.7, 2.63] }),
        ...from(2, { unknown: [2.7, 0.53] }),
      };
    case "signs":
      return {
        person: onP([0, 1.3]),
        movement: onP([1.02, -0.2]),
        ...from(1, { notAll: [0.17, 2.2] }),
        ...from(2, { elsewhere: onP([0, 0.1]) }),
        ...from(3, { before: [1.6, -2.0] }),
      };
    case "who":
      return {
        byAge: [-5.5, 0.25],
        ...from(1, { genes: [0.47, 2.2] }),
        ...from(2, { causes: [0.5, -0.67] }),
      };
    case "treated":
      return {
        moreDopamine: [-6.0, 0.1],
        ...from(1, { stimulation: [T_X[1] + 1.65, 1.9] }),
        ...from(2, { exercise: [T_X[2] + 2.3, 2.1] }),
        ...from(3, { notYet: [-7.35, -2.77] }),
      };
    default:
      return {
        slowly: [-7.35, 2.63],
        ...from(1, { thinking: [0.17, 2.2] }),
        ...from(2, { help: [-7.35, -1.02] }),
      };
  }
}

const IN = (view: string): string => `is drawn with "shows": "${view}"`;
const MAIN = `${IN("lost")}, the default`;
const DRAWN: Readonly<Record<string, string>> = {
  nigraCells: MAIN,
  dopamineGap: MAIN,
  now: MAIN,
  walkingSteps: MAIN,
  brainInside: IN("where"),
  deepParts: `${IN("where")} from step 1`,
  pathway: `${IN("where")} from step 2`,
  does: `${IN("where")} at step 3`,
  afterDeath: IN("gone"),
  onScans: `${IN("gone")} from step 1`,
  range: `${IN("gone")} at step 2`,
  nerveCell: IN("clumps"),
  lewyBody: `${IN("clumps")} from step 1`,
  known: `${IN("clumps")} from step 1`,
  unknown: `${IN("clumps")} at step 2`,
  person: IN("signs"),
  movement: IN("signs"),
  notAll: `${IN("signs")} from step 1`,
  elsewhere: `${IN("signs")} from step 2`,
  before: `${IN("signs")} at step 3`,
  byAge: IN("who"),
  genes: `${IN("who")} from step 1`,
  causes: `${IN("who")} at step 2`,
  moreDopamine: IN("treated"),
  stimulation: `${IN("treated")} from step 1`,
  exercise: `${IN("treated")} from step 2`,
  notYet: `${IN("treated")} at step 3`,
  slowly: IN("years"),
  thinking: `${IN("years")} from step 1`,
  help: `${IN("years")} at step 2`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "lost" what is lost, the cells, the dopamine, the walking and the words moving together; "where" the midbrain, the substantia nigra and the way to the striatum; "gone" how much is gone when signs begin, by study; "clumps" the clumps of protein in cells, what is known and what isn't; "signs" how it can show, in movement and not; "who" by age, and what is known of causes; "treated" what treatments aim at; "years" how it goes, and when to get help. */
  shows: z.enum(PARKINSONS_VIEWS).default("lost"),
  /** "lost": 0 healthy, 1 some cells gone and nothing shows, 2 about half gone and signs begin, 3 little dopamine, 4 years later. "where": 0 the midbrain, 1 the substantia nigra, 2 the way to the striatum, 3 what that does. "gone": 0 after death, 1 on scans, 2 why the numbers differ. "clumps": 0 the protein, 1 the clumps, 2 what isn't known. "signs": 0 in movement, 1 not everyone shakes, 2 not in movement, 3 years before. "who": 0 by age, 1 genes, 2 what else is known. "treated": 0 more dopamine, 1 deep brain stimulation, 2 exercise, 3 none stops it yet. "years": 0 slowly, 1 thinking and memory, 2 when to get help. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): ParkinsonsBuild {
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

export const Parkinsons = component({
  describe:
    "What Parkinson's disease is: the brain cells that are lost and what that does to movement, how it can show, who gets it, what treatments aim at, and how it goes over years.",
  props,
  presets: "asset",
  render: (p: Props) => drawParkinsons(buildOf(p)),
  anchors: (p: Props) => parkinsonsAnchors(buildOf(p)),
  bounds: () => PARKINSONS_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(
      drawParkinsons(buildOf({ ...p, outline: undefined })),
    );
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
