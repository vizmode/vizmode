/**
 * How gluconeogenesis differs from glycolysis (notebooks/assets.md,
 * "Gluconeogenesis and glycolysis"): the two in one picture, sharing seven
 * steps and parting at three; how a cell keeps one down while the other is
 * up; sugar sent around between a muscle and the liver; and what new sugar
 * is made from.
 *
 * Both ways are one table of steps (`GLYCOLYSIS`, `GLUCONEOGENESIS`), each
 * saying what it takes and gives. What is drawn, what is counted and what
 * is said all come of it (`after`, `ledger`), so carbon, phosphate, ATP,
 * GTP and NADH add up at every step.
 */

import { lined, part } from "./cell-draw.ts";
import { TAU, dots, facets, hoops, spoke } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import { eased } from "./photosynthesis.ts";
import { HUES as CELL } from "./respiration.ts";
import { drawnKeys } from "./unseen.ts";

export const SUGAR_VIEWS = ["paths", "switch", "cori", "from"] as const;
export type SugarView = (typeof SUGAR_VIEWS)[number];
export const WAYS = ["both", "glycolysis", "gluconeogenesis"] as const;
export type Way = (typeof WAYS)[number];
type One = Exclude<Way, "both">;

export interface SugarBuild {
  readonly shows: SugarView;
  readonly way: Way;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- The chemistry ----------------------------------------------------------------------------------------------

/** What is there at one place on the way: chains of so many carbons, and so many phosphates on each. */
export interface Place {
  readonly name: string;
  readonly chains: readonly number[];
  readonly phosphates: number;
  /** Its one phosphate is on the middle carbon, and not on an end. */
  readonly middle?: true;
}
const one = (name: string, phosphates: number): Place => ({
  name,
  chains: [6],
  phosphates,
});
const two = (name: string, phosphates: number): Place => ({
  name,
  chains: [3, 3],
  phosphates,
});
/** From glucose to pyruvate. */
export const PLACES: readonly Place[] = [
  one("glucose", 0),
  one("glucose 6-phosphate", 1),
  one("fructose 6-phosphate", 1),
  one("fructose 1,6-bisphosphate", 2),
  two("DHAP, glyceraldehyde 3-P", 1),
  two("glyceraldehyde 3-phosphate", 1),
  two("1,3-bisphosphoglycerate", 2),
  two("3-phosphoglycerate", 1),
  { ...two("2-phosphoglycerate", 1), middle: true },
  { ...two("phosphoenolpyruvate (PEP)", 1), middle: true },
  two("pyruvate", 0),
];
/** On the way back only, between pyruvate and PEP. */
export const OXALOACETATE: Place = {
  name: "oxaloacetate",
  chains: [4, 4],
  phosphates: 0,
};

export const carbons = (p: Place): number =>
  p.chains.reduce((a, b) => a + b, 0);
export const phosphates = (p: Place): number => p.chains.length * p.phosphates;

/** What a cell has more of after a step, for one glucose; less where it is below 0. */
export interface Change {
  readonly atp: number;
  readonly gtp: number;
  readonly nadh: number;
  /** Phosphate by itself. */
  readonly pi: number;
  readonly co2: number;
}
export interface Step extends Partial<Change> {
  readonly enzyme: string;
  /** The places it goes from and to, which is itself for oxaloacetate's. */
  readonly to: Place;
  /** The steps that the other way hasn't got. */
  readonly own?: true;
  readonly says: string;
}
const at = (i: number): Place => PLACES[i]!;
/** Energy let out by each step of glycolysis in a cell, in kJ for a mole of the reaction: Judge and Dodd 2020, table 1. */
export const LET_OUT = [
  33.5, 2.5, 22.2, 1.3, -2.5, 1.7, -1.3, -0.8, 3.3, 16.7,
] as const;

/** The most that a shared step lets out or takes in. */
export const NEAR = Math.max(
  ...LET_OUT.filter((_, i) => ![0, 2, 9].includes(i)).map(Math.abs),
);

export const GLYCOLYSIS: readonly Step[] = [
  {
    enzyme: "hexokinase",
    to: at(1),
    own: true,
    atp: -1,
    says: "Hexokinase puts a phosphate from ATP on glucose. In the liver it is glucokinase.",
  },
  {
    enzyme: "glucose 6-phosphate isomerase",
    to: at(2),
    says: "An isomerase turns it into the sugar fructose, with its phosphate.",
  },
  {
    enzyme: "phosphofructokinase-1",
    to: at(3),
    own: true,
    atp: -1,
    says: "Phosphofructokinase-1 adds a second phosphate, from another ATP.",
  },
  {
    enzyme: "aldolase",
    to: at(4),
    says: "Aldolase splits the six carbons into three and three.",
  },
  {
    enzyme: "triose phosphate isomerase",
    to: at(5),
    says: "An isomerase makes the two halves alike.",
  },
  {
    enzyme: "glyceraldehyde 3-phosphate dehydrogenase",
    to: at(6),
    nadh: 2,
    pi: -2,
    says: "Each half takes on a phosphate from the cell, and gives electrons to make NADH.",
  },
  {
    enzyme: "phosphoglycerate kinase",
    to: at(7),
    atp: 2,
    says: "Each half hands a phosphate over, which makes ATP.",
  },
  {
    enzyme: "phosphoglycerate mutase",
    to: at(8),
    says: "A mutase moves the phosphate that is left along by one carbon.",
  },
  {
    enzyme: "enolase",
    to: at(9),
    says: "Enolase takes a water off each half, which leaves PEP.",
  },
  {
    enzyme: "pyruvate kinase",
    to: at(10),
    own: true,
    atp: 2,
    says: "Pyruvate kinase hands over the last phosphates, which makes ATP, and leaves pyruvate.",
  },
];
export const GLUCONEOGENESIS: readonly Step[] = [
  {
    enzyme: "pyruvate carboxylase",
    to: OXALOACETATE,
    own: true,
    atp: -2,
    pi: 2,
    co2: -2,
    says: "In a mitochondrion, pyruvate carboxylase spends ATP to add a carbon to each pyruvate.",
  },
  {
    enzyme: "PEPCK",
    to: at(9),
    own: true,
    gtp: -2,
    co2: 2,
    says: "PEPCK takes that carbon off again and spends GTP, which leaves PEP.",
  },
  {
    enzyme: "enolase",
    to: at(8),
    says: "Back along the shared steps: enolase puts a water on.",
  },
  {
    enzyme: "phosphoglycerate mutase",
    to: at(7),
    says: "The same mutase moves the phosphate back by one carbon.",
  },
  {
    enzyme: "phosphoglycerate kinase",
    to: at(6),
    atp: -2,
    says: "The same kinase, run back, spends ATP where glycolysis made it.",
  },
  {
    enzyme: "glyceraldehyde 3-phosphate dehydrogenase",
    to: at(5),
    nadh: -2,
    pi: 2,
    says: "The same enzyme, run back, uses up NADH and lets phosphate go.",
  },
  {
    enzyme: "triose phosphate isomerase",
    to: at(4),
    says: "The same isomerase turns one of the halves into the other kind.",
  },
  {
    enzyme: "aldolase",
    to: at(3),
    says: "Aldolase joins three carbons and three into six.",
  },
  {
    enzyme: "fructose 1,6-bisphosphatase",
    to: at(2),
    own: true,
    pi: 1,
    says: "Fructose 1,6-bisphosphatase cuts a phosphate off with water. No ATP comes back.",
  },
  {
    enzyme: "glucose 6-phosphate isomerase",
    to: at(1),
    says: "The same isomerase turns the fructose back into glucose, with its phosphate.",
  },
  {
    enzyme: "glucose 6-phosphatase",
    to: at(0),
    own: true,
    pi: 1,
    says: "Glucose 6-phosphatase cuts the last phosphate off, and glucose can leave the cell.",
  },
];
export const STEPS: Readonly<Record<One, readonly Step[]>> = {
  glycolysis: GLYCOLYSIS,
  gluconeogenesis: GLUCONEOGENESIS,
};
const KINDS = ["atp", "gtp", "nadh", "pi", "co2"] as const;

/** Where a way is after so many of its steps. */
export const after = (way: One, n: number): Place =>
  n <= 0
    ? at(way === "glycolysis" ? 0 : PLACES.length - 1)
    : STEPS[way][Math.min(n, STEPS[way].length) - 1]!.to;
/** What has been spent and made by then, each kind apart. */
export interface Ledger {
  readonly spent: Change;
  readonly made: Change;
  readonly net: Change;
}
export function ledger(way: One, n: number): Ledger {
  const spent = { atp: 0, gtp: 0, nadh: 0, pi: 0, co2: 0 };
  const made = { ...spent };
  const net = { ...spent };
  for (const s of STEPS[way].slice(0, n)) {
    for (const k of KINDS) {
      const d = s[k] ?? 0;
      net[k] += d;
      if (d < 0) {
        spent[k] -= d;
      } else {
        made[k] += d;
      }
    }
  }
  return { spent, made, net };
}
export const WHOLE = {
  glycolysis: ledger("glycolysis", GLYCOLYSIS.length),
  gluconeogenesis: ledger("gluconeogenesis", GLUCONEOGENESIS.length),
} as const;
/** ATP and GTP together: a GTP is worth an ATP. */
export const worth = (c: Change): number => c.atp + c.gtp;

/** The last step of each view, which is where it is drawn unless told. */
export const lastOf = (b: Pick<SugarBuild, "shows" | "way">): number =>
  b.shows === "paths"
    ? b.way === "both"
      ? 4
      : STEPS[b.way].length
    : { switch: 2, cori: 4, from: 3 }[b.shows];

// ----- Colors and words -------------------------------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  glycolysis: "#d1502f",
  gluconeogenesis: "#3a82c9",
  carbon: CELL.carbon,
  phosphate: "#e0781e",
  atp: CELL.atp,
  atpEdge: "#9a6d00",
  gtp: "#a5cf5b",
  gtpEdge: "#54791b",
  nadh: CELL.nadh,
  nadhEdge: "#5f3d92",
  /** Energy let out, as in the drawing of ATP. */
  fall: "#1f9d6b",
  strip: "#f4efe4",
  shared: "#d3dbe6",
  mitochondrion: "#f1d3b4",
  mitoEdge: "#b9794a",
  // The organs and the hormones, as in the drawing of blood sugar.
  liver: "#a4513d",
  muscle: "#c9564f",
  blood: "#f8ddd8",
  wall: "#c4424c",
  insulin: "#a92f80",
  glucagon: "#1c7192",
  lever: "#7a5aa8",
  bond: "#8b8b8b",
} as const;
const BEHIND = { container: false } as const;
const PALE = "#fff8ef";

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
  size = 0.24,
  fill: string = HUE.said,
): Element[] =>
  says.map((s, i) =>
    word(`${key}${i}`, s, [x, y - i * size * 1.42], size, align, fill),
  );
