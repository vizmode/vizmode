/**
 * How the gut talks to the brain (notebooks/assets.md, "Gut and brain"):
 * the ways between them on one person cut open from the side; the gut's
 * own nerves; a stretch and a hormone each followed the whole way up;
 * the hormones around a meal; what the brain sends down; where the
 * body's serotonin is and why it stays out of the brain; and what
 * microbes add, sorted by whether it was found in people.
 *
 * What is counted is counted from what is drawn: the vagus nerve's
 * fibers (`FIBERS`) and the body's serotonin (`SEROTONIN`) are one dot in
 * a hundred, and the signals on their way are dots along the drawn nerve.
 */

import { lined, part } from "./cell-draw.ts";
import {
  TAU,
  dots,
  facets,
  hoops,
  ribbon,
  soft,
  strokes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { eased } from "./photosynthesis.ts";
import { through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const GUT_VIEWS = [
  "ways",
  "wall",
  "stretch",
  "hormone",
  "meals",
  "down",
  "serotonin",
  "microbes",
] as const;
export type GutView = (typeof GUT_VIEWS)[number];
export const LAST: Readonly<Record<GutView, number>> = {
  ways: 3,
  wall: 3,
  stretch: 5,
  hormone: 4,
  meals: 2,
  down: 3,
  serotonin: 3,
  microbes: 2,
};
export interface GutBuild {
  readonly shows: GutView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- Colors and words -------------------------------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  skin: "#ecccb4",
  brain: "#dc9f9c",
  fold: "#b97573",
  stem: "#c9807e",
  cord: "#e6c98d",
  gut: "#d58a6c",
  gutDeep: "#b96a50",
  food: "#8a9a4a",
  vagus: "#c98a12",
  spinal: "#7b62ad",
  blood: "#b5434b",
  own: "#2f8460",
  hormone: "#3169a6",
  serotonin: "#a8407c",
  tissue: "#f3dccb",
  cell: "#e6ab98",
  cellEdge: "#b9705c",
  nucleus: "#a85f58",
  muscle: "#cf7d6d",
  muscleDeep: "#a9564b",
  inside: "#f7efe0",
  bath: "#d3e6ee",
  track: "#d9dde2",
  bar: "#5d6470",
  quiet: "#9aa4ae",
  microbe: "#5b8f4a",
  hunger: "#c8702a",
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
  size = 0.24,
  fill: string = HUE.said,
): Element[] =>
  says.map((s, i) =>
    word(`${key}${i}`, s, [x, y - i * size * 1.42], size, align, fill),
  );
/** Words on a pale ground, the same in both themes. */
const on = (
  key: string,
  says: readonly string[],
  at: Vec,
  align: "left" | "center" | "right" = "left",
  size = 0.24,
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
/** A circle, or an oval, as a loop. */
const round = (c: Vec, rx: number, ry = rx): Vec[] =>
  Array.from({ length: 48 }, (_, i) => [
    c[0] + rx * libm.cos((i * TAU) / 48),
    c[1] + ry * libm.sin((i * TAU) / 48),
  ]);
/** A line's length so far at each of its points. */
const lengths = (line: readonly Vec[]): number[] => {
  const all = [0];
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    all.push(all[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  return all;
};
/** The point so great a share of the way along a line. */
export function along(line: readonly Vec[], share: number): Vec {
  const all = lengths(line);
  const at = clamp(share) * all.at(-1)!;
  const i = Math.max(
    1,
    all.findIndex((d) => d >= at),
  );
  return between(
    line[i - 1]!,
    line[i]!,
    (at - all[i - 1]!) / (all[i]! - all[i - 1]! || 1),
  );
}
/** A cell of a lining, or anything else upright, with its corners rounded. */
const pillar = (
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  q = 0.1,
): Vec[] =>
  (
    [
      [x1 - q, y1 - q, 0],
      [x0 + q, y1 - q, 1],
      [x0 + q, y0 + q, 2],
      [x1 - q, y0 + q, 3],
    ] as const
  ).flatMap(([x, y, k]) =>
    Array.from({ length: 6 }, (_, i): Vec => {
      const a = ((k + i / 5) * TAU) / 4;
      return [x + q * libm.cos(a), y + q * libm.sin(a)];
    }),
  );
/** A line across that rises and falls a little, as nothing in a body is ruled straight. */
const uneven = (
  x0: number,
  x1: number,
  y: number,
  seed: number,
  high = 0.035,
): Vec[] =>
  Array.from({ length: 33 }, (_, i) => {
    const u = i / 32;
    return [
      lerp(x0, x1, u),
      y + high * (libm.sin(u * 7 + seed) + 0.6 * libm.sin(u * 13 + seed * 2.3)),
    ];
  });
/** What lies between two such lines. */
const strip = (
  x0: number,
  x1: number,
  [low, a]: readonly [number, number],
  [high, b]: readonly [number, number],
): Vec[] => [
  ...uneven(x0, x1, low, a),
  ...uneven(x0, x1, high, b).toReversed(),
];
/** A bar, on its track. */
const bar = (
  key: string,
  [x, y]: Vec,
  long: number,
  share: number,
  color: string,
  tall = 0.28,
): Element[] => [
  facets([box(x, y, x + long, y + tall)], HUE.track, {
    key: `${key}Track`,
    ...BEHIND,
  }),
  facets([box(x, y, x + long * share, y + tall)], color, {
    key: `${key}Bar`,
    ...BEHIND,
  }),
];

// ----- The person -------------------------------------------------------------------------------------------------

/** The middle of the head; all of the person is set about it. */
const O: Vec = [-5.35, 2.17];
const P = (p: Vec): Vec => [O[0] + p[0], O[1] + p[1]];
const at = (l: readonly Vec[]): Vec[] => l.map(P);

const BODY = through(
  at([
    [-0.02, 0.82],
    [0.36, 0.7],
    [0.56, 0.4],
    [0.59, 0.12],
    [0.6, 0.0],
    [0.76, -0.2],
    [0.64, -0.28],
    [0.65, -0.38],
    [0.6, -0.43],
    [0.62, -0.5],
    [0.58, -0.68],
    [0.4, -0.78],
    [0.22, -0.84],
    [0.18, -1.08],
    [0.38, -1.36],
    [0.78, -1.78],
    [0.96, -2.3],
    [0.95, -2.9],
    [1.0, -3.5],
    [1.0, -4.1],
    [0.92, -4.6],
    [0.5, -4.8],
    [-0.5, -4.8],
    [-0.92, -4.6],
    [-0.96, -4.2],
    [-0.82, -3.7],
    [-0.78, -3.2],
    [-0.9, -2.55],
    [-0.98, -2.0],
    [-0.86, -1.5],
    [-0.52, -1.12],
    [-0.5, -0.74],
    [-0.72, -0.34],
    [-0.8, 0.12],
    [-0.66, 0.54],
    [-0.36, 0.76],
  ]),
  6,
  true,
);
const CEREBRUM = through(
  at([
    [0.0, 0.68],
    [0.32, 0.56],
    [0.45, 0.32],
    [0.42, 0.1],
    [0.2, 0.04],
    [-0.05, 0.02],
    [-0.35, -0.04],
    [-0.6, 0.0],
    [-0.65, 0.24],
    [-0.52, 0.5],
    [-0.28, 0.64],
  ]),
  6,
  true,
);
const FOLDS: readonly (readonly Vec[])[] = [
  [
    [-0.45, 0.14],
    [-0.36, 0.26],
    [-0.44, 0.38],
  ],
  [
    [-0.2, 0.2],
    [-0.1, 0.34],
    [-0.18, 0.5],
  ],
  [
    [0.08, 0.18],
    [0.16, 0.32],
    [0.08, 0.48],
  ],
  [
    [0.28, 0.2],
    [0.34, 0.3],
    [0.28, 0.42],
  ],
].map((l) => at(l.map(([x, y]): Vec => [x!, y!])));
const LITTLE_BRAIN = round(P([-0.36, -0.2]), 0.22, 0.16);
const STEM = through(
  at([
    [-0.04, 0.06],
    [-0.08, -0.15],
    [-0.14, -0.36],
    [-0.2, -0.58],
  ]),
  8,
);
const CORD = through(
  at([
    [-0.2, -0.55],
    [-0.27, -0.95],
    [-0.46, -1.35],
    [-0.62, -1.85],
    [-0.62, -2.4],
    [-0.54, -2.95],
    [-0.52, -3.2],
  ]),
  8,
);
/** The brainstem's part where the vagus nerve ends. */
const ARRIVES = P([-0.12, -0.3]);
/** Up the vagus nerve, from the stomach to the brainstem. */
export const VAGUS = through(
  [
    P([0.3, -2.62]),
    P([0.08, -2.3]),
    P([-0.08, -1.9]),
    P([-0.08, -1.45]),
    P([-0.04, -1.0]),
    P([0.0, -0.62]),
    ARRIVES,
  ],
  12,
);
/** Its branches lower down. */
const TWIGS = [
  [P([0.08, -2.3]), P([0.02, -2.75]), P([-0.02, -3.2]), P([0.12, -3.55])],
  [P([0.02, -2.75]), P([0.2, -3.02]), P([0.36, -3.18])],
].map((l) => through(l, 8));
/** Where the bodies of its sensing cells lie, in the neck. */
const BODIES = along(VAGUS, 0.86);
const GULLET = through(
  at([
    [0.06, -0.8],
    [0.05, -1.2],
    [0.06, -1.7],
    [0.12, -2.15],
    [0.28, -2.4],
  ]),
  8,
);
/** The stomach's edge, `full` from 0, empty, to 1. */
const stomach = (full: number): Vec[] =>
  through(
    (
      [
        [0.24, -2.36, 0, 0],
        [0.44, -2.26, 0, 0.05],
        [0.66, -2.4, 0.1, 0.05],
        [0.7, -2.66, 0.14, 0],
        [0.54, -2.88, 0.1, -0.08],
        [0.28, -2.98, 0.02, -0.08],
        [0.02, -2.96, 0, -0.03],
        [0.02, -2.84, 0, -0.01],
        [0.24, -2.78, -0.02, 0],
        [0.32, -2.6, -0.06, 0],
      ] as const
    ).map(([x, y, dx, dy]) => P([x + dx * full, y + dy * full])),
    6,
    true,
  );
/** The small intestine, looped, and the large one around it. */
const SMALL = through(
  at([
    [0.02, -2.92],
    [-0.12, -3.1],
    [0.1, -3.26],
    [0.42, -3.2],
    [0.6, -3.34],
    [0.36, -3.46],
    [0.02, -3.42],
    [-0.1, -3.56],
    [0.14, -3.68],
    [0.46, -3.6],
    [0.6, -3.74],
    [0.38, -3.88],
    [0.06, -3.82],
    [-0.08, -3.96],
    [0.14, -4.06],
    [0.42, -4.04],
  ]),
  8,
);
const LARGE = through(
  at([
    [-0.26, -4.06],
    [-0.34, -3.8],
    [-0.36, -3.4],
    [-0.3, -3.12],
    [0.1, -3.08],
    [0.5, -3.06],
    [0.78, -3.12],
    [0.84, -3.45],
    [0.8, -3.9],
    [0.6, -4.22],
    [0.2, -4.26],
    [-0.1, -4.36],
    [-0.3, -4.6],
  ]),
  8,
);
/** From the gut's wall back to the cord, and up it. */
const TO_CORD = [
  [P([0.3, -2.9]), P([-0.1, -2.72]), P([-0.4, -2.6]), P([-0.61, -2.5])],
  [P([0.0, -3.42]), P([-0.25, -3.2]), P([-0.42, -3.05]), P([-0.55, -2.9])],
  [P([-0.3, -3.8]), P([-0.5, -3.65]), P([-0.56, -3.4]), P([-0.52, -3.15])],
].map((l) => through(l, 8));
const UP_CORD = [...CORD.toReversed(), ...STEM.toReversed()];
/** The blood's way: from the gut's wall by the heart to the brain. */
export const BLOOD = through(
  at([
    [0.5, -3.55],
    [0.24, -3.3],
    [0.3, -3.05],
    [0.5, -2.4],
    [0.52, -1.95],
    [0.34, -1.6],
    [0.18, -1.2],
    [0.16, -0.8],
    [0.18, -0.4],
    [0.16, 0.06],
    [0.2, 0.3],
  ]),
  10,
);

type Way = "own" | "vagus" | "spinal" | "blood";
interface Person {
  /** Which ways are plain, each 0 to 1. */
  readonly lit: Partial<Record<Way, number>>;
  /** How full the stomach is. */
  readonly full?: number;
  /** Dots on their way, by the way they go. */
  readonly going?: readonly Element[];
  /** How plain the glow is where signals arrive in the brain. */
  readonly felt?: number;
}
/** The middle of the head of the person drawn here. */
export const HEAD: Vec = O;
/** The person, cut open from the side, with the brain and the spinal cord. */
export const headAndCord = (felt = 0): Element[] => [
  group({ key: "person" }, [
    facets([BODY], HUE.skin, { key: "body", ...BEHIND }),
    facets([round(P([0.46, 0.0]), 0.035, 0.05)], INK, {
      key: "eye",
      ...BEHIND,
    }),
  ]),
  group({ key: "brain" }, [
    facets([LITTLE_BRAIN], HUE.stem, { key: "little", ...BEHIND }),
    facets([CEREBRUM], HUE.brain, { key: "cerebrum", ...BEHIND }),
    strokes(FOLDS, HUE.fold, 0.035, { key: "folds" }),
    ...(felt > 0.01
      ? [
          group({ key: "glow", opacity: felt }, [
            strokes([[...CEREBRUM, CEREBRUM[0]!]], "#f0b429", 0.09, {
              key: "light",
            }),
          ]),
        ]
      : []),
    facets([ribbon(STEM, (u) => lerp(0.12, 0.075, u))], HUE.stem, {
      key: "stem",
      ...BEHIND,
    }),
  ]),
  group({ key: "cord" }, [strokes([CORD], HUE.cord, 0.13, { key: "line" })]),
];
/** The person, with the ways between gut and brain. */
function person({ lit, full = 0, going = [], felt = 0 }: Person): Element[] {
  const inStomach = stomach(full);
  return [
    ...headAndCord(felt),
    group({ key: "gut" }, [
      strokes([GULLET], HUE.gut, 0.11, { key: "gullet" }),
      strokes([LARGE], HUE.gutDeep, 0.2, { key: "large" }),
      strokes([SMALL], HUE.gut, 0.12, { key: "small" }),
      facets([inStomach], HUE.gut, { key: "stomach", ...BEHIND }),
      ...(full > 0.02
        ? [
            facets(
              [
                inStomach.map(([x, y]): Vec => {
                  const [cx, cy] = P([0.46, -2.66]);
                  return [
                    cx + (x - cx) * 0.72 * Math.min(1, 0.4 + full),
                    Math.min(
                      cy + (y - cy) * 0.72 * Math.min(1, 0.4 + full),
                      cy + 0.12,
                    ),
                  ];
                }),
              ],
              HUE.food,
              { key: "food", ...BEHIND },
            ),
          ]
        : []),
    ]),
    ...part(
      "ownNerves",
      [
        strokes([SMALL], HUE.own, 0.035, { key: "net" }),
        strokes([[...inStomach, inStomach[0]!]], HUE.own, 0.035, {
          key: "stomachNet",
        }),
        strokes([LARGE], HUE.own, 0.035, { key: "largeNet" }),
      ],
      lit.own ?? 0,
    ),
    ...part(
      "vessel",
      [strokes([BLOOD], HUE.blood, 0.055, { key: "line" })],
      lit.blood ?? 0,
    ),
    ...part(
      "spinal",
      [
        strokes(TO_CORD, HUE.spinal, 0.05, { key: "nerves" }),
        strokes([UP_CORD], HUE.spinal, 0.05, { key: "up" }),
      ],
      lit.spinal ?? 0,
    ),
    ...part(
      "vagus",
      [
        strokes([VAGUS, ...TWIGS], HUE.vagus, 0.06, { key: "line" }),
        facets([round(BODIES, 0.075, 0.1)], HUE.vagus, {
          key: "bodies",
          ...BEHIND,
        }),
      ],
      lit.vagus ?? 0,
    ),
    ...going,
  ];
}
/** Signals on their way, dots along a line up to `front` of it. */
const signals = (
  key: string,
  line: readonly Vec[],
  front: number,
  color: string,
  { from = 0, apart = 0.09, r = 0.055 } = {},
): Element[] => {
  const all: [number, number, number][] = [];
  for (let s = front; s >= from - 1e-9 && s > 0; s -= apart) {
    all.push([...along(line, s), r]);
  }
  return all.length === 0
    ? []
    : [
        group({ key }, [
          dots(
            all.map(([x, y, q]) => [x, y, q + 0.03] as const),
            "#ffffff",
            { key: "halo", ...BEHIND },
          ),
          dots(all, color, { key: "dots", ...BEHIND }),
        ]),
      ];
};

// ----- The ways ---------------------------------------------------------------------------------------------------

/** Nerve cells in a person's gut wall, in millions: counted (Michel and others, 2022), and what a review gave before (Furness and others, 2014). */
export const COUNTED = 168;
export const GIVEN = [200, 600] as const;

export const WAYS_SAID = [
  "The gut has nerves of its own, and runs many of its movements with them.",
  "The vagus nerve joins it to the brainstem. Most of its fibers carry signals up.",
  "Other nerves go to the spinal cord, and up that way to the brain.",
  "And hormones from the gut's cells travel in the blood.",
];
const WAYS: readonly {
  readonly key: Way;
  readonly part: string;
  readonly head: string;
  readonly says: readonly string[];
}[] = [
  {
    key: "own",
    part: "ownWay",
    head: "Nerves of its own",
    says: [
      "About 168 million nerve cells in the wall of a person's gut (2022),",
      "about as many as in the spinal cord.",
    ],
  },
  {
    key: "vagus",
    part: "vagusWay",
    head: "The vagus nerve",
    says: [
      "It carries up how stretched the gut is, and what is in it. About three",
      "quarters of its fibers are for sensing, by a count in 8 people (2024).",
    ],
  },
  {
    key: "spinal",
    part: "spinalWay",
    head: "Nerves to the spinal cord",
    says: [
      "They carry up stretch as well, and harm. Pain from the gut is thought",
      "to go mostly this way.",
    ],
  },
  {
    key: "blood",
    part: "bloodWay",
    head: "The blood",
    says: [
      "It carries hormones let out before, during and after a meal. They take",
      "minutes, and some seem to need the vagus nerve as well.",
    ],
  },
];

function ways({ step: t }: GutBuild): Element[] {
  const lit = Object.fromEntries(WAYS.map((w, i) => [w.key, comes(t, i)]));
  return [
    ...person({ lit }),
    ...WAYS.flatMap((w, i) => {
      const y = 2.62 - i * 1.4;
      return part(
        w.part,
        [
          facets([round([-3.05, y + 0.1], 0.13)], HUE[w.key], {
            key: "mark",
            ...BEHIND,
          }),
          word("head", w.head, [-2.75, y], 0.32, "left"),
          ...small("says", w.says, [-2.75, y - 0.42], "left", 0.24),
        ],
        comes(t, i),
      );
    }),
    ...small("brainSaid", ["brain"], [-6.35, 2.75], "right"),
    ...small("cordSaid", ["spinal", "cord"], [-6.6, -0.05], "right"),
    ...small("gutSaid", ["gut"], [-6.65, -1.75], "right"),
    ...small(
      "note",
      [
        "One person, cut open from the side. The gut is simplified and the nerves are drawn far too thick.",
      ],
      [-7.45, -3.0],
      "left",
      0.24,
    ),
    ...titles("How the gut talks to the brain", WAYS_SAID[saidAt(t)]!),
  ];
}

// ----- The wall ---------------------------------------------------------------------------------------------------

export const WALL_SAID = [
  "In the wall of the small intestine lie two nets of nerve cells.",
  "Counted in 2022: about 168 million of them in a person's gut.",
  "A piece of a person's small intestine, out of the body, still squeezes by itself.",
  "With its nerves numbed the traveling squeezes stop. The muscle's own ripples go on.",
];
/** The wall's layers, from the inside of the gut out: each one's bottom. */
const LAYER = {
  x0: -7.45,
  x1: -2.7,
  lining: 1.55,
  loose: 0.62,
  ring: -0.55,
  net: -0.85,
  long: -1.85,
  skin: -2.05,
} as const;
/** The lining's folds, as the inside's edge. */
const VILLI: readonly Vec[] = Array.from({ length: 121 }, (_, i): Vec => {
  const u = i / 120;
  const s = libm.sin(u * 7 * TAU - TAU / 4);
  return [lerp(LAYER.x0, LAYER.x1, u), 2.28 + 0.52 * s * (1.3 - 0.3 * s * s)];
});
/** A net's clumps of nerve cells, along `y`. */
const clumps = (y: number, xs: readonly number[]): Element[] => [
  strokes(
    [
      through(
        [
          [LAYER.x0 + 0.05, y],
          ...xs.map((x, i): Vec => [x, y + 0.03 * (i % 2 === 0 ? 1 : -1)]),
          [LAYER.x1 - 0.05, y],
        ],
        8,
      ),
    ],
    HUE.own,
    0.05,
    { key: "fibers" },
  ),
  facets(
    xs.map((x) => round([x, y], 0.24, 0.115)),
    "#8cc3a5",
    { key: "clumps", ...BEHIND },
  ),
  dots(
    xs.flatMap((x) =>
      [-0.13, 0, 0.13].map(
        (d) => [x + d, y + 0.02 * (d === 0 ? 1 : -1), 0.05] as const,
      ),
    ),
    HUE.own,
    { key: "cells", ...BEHIND },
  ),
];
const seedOf = (y: number): number => y * 5;
const layer = (y0: number, y1: number): Vec[] =>
  strip(LAYER.x0, LAYER.x1, [y0, seedOf(y0)], [y1, seedOf(y1)]);

/** How far along the piece the traveling squeeze is, by the step. */
const squeezeAt = (t: number): number => lerp(0.12, 0.6, eased(t, 1.2, 2));
/** How strong the traveling squeeze is: none once the nerves are numbed. */
export const squeezing = (t: number): number =>
  eased(t, 1.1, 1.5) * (1 - eased(t, 2.15, 2.7));

function wall({ step: t }: GutBuild): Element[] {
  const [X0, X1, Y] = [1.6, 7.2, 1.3];
  const strong = squeezing(t);
  const half = (u: number): number => {
    const far = (u - squeezeAt(t)) / 0.075;
    return (
      0.5 - 0.05 * libm.sin(u * 11 * TAU) - 0.3 * strong * libm.exp(-far * far)
    );
  };
  const piece = Array.from({ length: 121 }, (_, i): Vec => [
    lerp(X0 + 0.15, X1 - 0.15, i / 120),
    Y,
  ]);
  /** The piece's edge, its ends cut across. */
  const tube = (wide: (u: number) => number): Vec[] => [
    ...piece.map(([x, y], i): Vec => [x, y + wide(i / 120)]),
    ...piece.map(([x, y], i): Vec => [x, y - wide(i / 120)]).toReversed(),
  ];
  /** The pull measured over time: the ripples, and on them the squeezes. */
  const trace = Array.from({ length: 241 }, (_, i): Vec => {
    const u = i / 240;
    const near = [0.22, 0.55, 0.86].map((c) => {
      const d = (u - c) / 0.045;
      return libm.exp(-d * d);
    });
    return [
      lerp(X0, X1, u),
      -1.45 +
        0.07 * libm.sin(u * 26 * TAU) +
        0.95 * strong * near.reduce((a, b) => a + b, 0),
    ];
  });
  const counts = comes(t, 1) * (1 - eased(t, 1.05, 1.4));
  const alone = eased(t, 1.35, 1.7);
  const LONG = 5.2;
  const share = (n: number): number => n / GIVEN[1];
  return [
    group({ key: "gutWall" }, [
      facets([box(LAYER.x0, LAYER.loose, LAYER.x1, 3.05)], HUE.inside, {
        key: "inside",
        ...BEHIND,
      }),
      facets(
        [
          [
            ...VILLI,
            ...uneven(
              LAYER.x0,
              LAYER.x1,
              LAYER.lining - 0.3,
              seedOf(LAYER.lining - 0.3),
            ).toReversed(),
          ],
        ],
        HUE.cell,
        { key: "lining", ...BEHIND },
      ),
      facets([layer(LAYER.loose, LAYER.lining - 0.3)], HUE.tissue, {
        key: "loose",
        ...BEHIND,
      }),
      facets([layer(LAYER.ring, LAYER.loose)], HUE.muscle, {
        key: "ring",
        ...BEHIND,
      }),
      dots(
        Array.from({ length: 4 * 17 }, (_, i) => {
          const [c, r] = [i % 17, Math.floor(i / 17)];
          return [
            LAYER.x0 + 0.18 + (c + (r % 2) * 0.5) * 0.273,
            LAYER.ring + 0.15 + r * 0.29,
            0.07,
          ] as const;
        }),
        HUE.muscleDeep,
        { key: "cut", ...BEHIND },
      ),
      facets([layer(LAYER.net, LAYER.ring)], HUE.tissue, {
        key: "gap",
        ...BEHIND,
      }),
      facets([layer(LAYER.long, LAYER.net)], HUE.muscle, {
        key: "long",
        ...BEHIND,
      }),
      lines(
        [0.2, 0.4, 0.6, 0.8].map((u) => {
          const y = lerp(LAYER.long, LAYER.net, u);
          return [
            [LAYER.x0 + 0.1, y],
            [LAYER.x1 - 0.1, y],
          ];
        }),
        0.05,
        { key: "grain", stroke: HUE.muscleDeep },
      ),
      facets([layer(LAYER.skin, LAYER.long)], HUE.cellEdge, {
        key: "skin",
        ...BEHIND,
      }),
    ]),
    group({ key: "innerNet" }, clumps(0.93, [-6.7, -5.3, -3.9])),
    group({ key: "outerNet" }, clumps(-0.7, [-7.0, -6.0, -5.0, -4.0, -3.1])),
    ...small("insideSaid", ["inside of", "the gut"], [-2.55, 2.75]),
    ...small("liningSaid", ["lining"], [-2.55, 1.75]),
    ...small("innerSaid", ["inner net"], [-2.55, 0.85], "left", 0.24, HUE.own),
    ...small("ringSaid", ["muscle around it"], [-2.55, 0.0]),
    ...small("outerSaid", ["outer net"], [-2.55, -0.78], "left", 0.24, HUE.own),
    ...small("longSaid", ["muscle along it"], [-2.55, -1.45]),
    ...part(
      "nets",
      small(
        "netsWord",
        [
          "The nerve cells lie in many thousands",
          "of small clumps, joined by fibers.",
          "The outer net runs from the upper",
          "esophagus to the far end of the gut.",
          "The inner one is in the intestines,",
          "and not in the stomach.",
        ],
        [X0, 1.6],
        "left",
        0.24,
      ),
      1 - eased(t, 0, 0.4),
    ),
    ...part(
      "count",
      [
        ...small(
          "countWord",
          ["Nerve cells in a person's gut"],
          [X0, 2.6],
          "left",
          0.3,
        ),
        ...small(
          "newWord",
          ["counted in samples, 2022"],
          [X0, 1.95],
          "left",
          0.24,
        ),
        ...bar("counted", [X0, 1.45], LONG, share(COUNTED), HUE.own),
        ...small(
          "newNumber",
          ["168 million"],
          [X0 + LONG * share(COUNTED) + 0.15, 1.5],
          "left",
          0.24,
          INK,
        ),
        ...small(
          "oldWord",
          ["given in a review, 2014"],
          [X0, 0.75],
          "left",
          0.24,
        ),
        ...bar("given", [X0, 0.25], LONG, 1, HUE.quiet),
        facets([box(X0, 0.25, X0 + LONG * share(GIVEN[0]), 0.53)], HUE.track, {
          key: "below",
          ...BEHIND,
        }),
        ...small(
          "oldNumber",
          ["200 to 600 million"],
          [X0 + LONG * share(400), 0.3],
          "center",
          0.24,
          INK,
        ),
        ...small(
          "howWord",
          [
            "How many lie in a square centimeter, times",
            "the gut's size, taken from other studies.",
            "It comes to about as many as in the spinal",
            "cord. In a mouse's gut it was 2.6 million.",
          ],
          [X0, -0.45],
          "left",
          0.24,
        ),
      ],
      counts,
    ),
    ...part(
      "piece",
      [
        facets([box(X0 - 0.1, Y - 0.9, X1 + 0.1, Y + 0.9)], HUE.bath, {
          key: "bath",
          ...BEHIND,
        }),
        facets([tube(half)], HUE.muscle, { key: "tube", ...BEHIND }),
        facets([tube((u) => half(u) * 0.55)], HUE.inside, {
          key: "bore",
          ...BEHIND,
        }),
        ...small(
          "pieceWord",
          [
            t > 2.15
              ? "the same piece, its nerves numbed"
              : "a piece of intestine in a bath",
          ],
          [X0 - 0.1, Y + 1.1],
          "left",
          0.24,
        ),
        lines([trace], 0.04, { key: "trace", stroke: HUE.bar }),
        ...small(
          "traceWord",
          ["how hard it squeezes, over time"],
          [X0 - 0.1, -0.05],
          "left",
          0.24,
        ),
      ],
      alone,
    ),
    ...small(
      "note",
      saidAt(t) < 2
        ? [
            "The wall is cut along the gut's length, and the nets are drawn too large and too few.",
          ]
        : [
            "14 pieces, 7 to 30 cm long, from people having operations on the bowel (2015). The large squeezes showed in 5 of",
            "them, going about 1 mm a second. The trace is drawn from the description, and isn't a recording.",
          ],
      [-7.45, -2.72],
      "left",
      0.24,
    ),
    ...titles("The gut has nerves of its own", WALL_SAID[saidAt(t)]!),
  ];
}

// ----- A stretch, the whole way up --------------------------------------------------------------------------------

export const STRETCH_SAID = [
  "Endings of the vagus nerve lie between the muscle layers of the stomach's wall.",
  "Food fills the stomach and stretches its wall, and the endings with it.",
  "Stretched, the endings send more signals.",
  "The signals go up the vagus nerve, past the bodies of its cells in the neck.",
  "They reach the brainstem, where the nerve ends.",
  "Other nerve cells take the news on into the brain, and a person can feel full.",
];
/** How stretched the stomach is, how far up the signals are, and how much of the brain has the news. */
export const stretched = (t: number): number => eased(t, 0.2, 1);
export const upTo = (t: number): number =>
  t <= 2
    ? 0.16 * eased(t, 1.3, 2)
    : t <= 3
      ? lerp(0.16, 0.86, eased(t, 2.1, 3))
      : lerp(0.86, 1, eased(t, 3.1, 4));
/** The signals an ending sends in one stretch of time: more, the more it is stretched. */
export const firing = (t: number): number =>
  Math.round(lerp(3, 15, eased(t, 1.2, 2)));

/** The lens beside the person: a box, and lines to it from what it enlarges. */
const LENS = { x0: -3.55, x1: 0.4, y0: -0.6, y1: 3.0 } as const;
const callout = (
  from: Vec,
  r: number,
  x: number,
  ys: readonly [number, number],
): Element[] => [
  hoops([[...from, r]], HUE.bar, 0.035, { key: "ring" }),
  lines(
    [
      [
        [from[0] + r * 0.5, from[1] + r * 0.87],
        [x, ys[1]],
      ],
      [
        [from[0] + r * 0.5, from[1] - r * 0.87],
        [x, ys[0]],
      ],
    ],
    0.03,
    { key: "sides", stroke: HUE.bar },
  ),
];

function stretch({ step: t }: GutBuild): Element[] {
  const s = stretched(t);
  const { x0, x1, y0, y1 } = LENS;
  /** The layers thin as they stretch: the lining, two of muscle, and the gap the ending lies in. */
  const [skin, thick, gap] = [
    lerp(0.4, 0.28, s),
    lerp(0.98, 0.68, s),
    lerp(0.2, 0.15, s),
  ];
  const mid = 1.0;
  const top = mid + gap + thick;
  const low = mid - gap - thick;
  /** The cells of the muscle lengthen and lie flatter. */
  const long = lerp(0.62, 1.0, s);
  const spindles = (from: number, to: number, seed: number): Vec[][] => {
    const rows = 4;
    const all: Vec[][] = [];
    for (let r = 0; r < rows; r++) {
      const y = lerp(from, to, (r + 0.5) / rows);
      for (let c = -4; c <= 4; c++) {
        const x = (x0 + x1) / 2 + (c + ((r + seed) % 2) * 0.5) * long * 1.12;
        const w = Math.min(long / 2, x - x0 - 0.05, x1 - 0.05 - x);
        if (w > long * 0.12) {
          all.push(round([x, y], w, 0.085 * lerp(1.15, 0.8, s)));
        }
      }
    }
    return all;
  };
  const wide = lerp(1.0, 1.65, s);
  const cx = (x0 + x1) / 2;
  const n = firing(t);
  const [px0, px1, py] = [x0, x1, -1.95];
  const up = upTo(t);
  return [
    ...person({
      lit: { vagus: 1 },
      full: s,
      felt: eased(t, 4.2, 5),
      going: signals("signal", VAGUS, up, HUE.vagus, { apart: 0.07 }),
    }),
    group({ key: "closeUp" }, [
      ...callout(P([0.32, -2.64]), 0.17, x0, [y0, y1]),
      facets([box(x0, y0, x1, y1)], HUE.tissue, { key: "tissue", ...BEHIND }),
      facets([box(x0, top + skin, x1, y1)], HUE.inside, {
        key: "inside",
        ...BEHIND,
      }),
      facets([strip(x0, x1, [top, 1], [top + skin, 3])], HUE.cell, {
        key: "lining",
        ...BEHIND,
      }),
      ...part(
        "food",
        [
          dots(
            Array.from(
              { length: 8 },
              (_, i) =>
                [
                  x0 + 0.3 + i * 0.48,
                  2.55 + 0.15 * libm.sin(i * 2.3),
                  0.12,
                ] as const,
            ),
            HUE.food,
            { key: "bits", ...BEHIND },
          ),
        ],
        eased(t, 0.6, 1),
      ),
      facets(
        [
          strip(x0, x1, [mid + gap, 2], [top, 1]),
          strip(x0, x1, [low, 4], [mid - gap, 5]),
        ],
        HUE.muscle,
        { key: "muscle", ...BEHIND },
      ),
      facets(
        [
          ...spindles(mid + gap + 0.03, top - 0.03, 0),
          ...spindles(low + 0.03, mid - gap - 0.03, 1),
        ],
        HUE.muscleDeep,
        { key: "spindles", ...BEHIND },
      ),
    ]),
    group({ key: "ending" }, [
      strokes(
        [
          [
            [cx - wide, mid],
            [cx, mid],
            [cx + wide, mid],
          ],
          ...[-0.75, -0.35, 0.35, 0.75].map((u, i): Vec[] => [
            [cx + (u - 0.12 * Math.sign(u)) * wide, mid],
            [cx + u * wide, mid + 0.1 * (i % 2 === 0 ? 1 : -1)],
            [
              cx + (u + 0.16 * Math.sign(u)) * wide,
              mid + 0.11 * (i % 2 === 0 ? 1 : -1),
            ],
          ]),
        ],
        HUE.vagus,
        0.085,
        { key: "branches" },
      ),
    ]),
    ...small("liningSaid", ["lining"], [x1 + 0.1, top + skin / 2 - 0.08]),
    ...small(
      "muscleSaid",
      ["muscle"],
      [x1 + 0.1, (mid + gap + top) / 2 - 0.08],
    ),
    ...small(
      "endingSaid",
      ["nerve ending"],
      [x1 + 0.1, mid - 0.08],
      "left",
      0.24,
      HUE.vagus,
    ),
    ...small("deepSaid", ["muscle"], [x1 + 0.1, (mid - gap + low) / 2 - 0.08]),
    group({ key: "pulses" }, [
      lines(
        [
          [
            [px0, py],
            [px1, py],
          ],
        ],
        0.03,
        { key: "base", stroke: HUE.quiet },
      ),
      lines(
        Array.from({ length: n }, (_, i): Vec[] => {
          const x = lerp(px0, px1, (i + 0.5) / n);
          return [
            [x, py],
            [x, py + 0.55],
          ];
        }),
        0.05,
        { key: "ticks", stroke: HUE.vagus },
      ),
    ]),
    ...small(
      "pulsesSaid",
      ["signals from the ending, one line for each"],
      [px0, -1.1],
    ),
    ...part(
      "evidence",
      [
        word("head0", "In people", [2.35, 2.7], 0.3, "left"),
        ...small(
          "people",
          [
            "18 people had a balloon filled with",
            "water in the stomach. Activity in",
            "several parts of the brain changed",
            "as it filled and emptied (2008).",
          ],
          [2.35, 2.27],
          "left",
          0.24,
        ),
        word("head1", "In mice", [2.35, 0.6], 0.3, "left"),
        ...small(
          "mice",
          [
            "Some cells of the vagus nerve answer",
            "to stretch of the stomach, and others",
            "to food in the gut. Nearly all have the",
            "slow kind of fiber (2016).",
          ],
          [2.35, 0.17],
          "left",
          0.24,
        ),
        word("head2", "Not known here", [2.35, -1.5], 0.3, "left"),
        ...small(
          "open",
          [
            "How long one signal takes in a person:",
            "none of the studies used here timed it.",
          ],
          [2.35, -1.93],
          "left",
          0.24,
        ),
      ],
      comes(t, 5),
    ),
    ...small(
      "note",
      [
        "That such cells answer to stretch was seen in mice. The number of signals shows the idea, and isn't a recording.",
      ],
      [-7.45, -2.95],
      "left",
      0.24,
    ),
    ...titles("One stretch, all the way up", STRETCH_SAID[saidAt(t)]!),
  ];
}

// ----- A hormone, the whole way up --------------------------------------------------------------------------------

export const HORMONE_SAID = [
  "Here and there in the lining of the small intestine is a cell that senses food.",
  "After a meal, fat and protein reach it.",
  "It lets out a hormone, cholecystokinin (CCK), into the tissue behind it.",
  "Some gets into the blood. In rats, some also acts on the vagus nerve close by.",
  "So the news goes up two ways: in the blood, and along the nerve.",
];
/** People's blood before and after a meal, in trillionths of a mole a liter (Liddle and others, 1985). */
export const CCK = { before: 1, after: 6 } as const;
/** The grains of hormone drawn, and how many take each way. */
export const GRAINS = { blood: 8, nerve: 6 } as const;
const CELL = { wide: 0.72, low: 0.75, high: 2.05 } as const;
const VESSEL_Y = -1.6;
const NERVE_Y = -0.42;

function hormone({ step: t }: GutBuild): Element[] {
  const [x0, x1, y0, y1] = [-3.55, 1.13, -2.2, 3.0];
  const cells = Array.from({ length: 6 }, (_, i) => x0 + 0.54 + i * CELL.wide);
  const gx = cells[3]!;
  const fed = eased(t, 0.3, 1);
  const out = eased(t, 1.25, 2);
  const on3 = eased(t, 2.2, 3);
  const up = eased(t, 3.1, 4);
  const inCell = (i: number): Vec => [
    gx + ((i % 4) - 1.5) * 0.13,
    CELL.low + 0.16 + Math.floor(i / 4) * 0.13,
  ];
  const total = GRAINS.blood + GRAINS.nerve;
  const grains = Array.from(
    { length: total },
    (_, i): [number, number, number] => {
      const free: Vec = [
        gx + ((i % 5) - 2) * 0.24 + 0.05 * libm.sin(i * 2.1),
        0.42 - Math.floor(i / 5) * 0.2,
      ];
      const toBlood = i % 7 < 4;
      const k = toBlood
        ? Math.floor(i / 7) * 4 + (i % 7)
        : Math.floor(i / 7) * 3 + (i % 7) - 4;
      const goal: Vec = toBlood
        ? [x0 + 0.55 + k * 0.5, VESSEL_Y + 0.08 * (k % 2 === 0 ? 1 : -1)]
        : [gx - 0.95 + k * 0.36, NERVE_Y + 0.2];
      const p = between(between(inCell(i), free, out), goal, on3);
      return [p[0], p[1], 0.06];
    },
  );
  return [
    ...person({
      lit: { vagus: 1, blood: 1 },
      full: 0.6 * fed,
      felt: eased(t, 3.6, 4),
      going: [
        ...signals("inBlood", BLOOD, up, HUE.hormone, { apart: 0.08 }),
        ...signals(
          "signal",
          [...TWIGS[0]!.toReversed(), ...VAGUS.slice(12)],
          up,
          HUE.vagus,
          { apart: 0.08 },
        ),
      ],
    }),
    group({ key: "closeUp" }, [
      ...callout(P([0.42, -3.52]), 0.17, x0, [y0, y1]),
      facets([box(x0, y0, x1, y1)], HUE.tissue, { key: "tissue", ...BEHIND }),
      facets([box(x0, CELL.high, x1, y1)], HUE.inside, {
        key: "inside",
        ...BEHIND,
      }),
      facets(
        cells
          .filter((x) => x !== gx)
          .map((x) =>
            pillar(
              x - CELL.wide / 2 + 0.02,
              CELL.low,
              x + CELL.wide / 2 - 0.02,
              CELL.high + 0.04,
              0.13,
            ),
          ),
        HUE.cell,
        { key: "cells", ...BEHIND },
      ),
      dots(
        cells
          .filter((x) => x !== gx)
          .map((x) => [x, CELL.low + 0.42, 0.15] as const),
        HUE.nucleus,
        { key: "nuclei", ...BEHIND },
      ),
    ]),
    group({ key: "sensor" }, [
      soft(
        [
          [
            [gx - 0.1, CELL.high + 0.03],
            [gx + 0.1, CELL.high + 0.03],
            [gx + 0.17, CELL.high - 0.35],
            [gx + 0.33, CELL.low + 0.5],
            [gx + 0.32, CELL.low + 0.08],
            [gx, CELL.low - 0.02],
            [gx - 0.32, CELL.low + 0.08],
            [gx - 0.33, CELL.low + 0.5],
            [gx - 0.17, CELL.high - 0.35],
          ],
        ],
        "#a9c6e3",
        { key: "shape", ...BEHIND },
      ),
      dots([[gx, CELL.low + 0.8, 0.11]], "#4d76a5", {
        key: "nucleus",
        ...BEHIND,
      }),
    ]),
    group({ key: "nerveEnding" }, [
      strokes(
        [
          [
            [x0 + 0.05, NERVE_Y - 0.3],
            [x0 + 0.9, NERVE_Y - 0.2],
            [gx - 1.0, NERVE_Y],
            [gx, NERVE_Y],
            [gx + 0.95, NERVE_Y + 0.03],
          ],
        ],
        HUE.vagus,
        0.1,
        { key: "line" },
      ),
    ]),
    group({ key: "capillary" }, [
      facets(
        [strip(x0, x1, [VESSEL_Y - 0.3, 1], [VESSEL_Y + 0.3, 1.4])],
        HUE.blood,
        {
          key: "wall",
          ...BEHIND,
        },
      ),
      facets(
        [strip(x0, x1, [VESSEL_Y - 0.23, 1], [VESSEL_Y + 0.23, 1.4])],
        "#f0b9b4",
        {
          key: "blood",
          ...BEHIND,
        },
      ),
    ]),
    ...part(
      "food",
      [
        dots(
          Array.from(
            { length: 9 },
            (_, i) =>
              [
                x0 + 0.45 + i * 0.47,
                lerp(3.35, 2.42 + 0.14 * libm.sin(i * 2.3), fed),
                0.11,
              ] as const,
          ).filter(([, y]) => y < 2.86),
          HUE.food,
          { key: "bits", ...BEHIND },
        ),
      ],
      1,
    ).filter(() => fed > 0.6),
    group({ key: "grains" }, [
      dots(grains, HUE.hormone, { key: "dots", ...BEHIND }),
    ]),
    ...on(
      "foodSaid",
      [fed > 0.6 ? "food" : "inside of the gut"],
      [x0 + 0.12, 2.72],
    ),
    ...on("nerveSaid", ["vagus nerve"], [x0 + 0.12, -0.98]),
    ...on(
      "bloodSaid",
      ["a small blood vessel"],
      [x0 + 0.12, -2.13],
      "left",
      0.24,
    ),
    ...part(
      "evidence",
      [
        word("head0", "In people's blood", [1.6, 2.7], 0.3, "left"),
        ...small(
          "beforeWord",
          ["CCK before a meal: 1"],
          [1.6, 2.22],
          "left",
          0.24,
        ),
        ...bar("before", [1.6, 1.8], 5.4, CCK.before / 6, HUE.hormone),
        ...small(
          "afterWord",
          ["within 15 minutes of one: 6"],
          [1.6, 1.42],
          "left",
          0.24,
        ),
        ...bar("after", [1.6, 1.0], 5.4, CCK.after / 6, HUE.hormone),
        ...small(
          "howLong",
          [
            "In trillionths of a mole a liter (1985).",
            "Half of it is gone in about 4 minutes (1990).",
          ],
          [1.6, 0.6],
          "left",
          0.24,
        ),
        word("head1", "In mice, a faster way", [1.6, -0.45], 0.3, "left"),
        ...small(
          "mice",
          [
            "Some such cells touch the nerve. Grown",
            "together, the nerve cell answered within",
            "60 to 800 thousandths of a second (2018).",
            "In people this hasn't been shown at work.",
          ],
          [1.6, -0.88],
          "left",
          0.24,
        ),
      ],
      comes(t, 4),
    ),
    ...small(
      "note",
      [
        "CCK is one of many such hormones. The grains stand for very many, and the way through the heart is simplified.",
      ],
      [-7.45, -2.95],
      "left",
      0.24,
    ),
    ...titles("One hormone, all the way up", HORMONE_SAID[saidAt(t)]!),
  ];
}

// ----- Around a meal ----------------------------------------------------------------------------------------------

export const MEALS_SAID = [
  "Just before a meal, one hormone from the stomach is up: ghrelin.",
  "After it, ghrelin falls and others rise, CCK among them.",
  "With the vagus nerve cut, two such hormones no longer changed how much people ate.",
];
/** How much was eaten with a hormone given, beside without it: less, the same or more. No amounts are drawn. */
export const PLATES = [
  { key: "glp", hormone: "GLP-1", whole: "less", cut: "same" },
  { key: "ghrelin", hormone: "ghrelin", whole: "more", cut: "same" },
] as const;
const HELPING = { less: 0.62, same: 0.8, more: 0.98 } as const;

function meals({ step: t }: GutBuild): Element[] {
  const e = eased(t, 0.25, 1);
  const LONG = 4.6;
  const X = -3.5;
  const plate = (c: Vec, how: keyof typeof HELPING): Element[] => {
    const r = 0.56;
    return [
      facets([round(c, r)], "#eef0f3", { key: "dish", ...BEHIND }),
      hoops([[...c, r * 0.76]], "#c5cad2", 0.03, { key: "rim" }),
      facets([round(c, r * 0.76 * HELPING[how])], HUE.food, {
        key: "eaten",
        ...BEHIND,
      }),
    ];
  };
  /** Each hormone's own dots in the blood: plain while it is up. */
  const grains = (
    key: string,
    from: number,
    color: string,
    plain: number,
  ): Element[] =>
    part(
      key,
      [
        dots(
          Array.from(
            { length: 7 },
            (_, i) => [...along(BLOOD, from + i * 0.1), 0.055] as const,
          ),
          color,
          { key: "dots", ...BEHIND },
        ),
      ],
      plain,
    );
  const [cutA, cutB] = [along(VAGUS, 0.36), along(VAGUS, 0.42)];
  return [
    ...person({
      lit: { blood: 1, vagus: comes(t, 2) },
      full: 0.9 * e,
      going: [
        ...grains("ghrelinGoing", 0.3, HUE.hunger, 1 - eased(t, 0.3, 0.6)),
        ...grains("cckGoing", 0.05, HUE.hormone, eased(t, 0.6, 1)),
        ...part(
          "cutHere",
          [
            lines([[cutA, cutB]], 0.13, { key: "gone", stroke: HUE.skin }),
            lines(
              [cutA, cutB].map(([x, y]): Vec[] => [
                [x - 0.12, y - 0.02],
                [x + 0.12, y + 0.02],
              ]),
              0.045,
              { key: "ends", stroke: INK },
            ),
          ],
          comes(t, 2),
        ),
      ],
    }),
    group({ key: "hunger" }, [
      word("head", "Ghrelin, from the stomach", [X, 2.65], 0.3, "left"),
      ...bar("ghrelin", [X, 2.08], LONG, lerp(1, 0.52, e), HUE.hunger, 0.34),
      ...small(
        "says",
        [
          "It nearly doubles just before a meal,",
          "and is at its lowest within an hour",
          "after (10 people, 2001).",
        ],
        [X, 1.7],
        "left",
        0.24,
      ),
    ]),
    group({ key: "fullness" }, [
      word("head", "CCK, from the small intestine", [X, 0.35], 0.3, "left"),
      ...bar(
        "cck",
        [X, -0.22],
        LONG,
        lerp(CCK.before, CCK.after, e) / 6,
        HUE.hormone,
        0.34,
      ),
      ...small(
        "says",
        [
          "Within 15 minutes of a meal there is",
          "six times as much (1985). Given it,",
          "with a balloon in the stomach too,",
          "16 people ate less (2003).",
        ],
        [X, -0.6],
        "left",
        0.24,
      ),
    ]),
    ...part(
      "cutNerve",
      [
        word("head", "Given a hormone, people ate", [2.35, 2.65], 0.3, "left"),
        ...small(
          "whole",
          ["vagus nerve", "whole"],
          [4.6, 2.12],
          "center",
          0.24,
        ),
        ...small("cut", ["vagus nerve", "cut"], [6.55, 2.12], "center", 0.24),
        ...PLATES.flatMap((p, i) => {
          const y = 0.9 - i * 1.9;
          return [
            word(p.key, p.hormone, [2.35, y - 0.1], 0.24, "left"),
            group({ key: `${p.key}Whole` }, plate([4.6, y], p.whole)),
            group({ key: `${p.key}Cut` }, plate([6.55, y], p.cut)),
            ...small(
              `${p.key}WholeSaid`,
              [p.whole],
              [4.6, y - 0.87],
              "center",
              0.24,
            ),
            ...small(
              `${p.key}CutSaid`,
              ["no change"],
              [6.55, y - 0.87],
              "center",
              0.24,
            ),
          ];
        }),
      ],
      comes(t, 2),
    ),
    ...small(
      "note",
      saidAt(t) < 2
        ? [
            "Each bar is filled against that hormone's own highest, so don't compare one with the other.",
          ]
        : [
            "GLP-1, from the intestine: 20 people whose nerve had been cut in an operation, and 10 without (2013). Ghrelin: 7 with it",
            "cut (2005); that it makes others eat more is from earlier studies. The plates don't show how much more or less.",
          ],
      [-7.45, -2.9],
      "left",
      0.24,
    ),
    ...titles("Hormones around a meal", MEALS_SAID[saidAt(t)]!),
  ];
}

// ----- And down again ---------------------------------------------------------------------------------------------

/** The vagus nerve's fibers in the neck, in every hundred (Kronsteiner and others, 2024: eight people, both sides). */
export const FIBERS = { up: 73, down: 13, other: 14 } as const;
export const DOWN_SAID = [
  "Most of the vagus nerve's fibers carry signals up. Few carry them down.",
  "Talking about food was enough to make people's stomachs let out more acid.",
  "Food chewed and spat out does it too, but hardly once the vagus nerve is cut.",
  "And a stressful task made the large intestine squeeze more.",
];
/** Acid in thousandths of a mole an hour (Feldman and Richardson, 1986), and what was left of the answer to chewing (Thirlby and Feldman, 1985). */
export const ACID = { before: 4, after: 13, left: 0.02 } as const;

function down({ step: t }: GutBuild): Element[] {
  const kind = (i: number): "up" | "down" | "other" =>
    i < FIBERS.up ? "up" : i < FIBERS.up + FIBERS.down ? "down" : "other";
  const all = Array.from({ length: 100 }, (_, i) => ({
    kind: kind(i),
    dot: [
      -3.35 + (i % 10) * 0.33,
      2.5 - Math.floor(i / 10) * 0.33,
      0.125,
    ] as const,
  }));
  const of = (k: string) => all.filter((f) => f.kind === k).map((f) => f.dot);
  const X = 1.3;
  const LONG = 5.2;
  // An order fades in at the brain and out at the stomach, so none jumps.
  const going = [0.92, 0.25, 0.59]
    .map((s) => {
      const u = (s + 0.29 * t) % 1;
      const r = 0.06 * clamp(12 * Math.min(u, 1 - u));
      return [...along(VAGUS, 1 - u * 0.95), r] as const;
    })
    .filter(([, , r]) => r > 0.005);
  const row = (
    key: string,
    n: number,
    y: number,
    head: string,
    els: readonly Element[],
  ): Element[] =>
    part(key, [word("head", head, [X, y], 0.24, "left"), ...els], comes(t, n));
  return [
    ...person({
      lit: { vagus: 1 },
      going: part(
        "order",
        [
          dots(
            going.map(([x, y, r]) => [x, y, r * 1.5] as const),
            "#ffffff",
            { key: "halo", ...BEHIND },
          ),
          dots(going, HUE.hormone, { key: "dots", ...BEHIND }),
        ],
        comes(t, 1),
      ),
    }),
    group({ key: "fibers" }, [
      dots(of("up"), HUE.vagus, { key: "up", ...BEHIND }),
      dots(of("down"), HUE.hormone, { key: "down", ...BEHIND }),
      dots(of("other"), HUE.quiet, { key: "other", ...BEHIND }),
    ]),
    ...small(
      "upSaid",
      ["73 carry signals up"],
      [-3.45, -1.05],
      "left",
      0.24,
      HUE.vagus,
    ),
    ...small(
      "downSaid",
      ["13 carry them down"],
      [-3.45, -1.42],
      "left",
      0.24,
      HUE.hormone,
    ),
    ...small(
      "otherSaid",
      ["14 belong to other nerves", "that share the way"],
      [-3.45, -1.79],
      "left",
      0.24,
      HUE.quiet,
    ),
    ...row("thought", 1, 2.6, "Half an hour of talk about food", [
      ...bar("before", [X, 2.05], LONG, ACID.before / 13, HUE.quiet),
      ...small(
        "beforeWord",
        ["before: 4"],
        [X + 0.12, 2.11],
        "left",
        0.24,
        INK,
      ),
      ...bar("after", [X, 1.65], LONG, ACID.after / 13, HUE.hunger),
      ...small("afterWord", ["after: 13"], [X + 0.12, 1.71], "left", 0.24, INK),
      ...small(
        "unit",
        ["mmol of stomach acid an hour, healthy people (1986)"],
        [X, 1.3],
        "left",
        0.24,
      ),
    ]),
    ...row("chewed", 2, 0.65, "Food chewed and spat out", [
      ...bar("whole", [X, 0.1], LONG, 1, HUE.hunger),
      ...small(
        "wholeWord",
        ["acid with the nerve as it was"],
        [X + 0.12, 0.16],
        "left",
        0.24,
        INK,
      ),
      ...bar("cut", [X, -0.3], LONG, ACID.left, HUE.hunger),
      ...small(
        "cutWord",
        ["with it cut: down by 98%"],
        [X + 0.25, -0.24],
        "left",
        0.24,
        INK,
      ),
      ...small(
        "who",
        ["16 people with ulcers (1985)"],
        [X, -0.65],
        "left",
        0.24,
      ),
    ]),
    ...row("hardTask", 3, -1.3, "A stressful listening task", [
      ...small(
        "says",
        [
          "More waves of pressure in the large intestine",
          "than while listening to a story, in 12 healthy",
          "people (1998).",
        ],
        [X, -1.7],
        "left",
        0.24,
      ),
    ]),
    ...small(
      "note",
      [
        "Of every 100 fibers, in the necks of 8 people who gave their bodies (2024).",
        "They serve the heart, lungs and voice too, not only the gut.",
      ],
      [-7.45, -2.95],
      "left",
      0.24,
    ),
    ...titles("And down again", DOWN_SAID[saidAt(t)]!),
  ];
}

// ----- Serotonin --------------------------------------------------------------------------------------------------

/** Where a body's serotonin is, in every hundred parts (Berger and others, 2009). */
export const SEROTONIN = { gut: 95, elsewhere: 5 } as const;
export const SEROTONIN_SAID = [
  "About 95% of the body's serotonin is in the gut. Cells of the lining make it.",
  "Some gets into the blood, but hardly any crosses from there into the brain.",
  "The brain makes its own, from something in food that does cross: tryptophan.",
  "In animals the gut's serotonin sets off nerves close to it, which may take news up.",
];
/** The gut's share, a dot each, along the gut wherever there is room. */
const GUT_SHARE: readonly Vec[] = [
  ...Array.from({ length: 58 }, (_, i) => along(SMALL, (i + 0.5) / 58)),
  ...Array.from({ length: 33 }, (_, i) => along(LARGE, (i + 0.5) / 33)),
  P([0.42, -2.42]),
  P([0.56, -2.56]),
  P([0.5, -2.74]),
  P([0.32, -2.86]),
];

/** What the view of the barrier enlarges. */
const IN_BRAIN = P([0.24, 0.36]);

function serotonin({ step: t }: GutBuild): Element[] {
  const [x0, x1, y0, y1] = [-3.55, 1.5, -2.2, 3.0];
  const wallY = [0.05, 0.6] as const;
  const cross = eased(t, 1.2, 1.7);
  const made = eased(t, 1.65, 2);
  const lens = comes(t, 1);
  const cells = Array.from({ length: 7 }, (_, i) => x0 + 0.361 + i * 0.721);
  const maker = cells[3]!;
  return [
    ...person({
      lit: { vagus: comes(t, 3) },
      going: [
        ...signals("signal", VAGUS, eased(t, 2.2, 3), HUE.vagus, {
          apart: 0.09,
        }),
        group({ key: "bodys" }, [
          dots(
            GUT_SHARE.map(([x, y]) => [x, y, 0.048] as const),
            HUE.serotonin,
            { key: "gutShare", ...BEHIND },
          ),
        ]),
      ],
    }),
    group({ key: "elsewhere" }, [
      dots(
        Array.from(
          { length: SEROTONIN.elsewhere },
          (_, i) => [-7.38 + i * 0.15, 1.72, 0.048] as const,
        ),
        HUE.serotonin,
        { key: "rest", ...BEHIND },
      ),
      ...small(
        "restWord",
        ["5 elsewhere,", "the brain", "included"],
        [-7.45, 1.38],
        "left",
        0.24,
      ),
    ]),
    ...small("gutWord", ["95 in", "the gut"], [-7.45, -1.0], "left", 0.24),
    ...part(
      "makers",
      [
        ...callout(P([0.42, -3.52]), 0.17, x0, [y0, y1]),
        facets([box(x0, y0, x1, y1)], HUE.tissue, { key: "tissue", ...BEHIND }),
        facets([box(x0, 1.45, x1, y1)], HUE.inside, {
          key: "inside",
          ...BEHIND,
        }),
        facets(
          cells
            .filter((x) => x !== maker)
            .map((x) => pillar(x - 0.34, -0.2, x + 0.34, 1.6, 0.13)),
          HUE.cell,
          { key: "cells", ...BEHIND },
        ),
        dots(
          cells.filter((x) => x !== maker).map((x) => [x, 0.4, 0.15] as const),
          HUE.nucleus,
          { key: "nuclei", ...BEHIND },
        ),
        facets(
          [pillar(maker - 0.34, -0.2, maker + 0.34, 1.6, 0.2)],
          "#e6c3d8",
          {
            key: "maker",
            ...BEHIND,
          },
        ),
        dots([[maker, 0.72, 0.15]], "#7d3a62", { key: "nucleus", ...BEHIND }),
        dots(
          [
            ...Array.from(
              { length: 8 },
              (_, i) =>
                [
                  maker + ((i % 4) - 1.5) * 0.15,
                  0.02 + Math.floor(i / 4) * 0.2,
                  0.055,
                ] as const,
            ),
            ...Array.from(
              { length: 6 },
              (_, i) =>
                [
                  maker + (i - 2.5) * 0.3,
                  -0.65 - 0.22 * (i % 2),
                  0.055,
                ] as const,
            ),
          ],
          HUE.serotonin,
          { key: "grains", ...BEHIND },
        ),
        ...on(
          "insideWord",
          ["inside of the gut"],
          [x0 + 0.12, 2.7],
          "left",
          0.24,
        ),
        ...on(
          "makerWord",
          [
            "one cell in the lining makes and lets out",
            "serotonin; the others around it don't",
          ],
          [x0 + 0.12, -1.5],
          "left",
          0.24,
        ),
      ],
      1 - eased(t, 0, 0.4),
    ),
    ...part(
      "barrier",
      [
        // One line, straight across: a second, to the box's lower corner,
        // would cross the face.
        hoops([[...IN_BRAIN, 0.13]], HUE.bar, 0.035, { key: "ring" }),
        lines(
          [
            [
              [IN_BRAIN[0] + 0.13, IN_BRAIN[1]],
              [x0, IN_BRAIN[1]],
            ],
          ],
          0.03,
          {
            key: "sides",
            stroke: HUE.bar,
          },
        ),
        facets([box(x0, y0, x1, y1)], "#f4dedd", {
          key: "brainSide",
          ...BEHIND,
        }),
        facets([box(x0, y0, x1, wallY[0] + 0.25)], "#f0b9b4", {
          key: "bloodSide",
          ...BEHIND,
        }),
        facets(
          Array.from({ length: 4 }, (_, i) => {
            const w = (x1 - x0) / 4;
            return pillar(
              x0 + i * w,
              wallY[0],
              x0 + (i + 1) * w,
              wallY[1],
              0.14,
            );
          }),
          HUE.blood,
          { key: "wallCells", ...BEHIND },
        ),
        dots(
          Array.from(
            { length: 4 },
            (_, i) =>
              [
                x0 + (i + 0.5) * ((x1 - x0) / 4),
                (wallY[0] + wallY[1]) / 2,
                0.13,
              ] as const,
          ),
          "#7f2a32",
          { key: "wallNuclei", ...BEHIND },
        ),
        dots(
          Array.from(
            { length: 12 },
            (_, i) =>
              [
                x0 + 0.4 + (i % 6) * 0.83 + 0.12 * libm.sin(i * 2.2),
                i < 6 ? -0.2 : -0.75 + 0.12 * libm.sin(i * 1.7),
                0.085,
              ] as const,
          ),
          HUE.serotonin,
          { key: "gutMade", ...BEHIND },
        ),
        ...on("brainWord", ["brain"], [x0 + 0.12, 2.7], "left", 0.24),
        ...on(
          "wallWord",
          ["wall of one of its small blood vessels"],
          [x0 + 0.12, 0.72],
          "left",
          0.24,
        ),
        ...on(
          "bloodWord",
          ["blood, with serotonin from the gut"],
          [x0 + 0.12, -2.05],
          "left",
          0.24,
        ),
      ],
      lens,
    ),
    ...part(
      "ownMade",
      [
        facets(
          Array.from({ length: 4 }, (_, i) => {
            const x = x0 + 0.7 + i * 1.2;
            const y = lerp(-1.35, 1.35, cross);
            return [
              [x - 0.1, y - 0.08],
              [x + 0.1, y - 0.08],
              [x, y + 0.1],
            ] as Vec[];
          }),
          HUE.own,
          { key: "tryptophan", ...BEHIND },
        ),
        strokes(
          [
            [
              [x1 - 1.9, 2.2],
              [x1 - 2.4, 2.45],
              [x1 - 2.75, 2.4],
            ],
            [
              [x1 - 0.7, 2.4],
              [x1 - 0.35, 2.7],
              [x1 - 0.15, 2.72],
            ],
            [
              [x1 - 0.7, 2.0],
              [x1 - 0.35, 1.8],
              [x1 - 0.1, 1.82],
            ],
          ],
          "#e2b34a",
          0.13,
          { key: "branches" },
        ),
        soft(
          [
            [
              [x1 - 1.9, 2.55],
              [x1 - 1.2, 2.68],
              [x1 - 0.6, 2.5],
              [x1 - 0.5, 2.1],
              [x1 - 0.9, 1.78],
              [x1 - 1.7, 1.82],
              [x1 - 2.05, 2.15],
            ],
          ],
          "#e2b34a",
          { key: "nerveCell", ...BEHIND },
        ),
        ...(made > 0.02
          ? [
              dots(
                Array.from(
                  { length: 6 },
                  (_, i) =>
                    [
                      x1 - 1.62 + (i % 3) * 0.36,
                      2.38 - Math.floor(i / 3) * 0.3,
                      0.085 * made,
                    ] as const,
                ),
                HUE.serotonin,
                { key: "brainMade", ...BEHIND },
              ),
            ]
          : []),
        ...on(
          "tryptophanWord",
          ["tryptophan"],
          [x0 + 0.12, cross > 0.5 ? 1.62 : -1.72],
          "left",
          0.24,
        ),
        ...on("cellWord", ["a nerve cell"], [x1 - 2.25, 2.0], "right", 0.24),
      ],
      comes(t, 2),
    ),
    ...part(
      "evidence",
      [
        word("head0", "What keeps it out", [2.0, 2.7], 0.3, "left"),
        ...small(
          "known",
          [
            "The cells of these vessels. They let",
            "hardly any in, and break down what",
            "gets that far (1980).",
          ],
          [2.0, 2.27],
          "left",
          0.24,
        ),
      ],
      lens,
    ),
    ...part(
      "own",
      small(
        "ownWord",
        [
          "Nerve cells and the gut's lining use",
          "two different forms of the enzyme",
          "that makes it (2003).",
        ],
        [2.0, 0.95],
        "left",
        0.24,
      ),
      comes(t, 2),
    ),
    ...part(
      "byNerve",
      [
        word("head1", "In animals", [2.0, -0.45], 0.3, "left"),
        ...small(
          "nerve",
          [
            "Let out by the lining's cells, it sets off",
            "the gut's own nerves and nerves that",
            "come from outside it (2009).",
          ],
          [2.0, -0.88],
          "left",
          0.24,
        ),
      ],
      comes(t, 3),
    ),
    ...small(
      "note",
      [
        "Each dot in or beside the person stands for a hundredth of the body's serotonin, and those in the gut lie anywhere along it.",
      ],
      [-7.45, -2.95],
      "left",
      0.24,
    ),
    ...titles("The gut's serotonin", SEROTONIN_SAID[saidAt(t)]!),
  ];
}

// ----- Microbes ---------------------------------------------------------------------------------------------------

export const MICROBES_SAID = [
  "Much of what is said about microbes and the brain was found in animals.",
  "In people there is less: things that go together, and small trials.",
  "Whether they shape how a person feels or behaves is still open.",
];

/** A mouse, and a person's head and shoulders, to say at a glance who was studied. */
const mouse = ([x, y]: Vec): Element[] => [
  strokes(
    [
      [
        [x - 0.3, y - 0.05],
        [x - 0.45, y - 0.12],
        [x - 0.4, y + 0.1],
        [x - 0.52, y + 0.16],
      ],
    ],
    HUE.quiet,
    0.04,
    { key: "tail" },
  ),
  facets(
    [
      through(
        [
          [x + 0.36, y - 0.06],
          [x + 0.2, y + 0.1],
          [x + 0.02, y + 0.17],
          [x - 0.2, y + 0.14],
          [x - 0.33, y - 0.02],
          [x - 0.28, y - 0.13],
          [x, y - 0.15],
          [x + 0.24, y - 0.13],
        ],
        6,
        true,
      ),
    ],
    HUE.quiet,
    { key: "mouse", ...BEHIND },
  ),
  dots([[x + 0.11, y + 0.17, 0.075]], HUE.quiet, { key: "ear", ...BEHIND }),
  dots([[x + 0.23, y + 0.02, 0.02]], INK, { key: "eye", ...BEHIND }),
];
const someone = ([x, y]: Vec): Element[] => [
  dots([[x, y + 0.28, 0.15]], HUE.quiet, { key: "head", ...BEHIND }),
  facets(
    [
      through(
        [
          [x - 0.28, y - 0.2],
          [x - 0.24, y + 0.02],
          [x, y + 0.1],
          [x + 0.24, y + 0.02],
          [x + 0.28, y - 0.2],
          [x, y - 0.22],
        ],
        6,
        true,
      ),
    ],
    HUE.quiet,
    { key: "shoulders", ...BEHIND },
  ),
];

function microbes({ step: t }: GutBuild): Element[] {
  const [x0, x1, y0, y1] = [-7.45, -3.35, -2.2, 3.0];
  const X = -2.2;
  const cells = Array.from({ length: 6 }, (_, i) => x0 + 0.342 + i * 0.683);
  const rod = (x: number, y: number, a: number, r = 0.085): Vec[] => {
    const l = 0.17;
    const [dx, dy] = [l * libm.cos(a), l * libm.sin(a)];
    return ribbon(
      Array.from({ length: 15 }, (_, i): Vec => [
        lerp(x - dx, x + dx, i / 14),
        lerp(y - dy, y + dy, i / 14),
      ]),
      (u) =>
        r *
        Math.sqrt(
          Math.max(
            0.02,
            1 - (2 * u - 1) * (2 * u - 1) * (2 * u - 1) * (2 * u - 1),
          ),
        ),
    );
  };
  const spots = Array.from({ length: 15 }, (_, i): Vec => [
    x0 + 0.45 + (i % 5) * 0.8 + 0.14 * libm.sin(i * 2.6),
    2.45 - Math.floor(i / 5) * 0.42 + 0.08 * libm.sin(i * 1.9),
  ]);
  const block = (
    key: string,
    n: number,
    y: number,
    head: string,
    says: readonly string[],
  ): Element[] =>
    part(
      key,
      [
        word("head", head, [X, y], 0.31, "left"),
        ...small("says", says, [X, y - 0.42], "left", 0.24),
      ],
      comes(t, n),
    );
  return [
    group({ key: "closeUp" }, [
      facets([box(x0, y0, x1, y1)], HUE.tissue, { key: "tissue", ...BEHIND }),
      facets([box(x0, 1.15, x1, y1)], HUE.inside, { key: "inside", ...BEHIND }),
      facets([strip(x0, x1, [0.7, 1], [1.2, 2])], "#dfe3b4", {
        key: "mucus",
        ...BEHIND,
      }),
      facets(
        cells.map((x) => pillar(x - 0.325, -0.25, x + 0.325, 0.9, 0.13)),
        HUE.cell,
        { key: "cells", ...BEHIND },
      ),
      dots(
        cells.map((x) => [x, 0.12, 0.13] as const),
        HUE.nucleus,
        { key: "nuclei", ...BEHIND },
      ),
      strokes(
        [
          [
            [x0 + 0.045, -0.95],
            [x0 + 1.3, -0.78],
            [x0 + 2.7, -0.85],
            [x1 - 0.045, -0.72],
          ],
        ],
        HUE.vagus,
        0.09,
        { key: "nerve" },
      ),
      facets([strip(x0, x1, [-1.75, 1], [-1.25, 1.4])], HUE.blood, {
        key: "vesselWall",
        ...BEHIND,
      }),
      facets([strip(x0, x1, [-1.68, 1], [-1.32, 1.4])], "#f0b9b4", {
        key: "vesselInside",
        ...BEHIND,
      }),
    ]),
    group({ key: "residents" }, [
      facets(
        spots
          .filter((_, i) => i % 3 !== 0)
          .map(([x, y], i) => rod(x, y, 0.8 * libm.sin(i * 1.75))),
        HUE.microbe,
        { key: "rods", ...BEHIND },
      ),
      dots(
        spots
          .filter((_, i) => i % 3 === 0)
          .map(([x, y]) => [x, y, 0.1] as const),
        "#8a6a3a",
        { key: "balls", ...BEHIND },
      ),
    ]),
    ...on("microbeSaid", ["microbes, inside the gut"], [x0 + 0.12, 2.75]),
    ...on("mucusSaid", ["mucus"], [x0 + 0.12, 0.97], "left", 0.24),
    ...on("nerveSaid", ["nerve"], [x0 + 0.12, -0.62], "left", 0.24),
    ...on("bloodSaid", ["blood"], [x0 + 0.12, -2.05], "left", 0.24),
    ...part("animalsMark", mouse([-2.74, 2.72]), 1),
    ...block("animals", 0, 2.7, "In mice", [
      "Mice raised with no microbes answered stress with more of a stress hormone.",
      "One kind of microbe, given to them, undid it (2004).",
      "One strain of Lactobacillus changed how mice behaved, but not once their vagus",
      "nerve was cut (2011). Microbes have the gut make more serotonin (2015).",
    ]),
    ...part("peopleMark", someone([-2.74, 0.42]), comes(t, 1)),
    ...block("inPeople", 1, 0.55, "In people", [
      "Among 1,054 people, those with depression had less of two kinds (2019). Which",
      "came first can't be told from that.",
      "12 of 36 women had milk with live bacteria for 4 weeks, and their brain scans",
      "came out different (2013). Some of 66 men were given what microbes make from",
      "fiber, and let out less stress hormone (2020). Reported moods didn't change.",
    ]),
    ...block("open", 2, -1.95, "Still open", [
      "By which ways microbes act on a person's brain, and how much it matters.",
    ]),
    ...small(
      "note",
      ["None of this says that a food or a product changes a mood."],
      [-7.45, -2.95],
      "left",
      0.24,
    ),
    ...titles("What microbes add", MICROBES_SAID[saidAt(t)]!),
  ];
}

// ----- The component ----------------------------------------------------------------------------------------------

const VIEW: Readonly<Record<GutView, (b: GutBuild) => Element[]>> = {
  ways,
  wall,
  stretch,
  hormone,
  meals,
  down,
  serotonin,
  microbes,
};
const SILHOUETTE: Readonly<Record<GutView, readonly string[]>> = {
  ways: ["person"],
  wall: ["gutWall"],
  stretch: ["person"],
  hormone: ["person"],
  meals: ["person"],
  down: ["person"],
  serotonin: ["person"],
  microbes: ["closeUp"],
};
const INKED = [
  "cerebrum",
  "stomach",
  "muscle",
  "cells",
  "lining",
  "ring",
  "ghrelinBar",
  "cckBar",
] as const;
export const drawGut = (b: GutBuild): Element[] => [
  group(
    { key: "gutStory", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SILHOUETTE[b.shows], INKED),
  ),
];
export const GUT_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function gutAnchors(b: GutBuild): Record<string, Vec> {
  const { step: t } = b;
  const onPerson = {
    brain: P([0, 0.35]),
    gut: P([0.4, -3.6]),
  };
  switch (b.shows) {
    case "ways":
      return {
        ...onPerson,
        cord: along(CORD, 0.6),
        ...(t > 0.3 ? { vagus: along(VAGUS, 0.55) } : {}),
        ...(t > 1.3 ? { spinal: along(TO_CORD[1]!, 0.6) } : {}),
        ...(t > 2.3 ? { vessel: along(BLOOD, 0.45) } : {}),
      };
    case "wall":
      return {
        gutWall: [-5, 1.6],
        innerNet: [-5.3, 0.93],
        outerNet: [-5, -0.7],
        ...(t > 1.6 ? { piece: [4.4, 1.3] as Vec } : {}),
      };
    case "stretch":
      return {
        ...onPerson,
        vagus: along(VAGUS, 0.55),
        ending: [-1.3, 1.1],
        ...(upTo(t) > 0.01 ? { signal: along(VAGUS, upTo(t)) } : {}),
      };
    case "hormone":
      return {
        ...onPerson,
        sensor: [-0.85, 1.4],
        nerveEnding: [-1.4, NERVE_Y],
        capillary: [-1.2, VESSEL_Y],
      };
    case "meals":
      return {
        ...onPerson,
        vessel: along(BLOOD, 0.45),
        hunger: [-3, 2.25],
        fullness: [-3.3, -0.05],
      };
    case "down":
      return { ...onPerson, vagus: along(VAGUS, 0.55), fibers: [-1.9, 1.0] };
    case "serotonin":
      return {
        ...onPerson,
        ...(t > 0.3 ? { barrier: [0.9, 0.33] as Vec } : {}),
      };
    default:
      return { residents: [-5.4, 2.1] };
  }
}

const IN = (view: string): string => `is drawn with "shows": "${view}"`;
const PERSON = `${IN("ways")}, the default, and in "stretch", "hormone", "meals", "down" and "serotonin"`;
const DRAWN: Readonly<Record<string, string>> = {
  person: PERSON,
  brain: PERSON,
  gut: PERSON,
  cord: PERSON,
  ownNerves: `${IN("ways")}, the default`,
  vagus: `${IN("ways")} from step 1, and in "stretch", "hormone", "down" and at the end of "meals" and "serotonin"`,
  spinal: `${IN("ways")} from step 2`,
  vessel: `${IN("ways")} at step 3, and in "hormone" and "meals"`,
  gutWall: IN("wall"),
  innerNet: IN("wall"),
  outerNet: IN("wall"),
  count: `${IN("wall")} at step 1`,
  piece: `${IN("wall")} from step 2`,
  ending: IN("stretch"),
  pulses: IN("stretch"),
  makers: `${IN("serotonin")} at step 0`,
  signal: `${IN("stretch")} from step 2, in "hormone" at step 4 and in "serotonin" at step 3`,
  sensor: IN("hormone"),
  grains: IN("hormone"),
  capillary: IN("hormone"),
  nerveEnding: IN("hormone"),
  hunger: IN("meals"),
  fullness: IN("meals"),
  cutNerve: `${IN("meals")} at step 2`,
  fibers: IN("down"),
  thought: `${IN("down")} from step 1`,
  chewed: `${IN("down")} from step 2`,
  hardTask: `${IN("down")} at step 3`,
  bodys: IN("serotonin"),
  barrier: `${IN("serotonin")} from step 1`,
  ownMade: `${IN("serotonin")} from step 2`,
  residents: IN("microbes"),
  animals: IN("microbes"),
  inPeople: `${IN("microbes")} from step 1`,
  open: `${IN("microbes")} at step 2`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "ways" the ways between gut and brain; "wall" the gut's own nerves; "stretch" and "hormone" one signal each, all the way up; "meals" hormones before and after eating; "down" what the brain sends; "serotonin" where the body's is; "microbes" what was found in animals and in people. */
  shows: z.enum(GUT_VIEWS).default("ways"),
  /** "ways": 0 the gut's own nerves, 1 the vagus nerve, 2 nerves to the spinal cord, 3 the blood. "wall": 0 its layers, 1 the count, 2 a piece by itself, 3 its nerves numbed. "stretch": 0 empty, 1 filled, 2 signals, 3 the neck, 4 the brainstem, 5 the brain. "hormone": 0 before, 1 food, 2 let out, 3 blood and nerve, 4 up. "meals": 0 before, 1 after, 2 with the vagus nerve cut. "down": 0 the fibers, 1 to 3 a study each. "serotonin": 0 where it is, 1 kept out, 2 the brain's own, 3 by nerve. "microbes": 0 animals, 1 people, 2 open. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): GutBuild {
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

export const GutBrain = component({
  describe:
    "The gut and the brain: the gut's own nerves, a stretch and a hormone followed up to the brain, what comes down, where serotonin stays, and what microbes add.",
  props,
  presets: "asset",
  render: (p: Props) => drawGut(buildOf(p)),
  anchors: (p: Props) => gutAnchors(buildOf(p)),
  bounds: () => GUT_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawGut(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
