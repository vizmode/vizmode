/**
 * How the sickle cell mutation changes hemoglobin: ordinary hemoglobin
 * above and sickle hemoglobin below, under one oxygen pressure. "course"
 * shows the one letter, the one amino acid, and then takes the oxygen
 * away and gives it back: molecules stick, fibers grow, the cell bends,
 * and all of it is undone (notebooks/assets.md, "How one letter bends a
 * cell").
 *
 * After the letter, everything follows from the pressure. How many
 * molecules have let all their oxygen go is HemoglobinOxygen's model's
 * answer, the same for both hemoglobins; only those can join a fiber, and
 * only where the sixth amino acid is valine.
 */

import { HUES } from "./blood-group.ts";
import { lined } from "./cell-draw.ts";
import {
  closedAll,
  darker,
  dots,
  facets,
  put,
  ramp,
  rings,
  soft,
  strokes,
  TAU,
} from "./cell-geom.ts";
import { shown } from "./child-side.ts";
import { component, z } from "./component.ts";
import { AXIS, box, INK, lines, word } from "./deep-time.ts";
import { BASE_COLORS } from "./dna.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import {
  CHAIN,
  chainAt,
  fullAt,
  GRIP,
  HALF,
  HUE,
  KPA,
  molecule,
  PLACES,
  tenseAt,
} from "./hemoglobin-oxygen.ts";
import type { Pose } from "./hemoglobin-oxygen.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { drawnKeys } from "./unseen.ts";

export const LAST = 7;
export const ROWS = ["usual", "sickle"] as const;
export type Row = (typeof ROWS)[number];

// ----- The gene ---------------------------------------------------------------------------------------------------

/**
 * The start of the gene for hemoglobin's beta chain, as Dna and Ribosome
 * have it, and the amino acid each three letters stand for. The first
 * amino acid is cut off, so the chain is counted from the second.
 */
export const GENE: Readonly<Record<Row, readonly string[]>> = {
  usual: ["ATG", "GTG", "CAT", "CTG", "ACT", "CCT", "GAG", "GAG", "AAG"],
  sickle: ["ATG", "GTG", "CAT", "CTG", "ACT", "CCT", "GTG", "GAG", "AAG"],
};
export const ACIDS: Readonly<Record<Row, readonly string[]>> = {
  usual: ["Met", "Val", "His", "Leu", "Thr", "Pro", "Glu", "Glu", "Lys"],
  sickle: ["Met", "Val", "His", "Leu", "Thr", "Pro", "Val", "Glu", "Lys"],
};
/** The amino acid that differs, counted without the one cut off. */
export const SIXTH = 6;
/** How many amino acids a beta chain has. */
export const LONG = 146;

// ----- Oxygen, and what follows from it ------------------------------------------------------------------

/** The oxygen pressure at each count, in mmHg: the lungs, 40, the tissues, and the lungs again. */
export const PRESSURES = [100, 100, 100, 40, 20, 100, 100, 20] as const;
/** How many rounds are drawn from 5 to 6, standing for many. */
const ROUNDS = 2;
const stepOf = (c: number): number => Math.min(Math.floor(c), LAST - 1);
export const pressureAt = (c: number): number => {
  const i = stepOf(c);
  // The last fall is over early, and the cells lodge after it.
  const t = ramp(c - i, 0.05, i === LAST - 1 ? 0.62 : 0.9);
  if (i === 5) {
    return lerp(100, 20, 0.5 - 0.5 * libm.cos(t * ROUNDS * TAU));
  }
  return lerp(PRESSURES[i]!, PRESSURES[i + 1]!, t);
};
const TENSE = tenseAt(HALF.rest);
/**
 * What share of molecules have no oxygen on. Such a one is in the tense
 * form in all but one of 445,000.
 */
export const emptyAt = (p: number): number => {
  const [a, b] = [1 + GRIP.relaxed * p, 1 + GRIP.tense * p];
  return (1 + TENSE) / (a * a * a * a + TENSE * b * b * b * b);
};
/** The molecules drawn: each empties at a share of its own, the first soonest. */
export const MANY = 66;
const turnOf = (j: number): number => (j + 0.5) / MANY;
/** How far a molecule has emptied, from 0 to 1. */
export const emptied = (j: number, p: number): number =>
  ramp(emptyAt(p), 0.5 * turnOf(j), turnOf(j));
/**
 * How many oxygens a molecule holds, a whole number: by the same model,
 * what share holds none, one, two, three or four, and the molecules in
 * that order. So it holds none just when it counts as emptied.
 */