const saidAt = (step: number): number => Math.ceil(step - 1e-6);
/** How many steps are done, a step counting once it is half through. */
export const done = (step: number): number => Math.floor(step + 0.5);

const way = (
  key: string,
  pts: readonly Vec[],
  stroke: string,
  width: number,
  headed = true,
): Element => {
  const [a, b] = [pts.at(-2)!, pts.at(-1)!];
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const d = Math.hypot(dx, dy) || 1;
  const head = 0.09 + width * 0.9;
  const [u, v] = [(dx / d) * head, (dy / d) * head];
  return lines(
    [
      pts,
      ...(headed
        ? [
            [
              [b[0] - u - v * 0.75, b[1] - v + u * 0.75],
              b,
              [b[0] - u + v * 0.75, b[1] - v - u * 0.75],
            ] as Vec[],
          ]
        : []),
    ],
    width,
    { key, stroke },
  );
};

type Kind = "atp" | "gtp" | "nadh";
const EDGE = {
  atp: HUE.atpEdge,
  gtp: HUE.gtpEdge,
  nadh: HUE.nadhEdge,
} as const;
const R = 0.1;
/** So many of one carrier, in a row. */
const coins = (kind: Kind, n: number, [x, y]: Vec, r = R): Element[] => {
  const all = Array.from({ length: n }, (_, i): [number, number, number] => [
    x + i * r * 2.5,
    y,
    r,
  ]);
  return part(`${kind}Coins`, [
    ...(n === 0
      ? []
      : [
          dots(all, HUE[kind], { key: "face", ...BEHIND }),
          hoops(all, EDGE[kind], 0.02),
        ]),
  ]);
};

// ----- Molecules, by their carbons and phosphates ---------------------------------------------------------------------

const BEAD = { r: 0.058, gap: 0.128, chain: 0.24 } as const;
/** How wide a place's chains are, side by side. */
export const wide = (p: Place): number =>
  p.chains.reduce((n, c) => n + (c - 1) * BEAD.gap, 0) +
  (p.chains.length - 1) * BEAD.chain * 1.4;
/** The chains of a place in a row from a point, a phosphate on one end or on both. */
function molecule(p: Place, [x, y]: Vec, k = 1): Element[] {
  const carbon: [number, number, number][] = [];
  const phosphate: [number, number, number][] = [];
  const bonds: Vec[][] = [];
  let from = x;
  for (const n of p.chains) {
    const to = from + (n - 1) * BEAD.gap * k;
    bonds.push([
      [from, y],
      [to, y],
    ]);
    for (let i = 0; i < n; i++) {
      carbon.push([from + i * BEAD.gap * k, y, BEAD.r * k]);
    }
    const ends: Vec[] = [
      [p.middle === true ? to - BEAD.gap * k : to, y],
      [from, y],
    ];
    for (const [px, py] of ends.slice(0, p.phosphates)) {
      bonds.push([
        [px, py],
        [px, py + 0.11 * k],
      ]);
      phosphate.push([px, py + 0.115 * k, 0.045 * k]);
    }
    from = to + BEAD.chain * 1.4 * k;
  }
  return [
    lines(bonds, 0.03 * k, { key: "bonds", stroke: HUE.bond }),
    dots(carbon, HUE.carbon, { key: "carbons", ...BEHIND }),
    ...(phosphate.length === 0
      ? []
      : [dots(phosphate, HUE.phosphate, { key: "phosphates", ...BEHIND })]),
  ];
}

