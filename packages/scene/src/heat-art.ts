/**
 * The things Heat is drawn with (heat.ts), as they look: particles, ice
 * and water in glass, a pot on a flame, spoons, a thermometer, a fire, a
 * pond in winter and a mountain. All are lit from the upper left, and each
 * is a few shaded shapes.
 */

import { dots, ramp } from "./cell-geom.ts";
import { box } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import { falls, form, plate } from "./force-art.ts";
import type { Vec } from "./geometry.ts";
import { linear, radial } from "./gradient.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { hashed } from "./plant-geom.ts";

type Spot = readonly [x: number, y: number, r: number];
const TAU = 2 * Math.PI;
const BEHIND = { container: false } as const;

const pen = (
  key: string,
  all: readonly (readonly Vec[])[],
  stroke: string,
  width: number,
  extra: Record<string, unknown> = {},
): Element =>
  path(
    all.flatMap((l) => P.smooth(l)),
    { key, fill: null, stroke, width, cap: "round", join: "round", ...extra },
  );
const round = (x0: number, y0: number, x1: number, y1: number, r: number) =>
  P.rect(x0, y0, x1 - x0, y1 - y0, r);

// ----- Particles --------------------------------------------------------------------------------------

/** Round balls lit from the upper left, all as three shapes. */
export const balls = (
  key: string,
  at: readonly Spot[],
  color = "#3f7fb5",
): Element[] =>
  at.length === 0
    ? []
    : [
        group({ key }, [
          dots(at, mix(color, "#14283c", 0.42), { key: "dark" }),
          dots(
            at.map(([x, y, r]): Spot => [x - 0.09 * r, y + 0.1 * r, 0.85 * r]),
            color,
            { key: "mid" },
          ),
          dots(
            at.map(([x, y, r]): Spot => [x - 0.3 * r, y + 0.34 * r, 0.28 * r]),
            mix(color, "#ffffff", 0.66),
            { key: "light" },
          ),
        ]),
      ];
/** A color from cold blue to hot orange, for 0 to 1. */
export const WARMTH = ["#3a6fb0", "#6f9cc4", "#d9c08a", "#e39345", "#d4552f"];
export const warmth = (u: number): string => {
  const at = clamp(u) * (WARMTH.length - 1);
  const i = Math.min(WARMTH.length - 2, Math.floor(at));
  return mix(WARMTH[i]!, WARMTH[i + 1]!, at - i);
};
/** A box with a floor and walls, seen from in front, for particles. */
export const chamber = (x0: number, y0: number, x1: number, y1: number) => [
  path(round(x0 - 0.1, y0 - 0.1, x1 + 0.1, y1 + 0.1, 0.16), {
    key: "walls",
    fill: falls(y1, y0, "#8a97a5", "#66727f"),
    stroke: null,
  }),
  path(round(x0, y0, x1, y1, 0.08), {
    key: "inside",
    fill: falls(y1, y0, "#edf2f5", "#d5dfe7"),
    stroke: null,
    ...BEHIND,
  }),
];

// ----- Ice, water and steam ----------------------------------------------------------------------------

/** A cube of ice, its middle at a point, `s` wide, turned so many degrees, with a few cracks in it or none. */
export const iceCube = (
  key: string,
  at: Vec,
  s: number,
  turned = 0,
  cracked = true,
): Element => {
  const h = s / 2;
  const d = 0.3 * s;
  return group({ key, at: [...at], rotate: turned }, [
    path(round(-h, -h, h, h, 0.16 * s), {
      key: "front",
      fill: linear(
        [-h, h],
        [h, -h],
        [
          [0, "#f4fbff"],
          [0.5, "#c9e4f3"],
          [1, "#9cc7e0"],
        ],
      ),
      stroke: null,
    }),
    form(
      "facet",
      [
        [
          [-h + 0.1 * s, h - 0.08 * s],
          [h - 0.14 * s, h - 0.06 * s],
          [h - 0.14 * s - d, h - 0.06 * s - 0.7 * d],
          [-h + 0.1 * s + 0.5 * d, h - 0.1 * s - 0.7 * d],
        ],
      ],
      "#ffffff",
      { opacity: 0.75 },
    ),
    ...(cracked
      ? [
          pen(
            "cracks",
            [
              [
                [0.12 * s, 0.1 * s],
                [0.02 * s, -0.08 * s],
                [0.1 * s, -0.26 * s],
              ],
              [
                [-0.24 * s, -0.02 * s],
                [-0.14 * s, -0.2 * s],
              ],
            ],
            "#ffffff",
            0.035 * s,
            { opacity: 0.9 },
          ),
        ]
      : []),
  ]);
};
/** Steam rising from a place: soft curls that fade as they go up, moved on by `t`. */
export const steam = (
  key: string,
  [x, y]: Vec,
  wide: number,
  tall: number,
  much: number,
  t = 0,
): Element[] =>
  much < 0.03
    ? []
    : [
        group(
          { key, opacity: clamp(much) },
          Array.from({ length: 4 }, (_, i) => {
            const at = x + wide * (i / 3 - 0.5);
            const high = tall * (0.7 + 0.3 * hashed(i, 611));
            return pen(
              `curl${i}`,
              [
                Array.from({ length: 9 }, (__, k): Vec => {
                  const u = k / 8;
                  return [
                    at +
                      0.12 * (0.4 + u) * libm.sin(TAU * (1.1 * u - t) + 2 * i),
                    y + u * high,
                  ];
                }),
              ],
              mix("#ffffff", "#9fb2c0", 0.45),
              0.07,
              { opacity: 0.75 },
            );
          }),
        ),
      ];