export const holds = (j: number, p: number): number => {
  const [a, b] = [GRIP.relaxed * p, GRIP.tense * p];
  const [whole, tense] = [(1 + a) * (1 + a), (1 + b) * (1 + b)];
  const all = whole * whole + TENSE * tense * tense;
  let [n, on, off] = [0, 1, TENSE];
  let upTo = (on + off) / all;
  while (n < PLACES && upTo <= turnOf(j)) {
    on *= (a * (PLACES - n)) / (n + 1);
    off *= (b * (PLACES - n)) / (n + 1);
    n += 1;
    upTo += (on + off) / all;
  }
  return n;
};
/**
 * How far a molecule has joined a fiber: only once it is empty, and only
 * sickle hemoglobin. The first two join each other.
 */
export const joined = (row: Row, j: number, p: number): number => {
  const t = turnOf(Math.max(1, j));
  return row === "usual" ? 0 : ramp(emptyAt(p), t, t + 0.006);
};
/** What share of the molecules is in fibers. */
export const inFibers = (row: Row, p: number): number =>
  Array.from({ length: MANY }, (_, j) => joined(row, j, p)).reduce(
    (a, b) => a + b,
    0,
  ) / MANY;
/** How far the rounds have left a cell bent with no fiber in it. */
const setAt = (row: Row, c: number): number =>
  row === "usual" ? 0 : 0.78 * ramp(c, 5.1, 5.95);
/** How far the cell is bent, from 0, round, to 1. */
export const bentAt = (row: Row, c: number): number =>
  Math.max(
    ramp(inFibers(row, pressureAt(c)), 0.06, 0.36),
    c <= 6 ? setAt(row, c) : 0,
  );

// ----- The marks ---------------------------------------------------------------------------------------------------

const COLOR = {
  charged: "#3b78c9",
  greasy: "#3f9b57",
  bead: "#9aa1a8",
  frame: AXIS,
  cell: HUES.cell,
  fiber: "#5a2438",
  plasma: HUES.plasma,
  wall: HUES.wall,
} as const;
const MIDDLES: Readonly<Record<Row, number>> = { usual: 1.38, sickle: -1.45 };
/** How far above its middle a row's words are. */
const HEAD = 1.34;
const NAMED: Readonly<Record<Row, string>> = {
  usual: "ordinary hemoglobin",
  sickle: "sickle hemoglobin",
};
const acidColor = (row: Row): string =>
  row === "usual" ? COLOR.charged : COLOR.greasy;

/** The sixth amino acid: charged, with its minus, or greasy, a smooth bump. */
const sixth = (row: Row, at: Vec, r: number): Element =>
  group({ key: row === "usual" ? "glutamicAcid" : "valine" }, [
    dots([[...at, r] as const], acidColor(row), { key: "dot" }),
    ...(row === "usual"
      ? [
          strokes(
            [
              [
                [at[0] - 0.5 * r, at[1]],
                [at[0] + 0.5 * r, at[1]],
              ],
            ],
            "#ffffff",
            0.24 * r,
            { key: "minus" },
          ),
        ]
      : []),
  ]);

const nameOf = (row: Row): Element[] => {
  const y = MIDDLES[row] + HEAD;
  return [
    group({ key: "swatch" }, [sixth(row, [-7.3, y + 0.1], 0.14)]),
    word("name", NAMED[row], [-7.02, y], 0.32, "left"),
  ];
};

// ----- The letter, and the amino acid -------------------------------------------------------------------

const LETTER = { wide: 0.46, tall: 0.62, gap: 0.2 } as const;
const codonAt = (i: number): number =>
  -7.0 + i * (3 * LETTER.wide + LETTER.gap);