// ----- The two ways ---------------------------------------------------------------------------------------------------

/** How high each place is drawn. */
export const HIGH = [
  2.5, 1.78, 1.42, 0.7, 0.34, -0.02, -0.38, -0.74, -1.1, -1.46, -2.34,
] as const;
const SIDE = 2.2;
const HALF = 2.42;
const OUT = 0.42;
/** The runs of places that shared steps join. */
const BANDS = [
  [1, 2],
  [3, 9],
] as const;
/** Round a gap: out of the strip's side, along, and in again. */
const round = (sign: 1 | -1, from: number, to: number): Vec[] => {
  const x = sign * HALF;
  return [
    [x, from],
    [x + sign * OUT, from],
    [x + sign * OUT, to],
    [x + sign * 0.03, to],
  ];
};
const GAPS = [
  [0, 1],
  [2, 3],
  [9, 10],
] as const;
const between = (i: number, j: number): number => (HIGH[i]! + HIGH[j]!) / 2;

/** How bright something is that comes with so much of a step. */
const lit = (k: number): number => 0.25 + 0.75 * clamp(k);
/** How high a place is, or a point on the way between two. */
const highAt = (p: number): number => {
  const i = Math.max(0, Math.min(HIGH.length - 2, Math.floor(p)));
  return lerp(HIGH[i]!, HIGH[i + 1]!, p - i);
};
/** The line through shared steps from one place to another: pale, and full as far as it has come. */
const through = (
  x: number,
  from: number,
  to: number,
  here: number,
  stroke: string,
): Element[] => {
  const down = Math.sign(to - from);
  const ends = (p: number): number =>
    p === from || p === to
      ? highAt(p) + (p === from ? -down : down) * -0.1
      : highAt(p);
  const line = (key: string, p: number): Element =>
    way(
      key,
      [
        [x, ends(from)],
        [x, ends(p)],
      ],
      stroke,
      0.055,
    );
  const come = (here - from) * down;
  return [
    ...(come >= Math.abs(to - from)
      ? []
      : [group({ key: "toCome", opacity: 0.25 }, [line("line", to)])]),
    ...(come <= 0.05
      ? []
      : [line("line", down * Math.min(down * here, down * to))]),
  ];
};

/** The way down: its line and, where it goes by itself, its enzymes. */
function wayDown(reach: number, named_: number, let_: number): Element[] {
  return [
    ...part("glycolysis", [
      ...BANDS.map(([a, z]) =>
        group(
          { key: `shared${a}` },
          through(-SIDE, a, z, reach, HUE.glycolysis),
        ),
      ),
      ...GAPS.map(([a, z]) =>
        group({ key: `own${a}`, opacity: lit(reach - a) }, [
          way("line", round(-1, HIGH[a], HIGH[z]), HUE.glycolysis, 0.1),
        ]),
      ),
    ]),
    ...part(
      "glycolysisEnzymes",
      GAPS.flatMap(([a, z]) => [
        word(
          `e${a}`,
          GLYCOLYSIS[a]!.enzyme,
          [-BAR, between(a, z) + 0.06],
          0.24,
          "right",
          HUE.glycolysis,
        ),
      ]),
      named_,
    ),
    ...part(
      "energy",
      [
        // Energy let out runs left, and energy taken in runs right.
        facets(
          LET_OUT.map((e, i) => {
            const y = between(i, i + 1) - ownDown(i);
            const x = -BAR;
            return box(
              Math.min(x, x - e * KJ),
              y - 0.05,
              Math.max(x, x - e * KJ),
              y + 0.05,
            );
          }),
          HUE.fall,
          { key: "bars", ...BEHIND },
        ),
        ...small(
          "rest",
          [
            "the other seven: about",
            `${Math.round(NEAR)} kJ at most, either way`,
          ],
          [-BAR - 0.3, -0.98],
          "right",
          0.24,
          HUE.fall,
        ),
        ...GAPS.map(([a, z]) =>
          word(
            `n${a}`,
            `${Math.round(LET_OUT[a])} kJ`,
            [-BAR - 0.1 - LET_OUT[a] * KJ, between(a, z) - 0.16 - 0.07],
            0.24,
            "right",
            HUE.fall,
          ),
        ),
      ],
      let_,
    ),
  ];
}
/** Where the enzymes' names and the energy start. */
const BAR = HALF + OUT + 0.16;
const KJ = 0.035;
const ownDown = (i: number): number => (GLYCOLYSIS[i]!.own === true ? 0.16 : 0);

const MITO = { x: 3.72, y: -2.32, rx: 1.0, ry: 0.44 } as const;
const oval = (x: number, y: number, rx: number, ry: number): Vec[] =>
  Array.from({ length: 48 }, (_, i): Vec => {
    const [px, py] = spoke([0, 0], 1, (TAU * i) / 48);
    return [x + px * rx, y + py * ry];
  });

/** The way up, so many steps along: the shared steps, and the three detours. */
function wayUp(shared: number, own: number, steps: number): Element[] {
  return [
    ...part(
      "mitochondrion",
      [
        facets([oval(MITO.x, MITO.y, MITO.rx, MITO.ry)], HUE.mitochondrion, {
          key: "even",
          ...BEHIND,
        }),
        lines(
          [
            [
              ...oval(MITO.x, MITO.y, MITO.rx, MITO.ry),
              [MITO.x + MITO.rx, MITO.y],
            ],
          ],
          0.04,
          { key: "membrane", stroke: HUE.mitoEdge },
        ),
        ...small(
          "oxaloacetate",
          [OXALOACETATE.name],
          [MITO.x + 0.1, MITO.y - 0.26],
          "center",
          0.24,
          INK,
        ),
        ...part(
          "oxaloacetate",
          molecule(OXALOACETATE, [MITO.x - 0.4, MITO.y + 0.06]),
        ),
      ],
      own * lit(steps),
    ),
    ...part("gluconeogenesis", [
      ...BANDS.map(([a, z]) =>
        group(
          { key: `shared${a}`, opacity: shared },
          // It is at PEP, place 9, after two steps.
          through(SIDE, z, a, 11 - steps, HUE.gluconeogenesis),
        ),
      ),
      ...(own <= 0.01
        ? []
        : [
            group({ key: "own9", opacity: own }, [
              group({ key: "one", opacity: lit(steps) }, [
                way(
                  "in",
                  [
                    [HALF, HIGH[10]],
                    [MITO.x - 0.74, HIGH[10]],
                  ],
                  HUE.gluconeogenesis,
                  0.1,
                ),
              ]),
              group({ key: "two", opacity: lit(steps - 1) }, [
                way(
                  "back",
                  [
                    [MITO.x - 0.1, MITO.y + 0.3],
                    [MITO.x - 0.1, HIGH[9]],
                    [HALF + 0.03, HIGH[9]],
                  ],
                  HUE.gluconeogenesis,
                  0.1,
                ),
              ]),
            ]),
            ...(
              [
                [2, 3, 8],
                [0, 1, 10],
              ] as const
            ).map(([a, z, n]) =>
              group({ key: `own${a}`, opacity: own * lit(steps - n) }, [
                way(
                  "line",
                  round(1, HIGH[z], HIGH[a]),
                  HUE.gluconeogenesis,
                  0.1,
                ),
              ]),
            ),
          ]),
    ]),
    ...part(
      "gluconeogenesisEnzymes",
      [
        ...small(
          "e0",
          ["glucose 6-", "phosphatase"],
          [BAR, between(0, 1) + 0.08],
          "left",
          0.24,
          HUE.gluconeogenesis,
        ),
        ...small(
          "e2",
          ["fructose 1,6-", "bisphosphatase"],
          [BAR, between(2, 3) + 0.08],
          "left",
          0.24,
          HUE.gluconeogenesis,
        ),
        ...small(
          "e9",
          ["2. PEPCK (CO2 off)"],
          [MITO.x + 0.1, between(9, 10) + 0.18],
          "left",
          0.24,
          HUE.gluconeogenesis,
        ),
        ...small(
          "e10",
          ["1. pyruvate carboxylase", "(CO2 on), in a", "mitochondrion"],
          [MITO.x + MITO.rx + 0.12, MITO.y + 0.2],
          "left",
          0.24,
          HUE.gluconeogenesis,
        ),
      ],
      own,
    ),
  ];
}

