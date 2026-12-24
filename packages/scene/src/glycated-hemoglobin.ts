/**
 * What an A1C number means: sugar that sticks to the hemoglobin of red
 * cells, and is counted. Two bloods, one with a usual level of sugar and
 * one with a higher, each with ten red cells lined up by age. "course"
 * follows one cell in each from new to old, to its going and a new one's
 * coming, then counts, then reads the count on the scale
 * (notebooks/assets.md, "What an A1C number means").
 *
 * One law does it all: a cell takes on sugar at a steady rate, set by the
 * level it lives in, and keeps it. Ten cells of ten hemoglobins each then
 * have 5 with sugar in 100 at the usual level and 8 at the higher, which
 * is counted here and never set.
 */

import { lined } from "./cell-draw.ts";
import { dots, facets, hoops, ramp, strokes, TAU } from "./cell-geom.ts";
import { shown } from "./child-side.ts";
import { component, z } from "./component.ts";
import { box, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { hashed } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const LAST = 5;
export const CELLS = 10;
export const EACH = 10;

const HUE = {
  blood: "#f8ddd8",
  wall: "#c4424c",
  cell: "#cf5a5f",
  dimple: "#db7d7e",
  hemoglobin: "#8b2632",
  sugar: "#e58a0b",
  rim: "#fff1d2",
  ring: "#2b2b33",
  band: "#5b7c99",
} as const;

// ----- The two bloods ---------------------------------------------------------------------------------------

export type Row = "usual" | "higher";
export const ROWS = ["usual", "higher"] as const;
interface Blood {
  /** The middle of its lane. */
  readonly y: number;
  /** Its A1C, in percent and in mmol/mol. */
  readonly a1c: number;
  readonly si: number;
  /** The average level of sugar that goes with it (Nathan and others 2008). */
  readonly average: readonly [string, string];
  /** How many sugars are loose in it at each count, 10 mg/dL each. */
  readonly loose: readonly number[];
  readonly said: string;
}
export const BLOODS: Readonly<Record<Row, Blood>> = {
  usual: {
    y: 2.3,
    a1c: 5,
    si: 31,
    average: ["97 mg/dL", "5.4 mmol/L"],
    loose: [9, 12, 8, 11, 9, 9],
    said: "usual",
  },
  higher: {
    y: 0.62,
    a1c: 8,
    si: 64,
    average: ["183 mg/dL", "10.2 mmol/L"],
    loose: [18, 23, 15, 19, 17, 18],
    said: "higher",
  },
};

// ----- Time, and a cell's age ------------------------------------------------------------------------------

/** How many places along every cell has come at each count. */
const COME = [0, 5, 9, 10, 10, 10] as const;
const stepOf = (c: number): number => Math.min(Math.floor(c), LAST - 1);
const come = (c: number): number => {
  const i = stepOf(c);
  return lerp(COME[i]!, COME[i + 1]!, ramp(c - i, 0.02, 0.9));
};
export interface RedCell {
  /** Which cell it is: 0 is the one followed, 10 the one that follows it. */
  readonly k: number;
  /** Its age, of the whole life of a cell. */
  readonly age: number;
}
export const cellsAt = (c: number): RedCell[] =>
  Array.from({ length: 2 * CELLS + 1 }, (_, i): RedCell => {
    const k = i - CELLS;
    return { k, age: (come(c) - k + 0.5) / CELLS };
  }).filter(({ age }) => age > 0 && age < 1);
/** The cell followed: the first until it goes, and then the one that comes. */
const FOLLOWED = [0, 10] as const;

/**
 * The ages at which a cell's hemoglobins take on their sugars. A cell
 * gains at a steady rate, so over its life it takes on twice what the
 * cells of every age hold on average: each is drawn as its share passes
 * the half.
 */
const takes = (row: Row): number[] => {
  const life = (2 * BLOODS[row].a1c * EACH) / 100;
  return Array.from({ length: EACH }, (_, m) => (m + 0.5) / life).filter(
    (a) => a < 1,
  );
};
/** Where a cell's hemoglobins are, in its radii. */
const HELD: readonly Vec[] = [
  [-0.42, 0.42],
  [0, 0.46],
  [0.42, 0.42],
  [-0.64, 0],
  [-0.21, 0.02],
  [0.21, -0.02],
  [0.64, 0],
  [-0.42, -0.42],
  [0, -0.46],
  [0.42, -0.42],
];
interface Stuck {
  /** Which of its cell's hemoglobins it is on. */
  readonly on: number;
  /** From 0, loose beside the cell, to 1, stuck. */
  readonly u: number;
}
/** The sugars a cell has on it, and one on its way. */
export const stuckOn = (row: Row, { k, age }: RedCell): Stuck[] => {
  const first = Math.floor(hashed(k + 31, row === "usual" ? 3 : 7) * EACH);
  return takes(row).flatMap((at, m): Stuck[] => {
    const u = clamp((age - at + 0.045) / 0.045);
    return u > 0 ? [{ on: (first + 3 * m) % EACH, u }] : [];
  });
};
/** How many of the hemoglobins have sugar on them. */
export const countedAt = (c: number, row: Row): number =>
  cellsAt(c)
    .flatMap((cell) => stuckOn(row, cell))
    .filter((s) => s.u >= 1).length;

// ----- The marks ------------------------------------------------------------------------------------------------

const LANE = { left: -4.65, right: 7.2, half: 0.74 } as const;
const R = 0.5;
const placeOf = (age: number, row: Row): Vec => [
  lerp(LANE.left, LANE.right, age),
  BLOODS[row].y,
];
const hexagon = ([x, y]: Vec, r: number): Vec[] =>
  Array.from({ length: 6 }, (_, i): Vec => {
    const a = TAU * (i / 6 + 1 / 12);
    return [x + r * libm.cos(a), y + r * libm.sin(a)];
  });
interface Spot {
  readonly at: Vec;
  readonly r: number;
}
const sugars = (key: string, at: readonly Spot[]): Element =>
  group({ key }, [
    facets(
      at.map((s) => hexagon(s.at, s.r * 1.3)),
      HUE.rim,
      { key: "rims" },
    ),
    facets(
      at.map((s) => hexagon(s.at, s.r)),
      HUE.sugar,
      { key: "dots" },
    ),
  ]);

interface Shown {
  readonly at: Vec;
  readonly r: number;
  readonly cell: RedCell;
}
/** Cells with their hemoglobins, each at a place and a size. */
const bodies = (key: string, cells: readonly Shown[]): Element =>
  group({ key }, [
    dots(
      cells.map(({ at, r }) => [at[0], at[1], r]),
      HUE.cell,
      { key: "body" },
    ),
    dots(
      cells.map(({ at, r }) => [at[0], at[1], r * 0.62]),
      HUE.dimple,
      { key: "dimples" },
    ),
  ]);
const hemoglobins = (key: string, cells: readonly Shown[]): Element =>
  group({ key }, [
    dots(
      cells.flatMap(({ at, r }) =>
        HELD.map(
          ([x, y]) => [at[0] + x * r, at[1] + y * r, 0.145 * r] as const,
        ),
      ),
      HUE.hemoglobin,
      { key: "dots" },
    ),
  ]);
/** A sugar on its hemoglobin, or on its way there from beside the cell. */
const seat = ({ at, r }: Shown, s: Stuck): Vec => {
  const [x, y] = HELD[s.on]!;
  const side = y < 0 ? -1 : 1;
  return [
    at[0] + lerp(x * 1.1, x + 0.07, s.u) * r,
    at[1] + lerp(side * 1.5, y + 0.1, s.u) * r,
  ];
};
const stuck = (key: string, row: Row, cells: readonly Shown[]): Element =>
  sugars(
    key,
    cells.flatMap((c) =>
      stuckOn(row, c.cell).map((s) => ({
        at: seat(c, s),
        r: 0.2 * c.r * ramp(s.u, 0, 0.3),
      })),
    ),
  );

/** A cell's size as it comes and as it goes. */
const grown = (age: number): number =>
  ramp(age, 0, 0.045) * (1 - ramp(age, 0.955, 1));
const inLane = (c: number, row: Row): Shown[] =>
  cellsAt(c).map((cell) => ({
    at: placeOf(cell.age, row),
    r: R * grown(cell.age),
    cell,
  }));

/**
 * The places of the loose sugar, in a mixed order: above and below, to
 * either side of a cell at rest and clear of the ring round it.
 */
const PLACES = 4 * CELLS;
const loosePlace = (row: Row, j: number): Vec => {
  const n = (j * 11 + (row === "usual" ? 4 : 0)) % PLACES;
  const near = Math.floor(n / 4);
  const [x] = placeOf((near + 0.5) / CELLS, row);
  return [
    x + (n % 4 < 2 ? -0.42 : 0.42),
    BLOODS[row].y + (n % 2 === 0 ? 0.61 : -0.61),
  ];
};
/** How much sugar is loose in the blood: it comes and goes many times on the way. */
export const looseAt = (c: number, row: Row): number => {
  const i = stepOf(c);
  const { loose } = BLOODS[row];
  const t = c - i;
  const moves = COME[i] !== COME[i + 1];
  return (
    lerp(loose[i]!, loose[i + 1]!, t) +
    (moves ? 3.5 * libm.sin(3 * TAU * t) : 0)
  );
};
const looseSugar = (c: number, row: Row): Element =>
  sugars(
    "looseSugar",
    Array.from({ length: PLACES }, (_, j) => ({
      at: loosePlace(row, j),
      r: 0.08 * clamp(looseAt(c, row) - j),
    })).filter((s) => s.r > 0.002),
  );

const lane = (row: Row): Element[] => {
  const { y } = BLOODS[row];
  const [left, right] = [LANE.left - 0.1, LANE.right + 0.1];
  return [
    facets([box(left, y - LANE.half, right, y + LANE.half)], HUE.blood, {
      key: "body",
    }),
    strokes(
      [LANE.half, -LANE.half].map((h) => [
        [left, y + h],
        [right, y + h],
      ]),
      HUE.wall,
      0.06,
      { key: "walls" },
    ),
  ];
};
/** The one followed, ringed: it goes, and the ring is the new one's. */
const followed = (c: number): number => FOLLOWED[come(c) > 9.5 ? 1 : 0];
const ringed = (c: number, row: Row): Shown | undefined =>
  inLane(c, row).find((s) => s.cell.k === followed(c));
const ringOf = (s: Shown | undefined, more: number): Element[] =>
  s === undefined || s.r < 0.01
    ? []
    : [
        hoops([[s.at[0], s.at[1], s.r + more]], "#ffffff", 0.1, {
          key: "halo",
        }),
        hoops([[s.at[0], s.at[1], s.r + more]], HUE.ring, 0.05, {
          key: "ring",
        }),
      ];
const blood = (c: number, row: Row): Element => {
  const cells = inLane(c, row);
  const { y, said, average } = BLOODS[row];
  return group({ key: `${row}Blood` }, [
    ...lane(row),
    looseSugar(c, row),
    bodies("redCells", cells),
    hemoglobins("hemoglobin", cells),
    stuck("stuckSugar", row, cells),
    group({ key: "followed" }, ringOf(ringed(c, row), 0.02)),
    word("said", said, [-7.45, y + 0.42], 0.36, "left"),
    word("saidToo", "sugar level", [-7.45, y + 0.04], 0.36, "left"),
    word("average", `average ${average[0]}`, [-7.45, y - 0.36], 0.25, "left"),
    word("averageToo", average[1], [-7.45, y - 0.66], 0.25, "left"),
  ]);
};

/** The age of the cells, along the lanes. */
const MONTHS = 4;
const ages = (): Element =>
  group({ key: "age" }, [
    strokes(
      [
        [
          [LANE.left, -0.36],
          [LANE.right, -0.36],
        ],
        ...Array.from({ length: MONTHS + 1 }, (_, m): Vec[] => {
          const x = lerp(LANE.left, LANE.right, m / MONTHS);
          return [
            [x, -0.36],
            [x, -0.46],
          ];
        }),
      ],
      "#8a8f94",
      0.04,
      { key: "line" },
    ),
    word("said", "a cell's age", [-7.45, -0.74], 0.27, "left"),
    ...["new", "1 month", "2", "3", "4 months"].map((s, m) =>
      word(
        `month${m}`,
        s,
        [
          lerp(LANE.left, LANE.right, m / MONTHS) + (m === MONTHS ? 0.1 : 0),
          -0.74,
        ],
        0.27,
        m === MONTHS ? "right" : "center",
      ),
    ),
  ]);

// ----- The one cell, close up --------------------------------------------------------------------------------

const CLOSE: Readonly<Record<Row, number>> = { usual: -3.9, higher: 1.9 };
const CLOSE_Y = -2.12;
const BIG = 1.0;
const closeUps = (c: number): Element[] => {
  const u = 1 - ramp(c, 3.02, 3.25);
  return shown("closeUp", u, () =>
    ROWS.flatMap((row): Element[] => {
      const cell = ringed(c, row);
      if (cell === undefined) {
        return [];
      }
      const big: Shown = {
        at: [CLOSE[row], CLOSE_Y],
        r: BIG * grown(cell.cell.age),
        cell: cell.cell,
      };
      const n = stuckOn(row, cell.cell).filter((s) => s.u >= 1).length;
      const x = CLOSE[row] + 1.3;
      return [
        group({ key: `${row}Cell` }, [
          bodies("bodies", [big]),
          hemoglobins("dots", [big]),
          stuck("stuck", row, [big]),
          ...ringOf(big, 0.03),
          word("said", `${BLOODS[row].said} level`, [x, -1.72], 0.32, "left"),
          word(
            "tally",
            n === 0 ? "no sugar" : `${n} sugar${n === 1 ? "" : "s"}`,
            [x, -2.17],
            0.32,
            "left",
          ),
          word("of", `on ${EACH} hemoglobins`, [x, -2.62], 0.32, "left"),
        ]),
      ];
    }),
  );
};

// ----- The count --------------------------------------------------------------------------------------------------

const STEP = 0.212;
/** A place in the square of a hundred, filled from its top row. */
const inHundred = (row: Row, j: number): Vec => [
  CLOSE[row] + ((j % 10) - 4.5) * STEP,
  CLOSE_Y + (4.5 - Math.floor(j / 10)) * STEP,
];
const tally = (c: number): Element[] => {
  const t = clamp(c - 3);
  const u = ramp(t, 0.2, 0.4) * (1 - ramp(c, 4.02, 4.3));
  return shown("count", u, () =>
    ROWS.flatMap((row): Element[] => {
      const from = inLane(c, row)
        .toReversed()
        .flatMap((s) =>
          stuckOn(row, s.cell)
            .filter((k) => k.u >= 1)
            .map((k) => seat(s, k)),
        );
      const fly = ramp(t, 0.42, 0.8);
      const x = CLOSE[row] + 1.3;
      const half = 5 * STEP + 0.05;
      return [
        group({ key: `${row}Count` }, [
          facets(
            [
              box(
                CLOSE[row] - half,
                CLOSE_Y - half,
                CLOSE[row] + half,
                CLOSE_Y + half,
              ),
            ],
            HUE.dimple,
            { key: "square" },
          ),
          dots(
            Array.from({ length: CELLS * EACH }, (_, j) => {
              const [a, b] = inHundred(row, j);
              return [a, b, 0.068] as const;
            }),
            HUE.hemoglobin,
            { key: "hundred" },
          ),
          sugars(
            "sugared",
            from.map((at, j) => {
              const to = inHundred(row, j);
              return {
                at: [lerp(at[0], to[0], fly), lerp(at[1], to[1], fly)] as Vec,
                r: 0.074,
              };
            }),
          ),
          word("said", `${BLOODS[row].said} level`, [x, -1.42], 0.32, "left"),
          ...shown("result", ramp(t, 0.82, 0.97), () => [
            word(
              "in",
              `${countedAt(c, row)} in ${CELLS * EACH}:`,
              [x, -1.92],
              0.32,
              "left",
            ),
            word("a1c", "A1C", [x, -2.48], 0.32, "left"),
            word("percent", `${countedAt(c, row)}%`, [x, -3.08], 0.62, "left"),
          ]),
        ]),
      ];
    }),
  );
};

// ----- The scale --------------------------------------------------------------------------------------------------

/** Where the bands begin, in percent and in mmol/mol. */
export const BANDS: readonly (readonly [string, number, number])[] = [
  ["normal", 4, 20],
  ["prediabetes", 5.7, 39],
  ["diabetes", 6.5, 48],
];
const TOP_OF_SCALE = 9;
const SCALE = { left: -7.2, right: 7.2, low: -2.42, high: -1.86 } as const;
export const alongScale = (a1c: number): number =>
  lerp(SCALE.left, SCALE.right, (a1c - 4) / (TOP_OF_SCALE - 4));
const scale = (c: number): Element[] => {
  const t = clamp(c - (LAST - 1));
  return shown("scale", ramp(t, 0.35, 0.65), () => [
    ...BANDS.map(([name, from], i) => {
      const [a, b] = [
        alongScale(from),
        alongScale(BANDS[i + 1]?.[1] ?? TOP_OF_SCALE),
      ];
      return group({ key: name }, [
        facets([box(a + 0.03, SCALE.low, b - 0.03, SCALE.high)], HUE.band, {
          key: "band",
          opacity: [0.16, 0.26, 0.36][i]!,
        }),
        word("said", name, [(a + b) / 2, -2.26], 0.33),
      ]);
    }),
    group({ key: "limits" }, [
      ...BANDS.slice(1).flatMap(([name, from, si]) => [
        word(`${name}From`, `${from}%`, [alongScale(from), -2.8], 0.3),
        word(`${name}Si`, `${si} mmol/mol`, [alongScale(from), -3.17], 0.27),
      ]),
      word(
        "whose",
        "bands used in the U.S.",
        [SCALE.right, -2.8],
        0.27,
        "right",
      ),
    ]),
    ...shown("results", ramp(t, 0.68, 0.96), () =>
      ROWS.map((row) => {
        const { a1c, si, said } = BLOODS[row];
        const x = alongScale(a1c);
        return group({ key: row }, [
          facets(
            [
              [
                [x - 0.16, -1.58],
                [x, -1.84],
                [x + 0.16, -1.58],
              ],
            ],
            HUE.sugar,
            { key: "mark" },
          ),
          word("said", `${said}: ${a1c}%, ${si} mmol/mol`, [x, -1.4], 0.3),
        ]);
      }),
    ),
  ]);
};

// ----- The words --------------------------------------------------------------------------------------------------

const SAID: readonly (readonly [string, string])[] = [
  [
    "a new red cell, ringed: its hemoglobin, the dark dots,",
    "has hardly any sugar stuck to it yet",
  ],
  [
    "sugar in the blood comes and goes with every meal,",
    "but what sticks to hemoglobin stays",
  ],
  [
    "the cell lives three to four months,",
    "and more sugar in the blood has left more stuck",
  ],
  [
    "the old cell goes, its sugar with it, and a new one comes:",
    "so the blood keeps a record of about three months",
  ],
  [
    "of 100 hemoglobins, how many have sugar on them?",
    "that is your A1C number, a percentage",
  ],
  [
    "a result is read on a scale, and comes with decimals;",
    "one number alone is not a diagnosis",
  ],
];
const written = (c: number): Element[] => {
  // What is under way is said as soon as it begins.
  const now = Math.ceil(c - 0.05);
  return [
    word("title", SAID[now]![0], [-7.45, 3.94], 0.38, "left"),
    word("titleToo", SAID[now]![1], [-7.45, 3.47], 0.38, "left"),
  ];
};

// ----- The drawing ------------------------------------------------------------------------------------------------

const drawing = (c: number): Element[] => [
  ...ROWS.map((row) => blood(c, row)),
  ages(),
  ...closeUps(c),
  ...tally(c),
  ...scale(c),
  ...written(c),
];

export interface GlycatedBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}
export const drawGlycated = (b: GlycatedBuild): Element[] => [
  group(
    { key: "glycatedHemoglobin", trueColor: true, scaleWidth: true },
    lined(
      drawing(b.course),
      b.outline,
      ["usualBlood", "higherBlood"],
      ["body"],
    ),
  ),
];
export const GLYCATED_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.38, 7.6, 4.25,
];
/** Where a label for each part ends. */
export function glycatedAnchors(b: GlycatedBuild): Record<string, Vec> {
  const c = b.course;
  const near = inLane(c, "higher")
    .filter((s) => s.r > R * 0.9)
    .toSorted((p, q) => q.cell.age - p.cell.age);
  const held = near.flatMap((s) =>
    stuckOn("higher", s.cell)
      .filter((k) => k.u >= 1)
      .map((k) => seat(s, k)),
  )[0];
  // The youngest cell has no sugar yet that could lie under the label.
  const young = near.at(-1);
  return {
    usualBlood: [LANE.left - 0.05, BLOODS.usual.y],
    higherBlood: [LANE.left - 0.05, BLOODS.higher.y],
    ...(held === undefined ? {} : { stuckSugar: held }),
    ...(young === undefined
      ? {}
      : { redCells: [young.at[0] + 0.46, young.at[1]] as Vec }),
    looseSugar: loosePlace("higher", 0),
  };
}
const DRAWN: Readonly<Record<string, string>> = {
  closeUp: 'is drawn at "course" 0 to 3, the ringed cells close up',
  usualCell: 'is drawn at "course" 0 to 3, the ringed cells close up',
  higherCell: 'is drawn at "course" 0 to 3, the ringed cells close up',
  count: 'is drawn at "course" 4, the hemoglobins counted',
  usualCount: 'is drawn at "course" 4, the hemoglobins counted',
  higherCount: 'is drawn at "course" 4, the hemoglobins counted',
  scale: 'is drawn at "course" 5, the scale a result is read on',
  normal: 'is drawn at "course" 5, a band of the scale',
  prediabetes: 'is drawn at "course" 5, a band of the scale',
  diabetes: 'is drawn at "course" 5, a band of the scale',
  results: 'is drawn at "course" 5, the two results on the scale',
};
const props = z.object({
  asset: z.string().optional(),
  course: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): GlycatedBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, a new red cell, to ${LAST}, the scale, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const GlycatedHemoglobin = component({
  describe:
    "What an A1C number means: sugar sticking to the hemoglobin of red cells over the months they live, counted out of 100, and the scale it is read on.",
  props,
  presets: "asset",
  render: (p: Props) => drawGlycated(buildOf(p)),
  anchors: (p: Props) => glycatedAnchors(buildOf(p)),
  bounds: () => GLYCATED_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawGlycated({ course: p.course }));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