const BASES: Readonly<Record<string, string>> = {
  A: BASE_COLORS.adenine,
  T: BASE_COLORS.thymine,
  G: BASE_COLORS.guanine,
  C: BASE_COLORS.cytosine,
};
/** How far the changed three have moved over their bead, from 0 to 1. */
const overBead = (c: number): number => ramp(c, 0.3, 0.6);
/** The changed three: with the others at 0, and at 1 over their bead. */
const changedAt = (row: Row, c: number): Vec => {
  const u = overBead(c);
  const [x] = beadAt(row, SIXTH - 1);
  return [
    lerp(codonAt(SIXTH), x - 1.5 * LETTER.wide, u),
    MIDDLES[row] + lerp(0.08, 0.56, u),
  ];
};
/** Threes of letters, each at its place, and the amino acids under them. */
const threes = (
  row: Row,
  all: readonly number[],
  at: (i: number) => Vec,
): Element[] => {
  const cells = all.flatMap((i) =>
    [0, 1, 2].map((k) => {
      const [x, y] = at(i);
      return { l: GENE[row][i]!.charAt(k), i, k, x: x + k * LETTER.wide, y };
    }),
  );
  return [
    ...["A", "T", "G", "C"].flatMap((l) => {
      const own = cells.filter((q) => q.l === l);
      return own.length === 0
        ? []
        : [
            facets(
              own.map((q) =>
                box(
                  q.x + 0.015,
                  q.y,
                  q.x + LETTER.wide - 0.015,
                  q.y + LETTER.tall,
                ),
              ),
              BASES[l]!,
              { key: `cells${l}` },
            ),
          ];
    }),
    ...cells.map((q) =>
      word(
        `letter${q.i}_${q.k}`,
        q.l,
        [q.x + LETTER.wide / 2, q.y + 0.17],
        0.4,
        "center",
        q.l === "G" ? INK : "#ffffff",
      ),
    ),
    ...all.map((i) => {
      const [x, y] = at(i);
      const own = i === SIXTH;
      return word(
        `acid${i}`,
        ACIDS[row][i]!,
        [x + 1.5 * LETTER.wide, y - (own ? 0.42 : 0.38)],
        own ? 0.42 : 0.28,
        "center",
        own ? acidColor(row) : AXIS,
      );
    }),
  ];
};
const gene = (row: Row, c: number): Element => {
  const [x, y] = changedAt(row, c);
  const all = GENE[row].map((_, i) => i);
  const still = (i: number): Vec => [codonAt(i), MIDDLES[row] + 0.08];
  return group({ key: "gene" }, [
    ...shown("others", 1 - ramp(c, 0.05, 0.3), () => [
      ...threes(
        row,
        all.filter((i) => i !== SIXTH),
        still,
      ),
      ...all.map((i) =>
        word(
          `place${i}`,
          i === 0 ? "cut off" : `${i}`,
          [codonAt(i) + 1.5 * LETTER.wide, still(i)[1] - 0.8],
          0.25,
        ),
      ),
    ]),
    // The one letter that differs, framed, in both.
    group({ key: "changedLetter" }, [
      ...threes(row, [SIXTH], () => [x, y]),
      path(
        closedAll([
          box(
            x + LETTER.wide,
            y - 0.03,
            x + 2 * LETTER.wide,
            y + LETTER.tall + 0.03,
          ),
        ]),
        {
          key: "frame",
          fill: null,
          stroke: COLOR.frame,
          width: 0.08,
          join: "round",
        },
      ),
    ]),
  ]);
};
/** The chain's amino acids as beads, in four lines, there and back. */
const BEADS = { across: 37, step: 0.27, left: -7.2, r: 0.088 } as const;
const beadAt = (row: Row, i: number): Vec => {
  const line = Math.floor(i / BEADS.across);
  const k = i % BEADS.across;
  return [
    BEADS.left + 0.1 + (line % 2 === 0 ? k : BEADS.across - 1 - k) * BEADS.step,
    MIDDLES[row] - 0.28 - 0.25 * line,
  ];
};
const outerOf = (row: Row, pose: Pose, held: number): Element[] => [
  molecule("molecule", pose, held),
  ...([2, 3] as const).map((i) =>
    group({ key: `on${i}` }, [sixth(row, outside(pose, i), 0.28 * pose.size)]),
  ),
];
/** The whole molecule beside its chain. */
const whole = (row: Row): Pose => ({
  at: [5.95, MIDDLES[row] - 0.02],
  size: 0.58,
  form: 1,
});
const protein = (row: Row, c: number): Element[] =>
  shown("protein", ramp(c, 0.6, 0.9), () => [
    group({ key: "betaChain" }, [
      strokes(
        [Array.from({ length: LONG }, (_, i) => beadAt(row, i))],
        COLOR.bead,
        0.03,
        { key: "thread" },
      ),
      dots(
        Array.from({ length: LONG }, (_, i) => i)
          .filter((i) => i !== SIXTH - 1)
          .map((i) => [...beadAt(row, i), BEADS.r] as const),
        COLOR.bead,
        { key: "beads" },
      ),
      // From the amino acid's name to its bead.
      strokes(
        [
          [
            [beadAt(row, SIXTH - 1)[0], MIDDLES[row] + 0.07],
            beadAt(row, SIXTH - 1),
          ],
        ],
        acidColor(row),
        0.05,
        { key: "lead" },
      ),
      sixth(row, beadAt(row, SIXTH - 1), 0.16),
    ]),
    ...(row === "usual"
      ? [
          "the sixth of the chain's 146 amino acids",
          "is glutamic acid, which has a charge",
        ]
      : [
          "the sixth of the chain's 146 amino acids",
          "is valine, which is greasy",
        ]
    ).map((said, i) =>
      word(
        `sixth${i}`,
        said,
        [-4.75, MIDDLES[row] + 0.8 - 0.4 * i],
        0.3,
        "left",
      ),
    ),
    ...outerOf(row, whole(row), PLACES),
    ...["in two of", "its four", "chains"].map((said, i) =>
      word(`where${i}`, said, [3.85, MIDDLES[row] + 0.22 - 0.38 * i], 0.3),
    ),
  ]);

