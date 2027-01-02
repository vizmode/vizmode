/**
 * The things Reactions is drawn with (reactions.ts), as they look: a gas
 * ring alight, a match, a beaker's glass, a nail and its rust, a glass of
 * vinegar, a bottle of soda, and what stands on the pH scale. All are lit
 * from the upper left, and each is a few shaded shapes.
 */

import type { Puff, Tones } from "./atom-art.ts";
import { ATOM, glow, sphere } from "./atom-art.ts";
import { TAU, dots } from "./cell-geom.ts";
import type { Element } from "./draw.ts";
import { group, path } from "./draw.ts";
import type { Gradient } from "./element.ts";
import type { Vec } from "./geometry.ts";
import { linear, radial } from "./gradient.ts";
import { lerp } from "./kit.ts";
import { cos, sin } from "./libm.ts";
import * as P from "./path.ts";
import { hashed } from "./plant-geom.ts";

type Paint = string | Gradient;
const BEHIND = { container: false } as const;
const shape = (
  key: string,
  loops: readonly (readonly Vec[])[],
  fill: Paint,
  extra: Record<string, unknown> = {},
): Element =>
  path(
    loops.flatMap((l) => P.polyline(l, true)),
    { key, fill, stroke: null, ...extra },
  );
const soft = (
  key: string,
  loops: readonly (readonly Vec[])[],
  fill: Paint,
  extra: Record<string, unknown> = {},
): Element =>
  path(
    loops.flatMap((l) => P.smooth(l, true)),
    { key, fill, stroke: null, ...extra },
  );
const round = (
  key: string,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: Paint,
  extra: Record<string, unknown> = {},
): Element =>
  path(P.rect(x, y, w, h, r), { key, fill, stroke: null, ...extra });
const pen = (
  key: string,
  ways: readonly (readonly Vec[])[],
  stroke: string,
  width: number,
  extra: Record<string, unknown> = {},
): Element =>
  path(
    ways.flatMap((l) => P.polyline(l)),
    {
      key,
      fill: null,
      stroke,
      width,
      cap: "round",
      join: "round",
      ...extra,
    },
  );
const ring = ([x, y]: Vec, rx: number, ry: number, n = 48): Vec[] =>
  Array.from({ length: n }, (_, i): Vec => [
    x + rx * cos((i / n) * TAU),
    y + ry * sin((i / n) * TAU),
  ]);

// ----- Fire --------------------------------------------------------------------------------------------------

type Within = readonly [x0: number, y0: number, x1: number, y1: number];
/** One jet of burning gas, its foot at a point, leaning out as it rises. */
const jet = ([x, y]: Vec, wide: number, tall: number, lean: number): Vec[] => [
  [x - 0.34 * wide, y],
  [x - 0.54 * wide + 0.06 * lean, y + 0.24 * tall],
  [x - 0.42 * wide + 0.36 * lean, y + 0.55 * tall],
  [x - 0.14 * wide + 0.78 * lean, y + 0.85 * tall],
  [x + lean, y + tall],
  [x + 0.14 * wide + 0.84 * lean, y + 0.84 * tall],
  [x + 0.42 * wide + 0.42 * lean, y + 0.55 * tall],
  [x + 0.54 * wide + 0.1 * lean, y + 0.24 * tall],
  [x + 0.34 * wide, y],
];
/**
 * A gas ring alight, seen from a little above: blue flames all around a
 * steel cap, the far ones behind it. They waver with `t`, in seconds, and
 * never flash.
 */