/** A glass jar with water to a level, its inside from x0 to x1 and up from a floor. */
export interface Jar {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
}
export const jarBack = ({ x0, x1, y0, y1 }: Jar): Element =>
  path(round(x0 - 0.08, y0 - 0.1, x1 + 0.08, y1, 0.12), {
    key: "glass",
    fill: linear(
      [x0, 0],
      [x1, 0],
      [
        [0, "#c4d2dc"],
        [0.12, "#e6eef3"],
        [0.85, "#dbe6ed"],
        [1, "#b3c3cf"],
      ],
    ),
    stroke: null,
    ...BEHIND,
  });
export const waterIn = (
  { x0, x1, y0 }: Jar,
  level: number,
  deep = "#3f8fc0",
): Element[] =>
  level - y0 < 0.02
    ? []
    : [
        path(round(x0, y0, x1, level, Math.min(0.08, (level - y0) / 2)), {
          key: "water",
          fill: falls(level, y0, "#9fd0e8", deep),
          stroke: null,
          ...BEHIND,
        }),
        path(P.ellipse((x0 + x1) / 2, level, (x1 - x0) / 2, 0.06), {
          key: "surface",
          fill: "#d3ecf7",
          stroke: null,
          ...BEHIND,
        }),
      ];
export const jarFront = ({ x0, x1, y0, y1 }: Jar): Element[] => [
  pen(
    "shine",
    [
      [
        [x0 + 0.13, y1 - 0.2],
        [x0 + 0.13, y0 + 0.35],
      ],
    ],
    "#ffffff",
    0.07,
    { opacity: 0.7 },
  ),
  pen(
    "rim",
    [
      [
        [x0 - 0.08, y1],
        [x1 + 0.08, y1],
      ],
    ],
    "#9fb0bd",
    0.05,
  ),
];
/** Bubbles of steam rising through water, moved on by `t`. */
export const bubbles = (
  key: string,
  { x0, x1, y0 }: Jar,
  level: number,
  much: number,
  t = 0,
): Element[] =>
  much < 0.03 || level - y0 < 0.25
    ? []
    : [
        dots(
          Array.from({ length: 16 }, (_, i): Spot => {
            const u = (hashed(i, 621) + t * (0.7 + 0.5 * hashed(i, 622))) % 1;
            const r = 0.035 + 0.05 * u;
            return [
              lerp(x0 + 0.15, x1 - 0.15, hashed(i, 623)) +
                0.05 * libm.sin(TAU * (2 * u + hashed(i, 624))),
              lerp(y0 + 0.08, level - 0.08, u),
              r,
            ];
          }),
          "#eef8fd",
          { key, opacity: 0.85 * clamp(much) },
        ),
      ];

// ----- Fire -------------------------------------------------------------------------------------------

/** One tongue of flame, its foot at a point. */
const tongue = (
  key: string,
  [x, y]: Vec,
  wide: number,
  tall: number,
  lean: number,
  fill: Parameters<typeof form>[2],
): Element =>
  form(
    key,
    [
      [
        [x - 0.5 * wide, y + 0.12 * tall],
        [x - 0.44 * wide + 0.2 * lean, y + 0.42 * tall],
        [x - 0.1 * wide + 0.6 * lean, y + 0.72 * tall],
        [x + lean, y + tall],
        [x + 0.2 * wide + 0.5 * lean, y + 0.62 * tall],
        [x + 0.5 * wide, y + 0.34 * tall],
        [x + 0.4 * wide, y + 0.06 * tall],
        [x, y],
      ],
    ],
    fill,
    BEHIND,
  );