// ----- Two molecules, close up ------------------------------------------------------------------------------

const NEAR = 0.41;
const LEFT: Vec = [-6.3, -0.42];
/** Where the sixth amino acid is on a molecule, and the pocket it can fit. */
const outside = (pose: Pose, i: 2 | 3): Vec => {
  const [at] = chainAt(i, pose);
  return [at[0] + (i === 2 ? 1 : -1) * CHAIN * pose.size * 0.97, at[1]];
};
export const pairAt = (row: Row, p: number): readonly [Pose, Pose] => {
  const form = 1 - emptied(0, p);
  const one: Pose = {
    at: [LEFT[0], MIDDLES[row] + LEFT[1]],
    size: NEAR,
    form,
  };
  const none: Pose = { at: [0, 0], size: NEAR, form };
  const [a, b] = [outside(one, 2), outside(none, 3)];
  const apart = lerp(0.42, 0, joined(row, 0, p));
  return [one, { at: [a[0] - b[0] + apart, a[1] - b[1]], size: NEAR, form }];
};
/** What the two close up hold: as many as most do, until they empty. */
const nearHold = (p: number): number =>
  Math.round(PLACES * (1 - emptied(0, p)));
const pair = (row: Row, p: number): Element => {
  const [one, two] = pairAt(row, p);
  const n = nearHold(p);
  const open = emptied(0, p);
  const [px, py] = outside(two, 3);
  const at = outside(one, 2);
  return group({ key: "closeUp" }, [
    molecule("molecule", one, n),
    molecule("neighbor", two, n),
    ...(open < 0.15
      ? []
      : [
          group({ key: "valinePocket" }, [
            dots([[px + 0.03, py, 0.16 * open + 0.035]], COLOR.greasy, {
              key: "rim",
            }),
            dots([[px + 0.03, py, 0.16 * open]], HUE.pocket, { key: "hole" }),
          ]),
        ]),
    sixth(row, [at[0] + 0.03, at[1]], 0.13),
  ]);
};

// ----- Many molecules ---------------------------------------------------------------------------------------------

const CROWD = { x: 0.35, step: 0.41, r: 0.135 } as const;
const ACROSS = 11;
/** Where the loose molecules lie, those in the middle lines first to empty. */
const LINES = [0.2, -0.2, 0.62, -0.62, 1.03, -1.03] as const;
/** How far the middle lines draw back from a short fiber's ends. */
const roomFor = (row: Row, p: number): number => {
  const n = MANY * inFibers(row, p);
  return Math.min(1, n) * Math.max(0, 0.27 - 0.02 * n);
};
const looseAt = (j: number, makeWay: number): Vec => {
  const line = j < 2 * ACROSS ? j % 2 : Math.floor(j / ACROSS);
  const k = j < 2 * ACROSS ? Math.floor(j / 2) : j % ACROSS;
  // From the middle of a line out, so that a fiber grows both ways.
  const from = (k % 2 === 0 ? -1 : 1) * Math.ceil(k / 2);
  const wander = 0.035 * libm.sin(7.3 * j + 1);
  const x = (from + (line % 2 === 0 ? 0.2 : -0.2)) * CROWD.step * 0.98;
  const back = line < 2 ? (x < 0 ? -makeWay : makeWay) : 0;
  return [CROWD.x + x + back, LINES[line]! + wander];
};
/** Places in the fiber: two strands, one half a step on from the other. */
const FIBER = { step: 0.3, apart: 0.28 } as const;
const fiberAt = (j: number): Vec => {
  const k = Math.floor(j / 2);
  const from = (k % 2 === 0 ? -1 : 1) * Math.ceil(k / 2);
  return [
    CROWD.x + (from + (j % 2) / 2) * FIBER.step,
    (j % 2 === 0 ? 0.5 : -0.5) * FIBER.apart,
  ];
};
/**
 * A molecule seen small: its four chains, each with its oxygen or
 * without, and further apart in the tense form.
 */
