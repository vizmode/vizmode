/**
 * How fermentation works (notebooks/assets.md, "Fermentation"): the loop
 * that gives a cell its NAD+ back, and where it stops without it; the
 * two best-known kinds side by side, every carbon counted; what it gives
 * beside respiration; dough, a jar of cabbage, a working muscle; and
 * yeast that ferments with oxygen there.
 *
 * Glycolysis is the ledger that the drawing of glycolysis counts
 * (`WHOLE`), and what each kind makes is one table (`KINDS`), from which
 * its carbons, its formulas and its carriers are all drawn.
 */

import { lined, part } from "./cell-draw.ts";
import { TAU, dots, facets, hoops, soft, strokes } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { WHOLE } from "./gluconeogenesis.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { eased } from "./photosynthesis.ts";
import { through } from "./plant-geom.ts";
import { HUES } from "./respiration.ts";
import { drawnKeys } from "./unseen.ts";

export const FERMENT_VIEWS = [
  "loop",
  "kinds",
  "beside",
  "dough",
  "jar",
  "muscle",
  "oxygen",
] as const;
export type FermentView = (typeof FERMENT_VIEWS)[number];
export const LAST: Readonly<Record<FermentView, number>> = {
  loop: 4,
  kinds: 3,
  beside: 2,
  dough: 3,
  jar: 2,
  muscle: 2,
  oxygen: 2,
};
export interface FermentBuild {
  readonly shows: FermentView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- Colors and words -------------------------------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  stop: "#d1402f",
  carbon: HUES.carbon,
  bond: "#8b8b8b",
  atp: HUES.atp,
  atpEdge: "#9a6d00",
  nadh: HUES.nadh,
  nadhEdge: "#5f3d92",
  empty: "#f3eefa",
  round: "#cfc3e2",
  electron: HUES.electron,
  cell: "#f4eddc",
  cellEdge: "#b59a5f",
  way: "#5d6470",
  track: "#d9dde2",
  oxygen: HUES.oxygenIn,
  gas: "#6f8fae",
  ethanol: "#b0588f",
  acid: "#e0781e",
  sugar: "#4f8f4a",
  chain: "#7f9ab8",
  chainEdge: "#4d6987",
  membrane: "#e3d3ab",
  nitrate: "#3f7f8c",
  tin: "#7d858f",
  tinEdge: "#575e67",
  dough: "#efdcb0",
  doughEdge: "#c3a162",
  crust: "#c07f35",
  crustEdge: "#8a5520",
  crumb: "#f0d9a8",
  bubble: "#fdf9ee",
  yeast: "#c9a46a",
  yeastEdge: "#8d6a34",
  dead: "#b9b2a4",
  glass: "#cfe0e6",
  glassEdge: "#7e9aa5",
  brine: "#e9efcf",
  leaf: "#a9c374",
  leafEdge: "#7a9649",
  maker: "#3f8a63",
  makerEdge: "#24583d",
  other: "#a07f94",
  otherEdge: "#6e5164",
  muscle: "#cf7d6d",
  muscleEdge: "#a9564b",
  blood: "#f3cfc9",
  bloodEdge: "#c4424c",
  heart: "#b8434a",
  heartEdge: "#7f2a31",
  liver: "#a4513d",
  liverEdge: "#713224",
  ground: "#a9adb3",
  shoe: "#3f7fb8",
  sole: "#f4f4f0",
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
  says.flatMap((s, i) =>
    s === ""
      ? []
      : [word(`${key}${i}`, s, [x, y - i * size * 1.42], size, align, fill)],
  );
/** Words on a pale ground, the same in both themes. */
const on = (
  key: string,
  says: readonly string[],
  at: Vec,
  align: "left" | "center" | "right" = "left",
  size = 0.25,
): Element[] => small(key, says, at, align, size, INK);
/** What is said while a step is on its way is what it is on its way to. */
const saidAt = (step: number): number => Math.ceil(step - 1e-6);
/** How plain something is that comes with a step: there once the step is under way. */
const comes = (step: number, n: number): number =>
  n === 0 ? 1 : clamp((step - n + 1) * 2 - 0.4);
const between = (a: Vec, b: Vec, t: number): Vec => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
];
const long = (line: readonly Vec[]): number =>
  line
    .slice(1)
    .reduce(
      (all, b, i) => all + Math.hypot(b[0] - line[i]![0], b[1] - line[i]![1]),
      0,
    );
/** The point so great a share of the way along a line. */
export function along(line: readonly Vec[], share: number): Vec {
  const far = line
    .slice(1)
    .map((b, i) => Math.hypot(b[0] - line[i]![0], b[1] - line[i]![1]));
  let left = clamp(share) * far.reduce((a, b) => a + b, 0);
  for (const [i, d] of far.entries()) {
    if (left <= d || i === far.length - 1) {
      return between(line[i]!, line[i + 1]!, d === 0 ? 1 : clamp(left / d));
    }
    left -= d;
  }
  return line[0]!;
}
/** A circle or an oval, or squarer with a higher `square`, a little uneven as nothing alive is ruled. */
const blob = (
  [cx, cy]: Vec,
  rx: number,
  ry: number,
  { square = 2, seed = 0, wave = 0.012, turn = 0 } = {},
): Vec[] =>
  Array.from({ length: 56 }, (_, i) => {
    const a = (i * TAU) / 56;
    const [c, s] = [libm.cos(a), libm.sin(a)];
    const r =
      (1 + wave * libm.sin(3 * a + seed) + wave * libm.sin(5 * a + seed * 2)) /
      libm.pow(
        libm.pow(Math.abs(c), square) + libm.pow(Math.abs(s), square),
        1 / square,
      );
    const [x, y] = [rx * r * c, ry * r * s];
    const [u, v] = [libm.cos(turn), libm.sin(turn)];
    return [cx + x * u - y * v, cy + x * v + y * u];
  });