/** What every place is, on its strip, by its carbons. */
function ladder(bands: number, there: (i: number) => number): Element[] {
  const tall = 0.17;
  return [
    ...part("places", [
      facets(
        [
          box(-HALF, HIGH[0] - tall, HALF, HIGH[0] + tall),
          ...BANDS.map(([a, z]) =>
            box(-HALF, HIGH[z] - tall, HALF, HIGH[a] + tall),
          ),
          box(-HALF, HIGH[10] - tall, HALF, HIGH[10] + tall),
        ],
        HUE.strip,
        { key: "even", ...BEHIND },
      ),
    ]),
    ...part(
      "sharedSteps",
      [
        facets(
          BANDS.map(([a, z]) =>
            box(-HALF, HIGH[z] - tall, HALF, HIGH[a] + tall),
          ),
          HUE.shared,
          { key: "band", ...BEHIND },
        ),
      ],
      bands,
    ),
    ...part(
      "molecules",
      PLACES.map((p, i) =>
        group({ key: `m${i}`, opacity: 0.22 + 0.78 * there(i) }, [
          ...molecule(p, [-2.25, HIGH[i]! - 0.03]),
          word("name", p.name, [-1.2, HIGH[i]! - 0.07], 0.24, "left", INK),
        ]),
      ),
    ),
  ];
}

/** What a way has spent and made, as coins and in words. */
function tally(
  key: string,
  l: Ledger,
  x: number,
  y: number,
  whole: boolean,
): Element[] {
  const rows: [string, Kind, number][] = [
    ["spends", "atp", l.spent.atp],
    ["spends", "gtp", l.spent.gtp],
    ["uses", "nadh", l.spent.nadh],
    ["makes", "atp", l.made.atp],
    ["makes", "nadh", l.made.nadh],
  ];
  const shown = rows.filter(([, , n]) => n > 0);
  const sum = worth(l.net);
  return part(key, [
    ...shown.flatMap(([verb, kind, n], i) => [
      group({ key: `row${i}` }, [
        word(
          "says",
          `${verb} ${n} ${kind.toUpperCase()}`,
          [x, y - i * 0.36 - 0.07],
          0.24,
          "left",
        ),
        ...coins(kind, n, [x + 1.84, y - i * 0.36], 0.085),
      ]),
    ]),
    word(
      "net",
      shown.length === 0
        ? "nothing spent yet"
        : `${whole ? "in all" : "so far"}: ${sum === 0 ? "even" : `${Math.abs(sum)} ${sum > 0 ? "gained" : "spent"}`}`,
      [x, y - shown.length * 0.36 - 0.12],
      0.27,
      "left",
    ),
  ]);
}

const LEFT = -7.45;
const RIGHT = 4.98;
const heading = (k: One, extra: readonly string[], opacity = 1): Element[] => {
  const x = k === "glycolysis" ? LEFT : RIGHT;
  return part(
    `${k}Said`,
    [
      word(
        "name",
        k === "glycolysis" ? "Glycolysis" : "Gluconeogenesis",
        [x, 2.42],
        0.32,
        "left",
        HUE[k],
      ),
      ...small("line", extra, [x, 2.04], "left", 0.24),
    ],
    opacity,
  );
};
const WHERE = {
  glycolysis: ["1 glucose into", "2 pyruvate, in", "nearly every cell"],
  gluconeogenesis: [
    "2 pyruvate into",
    "1 glucose, mostly in",
    "liver, some in kidney",
  ],
} as const;

const PATHS_SAID = [
  "Glycolysis splits a glucose, six carbons, into two pyruvate, three carbons each.",
  "Three of its ten steps let out so much energy that they can't be run back in a cell.",
  "Gluconeogenesis builds glucose. Seven of the steps are the same, with the same enzymes.",
  "It goes around the other three, with four enzymes of its own.",
  "So the way up costs more than the way down gives: 6 spent, against 2 gained.",
] as const;

function paths(b: SugarBuild): Element[] {
  if (b.way !== "both") {
    return oneWay(b.way, b.step);
  }
  const { step } = b;
  const fall = eased(step, 0.15, 0.9);
  const back = eased(step, 1.15, 1.9);
  const round_ = eased(step, 2.15, 2.9);
  const cost = eased(step, 3.15, 3.9);
  return [
    ...ladder(back, () => 1),
    ...wayDown(99, 1, fall),
    ...wayUp(back, round_, 99),
    ...part(
      "sharedSaid",
      small(
        "s",
        ["seven shared steps,", "with the same enzymes"],
        [HALF + 0.24, -0.9],
        "left",
        0.24,
      ),
      back,
    ),
    ...heading("glycolysis", WHERE.glycolysis),
    ...heading("gluconeogenesis", WHERE.gluconeogenesis, back),
    ...(cost > 0.01
      ? [
          group({ key: "costs", opacity: cost }, [
            ...tally("glycolysisCost", WHOLE.glycolysis, LEFT, 0.62, true),
            ...tally(
              "gluconeogenesisCost",
              WHOLE.gluconeogenesis,
              RIGHT,
              0.62,
              true,
            ),
          ]),
        ]
      : []),
    ...small(
      "note",
      ["Black beads are carbons, orange ones phosphates."],
      [LEFT, -3.02],
      "left",
      0.24,
    ),
    ...part(
      "energyNote",
      small(
        "s",
        [
          "The energy is for one mole of each step, as in a cell, from a review's table.",
        ],
        [-1.45, -3.02],
        "left",
        0.24,
      ),
      fall,
    ),
    ...part(
      "costNote",
      small(
        "s",
        [
          "Net counts, for one glucose. NADH isn't turned into ATP here, and moving things between parts of the cell isn't counted.",
        ],
        [LEFT, -3.3],
        "left",
        0.24,
      ),
      cost,
    ),
    ...titles(
      "How gluconeogenesis differs from glycolysis",
      PATHS_SAID[saidAt(step)]!,
    ),
  ];
}