export const gasRing = (
  key: string,
  [x, y]: Vec,
  r: number,
  within: Within,
  t = 0,
): Element => {
  const flat = 0.27 * r;
  const n = 20;
  const jets = Array.from({ length: n }, (_, i) => {
    const a = (i + 0.5) / n;
    const [c, s] = [cos(a * TAU), sin(a * TAU)];
    const waver =
      0.05 * sin(TAU * (0.9 * t + hashed(i, 11))) +
      0.03 * sin(TAU * (1.7 * t + hashed(i, 12)));
    return {
      foot: [x + r * c, y + flat * s] as Vec,
      far: s > 0,
      tall: r * (0.86 + 0.08 * hashed(i, 13) + waver) * (s > 0 ? 0.92 : 1),
      lean: r * (0.2 * c + 0.03 * sin(TAU * (0.6 * t + hashed(i, 14)))),
      wide: r * (0.17 + 0.2 * Math.abs(s)),
    };
  });
  // Each is a haze, a body and a bright heart, and all of them one shape,
  // so that where two cross they aren't darker.
  const layers = [
    { key: "haze", wide: 1.35, tall: 1.12, lean: 1.05 },
    { key: "outer", wide: 1, tall: 0.92, lean: 0.9 },
    { key: "body", wide: 0.72, tall: 0.66, lean: 0.62 },
    { key: "inner", wide: 0.42, tall: 0.42, lean: 0.36 },
  ] as const;
  const paints: Record<(typeof layers)[number]["key"], [number, string][]> = {
    haze: [
      [0, "#3f74ff55"],
      [0.5, "#5a6dff38"],
      [0.8, "#8f74ff08"],
      [1, "#8f74ff00"],
    ],
    outer: [
      [0, "#2f6bff"],
      [0.4, "#3c7dffc8"],
      [0.72, "#5b7dff4a"],
      [0.95, "#8a8cff00"],
    ],
    body: [
      [0, "#4fa0ff"],
      [0.5, "#58a8ffb0"],
      [1, "#6fb4ff10"],
    ],
    inner: [
      [0, "#f2fdff"],
      [0.45, "#a6e8ffdd"],
      [1, "#6fc2ff18"],
    ],
  };
  const flames = (far: boolean): Element => {
    const some = jets.filter((j) => j.far === far);
    const lo = far ? y : y - flat;
    return group(
      {
        key: far ? "farFlames" : "nearFlames",
        ...(far ? { opacity: 0.8 } : {}),
      },
      layers.map((l) =>
        soft(
          l.key,
          some.map((j) =>
            jet(j.foot, l.wide * j.wide, l.tall * j.tall, l.lean * j.lean),
          ),
          linear([0, lo], [0, lo + l.tall * 1.12 * r], paints[l.key]),
          BEHIND,
        ),
      ),
    );
  };
  const cap = 0.8 * r;
  return group({ key }, [
    glow("blueLight", [x, y + 0.5 * r], 2.2 * r, "#3f7dff", 0.5, within),
    // The head stands on the stove, lit from above by its own flames.
    shape(
      "stand",
      [
        [
          [x - 0.66 * r, y - 0.1 * r],
          [x + 0.66 * r, y - 0.1 * r],
          [x + 0.5 * r, y - 0.6 * r],
          [x - 0.5 * r, y - 0.6 * r],
        ],
      ],
      linear(
        [x - 0.66 * r, 0],
        [x + 0.66 * r, 0],
        [
          [0, "#39434f"],
          [0.3, "#7b8794"],
          [0.55, "#4b5662"],
          [1, "#20272f"],
        ],
      ),
      BEHIND,
    ),
    flames(true),
    shape(
      "rimSide",
      [
        [
          ...ring([x, y - 0.1 * r], r * 0.98, flat * 0.98).slice(24),
          ...ring([x, y], r * 0.98, flat * 0.98)
            .slice(24)
            .toReversed(),
        ],
      ],
      linear(
        [x - r, 0],
        [x + r, 0],
        [
          [0, "#2c3540"],
          [0.28, "#8fa3ba"],
          [0.5, "#5a6876"],
          [1, "#1c232b"],
        ],
      ),
      BEHIND,
    ),
    shape(
      "cap",
      [ring([x, y + 0.02 * r], cap, 0.27 * cap)],
      radial([x - 0.2 * r, y + 0.1 * r], 1.1 * cap, [
        [0, "#9db7dd"],
        [0.4, "#55677f"],
        [1, "#2a333f"],
      ]),
      BEHIND,
    ),
    flames(false),
  ]);
};
/** A flame as a match or a candle has: yellow, with blue at its foot. */
export const flame = (
  key: string,
  [x, y]: Vec,
  tall: number,
  within: Within,
  t = 0,
): Element => {
  const sway = 0.07 * tall * sin(TAU * 0.5 * t);
  const wide = 0.42 * tall;
  const drop = (k: number, h: number): Vec[] => [
    [x, y - 0.04 * tall],
    [x - 0.44 * wide * k, y + 0.12 * tall * h],
    [x - 0.5 * wide * k, y + 0.3 * tall * h],
    [x - 0.24 * wide * k + 0.4 * sway, y + 0.66 * tall * h],
    [x + sway * h, y + tall * h],
    [x + 0.24 * wide * k + 0.5 * sway, y + 0.62 * tall * h],
    [x + 0.5 * wide * k, y + 0.28 * tall * h],
    [x + 0.42 * wide * k, y + 0.1 * tall * h],
  ];
  return group({ key }, [
    glow("light", [x, y + 0.45 * tall], 1.5 * tall, "#ffb04a", 0.55, within),
    soft(
      "outer",
      [drop(1, 1)],
      linear(
        [0, y],
        [0, y + tall],
        [
          [0, "#5b8dff"],
          [0.16, "#ff9a3c"],
          [0.6, "#ffc04d"],
          [1, "#ffdf8a"],
        ],
      ),
      BEHIND,
    ),
    soft(
      "inner",
      [drop(0.56, 0.66)],
      linear(
        [0, y],
        [0, y + 0.66 * tall],
        [
          [0, "#ffd27a"],
          [0.4, "#fff3c4"],
          [1, "#fff9e2"],
        ],
      ),
      BEHIND,
    ),
  ]);
};
/** A lit match, its head at a point, its stick running down to the left. */
export const match = (
  key: string,
  [x, y]: Vec,
  long: number,
  within: Within,
  t = 0,
): Element =>
  group({ key }, [
    pen(
      "stick",
      [
        [
          [x - 0.86 * long, y - 0.5 * long],
          [x, y],
        ],
      ],
      "#c79a63",
      0.13,
    ),
    pen(
      "stickLit",
      [
        [
          [x - 0.86 * long, y - 0.5 * long + 0.035],
          [x - 0.1, y - 0.02],
        ],
      ],
      "#f0cf9c",
      0.04,
    ),
    dots([[x, y, 0.11]], "#4a2b22", { key: "head" }),
    flame("fire", [x, y + 0.02], 1.05, within, t),
  ]);
