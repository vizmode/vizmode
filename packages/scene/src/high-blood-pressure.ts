/**
 * What high blood pressure is, and what years of it do: the push of the
 * blood on an artery's wall over three beats, a small artery and a larger
 * one cut across, and the heart, the brain, a kidney and an eye
 * (notebooks/assets.md, "What high blood pressure does").
 *
 * Two times are kept apart. `beats` counts heartbeats and moves only the
 * push and the walls that give to it; `years` goes from a usual pressure
 * to years of a high one, and while it moves nothing beats. A small
 * artery's one measure, how wide its way through is, is the same
 * wherever a small artery is drawn.
 */

import { lined } from "./cell-draw.ts";
import {
  TAU,
  add,
  closedAll,
  dist,
  dots,
  facets,
  hoops,
  ramp,
  ribbon,
  rings,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import { shown } from "./child-side.ts";
import { component, z } from "./component.ts";
import { box, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path } from "./draw.ts";
import { drawFed } from "./fed-organ.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { oval, through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const PRESSURE_VIEWS = [
  "pressure",
  "small artery",
  "larger artery",
  "body",
  "heart",
  "brain",
  "kidney",
  "eye",
] as const;
export type PressureView = (typeof PRESSURE_VIEWS)[number];
/** How many beats are on the chart. */
export const BEATS = 3;

export interface PressureBuild {
  readonly shows: PressureView;
  readonly beats: number;
  readonly years: number;
  readonly outline?: string | undefined;
}

const HUE = {
  wall: "#c4626a",
  cell: "#b9525c",
  cellToo: "#d07a80",
  coat: "#ecd9c6",
  blood: "#f8ddd8",
  push: "#8b2632",
  trace: "#b4464f",
  was: "#9aa0a6",
  measure: "#2b2b33",
  line: "#8a8f94",
  lead: "#5f666d",
  skin: "#dcc5b2",
  skinToo: "#cfb6a2",
  muscle: "#c9706a",
  grain: "#b45d5a",
  poor: "#9db4d8",
  brain: "#e3bfb6",
  fold: "#c59a91",
  white: "#f1e4d6",
  fluid: "#dbe4ea",
  short: "#a99bb8",
  kidney: "#a4574d",
  capsule: "#f3e6cf",
  tuft: "#c4525a",
  scar: "#cdbfae",
  scarEdge: "#a08f7e",
  fundus: "#dd9a6b",
  disc: "#f6e3b4",
  macula: "#c67f55",
  vein: "#8a3b52",
  artery: "#d2474a",
  cuff: "#5b7c99",
} as const;

// ----- What was measured ------------------------------------------------------------------------------------

/** Pressure at each beat and between beats, in mm Hg: two groups' averages. */
export const PRESSURES = {
  usual: { top: 128, bottom: 79 },
  high: { top: 167, bottom: 96 },
} as const;
interface Ring {
  /** How wide the way through is, and how thick the wall, in mm. */
  readonly through: number;
  readonly wall: number;
}
/** The two arteries cut across, with a usual pressure and with a high one. */
export const ARTERIES: Readonly<
  Record<"small" | "larger", { readonly usual: Ring; readonly high: Ring }>
> = {
  small: {
    usual: { through: 0.306, wall: 0.0533 * 0.306 },
    high: { through: 0.244, wall: 0.0742 * 0.244 },
  },
  larger: {
    usual: { through: 2.53, wall: 0.28 },
    high: { through: 2.5, wall: 0.4 },
  },
};
/** Grams of muscle for each mL of blood the left side holds, full. */
export const MUSCLE_FOR_ROOM = { usual: 0.8, high: 1.39 } as const;
const GRAMS_PER_ML = 1.05;
/** The width of a small artery at the back of the eye, in micrometers. */
export const EYE_ARTERY = { usual: 83.5, high: 74 } as const;

/** How wide a small artery's way through is, of what it was. */
export const wayAt = (years: number): number =>
  lerp(
    1,
    ARTERIES.small.high.through / ARTERIES.small.usual.through,
    clamp(years),
  );

// ----- The beat -----------------------------------------------------------------------------------------------------

/** The push through one beat, from 0, between beats, to 1. */
const WAVE: readonly (readonly [number, number, number])[] = [
  // The share of the beat, the push, and how fast it changes.
  [0, 0, 0],
  [0.15, 1, 0],
  [0.36, 0.5, 0],
  [0.42, 0.54, 0],
  [1, 0, -0.55],
];
export const pushAt = (beats: number): number => {
  const u = beats - Math.floor(beats);
  const i = clamp(
    WAVE.findLastIndex(([at]) => at <= u),
    0,
    WAVE.length - 2,
  );
  const [[a, p, m], [b, q, n]] = [WAVE[i]!, WAVE[i + 1]!];
  const w = b - a;
  const t = clamp((u - a) / w);
  const s = 1 - t;
  return (
    p * (1 + 2 * t) * s * s +
    m * w * t * s * s +
    q * t * t * (3 - 2 * t) -
    n * w * t * t * s
  );
};
/** The beating stops while the years go by, so the two are never mixed. */
export const beatingAt = (years: number): number =>
  Math.max(1 - ramp(years, 0, 0.08), ramp(years, 0.92, 1));
const between = (years: number): { top: number; bottom: number } => ({
  top: lerp(PRESSURES.usual.top, PRESSURES.high.top, years),
  bottom: lerp(PRESSURES.usual.bottom, PRESSURES.high.bottom, years),
});
/** The share of the way from the bottom number to the top that the push averages. */
const AVERAGE = 0.4;
export const pressureAt = (beats: number, years: number): number => {
  const { top, bottom } = between(years);
  return lerp(bottom, top, lerp(AVERAGE, pushAt(beats), beatingAt(years)));
};
/** How far the heart is squeezed: while its push rises and just after. */
const squeezedAt = ({ beats, years }: PressureBuild): number => {
  const u = beats - Math.floor(beats);
  return ramp(u, 0, 0.13) * (1 - ramp(u, 0.3, 0.5)) * beatingAt(years);
};

// ----- The words ---------------------------------------------------------------------------------------------------