/** What is there now, drawn large on the side the way leaves free, with its counts. */
function nowThere(w: One, step: number): Element[] {
  const n = done(step);
  const p = after(w, n);
  const x = w === "glycolysis" ? 5.05 : -5.2;
  const k = 2.1;
  const c = carbons(p);
  const f = phosphates(p);
  return part("now", [
    facets([box(x - 1.85, -0.1, x + 1.85, 1.0)], HUE.strip, {
      key: "even",
      ...BEHIND,
    }),
    ...molecule(p, [x - (wide(p) / 2) * k, 0.38], k),
    ...small("name", [p.name], [x, 1.2], "center", 0.27),
    ...small(
      "counts",
      [
        `${c} carbons,`,
        `${f === 0 ? "no" : f} phosphate${f === 1 ? "" : "s"} on them`,
      ],
      [x, -0.5],
      "center",
      0.25,
    ),
  ]);
}

/** One way by itself, step by step. */
function oneWay(w: One, step: number): Element[] {
  const all = STEPS[w];
  const n = done(step);
  const now = saidAt(step);
  const down = w === "glycolysis";
  // How far along the places it is: two steps of the way back are between the same two.
  const place = down ? step : step <= 2 ? 10 - step / 2 : 11 - step;
  const there = (i: number): number =>
    down
      ? clamp(step - i + 1)
      : i === 10
        ? 1
        : clamp(i === 9 ? step - 1 : place - i > 0 ? 1 - (place - i) : 1);
  const l = ledger(w, n);
  return [
    ...ladder(1, there),
    ...(down ? wayDown(step, 1, 0) : wayUp(1, 1, step)),
    ...heading(w, WHERE[w]),
    ...tally(`${w}Cost`, l, down ? LEFT : RIGHT, 0.62, n === all.length),
    ...nowThere(w, step),
    ...small(
      "note",
      [
        "Net counts, for one glucose. Black beads are carbons, orange ones phosphates.",
      ],
      [LEFT, -3.02],
      "left",
      0.24,
    ),
    ...titles(
      now === 0
        ? down
          ? "Glycolysis, step by step"
          : "Gluconeogenesis, step by step"
        : `${down ? "Glycolysis" : "Gluconeogenesis"}, step ${now} of ${all.length}`,
      now === 0
        ? down
          ? "It starts with one glucose: six carbons, and no phosphate."
          : "It starts with two pyruvate: three carbons each, and no phosphate."
        : all[now - 1]!.says,
    ),
  ];
}

// ----- Keeping one down --------------------------------------------------------------------------------------------------

/** How much F2,6BP is drawn, of as many places, at each step. */
export const LEVER = { places: 12, at: [6, 11, 1] } as const;
export const leverAt = (step: number): number =>
  Math.round(
    step <= 1
      ? lerp(LEVER.at[0], LEVER.at[1], eased(step, 0.15, 0.9))
      : lerp(LEVER.at[1], LEVER.at[2], eased(step, 1.15, 1.9)),
  );
/** How hard each enzyme works, 0 to 1, by that alone. The two are never quite off. */
export const works = (
  lever: number,
): { readonly down: number; readonly up: number } => {
  const down = lerp(0.06, 0.94, lever / LEVER.places);
  return { down, up: 1 - down };
};
export const leaning = (lever: number): "down" | "up" | "both" => {
  const { down, up } = works(lever);
  return down > 0.75 ? "down" : up > 0.75 ? "up" : "both";
};
/** All the way down and all the way back, in ATP and GTP. */
export const ROUND_TRIP =
  worth(WHOLE.glycolysis.net) + worth(WHOLE.gluconeogenesis.net);
const SWITCH_SAID = {
  both: "Run both at once and nothing is made: glucose goes around, and ATP is burned.",
  down: "After a meal the liver has much of one signal, and glycolysis is turned up.",
  up: "Between meals and overnight the signal is low, and gluconeogenesis is turned up.",
} as const;

function switched(b: SugarBuild): Element[] {
  const lever = leverAt(b.step);
  const { down, up } = works(lever);
  const lean = leaning(lever);
  const [top, foot] = [1.35, -1.35];
  const x = -3.6;
  const pill = (key: string, p: Place, y: number): Element[] =>
    part(key, [
      facets([box(x - 1.75, y - 0.36, x + 1.75, y + 0.36)], HUE.shared, {
        key: "even",
        ...BEHIND,
      }),
      ...molecule(p, [x - 0.45, y + 0.1], 1.4),
      word("name", p.name, [x, y - 0.24], 0.24, "center", INK),
    ]);
  const cells = Array.from({ length: LEVER.places }, (_, i): Vec => [
    0.92 + (i % 4) * 0.36,
    0.36 - Math.floor(i / 4) * 0.36,
  ]);
  const r3 = (v: Vec): [number, number, number] => [v[0], v[1], 0.12];
  const fed = clamp(b.step) * (1 - clamp(b.step - 1));
  return [
    ...pill("fructose6", at(2), top),
    ...pill("fructose16", at(3), foot),
    ...part("glycolysis", [
      group({ key: "line", opacity: 0.45 + 0.55 * down }, [
        way(
          "way",
          [
            [x - 0.9, top - 0.5],
            [x - 0.9, foot + 0.52],
          ],
          HUE.glycolysis,
          0.05 + 0.16 * down,
        ),
      ]),
      ...small(
        "says",
        ["phospho-", "fructokinase-1", "spends 1 ATP"],
        [x - 1.15, 0.28],
        "right",
        0.24,
        HUE.glycolysis,
      ),
    ]),
    ...part("gluconeogenesis", [
      group({ key: "line", opacity: 0.45 + 0.55 * up }, [
        way(
          "way",
          [
            [x + 0.9, foot + 0.5],
            [x + 0.9, top - 0.52],
          ],
          HUE.gluconeogenesis,
          0.05 + 0.16 * up,
        ),
      ]),
      ...small(
        "says",
        ["fructose 1,6-", "bisphosphatase", "gives none back"],
        [x + 1.15, 0.28],
        "left",
        0.24,
        HUE.gluconeogenesis,
      ),
    ]),
    ...part("signal", [
      facets([box(0.62, -0.72, 2.3, 0.62)], HUE.strip, {
        key: "even",
        ...BEHIND,
      }),
      hoops(cells.map(r3), HUE.lever, 0.02, { key: "places" }),
      ...(lever === 0
        ? []
        : [
            dots(cells.slice(0, lever).map(r3), HUE.lever, {
              key: "there",
              ...BEHIND,
            }),
          ]),
      ...small(
        "name",
        ["fructose 2,6-bisphosphate,", "a signal in the liver cell"],
        [1.46, 1.06],
        "center",
        0.24,
      ),
      ...small(
        "does",
        ["turns the way down on", "and holds the way up back"],
        [1.46, -1.04],
        "center",
        0.24,
      ),
    ]),
    ...part("roundTrip", [
      ...small(
        "head",
        ["The whole way, down and back up"],
        [3.5, 1.9],
        "left",
        0.25,
      ),
      ...small(
        "a",
        [`down: gains ${worth(WHOLE.glycolysis.net)}`],
        [3.5, 1.4],
        "left",
        0.25,
        HUE.glycolysis,
      ),
      group(
        { key: "gained" },
        coins("atp", worth(WHOLE.glycolysis.net), [5.6, 1.48]),
      ),
      ...small(
        "b",
        [`up: spends ${-worth(WHOLE.gluconeogenesis.net)}`],
        [3.5, 0.95],
        "left",
        0.25,
        HUE.gluconeogenesis,
      ),
      ...coins("atp", WHOLE.gluconeogenesis.spent.atp, [5.6, 1.03]),
      group(
        { key: "gtp" },
        coins("gtp", WHOLE.gluconeogenesis.spent.gtp, [6.6, 1.03]),
      ),
      ...small(
        "c",
        [`${-ROUND_TRIP} gone for each round,`, "and the same glucose"],
        [3.5, 0.45],
        "left",
        0.27,
      ),
    ]),
    ...part(
      "when",
      small(
        "w",
        lean === "down"
          ? ["Sugar in the blood is high,", "and so is this signal."]
          : [
              "Glucagon is up, and this",
              "signal is down. After a night,",
              "about half of the glucose a",
              "person's body lets out is new.",
            ],
        [3.5, -0.62],
        "left",
        0.25,
        lean === "down" ? HUE.glycolysis : HUE.gluconeogenesis,
      ),
      lean === "both" ? 0 : Math.max(fed, clamp(b.step - 1)),
    ),
    ...small(
      "note",
      [
        "Seen in human liver cells: glucagon lowers this signal, and sugar raises it. Other signals act at the other two places.",
        "Neither way is ever quite off: in healthy people a little of both runs at once. How much is drawn here is an example.",
      ],
      [LEFT, -2.72],
      "left",
      0.24,
    ),
    ...titles(
      "Why a cell keeps one down while the other is up",
      SWITCH_SAID[lean],
    ),
  ];
}

