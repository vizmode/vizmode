/**
 * The complement system (notebooks/assets.md, "Complement"): three ways of
 * starting, the enzyme they all lead to, why there is so much of it so soon,
 * what comes of it, and what stops it on our own cells.
 *
 * Each C3 and C5 is one `Piece` in every view: a large part and a small one,
 * fitted together until it is cut and then apart. Nothing is drawn as C3b,
 * C3a, C5b or C5a that isn't a part of one of them, so none comes from
 * nowhere. `waysAt`, `growthAt`, `resultsAt` and `ownAt` say where each is.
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
  strokes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { HUE as FEVER } from "./fever.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { eased } from "./photosynthesis.ts";
import { oval, through } from "./plant-geom.ts";
import { PALETTE as RESPONSE } from "./immune-response.ts";
import { drawnKeys } from "./unseen.ts";

export const COMPLEMENT_VIEWS = ["ways", "growth", "results", "own"] as const;
export type ComplementView = (typeof COMPLEMENT_VIEWS)[number];
export const WAYS = ["all", "classical", "lectin", "alternative"] as const;
export type Way = (typeof WAYS)[number];
export const RESULTS = ["all", "coating", "calling", "pore"] as const;
export type Result = (typeof RESULTS)[number];
/** What the enzyme of the first two ways is called: as proposed in 2019, or as many books have it. */
export const CALLED = ["C4b2b", "C4b2a"] as const;
export type Called = (typeof CALLED)[number];
export const LAST_STEP = 3;

export interface ComplementBuild {
  readonly shows: ComplementView;
  readonly step: number;
  readonly way: Way;
  readonly result: Result;
  readonly called: Called;
  readonly outline?: string | undefined;
}

// ----- The pieces -------------------------------------------------------------------------------------------

/** A C3 or a C5: its large part, which stays (b), and its small one, which leaves (a). */
export interface Piece {
  readonly id: string;
  readonly of: "c3" | "c5";
  /** 0 whole, 1 its parts free of each other. */
  readonly cut: number;
  readonly b: Vec;
  readonly a: Vec;
  /** The large part's radius. */
  readonly r: number;
}
/** An enzyme's cutting part, and what it stands on: C4b or C3b. */
export interface Cutter {
  readonly id: string;
  readonly at: Vec;
  readonly r: number;
  /** Which way its mouth faces, in turns. */
  readonly faces: number;
  readonly there: number;
}

/** Where the small part sits on the large one, and how large it is, for a large part of 1. */
const SMALL = 0.46;
const FIT: Vec = [0.92 * 0.643, 0.92 * 0.766];
/** The place of the small part of a whole C3 whose large part is at `b`. */
export const fitted = (b: Vec, r: number): Vec => [
  b[0] + r * FIT[0],
  b[1] + r * FIT[1],
];
const between = (p: Vec, q: Vec, t: number, rise = 0): Vec => [
  lerp(p[0], q[0], t),
  lerp(p[1], q[1], t) + rise * 4 * t * (1 - t),
];
/** A piece on its way: whole to where it is cut, then its parts to where each goes. */
function pieceAt(
  id: string,
  of: Piece["of"],
  r: number,
  path: {
    readonly from: Vec;
    readonly at: Vec;
    readonly b: Vec;
    readonly a: Vec;
  },
  come: number,
  cut: number,
): Piece {
  const at = between(path.from, path.at, come);
  return {
    id,
    of,
    r,
    cut,
    b: between(at, path.b, cut),
    a: between(fitted(at, r), path.a, cut),
  };
}

// ----- Colors -------------------------------------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  // The large part of each, that stays, and the small, that leaves.
  c3b: "#7fb0e6",
  c3a: "#ee8a9c",
  c5b: "#b99fe2",
  c5a: "#d9486c",
  c4b: "#74c2b4",
  cutter: "#e9bd55",
  loose: "#a9adb6",
  // The microbe, as in the drawing of how antibodies are made.
  microbe: "#b9cda0",
  wall: RESPONSE.pathogen,
  antibody: RESPONSE.antibodies,
  starter: "#c3a3cf",
  sugar: "#f3efe2",
  sugarRim: "#8d8a5c",
  water: "#4f8fbf",
  own: "#f0cdbb",
  ownRim: "#c98f78",
  guard: "#5fa46c",
  factorI: "#b8763f",
  white: FEVER.whiteCell,
  whiteRim: FEVER.whiteCellRim,
  // A small vessel, as in the drawing of sepsis.
  plasma: "#e2bdb9",
  vessel: "#d0898e",
  red: "#c25d68",
  ring: "#9a86cf",
  ringIn: "#4d3d7d",
} as const;
const BEHIND = { container: false } as const;
const FAINT = 0.2;
const titles = (title: string, line: string): Element[] => [
  word("title", title, [-7.45, 3.85], 0.44, "left"),
  word("subtitle", line, [-7.45, 3.35], 0.31, "left"),
];
/** Lines of small print, one under another. */
const small = (
  key: string,
  says: readonly string[],
  at: Vec,
  align: "left" | "center" | "right" = "left",
  size = 0.25,
): Element[] =>
  says.map((s, i) =>
    word(
      `${key}${i}`,
      s,
      [at[0], at[1] - i * size * 1.42],
      size,
      align,
      HUE.said,
    ),
  );

// ----- Drawing the pieces ---------------------------------------------------------------------------------------

/** A large part: round, with a bite where the small one fits. */
function bitten([x, y]: Vec, r: number): Vec[] {
  // Where the two circles cross, seen from each middle, in turns.
  const turn = 50 / 360;
  const own = 27.3 / 360;
  const other = 85.6 / 360;
  const c = fitted([x, y], r);
  const big = Array.from({ length: 30 }, (_, i) =>
    spoke([x, y], r, TAU * (turn + own + ((1 - 2 * own) * i) / 29)),
  );
  const bite = Array.from({ length: 9 }, (_, i) =>
    spoke(
      c,
      r * SMALL,
      TAU * (turn + 0.5 + other - (2 * other * (i + 0.5)) / 9),
    ),
  );
  return [...big, ...bite];
}
/** The parts of the pieces: every large one a part of the drawing by its kind, and every small one. */
function pieces(
  all: readonly Piece[],
  opts: {
    readonly dim?: (p: Piece) => number;
    readonly names?: (p: Piece) => boolean;
  } = {},
): Element[] {
  const { dim = () => 1, names = () => false } = opts;
  return (["c3", "c5"] as const).flatMap((of) => {
    const own = all.filter((p) => p.of === of);
    const name = of === "c3" ? "C3" : "C5";
    return [
      ...part(
        `${of}b`,
        own.flatMap((p) =>
          part(
            p.id,
            [
              facets([bitten(p.b, p.r)], HUE[`${of}b`], {
                key: "large",
                ...BEHIND,
              }),
              ...(names(p)
                ? [
                    word(
                      "named",
                      p.cut > 0.5 ? `${name}b` : name,
                      [p.b[0] - 0.04 * p.r, p.b[1] - 0.24 * p.r],
                      Math.max(0.58 * p.r, 0.24),
                      "center",
                      INK,
                    ),
                  ]
                : []),
            ],
            dim(p),
          ),
        ),
      ),
      ...part(
        `${of}a`,
        own.flatMap((p) =>
          part(
            p.id,
            [
              dots([[...p.a, p.r * SMALL * 0.95]], HUE[`${of}a`], {
                key: "smaller",
                ...BEHIND,
              }),
            ],
            dim(p),
          ),
        ),
      ),
    ];
  });
}
/** A cutting part: round, with a mouth. */
const jaws = (c: Cutter): Vec[] => [
  ...Array.from({ length: 21 }, (_, i) =>
    spoke(c.at, c.r, TAU * (c.faces + 0.09 + (0.82 * i) / 20)),
  ),
  spoke(c.at, c.r * 0.1, TAU * c.faces),
];
const cutters = (
  all: readonly Cutter[],
  dim: (c: Cutter) => number = () => 1,
): Element[] =>
  part(
    "cutters",
    all.flatMap((c) =>
      part(
        c.id,
        [facets([jaws(c)], HUE.cutter, { key: "jaws", ...BEHIND })],
        c.there * dim(c),
      ),
    ),
  );

