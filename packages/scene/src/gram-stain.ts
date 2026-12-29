/**
 * The two kinds of bacterial wall, and what the Gram stain shows of them
 * (notebooks/assets.md, "The two kinds of bacterial wall"), in four
 * views, by "shows":
 *
 * - "walls": a gram-positive envelope beside a gram-negative one (0), and
 *   three kinds, since walls differ (1);
 * - "stain": the same two through the stain's four steps, the cells as
 *   they are (0), violet (1), iodine (2), the rinse (3) and pink (4);
 * - "seen": what is seen under a microscope, a color and a shape (0), and
 *   the four that they make together (1);
 * - "use": what it tells and what it doesn't (0), and those that don't
 *   stain clearly (1).
 *
 * Every envelope is drawn by one function from its thicknesses in
 * nanometers, all to one scale, up and down; across, nothing is to scale.
 * Violet is the stain's first dye and pink its second, in every view, and
 * a whole cell's color is worked out from the dye its envelope holds.
 */

import { lined, part } from "./cell-draw.ts";
import { dots, facets, ramp, soft } from "./cell-geom.ts";
import { shown } from "./child-side.ts";
import { component, z } from "./component.ts";
import { box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { oval } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const GRAM_VIEWS = ["walls", "stain", "seen", "use"] as const;
export type GramView = (typeof GRAM_VIEWS)[number];
export const LAST: Readonly<Record<GramView, number>> = {
  walls: 1,
  stain: 4,
  seen: 1,
  use: 1,
};

export const HUE = {
  // As Cell has a bacterium's.
  membrane: "#b0623f",
  wall: "#d9a441",
  inside: "#f0dcae",
  outer: "#8a6aa8",
  teichoic: "#3f8f86",
  violet: "#6b3fa8",
  iodine: "#f0a63c",
  pink: "#e0608f",
  clear: "#e6ddcc",
  field: "#f4f0e6",
  // What fills a space: water, and what is dissolved in it.
  space: "#9fb4c0",
} as const;
const SMALL = 0.24;

// ----- What was measured ----------------------------------------------------------------------------

/** An envelope, from the inside out, in nanometers. */
export interface Envelope {
  readonly name: string;
  /** Under its peptidoglycan, to the membrane. */
  readonly under: number;
  readonly peptidoglycan: number;
  /** Over it, to the outer membrane, if it has one. */
  readonly over?: number;
}
/** How thick a membrane is, about (Milo and Phillips). */
export const MEMBRANE = 4;
export const ENVELOPES = {
  // Matias and Beveridge 2005 and 2006, frozen and wet.
  subtilis: { name: "Bacillus subtilis", under: 22, peptidoglycan: 33 },
  aureus: { name: "Staphylococcus aureus", under: 16, peptidoglycan: 19 },
  // Between its membranes 24 in all, the inner one 14 to 16 under the
  // peptidoglycan (Birtles 2026), which is 6 thick wet (Yao 1999).
  coli: { name: "Escherichia coli", under: 15, peptidoglycan: 6, over: 3 },
} as const satisfies Record<string, Envelope>;

/** How many units a nanometer is drawn, in every envelope. */
export const NM = 0.068;
export const Y_IN = -2.42;
/** Where an envelope's layers begin and end, up from the cell. */
export const layersOf = (e: Envelope) => {
  const at = (nm: number): number => Y_IN + nm * NM;
  const wall = MEMBRANE + e.under;
  const top = wall + e.peptidoglycan;
  const outer = e.over === undefined ? undefined : top + e.over;
  return {
    membrane: [at(0), at(MEMBRANE)] as const,
    wall: [at(wall), at(top)] as const,
    outer:
      outer === undefined
        ? undefined
        : ([at(outer), at(outer + MEMBRANE)] as const),
    top: at(outer === undefined ? top : outer + MEMBRANE),
  };
};

// ----- When -----------------------------------------------------------------------------------------

const into = (step: number, k: number): number => ramp(step, k - 0.65, k - 0.2);
/** One step's own: there from just before it to just after. */
const only = (step: number, k: number, last: number): number =>
  (k === 0 ? 1 : ramp(step, k - 0.45, k - 0.1)) *
  (k === last ? 1 : 1 - ramp(step, k + 0.1, k + 0.45));

/** The stain's course: how much of each there is in the two cells. */
export const stainOf = (step: number) => ({
  violet: into(step, 1),
  iodine: into(step, 2),
  /** The rinse, and what it takes from the gram-negative cell. */
  rinse: into(step, 3),
  pink: into(step, 4),
});
/** What a whole cell looks like, from the dye it holds. */
export const colorOf = (kind: "positive" | "negative", step: number) => {
  const s = stainOf(step);
  const violet = kind === "positive" ? s.violet : s.violet * (1 - s.rinse);
  // Pink goes into both; under violet it can't be told.
  const under = mix(HUE.clear, HUE.pink, s.pink);
  return mix(under, HUE.violet, violet);
};

// ----- Pieces ---------------------------------------------------------------------------------------

/** Places spread evenly and never in rows, always the same. */
const strewn = (
  n: number,
  [x0, x1]: readonly [number, number],
  [y0, y1]: readonly [number, number],
  from = 0,
): Vec[] =>
  Array.from({ length: n }, (_, i): Vec => {
    const [u, v] = [
      ((i + from + 0.5) * 0.754878) % 1,
      ((i + from + 0.5) * 0.56984) % 1,
    ];
    return [lerp(x0, x1, u), lerp(y0, y1, v)];
  });

/** Two sheets of lipids, heads out and tails between. */
const bilayer = (
  key: string,
  [x0, x1]: readonly [number, number],
  [y0, y1]: readonly [number, number],
  o: { readonly top?: string; readonly gaps?: number } = {},
): Element[] => {
  const n = Math.round((x1 - x0) / 0.115);
  const r = 0.045;
  const at = Array.from({ length: n }, (_, i) => ({
    x: lerp(x0 + r, x1 - r, i / (n - 1)),
    // What the rinse breaks away, in stretches.
    gone:
      libm.sin(i * 0.9) + libm.sin(i * 0.37 + 1) > 1.4 - 2.6 * (o.gaps ?? 0),
  })).filter(({ gone }) => o.gaps === undefined || !gone);
  if (at.length === 0) {
    return [];
  }
  const mid = (y0 + y1) / 2;
  return part(key, [
    lines(
      at.flatMap(({ x }) => [
        [
          [x, y0 + r],
          [x, mid - 0.012],
        ] as Vec[],
        [
          [x, mid + 0.012],
          [x, y1 - r],
        ] as Vec[],
      ]),
      0.022,
      { key: "tails", stroke: mix(HUE.membrane, "#ffffff", 0.35) },
    ),
    dots(
      at.map(({ x }) => [x, y0 + r, r] as const),
      HUE.membrane,
      { key: "heads" },
    ),
    dots(
      at.map(({ x }) => [x, y1 - r, r] as const),
      o.top ?? HUE.membrane,
      { key: "headsOut" },
    ),
  ]);
};

/** Strands of sugar along the wall, tied by short peptides. */
const mesh = (
  [x0, x1]: readonly [number, number],
  [y0, y1]: readonly [number, number],
): Element[] => {
  const rows = Math.max(1, Math.round((y1 - y0) / 0.32));
  const row = (i: number): number => y0 + ((i + 0.5) / rows) * (y1 - y0);
  const ties = Math.round((x1 - x0) / 0.3);
  const deep = mix(HUE.wall, "#000000", 0.3);
  return part("peptidoglycan", [
    facets([box(x0, y0, x1, y1)], mix(HUE.wall, "#ffffff", 0.35), {
      key: "body",
    }),
    lines(
      Array.from({ length: rows }, (_, i): Vec[] =>
        Array.from({ length: 33 }, (_unused, k): Vec => [
          lerp(x0 + 0.03, x1 - 0.03, k / 32),
          row(i) + 0.028 * libm.sin(k * 1.3 + i * 2),
        ]),
      ),
      0.045,
      { key: "strands", stroke: deep },
    ),
    ...(rows === 1
      ? []
      : [
          lines(
            Array.from({ length: rows - 1 }, (_, i) => i).flatMap((i) =>
              Array.from({ length: ties }, (_, k): Vec[] => {
                const x = lerp(
                  x0 + 0.1,
                  x1 - 0.1,
                  (k + (i % 2 === 0 ? 0.3 : 0.75)) / ties,
                );
                return [
                  [x, row(i)],
                  [x, row(i + 1)],
                ];
              }),
            ),
            0.018,
            { key: "ties", stroke: deep },
          ),
        ]),
  ]);
};

/** Long strands threaded through a thick wall. */
const threads = (
  [x0, x1]: readonly [number, number],
  [y0, y1]: readonly [number, number],
): Element[] =>
  part("teichoicAcids", [
    lines(
      [0.14, 0.38, 0.62, 0.86].map((u, i): Vec[] =>
        Array.from({ length: 25 }, (_, k): Vec => [
          lerp(x0, x1, u) + 0.05 * libm.sin(k * 0.8 + i),
          lerp(y0 + 0.12, y1 + 0.2, k / 24),
        ]),
      ),
      0.05,
      { key: "threads", stroke: HUE.teichoic },
    ),
  ]);

/** The sugars that stand on an outer membrane. */
const sugars = (
  [x0, x1]: readonly [number, number],
  y: number,
  u: number,
): Element[] =>
  shown("lps", u, () => [
    group({ key: "lipopolysaccharide" }, [
      lines(
        Array.from({ length: 11 }, (_, i): Vec[] => {
          const x = lerp(x0 + 0.14, x1 - 0.14, i / 10);
          return Array.from({ length: 7 }, (_unused, k): Vec => [
            x + 0.035 * libm.sin(k * 1.6 + i),
            y + 0.02 + (0.27 * k) / 6,
          ]);
        }),
        0.04,
        { key: "chains", stroke: HUE.outer },
      ),
    ]),
  ]);

interface EnvelopeLook {
  /** What the rinse has broken of the outer membrane. */
  readonly stripped?: number;
  readonly threaded?: boolean;
}
const envelope = (
  key: string,
  e: Envelope,
  x: readonly [number, number],
  look: EnvelopeLook = {},
): Element => {
  const at = layersOf(e);
  const stripped = look.stripped ?? 0;
  return group({ key }, [
    facets([box(x[0], Y_IN - 0.5, x[1], Y_IN + 0.02)], HUE.inside, {
      key: "cellInside",
    }),
    group({ key: "spaces", opacity: 0.3 }, [
      facets(
        [
          box(x[0], at.membrane[1], x[1], at.wall[0]),
          ...(at.outer === undefined
            ? []
            : [box(x[0], at.wall[1], x[1], at.outer[0])]),
        ],
        HUE.space,
        { key: "space" },
      ),
    ]),
    ...bilayer("membrane", x, at.membrane),
    ...mesh(x, at.wall),
    ...(e.over === undefined ? threads(x, at.wall) : []),
    ...(at.outer === undefined
      ? []
      : [
          ...bilayer("outerMembrane", x, at.outer, {
            top: HUE.outer,
            ...(stripped > 0 ? { gaps: stripped } : {}),
          }),
          ...sugars(x, at.outer[1], 1 - ramp(stripped, 0, 0.6)),
        ]),
  ]);
};

/** A round or a rod-shaped cell, its middle, and which way it lies. */
const cellLoop = (
  round: boolean,
  [x, y]: Vec,
  size: number,
  turn = 0,
): Vec[] => {
  if (round) {
    return oval([x, y], size, size, 28);
  }
  const [c, s] = [libm.cos(turn), libm.sin(turn)];
  const half = 1.35 * size;
  const r = 0.62 * size;
  return Array.from({ length: 40 }, (_, i): Vec => {
    const t = (2 * Math.PI * i) / 40;
    const [px, py] = [
      r * libm.cos(t) + (libm.cos(t) >= 0 ? half : -half),
      r * libm.sin(t),
    ];
    return [x + px * c - py * s, y + px * s + py * c];
  });
};

// ----- Views ----------------------------------------------------------------------------------------

export const POSITIVE_X: readonly [number, number] = [-4.55, -0.95];
export const NEGATIVE_X: readonly [number, number] = [0.95, 4.55];
const Y_HEAD = 2.5;
const middle = ([a, b]: readonly [number, number]): number => (a + b) / 2;

const heads = (): Element[] => [
  word("positiveHead", "gram-positive", [middle(POSITIVE_X), Y_HEAD], 0.3),
  word("negativeHead", "gram-negative", [middle(NEGATIVE_X), Y_HEAD], 0.3),
];
const scaleBar = (x: number): Element[] => [
  lines(
    [
      [
        [x, Y_IN],
        [x, Y_IN + 10 * NM],
      ],
      [
        [x - 0.08, Y_IN],
        [x + 0.08, Y_IN],
      ],
      [
        [x - 0.08, Y_IN + 10 * NM],
        [x + 0.08, Y_IN + 10 * NM],
      ],
    ],
    0.025,
    { key: "scale" },
  ),
  word("scaleSaid", "10 nm", [x, Y_IN + 10 * NM + 0.14], SMALL),
];

/** Under the envelopes, how far the picture can be read. */
const caution = (key: string, s: string): Element =>
  word(key, s, [0, -3.24], SMALL);

/** Beside an envelope: a name at the height of what it names. */
const beside = (
  key: string,
  s: string,
  side: "left" | "right",
  y: number,
): Element =>
  word(
    key,
    s,
    [side === "left" ? POSITIVE_X[0] - 0.2 : NEGATIVE_X[1] + 0.2, y - 0.08],
    SMALL,
    side === "left" ? "right" : "left",
  );

const pair = (): Element[] => {
  const p = layersOf(ENVELOPES.subtilis);
  const n = layersOf(ENVELOPES.coli);
  const between = ENVELOPES.coli;
  const all = between.under + between.peptidoglycan + between.over;
  return [
    ...heads(),
    envelope("positive", ENVELOPES.subtilis, POSITIVE_X),
    envelope("negative", ENVELOPES.coli, NEGATIVE_X),
    ...scaleBar(0),
    beside("threadsSaid", "teichoic acids", "left", p.wall[1] + 0.15),
    beside(
      "wallSaid",
      `peptidoglycan, ${ENVELOPES.subtilis.peptidoglycan} nm`,
      "left",
      middle(p.wall),
    ),
    beside(
      "spaceSaid",
      `a space, ${ENVELOPES.subtilis.under} nm`,
      "left",
      (p.membrane[1] + p.wall[0]) / 2,
    ),
    beside("membraneSaid", "membrane", "left", middle(p.membrane)),
    beside("insideSaid", "inside the cell", "left", Y_IN - 0.32),
    beside("lpsSaid", "lipopolysaccharide", "right", n.outer![1] + 0.24),
    beside("outerSaid", "outer membrane", "right", middle(n.outer!) - 0.02),
    beside("thinSaid", "peptidoglycan, 3 to 7 nm", "right", middle(n.wall)),
    beside(
      "periplasmSaid",
      `periplasm, about ${all} nm`,
      "right",
      (n.membrane[1] + n.wall[0]) / 2 - 0.04,
    ),
    beside("innerSaid", "inner membrane", "right", middle(n.membrane)),
    beside("insideToo", "inside the cell", "right", Y_IN - 0.32),
    caution(
      "toScale",
      "Heights are to scale. Widths aren't, nor are the lipids, strands and sugars; and the spaces vary.",
    ),
  ];
};

const THREE: readonly (readonly [keyof typeof ENVELOPES, number, string])[] = [
  ["subtilis", -5.4, "33 nm"],
  ["aureus", -0.6, "19 nm"],
  ["coli", 4.2, "3 to 7 nm"],
];
const three = (): Element[] => [
  ...THREE.flatMap(([k, x, nm]) => {
    const e: Envelope = ENVELOPES[k];
    const at = layersOf(e);
    const span: [number, number] = [x - 1.2, x + 1.2];
    return [
      envelope(k, e, span),
      word(`${k}Name`, e.name, [x, Y_HEAD], SMALL),
      word(
        `${k}Kind`,
        e.over === undefined ? "gram-positive" : "gram-negative",
        [x, Y_HEAD - 0.36],
        SMALL,
      ),
      // How thick the peptidoglycan is, beside it.
      lines(
        [
          [
            [x + 1.42, at.wall[0]],
            [x + 1.42, at.wall[1]],
          ],
          [
            [x + 1.34, at.wall[0]],
            [x + 1.5, at.wall[0]],
          ],
          [
            [x + 1.34, at.wall[1]],
            [x + 1.5, at.wall[1]],
          ],
        ],
        0.025,
        { key: `${k}Bracket` },
      ),
      word(`${k}Nm`, nm, [x + 1.62, middle(at.wall) - 0.08], SMALL, "left"),
    ];
  }),
  ...scaleBar(-7.2),
  caution(
    "toScale",
    "Heights are to scale, as measured in these three. Widths aren't, nor are the lipids, strands and sugars.",
  ),
];

/** Where the thick wall holds the violet. */
const heldAt = (): Vec[] => {
  const { wall } = layersOf(ENVELOPES.subtilis);
  return strewn(
    34,
    [POSITIVE_X[0] + 0.12, POSITIVE_X[1] - 0.12],
    [wall[0] + 0.1, wall[1] - 0.1],
  );
};

/** The dye in the two envelopes, a dot for some of it. */
const dye = (step: number): Element[] => {
  const s = stainOf(step);
  const p = layersOf(ENVELOPES.subtilis);
  const n = layersOf(ENVELOPES.coli);
  const inWall = heldAt();
  const onTop = strewn(
    7,
    [POSITIVE_X[0] + 0.12, POSITIVE_X[1] - 0.12],
    [p.wall[1] + 0.12, p.wall[1] + 0.34],
    3,
  );
  const inThin = strewn(
    14,
    [NEGATIVE_X[0] + 0.12, NEGATIVE_X[1] - 0.12],
    [n.membrane[1] + 0.12, n.wall[1] - 0.08],
    7,
  );
  const r = lerp(0.05, 0.085, s.iodine);
  const clumps = (key: string, at: readonly Vec[], u: number): Element[] =>
    shown(key, u, () => [
      dots(
        at.map(([x, y]) => [x, y, r] as const),
        HUE.violet,
        { key: "violet" },
      ),
      ...shown("iodine", s.iodine, () => [
        dots(
          at.map(([x, y]) => [x + 0.035, y + 0.03, 0.032] as const),
          HUE.iodine,
          { key: "specks" },
        ),
      ]),
    ]);
  const pinks = (key: string, at: readonly Vec[]): Element[] =>
    shown(key, s.pink, () => [
      dots(
        at.map(([x, y]) => [x, y, 0.055] as const),
        HUE.pink,
        { key: "pinkDots" },
      ),
    ]);
  // What the rinse takes goes out, up and away.
  const out = (at: readonly Vec[], far: number): Vec[] =>
    at.map(([x, y], i) => [x, y + s.rinse * far * (1 + 0.08 * (i % 5))]);
  return [
    group({ key: "dyeHeld" }, clumps("held", inWall, s.violet)),
    ...clumps("onTop", out(onTop, 0.2), s.violet * (1 - s.rinse)),
    ...clumps("washedOut", out(inThin, 1.2), s.violet * (1 - s.rinse)),
    ...pinks(
      "pinkInThick",
      strewn(
        9,
        [POSITIVE_X[0] + 0.12, POSITIVE_X[1] - 0.12],
        [p.wall[0] + 0.1, p.wall[1] - 0.1],
        61,
      ),
    ),
    ...pinks(
      "pinkInThin",
      strewn(
        14,
        [NEGATIVE_X[0] + 0.12, NEGATIVE_X[1] - 0.12],
        [n.membrane[1] + 0.12, n.wall[1] - 0.08],
        21,
      ),
    ),
  ];
};

const LOOKS: Readonly<Record<"positive" | "negative", readonly string[]>> = {
  positive: ["no color", "violet", "violet", "still violet", "still violet"],
  negative: ["no color", "violet", "violet", "no color", "pink"],
};
const stain = (step: number): Element[] => {
  const now = Math.min(4, Math.max(0, Math.floor(step + 0.42)));
  const whole = (kind: "positive" | "negative", x: number): Element[] => [
    group({ key: `${kind}Cell` }, [
      soft([cellLoop(false, [x, 0.5], 0.62)], colorOf(kind, step), {
        key: "body",
      }),
      lines(
        [
          [
            ...cellLoop(false, [x, 0.5], 0.62),
            cellLoop(false, [x, 0.5], 0.62)[0]!,
          ],
        ],
        0.03,
        { key: "rim" },
      ),
    ]),
    word(`${kind}Whole`, "the whole cell", [x, 1.12], SMALL),
    word(`${kind}Look`, LOOKS[kind][now]!, [x, -0.28], SMALL),
  ];
  return [
    ...heads(),
    envelope("positive", ENVELOPES.subtilis, POSITIVE_X),
    envelope("negative", ENVELOPES.coli, NEGATIVE_X, {
      stripped: stainOf(step).rinse,
    }),
    ...dye(step),
    ...whole("positive", -6.1),
    ...whole("negative", 6.1),
    // Once there are dots to say it of.
    ...shown("dotsSaid", stainOf(step).violet, () => [
      caution(
        "sketch",
        "Dots stand for dye. How many there are, and just where they sit, is a sketch.",
      ),
    ]),
  ];
};

/** The four that a color and a shape make, each with one that is so. */
export const FOUR = [
  {
    key: "violetRound",
    violet: true,
    round: true,
    name: "Staphylococcus aureus",
  },
  { key: "violetRod", violet: true, round: false, name: "Bacillus subtilis" },
  {
    key: "pinkRound",
    violet: false,
    round: true,
    name: "Neisseria meningitidis",
  },
  { key: "pinkRod", violet: false, round: false, name: "Escherichia coli" },
] as const;
const FIELD: Vec = [-4.75, -0.25];
const FIELD_R = 2.55;
/** Which of the four, where, and which way it lies, under the microscope. */
const SEEN: readonly (readonly [number, number, number, number])[] = [
  [0, -1.35, 1.15, 0],
  [0, -1.02, 1.28, 0],
  [0, -1.16, 0.86, 0],
  [0, -0.8, 0.98, 0],
  [0, -1.5, 0.82, 0],
  [1, 0.75, 1.35, 0.5],
  [1, 1.5, 0.75, -0.6],
  [1, 0.35, 0.55, 1.2],
  [2, -1.45, -0.85, 0],
  [2, -1.13, -0.85, 0],
  [2, -0.55, -1.7, 0],
  [2, -0.3, -1.5, 0],
  [3, 0.55, -0.55, 0.2],
  [3, 1.45, -0.6, -0.9],
  [3, 0.75, -1.45, 0.7],
  [3, -0.45, -0.35, -0.4],
];
const tinted = (violet: boolean): string => (violet ? HUE.violet : HUE.pink);
const seen = (step: number): Element[] => {
  const asks = only(step, 0, 1);
  const grid = only(step, 1, 1);
  const COL = [1.9, 5.5] as const;
  const ROW = [0.95, -1.35] as const;
  return [
    group({ key: "seenMixed" }, [
      soft([oval(FIELD, FIELD_R, FIELD_R, 64)], HUE.field, { key: "field" }),
      ...FOUR.map((f, i) =>
        soft(
          SEEN.filter(([k]) => k === i).map(([, x, y, turn]) =>
            cellLoop(
              f.round,
              [FIELD[0] + x, FIELD[1] + y],
              f.round ? 0.165 : 0.2,
              turn,
            ),
          ),
          tinted(f.violet),
          { key: f.key },
        ),
      ),
    ]),
    word("fieldSaid", "a sketch of what is seen", [FIELD[0], -3.2], SMALL),
    ...shown("asks", asks, () => [
      word("askColor", "What color?", [-0.9, 1.75], 0.3, "left"),
      soft([oval([-0.65, 1.1], 0.17, 0.17, 24)], HUE.violet, {
        key: "violetGlyph",
      }),
      word(
        "violetSaid",
        "purple: gram-positive, a thick wall that held the violet",
        [-0.3, 1.02],
        0.26,
        "left",
      ),
      soft([oval([-0.65, 0.55], 0.17, 0.17, 24)], HUE.pink, {
        key: "pinkGlyph",
      }),
      word(
        "pinkSaid",
        "pink: gram-negative, a thin wall that let it go",
        [-0.3, 0.47],
        0.26,
        "left",
      ),
      word("askShape", "What shape?", [-0.9, -0.55], 0.3, "left"),
      lines(
        [
          [
            ...cellLoop(true, [-0.65, -1.2], 0.17),
            cellLoop(true, [-0.65, -1.2], 0.17)[0]!,
          ],
        ],
        0.03,
        { key: "roundGlyph" },
      ),
      word("roundSaid", "round: a coccus", [-0.3, -1.28], 0.26, "left"),
      lines(
        [
          [
            ...cellLoop(false, [-0.65, -1.75], 0.13),
            cellLoop(false, [-0.65, -1.75], 0.13)[0]!,
          ],
        ],
        0.03,
        { key: "rodGlyph" },
      ),
      word("rodSaid", "a rod: a bacillus", [-0.3, -1.83], 0.26, "left"),
      word(
        "apart",
        "Some are curved or coiled, and aren't drawn here.",
        [-0.9, -2.6],
        0.26,
        "left",
      ),
    ]),
    ...shown("four", grid, () => [
      word("roundHead", "round", [COL[0], 2.3], 0.28),
      word("rodHead", "rod-shaped", [COL[1], 2.3], 0.28),
      word("violetHead", "purple", [-0.15, ROW[0]], 0.28, "right"),
      word("pinkHead", "pink", [-0.15, ROW[1]], 0.28, "right"),
      lines(
        [
          [
            [0.15, -0.35],
            [7.3, -0.35],
          ],
          [
            [3.7, 1.95],
            [3.7, -2.75],
          ],
        ],
        0.014,
        { key: "grid" },
      ),
      ...FOUR.flatMap((f) => {
        const at: Vec = [COL[f.round ? 0 : 1], ROW[f.violet ? 0 : 1]];
        const bunch: readonly Vec[] = f.round
          ? f.violet
            ? [
                [-0.36, 0.14],
                [0.02, 0.32],
                [0.4, 0.12],
                [0.02, -0.06],
                [-0.34, -0.26],
                [0.36, -0.3],
              ]
            : [
                [-0.62, 0.12],
                [-0.26, 0.12],
                [0.3, -0.2],
                [0.66, -0.2],
              ]
          : [
              [-0.45, 0.2],
              [0.5, -0.15],
            ];
        return [
          soft(
            bunch.map(([x, y], i) =>
              cellLoop(
                f.round,
                [at[0] + x, at[1] + 0.28 + y],
                f.round ? 0.175 : 0.27,
                i === 0 ? 0.35 : -0.25,
              ),
            ),
            tinted(f.violet),
            { key: `${f.key}Four` },
          ),
          word(`${f.key}Name`, f.name, [at[0], at[1] - 0.72], SMALL),
        ];
      }),
    ]),
  ];
};

const TELLS: readonly string[] = [
  "whether bacteria can be seen",
  "which of the two kinds of wall",
  "round, a rod or another shape",
  "alone, in pairs, chains or bunches",
];
const TELLS_NOT: readonly string[] = [
  "exactly which kind it is",
  "that there are none, if none is seen",
  "whether they are making a person ill",
];
const GROUP_X = [-5.4, -1.8, 1.8, 5.4] as const;
const CARDS = [
  {
    key: "noWall",
    x: -5.65,
    name: "no wall at all",
    who: "mycoplasmas",
    why: ["nothing there to", "hold the violet"],
  },
  {
    key: "waxy",
    x: -1.9,
    name: "a wall rich in lipids",
    who: "mycobacteria",
    why: ["take it unevenly;", "another test is used"],
  },
  {
    key: "aging",
    x: 1.9,
    name: "a wall that thins",
    who: "some, as they age",
    why: ["gram-positive kinds", "with some pink cells"],
  },
  {
    key: "archaea",
    x: 5.65,
    name: "walls of other kinds",
    who: "archaea",
    why: ["not bacteria; either", "color tells little"],
  },
] as const;
/** A cell with nothing to hold it to a shape. */
const noShape = (size: number): Vec[] =>
  Array.from({ length: 24 }, (_, i): Vec => {
    const t = (2 * Math.PI * i) / 24;
    const r =
      size * (0.8 + 0.14 * libm.sin(3 * t) + 0.08 * libm.cos(5 * t + 1));
    return [-5.65 + r * libm.cos(t), 0.2 + 0.85 * r * libm.sin(t)];
  });
const use = (step: number): Element[] => [
  ...shown("first", only(step, 0, 1), () => [
    word("tellsHead", "It tells", [-7.1, 2.3], 0.32, "left"),
    word("notHead", "It doesn't tell", [0.55, 2.3], 0.32, "left"),
    ...TELLS.flatMap((s, i) => [
      word(`tells${i + 1}`, s, [-6.35, 1.62 - i * 0.62], 0.28, "left"),
    ]),
    ...TELLS_NOT.map((s, i) =>
      word(`not${i + 1}`, s, [1.3, 1.62 - i * 0.62], 0.28, "left"),
    ),
    dots(
      TELLS.map((_, i) => [-6.75, 1.71 - i * 0.62, 0.09] as const),
      HUE.violet,
      { key: "tellsDots" },
    ),
    dots(
      TELLS_NOT.map((_, i) => [0.9, 1.71 - i * 0.62, 0.09] as const),
      "#8d8d8d",
      { key: "notDots" },
    ),
    lines(
      [
        [
          [-7.1, -1.05],
          [7.1, -1.05],
        ],
      ],
      0.014,
      { key: "rule" },
    ),
    group(
      { key: "fourGroups" },
      FOUR.map((f, i) =>
        soft(
          Array.from({ length: 5 }, (_, k) =>
            cellLoop(
              f.round,
              [
                GROUP_X[i]! + ((k % 3) - 1 + (k > 2 ? 0.5 : 0)) * 0.72,
                -1.62 - (k > 2 ? 0.45 : 0),
              ],
              f.round ? 0.17 : 0.155,
            ),
          ),
          tinted(f.violet),
          { key: `${f.key}Few` },
        ),
      ),
    ),
    ...FOUR.map((f, i) =>
      word(
        `${f.key}Group`,
        `${f.violet ? "purple" : "pink"}, ${f.round ? "round" : "rods"}`,
        [GROUP_X[i]!, -2.62],
        0.26,
      ),
    ),
    word(
      "fewer",
      "Many kinds are sorted into a few groups like these, and other tests then name the one.",
      [0, -3.2],
      0.26,
    ),
  ]),
  ...shown("unclear", only(step, 1, 1), () => [
    ...CARDS.flatMap(({ key, x, name, who, why }) => [
      word(`${key}Name`, name, [x, 2.15], 0.28),
      word(`${key}Who`, who, [x, 1.72], 0.26),
      ...why.map((s, i) =>
        word(`${key}Why${i + 1}`, s, [x, -1.5 - i * 0.36], 0.26),
      ),
    ]),
    // No wall: a cell of no fixed shape, its membrane alone.
    group({ key: "noWall" }, [
      soft([noShape(1.07)], HUE.membrane, { key: "bilayer" }),
      soft([noShape(1)], HUE.clear, { key: "body" }),
    ]),
    group({ key: "lipidWall" }, [
      soft([cellLoop(false, [-1.9, 0.2], 0.78)], "#c9b26a", { key: "coat" }),
      soft(
        [cellLoop(false, [-1.9, 0.2], 0.6)],
        mix(HUE.clear, HUE.violet, 0.35),
        { key: "body" },
      ),
    ]),
    group({ key: "agedWall" }, [
      soft(
        [
          cellLoop(false, [1.35, 0.6], 0.34),
          cellLoop(false, [2.55, 0.15], 0.34),
        ],
        HUE.violet,
        { key: "young" },
      ),
      soft([cellLoop(false, [1.55, -0.35], 0.34)], HUE.pink, { key: "old" }),
    ]),
    group({ key: "archaea" }, [
      soft([oval([5.1, 0.55], 0.34, 0.34, 28)], HUE.violet, { key: "one" }),
      soft([oval([6.15, 0.35], 0.34, 0.34, 28)], HUE.pink, { key: "other" }),
      soft([cellLoop(false, [5.55, -0.35], 0.32)], HUE.pink, { key: "third" }),
    ]),
  ]),
];

// ----- Words ----------------------------------------------------------------------------------------

export const SAID: Readonly<
  Record<GramView, readonly (readonly [string, string, string])[]>
> = {
  walls: [
    [
      "Two kinds of bacterial wall",
      "Gram-positive: one membrane under a thick wall of peptidoglycan, a mesh of sugars and short peptides.",
      "Gram-negative: a thin layer of it between two membranes. To one scale: B. subtilis on the left, E. coli on the right.",
    ],
    [
      "Not all alike",
      "Peptidoglycan in three kinds, to one scale. Among gram-positive bacteria its thickness differs from kind",
      "to kind, and in some it thins as the cells age. E. coli has little of it, and an outer membrane over it.",
    ],
  ],
  stain: [
    [
      "The Gram stain: before",
      "The same two envelopes, and beside each the whole cell. Bacteria have little color of their own,",
      "so a stain is used to see them, and this one also tells the two kinds apart.",
    ],
    [
      "1. Violet",
      "A violet dye goes into both kinds of cell, and both look violet.",
      "So far they can't be told apart.",
    ],
    [
      "2. Iodine",
      "Iodine joins the violet inside both, in clumps that don't wash out as easily.",
      "Both still look violet.",
    ],
    [
      "3. The rinse",
      "Alcohol breaks up the outer membrane, and the thin wall lets the violet out: that cell loses its color.",
      "The thick wall keeps it in. Just where in the cell the violet is held is still studied.",
    ],
    [
      "4. Pink",
      "A pink dye goes into both. It shows in the cell that lost its violet, which now looks pink;",
      "in the other the violet hides it. Purple is gram-positive, and pink gram-negative.",
    ],
  ],
  seen: [
    [
      "What is seen: a color, and a shape",
      "Under a microscope each cell has both, and they are two separate things: the color comes from the wall,",
      "and the shape is the cell's own.",
    ],
    [
      "Either color, either shape",
      "Round cells can be purple or pink, and so can rods. Together the two make four groups,",
      "each with many kinds of bacteria. One of each is named.",
    ],
  ],
  use: [
    [
      "What it is good for: a quick first look",
      "It shows whether bacteria are there and sorts them into a few groups, before other tests say which kind",
      "they are. It is a first step, and doesn't name an illness by itself.",
    ],
    [
      "Some don't stain clearly",
      "The stain tells of the wall, so it says little of cells with no wall, or with one of another sort.",
      "Among some gram-positive kinds, one study found 10 to 30 of 100 cells looking pink while they grew.",
    ],
  ],
};
const written = (shows: GramView, step: number): Element[] => {
  const said = SAID[shows];
  const [title, one, two] =
    said[Math.min(said.length - 1, Math.max(0, Math.floor(step + 0.5)))]!;
  return [
    word("title", title, [-7.45, 3.88], 0.36, "left"),
    word("said", one, [-7.45, 3.46], 0.28, "left"),
    word("saidToo", two, [-7.45, 3.09], 0.28, "left"),
  ];
};

// ----- The whole ------------------------------------------------------------------------------------

export interface GramBuild {
  readonly shows: GramView;
  readonly step: number;
  readonly outline?: string | undefined;
}
const drawing = ({ shows, step }: GramBuild): Element[] => {
  switch (shows) {
    case "walls":
      return [
        ...shown("pair", only(step, 0, 1), pair),
        ...shown("three", only(step, 1, 1), three),
      ];
    case "stain":
      return stain(step);
    case "seen":
      return seen(step);
    default:
      return use(step);
  }
};
/** Under an outline, what is solid, and the fills inked inside it. */
const SOLID = [
  "pair",
  "three",
  "positive",
  "negative",
  "positiveCell",
  "negativeCell",
  "seenMixed",
  "first",
  "unclear",
];
const INKED = [
  "body",
  "heads",
  "headsOut",
  ...FOUR.flatMap(({ key }) => [key, `${key}Few`]),
];
export const drawGramStain = (b: GramBuild): Element[] => [
  group(
    { key: "gramStain", trueColor: true, scaleWidth: true },
    lined(
      [...drawing(b), ...written(b.shows, b.step)],
      b.outline,
      SOLID,
      INKED,
    ),
  ),
];
export const GRAM_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function gramAnchors({ shows, step }: GramBuild): Record<string, Vec> {
  const p = layersOf(ENVELOPES.subtilis);
  const n = layersOf(ENVELOPES.coli);
  const inCell = (x: number): Vec => [x, Y_IN - 0.3];
  switch (shows) {
    case "walls":
      return only(step, 0, 1) >= 0.5
        ? {
            positive: inCell(middle(POSITIVE_X)),
            negative: inCell(middle(NEGATIVE_X)),
            teichoicAcids: [
              lerp(POSITIVE_X[0], POSITIVE_X[1], 0.14),
              p.wall[0] + 0.12,
            ],
            outerMembrane: [NEGATIVE_X[1] - 0.045, n.outer![1] - 0.045],
            lipopolysaccharide: [NEGATIVE_X[0] + 0.14, n.outer![1] + 0.02],
          }
        : Object.fromEntries(THREE.map(([k, x]) => [k, inCell(x)]));
    case "stain": {
      const s = stainOf(step);
      const [held] = heldAt();
      return {
        positive: inCell(middle(POSITIVE_X)),
        negative: inCell(middle(NEGATIVE_X)),
        positiveCell: [-6.1, 0.5],
        negativeCell: [6.1, 0.5],
        ...(s.violet >= 0.5 ? { dyeHeld: held! } : {}),
      };
    }
    case "seen":
      return {
        seenMixed: [FIELD[0] - FIELD_R + 0.2, FIELD[1]],
        ...Object.fromEntries(
          FOUR.map(({ key }, i) => {
            const [, x, y] = SEEN.find(([k]) => k === i)!;
            return [key, [FIELD[0] + x, FIELD[1] + y] as Vec];
          }),
        ),
      };
    default:
      return only(step, 0, 1) >= 0.5
        ? { fourGroups: [GROUP_X[0], -1.62] }
        : {
            noWall: [-5.65, 0.2],
            lipidWall: [-1.9, 0.2],
            agedWall: [1.35, 0.6],
            archaea: [5.1, 0.55],
          };
  }
}

/** When each part that comes and goes is drawn. */
const WALLS = 'is drawn with "shows": "walls", the default, at step 0';
const THREE_SAID = 'is drawn with "shows": "walls" at step 1';
const STAIN = 'is drawn with "shows": "stain"';
const SEEN_SAID = 'is drawn with "shows": "seen"';
const UNCLEAR = 'is drawn with "shows": "use" at step 1';
const DRAWN: Readonly<Record<string, string>> = {
  positive: `${WALLS}, and with "stain"`,
  negative: `${WALLS}, and with "stain"`,
  teichoicAcids: 'is drawn with "shows": "walls" and "stain"',
  outerMembrane:
    'is drawn with "shows": "walls", and with "stain" until step 3',
  lipopolysaccharide:
    'is drawn with "shows": "walls", and with "stain" until step 3',
  subtilis: THREE_SAID,
  aureus: THREE_SAID,
  coli: THREE_SAID,
  positiveCell: STAIN,
  negativeCell: STAIN,
  dyeHeld: `${STAIN} from step 1`,
  seenMixed: SEEN_SAID,
  violetRound: SEEN_SAID,
  violetRod: SEEN_SAID,
  pinkRound: SEEN_SAID,
  pinkRod: SEEN_SAID,
  fourGroups: 'is drawn with "shows": "use" at step 0',
  noWall: UNCLEAR,
  lipidWall: UNCLEAR,
  agedWall: UNCLEAR,
  archaea: UNCLEAR,
};

const props = z.object({
  asset: z.string().optional(),
  /** "walls" the two kinds of wall, to one scale; "stain" the Gram stain's four steps in both; "seen" the colors and shapes under a microscope; "use" what the stain tells, and which don't stain clearly. */
  shows: z.enum(GRAM_VIEWS).default("walls"),
  /** "walls": 0 the two, 1 three kinds, since walls differ. "stain": 0 before, 1 violet, 2 iodine, 3 the rinse, 4 pink. "seen": 0 a color and a shape, 1 the four they make. "use": 0 what it tells and doesn't, 1 those that don't stain clearly. The first unless given. */
  step: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): GramBuild {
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
export const GramStain = component({
  describe:
    "The two kinds of bacterial wall, gram-positive and gram-negative, to one scale, and the Gram stain that tells them apart: its steps, what is seen, and what it is good for.",
  props,
  presets: "asset",
  render: (p: Props) => drawGramStain(buildOf(p)),
  anchors: (p: Props) => gramAnchors(buildOf(p)),
  bounds: () => GRAM_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(
      drawGramStain(buildOf({ ...p, outline: undefined })),
    );
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