const small = (
  at: Vec,
  held: number,
  tense: number,
  turn: number,
): Element[] => {
  const d = CROWD.r * lerp(0.46, 0.56, tense);
  const lobes = [
    [-1, 1],
    [1, -1],
    [1, 1],
    [-1, -1],
  ].map(([x, y]) => {
    const [px, py] = put([x! * d, y! * d], at, turn);
    return [px, py, CROWD.r * 0.56] as const;
  });
  return [
    ...(held === PLACES
      ? []
      : [dots(lobes.slice(held), HUE.empty, { key: "emptyLobes" })]),
    ...(held === 0
      ? []
      : [dots(lobes.slice(0, held), HUE.full, { key: "fullLobes" })]),
  ];
};
const crowd = (row: Row, p: number): Element => {
  const makeWay = roomFor(row, p);
  const all = Array.from({ length: MANY }, (_, j) => {
    const u = joined(row, j, p);
    const [a, b] = [looseAt(j, makeWay), fiberAt(j)];
    const at: Vec = [lerp(a[0], b[0], u), MIDDLES[row] + lerp(a[1], b[1], u)];
    return {
      j,
      u,
      mark: group(
        { key: `m${j}` },
        small(at, holds(j, p), emptied(j, p), 1.7 * j * (1 - u)),
      ),
    };
  });
  const fiber = all.filter((m) => m.u > 0.5);
  return group({ key: "many" }, [
    group(
      { key: "looseMolecules" },
      all.filter((m) => m.u <= 0.5).map((m) => m.mark),
    ),
    ...(fiber.length === 0
      ? []
      : [
          group(
            { key: "fiber" },
            fiber.map((m) => m.mark),
          ),
        ]),
  ]);
};

// ----- The cell -----------------------------------------------------------------------------------------------------

/** The radius of a sickled cell's middle line, and how far it sits up. */
const BEND = 1.12;
const RISE = 0.28;
/** A cell's outline: round, to a sickle as it bends. */
export const cellOutline = (
  at: Vec,
  r: number,
  bent: number,
  turn: number,
): Vec[] =>
  Array.from({ length: 64 }, (_, k): Vec => {
    const a = (k / 64) * TAU;
    const [c, s] = [libm.cos(a), libm.sin(a)];
    const round: Vec = [c, s];
    // Along a bent middle line, widest at its middle and drawn to points.
    const b = (1.42 * c) / BEND;
    const out = BEND + 0.36 * s;
    const sickle: Vec = [out * libm.sin(b), out * libm.cos(b) - BEND + RISE];
    return put(
      [
        r * lerp(round[0], sickle[0], bent),
        r * lerp(round[1], sickle[1], bent),
      ],
      at,
      turn,
    );
  });
/** A point in a cell: along its middle line and across it, in its radii. */
const within = (
  at: Vec,
  r: number,
  bent: number,
  turn: number,
  [s, v]: Vec,
): Vec => {
  const b = s / BEND;
  const out = BEND + v;
  return put(
    [
      r * lerp(s, out * libm.sin(b), bent),
      r * lerp(v, out * libm.cos(b) - BEND + RISE, bent),
    ],
    at,
    turn,
  );
};
/** The fibers within a cell, along its bent middle line. */
const cellFibers = (at: Vec, r: number, bent: number, turn: number): Vec[][] =>
  [-0.2, -0.07, 0.07, 0.2].map((v, i) =>
    Array.from({ length: 13 }, (_, k): Vec => {
      const long = 0.95 - 0.55 * Math.abs(v) - 0.04 * (i % 2);
      return within(at, r, bent, turn, [long * ((k / 12) * 2 - 1), v]);
    }),
  );
const redOf = (p: number): string =>
  mix(darker(COLOR.cell, 0.2), COLOR.cell, clamp(fullAt(p, TENSE)));
const cell = (row: Row, c: number, p: number): Element => {
  const at: Vec = [5.1, MIDDLES[row]];
  const bent = bentAt(row, c);
  const f = ramp(inFibers(row, p), 0.03, 0.3);
  const color = redOf(p);
  const turn = -0.45 * bent;
  return group({ key: "cell" }, [
    soft([cellOutline(at, 1, bent, turn)], color, { key: "body" }),
    ...shown("dip", 1 - ramp(bent, 0, 0.5), () => [
      dots([[...at, 0.42] as const], darker(color, 0.07), { key: "middle" }),
    ]),
    ...shown("cellFibers", f, () => [
      strokes(cellFibers(at, 1, bent, turn), COLOR.fiber, 0.05, {
        key: "lines",
      }),
    ]),
  ]);
};

// ----- A small vessel ---------------------------------------------------------------------------------------------

/** Half the vessel's height along it: wide, then too narrow for a round cell to pass unfolded. */
export const halfHeight = (x: number): number =>
  lerp(1.0, 0.37, ramp(x, -2.4, -0.2) * (1 - ramp(x, 4.6, 6.6)));
