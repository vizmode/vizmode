/**
 * How bacteria switch on the genes for digesting lactose, the lac operon
 * of E. coli (notebooks/assets.md, "How bacteria switch on the lactose
 * genes"). Along the middle its DNA: where CAP binds, the promoter, the
 * operator and the three genes; over it the cell, its membrane and the
 * sugars outside; under it the mRNA made, and a table of the four cases.
 *
 * "course" moves among the cases, at rest on whole numbers: glucose and no
 * lactose, off (0); neither sugar, off, though CAP is on the DNA (1);
 * lactose arriving, the first of it let in and changed to allolactose,
 * which takes the repressor off (2); lactose and no glucose, on (3); and
 * both sugars, a little (4).
 *
 * `CASES` is the table, and the picture is drawn from the same rows, so
 * the two can't disagree. Between two steps each thing goes from one to
 * the other, and the table's pointer with it; at 2, where the genes are
 * neither off nor on yet, it points between two rows.
 *
 * What is dashed is there only now and then. How much mRNA there is in
 * each case is a sketch, and said to be; the genes' lengths are to scale
 * with one another.
 */

import { lined } from "./cell-draw.ts";
import { dots, facets, ramp, soft } from "./cell-geom.ts";
import { shown } from "./child-side.ts";
import { component, z } from "./component.ts";
import { box, INK, lines, word } from "./deep-time.ts";
import { RNA_COLOR } from "./dna.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { oval } from "./plant-geom.ts";

export const LAST = 4;

export const HUE = {
  // As Dna has them.
  codingStrand: "#5b6fb5",
  templateStrand: "#2f8f93",
  gene: "#b9a36a",
  mrna: RNA_COLOR,
  polymerase: "#9db59a",
  // As Enzyme has the two halves of lactose.
  glucose: "#e8a33a",
  galactose: "#58a66b",
  repressor: "#d08a70",
  cap: "#8ab6d8",
  camp: "#2f7fc0",
  permease: "#b983c4",
  enzyme: "#6f86c4",
  membrane: "#c9b48f",
  bar: "#c0392b",
} as const;

// ----- The four cases -----------------------------------------------------------------------------

export interface Case {
  readonly glucose: boolean;
  readonly lactose: boolean;
  /** On the operator, off it, or off it only now and then. */
  readonly repressor: "on" | "off" | "mostly on";
  /** On its place on the DNA, or there less often. */
  readonly cap: "on" | "less";
  /** The mRNA drawn, a sketch: none but a dashed one is a trace. */
  readonly mrna: number;
}
export const CASES: readonly Case[] = [
  { glucose: true, lactose: false, repressor: "on", cap: "less", mrna: 0 },
  { glucose: false, lactose: false, repressor: "on", cap: "on", mrna: 0 },
  { glucose: false, lactose: true, repressor: "off", cap: "on", mrna: 5 },
  {
    glucose: true,
    lactose: true,
    repressor: "mostly on",
    cap: "less",
    mrna: 1,
  },
];
/** The row each whole step is; 2 is on the way from the second to the third. */
export const ROW_AT = [0, 1, 1.5, 2, 3] as const;

/** What a row's words are, and how many strands of mRNA are said to be. */
export const REPRESSOR_SAID = {
  on: "on the operator",
  off: "off",
  "mostly on": "off now and then",
} as const;
export const CAP_SAID = { on: "on", less: "on less often" } as const;
export const amountSaid = (n: number): string =>
  n < 0.5 ? "a trace" : n < 2.5 ? "a little" : "a lot";

// ----- What each whole step has -------------------------------------------------------------------

/** One value to each whole step, and the way between: when in the step. */
interface Track {
  readonly at: readonly [number, number, number, number, number];
  readonly when?: readonly [number, number];
}
const track =
  ({ at, when = [0.25, 0.7] }: Track) =>
  (c: number): number => {
    const k = Math.min(Math.floor(c), LAST - 1);
    return lerp(at[k]!, at[k + 1]!, ramp(c - k, when[0], when[1]));
  };
