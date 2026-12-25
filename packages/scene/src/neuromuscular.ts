/**
 * How a nerve moves a muscle (notebooks/assets.md, "How the neuromuscular
 * junction works"): one signal followed from the nerve's end, across the gap
 * and into the muscle fiber, and how much more it does than the fiber needs.
 *
 * It is a relative of `synapse` and drawn in its colors: an axon's end with
 * vesicles over the cell it signals to. What differs is drawn: the fiber's
 * membrane goes down in folds, the end is wide and lets go of many vesicles
 * at once, and one signal is always enough.
 *
 * The margin is counted. Every receptor drawn is one of `receptorsAt`; the
 * column beside the junction fills one mark for each that is open, and the
 * fiber's own signal starts only when they are as many as it `NEEDS`.
 */

import { lined, part } from "./cell-draw.ts";
import {
  TAU,
  add,
  dots,
  facets,
  ribbon,
  soft,
  spoke,
  stretch,
  strokes,
} from "./cell-geom.ts";
import { smoothly } from "./cell-motile.ts";
import { component, z } from "./component.ts";
import { word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import * as P from "./path.ts";
import { eased } from "./photosynthesis.ts";
import { drawnKeys } from "./unseen.ts";

export const JUNCTION_VIEWS = ["signal", "margin"] as const;
export type JunctionView = (typeof JUNCTION_VIEWS)[number];
/** What has happened at each whole count. */
export const JUNCTION_COURSE: readonly string[] = [
  "at rest",
  "the signal reaches the nerve's end, and calcium comes in",
  "vesicles let go of acetylcholine",
  "receptors open, and sodium comes in",
  "the fiber's own signal runs both ways and down into it",
  "the acetylcholine is broken down, and the receptors close",
  "calcium is let out inside the fiber, and it pulls",
];
export const COURSE_LAST = JUNCTION_COURSE.length - 1;

export interface JunctionBuild {
  readonly shows: JunctionView;
  readonly course: number;
  readonly outline?: string | undefined;
}

const HUE = {
  // The synapse's own, as "synapse" is drawn (cell-types.ts).
  axon: "#3d7f99",
  axonIn: "#d6e8ee",
  fiber: "#b5654a",
  fiberIn: "#f3ddd2",
  cleft: "#dbe9f2",
  vesicle: "#c98a2c",
  vesicleIn: "#f6e3c0",
  transmitter: "#c22f78",
  receptor: "#7350b8",
  calcium: "#1f8a5f",
  lit: "#f08a00",
  sodium: "#d98200",
  enzyme: "#2f7f86",
  // The net round a fiber's myofibrils, as "muscle_fiber" has it (muscle.ts).
  store: "#4f9fb5",
  picked: "#8862cf",
  muted: "#8d98a3",
  said: "#4a4541",
} as const;

const flash = (u: number, a: number, b: number, c: number, d: number): number =>
  Math.min(eased(u, a, b), 1 - eased(u, c, d));

// ----- The place they meet ---------------------------------------------------------------------------------

const MIDDLE = -2.7;
const GAP = 0.3;
/** How far apart the folds are, and how deep. */
const STEP = 1.08;
const DEEP = 1.12;
export const FOLDS = [0, 1, 2, 3, 4, 5] as const;
export const foldX = (k: number): number =>
  MIDDLE + (k - (FOLDS.length - 1) / 2) * STEP;
const RIM = 0.75;
/** The fiber drawn, from side to side, its foot, and its two tubules. */
const FIBER = { from: -7.4, to: 2.0, foot: -3.1 } as const;
const TUBULES = [-6.95, 1.55] as const;
const TUBULE = { wide: 0.07, deep: -1.75 } as const;

/** The fiber's membrane from left to right: a tubule, the trough with its folds, a tubule. */
const MEMBRANE: readonly Vec[] = (() => {
  const tubule = (x: number): Vec[] => [
    [x - TUBULE.wide - 0.05, RIM],
    [x - TUBULE.wide, RIM - 0.09],
    [x - TUBULE.wide, -0.5],
    [x - TUBULE.wide, TUBULE.deep + 0.06],
    [x, TUBULE.deep],
    [x + TUBULE.wide, TUBULE.deep + 0.06],
    [x + TUBULE.wide, -0.5],
    [x + TUBULE.wide, RIM - 0.09],
    [x + TUBULE.wide + 0.05, RIM],
  ];
  const rim: Vec[] = [
    [MIDDLE - 3.93, RIM - 0.03],
    [MIDDLE - 3.76, 0.42],
    [MIDDLE - 3.6, 0.1],
    [MIDDLE - 3.4, 0],
  ];
  const fold = (x: number): Vec[] => [
    [x - 0.17, 0],
    [x - 0.105, -0.09],
    [x - 0.09, -0.5],
    [x - 0.13, -0.92],
    [x, -DEEP],
    [x + 0.13, -0.92],
    [x + 0.09, -0.5],
    [x + 0.105, -0.09],
    [x + 0.17, 0],
  ];
  return smoothly([
    [FIBER.from, RIM],
    ...tubule(TUBULES[0]),
    ...rim,
    ...FOLDS.flatMap((k) => fold(foldX(k))),
    ...rim.toReversed().map(([x, y]): Vec => [2 * MIDDLE - x, y]),
    ...tubule(TUBULES[1]),
    [FIBER.to, RIM],
  ]);
})();

/** The nerve's end over it: down one side, along, and up. */
const END: readonly Vec[] = (() => {
  const half: Vec[] = [
    [0.34, 2.85],
    [0.36, 2.64],
    [0.6, 2.44],
    [1.7, 2.26],
    [2.95, 1.98],
    [3.5, 1.5],
    [3.56, 1.0],
    [3.42, 0.52],
    [3.2, GAP],
    [1.6, GAP],
    [0.4, GAP],
  ];
  return smoothly([
    ...half.map(([x, y]): Vec => [MIDDLE - x, y]),
    ...half.toReversed().map(([x, y]): Vec => [MIDDLE + x, y]),
  ]);
})();

// ----- What is counted ----------------------------------------------------------------------------------------

/** Where a vesicle's four receptors are, either side of the fold it is over. */
const BESIDE = [-0.432, -0.22, 0.22, 0.432] as const;
export const RECEPTORS: readonly Vec[] = FOLDS.flatMap((k) =>
  BESIDE.map((d): Vec => [foldX(k) + d, 0]),
);
/** How many open receptors the fiber needs to start its own signal. */
export const NEEDS = 12;
/** The acetylcholine in a vesicle drawn: two for each of its receptors. */
export const HOLDS = 2 * BESIDE.length;
/** How far open receptor `i` is. They open from the middle out, and close as what holds them is broken down. */
export function openAt(i: number, course: number): number {
  const off = Math.abs(RECEPTORS[i]![0] - MIDDLE) / (3 * STEP);
  return Math.min(
    eased(course, 2.3 + 0.35 * off, 2.45 + 0.35 * off),
    1 - eased(course, 4.35 + 0.2 * off, 4.6 + 0.2 * off),
  );
}
/** Whether receptor `i` is counted as open. */
const isOpen = (i: number, course: number): boolean => openAt(i, course) >= 0.5;
export const openReceptors = (course: number): number =>
  RECEPTORS.filter((_, i) => isOpen(i, course)).length;
/** When the fiber has as many open as it needs, found from the receptors. */
export const STARTS = (() => {
  let at = 2;
  while (openReceptors(at) < NEEDS) {
    at += 0.01;
  }
  return at;
})();

// ----- What moves ------------------------------------------------------------------------------------------------

type Dot = [number, number, number];
const VESICLE = 0.155;
const DOCK = GAP + 0.21;
/** Vesicles in the end besides the six at the membrane. */
const RESERVE: readonly Vec[] = [
  [-2.95, 1.12],
  [-2.35, 0.98],
  [-1.72, 1.14],
  [-1.08, 0.98],
  [-0.42, 1.12],
  [0.26, 0.98],
  [0.86, 1.14],
  [1.5, 0.98],
  [2.14, 1.13],
  [2.8, 1.0],
  [-2.5, 1.56],
  [-1.5, 1.66],
  [-0.62, 1.68],
  [0.42, 1.66],
  [1.34, 1.7],
  [2.36, 1.58],
].map(([x, y]): Vec => [MIDDLE + x!, y!]);

/** The acetylcholine in a vesicle at `c`: one in the middle and the rest round it. */
const inside = (c: Vec): Vec[] => [
  c,
  ...Array.from({ length: HOLDS - 1 }, (_, i) =>
    spoke(c, 0.078, (i / (HOLDS - 1)) * TAU + 0.3),
  ),
];
/** How far the six at the membrane have let go, and been filled again. */
const letGo = (course: number): number => eased(course, 1.35, 1.6);
const filledAgain = (course: number): number => eased(course, 5.2, 5.8);

/** Where the acetylcholine let go is: `held` on the receptors, then broken in two and gone. */
function crossing(course: number): { whole: Dot[]; halves: Dot[] } {
  const whole: Dot[] = [];
  const halves: Dot[] = [];
  if (letGo(course) <= 0) {
    return { whole, halves };
  }
  for (const k of FOLDS) {
    inside([foldX(k), DOCK]).forEach((from, j) => {
      const i = BESIDE.length * k + (j >> 1);
      const [rx] = RECEPTORS[i]!;
      const side = j % 2 === 0 ? -1 : 1;
      const wait: Vec = [
        foldX(k) + lerp(-0.36, 0.36, (j + 0.5) / HOLDS),
        GAP - 0.09 - 0.05 * (j % 2),
      ];
      const hold: Vec = [rx + side * 0.045, 0.155];
      const out = eased(course, 1.5 + 0.03 * (j % 4), 1.85 + 0.03 * (j % 4));
      const off = Math.abs(rx - MIDDLE) / (3 * STEP);
      const on = eased(course, 2.08 + 0.35 * off, 2.32 + 0.35 * off);
      const at: Vec = [
        lerp(lerp(from[0], wait[0], out), hold[0], on),
        lerp(lerp(from[1], wait[1], out), hold[1], on),
      ];
      const cut = eased(course, 4.2 + 0.2 * off, 4.5 + 0.2 * off);
      if (cut <= 0) {
        whole.push([at[0], at[1], 0.031]);
        return;
      }
      const gone = eased(course, 5.02, 5.4);
      if (gone < 1) {
        for (const q of [-1, 1]) {
          halves.push([
            at[0] + q * 0.026 * cut,
            at[1] + 0.05 * cut + 0.03 * q * cut,
            0.02 * (1 - gone),
          ]);
        }
      }
    });
  }
  return { whole, halves };
}

/** The calcium come in at the nerve's end, beside each vesicle at the membrane. */
function calciumInEnd(course: number): Dot[] {
  const out = 1 - eased(course, 1.7, 2);
  return out <= 0.05
    ? []
    : FOLDS.flatMap((k) =>
        [-0.36, -0.27, 0.27, 0.36].flatMap((d, j): Dot[] => {
          const v = eased(course, 0.55 + 0.05 * j, 0.85 + 0.05 * j);
          return v <= 0
            ? []
            : [
                [
                  foldX(k) + d,
                  lerp(GAP - 0.1, GAP + 0.17 + 0.17 * (j % 2), v),
                  0.036 * out,
                ],
              ];
        }),
      );
}
/** The sodium come in through each open receptor. */
function sodium(course: number): Dot[] {
  const out = 1 - eased(course, 4.4, 4.9);
  return out <= 0.05
    ? []
    : RECEPTORS.flatMap(([x], i): Dot[] => {
        const off = Math.abs(x - MIDDLE) / (3 * STEP);
        return [0, 1].flatMap((j): Dot[] => {
          const v = eased(
            course,
            2.45 + 0.35 * off + 0.08 * j,
            2.6 + 0.35 * off + 0.08 * j,
          );
          return v <= 0
            ? []
            : [
                [
                  x + (j === 0 ? -0.03 : 0.035) * v,
                  lerp(0.02, -0.24 - 0.16 * j - 0.05 * (i % 2), v),
                  0.034 * out,
                ],
              ];
        });
      });
}

/** The two halves of the fiber's membrane, each from the middle out. */
const HALVES: readonly (readonly Vec[])[] = (() => {
  const n = MEMBRANE.findIndex(([x]) => x >= MIDDLE);
  return [MEMBRANE.slice(0, n + 1).toReversed(), MEMBRANE.slice(n)];
})();
/** The way out along each half, folds left out: where the light runs once it leaves them. */
const WAYS: readonly (readonly Vec[])[] = HALVES.map((h) =>
  h.slice(h.findIndex(([x, y]) => Math.abs(x - MIDDLE) > 3.2 && y > -0.02)),
);
/** The lit stretches of the fiber's membrane: the folds' depths first, then out and down. */
function ownSignal(course: number): { folds: Vec[][]; out: Vec[][] } {
  const start = flash(course, STARTS, STARTS + 0.2, 3.5, 3.8);
  const head = eased(course, 3.05, 3.95);
  const gone = eased(course, 4.15, 4.7);
  return {
    folds:
      start < 0.5
        ? []
        : FOLDS.map((k) =>
            MEMBRANE.filter(
              ([x, y]) => Math.abs(x - foldX(k)) < 0.2 && y < -0.42,
            ),
          ),
    out:
      head <= 0.01 || gone >= 0.99
        ? []
        : WAYS.map((w) => stretch(w, gone, head)),
  };
}

/** The stores beside each tubule, and the calcium they let out. */
const STORES: readonly (readonly Vec[])[] = TUBULES.flatMap((x) =>
  [-1, 1].map((q): Vec[] => {
    const c = x + q * 0.24;
    return [
      [c - 0.08, -0.75],
      [c + 0.08, -0.75],
      [c + 0.095, -1.2],
      [c + 0.08, -1.66],
      [c - 0.08, -1.66],
      [c - 0.095, -1.2],
    ];
  }),
);
/** The `i`th place of an even scatter over 0 to 1, in base `b`. */
const scatter = (i: number, b: number): number => {
  let [n, digit, at] = [i + 1, 1 / b, 0];
  while (n > 0) {
    at += (n % b) * digit;
    n = Math.floor(n / b);
    digit /= b;
  }
  return at;
};
const LOOSE = 44;
function calciumInFiber(course: number): Dot[] {
  return Array.from({ length: LOOSE }, (_, i): Dot | null => {
    const side = i % 2;
    const wait = 0.25 * ((i * 7) % 11) * 0.1;
    const v = eased(course, 5.15 + wait, 5.7 + wait);
    if (v <= 0) {
      return null;
    }
    const x0 = TUBULES[side]! + (side === 0 ? 0.24 : -0.24);
    const reach = scatter(i >> 1, 2) * 3.75 + 0.1;
    const to: Vec = [
      x0 + (side === 0 ? 1 : -1) * reach,
      -1.92 - 0.72 * scatter(i >> 1, 3),
    ];
    return [lerp(x0, to[0], v), lerp(-1.3, to[1], v), 0.034];
  }).filter((d) => d !== null);
}

// ----- Drawn ----------------------------------------------------------------------------------------------------

/** A receptor: two lobes across the membrane, apart when it is open. */
const lobes = ([x, y]: Vec, o: number, k = 1): Vec[][] =>
  [-1, 1].map((q) =>
    ribbon(
      [
        [x + q * lerp(0.034, 0.05, o) * k, y - 0.12 * k],
        [x + q * lerp(0.029, 0.045, o) * k, y],
        [x + q * lerp(0.034, 0.05, o) * k, y + 0.12 * k],
      ],
      () => 0.027 * k,
    ),
  );
const COLUMN = { x: 3.15, y: -2.55, step: [0.4, 0.5] } as const;
const ROW = 4;
/** Where mark `i` of the column is, from the bottom up. */
const markAt = (i: number): Vec => [
  COLUMN.x + (i % ROW) * COLUMN.step[0],
  COLUMN.y + Math.floor(i / ROW) * COLUMN.step[1],
];
/** One mark for each receptor, filled as it is open, and a line over as many as are needed. */
function margin(open: number): Element[] {
  const all = RECEPTORS.map((_, i) => markAt(i));
  const line = (markAt(NEEDS - 1)[1] + markAt(NEEDS)[1]) / 2;
  const side = COLUMN.x + ROW * COLUMN.step[0] + 0.02;
  return [
    ...part("margin", [
      soft(
        all.slice(open).flatMap((c) => lobes(c, 0, 1.25)),
        HUE.muted,
        { key: "shut", opacity: 0.35 },
      ),
      ...(open === 0
        ? []
        : [
            soft(
              all.slice(0, open).flatMap((c) => lobes(c, 1, 1.25)),
              HUE.receptor,
              { key: "open" },
            ),
          ]),
      strokes(
        [
          [
            [COLUMN.x - 0.25, line],
            [side + 2.65, line],
          ],
        ],
        HUE.lit,
        0.045,
        { key: "needs", dash: [0.12, 0.09], cap: "butt" },
      ),
    ]),
    word(
      "openSaid",
      `${open} receptors open`,
      [COLUMN.x - 0.22, markAt(RECEPTORS.length - 1)[1] + 0.42],
      0.34,
      "left",
      open === 0 ? undefined : HUE.picked,
    ),
    word(
      "needsSaid",
      `${NEEDS} are enough to start`,
      [side, line - 0.4],
      0.28,
      "left",
    ),
    word(
      "needsToo",
      "the fiber's own signal",
      [side, line - 0.75],
      0.28,
      "left",
    ),
    ...(open <= NEEDS
      ? []
      : [
          word(
            "spareSaid",
            `${open - NEEDS} to spare`,
            [side, line + 0.2],
            0.28,
            "left",
          ),
        ]),
    word(
      "example",
      "The numbers are an example.",
      [COLUMN.x - 0.22, -3.2],
      0.25,
      "left",
    ),
  ];
}
interface Named {
  readonly key: string;
  readonly says: string;
  readonly at: Vec;
  readonly line?: readonly [Vec, Vec];
  readonly align?: "left" | "right";
  /** Written on the fiber, in dark ink. */
  readonly on?: true;
}
/** What is named at rest and as each thing first comes, on or beside it. */
function names(course: number): readonly Named[] {
  const at = Math.floor(course + 0.3);
  if (course > 5.1 && at === 5) {
    // The calcium comes past the word before its own is due.
    return [];
  }
  const crest = MIDDLE;
  const low = -1.72;
  return (
    [
      [
        {
          key: "end",
          says: "the nerve's end",
          at: [-7.3, 2.5],
          align: "left",
          line: [
            [-5.95, 2.44],
            [-5.45, 2.0],
          ],
        },
        {
          key: "vesicles",
          says: "vesicles of acetylcholine",
          at: [-1.35, 2.72],
          align: "left",
          line: [
            [-0.9, 2.62],
            [-1.24, 1.82],
          ],
        },
        {
          key: "receptor",
          says: "receptors",
          at: [crest, low],
          on: true,
          line: [
            [crest, low + 0.32],
            [crest + 0.08, -0.13],
          ],
        },
        {
          key: "fold",
          says: "a fold",
          at: [foldX(4), low],
          on: true,
          line: [
            [foldX(4), low + 0.32],
            [foldX(4), -DEEP],
          ],
        },
        {
          key: "fiber",
          says: "the muscle fiber",
          at: [MIDDLE, -2.6],
          on: true,
        },
      ],
      [
        {
          key: "calcium",
          says: "calcium",
          at: [-7.3, 1.85],
          align: "left",
          line: [
            [-6.62, 1.76],
            [foldX(0) - 0.36, GAP + 0.17],
          ],
        },
      ],
      [
        {
          key: "transmitter",
          says: "acetylcholine",
          at: [crest, low],
          on: true,
          line: [
            [crest, low + 0.32],
            [crest, 0.17],
          ],
        },
      ],
      [
        {
          key: "sodium",
          says: "sodium",
          at: [crest, low],
          on: true,
          line: [
            [crest, low + 0.32],
            [crest - 0.073, -0.49],
          ],
        },
      ],
      [
        {
          key: "own",
          says: "the fiber's own signal, both ways and down into it",
          at: [MIDDLE, -2.45],
          on: true,
        },
      ],
      [
        {
          key: "enzyme",
          says: "an enzyme breaks it down",
          at: [crest, low],
          on: true,
          line: [
            [foldX(3), low + 0.32],
            [foldX(3), -0.85],
          ],
        },
      ],
      [
        {
          key: "inFiber",
          says: "calcium, let out of it",
          at: [MIDDLE, -1.6],
          on: true,
        },
        {
          key: "store",
          says: "a store",
          at: [-6.2, -1.6],
          align: "left",
          on: true,
          line: [
            [-6.28, -1.52],
            [TUBULES[0] + 0.33, -1.3],
          ],
        },
      ],
    ] as readonly (readonly Named[])[]
  )[Math.min(COURSE_LAST, at)]!;
}

function atJunction(b: JunctionBuild): Element[] {
  const { course } = b;
  const near = eased(course, 0.02, 0.6);
  const bright = 1 - eased(course, 1.3, 1.7);
  const { whole, halves } = crossing(course);
  const own = ownSignal(course);
  const full = letGo(course) <= 0 || filledAgain(course) >= 0.5;
  const held: Vec[] = [
    ...RESERVE,
    ...(full ? FOLDS.map((k): Vec => [foldX(k), DOCK]) : []),
  ];
  const n = (END.length - 1) / 2;
  const light =
    near <= 0.02 || bright <= 0.05
      ? []
      : [
          END.slice(0, Math.floor(n) + 1),
          END.slice(Math.ceil(n)).toReversed(),
        ].map((l) => stretch(l, 0, near));
  const drawnIn = calciumInEnd(course);
  const drops = sodium(course);
  const loose = calciumInFiber(course);
  const pull = eased(course, 5.6, 6);
  const enzymes = FOLDS.flatMap((k): Dot[] =>
    [-0.26, -0.55, -0.85].map((y) => [foldX(k), y, 0.052]),
  );
  return [
    ...part("cleft", [
      facets(
        [
          [
            // Level at the top, and under the fiber at its sides, so that it
            // fills the trough to the membrane.
            [MIDDLE - 3.72, 0.36],
            [MIDDLE - 3.72, -0.05],
            [MIDDLE - 3, -DEEP],
            [MIDDLE + 3, -DEEP],
            [MIDDLE + 3.72, -0.05],
            [MIDDLE + 3.72, 0.36],
          ],
        ],
        HUE.cleft,
        { key: "between" },
      ),
    ]),
    ...part("wayDown", [
      facets(
        TUBULES.map((x) => [
          [x - TUBULE.wide, RIM],
          [x - TUBULE.wide, TUBULE.deep + 0.06],
          [x, TUBULE.deep],
          [x + TUBULE.wide, TUBULE.deep + 0.06],
          [x + TUBULE.wide, RIM],
        ]),
        HUE.cleft,
        { key: "insides" },
      ),
    ]),
    ...part("fiber", [
      facets(
        [[...MEMBRANE, [FIBER.to, FIBER.foot], [FIBER.from, FIBER.foot]]],
        HUE.fiberIn,
        { key: "body" },
      ),
      path(P.polyline(MEMBRANE), {
        key: "membrane",
        fill: null,
        stroke: HUE.fiber,
        width: 0.075,
        join: "round",
      }),
    ]),
    ...part("stores", [soft(STORES, HUE.store, { key: "sacs" })]),
    ...part("nerveEnd", [
      facets([END], HUE.axonIn, { key: "body" }),
      path(P.polyline(END), {
        key: "membrane",
        fill: null,
        stroke: HUE.axon,
        width: 0.09,
        join: "round",
      }),
    ]),
    ...part("vesicles", [
      dots(
        held.map(([x, y]) => [x, y, VESICLE] as const),
        HUE.vesicle,
        { key: "rims" },
      ),
      dots(
        held.map(([x, y]) => [x, y, VESICLE - 0.035] as const),
        HUE.vesicleIn,
        { key: "insides" },
      ),
    ]),
    ...part(
      "nerveSignal",
      light.length === 0
        ? []
        : [
            strokes(light, HUE.lit, 0.055, {
              key: "light",
              opacity: bright,
            }),
          ],
    ),
    ...part("enzyme", [dots(enzymes, HUE.enzyme, { key: "spots" })]),
    ...part("receptors", [
      soft(
        RECEPTORS.flatMap((r, i) => lobes(r, openAt(i, course))),
        HUE.receptor,
        { key: "lobes" },
      ),
    ]),
    ...part(
      "calcium",
      drawnIn.length === 0 ? [] : [dots(drawnIn, HUE.calcium, { key: "ions" })],
    ),
    ...part("acetylcholine", [
      dots(
        [
          ...held.flatMap((c) => inside(c).map(([x, y]): Dot => [x, y, 0.026])),
          ...whole,
        ],
        HUE.transmitter,
        { key: "molecules" },
      ),
      ...(halves.length === 0
        ? []
        : [dots(halves, HUE.transmitter, { key: "broken", opacity: 0.6 })]),
    ]),
    ...part(
      "sodium",
      drops.length === 0 ? [] : [dots(drops, HUE.sodium, { key: "ions" })],
    ),
    ...part(
      "fiberSignal",
      own.folds.length + own.out.length === 0
        ? []
        : [
            path(
              [...own.folds, ...own.out].flatMap((l) => P.polyline(l)),
              {
                key: "light",
                fill: null,
                stroke: HUE.lit,
                width: 0.1,
                join: "round",
                cap: "round",
              },
            ),
          ],
    ),
    ...part(
      "fiberCalcium",
      loose.length === 0 ? [] : [dots(loose, HUE.calcium, { key: "ions" })],
    ),
    ...part(
      "pull",
      pull <= 0.02
        ? []
        : [
            strokes(
              [-1, 1].flatMap((q) => {
                const from = q < 0 ? FIBER.from + 0.35 : FIBER.to - 0.35;
                const tip = from - q * 1.15 * pull;
                return [
                  [
                    [from, -2.88],
                    [tip, -2.88],
                  ],
                  [
                    [tip + q * 0.17, -2.77],
                    [tip, -2.88],
                  ],
                  [
                    [tip + q * 0.17, -2.99],
                    [tip, -2.88],
                  ],
                ] as Vec[][];
              }),
              HUE.fiber,
              0.07,
              { key: "arrows" },
            ),
            ...(pull < 0.9
              ? []
              : [
                  word(
                    "pullSaid",
                    "it pulls",
                    [MIDDLE, -2.98],
                    0.3,
                    "center",
                    HUE.said,
                  ),
                ]),
          ],
    ),
    ...names(course).flatMap((m) => [
      ...(m.line === undefined
        ? []
        : [
            strokes([m.line], m.on ? HUE.said : HUE.muted, 0.025, {
              key: `${m.key}Line`,
            }),
          ]),
      word(
        `${m.key}Said`,
        m.says,
        m.at,
        0.29,
        m.align ?? "center",
        m.on ? HUE.said : undefined,
      ),
    ]),
    ...margin(openReceptors(course)),
  ];
}

// ----- Beside a nerve cell ----------------------------------------------------------------------------------------

/** How many of a nerve cell's synapses must be active at once for it to fire: about 134 in the model, drawn as 130. */
export const TOGETHER = 130;
const GRID = { x: 1.05, y: 1.55, across: 13, step: 0.46 } as const;
const synapseAt = (i: number): Vec => [
  GRID.x + (i % GRID.across) * GRID.step,
  GRID.y - Math.floor(i / GRID.across) * GRID.step,
];
/** Where receptor `i` is beside them, from the bottom up. */
const besideAt = (i: number): Vec => [
  -6.85 + (i % ROW) * 0.72,
  -2.5 + Math.floor(i / ROW) * 0.79,
];
/** An axon's end, small: a round end on a short stalk. */
const smallEnd = ([x, y]: Vec): Vec[] => [
  [x - 0.03, y + 0.17],
  [x + 0.03, y + 0.17],
  [x + 0.05, y + 0.08],
  [x + 0.13, y + 0.02],
  [x + 0.11, y - 0.1],
  [x - 0.11, y - 0.1],
  [x - 0.13, y + 0.02],
  [x - 0.05, y + 0.08],
];
function beside(): Element[] {
  const ends = Array.from({ length: TOGETHER }, (_, i) => synapseAt(i));
  const all = RECEPTORS.map((_, i) => besideAt(i));
  const line = (besideAt(NEEDS - 1)[1] + besideAt(NEEDS)[1]) / 2;
  return [
    word(
      "onMuscle",
      "On a muscle fiber",
      [-7.1, 2.5],
      0.36,
      "left",
      HUE.picked,
    ),
    word(
      "onMuscleToo",
      "one signal is enough, with some to spare",
      [-7.1, 2.1],
      0.28,
      "left",
    ),
    ...part("margin", [
      soft(
        all.flatMap((c) => lobes(c, 1, 1.7)),
        HUE.receptor,
        { key: "open" },
      ),
      strokes(
        [
          [
            [-7.1, line],
            [-1.3, line],
          ],
        ],
        HUE.lit,
        0.05,
        { key: "needs", dash: [0.12, 0.09], cap: "butt" },
      ),
    ]),
    word("needsSaid", `${NEEDS} receptors`, [-3.75, line - 0.45], 0.28, "left"),
    word("needsToo", "are enough", [-3.75, line - 0.8], 0.28, "left"),
    word(
      "spareSaid",
      `${RECEPTORS.length - NEEDS} to spare`,
      [-3.75, line + 0.25],
      0.28,
      "left",
    ),
    word(
      "onNerve",
      "On a nerve cell",
      [GRID.x - 0.15, 2.5],
      0.36,
      "left",
      HUE.picked,
    ),
    word(
      "onNerveToo",
      `one signal is 1 of about ${TOGETHER} needed at once`,
      [GRID.x - 0.15, 2.1],
      0.28,
      "left",
    ),
    ...part("nerveEnds", [
      facets(ends.slice(1).map(smallEnd), HUE.axon, {
        key: "quiet",
        opacity: 0.65,
      }),
      facets([smallEnd(ends[0]!)], HUE.lit, { key: "active" }),
    ]),
    word(
      "example",
      "The receptors are an example. The nerve cell's number is from a model of one kind of human brain cell.",
      [-7.1, -3.2],
      0.25,
      "left",
    ),
  ];
}

// ----- The words --------------------------------------------------------------------------------------------------

function said(b: JunctionBuild): readonly [string, string] {
  if (b.shows === "margin") {
    return [
      "Why a nerve can be sure of a muscle",
      "Each signal to a muscle fiber makes it twitch. A nerve cell waits for many together.",
    ];
  }
  return (
    [
      [
        "A nerve's end on a muscle fiber",
        "They don't touch. The signal has to be carried over the gap.",
      ],
      [
        "The signal comes down the nerve",
        "It lets calcium into the nerve's end.",
      ],
      [
        "Vesicles let go of acetylcholine",
        "Calcium makes the ones at the edge open into the gap, and it spreads over.",
      ],
      [
        "Receptors open",
        "Two molecules of acetylcholine open each one, and sodium comes in.",
      ],
      [
        "The fiber starts a signal of its own",
        "It starts in the folds, and runs along the fiber and down into it.",
      ],
      [
        "The acetylcholine is broken down",
        "The receptors close. One signal gives one twitch, and the next can come.",
      ],
      [
        "The fiber pulls",
        "Its own signal lets calcium out of stores inside it, and that makes it pull.",
      ],
    ] as const
  )[Math.min(COURSE_LAST, Math.floor(b.course + 0.7))]!;
}
const words = (b: JunctionBuild): Element[] => {
  const [one, two] = said(b);
  return [
    word("title", one, [-7.45, 3.85], 0.44, "left"),
    word("titleToo", two, [-7.45, 3.35], 0.34, "left"),
  ];
};

export const drawJunction = (b: JunctionBuild): Element[] => [
  group(
    { key: "junction", trueColor: true, scaleWidth: true },
    lined(
      [...(b.shows === "margin" ? beside() : atJunction(b)), ...words(b)],
      b.outline,
      ["fiber", "nerveEnd", "margin", "nerveEnds"],
      ["body", "open"],
    ),
  ),
];
export const JUNCTION_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.4, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function junctionAnchors(b: JunctionBuild): Record<string, Vec> {
  const here = drawnKeys(drawJunction({ ...b, outline: undefined }));
  const spot = (key: string, [dot]: readonly Dot[]): Record<string, Vec> =>
    dot === undefined ? {} : { [key]: [dot[0], dot[1]] };
  const { whole, halves } = crossing(b.course);
  const own = ownSignal(b.course);
  const lit = [...own.out, ...own.folds][0]?.at(-1);
  const all: Record<string, Vec> =
    b.shows === "margin"
      ? { margin: add(besideAt(0), [0.09, 0]), nerveEnds: synapseAt(0) }
      : {
          nerveEnd: [MIDDLE - 3, 1.9],
          vesicles: RESERVE[0]!,
          // Over the gap while it crosses, and in a vesicle otherwise.
          acetylcholine: RESERVE[0]!,
          ...spot("acetylcholine", halves.length > 0 ? [] : whole),
          cleft: [foldX(0), -0.4],
          receptors: add(RECEPTORS[0]!, [-0.045, 0]),
          fiber: [MIDDLE, -2.75],
          wayDown: [TUBULES[1], -0.4],
          stores: [TUBULES[1] - 0.24, -1.2],
          enzyme: [foldX(0), -0.55],
          margin: add(markAt(0), [0.06, 0]),
          ...spot("calcium", calciumInEnd(b.course)),
          ...spot("sodium", sodium(b.course)),
          ...spot("fiberCalcium", calciumInFiber(b.course)),
          nerveSignal: END[0]!,
          ...(lit === undefined ? {} : { fiberSignal: lit }),
          pull: [FIBER.from + 0.4, -2.88],
        };
  return Object.fromEntries(Object.entries(all).filter(([k]) => here.has(k)));
}

const IN_SIGNAL = 'is drawn with "shows": "signal"';
const DRAWN: Readonly<Record<string, string>> = {
  nerveEnd: IN_SIGNAL,
  vesicles: IN_SIGNAL,
  acetylcholine: IN_SIGNAL,
  cleft: IN_SIGNAL,
  receptors: IN_SIGNAL,
  fiber: IN_SIGNAL,
  wayDown: IN_SIGNAL,
  stores: IN_SIGNAL,
  enzyme: IN_SIGNAL,
  nerveSignal: `${IN_SIGNAL} as the signal reaches the nerve's end, as at "course" 1`,
  calcium: `${IN_SIGNAL} as it comes into the nerve's end, as at "course" 1`,
  sodium: `${IN_SIGNAL} while receptors are open, as at "course" 3`,
  fiberSignal: `${IN_SIGNAL} as the fiber's own signal starts and runs, as at "course" 4`,
  fiberCalcium: `${IN_SIGNAL} once it is let out inside the fiber, as at "course" 6`,
  pull: `${IN_SIGNAL} as the fiber pulls, as at "course" 6`,
  nerveEnds: 'is drawn with "shows": "margin"',
};
const props = z.object({
  asset: z.string().optional(),
  /** "signal" one signal from the nerve's end to the fiber's pull; "margin" how much more it does than is needed, beside a nerve cell's synapse. */
  shows: z.enum(JUNCTION_VIEWS).default("signal"),
  /** 0 at rest, 1 calcium into the nerve's end, 2 acetylcholine let go, 3 receptors open, 4 the fiber's own signal, 5 acetylcholine broken down, 6 calcium inside the fiber, and it pulls. */
  course: z.number().default(3),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): JunctionBuild {
  if (p.course < 0 || p.course > COURSE_LAST) {
    throw new RenderError(
      `"course" goes from 0, at rest, to ${COURSE_LAST}, the fiber pulling, and not ${p.course}`,
      "course",
    );
  }
  return {
    shows: p.shows,
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const NeuromuscularJunction = component({
  describe:
    "How a nerve's signal crosses to a muscle fiber at the neuromuscular junction, from calcium in the nerve's end to the fiber's pull. It counts the receptors open against how many the fiber needs, and sets that beside a nerve cell's synapse.",
  props,
  presets: "asset",
  render: (p: Props) => drawJunction(buildOf(p)),
  anchors: (p: Props) => junctionAnchors(buildOf(p)),
  bounds: () => JUNCTION_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawJunction({ ...p, outline: undefined }));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