type Two = readonly [string, string];
const SAID: Readonly<Record<PressureView, readonly [Two, Two]>> = {
  pressure: [
    [
      "the heart pushes blood into the arteries, and the blood",
      "pushes on their walls: that push is blood pressure",
    ],
    [
      "with the small arteries narrower, the heart has to push harder:",
      "the pressure is higher at each beat, and between beats",
    ],
  ],
  "small artery": [
    [
      "a small artery cut across, with muscle cells round it;",
      "it is about a third of a millimeter wide",
    ],
    [
      "after years the same cells sit closer together, and the way",
      "through is narrower, which keeps the pressure high",
    ],
  ],
  "larger artery": [
    [
      "a larger artery cut across: one at the wrist, where you",
      "can feel a pulse, 2.5 millimeters wide inside",
    ],
    [
      "a larger artery changes in another way: its wall grows",
      "thicker, and its way through stays about as wide",
    ],
  ],
  body: [
    [
      "over years, high pressure can harm the brain, the eyes, the heart",
      "and the kidneys; you usually can't feel it, so it is measured",
    ],
    [
      "over years, high pressure can harm the brain, the eyes, the heart",
      "and the kidneys; you usually can't feel it, so it is measured",
    ],
  ],
  heart: [
    [
      "the heart cut across: its left side has the thicker wall,",
      "and pumps blood to the whole body",
    ],
    [
      "in some people, years of pushing against a high pressure",
      "make the wall of the left side thicker still",
    ],
  ],
  brain: [
    [
      "small arteries run from the surface of the brain",
      "down into it, and feed the parts deep inside",
    ],
    [
      "they grow narrower, and a small part can go short of blood:",
      "that is one of the ways a stroke comes about",
    ],
  ],
  kidney: [
    [
      "in a kidney, small arteries bring blood to tiny filters,",
      "about a million of them; here are two",
    ],
    [
      "the small arteries narrow, and some filters turn to scar;",
      "the others go on cleaning the blood",
    ],
  ],
  eye: [
    [
      "the back of an eye, as it is seen through the pupil:",
      "bright, thin arteries and darker, wider veins",
    ],
    [
      "the small arteries grow narrower, and press on the veins",
      "that they cross: an eye exam can show it",
    ],
  ],
};
const written = ({ shows, years }: PressureBuild): Element[] => {
  const [one, two] = SAID[shows][years > 0.02 ? 1 : 0];
  return [
    word("title", one, [-7.45, 3.9], 0.38, "left"),
    word("titleToo", two, [-7.45, 3.43], 0.38, "left"),
  ];
};
/** Where between a usual pressure and years of a high one it is. */
const STRIP = { from: -3.5, to: 2.6, y: -3.14 } as const;
const strip = (years: number): Element =>
  group({ key: "years" }, [
    strokes(
      [
        [
          [STRIP.from, STRIP.y],
          [STRIP.to, STRIP.y],
        ],
      ],
      HUE.line,
      0.05,
      { key: "line" },
    ),
    dots(
      [
        [STRIP.from, STRIP.y, 0.07],
        [STRIP.to, STRIP.y, 0.07],
      ],
      HUE.line,
      { key: "ends" },
    ),
    dots([[lerp(STRIP.from, STRIP.to, years), STRIP.y, 0.15]], HUE.cuff, {
      key: "soFar",
    }),
    word(
      "before",
      "a usual pressure",
      [STRIP.from - 0.45, STRIP.y - 0.1],
      0.3,
      "right",
    ),
    word(
      "after",
      "years of high pressure",
      [STRIP.to + 0.45, STRIP.y - 0.1],
      0.3,
      "left",
    ),
  ]);

// ----- The push, on a chart and in an artery -------------------------------------------------

/** Where no pressure at all would be, how high each mm Hg is, and the beats' scale, just under the line. */
const CHART = {
  left: -3.4,
  right: 5.5,
  zero: -0.2,
  each: 0.0157,
  scale: 0.8,
} as const;
export const heightOf = (pressure: number): number =>
  CHART.zero + CHART.each * pressure;
const xOf = (beats: number): number =>
  lerp(CHART.left, CHART.right, beats / BEATS);
const traceOf = (years: 0 | 1 | number): Vec[] => {
  const { top, bottom } = between(years);
  return Array.from({ length: BEATS * 40 + 1 }, (_, i): Vec => {
    const t = i / 40;
    // The end of the last beat, not the start of one more.
    const push = i === BEATS * 40 ? 0 : pushAt(t);
    return [xOf(t), heightOf(lerp(bottom, top, push))];
  });
};
const line = (
  key: string,
  pts: readonly Vec[],
  color: string,
  width: number,
  extra: Record<string, unknown> = {},
): Element => strokes([pts], color, width, { key, ...extra });

const chart = ({ beats, years }: PressureBuild): Element => {
  const { top, bottom } = between(years);
  const level = (key: string, said: Two, p: number): Element =>
    group({ key }, [
      line(
        "level",
        [
          [CHART.left, heightOf(p)],
          [CHART.right, heightOf(p)],
        ],
        HUE.line,
        0.03,
        { dash: [0.12, 0.12] },
      ),
      word(
        "said",
        said[0],
        [CHART.left - 0.2, heightOf(p) + 0.05],
        0.32,
        "right",
      ),
      word(
        "when",
        said[1],
        [CHART.left - 0.2, heightOf(p) - 0.3],
        0.27,
        "right",
      ),
    ]);
  const at: Vec = [xOf(beats), heightOf(pressureAt(beats, years))];
  return group({ key: "chart" }, [
    group({ key: "axis" }, [
      strokes(
        [
          [
            [CHART.left, CHART.scale],
            [CHART.right, CHART.scale],
          ],
          ...Array.from({ length: BEATS + 1 }, (_, i): Vec[] => [
            [xOf(i), CHART.scale],
            [xOf(i), CHART.scale + 0.12],
          ]),
        ],
        HUE.line,
        0.04,
        { key: "line" },
      ),
      ...["one beat, about a second", "the next beat", "and the next"].map(
        (s, i) => word(`beat${i}`, s, [xOf(i + 0.5), CHART.scale - 0.31], 0.24),
      ),
    ]),
    level("topNumber", ["the top number", "at each beat"], top),
    level("bottomNumber", ["the bottom number", "between beats"], bottom),
    ...shown("usualTrace", ramp(years, 0, 0.3), () => [
      line("line", traceOf(0), HUE.was, 0.05),
      ...["a usual", "pressure"].map((s, i) =>
        word(
          `name${i}`,
          s,
          [
            CHART.right + 0.2,
            heightOf(PRESSURES.usual.bottom) - 0.1 - 0.32 * i,
          ],
          0.3,
          "left",
        ),
      ),
    ]),
    group({ key: "trace" }, [line("line", traceOf(years), HUE.trace, 0.08)]),
    ...shown("now", beatingAt(years), () => [
      dots([[...at, 0.17]], "#ffffff", { key: "halo" }),
      dots([[...at, 0.13]], HUE.push, { key: "dot" }),
    ]),
  ]);
};

const ARTERY = { from: -4.9, to: 2.5, y: -1.45 } as const;
/** Half the artery's way through: it gives to the push. */
export const givesAt = (pressure: number): number =>
  0.56 + 0.0035 * (pressure - PRESSURES.usual.bottom);