const NOW = {
  glucose: track({ at: [1, 0, 0, 0, 1], when: [0.1, 0.35] }),
  lactose: track({ at: [0, 0, 1, 1, 1], when: [0.1, 0.35] }),
  /** CAP on its site, or over it with the site dashed. */
  cap: track({ at: [0, 1, 1, 1, 0], when: [0.4, 0.75] }),
  /** How far the repressor is off the operator: once it holds allolactose. */
  off: track({ at: [0, 0, 0.55, 1, 0], when: [0.86, 0.97] }),
  /** The dashed repressor, off now and then. */
  nowAndThen: track({ at: [0, 0, 0, 0, 1], when: [0.93, 1] }),
  /** The polymerase on the promoter, or over it. */
  start: track({ at: [0, 0, 0, 1, 0], when: [0.35, 0.6] }),
  /** Polymerases along the genes, and whole mRNAs under them. */
  along: track({ at: [0, 0, 0, 3, 1], when: [0.45, 0.85] }),
  mrna: track({ at: [0, 0, 0, 5, 1], when: [0.55, 0.9] }),
  trace: track({ at: [1, 1, 1, 0, 0], when: [0.4, 0.6] }),
  permeases: track({ at: [1, 1, 1, 5, 2], when: [0.6, 0.95] }),
  enzymes: track({ at: [1, 1, 1, 4, 1], when: [0.6, 0.95] }),
  shut: track({ at: [0, 0, 0, 0, 1], when: [0.35, 0.55] }),
  row: track({ at: ROW_AT, when: [0.3, 0.7] }),
};
/** How far one of several has come when `n` of them are there. */
const nth = (n: number, i: number): number => Math.min(1, Math.max(0, n - i));

// ----- Where things are ---------------------------------------------------------------------------

export const Y_DNA = 0;
const DNA_X: readonly [number, number] = [-7.45, 7.45];
export const SITES = {
  capSite: [-6.85, -5.75],
  promoter: [-5.75, -3.75],
  operator: [-3.75, -2.35],
} as const;
/** Each gene's protein, in amino acids (UniProt). */
export const GENES = [
  { key: "lacZ", aminos: 1024, makes: "lacZ: the enzyme that cuts lactose" },
  { key: "lacY", aminos: 417, makes: "lacY: its way in" },
  { key: "lacA", aminos: 203, makes: "lacA" },
] as const;
const GENE_X0 = -2.05;
const PER_AMINO = 0.0055;
const GENE_GAP = 0.1;
/** Where each gene starts and ends. */
export const geneSpans = (): [number, number][] => {
  let x = GENE_X0;
  return GENES.map(({ aminos }) => {
    const at: [number, number] = [x, x + aminos * PER_AMINO];
    x = at[1] + GENE_GAP;
    return at;
  });
};
const SPANS = geneSpans();
const Y_MEMBRANE = 2.03;
const MEMBRANE_H = 0.2;
const Y_OUT = 2.5;
const SMALL = 0.24;

const middle = ([a, b]: readonly [number, number]): number => (a + b) / 2;
export const CAP_R = 0.43;
export const REP_R: Vec = [0.68, 0.42];
export const POL_R: Vec = [0.78, 0.47];
const Y_ON = Y_DNA + 0.37;
const Y_OVER = 1.38;

// ----- Sugars -------------------------------------------------------------------------------------

const HEX = 0.125;
const hex = ([x, y]: Vec): Vec[] =>
  Array.from({ length: 6 }, (_, i): Vec => {
    const t = (Math.PI / 3) * i;
    return [x + HEX * libm.cos(t), y + HEX * libm.sin(t)];
  });
const HALF = 0.135;
/** Lactose: its glucose and its galactose, side by side. */
const lactoseHalves = ([x, y]: Vec): [Vec, Vec] => [
  [x + HALF, y],
  [x - HALF, y],
];
/** Allolactose: the same two, joined another way, so drawn aslant. */
const alloHalves = ([x, y]: Vec): [Vec, Vec] => [
  [x + 0.11, y + 0.085],
  [x - 0.11, y - 0.085],
];
const pairs = (
  key: string,
  at: readonly Vec[],
  halves: (at: Vec) => [Vec, Vec],
): Element[] =>
  at.length === 0
    ? []
    : [
        group({ key }, [
          facets(
            at.map((p) => hex(halves(p)[0])),
            HUE.glucose,
            { key: "glucoseHalf" },
          ),
          facets(
            at.map((p) => hex(halves(p)[1])),
            HUE.galactose,
            { key: "galactoseHalf" },
          ),
        ]),
      ];