export const CELL = 0.56;
export interface Passing {
  readonly at: Vec;
  readonly bent: number;
  readonly turn: number;
}
/** Cells of ordinary hemoglobin going by, one after another. */
export const passing = (t: number): Passing[] =>
  [-6.4, -5.2, -4.0, -2.75, -1.0, 1.05, 3.1, 5.2].map((x, i) => ({
    at: [x - 1.4 * (1 - t), i < 3 ? (i % 2 === 0 ? 0.38 : -0.38) : 0],
    bent: 0,
    turn: 0,
  }));
/** Where the sickled cells come to rest, the first of them lodged. */
export const LODGED: readonly (readonly [number, number, number])[] = [
  [-1.35, -0.06, 1.15],
  [-2.2, 0.32, 0.5],
  [-2.6, -0.46, 3.0],
  [-3.65, 0.2, 1.75],
  [-4.5, -0.46, 0.1],
  [-4.85, 0.45, 2.7],
  [-6.1, -0.05, 0.8],
];
/** They come in round, one behind another, and bend as the oxygen goes. */
export const lodging = (c: number): Passing[] => {
  const t = ramp(c - (LAST - 1), 0.42, 0.97);
  const bent = ramp(inFibers("sickle", pressureAt(c)), 0.06, 0.36);
  return LODGED.map(([x, y, turn], i) => ({
    // Further apart the further back, so that none runs into the next.
    at: [x - (1 - t) * (1.7 + 0.62 * i), y * lerp(0.85, 1, bent)],
    bent,
    turn,
  }));
};
const vesselWall = (y: number): Vec[][] =>
  [1, -1].map((side) =>
    Array.from({ length: 41 }, (_, k): Vec => {
      const x = lerp(-7.4, 7.4, k / 40);
      return [x, y + side * (halfHeight(x) + 0.07)];
    }),
  );
/** A round cell folded to the vessel's width, as long as it must be to hold the same. */
export const folded = ([x, y]: Vec): Vec[] => {
  const h = Math.min(CELL, halfHeight(x) - 0.05);
  const long = (CELL * CELL) / h;
  const tight = ramp(h, 0.55, 0.32);
  return Array.from({ length: 40 }, (_, k): Vec => {
    const a = (k / 40) * TAU;
    // Its back end hollowed, as a cell is dented in a capillary.
    const c = libm.cos(a);
    const dent =
      0.3 * tight * (c < 0 ? c * c : 0) * (1 - libm.sin(a) * libm.sin(a));
    return [x + long * (c + dent), y + h * libm.sin(a)];
  });
};
const vessel = (row: Row, c: number): Element => {
  const t = ramp(c, LAST - 0.7, LAST - 0.05);
  const y = MIDDLES[row] - 0.02;
  const p = pressureAt(c);
  const color = redOf(p);
  const f = ramp(inFibers(row, p), 0.03, 0.3);
  const walls = vesselWall(y);
  const all = row === "usual" ? passing(t) : lodging(c);
  return group({ key: "vessel" }, [
    facets([[...walls[0]!, ...walls[1]!.toReversed()]], COLOR.plasma, {
      key: "plasma",
    }),
    strokes(walls, COLOR.wall, 0.13, { key: "wall" }),
    group(
      { key: "cell" },
      // Each fades in as it comes in at the vessel's end.
      all.flatMap((q, i) =>
        shown(`cell${i}`, ramp(q.at[0], -6.85, -6.5), () => {
          const at: Vec = [q.at[0], y + q.at[1]];
          const body =
            row === "usual"
              ? folded(at)
              : cellOutline(at, CELL, q.bent, q.turn);
          return [
            soft([body], color, { key: "body" }),
            rings([body], darker(color, 0.17), 0.03, { key: "edge" }),
            ...shown("cellFibers", f, () => [
              strokes(
                cellFibers(at, CELL, q.bent, q.turn).slice(1, 3),
                COLOR.fiber,
                0.035,
                { key: "lines" },
              ),
            ]),
          ];
        }),
      ),
    ),
  ]);
};

// ----- The pressure ------------------------------------------------------------------------------------------------