/** A flame of three colors, flickering with `t`. */
export const flame = (
  key: string,
  at: Vec,
  wide: number,
  tall: number,
  t = 0,
): Element => {
  const lick = (k: number) => 0.07 * wide * libm.sin(TAU * (t + k));
  return group({ key }, [
    tongue(
      "outer",
      at,
      wide,
      tall,
      lick(0),
      falls(at[1] + tall, at[1], "#f2b04a", "#e0702c"),
    ),
    tongue(
      "middle",
      [at[0], at[1] + 0.02 * tall],
      0.64 * wide,
      0.7 * tall,
      lick(0.3),
      falls(at[1] + 0.7 * tall, at[1], "#fbd978", "#f2a33c"),
    ),
    tongue(
      "inner",
      [at[0], at[1] + 0.03 * tall],
      0.32 * wide,
      0.4 * tall,
      lick(0.6),
      "#fff3c9",
    ),
  ]);
};
/** A camping stove's ring of blue flames under a pan, from x0 to x1. */
export const burner = (
  key: string,
  x0: number,
  x1: number,
  top: number,
  t = 0,
): Element => {
  const n = Math.max(4, Math.round((x1 - x0) / 0.3));
  const tip = (i: number): number =>
    top - 0.04 - 0.05 * (1 + libm.sin(TAU * (t + 0.37 * i)));
  return group({ key }, [
    plate(
      "flames",
      Array.from({ length: n }, (_, i): Vec[] => {
        const x = lerp(x0 + 0.1, x1 - 0.1, (i + 0.5) / n);
        return [
          [x - 0.08, top - 0.42],
          [x - 0.09, top - 0.28],
          [x, tip(i)],
          [x + 0.09, top - 0.28],
          [x + 0.08, top - 0.42],
        ];
      }),
      falls(top, top - 0.42, "#8fc4ee", "#3f78c9"),
      BEHIND,
    ),
    path(round(x0, top - 0.58, x1, top - 0.4, 0.07), {
      key: "ring",
      fill: falls(top - 0.4, top - 0.58, "#7d8894", "#4b545e"),
      stroke: null,
    }),
  ]);
};
/** A fire of logs on the ground. */
export const campfire = (key: string, [x, y]: Vec, k: number, t = 0) =>
  group({ key, at: [x, y], scale: k }, [
    flame("left", [-0.36, 0.14], 0.62, 1.0, t + 0.2),
    flame("right", [0.38, 0.14], 0.6, 0.9, t + 0.55),
    flame("tall", [0, 0.16], 0.86, 1.55, t),
    ...(
      [
        ["back", -0.95, 0.2, 0.92, 0.1],
        ["front", -0.85, 0.02, 0.98, 0.26],
      ] as const
    ).map(([name, x0, y0, x1, y1]) =>
      group({ key: name }, [
        pen(
          "bark",
          [
            [
              [x0, y0],
              [x1, y1],
            ],
          ],
          "#6a4630",
          0.24,
        ),
        pen(
          "lit",
          [
            [
              [x0 + 0.05, y0 + 0.06],
              [x1 - 0.05, y1 + 0.06],
            ],
          ],
          "#9a6a45",
          0.07,
        ),
        dots([[x1, y1, 0.115]], "#d9ab78", { key: "end" }),
      ]),
    ),
    dots(
      Array.from({ length: 9 }, (_, i): Spot => [
        -0.7 + 0.17 * i,
        -0.04 + 0.05 * hashed(i, 631),
        0.05 + 0.03 * hashed(i, 632),
      ]),
      "#e0622c",
      { key: "embers" },
    ),
  ]);

// ----- Measuring --------------------------------------------------------------------------------------

/** A glass thermometer standing up, its bulb's middle at a point: `u` is how far up its `tall` scale the red stands. */
export const thermometer = (
  key: string,
  [x, y]: Vec,
  tall: number,
  u: number,
  k = 1,
): Element => {
  const r = 0.2 * k;
  const w = 0.085 * k;
  const foot = y + 0.3 * k;
  return group({ key }, [
    path(
      [
        ...round(x - 1.7 * w, y, x + 1.7 * w, foot + tall + 0.16 * k, 1.6 * w),
        ...P.circle(x, y, r + 0.06 * k),
      ],
      {
        key: "glass",
        fill: linear(
          [x - r, 0],
          [x + r, 0],
          [
            [0, "#f3f8fa"],
            [0.6, "#d3dfe6"],
            [1, "#aebdc8"],
          ],
        ),
        stroke: null,
        ...BEHIND,
      },
    ),
    path(round(x - 0.6 * w, y, x + 0.6 * w, foot + tall + 0.05 * k, 0.5 * w), {
      key: "bore",
      fill: "#b9c7d1",
      stroke: null,
      ...BEHIND,
    }),
    path(
      [
        ...round(x - 0.6 * w, y, x + 0.6 * w, foot + clamp(u) * tall, 0.01),
        ...P.circle(x, y, r),
      ],
      { key: "red", fill: "#cf3f45", stroke: null, ...BEHIND },
    ),
    dots([[x - 0.35 * r, y + 0.35 * r, 0.25 * r]], "#f0a3a3", { key: "glint" }),
  ]);
};

// ----- Kitchen ----------------------------------------------------------------------------------------