// ----- Three ways in ---------------------------------------------------------------------------------------------

/** How high the microbe's surface is, a low hill. */
export const hill = (x: number): number => -1.35 - 0.006 * x * x;
const BIG = 0.55;
const JAWS = 0.43;
/** Where the C3 that is cut is held, between the two enzymes. */
export const MIDDLE: Vec = [0, -0.2];
/** Where each enzyme stands, by its side. */
const STAND = 1.62;
export interface Ways_ {
  readonly pieces: readonly Piece[];
  readonly cutters: readonly Cutter[];
  readonly c4: Vec;
  readonly built: number;
  /** How far C4 has been cut. */ readonly opened: number;
  readonly free: {
    readonly at: Vec;
    readonly r: number;
    readonly id: string;
  }[];
}
export function waysAt(step: number): Ways_ {
  const cut4 = eased(step, 0.05, 0.4);
  const landed = eased(step, 0.1, 0.65);
  const built = eased(step, 0.45, 0.95);
  const comes = eased(step, 1.1, 1.95);
  const parts = eased(step, 2.1, 2.9);
  const foot = hill(STAND) + BIG * 0.9;
  return {
    pieces: [
      // One that water has turned active, which cuts the next by itself.
      pieceAt(
        "turned",
        "c3",
        BIG * 0.8,
        { from: [6.55, 0.02], at: [6.55, 0.02], b: [6.55, 0.02], a: [6.55, 0] },
        0,
        0,
      ),
      pieceAt(
        "stray",
        "c3",
        BIG,
        {
          from: [4.62, 0.0],
          at: [4.62, 0.0],
          b: [STAND, foot],
          a: [4.35, 0.62],
        },
        0,
        landed,
      ),
      pieceAt(
        "middle",
        "c3",
        BIG,
        {
          from: [0, 1.25],
          at: MIDDLE,
          b: [0, hill(0) + BIG * 0.9],
          a: [0, 1.05],
        },
        comes,
        parts,
      ),
    ],
    cutters: [
      {
        id: "itself",
        at: [5.82, -0.02],
        r: JAWS * 0.8,
        faces: 0.5,
        there: 1,
      },
      {
        id: "left",
        at: between([-1.28, 1.05], [-1.12, MIDDLE[1]], built),
        r: JAWS,
        faces: 0,
        there: 1,
      },
      {
        id: "right",
        at: between([2.2, 0.95], [1.12, MIDDLE[1]], built),
        r: JAWS,
        faces: 0.5,
        there: 1,
      },
    ],
    c4: between([-2.55, 0.55], [-STAND, foot], landed),
    built,
    opened: cut4, // The small parts of C4, C2 and factor B, let go.
    free: [
      {
        id: "of4",
        r: BIG * SMALL,
        at: between(fitted([-2.55, 0.55], BIG), [-2.75, 1.0], cut4),
      },
      {
        id: "of2",
        r: 0.15,
        at: between([-0.98, 1.3], [-1.95, 1.3], built),
      },
      { id: "ofB", r: 0.15, at: between([2.5, 1.2], [3.45, 1.12], built) },
    ],
  };
}

const lit = (chosen: string, own: string): number =>
  chosen === "all" || chosen === own ? 1 : FAINT;
/** An arrow's line, bowed, and its head. */
function arrow(key: string, from: Vec, to: Vec, rise: number): Element {
  const line = [0, 0.25, 0.5, 0.75, 1].map((t) => between(from, to, t, rise));
  const back = between(from, to, 0.93, rise);
  const [dx, dy] = [to[0] - back[0], to[1] - back[1]];
  const n = Math.hypot(dx, dy);
  const [ux, uy] = [dx / n, dy / n];
  return group({ key }, [
    strokes([line], HUE.said, 0.05),
    facets(
      [
        [
          [to[0] + 0.1 * ux, to[1] + 0.1 * uy],
          [to[0] - 0.14 * ux - 0.1 * uy, to[1] - 0.14 * uy + 0.1 * ux],
          [to[0] - 0.14 * ux + 0.1 * uy, to[1] - 0.14 * uy - 0.1 * ux],
        ],
      ],
      HUE.said,
      { key: "head" },
    ),
  ]);
}
/** What finds a microbe: stalks from one stem, each with a head that takes hold. */
const bunch = (
  at: Vec,
  foot: number,
  wide: number,
  tall: number,
  heads: number,
): Element[] => {
  const ends = Array.from({ length: heads }, (_, i): Vec => [
    at[0] + wide * ((2 * i) / (heads - 1) - 1),
    foot,
  ]);
  const fork: Vec = [at[0], foot + tall * 0.62];
  return [
    strokes(
      ends.map((e): Vec[] => [
        e,
        [lerp(e[0], fork[0], 0.55), lerp(e[1], fork[1], 0.72)],
        [fork[0], fork[1] + tall * 0.12],
        [fork[0], foot + tall],
      ]),
      HUE.starter,
      0.085,
      { key: "stalks" },
    ),
    dots(
      ends.map((e) => [...e, 0.13] as const),
      HUE.starter,
      { key: "heads", ...BEHIND },
    ),
  ];
};
/** An antibody that holds the surface with both arms. */
const holding = (x: number): Vec[][] => {
  const y = hill(x);
  const hinge: Vec = [x, y + 0.5];
  return [
    [[x - 0.27, y + 0.1], [x - 0.15, y + 0.34], hinge, [x, y + 0.98]],
    [[x + 0.27, y + 0.1], [x + 0.15, y + 0.34], hinge],
  ];
};
const surface = (
  key: string,
  x0: number,
  x1: number,
  top: (x: number) => number,
  deep: number,
  fill: string,
  rim: string,
): Element[] => {
  const n = 40;
  const line = Array.from({ length: n + 1 }, (_, i): Vec => {
    const x = lerp(x0, x1, i / n);
    return [x, top(x)];
  });
  return part(key, [
    facets([[...line, [x1, deep], [x0, deep]]], fill, {
      key: "within",
      ...BEHIND,
    }),
    lines([line], 0.09, { key: "edge", stroke: rim }),
  ]);
};