const singles = (key: string, at: readonly Vec[], fill: string): Element[] =>
  at.length === 0 ? [] : [facets(at.map(hex), fill, { key })];

// ----- Outside, and the membrane ------------------------------------------------------------------

const GLUCOSE_OUT: readonly Vec[] = [-4.6, -3.3, -1.7, 2.35, 4.4, 5.9, 7.2].map(
  (x) => [x, Y_OUT],
);
const LACTOSE_OUT: readonly Vec[] = [-0.6, 0.85, 3.3, 5.1, 6.6].map((x) => [
  x,
  Y_OUT + 0.02,
]);
/** Where permeases are, the first the one that is there even when off. */
export const PERMEASES = [0.15, 3.95, 1.75, 5.65, 7.1] as const;
/** Glucose has a way in of its own, always there. */
const GLUCOSE_WAY = -1.95;
const PERMEASE_W = 0.42;
/** Under this, what has come in is clear of its way in. */
const INSIDE = 1.66;

const ways = (key: string, x: number, u: number, fill: string): Element[] =>
  shown(key, u, () => [
    facets(
      [-1, 1].map((side) => {
        const [a, b] = [side * 0.09, (side * PERMEASE_W) / 2];
        return box(
          x + Math.min(a, b),
          Y_MEMBRANE - 0.19,
          x + Math.max(a, b),
          Y_MEMBRANE + 0.19,
        );
      }),
      fill,
      { key: "walls" },
    ),
  ]);

/** The first lactose's way: in, to the enzyme, and to the repressor. */
const firstOne = (c: number): { at: Vec; allo: boolean } | undefined => {
  const t = c - 1;
  if (t < 0.3 || t >= 0.86) {
    return undefined;
  }
  // Where it is held: on one of the repressor's feet.
  const held: Vec = [repAt(0)[0] + 0.32, repAt(0)[1] - 0.22];
  const stops: [number, Vec][] = [
    [0.3, [PERMEASES[0], Y_OUT - 0.05]],
    [0.45, [PERMEASES[0], 1.55]],
    [0.56, ENZYMES[0]!],
    [0.64, ENZYMES[0]!],
    [0.77, [repAt(0)[0] + 0.85, 0.45]],
    [0.84, held],
    [1, held],
  ];
  const k = stops.findLastIndex(([at]) => t >= at);
  const [[t0, p], [t1, q]] = [stops[k]!, stops[k + 1]!];
  const u = ramp(t, t0, t1);
  return { at: [lerp(p[0], q[0], u), lerp(p[1], q[1], u)], allo: t >= 0.6 };
};

const drawFirst = (c: number, through: boolean): Element[] => {
  const first = firstOne(c);
  return first === undefined || through !== first.at[1] > INSIDE
    ? []
    : pairs(
        first.allo ? "firstAllolactose" : "firstLactose",
        [first.at],
        first.allo ? alloHalves : lactoseHalves,
      );
};

const outside = (c: number): Element[] => [
  facets(
    [
      box(
        DNA_X[0],
        Y_MEMBRANE - MEMBRANE_H / 2,
        DNA_X[1],
        Y_MEMBRANE + MEMBRANE_H / 2,
      ),
    ],
    HUE.membrane,
    { key: "membrane" },
  ),
  word("outSaid", "outside the cell", [-7.45, Y_OUT - 0.08], SMALL, "left"),
  word("inSaid", "inside", [-7.45, Y_MEMBRANE - 0.38], SMALL, "left"),
  ...shown("glucoseOut", NOW.glucose(c), () =>
    singles("glucose", GLUCOSE_OUT, HUE.glucose),
  ),
  ...shown("lactoseOut", NOW.lactose(c), () =>
    pairs("lactose", LACTOSE_OUT, lactoseHalves),
  ),
  // Behind the walls of its way in, while it is between them.
  ...drawFirst(c, true),
  group({ key: "glucoseWay" }, ways("way", GLUCOSE_WAY, 1, HUE.glucose)),
  group(
    { key: "permease" },
    PERMEASES.flatMap((x, i) =>
      ways(`permease${i + 1}`, x, nth(NOW.permeases(c), i), HUE.permease),
    ),
  ),
  ...shown("shut", NOW.shut(c), () => [
    lines(
      PERMEASES.slice(0, 2).map((x) => [
        [x - 0.24, Y_MEMBRANE - 0.25],
        [x + 0.24, Y_MEMBRANE - 0.25],
      ]),
      0.07,
      { key: "bars", stroke: HUE.bar },
    ),
  ]),
];