/** A steel pot seen cut open, its inside from x0 to x1 and up from a floor, with its handles. */
export const potBack = ({ x0, x1, y0, y1 }: Jar): Element[] => [
  path(
    [
      ...round(x0 - 0.5, y1 - 0.5, x0 - 0.05, y1 - 0.32, 0.08),
      ...round(x1 + 0.05, y1 - 0.5, x1 + 0.5, y1 - 0.32, 0.08),
    ],
    { key: "handles", fill: "#59636e", stroke: null },
  ),
  path(round(x0 - 0.13, y0 - 0.15, x1 + 0.13, y1, 0.16), {
    key: "steel",
    fill: linear(
      [x0, 0],
      [x1, 0],
      [
        [0, "#8b97a3"],
        [0.2, "#d5dde4"],
        [0.55, "#aab5c0"],
        [1, "#717d89"],
      ],
    ),
    stroke: null,
  }),
  path(round(x0, y0, x1, y1 - 0.02, 0.06), {
    key: "hollow",
    fill: falls(y1, y0, "#5d6975", "#87939f"),
    stroke: null,
    ...BEHIND,
  }),
];
/** A spoon standing up, its bowl's middle at a point and its handle `long`: colored along it by `color`, from 0 at the bowl. */
export const spoon = (
  key: string,
  [x, y]: Vec,
  long: number,
  color: (u: number) => string,
): Element => {
  const stops = Array.from({ length: 13 }, (_, i): [number, string] => [
    i / 12,
    color(i / 12),
  ]);
  const top = y + long;
  return group({ key }, [
    form(
      "metal",
      [
        [
          [x, y - 0.42],
          [x - 0.25, y - 0.24],
          [x - 0.28, y + 0.06],
          [x - 0.13, y + 0.36],
          [x - 0.075, y + 0.7],
          [x - 0.085, top - 0.5],
          [x - 0.13, top - 0.15],
          [x, top],
          [x + 0.13, top - 0.15],
          [x + 0.085, top - 0.5],
          [x + 0.075, y + 0.7],
          [x + 0.13, y + 0.36],
          [x + 0.28, y + 0.06],
          [x + 0.25, y - 0.24],
        ],
      ],
      linear([0, y - 0.42], [0, top], stops),
      BEHIND,
    ),
    pen(
      "glint",
      [
        [
          [x - 0.035, y + 0.75],
          [x - 0.035, top - 0.4],
        ],
      ],
      "#ffffff",
      0.035,
      { opacity: 0.45 },
    ),
  ]);
};
/** A mug with a handle, its foot on a line, seen from the side with what is in it. */
export const mug = (key: string, [x, y]: Vec, k: number): Element =>
  group({ key, at: [x, y], scale: k }, [
    path(P.ellipse(0.66, 0.62, 0.34, 0.33), {
      key: "handle",
      fill: null,
      stroke: "#b5523f",
      width: 0.15,
    }),
    form(
      "cup",
      [
        [
          [-0.62, 1.2],
          [-0.62, 0.5],
          [-0.52, 0.08],
          [-0.3, 0],
          [0.3, 0],
          [0.52, 0.08],
          [0.62, 0.5],
          [0.62, 1.2],
          [0, 1.14],
        ],
      ],
      linear(
        [-0.6, 0],
        [0.6, 0],
        [
          [0, "#d9735c"],
          [0.3, "#cf644d"],
          [1, "#9c4231"],
        ],
      ),
    ),
    path(P.ellipse(0, 1.2, 0.63, 0.14), {
      key: "lip",
      fill: "#e59a86",
      stroke: null,
    }),
    path(P.ellipse(0, 1.19, 0.54, 0.105), {
      key: "tea",
      fill: "#8fc3dd",
      stroke: null,
      ...BEHIND,
    }),
  ]);

// ----- Places -----------------------------------------------------------------------------------------

/** Hills far off, as a strip between two heights, with its top wavy. */
const ridge = (
  key: string,
  { x0, x1, y0, y1 }: Jar,
  seed: number,
  fill: Parameters<typeof plate>[2],
): Element =>
  plate(
    key,
    [
      [
        [x1, y0],
        [x0, y0],
        ...Array.from({ length: 41 }, (_, i): Vec => {
          const u = i / 40;
          const high =
            0.55 +
            0.25 * libm.sin(5.1 * u + seed) +
            0.15 * libm.sin(12.7 * u + 2 * seed);
          return [lerp(x0, x1, u), lerp(y0, y1, clamp(high))];
        }),
      ],
    ],
    fill,
    BEHIND,
  );