export const WAY_STEPS = [
  "There are three things that can set it off. Two find the microbe, and one is always on.",
  "Whichever way it starts, it builds an enzyme on the microbe's surface.",
  "The enzyme takes hold of a C3. All three ways lead to this protein.",
  "The enzyme cuts C3 in two. C3b stays and marks the microbe, and C3a drifts off to call for help.",
] as const;

function ways(b: ComplementBuild): Element[] {
  const s = waysAt(b.step);
  const both = Math.max(lit(b.way, "classical"), lit(b.way, "lectin"));
  const other = lit(b.way, "alternative");
  const now = Math.round(b.step);
  const name = (
    key: string,
    at: Vec,
    title: string,
    says: readonly string[],
  ): Element[] => [
    word(`${key}Name`, title, at, 0.32, "center"),
    ...small(`${key}Said`, says, [at[0], at[1] - 0.38], "center", 0.24),
  ];
  const inside = (key: string, says: string, at: Vec, size = 0.24): Element =>
    word(key, says, [at[0], at[1] - size * 0.36], size, "center", INK);
  const sugars = [-4.36, -4.05, -3.74, -3.43];
  return [
    ...surface("microbe", -7.5, 7.5, hill, -2.58, HUE.microbe, HUE.wall),
    word(
      "microbeName",
      "a microbe's surface",
      [-7.25, -2.4],
      0.26,
      "left",
      INK,
    ),
    ...part(
      "classicalWay",
      [
        strokes([-6.6, -5.9].flatMap(holding), HUE.antibody, 0.1, {
          key: "holds",
        }),
        ...bunch([-6.25, 0], hill(-6.25) + 1.1, 0.42, 0.95, 4),
        ...name("classical", [-6.1, 2.25], "Classical way", [
          "starts at antibodies",
          "on the surface",
        ]),
      ],
      lit(b.way, "classical"),
    ),
    ...part(
      "lectinWay",
      [
        lines(
          sugars.map((x): Vec[] => [
            [x, hill(x)],
            [x, hill(x) + 0.2],
          ]),
          0.06,
          { key: "stems", stroke: HUE.sugarRim },
        ),
        dots(
          sugars.map((x) => [x, hill(x) + 0.27, 0.12] as const),
          HUE.sugar,
          { key: "sweet", ...BEHIND },
        ),
        hoops(
          sugars.map((x) => [x, hill(x) + 0.27, 0.12] as const),
          HUE.sugarRim,
          0.035,
          { key: "sweetRim" },
        ),
        ...bunch([-3.9, 0], hill(-3.9) + 0.48, 0.47, 0.95, 4),
        ...name("lectin", [-3.55, 2.25], "Lectin way", [
          "starts at sugars",
          "on the surface",
        ]),
      ],
      lit(b.way, "lectin"),
    ),
    ...part(
      "alternativeWay",
      [
        soft(
          [
            through(
              [
                [7.12, 0.72],
                [7.24, 0.46],
                [7.12, 0.34],
                [7.0, 0.46],
              ],
              4,
              true,
            ),
          ],
          HUE.water,
          { key: "waterDrop" },
        ),
        ...name("alternative", [5.75, 2.25], "Alternative way", [
          "C3 in the blood turns active by",
          "itself, a little, all the time",
        ]),
      ],
      other,
    ),
    ...part("routes", [
      ...(lit(b.way, "classical") === 1
        ? [
            arrow(
              "fromFirst",
              [-5.95, 0.62],
              between([-3.2, 0.5], [-1.78, 0.02], s.built),
              0.24,
            ),
          ]
        : []),
      ...(lit(b.way, "lectin") === 1
        ? [
            arrow(
              "fromSecond",
              [-3.7, -0.1],
              between([-3.12, 0.12], [-2.2, -0.45], s.built),
              0.06,
            ),
          ]
        : []),
      ...(other === 1 && b.step > 0.4
        ? [arrow("fromThird", [4.0, -0.2], [2.3, -0.6], 0.14)]
        : []),
    ]),
    // What stands on the surface under the first two ways' cutting part.
    ...part(
      "c4b",
      [
        facets([bitten(s.c4, BIG)], HUE.c4b, { key: "large", ...BEHIND }),
        inside("c4Name", s.opened > 0.5 ? "C4b" : "C4", s.c4, 0.26),
      ],
      both,
    ),
    ...part("letGo", [
      ...s.free.flatMap((f) =>
        part(
          f.id,
          [dots([[...f.at, f.r]], HUE.loose, { key: "bit", ...BEHIND })],
          (f.id === "ofB" ? other : both) * lerp(1, 0.55, s.built),
        ),
      ),
    ]),
    ...pieces(s.pieces, {
      names: () => true,
      dim: (p) => (p.id === "middle" ? 1 : other),
    }),
    ...cutters(s.cutters, (c) => (c.id === "left" ? both : other)),
    ...part(
      "leftName",
      [
        inside(
          "leftSays",
          s.built > 0.5 ? b.called.slice(-2) : "C2",
          add(s.cutters[1]!.at, [-0.17, 0]),
        ),
      ],
      both,
    ),
    ...part(
      "rightName",
      [
        inside(
          "rightSays",
          s.built > 0.5 ? "Bb" : "B",
          add(s.cutters[2]!.at, [0.17, 0]),
        ),
      ],
      other,
    ),
    ...(s.built > 0.9
      ? [
          ...part(
            "leftEnzyme",
            [
              word("both", b.called, [-1.7, -1.75], 0.28, "center", INK),
              word(
                "alsoCalled",
                b.called === "C4b2b"
                  ? "(C4b2a in many books)"
                  : "(C4b2b in some newer papers)",
                [-1.7, -2.05],
                0.24,
                "center",
                INK,
              ),
            ],
            both,
          ),
          ...part(
            "rightEnzyme",
            [word("both", "C3bBb", [1.7, -1.75], 0.28, "center", INK)],
            other,
          ),
        ]
      : []),
    ...(s.built > 0.9
      ? [
          word("middleName", "an enzyme that cuts C3", [0, 2.6], 0.34),
          ...small(
            "middleSaid",
            [
              b.way === "all"
                ? "where all three meet: two forms, same job"
                : b.way === "alternative"
                  ? "this way makes the form C3bBb"
                  : `this way makes the form ${b.called}`,
            ],
            [0, 2.22],
            "center",
            0.24,
          ),
        ]
      : []),
    ...(b.step > 2.8
      ? [
          word(
            "smallSaid",
            "C3a drifts off, and calls",
            [0.38, 1.24],
            0.26,
            "left",
          ),
          word(
            "largeSaid",
            "C3b stays, and marks the microbe",
            [0, -2.42],
            0.25,
            "center",
            INK,
          ),
        ]
      : []),
    ...small(
      "idea",
      [
        "Complement is proteins already in the blood, inactive until something sets them off.",
        "Sizes aren't to scale, and most of the proteins that take part aren't drawn.",
      ],
      [-7.45, -2.9],
    ),
    ...titles(
      "Three ways in, one middle: an enzyme that cuts C3",
      WAY_STEPS[now]!,
    ),
  ];
}