/** A pan's round bottom over the fire, its sides going up out of view. */
export const panOver = (
  key: string,
  x0: number,
  x1: number,
  y: number,
  top: number,
) =>
  group({ key }, [
    path(
      P.smooth(
        [
          [x0, top],
          [x0 + 0.02, y + 0.3],
          [x0 + 0.2, y + 0.04],
          [x0 + 0.6, y],
          [x1 - 0.6, y],
          [x1 - 0.2, y + 0.04],
          [x1 - 0.02, y + 0.3],
          [x1, top],
        ],
        false,
      ),
      {
        key: "steel",
        fill: linear(
          [0, top],
          [0, y],
          [
            [0, "#59646f"],
            [0.6, "#8895a5"],
            [1, "#a9c4f2"],
          ],
        ),
        stroke: null,
        ...BEHIND,
      },
    ),
    pen(
      "reflected",
      [
        [
          [x0 + 0.5, y + 0.035],
          [x1 - 0.5, y + 0.035],
        ],
      ],
      "#cfe2ff",
      0.05,
      { opacity: 0.8 },
    ),
  ]);

// ----- Glass ---------------------------------------------------------------------------------------------------

/** A drinking glass with liquid to a height, its foot at a point. */
export const tumbler = (
  key: string,
  [x, y]: Vec,
  wide: number,
  tall: number,
  full: number,
  liquid: readonly [string, string],
  inside: readonly Element[] = [],
): Element => {
  const w = (h: number): number => lerp(0.41, 0.5, h / tall) * wide;
  const body = (a: number, b: number, k = 1): Vec[] => [
    [x - w(a) * k, y + a],
    [x + w(a) * k, y + a],
    [x + w(b) * k, y + b],
    [x - w(b) * k, y + b],
  ];
  return group({ key }, [
    shape("glass", [body(0, tall)], "#cfe3f230", BEHIND),
    shape(
      "liquid",
      [body(0.1, full, 0.93)],
      linear(
        [0, y + full],
        [0, y],
        [
          [0, liquid[0]],
          [1, liquid[1]],
        ],
      ),
      BEHIND,
    ),
    shape(
      "surface",
      [ring([x, y + full], 0.93 * w(full), 0.07 * wide)],
      "#ffffff",
      {
        opacity: 0.35,
        ...BEHIND,
      },
    ),
    ...inside,
    pen(
      "glassWalls",
      [
        [
          [x - w(tall), y + tall],
          [x - w(0), y],
          [x + w(0), y],
          [x + w(tall), y + tall],
        ],
      ],
      "#dbe9f4",
      0.05,
      { opacity: 0.85 },
    ),
    pen(
      "shine",
      [
        [
          [x - 0.78 * w(tall), y + 0.88 * tall],
          [x - 0.76 * w(0), y + 0.2 * tall],
        ],
      ],
      "#ffffff",
      0.07,
      { opacity: 0.5 },
    ),
  ]);
};
/** Gas bubbles, each a thin bright ring. */
export const bubbles = (key: string, at: readonly Puff[]): Element[] =>
  at.length === 0
    ? []
    : [
        group({ key }, [
          dots(at, "#ffffff", { key: "fill", opacity: 0.35, ...BEHIND }),
          dots(
            at.map(([x, y, r]): Puff => [x - 0.35 * r, y + 0.35 * r, 0.3 * r]),
            "#ffffff",
            { key: "shine", ...BEHIND },
          ),
        ]),
      ];