/** How long an arrow is for a push. */
export const ARROW_FOR = 0.0033;
const SMALL_WAY = 0.34;
/** Where the small arteries lead from the end of the large one. */
const SMALLS: readonly (readonly Vec[])[] = [
  [
    [ARTERY.to - 0.3, ARTERY.y + 0.12],
    [ARTERY.to + 1.1, ARTERY.y + 0.42],
    [ARTERY.to + 2.2, ARTERY.y + 0.72],
    [7.2, ARTERY.y + 0.78],
  ],
  [
    [ARTERY.to - 0.3, ARTERY.y],
    [ARTERY.to + 2, ARTERY.y],
    [7.2, ARTERY.y],
  ],
  [
    [ARTERY.to - 0.3, ARTERY.y - 0.12],
    [ARTERY.to + 1.1, ARTERY.y - 0.42],
    [ARTERY.to + 2.2, ARTERY.y - 0.72],
    [7.2, ARTERY.y - 0.78],
  ],
];
const artery = (b: PressureBuild): Element[] => {
  const p = pressureAt(b.beats, b.years);
  const half = givesAt(p);
  const way = SMALL_WAY * wayAt(b.years);
  const tube = (more: number): Vec[] => {
    const h = half + more;
    const above: Vec[] = through(
      [
        [-5.75, 0.3 + more],
        [ARTERY.from - 0.35, 0.34 + more],
        [ARTERY.from + 0.2, 0.42 + more],
        [ARTERY.from + 0.95, h],
        [0, h],
        [ARTERY.to - 0.7, h],
        [ARTERY.to + 0.1, lerp(h, 0.36 + more, 0.45)],
        [ARTERY.to + 0.6, 0.36 + more],
      ],
      8,
    );
    return [
      ...above.map(([x, y]): Vec => [x, ARTERY.y + y]),
      ...above.toReversed().map(([x, y]): Vec => [x, ARTERY.y - y]),
    ];
  };
  const smalls = SMALLS.map((l) => through(l, 8));
  const xs = Array.from({ length: 6 }, (_, i) => -3.35 + i * 0.95);
  const long = ARROW_FOR * 100 * (p / 100);
  return [
    group({ key: "smallArteries" }, [
      strokes(smalls, HUE.wall, way + 0.16, { key: "walls", cap: "butt" }),
    ]),
    group({ key: "largeArtery" }, [
      facets([tube(0.13)], HUE.wall, { key: "body" }),
    ]),
    group({ key: "blood" }, [
      facets([tube(0)], HUE.blood, { key: "large" }),
      strokes(smalls, HUE.blood, way, { key: "small", cap: "butt" }),
    ]),
    group({ key: "push" }, [
      strokes(
        xs.flatMap((x) =>
          [1, -1].map((s): Vec[] => [
            [x, ARTERY.y + s * (half - 0.06 - long)],
            [x, ARTERY.y + s * (half - 0.12)],
          ]),
        ),
        HUE.push,
        0.07,
        { key: "shafts", cap: "butt" },
      ),
      facets(
        xs.flatMap((x) =>
          [1, -1].map((s): Vec[] => {
            const tip = ARTERY.y + s * (half - 0.03);
            return [
              [x, tip],
              [x + 0.12, tip - s * 0.2],
              [x - 0.12, tip - s * 0.2],
            ];
          }),
        ),
        HUE.push,
        { key: "heads" },
      ),
    ]),
  ];
};
const pressure = (b: PressureBuild): Element[] => {
  const fed = drawFed({
    organ: "heart",
    at: [-6.2, -1.62],
    tall: 2.3,
    squeeze: squeezedAt(b),
    short: 0,
    dying: 0,
    flows: true,
  });
  return [
    chart(b),
    ...artery(b),
    group({ key: "heart" }, [...fed.organ, ...fed.arteries]),
    word("largeSaid", "a large artery", [-0.95, -2.76], 0.29),
    word("smallSaid", "small arteries", [5.6, -2.76], 0.29),
  ];
};

// ----- An artery cut across -------------------------------------------------------------------------------

const CUT: Vec = [-3.7, 0.3];
/** Drawn units for each mm, and the muscle cells of the wall. */
const DRAWN_AT = {
  small: { each: 15.9, cells: 24, long: 1.3, thick: [0.115, 0.115] },
  larger: { each: 1.575, cells: 40, long: 1.5, thick: [0.088, 0.13] },
} as const;
export type Size = keyof typeof DRAWN_AT;
export const ringAt = (size: Size, years: number): Ring => {
  const { usual, high } = ARTERIES[size];
  const { each } = DRAWN_AT[size];
  return {
    through: each * lerp(usual.through, high.through, years),
    wall: each * lerp(usual.wall, high.wall, years),
  };
};
/**
 * The muscle cells, each a spindle that leans from the wall's outer edge
 * to its inner: with less way round, the same cells lie over one another
 * more.
 */