/** Dark fir trees along a shore, each a few skirts, with snow on them or without. */
export const firs = (
  key: string,
  at: readonly Spot[],
  snow = false,
): Element[] => [
  plate(
    key,
    at.map(([x, y, h]): Vec[] => {
      const side = (s: 1 | -1): Vec[] => [
        [x + s * 0.05 * h, y],
        [x + s * 0.05 * h, y + 0.1 * h],
        [x + s * 0.3 * h, y + 0.1 * h],
        [x + s * 0.13 * h, y + 0.42 * h],
        [x + s * 0.22 * h, y + 0.42 * h],
        [x + s * 0.08 * h, y + 0.72 * h],
        [x + s * 0.13 * h, y + 0.72 * h],
      ];
      return [...side(1), [x, y + h], ...side(-1).toReversed()];
    }),
    "#3f6354",
    BEHIND,
  ),
  ...(snow
    ? [
        plate(
          `${key}Snow`,
          at.map(([x, y, h]): Vec[] => [
            [x - 0.13 * h, y + 0.72 * h],
            [x, y + h],
            [x + 0.05 * h, y + 0.86 * h],
            [x - 0.02 * h, y + 0.77 * h],
          ]),
          "#eef4f8",
          BEHIND,
        ),
      ]
    : []),
];
/** A lake under a clear sky, with hills and trees. Its water starts at `shore`. */
export const lake = (p: Jar, shore: number): Element[] => [
  plate(
    "sky",
    [box(p.x0, shore, p.x1, p.y1)],
    falls(p.y1, shore, "#9cc3dd", "#e3ecec"),
    BEHIND,
  ),
  ridge(
    "far",
    { ...p, y0: shore, y1: lerp(shore, p.y1, 0.72) },
    1.2,
    falls(p.y1, shore, "#8ea7b3", "#a9bdc2"),
  ),
  ridge(
    "near",
    { ...p, y0: shore, y1: lerp(shore, p.y1, 0.4) },
    3.9,
    falls(lerp(shore, p.y1, 0.4), shore, "#6f9a76", "#86ab82"),
  ),
  ...firs(
    "trees",
    [0.06, 0.1, 0.16, 0.71, 0.77, 0.86, 0.91].map((u, i): Spot => [
      lerp(p.x0, p.x1, u),
      shore - 0.02,
      0.5 + 0.28 * hashed(i, 641),
    ]),
  ),
  plate(
    "water",
    [box(p.x0, p.y0, p.x1, shore)],
    falls(shore, p.y0, "#9ccbe0", "#2f76a3"),
    BEHIND,
  ),
  pen(
    "ripples",
    Array.from({ length: 16 }, (_, i): Vec[] => {
      const u = hashed(i, 651);
      const y = lerp(shore - 0.08, p.y0 + 0.12, u * u * 0.7 + u * 0.3);
      const w = 0.25 + 0.5 * u;
      const x = lerp(p.x0 + 0.1, p.x1 - w - 0.1, hashed(i, 652));
      return [
        [x, y],
        [x + 0.5 * w, y + 0.035],
        [x + w, y],
      ];
    }),
    "#d8eef7",
    0.025,
    { opacity: 0.8 },
  ),
];
/** A high mountain whose top is at the height of `top` above `foot`: its side, as points, for what stands on it. */
export const slope = (p: Jar, top: number): Vec[] => {
  const w = p.x1 - p.x0;
  return [
    [p.x0, p.y0 + 0.02],
    [p.x0 + 0.13 * w, lerp(p.y0, top, 0.05)],
    [p.x0 + 0.24 * w, lerp(p.y0, top, 0.17)],
    [p.x0 + 0.34 * w, lerp(p.y0, top, 0.33)],
    [p.x0 + 0.42 * w, lerp(p.y0, top, 0.46)],
    [p.x0 + 0.5 * w, lerp(p.y0, top, 0.62)],
    [p.x0 + 0.57 * w, lerp(p.y0, top, 0.8)],
    [p.x0 + 0.66 * w, top],
  ];
};
/** Where on that side a share of its height is. */
export const onSlope = (line: readonly Vec[], y: number): number => {
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    if (y <= b[1]) {
      return lerp(a[0], b[0], clamp((y - a[1]) / (b[1] - a[1])));
    }
  }
  return line.at(-1)![0];
};
export const mountain = (p: Jar, top: number): Element[] => {
  const side = slope(p, top);
  const peak = side.at(-1)!;
  const right: Vec[] = [
    [lerp(peak[0], p.x1, 0.22), lerp(top, p.y0, 0.2)],
    [lerp(peak[0], p.x1, 0.4), lerp(top, p.y0, 0.3)],
    [lerp(peak[0], p.x1, 0.66), lerp(top, p.y0, 0.56)],
    [p.x1, lerp(top, p.y0, 0.7)],
  ];
  const snow = lerp(p.y0, top, 0.6);
  return [
    plate(
      "sky",
      [box(p.x0, p.y0, p.x1, p.y1)],
      falls(p.y1, p.y0, "#5f8fb8", "#dbe8ec"),
      BEHIND,
    ),
    ridge(
      "far",
      { ...p, y1: lerp(p.y0, p.y1, 0.5) },
      0.4,
      falls(lerp(p.y0, p.y1, 0.5), p.y0, "#8fa9b8", "#b4c6c9"),
    ),
    plate(
      "rock",
      [[...side, ...right, [p.x1, p.y0], [p.x0, p.y0]]],
      linear(
        [p.x0, 0],
        [p.x1, 0],
        [
          [0, "#8d9a7c"],
          [0.3, "#a19c8d"],
          [0.62, "#b0aaa0"],
          [0.68, "#7f7d7b"],
          [1, "#6d7370"],
        ],
      ),
      BEHIND,
    ),
    plate(
      "shade",
      [
        [
          peak,
          ...right,
          [p.x1, p.y0],
          [lerp(peak[0], p.x1, 0.3), p.y0],
          [lerp(peak[0], p.x1, 0.06), lerp(top, p.y0, 0.6)],
          [lerp(peak[0], p.x1, 0.14), lerp(top, p.y0, 0.3)],
        ],
      ],
      "#5d6468",
      { opacity: 0.45, ...BEHIND },
    ),
    plate(
      "snow",
      [
        [
          [onSlope(side, snow), snow],
          [onSlope(side, lerp(snow, top, 0.45)), lerp(snow, top, 0.45)],
          peak,
          right[0]!,
          [lerp(peak[0], p.x1, 0.24), lerp(top, snow, 0.66)],
          [lerp(peak[0], p.x1, 0.13), lerp(top, snow, 0.5)],
          [lerp(peak[0], p.x1, 0.06), lerp(top, snow, 0.92)],
          [lerp(side[5]![0], peak[0], 0.7), lerp(top, snow, 0.6)],
          [lerp(side[5]![0], peak[0], 0.35), lerp(top, snow, 1.02)],
          [lerp(side[5]![0], peak[0], 0.1), lerp(top, snow, 0.8)],
        ],
      ],
      falls(top, snow, "#ffffff", "#dfe9ef"),
      BEHIND,
    ),
  ];
};
/** A small pot boiling on a stove, its foot at a point. */
export const campPot = (key: string, [x, y]: Vec, k: number, t = 0): Element =>
  group({ key, at: [x, y], scale: k }, [
    pen(
      "legs",
      [
        [
          [-0.42, 0],
          [-0.3, 0.24],
        ],
        [
          [0.42, 0],
          [0.3, 0.24],
        ],
      ],
      "#4b545e",
      0.07,
    ),
    burner("stove", -0.34, 0.34, 0.68, t),
    path(round(-0.48, 0.68, 0.48, 1.3, 0.12), {
      key: "pot",
      fill: linear(
        [-0.48, 0],
        [0.48, 0],
        [
          [0, "#9fabb6"],
          [0.25, "#e6ebef"],
          [1, "#7b8793"],
        ],
      ),
      stroke: null,
    }),
    path(round(-0.54, 1.26, 0.54, 1.36, 0.05), {
      key: "lid",
      fill: "#5f6a75",
      stroke: null,
    }),
    ...steam("steam", [0, 1.42], 0.6, 0.85, 1, t),
  ]);