// ----- Why it grows so fast ----------------------------------------------------------------------------------------

/** How many C3 each enzyme cuts in a round, in this example. */
export const EACH = 2;
/** Enzymes after a number of whole rounds: each made EACH more. */
export const enzymesAfter = (round: number): number =>
  Array.from({ length: round }).reduce((n: number) => n * (1 + EACH), 1);
const MANY = enzymesAfter(LAST_STEP);
const PATCH: Vec = [-3.15, 0.15];
const TOKEN = 0.21;
/** Where each enzyme stands on the surface, the first in the middle. */
const SPOTS: readonly Vec[] = Array.from({ length: MANY }, (_, i): Vec => {
  const [x, y] = spoke([0, 0], 0.72 * Math.sqrt(i), 2.39996 * i);
  return [PATCH[0] + 1.02 * x, PATCH[1] + 0.56 * y];
});
/** Which enzyme cuts the C3 whose C3b lands at each spot, and in which round: the nearest with one left to cut. */
export const MADE_BY: readonly { by: number; round: number; nth: number }[] =
  (() => {
    const out: { by: number; round: number; nth: number }[] = [];
    for (let round = 0; round < LAST_STEP; round += 1) {
      const n = enzymesAfter(round);
      const left = Array.from({ length: n }, () => EACH);
      for (let i = n; i < enzymesAfter(round + 1); i += 1) {
        const far = (j: number): number =>
          Math.hypot(SPOTS[j]![0] - SPOTS[i]![0], SPOTS[j]![1] - SPOTS[i]![1]);
        const by = Array.from({ length: n }, (_, j) => j)
          .filter((j) => left[j]! > 0)
          .reduce((a, j) => (far(j) < far(a) ? j : a));
        out[i] = { by, round, nth: EACH - left[by]! };
        left[by]! -= 1;
      }
    }
    return out;
  })();
/** Where each C3, and each cutting part, waits in the blood. */
const shelf = (i: number, top: number, gap: number): Vec => [
  2.35 + 0.58 * (i % 9),
  top - gap * Math.floor(i / 9),
];
export function growthAt(step: number): {
  readonly pieces: readonly Piece[];
  readonly cutters: readonly Cutter[];
} {
  const token = (i: number): Cutter => ({
    id: `e${i}`,
    at: [SPOTS[i]![0] + 0.03, SPOTS[i]![1] - 0.04],
    r: TOKEN * 0.62,
    faces: 0.14,
    there: 1,
  });
  const rest = MADE_BY.map((m, i) => ({ ...m, i })).filter(({ i }) => i > 0);
  return {
    pieces: rest.map(({ i, by, round, nth }) => {
      const t = step - round;
      const from = shelf(i - 1, 1.74, 0.46);
      const at = add(SPOTS[by]!, [nth === 0 ? 0.3 : -0.3, 0.3]);
      return pieceAt(
        `n${i}`,
        "c3",
        TOKEN,
        { from, at, b: SPOTS[i]!, a: add(from, [0.06, 0.06]) },
        eased(t, 0.02, 0.4),
        eased(t, 0.42, 0.75),
      );
    }),
    cutters: [
      token(0),
      ...rest.map(({ i, round }): Cutter => {
        const t = step - round;
        const own = token(i);
        return {
          ...own,
          at: between(shelf(i - 1, 0.02, 0.42), own.at, eased(t, 0.55, 0.95)),
        };
      }),
    ],
  };
}

export const GROWTH_STEPS = [
  "To begin with there is one enzyme. The C3 around it are all whole.",
  "It has cut two C3. Each C3b that landed took up a part of factor B, and is an enzyme too.",
  "Now there are three, and each has cut two more.",
  "Nine enzymes have cut two each. In three rounds, one has become twenty-seven.",
] as const;

function growth(b: ComplementBuild): Element[] {
  const s = growthAt(b.step);
  const now = Math.round(b.step);
  const cut = s.pieces.filter((p) => p.cut > 0.5).length;
  const columns = [3.55, 4.65, 5.75, 6.85];
  return [
    ...part("microbe", [
      facets([oval(PATCH, 4.2, 2.45, 72)], HUE.microbe, {
        key: "within",
        ...BEHIND,
      }),
      rings([oval(PATCH, 4.2, 2.45, 72)], HUE.wall, 0.09, { key: "edge" }),
    ]),
    // What the first enzyme stands on: a C4b, so that every C3b here is from a C3 here.
    ...part("c4b", [
      facets([bitten(SPOTS[0]!, TOKEN)], HUE.c4b, { key: "large", ...BEHIND }),
    ]),
    ...pieces(s.pieces),
    ...cutters(s.cutters),
    ...small("faceOn", ["the microbe's surface, face on"], [-7.45, 2.72]),
    word("inBlood", "in the blood", [2.1, 2.62], 0.3, "left"),
    word(
      "c3Count",
      `C3 whole: ${s.pieces.length - cut}   cut: ${cut}, so ${cut} C3b and ${cut} C3a`,
      [2.1, 2.2],
      0.26,
      "left",
    ),
    word(
      "bCount",
      "factor B: a part of it joins each C3b",
      [2.1, 0.3],
      0.24,
      "left",
    ),
    ...part("tally", [
      word("rounds", "round", [2.1, -1.4], 0.27, "left"),
      word("enzymes", "enzymes", [2.1, -1.95], 0.27, "left"),
      ...columns.flatMap((x, i) => {
        const here = i <= Math.floor(b.step + 1e-6);
        return [
          word(
            `round${i}`,
            String(i),
            [x, -1.4],
            0.27,
            "center",
            i === now ? undefined : HUE.said,
          ),
          ...(here
            ? [word(`count${i}`, String(enzymesAfter(i)), [x, -2], 0.4)]
            : []),
        ];
      }),
    ]),
    ...small(
      "example",
      [
        "The counts are an example. In the body most C3b miss the surface, and an enzyme lasts only minutes.",
        "It speeds up all three ways, because all three make C3b.",
      ],
      [-7.45, -2.9],
    ),
    ...titles(
      "Why it grows so fast: C3b makes more of the enzyme",
      GROWTH_STEPS[now]!,
    ),
  ];
}