/** A soda bottle standing up, its foot at a point, with its cap on or off. */
export const sodaBottle = (
  key: string,
  [x, y]: Vec,
  tall: number,
  inside: readonly Element[],
): Element => {
  const at = (dx: number, dy: number): Vec => [x + dx * tall, y + dy * tall];
  const side = (k: number, top: number): Vec[] => {
    const half: [number, number][] = [
      [0.15, 0.01],
      [0.165, 0.06],
      [0.165, 0.5],
      [0.15, 0.62],
      [0.075, 0.78],
      [0.06, 0.9],
    ];
    const some = half.filter(([, h]) => h <= top);
    return [
      ...some.map(([w, h]) => at(w * k, h)),
      ...some.toReversed().map(([w, h]) => at(-w * k, h)),
    ];
  };
  return group({ key }, [
    soft("glass", [side(1, 1)], "#bfe0c83c", BEHIND),
    soft(
      "liquid",
      [side(0.92, 0.7)],
      linear(at(-0.16, 0), at(0.16, 0), [
        [0, "#5fa9c466"],
        [0.35, "#b9e6f577"],
        [1, "#3f86a566"],
      ]),
      BEHIND,
    ),
    ...inside,
    path(P.smooth(side(1, 1), true), {
      key: "edge",
      fill: null,
      stroke: "#d6f0e0",
      width: 0.045,
      opacity: 0.8,
    }),
    pen("shine", [[at(-0.11, 0.56), at(-0.115, 0.12)]], "#ffffff", 0.07, {
      opacity: 0.5,
    }),
    round(
      "cap",
      x - 0.078 * tall,
      y + 0.89 * tall,
      0.156 * tall,
      0.085 * tall,
      0.03,
      linear(at(-0.078, 0), at(0.078, 0), ["#f08a7c", "#a83329"]),
      BEHIND,
    ),
  ]);
};