const BAR = { left: -3.6, right: 2.6, y: -3.0 } as const;
const onBar = (p: number): number => lerp(BAR.left, BAR.right, p / 100);
const gauge = (c: number): Element[] =>
  shown("pressure", ramp(c, 1.3, 1.6), () => {
    const p = pressureAt(c);
    const x = onBar(p);
    return [
      word("said", "oxygen pressure", [-3.85, BAR.y - 0.09], 0.3, "right"),
      lines(
        [
          [
            [BAR.left, BAR.y],
            [BAR.right, BAR.y],
          ],
          ...[0, 20, 40, 60, 80, 100].map((q): Vec[] => [
            [onBar(q), BAR.y],
            [onBar(q), BAR.y - 0.1],
          ]),
        ],
        0.04,
        { key: "bar" },
      ),
      ...[0, 20, 40, 60, 80, 100].map((q) =>
        word(`at${q}`, `${q}`, [onBar(q), BAR.y - 0.34], 0.22),
      ),
      strokes(
        [
          [
            [BAR.left, BAR.y],
            [x, BAR.y],
          ],
        ],
        HUE.oxygenRim,
        0.13,
        { key: "level" },
      ),
      dots([[x, BAR.y, 0.17]], HUE.oxygenRim, { key: "rim" }),
      dots([[x, BAR.y, 0.13]], HUE.oxygen, { key: "mark" }),
      word(
        "reading",
        `${Math.round(p)} mmHg (${(p * KPA).toFixed(1)} kPa)`,
        [2.95, BAR.y - 0.1],
        0.3,
        "left",
      ),
    ];
  });

// ----- The words ----------------------------------------------------------------------------------------------------

const SAID: readonly (readonly [string, string])[] = [
  [
    "in the gene for hemoglobin's beta chain, one letter differs:",
    "GAG has become GTG",
  ],
  [
    "so one amino acid in the chain differs, the sixth:",
    "valine, not glutamic acid",
  ],
  [
    "full of oxygen, as in the lungs, the two are alike:",
    "the pocket that valine would fit is shut",
  ],
  [
    "a molecule that lets its oxygen go turns to its tense form;",
    "its pocket opens, and a neighbor's valine fits in",
  ],
  [
    "with less oxygen, more molecules join on, into long, stiff",
    "fibers, and the fibers bend the cell into a sickle",
  ],
  [
    "oxygen comes back, the pockets shut, the fibers come apart,",
    "and the cell is round again",
  ],
  [
    "but each round wears its membrane, and after many",
    "it stays bent with no fibers in it",
  ],
  [
    "stiff with fibers, a cell can't fold to pass a small vessel,",
    "and it lasts about 10 to 20 days, not 120",
  ],
];
const captions = (row: Row, c: number, p: number): Element[] => {
  const y = MIDDLES[row] + HEAD;
  const empty = Array.from({ length: MANY }, (_, j) => j).filter(
    (j) => emptied(j, p) >= 1,
  ).length;
  const stuck = Array.from({ length: MANY }, (_, j) => j).filter(
    (j) => joined(row, j, p) > 0.5,
  ).length;
  const bent = bentAt(row, c);
  return [
    word(
      "counts",
      empty === 0
        ? `all ${MANY} hold oxygen`
        : `${empty} of ${MANY} empty, ${stuck === 0 ? "none" : stuck} joined`,
      [CROWD.x, y],
      0.28,
    ),
    word(
      "shape",
      bent < 0.12
        ? "round"
        : inFibers(row, p) > 0.2
          ? "bent, and stiff"
          : bent > 0.5
            ? "bent"
            : "bending",
      [5.1, y],
      0.28,
    ),
  ];
};

// ----- The drawing --------------------------------------------------------------------------------------------------

const stages = (c: number): readonly [number, number, number] => [
  1 - ramp(c, 1.03, 1.25),
  ramp(c, 1.3, 1.55) * (1 - ramp(c, 6.03, 6.2)),
  ramp(c, 6.24, 6.45),
];
const drawing = (c: number): Element[] => {
  const now = Math.ceil(c - 0.05);
  const p = pressureAt(c);
  const [first, second, third] = stages(c);
  return [
    ...ROWS.map((row) =>
      group({ key: `${row}Hemoglobin` }, [
        ...nameOf(row),
        ...shown("letters", first, () => [gene(row, c), ...protein(row, c)]),
        ...shown("following", second, () => [
          pair(row, p),
          crowd(row, p),
          cell(row, c, p),
          ...captions(row, c, p),
        ]),
        ...shown("flow", third, () => [vessel(row, c)]),
      ]),
    ),
    ...gauge(c),
    word("title", SAID[now]![0], [-7.45, 3.94], 0.38, "left"),
    word("titleToo", SAID[now]![1], [-7.45, 3.47], 0.38, "left"),
  ];
};

export interface SickleBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}
export const drawSickleCell = (b: SickleBuild): Element[] => [
  group(
    { key: "sickleCell", trueColor: true, scaleWidth: true },
    lined(
      drawing(b.course),
      b.outline,
      ROWS.map((row) => `${row}Hemoglobin`),
      ["body", "cellsA", "cellsT", "cellsG", "cellsC"],
    ),
  ),
];
export const SICKLE_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.38, 7.6, 4.25,
];