/** A fish from the side, facing left or right, `long` from nose to tail. */
export const fish = (key: string, at: Vec, long: number, right = true) =>
  group({ key, at: [...at], scale: [right ? long : -long, long] }, [
    form(
      "tail",
      [
        [
          [-0.3, 0],
          [-0.52, 0.17],
          [-0.46, 0],
          [-0.52, -0.16],
        ],
      ],
      "#a9642f",
    ),
    form(
      "body",
      [
        [
          [0.5, 0.01],
          [0.3, 0.15],
          [0, 0.19],
          [-0.33, 0.05],
          [-0.33, -0.05],
          [0, -0.16],
          [0.3, -0.12],
        ],
      ],
      falls(0.19, -0.16, "#c9813f", "#f0cf9a"),
    ),
    form(
      "fin",
      [
        [
          [0.08, -0.02],
          [-0.1, -0.02],
          [-0.15, -0.12],
          [0.0, -0.09],
        ],
      ],
      "#a9642f",
    ),
    dots([[0.34, 0.045, 0.028]], "#22262b", { key: "eye" }),
  ]);
/** A pond in winter seen cut through: trees and snow, ice as thick as `ice`, and water down to a bed. */
export const pond = (p: Jar, surface: number, ice: number): Element[] => {
  const bed = (u: number): number =>
    lerp(surface, p.y0 + 0.3, clamp(1.7 * libm.sin(Math.PI * u))) +
    0.05 * libm.sin(23 * u);
  const line = Array.from({ length: 41 }, (_, i): Vec => [
    lerp(p.x0 + 0.5, p.x1 - 0.5, i / 40),
    Math.min(surface, bed(i / 40)),
  ]);
  return [
    plate(
      "sky",
      [box(p.x0, surface - 0.3, p.x1, p.y1)],
      falls(p.y1, surface, "#a9c0d2", "#e9eef1"),
      BEHIND,
    ),
    ridge(
      "far",
      { ...p, y0: surface, y1: lerp(surface, p.y1, 0.75) },
      2.2,
      falls(p.y1, surface, "#b4c4d0", "#d3dde3"),
    ),
    ...firs(
      "trees",
      [0.03, 0.08, 0.13, 0.84, 0.9, 0.96].map((u, i): Spot => [
        lerp(p.x0, p.x1, u),
        surface + 0.02,
        0.75 + 0.4 * hashed(i, 661),
      ]),
      true,
    ),
    plate(
      "ground",
      [box(p.x0, p.y0, p.x1, surface)],
      falls(surface, p.y0, "#9a8468", "#6f5d48"),
      BEHIND,
    ),
    plate(
      "water",
      [line],
      falls(surface, p.y0 + 0.3, "#8cc3df", "#2f6f9f"),
      BEHIND,
    ),
    plate(
      "snowBanks",
      [
        [
          [p.x0, surface - 0.06],
          [p.x0, surface + 0.1],
          [p.x0 + 0.4, surface + 0.09],
          [p.x0 + 0.75, surface],
          [p.x0 + 0.5, surface - 0.06],
        ],
        [
          [p.x1, surface - 0.06],
          [p.x1, surface + 0.1],
          [p.x1 - 0.4, surface + 0.09],
          [p.x1 - 0.75, surface],
          [p.x1 - 0.5, surface - 0.06],
        ],
      ],
      "#f6f9fb",
      BEHIND,
    ),
    plate(
      "ice",
      [
        [
          [p.x0 + 0.5, surface],
          [p.x1 - 0.5, surface],
          [p.x1 - 0.62, surface - ice],
          [p.x0 + 0.62, surface - ice],
        ],
      ],
      falls(surface, surface - ice, "#f7fcff", "#bcdcec"),
      BEHIND,
    ),
    pen(
      "weeds",
      Array.from({ length: 9 }, (_, i): Vec[] => {
        const u = i < 4 ? 0.3 + 0.022 * i : 0.55 + 0.03 * i;
        const x = lerp(p.x0 + 0.5, p.x1 - 0.5, u);
        const y = bed(u) - 0.03;
        const h = 0.25 + 0.3 * hashed(i, 671);
        return [
          [x, y],
          [x + 0.06, y + 0.5 * h],
          [x - 0.03, y + h],
        ];
      }),
      "#3f7f63",
      0.05,
    ),
  ];
};
/** A fingertip pointing down, its tip at a point, seen from the back. */
export const finger = (key: string, [x, y]: Vec, k: number): Element =>
  group({ key, at: [x, y], scale: k }, [
    form(
      "skin",
      [
        [
          [0, 0],
          [-0.24, 0.05],
          [-0.37, 0.28],
          [-0.37, 0.7],
          [-0.34, 1.05],
          [-0.38, 1.5],
          [-0.36, 2.05],
          [0.36, 2.05],
          [0.38, 1.5],
          [0.34, 1.05],
          [0.37, 0.7],
          [0.37, 0.28],
          [0.24, 0.05],
        ],
      ],
      linear(
        [-0.38, 0],
        [0.38, 0],
        [
          [0, "#d99f76"],
          [0.3, "#e3ae86"],
          [1, "#b2734d"],
        ],
      ),
    ),
    form(
      "nail",
      [
        [
          [0, 0.07],
          [-0.19, 0.14],
          [-0.22, 0.42],
          [-0.16, 0.62],
          [0, 0.66],
          [0.16, 0.62],
          [0.22, 0.42],
          [0.19, 0.14],
        ],
      ],
      falls(0.66, 0.07, "#f3cdb4", "#fae6d8"),
    ),
    pen(
      "creases",
      [
        [
          [-0.2, 1.12],
          [0, 1.08],
          [0.2, 1.12],
        ],
        [
          [-0.17, 1.24],
          [0, 1.21],
          [0.17, 1.24],
        ],
      ],
      "#a2643f",
      0.03,
      { opacity: 0.7 },
    ),
  ]);