// ----- Iron -----------------------------------------------------------------------------------------------------

/** A nail lying down, its point to the right, rusted by `u` from 0 to 1. */
export const nail = (
  key: string,
  [x, y]: Vec,
  long: number,
  u: number,
): Element => {
  const r = 0.036 * long;
  const body: Vec[] = [
    [x, y - r],
    [x + 0.87 * long, y - r],
    [x + 0.93 * long, y - 0.62 * r],
    [x + 0.995 * long, y - 0.1 * r],
    [x + 0.995 * long, y + 0.1 * r],
    [x + 0.93 * long, y + 0.62 * r],
    [x + 0.87 * long, y + r],
    [x, y + r],
  ];
  const spots = Array.from({ length: 70 }, (_, i) => {
    const a = hashed(i, 31);
    const from = 0.75 * hashed(i, 32);
    const grown = Math.max(0, Math.min(1, (u - from) / 0.25));
    return [
      x + 0.02 * long + 0.9 * long * a,
      y + 1.5 * r * (hashed(i, 33) - 0.5),
      grown * r * (0.3 + 0.42 * hashed(i, 34)),
      i % 3,
    ] as const;
  }).filter((q) => q[2] > 0.005);
  return group({ key }, [
    round(
      "top",
      x - 0.05 * long,
      y - 2.3 * r,
      0.05 * long,
      4.6 * r,
      0.03,
      linear(
        [0, y + 2.3 * r],
        [0, y - 2.3 * r],
        ["#eef2f5", "#99a3ad", "#4d565f"],
      ),
      BEHIND,
    ),
    shape(
      "iron",
      [body],
      linear(
        [0, y + r],
        [0, y - r],
        [
          [0, "#c5cdd5"],
          [0.25, "#f6f8fa"],
          [0.6, "#98a3ae"],
          [1, "#4f5963"],
        ],
      ),
      BEHIND,
    ),
    ...["#8a3d1c", "#b9581f", "#d98238"].flatMap((color, n) => {
      const some = spots.filter((q) => q[3] === n);
      return some.length === 0
        ? []
        : [
            dots(
              some.map(([a, b, c]): Puff => [a, b, c]),
              color,
              { key: `rust${n}`, ...BEHIND },
            ),
          ];
    }),
  ]);
};
/** A drop of water lying on something, its foot at a point. */
export const drop = (key: string, [x, y]: Vec, wide: number): Element =>
  group({ key }, [
    soft(
      "water",
      [
        [
          [x - 0.5 * wide, y],
          [x - 0.42 * wide, y + 0.2 * wide],
          [x - 0.12 * wide, y + 0.36 * wide],
          [x + 0.18 * wide, y + 0.34 * wide],
          [x + 0.43 * wide, y + 0.18 * wide],
          [x + 0.5 * wide, y],
        ],
      ],
      linear([0, y + 0.36 * wide], [0, y], ["#d8f0ffcc", "#6fb4dfaa"]),
      BEHIND,
    ),
    dots([[x - 0.16 * wide, y + 0.24 * wide, 0.05 * wide]], "#ffffff", {
      key: "shine",
      ...BEHIND,
    }),
  ]);

// ----- What stands on the scale --------------------------------------------------------------------------------------

const steel = (x0: number, x1: number, [a, b, c]: Tones): Gradient =>
  linear(
    [x0, 0],
    [x1, 0],
    [
      [0, b],
      [0.3, a],
      [0.6, b],
      [1, c],
    ],
  );
/** One thing, some 0.8 wide and 0.95 tall, standing with its foot at a point. */
export type Thing =
  | "battery"
  | "lemon"
  | "vinegar"
  | "cola"
  | "coffee"
  | "milk"
  | "water"
  | "soda"
  | "soap"
  | "ammonia"
  | "lye";