// ----- Between muscle and liver ----------------------------------------------------------------------------------------------

/** Lactate is pyruvate with NADH's electrons on it, so what the way down made is used up here, and made again in the liver. */
export const LACTATE = two("lactate", 0);
export const MUSCLE = {
  atp: WHOLE.glycolysis.net.atp,
  nadh: WHOLE.glycolysis.net.nadh - LACTATE.chains.length,
} as const;
export const LIVER = {
  atp: WHOLE.gluconeogenesis.net.atp,
  gtp: WHOLE.gluconeogenesis.net.gtp,
  nadh: WHOLE.gluconeogenesis.net.nadh + LACTATE.chains.length,
} as const;
const CORI_SAID = [
  "A muscle working hard takes glucose from the blood.",
  "Glycolysis splits it into two pyruvate, which become lactate. The muscle gains 2 ATP.",
  "The lactate goes into the blood, and some of it to the liver.",
  "The liver builds it back into glucose, and pays 6 for what gave the muscle 2.",
  "The glucose can go around again, and the liver has paid for the muscle's 2.",
] as const;
const ORGAN = { x: 5.3, half: 1.95, top: 1.55, foot: -1.75 } as const;
/** A box with round corners. */
const soft = (
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r: number,
): Vec[] =>
  (
    [
      [x1 - r, y1 - r],
      [x0 + r, y1 - r],
      [x0 + r, y0 + r],
      [x1 - r, y0 + r],
    ] as const
  ).flatMap((c, i) =>
    Array.from({ length: 9 }, (_, j) =>
      spoke([c[0], c[1]], r, (TAU / 4) * (i + j / 8)),
    ),
  );
const organ = (x: number): Vec[] =>
  soft(x - ORGAN.half, ORGAN.foot, x + ORGAN.half, ORGAN.top, 0.4);
/** The blood's way round: its outer wall and its inner one. */
const RING = [
  soft(-ORGAN.x - 0.27, -2.39, ORGAN.x + 0.27, 2.25, 0.5),
  soft(-ORGAN.x + 0.27, -1.85, ORGAN.x - 0.27, 1.71, 0.2),
] as const;
/** Where the carbons are along the round, at each step. */
const STOPS: readonly Vec[] = [
  [0, 1.98],
  [-ORGAN.x, -1.0],
  [0, -2.12],
  [ORGAN.x, 0.98],
  [0, 1.98],
];

