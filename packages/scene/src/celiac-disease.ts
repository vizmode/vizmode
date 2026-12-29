/**
 * What celiac disease is (notebooks/assets.md, "Celiac disease"): the
 * lining of the small intestine with its villi, tall and flattened; how
 * gluten sets off the damage, step by step; how it differs from a wheat
 * allergy and from trouble with gluten without it; who gets it; what it
 * does beyond the gut; how the lining heals; and where gluten is.
 *
 * Villi are as tall, squares as large, and dots and bars as many or as
 * long as the numbers beside them (`VILLI`, `SURFACE`, `GENES`, `BERLIN`,
 * `RISK`, `PLACES`, `UNAWARE`, `BEYOND`, `YEAR`, `HEALED`).
 */

import { BODY } from "./autoimmune.ts";
import { lined, part } from "./cell-draw.ts";
import { add, dots, facets, hoops, rings, strokes } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { eased } from "./photosynthesis.ts";
import { hueMix, through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const CELIAC_VIEWS = [
  "lining",
  "reaction",
  "differs",
  "who",
  "beyond",
  "healing",
  "gluten",
] as const;
export type CeliacView = (typeof CELIAC_VIEWS)[number];
export const LAST: Readonly<Record<CeliacView, number>> = {
  lining: 3,
  reaction: 5,
  differs: 4,
  who: 3,
  beyond: 3,
  healing: 3,
  gluten: 3,
};
export interface CeliacBuild {
  readonly shows: CeliacView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- Colors and words -------------------------------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  tissue: "#f3cdbf",
  under: "#f8e3d8",
  epithelium: "#cf7d6f",
  nucleus: "#a4574c",
  lumen: "#f7efdc",
  blood: "#c4453c",
  food: "#a8692f",
  gluten: "#d99a1c",
  /** A piece of gluten once the enzyme has changed it. */
  changed: "#b0418a",
  enzyme: "#3f7fb5",
  /** The genes, and the cells that hold a piece on what they make. */
  genes: "#5d9a5a",
  immune: "#8a63b8",
  antibody: "#2f8f9d",
  damage: "#c8403a",
  skin: "#ecd2c1",
  bone: "#fbf6ea",
  boneRim: "#b9a98a",
  /** What rings a place in a person. */
  ring: "#66707c",
  bar: "#7b8490",
  later: "#5b8f86",
  none: "#aeb9c4",
  stem: "#a8974a",
  wheat: "#d6a640",
  barley: "#c9b45c",
  rye: "#9f9a62",
  oat: "#cdbb7e",
  /** Words written on the tissue. */
  onTissue: "#5a2b26",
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
/** A heading with lines under it. */
const passage = (
  key: string,
  head: string,
  says: readonly string[],
  [x, y]: Vec,
  plain = 1,
): Element[] =>
  part(
    key,
    [
      word("head", head, [x, y], 0.29, "left"),
      ...small("says", says, [x, y - 0.38]),
    ],
    plain,
  );
/** What is said while a step is on its way is what it is on its way to. */
const saidAt = (step: number): number => Math.ceil(step - 1e-6);
/** How plain something is that comes with a step: there once the step is under way. */
const comes = (step: number, n: number): number =>
  n === 0 ? 1 : clamp((step - n + 1) * 2 - 0.4);
/** How far a step has got, 0 to 1. */
const into = (step: number, n: number, a = 0.1, b = 0.9): number =>
  eased(step - n + 1, a, b);
const leader = (key: string, from: Vec, to: Vec): Element =>
  lines([[from, to]], 0.025, { key: `${key}Leader` });

/** How far apart the dots of a hundred lie. */
const EACH = 0.145;
/** People as rows of dots, `across` to a row, those of each kind in its color, the rest gray. */
function people(
  key: string,
  kinds: readonly { readonly n: number; readonly fill: string }[],
  [x, y]: Vec,
  all = 100,
  across = 10,
): Element {
  const counted = kinds.reduce((s, k) => s + k.n, 0);
  let at = 0;
  return group(
    { key },
    [...kinds, { n: all - counted, fill: HUE.none }].map(({ n, fill }, k) =>
      dots(
        Array.from({ length: n }, () => {
          const i = at++;
          return [
            x + EACH * (i % across),
            y - EACH * Math.floor(i / across),
            0.06,
          ] as const;
        }),
        fill,
        { key: k === kinds.length ? "rest" : `kind${k}`, ...BEHIND },
      ),
    ),
  );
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

// ----- The lining -------------------------------------------------------------------------------------------------

/**
 * How tall the villi of children were on average, and how deep the pits
 * between them, in millimeters (Vargas and others 2022): 26 without
 * celiac disease and 50 with it.
 */
export const VILLI = {
  healthy: { tall: 0.4777, people: 26 },
  celiac: { tall: 0.19783, people: 50 },
  deep: 0.253,
} as const;
/** Units to a millimeter. */
export const PER_MM = 4;
const PITCH = 0.56;
const ACROSS = 7;
export const PANEL = PITCH * ACROSS;
/** Each finger's height against the mean, so that they don't stand in a row; the mean stays. */
const UNEVEN = [0.02, -0.05, 0.04, 0.0, -0.03, 0.05, -0.03] as const;
const heightAt = (flat: number): number =>
  lerp(VILLI.healthy.tall, VILLI.celiac.tall, flat) * PER_MM;
/** The lining's edge, from left to right: up each finger and down into each pit. */
function edge(flat: number): Vec[] {
  const half = lerp(0.165, 0.2, flat);
  const pit = VILLI.deep * PER_MM;
  const out: Vec[] = [[0, 0]];
  UNEVEN.forEach((by, i) => {
    const c = PITCH * (i + 0.5);
    const tall = heightAt(flat) * (1 + by);
    out.push([c - half, 0.02], [c - half, tall - half]);
    for (let k = 1; k < 12; k++) {
      const a = Math.PI * (1 - k / 12);
      out.push([c + half * libm.cos(a), tall - half + half * libm.sin(a)]);
    }
    out.push([c + half, tall - half], [c + half, 0.02]);
    if (i < ACROSS - 1) {
      const m = PITCH * (i + 1);
      out.push(
        [m - 0.045, -0.04],
        [m - 0.045, 0.05 - pit],
        [m, -pit],
        [m + 0.045, 0.05 - pit],
        [m + 0.045, -0.04],
      );
    }
  });
  out.push([PANEL, 0]);
  return out;
}
const FLOOR = -VILLI.deep * PER_MM - 0.3;
/** Where immune cells lie in the tissue under the lining. */
const GUARDS: readonly Vec[] = Array.from({ length: 21 }, (_, i): Vec => [
  PITCH * (0.5 + (i % 7)) + [0.09, -0.08, 0.0][Math.floor(i / 7)]!,
  [-0.12, -0.44, -0.8][Math.floor(i / 7)]!,
]);
/** A slice of the lining, its lower left at `c`, `k` its size; `flat` 0 healthy to 1 flattened, `busy` 0 to 1 how many immune cells are in it. */
function gut(
  key: string,
  [x, y]: Vec,
  flat: number,
  busy: number,
  k = 1,
  within: readonly Element[] = [],
): Element {
  const at = ([a, b]: Vec): Vec => [x + a * k, y + b * k];
  const line = edge(flat);
  return group({ key }, [
    facets(
      [[...line, [PANEL, FLOOR] as Vec, [0, FLOOR] as Vec].map(at)],
      HUE.tissue,
      { key: "flesh" },
    ),
    lines(
      UNEVEN.map((by, i) => {
        const c = PITCH * (i + 0.5);
        const top = heightAt(flat) * (1 + by) - 0.2;
        return (
          [
            [c - 0.05, FLOOR + 0.1],
            [c - 0.05, top - 0.05],
            [c, top],
            [c + 0.05, top - 0.05],
            [c + 0.05, FLOOR + 0.1],
          ] as Vec[]
        ).map(at);
      }),
      0.03 * k,
      { key: "vessels", stroke: HUE.blood },
    ),
    dots(
      GUARDS.slice(0, Math.round(lerp(5, GUARDS.length, busy))).map(
        (g) => [...at(g), 0.062 * k] as const,
      ),
      HUE.immune,
      { key: "guards", ...BEHIND },
    ),
    lines([line.map(at)], 0.075 * k, {
      key: "edge",
      stroke: HUE.epithelium,
    }),
    ...within,
  ]);
}

/**
 * How many square millimeters of lining a square millimeter of gut
 * carried, measured in 3D in eight adults in Finland (Virta and others
 * 2020): one without celiac disease, and the most damaged of those with
 * it.
 */
export const SURFACE = { healthy: 5.9, celiac: 1.3, people: 8 } as const;
/** The side of the square that a square millimeter is drawn as. */
export const SIDE = 0.52;
export const LINING_SAID = [
  "The small intestine is lined with tiny fingers, the villi. Food is taken in through them.",
  "In celiac disease, eating gluten makes the immune system damage them. They flatten.",
  "Flattened fingers leave far less surface to take food in.",
  "So less gets into the blood, and the body can run short.",
] as const;
const LEFT: Vec = [-7.45, 0.3];
const RIGHT: Vec = [-2.85, 0.3];
const FOOD: readonly Vec[] = Array.from({ length: 13 }, (_, i): Vec => [
  0.2 + i * 0.29,
  2.24 + [0, 0.14, -0.06][i % 3]!,
]);
const TAKEN: readonly Vec[] = UNEVEN.flatMap((_, i): Vec[] => [
  [PITCH * (i + 0.5), 1.36 - 0.12 * (i % 3)],
  [PITCH * (i + 0.5), 0.7 + 0.13 * (i % 3)],
]);
const nutrients = (key: string, c: Vec, all: readonly Vec[]): Element =>
  dots(
    all.map((p) => [...add(p, c), 0.055] as const),
    HUE.food,
    { key, ...BEHIND },
  );
/** A square `area` times a square millimeter, its lower left at `c`. */
const square = (
  key: string,
  area: number,
  [x, y]: Vec,
  fill: string,
): Element => {
  const side = SIDE * Math.sqrt(area);
  return facets([box(x, y, x + side, y + side)], fill, { key, ...BEHIND });
};
function lining({ step: t }: CeliacBuild): Element[] {
  const flat = into(t, 1);
  const tall = (c: Vec, f: number, key: string): Element => {
    const x = c[0] + PANEL + 0.14;
    const top = c[1] + heightAt(f);
    return lines(
      [
        [
          [x, c[1]],
          [x, top],
        ],
        [
          [x - 0.07, c[1]],
          [x + 0.07, c[1]],
        ],
        [
          [x - 0.07, top],
          [x + 0.07, top],
        ],
      ],
      0.03,
      { key },
    );
  };
  return [
    gut("healthyLining", LEFT, 0, 0, 1, [
      nutrients("food", LEFT, FOOD),
      nutrients("taken", LEFT, TAKEN),
    ]),
    tall(LEFT, 0, "healthyTall"),
    ...small(
      "healthySays",
      ["without celiac disease:", "0.48 mm tall"],
      [LEFT[0] + PANEL / 2, -1.35],
      "center",
    ),
    ...part(
      "celiacLining",
      [
        gut("slice", RIGHT, flat, flat),
        tall(RIGHT, flat, "celiacTall"),
        ...small(
          "celiacSays",
          ["celiac disease:", "0.20 mm tall"],
          [RIGHT[0] + PANEL / 2, -1.35],
          "center",
        ),
        ...part(
          "passing",
          [
            nutrients("food", RIGHT, FOOD),
            nutrients("taken", RIGHT, [
              [PITCH * 1.5, 0.35],
              [PITCH * 3.5, 0.42],
              [PITCH * 5.5, 0.35],
            ]),
          ],
          comes(t, 3),
        ),
      ],
      comes(t, 1),
    ),
    ...small(
      "measured",
      [
        "The heights are averages in children in Brazil: 26 without celiac disease, and",
        "50 with it (a 2022 study).",
      ],
      [-7.45, -2.35],
    ),
    ...passage(
      "fingers",
      "What the fingers do",
      [
        "Food passes through their thin wall",
        "into the blood vessels inside. They",
        "give the gut a large surface.",
      ],
      [1.95, 2.55],
    ),
    ...part(
      "surface",
      [
        word(
          "head",
          "How much lining 1 mm² of gut has",
          [1.95, 0.98],
          0.29,
          "left",
        ),
        square("flatSquare", 1, [1.95, -0.68], HUE.none),
        square("healthySquare", SURFACE.healthy, [3.05, -0.68], HUE.epithelium),
        square("celiacSquare", SURFACE.celiac, [5.45, -0.68], HUE.damage),
        ...small("flatSays", ["1 mm²", "of gut"], [1.95, -1.02]),
        ...small(
          "squareHealthySays",
          ["5.9 mm² of lining,", "without celiac", "disease"],
          [3.05, -1.02],
        ),
        ...small(
          "squareCeliacSays",
          ["1.3 mm² of lining,", "badly damaged"],
          [5.45, -1.02],
        ),
        ...small(
          "from",
          ["Two of eight adults measured in Finland (2020)."],
          [1.95, -2.1],
        ),
      ],
      comes(t, 2),
    ),
    ...passage(
      "short",
      "What can run short",
      ["Iron, calcium, vitamins, fat and more."],
      [1.95, -2.62],
      comes(t, 3),
    ),
    ...titles("The lining of the small intestine", LINING_SAID[saidAt(t)]!),
  ];
}

// ----- How the damage comes about ---------------------------------------------------------------------------------

export const REACTION_SAID = [
  "Gluten is a protein. The gut can't break it down all the way.",
  "Some of the pieces get through the lining, into the tissue under it.",
  "An enzyme of the body's own changes them.",
  "Now a cell can hold a piece well, and shows it to a T cell.",
  "The T cell sets off other immune cells, as if the piece were a germ.",
  "They harm the body's own lining. That makes it an autoimmune disease.",
] as const;
const SCENE = { x0: -7.45, x1: 0.95, top: 2.75, floor: -3.25 } as const;
const CELL = 1.05;
const CELLS = 8;
const BASE = 0.55;
const CELL_TALL = 1.15;
/** The lining cells that die, by their place in the row. */
const DIE = [1, 4, 5] as const;
/** A piece of gluten: beads on a string, its middle at `c`; `turned` how far the enzyme has changed it. */
const BEADS: readonly Vec[] = [
  [-0.36, 0.0],
  [-0.18, 0.09],
  [0, -0.02],
  [0.18, 0.09],
  [0.36, 0.0],
];
const piece = (key: string, c: Vec, turned = 0): Element =>
  group({ key }, [
    strokes([BEADS.map((p) => add(p, c))], HUE.gluten, 0.05, { key: "string" }),
    dots(
      BEADS.filter((_, i) => i % 2 === 0).map(
        (p) => [...add(p, c), 0.1] as const,
      ),
      HUE.gluten,
      { key: "beads", ...BEHIND },
    ),
    dots(
      BEADS.filter((_, i) => i % 2 === 1).map(
        (p) => [...add(p, c), 0.1] as const,
      ),
      hueMix(HUE.gluten, HUE.changed, turned),
      { key: "sites", ...BEHIND },
    ),
  ]);
/** An antibody, a Y, its arms toward `up`. */
const antibody = ([x, y]: Vec, up: 1 | -1 = 1): Vec[][] => [
  [
    [x, y - 0.17 * up],
    [x, y],
    [x - 0.12, y + 0.15 * up],
  ],
  [
    [x, y],
    [x + 0.12, y + 0.15 * up],
  ],
];
const ENZYME: Vec = [-5.75, -1.05];
const SHOWER: Vec = [-3.75, -1.75];
const HELD: Vec = [-2.95, -1.35];
const HELPER: Vec = [-2.05, -1.35];
const B_CELL: Vec = [-0.35, -2.2];
const LOOSE: readonly Vec[] = [
  [-1.0, -2.35],
  [-1.05, -1.85],
  [-0.35, -1.5],
];
const round = ([x, y]: Vec, r: number, n = 24): Vec[] =>
  Array.from({ length: n }, (_, i): Vec => {
    const a = (2 * Math.PI * i) / n;
    return [x + r * libm.cos(a), y + r * libm.sin(a)];
  });
/** A cell with arms, as those that show pieces to T cells have. */
const armed = ([x, y]: Vec): Vec[] =>
  Array.from({ length: 48 }, (_, i): Vec => {
    const a = (2 * Math.PI * i) / 48;
    const r = 0.5 + 0.15 * libm.cos(6 * a);
    return [x + r * libm.cos(a), y + r * libm.sin(a)];
  });
function reaction({ step: t }: CeliacBuild): Element[] {
  const [through1, turned, shown, called, killed] = [
    into(t, 1),
    into(t, 2),
    into(t, 3),
    into(t, 4),
    into(t, 5),
  ];
  const gap: Vec = [SCENE.x0 + CELL * 2, 1.1];
  // The piece that goes through: down the gap, to the enzyme, to the cell.
  const line = through(
    [[-4.85, 2.3], gap, [-5.5, 0.1], add(ENZYME, [0, 0.52])],
    10,
  );
  const down = line[Math.round(through1 * (line.length - 1))]!;
  const at: Vec = [
    lerp(down[0], HELD[0], shown),
    lerp(down[1], HELD[1], shown),
  ];
  const cellTop = (i: number): number =>
    BASE + CELL_TALL * (DIE.includes(i as 1) ? lerp(1, 0.35, killed) : 1);
  const outlineOf = (i: number): Vec[] => {
    const x = SCENE.x0 + CELL * i;
    return box(x + 0.035, BASE, x + CELL - 0.035, cellTop(i));
  };
  const all = Array.from({ length: CELLS }, (_, i) => i);
  const dead = all.filter((i) => DIE.includes(i as 1));
  const alive = all.filter((i) => !dead.includes(i));
  return [
    group({ key: "tissue" }, [
      facets([box(SCENE.x0, BASE, SCENE.x1, SCENE.top)], HUE.lumen, {
        key: "inside",
      }),
      facets([box(SCENE.x0, SCENE.floor, SCENE.x1, BASE)], HUE.under, {
        key: "under",
      }),
    ]),
    group({ key: "liningCells" }, [
      facets(alive.map(outlineOf), HUE.tissue, { key: "cells" }),
      facets(
        dead.map(outlineOf),
        hueMix(HUE.tissue, HUE.damage, killed * 0.75),
        { key: "dying" },
      ),
      lines(
        all.map((i): Vec[] => {
          const [a, , , d] = outlineOf(i);
          const [, , c] = outlineOf(i);
          return [
            [a![0], d![1]],
            [c![0], c![1]],
          ];
        }),
        0.07,
        { key: "brush", stroke: HUE.epithelium },
      ),
      dots(
        alive.map((i) => [SCENE.x0 + CELL * (i + 0.5), BASE + 0.36, 0.17]),
        HUE.nucleus,
        { key: "nuclei", ...BEHIND },
      ),
      dots(
        dead.map((i) => [
          SCENE.x0 + CELL * (i + 0.5),
          BASE + lerp(0.36, 0.2, killed),
          lerp(0.17, 0.09, killed),
        ]),
        HUE.nucleus,
        { key: "dyingNuclei", ...BEHIND },
      ),
    ]),
    group({ key: "pieces" }, [
      piece("one", [-3.2, 2.35]),
      piece("two", [-0.7, 2.2]),
    ]),
    word(
      "insideName",
      "inside the gut",
      [-7.3, 2.45],
      0.25,
      "left",
      HUE.onTissue,
    ),
    word(
      "underName",
      "under the lining",
      [-7.3, -3.08],
      0.25,
      "left",
      HUE.onTissue,
    ),
    ...part(
      "enzyme",
      [
        facets([round(ENZYME, 0.38)], HUE.enzyme, { key: "body" }),
        ...small(
          "name",
          ["the enzyme"],
          [ENZYME[0], ENZYME[1] - 0.66],
          "center",
          HUE.onTissue,
        ),
      ],
      comes(t, 2),
    ),
    ...part(
      "showingCell",
      [
        facets([armed(SHOWER)], HUE.genes, { key: "body" }),
        dots([[...SHOWER, 0.2]], hueMix(HUE.genes, "#1f3b22", 0.45), {
          key: "nucleus",
          ...BEHIND,
        }),
        lines(
          [
            [
              [SHOWER[0] + 0.45, SHOWER[1] + 0.2],
              [HELD[0] - 0.1, HELD[1] - 0.25],
            ],
            [
              [HELD[0] - 0.42, HELD[1] - 0.13],
              [HELD[0] - 0.38, HELD[1] - 0.25],
              [HELD[0] + 0.38, HELD[1] - 0.25],
              [HELD[0] + 0.42, HELD[1] - 0.13],
            ],
          ],
          0.09,
          { key: "holder", stroke: HUE.genes },
        ),
        ...small(
          "name",
          ["a cell that", "shows pieces"],
          [SHOWER[0], SHOWER[1] - 0.92],
          "center",
          HUE.onTissue,
        ),
      ],
      shown,
    ),
    group({ key: "piece" }, [piece("beads", at, turned)]),
    ...part(
      "helper",
      [
        facets([round(add(HELPER, [0.12, 0]), 0.36)], HUE.immune, {
          key: "body",
        }),
        lines(
          [
            [
              [HELPER[0] - 0.24, HELPER[1]],
              [HELPER[0] - 0.44, HELPER[1] + 0.02],
            ],
          ],
          0.1,
          { key: "receptor", stroke: HUE.immune },
        ),
        word(
          "name",
          "T cell",
          add(HELPER, [0.12, -0.66]),
          0.25,
          "center",
          HUE.onTissue,
        ),
      ],
      shown,
    ),
    ...part(
      "antibodies",
      [
        facets([round(B_CELL, 0.36)], hueMix(HUE.antibody, "#ffffff", 0.25), {
          key: "maker",
        }),
        word(
          "makerName",
          "B cell",
          add(B_CELL, [0, -0.66]),
          0.25,
          "center",
          HUE.onTissue,
        ),
        lines(
          LOOSE.flatMap((p) => antibody(p)),
          0.06,
          { key: "loose", stroke: HUE.antibody },
        ),
        lines(
          [
            ...antibody(add(ENZYME, [-0.62, 0.0]), 1),
            ...antibody(add(ENZYME, [0.62, 0.0]), 1),
          ],
          0.06,
          { key: "onEnzyme", stroke: HUE.antibody },
        ),
        word("name", "antibodies", [-0.3, -1.12], 0.25, "center", HUE.onTissue),
      ],
      called,
    ),
    ...part(
      "killers",
      [
        dots(
          DIE.map((i) => [
            SCENE.x0 + CELL * (i + 0.5),
            lerp(BASE - 0.75, BASE - 0.22, called),
            0.2,
          ]),
          HUE.immune,
          { key: "bodies", ...BEHIND },
        ),
        word("name", "killer cells", [-0.2, 0.2], 0.25, "center", HUE.onTissue),
        leader("killers", [-0.85, 0.28], [-1.4, 0.32]),
      ],
      called,
    ),
    ...REACTION_STEPS.flatMap(([key, head, says], i) =>
      passage(
        key,
        `${i + 1}. ${head}`,
        [says],
        [1.35, 2.55 - 1.0 * i],
        comes(t, i),
      ),
    ),
    ...titles("How gluten sets off the damage", REACTION_SAID[saidAt(t)]!),
  ];
}
const REACTION_STEPS = [
  [
    "leftover",
    "Long pieces are left",
    "The enzymes that digest food can't cut all of it.",
  ],
  [
    "crossing",
    "Some get through",
    "Several ways are proposed. It isn't settled.",
  ],
  [
    "changing",
    "An enzyme changes them",
    "Its name is tissue transglutaminase.",
  ],
  [
    "showing",
    "A piece is shown to a T cell",
    "DQ2 or DQ8, made by certain genes, holds it.",
  ],
  [
    "calling",
    "Other cells join in",
    "B cells make antibodies, some against the enzyme.",
  ],
  [
    "killing",
    "Lining cells die",
    "Immune cells kill them, and the villi flatten.",
  ],
] as const;

// ----- What it is not ---------------------------------------------------------------------------------------------

/** Of 1,770 people in Berlin, asked from 2021 to 2022, the share who said wheat gave them trouble, and the share with a wheat allergy after tests (Neyer and others 2025). */
export const BERLIN = { asked: 1770, said: 0.131, allergy: 0.0025 } as const;
/** Of people thought to be sensitive to gluten, those with symptoms from gluten and not from placebo, in 10 trials (Molina-Infante and Carroccio 2017). */
export const CHALLENGED = { people: 231, gluten: 38 } as const;
export const DIFFERS_SAID = [
  "Celiac disease: the immune system attacks the body's own gut.",
  "A wheat allergy is another reaction, and can be sudden.",
  "Some people have trouble with gluten and neither of the two.",
  "Trouble with wheat is common. An allergy to it is rare.",
  "A wheat allergy can become an emergency.",
] as const;
const COLUMN = [-7.45, -2.4, 2.65] as const;
const CARD = 0.56;
/** Where the antibodies of an allergy are, from the left of its column. */
const IGE: readonly Vec[] = [
  [2.65, 1.98],
  [3.3, 1.84],
  [3.95, 1.98],
];
function differs({ step: t }: CeliacBuild): Element[] {
  const base = 1.2;
  const x1 = COLUMN[1];
  const said = Math.round(100 * BERLIN.said);
  const card = (
    key: string,
    i: number,
    head: string,
    says: readonly string[],
    drawn: readonly Element[],
  ): Element[] =>
    part(
      key,
      [
        word("head", head, [COLUMN[i]!, 2.55], 0.29, "left"),
        ...drawn,
        ...small("says", says, [COLUMN[i]!, 0.05]),
      ],
      comes(t, i),
    );
  return [
    ...card(
      "celiac",
      0,
      "Celiac disease",
      [
        "The immune system reacts to gluten",
        "and damages the small intestine.",
        "The damage lasts while gluten is eaten.",
        "It can harm other parts of the body.",
      ],
      [
        gut("slice", [COLUMN[0], base], 1, 1, CARD),
        word("state", "flattened", [COLUMN[0] + 2.45, 0.6], 0.25, "left"),
      ],
    ),
    ...card(
      "allergy",
      1,
      "Wheat allergy",
      [
        "The immune system reacts to proteins in",
        "wheat in another way, often with IgE.",
        "Eyes can itch, skin can come up in a",
        "rash, or it can be hard to breathe.",
      ],
      [
        gut("slice", [x1, base], 0, 0, CARD),
        lines(
          IGE.flatMap((q) => antibody([x1 + q[0], q[1]])),
          0.06,
          { key: "ige", stroke: HUE.antibody },
        ),
        dots(
          IGE.map((q) => [x1 + q[0] - 0.12, q[1] + 0.24, 0.08] as const),
          HUE.gluten,
          { key: "wheat", ...BEHIND },
        ),
        word("igeName", "IgE antibodies", [x1 + 2.45, 1.32], 0.25, "left"),
        word("state", "no lasting damage", [x1 + 2.45, 0.6], 0.25, "left"),
      ],
    ),
    ...card(
      "sensitivity",
      2,
      "Sensitivity without celiac disease",
      [
        "The belly hurts, or a person is tired, but",
        "the small intestine isn't damaged. The",
        "cause isn't settled: in 10 trials 38 of 231",
        "people reacted to gluten but not placebo.",
      ],
      [
        gut("slice", [COLUMN[2], base], 0, 0, CARD),
        word("state", "not damaged", [COLUMN[2] + 2.45, 0.6], 0.25, "left"),
      ],
    ),
    ...part(
      "berlin",
      [
        word("head", "How common", [-7.45, -1.6], 0.29, "left"),
        people("asked", [{ n: said, fill: HUE.gluten }], [-7.38, -1.92]),
        ...small(
          "says",
          [
            "1,770 people in Berlin, 2021 to",
            "2022: 13 of 100 said that wheat",
            "gave them trouble. After tests, a",
            "wheat allergy: about 1 in 400.",
          ],
          [-5.85, -2.0],
        ),
      ],
      comes(t, 3),
    ),
    ...passage(
      "help",
      "When to get help",
      [
        "For an allergic reaction, an ambulance at once if: lips, mouth, throat or",
        "tongue swell suddenly; it is hard to breathe or swallow; skin, tongue or lips",
        "turn blue, gray or pale; someone is suddenly confused, drowsy or dizzy, or",
        "faints; or a child is limp (the UK health service). Signs of celiac disease",
        "are a reason to see a doctor.",
      ],
      [-1.75, -1.6],
      comes(t, 4),
    ),
    ...titles("What celiac disease is not", DIFFERS_SAID[saidAt(t)]!),
  ];
}

// ----- Who gets it ------------------------------------------------------------------------------------------------

/**
 * Of 100 people, how many carry DQ2 or DQ8, and of 100 of those how many
 * get celiac disease; and of 1,008 people in Europe with it, how many
 * carried neither (Karell and others 2003).
 */
export const GENES = {
  carry: 30,
  get: 3,
  patients: 1008,
  neither: 61,
} as const;
/** Of 100 children with DQ2, how many had celiac disease by the age of 5 (Liu and others 2014). */
export const RISK = { children: 6403, one: 3, two: 11 } as const;
/** Celiac disease confirmed by a sample of the gut, of 100 people (Singh and others 2018). */
export const PLACES = [
  { key: "southAmerica", name: "South America", had: 0.4 },
  { key: "africa", name: "Africa", had: 0.5 },
  { key: "northAmerica", name: "North America", had: 0.5 },
  { key: "asia", name: "Asia", had: 0.6 },
  { key: "europe", name: "Europe", had: 0.8 },
  { key: "oceania", name: "Oceania", had: 0.8 },
] as const;
export const PER_PLACE = 2.3;
/** Of those found to have it in a US survey of 7,798 people, 2009 to 2010, how many didn't know (Rubio-Tapia and others 2012). */
export const UNAWARE = { asked: 7798, had: 35, unaware: 29 } as const;
export const WHO_SAID = [
  "Nearly everyone with celiac disease has certain genes. Most people with them never get it.",
  "Even in children followed because they had the genes, most didn't get it.",
  "It is found on every continent where it was looked for.",
  "Many people who have it don't know.",
] as const;
function who({ step: t }: CeliacBuild): Element[] {
  const have = Math.round((GENES.carry * GENES.get) / 100);
  const carriers = Math.round(
    (100 * (GENES.patients - GENES.neither)) / GENES.patients,
  );
  const [a, b, c] = COLUMN;
  return [
    ...part("carriers", [
      word("head", "The genes", [a, 2.55], 0.29, "left"),
      people(
        "everyone",
        [
          { n: have, fill: HUE.damage },
          { n: GENES.carry - have, fill: HUE.genes },
        ],
        [a + 0.07, 2.1],
      ),
      ...small(
        "everyoneSays",
        [
          "Of 100 people, about 30",
          "carry DQ2 or DQ8 (green).",
          "About 1 of the 30 gets",
          "celiac disease (red).",
        ],
        [a + 1.6, 2.02],
      ),
      people("patients", [{ n: carriers, fill: HUE.genes }], [a + 0.07, 0.2]),
      ...small(
        "patientsSays",
        [
          "Of 100 people who have it,",
          "94 carry DQ2 or DQ8, and",
          "nearly all others half of",
          "DQ2 (1,008 people in",
          "Europe, a 2003 study).",
        ],
        [a + 1.6, 0.12],
      ),
    ]),
    ...part(
      "children",
      [
        word("head", "Children with the genes", [b, 2.55], 0.29, "left"),
        people("one", [{ n: RISK.one, fill: HUE.damage }], [b + 0.07, 2.1]),
        ...small(
          "oneSays",
          [
            "With one copy of DQ2,",
            "3 of 100 had celiac",
            "disease by the age of 5.",
          ],
          [b + 1.6, 2.02],
        ),
        people("two", [{ n: RISK.two, fill: HUE.damage }], [b + 0.07, 0.2]),
        ...small(
          "twoSays",
          ["With two copies,", "11 of 100."],
          [b + 1.6, 0.12],
        ),
        ...small(
          "from",
          [
            "Of 6,403 children followed from",
            "birth in the US, Finland, Germany",
            "and Sweden (a 2014 study).",
          ],
          [b, -1.72],
        ),
      ],
      comes(t, 1),
    ),
    ...part(
      "byPlace",
      [
        word("head", "How common, of 100 people", [c, 2.55], 0.29, "left"),
        ...PLACES.flatMap((p, i) => [
          word(`${p.key}Name`, p.name, [c, 2.03 - 0.32 * i], 0.25, "left"),
          ...bar(
            p.key,
            [c + 1.95, 2.12 - 0.32 * i],
            p.had * PER_PLACE,
            HUE.bar,
            String(p.had),
          ),
        ]),
        ...small(
          "from",
          [
            "Confirmed by a sample of the gut, from",
            "studies of 1991 to 2016, pooled.",
          ],
          [c, 0.06],
        ),
      ],
      comes(t, 2),
    ),
    ...part(
      "unaware",
      [
        word("head", "How many didn't know", [c, -0.85], 0.29, "left"),
        people(
          "found",
          [{ n: UNAWARE.unaware, fill: HUE.damage }],
          [c + 0.07, -1.27],
          UNAWARE.had,
          7,
        ),
        ...small(
          "says",
          [
            "A US survey tested 7,798",
            "people, 2009 to 2010. Of 35",
            "who had it, 29 didn't know.",
          ],
          [c + 1.3, -1.35],
        ),
      ],
      comes(t, 3),
    ),
    ...titles("Who gets celiac disease", WHO_SAID[saidAt(t)]!),
  ];
}

// ----- Beyond the gut ---------------------------------------------------------------------------------------------

/** Of 100 patients in Chicago, 2002 to 2014, how many had signs outside the gut (Jericho and others 2017). */
export const BEYOND = {
  patients: 328,
  children: 157,
  rows: [
    { key: "childrenAny", name: "children, any sign", had: 60 },
    { key: "adultsAny", name: "adults, any sign", had: 62 },
    { key: "childrenShort", name: "children, short for their age", had: 33 },
    { key: "adultsAnemia", name: "adults, anemia from low iron", had: 48 },
  ],
} as const;
export const PER_SIGN = 0.03;
export const BEYOND_SAID = [
  "It can harm more than the gut. With too little iron, the blood suffers.",
  "Bones, teeth and a child's growth can suffer too.",
  "So can the skin, the nerves and having children.",
  "In a US clinic about 6 of 10 people with it had signs outside the gut.",
] as const;
const MIDDLE: Vec = [-1.35, -0.12];
const on = (p: Vec): Vec => add(p, MIDDLE);
const both = (all: readonly Vec[]): Vec[] =>
  all.flatMap(([x, y]): Vec[] => [on([x, y]), on([-x, y])]);
/** The large vessels, from the middle of the person. */
const VESSELS: readonly (readonly Vec[])[] = [
  [
    [0, 1.75],
    [0, 0.4],
  ],
  ...([1, -1] as const).flatMap((s): Vec[][] => [
    [
      [0, 1.55],
      [0.35 * s, 1.62],
      [0.72 * s, 1.08],
    ],
    [
      [0, 0.4],
      [0.21 * s, -0.4],
      [0.21 * s, -1.25],
    ],
  ]),
];
function beyond({ step: t }: CeliacBuild): Element[] {
  const ring = (key: string, at: readonly Vec[], r: number, fill: string) =>
    hoops(
      at.map((p) => [...p, r] as const),
      fill,
      0.05,
      { key },
    );
  const told = (
    key: string,
    n: number,
    head: string,
    says: readonly string[],
    at: Vec,
    spots: readonly Element[],
    [from, to]: readonly [Vec, Vec],
  ): Element[] =>
    part(
      key,
      [
        ...spots,
        word("head", head, at, 0.29, "left"),
        ...small("says", says, [at[0], at[1] - 0.38]),
        leader(key, from, to),
      ],
      comes(t, n),
    );
  return [
    group({ key: "person" }, [
      facets([BODY.map(on)], HUE.skin, { key: "skin", ...BEHIND }),
    ]),
    ...told(
      "blood",
      0,
      "Blood",
      [
        "Iron isn't taken in well, so there can",
        "be too few red blood cells: anemia.",
        "It makes a person tired.",
      ],
      [-7.45, 2.55],
      [
        strokes(
          VESSELS.map((l) => through(l.map(on), 5)),
          HUE.blood,
          0.055,
          { key: "vessels" },
        ),
      ],
      [[-3.0, 1.82], on([-0.42, 1.55])],
    ),
    ...told(
      "bones",
      1,
      "Bones",
      [
        "With too little calcium and vitamin D,",
        "bones can weaken and break easily.",
      ],
      [-7.45, -0.6],
      ([HUE.boneRim, HUE.bone] as const).map((fill, i) =>
        lines(
          [-0.36, 0.36].map((x): Vec[] => [
            on([x, -0.55]),
            on([x * 0.92, -1.34]),
          ]),
          i === 0 ? 0.2 : 0.13,
          { key: i === 0 ? "rims" : "bones", stroke: fill },
        ),
      ),
      [[-3.0, -1.1], on([-0.44, -0.98])],
    ),
    ...told(
      "growing",
      1,
      "Teeth and growth",
      ["Damaged teeth; slow growth and late puberty in children."],
      [0.45, 2.55],
      [ring("mouth", [on([0, 2.42])], 0.11, HUE.ring)],
      [[0.35, 2.3], on([0.13, 2.42])],
    ),
    ...told(
      "skinSigns",
      2,
      "Skin",
      ["An itchy, blistering rash, such as on elbows and knees."],
      [0.45, 1.6],
      [
        dots(
          both([
            [0.86, 0.9],
            [0.94, 0.78],
            [0.84, 0.74],
            [0.3, -1.5],
            [0.38, -1.62],
            [0.26, -1.68],
          ]).map((p) => [...p, 0.05] as const),
          HUE.damage,
          { key: "spots", ...BEHIND },
        ),
      ],
      [[0.35, 1.3], on([1.0, 0.84])],
    ),
    ...told(
      "nerves",
      2,
      "Nerves and mouth",
      ["Tingling or numb hands and feet, headaches, mouth sores."],
      [0.45, 0.65],
      [
        ring(
          "ends",
          both([
            [1.08, -0.2],
            [0.32, -3.04],
          ]),
          0.17,
          HUE.ring,
        ),
      ],
      [[0.35, 0.35], on([1.23, -0.12])],
    ),
    ...told(
      "havingChildren",
      2,
      "Having children",
      ["Missed periods, miscarriages, or infertility, in men too."],
      [0.45, -0.3],
      [ring("place", [on([0, -0.02])], 0.17, HUE.ring)],
      [[0.35, -0.75], on([0.16, -0.1])],
    ),
    ...part(
      "howOften",
      [
        word("head", "Of 100 patients in Chicago", [1.05, -1.25], 0.29, "left"),
        ...BEYOND.rows.flatMap((r, i) => [
          word(`${r.key}Name`, r.name, [1.05, -1.62 - 0.3 * i], 0.25, "left"),
          ...bar(
            r.key,
            [4.65, -1.53 - 0.3 * i],
            r.had * PER_SIGN,
            HUE.bar,
            String(r.had),
          ),
        ]),
        ...small(
          "from",
          [
            "157 children and 171 adults, 2002 to 2014. Most people",
            "with signs like these don't have celiac disease.",
          ],
          [1.05, -2.88],
        ),
      ],
      comes(t, 3),
    ),
    ...titles("Beyond the gut", BEYOND_SAID[saidAt(t)]!),
  ];
}

// ----- Healing ----------------------------------------------------------------------------------------------------

/** The lining's surface, times a flat one's, in three adults in Finland when celiac disease was found and after about a year without gluten (Virta and others 2020). */
export const YEAR = [
  { key: "first", found: 2.8, after: 6.0 },
  { key: "second", found: 1.8, after: 6.1 },
  { key: "third", found: 1.3, after: 3.3 },
] as const;
export const PER_TIMES = 0.4;
/** Of 100 people, how many had a healed lining, by the time without gluten. */
export const HEALED = [
  {
    key: "minnesota",
    says: "241 adults at a US clinic",
    rows: [
      { when: "2 years", had: 34 },
      { when: "5 years", had: 66 },
    ],
  },
  {
    key: "netherlands",
    says: "158 people, the Netherlands",
    rows: [
      { when: "2 years", had: 65 },
      { when: "5 years", had: 85 },
    ],
  },
  {
    key: "dutchChildren",
    says: "the children among them",
    rows: [{ when: "2 years", had: 95 }],
  },
  {
    key: "northAmerica",
    says: "130 children, US and Canada",
    rows: [{ when: "15 months", had: 74 }],
  },
] as const;
export const PER_HEALED = 0.028;
export const HEALING_SAID = [
  "While gluten is eaten, the lining stays damaged.",
  "Without gluten the attack dies down, and the fingers begin to grow back.",
  "In most people the lining heals, in children often sooner. It can take years.",
  "Healed isn't cured: gluten brings the damage back.",
] as const;
const HEAL_C: Vec = [-7.45, 0.3];
function healing({ step: t }: CeliacBuild): Element[] {
  const back = 0.5 * into(t, 1) + 0.5 * into(t, 2);
  const x = -2.85;
  const [cx, bx] = [2.0, 3.6];
  let row = 0;
  return [
    gut("lining", HEAL_C, 1 - back, 1 - back),
    ...part(
      "eaten",
      [
        piece("one", add(HEAL_C, [0.75, 2.0])),
        piece("two", add(HEAL_C, [2.05, 1.7])),
        piece("three", add(HEAL_C, [3.2, 2.05])),
        word("name", "gluten", add(HEAL_C, [1.98, 2.1]), 0.25, "center"),
      ],
      1 - into(t, 1),
    ),
    ...small(
      "liningSays",
      ["the lining of the", "small intestine"],
      add(HEAL_C, [PANEL / 2, -1.65]),
      "center",
    ),
    ...part(
      "regrown",
      [
        word("head", "About a year, in three adults", [x, 2.55], 0.29, "left"),
        ...YEAR.flatMap((r, i) => [
          ...bar(
            `${r.key}Found`,
            [x, 2.12 - 0.72 * i],
            r.found * PER_TIMES,
            HUE.damage,
            r.found.toFixed(1),
          ),
          ...bar(
            `${r.key}After`,
            [x, 1.86 - 0.72 * i],
            r.after * PER_TIMES,
            HUE.later,
            r.after.toFixed(1),
          ),
        ]),
        facets([box(x, -0.23, x + 0.2, -0.03)], HUE.damage, {
          key: "foundKey",
          ...BEHIND,
        }),
        word("foundName", "when found", [x + 0.3, -0.22], 0.25, "left"),
        facets([box(x + 1.85, -0.23, x + 2.05, -0.03)], HUE.later, {
          key: "afterKey",
          ...BEHIND,
        }),
        word("afterName", "a year later", [x + 2.15, -0.22], 0.25, "left"),
        ...small(
          "says",
          [
            "The lining's surface (1 is flat).",
            "Two adults without the disease",
            "had 4.4 and 5.9.",
            "Finland, a 2020 study.",
          ],
          [x, -0.68],
        ),
      ],
      comes(t, 1),
    ),
    ...part(
      "healed",
      [
        word("head", "Of 100, how many had healed", [cx, 2.55], 0.29, "left"),
        ...HEALED.flatMap((s, i) => [
          word(
            `${s.key}Name`,
            s.says,
            [cx, 2.12 - 0.34 * row - 0.42 * i],
            0.25,
            "left",
          ),
          ...s.rows.flatMap((r) => {
            row++;
            const y = 2.12 - 0.34 * row - 0.42 * i;
            const key = `${s.key}${row}`;
            return [
              word(`${key}When`, r.when, [cx + 0.15, y], 0.25, "left"),
              ...bar(
                key,
                [bx, y + 0.09],
                r.had * PER_HEALED,
                HUE.later,
                `${r.had}`,
              ),
            ];
          }),
        ]),
        ...small(
          "from",
          [
            "Studies of 2010, 2002 and 2025. Each took",
            "its own people and its own measure.",
          ],
          [cx, -1.95],
        ),
      ],
      comes(t, 2),
    ),
    ...passage(
      "notCured",
      "For life",
      [
        "People with celiac disease leave gluten out for life.",
        "In a few the lining doesn't heal even so.",
      ],
      [-7.45, -2.45],
      comes(t, 3),
    ),
    ...titles("How the lining heals without gluten", HEALING_SAID[saidAt(t)]!),
  ];
}

// ----- Where gluten is --------------------------------------------------------------------------------------------

export const GLUTEN_SAID = [
  "Gluten is a protein in three grains: wheat, barley and rye.",
  "So it is in much that is made from them.",
  "Oats are a harder case.",
  "Many foods have no gluten by nature.",
] as const;
/** A grain, its foot at `c`, leaning `a` radians from upright. */
const grain = (c: Vec, a: number, long: number, half: number): Vec[] =>
  Array.from({ length: 16 }, (_, i): Vec => {
    const u = (2 * Math.PI * i) / 16;
    const [px, py] = [half * libm.sin(u), (long / 2) * (1 - libm.cos(u))];
    return [
      c[0] + px * libm.cos(a) + py * libm.sin(a),
      c[1] - px * libm.sin(a) + py * libm.cos(a),
    ];
  });
interface Ear {
  readonly key: "wheat" | "barley" | "rye";
  readonly x: number;
  readonly pairs: number;
  readonly long: number;
  readonly half: number;
  readonly apart: number;
  /** How long its bristles are. */
  readonly bristle: number;
}
const EARS: readonly Ear[] = [
  {
    key: "wheat",
    x: -6.75,
    pairs: 7,
    long: 0.42,
    half: 0.12,
    apart: 0.2,
    bristle: 0,
  },
  {
    key: "barley",
    x: -5.0,
    pairs: 7,
    long: 0.36,
    half: 0.09,
    apart: 0.17,
    bristle: 1.15,
  },
  {
    key: "rye",
    x: -3.25,
    pairs: 11,
    long: 0.28,
    half: 0.065,
    apart: 0.145,
    bristle: 0.38,
  },
];
const EAR_FOOT = -0.2;
const STALK_FOOT = -2.2;
function ear(e: Ear): Element {
  const feet = Array.from(
    { length: e.pairs },
    (_, i) => EAR_FOOT + e.apart * i,
  );
  const grains = feet.flatMap((y) =>
    ([-1, 1] as const).map((s) => ({ y, s, a: 0.42 * s })),
  );
  return group({ key: e.key }, [
    strokes(
      [
        [
          [e.x, STALK_FOOT],
          [e.x + 0.03, -1],
          [e.x, feet.at(-1)! + e.long * 0.6],
        ],
      ],
      HUE.stem,
      0.055,
      { key: "stalk" },
    ),
    ...(e.bristle === 0
      ? []
      : [
          lines(
            grains.map(({ y, s }): Vec[] => [
              [e.x + s * 0.13, y + e.long * 0.85],
              [
                e.x + s * (0.13 + e.bristle * 0.24),
                y + e.long * 0.85 + e.bristle,
              ],
            ]),
            0.018,
            { key: "bristles", stroke: HUE.stem },
          ),
        ]),
    facets(
      grains.map(({ y, s, a }) =>
        grain([e.x + s * 0.03, y], a, e.long, e.half),
      ),
      HUE[e.key],
      { key: "grains" },
    ),
    rings(
      grains.map(({ y, s, a }) =>
        grain([e.x + s * 0.03, y], a, e.long, e.half),
      ),
      hueMix(HUE[e.key], "#5a4a1c", 0.45),
      0.02,
      { key: "grainRims" },
    ),
  ]);
}
const OATS_X = -1.3;
/** The oats' branches, each from the stalk out and down to its grain. */
const BRANCHES: readonly {
  readonly y: number;
  readonly s: 1 | -1;
  readonly out: number;
}[] = Array.from({ length: 8 }, (_, i) => ({
  y: -0.35 + 0.26 * i,
  s: i % 2 === 0 ? (1 as const) : (-1 as const),
  out: 0.78 - 0.075 * i,
}));
function oats(): Element[] {
  const tip = (b: (typeof BRANCHES)[number]): Vec => [
    OATS_X + b.s * b.out,
    b.y + 0.18,
  ];
  return [
    strokes(
      [
        [
          [OATS_X, STALK_FOOT],
          [OATS_X + 0.03, -0.6],
          [OATS_X, 1.95],
        ],
        ...BRANCHES.map((b): Vec[] => [
          [OATS_X, b.y],
          [OATS_X + b.s * b.out * 0.6, b.y + 0.3],
          tip(b),
        ]),
      ],
      HUE.stem,
      0.035,
      { key: "stalk" },
    ),
    facets(
      [
        ...BRANCHES.map((b) => grain(tip(b), Math.PI - 0.2 * b.s, 0.42, 0.085)),
        grain([OATS_X, 1.9], 0.1, 0.4, 0.08),
      ],
      HUE.oat,
      { key: "grains" },
    ),
    rings(
      [
        ...BRANCHES.map((b) => grain(tip(b), Math.PI - 0.2 * b.s, 0.42, 0.085)),
        grain([OATS_X, 1.9], 0.1, 0.4, 0.08),
      ],
      hueMix(HUE.oat, "#5a4a1c", 0.45),
      0.02,
      { key: "grainRims" },
    ),
    word("name", "oats", [OATS_X, STALK_FOOT - 0.4], 0.27, "center"),
  ];
}
function gluten({ step: t }: CeliacBuild): Element[] {
  const x = 0;
  return [
    ...EARS.map(ear),
    ...EARS.map((e) =>
      word(`${e.key}Name`, e.key, [e.x, STALK_FOOT - 0.4], 0.27, "center"),
    ),
    ...part("oats", oats(), comes(t, 2)),
    ...passage(
      "grains",
      "Three grains",
      [
        "Kinds of wheat have it too, such as spelt, durum and emmer,",
        "and so does triticale, a cross of wheat and rye.",
      ],
      [x, 2.55],
    ),
    ...passage(
      "madeOf",
      "What is made from them",
      [
        "Most bread, pasta, cakes and many breakfast cereals; most",
        "beer, from barley; and many sauces, soups and ready meals.",
      ],
      [x, 1.2],
      comes(t, 1),
    ),
    ...passage(
      "oatsSaid",
      "Oats",
      [
        "Oats have no gluten themselves, but wheat, barley or rye",
        "often gets into them. Research suggests that most people",
        "with celiac disease can eat moderate amounts of pure oats.",
        "A few react. A 2017 review of 28 studies saw no harm, on",
        "weak evidence.",
      ],
      [x, -0.15],
      comes(t, 2),
    ),
    ...passage(
      "noGluten",
      "No gluten by nature",
      [
        "Rice, corn, potatoes, beans, nuts, fruit, vegetables, meat",
        "and fish.",
      ],
      [x, -2.45],
      comes(t, 3),
    ),
    ...titles("Where gluten is", GLUTEN_SAID[saidAt(t)]!),
  ];
}

// ----- The component ----------------------------------------------------------------------------------------------

const VIEW: Readonly<
  Record<CeliacView, (b: CeliacBuild) => readonly Element[]>
> = { lining, reaction, differs, who, beyond, healing, gluten };
const SILHOUETTE: Readonly<Record<CeliacView, readonly string[]>> = {
  lining: ["healthyLining"],
  reaction: ["tissue"],
  differs: ["celiac"],
  who: ["carriers"],
  beyond: ["person"],
  healing: ["lining"],
  gluten: ["wheat", "barley", "rye"],
};
const INKED = [
  "flesh",
  "under",
  "body",
  "skin",
  "cells",
  "grains",
  "kind0",
] as const;
export const drawCeliac = (b: CeliacBuild): Element[] => [
  group(
    { key: "celiacDrawn", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SILHOUETTE[b.shows], INKED),
  ),
];
export const CELIAC_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function celiacAnchors(b: CeliacBuild): Record<string, Vec> {
  const { step: t } = b;
  const from = (n: number, to: Record<string, Vec>): Record<string, Vec> =>
    comes(t, n) > 0.3 ? to : {};
  switch (b.shows) {
    case "lining":
      return {
        healthyLining: add(LEFT, [PITCH * 0.5, 1.2]),
        fingers: [2.05, 2.62],
        ...from(1, { celiacLining: add(RIGHT, [PITCH * 0.5, -0.6]) }),
        ...from(2, { surface: [3.4, -0.3] }),
        ...from(3, { short: [2.05, -2.55] }),
      };
    case "reaction":
      return {
        tissue: [-7.0, -2.8],
        liningCells: [SCENE.x0 + CELL * 3.5, BASE + 0.36],
        pieces: [-3.2, 2.33],
        ...from(2, { enzyme: ENZYME }),
        ...(into(t, 3) > 0.3 ? { showingCell: SHOWER, helper: HELPER } : {}),
        ...(into(t, 4) > 0.3
          ? {
              antibodies: B_CELL,
              killers: [SCENE.x0 + CELL * 4.5, BASE - 0.22],
            }
          : {}),
      };
    case "differs":
      return {
        celiac: [COLUMN[0] + 0.3, 1.0],
        ...from(1, { allergy: [COLUMN[1] + 0.3, 1.0] }),
        ...from(2, { sensitivity: [COLUMN[2] + 0.3, 1.0] }),
        ...from(3, { berlin: [-7.38, -1.92] }),
        ...from(4, { help: [-1.65, -1.52] }),
      };
    case "who":
      return {
        carriers: [COLUMN[0] + 0.07, 2.1],
        ...from(1, { children: [COLUMN[1] + 0.07, 2.1] }),
        ...from(2, { byPlace: [COLUMN[2] + 2.1, 2.12] }),
        ...from(3, { unaware: [COLUMN[2] + 0.07, -1.27] }),
      };
    case "beyond":
      return {
        person: on([0, 1.2]),
        blood: on([0, 1.2]),
        ...from(1, {
          bones: on([0.34, -1.0]),
          growing: on([0.11, 2.42]),
        }),
        ...from(2, {
          skinSigns: on([0.86, 0.9]),
          nerves: on([1.25, -0.2]),
          havingChildren: on([0.17, -0.02]),
        }),
        ...from(3, { howOften: [4.9, -1.53] }),
      };
    case "healing":
      return {
        lining: add(HEAL_C, [PITCH * 0.5, -0.6]),
        ...(into(t, 1) < 0.7 ? { eaten: add(HEAL_C, [0.75, 1.98]) } : {}),
        ...from(1, { regrown: [-2.6, 2.12] }),
        ...from(2, { healed: [3.8, 1.87] }),
        ...from(3, { notCured: [-7.35, -2.37] }),
      };
    default:
      return {
        wheat: [EARS[0]!.x, 0.3],
        barley: [EARS[1]!.x, 0.3],
        rye: [EARS[2]!.x, 0.3],
        ...from(1, { madeOf: [0.1, 1.28] }),
        ...from(2, { oats: [OATS_X, 0.5] }),
        ...from(3, { noGluten: [0.1, -2.37] }),
      };
  }
}

const IN = (view: string): string => `is drawn with "shows": "${view}"`;
const LINING = `${IN("lining")}, the default`;
const DRAWN: Readonly<Record<string, string>> = {
  healthyLining: LINING,
  fingers: LINING,
  celiacLining: `${LINING}, from step 1`,
  surface: `${LINING}, from step 2`,
  short: `${LINING}, at step 3`,
  tissue: IN("reaction"),
  liningCells: IN("reaction"),
  pieces: IN("reaction"),
  enzyme: `${IN("reaction")} from step 2`,
  showingCell: `${IN("reaction")} from step 3`,
  helper: `${IN("reaction")} from step 3`,
  antibodies: `${IN("reaction")} from step 4`,
  killers: `${IN("reaction")} from step 4`,
  celiac: IN("differs"),
  allergy: `${IN("differs")} from step 1`,
  sensitivity: `${IN("differs")} from step 2`,
  berlin: `${IN("differs")} from step 3`,
  help: `${IN("differs")} at step 4`,
  carriers: IN("who"),
  children: `${IN("who")} from step 1`,
  byPlace: `${IN("who")} from step 2`,
  unaware: `${IN("who")} at step 3`,
  person: IN("beyond"),
  blood: IN("beyond"),
  bones: `${IN("beyond")} from step 1`,
  growing: `${IN("beyond")} from step 1`,
  skinSigns: `${IN("beyond")} from step 2`,
  nerves: `${IN("beyond")} from step 2`,
  havingChildren: `${IN("beyond")} from step 2`,
  howOften: `${IN("beyond")} at step 3`,
  lining: IN("healing"),
  eaten: `${IN("healing")} at step 0`,
  regrown: `${IN("healing")} from step 1`,
  healed: `${IN("healing")} from step 2`,
  notCured: `${IN("healing")} at step 3`,
  wheat: IN("gluten"),
  barley: IN("gluten"),
  rye: IN("gluten"),
  madeOf: `${IN("gluten")} from step 1`,
  oats: `${IN("gluten")} from step 2`,
  noGluten: `${IN("gluten")} at step 3`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "lining" the small intestine's lining with its villi, tall and flattened, and the surface left; "reaction" how gluten sets off the damage, step by step; "differs" celiac disease beside a wheat allergy and sensitivity without it, and when to get help; "who" the genes, how common it is by place, and how many don't know; "beyond" what it does outside the gut; "healing" the lining without gluten, and how long it took; "gluten" the grains and foods that have it, and oats. */
  shows: z.enum(CELIAC_VIEWS).default("lining"),
  /** "lining": 0 healthy, 1 flattened beside it, 2 the surface measured, 3 less taken in. "reaction": 0 pieces of gluten, 1 one gets through, 2 the enzyme changes it, 3 shown to a T cell, 4 others join in, 5 lining cells die. "differs": 0 celiac disease, 1 a wheat allergy, 2 sensitivity without celiac disease, 3 how common, 4 when to get help. "who": 0 the genes, 1 children with them, 2 by place, 3 how many didn't know. "beyond": 0 blood, 1 bones, teeth and growth, 2 skin, nerves and having children, 3 how often. "healing": 0 damaged, 1 a year without gluten, 2 how many had healed, 3 for life. "gluten": 0 the grains, 1 foods, 2 oats, 3 what has none. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): CeliacBuild {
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

export const CeliacDisease = component({
  describe:
    "What celiac disease is: the gut's lining flattened by a reaction to gluten, how that comes about, what it isn't, who gets it, and how the lining heals.",
  props,
  presets: "asset",
  render: (p: Props) => drawCeliac(buildOf(p)),
  anchors: (p: Props) => celiacAnchors(buildOf(p)),
  bounds: () => CELIAC_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawCeliac(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
