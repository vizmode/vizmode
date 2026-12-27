/**
 * How ketones are made and what they are for (notebooks/assets.md,
 * "Ketosis"): fat let out and turned into ketones in the liver; how high
 * they go, on one scale; what the brain runs on as days without food go
 * by; ketosis beside ketoacidosis; what the weight lost is; and the diet
 * in epilepsy.
 *
 * What moves is counted: a fatty acid or a ketone that leaves one place
 * comes to another, and a fatty acid that turns into ketones turns into
 * four (`GOES`). Bars and marks are as long, or as many, as the numbers
 * beside them (`LEVELS`, `SHARES`, `LOST`, `LATER`, `SEIZURES`).
 */

import {
  HUE as BODY,
  brain,
  liverAlone,
  markOf,
  muscleAlone,
  pancreas,
} from "./blood-sugar-balance.ts";
import { lined, part } from "./cell-draw.ts";
import { TAU, dots, facets, hoops, stretch } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { eased, headAt } from "./photosynthesis.ts";
import { drawnKeys } from "./unseen.ts";

export const KETO_VIEWS = [
  "made",
  "levels",
  "brain",
  "acid",
  "weight",
  "epilepsy",
] as const;
export type KetoView = (typeof KETO_VIEWS)[number];
export const LAST: Readonly<Record<KetoView, number>> = {
  made: 4,
  levels: 4,
  brain: 3,
  acid: 3,
  weight: 1,
  epilepsy: 1,
};
export interface KetoBuild {
  readonly shows: KetoView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- Colors and words -------------------------------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  fat: "#f3d587",
  fatEdge: "#c79a35",
  acid: "#c98f12",
  ketone: "#2f8a5b",
  rim: "#ffffff",
  arrow: "#8a4b00",
  water: "#6aa3c9",
  protein: "#b4685b",
  bar: "#7b8490",
  track: "#d9dde2",
  quiet: "#9aa4ae",
  danger: "#b3363f",
  sour: "#eab4b0",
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
  size = 0.25,
  fill: string = HUE.said,
): Element[] =>
  says.map((s, i) =>
    word(`${key}${i}`, s, [x, y - i * size * 1.36], size, align, fill),
  );
/** What is said while a step is on its way is what it is on its way to. */
const saidAt = (step: number): number => Math.ceil(step - 1e-6);
/** How plain something is that comes with a step: there once the step is under way. */
const comes = (step: number, n: number): number =>
  n === 0 ? 1 : clamp((step - n + 1) * 2 - 0.4);
/** A number that has one value at each step, and goes smoothly between them. */
const at = (values: readonly number[], t: number): number => {
  const i = Math.min(Math.floor(t), values.length - 2);
  return lerp(values[i]!, values[i + 1]!, eased(t - i, 0.1, 0.95));
};
const round = (c: Vec, rx: number, ry = rx): Vec[] =>
  Array.from({ length: 40 }, (_, i) => [
    c[0] + rx * libm.cos((i * TAU) / 40),
    c[1] + ry * libm.sin((i * TAU) / 40),
  ]);