function cori(b: SugarBuild): Element[] {
  const { step } = b;
  const k = Math.min(3, Math.floor(step));
  const t = eased(step - k, 0.05, 0.95);
  const split = eased(step, 0.55, 0.9);
  const joined = eased(step, 2.55, 2.9);
  // Along the blood to an organ, then through it.
  const legs: readonly (readonly Vec[])[] = [
    [STOPS[0]!, [-ORGAN.x, 1.98], [-ORGAN.x, 0.98], STOPS[1]!],
    [STOPS[1]!, [-ORGAN.x, -2.12], STOPS[2]!],
    [STOPS[2]!, [ORGAN.x, -2.12], [ORGAN.x, -1.0], STOPS[3]!],
    [STOPS[3]!, [ORGAN.x, 1.98], STOPS[4]!],
  ];
  const here = onWay(legs[k]!, t);
  const whole = split < 0.5 || joined >= 0.5;
  const what: Place = whole ? at(0) : LACTATE;
  const scale = 1.7;
  const muscle = part("muscle", [
    facets([organ(-ORGAN.x)], HUE.muscle, { key: "even", ...BEHIND }),
    word("name", "muscle", [-ORGAN.x - 1.7, 1.08], 0.27, "left", PALE),
    way(
      "way",
      [
        [-ORGAN.x, 0.72],
        [-ORGAN.x, -0.68],
      ],
      PALE,
      0.09,
    ),
    ...small(
      "does",
      ["glycolysis"],
      [-ORGAN.x - 0.2, -0.05],
      "right",
      0.25,
      PALE,
    ),
    ...part(
      "muscleGain",
      [
        ...coins("atp", MUSCLE.atp, [-ORGAN.x + 0.35, 0.12]),
        ...small(
          "s",
          [`+${MUSCLE.atp} ATP`],
          [-ORGAN.x + 0.25, -0.3],
          "left",
          0.25,
          PALE,
        ),
      ],
      split,
    ),
  ]);
  const liver = part("liver", [
    facets([organ(ORGAN.x)], HUE.liver, { key: "even", ...BEHIND }),
    word("name", "liver", [ORGAN.x - 1.7, 1.08], 0.27, "left", PALE),
    way(
      "way",
      [
        [ORGAN.x, -0.68],
        [ORGAN.x, 0.68],
      ],
      PALE,
      0.09,
    ),
    ...small(
      "does",
      ["gluconeo-", "genesis"],
      [ORGAN.x - 0.2, 0.1],
      "right",
      0.25,
      PALE,
    ),
    ...part(
      "liverCost",
      [
        ...coins("atp", -LIVER.atp, [ORGAN.x + 0.35, 0.3]),
        group({ key: "gtp" }, coins("gtp", -LIVER.gtp, [ORGAN.x + 0.35, 0.02])),
        ...small(
          "s",
          [`−${-LIVER.atp} ATP,`, `−${-LIVER.gtp} GTP`],
          [ORGAN.x + 0.25, -0.38],
          "left",
          0.25,
          PALE,
        ),
      ],
      joined,
    ),
  ]);
  return [
    ...part("blood", [
      facets([RING[0], RING[1].toReversed()], HUE.blood, {
        key: "even",
        ...BEHIND,
      }),
      lines(
        RING.map((l) => [...l, l[0]!]),
        0.05,
        { key: "walls", stroke: HUE.wall },
      ),
      ...small("over", ["blood"], [-3.0, 1.9], "left", 0.24, INK),
      ...small("under", ["blood"], [-3.0, -2.2], "left", 0.24, INK),
    ]),
    ...muscle,
    ...liver,
    ...part("sixCarbons", [
      facets(
        [
          box(
            here[0] - (wide(what) / 2) * scale - 0.17,
            here[1] - 0.17,
            here[0] + (wide(what) / 2) * scale + 0.17,
            here[1] + 0.17,
          ),
        ],
        PALE,
        { key: "round", ...BEHIND },
      ),
      ...molecule(what, [here[0] - (wide(what) / 2) * scale, here[1]], scale),
    ]),
    ...part("sums", [
      ...small(
        "now",
        [
          whole ? "one glucose:" : "two lactate:",
          whole ? "6 carbons" : "3 and 3 carbons",
        ],
        [0, 0.95],
        "center",
        0.27,
      ),
      ...part(
        "net",
        small(
          "n",
          [
            "one round, both organs:",
            `${MUSCLE.atp} − ${-worth({ ...WHOLE.gluconeogenesis.net })} = −${-(MUSCLE.atp + LIVER.atp + LIVER.gtp)}`,
          ],
          [0, -0.1],
          "center",
          0.27,
        ),
        joined,
      ),
      ...part(
        "nadh",
        small(
          "s",
          ["NADH comes out even", "in each of them"],
          [0, -1.0],
          "center",
          0.24,
        ),
        joined,
      ),
    ]),
    ...small(
      "note",
      [
        "Muscle can't let glucose out: it has no glucose 6-phosphatase. In people, half of all lactate or more is burned instead.",
        "In six people 12 hours after a meal, about 18% of the glucose had come this way; how to measure it is debated.",
      ],
      [LEFT, -2.78],
      "left",
      0.24,
    ),
    ...titles(
      "The Cori cycle, between a muscle and the liver",
      CORI_SAID[saidAt(step)]!,
    ),
  ];
}
/** A share of the way along straight legs, by length. */
function onWay(pts: readonly Vec[], t: number): Vec {
  const long = pts
    .slice(1)
    .map((p, i) => Math.hypot(p[0] - pts[i]![0], p[1] - pts[i]![1]));
  let left = clamp(t) * long.reduce((a, b) => a + b, 0);
  for (const [i, d] of long.entries()) {
    if (left <= d || i === long.length - 1) {
      const s = d === 0 ? 0 : clamp(left / d);
      return [
        lerp(pts[i]![0], pts[i + 1]![0], s),
        lerp(pts[i]![1], pts[i + 1]![1], s),
      ];
    }
    left -= d;
  }
  return pts.at(-1)!;
}

// ----- What it is made from ---------------------------------------------------------------------------------------------------

/** Two carbons of a fatty acid in the citric acid cycle: two go in, and two come off. */
export const ACETYL = { in: 2, off: 2 } as const;
const FROM_SAID = [
  "Lactate becomes pyruvate, and goes up the whole way.",
  "Most amino acids can be used too. They come in as pyruvate, or further on.",
  "Glycerol, the backbone of a fat, comes in halfway up.",
  "Most fatty acids give no net glucose: two carbons go in, and two come off as CO2.",
] as const;

function from(b: SugarBuild): Element[] {
  const { step } = b;
  const [amino, glycerol, fat] = [0, 1, 2].map((i) =>
    eased(step, i + 0.15, i + 0.9),
  ) as [number, number, number];
  const x = 3.4;
  const stops = [
    { key: "glucose", p: at(0), y: 2.3 },
    {
      key: "triose",
      p: { ...at(4), name: "three-carbon phosphates" },
      y: 0.75,
    },
    { key: "oxaloacetate", p: OXALOACETATE, y: -0.6 },
    { key: "pyruvate", p: at(10), y: -1.95 },
  ] as const;
  const [, triose, oxalo, pyruvate] = stops;
  const edge = x - 1.75;
  const source = (
    key: string,
    says: readonly string[],
    y: number,
    k: number,
    to: readonly number[],
  ): Element[] =>
    part(
      key,
      [
        ...small(
          "s",
          says,
          [-3.0, y - 0.08 + (says.length - 1) * 0.18],
          "right",
          0.27,
        ),
        ...to.map((ty, i) =>
          way(
            `to${i}`,
            [
              [-2.75, y],
              [lerp(-2.75, edge - 0.12, Math.max(0.2, k)), lerp(y, ty, k)],
            ],
            HUE.gluconeogenesis,
            0.07,
          ),
        ),
      ],
      k,
    );
  return [
    ...part(
      "stops",
      stops.flatMap(({ key, p, y }) => [
        group({ key }, [
          facets([box(x - 1.75, y - 0.3, x + 1.75, y + 0.3)], HUE.shared, {
            key: "even",
            ...BEHIND,
          }),
          ...molecule(p, [x - (wide(p) / 2) * 1.2, y + 0.08], 1.2),
          word("name", p.name, [x, y - 0.21], 0.24, "center", INK),
        ]),
      ]),
    ),
    ...part(
      "gluconeogenesis",
      [
        [pyruvate, oxalo],
        [oxalo, triose],
        [triose, stops[0]],
      ].map(([a, z], i) =>
        way(
          `up${i}`,
          [
            [x, a!.y + 0.38],
            [x, z!.y - 0.4],
          ],
          HUE.gluconeogenesis,
          0.1,
        ),
      ),
    ),
    ...source(
      "lactate",
      ["lactate, from muscle", "and red blood cells"],
      pyruvate.y - 0.05,
      1,
      [pyruvate.y - 0.05],
    ),
    ...source(
      "aminoAcids",
      ["most amino acids,", "from protein"],
      -0.35,
      amino,
      [oxalo.y + 0.05, pyruvate.y + 0.18],
    ),
    ...source(
      "glycerol",
      ["glycerol, the backbone", "of a fat"],
      0.75,
      glycerol,
      [triose.y],
    ),
    ...part(
      "fattyAcids",
      [
        ...small(
          "s",
          ["most fatty acids, the", "long tails of a fat"],
          [-3.0, 2.2],
          "right",
          0.27,
        ),
        way(
          "in",
          [
            [-2.75, 2.3],
            [-1.95, 2.3],
          ],
          HUE.said,
          0.07,
        ),
        facets([oval(-0.95, 2.05, 0.85, 0.62)], HUE.mitochondrion, {
          key: "even",
          ...BEHIND,
        }),
        ...small(
          "cycle",
          ["citric acid", "cycle"],
          [-0.95, 2.08],
          "center",
          0.24,
          INK,
        ),
        facets(
          [box(-2.63, 2.43, -2.07, 2.67), box(-0.08, 2.43, 0.48, 2.67)],
          HUE.strip,
          { key: "round", ...BEHIND },
        ),
        dots(
          Array.from(
            { length: ACETYL.in },
            (_, i): [number, number, number] => [-2.45 + i * 0.2, 2.55, 0.075],
          ),
          HUE.carbon,
          { key: "carbonsIn", ...BEHIND },
        ),
        way(
          "off",
          [
            [-0.02, 2.3],
            [0.5, 2.3],
          ],
          HUE.said,
          0.07,
        ),
        dots(
          Array.from(
            { length: ACETYL.off },
            (_, i): [number, number, number] => [0.1 + i * 0.2, 2.55, 0.075],
          ),
          HUE.carbon,
          { key: "carbonsOff", ...BEHIND },
        ),
        ...small(
          "co2",
          [`${ACETYL.in} in, ${ACETYL.off} off`, "as CO2: 0 left"],
          [0.05, 1.86],
          "left",
          0.24,
        ),
      ],
      fat,
    ),
    ...small(
      "note",
      [
        "Known from people: carbon from lactate, amino acids and glycerol turns up in blood glucose.",
      ],
      [LEFT, -2.7],
      "left",
      0.24,
    ),
    ...part(
      "fatNote",
      small(
        "s",
        [
          "Fatty acids do supply energy for the work. A way from them to glucose, by acetone, has been proposed, and could give",
          "a little after weeks without food. Whether it does isn't settled.",
        ],
        [LEFT, -2.7 - 0.24 * 1.42],
        "left",
        0.24,
      ),
      fat,
    ),
    ...titles("What new glucose is made from", FROM_SAID[saidAt(step)]!),
  ];
}