// ----- Inside: the enzyme, and what becomes of the sugars -----------------------------------------

export const ENZYMES: readonly Vec[] = [
  [-0.95, 1.3],
  [2.75, 1.3],
  [4.85, 1.3],
  [6.6, 1.3],
];
const ENZYME_R: Vec = [0.36, 0.25];
const enzymes = (c: number): Element =>
  group(
    { key: "enzyme" },
    ENZYMES.flatMap((at, i) =>
      shown(`enzyme${i + 1}`, nth(NOW.enzymes(c), i), () => [
        soft([oval(at, ENZYME_R[0], ENZYME_R[1], 28)], HUE.enzyme, {
          key: "body",
        }),
      ]),
    ),
  );

const inside = (c: number): Element[] => {
  const on = track({ at: [0, 0, 0, 1, 0], when: [0.55, 0.9] })(c);
  const arriving = track({ at: [0, 0, 1, 0, 0], when: [0.88, 0.98] })(c);
  const both = track({ at: [0, 0, 0, 0, 1], when: [0.6, 0.9] })(c);
  return [
    enzymes(c),
    ...shown("glucoseIn", NOW.glucose(c), () =>
      singles(
        "glucose",
        [
          [-1.95, 1.6],
          [-1.7, 1.05],
        ],
        HUE.glucose,
      ),
    ),
    // At 2: the next lactose coming in, and one on the enzyme, changed.
    ...shown("next", arriving, () => [
      ...pairs("lactose", [[PERMEASES[0], 1.5]], lactoseHalves),
      ...pairs("allolactose", [ENZYMES[0]!], alloHalves),
    ]),
    ...shown("plenty", on, () => [
      ...pairs(
        "lactose",
        [
          [0.15, 1.5],
          [1.75, 1.5],
          [3.95, 1.5],
          [5.65, 1.5],
        ],
        lactoseHalves,
      ),
      ...pairs("allolactose", [[-1.7, 0.62], ENZYMES[0]!], alloHalves),
      // Cut into its two halves.
      ...singles(
        "glucose",
        [
          [2.2, 1.12],
          [4.35, 1.12],
          [6.05, 1.12],
        ],
        HUE.glucose,
      ),
      ...singles(
        "galactose",
        [
          [3.3, 1.12],
          [5.4, 1.12],
          [7.15, 1.12],
        ],
        HUE.galactose,
      ),
    ]),
    ...shown("few", both, () =>
      pairs("lactose", [[PERMEASES[0], 1.42]], lactoseHalves),
    ),
  ];
};

// ----- The DNA and what binds it ------------------------------------------------------------------

const DASH = [0.09, 0.07];
const dashed = (key: string, loop: readonly Vec[], color: string): Element =>
  lines([[...loop, loop[0]!]], 0.035, { key, stroke: color, dash: DASH });

const dna = (): Element[] => {
  const strand = (key: string, color: string, dy: number): Element =>
    lines(
      [
        [
          [DNA_X[0], Y_DNA + dy],
          [DNA_X[1], Y_DNA + dy],
        ],
      ],
      0.035,
      { key, stroke: color, cap: "butt" },
    );
  const site = (
    key: string,
    [a, b]: readonly [number, number],
    fill: string,
  ): Element =>
    facets([box(a + 0.03, Y_DNA - 0.13, b - 0.03, Y_DNA + 0.13)], fill, {
      key,
    });
  const under = Y_DNA - 0.42;
  return [
    group({ key: "dna" }, [
      group({ key: "strands" }, [
        strand("codingStrand", HUE.codingStrand, 0.05),
        strand("templateStrand", HUE.templateStrand, -0.05),
      ]),
      site("capSite", SITES.capSite, HUE.cap),
      site("promoter", SITES.promoter, HUE.polymerase),
      site("operator", SITES.operator, HUE.repressor),
      group(
        { key: "genes" },
        GENES.map(({ key }, i) => site(key, SPANS[i]!, HUE.gene)),
      ),
    ]),
    word("capSiteSaid", "CAP site", [middle(SITES.capSite), under], SMALL),
    word("promoterSaid", "promoter", [middle(SITES.promoter), under], SMALL),
    word("operatorSaid", "operator", [middle(SITES.operator), under], SMALL),
    ...GENES.map(({ key, makes }, i) =>
      word(`${key}Said`, makes, [middle(SPANS[i]!), under], SMALL),
    ),
  ];
};