/** An arrow along a line of a few points. */
const arrow = (
  key: string,
  line: readonly Vec[],
  color: string,
  width = 0.06,
): Element => {
  const [a, b] = [line.at(-2)!, line.at(-1)!];
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const u = 1 - Math.min(1, (width * 3) / long);
  const end: Vec = [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
  return group({ key }, [
    lines([[...line.slice(0, -1), end]], width, {
      key: "line",
      stroke: color,
    }),
    facets(
      [headAt(b, libm.atan2(b[1] - a[1], b[0] - a[0]), width * 3.6)],
      color,
      { key: "head", ...BEHIND },
    ),
  ]);
};

// ----- What moves -------------------------------------------------------------------------------------------------

type Kind = "sugar" | "acid" | "ketone";
interface Bit {
  readonly at: Vec;
  /** Its size, 1 when it is all there. */
  readonly size: number;
}
/** Bits of one kind: sugar with six sides, a fatty acid with its long tail, a ketone round. */
const bits = (key: string, kind: Kind, all: readonly Bit[]): Element[] => {
  const those = all.filter((b) => b.size > 0.02);
  if (those.length === 0) {
    return [];
  }
  const loops = (more: number): Vec[][] =>
    those.flatMap(({ at: [x, y], size: k }): Vec[][] => {
      const r = 0.105 * k + more;
      return kind === "sugar"
        ? [
            Array.from({ length: 6 }, (_, i): Vec => {
              const a = (TAU * (i + 0.5)) / 6;
              return [x + 1.1 * r * libm.cos(a), y + 1.1 * r * libm.sin(a)];
            }),
          ]
        : kind === "ketone"
          ? [round([x, y], r)]
          : [
              // The head, and the tail as one bar with it.
              [
                ...Array.from({ length: 13 }, (_, i): Vec => {
                  const a = TAU * (0.3 + (0.4 * i) / 12);
                  return [x - 0.13 * k + r * libm.cos(a), y + r * libm.sin(a)];
                }),
                [x + 0.27 * k + more, y - 0.045 * k - more],
                [x + 0.27 * k + more, y + 0.045 * k + more],
              ],
            ];
    });
  const color =
    kind === "sugar" ? BODY.sugar : kind === "acid" ? HUE.acid : HUE.ketone;
  return [
    group({ key }, [
      facets(loops(0.035), HUE.rim, { key: "rims", ...BEHIND }),
      facets(loops(0), color, { key: "marks", ...BEHIND }),
    ]),
  ];
};
/** Insulin, with four sides as in the drawing of blood sugar. */
const insulin = (key: string, all: readonly Bit[]): Element[] => {
  const those = all.filter((b) => b.size > 0.02);
  return those.length === 0
    ? []
    : [
        group({ key }, [
          facets(
            those.map((b) => markOf("insulin", b.at, 0.17 * b.size)),
            HUE.rim,
            { key: "rims", ...BEHIND },
          ),
          facets(
            those.map((b) => markOf("insulin", b.at, 0.135 * b.size)),
            BODY.insulin,
            { key: "marks", ...BEHIND },
          ),
        ]),
      ];
};

/** Fat cells, each mostly one drop of fat. */
const FAT_CELLS: readonly (readonly [number, number, number])[] = [
  [-0.62, 0.44, 0.42],
  [0.2, 0.52, 0.46],
  [0.86, 0.2, 0.36],
  [-0.82, -0.32, 0.36],
  [-0.1, -0.32, 0.42],
  [0.62, -0.46, 0.38],
];
const fatStore = (key: string, c: Vec, k = 1): Element =>
  group({ key }, [
    dots(
      FAT_CELLS.map(
        ([x, y, r]) => [c[0] + x * k, c[1] + y * k, r * k] as const,
      ),
      HUE.fat,
      { key: "drops", ...BEHIND },
    ),
    hoops(
      FAT_CELLS.map(
        ([x, y, r]) => [c[0] + x * k, c[1] + y * k, r * k] as const,
      ),
      HUE.fatEdge,
      0.05 * k,
      { key: "skins" },
    ),
  ]);

// ----- Where ketones are made -------------------------------------------------------------------------------------

/** The blood's top and bottom, its ends, and the ways out of it, as in the drawing of blood sugar. */
const TOP = 0.35;
const FLOOR = -0.8;
const GATE = {
  fat: -3.3,
  liverIn: -0.25,
  liverOut: 0.25,
  muscle: 3.7,
  brain: 6.35,
} as const;
type Place = "nowhere" | "fat" | "blood" | "liver" | "muscle" | "brain";
interface Stop {
  readonly place: Place;
  readonly at: Vec;
}
/** Where one bit is at each step of "made". */
interface Trip {
  readonly kind: Kind;
  readonly stops: readonly Stop[];
}
const stop = (place: Place, x: number, y: number): Stop => ({
  place,
  at: [x, y],
});
const LIVER_SEATS: readonly Vec[] = [
  [-1.35, -1.25],
  [-0.75, -1.25],
  [-1.35, -1.7],
  [-0.75, -1.7],
  [-1.3, -2.15],
  [-0.7, -2.15],
];
const MUSCLE_SEATS: readonly Vec[] = [
  [2.6, -1.25],
  [3.2, -1.25],
  [3.1, -1.65],
  [3.7, -1.65],
];
const FRESH: readonly Vec[] = [
  [-0.12, -1.2],
  [0.16, -1.2],
  [0.44, -1.2],
  [-0.12, -1.5],
  [0.16, -1.5],
  [0.44, -1.5],
  [0.02, -1.8],
  [0.3, -1.8],
];
const TO_BRAIN: readonly Vec[] = [
  [5.85, -1.5],
  [6.2, -1.72],
  [6.6, -1.5],
  [6.95, -1.72],
];
const TO_MUSCLE: readonly Vec[] = [
  [3.95, -1.22],
  [4.25, -1.45],
  [4.3, -1.8],
];
/** The fatty acids that the liver turns into ketones; the rest it burns. */
export const TURNED = 2;
/** How many ketones a fatty acid of 16 carbons can make, with 4 carbons each. */
export const CHAIN = { carbons: 16, ketones: 4, each: 4 } as const;
export const GOES: readonly Trip[] = [
  // Sugar: a meal's, then what is left, and what the liver makes new.
  ...[-6.7, -4.6, -1.7, 1.1, 2.9, 4.75, 5.55, 7.05].map((x, i): Trip => {
    const here = stop("blood", x, 0.1);
    const left = [0, 2, 7].includes(i) ? here : stop("nowhere", x, 0.1);
    return { kind: "sugar", stops: [here, left, left, left, left] };
  }),
  ...[0, 1, 2].map((i): Trip => {
    const none = stop("nowhere", 0.85 + 0.27 * i, -1.2);
    const [x, y] = [
      [6.0, -1.98],
      [6.75, -1.98],
      [1.9, 0.1],
    ][i]! as [number, number];
    return {
      kind: "sugar",
      stops: [none, none, none, none, stop(i < 2 ? "brain" : "blood", x, y)],
    };
  }),
  // Fatty acids: out of the fat, then to the liver and to muscle.
  ...Array.from({ length: 10 }, (_, i): Trip => {
    const out = stop("blood", -2.75 + 0.78 * i, -0.24);
    const home = stop("nowhere", GATE.fat, -1.3);
    if (i >= 6) {
      const m = stop("muscle", ...MUSCLE_SEATS[i - 6]!);
      return { kind: "acid", stops: [home, out, m, m, m] };
    }
    const l = LIVER_SEATS[i]!;
    const stays = stop("liver", ...l);
    const after = i >= 6 - TURNED ? stop("nowhere", ...l) : stays;
    return { kind: "acid", stops: [home, out, after, after, after] };
  }),
  // Ketones: made in the liver, then out by the blood.
  ...FRESH.map((p, i): Trip => {
    const none = stop("nowhere", ...p);
    const made = stop("liver", ...p);
    const to =
      i < 4
        ? stop("brain", ...TO_BRAIN[i]!)
        : i < 7
          ? stop("muscle", ...TO_MUSCLE[i - 4]!)
          : stop("blood", 4.1, 0.1);
    return { kind: "ketone", stops: [none, none, made, to, to] };
  }),
];
/** How many of one kind are in a place at a whole step. */
export const countAt = (kind: Kind, place: Place, step: number): number =>
  GOES.filter((g) => g.kind === kind && g.stops[step]!.place === place).length;
const gateOf = (place: Place, out: boolean): number | undefined =>
  place === "liver"
    ? out
      ? GATE.liverOut
      : GATE.liverIn
    : place === "blood"
      ? undefined
      : place === "nowhere"
        ? undefined
        : GATE[place];
/** Where a bit is on its way through "made". */
const bitAt = (g: Trip, t: number, turn: number): Bit => {
  const i = Math.min(Math.floor(t), LAST.made - 1);
  const [a, b] = [g.stops[i]!, g.stops[i + 1]!];
  const begins = 0.03 + 0.3 * turn;
  // What the liver makes is made of what has got there.
  const made = g.kind === "ketone" && i === 1;
  const u = eased(t - i, begins, begins + 0.5);
  if (a.place === "nowhere" && b.place === "nowhere") {
    return { at: a.at, size: 0 };
  }
  if (made) {
    return { at: b.at, size: eased(t - i, 0.82, 0.98) };
  }
  const starts = a.place === "nowhere";
  const from: Stop = starts
    ? stop(g.kind === "acid" ? "fat" : "liver", ...a.at)
    : a;
  // A fatty acid that is turned gets to the liver first.
  const turned = b.place === "nowhere" && g.kind === "acid";
  const to: Stop = turned ? stop("liver", ...b.at) : b;
  if (to.place === "nowhere") {
    return { at: a.at, size: 1 - eased(t - i, 0.1, 0.6) };
  }
  const size = starts ? clamp(u / 0.1) : 1;
  const shrinks = turned ? 1 - eased(t - i, 0.82, 0.96) : 1;
  if (u <= 0 || u >= 1 || from.at === to.at) {
    return { at: u >= 1 ? to.at : from.at, size: size * shrinks };
  }
  const lane = g.kind === "acid" ? -0.24 : 0.1;
  const [x, y] = [gateOf(from.place, true), gateOf(to.place, false)];
  const way: Vec[] = [
    from.at,
    ...(x === undefined
      ? []
      : ([
          [x, FLOOR - 0.15],
          [x, lane],
        ] as Vec[])),
    ...(y === undefined
      ? []
      : ([
          [y, lane],
          [y, FLOOR - 0.15],
        ] as Vec[])),
    to.at,
  ];
  return { at: stretch(way, 0, u).at(-1)!, size };
};
const moving = (kind: Kind, t: number): Bit[] => {
  const those = GOES.filter((g) => g.kind === kind);
  return those.map((g, i) => bitAt(g, t, i / Math.max(1, those.length - 1)));
};
/** How much insulin there is at each step, against after a meal. */
export const INSULIN = [1, 0.22, 0.16, 0.14, 0.14] as const;
const INSULIN_AT: readonly Vec[] = [
  [-6.2, -0.52],
  [-4.75, -0.52],
  [-2.1, -0.52],
  [1.35, -0.52],
  [2.2, -0.52],
  [4.8, -0.52],
];

export const MADE_SAID = [
  "After a meal, insulin is high. Sugar is stored, and fat stays in its cells.",
  "Little sugar comes in, so insulin falls, and fat cells let fatty acids out.",
  "The liver takes many of them up, burns some, and turns some into ketones.",
  "Ketones go by the blood to the brain, which can hardly use fatty acids.",
  "The brain still takes some glucose. The liver, with the kidneys, makes it new.",
] as const;
const MADE_NOTES: readonly (readonly string[])[] = [
  [],
  ["How much fat is let out goes far to set", "how many ketones are made."],
  [
    "Glucagon turns the liver toward making them:",
    "that was worked out mainly in rats.",
  ],
  [
    "After 3 days without food, the livers of five",
    "patients made about 115 g of them a day.",
  ],
];
const vessel = (): Element => {
  const all = (more: number): Vec[][] => [
    box(-7.4, FLOOR - more, 7.4, TOP + more),
    ...[
      [-5.6, -1.6],
      [GATE.fat, -1.35],
      [GATE.brain, -1.35],
    ].map(([x, y]) => box(x! - 0.2 - more, y!, x! + 0.2 + more, FLOOR)),
  ];
  return group({ key: "vessel" }, [
    ...all(0.08).map((l, i) =>
      facets([l], BODY.wall, { key: `wall${i}`, ...BEHIND }),
    ),
    ...all(0).map((l, i) =>
      facets([l], BODY.blood, { key: `inside${i}`, ...BEHIND }),
    ),
  ]);
};
/** One fatty acid's carbons, and the ketones they make. */
function carbons(t: number): Element[] {
  const u = eased(t, 1.6, 2);
  const [gap, y0, y1] = [0.21, 2.42, 1.28];
  const chain = Array.from({ length: CHAIN.carbons }, (_, i): Vec => [
    2.75 + gap * i,
    y0,
  ]);
  const apart = chain.map(([x], i): Vec => [
    lerp(x, x - 0.55 + 0.37 * Math.floor(i / CHAIN.each), u),
    lerp(y0, y1, u),
  ]);
  const bonds = (all: readonly Vec[], cut: boolean): Vec[][] =>
    all
      .slice(1)
      .flatMap((q, i) =>
        cut && (i + 1) % CHAIN.each === 0 ? [] : [[all[i]!, q]],
      );
  const beads = (key: string, all: readonly Vec[], cut: boolean, c: string) =>
    group({ key }, [
      lines(bonds(all, cut), 0.05, { key: "bonds", stroke: c }),
      dots(
        all.map(([x, y]) => [x, y, 0.085] as const),
        c,
        { key: "beads", ...BEHIND },
      ),
    ]);
  return part(
    "carbons",
    [
      beads("chain", chain, false, HUE.acid),
      ...small("chainSaid", ["one fatty acid, 16 carbons long"], [2.65, 2.7]),
      ...(u > 0.01
        ? [
            beads("fours", apart, u > 0.3, HUE.ketone),
            arrow(
              "turns",
              [
                [4.3, 2.18],
                [4.3, 1.62],
              ],
              HUE.quiet,
              0.05,
            ),
            ...small(
              "foursSaid",
              ["can make four ketones, of 4 carbons each"],
              [2.2, 0.82],
            ),
          ]
        : []),
    ],
    comes(t, 2),
  );
}
function made({ step: t }: KetoBuild): Element[] {
  const n = saidAt(t);
  const level = at(INSULIN, t);
  const [low, high] = [0.98, 2.4];
  const x = -6.75;
  return [
    vessel(),
    pancreas(),
    fatStore("fatCells", [-3.25, -1.98]),
    group({ key: "liver" }, liverAlone()),
    group({ key: "muscle" }, muscleAlone()),
    brain(),
    ...insulin(
      "insulinInBlood",
      INSULIN_AT.map((p, i) => ({
        at: p,
        size: i === 1 ? 1 : clamp((level - 0.3 - 0.1 * i) / 0.12),
      })),
    ),
    ...bits("sugar", "sugar", moving("sugar", t)),
    ...bits("fattyAcids", "acid", moving("acid", t)),
    ...bits("ketones", "ketone", moving("ketone", t)),
    group({ key: "insulinLevel" }, [
      facets([box(x - 0.32, low, x + 0.32, high)], BODY.insulin, {
        key: "column",
        opacity: 0.2,
        ...BEHIND,
      }),
      facets(
        [box(x - 0.32, low, x + 0.32, lerp(low, high, level))],
        BODY.insulin,
        { key: "fill", ...BEHIND },
      ),
      facets([markOf("insulin", [x, high + 0.3], 0.2)], BODY.insulin, {
        key: "mark",
        ...BEHIND,
      }),
      word("said", "insulin", [x, low - 0.36], 0.28),
    ]),
    ...MADE_NOTES.flatMap((says, i) =>
      part(
        `note${i}`,
        small("says", says, [-5.95, 2.72 - 0.8 * (i - 1)]),
        i === 0 ? 0 : comes(t, i),
      ),
    ),
    ...carbons(t),
    word("pancreasSaid", "pancreas", [-6.1, -3.28], 0.28),
    word(
      "fatSaid",
      n === 0 ? "fat cells: keep fat" : "fat cells: let fat out",
      [-3.25, -3.28],
      0.28,
    ),
    word(
      "liverSaid",
      n < 2 ? "liver" : n < 4 ? "liver: makes ketones" : "liver: glucose too",
      [0, -3.28],
      0.28,
    ),
    word(
      "muscleSaid",
      n < 2 ? "muscle" : n < 3 ? "muscle: burns fat" : "muscle: burns both",
      [3.45, -3.28],
      0.28,
    ),
    word(
      "brainSaid",
      n < 3 ? "brain" : n < 4 ? "brain: ketones" : "brain: glucose too",
      [6.4, -3.28],
      0.28,
    ),
    ...titles("Why the liver makes ketones", MADE_SAID[n]!),
  ];
}

// ----- How high they go -------------------------------------------------------------------------------------------

/** Beta-hydroxybutyrate in the blood, in mmol/L, as reviews give it (Kolb and others, 2021; Cunnane and others, 2016). */
export const LEVELS: readonly {
  readonly key: string;
  readonly head: string;
  readonly says: string;
  readonly from: number;
  readonly to: number;
}[] = [
  {
    key: "ordinary",
    head: "An ordinary day and night",
    says: "highest between meals",
    from: 0.1,
    to: 0.4,
  },
  {
    key: "days",
    head: "1 to 2 days without food",
    says: "two reviews, which differ",
    from: 0.5,
    to: 2,
  },
  {
    key: "weeks",
    head: "2 to 3 weeks without food",
    says: "in one review",
    from: 5,
    to: 7,
  },
  {
    key: "diet",
    head: "1 to 3 weeks of a ketogenic diet",
    says: "very little carbohydrate",
    from: 0.5,
    to: 5,
  },
  {
    key: "ketoacidosis",
    head: "Diabetic ketoacidosis",
    says: "an emergency",
    from: 3,
    to: 25,
  },
];
export const SCALE = { low: 0.05, high: 30, left: -2.35, right: 7.2 } as const;
export const acrossTo = (level: number): number =>
  lerp(
    SCALE.left,
    SCALE.right,
    libm.log(level / SCALE.low) / libm.log(SCALE.high / SCALE.low),
  );
const TICKS = [0.1, 0.5, 1, 5, 10, 25] as const;
export const LEVELS_SAID = [
  "There are always a few ketones in the blood, more of them between meals.",
  "Without food they rise within a day or two.",
  "Over weeks they rise further, and then stay at about the same level.",
  "On a diet with very little carbohydrate they rise as well, mostly less far.",
  "The ranges overlap. In ketoacidosis the blood has turned acid as well.",
] as const;
const ROW = (i: number): number => 2.35 - 0.95 * i;
function levels({ step: t }: KetoBuild): Element[] {
  const foot = -2.02;
  return [
    group({ key: "scale" }, [
      lines(
        TICKS.map((v) => [
          [acrossTo(v), foot],
          [acrossTo(v), 2.72],
        ]),
        0.02,
        { key: "grid", stroke: HUE.quiet, opacity: 0.45 },
      ),
      lines(
        [
          [
            [SCALE.left, foot],
            [SCALE.right, foot],
          ],
        ],
        0.04,
        { key: "axis", stroke: HUE.quiet },
      ),
      ...TICKS.map((v) =>
        word(`tick${v}`, `${v}`, [acrossTo(v), foot - 0.36], 0.26),
      ),
      word("unit", "mmol/L", [SCALE.left - 0.15, foot - 0.36], 0.26, "right"),
    ]),
    ...part(
      "ketosisFrom",
      [
        lines(
          Array.from({ length: 16 }, (_, i) => [
            [acrossTo(0.5), foot + 0.3 * i],
            [acrossTo(0.5), foot + 0.3 * i + 0.17],
          ]),
          0.045,
          { key: "line", stroke: HUE.ketone },
        ),
        word(
          "said",
          "often called ketosis from here",
          [acrossTo(0.5) + 0.12, 2.88],
          0.24,
          "left",
        ),
      ],
      comes(t, 1),
    ),
    ...LEVELS.flatMap((l, i) => {
      const y = ROW(i);
      const grows = i === 0 ? 1 : eased(t, i - 0.7, i);
      const [a, b] = [acrossTo(l.from), acrossTo(l.to)];
      return part(
        l.key,
        [
          word("head", l.head, [-7.45, y], 0.29, "left"),
          ...small(
            "says",
            [`${l.from} to ${l.to} mmol/L, ${l.says}`],
            [-7.45, y - 0.34],
            "left",
            0.24,
          ),
          facets(
            [box(a, y - 0.24, lerp(a, b, grows), y + 0.08)],
            i === 4 ? HUE.danger : HUE.ketone,
            { key: "bar", ...BEHIND },
          ),
        ],
        comes(t, i),
      );
    }),
    ...small(
      "note",
      [
        "Beta-hydroxybutyrate, the ketone there is most of. From 0.1 to 1 is as long here as from 1 to 10 (a log scale):",
        "on an even scale the first bar would be too short to see. These are ranges that reviews give, not targets.",
      ],
      [-7.45, -2.86],
      "left",
      0.24,
    ),
    ...titles("How high ketones go", LEVELS_SAID[saidAt(t)]!),
  ];
}

// ----- What the brain runs on ---------------------------------------------------------------------------------------

/** The share of the brain's fuel that is ketones, in percent, and where its glucose comes from. */
export const SHARES: readonly {
  readonly key: string;
  readonly head: string;
  readonly share: number;
  readonly said: string;
  readonly glucose: string;
}[] = [
  {
    key: "night",
    head: "After a night without food",
    share: 5,
    said: "less than 5%",
    glucose:
      "The glucose: about half made new after 14 hours, the rest from the liver's store.",
  },
  {
    key: "days",
    head: "After 3.5 days (9 people)",
    share: 25,
    said: "about 25%",
    glucose: "The glucose: nearly all made new, 93% of it by 42 hours.",
  },
  {
    key: "weeks",
    head: "After 5 to 6 weeks (3 patients)",
    share: 60,
    said: "almost 60%",
    glucose:
      "The glucose: all made new, about 86 g a day, half by the liver, half by the kidneys.",
  },
  {
    key: "diet",
    head: "With food: 4 days of a ketogenic diet (10 people)",
    share: 33,
    said: "about 33%",
    glucose: "Estimated from scans. The diet was very high in fat.",
  },
];
/** Marks in the brain: each is a twentieth of its fuel. */
export const MARKS = 20;
export const marksAt = (t: number): number =>
  Math.round(
    (MARKS *
      at(
        SHARES.map((s) => s.share),
        t,
      )) /
      100,
  );
const BRAIN_SEATS: readonly Vec[] = Array.from({ length: MARKS }, (_, i) => {
  const row = Math.floor(i / 5);
  return [-6.55 + 0.6 * (i % 5) + (row % 2) * 0.24, 1.98 - 0.42 * row] as const;
});
export const BRAIN_SAID = [
  "After a night, the brain runs almost wholly on glucose.",
  "In a few days ketones take over about a quarter of its fuel.",
  "In weeks they give more than half. It never does without glucose altogether.",
  "With food as well, the more ketones in the blood, the more the brain takes.",
] as const;
const BAR = { x: -1.95, long: 6.6 } as const;
function brainRuns({ step: t }: KetoBuild): Element[] {
  const n = marksAt(t);
  const seats = BRAIN_SEATS.map((p) => ({ at: p, size: 1.35 }));
  return [
    group({ key: "bigBrain", at: [-17.35, 4.55], scale: 1.9 }, [brain()]),
    ...bits("ketoneMarks", "ketone", seats.slice(0, n)),
    ...bits("glucoseMarks", "sugar", seats.slice(n)),
    ...small(
      "marksSaid",
      ["Each mark is a twentieth", "of the brain's fuel."],
      [-5.35, -1.45],
      "center",
    ),
    ...bits("keyKetone", "ketone", [{ at: [-6.85, -2.18], size: 1.2 }]),
    ...small("keyKetoneSaid", ["ketones"], [-6.6, -2.27]),
    ...bits("keyGlucose", "sugar", [{ at: [-5.2, -2.18], size: 1.2 }]),
    ...small("keyGlucoseSaid", ["glucose, mostly"], [-4.95, -2.27]),
    ...SHARES.flatMap((s, i) => {
      const y = 2.62 - 1.27 * i;
      const grows = i === 0 ? 1 : eased(t, i - 0.7, i);
      const long = (BAR.long * s.share * grows) / 100;
      return part(
        `${s.key}Share`,
        [
          word("head", s.head, [BAR.x, y], 0.29, "left"),
          facets(
            [box(BAR.x, y - 0.46, BAR.x + BAR.long, y - 0.16)],
            BODY.sugar,
            { key: "glucose", ...BEHIND },
          ),
          facets([box(BAR.x, y - 0.46, BAR.x + long, y - 0.16)], HUE.ketone, {
            key: "ketones",
            ...BEHIND,
          }),
          word(
            "said",
            s.said,
            [BAR.x + BAR.long + 0.2, y - 0.41],
            0.28,
            "left",
          ),
          ...small("from", [s.glucose], [BAR.x, y - 0.77], "left", 0.24),
        ],
        comes(t, i),
      );
    }),
    ...small(
      "note",
      [
        "New glucose is made from lactate, amino acids and glycerol, and a little from acetone, itself a ketone. Most fatty acids",
        "give none. Those who went 5 to 6 weeks were patients with obesity.",
      ],
      [-7.45, -2.92],
      "left",
      0.24,
    ),
    ...titles("What the brain runs on", BRAIN_SAID[saidAt(t)]!),
  ];
}

// ----- Ketosis and ketoacidosis -------------------------------------------------------------------------------------

/** One example of each: ketones in the blood in mmol/L, fatty acids on their way, and the blood's pH, at each step. */
export const COURSE = {
  some: {
    ketones: [2, 5, 5, 5],
    fat: [4, 2, 2, 2],
    ph: [7.4, 7.4, 7.4, 7.4],
  },
  none: {
    ketones: [2, 5, 12, 20],
    fat: [4, 4, 6, 6],
    ph: [7.4, 7.4, 7.3, 7.1],
  },
} as const;
export const ACID_SAID = [
  "They begin the same way: insulin is low, fat is let out, and ketones are made.",
  "With some insulin, ketones hold back their own making, and settle at a level.",
  "With far too little, fat keeps coming, and ketones are made faster than they're used.",
  "Ketones are acids. When the blood can't take up more, it turns acid: an emergency.",
] as const;
const PH = { low: 7, high: 7.5, x0: 0.25, x1: 6.85 } as const;
const phAt = (v: number): number =>
  lerp(PH.x0, PH.x1, (v - PH.low) / (PH.high - PH.low));
const JAR = { x0: 5.27, x1: 6.97, y0: -0.48, y1: 2.12 } as const;
const jarSeat = (i: number): Vec => [
  JAR.x0 + 0.25 + 0.4 * (i % 4),
  JAR.y0 + 0.27 + 0.4 * Math.floor(i / 4),
];
/** The places for insulin in a row, all of them filled after a meal, and how many are filled in each: an example. */
export const PLACES = 5;
export const HAS = { some: 1, none: 0.25 } as const;
/** A row of places for insulin, filled from the left. */
function insulinRow(filled: number, X: (p: Vec) => Vec): Element[] {
  const R = 0.12;
  const seat = (i: number): Vec => X([0.32 + 0.33 * i, 1.98]);
  const square = ([x, y]: Vec, share: number): Vec[] =>
    box(x - R, y - R, x - R + 2 * R * share, y + R);
  const shares = Array.from({ length: PLACES }, (_, i) => clamp(filled - i));
  return [
    group({ key: "itsInsulin" }, [
      facets(
        shares.flatMap((k, i) => (k > 0 ? [square(seat(i), k)] : [])),
        BODY.insulin,
        { key: "filled", ...BEHIND },
      ),
      lines(
        shares.map((_, i) => {
          const b = square(seat(i), 1);
          return [...b, b[0]!];
        }),
        0.04,
        { key: "places", stroke: BODY.insulin },
      ),
    ]),
    word(
      "fullRow",
      "insulin: a meal fills all 5",
      X([1.93, 1.98]),
      0.24,
      "left",
    ),
  ];
}
function side(key: "some" | "none", x0: number, t: number): Element[] {
  const c = COURSE[key];
  const X = (p: Vec): Vec => [x0 + p[0], p[1]];
  const n = Math.round(at(c.ketones, t));
  const fat = Math.round(at(c.fat, t));
  const ph = at(c.ph, t);
  const some = key === "some";
  const brake = comes(t, 1);
  return [
    word(
      "head",
      some ? "Ketosis: some insulin" : "Ketoacidosis: far too little insulin",
      X([0.1, 2.76]),
      0.32,
      "left",
    ),
    word(
      "example",
      "an example: each dot is 1 mmol/L",
      X([0.1, 2.42]),
      0.24,
      "left",
    ),
    fatStore("store", X([1.05, 0.98]), 0.72),
    group({ key: "itsLiver", at: X([3.76, 1.86]), scale: 0.46 }, liverAlone()),
    ...insulinRow(some ? HAS.some : HAS.none, X),
    arrow("toLiver", [X([2.05, 0.9]), X([2.75, 0.9])], HUE.arrow),
    ...bits(
      "onTheWay",
      "acid",
      Array.from({ length: fat }, (_, i) => ({
        at: X([2.24 + 0.42 * (i % 2), 1.72 - 0.26 * Math.floor(i / 2)]),
        size: 0.8,
      })),
    ),
    arrow("toBlood", [X([4.62, 1.2]), X([5.0, 1.2])], HUE.arrow),
    group({ key: "blood" }, [
      facets(
        [
          box(
            x0 + JAR.x0 - 0.07,
            JAR.y0 - 0.07,
            x0 + JAR.x1 + 0.07,
            JAR.y1 + 0.07,
          ),
        ],
        BODY.wall,
        { key: "wall", ...BEHIND },
      ),
      facets([box(x0 + JAR.x0, JAR.y0, x0 + JAR.x1, JAR.y1)], BODY.blood, {
        key: "inside",
        ...BEHIND,
      }),
    ]),
    ...bits(
      "itsKetones",
      "ketone",
      Array.from({ length: n }, (_, i) => ({ at: X(jarSeat(i)), size: 1.25 })),
    ),
    word("storeSaid", "fat cells", X([1.05, 0.03]), 0.25),
    word("liverSaid", "liver", X([3.76, 0.17]), 0.25),
    word(
      "level",
      `${n} mmol/L`,
      X([(JAR.x0 + JAR.x1) / 2, JAR.y0 - 0.44]),
      0.28,
    ),
    ...(some
      ? part(
          "brake",
          [
            lines(
              [
                [X([5.12, -0.34]), X([1.05, -0.34]), X([1.05, -0.16])],
                [X([0.7, -0.16]), X([1.4, -0.16])],
              ],
              0.055,
              { key: "line", stroke: HUE.ketone },
            ),
            word("said", "ketones hold the fat back", X([3.1, -0.7]), 0.25),
          ],
          brake,
        )
      : part(
          "noBrake",
          [
            word("said", "nothing holds the fat back", X([2.6, -0.3]), 0.25),
            ...small(
              "sooner",
              [
                "In others the blood turns acid at far",
                "lower levels, from about 3 mmol/L.",
              ],
              X([2.6, -0.66]),
              "center",
              0.26,
            ),
          ],
          comes(t, 2),
        )),
    group({ key: "acidity" }, [
      facets([box(x0 + PH.x0, -1.62, x0 + phAt(7.3), -1.42)], HUE.sour, {
        key: "acid",
        ...BEHIND,
      }),
      facets([box(x0 + phAt(7.3), -1.62, x0 + PH.x1, -1.42)], HUE.track, {
        key: "usual",
        ...BEHIND,
      }),
      facets(
        [
          [
            X([phAt(ph), -1.4]),
            X([phAt(ph) - 0.13, -1.14]),
            X([phAt(ph) + 0.13, -1.14]),
          ],
        ],
        ph < 7.3 - 1e-9 ? HUE.danger : HUE.bar,
        { key: "now", ...BEHIND },
      ),
      word("sour", "pH below 7.3: acidosis", X([PH.x0, -1.93]), 0.24, "left"),
      word("usualSaid", "usual, about 7.4", X([PH.x1, -1.93]), 0.24, "right"),
    ]),
  ];
}
function acid({ step: t }: KetoBuild): Element[] {
  return [
    group({ key: "ketosis" }, side("some", -7.45, t)),
    group({ key: "ketoacidosis" }, side("none", 0.35, t)),
    ...part(
      "holdsBack",
      small(
        "says",
        [
          "Ketones slow the letting out of fat, and call for a",
          "little insulin. How they slow it was shown in mice.",
        ],
        [-7.2, -2.33],
        "left",
        0.24,
      ),
      comes(t, 1),
    ),
    ...part(
      "whoItHappensTo",
      [
        ...small(
          "says",
          [
            "Mostly in type 1 diabetes: before it is found, in an",
            "infection, or when insulin is missed. In type 2 as well.",
            "Signs: vomiting, belly pain, deep breathing, breath that",
            "smells of fruit, confusion. It is treated in the hospital.",
          ],
          [0.6, -2.33],
          "left",
          0.24,
        ),
        ...small(
          "rarely",
          [
            "Without diabetes ketoacidosis is rare: in breastfeeding",
            "on little carbohydrate, or with heavy drinking.",
          ],
          [-7.2, -2.98],
          "left",
          0.24,
        ),
      ],
      comes(t, 3),
    ),
    ...titles("Ketosis isn't ketoacidosis", ACID_SAID[saidAt(t)]!),
  ];
}

// ----- What the weight is -------------------------------------------------------------------------------------------

/** What six people lost in a day on each of two diets of 800 kcal, in grams, and what it was, in percent (Yang and Van Itallie, 1976). */
export const LOST = [
  {
    key: "ketogenic",
    head: "Ketogenic diet",
    grams: 466.6,
    of: { water: 61.2, fat: 35, protein: 3.8 },
  },
  {
    key: "mixed",
    head: "Mixed diet",
    grams: 277.9,
    of: { water: 37.1, fat: 59.5, protein: 3.4 },
  },
] as const;
export const PER_GRAM = 9.2 / 466.6;
/** How much more was lost on the diet with less carbohydrate after a year or more, in kg, and the 95% interval. */
export const LATER = [
  {
    key: "veryLow",
    head: "Very low in carbohydrate, compared with low fat",
    says: "13 trials, 1,415 people, a year or more (2013)",
    kg: 0.91,
    from: 0.17,
    to: 1.65,
  },
  {
    key: "low",
    head: "Low in carbohydrate, compared with balanced",
    says: "14 trials, 1,805 people, 1 to 2 years (2022)",
    kg: 0.93,
    from: 0.04,
    to: 1.81,
  },
] as const;
export const kgAt = (kg: number): number => -0.6 + 2.9 * kg;
export const WEIGHT_SAID = [
  "In the first 10 days, most of the extra weight lost was water.",
  "After a year or more, the average difference was about a kilogram.",
] as const;
function weight({ step: t }: KetoBuild): Element[] {
  const x0 = -4.55;
  return [
    ...LOST.flatMap((d, i) => {
      const y = 2.0 - 0.92 * i;
      const tones = { water: HUE.water, fat: HUE.fat, protein: HUE.protein };
      let x = x0;
      const pieces = (["water", "fat", "protein"] as const).flatMap((k) => {
        const grams = (d.grams * d.of[k]) / 100;
        const from = x;
        x += grams * PER_GRAM;
        return [
          facets([box(from, y - 0.22, x, y + 0.32)], tones[k], {
            key: k,
            ...BEHIND,
          }),
          ...(k === "protein"
            ? []
            : [
                word(
                  `${k}Said`,
                  `${k} ${Math.round(grams)} g`,
                  [(from + x) / 2, y - 0.05],
                  0.27,
                  "center",
                  INK,
                ),
              ]),
        ];
      });
      return [
        group({ key: d.key }, [
          word("head", d.head, [-7.45, y + 0.05], 0.29, "left"),
          ...small(
            "says",
            [`${Math.round(d.grams)} g a day`],
            [-7.45, y - 0.27],
            "left",
            0.24,
          ),
          ...pieces,
          word(
            "proteinSaid",
            `protein ${Math.round((d.grams * d.of.protein) / 100)} g`,
            [x + 0.12, y - 0.05],
            0.25,
            "left",
          ),
        ]),
      ];
    }),
    ...small(
      "tenDays",
      [
        "Six people with obesity, on each diet for 10 days, with 800 kcal a day in both. The fat lost was about the same.",
      ],
      [-7.45, 0.36],
      "left",
      0.24,
    ),
    ...part(
      "aYearOn",
      [
        word(
          "head",
          "How much more was lost with less carbohydrate, after a year or more",
          [-7.45, -0.3],
          0.29,
          "left",
        ),
        lines(
          [
            [
              [kgAt(0), -0.62],
              [kgAt(0), -2.12],
            ],
          ],
          0.04,
          { key: "zero", stroke: HUE.quiet },
        ),
        lines(
          [
            [
              [kgAt(0), -2.12],
              [kgAt(2), -2.12],
            ],
          ],
          0.03,
          { key: "axis", stroke: HUE.quiet },
        ),
        ...[0, 0.5, 1, 1.5, 2].map((kg) =>
          word(`kg${kg}`, `${kg} kg`, [kgAt(kg), -2.42], 0.24),
        ),
        ...LATER.map((r, i) => {
          const y = -0.85 - 0.8 * i;
          return group({ key: r.key }, [
            word("head", r.head, [-7.45, y], 0.27, "left"),
            ...small("says", [r.says], [-7.45, y - 0.32], "left", 0.24),
            lines(
              [
                [
                  [kgAt(r.from), y - 0.1],
                  [kgAt(r.to), y - 0.1],
                ],
              ],
              0.07,
              { key: "interval", stroke: HUE.bar },
            ),
            facets([round([kgAt(r.kg), y - 0.1], 0.13)], HUE.bar, {
              key: "middle",
              ...BEHIND,
            }),
            word(
              "kg",
              `${r.kg} kg (${r.from} to ${r.to})`,
              [kgAt(2) - 0.35, y - 0.19],
              0.24,
              "left",
            ),
          ]);
        }),
        ...small(
          "judged",
          [
            "The 2022 review (Cochrane) calls that probably little to no difference. Most of its diets allowed over 50 g of carbohydrate a day.",
            "The 2013 one calls it more weight lost. The 2022 numbers are for people without type 2 diabetes. Lines: 95% intervals.",
          ],
          [-7.45, -2.9],
          "left",
          0.24,
        ),
      ],
      comes(t, 1),
    ),
    ...titles("What the weight lost is", WEIGHT_SAID[saidAt(t)]!),
  ];
}

// ----- Epilepsy -----------------------------------------------------------------------------------------------------

/** Seizures after 3 months against before, in percent, in children whose medicines had not stopped them (Neal and others, 2008). */
export const SEIZURES = [
  {
    key: "onDiet",
    head: "On the diet",
    children: 54,
    percent: 62,
  },
  {
    key: "waiting",
    head: "Waiting for it",
    children: 49,
    percent: 137,
  },
] as const;
export const PER_PERCENT = 0.052;
export const EPILEPSY_SAID = [
  "In one trial, children on the diet had fewer seizures after 3 months.",
  "It is an established treatment for some children, given by a medical team.",
] as const;
/** The wall of a small vessel in the brain, and the brain beyond it. */
const WALL_X = 4.85;
const ITS_BRAIN: Vec = [-0.13, 0.1];
function epilepsy({ step: t }: KetoBuild): Element[] {
  const x0 = -1.65;
  const full = x0 + 100 * PER_PERCENT;
  return [
    ...SEIZURES.map((s, i) => {
      const y = 1.95 - 1.2 * i;
      return group({ key: s.key }, [
        word("head", s.head, [-7.45, y + 0.12], 0.3, "left"),
        ...small(
          "says",
          [`${s.children} children`],
          [-7.45, y - 0.22],
          "left",
          0.24,
        ),
        dots(
          Array.from(
            { length: s.children },
            (_, k) =>
              [
                -5.12 + 0.18 * (k % 18),
                y + 0.24 - 0.21 * Math.floor(k / 18),
                0.065,
              ] as const,
          ),
          i === 0 ? HUE.ketone : HUE.quiet,
          { key: "each", ...BEHIND },
        ),
        facets(
          [box(x0, y - 0.24, x0 + s.percent * PER_PERCENT, y + 0.28)],
          i === 0 ? HUE.ketone : HUE.quiet,
          { key: "bar", ...BEHIND },
        ),
        word(
          "percent",
          `${s.percent}%`,
          [x0 + s.percent * PER_PERCENT + 0.15, y - 0.08],
          0.31,
          "left",
        ),
      ]);
    }),
    group({ key: "before" }, [
      lines(
        [
          [
            [full, 2.42],
            [full, 0.35],
          ],
        ],
        0.04,
        { key: "line", stroke: HUE.bar },
      ),
      word("said", "seizures before: 100%", [full, 2.55], 0.25),
    ]),
    ...small(
      "trial",
      [
        "Children ages 2 to 16 whose seizures medicines had not stopped. Of 145 in the trial, 103 could be counted,",
        "and families knew which group they were in.",
      ],
      [-7.45, 0.05],
      "left",
      0.24,
    ),
    ...part(
      "reviewed",
      [
        word(
          "head",
          "What a review of 13 studies found (2020)",
          [-7.45, -0.93],
          0.29,
          "left",
        ),
        ...small(
          "says",
          [
            "It could work in children whose medicines don't stop",
            "their seizures. In adults that is uncertain. The studies",
            "were small, and the certainty low to very low.",
            "",
            "Why it works isn't settled; it may be in several ways.",
          ].filter((s) => s !== ""),
          [-7.45, -1.33],
          "left",
          0.25,
        ),
      ],
      comes(t, 1),
    ),
    ...part(
      "rareDisorder",
      [
        word(
          "head",
          "Where it is the first choice",
          [0.35, -0.93],
          0.29,
          "left",
        ),
        ...small(
          "says",
          [
            "Two rare disorders of the",
            "brain's fuel. In one, glucose",
            "can't cross well from the blood",
            "into the brain, and ketones can.",
          ],
          [0.35, -1.33],
          "left",
          0.25,
        ),
        group({ key: "itsBrain", at: ITS_BRAIN }, [brain()]),
        lines(
          [
            [
              [WALL_X, -0.87],
              [WALL_X, -2.87],
            ],
          ],
          0.06,
          {
            key: "wall",
            stroke: BODY.wall,
          },
        ),
        ...bits(
          "kept",
          "sugar",
          [-1.2, -1.6, -2.0].map((y) => ({
            at: [WALL_X - 0.27, y],
            size: 1.1,
          })),
        ),
        ...bits("crossing", "ketone", [
          { at: [WALL_X - 0.27, -2.45], size: 1.1 },
          ...TO_BRAIN.slice(0, 3).map(([x, y]) => ({
            at: [x + ITS_BRAIN[0], y + ITS_BRAIN[1]] as Vec,
            size: 1.1,
          })),
        ]),
      ],
      comes(t, 1),
    ),
    ...titles("The diet in epilepsy", EPILEPSY_SAID[saidAt(t)]!),
  ];
}

// ----- The component ----------------------------------------------------------------------------------------------

const VIEW: Readonly<Record<KetoView, (b: KetoBuild) => readonly Element[]>> = {
  made,
  levels,
  brain: brainRuns,
  acid,
  weight,
  epilepsy,
};
const SILHOUETTE: Readonly<Record<KetoView, readonly string[]>> = {
  made: ["vessel", "pancreas", "fatCells", "liver", "muscle", "brain"],
  levels: LEVELS.map((l) => l.key),
  brain: ["bigBrain"],
  acid: ["ketosis", "ketoacidosis"],
  weight: ["ketogenic", "mixed"],
  epilepsy: ["onDiet", "waiting"],
};
const INKED = [
  "body",
  "cerebrum",
  "drops",
  "bar",
  "marks",
  "water",
  "fat",
  "protein",
] as const;
export const drawKetosis = (b: KetoBuild): Element[] => [
  group(
    { key: "ketosisDrawn", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SILHOUETTE[b.shows], INKED),
  ),
];
export const KETO_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function ketoAnchors(b: KetoBuild): Record<string, Vec> {
  const { step: t } = b;
  switch (b.shows) {
    case "made":
      return {
        vessel: [-7.0, TOP + 0.04],
        pancreas: [-6.75, -2.35],
        insulinLevel: [-6.75, 1.05],
        fatCells: [-3.4, -2.3],
        liver: [-1.2, -2.6],
        muscle: [4.55, -1.95],
        brain: [6.75, -1.62],
        ...(t > 1.6 ? { carbons: [2.75, 2.42] as Vec } : {}),
      };
    case "levels":
      return Object.fromEntries(
        LEVELS.flatMap((l, i): [string, Vec][] =>
          comes(t, i) > 0.3
            ? [[l.key, [acrossTo(l.from) + 0.02, ROW(i) - 0.08]]]
            : [],
        ),
      );
    case "brain":
      return {
        bigBrain: [-5.35, 0.45],
        ...Object.fromEntries(
          SHARES.flatMap((s, i): [string, Vec][] =>
            comes(t, i) > 0.3
              ? [[`${s.key}Share`, [BAR.x + 0.02, 2.31 - 1.27 * i]]]
              : [],
          ),
        ),
      };
    case "acid":
      return {
        ketosis: [-7.45 + JAR.x0 + 0.05, 1.9],
        ketoacidosis: [0.35 + JAR.x0 + 0.05, 1.9],
        ...(t > 0.6 ? { brake: [-4.4, -0.34] as Vec } : {}),
      };
    case "weight":
      return {
        ketogenic: [-4.5, 2.0],
        mixed: [-4.5, 1.08],
        ...(t > 0.6 ? { aYearOn: [kgAt(0.91), -0.95] as Vec } : {}),
      };
    default:
      return {
        onDiet: [-1.6, 1.95],
        waiting: [-1.6, 0.75],
        ...(t > 0.6 ? { rareDisorder: [6.5, -1.25] as Vec } : {}),
      };
  }
}

const IN = (view: string): string => `is drawn with "shows": "${view}"`;
const MADE = `${IN("made")}, the default`;
const DRAWN: Readonly<Record<string, string>> = {
  vessel: MADE,
  pancreas: MADE,
  fatCells: MADE,
  liver: MADE,
  muscle: MADE,
  brain: MADE,
  sugar: MADE,
  insulinLevel: MADE,
  insulinInBlood: MADE,
  fattyAcids: `${MADE}, from step 1`,
  carbons: `${MADE}, from step 2`,
  ketones: `${MADE}, from step 2`,
  ordinary: IN("levels"),
  days: `${IN("levels")} from step 1`,
  weeks: `${IN("levels")} from step 2`,
  diet: `${IN("levels")} from step 3`,
  ketoacidosis: `${IN("acid")}, and with "levels" at step 4`,
  bigBrain: IN("brain"),
  nightShare: IN("brain"),
  daysShare: `${IN("brain")} from step 1`,
  weeksShare: `${IN("brain")} from step 2`,
  dietShare: `${IN("brain")} at step 3`,
  ketosis: IN("acid"),
  brake: `${IN("acid")} from step 1`,
  whoItHappensTo: `${IN("acid")} at step 3`,
  ketogenic: IN("weight"),
  mixed: IN("weight"),
  aYearOn: `${IN("weight")} at step 1`,
  onDiet: IN("epilepsy"),
  waiting: IN("epilepsy"),
  reviewed: `${IN("epilepsy")} at step 1`,
  rareDisorder: `${IN("epilepsy")} at step 1`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "made" why and where ketones are made, and where they go; "levels" how high they go in the blood, on one log scale; "brain" the share of its fuel that is ketones, and where the glucose comes from; "acid" ketosis beside ketoacidosis; "weight" what is lost in 10 days, and after a year or more; "epilepsy" the diet in children. */
  shows: z.enum(KETO_VIEWS).default("made"),
  /** "made": 0 after a meal, 1 fat let out, 2 ketones made, 3 sent out, 4 new glucose too. "levels": 0 an ordinary day, 1 days without food, 2 weeks, 3 a ketogenic diet, 4 ketoacidosis. "brain": 0 a night, 1 3.5 days, 2 5 to 6 weeks, 3 a ketogenic diet. "acid": 0 the same start, 1 held back, 2 not held back, 3 acid. "weight": 0 the first 10 days, 1 a year or more. "epilepsy": 0 a trial, 1 what a review found. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): KetoBuild {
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

export const Ketosis = component({
  describe:
    "Ketosis: why the liver makes ketones from fat, how high they go in the blood, what the brain runs on, how ketoacidosis differs, what the weight lost is, and the ketogenic diet in epilepsy.",
  props,
  presets: "asset",
  render: (p: Props) => drawKetosis(buildOf(p)),
  anchors: (p: Props) => ketoAnchors(buildOf(p)),
  bounds: () => KETO_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawKetosis(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