export const muscleCells = (size: Size, years: number): Vec[][] => {
  const { cells, long, thick } = DRAWN_AT[size];
  const { through: way, wall } = ringAt(size, years);
  const inner = way / 2;
  const t = lerp(thick[0], thick[1], years);
  const turn = long / (inner + wall / 2);
  return Array.from({ length: cells }, (_, i): Vec[] => {
    const a = (TAU * i) / cells;
    const edge = (side: number): Vec[] =>
      Array.from({ length: 13 }, (_v, k): Vec => {
        const u = k / 12;
        const r = lerp(inner + wall - t / 2, inner + t / 2, u);
        const half = (t / 2) * Math.sqrt(Math.max(0, 4 * u * (1 - u)));
        return spoke(CUT, r + side * half, a + turn * (u - 0.5));
      });
    return [...edge(1), ...edge(-1).toReversed().slice(1, -1)];
  });
};
const across = (size: Size, years: number): Element[] => {
  const { through: way, wall } = ringAt(size, years);
  const was = ringAt(size, 0);
  const [r, out] = [way / 2, way / 2 + wall];
  const cells = muscleCells(size, years);
  const [x, y] = CUT;
  const measured: readonly Vec[] =
    size === "small"
      ? [
          [x - r, y],
          [x + r, y],
        ]
      : [
          [x + r, y],
          [x + out, y],
        ];
  const [a, b] = measured as readonly [Vec, Vec];
  const inset = size === "small" ? 0.16 : 0;
  const share = size === "small" ? way / was.through : wall / was.wall;
  const right = 0.15;
  return [
    group({ key: "coat" }, [
      dots([[x, y, out + 0.13]], HUE.coat, { key: "body" }),
    ]),
    group({ key: "muscle" }, [
      dots([[x, y, out]], mix(HUE.coat, HUE.cellToo, 0.45), { key: "body" }),
      facets(
        cells.filter((_, i) => i % 2 === 0),
        HUE.cell,
        { key: "cells" },
      ),
      facets(
        cells.filter((_, i) => i % 2 === 1),
        HUE.cellToo,
        { key: "cellsToo" },
      ),
    ]),
    group({ key: "wayThrough" }, [
      dots([[x, y, r]], HUE.blood, { key: "body" }),
      hoops([[x, y, r]], HUE.push, 0.035, { key: "lining" }),
    ]),
    ...(size === "small"
      ? shown("asItWas", ramp(years, 0.05, 0.4), () => [
          hoops([[x, y, was.through / 2]], HUE.line, 0.05, {
            key: "ring",
            dash: [0.14, 0.14],
          }),
          word(
            "said",
            "dashed: the way through at first",
            [0.15, -1.7],
            0.34,
            "left",
          ),
        ])
      : []),
    group({ key: "measure" }, [
      strokes(
        [
          [
            [a[0] + inset, a[1]],
            [b[0] - inset, b[1]],
          ],
        ],
        HUE.measure,
        0.06,
        { key: "line", cap: "butt" },
      ),
      ...(size === "small"
        ? [
            facets(
              [a, b].map((tip, i): Vec[] => {
                const s = i === 0 ? 1 : -1;
                return [
                  [tip[0] + 0.02 * s, tip[1]],
                  [tip[0] + 0.24 * s, tip[1] + 0.13],
                  [tip[0] + 0.24 * s, tip[1] - 0.13],
                ];
              }),
              HUE.measure,
              { key: "heads" },
            ),
          ]
        : [
            strokes(
              [a, b].map((e): Vec[] => [
                [e[0], e[1] - 0.16],
                [e[0], e[1] + 0.16],
              ]),
              HUE.measure,
              0.06,
              { key: "stops" },
            ),
          ]),
    ]),
    word(
      "what",
      size === "small" ? "the way through is" : "the wall is",
      [right, 1.35],
      0.42,
      "left",
    ),
    word("share", `${Math.round(100 * share)}%`, [right, 0.2], 1.2, "left"),
    word(
      "of",
      size === "small" ? "as wide as at first" : "as thick as at first",
      [right, -0.45],
      0.42,
      "left",
    ),
    word(
      "cells",
      size === "small"
        ? `with ${cells.length} muscle cells round it`
        : "round a way through 2.5 millimeters wide",
      [right, -1.25],
      0.34,
      "left",
    ),
  ];
};

// ----- A person, and what is seen close up ------------------------------------------------------------

export const flip = ([x, y]: Vec): Vec => [-x, y];
export const mirrored = (half: readonly Vec[]): Vec[] => [
  ...half,
  ...half.toReversed().map(flip),
];
export const TORSO: readonly Vec[] = [
  [0.24, 1.75],
  [0.27, 1.42],
  [0.46, 1.2],
  [0.86, 1.06],
  [1.2, 0.92],
  [1.36, 0.66],
  [1.28, 0.36],
  [1.02, 0.02],
  [0.9, -0.6],
  [0.88, -1.05],
  [1.0, -1.65],
  [1.06, -2.2],
  [1.06, -2.6],
];
export const HEAD: readonly Vec[] = [
  [0.0, 3.05],
  [0.3, 2.98],
  [0.52, 2.72],
  [0.56, 2.36],
  [0.5, 2.0],
  [0.32, 1.68],
  [0.12, 1.55],
];
const ARM: readonly Vec[] = [
  [1.12, 0.62],
  [1.3, 0.1],
  [1.44, -0.6],
  [1.56, -1.3],
  [1.62, -2.1],
  [1.6, -2.42],
];
export const armOf = (half: number): Vec[] =>
  ribbon(through(ARM, 6), (u) => half * (1.12 - 0.5 * u));
export const KIDNEY: readonly Vec[] = [
  [0, 0.3],
  [0.16, 0.2],
  [0.19, -0.02],
  [0.12, -0.24],
  [-0.03, -0.3],
  [-0.1, -0.18],
  [-0.03, -0.02],
  [-0.1, 0.18],
];
export const BRAIN_FRONT: readonly Vec[] = [
  [0.02, 2.93],
  [0.24, 2.9],
  [0.41, 2.72],
  [0.42, 2.52],
  [0.24, 2.46],
  [0.02, 2.5],
];
/** Where each organ is on the person, for a line to end on. */
export const PLACES: Readonly<Record<Organ, Vec>> = {
  brain: [0.24, 2.72],
  eye: [0.2, 2.24],
  heart: [0.14, 0.3],
  kidney: [0.44, -0.85],
};
export type Organ = "heart" | "brain" | "kidney" | "eye";
export const ORGANS: readonly Organ[] = ["brain", "eye", "heart", "kidney"];
const CUFF: readonly Vec[] = [
  [-1.06, 0.36],
  [-1.5, 0.22],
  [-1.67, -0.36],
  [-1.2, -0.5],
];

const person = (x: number, lit: Organ | undefined): Element => {
  const at = (pts: readonly Vec[]): Vec[] =>
    pts.map(([a, b]): Vec => [a + x, b]);
  const seen = (key: Organ, els: Element[]): Element =>
    group(
      { key, ...(lit === undefined || lit === key ? {} : { opacity: 0.3 }) },
      els,
    );
  const fed = drawFed({
    organ: "heart",
    at: [PLACES.heart[0] + x, PLACES.heart[1]],
    tall: 0.95,
    squeeze: 0,
    short: 0,
    dying: 0,
    flows: true,
  });
  const lobes = [BRAIN_FRONT, BRAIN_FRONT.map(flip)].map((l) =>
    at(through(l, 6, true)),
  );
  return group({ key: "person" }, [
    group({ key: "arms" }, [
      soft([at(armOf(0.27)), at(armOf(0.27).map(flip))], HUE.skinToo, {
        key: "body",
      }),
    ]),
    group({ key: "torso" }, [
      facets([at(mirrored(through(TORSO, 6)))], HUE.skin, { key: "body" }),
    ]),
    group({ key: "head" }, [
      facets([at(mirrored(through(HEAD, 6)))], HUE.skin, { key: "body" }),
    ]),
    seen("brain", [
      facets(lobes, HUE.brain, { key: "body" }),
      rings(lobes, HUE.fold, 0.04, { key: "edge" }),
      strokes(
        [1, -1].flatMap((s) =>
          [
            [
              [0.08, 2.76],
              [0.2, 2.8],
              [0.32, 2.7],
            ],
            [
              [0.08, 2.6],
              [0.2, 2.62],
              [0.34, 2.56],
            ],
          ].map((l) => at(l.map(([a, b]): Vec => [s * a!, b!]))),
        ),
        HUE.fold,
        0.035,
        { key: "folds" },
      ),
    ]),
    seen("eye", [
      facets(
        [1, -1].map((s) =>
          at(oval([s * PLACES.eye[0], PLACES.eye[1]], 0.12, 0.075, 16)),
        ),
        "#ffffff",
        { key: "whites" },
      ),
      dots(
        [1, -1].map((s) => [x + s * PLACES.eye[0], PLACES.eye[1], 0.058]),
        "#4b5f6b",
        { key: "irises" },
      ),
    ]),
    seen("heart", [...fed.organ, ...fed.arteries]),
    seen("kidney", [
      soft(
        [1, -1].map((s) =>
          at(
            KIDNEY.map(([a, b]): Vec => [
              s * (PLACES.kidney[0] + a),
              PLACES.kidney[1] + b,
            ]),
          ),
        ),
        HUE.kidney,
        { key: "body" },
      ),
    ]),
  ]);
};