// ----- What comes of it ----------------------------------------------------------------------------------------------

const GERM: Vec = [-1.05, -0.65];
export const GERM_R = 1.35;
const around = (turn: number, r: number): Vec => spoke(GERM, r, TAU * turn);
/** Where on the microbe each C3b lands, in turns from its right side. */
const LANDED = [0.42, 0.5, 0.58, 0.34, 0.26, 0.66, 0.74, 0.12] as const;
const DOT = 0.19;
const ENZYME_AT = 0.19;
/** How many of the ring's C9 the side that is seen shows. */
export const STAVES = 9;
/** The pore: where it goes through the microbe's edge, and its parts. */
const PORE: Vec = [GERM[0] + GERM_R, GERM[1] - 0.2];
const HELPERS = [
  { id: "c6", at: [0.83, 0.56] as Vec, waits: [2.15, -0.6] as Vec },
  { id: "c7", at: [0.62, 0.43] as Vec, waits: [2.55, -0.6] as Vec },
  { id: "c8", at: [0.42, 0.6] as Vec, waits: [2.95, -0.6] as Vec },
] as const;
export function resultsAt(step: number): {
  readonly pieces: readonly Piece[];
  readonly cutters: readonly Cutter[];
  readonly built: number;
  readonly wide: number;
  readonly held: number;
} {
  const first = (i: number) => 0.04 * i;
  return {
    pieces: [
      ...LANDED.map((turn, i) => {
        const cut = eased(step, 0.4 + first(i), 0.72 + first(i));
        const p = pieceAt(
          `n${i + 1}`,
          "c3",
          DOT,
          {
            from: [-3.5 + 0.62 * i, 1.98 - 0.38 * (i % 2)],
            at: around(ENZYME_AT, GERM_R + 0.88),
            b: around(turn, GERM_R + DOT * 0.75),
            a: [2.55 + 0.5 * i, 0.98 - 0.16 * ((i * 2) % 3)],
          },
          eased(step, first(i), 0.4 + first(i)),
          cut,
        );
        // Round the microbe, and not through it, to where it lands.
        return cut <= 0
          ? p
          : {
              ...p,
              b: around(
                lerp(ENZYME_AT, turn, cut),
                lerp(GERM_R + 0.88, GERM_R + DOT * 0.75, cut),
              ),
            };
      }),
      pieceAt(
        "five",
        "c5",
        DOT * 1.15,
        {
          from: [1.45, 1.8],
          at: around(ENZYME_AT - 0.02, GERM_R + 0.9),
          b: add(PORE, [0.66, 0.82]),
          a: [6.75, 0.86],
        },
        eased(step, 1.05, 1.5),
        eased(step, 1.55, 1.95),
      ),
    ],
    cutters: [
      {
        id: "first",
        at: around(ENZYME_AT, GERM_R + 0.52),
        r: 0.17,
        faces: 0.22,
        there: 1,
      },
    ],
    built: eased(step, 2, 2.9),
    wide: eased(step, 1, 2.6),
    held: eased(step, 1.6, 2.9),
  };
}
/** The small vessel, along the top on the right. */
const VESSEL = { x0: 2.0, x1: 7.45, y: 2.12 } as const;
const halfOf = (wide: number): number => lerp(0.36, 0.62, wide);
/** The white blood cells of the vessel; the last goes out through its wall. */
const whitesAt = (wide: number, held: number): Vec[] => [
  [2.75, VESSEL.y + 0.05 * wide],
  [4.15, VESSEL.y + 0.12 * wide],
  [5.95, lerp(VESSEL.y, VESSEL.y - 0.66, held)],
];
const whiteCell = (key: string, [x, y]: Vec, r: number): Element =>
  group({ key }, [
    dots([[x, y, r]], HUE.white, { key: "body", ...BEHIND }),
    hoops([[x, y, r]], HUE.whiteRim, 0.035, { key: "rim" }),
    dots(
      [
        [x - 0.3 * r, y + 0.12 * r, 0.3 * r],
        [x + 0.12 * r, y - 0.18 * r, 0.3 * r],
        [x + 0.36 * r, y + 0.26 * r, 0.26 * r],
      ],
      HUE.whiteRim,
      { key: "core", ...BEHIND },
    ),
  ]);
/** The white blood cell that takes the microbe in: how far it has come, and how far its arms go round, in turns to each side. */
export const eaterAt = (held: number): { x: number; reach: number } => ({
  x: lerp(-0.72, 0, held),
  reach: lerp(0, 0.225, held),
});
const ARM = 0.21;
const BODY = { x: -4.32, r: 1.85 } as const;
/** The nearer of two distances, or the farther, with no corner where they are alike. */ const soften =
  (a: number, b: number, by: number): number => {
    const h = clamp(0.5 + (b - a) / (2 * by));
    return lerp(b, a, h) - by * h * (1 - h);
  };
/**
 * The cell's outline, one line round it all. How far a place is outside the
 * body, and outside the arms, an arc round the microbe, are blended into one
 * distance, less the round place where the microbe and its C3b lie. The
 * outline is walked where that is 0: the upper half, from the back to the
 * front, and the lower as its mirror.
 */
export function eaterOutline(held: number): Vec[] {
  const { x, reach } = eaterAt(held);
  const cup = GERM_R + 2 * DOT * 0.85;
  const round = cup + ARM + lerp(0.8, 0, held);
  const end = spoke([0, 0], round, TAU * (0.5 - reach));
  const outside = ([px, py]: Vec): number => {
    const [u, v] = [px - GERM[0], Math.abs(py)];
    const body = Math.hypot(px - BODY.x - x, py) - BODY.r;
    // Beside the arc, or past the end of it.
    const beside = u * end[1] - v * end[0] <= 0 && u < 0;
    const arm =
      (beside
        ? Math.abs(Math.hypot(u, v) - round)
        : Math.hypot(u - end[0], v - end[1])) - ARM;
    const cell = soften(body, arm, lerp(0.25, 0.6, held));
    return -soften(-cell, Math.hypot(u, v) - cup, 0.1);
  };
  const slope = ([px, py]: Vec): Vec => {
    const e = 1e-4;
    const gx = outside([px + e, py]) - outside([px - e, py]);
    const gy = outside([px, py + e]) - outside([px, py - e]);
    const n = Math.hypot(gx, gy);
    return [gx / n, gy / n];
  };
  const upper: Vec[] = [[BODY.x + x - BODY.r, 0]];
  let at: Vec = upper[0]!;
  for (let i = 0; i < 400; i += 1) {
    const [nx, ny] = slope(at);
    let next: Vec = [at[0] + 0.05 * ny, at[1] - 0.05 * nx];
    for (let k = 0; k < 3; k += 1) {
      const far = outside(next);
      const [sx, sy] = slope(next);
      next = [next[0] - far * sx, next[1] - far * sy];
    }
    if (next[1] <= 0) {
      break;
    }
    upper.push(next);
    at = next;
  }
  return [
    ...upper.map(([px, py]): Vec => [px, GERM[1] + py]),
    ...upper
      .slice(1)
      .reverse()
      .map(([px, py]): Vec => [px, GERM[1] - py]),
  ];
}