/** A block of brushed metal, or of wood with its grain. */
export const block = (
  key: string,
  { x0, x1, y0, y1 }: Jar,
  of: "metal" | "wood",
): Element =>
  group({ key }, [
    path(round(x0, y0, x1, y1, 0.07), {
      key: "side",
      fill:
        of === "metal"
          ? linear(
              [x0, y1],
              [x1, y0],
              [
                [0, "#e3e9ee"],
                [0.35, "#b3bec8"],
                [0.55, "#d3dbe2"],
                [1, "#8693a0"],
              ],
            )
          : falls(y1, y0, "#d6ab74", "#b07f4b"),
      stroke: null,
    }),
    pen(
      "marks",
      Array.from({ length: 6 }, (_, i): Vec[] => {
        const y = lerp(y0 + 0.14, y1 - 0.12, i / 5);
        const sway = of === "wood" ? 0.05 : 0;
        return Array.from({ length: 7 }, (__, k): Vec => [
          lerp(x0 + 0.1, x1 - 0.1, k / 6),
          y + sway * libm.sin(1.4 * k + 1.9 * i),
        ]);
      }),
      of === "metal" ? "#f4f7f9" : "#8f6236",
      of === "metal" ? 0.016 : 0.025,
      { opacity: of === "metal" ? 0.7 : 0.6 },
    ),
  ]);
/** A glow around something hot. */
export const glow = (key: string, at: Vec, r: number, color = "#ffb257") =>
  path(P.circle(at[0], at[1], r), {
    key,
    fill: radial(at, r, [
      [0, `${color}cc`],
      [0.4, `${color}55`],
      [1, `${color}00`],
    ]),
    stroke: null,
    ...BEHIND,
  });
/** Waves of light going from one point to another, in so many crests, moved on by `t` and fading in and out at the ends. */
export const rays = (
  key: string,
  ways: readonly (readonly [Vec, Vec])[],
  crests: number,
  color: string,
  t = 0,
  wide = 0.04,
): Element =>
  pen(
    key,
    ways.map(([a, b]): Vec[] => {
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = [-(b[1] - a[1]) / d, (b[0] - a[0]) / d] as const;
      const steps = crests * 8;
      return Array.from({ length: steps + 1 }, (_, i): Vec => {
        const u = i / steps;
        const off =
          0.09 *
          libm.sin(TAU * (crests * u - t)) *
          ramp(u, 0, 0.1) *
          (1 - ramp(u, 0.9, 1));
        return [
          lerp(a[0], b[0], u) + off * n[0],
          lerp(a[1], b[1], u) + off * n[1],
        ];
      });
    }),
    color,
    wide,
  );