const CLOSE = { at: [1.35, 0.32], r: 2.72 } as const;
const c = (x: number, y: number): Vec => add(CLOSE.at, [x, y]);
const circle = (r: number): Vec[] =>
  Array.from({ length: 72 }, (_, i) =>
    spoke(CLOSE.at as Vec, r, (TAU * i) / 72),
  );
const PERSON_X = -5.35;
/** The two lines from an organ to the sides of its close-up. */
const cone = (organ: Organ): Element => {
  const from = add(PLACES[organ], [PERSON_X, 0]);
  const way = Math.hypot(CLOSE.at[0] - from[0], CLOSE.at[1] - from[1]);
  const aim = libm.atan2(CLOSE.at[1] - from[1], CLOSE.at[0] - from[0]);
  const open = libm.acos(CLOSE.r / way);
  const ends = [1, -1].map((s) =>
    spoke(CLOSE.at as Vec, CLOSE.r, aim + Math.PI + s * -open),
  );
  return group({ key: "closer" }, [
    facets([[from, ends[0]!, ends[1]!]], HUE.line, {
      key: "cone",
      opacity: 0.16,
    }),
    strokes(
      ends.map((e) => [from, e]),
      HUE.line,
      0.035,
      { key: "sides" },
    ),
  ]);
};
const frame = (fill: string): Element[] => [
  facets([circle(CLOSE.r)], fill, { key: "ground" }),
];
const rim = (): Element =>
  rings([circle(CLOSE.r)], HUE.line, 0.06, { key: "rim" });

/** Half the way across the left side's room, and its wall for the muscle it has. */
const ROOM = 1.2;
export const leftWallAt = (years: number): number => {
  const share = lerp(MUSCLE_FOR_ROOM.usual, MUSCLE_FOR_ROOM.high, years);
  return ROOM * (Math.sqrt(1 + share / GRAMS_PER_ML) - 1);
};
const LEFT_AT: Vec = [0.52, 0];
const heartCut = (years: number): Element[] => {
  const out = ROOM + leftWallAt(years);
  const at = c(...LEFT_AT);
  // The right side is wrapped round the left, and thin.
  const wrapped = (more: number, from: number, to: number): Vec[] =>
    Array.from({ length: 41 }, (_, i): Vec => {
      const u = (1 - libm.cos((Math.PI * i) / 40)) / 2;
      return spoke(
        at,
        out + more * Math.sqrt(libm.sin(Math.PI * u)),
        lerp(from, to, u),
      );
    });
  const back = Array.from({ length: 25 }, (_, i): Vec =>
    spoke(at, out - 0.02, lerp(4.1, 2.18, i / 24)),
  );
  const grain = [0.3, 0.62].map((f) =>
    Array.from({ length: 60 }, (_, i): Vec =>
      spoke(at, lerp(ROOM, out, f), (TAU * i) / 60),
    ),
  );
  return [
    ...frame("#f4ece6"),
    group({ key: "rightSide" }, [
      facets([[...wrapped(0.82, 2.08, 4.2), ...back]], HUE.muscle, {
        key: "wall",
      }),
      facets(
        [
          [
            ...wrapped(0.68, 2.2, 4.08),
            ...Array.from({ length: 25 }, (_, i): Vec =>
              spoke(at, out, lerp(4.08, 2.2, i / 24)),
            ),
          ],
        ],
        HUE.poor,
        { key: "room" },
      ),
    ]),
    group({ key: "leftSide" }, [
      dots([[...at, out]], HUE.muscle, { key: "wall" }),
      rings(grain, HUE.grain, 0.03, { key: "grain" }),
      dots([[...at, ROOM]], HUE.blood, { key: "room" }),
    ]),
    ...shown("asItWas", ramp(years, 0.05, 0.4), () => [
      hoops([[...at, ROOM + leftWallAt(0)]], HUE.measure, 0.05, {
        key: "ring",
        dash: [0.14, 0.14],
      }),
    ]),
  ];
};

const FOLDED: readonly Vec[] = [
  [-2.62, 0.7],
  [-2.1, 0.52],
  [-1.62, 0.98],
  [-1.1, 1.02],
  [-0.72, 0.5],
  [-0.1, 0.42],
  [0.4, 0.86],
  [0.92, 1.08],
  [1.36, 0.62],
  [1.9, 0.5],
  [2.62, 0.72],
];
/** The brain's surface, and the artery that lies along it. */
const SURFACE: readonly Vec[] = [
  [-1.9, 1.95],
  [-1.2, 1.72],
  [-0.2, 1.84],
  [0.7, 1.68],
  [1.3, 1.78],
  [1.9, 1.95],
];
/** Each small artery's line, and how wide it is at its start. */
const DEEP: readonly (readonly [readonly Vec[], number])[] = [
  [
    [
      [-1.62, 1.98],
      [-1.0, 1.8],
      [-0.2, 1.92],
      [0.7, 1.76],
      [1.62, 1.98],
    ],
    0.27,
  ],
  [
    [
      [-0.92, 1.74],
      [-0.86, 0.9],
      [-1.0, 0.0],
      [-1.32, -1.3],
    ],
    0.25,
  ],
  [
    [
      [-0.94, 0.08],
      [-0.7, -0.5],
      [-0.58, -1.6],
    ],
    0.2,
  ],
  [
    [
      [0.76, 1.7],
      [0.78, 1.0],
      [0.92, 0.05],
      [0.7, -0.95],
    ],
    0.25,
  ],
  [
    [
      [0.92, 0.04],
      [1.2, -0.45],
      [1.46, -1.1],
    ],
    0.17,
  ],
];
const PATCH: Vec = [1.1, -1.12];
/** Arteries that taper along their lines, their way through as `years` has left it. */
const tapering = (
  lines: readonly (readonly [readonly Vec[], number])[],
  years: number,
): Element[] => {
  const along = lines.map(([l, w], i) => ({
    l: through(l, 8).map(([x, y]) => c(x, y)),
    w: w * wayAt(years),
    less: i === 0 ? 0 : 0.45,
  }));
  const all = (more: number): Vec[][] =>
    along.map(({ l, w, less }) =>
      ribbon(l, (u) => (w / 2) * (1 - less * u) + more),
    );
  return [
    soft(all(0.065), HUE.wall, { key: "walls" }),
    soft(all(0), HUE.blood, { key: "blood" }),
  ];
};
const deepBrain = (years: number): Element[] => {
  const place = (l: readonly Vec[]): Vec[] => l.map(([x, y]) => c(x, y));
  const above = circle(CLOSE.r).filter(([, y]) => y > c(0, 1.95)[1]);
  const top = circle(CLOSE.r).filter(([, y]) => y > c(0, 0.72)[1]);
  const patch = (k: number): Vec[] =>
    oval(c(...PATCH), 0.98 * k, 0.72 * k, 24, 0.1);
  return [
    ...frame(HUE.white),
    group({ key: "surface" }, [
      facets([[...top, ...place(through(FOLDED, 6))]], HUE.brain, {
        key: "gray",
      }),
      facets([[...above, ...place(through(SURFACE, 6))]], HUE.fluid, {
        key: "above",
      }),
    ]),
    ...shown("shortOfBlood", ramp(years, 0.2, 1), () => [
      soft([patch(1)], HUE.short, { key: "patch", opacity: 0.45 }),
      soft([patch(0.72)], HUE.short, { key: "middle" }),
    ]),
    group({ key: "deepArteries" }, tapering(DEEP, years)),
  ];
};