export const thing = (what: Thing, [x, y]: Vec, k = 1): Element => {
  const at = (dx: number, dy: number): Vec => [x + dx * k, y + dy * k];
  const box = (
    key: string,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    fill: Paint,
    r = 0.04,
  ): Element =>
    round(
      key,
      x + x0 * k,
      y + y0 * k,
      (x1 - x0) * k,
      (y1 - y0) * k,
      r * k,
      fill,
      BEHIND,
    );
  const bottle = (
    tones: Tones,
    cap: string,
    label: string,
    handle = false,
  ): Element[] => [
    soft(
      "body",
      [
        [
          at(-0.27, 0.02),
          at(-0.28, 0.3),
          at(-0.27, 0.55),
          at(-0.1, 0.74),
          at(-0.09, 0.84),
          at(0.09, 0.84),
          at(0.1, 0.74),
          at(0.27, 0.55),
          at(0.28, 0.3),
          at(0.27, 0.02),
        ],
      ],
      steel(x - 0.28 * k, x + 0.28 * k, tones),
      BEHIND,
    ),
    ...(handle
      ? [pen("handle", [[at(0.14, 0.56), at(0.14, 0.4)]], tones[2], 0.07 * k)]
      : []),
    box("cap", -0.1, 0.82, 0.1, 0.95, cap, 0.03),
    box("label", -0.21, 0.13, 0.21, 0.38, label),
  ];
  const parts: Record<Thing, () => Element[]> = {
    battery: () => [
      box("posts", -0.25, 0.52, -0.13, 0.66, "#c9a13b", 0.02),
      box("post", 0.13, 0.52, 0.25, 0.66, "#c9a13b", 0.02),
      box(
        "body",
        -0.39,
        0,
        0.39,
        0.55,
        linear(at(0, 0.55), at(0, 0), ["#66717d", "#39424c"]),
      ),
      box("label", -0.3, 0.14, 0.3, 0.32, "#d8dde3"),
    ],
    lemon: () => [
      soft(
        "fruit",
        [
          [
            at(-0.42, 0.33),
            at(-0.3, 0.52),
            at(0, 0.62),
            at(0.28, 0.52),
            at(0.42, 0.34),
            at(0.28, 0.13),
            at(0, 0.03),
            at(-0.3, 0.12),
          ],
        ],
        radial(
          at(0, 0.32),
          0.45 * k,
          [
            [0, "#fff6ae"],
            [0.5, "#f5d531"],
            [1, "#c99a12"],
          ],
          { focus: at(-0.13, 0.44) },
        ),
        BEHIND,
      ),
      soft(
        "leaf",
        [[at(0.3, 0.52), at(0.37, 0.7), at(0.56, 0.72), at(0.46, 0.54)]],
        "#5f9a45",
        BEHIND,
      ),
    ],
    vinegar: () =>
      bottle(["#fdf6e4", "#e0cf9f", "#a98f58"], "#a83c32", "#fbf7ee"),
    cola: () => [
      box(
        "can",
        -0.23,
        0,
        0.23,
        0.84,
        steel(x - 0.23 * k, x + 0.23 * k, ["#f3877b", "#b8392f", "#741d17"]),
        0.06,
      ),
      box("lid", -0.2, 0.8, 0.2, 0.88, "#c9d0d7", 0.03),
      box("band", -0.23, 0.34, 0.23, 0.48, "#f5efe6", 0),
    ],
    coffee: () => [
      pen(
        "handle",
        [ring(at(0.33, 0.3), 0.14 * k, 0.14 * k, 24).concat([at(0.47, 0.3)])],
        "#c9d2da",
        0.07 * k,
      ),
      soft(
        "cup",
        [
          [
            at(-0.36, 0.56),
            at(-0.33, 0.2),
            at(-0.2, 0.02),
            at(0.2, 0.02),
            at(0.33, 0.2),
            at(0.36, 0.56),
          ],
        ],
        steel(x - 0.36 * k, x + 0.36 * k, ["#ffffff", "#dde4ea", "#98a4b0"]),
        BEHIND,
      ),
      shape(
        "coffee",
        [ring(at(0, 0.56), 0.34 * k, 0.07 * k)],
        "#5b3419",
        BEHIND,
      ),
    ],
    milk: () => [
      shape(
        "top",
        [[at(-0.26, 0.6), at(-0.14, 0.88), at(0.14, 0.88), at(0.26, 0.6)]],
        "#cfdbe8",
        BEHIND,
      ),
      box(
        "carton",
        -0.26,
        0,
        0.26,
        0.62,
        steel(x - 0.26 * k, x + 0.26 * k, ["#ffffff", "#eef3f8", "#aab8c8"]),
        0.02,
      ),
      box("band", -0.26, 0.18, 0.26, 0.38, "#4f8fd0", 0),
    ],
    water: () => [
      shape(
        "glass",
        [[at(-0.22, 0), at(0.22, 0), at(0.28, 0.82), at(-0.28, 0.82)]],
        "#dcecf7",
        BEHIND,
      ),
      shape(
        "liquid",
        [[at(-0.2, 0.06), at(0.2, 0.06), at(0.245, 0.62), at(-0.245, 0.62)]],
        linear(at(0, 0.62), at(0, 0.06), ["#a9dcf5", "#5fb0dc"]),
        BEHIND,
      ),
    ],
    soda: () => [
      box(
        "box",
        -0.28,
        0,
        0.28,
        0.8,
        steel(x - 0.28 * k, x + 0.28 * k, ["#ffd58f", "#ec9a3c", "#a8611c"]),
        0.02,
      ),
      dots([[...at(0, 0.44), 0.18 * k]], "#fbf3e2", {
        key: "label",
        ...BEHIND,
      }),
    ],
    soap: () => [
      box(
        "bar",
        -0.38,
        0.04,
        0.38,
        0.4,
        linear(at(0, 0.4), at(0, 0.04), ["#f6e6f3", "#cf9fc6"]),
        0.14,
      ),
      dots(
        [
          [...at(-0.2, 0.54), 0.1 * k],
          [...at(0.04, 0.64), 0.14 * k],
          [...at(0.26, 0.5), 0.08 * k],
        ],
        "#cfe6f5",
        { key: "suds", ...BEHIND },
      ),
    ],
    ammonia: () =>
      bottle(["#eef6ff", "#b5cfe6", "#6f8eab"], "#3f6fa8", "#f7fafc", true),
    lye: () =>
      bottle(["#8d97a2", "#4b5560", "#222a32"], "#c9483c", "#f2c14b", true),
  };
  return group({ key: what }, parts[what]());
};
/** An eye, open, looking ahead. */
export const eye = (key: string, [x, y]: Vec, wide: number): Element => {
  const at = (dx: number, dy: number): Vec => [x + dx * wide, y + dy * wide];
  return group({ key }, [
    soft(
      "white",
      [
        [
          at(-0.5, 0),
          at(-0.25, 0.2),
          at(0, 0.26),
          at(0.25, 0.2),
          at(0.5, 0),
          at(0.25, -0.17),
          at(0, -0.21),
          at(-0.25, -0.17),
        ],
      ],
      "#f6f8fa",
      BEHIND,
    ),
    sphere(
      "iris",
      at(0, 0.02),
      0.19 * wide,
      ["#a6c9dd", "#4f88a8", "#234a60"],
      BEHIND,
    ),
    dots([[...at(0, 0.02), 0.085 * wide]], "#14181d", {
      key: "pupil",
      ...BEHIND,
    }),
    dots([[...at(-0.06, 0.08), 0.035 * wide]], "#ffffff", {
      key: "shine",
      ...BEHIND,
    }),
    path(
      P.smooth(
        [
          at(-0.55, 0.03),
          at(-0.28, 0.25),
          at(0, 0.32),
          at(0.28, 0.25),
          at(0.55, 0.03),
        ],
        false,
      ),
      {
        key: "lid",
        fill: null,
        stroke: "#c98f6e",
        width: 0.07 * wide,
        cap: "round",
      },
    ),
  ]);
};
export { ATOM };