export const RESULT_STEPS = [
  "One enzyme stands on the microbe. The C3 and the C5 around it are whole.",
  "Eight C3 have been cut. Each gave one C3b, on the microbe, and one C3a, let go.",
  "With another C3b beside it, the enzyme cuts C5 as well, into C5a and C5b.",
  "The same pieces do three things: coat the microbe, call white blood cells, and build a pore.",
] as const;

function results(b: ComplementBuild): Element[] {
  const s = resultsAt(b.step);
  const now = Math.round(b.step);
  const coat = lit(b.result, "coating");
  const call = lit(b.result, "calling");
  const pore = lit(b.result, "pore");
  const half = halfOf(s.wide);
  const wall = (up: 1 | -1): Vec[] => {
    // The lower wall parts where a white cell goes through.
    const y = VESSEL.y + up * half;
    return [
      [VESSEL.x0, y],
      [VESSEL.x1, y],
    ];
  };
  const gap = 0.32 * clamp(s.held * 4);
  const low = VESSEL.y - half;
  const c9 = Array.from({ length: STAVES }, (_, i) => {
    const t = clamp(s.built * 1.9 - 0.5 - i * 0.05);
    const waits: Vec = [2.15 + 0.4 * i, -1.0];
    // The staves of a barrel, seen from its side.
    const across = 0.46 * libm.cos((TAU * (i + 0.5)) / (2 * STAVES));
    return { at: between(waits, add(PORE, [-0.02, across - 0.05]), t), t };
  });
  const whites = whitesAt(s.wide, s.held);
  const eater = eaterAt(s.held);
  const outline = eaterOutline(s.held);
  return [
    ...part(
      "vessel",
      [
        facets(
          [
            [
              [VESSEL.x0, low],
              [VESSEL.x1, low],
              [VESSEL.x1, VESSEL.y + half],
              [VESSEL.x0, VESSEL.y + half],
            ],
          ],
          HUE.plasma,
          { key: "lumen", ...BEHIND },
        ),
        ...[3.45, 4.95, 6.75].map((x, i) =>
          facets(
            [oval([x, VESSEL.y + 0.1 * (i - 1)], 0.2, 0.11, 18, 0.3 * i)],
            HUE.red,
            { key: `red${i}`, ...BEHIND },
          ),
        ),
        lines(
          [
            wall(1),
            [
              [VESSEL.x0, low],
              [whites[2]![0] - gap, low],
            ],
            [
              [whites[2]![0] + gap, low],
              [VESSEL.x1, low],
            ],
          ],
          0.1,
          { key: "wall", stroke: HUE.vessel },
        ),
      ],
      call,
    ),
    ...part(
      "called",
      whites.map((p, i) => whiteCell(`w${i}`, p, 0.26)),
      call,
    ),
    ...part(
      "eater",
      [
        facets([outline], HUE.white, { key: "body", ...BEHIND }),
        rings([outline], HUE.whiteRim, 0.05, { key: "rim" }),
        dots(
          [
            [-4.95 + eater.x, GERM[1] + 0.45, 0.36],
            [-4.6 + eater.x, GERM[1] - 0.1, 0.36],
            [-4.95 + eater.x, GERM[1] - 0.6, 0.34],
          ],
          HUE.whiteRim,
          { key: "core", ...BEHIND },
        ),
      ],
      coat,
    ),
    ...part("microbe", [
      dots([[...GERM, GERM_R]], HUE.microbe, { key: "within", ...BEHIND }),
      hoops([[...GERM, GERM_R]], HUE.wall, 0.1, { key: "edge" }),
    ]),
    ...part("c4b", [
      facets([bitten(around(ENZYME_AT, GERM_R + 0.2), 0.21)], HUE.c4b, {
        key: "large",
        ...BEHIND,
      }),
    ]),
    ...part(
      "pore",
      [
        ...(s.built > 0.8
          ? [
              facets(
                [oval(add(PORE, [0.4, -0.05]), 0.14, 0.46, 28)],
                HUE.ringIn,
                {
                  key: "opening",
                  ...BEHIND,
                },
              ),
            ]
          : []),
        ...c9.map(({ at, t }, i) =>
          facets(
            [
              (() => {
                const l = lerp(0.13, 0.46, t);
                const h = lerp(0.13, 0.075, t);
                return oval(at, l, h, 20);
              })(),
            ],
            HUE.ring,
            { key: `c9n${i}`, ...BEHIND },
          ),
        ),
        ...HELPERS.map((h, i) =>
          dots(
            [
              [
                ...between(
                  h.waits,
                  add(PORE, h.at),
                  clamp(s.built * 2.4 - 0.35 * i),
                ),
                0.13,
              ],
            ],
            HUE.c5b,
            { key: h.id, ...BEHIND },
          ),
        ),
      ],
      pore,
    ),
    ...pieces(s.pieces, {
      dim: (p) => (p.of === "c5" ? Math.max(pore, call) : 1),
    }),
    ...cutters(s.cutters),
    ...part("pieceNames", [
      ...(b.step < 0.05
        ? [
            word("wholeThree", "C3", [-3.85, 1.88], 0.26, "right"),
            word("wholeFive", "C5", [1.45, 2.18], 0.26),
          ]
        : []),
      ...(b.step > 0.95
        ? [
            word("marks", "C3b", [-0.24, 0.1], 0.26, "right", INK),
            word("drifts", "C3a", [2.42, 0.88], 0.26, "right"),
          ]
        : []),
      ...(b.step > 1.95
        ? [
            word("holdsOn", "C5b", [1.24, -0.12], 0.26, "left"),
            word("goesToo", "C5a", [6.94, 0.77], 0.26, "left"),
          ]
        : []),
    ]),
    ...part(
      "coatingSaid",
      [
        word("name", "Coating", [-7.45, 2.7], 0.34, "left"),
        ...small(
          "says",
          ["White blood cells take hold of", "C3b, and take the microbe in."],
          [-7.45, 2.32],
        ),
      ],
      b.step > 0.95 ? coat : 0,
    ),
    ...part(
      "callingSaid",
      [
        word("name", "Calling", [2.0, 0.28], 0.34, "left"),
        ...small(
          "says",
          [
            "C3a and C5a widen small vessels",
            "and draw white blood cells out.",
          ],
          [3.35, 0.32],
        ),
      ],
      b.step > 0.95 ? call : 0,
    ),
    ...part(
      "waiting",
      [
        word("eight", "C6, C7, C8", [3.2, -0.68], 0.24, "left"),
        word("nine", "C9", [5.62, -1.08], 0.24, "left"),
      ],
      s.built < 0.02 ? pore : 0,
    ),
    ...part(
      "poreSaid",
      [
        word("name", "A pore", [2.0, -1.68], 0.34, "left"),
        ...small(
          "says",
          [
            "C5b gathers C6, C7, C8",
            "and a ring of C9. It can kill",
            "some bacteria with a thin wall.",
            "A thick wall keeps it out.",
          ],
          [3.35, -1.64],
        ),
      ],
      b.step > 1.95 ? pore : 0,
    ),
    ...small(
      "note",
      [
        "Sizes aren't to scale, and the counts are an example. About half of the ring of C9 is seen from the side.",
      ],
      [-7.45, -3.2],
      "left",
      0.24,
    ),
    ...titles("Three things come of it", RESULT_STEPS[now]!),
  ];
}