const FILTERS: readonly Vec[] = [
  [0.55, 1.12],
  [0.55, -1.12],
];
/** A small artery up the kidney, a branch to each filter, and one out of each. */
const FEEDS: readonly (readonly [readonly Vec[], number])[] = [
  [
    [
      [-1.5, -2.05],
      [-1.66, -0.8],
      [-1.66, 0.6],
      [-1.5, 2.05],
    ],
    0.27,
  ],
  [
    [
      [-1.63, 0.34],
      [-1.2, 0.84],
      [-0.1, 0.94],
    ],
    0.24,
  ],
  [
    [
      [-1.5, -1.62],
      [-1.1, -1.38],
      [-0.1, -1.3],
    ],
    0.24,
  ],
];
/** Vessels that loop out and back, over one another: a knot of tiny ones. */
const knot = (at: Vec, r: number): Vec[][] =>
  (
    [
      [0.58, 0.42, 8, 0.2],
      [0.2, 0.34, 4, 0.7],
    ] as const
  ).map(([out, loop, times, turn]) =>
    Array.from({ length: 160 }, (_, i): Vec => {
      const a = (TAU * i) / 160;
      const ring = spoke(at, r * out * (1 + 0.08 * libm.sin(3 * a)), a + turn);
      const small = r * loop * (0.86 + 0.14 * libm.cos(2 * a + 1));
      return spoke(ring, small, times * a + turn);
    }),
  );
const TUBULE: readonly Vec[] = [
  [0.6, 0],
  [1.15, 0.05],
  [1.42, 0.3],
  [1.24, 0.6],
];
const filters = (years: number): Element[] => {
  const one = (i: number): Element => {
    const at = c(...FILTERS[i]!);
    const scarred = i === 1 ? ramp(years, 0.35, 1) : 0;
    const r = 0.88;
    const k = lerp(0.68, 0.38, scarred);
    const tuft: Vec = add(at, [lerp(-0.08, -0.36, scarred), 0]);
    const up = i === 0 ? 1 : -1;
    const tube = through(
      TUBULE.map(([x, y]) => add(at, [x, up * y])),
      8,
    );
    const room = mix(HUE.capsule, HUE.scar, 0.8 * scarred);
    const loops = knot(tuft, k * 0.94);
    return group({ key: i === 0 ? "filter" : "otherFilter" }, [
      strokes([tube], HUE.fold, 0.44, { key: "tube" }),
      dots([[...at, r]], HUE.fold, { key: "capsule" }),
      strokes([tube], room, 0.3, { key: "tubeRoom" }),
      dots([[...at, r - 0.07]], room, { key: "room" }),
      rings(
        loops,
        mix(HUE.wall, HUE.scarEdge, scarred),
        0.115 * lerp(1, 0.6, scarred),
        {
          key: "vessels",
        },
      ),
      rings(
        loops,
        mix(HUE.tuft, HUE.scar, scarred),
        0.06 * lerp(1, 0.6, scarred),
        {
          key: "blood",
        },
      ),
    ]);
  };
  return [
    ...frame("#ecd3c6"),
    one(0),
    one(1),
    group({ key: "kidneyArteries" }, tapering(FEEDS, years)),
  ];
};

