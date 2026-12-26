/**
 * Gastrulation (notebooks/assets.md, "Gastrulation"): a flat disc of two
 * layers of cells becomes one of three, seen from above and cut across; and
 * what each layer goes on to make, in a later body cut across.
 *
 * `cellsAt` says where every cell is at a step. Both views draw what it
 * says: the disc from above draws all of them, and the cut those of the
 * three rows it goes through, which never leave their rows. No cell is made
 * and none is lost.
 */

import { lined, part } from "./cell-draw.ts";
import {
  TAU,
  add,
  dots,
  facets,
  hoops,
  rings,
  soft,
  spoke,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { eased } from "./photosynthesis.ts";
import { through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const GASTRULATION_VIEWS = ["disc", "body"] as const;
export type GastrulationView = (typeof GASTRULATION_VIEWS)[number];
export const LAST_STEP = 4;
export const LAST_LAYER = 3;

export interface GastrulationBuild {
  readonly shows: GastrulationView;
  readonly step: number;
  readonly layer: number;
  readonly outline?: string | undefined;
}

// ----- Every cell, at a step ----------------------------------------------------------------------------

/** What a cell goes on to be part of; the lower layer it begins with is moved aside. */
export type Fate = "ectoderm" | "mesoderm" | "endoderm" | "lowerLayer";
export interface Cell {
  readonly id: string;
  readonly fate: Fate;
  /** Which of the disc's rows it began in, from the tail. */
  readonly row: number;
  /** 1 to the right of the middle, -1 to the left. */
  readonly side: 1 | -1;
  /** Its place in the disc, whose half width is 1: across, and toward the head. */
  readonly at: Vec;
  /** 1 in the top layer, 0 in the lowest, and between on its way. */
  readonly up: number;
  /** How far it has left the top layer: 0 in it, 1 among the others. */
  readonly inward: number;
  /** How far it has let go of the others in its sheet, and rounded. */
  readonly loose: number;
  /** How wide it is across the disc. */
  readonly wide: number;
}

/** The disc's length over its width. */
export const LONG = 1.4;
/** Rows go in threes, whose cells take turns across, so that a cut through three shows each. */
const THREES = 8;
export const ROWS = 3 * THREES;
/** The streak grows over the tail half of the disc. */
const STREAKED = 4;
/** The three that the cut goes through. */
export const CUT = 1;
const yOf = (row: number): number => LONG * (-1 + (2 * (row + 0.5)) / ROWS);
export const CUT_Y = yOf(3 * CUT + 1);
/** Half the disc's width at a height. */
export const edgeAt = (y: number): number =>
  Math.sqrt(Math.max(0, 1 - (y / LONG) * (y / LONG)));
/** How many cells a three has on a side, and how many of them go in. */
const HOLDS = 24;
const numbers = (three: number) => {
  const wide = edgeAt(yOf(3 * three + 1)) / edgeAt(CUT_Y);
  const top = Math.round(HOLDS * wide);
  const goes = three < STREAKED;
  return {
    top,
    first: goes ? Math.round((top * 5) / HOLDS) : 0,
    later: goes ? Math.round((top * 8) / HOLDS) : 0,
    lower: Math.max(3, Math.round(8 * wide)),
  };
};
/** When the streak reaches a three, and when its cells begin to go in. */
const LATE = 0.07;
export const streakAt = (step: number): number =>
  STREAKED * eased(step, 0.1, 1);
const goneIn = (three: number, step: number): number => {
  const { first, later } = numbers(three);
  const t = step - LATE * (three - CUT);
  return first * clamp((t - 1.05) / 0.85) + later * clamp((t - 2.05) / 1.05);
};
/** When the cell that is `n`th from the middle begins to leave. */
const leavesAt = (three: number, n: number): number => {
  const { first, later } = numbers(three);
  const t =
    n < first ? 1.05 + (0.85 * n) / first : 2.05 + (1.05 * (n - first)) / later;
  return t + LATE * (three - CUT);
};
const DOWN = { endoderm: 0.42, mesoderm: 0.34 } as const;
/** A cell's half width once it is loose. */
const ROUND = 0.055;

/** Every cell of the embryo at a step. */
export function cellsAt(step: number): Cell[] {
  const all: Cell[] = [];
  for (let three = 0; three < THREES; three++) {
    const { top, first, later, lower } = numbers(three);
    const gone = goneIn(three, step);
    // How far out the first cells to go in have pushed the lower layer.
    let front = 0;
    for (const side of [-1, 1] as const) {
      for (let n = 0; n < top; n++) {
        const row = 3 * three + (n % 3);
        const y = yOf(row);
        const fate: Fate =
          n < first ? "endoderm" : n < first + later ? "mesoderm" : "ectoderm";
        const each = 1 / (top - gone);
        const id = `${side < 0 ? "left" : "right"}${three}n${n}`;
        const from = Math.max(0, (n - gone) * each);
        const to = Math.max(0, (n + 1 - gone) * each);
        const began = fate === "ectoderm" ? Infinity : leavesAt(three, n);
        if (step <= began) {
          all.push({
            id,
            fate,
            row,
            side,
            at: [(side * edgeAt(y) * (from + to)) / 2, y],
            up: 1,
            inward: 0,
            loose: 0,
            wide: to - from,
          });
          continue;
        }
        const s = step - began;
        const under = fate === "endoderm";
        const down = under ? DOWN.endoderm : DOWN.mesoderm;
        const inward = eased(s, 0, down);
        const loose = eased(s, 0, 0.6 * down);
        const spreads = eased(
          s,
          (under ? 0.6 : 0.3) * down,
          Math.min(1.35, LAST_STEP - began),
        );
        const nth = under ? n : n - first;
        const many = under ? first : later;
        const ends = 1 - (nth + 0.5) / many;
        const starts = lerp(each / 2, ROUND * 1.05, inward);
        const across = lerp(starts, ends, spreads);
        const wide = lerp(
          lerp(Math.min(each, 2 * ROUND), 2 * ROUND, loose),
          under ? 1 / many : 2.2 * ROUND,
          spreads,
        );
        // Those in front of the cut spread toward the head, to fill the disc there.
        const ahead = 3 * (CUT + 1);
        const reach =
          row < ahead
            ? row
            : ahead + (row - ahead) * 3 + (Math.floor(n / 3) % 3);
        const forward = lerp(y, yOf(reach), spreads);
        all.push({
          id,
          fate,
          row,
          side,
          at: [side * edgeAt(forward) * across, forward],
          up: under
            ? 1 - inward
            : lerp(1, 0.5 + (nth % 2 === 0 ? 0.09 : -0.09), inward),
          inward,
          loose,
          wide,
        });
        if (n === 0) {
          front = inward * (across + wide / 2);
        }
      }
    }
    if (three >= STREAKED) {
      front = eased(step, 1.9 + 0.1 * (three - STREAKED), 3.1);
    }
    const past = 0.42 * front;
    for (const side of [-1, 1] as const) {
      for (let n = 0; n < lower; n++) {
        const across = lerp(front, 1 + past, (n + 0.5) / lower);
        const row = 3 * three + (n % 3);
        const y = yOf(row);
        const edge = edgeAt(y);
        // Past the disc's edge they go straight out, those on the cut along it.
        const out = Math.max(0, across - 1);
        const to: Vec =
          three === CUT
            ? [edge * across, y]
            : [edge * Math.min(1, across) + out * edge, y * (1 + 0.28 * out)];
        all.push({
          id: `${side < 0 ? "left" : "right"}${three}low${n}`,
          fate: "lowerLayer",
          row,
          side,
          at: [side * to[0], to[1]],
          up: 0,
          inward: 1,
          loose: 1,
          wide: (1 + past - front) / lower,
        });
      }
    }
  }
  return all;
}
/** Three cells to follow, all on the cut's line, by where they end. */
export const FOLLOWED = [
  { key: "firstIn", id: `right${CUT}n1`, says: "1", fate: "endoderm" },
  { key: "laterIn", id: `left${CUT}n10`, says: "2", fate: "mesoderm" },
  { key: "staysOn", id: `left${CUT}n22`, says: "3", fate: "ectoderm" },
] as const;

// ----- The colors, and the words ---------------------------------------------------------------------------

/** Each layer in the color textbooks give it. */
export const LAYER = {
  ectoderm: "#6aa5dd",
  mesoderm: "#e0705f",
  endoderm: "#eec04a",
  lowerLayer: "#b3aea6",
} as const;
const HUE = {
  disc: "#dce9f5",
  rim: "#9db4c9",
  streak: "#2f5578",
  cut: "#8a5fc7",
  said: "#6f6a75",
  body: "#f4e3da",
  hollow: "#fbf4ec",
  tag: "#ffffff",
} as const;
const BEHIND = { container: false } as const;
const FAINT = 0.22;
const titles = (title: string, line: string): Element[] => [
  word("title", title, [-7.45, 3.85], 0.44, "left"),
  word("subtitle", line, [-7.45, 3.35], 0.31, "left"),
];
/** A cell's color: the top layer's while in it, then its own. */
const colorOf = (c: Cell): string =>
  c.fate === "lowerLayer"
    ? LAYER.lowerLayer
    : mix(LAYER.ectoderm, LAYER[c.fate], c.inward);

// ----- The disc, from above -----------------------------------------------------------------------------------

export const TOP = { at: [-5.15, 0.05] as Vec, k: 1.52 } as const;
/** How far apart the rows lie, from above. */
const ROW_GAP = (2 * LONG * TOP.k) / ROWS;
export const fromAbove = ([x, y]: Vec): Vec => [
  TOP.at[0] + TOP.k * x,
  TOP.at[1] + TOP.k * y,
];
/** How far the cut's line goes to each side. */
const CUT_LONG = 2.2;
const FATES = ["lowerLayer", "endoderm", "mesoderm", "ectoderm"] as const;
/** A number on a cell to follow, its rim the color of the cell. */
const tag = (key: string, says: string, at: Vec, color: string): Element =>
  group({ key }, [
    dots([[...at, 0.18]], color, { key: "rim", ...BEHIND }),
    dots([[...at, 0.14]], INK, { key: "dot", ...BEHIND }),
    word("number", says, [at[0], at[1] - 0.075], 0.21, "center", HUE.tag),
  ]);

function above(step: number, cells: readonly Cell[]): Element[] {
  const oval = (k: number): Vec[] =>
    Array.from({ length: 72 }, (_, i) =>
      fromAbove([
        k * libm.cos((TAU * i) / 72),
        k * LONG * libm.sin((TAU * i) / 72),
      ]),
    );
  const spot = (c: Cell, r: number) => [...fromAbove(c.at), r] as const;
  // Within the lower layers, the deepest first, seen as through the top one.
  const under = FATES.slice(0, 3).map((f) =>
    group(
      { key: f },
      cells
        .filter((c) => c.fate === f && c.inward > 0)
        .reduce<{ color: string; r: number; of: Cell[] }[]>((sets, c) => {
          const color = colorOf(c);
          const last = sets.find((s) => s.color === color);
          const r =
            f === "lowerLayer" ? 0.07 : f === "endoderm" ? 0.088 : 0.072;
          if (last === undefined) {
            sets.push({ color, r, of: [c] });
          } else {
            last.of.push(c);
          }
          return sets;
        }, [])
        .map((s) =>
          dots(
            s.of.map((c) => spot(c, s.r)),
            s.color,
            BEHIND,
          ),
        ),
    ),
  );
  const tip = (streakAt(step) / STREAKED) * LONG;
  const tail = fromAbove([0, -LONG * 0.985]);
  const front = fromAbove([0, -LONG * 0.985 + tip]);
  const cutAt = fromAbove([0, CUT_Y])[1];

  return part("fromAbove", [
    facets([oval(1)], HUE.disc, { key: "sheet", ...BEHIND }),
    ...under,
    group({ key: "topLayer" }, [
      hoops(
        cells
          .filter((c) => c.inward === 0)
          .map((c) =>
            spot(
              c,
              0.47 * Math.sqrt(ROW_GAP * 3 * c.wide * edgeAt(c.at[1]) * TOP.k),
            ),
          ),
        LAYER.ectoderm,
        0.028,
        { key: "cells" },
      ),
    ]),
    rings([oval(1)], HUE.rim, 0.05),
    ...(tip > 0.02
      ? [
          group({ key: "streak" }, [
            lines([[tail, front]], 0.11, { key: "groove", stroke: HUE.streak }),
            dots([[...front, 0.1]], HUE.streak, { key: "end", ...BEHIND }),
          ]),
        ]
      : []),
    group({ key: "cutLine" }, [
      lines(
        [
          [
            [TOP.at[0] - CUT_LONG, cutAt],
            [TOP.at[0] + CUT_LONG, cutAt],
          ],
        ],
        0.035,
        { key: "line", stroke: HUE.cut, dash: [0.12, 0.09] },
      ),
    ]),
    word("headEnd", "head end", [-3.95, 2.02], 0.25, "left"),
    word("tailEnd", "tail end", [-3.95, -2.12], 0.25, "left"),
    word(
      "aboveSaid",
      "from above, as if you could see through it",
      [-7.45, 2.72],
      0.25,
      "left",
      HUE.said,
    ),
  ]);
}

// ----- The cut across --------------------------------------------------------------------------------------------

export const SIDE = { x: 2.62, k: 3.05, top: 1.95 } as const;
/** How high the top layer's foot, the middle and the lowest layer lie. */
const levels = (step: number) => {
  const thin = goneIn(CUT, step) / numbers(CUT).top;
  const tall = lerp(0.95, 0.5, eased(thin, 0, 0.63));
  const foot = SIDE.top - tall;
  const low = lerp(foot - 0.17, 0.18, eased(step, 1, 2.6));
  return { tall, foot, low };
};
/** How far the groove dips at a place across the cut. */
const dips = (x: number, step: number): number => {
  const open = eased(streakAt(step), CUT, CUT + 1);
  return 0.24 * open * libm.exp(-(x / 0.11) * (x / 0.11));
};
/** Cells of the cut, by where they are in it. */
export const inCut = (cells: readonly Cell[]): Cell[] =>
  cells.filter((c) => Math.floor(c.row / 3) === CUT);
export function onCut(c: Cell, step: number): Vec {
  const { tall, foot, low } = levels(step);
  const x = c.side * Math.abs(c.at[0] / edgeAt(c.at[1]));
  const sheet = foot + tall / 2;
  const y = lerp(low, sheet, c.up);
  // Past the disc's edge the lower layer turns down, to line the yolk sac.
  const past = Math.max(0, Math.abs(x) - 1);
  return [
    SIDE.x + SIDE.k * x,
    y - 0.6 * dips(x, step) * c.up - 3.2 * past * past,
  ];
}
/** A cell's outline: a column in a sheet, rounder when loose. */
function shapeOf(c: Cell, step: number): Vec[] {
  const [x, y] = onCut(c, step);
  const { tall } = levels(step);
  const w = Math.max(0.02, SIDE.k * c.wide - 0.025);
  const flat = c.fate === "lowerLayer" ? 0.2 : 0.24;
  const small = c.fate === "mesoderm" ? 0.3 : flat;
  const h = lerp(tall, small, c.loose);
  const round = lerp(0.35, c.fate === "mesoderm" ? 1 : 0.7, c.loose);
  const shape: Vec[] = Array.from({ length: 20 }, (_, i) => {
    const a = (TAU * (i + 0.5)) / 20;
    const [cx, cy] = [libm.cos(a), libm.sin(a)];
    // From a box to an oval.
    const k = lerp(1 / Math.max(Math.abs(cx), Math.abs(cy)), 1, round);
    return [(w / 2) * cx * k, (h / 2) * cy * k];
  });
  if (c.inward > 0 || c.fate === "lowerLayer") {
    return shape.map((p) => add([x, y], p));
  }
  // In the sheet each side of a cell follows the groove, and none leaves a gap.
  const middle = (x - SIDE.x) / SIDE.k;
  return shape.map(([dx, dy]) => {
    const here = middle + dx / SIDE.k;
    const own = lerp(0.2, 1, dy / h + 0.5);
    return [x + dx, y + dy + 0.6 * dips(middle, step) - dips(here, step) * own];
  });
}

function across(step: number, cells: readonly Cell[]): Element[] {
  const own = inCut(cells);
  const { foot } = levels(step);
  return part("cut", [
    ...FATES.map((f) =>
      group(
        { key: f },
        own
          .filter((c) => c.fate === f)
          .map((c) =>
            soft([shapeOf(c, step)], colorOf(c), { key: c.id, ...BEHIND }),
          ),
      ),
    ),
    ...(step > 0.6
      ? [
          word(
            "streakSaid",
            "the streak",
            [SIDE.x, 2.2],
            0.25,
            "center",
            HUE.said,
          ),
        ]
      : []),
    word(
      "cutSaid",
      "cut across, along the dashed line",
      [7.4, 2.72],
      0.25,
      "right",
      HUE.said,
    ),
    word(
      "under",
      "yolk sac below",
      [SIDE.x, Math.min(foot - 1.35, -0.42)],
      0.22,
      "center",
      HUE.said,
    ),
  ]);
}

/** What the step is, in its words. */
export const STEPS = [
  "Two flat layers of cells. The body will come from the top one.",
  "A groove, the primitive streak, forms at the tail end and grows forward.",
  "Cells of the top layer move to the streak and in. The first make the endoderm.",
  "Cells that go in later spread out in between. They make the mesoderm.",
  "The cells that stayed on top are the ectoderm. Now there are three layers.",
] as const;

function key(step: number): Element[] {
  const rows = [
    {
      k: "ectodermSaid",
      color: LAYER.ectoderm,
      says: step < 3.5 ? "top layer" : "ectoderm: stayed on top",
      n: step < 3.5 ? "" : "3",
      from: 0,
    },
    {
      k: "mesodermSaid",
      color: LAYER.mesoderm,
      says: "mesoderm: went in later",
      n: "2",
      from: 2.5,
    },
    {
      k: "endodermSaid",
      color: LAYER.endoderm,
      says: "endoderm: went in first",
      n: "1",
      from: 1.5,
    },
    {
      k: "lowerSaid",
      color: LAYER.lowerLayer,
      says:
        step < 1.5 ? "lower layer" : "the lower layer from before, moved aside",
      n: "",
      from: 0,
    },
  ];
  return rows
    .map((r, i) => ({ ...r, y: -0.98 - 0.4 * i }))
    .filter((r) => step >= r.from)
    .flatMap((r) => [
      facets([box(-0.45, r.y - 0.03, -0.17, r.y + 0.21)], r.color, {
        key: `${r.k}Color`,
      }),
      word(r.k, r.says, [0, r.y], 0.28, "left"),
      ...(r.n === ""
        ? []
        : [tag(`${r.k}Number`, r.n, [-0.72, r.y + 0.09], r.color)]),
    ]);
}

function disc(b: GastrulationBuild): Element[] {
  const cells = cellsAt(b.step);
  const followed = FOLLOWED.map((f) => ({
    ...f,
    cell: cells.find((c) => c.id === f.id)!,
  }));
  return [
    ...above(b.step, cells),
    ...across(b.step, cells),
    ...followed.map((f) =>
      group({ key: f.key }, [
        tag("above", f.says, fromAbove(f.cell.at), colorOf(f.cell)),
        tag("inTheCut", f.says, onCut(f.cell, b.step), colorOf(f.cell)),
      ]),
    ),
    ...part("key", key(b.step)),
    word(
      "known",
      "In people, in the third week after fertilization. How the cells move is known mostly from chick and mouse embryos.",
      [-7.45, -2.83],
      0.24,
      "left",
      HUE.said,
    ),
    word(
      "example",
      "Each cell drawn stands for many. Cells also divide all the while, which isn't drawn.",
      [-7.45, -3.2],
      0.24,
      "left",
      HUE.said,
    ),
    ...titles(
      "Cells move inward, and a flat disc becomes three layers",
      STEPS[Math.round(b.step)]!,
    ),
  ];
}

// ----- What each layer makes ----------------------------------------------------------------------------------------

/** What each layer goes on to make, as its sources list it. */
export const MAKES = [
  {
    key: "ectoderm",
    name: "Ectoderm",
    lines: ["the skin's outer layer", "the brain, spinal cord and nerves"],
  },
  {
    key: "mesoderm",
    name: "Mesoderm",
    lines: [
      "muscles, the backbone, blood, kidneys",
      "the muscle around the gut",
    ],
  },
  {
    key: "endoderm",
    name: "Endoderm",
    lines: [
      "the lining of the gut and the lungs",
      "the liver and the pancreas",
    ],
  },
] as const;
const BODY: Vec = [3.55, -0.2];
const at = (x: number, y: number): Vec => [BODY[0] + x, BODY[1] + y];
const oval = (c: Vec, rx: number, ry: number, n = 56): Vec[] =>
  Array.from({ length: n }, (_, i) => {
    const [x, y] = spoke([0, 0], 1, (TAU * i) / n);
    return at(c[0] + x * rx, c[1] + y * ry);
  });
/** A ring as one shape with a hole. */
const band = (c: Vec, [rx, ry]: Vec, [ix, iy]: Vec): Vec[][] => [
  oval(c, rx, ry),
  oval(c, ix, iy).reverse(),
];
const CORD: Vec = [0, 1.55];
const GUT: Vec = [0, -1.0];

function body(b: GastrulationBuild): Element[] {
  const lit = (n: number): number =>
    b.layer <= 0
      ? 1
      : lerp(
          1,
          lerp(FAINT, 1, clamp(1 - Math.abs(b.layer - n))),
          clamp(b.layer),
        );
  const block = (s: 1 | -1): Vec[] =>
    through(
      [
        [0.48, 1.95],
        [1.05, 1.85],
        [1.5, 1.25],
        [1.35, 0.72],
        [0.85, 0.78],
        [0.5, 1.15],
      ].map(([x, y]) => at(s * x!, y!)),
      6,
      true,
    );
  const leader = (from: Vec, to: Vec): Element =>
    lines([[at(...from), at(...to)]], 0.025, { stroke: HUE.said });
  const colors = [LAYER.ectoderm, LAYER.mesoderm, LAYER.endoderm];
  return [
    facets([oval([0, 0], 2.12, 2.5)], HUE.body, { key: "within", ...BEHIND }),
    ...part(
      "ectoderm",
      [
        facets(band([0, 0], [2.2, 2.58], [2.02, 2.4]), LAYER.ectoderm, {
          key: "skin",
        }),
        facets(band(CORD, [0.36, 0.46], [0.08, 0.26]), LAYER.ectoderm, {
          key: "cord",
        }),
      ],
      lit(1),
    ),
    ...part(
      "mesoderm",
      [
        soft([block(1), block(-1)], LAYER.mesoderm, { key: "muscle" }),
        facets(
          [...band([0, 0.72], [0.3, 0.26], [0, 0]).slice(0, 1)],
          LAYER.mesoderm,
          { key: "backbone" },
        ),
        facets(
          [
            oval([-0.95, 0.18], 0.24, 0.38, 32),
            oval([0.95, 0.18], 0.24, 0.38, 32),
          ],
          LAYER.mesoderm,
          { key: "kidneys" },
        ),
        facets(band(GUT, [0.95, 0.82], [0.68, 0.56]), LAYER.mesoderm, {
          key: "gutMuscle",
        }),
      ],
      lit(2),
    ),
    ...part(
      "endoderm",
      [
        facets(band(GUT, [0.67, 0.55], [0.45, 0.34]), LAYER.endoderm, {
          key: "gutLining",
        }),
      ],
      lit(3),
    ),
    ...part("names", [
      leader([1.86, 1.38], [2.45, 1.75]),
      leader([0.24, 1.62], [2.45, 2.35]),
      leader([1.3, 1.05], [2.45, 1.1]),
      leader([0.2, 0.72], [2.45, 0.6]),
      leader([1.08, 0.2], [2.45, 0.1]),
      leader([0.82, -0.98], [2.45, -0.75]),
      leader([0.5, -1.15], [2.45, -1.3]),
      ...(
        [
          ["cordName", "spinal cord", 2.35],
          ["skinName", "skin", 1.75],
          ["muscleName", "muscle", 1.1],
          ["backboneName", "backbone", 0.6],
          ["kidneyName", "kidney", 0.1],
          ["gutMuscleName", "gut's muscle", -0.75],
          ["gutLiningName", "gut's lining", -1.3],
        ] as const
      ).map(([k, says, y]) => word(k, says, at(2.55, y - 0.08), 0.25, "left")),
    ]),
    ...MAKES.flatMap((m, i) => {
      const y = 2.05 - 1.62 * i;
      return part(
        `${m.key}List`,
        [
          facets([box(-7.4, y - 0.05, -7.08, y + 0.27)], colors[i]!, {
            key: "color",
          }),
          word("name", m.name, [-6.9, y], 0.36, "left"),
          ...m.lines.map((l, j) =>
            word(`line${j}`, l, [-6.9, y - 0.45 - 0.4 * j], 0.29, "left"),
          ),
        ],
        lerp(1, lit(i + 1), 0.7),
      );
    }),
    word(
      "simple",
      "A later body, cut across and made simple. Each list is short, and there are exceptions.",
      [-7.45, -3.2],
      0.24,
      "left",
      HUE.said,
    ),
    ...titles(
      "What each of the three layers goes on to make",
      "Brain and skin come from one layer. The gut's lining and its muscle come from two.",
    ),
  ];
}

// ----- The drawing ------------------------------------------------------------------------------------------------------

const VIEW: Readonly<
  Record<GastrulationView, (b: GastrulationBuild) => Element[]>
> = { disc, body };
export const drawGastrulation = (b: GastrulationBuild): Element[] => [
  group(
    { key: "gastrulation", trueColor: true, scaleWidth: true },
    lined(
      VIEW[b.shows](b),
      b.outline,
      ["fromAbove", "cut", "within", "ectoderm"],
      ["sheet", "skin", "cord", "gutLining", "muscle"],
    ),
  ),
];
export const GASTRULATION_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function gastrulationAnchors(b: GastrulationBuild): Record<string, Vec> {
  if (b.shows === "body") {
    return {
      ectoderm: at(-2.11, 0),
      mesoderm: at(-1.05, 1.35),
      endoderm: at(-0.56, -1),
    };
  }
  const cells = cellsAt(b.step);
  const find = (id: string): Cell => cells.find((c) => c.id === id)!;
  const followed = FOLLOWED.map(
    (f) => [f.key, onCut(find(f.id), b.step)] as const,
  );
  return {
    fromAbove: fromAbove([-0.7, 0.4]),
    cutLine: [TOP.at[0] - CUT_LONG, fromAbove([0, CUT_Y])[1]],
    ...((streakAt(b.step) / STREAKED) * LONG > 0.02
      ? { streak: fromAbove([0, -LONG * 0.97]) }
      : {}),
    ...Object.fromEntries(followed),
    ectoderm: onCut(find(`left${CUT}n20`), b.step),
    mesoderm: onCut(find(`left${CUT}n8`), b.step),
    endoderm: onCut(find(`left${CUT}n1`), b.step),
    lowerLayer: onCut(find(`left${CUT}low4`), b.step),
  };
}

const IN = (shows: string, when = ""): string =>
  `is drawn with "shows": "${shows}"${when}`;
const DRAWN: Readonly<Record<string, string>> = {
  fromAbove: IN("disc"),
  cut: IN("disc"),
  cutLine: IN("disc"),
  streak: IN("disc", ', once "step" is past 0.3'),
  topLayer: IN("disc"),
  lowerLayer: IN("disc"),
  firstIn: IN("disc"),
  laterIn: IN("disc"),
  staysOn: IN("disc"),
  skin: IN("body"),
  cord: IN("body"),
  muscle: IN("body"),
  backbone: IN("body"),
  kidneys: IN("body"),
  gutMuscle: IN("body"),
  gutLining: IN("body"),
};

const props = z.object({
  asset: z.string().optional(),
  /** "disc" the embryo from above and cut across, by `step`; "body" what each layer goes on to make, by `layer`. */
  shows: z.enum(GASTRULATION_VIEWS).default("disc"),
  /** "disc": 0 two layers, 1 the streak formed, 2 the first cells in, 3 later ones in, 4 three layers. */
  step: z.number().default(LAST_STEP),
  /** "body": 0 all three, 1 the ectoderm lit, 2 the mesoderm, 3 the endoderm. */
  layer: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): GastrulationBuild {
  const ranges = [
    ["step", LAST_STEP, "two layers", "three"],
    ["layer", LAST_LAYER, "all three lit", "the endoderm"],
  ] as const;
  for (const [key_, most, from, to] of ranges) {
    if (p[key_] < 0 || p[key_] > most) {
      throw new RenderError(
        `"${key_}" goes from 0, ${from}, to ${most}, ${to}, and not ${p[key_]}`,
        key_,
      );
    }
  }
  return {
    shows: p.shows,
    step: p.step,
    layer: p.layer,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

export const Gastrulation = component({
  describe:
    "Gastrulation: cells of a flat embryo move in through the primitive streak and make three layers, from above and cut across; and what ectoderm, mesoderm and endoderm each become.",
  props,
  presets: "asset",
  render: (p: Props) => drawGastrulation(buildOf(p)),
  anchors: (p: Props) => gastrulationAnchors(buildOf(p)),
  bounds: () => GASTRULATION_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawGastrulation({ ...p, outline: undefined }));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