/** Four parts alike, as one shape: two over the DNA, two on it. */
const repLoops = ([x, y]: Vec): Vec[][] => [
  oval([x, y + 0.12], REP_R[0], REP_R[1] - 0.08, 32),
  oval([x - 0.31, y - 0.22], 0.33, 0.22, 20),
  oval([x + 0.31, y - 0.22], 0.33, 0.22, 20),
];
/** Where the repressor is, so far off the operator. */
export function repAt(off: number): Vec {
  return [middle(SITES.operator), lerp(Y_ON - 0.02, Y_OVER, off)];
}
const LIFTED = 1;
const repressor = (c: number): Element[] => {
  const off = NOW.off(c);
  const at = repAt(off);
  const bound = track({ at: [0, 0, 1, 1, 0], when: [0.8, 0.86] })(c);
  const more = track({ at: [0, 0, 0, 1, 0], when: [0.6, 0.8] })(c);
  const ghost = repAt(LIFTED);
  return [
    group({ key: "repressor" }, [
      ...shown("nowAndThen", NOW.nowAndThen(c), () => [
        dashed(
          "outline",
          oval([ghost[0], ghost[1] + 0.06], REP_R[0], REP_R[1] - 0.04, 32),
          HUE.repressor,
        ),
        ...pairs("allolactose", [[ghost[0], ghost[1] + 0.06]], alloHalves),
      ]),
      soft(repLoops(at), HUE.repressor, { key: "body" }),
      word(
        "repressorName",
        "repressor",
        [at[0], at[1] + 0.05],
        SMALL,
        "center",
        INK,
      ),
      ...shown("bound", bound, () =>
        pairs("allolactose", [[at[0] + 0.32, at[1] - 0.22]], alloHalves),
      ),
      ...shown("boundToo", more, () =>
        pairs("allolactose", [[at[0] - 0.32, at[1] - 0.22]], alloHalves),
      ),
    ]),
  ];
};

export const capAt = (on: number): Vec => [
  middle(SITES.capSite),
  lerp(Y_OVER, Y_ON, on),
];
const cap = (c: number): Element[] => {
  const on = NOW.cap(c);
  const at = capAt(on);
  return [
    group({ key: "cap" }, [
      ...shown("nowAndThen", 1 - on, () => [
        dashed("outline", oval(capAt(1), CAP_R, CAP_R - 0.06, 32), HUE.cap),
      ]),
      soft([oval(at, CAP_R, CAP_R, 32)], HUE.cap, { key: "body" }),
      word("capName", "CAP", [at[0], at[1] + 0.05], SMALL, "center", INK),
    ]),
    group({ key: "camp" }, [
      ...shown("bound", on, () => [
        dots(
          [
            [at[0] - 0.17, at[1] - 0.16, 0.085],
            [at[0] + 0.17, at[1] - 0.16, 0.085],
          ],
          HUE.camp,
          { key: "dots" },
        ),
      ]),
      dots([[-7.2, 1.25, 0.085]], HUE.camp, { key: "loose" }),
      ...shown("more", on, () => [
        dots(
          [
            [-7.05, 0.85, 0.085],
            [-5.76, 0.95, 0.085],
          ],
          HUE.camp,
          { key: "dots" },
        ),
      ]),
    ]),
  ];
};