/** A line with a head, drawn so far as it has come. */
const arrow = (
  key: string,
  line: readonly Vec[],
  stroke: string = HUE.way,
  width = 0.05,
): Element => {
  const [a, b] = [line.at(-2)!, line.at(-1)!];
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const head = 0.08 + width * 1.2;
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
const lit = (key: string, k: number, els: readonly Element[]): Element[] =>
  k <= 0.01 ? [] : [group({ key, opacity: clamp(k) }, els)];

// ----- Molecules, by their carbons --------------------------------------------------------------------------------

const BEAD = { r: 0.062, gap: 0.136 } as const;
/** Chains of carbons, each about its middle. */
const chains = (
  all: readonly { readonly at: Vec; readonly n: number }[],
  k = 1,
): Element[] => {
  const rows = all.map(({ at: [x, y], n }) =>
    Array.from({ length: n }, (_, i): Vec => [
      x + (i - (n - 1) / 2) * BEAD.gap * k,
      y,
    ]),
  );
  const bonds = rows.filter((r) => r.length > 1);
  return [
    ...(bonds.length === 0
      ? []
      : [lines(bonds, 0.034 * k, { key: "bonds", stroke: HUE.bond })]),
    dots(
      rows.flat().map(([x, y]) => [x, y, BEAD.r * k]),
      HUE.carbon,
      { key: "carbons", ...BEHIND },
    ),
    hoops(
      rows.flat().map(([x, y]) => [x, y, BEAD.r * k]),
      HUE.bond,
      0.02,
      { key: "beadRims" },
    ),
  ];
};
const coins = (n: number, [x, y]: Vec, r = 0.12): Element[] => {
  const all = Array.from({ length: n }, (_, i): [number, number, number] => [
    x + i * r * 2.6,
    y,
    r,
  ]);
  return n === 0
    ? []
    : [
        dots(all, HUE.atp, { key: "coins", ...BEHIND }),
        hoops(all, HUE.atpEdge, 0.022),
      ];
};
/** A carrier of electrons: pale and empty as NAD+, and full with two electrons as NADH. */
const carrier = ([x, y]: Vec, load: number, r = 0.19): Element[] => [
  dots([[x, y, r]], HUE.empty, { key: "disc", ...BEHIND }),
  ...lit("load", load, [
    dots([[x, y, r]], HUE.nadh, { key: "full", ...BEHIND }),
    dots(
      [
        [x - r * 0.38, y, r * 0.27],
        [x + r * 0.38, y, r * 0.27],
      ],
      HUE.electron,
      { key: "electrons", ...BEHIND },
    ),
  ]),
  hoops([[x, y, r]], HUE.nadhEdge, 0.026),
];

// ----- The loop ---------------------------------------------------------------------------------------------------

/** What one glucose gives by glycolysis, as that drawing counts it. */
const PER = WHOLE.glycolysis.net;
export const CARRIERS = 4;
export const SUGARS = 3;
const HALVES = 2;
/** When each glucose goes, and when each of the first pyruvates takes electrons. */
const goes = (t: number, g: number): number =>
  [eased(t, 0.1, 0.9), eased(t, 1.1, 1.9), eased(t, 3.1, 3.9)][g]!;
const hands = (t: number, k: number): number =>
  k < CARRIERS ? eased(t, 2.08 + 0.1 * k, 2.6 + 0.1 * k) : 0;
/** How many half turns of the loop a carrier has made: loaded after one, empty again after two. */
const turned = (t: number, i: number): number =>
  goes(t, Math.floor(i / PER.nadh)) +
  hands(t, i) +
  (i < PER.nadh ? goes(t, 2) : 0);
const loadOf = (h: number): number => {
  const f = h % 2;
  return clamp((f - 0.42) / 0.16) * clamp((1.58 - f) / 0.16);
};
export interface Counted {
  readonly glucose: number;
  readonly pyruvate: number;
  readonly lactate: number;
  readonly atp: number;
  readonly empty: number;
  readonly full: number;
}
/** What the cell has at a moment, counted from where everything drawn is. */
export function counted(t: number): Counted {
  const split = Array.from({ length: SUGARS }, (_, g) => goes(t, g)).filter(
    (p) => p >= 0.5,
  ).length;
  const handed = Array.from({ length: CARRIERS }, (_, k) => hands(t, k)).filter(
    (p) => p >= 0.5,
  ).length;
  const full = Array.from(
    { length: CARRIERS },
    (_, i) => turned(t, i) % 2,
  ).filter((h) => h >= 0.5 && h < 1.5).length;
  return {
    glucose: SUGARS - split,
    pyruvate: split * HALVES - handed,
    lactate: handed,
    atp: split * PER.atp,
    empty: CARRIERS - full,
    full,
  };
}
export const LOOP_SAID = [
  "To get at the energy in glucose, a cell needs something to take electrons: NAD+.",
  "Glycolysis splits a glucose. That gives a little ATP and fills two carriers.",
  "All the carriers are full now, so the next glucose can't be split.",
  "Fermentation empties them: pyruvate takes the electrons, and NAD+ is back.",
  "So glycolysis, and its ATP, can go on.",
] as const;
const LOOP_NOTES: readonly (readonly string[])[] = [
  [
    "Each pale ring is NAD+, a carrier with",
    "nothing on it. A cell has only so much:",
    "four stand for all of it here.",
  ],
  [
    "One glucose became two pyruvates.",
    "Two NAD+ took electrons from it, two",
    "each, and are called NADH now.",
  ],
  [
    "With no NAD+ left, glycolysis stops,",
    "and so does its ATP.",
    "",
    "With oxygen, respiration could empty",
    "the carriers. Without it, the electrons",
    "have to go somewhere else.",
  ],
  [
    "Each pyruvate takes the electrons of",
    "one NADH and becomes lactate. Yeast",
    "makes ethanol and CO2 instead.",
    "",
    "This step makes no ATP of its own.",
    "What the cell gets from it is NAD+.",
  ],
  [
    "That is what fermentation is for.",
    "",
    "E. coli bacteria made without their",
    "ways to do this couldn't grow on",
    "glucose when they had no oxygen.",
  ],
];
const RING = { at: [-2.6, -0.1] as Vec, rx: 2.0, ry: 1.25 } as const;
const LANE = { top: 1.55, low: -1.75 } as const;
const PILE = 0.3;
const LARGE = 1.3;
/** Where a carrier is after so many half turns: empty on the left, over the top, full on the right. */
export const carrierAt = (t: number, i: number): Vec => {
  const a = TAU / 2 + ((i - 1.5) * 22 * TAU) / 360 - (turned(t, i) * TAU) / 2;
  return [
    RING.at[0] + RING.rx * libm.cos(a),
    RING.at[1] + RING.ry * libm.sin(a),
  ];
};
const pyruvateAt = (g: number, h: number): Vec => [
  PILE,
  0.3 + 0.32 * ((g % 2) * HALVES + h),
];
/** Which pyruvate of its glucose a half becomes: the one in front goes first, to the lower place. */
const turnOf = (g: number, h: number): number => g * HALVES + (1 - h);
/** Where the half of a glucose is: in it, then a pyruvate, then a lactate. */
function halfAt(t: number, g: number, h: number): Vec {
  const k = turnOf(g, h);
  const [p, q] = [goes(t, g), hands(t, k)];
  const off = (h - 0.5) * 3 * BEAD.gap * LARGE;
  const from: Vec = [-6.2 + off, LANE.top - 0.36 * g];
  const apart: Vec = [RING.at[0] + off, LANE.top];
  if (q > 0) {
    return along(
      [
        pyruvateAt(g, 1 - h),
        [PILE, LANE.low],
        [-5.2, LANE.low],
        [-6.4, LANE.low + 0.32 * k],
      ],
      q,
    );
  }
  if (p < 0.5) {
    return along([from, [-5.15 + off, LANE.top], apart], p * 2);
  }
  // The two go at one speed, so that the one behind never runs into the other.
  const [mine, other] = [h, 1 - h].map((i): Vec[] => [
    [RING.at[0] + (i - 0.5) * 3 * BEAD.gap * LARGE, LANE.top],
    [PILE, LANE.top],
    pyruvateAt(g, 1 - i),
  ]);
  const far = Math.max(long(mine!), long(other!));
  return along(mine!, ((p * 2 - 1) * far) / long(mine!));
}
const CELL_RIM = blob([-2.6, -0.2], 4.65, 2.85, {
  square: 4.4,
  seed: 1,
  wave: 0.005,
});

function loop({ step: t }: FermentBuild): Element[] {
  const n = saidAt(t);
  const now = counted(t);
  const stuck = now.empty === 0 && now.glucose > 0 && goes(t, 1) > 0.95;
  const halves = Array.from({ length: SUGARS * HALVES }, (_, i) => {
    const g = Math.floor(i / HALVES);
    const h = i % HALVES;
    return {
      at: halfAt(t, g, h),
      whole: goes(t, g) < 0.5,
      gone: hands(t, turnOf(g, h)) >= 0.5,
    };
  });
  const kind = (is: (i: number) => boolean): { at: Vec; n: number }[] =>
    halves.filter((_, i) => is(i)).map(({ at }) => ({ at, n: 3 }));
  const whole = halves.flatMap(({ at, whole: w }, i) =>
    w && i % HALVES === 0
      ? [{ at: [at[0] + 1.5 * BEAD.gap * LARGE, at[1]] as Vec, n: 6 }]
      : [],
  );
  const kinds = [
    ["glucose", whole],
    ["pyruvate", kind((i) => !halves[i]!.whole && !halves[i]!.gone)],
    ["lactate", kind((i) => halves[i]!.gone)],
  ] as const;
  return [
    ...titles("What fermentation is for", LOOP_SAID[n]!),
    ...part("cell", [
      soft([CELL_RIM], HUE.cell, { key: "body", ...BEHIND }),
      strokes([[...CELL_RIM, CELL_RIM[0]!]], HUE.cellEdge, 0.05, {
        key: "rim",
      }),
    ]),
    ...part("split", [
      arrow(
        "line",
        [
          [-5.1, LANE.top - 0.17],
          [-0.2, LANE.top - 0.17],
        ],
        stuck ? HUE.stop : HUE.way,
      ),
      word(
        "label",
        stuck ? "glycolysis: stopped" : "glycolysis",
        [RING.at[0], LANE.top + 0.42],
        0.28,
        "center",
        stuck ? HUE.stop : INK,
      ),
    ]),
    ...lit("handOver", (t - 2) * 8, [
      arrow("line", [
        [-0.2, LANE.low - 0.17],
        [-5.1, LANE.low - 0.17],
      ]),
      word(
        "label",
        "fermentation",
        [RING.at[0], LANE.low - 0.48],
        0.28,
        "center",
        INK,
      ),
    ]),
    ...part("round", [
      strokes(
        [
          Array.from({ length: 73 }, (_, i): Vec => [
            RING.at[0] + RING.rx * libm.cos((i * TAU) / 72),
            RING.at[1] + RING.ry * libm.sin((i * TAU) / 72),
          ]),
        ],
        HUE.round,
        0.05,
        { key: "track" },
      ),
    ]),
    ...part(
      "carriers",
      Array.from({ length: CARRIERS }, (_, i) =>
        group(
          { key: `carrier${i}` },
          carrier(carrierAt(t, i), loadOf(turned(t, i)), 0.21),
        ),
      ),
    ),
    ...on("empty", [`NAD+: ${now.empty}`, "empty"], [-4.2, 0.1]),
    ...on("full", [`NADH: ${now.full}`, "full"], [-1.0, 0.1], "right"),
    ...kinds.flatMap(([key, all]) =>
      all.length === 0 ? [] : part(key, chains(all, LARGE)),
    ),
    ...(!halves.some(({ at }) => at[0] < -5.8 && at[1] > 0)
      ? []
      : on("glucoseSays", ["glucose"], [-6.2, 1.95], "center")),
    ...(!halves.some(({ at }) => at[0] >= 0 && at[1] > 0)
      ? []
      : on("pyruvateSays", ["pyruvate"], [0.68, 0.7])),
    ...(!halves.some(({ at }) => at[0] < -5.8 && at[1] < 0)
      ? []
      : on("lactateSays", ["lactate"], [-6.35, -0.5], "center")),
    small("atpSays", ["ATP made:"], [2.45, 2.3], "left", 0.3)[0]!,
    word("atpCount", String(now.atp), [4.15, 2.3], 0.3, "left"),
    ...part("atpMade", coins(now.atp, [4.75, 2.38], 0.13)),
    ...small("note", LOOP_NOTES[n]!, [2.45, 1.45]),
  ];
}

// ----- The two kinds ----------------------------------------------------------------------------------------------

export interface Molecule {
  readonly name: string;
  readonly formula: string;
  /** How many carbons are in a chain. */
  readonly carbons: number;
}
const GLUCOSE: Molecule = { name: "glucose", formula: "C6H12O6", carbons: 6 };
const PYRUVATE: Molecule = {
  name: "pyruvate",
  formula: "C3H4O3",
  carbons: 3,
};
const CO2: Molecule = { name: "CO2", formula: "CO2", carbons: 1 };
export interface Made {
  readonly of: Molecule;
  readonly many: number;
}
export interface Kind {
  readonly who: string;
  /** What there is after each step, for one glucose, the gas from the step it comes off at. */
  readonly after: readonly (readonly Made[])[];
  readonly sum: string;
  readonly named: string;
}
const START: readonly Made[] = [{ of: GLUCOSE, many: 1 }];
const SPLIT: readonly Made[] = [{ of: PYRUVATE, many: 2 }];
export const KINDS: Readonly<Record<"toEthanol" | "toLactate", Kind>> = {
  toEthanol: {
    who: "Yeast: ethanol and carbon dioxide",
    after: [
      START,
      SPLIT,
      [
        {
          of: { name: "acetaldehyde", formula: "C2H4O", carbons: 2 },
          many: 2,
        },
        { of: CO2, many: 2 },
      ],
      [
        {
          of: { name: "ethanol (alcohol)", formula: "C2H6O", carbons: 2 },
          many: 2,
        },
        { of: CO2, many: 2 },
      ],
    ],
    sum: "6 carbons = 2 × 2 in ethanol + 2 × 1 in CO2",
    named: "ethanol",
  },
  toLactate: {
    who: "Some bacteria, and our muscles: lactate",
    after: [
      START,
      SPLIT,
      SPLIT,
      [
        {
          of: {
            name: "lactate (lactic acid)",
            formula: "C3H6O3",
            carbons: 3,
          },
          many: 2,
        },
      ],
    ],
    sum: "6 carbons = 2 × 3 in lactate",
    named: "lactate",
  },
};
/** A formula for so many of each: "2 C2H6O + 2 CO2". */
export const formulaOf = (all: readonly Made[]): string =>
  all
    .map(({ of, many }) => (many === 1 ? "" : `${many} `) + of.formula)
    .join(" + ");
export const KINDS_SAID = [
  "One glucose each, its six carbons as beads.",
  "The first half is the same in both: glycolysis, to two pyruvates.",
  "Yeast takes a carbon off each pyruvate as carbon dioxide. The other kind takes none off.",
  "Then the electrons go on, and the carriers are empty again. Every carbon is still there.",
] as const;
const ROWS = [1.95, 0.85, -0.25, -1.4] as const;
const BIG = 1.75;
const chainWide = (n: number): number => (n - 1) * BEAD.gap * BIG;
/** Where so many of a molecule are, side by side about a middle. */
const sideBySide = (x: number, y: number, made: Made) => {
  const pitch = chainWide(made.of.carbons) + 0.45;
  return Array.from({ length: made.many }, (_, i) => ({
    at: [x + (i - (made.many - 1) / 2) * pitch, y] as Vec,
    n: made.of.carbons,
  }));
};
const GAS_AT = 1.25;

function kindDrawn(key: "toEthanol" | "toLactate", x: number, t: number) {
  const kind = KINDS[key];
  const yeast = key === "toEthanol";
  const says = (i: number): Element[] => {
    const [first] = kind.after[i]!;
    const { of, many } = first!;
    return on(
      `name${i}`,
      [many === 1 ? of.name : `${many} ${of.name.replace(/ \(.*/, "")}`],
      [x - 1.15, ROWS[i]! - 0.08],
      "right",
      0.26,
    );
  };
  const stage = (i: number, k: number): Element[] => {
    // The other kind has nothing new at the step where yeast lets gas go.
    if (k <= 0 || (!yeast && i === 2)) {
      return [];
    }
    const from = i === 0 ? 0 : yeast || i < 3 ? i - 1 : 1;
    const y = lerp(ROWS[from]!, ROWS[i]!, k);
    const [main, gas] = kind.after[i]!;
    const beads = sideBySide(x, y, main!);
    return lit(`stage${i}`, Math.min(1, k * 3), [
      ...part("molecules", chains(beads, BIG)),
      ...(gas === undefined || i !== 2
        ? []
        : part("gas", [
            ...chains(sideBySide(x + lerp(0.8, GAS_AT, k), y, gas), BIG),
            ...lit(
              "gasSays",
              (k - 0.8) * 5,
              on("name", ["2 CO2"], [x + 1.69, y - 0.08], "left", 0.24),
            ),
          ])),
      ...lit("says", (k - 0.8) * 5, says(i)),
    ]);
  };
  const [first, off, on2] = [1, 2, 3].map((i) => eased(t, i - 0.9, i - 0.1));
  const step = (
    name: string,
    from: number,
    to: number,
    k: number,
    words: string,
    electrons?: "off" | "on",
  ): Element[] =>
    lit(name, (k - 0.8) * 5, [
      arrow("line", [
        [x, from],
        [x, to],
      ]),
      ...on("says", [words], [x + 0.22, to + 0.33], "left", 0.24),
      // Electrons go across to the carriers, and back from them.
      ...(electrons === undefined
        ? []
        : [
            arrow(
              "across",
              electrons === "off"
                ? [
                    [x + 0.2, to + 0.14],
                    [x + 2.4, to + 0.14],
                  ]
                : [
                    [x + 2.4, to + 0.14],
                    [x + 0.2, to + 0.14],
                  ],
              HUE.electron,
              0.04,
            ),
          ]),
    ]);
  // Two carriers go round between glycolysis and the last step.
  const [r, top, low] = [x + 2.95, 1.5, -1.2];
  const track = blob([r, (top + low) / 2], 0.3, (top - low) / 2, {
    square: 3.5,
    wave: 0,
  });
  const side = (k: number, i: number): Vec => {
    const down = clamp(k);
    const up = clamp(k - 1);
    const y = lerp(top - 0.4, low + 0.85, down - up) - 0.42 * i;
    // Down on the right when full, and up on the left when empty.
    return [
      r + 0.3 * lerp(-1, 1, clamp(down * 4)) * lerp(1, -1, clamp(up * 4)),
      y,
    ];
  };
  const k = first! + on2!;
  return group({ key }, [
    ...part("ground", [
      soft(
        [blob([x, 0.3], 3.62, 2.1, { square: 9, seed: x, wave: 0.004 })],
        HUE.cell,
        {
          key: "body",
          ...BEHIND,
        },
      ),
    ]),
    word("who", kind.who, [x, 2.62], 0.29, "center"),
    ...stage(0, 1),
    ...stage(1, first!),
    ...stage(2, off!),
    ...stage(3, on2!),
    ...step("split", 1.8, 1.12, first!, "glycolysis: 2 ATP", "off"),
    ...(yeast
      ? [
          ...step("gasOff", 0.65, -0.03, off!, "a carbon comes off"),
          ...step("handed", -0.5, -1.18, on2!, "electrons go on", "on"),
        ]
      : step("handed", 0.65, -1.18, on2!, "electrons go on", "on")),
    ...part("carriersRound", [
      strokes([[...track, track[0]!]], HUE.round, 0.05, { key: "track" }),
      ...[0, 1].map((i) =>
        group(
          { key: `carrier${i}` },
          carrier(
            side(k, i),
            k <= 1 ? clamp(k * 3 - 1) : clamp(2.5 - k * 1.5),
            0.17,
          ),
        ),
      ),
      ...on(
        "holds",
        [k > 0.5 && k < 1.5 ? "2 NADH" : "2 NAD+"],
        [r - 0.2, low - 0.42],
        "center",
        0.24,
      ),
    ]),
    ...lit("sums", comes(t, 3), [
      ...small("carbonSum", [kind.sum], [x, -2.18], "center", 0.26),
      ...small(
        "formula",
        [`${formulaOf(kind.after[0]!)} = ${formulaOf(kind.after[3]!)}`],
        [x, -2.56],
        "center",
        0.26,
      ),
    ]),
  ]);
}
function kinds({ step: t }: FermentBuild): Element[] {
  const n = saidAt(t);
  return [
    ...titles("Two kinds of fermentation", KINDS_SAID[n]!),
    kindDrawn("toEthanol", -3.75, t),
    kindDrawn("toLactate", 3.75, t),
    ...lit(
      "note",
      comes(t, 3),
      small(
        "line",
        [
          "Either way, a cell nets 2 ATP and gets back as much NAD+ as it used. These two are the best known:",
          "microbes make more than 50 end products between them, and some make several at once.",
        ],
        [0, -2.95],
        "center",
        0.24,
      ),
    ),
  ];
}

// ----- Beside respiration -----------------------------------------------------------------------------------------

/** ATP from one glucose: what a cell gets by fermentation; what our cells get with oxygen, and the most the counts allow. */
export const YIELD = {
  fermentation: PER.atp,
  oxygen: 30,
  most: 33,
  yeast: 18,
} as const;
export const BESIDE_SAID = [
  "What a cell gets from one glucose. Fermentation leaves most of its energy in what it makes.",
  "Respiration sends the electrons down a chain to oxygen, and gets far more.",
  "Anaerobic respiration isn't fermentation: it has a chain too, that ends in something else.",
] as const;
const BAR = { x: -0.9, long: 7.9, of: 33 } as const;
const barTo = (atp: number): number => (BAR.long * atp) / BAR.of;
const ROW = [1.95, 0.05, -1.95] as const;

/** Where the electrons go: from a full carrier, straight to pyruvate or down a chain to what waits at its end. */
function route(y: number, ends: "pyruvate" | "oxygen" | "other"): Element[] {
  const from: Vec = [-7.1, y + 0.1];
  if (ends === "pyruvate") {
    return [
      group({ key: "carrier" }, carrier(from, 1)),
      arrow("line", [
        [-6.75, y + 0.1],
        [-4.0, y + 0.1],
      ]),
      ...chains([{ at: [-3.6, y + 0.1], n: 3 }], 1.3),
      ...small("end", ["pyruvate"], [-3.2, y + 0.02], "left", 0.24),
    ];
  }
  const oval = (x: number, rx: number, ry: number, seed: number): Vec[] =>
    blob([x, y - 0.06], rx, ry, { seed, square: 2.6 });
  const links = [
    oval(-6.2, 0.27, 0.34, 1),
    oval(-5.4, 0.24, 0.3, 2),
    oval(-4.6, 0.27, 0.34, 3),
  ];
  const sheet = through(
    [
      [-6.75, y - 0.06],
      [-5.8, y - 0.09],
      [-5.0, y - 0.04],
      [-4.05, y - 0.07],
    ],
    8,
  );
  return [
    group({ key: "carrier" }, carrier(from, 1)),
    strokes([sheet], HUE.membrane, 0.3, { key: "sheet" }),
    soft(links, HUE.chain, { key: "links", ...BEHIND }),
    strokes(
      links.map((l) => [...l, l[0]!]),
      HUE.chainEdge,
      0.03,
      { key: "linkRims" },
    ),
    arrow(
      "line",
      through(
        [
          [-6.85, y + 0.14],
          [-6.2, y + 0.02],
          [-5.4, y + 0.02],
          [-4.6, y + 0.02],
          [-3.85, y + 0.1],
        ],
        8,
      ),
      HUE.electron,
    ),
    ...(ends === "oxygen"
      ? [
          dots(
            [
              [-3.62, y + 0.1, 0.13],
              [-3.44, y + 0.1, 0.13],
            ],
            HUE.oxygen,
            { key: "taker", ...BEHIND },
          ),
        ]
      : [
          dots([[-3.53, y + 0.1, 0.17]], HUE.nitrate, {
            key: "taker",
            ...BEHIND,
          }),
        ]),
    ...small(
      "end",
      [ends === "oxygen" ? "oxygen" : "such as nitrate"],
      [-3.2, y + 0.02],
      "left",
      0.24,
    ),
  ];
}
function beside({ step: t }: FermentBuild): Element[] {
  const n = saidAt(t);
  const row = (
    key: string,
    i: 0 | 1 | 2,
    name: string,
    ends: "pyruvate" | "oxygen" | "other",
    bar: readonly Element[],
    says: readonly string[],
  ): Element[] => {
    const y = ROW[i];
    return part(
      key,
      [
        ...small("name", [name], [-7.4, y + 0.78], "left", 0.3),
        ...route(y, ends),
        ...bar,
        ...small("says", says, [BAR.x, y - 0.42], "left", 0.25),
      ],
      comes(t, i),
    );
  };
  const solid = (y: number, atp: number): Element =>
    facets([box(BAR.x, y - 0.06, BAR.x + barTo(atp), y + 0.28)], HUE.atp, {
      key: "bar",
      ...BEHIND,
    });
  const grown = eased(t, 0.3, 1);
  const y3 = ROW[2];
  return [
    ...titles("How much ATP it gives", BESIDE_SAID[n]!),
    ...row(
      "noChain",
      0,
      "Fermentation: no chain",
      "pyruvate",
      [
        solid(ROW[0], YIELD.fermentation),
        ...small(
          "atp",
          [`${YIELD.fermentation} ATP`],
          [BAR.x + barTo(YIELD.fermentation) + 0.2, ROW[0] + 0.02],
          "left",
          0.3,
        ),
      ],
      [
        "Both come from glycolysis. Handing the electrons on adds none,",
        "but it needs no oxygen and no chain.",
      ],
    ),
    ...row(
      "withOxygen",
      1,
      "Respiration, with oxygen",
      "oxygen",
      [
        facets(
          [
            box(
              BAR.x,
              ROW[1] - 0.06,
              BAR.x + barTo(YIELD.most) * grown,
              ROW[1] + 0.28,
            ),
          ],
          HUE.track,
          { key: "mostBar", ...BEHIND },
        ),
        solid(ROW[1], YIELD.oxygen * grown),
        ...small(
          "atp",
          [`about ${YIELD.oxygen} ATP`],
          [BAR.x, ROW[1] + 0.55],
          "left",
          0.3,
        ),
      ],
      [
        `That is for our cells; the most the counts allow is about ${YIELD.most}.`,
        `Baker's yeast gets about ${YIELD.yeast}.`,
      ],
    ),
    ...row(
      "otherTaker",
      2,
      "Anaerobic respiration",
      "other",
      [
        strokes(
          Array.from({ length: 24 }, (_, i): Vec[] => {
            const long = barTo(YIELD.oxygen - 2) / 24;
            return [
              [BAR.x + i * long, y3 + 0.11],
              [BAR.x + (i + 0.55) * long, y3 + 0.11],
            ];
          }),
          HUE.atp,
          0.1,
          { key: "between", cap: "butt" },
        ),
        ...small(
          "atp",
          ["less than with oxygen: no one number"],
          [BAR.x, y3 + 0.5],
          "left",
          0.3,
        ),
      ],
      [
        "Many microbes do this where there is no oxygen. How much they get",
        "depends on what takes the electrons: in E. coli, more from nitrate",
        "than from fumarate.",
      ],
    ),
  ];
}

// ----- Dough ------------------------------------------------------------------------------------------------------

export const DOUGH_SAID = [
  "Mixing leaves tiny bubbles of air all through the dough.",
  "Yeast ferments sugars in the dough. The carbon dioxide seeps into those bubbles.",
  "The bubbles swell, and the dough holds them in: it rises.",
  "Baking sets the bubbles in place, and drives alcohol off into the oven's air.",
] as const;
const DOUGH_NOTES: readonly (readonly string[])[] = [
  [
    "Flour, water and yeast, just mixed.",
    "",
    "Yeast is a living thing: each oval is",
    "one cell, many times enlarged.",
  ],
  [
    "Each glucose gives two carbon dioxide",
    "and two ethanol, which is alcohol.",
    "",
    "The gas goes into bubbles that are",
    "there already. The alcohol stays in",
    "the wet dough.",
  ],
  [
    "The holes in bread are these bubbles.",
    "",
    "Alcohol has built up beside them.",
  ],
  [
    "The heat also ends the yeast.",
    "",
    "A little alcohol is left. One study",
    "found 0.1 to 0.3 g in 100 g of most",
    "breads and rolls, and over 1.2 g in",
    "two packed kinds of soft roll.",
  ],
];
/** The bubbles: where each is, how big it starts and how big it gets. */
export const BUBBLES: readonly (readonly [number, number, number, number])[] = [
  [-2.0, 1.65, 0.1, 0.62],
  [-0.35, 1.85, 0.08, 0.5],
  [1.35, 1.6, 0.11, 0.7],
  [-1.1, 0.35, 0.09, 0.58],
  [0.45, 0.35, 0.12, 0.6],
  [1.75, -0.2, 0.08, 0.42],
  [-2.2, -0.95, 0.1, 0.55],
  [-0.55, -1.25, 0.11, 0.66],
  [1.1, -1.65, 0.1, 0.72],
  [-1.8, -2.2, 0.07, 0.36],
];
const YEASTS: readonly (readonly [number, number, number])[] = [
  [-1.05, 1.35, 1.8],
  [0.35, 1.35, 1.5],
  [-2.35, 0.55, 1.7],
  [-0.3, -0.25, 5.7],
  [0.9, -0.55, 3.3],
  [-1.35, -0.75, 1.1],
  [0.05, -2.32, 2.9],
];
const ALCOHOL: readonly Vec[] = [
  [-1.46, -1.31],
  [-0.19, 1.15],
  [-1.25, -2.3],
  [0.31, -0.99],
  [0.57, 2.06],
  [1.29, 0.33],
  [0.23, -1.69],
  [-1.19, 2.2],
  [-0.63, 1.04],
  [-1.8, -0.34],
  [-2.64, 1.16],
  [-2.44, -1.83],
  [-2.29, -0.01],
  [1.87, 0.36],
  [-0.38, 0.67],
  [1.91, 0.81],
  [1.78, -0.99],
  [-0.73, -2.07],
  [-1.51, -1.79],
  [0.92, 2.36],
];
export const LEFT_IN = 3;
const swollen = (t: number): number =>
  0.5 * eased(t, 0.3, 1) + 0.5 * eased(t, 1.1, 1.9);
const yeastCell = ([x, y, turn]: readonly [number, number, number]) => ({
  body: blob([x, y], 0.26, 0.2, { seed: x, turn }),
  bud: blob([x + 0.3 * libm.cos(turn), y + 0.3 * libm.sin(turn)], 0.11, 0.095, {
    seed: y,
    turn,
  }),
});

function dough({ step: t }: FermentBuild): Element[] {
  const n = saidAt(t);
  const up = swollen(t);
  const baked = eased(t, 2.15, 2.9);
  const top = lerp(-0.92, -0.1, up) + 0.22 * baked;
  const over = lerp(0, 0.16, clamp((up - 0.55) / 0.45));
  // The dough in its loaf pan, seen from the end: it domes once it is over the rim.
  const wide = lerp(1.24, 1.36, up) + over;
  const loaf: Vec[] = [
    ...Array.from({ length: 41 }, (_, i): Vec => {
      const a = (i * TAU) / 80;
      return [
        -5.3 + wide * libm.cos(a),
        -1.25 +
          (top + 1.25) * libm.pow(libm.sin(a), 0.75) +
          0.015 * libm.sin(7 * a),
      ];
    }),
    [-6.4, -1.9],
    [-6.3, -2.55],
    [-4.3, -2.55],
    [-4.2, -1.9],
  ];
  const tin = through(
    [
      [-6.92, -0.98],
      [-6.72, -1.8],
      [-6.56, -2.6],
      [-6.35, -2.76],
      [-5.3, -2.78],
      [-4.25, -2.76],
      [-4.04, -2.6],
      [-3.88, -1.8],
      [-3.68, -0.98],
      [-3.98, -1.02],
      [-5.3, -1.06],
      [-6.62, -1.02],
    ],
    6,
    true,
  );
  const steam = (x: number, seed: number): Vec[] =>
    through(
      [0, 1, 2, 3, 4].map((i): Vec => [
        x + 0.1 * libm.sin(i * 1.7 + seed),
        top + 0.62 + i * 0.22,
      ]),
      6,
    );
  const pane = blob([-0.3, -0.03], 2.65, 2.72, {
    square: 5,
    seed: 2,
    wave: 0.006,
  });
  const bubbles = BUBBLES.map(([x, y, small_, big], i): Vec[] =>
    blob([x, y], lerp(small_, big, up), lerp(small_, big, up) * 0.93, {
      seed: i,
      wave: 0.02,
    }),
  );
  const cells = YEASTS.map(yeastCell);
  const oozes = clamp(eased(t, 0.25, 0.6) - eased(t, 1.75, 2));
  // Each dot is in the dough between a cell and a bubble near it.
  const gas = YEASTS.flatMap(([x, y]): [number, number, number][] =>
    BUBBLES.map(([bx, by, r0, r1]) => {
      const d = Math.hypot(bx - x, by - y);
      return { bx, by, d, gap: d - lerp(r0, r1, up) - 0.34 };
    })
      .filter(({ d, gap }) => d < 1.45 && gap > 0.16)
      .map(({ bx, by, d, gap }) => {
        const s = (0.34 + gap / 2) / d;
        return [lerp(x, bx, s), lerp(y, by, s), 0.055];
      }),
  );
  const made = Math.round(ALCOHOL.length * clamp(up * 1.05));
  const stay = Math.round(lerp(ALCOHOL.length, LEFT_IN, baked));
  const alcohol = ALCOHOL.slice(0, t > 2 ? stay : made);
  return [
    ...titles("Why dough rises", DOUGH_SAID[n]!),
    ...part("loaf", [
      soft([loaf], HUE.dough, { key: "body", ...BEHIND }),
      ...lit("crust", baked, [
        soft([loaf], HUE.crust, { key: "brown", ...BEHIND }),
      ]),
      strokes(
        [[...loaf, loaf[0]!]],
        baked > 0.5 ? HUE.crustEdge : HUE.doughEdge,
        0.045,
        { key: "rim" },
      ),
    ]),
    ...part("tin", [
      soft([tin], HUE.tin, { key: "metal", ...BEHIND }),
      strokes([[...tin, tin[0]!]], HUE.tinEdge, 0.045, { key: "rim" }),
    ]),
    ...lit("steam", baked, [
      strokes(
        [steam(-6.0, 0), steam(-5.3, 2), steam(-4.6, 4)],
        HUE.ethanol,
        0.05,
        {
          key: "curls",
        },
      ),
    ]),
    ...part("inDough", [
      soft([pane], HUE.dough, { key: "ground", ...BEHIND }),
      ...lit("crumb", baked, [
        soft([pane], HUE.crumb, { key: "set", ...BEHIND }),
      ]),
      strokes([[...pane, pane[0]!]], HUE.doughEdge, 0.05, { key: "rim" }),
    ]),
    ...part("bubbles", [
      soft(bubbles, HUE.bubble, { key: "air", ...BEHIND }),
      strokes(
        bubbles.map((b) => [...b, b[0]!]),
        HUE.doughEdge,
        0.03,
        { key: "rims" },
      ),
    ]),
    ...part("yeasts", [
      ...(["bud", "body"] as const).flatMap((k) => [
        soft(
          cells.map((c) => c[k]),
          baked > 0.5 ? HUE.dead : HUE.yeast,
          { key: `${k}Cells`, ...BEHIND },
        ),
        strokes(
          cells.map((c) => [...c[k], c[k][0]!]),
          HUE.yeastEdge,
          0.03,
          { key: `${k}Rims` },
        ),
      ]),
    ]),
    ...(oozes <= 0.01
      ? []
      : part("gas", [dots(gas, HUE.gas, { key: "dots", ...BEHIND })], oozes)),
    ...(alcohol.length === 0
      ? []
      : part("drivenOff", [
          dots(
            alcohol.map(([x, y]) => [x, y, 0.07]),
            HUE.ethanol,
            { key: "dots", ...BEHIND },
          ),
        ])),
    ...keyed(
      [
        [HUE.yeast, "yeast", baked <= 0.5],
        [HUE.dead, "dead yeast", baked > 0.5],
        [HUE.bubble, "bubble of gas", true],
        [HUE.gas, "carbon dioxide", oozes > 0.01],
        [HUE.ethanol, "alcohol", alcohol.length > 0],
      ],
      [2.85, 2.35],
    ),
    ...small("note", DOUGH_NOTES[n]!, [2.85, -0.35]),
    ...small(
      "tinSays",
      [baked > 0.5 ? "bread" : "dough in a loaf pan"],
      [-5.3, -3.12],
      "center",
    ),
    ...small("paneSays", ["inside it, enlarged"], [-0.3, -3.12], "center"),
  ];
}
/** What each color in a pane is. */
function keyed(
  all: readonly (readonly [string, string, boolean])[],
  [x, y]: Vec,
): Element[] {
  return part(
    "colors",
    all
      .filter((c) => c[2])
      .flatMap(([color, says], i) => [
        dots([[x + 0.12, y - i * 0.46 + 0.08, 0.12]], color, {
          key: `swatch${i}`,
          ...BEHIND,
        }),
        hoops([[x + 0.12, y - i * 0.46 + 0.08, 0.12]], HUE.said, 0.02, {
          key: `ring${i}`,
        }),
        ...small(`color${i}`, [says], [x + 0.42, y - i * 0.46]),
      ]),
  );
}

// ----- A jar of cabbage -------------------------------------------------------------------------------------------

export const JAR_SAID = [
  "Shredded cabbage and salt, packed down. The leaves bring many kinds of microbes with them.",
  "Without air, lactic acid bacteria take over, and turn the cabbage's sugar into acid.",
  "The acid, the salt and the lack of air keep most other microbes from growing.",
] as const;
const JAR_NOTES: readonly (readonly string[])[] = [
  [
    "Few of them are the bacteria that",
    "will make it sour.",
    "",
    "The amounts here are a sketch, not",
    "a count.",
  ],
  [
    "Several kinds take turns. Some make",
    "lactic acid alone, and some make",
    "carbon dioxide and ethanol with it.",
  ],
  [
    "One maker's batch was done when it",
    "was more acid than pH 3.6.",
    "",
    "Not everything goes at once. Harmful",
    "bacteria added as a test lasted for",
    "most of two to four weeks, and tough",
    "strains could still be found after.",
  ],
];
/** Where microbes are, the acid makers in the order they come and the others in the order they go. */
export const MAKERS: readonly (readonly [number, number, number])[] = [
  [-1.9, 1.5, 0.4],
  [0.7, -0.6, 2.3],
  [-0.6, -1.9, 0.1],
  [-1.35, 1.75, 1.0],
  [0.95, -0.15, 0.5],
  [-0.1, -2.15, 2.6],
  [-1.6, 1.0, 2.0],
  [0.3, -0.35, 1.3],
  [-1.1, -1.75, 0.9],
  [-0.9, 1.25, 0.2],
  [1.3, -0.65, 1.1],
  [-0.45, -1.4, 1.9],
  [-1.25, 0.55, 0.5],
  [0.35, 0.3, 2.8],
  [0.45, -1.7, 0.7],
  [-0.4, 0.75, 1.5],
];
const OTHERS: readonly (readonly [number, number, number])[] = [
  [0.4, 1.9, 0.2],
  [-2.25, -0.3, 1.2],
  [1.5, 1.2, 2.2],
  [0.25, 1.15, 0.9],
  [-0.65, -0.55, 0.3],
  [1.75, -1.6, 1.9],
  [-2.1, -1.5, 0.6],
  [1.1, 0.65, 0.1],
  [-1.5, -0.65, 2.7],
  [1.05, -2.1, 1.4],
  [-0.3, 2.25, 2.4],
  [-2.3, 0.45, 1.6],
];
export const HELD_ON = 2;
const FIRST = 3;
const ACID: readonly Vec[] = [
  [-2.35, 1.95],
  [-0.4, 1.65],
  [1.1, 1.7],
  [-0.15, 0.2],
  [-1.8, 0.1],
  [1.75, 0.35],
  [0.1, -1.0],
  [-1.3, -1.25],
  [1.5, -1.15],
  [-2.4, -0.95],
  [0.65, -2.35],
  [-1.6, -2.25],
  [0.85, 1.05],
  [-0.95, 0.05],
  [-2.05, -2.0],
  [1.9, 2.0],
  [1.75, -2.3],
  [-1.0, 2.35],
];

function jar({ step: t }: FermentBuild): Element[] {
  const n = saidAt(t);
  const take = 0.65 * eased(t, 0.15, 0.95) + 0.35 * eased(t, 1.1, 1.9);
  const sour = 0.5 * eased(t, 0.3, 1) + 0.5 * eased(t, 1, 1.9);
  const lost = eased(t, 1.1, 1.9);
  const makers = lerp(FIRST, MAKERS.length, take);
  const acid = Math.round(sour * ACID.length);
  const glass = through(
    [
      [-6.4, 2.1],
      [-6.42, 1.75],
      [-6.9, 1.3],
      [-7.0, 0.2],
      [-6.98, -1.6],
      [-6.85, -2.5],
      [-6.3, -2.74],
      [-5.2, -2.78],
      [-4.1, -2.74],
      [-3.55, -2.5],
      [-3.42, -1.6],
      [-3.4, 0.2],
      [-3.5, 1.3],
      [-3.98, 1.75],
      [-4.0, 2.1],
      [-5.2, 2.13],
    ],
    7,
    true,
  );
  const inJar = blob([-5.2, -0.72], 1.66, 1.88, {
    square: 5,
    seed: 1,
    wave: 0.008,
  });
  const lid = blob([-5.2, 2.2], 1.32, 0.19, { square: 6, wave: 0.004 });
  // Strips of leaf, each a wavy line laid across the jar.
  const shreds = Array.from({ length: 34 }, (_, i): Vec[] => {
    const [u, v] = [((i * 7) % 11) / 10, (i % 9) / 8];
    const [cx, cy] = [-6.3 + 2.2 * u, -2.3 + 3.05 * v];
    const turn = 0.9 * libm.sin(i * 2.4);
    return through(
      [-1, -0.4, 0.2, 1].map((s, j): Vec => [
        cx + 0.42 * s * libm.cos(turn) * (Math.abs(cx + 5.2) > 0.9 ? 0.6 : 1),
        cy + 0.24 * s * libm.sin(turn) + 0.07 * libm.sin(i + j * 1.8),
      ]),
      5,
    );
  });
  const pane = blob([-0.3, -0.03], 2.65, 2.72, {
    square: 5,
    seed: 3,
    wave: 0.006,
  });
  const pair = (
    [x, y, turn]: readonly [number, number, number],
    k: number,
  ): Vec[][] =>
    [-1, 1].map((s) =>
      blob(
        [
          x + 0.115 * s * k * libm.cos(turn),
          y + 0.115 * s * k * libm.sin(turn),
        ],
        0.135 * k,
        0.115 * k,
        { turn, seed: x },
      ),
    );
  const mine = MAKERS.flatMap((m, i) => {
    const k = clamp(makers - i);
    return k <= 0.02 ? [] : pair(m, 0.4 + 0.6 * k);
  });
  const rest = OTHERS.map(([x, y, turn], i) => ({
    i,
    k: i < HELD_ON ? 1 : clamp(1 - lost * 1.6 + 0.05 * i),
    shape:
      i % 3 === 0
        ? blob([x, y], 0.17, 0.165, { seed: i })
        : blob([x, y], 0.3, 0.1, { seed: i, turn, square: 3 }),
  })).filter(({ k }) => k > 0.02);
  return [
    ...titles("How a jar of cabbage turns sour and keeps", JAR_SAID[n]!),
    ...part("jar", [
      soft([glass], HUE.glass, { key: "glass", ...BEHIND }),
      soft([inJar], HUE.brine, { key: "brine", ...BEHIND }),
      strokes(shreds, HUE.leafEdge, 0.17, { key: "strips" }),
      strokes(shreds, HUE.leaf, 0.12, { key: "leaves" }),
      strokes([[...glass, glass[0]!]], HUE.glassEdge, 0.06, { key: "rim" }),
      soft([lid], HUE.tin, { key: "lid", ...BEHIND }),
      strokes([[...lid, lid[0]!]], HUE.tinEdge, 0.045, { key: "lidRim" }),
    ]),
    ...part("inJar", [
      soft([pane], HUE.brine, { key: "ground", ...BEHIND }),
      strokes([[...pane, pane[0]!]], HUE.leafEdge, 0.05, { key: "rim" }),
    ]),
    ...part(
      "others",
      rest.map(({ i, k, shape }) =>
        group({ key: `other${i}`, opacity: k }, [
          soft([shape], HUE.other, { key: "body", ...BEHIND }),
          strokes([[...shape, shape[0]!]], HUE.otherEdge, 0.03, {
            key: "rim",
          }),
        ]),
      ),
    ),
    ...part("makers", [
      soft(mine, HUE.maker, { key: "cells", ...BEHIND }),
      strokes(
        mine.map((m) => [...m, m[0]!]),
        HUE.makerEdge,
        0.025,
        { key: "rims" },
      ),
    ]),
    ...(acid === 0
      ? []
      : part("sourness", [
          dots(
            ACID.slice(0, acid).map(([x, y]) => [x, y, 0.07]),
            HUE.acid,
            { key: "dots", ...BEHIND },
          ),
        ])),
    ...keyed(
      [
        [HUE.maker, "lactic acid bacteria", true],
        [HUE.other, "other microbes", true],
        [HUE.acid, "lactic acid", acid > 0],
      ],
      [2.85, 2.35],
    ),
    ...small("note", JAR_NOTES[n]!, [2.85, 0.7]),
    ...small("jarSays", ["cabbage in its own juice"], [-5.2, -3.12], "center"),
    ...small("paneSays", ["a drop of it, enlarged"], [-0.3, -3.12], "center"),
    ...lit(
      "yogurt",
      comes(t, 2),
      small(
        "milk",
        [
          "Yogurt is soured like this too:",
          "acid that bacteria make from milk",
          "sugar joins milk's proteins in a gel.",
        ],
        [2.85, -2.25],
      ),
    ),
  ];
}

// ----- A working muscle -------------------------------------------------------------------------------------------

export const MUSCLE_SAID = [
  "Our muscles make lactate all the time, even with oxygen there, and far more in hard work.",
  "Lactate isn't waste. It goes out into the blood, and other parts of the body use it.",
  "And it isn't what makes muscles sore days later: two runs, compared in 1983.",
] as const;
/** What a run of each kind did: Schwane and others 1983. */
export const RUNS = [
  { key: "level", name: "a level run", acid: true, sore: false },
  { key: "downhill", name: "a downhill run", acid: false, sore: true },
] as const;
const HEART = through(
  [
    [0, -0.5],
    [-0.34, -0.2],
    [-0.46, 0.14],
    [-0.3, 0.36],
    [-0.06, 0.32],
    [0.14, 0.4],
    [0.38, 0.28],
    [0.44, 0.02],
    [0.28, -0.26],
  ],
  7,
  true,
);
const LIVER = through(
  [
    [-0.62, 0.1],
    [-0.52, 0.3],
    [-0.1, 0.36],
    [0.36, 0.28],
    [0.6, 0.24],
    [0.66, 0.12],
    [0.4, -0.02],
    [0.06, -0.14],
    [-0.24, -0.32],
    [-0.52, -0.26],
  ],
  7,
  true,
);
const moved = (l: readonly Vec[], [x, y]: Vec, k = 1): Vec[] =>
  l.map(([a, b]) => [x + a * k, y + b * k]);
const shape = (
  key: string,
  loop_: readonly Vec[],
  fill: string,
  edge: string,
): Element[] =>
  part(key, [
    soft([[...loop_]], fill, { key: "body", ...BEHIND }),
    strokes([[...loop_, loop_[0]!]], edge, 0.04, { key: "rim" }),
  ]);
/** Three carbons to a dot would be too small here, so a lactate is one dot. */
const IN_MUSCLE: readonly Vec[] = [
  [-6.75, 1.95],
  [-6.2, 1.55],
  [-5.85, 2.15],
  [-5.3, 1.7],
  [-4.9, 2.2],
  [-4.4, 1.6],
  [-4.05, 2.05],
  [-6.5, 1.25],
  [-5.6, 1.3],
  [-4.75, 1.3],
];
const VESSEL_Y = 0.35;
const TAKERS = [
  {
    key: "heartUses",
    x: -2.6,
    text: -1.95,
    says: ["the heart", "burns it for energy"],
    shape: HEART,
    fill: HUE.heart,
    edge: HUE.heartEdge,
  },
  {
    key: "restUses",
    x: 1.35,
    text: 2.25,
    says: ["other muscles", "burn it too"],
    shape: blob([0, 0], 0.66, 0.3, { seed: 2, wave: 0.02 }),
    fill: HUE.muscle,
    edge: HUE.muscleEdge,
  },
  {
    key: "liverUses",
    x: 4.75,
    text: 5.6,
    says: ["the liver makes it", "back into glucose"],
    shape: LIVER,
    fill: HUE.liver,
    edge: HUE.liverEdge,
  },
] as const;

/** How a muscle makes it, in the carbons of one glucose. */
function sugarToLactate(): Element[] {
  const y = -2.0;
  const at = [-6.3, -1.9, 2.5] as const;
  return [
    ...chains(
      [
        { at: [at[0], y], n: 6 },
        ...at.slice(1).flatMap((x) => [
          { at: [x, y + 0.17] as Vec, n: 3 },
          { at: [x, y - 0.17] as Vec, n: 3 },
        ]),
      ],
      1.5,
    ),
    arrow("line", [
      [-5.5, y],
      [-2.5, y],
    ]),
    arrow("next", [
      [-1.3, y],
      [1.9, y],
    ]),
    ...small("first", ["glycolysis: 2 ATP"], [-4.0, y + 0.2], "center", 0.24),
    ...small("then", ["NAD+ comes back"], [0.3, y + 0.2], "center", 0.24),
    ...["glucose", "2 pyruvate", "2 lactate"].map((s, i) =>
      word(`name${i}`, s, [at[i]!, y - 0.62], 0.25, "center", HUE.said),
    ),
  ];
}

function muscle({ step: t }: FermentBuild): Element[] {
  const n = saidAt(t);
  const out = eased(t, 0.15, 0.95);
  const fiber = blob([-5.4, 1.95], 1.85, 0.68, {
    square: 3.4,
    seed: 1,
    wave: 0.01,
  });
  const bands = Array.from({ length: 13 }, (_, i): Vec[] => {
    const x = -6.9 + i * 0.25;
    const tall = 0.6 * Math.sqrt(1 - libm.pow(Math.abs((x + 5.4) / 1.85), 3.4));
    return [
      [x, 1.95 - tall],
      [x + 0.03, 1.95],
      [x, 1.95 + tall],
    ];
  });
  const edge = (y: number, seed: number): Vec[] =>
    Array.from({ length: 41 }, (_, i): Vec => {
      const x = lerp(-7.3, 7.3, i / 40);
      return [x, y + 0.03 * libm.sin(x * 1.3 + seed)];
    });
  const [low, high] = [edge(VESSEL_Y - 0.3, 0), edge(VESSEL_Y + 0.3, 2)];
  const travel = Array.from({ length: 12 }, (_, i): Vec => {
    const x = -4.2 + i * 0.95;
    return [x, VESSEL_Y + 0.1 * libm.sin(i * 2.1)];
  }).filter(([x]) => x < -4.2 + 10.6 * out);
  // The way a muscle makes it is gone before the two runs come.
  const runs = clamp((t - 1.35) * 2.5);
  return [
    ...titles("Lactate in a working muscle", MUSCLE_SAID[n]!),
    ...part("workingMuscle", [
      soft([fiber], HUE.muscle, { key: "body", ...BEHIND }),
      strokes(bands, HUE.muscleEdge, 0.03, { key: "bands", opacity: 0.55 }),
      strokes([[...fiber, fiber[0]!]], HUE.muscleEdge, 0.05, { key: "rim" }),
    ]),
    ...part("bloodstream", [
      soft([[...low, ...high.toReversed()]], HUE.blood, {
        key: "body",
        ...BEHIND,
      }),
      strokes([low, high], HUE.bloodEdge, 0.05, { key: "rim" }),
    ]),
    ...part("lactates", [
      dots(
        [
          ...IN_MUSCLE.map(
            ([x, y]) => [x, y + 0.23 - 0.18 * (y - 1.72), 0.08] as const,
          ),
          ...travel.map(([x, y]) => [x, y, 0.08] as const),
        ],
        HUE.acid,
        { key: "dots", ...BEHIND },
      ),
    ]),
    ...lit("leaves", out * 2, [
      arrow(
        "line",
        [
          [-4.6, 1.22],
          [-4.6, 0.76],
        ],
        HUE.acid,
      ),
    ]),
    ...small("muscleSays", ["a working muscle fiber"], [-5.4, 2.82], "center"),
    ...TAKERS.flatMap(({ key, x, text, says, shape: s, fill, edge: e }, i) => {
      const k = clamp((out - 0.3 - 0.2 * i) * 4);
      return lit(key, k, [
        ...shape("organ", moved(s, [x, 1.75], 1.1), fill, e),
        arrow(
          "line",
          [
            [x, 0.74],
            [x, 1.1],
          ],
          HUE.acid,
        ),
        ...small("says", says, [text, 1.8], "left", 0.24),
      ]);
    }),
    ...small(
      "muscleNote",
      [
        [
          "Orange dots are lactate. Why hard work makes so much is still debated. In a study of six trained people it went by",
          "how hard the muscle worked, and not by how little oxygen its cells had.",
        ],
        [
          "In hard exercise the hearts of 13 healthy men took up enough lactate to cover most of what a heart burns.",
        ],
        [],
      ][n]!,
      [-7.4, -0.45],
      "left",
      0.25,
    ),
    ...lit("made", 1 - (t - 1) * 4, sugarToLactate()),
    ...(runs <= 0.01
      ? []
      : part(
          "twoRuns",
          [
            ...RUNS.flatMap(({ key, name, acid, sore }, i) => {
              const x = i === 0 ? -7.4 : 0.2;
              const [a, b] = i === 0 ? [-2.25, -2.25] : [-1.7, -2.8];
              const foot: Vec = [x + 1.4, (a + b) / 2 + 0.02];
              const tilt = libm.atan2(b - a, 2.8);
              const at = ([u, v]: Vec): Vec => [
                foot[0] + u * libm.cos(tilt) - v * libm.sin(tilt),
                foot[1] + u * libm.sin(tilt) + v * libm.cos(tilt),
              ];
              const shoe = through(
                [
                  [-0.6, 0.1],
                  [-0.64, 0.5],
                  [-0.42, 0.6],
                  [-0.2, 0.46],
                  [0.12, 0.38],
                  [0.5, 0.28],
                  [0.62, 0.14],
                  [0.4, 0.08],
                  [0, 0.08],
                ],
                6,
                true,
              ).map(at);
              const row = (
                r: number,
                says: string,
                yes: boolean,
              ): Element[] => [
                ...small(`asked${r}`, [says], [x + 3.05, -1.5 - r * 0.6]),
                word(
                  `answer${r}`,
                  yes ? "yes" : "no",
                  [x + 6.75, -1.5 - r * 0.6],
                  0.3,
                  "right",
                  yes ? HUE.stop : HUE.maker,
                ),
              ];
              return [
                group({ key }, [
                  ...small("name", [name], [x, -0.75], "left", 0.3),
                  strokes(
                    [
                      [
                        [x, a],
                        [x + 2.8, b],
                      ],
                    ],
                    HUE.ground,
                    0.09,
                    { key: "ground" },
                  ),
                  soft([shoe], HUE.shoe, { key: "shoe", ...BEHIND }),
                  strokes(
                    [
                      (
                        [
                          [-0.6, 0.1],
                          [0, 0.08],
                          [0.58, 0.12],
                        ] as Vec[]
                      ).map(at),
                    ],
                    HUE.sole,
                    0.07,
                    { key: "sole" },
                  ),
                  ...row(0, "lactic acid up in blood?", acid),
                  ...row(1, "sore over the next days?", sore),
                ]),
              ];
            }),
            ...small(
              "cause",
              [
                "What does make them sore isn't settled. Small tears in the muscle, and the body's answer to them, are likely part of it.",
              ],
              [-7.4, -3.15],
              "left",
              0.24,
            ),
          ],
          runs,
        )),
  ];
}

// ----- Yeast with oxygen ------------------------------------------------------------------------------------------

export const OXYGEN_SAID = [
  "Yeast with a little sugar, and oxygen. It burns the sugar all the way.",
  "Give it plenty of sugar, and it ferments as well, with the same oxygen there.",
  "When the sugar has run out, it burns the ethanol it made. That does take oxygen.",
] as const;
const FEW: readonly Vec[] = [
  [-3.1, 0.9],
  [-2.85, -0.4],
];
const PLENTY: readonly Vec[] = Array.from({ length: 18 }, (_, i): Vec => [
  -3.3 + 0.36 * (i % 3) + (Math.floor(i / 3) % 2) * 0.12,
  1.4 - 0.42 * Math.floor(i / 3),
]);
const AIR: readonly Vec[] = [
  [-1.75, 1.75],
  [-0.6, 1.95],
  [0.55, 1.75],
];

function yeastPanel(
  key: string,
  x: number,
  t: number,
  plenty: boolean,
): Element {
  const eaten = plenty ? eased(t, 1.1, 1.6) : 0;
  const later = plenty && eaten > 0.98;
  const sugar = (plenty ? PLENTY : FEW)
    .slice(0, Math.round((plenty ? PLENTY.length : FEW.length) * (1 - eaten)))
    .map(([a, b]): [number, number, number] => [x + a, b, 0.11]);
  const body = blob([x - 0.6, 0.1], 1.2, 1.0, { seed: plenty ? 1 : 4 });
  const bud = blob([x + 0.35, 0.95], 0.46, 0.4, { seed: 2 });
  const spirit: [number, number, number][] = Array.from(
    { length: later ? 3 : 6 },
    (_, i) => [
      x + 2.35 + 0.32 * (i % 3),
      -0.75 - 0.32 * Math.floor(i / 3),
      0.1,
    ],
  );
  return group({ key }, [
    ...small(
      "head",
      [
        !plenty
          ? "a little sugar, with oxygen"
          : !later
            ? "plenty of sugar, with oxygen"
            : "later: no sugar left, with oxygen",
      ],
      [x - 0.2, 2.62],
      "center",
      0.3,
    ),
    ...part("yeastCell", [
      soft([bud], HUE.yeast, { key: "budding", ...BEHIND }),
      strokes([[...bud, bud[0]!]], HUE.yeastEdge, 0.045, { key: "budRim" }),
      soft([body], HUE.yeast, { key: "body", ...BEHIND }),
      strokes([[...body, body[0]!]], HUE.yeastEdge, 0.045, { key: "rim" }),
    ]),
    ...(sugar.length === 0
      ? []
      : part("sugar", [dots(sugar, HUE.sugar, { key: "dots", ...BEHIND })])),
    ...part("air", [
      dots(
        AIR.flatMap(([a, b]): [number, number, number][] => [
          [x + a - 0.08, b, 0.1],
          [x + a + 0.08, b, 0.1],
        ]),
        HUE.oxygen,
        { key: "dots", ...BEHIND },
      ),
    ]),
    ...small("airSays", ["oxygen"], [x + 0.85, 1.75], "left", 0.24),
    ...(sugar.length === 0
      ? []
      : small("sugarSays", ["sugar"], [x - 2.9, -1.25], "center", 0.24)),
    ...lit("sugarIn", 1 - eaten * 1.2, [
      arrow(
        "line",
        [
          [x - 2.25, 0.1],
          [x - 1.45, 0.1],
        ],
        HUE.sugar,
      ),
    ]),
    ...part("respires", [
      arrow(
        "line",
        [
          [x + 0.68, 0.3],
          [x + 1.95, 0.3],
        ],
        HUE.gas,
        0.07,
      ),
      ...small("says", ["CO2, water"], [x + 2.1, 0.3], "left", 0.24),
      ...on("inside", ["respires"], [x - 0.6, 0.35], "center"),
    ]),
    ...(plenty
      ? part("ferments", [
          ...lit("out", later ? 0 : 1, [
            arrow(
              "line",
              [
                [x + 0.4, -0.75],
                [x + 1.95, -0.75],
              ],
              HUE.ethanol,
              0.07,
            ),
            ...on("inside", ["and ferments"], [x - 0.6, -0.15], "center"),
          ]),
          ...lit("back", later ? 1 : 0, [
            arrow(
              "line",
              [
                [x + 1.95, -0.75],
                [x + 0.4, -0.75],
              ],
              HUE.ethanol,
              0.07,
            ),
            ...on("inside", ["the ethanol"], [x - 0.6, -0.05], "center"),
          ]),
          dots(spirit, HUE.ethanol, { key: "spirit", ...BEHIND }),
          ...small(
            "spiritSays",
            ["ethanol"],
            [x + 2.65, -1.45],
            "center",
            0.24,
          ),
        ])
      : []),
  ]);
}
function oxygen({ step: t }: FermentBuild): Element[] {
  const n = saidAt(t);
  return [
    ...titles("Yeast can ferment with oxygen around", OXYGEN_SAID[n]!),
    yeastPanel("littleSugar", -3.85, 0, false),
    ...lit("second", comes(t, 1), [yeastPanel("plentySugar", 3.85, t, true)]),
    ...small(
      "littleNote",
      [
        "It gets about 18 ATP from each glucose",
        "this way, and makes no ethanol.",
      ],
      [-7.0, -1.95],
    ),
    ...lit("plentyNote", comes(t, 1), [
      ...small(
        "says",
        n < 2
          ? [
              "Only 2 ATP from each glucose fermented.",
              "Why yeast does it is debated. One idea:",
              "it gets its ATP faster this way.",
            ]
          : [
              "So the energy left in the ethanol",
              "isn't lost to the yeast, so long as",
              "there is oxygen.",
            ],
        [0.75, -1.95],
      ),
    ]),
    ...lit(
      "name",
      comes(t, 1),
      small(
        "called",
        [
          "Fermenting with oxygen there is called the Crabtree effect. Not every yeast does it.",
        ],
        [0, -3.2],
        "center",
      ),
    ),
  ];
}

// ----- The component ----------------------------------------------------------------------------------------------

const VIEW: Readonly<
  Record<FermentView, (b: FermentBuild) => readonly Element[]>
> = { loop, kinds, beside, dough, jar, muscle, oxygen };
const SILHOUETTE: Readonly<Record<FermentView, readonly string[]>> = {
  loop: ["cell"],
  kinds: ["toEthanol", "toLactate"],
  beside: ["noChain", "withOxygen", "otherTaker"],
  dough: ["loaf", "tin", "inDough"],
  jar: ["jar", "inJar"],
  muscle: ["workingMuscle", "bloodstream"],
  oxygen: ["littleSugar", "second"],
};
const INKED = [
  "carbons",
  "disc",
  "coins",
  "bar",
  "links",
  "air",
  "bodyCells",
  "budCells",
  "body",
  "dots",
  "brine",
] as const;
export const drawFermentation = (b: FermentBuild): Element[] => [
  group(
    { key: "ferment", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SILHOUETTE[b.shows], INKED),
  ),
];
export const FERMENT_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function fermentAnchors(b: FermentBuild): Record<string, Vec> {
  const { step: t } = b;
  switch (b.shows) {
    case "loop":
      return {
        cell: [-2.6, 2.6],
        carriers: carrierAt(t, 0),
        split: [-2.6, LANE.top],
        ...(counted(t).atp > 0 ? { atpMade: [4.75, 2.38] as Vec } : {}),
        ...(t > 2.3 ? { handOver: [-2.6, LANE.low] as Vec } : {}),
      };
    case "kinds":
      return { toEthanol: [-3.75, 2.05], toLactate: [3.75, 2.05] };
    case "beside":
      return {
        noChain: [-7.1, ROW[0] + 0.1],
        ...(t > 0.3 ? { withOxygen: [-7.1, ROW[1] + 0.1] as Vec } : {}),
        ...(t > 1.3 ? { otherTaker: [-7.1, ROW[2] + 0.1] as Vec } : {}),
      };
    case "dough":
      return {
        loaf: [-5.3, lerp(-1.7, -0.1, swollen(t))],
        bubbles: [BUBBLES[2]![0], BUBBLES[2]![1]],
        yeasts: [YEASTS[0]![0], YEASTS[0]![1]],
      };
    case "jar":
      return {
        jar: [-5.2, 0],
        makers: [MAKERS[0]![0], MAKERS[0]![1]],
        others: [OTHERS[0]![0], OTHERS[0]![1]],
      };
    case "muscle":
      return {
        workingMuscle: [-5.4, 1.95],
        bloodstream: [1, VESSEL_Y],
        ...(t > 1.3 ? { twoRuns: [-6, -2] as Vec } : {}),
      };
    default:
      return {
        littleSugar: [-4.45, 0.1],
        ...(t > 0.3 ? { plentySugar: [3.25, 0.1] as Vec } : {}),
      };
  }
}

const IN = (view: string): string => `is drawn with "shows": "${view}"`;
const DRAWN: Readonly<Record<string, string>> = {
  cell: `${IN("loop")}, the default`,
  split: `${IN("loop")}, the default`,
  carriers: `${IN("loop")}, the default`,
  atpMade: `${IN("loop")}, the default, from step 1`,
  handOver: `${IN("loop")}, the default, from step 3`,
  toEthanol: IN("kinds"),
  toLactate: IN("kinds"),
  noChain: IN("beside"),
  withOxygen: `${IN("beside")} from step 1`,
  otherTaker: `${IN("beside")} at step 2`,
  loaf: IN("dough"),
  inDough: IN("dough"),
  bubbles: IN("dough"),
  yeasts: IN("dough"),
  drivenOff: `${IN("dough")} from step 1`,
  jar: IN("jar"),
  makers: IN("jar"),
  others: IN("jar"),
  sourness: `${IN("jar")} from step 1`,
  workingMuscle: IN("muscle"),
  bloodstream: IN("muscle"),
  lactates: IN("muscle"),
  twoRuns: `${IN("muscle")} at step 2`,
  littleSugar: IN("oxygen"),
  plentySugar: `${IN("oxygen")} from step 1`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "loop" what it is for: NAD+ back, so glycolysis goes on; "kinds" to ethanol and CO2 or to lactate, carbons counted; "beside" its ATP beside respiration's, with oxygen and without; "dough" why it rises; "jar" cabbage turning sour; "muscle" where lactate goes, and soreness; "oxygen" yeast that ferments with oxygen there. */
  shows: z.enum(FERMENT_VIEWS).default("loop"),
  /** "loop": 0 before, 1 one glucose split, 2 stopped with no NAD+, 3 pyruvate takes the electrons, 4 on again. "kinds": 0 glucose, 1 pyruvate, 2 carbon dioxide off, 3 the end. "beside": 0 fermentation, 1 respiration with oxygen, 2 anaerobic respiration. "dough": 0 mixed, 1 gas, 2 risen, 3 baked. "jar": 0 packed, 1 souring, 2 sour. "muscle": 0 made, 1 used, 2 not what makes it sore. "oxygen": 0 little sugar, 1 plenty, 2 run out. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): FermentBuild {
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

export const Fermentation = component({
  describe:
    "Fermentation: how it gives a cell its NAD+ back, its two best-known kinds with every carbon counted, its ATP beside respiration's, and dough, sauerkraut, muscle and yeast.",
  props,
  presets: "asset",
  render: (p: Props) => drawFermentation(buildOf(p)),
  anchors: (p: Props) => fermentAnchors(buildOf(p)),
  bounds: () => FERMENT_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(
      drawFermentation(buildOf({ ...p, outline: undefined })),
    );
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