/** A small round picture of something, by its key on the line from cold to hot. */
export const porthole = (key: string, [x, y]: Vec, r: number): Element => {
  const disk = (fill: Parameters<typeof plate>[2]): Element =>
    path(P.circle(0, 0, 1), { key: "disk", fill, stroke: null });
  const sky = "#1c2b45";
  const ball = (...colors: string[]) =>
    radial(
      [-0.25, 0.25],
      1.3,
      colors.map((c, i): [number, string] => [i / (colors.length - 1), c]),
    );
  const inside = (): Element[] => {
    switch (key) {
      case "spaceIs":
        return [
          disk(sky),
          dots(
            Array.from({ length: 16 }, (_, i): Spot => {
              const a = TAU * hashed(i, 731);
              const d = 0.86 * Math.sqrt(hashed(i, 732));
              return [
                d * libm.cos(a),
                d * libm.sin(a),
                0.025 + 0.04 * hashed(i, 733),
              ];
            }),
            "#dfe7f5",
            { key: "stars" },
          ),
        ];
      case "nitrogenIs":
        return [
          disk("#dfe9ef"),
          form(
            "flask",
            [
              [
                [-0.44, 0.42],
                [-0.42, -0.5],
                [-0.25, -0.66],
                [0.25, -0.66],
                [0.42, -0.5],
                [0.44, 0.42],
                [0, 0.36],
              ],
            ],
            linear(
              [-0.44, 0],
              [0.44, 0],
              [
                [0, "#a9b6c1"],
                [0.3, "#eef3f6"],
                [1, "#8795a2"],
              ],
            ),
          ),
          form(
            "mist",
            [
              [
                [-0.5, 0.36],
                [-0.62, 0.02],
                [-0.48, -0.16],
                [-0.36, 0.14],
                [-0.1, 0.24],
                [0.2, 0.2],
                [0.4, 0.12],
                [0.55, -0.24],
                [0.66, 0.0],
                [0.5, 0.38],
                [0.24, 0.56],
                [-0.2, 0.56],
              ],
            ],
            "#ffffff",
            { opacity: 0.92 },
          ),
        ];
      case "youAre":
        return [
          disk("#cfe0d6"),
          form(
            "shoulders",
            [
              [
                [-0.66, -0.74],
                [-0.5, -0.36],
                [0, -0.24],
                [0.5, -0.36],
                [0.66, -0.74],
                [0, -0.99],
              ],
            ],
            "#4f8fa8",
          ),
          form(
            "head",
            [
              [
                [-0.33, 0.24],
                [-0.3, -0.06],
                [0, -0.3],
                [0.3, -0.06],
                [0.33, 0.24],
                [0, 0.52],
              ],
            ],
            falls(0.5, -0.3, "#e0aa82", "#c98f66"),
          ),
          form(
            "hair",
            [
              [
                [-0.37, 0.2],
                [-0.3, 0.52],
                [0, 0.66],
                [0.32, 0.5],
                [0.37, 0.2],
                [0.2, 0.34],
                [-0.14, 0.34],
              ],
            ],
            "#5b3f2c",
          ),
          dots(
            [
              [-0.12, 0.12, 0.035],
              [0.12, 0.12, 0.035],
            ],
            "#2e2320",
            { key: "eyes" },
          ),
          pen(
            "smile",
            [
              [
                [-0.11, -0.06],
                [0, -0.1],
                [0.11, -0.06],
              ],
            ],
            "#8a4f3a",
            0.045,
          ),
        ];
      case "lavaIs":
        return [
          disk(ball("#5a4a46", "#2c2322")),
          pen(
            "cracks",
            [
              [
                [-0.86, 0.3],
                [-0.4, 0.14],
                [-0.1, 0.34],
                [0.34, 0.2],
                [0.84, 0.36],
              ],
              [
                [-0.4, 0.14],
                [-0.3, -0.3],
                [0.06, -0.48],
                [0.1, -0.92],
              ],
              [
                [0.06, -0.48],
                [0.5, -0.36],
                [0.8, -0.5],
              ],
              [
                [-0.1, 0.34],
                [0.0, 0.9],
              ],
            ],
            "#f07a2a",
            0.16,
          ),
          pen(
            "brightest",
            [
              [
                [-0.4, 0.14],
                [-0.1, 0.34],
                [0.34, 0.2],
              ],
              [
                [-0.3, -0.3],
                [0.06, -0.48],
              ],
            ],
            "#ffd06a",
            0.06,
          ),
        ];
      case "sunTop":
        return [disk(ball("#fff3c0", "#fbcf58", "#ee9a30"))];
      case "lightningIs":
        return [
          disk("#39465f"),
          form(
            "cloud",
            [
              [
                [-0.72, 0.42],
                [-0.5, 0.72],
                [-0.1, 0.82],
                [0.36, 0.78],
                [0.72, 0.46],
                [0.4, 0.32],
                [-0.3, 0.3],
              ],
            ],
            "#8d9bb0",
          ),
          plate(
            "bolt",
            [
              [
                [0.1, 0.4],
                [-0.3, -0.16],
                [-0.04, -0.14],
                [-0.2, -0.78],
                [0.34, -0.02],
                [0.06, -0.04],
                [0.3, 0.4],
              ],
            ],
            "#ffe48a",
          ),
        ];
      default:
        return [disk(ball("#ffffff", "#fff6cf", "#ffd772"))];
    }
  };
  return group({ key: "looks", at: [x, y], scale: r }, inside());
};