export const polymeraseAt = (start: number): Vec => [
  middle(SITES.promoter) - 0.12,
  lerp(Y_OVER, Y_ON, start),
];
/** Where polymerases are along the genes, the first the one at 4. */
const ALONG = [0.4, 3.0, 5.6] as const;
const polymerases = (c: number): Element => {
  const at = polymeraseAt(NOW.start(c));
  return group({ key: "polymerase" }, [
    group({ key: "along" }, [
      ...ALONG.flatMap((x, i) =>
        shown(`along${i + 1}`, nth(NOW.along(c), i), () => [
          soft([oval([x, Y_ON], POL_R[0], POL_R[1], 32)], HUE.polymerase, {
            key: "body",
          }),
        ]),
      ),
    ]),
    soft([oval(at, POL_R[0], POL_R[1], 32)], HUE.polymerase, { key: "body" }),
    word("rnaName", "RNA", [at[0], at[1] + 0.08], SMALL, "center", INK),
    word(
      "polymeraseName",
      "polymerase",
      [at[0], at[1] - 0.17],
      SMALL,
      "center",
      INK,
    ),
  ]);
};

// ----- What is made -------------------------------------------------------------------------------

const Y_MRNA = -0.66;
const MRNA_STEP = 0.135;
export const MRNA_X: readonly [number, number] = [
  SPANS[0]![0],
  SPANS.at(-1)![1],
];
const mrnas = (c: number): Element => {
  const n = NOW.mrna(c);
  const strand = (i: number, extra: Record<string, unknown>): Element =>
    lines(
      [
        [
          [MRNA_X[0], Y_MRNA - i * MRNA_STEP],
          [MRNA_X[1], Y_MRNA - i * MRNA_STEP],
        ],
      ],
      0.06,
      { key: "strand", stroke: HUE.mrna, ...extra },
    );
  return group({ key: "mrna" }, [
    ...shown("trace", NOW.trace(c), () => [
      strand(0, { dash: [0.22, 0.16], cap: "butt" }),
    ]),
    ...Array.from({ length: 5 }, (_, i) =>
      shown(`mrna${i + 1}`, nth(n, i), () => [strand(i, {})]),
    ).flat(),
  ]);
};
// ----- The table ----------------------------------------------------------------------------------

const Y_HEAD = -1.66;
const ROW_H = 0.34;
export const rowY = (row: number): number => Y_HEAD - 0.4 - row * ROW_H;
const COLUMNS = [-6.95, -5.92, -4.92, -2.75, -0.95] as const;
const yes = (b: boolean): string => (b ? "yes" : "no");
/** A row's words, from the case it is. */
export const rowSaid = (r: Case): string[] => [
  yes(r.glucose),
  yes(r.lactose),
  REPRESSOR_SAID[r.repressor],
  CAP_SAID[r.cap],
  amountSaid(r.mrna),
];
const table = (c: number): Element[] => {
  const row = NOW.row(c);
  const y = rowY(row) + 0.08;
  return [
    group({ key: "table" }, [
      ...["glucose", "lactose", "repressor", "CAP", "lac mRNA"].map((s, i) =>
        word(`head${i + 1}`, s, [COLUMNS[i]!, Y_HEAD], SMALL, "left"),
      ),
      lines(
        [
          [
            [COLUMNS[0], Y_HEAD - 0.12],
            [0.25, Y_HEAD - 0.12],
          ],
        ],
        0.014,
        { key: "rule" },
      ),
      ...CASES.map((r, k) =>
        group(
          {
            key: `row${k + 1}`,
            // The row the picture is on is the brightest.
            opacity: lerp(1, 0.72, Math.min(1, Math.abs(row - k))),
          },
          rowSaid(r).map((s, i) =>
            word(`cell${i + 1}`, s, [COLUMNS[i]!, rowY(k)], SMALL, "left"),
          ),
        ),
      ),
      facets(
        [
          [
            [-7.4, y + 0.11],
            [-7.13, y],
            [-7.4, y - 0.11],
          ],
        ],
        HUE.mrna,
        { key: "pointer" },
      ),
    ]),
  ];
};

// ----- The key ------------------------------------------------------------------------------------