// ----- On our own cells ------------------------------------------------------------------------------------------------

/** The two surfaces, side by side, each round its own middle. */
export const SIDES = { microbe: -3.85, own: 3.85 } as const;
const HALF = 3.45;
const low = (x: number): number => -1.0 - 0.02 * x * x;
const OWN_R = 0.36;
export interface Own {
  readonly pieces: readonly Piece[];
  readonly cutters: readonly Cutter[];
  /** How far factor I has come, and cut the C3b on our cell. */
  readonly comes: number;
  readonly spoiled: number;
}
export function ownAt(step: number): Own {
  const on = (x: number): Vec => [x, low(x) + OWN_R * 0.9];
  const from = (c: number, i: number): Vec => [c - 1.1 + 1.5 * i, 1.55];

  const taken = eased(step, 0.1, 0.9);
  const first = (side: "microbe" | "own"): Piece => {
    const c = SIDES[side];
    const [x, y] = on(0);
    return {
      id: side,
      of: "c3",
      r: OWN_R,
      cut: 1,
      b: [c + x, y],
      a: [c - 2.7, 1.45],
    };
  };
  const more = (i: number): Piece => {
    const [x, y] = on(i === 0 ? -1.35 : 1.35);
    return pieceAt(
      `more${i}`,
      "c3",
      OWN_R,
      {
        from: from(SIDES.microbe, i),
        at: [SIDES.microbe + (i === 0 ? -0.35 : 0.55), 0.55],
        b: [SIDES.microbe + x, y],
        a: [SIDES.microbe - 2.7 + 0.5 * (i + 1), 1.45 + (i === 0 ? 0.25 : 0)],
      },
      eased(step, 1.05, 1.45),
      eased(step, 1.5, 1.9),
    );
  };
  // Those by our own cell are never cut.
  const kept = (i: number): Piece => {
    const at = from(SIDES.own, i);
    return pieceAt(
      `kept${i}`,
      "c3",
      OWN_R,
      { from: at, at, b: at, a: at },
      0,
      0,
    );
  };
  const seat = (c: number, x: number): Vec => {
    const [px, py] = on(x);
    return [c + px + 0.06, py + 0.52];
  };
  const waits = (c: number, i: number): Vec => [c + 1.6 + 0.68 * i, 1.35];
  const cutter = (id: string, at: Vec): Cutter => ({
    id,
    at,
    r: 0.25,
    faces: 0.2,
    there: 1,
  });
  const off = eased(step, 1.15, 1.8);
  return {
    pieces: [
      first("microbe"),
      more(0),
      more(1),
      first("own"),
      kept(0),
      kept(1),
    ],
    cutters: [
      cutter(
        "first",
        between(waits(SIDES.microbe, 0), seat(SIDES.microbe, 0), taken),
      ),
      cutter(
        "second",
        between(
          [SIDES.microbe - 2.9, 0.45],
          seat(SIDES.microbe, -1.35),
          eased(step, 2.1, 2.8),
        ),
      ),
      cutter(
        "third",
        between(
          waits(SIDES.microbe, 1),
          seat(SIDES.microbe, 1.35),
          eased(step, 2.1, 2.8),
        ),
      ),
      cutter(
        "ours",
        off > 0
          ? between(seat(SIDES.own, 0), [SIDES.own + 0.75, 0.75], off)
          : between(waits(SIDES.own, 0), seat(SIDES.own, 0), taken),
      ),
    ],
    comes: eased(step, 2, 2.45),
    spoiled: eased(step, 2.45, 2.8),
  };
}
/** The guards that stand on our cells: where, how tall, and what each is called. */
export const GUARDS = [
  { id: "cd55", x: -1.0, tall: 0.95, name: "CD55" },
  { id: "cd46", x: 0.95, tall: 0.62, name: "CD46" },
  { id: "cd59", x: 2.35, tall: 0.42, name: "CD59" },
] as const;

export const OWN_STEPS = [
  "C3b can land on anything nearby: on a microbe, and on our own cells too.",
  "On both it takes up a part of factor B, and is an enzyme.",
  "On the microbe the enzyme cuts more C3. On our cell a guard, CD55, breaks the enzyme up.",
  "The microbe has three enzymes by now. On our cell the C3b itself is cut, and can't make one again.",
] as const;

function own(b: ComplementBuild): Element[] {
  const s = ownAt(b.step);
  const now = Math.round(b.step);
  const side = (key: string, c: number, fill: string, rim: string) =>
    surface(key, c - HALF, c + HALF, (x) => low(x - c), -2.05, fill, rim);
  const ours = s.pieces.find((p) => p.id === "own")!;
  const guard = (g: (typeof GUARDS)[number]): Element[] => {
    const x = SIDES.own + g.x;
    const y = low(g.x);
    const lean = g.id === "cd55" ? 0.3 : g.id === "cd46" ? -0.28 : 0;
    const top: Vec = [x + lean, y + g.tall];
    return part(g.id, [
      strokes(
        [[[x, y], [x + lean * 0.3, y + g.tall * 0.55], top]],
        HUE.guard,
        0.13,
        {
          key: "stem",
        },
      ),
      dots([[...top, 0.17]], HUE.guard, { key: "tip", ...BEHIND }),
      word("name", g.name, [x, -1.62 - 0.02 * g.x * g.x], 0.26, "center", INK),
    ]);
  };
  const i = between(
    [SIDES.own + 2.75, 0.55],
    add(ours.b, [-0.05, 0.52]),
    s.comes,
  );
  return [
    ...side("microbe", SIDES.microbe, HUE.microbe, HUE.wall),
    ...side("ownCell", SIDES.own, HUE.own, HUE.ownRim),
    word("onMicrobe", "On a microbe", [SIDES.microbe, 2.55], 0.36),
    word("onOwn", "On our own cell", [SIDES.own, 2.55], 0.36),
    ...GUARDS.flatMap(guard),
    ...pieces(s.pieces, { names: (p) => p.id !== "own" || s.spoiled < 0.02 }),
    ...cutters(s.cutters),
    ...part("factorI", [
      facets(
        [
          [
            add(i, [0, -0.26]),
            add(i, [0.16, 0.1]),
            add(i, [0, 0.22]),
            add(i, [-0.16, 0.1]),
          ],
        ],
        HUE.factorI,
        { key: "blade", ...BEHIND },
      ),
      ...(s.comes < 0.02 || s.comes > 0.98
        ? [word("name", "factor I", [i[0], i[1] + 0.34], 0.24, "center")]
        : []),
      ...(s.spoiled > 0.02
        ? [
            lines(
              [
                [
                  [ours.b[0] - 0.31 * s.spoiled, ours.b[1] - 0.16],
                  [ours.b[0], ours.b[1] + 0.02],
                  [ours.b[0] + 0.31 * s.spoiled, ours.b[1] + 0.06],
                ],
              ],
              0.06,
              { key: "slit", stroke: INK },
            ),
          ]
        : []),
    ]),
    ...small(
      "microbeSaid",
      [
        "No guards here: the enzyme goes on cutting,",
        "and each C3b that lands can make another.",
      ],
      [SIDES.microbe - HALF, -2.4],
    ),
    ...small(
      "ownSaid",
      [
        "CD55 pulls the enzyme's cutting part off.",
        "CD46 helps factor I, from the blood, cut the C3b.",
        "CD59 blocks the pore, if it gets that far.",
      ],
      [SIDES.own - HALF, -2.4],
    ),
    ...titles(
      "Why it doesn't attack our own cells: guards on them stop it",
      OWN_STEPS[now]!,
    ),
  ];
}