/** Where a label for each part ends: on the sickle hemoglobin's, but for what only the other shows. */
export function sickleAnchors(c: number): Record<string, Vec> {
  const p = pressureAt(c);
  const [first, second, third] = stages(c);
  const row = "sickle";
  const y = MIDDLES[row];
  const swatch = (r: Row): Vec => [-7.36, MIDDLES[r] + HEAD + 0.15];
  const inChain = (pose: Pose): Vec => {
    const [at, turn] = chainAt(0, pose);
    return put([-0.45 * CHAIN * pose.size, 0], at, turn);
  };
  const dot = (r: Row): Vec => {
    if (first > 0.3 && c > 0.7) {
      const [x, up] = beadAt(r, SIXTH - 1);
      return [x, up + 0.08];
    }
    if (second > 0.3) {
      const [x, up] = outside(pairAt(r, p)[0], 2);
      return [x + 0.03, up + 0.07];
    }
    return swatch(r);
  };
  const bent = bentAt(row, c);
  const turn = -0.45 * bent;
  const at: Vec = [5.1, y];
  const lone = LODGED[3]!;
  const lobe = (r: Row, j: number): Vec => {
    const u = joined(r, j, p);
    const makeWay = roomFor(r, p);
    const [a, b] = [looseAt(j, makeWay), fiberAt(j)];
    const d = CROWD.r * lerp(0.46, 0.56, emptied(j, p));
    return put(
      [d, d],
      [lerp(a[0], b[0], u), MIDDLES[r] + lerp(a[1], b[1], u)],
      1.7 * j * (1 - u),
    );
  };
  return {
    usualHemoglobin: swatch("usual"),
    sickleHemoglobin: swatch("sickle"),
    glutamicAcid: dot("usual"),
    valine: dot("sickle"),
    ...(first > 0.3
      ? {
          changedLetter: [
            changedAt(row, c)[0] + 1.5 * LETTER.wide,
            changedAt(row, c)[1] - 0.03,
          ] as Vec,
        }
      : {}),
    ...(first > 0.3 && c > 0.7
      ? { betaChain: beadAt(row, 20), molecule: inChain(whole(row)) }
      : {}),
    ...(second > 0.3
      ? {
          molecule: inChain(pairAt(row, p)[0]),
          looseMolecules: lobe("usual", MANY - 1),
          cell: within(at, 1, bent, turn, [0.6, 0.29]),
        }
      : {}),
    ...(second > 0.3 && emptied(0, p) > 0.3
      ? { valinePocket: outside(pairAt("usual", p)[1], 3) }
      : {}),
    ...(second > 0.3 && joined(row, 0, p) > 0.5 ? { fiber: lobe(row, 0) } : {}),
    ...(second > 0.3 && inFibers(row, p) > 0.15
      ? { cellFibers: within(at, 1, bent, turn, [0, 0.07]) }
      : {}),
    ...(third > 0.3
      ? {
          vessel: [2.2, y] as Vec,
          ...(c >= LAST
            ? {
                cell: within(
                  [lone[0], y - 0.02 + lone[1]],
                  CELL,
                  1,
                  lone[2],
                  [0, 0.24],
                ),
              }
            : {}),
        }
      : {}),
    ...(c > 1.5 ? { pressure: [onBar(p), BAR.y] as Vec } : {}),
  };
}
const DRAWN: Readonly<Record<string, string>> = {
  gene: 'is drawn at "course" 0 and 1',
  changedLetter: 'is drawn at "course" 0 and 1',
  betaChain: 'is drawn at "course" 1, the chain of 146',
  molecule: 'is drawn at "course" 1 to 6',
  neighbor: 'is drawn at "course" 2 to 6',
  many: 'is drawn at "course" 2 to 6',
  looseMolecules: 'is drawn at "course" 2 to 6',
  valinePocket: 'is drawn at "course" 3, once the oxygen has gone',
  fiber: 'is drawn at "course" 4, with little oxygen',
  cell: 'is drawn at "course" 2 to 7',
  cellFibers: 'is drawn at "course" 4, with little oxygen',
  vessel: 'is drawn at "course" 7',
  pressure: 'is drawn at "course" 2 to 7',
};

const props = z.object({
  asset: z.string().optional(),
  course: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): SickleBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, the letter, to ${LAST}, a small vessel, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const SickleCell = component({
  describe:
    "How the sickle cell mutation changes hemoglobin: one letter, one amino acid, and as oxygen leaves, molecules that stick into fibers and bend the red cell, beside ordinary hemoglobin.",
  props,
  presets: "asset",
  render: (p: Props) => drawSickleCell(buildOf(p)),
  anchors: (p: Props) => sickleAnchors(buildOf(p).course),
  bounds: () => SICKLE_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawSickleCell(buildOf(p)));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