const legend = (): Element => {
  const [x0, x1] = [1.15, 4.2];
  const y = (i: number): number => Y_HEAD - i * 0.38;
  const said = (key: string, s: string, x: number, i: number): Element =>
    word(`${key}Key`, s, [x + 0.4, y(i)], SMALL, "left");
  const mid = (x: number, i: number): Vec => [x, y(i) + 0.08];
  const wayGlyph = (key: string, [x, yy]: Vec, fill: string): Element =>
    facets(
      [-0.1, 0.1].map((d) =>
        box(x + d - 0.05, yy - 0.12, x + d + 0.05, yy + 0.12),
      ),
      fill,
      { key },
    );
  return group({ key: "legend" }, [
    ...singles("glucoseGlyph", [mid(x0, 0)], HUE.glucose),
    said("glucose", "glucose", x0, 0),
    ...pairs("lactoseGlyph", [mid(x0, 1)], lactoseHalves),
    said("lactose", "lactose", x0, 1),
    ...pairs("alloGlyph", [mid(x0, 2)], alloHalves),
    said("allo", "allolactose", x0, 2),
    dots([[...mid(x0, 3), 0.085]], HUE.camp, { key: "campGlyph" }),
    said("camp", "cAMP", x0, 3),
    wayGlyph("glucoseWayGlyph", mid(x0, 4), HUE.glucose),
    said("glucoseWay", "glucose's own way in", x0, 4),
    soft([oval(mid(x1, 0), 0.24, 0.15, 24)], HUE.enzyme, {
      key: "enzymeGlyph",
    }),
    said("enzyme", "the enzyme, from lacZ", x1, 0),
    wayGlyph("permeaseGlyph", mid(x1, 1), HUE.permease),
    said("permease", "the way in, from lacY", x1, 1),
    lines(
      [
        [
          [x1 - 0.24, mid(x1, 2)[1]],
          [x1 + 0.24, mid(x1, 2)[1]],
        ],
      ],
      0.035,
      { key: "dashedGlyph", dash: DASH },
    ),
    said("dashed", "there only now and then", x1, 2),
    word("sketch", "mRNA amounts: a sketch", [x1 + 0.4, y(3)], SMALL, "left"),
  ]);
};

// ----- Names where something is new ---------------------------------------------------------------

const pointed = (
  key: string,
  s: string,
  at: Vec,
  align: "left" | "center" | "right",
  from: Vec,
  to: Vec,
): Element[] => [
  word(key, s, at, SMALL, align),
  lines([[from, to]], 0.014, { key: `${key}Lead` }),
];
const names = (c: number): Element[] => [
  ...shown("evenOff", 1 - ramp(c, 0.1, 0.25), () => [
    ...pointed(
      "traceIn",
      "lactose's way in: 0 to 10 in a cell, in one study",
      [0.95, 1.5],
      "left",
      [0.87, 1.58],
      [0.38, 1.9],
    ),
    ...pointed(
      "traceEnzyme",
      "and a trace of the enzyme",
      [0.95, 1.05],
      "left",
      [0.87, 1.13],
      [-0.56, 1.28],
    ),
  ]),
  ...shown("blocked", ramp(c, 0.85, 1) * (1 - ramp(c, 1.1, 1.25)), () =>
    pointed(
      "unclear",
      "what lacA does for the cell isn't clear",
      [6.2, 0.75],
      "right",
      [6.28, 0.7],
      [middle(SPANS[2]!), Y_DNA + 0.16],
    ),
  ),
  ...shown("arriving", ramp(c, 1.9, 2) * (1 - ramp(c, 2.08, 2.2)), () => [
    ...pointed(
      "firstIn",
      "a first lactose gets in",
      [0.95, 1.5],
      "left",
      [0.87, 1.57],
      [0.46, 1.52],
    ),
    ...pointed(
      "changed",
      "changed to allolactose",
      [0.1, 1.0],
      "left",
      [0.02, 1.08],
      [-0.72, 1.25],
    ),
  ]),
  ...shown("kept", ramp(c, 3.95, 4), () =>
    pointed(
      "keptOut",
      "glucose holds lactose's way in shut",
      [1.1, 1.3],
      "left",
      [1.02, 1.4],
      [0.42, 1.7],
    ),
  ),
];

// ----- Words --------------------------------------------------------------------------------------