const DISC: Vec = [-1.15, 0.1];
interface Vessel {
  readonly pts: readonly Vec[];
  readonly wide: number;
}
const crossing = (up: 1 | -1): Vec => [0.62, DISC[1] + up * 1.5];
/** The arteries and the veins that fan out from the disc, above and below. */
const fanned = (up: 1 | -1, kind: "artery" | "vein"): Vessel[] => {
  const s = (x: number, y: number): Vec => [x, DISC[1] + up * y];
  const over = crossing(up);
  return kind === "artery"
    ? [
        {
          pts: [
            s(-1.08, 0.04),
            s(-0.92, 0.5),
            s(-0.42, 1.06),
            over,
            s(1.3, 1.78),
            s(1.72, 1.82),
          ],
          wide: 0.17,
        },
        { pts: [s(-0.34, 1.11), s(0.12, 0.98), s(0.5, 0.72)], wide: 0.09 },
        {
          pts: [s(-1.18, 0.06), s(-1.5, 0.52), s(-1.92, 0.86), s(-2.3, 0.92)],
          wide: 0.12,
        },
        { pts: [s(-0.76, 0.76), s(-0.8, 1.3), s(-0.66, 1.94)], wide: 0.09 },
      ]
    : [
        {
          pts: [
            s(-1.2, 0.04),
            s(-1.12, 0.62),
            s(-0.62, 1.36),
            s(0.14, 1.8),
            over,
            s(1.0, 1.02),
            s(1.52, 0.82),
            s(2.1, 0.86),
          ],
          wide: 0.23,
        },
        { pts: [s(0.02, 1.76), s(0.4, 2.02), s(0.72, 2.3)], wide: 0.12 },
        {
          pts: [s(-1.26, 0.05), s(-1.42, 0.8), s(-1.66, 1.42), s(-1.6, 1.86)],
          wide: 0.15,
        },
      ];
};
const backOfEye = (years: number): Element[] => {
  const all = (kind: "artery" | "vein"): { line: Vec[]; wide: number }[] =>
    ([1, -1] as const).flatMap((up) =>
      fanned(up, kind).map((v) => ({
        line: through(v.pts, 10).map(([x, y]) => c(x, y)),
        wide: v.wide,
      })),
    );
  const narrower = lerp(1, EYE_ARTERY.high / EYE_ARTERY.usual, years);
  const crossings = ([1, -1] as const).map((up) => c(...crossing(up)));
  // A vein is pinched where an artery lies across it.
  const pressed = (p: Vec): number =>
    1 -
    0.62 *
      years *
      (1 - ramp(Math.min(...crossings.map((q) => dist(p, q))), 0.06, 0.36));
  const taper = (u: number): number => 1 - 0.35 * u;
  return [
    ...frame(HUE.fundus),
    group({ key: "macula" }, [
      dots([[...c(0.95, DISC[1]), 0.46]], HUE.macula, {
        key: "spot",
        opacity: 0.5,
      }),
      dots([[...c(0.95, DISC[1]), 0.18]], HUE.macula, { key: "pit" }),
    ]),
    group({ key: "disc" }, [
      soft([oval(c(...DISC), 0.42, 0.5, 20)], HUE.disc, { key: "body" }),
    ]),
    group({ key: "veins" }, [
      path(
        closedAll(
          all("vein").map(({ line: l, wide }) =>
            ribbon(
              l,
              (u) =>
                (wide / 2) *
                taper(u) *
                pressed(l[Math.round(u * (l.length - 1))]!),
            ),
          ),
        ),
        { key: "body", fill: HUE.vein, stroke: null },
      ),
    ]),
    group({ key: "eyeArteries" }, [
      path(
        closedAll(
          all("artery").map(({ line: l, wide }) =>
            ribbon(l, (u) => (wide / 2) * narrower * taper(u)),
          ),
        ),
        { key: "body", fill: HUE.artery, stroke: null },
      ),
    ]),
  ];
};

/** What is close up, said beside it with a line to each thing. */
interface Lead {
  readonly key: string;
  readonly said: readonly string[];
  /** Where its line ends, and how high its words are. */
  readonly to: (years: number) => Vec;
  readonly y: number;
  /** Said only once the years have made it. */
  readonly later?: boolean;
}
const LEADS: Readonly<Record<Organ, readonly Lead[]>> = {
  heart: [
    {
      key: "wallSaid",
      said: ["the left side's wall"],
      to: (years) => {
        const a = 0.42;
        return add(
          c(...LEFT_AT),
          spoke([0, 0], ROOM + 0.8 * leftWallAt(years), a),
        );
      },
      y: 1.25,
    },
    {
      key: "roomSaid",
      said: ["blood, inside it"],
      to: () => add(c(...LEFT_AT), [0.6, -0.5]),
      y: -0.4,
    },
    {
      key: "wasSaid",
      said: ["dashed: as thick", "as at first"],
      to: () => add(c(...LEFT_AT), spoke([0, 0], ROOM + leftWallAt(0), -0.86)),
      y: -1.45,
      later: true,
    },
  ],
  brain: [
    {
      key: "surfaceSaid",
      said: ["the brain's surface"],
      to: () => c(1.6, 1.32),
      y: 1.9,
    },
    {
      key: "arterySaid",
      said: ["a small artery"],
      to: () => c(0.84, 0.5),
      y: 0.75,
    },
    {
      key: "shortSaid",
      said: ["a small part,", "short of blood"],
      to: () => c(1.72, -1.2),
      y: -0.95,
      later: true,
    },
  ],
  kidney: [
    {
      key: "filterSaid",
      said: ["a filter, a knot", "of tiny vessels"],
      to: () => add(c(...FILTERS[0]!), [0.44, -0.1]),
      y: 0.95,
    },
    {
      key: "scarSaid",
      said: ["a filter turned", "to scar"],
      to: () => add(c(...FILTERS[1]!), [0.4, 0]),
      y: -0.85,
      later: true,
    },
  ],
  eye: [
    {
      key: "arterySaid",
      said: ["a small artery"],
      to: () => c(1.36, DISC[1] + 1.79),
      y: 2.0,
    },
    {
      key: "veinSaid",
      said: ["a vein"],
      to: () => c(1.7, DISC[1] + 0.82),
      y: 1.15,
    },
    {
      key: "pressedSaid",
      said: ["a vein pressed on", "by the artery", "that crosses it"],
      to: () => c(...crossing(-1)),
      y: -1.3,
      later: true,
    },
  ],
};
const BESIDE = 4.42;
const lead = (l: Lead, years: number): Element[] =>
  shown(l.key, l.later === true ? ramp(years, 0.6, 1) : 1, () => {
    const to = l.to(years);
    const from: Vec = [BESIDE - 0.12, l.y + 0.1];
    return [
      line("halo", [from, to], "#ffffff", 0.09, { opacity: 0.55 }),
      line("line", [from, to], HUE.lead, 0.04),
      dots([[...to, 0.065]], HUE.lead, { key: "end" }),
      ...l.said.map((s, i) =>
        word(`said${i}`, s, [BESIDE, l.y - 0.38 * i], 0.33, "left"),
      ),
    ];
  });
const organ = (which: Organ, years: number): Element[] => [
  cone(which),
  person(PERSON_X, which),
  group({ key: "closeUp" }, [
    ...(which === "heart"
      ? heartCut(years)
      : which === "brain"
        ? deepBrain(years)
        : which === "kidney"
          ? filters(years)
          : backOfEye(years)),
    rim(),
  ]),
  ...LEADS[which].flatMap((l) => lead(l, years)),
];

/** Where the person stands in the view of the whole body. */
const BODY_X = -0.3;
const body = (): Element[] => {
  const x = BODY_X;
  const said: Readonly<Record<Organ, string>> = {
    brain: "brain",
    eye: "eyes",
    heart: "heart",
    kidney: "kidneys",
  };
  return [
    person(x, undefined),
    group({ key: "cuff" }, [
      facets([CUFF.map(([a, b]): Vec => [a + x, b])], HUE.cuff, {
        key: "body",
      }),
      line(
        "hose",
        through(
          [
            [x - 1.38, -0.42],
            [x - 1.9, -0.95],
            [x - 2.55, -0.75],
            [x - 3.05, -0.2],
          ],
          6,
        ),
        HUE.cuff,
        0.07,
      ),
      facets([box(x - 4.1, -0.32, x - 2.75, 0.68)], HUE.cuff, { key: "meter" }),
      facets([box(x - 3.98, -0.2, x - 2.87, 0.56)], "#eef2f4", {
        key: "screen",
      }),
      word("top", "top", [x - 3.42, 0.22], 0.27, "center", "#2b2b33"),
      word("bottom", "bottom", [x - 3.42, -0.1], 0.27, "center", "#2b2b33"),
    ]),
    ...ORGANS.map((o) => {
      const from = add(PLACES[o], [x, 0]);
      const y = o === "eye" ? 2.02 : from[1];
      return group({ key: `${o}Said` }, [
        line("halo", [from, [x + 2.75, y]], "#ffffff", 0.09, { opacity: 0.55 }),
        line("line", [from, [x + 2.75, y]], HUE.lead, 0.04),
        dots([[...from, 0.065]], HUE.lead, { key: "end" }),
        word("said", said[o], [x + 2.9, y - 0.12], 0.4, "left"),
      ]);
    }),
  ];
};

