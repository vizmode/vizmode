/**
 * What a spirometry test measures (notebooks/assets.md, "What a spirometry
 * test measures"): the blow, the lungs and the curve together, the two
 * amounts read off the curve, three shapes of blow as
 * two charts, one before and after an inhaler, and the air that stays,
 * which the test can't measure.
 *
 * One number moves it all: how many liters have come out (`outAt`). The
 * curve's height is that number, and the lung is drawn so that its area is
 * what is left in it (`lungAt`), so the two can't come apart. The head is
 * that of the breath and the cough (child-side.ts), on a larger chest.
 */

import { lined, part } from "./cell-draw.ts";
import { dots, facets, soft, strokes } from "./cell-geom.ts";
import type { Pose } from "./child-side.ts";
import { childSide, head } from "./child-side.ts";
import { component, z } from "./component.ts";
import { box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { covered } from "./one-breath.ts";
import { eased } from "./photosynthesis.ts";
import { through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const SPIROMETRY_VIEWS = [
  "test",
  "amounts",
  "shapes",
  "flow",
  "inhaler",
  "stays",
] as const;
export type SpirometryView = (typeof SPIROMETRY_VIEWS)[number];

export interface SpirometryBuild {
  readonly shows: SpirometryView;
  readonly course: number;
  readonly amount: number;
  readonly blow: number;
  readonly after: number;
  readonly out: number;
  readonly outline: string | undefined;
}

const HUE = {
  shirt: "#7fb3a6",
  lung: "#eb9d9d",
  stays: "#b9606b",
  tube: "#e6f2fa",
  lining: "#d9777c",
  muscle: "#b5413f",
  hose: "#8fa3b0",
  steel: "#7d8f9b",
  clip: "#4f8fc0",
  gone: "#8a96a3",
  first: "#d98a1f",
  usual: "#3f86c6",
  slow: "#8f74c9",
  less: "#4f9a6b",
  before: "#8f74c9",
  after: "#3f86c6",
} as const;

// ----- The blows -----------------------------------------------------------------------------------------

/** A blow, in liters and seconds: what is out after one second, what is out in all, and how long it goes on. */
export interface Blow {
  readonly first: number;
  readonly all: number;
  readonly lasts: number;
  /** How fast the quick part of the air comes, and the slow part. */
  readonly quick: number;
  readonly late: number;
}
/** Examples, for no one in particular. */
export const BLOWS = {
  usual: { first: 3.2, all: 4, lasts: 6, quick: 0.4, late: 1.1 },
  slow: { first: 1.8, all: 3.6, lasts: 10, quick: 0.4, late: 2 },
  less: { first: 2.2, all: 2.5, lasts: 6, quick: 0.3, late: 0.9 },
  after: { first: 2.4, all: 3.8, lasts: 10, quick: 0.4, late: 1.8 },
} as const satisfies Record<string, Blow>;

/** Seconds the air takes to get up to speed. */
const STARTS = 0.05;
/** A time in the blow, counted from when the air is at speed: it starts from no flow, and is soon a time like any other. */
const begun = (t: number): number => t - STARTS * (1 - libm.exp(-t / STARTS));
/** The share of a part that is out by `t`, all of it by the end. */
const gone = (t: number, slowness: number, lasts: number): number =>
  (1 - libm.exp(-begun(t) / slowness)) /
  (1 - libm.exp(-begun(lasts) / slowness));
/** How much of a blow is its quick part, so that just "first" is out after one second. */
const quickOf = (b: Blow): number => {
  const [quick, late] = [gone(1, b.quick, b.lasts), gone(1, b.late, b.lasts)];
  return (b.first / b.all - late) / (quick - late);
};
/** How many liters are out `t` seconds into a blow. */
export function outAt(b: Blow, t: number): number {
  const s = Math.min(Math.max(t, 0), b.lasts);
  const share = quickOf(b);
  return (
    b.all *
    (share * gone(s, b.quick, b.lasts) + (1 - share) * gone(s, b.late, b.lasts))
  );
}
/** How fast the air comes out then, in liters a second: how steep the curve is. */
export function fastAt(b: Blow, t: number): number {
  const s = Math.min(Math.max(t, 0), b.lasts);
  const share = quickOf(b);
  const of = (slowness: number): number =>
    libm.exp(-begun(s) / slowness) /
    (slowness * (1 - libm.exp(-begun(b.lasts) / slowness)));
  return (
    b.all *
    (1 - libm.exp(-s / STARTS)) *
    (share * of(b.quick) + (1 - share) * of(b.late))
  );
}
/** Seconds into the blow at a count of it: 1 is the end of the first second, 2 the end of the blow. */
const secondsAt = (count: number, lasts: number): number =>
  count <= 1 ? count : lerp(1, lasts, count - 1);
const liters = (v: number): string => `${v.toFixed(1)} liters`;
export const percent = (b: Blow): string =>
  `${Math.round((100 * b.first) / b.all)}%`;

// ----- The person ----------------------------------------------------------------------------------------

/** Liters that stay in the lungs after all of the usual blow, and in them at rest. Both are examples. */
export const STAYS = 1.7;
const RESTING = 2.9;
export const FULL = STAYS + BLOWS.usual.all;

const HEAD: Vec = [-5.2, 1.42];
/** The child's head beside a grown chest. */
const SMALL = 0.573;
const POSE: Pose = { air: 0, chest: 0, throat: 1, jaw: 0.3, tip: 0, shut: 0 };
const onHead = (p: Vec): Vec => {
  const [o, q] = [head(POSE)([0, 0]), head(POSE)(p)];
  return [HEAD[0] + SMALL * (q[0] - o[0]), HEAD[1] + SMALL * (q[1] - o[1])];
};
const at = ([x, y]: Vec): Vec => [HEAD[0] + x, y];
const PER = 8;
/** How many of the lung's points lie on the muscle under it. */
const FLOOR = 4 * PER + 1;
const loop = (l: readonly Vec[]): Vec[] => through(l.map(at), PER, true);
/** The lung as large as it is drawn, and smaller than it ever is, point for point. */
const LARGE = loop([
  [-1.3, -2.85],
  [-0.85, -2.6],
  [-0.15, -2.48],
  [0.55, -2.6],
  [1.02, -2.85],
  [1.1, -2.1],
  [0.97, -1.3],
  [0.66, -0.62],
  [0.15, -0.24],
  [-0.4, -0.14],
  [-0.92, -0.44],
  [-1.27, -1.1],
  [-1.36, -2],
]);
const LEAST = loop([
  [-1.22, -1.5],
  [-0.85, -1.12],
  [-0.2, -0.92],
  [0.42, -1.05],
  [0.74, -1.38],
  [0.76, -1.12],
  [0.68, -0.85],
  [0.48, -0.5],
  [0.12, -0.26],
  [-0.4, -0.16],
  [-0.86, -0.42],
  [-1.18, -0.9],
  [-1.25, -1.25],
]);
/** Twice the area between two loops taken as one going round with the other. */
const crossed = (a: readonly Vec[], b: readonly Vec[]): number =>
  a.reduce((sum, [x, y], i) => {
    const [u, v] = b[(i + 1) % b.length]!;
    return sum + x * v - y * u;
  }, 0);
const areaOf = (l: readonly Vec[]): number => crossed(l, l) / 2;
const GROWS = LARGE.map(([x, y], i): Vec => [
  x - LEAST[i]![0],
  y - LEAST[i]![1],
]);
/**
 * How far from its least to its largest the lung is with so many liters in
 * it. Its area goes by the square of that, so it is solved for exactly.
 */
export function grownAt(held: number): number {
  const want = (areaOf(LARGE) * held) / FULL;
  const [a, c] = [areaOf(GROWS), areaOf(LEAST) - want];
  const b = (crossed(LEAST, GROWS) + crossed(GROWS, LEAST)) / 2;
  const root = Math.sqrt(b * b - 4 * a * c);
  // The same root, written so that it holds as "a" goes to nothing.
  return (-2 * c) / (b + (b < 0 ? -root : root));
}
/** The lung's outline with so many liters in it: its area is a share of the full lung's. */
export const lungAt = (held: number): Vec[] => {
  const u = grownAt(held);
  return LEAST.map(([x, y], i): Vec => [
    x + u * GROWS[i]![0],
    y + u * GROWS[i]![1],
  ]);
};
const bodyAt = (held: number): Vec[] => {
  const front = -0.1 * (1 - grownAt(held));
  return through(
    [
      [0.2, 0.42],
      [0.5, 0.16],
      [0.92 + 0.5 * front, -0.42],
      [1.22 + front, -1.25],
      [1.3 + front, -2.2],
      [1.27 + front, -2.9],
      [1.05 + front, -3.25],
      [-0.15, -3.31],
      [-1.35, -3.25],
      [-1.56, -2.9],
      [-1.58, -1.7],
      [-1.5, -0.7],
      [-1.2, -0.02],
      [-0.7, 0.32],
      [-0.25, 0.3],
    ].map((p) => at(p as unknown as Vec)),
    8,
    true,
  );
};
const MOUTH = onHead([1.5, -0.7]);
const HILUM = at([-0.22, -0.5]);
/** The end of the head's own airway, which the windpipe goes on from, and a place just above it. */
const THROAT = onHead([-0.5, -3]);
const ABOVE = onHead([-0.38, -2.68]);
const BRONCHI: readonly (readonly Vec[])[] = [
  [HILUM, at([-0.55, -0.62]), at([-0.8, -0.78])],
  [HILUM, at([0.12, -0.6]), at([0.38, -0.78])],
];

/** The parts of the head, which is all of the borrowed figure but its chest. */
const HEAD_PARTS = ["head", "lining", "airway", "nose", "mouth", "eye"];
const face = (): Element => {
  const o = head(POSE)([0, 0]);
  return group(
    {
      key: "face",
      at: [HEAD[0] - SMALL * o[0], HEAD[1] - SMALL * o[1]],
      scale: SMALL,
    },
    [
      ...childSide(POSE, 0, true).filter((e) =>
        HEAD_PARTS.includes(e.key ?? ""),
      ),
      covered(POSE),
    ],
  );
};
/** The person, with so many liters in the lungs. "marked" picks out the air that will stay. */
const person = (held: number, marked: boolean, clipped = true): Element[] => {
  const lung = lungAt(held);
  const full = lungAt(FULL);
  return [
    ...part("chest", [facets([bodyAt(held)], HUE.shirt, { key: "body" })]),
    ...(held < FULL - 0.02
      ? part("wasFull", [
          lines([[...full, full[0]!]], 0.035, {
            stroke: "#ffffff",
            dash: [0.1, 0.08],
          }),
        ])
      : []),
    face(),
    ...part("inside", [
      facets([lung], HUE.lung, { key: "body" }),
      ...(marked
        ? [facets([lungAt(STAYS)], HUE.stays, { key: "staysIn" })]
        : []),
      strokes([[THROAT, HILUM], ...BRONCHI], HUE.lining, 0.18, {
        key: "lining",
      }),
      strokes([[ABOVE, THROAT, HILUM], ...BRONCHI], HUE.tube, 0.13, {
        key: "pipes",
      }),
    ]),
    ...part("diaphragm", [
      strokes(
        [lung.slice(0, FLOOR).filter((_, i) => i % 4 === 0)],
        HUE.muscle,
        0.09,
      ),
    ]),
    ...(clipped
      ? part("noseClip", [
          soft(
            [
              [
                [1.5, 0.3],
                [1.78, 0.32],
                [1.98, 0.08],
                [1.92, -0.16],
                [1.7, -0.2],
                [1.62, 0.02],
              ].map((p) => onHead(p as unknown as Vec)),
            ],
            HUE.clip,
            { key: "body" },
          ),
        ])
      : []),
  ];
};

// ----- The chart ------------------------------------------------------------------------------------------

/** Where a chart is drawn, and how much of each it shows. */
export interface Chart {
  readonly x0: number;
  readonly y0: number;
  /** Units to a second, and to a liter. */
  readonly second: number;
  readonly liter: number;
  readonly seconds: number;
  readonly liters: number;
  /** What its axes are, where they are not liters by seconds, and which numbers are written up it. */
  readonly up?: string;
  readonly along?: string;
  readonly every?: number;
}
export const CHARTS = {
  test: {
    x0: -0.55,
    y0: -2.4,
    second: 1.2,
    liter: 0.92,
    seconds: 6,
    liters: 5,
  },
  amounts: {
    x0: -6.4,
    y0: -2.4,
    second: 1.15,
    liter: 1,
    seconds: 6,
    liters: 5,
  },
  shapes: {
    x0: -6.4,
    y0: -2.4,
    second: 0.72,
    liter: 1,
    seconds: 10,
    liters: 5,
  },
  // How fast against how much: here "second" is a liter out, and "liter" one a second.
  flow: {
    x0: -6.4,
    y0: -2.4,
    second: 1.45,
    liter: 0.5,
    seconds: 5,
    liters: 10,
    up: "liters a second",
    along: "liters out",
    every: 2,
  },
} as const satisfies Record<string, Chart>;
export const onChart = (c: Chart, t: number, v: number): Vec => [
  c.x0 + t * c.second,
  c.y0 + v * c.liter,
];
const axes = (c: Chart): Element[] => {
  const [right, top] = onChart(c, c.seconds, c.liters);
  const every = c.every ?? 1;
  const heights = Array.from(
    { length: Math.ceil(c.liters / every) - 1 },
    (_, i) => every * (i + 1),
  );
  return part("axes", [
    lines(
      [
        [
          [c.x0, top],
          [c.x0, c.y0],
          [right, c.y0],
        ],
      ],
      0.045,
    ),
    lines(
      [
        ...heights.map((v): Vec[] => [
          onChart(c, 0, v),
          [c.x0 - 0.1, onChart(c, 0, v)[1]],
        ]),
        ...Array.from({ length: c.seconds }, (_, i): Vec[] => [
          onChart(c, i + 1, 0),
          [onChart(c, i + 1, 0)[0], c.y0 - 0.1],
        ]),
      ],
      0.035,
    ),
    ...heights.map((v) =>
      word(
        `up${v}`,
        `${v}`,
        [c.x0 - 0.22, onChart(c, 0, v)[1] - 0.09],
        0.26,
        "right",
      ),
    ),
    ...Array.from({ length: c.seconds }, (_, i) =>
      word(
        `along${i + 1}`,
        `${i + 1}`,
        [onChart(c, i + 1, 0)[0], c.y0 - 0.42],
        0.26,
        "center",
      ),
    ),
    word("up", c.up ?? "liters out", [c.x0 + 0.12, top - 0.02], 0.28, "left"),
    word("along", c.along ?? "seconds", [right, c.y0 - 0.82], 0.28, "right"),
  ]);
};
/** A blow's curve as far as `t`, its last point where the air is now. */
const curve = (
  key: string,
  c: Chart,
  b: Blow,
  t: number,
  color: string,
  at: (s: number) => Vec = (s) => onChart(c, s, outAt(b, s)),
): Element[] => {
  const width = 0.08;
  const end = Math.min(t, b.lasts);
  if (end <= 0.004) {
    return [];
  }
  // Close together at first, where it bends.
  const n = 60;
  const pts = Array.from({ length: n + 1 }, (_, i) =>
    at(end * (i / n) * (i / n) * (i / n)),
  );
  return part(key, [
    lines([pts], width, { key: "line", stroke: color }),
    dots([[...pts.at(-1)!, 1.4 * width]], color, { key: "now" }),
  ]);
};
/** The first second, across the chart. */
const firstSecond = (c: Chart, u: number): Element[] =>
  part(
    "firstSecond",
    [
      lines([[onChart(c, 1, 0), onChart(c, 1, c.liters - 0.35)]], 0.035, {
        stroke: HUE.first,
        dash: [0.1, 0.08],
      }),
    ],
    u,
  );
/** An amount read off a curve: from the bottom up to it. */
const height = (
  key: string,
  c: Chart,
  t: number,
  v: number,
  color: string,
  u: number,
): Element[] => {
  const [x, y] = onChart(c, t, v);
  return part(
    key,
    [
      lines(
        [
          [
            [x, c.y0 + 0.06],
            [x, y - 0.14],
          ],
          [
            [x - 0.12, y - 0.32],
            [x, y - 0.14],
            [x + 0.12, y - 0.32],
          ],
          [
            [x - 0.12, c.y0 + 0.24],
            [x, c.y0 + 0.06],
            [x + 0.12, c.y0 + 0.24],
          ],
        ],
        0.05,
        { stroke: color },
      ),
      dots([[x, y, 0.13]], color),
    ],
    u,
  );
};

const titles = (one: string, two: string): Element[] => [
  word("title", one, [-7.45, 3.85], 0.44, "left"),
  word("titleToo", two, [-7.45, 3.35], 0.31, "left"),
];
const paragraph = (
  key: string,
  said: readonly string[],
  [x, y]: Vec,
  size = 0.28,
  fill?: string,
): Element[] =>
  said.map((s, i) =>
    word(`${key}${i}`, s, [x, y - 1.36 * size * i], size, "left", fill),
  );
const EXAMPLE = "An example, for no one in particular.";

// ----- The test --------------------------------------------------------------------------------------------

const TOLD: readonly string[] = [
  "You sit with a soft clip on your nose and your lips tight around a tube.",
  "You breathe in as far as you can, so your lungs are full.",
  "Then you blow out as hard as you can. Here most of it comes out in the first second.",
  "You keep blowing until no more comes out.",
];
export const LAST = 3;
/** Liters out, and liters still in the lungs, at a count of the test. */
export const testAt = (
  course: number,
): {
  readonly seconds: number;
  readonly out: number;
  readonly held: number;
} => {
  if (course <= 1) {
    return {
      seconds: 0,
      out: 0,
      held: lerp(RESTING, FULL, eased(course, 0, 1)),
    };
  }
  const seconds = secondsAt(course - 1, BLOWS.usual.lasts);
  const out = outAt(BLOWS.usual, seconds);
  return { seconds, out, held: FULL - out };
};
/** The mouthpiece, and the tube from it to the machine, whose screen the chart is. */
const FRAME: readonly [number, number, number, number] = [
  -1.62, -3.36, 7.42, 2.82,
];
const machine = (): Element[] => [
  ...part("mouthpiece", [
    facets(
      [box(MOUTH[0] - 0.06, MOUTH[1] - 0.13, MOUTH[0] + 0.5, MOUTH[1] + 0.13)],
      "#c9d6df",
      { key: "body" },
    ),
  ]),
  ...part("tubing", [
    lines(
      [
        [
          [MOUTH[0] + 0.48, MOUTH[1]],
          [FRAME[0], MOUTH[1]],
        ],
      ],
      0.2,
      { stroke: HUE.hose, cap: "butt" },
    ),
  ]),
  ...part("spirometer", [
    lines(
      [[...box(FRAME[0], FRAME[1], FRAME[2], FRAME[3]), [FRAME[0], FRAME[1]]]],
      0.07,
      { stroke: HUE.steel },
    ),
  ]),
];
/** Air on its way, the arrow as long as the air is fast. */
const flowing = (course: number): Element[] => {
  const from = MOUTH[0] + 0.62;
  const y = MOUTH[1] + 0.42;
  const arrow = (a: number, b: number): Element => {
    const d = b > a ? -0.16 : 0.16;
    return lines(
      [
        [
          [a, y],
          [b, y],
        ],
        [
          [b + d, y + 0.13],
          [b, y],
          [b + d, y - 0.13],
        ],
      ],
      0.07,
      { stroke: HUE.usual },
    );
  };
  if (course > 0.05 && course < 0.95) {
    return part("airIn", [arrow(from + 1, from)]);
  }
  const { seconds } = testAt(course);
  const fast = fastAt(BLOWS.usual, seconds);
  return course <= 1 || fast < 0.25
    ? []
    : part("airOut", [arrow(from, from + Math.min(1.7, 0.3 + 0.24 * fast))]);
};
const test = (b: SpirometryBuild): Element[] => {
  const c = CHARTS.test;
  const { seconds, out, held } = testAt(b.course);
  const [one, all] = [eased(b.course, 1.9, 2), eased(b.course, 2.8, 3)];
  const u = BLOWS.usual;
  const now = onChart(c, seconds, out);
  return [
    ...person(held, false),
    ...machine(),
    ...flowing(b.course),
    ...axes(c),
    ...firstSecond(c, one),
    ...curve("trace", c, u, seconds, HUE.usual),
    ...part(
      "sameNow",
      [
        lines([[[c.x0, now[1]], now]], 0.03, {
          stroke: HUE.usual,
          dash: [0.08, 0.08],
        }),
      ],
      out > 0.05 ? 0.8 : 0,
    ),
    ...part(
      "firstSaid",
      [
        dots([[...onChart(c, 1, u.first), 0.12]], HUE.first),
        ...paragraph(
          "line",
          ["in the first second:", liters(u.first)],
          [onChart(c, 1, 0)[0] + 0.22, onChart(c, 0, 2)[1]],
          0.3,
          HUE.first,
        ),
      ],
      one,
    ),
    ...part(
      "allSaid",
      [
        word(
          "line",
          `in all: ${liters(u.all)}`,
          [onChart(c, 6, 0)[0], onChart(c, 0, u.all)[1] + 0.26],
          0.3,
          "right",
          HUE.usual,
        ),
      ],
      all,
    ),
    ...(out > 0.05
      ? part("goneSaid", [
          lines(
            [
              [
                [-3.82, -1.62],
                [-4.45, -1.95],
              ],
            ],
            0.03,
          ),
          ...paragraph(
            "line",
            ["gone from", "the lungs:", liters(out)],
            [-3.72, -1.35],
          ),
        ])
      : []),
    word("example", EXAMPLE, [c.x0, c.y0 - 0.82], 0.24, "left"),
    ...titles(
      "How much air can you blow out, and how fast?",
      TOLD[Math.min(LAST, Math.ceil(b.course - 0.1))]!,
    ),
  ];
};

// ----- The two amounts -------------------------------------------------------------------------------------

/** The bar that sets one amount beside the other: its left end, its foot, its length for all of it, and how tall. */
export const BAR = { x: 1.75, y: -1.55, long: 5.2, tall: 0.5 } as const;
const amounts = (b: SpirometryBuild): Element[] => {
  const c = CHARTS.amounts;
  const u = BLOWS.usual;
  const [all, ratio] = [
    eased(b.amount, 0.05, 0.95),
    eased(b.amount, 1.05, 1.95),
  ];
  const { x, y, long, tall } = BAR;
  return [
    ...axes(c),
    ...curve("trace", c, u, u.lasts, HUE.usual),
    ...firstSecond(c, 1),
    ...height("fev1", c, 1, u.first, HUE.first, 1),
    ...height("fvc", c, u.lasts, u.all, HUE.usual, all),
    ...paragraph(
      "first",
      [
        "Out in the first second:",
        liters(u.first),
        "On a report this is FEV1.",
      ],
      [x, 2.2],
      0.32,
      HUE.first,
    ),
    ...part(
      "allSaid",
      paragraph(
        "line",
        ["Out in all:", liters(u.all), "On a report this is FVC."],
        [x, 0.55],
        0.32,
        HUE.usual,
      ),
      all,
    ),
    ...part(
      "ratio",
      [
        facets([box(x, y, x + long, y + tall)], HUE.usual, { key: "all" }),
        facets([box(x, y, x + (long * u.first) / u.all, y + tall)], HUE.first, {
          key: "firstPart",
        }),
        ...paragraph(
          "line",
          [
            `${u.first.toFixed(1)} of ${u.all.toFixed(1)} is ${percent(u)}: the share that`,
            "came out in the first second.",
          ],
          [x, y - 0.45],
          0.3,
        ),
      ],
      ratio,
    ),
    word("example", EXAMPLE, [c.x0, c.y0 - 0.82], 0.24, "left"),
    ...titles(
      "Two amounts are read off the curve",
      "How much came out in the first second, and how much came out in all.",
    ),
  ];
};

// ----- Three shapes ----------------------------------------------------------------------------------------

const THREE: readonly {
  readonly key: "usual" | "slow" | "less";
  readonly said: string;
  readonly more: readonly string[];
}[] = [
  { key: "usual", said: "usual", more: ["most of it out in the first second"] },
  {
    key: "slow",
    said: "comes out slowly",
    more: ["the airways may be narrow,", "as they can be in asthma or COPD"],
  },
  {
    key: "less",
    said: "less air in all",
    more: [
      "there can be many reasons, and",
      "it takes other tests to know why",
    ],
  },
];
/** The three by name, each with its numbers once it is over. */
const three = (done: number): Element[] =>
  THREE.flatMap(({ key, said, more }, i) => {
    const w = BLOWS[key];
    const y = 2.15 - 1.95 * i;
    return part(`${key}Said`, [
      word("name", said, [1.75, y], 0.36, "left", HUE[key]),
      ...paragraph("why", more, [1.75, y - 0.42], 0.26),
      ...part(
        "numbers",
        [
          word(
            "numbers",
            `${w.first.toFixed(1)} of ${w.all.toFixed(1)} liters in the first second: ${percent(w)}`,
            [1.75, y - 0.42 - 0.38 * more.length],
            0.26,
            "left",
          ),
        ],
        done,
      ),
    ]);
  });
const shapes = (b: SpirometryBuild): Element[] => {
  const c = CHARTS.shapes;
  const t = secondsAt(b.blow, c.seconds);
  const done = eased(b.blow, 1.85, 2);
  return [
    ...axes(c),
    ...firstSecond(c, 1),
    word(
      "firstName",
      "the first second",
      [onChart(c, 1, 0)[0] + 0.12, onChart(c, 0, 4.5)[1]],
      0.26,
      "left",
      HUE.first,
    ),
    ...THREE.toReversed().flatMap(({ key }) =>
      curve(key, c, BLOWS[key], t, HUE[key]),
    ),
    ...three(done),
    word(
      "example",
      "Examples, for no one in particular.",
      [c.x0, c.y0 - 0.82],
      0.24,
      "left",
    ),
    ...titles(
      "The shape of the blow is a clue",
      "It doesn't say by itself what someone has. The care team reads it with everything else.",
    ),
  ];
};

/** The same three blows, how fast the air comes against how much is out. */
const flow = (b: SpirometryBuild): Element[] => {
  const c = CHARTS.flow;
  const t = secondsAt(b.blow, CHARTS.shapes.seconds);
  return [
    ...axes(c),
    ...THREE.toReversed().flatMap(({ key }) =>
      curve(key, c, BLOWS[key], t, HUE[key], (s) =>
        onChart(c, outAt(BLOWS[key], s), fastAt(BLOWS[key], s)),
      ),
    ),
    ...three(eased(b.blow, 1.85, 2)),
    word(
      "example",
      "Examples, for no one in particular.",
      [c.x0, c.y0 - 0.82],
      0.24,
      "left",
    ),
    ...titles(
      "The same blows, by how fast the air comes out",
      "It is fastest near the start, then slows until no more comes. A report may show this chart too.",
    ),
  ];
};

// ----- Before and after an inhaler -------------------------------------------------------------------------

const puffer = ([x, y]: Vec): Element[] =>
  part("reliever", [
    facets([box(x - 0.2, y + 0.2, x + 0.2, y + 0.95)], "#b9c6cf", {
      key: "can",
    }),
    facets(
      [
        [
          [x - 0.3, y + 0.6],
          [x - 0.3, y - 0.08],
          [x - 0.95, y - 0.2],
          [x - 0.95, y - 0.66],
          [x + 0.3, y - 0.52],
          [x + 0.3, y + 0.6],
        ],
      ],
      "#4a86c5",
      { key: "body" },
    ),
  ]);
const inhaler = (b: SpirometryBuild): Element[] => {
  const c = CHARTS.shapes;
  const [w, v] = [BLOWS.slow, BLOWS.after];
  const drawn = b.after <= 0 ? 0 : secondsAt(2 * b.after, v.lasts);
  const said = eased(b.after, 0.4, 0.6);
  return [
    ...axes(c),
    ...firstSecond(c, 1),
    ...curve("before", c, w, w.lasts, HUE.before),
    ...curve("after", c, v, drawn, HUE.after),
    word(
      "beforeSaid",
      "before",
      [onChart(c, 6, 0)[0], onChart(c, 0, 2.95)[1]],
      0.3,
      "left",
      HUE.before,
    ),
    ...part(
      "afterSaid",
      [
        word(
          "line",
          "after",
          [onChart(c, 6, 0)[0], onChart(c, 0, 4)[1]],
          0.3,
          "left",
          HUE.after,
        ),
      ],
      eased(b.after, 0.7, 0.9),
    ),
    ...puffer([3.2, 1.75]),
    ...paragraph(
      "why",
      [
        "The NHS says you may be",
        "asked to use an inhaler and",
        "do the test again after",
        "a short break.",
      ],
      [1.75, 0.6],
    ),
    ...part("beforeNumber", [
      word(
        "line",
        `before: ${liters(w.first)} in the first second`,
        [1.75, -1.25],
        0.27,
        "left",
        HUE.before,
      ),
    ]),
    ...part(
      "afterNumber",
      [
        word(
          "line",
          `after: ${liters(v.first)} in the first second`,
          [1.75, -1.68],
          0.27,
          "left",
          HUE.after,
        ),
      ],
      said,
    ),
    ...part(
      "vary",
      paragraph(
        "vary",
        ["In this example it changes.", "For some people it may not."],
        [1.75, -2.3],
        0.27,
      ),
      said,
    ),
    word("example", EXAMPLE, [c.x0, c.y0 - 0.82], 0.24, "left"),
    ...titles(
      "Sometimes the test is done again after an inhaler",
      "This helps check if using an inhaler affects the result.",
    ),
  ];
};

// ----- What stays -------------------------------------------------------------------------------------------

/** The column of all the air in the full lungs: its left side and foot, how wide, and units to a liter. */
export const COLUMN = { x: -1.4, y: -3.1, wide: 1.5, liter: 0.98 } as const;
const stays = (b: SpirometryBuild): Element[] => {
  const out = BLOWS.usual.all * eased(b.out, 0, 1);
  const held = FULL - out;
  const { x, y, wide, liter } = COLUMN;
  const [low, now, top] = [
    y + STAYS * liter,
    y + held * liter,
    y + FULL * liter,
  ];
  return [
    ...person(held, true, false),
    ...part("column", [
      facets([box(x, y, x + wide, low)], HUE.stays, { key: "body" }),
      ...(now > low + 0.01
        ? [facets([box(x, low, x + wide, now)], HUE.lung, { key: "toCome" })]
        : []),
    ]),
    ...(out > 0.02
      ? part("measured", [
          lines([[...box(x, now, x + wide, top), [x, now]]], 0.05, {
            key: "line",
            stroke: HUE.usual,
            dash: [0.12, 0.09],
          }),
        ])
      : []),
    word("columnSaid", "the air in the lungs", [x, top + 0.14], 0.3, "left"),
    ...paragraph(
      "out",
      out > 0.02
        ? ["Out, and measured:", liters(out)]
        : ["The lungs are full."],
      [x + wide + 0.35, lerp(low, top, 0.55)],
      0.34,
      HUE.usual,
    ),
    ...paragraph(
      "stay",
      [
        "This stays in the lungs. This test",
        "can't tell how much it is, so how",
        "much is drawn is only an example.",
      ],
      [x + wide + 0.35, lerp(y, low, 0.68)],
      0.32,
    ),
    ...titles(
      "Air stays in the lungs even after the longest breath out",
      "This test counts only the air that comes out. Other tests can measure what stays.",
    ),
  ];
};

// ----- The drawing -------------------------------------------------------------------------------------------

const VIEW: Readonly<
  Record<SpirometryView, (b: SpirometryBuild) => Element[]>
> = { test, amounts, shapes, flow, inhaler, stays };
export const drawSpirometry = (b: SpirometryBuild): Element[] => [
  group(
    { key: "spirometry", trueColor: true, scaleWidth: true },
    lined(
      VIEW[b.shows](b),
      b.outline,
      [
        "chest",
        "face",
        "mouthpiece",
        "ratio",
        "reliever",
        "column",
        "usual",
        "slow",
        "less",
        "trace",
        "before",
        "after",
      ],
      ["body", "all", "firstPart", "now", "can"],
    ),
  ),
];
export const SPIROMETRY_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function spirometryAnchors(b: SpirometryBuild): Record<string, Vec> {
  const here = drawnKeys(drawSpirometry({ ...b, outline: undefined }));
  const t = CHARTS.test;
  const s = CHARTS.shapes;
  const a = CHARTS.amounts;
  const u = BLOWS.usual;
  const { seconds, out } = testAt(b.course);
  // Each on as much of its curve as is drawn.
  const blown = secondsAt(b.blow, s.seconds);
  const again = b.after <= 0 ? 0 : secondsAt(2 * b.after, s.seconds);
  const speed = (w: Blow): Vec => {
    const t0 = Math.min(0.4, blown);
    return onChart(CHARTS.flow, outAt(w, t0), fastAt(w, t0));
  };
  const middle = (w: Blow, drawn: number): Vec => {
    const t0 = Math.min(4, drawn);
    return onChart(s, t0, outAt(w, t0));
  };
  const all: Record<SpirometryView, Record<string, Vec>> = {
    test: {
      noseClip: onHead([1.8, 0.1]),
      mouthpiece: [MOUTH[0] + 0.25, MOUTH[1]],
      inside: at([-0.4, -0.75]),
      spirometer: [FRAME[2], FRAME[3]],
      trace: onChart(t, seconds, out),
      firstSecond: onChart(t, 1, 4.65),
    },
    amounts: {
      trace: onChart(a, 2, outAt(u, 2)),
      firstSecond: onChart(a, 1, 4.65),
      fev1: onChart(a, 1, u.first),
      fvc: onChart(a, u.lasts, u.all),
      ratio: [BAR.x + BAR.long / 2, BAR.y + BAR.tall],
    },
    shapes: {
      firstSecond: onChart(s, 1, 4.65),
      usual: middle(u, blown),
      slow: middle(BLOWS.slow, blown),
      less: middle(BLOWS.less, blown),
    },
    flow: {
      usual: speed(u),
      slow: speed(BLOWS.slow),
      less: speed(BLOWS.less),
    },
    inhaler: {
      firstSecond: onChart(s, 1, 4.65),
      before: middle(BLOWS.slow, 4),
      after: middle(BLOWS.after, again),
      reliever: [3.2, 2.7],
    },
    stays: {
      staysIn: at([-0.4, -0.75]),
      column: [COLUMN.x + COLUMN.wide / 2, COLUMN.y + STAYS * COLUMN.liter],
      measured: [COLUMN.x + COLUMN.wide / 2, COLUMN.y + FULL * COLUMN.liter],
    },
  };
  return Object.fromEntries(
    Object.entries(all[b.shows]).filter(([k]) => here.has(k)),
  );
}

const IN = (shows: string, when = ""): string =>
  `is drawn with "shows": "${shows}"${when}`;
const DRAWN: Readonly<Record<string, string>> = {
  noseClip: IN("test"),
  mouthpiece: IN("test"),
  spirometer: IN("test"),
  inside: `${IN("test")} or "stays"`,
  airIn: IN("test", ', between "course" 0 and 1'),
  airOut: IN("test", ', between "course" 1 and 3'),
  trace: `${IN("test", ', after "course" 1')}, or "amounts"`,
  firstSecond: `${IN("amounts")}, "shapes" or "inhaler", or "test" from "course" 2`,
  fev1: IN("amounts"),
  fvc: IN("amounts", ', from "amount" 1'),
  ratio: IN("amounts", ', at "amount" 2'),
  usual: `${IN("shapes")} or "flow", once "blow" is more than 0`,
  slow: `${IN("shapes")} or "flow", once "blow" is more than 0`,
  less: `${IN("shapes")} or "flow", once "blow" is more than 0`,
  before: IN("inhaler"),
  after: IN("inhaler", ', once "after" is more than 0'),
  reliever: IN("inhaler"),
  staysIn: IN("stays"),
  column: IN("stays"),
  measured: IN("stays", ', once "out" is more than 0'),
};

const props = z.object({
  asset: z.string().optional(),
  /** "test" the person, the lungs and the curve together; "amounts" the two amounts on the curve; "shapes" three blows; "flow" the same three, how fast against how much; "inhaler" one before and after; "stays" the air it can't measure. */
  shows: z.enum(SPIROMETRY_VIEWS).default("test"),
  /** "test": 0 before, 1 breathed in, 2 one second into the blow, 3 all out. */
  course: z.number().default(LAST),
  /** "amounts": 0 the first second, 1 all of it, 2 the one as a share of the other. */
  amount: z.number().default(2),
  /** "shapes" and "flow": 0 not begun, 1 after the first second, 2 all out. */
  blow: z.number().default(2),
  /** "inhaler": 0 only the blow before, 1 the blow after too. */
  after: z.number().default(1),
  /** "stays": 0 the lungs full, 1 all out that can come out. */
  out: z.number().default(1),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): SpirometryBuild {
  const ranges = [
    ["course", LAST, "before the breath in", "all out"],
    ["amount", 2, "the first second", "the share"],
    ["blow", 2, "not begun", "all out"],
    ["after", 1, "before the inhaler", "after it"],
    ["out", 1, "the lungs full", "all out"],
  ] as const;
  for (const [key, last, from, to] of ranges) {
    if (p[key] < 0 || p[key] > last) {
      throw new RenderError(
        `"${key}" goes from 0, ${from}, to ${last}, ${to}, and not ${p[key]}`,
        key,
      );
    }
  }
  return {
    shows: p.shows,
    course: p.course,
    amount: p.amount,
    blow: p.blow,
    after: p.after,
    out: p.out,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

export const Spirometry = component({
  describe:
    "What a spirometry test measures: a blow, the lungs emptying and the curve it draws; FEV1, FVC and their ratio; three shapes of blow; and the air that stays.",
  props,
  presets: "asset",
  render: (p: Props) => drawSpirometry(buildOf(p)),
  anchors: (p: Props) => spirometryAnchors(buildOf(p)),
  bounds: () => SPIROMETRY_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawSpirometry({ ...p, outline: undefined }));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