// ----- The drawing ------------------------------------------------------------------------------------------------------

const VIEW: Readonly<
  Record<ComplementView, (b: ComplementBuild) => Element[]>
> = { ways, growth, results, own };
export const drawComplement = (b: ComplementBuild): Element[] => [
  group(
    { key: "complement", trueColor: true, scaleWidth: true },
    lined(
      VIEW[b.shows](b),
      b.outline,
      ["microbe", "ownCell", "eater"],
      ["within", "large", "smaller", "jaws", "body"],
    ),
  ),
];
export const COMPLEMENT_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function complementAnchors(b: ComplementBuild): Record<string, Vec> {
  const of = (
    all: readonly Piece[],
    id: string,
    kind: "c3" | "c5" = "c3",
  ): Record<string, Vec> => {
    const p = all.find((q) => q.id === id)!;
    return { [`${kind}b`]: p.b, [`${kind}a`]: p.a };
  };
  if (b.shows === "ways") {
    const s = waysAt(b.step);
    return {
      microbe: [-1.5, -2.1],
      classicalWay: [-6.25, hill(-6.25) + 2.0],
      lectinWay: [-3.9, hill(-3.9) + 1.38],
      alternativeWay: [7.12, 0.5],
      c4b: s.c4,
      cutters: spoke(s.cutters[1]!.at, 0.2, TAU / 2),
      ...of(s.pieces, "middle"),
    };
  }
  if (b.shows === "growth") {
    const s = growthAt(b.step);
    return {
      microbe: [PATCH[0], PATCH[1] - 2.3],
      c4b: add(SPOTS[0]!, [-0.17, 0]),
      cutters: add(s.cutters[0]!.at, [-0.08, 0]),
      ...of(s.pieces, "n1"),
    };
  }
  if (b.shows === "results") {
    const s = resultsAt(b.step);
    return {
      microbe: GERM,
      eater: [-5.7 + eaterAt(s.held).x, GERM[1]],
      vessel: [2.3, VESSEL.y],
      called: whitesAt(s.wide, s.held)[1]!,
      c4b: around(ENZYME_AT, GERM_R + 0.2),
      cutters: add(s.cutters[0]!.at, [-0.08, -0.04]),
      ...(s.built > 0.95 ? { pore: add(PORE, [-0.1, -0.05]) } : {}),
      ...of(s.pieces, "n1"),
      ...of(s.pieces, "five", "c5"),
    };
  }
  const s = ownAt(b.step);
  return {
    microbe: [SIDES.microbe, -1.6],
    ownCell: [SIDES.own - 2.6, -1.6],
    cutters: add(s.cutters[0]!.at, [-0.1, 0]),
    ...Object.fromEntries(
      GUARDS.map((g) => [
        g.id,
        [
          SIDES.own +
            g.x +
            (g.id === "cd55" ? 0.3 : g.id === "cd46" ? -0.28 : 0),
          low(g.x) + g.tall,
        ] as Vec,
      ]),
    ),
    ...of(s.pieces, "microbe"),
  };
}

const IN = (shows: string, when = ""): string =>
  `is drawn with "shows": "${shows}"${when}`;
const DRAWN: Readonly<Record<string, string>> = {
  classicalWay: IN("ways"),
  lectinWay: IN("ways"),
  alternativeWay: IN("ways"),
  eater: IN("results"),
  vessel: IN("results"),
  called: IN("results"),
  pore: IN("results"),
  c5a: IN("results"),
  c5b: IN("results"),
  ownCell: IN("own"),
  cd55: IN("own"),
  cd46: IN("own"),
  cd59: IN("own"),
  factorI: IN("own"),
};

const props = z.object({
  asset: z.string().optional(),
  /** "ways" three ways to one enzyme; "growth" why there is soon so much; "results" what comes of it; "own" why it spares our own cells. */
  shows: z.enum(COMPLEMENT_VIEWS).default("ways"),
  /** "ways": 0 what starts it, 1 the enzyme built, 2 a C3 held, 3 it cut. "growth": how many rounds. "results": 0 all whole, 1 C3 cut, 2 C5 cut, 3 what each does. "own": 0 a C3b landed, 1 an enzyme on each, 2 it broken up on our cell, 3 the C3b cut. */
  step: z.number().default(LAST_STEP),
  /** "ways": one way lit, or all. */
  way: z.enum(WAYS).default("all"),
  /** "results": one thing lit, or all. */
  result: z.enum(RESULTS).default("all"),
  /** "ways": what the enzyme of the first two ways is called. */
  called: z.enum(CALLED).default("C4b2b"),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): ComplementBuild {
  if (p.step < 0 || p.step > LAST_STEP) {
    throw new RenderError(
      `"step" goes from 0, the start, to ${LAST_STEP}, the end, and not ${p.step}`,
      "step",
    );
  }
  return {
    shows: p.shows,
    step: p.step,
    way: p.way,
    result: p.result,
    called: p.called,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

export const Complement = component({
  describe:
    "The complement system: three pathways to an enzyme that cuts C3; how C3b makes more of it; the coating, the call for help and the membrane attack complex; and what guards our own cells.",
  props,
  presets: "asset",
  render: (p: Props) => drawComplement(buildOf(p)),
  anchors: (p: Props) => complementAnchors(buildOf(p)),
  bounds: () => COMPLEMENT_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawComplement({ ...p, outline: undefined }));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