// ----- The drawing ------------------------------------------------------------------------------------------------

const drawing = (b: PressureBuild): Element[] => [
  ...(b.shows === "pressure"
    ? pressure(b)
    : b.shows === "small artery"
      ? across("small", b.years)
      : b.shows === "larger artery"
        ? across("larger", b.years)
        : b.shows === "body"
          ? body()
          : organ(b.shows, b.years)),
  ...(b.shows === "body" ? [] : [strip(b.years)]),
  ...written(b),
];

export const drawPressure = (b: PressureBuild): Element[] => [
  group(
    { key: "highBloodPressure", trueColor: true, scaleWidth: true },
    lined(
      drawing(b),
      b.outline,
      ["largeArtery", "coat", "person", "closeUp"],
      ["body", "ground"],
    ),
  ),
];
export const PRESSURE_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.38, 7.6, 4.25,
];
/** Where a label for each part ends. */
export function pressureAnchors(b: PressureBuild): Record<string, Vec> {
  const { shows, years } = b;
  if (shows === "pressure") {
    const half = givesAt(pressureAt(b.beats, years));
    // Between two beats' tops, clear of the dot, wherever that is.
    const on = Math.abs(b.beats - 2.62) < 0.1 ? 1.62 : 2.62;
    const { top, bottom } = between(years);
    return {
      heart: [-6.05, -1.95],
      largeArtery: [0, ARTERY.y + half + 0.065],
      smallArteries: [
        6.6,
        ARTERY.y + 0.78 + (SMALL_WAY * wayAt(years)) / 2 + 0.04,
      ],
      push: [-3.35 + 2 * 0.95, ARTERY.y + half - 0.13],
      trace: [xOf(on), heightOf(lerp(bottom, top, pushAt(on)))],
    };
  }
  if (shows === "small artery" || shows === "larger artery") {
    const { through: way, wall } = ringAt(
      shows === "small artery" ? "small" : "larger",
      years,
    );
    const out = way / 2 + wall;
    return {
      muscle: spoke(CUT, way / 2 + wall / 2, -0.6),
      wayThrough: [CUT[0], CUT[1] - 0.9],
      coat: spoke(CUT, out + 0.065, -1.2),
    };
  }
  if (shows === "body") {
    const at = ([x, y]: Vec): Vec => [BODY_X - x, y];
    return {
      brain: at([0.24, 2.7]),
      eye: at(PLACES.eye),
      heart: [BODY_X - 0.02, 0.1],
      kidney: at([PLACES.kidney[0] + 0.08, PLACES.kidney[1]]),
      cuff: [BODY_X - 1.36, -0.08],
    };
  }
  if (shows === "heart") {
    return {
      leftSide: add(
        c(...LEFT_AT),
        spoke([0, 0], ROOM + leftWallAt(years) / 2, 1.4),
      ),
      rightSide: add(
        c(...LEFT_AT),
        spoke([0, 0], ROOM + leftWallAt(years) + 0.35, Math.PI),
      ),
    };
  }
  if (shows === "brain") {
    return {
      deepArteries: c(-0.86, 0.9),
      surface: c(-0.05, 1.2),
      shortOfBlood: c(1.1, -1.66),
    };
  }
  if (shows === "kidney") {
    return {
      kidneyArteries: c(-1.68, -0.4),
      filter: add(c(...FILTERS[0]!), [0.1, 0.76]),
      otherFilter: add(c(...FILTERS[1]!), [0.1, 0.76]),
    };
  }
  return {
    eyeArteries: c(-0.42, DISC[1] + 1.06),
    veins: c(-0.62, DISC[1] - 1.36),
    disc: c(DISC[0] - 0.3, DISC[1]),
  };
}
const WHERE: Readonly<Record<PressureView, readonly string[]>> = {
  pressure: ["push", "trace", "largeArtery", "smallArteries"],
  "small artery": ["muscle", "wayThrough", "coat"],
  "larger artery": [],
  body: ["cuff"],
  heart: ["leftSide", "rightSide"],
  brain: ["surface", "deepArteries", "shortOfBlood"],
  kidney: ["kidneyArteries", "filter", "otherFilter"],
  eye: ["disc", "veins", "eyeArteries"],
};
/** Each part that is drawn in one view, and with what. */
const DRAWN: Readonly<Record<string, string>> = {
  person: 'is drawn with "shows": "body"',
  asItWas: 'is drawn with "shows": "small artery", "years": 1',
  ...Object.fromEntries(
    PRESSURE_VIEWS.flatMap((v) =>
      WHERE[v].map((part) => [
        part,
        `is drawn with "shows": "${v}"${part === "shortOfBlood" ? ', "years": 1' : ""}`,
      ]),
    ),
  ),
  ...Object.fromEntries(
    ORGANS.map((o) => [o, 'is drawn with "shows": "body"']),
  ),
};
const props = z.object({
  asset: z.string().optional(),
  shows: z.enum(PRESSURE_VIEWS).default("pressure"),
  beats: z.number().default(0),
  years: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): PressureBuild {
  if (p.beats < 0 || p.beats > BEATS) {
    throw new RenderError(
      `"beats" counts heartbeats from 0 to ${BEATS}, not ${p.beats}`,
      "beats",
    );
  }
  if (p.years < 0 || p.years > 1) {
    throw new RenderError(
      `"years" goes from 0, a usual pressure, to 1, years of a high one, not ${p.years}`,
      "years",
    );
  }
  return {
    shows: p.shows,
    beats: p.beats,
    years: p.years,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const HighBloodPressure = component({
  describe:
    "What blood pressure is, over three beats, and what years of high blood pressure do to small and larger arteries, the heart, the brain, the kidneys and the eyes.",
  props,
  presets: "asset",
  render: (p: Props) => drawPressure(buildOf(p)),
  anchors: (p: Props) => pressureAnchors(buildOf(p)),
  bounds: () => PRESSURE_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawPressure({ ...p, outline: undefined }));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