// ----- Out -------------------------------------------------------------------------------------------------------------------

const VIEW: Readonly<Record<SugarView, (b: SugarBuild) => Element[]>> = {
  paths,
  switch: switched,
  cori,
  from,
};
const SILHOUETTE: Readonly<Record<SugarView, readonly string[]>> = {
  paths: ["places", "mitochondrion"],
  switch: ["fructose6", "fructose16", "signal"],
  cori: ["blood", "muscle", "liver"],
  from: ["stops"],
};
export const drawSugar = (b: SugarBuild): Element[] => [
  group(
    { key: "bothWays", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SILHOUETTE[b.shows], ["even", "round"]),
  ),
];
export const SUGAR_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function sugarAnchors(b: SugarBuild): Record<string, Vec> {
  const there = (seen: boolean, key: string, p: Vec): Record<string, Vec> =>
    seen ? { [key]: p } : {};
  if (b.shows === "paths") {
    const both = b.way === "both";
    return {
      places: [0, HIGH[0] + 0.1],
      molecules: [-2.25, HIGH[0] - 0.03],
      ...there(b.way !== "gluconeogenesis", "glycolysis", [-SIDE, -0.2]),
      ...there(!both || b.step > 1.5, "sharedSteps", [0, HIGH[3] + 0.12]),
      ...there(
        b.way === "gluconeogenesis" || (both && b.step > 1.5),
        "gluconeogenesis",
        [SIDE, -0.6],
      ),
      ...there(
        b.way === "gluconeogenesis" || (both && b.step > 2.5),
        "mitochondrion",
        [MITO.x - 0.7, MITO.y - 0.2],
      ),
      ...there(both && b.step > 0.5, "energy", [
        -SIDE - OUT - 0.6,
        between(0, 1) - 0.16,
      ]),
    };
  }
  if (b.shows === "switch") {
    return {
      fructose6: [-5.2, 1.35],
      fructose16: [-5.2, -1.35],
      glycolysis: [-4.5, 0.3],
      gluconeogenesis: [-2.7, 0.3],
      signal: [0.92, 0.36],
    };
  }
  if (b.shows === "cori") {
    return {
      muscle: [-6.9, 0.6],
      liver: [6.9, 1.2],
      blood: [1.6, -2.12],
    };
  }
  return {
    stops: [1.8, 2.3],
    gluconeogenesis: [3.4, 1.5],
    ...there(b.step > 0.5, "aminoAcids", [-2.6, -0.35]),
    ...there(b.step > 1.5, "glycerol", [-1.5, 0.75]),
    ...there(b.step > 2.5, "fattyAcids", [-0.95, 1.5]),
  };
}
const IN = (view: string): string => `is drawn with "shows": "${view}"`;
const DRAWN: Readonly<Record<string, string>> = {
  places: `${IN("paths")}, the default`,
  molecules: `${IN("paths")}, the default`,
  sharedSteps: `${IN("paths")} from step 2, and at any step of one "way"`,
  glycolysis: `${IN("paths")} unless "way" is "gluconeogenesis", and in "switch"`,
  gluconeogenesis: `${IN("paths")} from step 2 unless "way" is "glycolysis", and in "switch" and "from"`,
  mitochondrion: `${IN("paths")} from step 3, unless "way" is "glycolysis"`,
  energy: `${IN("paths")} from step 1, with "way" as it comes`,
  signal: IN("switch"),
  roundTrip: IN("switch"),
  muscle: IN("cori"),
  liver: IN("cori"),
  blood: IN("cori"),
  sixCarbons: IN("cori"),
  lactate: IN("from"),
  aminoAcids: `${IN("from")} from step 1`,
  glycerol: `${IN("from")} from step 2`,
  fattyAcids: `${IN("from")} from step 3`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "paths" the two ways side by side; "switch" how a cell keeps one down while the other is up; "cori" sugar sent around between a muscle and the liver; "from" what new glucose is made from. */
  shows: z.enum(SUGAR_VIEWS).default("paths"),
  /** With "paths": "both" compares them, and "glycolysis" or "gluconeogenesis" takes one through its own steps, counting. */
  way: z.enum(WAYS).default("both"),
  /** "paths": 0 glycolysis, 1 the energy its steps let out, 2 the seven shared steps, 3 the four enzymes around the other three, 4 the cost; with one "way", 0 to 10 or 0 to 11, a step each. "switch": 0 both at once, 1 after a meal, 2 between meals. "cori": 0 to 4, once round. "from": 0 lactate, 1 amino acids, 2 glycerol, 3 fatty acids. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): SugarBuild {
  if (p.shows !== "paths" && p.way !== "both") {
    throw new RenderError(
      `"way" goes with "shows": "paths", and "${p.shows}" has none: leave "way" out`,
      "way",
    );
  }
  const last = lastOf(p);
  const step = p.step ?? last;
  if (step < 0 || step > last) {
    throw new RenderError(
      `with "shows": "${p.shows}"${p.shows === "paths" ? ` and "way": "${p.way}"` : ""}, "step" goes from 0 to ${last}, and not ${step}`,
      "step",
    );
  }
  return {
    shows: p.shows,
    way: p.way,
    step,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

export const Gluconeogenesis = component({
  describe:
    "Glycolysis and gluconeogenesis side by side: the seven shared steps, the four enzymes that go around the other three, what each costs, what keeps one down, and the Cori cycle.",
  props,
  presets: "asset",
  render: (p: Props) => drawSugar(buildOf(p)),
  anchors: (p: Props) => sugarAnchors(buildOf(p)),
  bounds: () => SUGAR_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawSugar(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