export const SAID: readonly (readonly [string, string, string])[] = [
  [
    "The lactose genes: off, while there is no lactose",
    "A repressor sits on the operator and keeps RNA polymerase from reading the three genes for lactose.",
    "Now and then it lets go, so a trace is made even so. This is E. coli, a bacterium of the gut, simplified.",
  ],
  [
    "Off: no glucose either",
    "Without glucose there is more cAMP. With cAMP on it, CAP binds the DNA and would help the polymerase start,",
    "but the repressor is still in the way.",
  ],
  [
    "Lactose arrives",
    "The trace made while the genes were off is enough to let a first lactose in. The enzyme changes some of it",
    "to allolactose, which binds the repressor, and the repressor lets go of the operator.",
  ],
  [
    "On: lactose, and no glucose",
    "The repressor is off, and CAP helps the polymerase start. One mRNA carries all three genes, so the enzyme",
    "and the way in are made together, more lactose comes in, and the genes stay on.",
  ],
  [
    "On a little: lactose and glucose",
    "Glucose keeps most of the lactose out, so the repressor is off only now and then. Less cAMP, so less CAP,",
    "is the other reason often given; one study found cAMP no lower than on lactose alone.",
  ],
];
export const WORDS_FROM = [0, 0.1, 1.1, 2.1, 3.1] as const;

const written = (c: number): Element[] => {
  const now = WORDS_FROM.findLastIndex((from) => c >= from);
  const [title, one, two] = SAID[now]!;
  return [
    word("title", title, [-7.45, 3.88], 0.36, "left"),
    word("said", one, [-7.45, 3.46], 0.28, "left"),
    word("saidToo", two, [-7.45, 3.09], 0.28, "left"),
    word(
      "amount",
      `lac mRNA: ${amountSaid(NOW.mrna(c))}`,
      [-7.45, -1.0],
      SMALL,
      "left",
    ),
  ];
};

// ----- The whole ----------------------------------------------------------------------------------

const drawing = (c: number): Element[] => [
  ...outside(c),
  ...dna(),
  mrnas(c),
  ...inside(c),
  ...cap(c),
  polymerases(c),
  ...repressor(c),
  ...drawFirst(c, false),
  ...table(c),
  legend(),
  ...names(c),
  ...written(c),
];

export interface LacBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}
const SOLID = ["dna", "repressor", "cap", "polymerase", "enzyme", "permease"];
const INKED = ["body"];
export const drawLacOperon = (b: LacBuild): Element[] => [
  group(
    { key: "lacOperon", trueColor: true, scaleWidth: true },
    lined(drawing(b.course), b.outline, SOLID, INKED),
  ),
];
export const LAC_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function lacAnchors(b: LacBuild): Record<string, Vec> {
  const c = b.course;
  const [capX, capY] = capAt(NOW.cap(c));
  const [polX, polY] = polymeraseAt(NOW.start(c));
  const [repX, repY] = repAt(NOW.off(c));
  return {
    dna: [DNA_X[0], Y_DNA + 0.05],
    promoter: [SITES.promoter[1] - 0.12, Y_DNA + 0.1],
    operator: [SITES.operator[1] - 0.12, Y_DNA - 0.1],
    genes: [-1.3, Y_DNA],
    lacZ: [-1.3, Y_DNA],
    lacY: [middle(SPANS[1]!) - 0.5, Y_DNA],
    lacA: [SPANS[2]![1] - 0.12, Y_DNA],
    repressor: [repX + 0.55, repY + 0.12],
    cap: [capX + 0.36, capY + 0.1],
    camp: [-7.2, 1.25],
    polymerase: [polX + 0.6, polY + 0.05],
    enzyme: [ENZYMES[0]![0] - 0.28, ENZYMES[0]![1]],
    permease: [PERMEASES[0] - 0.15, Y_MEMBRANE],
    membrane: [-6.5, Y_MEMBRANE],
    mrna: [MRNA_X[0], Y_MRNA],
    // Its pointer, on the row the picture is.
    table: [-7.3, rowY(NOW.row(c)) + 0.08],
  };
}

const props = z.object({
  asset: z.string().optional(),
  course: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): LacBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, glucose and no lactose, to ${LAST}, both sugars, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const LacOperon = component({
  describe:
    "How E. coli switches on its genes for using lactose: the repressor, CAP with cAMP, RNA polymerase and the mRNA in each of four cases, by which sugars are there.",
  props,
  presets: "asset",
  render: (p: Props) => drawLacOperon(buildOf(p)),
  anchors: (p: Props) => lacAnchors(buildOf(p)),
  bounds: () => LAC_BOUNDS,
});
