/**
 * The things Electricity is drawn with (electricity.ts), as they look: a
 * bulb that glows by how much power it takes, a battery, copper wire whole
 * and close up, a meter, a switch, a balloon, and a power line's towers.
 * Each is lit from the upper left. Glass, metal and rubber are a few
 * shaded shapes each, so that a picture stays light to draw.
 */

import { dots, ramp, strokes } from "./cell-geom.ts";
import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import type { Gradient } from "./element.ts";
import type { Vec } from "./geometry.ts";
import { linear, radial } from "./gradient.ts";
import { clamp, lerp } from "./kit.ts";
import { cos, sin } from "./libm.ts";
import * as P from "./path.ts";
import { hashed } from "./plant-geom.ts";
import { patch } from "./storm-cloud.ts";

type Paint = string | Gradient;
type Puff = readonly [x: number, y: number, r: number];
export const TINT = {
  electron: "#2f6fb8",
  electronLit: "#9cc6ee",
  copper: "#c47a45",
  copperLit: "#f0b98a",
  copperDark: "#8a4d27",
  plus: "#c9503c",
  steel: "#aab3bd",
  steelLit: "#eef2f5",
  steelDark: "#6b7682",
  board: "#f2ece0",
} as const;

/** A smooth closed shape through points. */
const blob = (
  pts: readonly Vec[],
  fill: Paint,
  key: string,
  extra: Record<string, unknown> = {},
): Element => path(P.smooth(pts, true), { fill, stroke: null, key, ...extra });

// ----- Small things ---------------------------------------------------------------------------------------

/** Round beads lit from the upper left, in three flat tones, all as three shapes. */
export const beads = (
  key: string,
  at: readonly Puff[],
  dark: string,
  mid: string,
  light: string,
): Element[] =>
  at.length === 0
    ? []
    : [
        group({ key }, [
          dots(at, dark, { key: "dark" }),
          dots(
            at.map(([x, y, r]): Puff => [x - 0.1 * r, y + 0.1 * r, 0.86 * r]),
            mid,
            { key: "mid" },
          ),
          dots(
            at.map(([x, y, r]): Puff => [x - 0.32 * r, y + 0.34 * r, 0.3 * r]),
            light,
            { key: "light" },
          ),
        ]),
      ];
/** Electrons: blue beads, each with its minus sign where there is room. */
export const electrons = (
  key: string,
  at: readonly Vec[],
  r = 0.09,
  signs = false,
): Element[] =>
  at.length === 0
    ? []
    : [
        group({ key }, [
          dots(
            at.map(([x, y]): Puff => [x, y, r]),
            "#1f4f8a",
            { key: "dark" },
          ),
          dots(
            at.map(([x, y]): Puff => [x - 0.08 * r, y + 0.08 * r, 0.84 * r]),
            TINT.electron,
            { key: "mid" },
          ),
          ...(signs
            ? [
                path(
                  at.flatMap(([x, y]) =>
                    P.polyline([
                      [x - 0.42 * r, y],
                      [x + 0.42 * r, y],
                    ]),
                  ),
                  {
                    fill: null,
                    stroke: "#ffffff",
                    width: 0.24 * r,
                    cap: "round",
                    key: "signs",
                  },
                ),
              ]
            : [
                dots(
                  at.map(([x, y]): Puff => [
                    x - 0.3 * r,
                    y + 0.32 * r,
                    0.26 * r,
                  ]),
                  TINT.electronLit,
                  { key: "light" },
                ),
              ]),
        ]),
      ];

// ----- Wire -----------------------------------------------------------------------------------------------

/** Bare copper wire along a line, round, lit from above. */
export const wire = (
  key: string,
  ways: readonly (readonly Vec[])[],
  wide = 0.17,
): Element[] => {
  const pen = (color: string, w: number, name: string, up = 0): Element =>
    path(
      ways.flatMap((l) =>
        P.polyline(l.map(([x, y]): Vec => [x - 0.4 * up, y + up])),
      ),
      {
        fill: null,
        stroke: color,
        width: w,
        cap: "round",
        join: "round",
        key: name,
      },
    );
  return [
    group({ key }, [
      pen(TINT.copperDark, wide, "under"),
      pen(TINT.copper, 0.74 * wide, "metal", 0.06 * wide),
      pen(TINT.copperLit, 0.18 * wide, "shine", 0.2 * wide),
    ]),
  ];
};

// ----- A bulb ---------------------------------------------------------------------------------------------

/**
 * A bulb standing on its base at `at`, `k` high, as bright as `glow`: its
 * power against the brightest's, from 0 to 1. Light only ever changes as
 * smoothly as `glow` does.
 */
export const bulb = (
  key: string,
  [x, y]: Vec,
  k: number,
  glow: number,
): Element[] => {
  const g = clamp(glow);
  const at = (dx: number, dy: number): Vec => [x + dx * k, y + dy * k];
  const glass: Vec[] = [
    at(-0.13, 0.27),
    at(-0.15, 0.36),
    at(-0.24, 0.5),
    at(-0.3, 0.66),
    at(-0.27, 0.83),
    at(-0.15, 0.96),
    at(0, 1.0),
    at(0.15, 0.96),
    at(0.27, 0.83),
    at(0.3, 0.66),
    at(0.24, 0.5),
    at(0.15, 0.36),
    at(0.13, 0.27),
  ];
  const coil: Vec[] = Array.from({ length: 33 }, (_, i) => {
    const t = i / 32;
    return at(
      lerp(-0.11, 0.11, t) + 0.012 * sin(t * 44),
      0.66 + 0.05 * sin(t * Math.PI) + 0.03 * cos(t * 44),
    );
  });
  const mid = at(0, 0.68);
  return [
    group({ key }, [
      ...(g > 0.004
        ? [
            path(P.circle(mid[0], mid[1], 0.95 * k), {
              fill: radial(mid, 0.95 * k, [
                [0, `#ffd766${hex(0.95 * g)}`],
                [0.3, `#ffd766${hex(0.62 * g)}`],
                [0.62, `#ffcf5a${hex(0.2 * g)}`],
                [1, "#ffcf5a00"],
              ]),
              stroke: null,
              key: "light",
              spill: true,
              container: false,
            }),
          ]
        : []),
      blob(
        glass,
        radial(mid, 0.36 * k, [
          [0, mix("#dfe7ee", "#fff6cf", g)],
          [0.7, mix("#c9d5df", "#ffe48d", g)],
          [1, mix("#a3b4c3", "#f6c65b", g)],
        ]),
        "glass",
        { opacity: 0.94 },
      ),
      path(
        [
          ...P.smooth([at(-0.045, 0.28), at(-0.06, 0.45), at(-0.11, 0.66)]),
          ...P.smooth([at(0.045, 0.28), at(0.06, 0.45), at(0.11, 0.66)]),
        ],
        {
          fill: null,
          stroke: "#6e7a86",
          width: 0.018 * k,
          cap: "round",
          key: "posts",
        },
      ),
      strokes([coil], mix("#5a636d", "#fffdf0", Math.sqrt(g)), 0.017 * k, {
        key: "filament",
      }),
      blob(
        [
          at(-0.215, 0.62),
          at(-0.2, 0.79),
          at(-0.1, 0.9),
          at(-0.14, 0.78),
          at(-0.17, 0.66),
        ],
        "#ffffff",
        "shine",
        { opacity: 0.55 },
      ),
      // The screw, its thread and its foot.
      patch(
        [
          [
            at(-0.135, 0.29),
            at(0.135, 0.29),
            at(0.13, 0.07),
            at(0.08, 0.02),
            at(-0.08, 0.02),
            at(-0.13, 0.07),
          ],
        ],
        linear(at(-0.135, 0), at(0.135, 0), [
          [0, "#8d7a4c"],
          [0.28, "#f1e0ad"],
          [0.55, "#c9b071"],
          [1, "#75633a"],
        ]),
        { key: "screw" },
      ),
      path(
        [0.1, 0.155, 0.21, 0.265].flatMap((h) =>
          P.polyline([at(-0.138, h - 0.012), at(0.138, h + 0.012)]),
        ),
        {
          fill: null,
          stroke: "#6a5830",
          width: 0.016 * k,
          cap: "round",
          key: "thread",
        },
      ),
      patch(
        [
          [
            at(-0.06, 0.03),
            at(0.06, 0.03),
            at(0.035, -0.02),
            at(-0.035, -0.02),
          ],
        ],
        "#4d545c",
        { key: "foot" },
      ),
    ]),
  ];
};
/** An opacity from 0 to 1 as two hex digits. */
export const hex = (a: number): string =>
  Math.round(255 * clamp(a))
    .toString(16)
    .padStart(2, "0");

// ----- A battery ------------------------------------------------------------------------------------------

/** A battery lying on its side, `long` by `tall`, its plus end on the right, its middle at `at`. */
export const battery = (
  key: string,
  [x, y]: Vec,
  long: number,
  tall: number,
): Element[] => {
  const [a, b] = [x - long / 2, x + long / 2];
  const [lo, hi] = [y - tall / 2, y + tall / 2];
  const round = (
    p: number,
    q: number,
    fill: Paint,
    name: string,
    k = 1,
    r = 0.1,
  ): Element =>
    path(P.rect(p, y - (k * tall) / 2, q - p, k * tall, r * tall), {
      fill,
      stroke: null,
      key: name,
    });
  const shaded = (dark: string, mid: string, light: string): Gradient =>
    linear(
      [0, hi],
      [0, lo],
      [
        [0, mid],
        [0.2, light],
        [0.5, mid],
        [1, dark],
      ],
    );
  const split = lerp(a, b, 0.68);
  return [
    group({ key }, [
      round(
        b - 0.02,
        b + 0.11,
        shaded("#747d86", "#b9c1c9", "#f2f5f7"),
        "nub",
        0.34,
      ),
      round(a, b, shaded("#1d2126", "#343a42", "#6d7681"), "can"),
      patch(
        [
          [
            [split, lo],
            [b - 0.04 * long, lo],
            [b - 0.04 * long, hi],
            [split, hi],
          ],
        ],
        shaded("#94501f", "#d17b3a", "#f6bd86"),
        { key: "band" },
      ),
      round(b - 0.05 * long, b, shaded("#747d86", "#b9c1c9", "#f2f5f7"), "cap"),
      round(
        a,
        a + 0.035 * long,
        shaded("#747d86", "#b9c1c9", "#f2f5f7"),
        "back",
      ),
      path(
        [
          ...P.polyline([
            [lerp(a, b, 0.1), y],
            [lerp(a, b, 0.1) + 0.3 * tall, y],
          ]),
          ...P.polyline([
            [lerp(a, b, 0.81) - 0.15 * tall, y],
            [lerp(a, b, 0.81) + 0.15 * tall, y],
          ]),
          ...P.polyline([
            [lerp(a, b, 0.81), y - 0.15 * tall],
            [lerp(a, b, 0.81), y + 0.15 * tall],
          ]),
        ],
        {
          fill: null,
          stroke: "#ffffff",
          width: 0.085 * tall,
          cap: "round",
          key: "signs",
        },
      ),
    ]),
  ];
};

// ----- A switch and a meter -------------------------------------------------------------------------------

/** A knife switch across a gap `long` wide whose middle is `at`, open or `shut` from 0 to 1. */
export const knife = (
  key: string,
  [x, y]: Vec,
  long: number,
  shut: number,
): Element[] => {
  const a = ((1 - clamp(shut)) * 38 * Math.PI) / 180;
  const from: Vec = [x - long / 2, y];
  const tip: Vec = [from[0] + long * cos(a), from[1] + long * sin(a)];
  return [
    group({ key }, [
      path(P.rect(x - 0.72 * long, y - 0.24, 1.44 * long, 0.16, 0.05), {
        fill: linear([0, y - 0.08], [0, y - 0.24], ["#d9c8a6", "#a98d5f"]),
        stroke: null,
        key: "board",
      }),
      path(
        [
          ...P.rect(from[0] - 0.05, y - 0.1, 0.1, 0.13, 0.02),
          ...P.rect(x + long / 2 - 0.05, y - 0.1, 0.1, 0.13, 0.02),
        ],
        { fill: TINT.steelDark, stroke: null, key: "posts" },
      ),
      path(P.polyline([from, tip]), {
        fill: null,
        stroke: TINT.steelDark,
        width: 0.1,
        cap: "round",
        key: "blade",
      }),
      path(
        P.polyline([
          [from[0], from[1] + 0.015],
          [tip[0], tip[1] + 0.015],
        ]),
        {
          fill: null,
          stroke: TINT.steelLit,
          width: 0.04,
          cap: "round",
          key: "bladeLit",
        },
      ),
      dots([[...tip, 0.085]], "#3b4148", { key: "knob" }),
    ]),
  ];
};
/** A meter's round face, its needle at `share` of its full turn. */
export const dial = (
  key: string,
  [x, y]: Vec,
  r: number,
  share: number,
): Element[] => {
  const a = lerp(145, 35, clamp(share)) * (Math.PI / 180);
  const spoke = (k: number, t: number): Vec => [
    x + k * r * cos(t),
    y - 0.12 * r + k * r * sin(t),
  ];
  return [
    group({ key }, [
      dots([[x, y, r]], "#4a525b", { key: "rim" }),
      dots([[x, y, 0.88 * r]], "#fbfaf5", { key: "face" }),
      path(
        Array.from({ length: 6 }, (_, i) => {
          const t = lerp(145, 35, i / 5) * (Math.PI / 180);
          return P.polyline([spoke(0.62, t), spoke(0.76, t)]);
        }).flat(),
        {
          fill: null,
          stroke: "#4a525b",
          width: 0.035 * r,
          cap: "round",
          key: "ticks",
        },
      ),
      path(P.polyline([spoke(-0.08, a), spoke(0.68, a)]), {
        fill: null,
        stroke: TINT.plus,
        width: 0.06 * r,
        cap: "round",
        key: "needle",
      }),
      dots([[x, y - 0.12 * r, 0.07 * r]], "#4a525b", { key: "pin" }),
    ]),
  ];
};

// ----- Inside a wire --------------------------------------------------------------------------------------

/** A length of copper from `x0` to `x1`, `tall` high, seen into: the glassy metal and its atoms in rows. */
export const insideWire = (
  key: string,
  x0: number,
  x1: number,
  y: number,
  tall: number,
  atoms: readonly Vec[],
  r: number,
): Element[] => [
  group({ key }, [
    patch(
      [
        [
          [x0, y - tall / 2],
          [x1, y - tall / 2],
          [x1, y + tall / 2],
          [x0, y + tall / 2],
        ],
      ],
      linear(
        [0, y + tall / 2],
        [0, y - tall / 2],
        [
          [0, "#e2a878"],
          [0.16, "#f7d9bd"],
          [0.5, "#f1c8a3"],
          [0.86, "#dc9f6d"],
          [1, "#b87443"],
        ],
      ),
      { key: "metal" },
    ),
    ...beads(
      "atoms",
      atoms.map(([ax, ay]): Puff => [ax, ay, r]),
      "#9c5a2e",
      "#cc8450",
      "#f6cda9",
    ),
    path(
      atoms.flatMap(([ax, ay]) => [
        ...P.polyline([
          [ax - 0.34 * r, ay],
          [ax + 0.34 * r, ay],
        ]),
        ...P.polyline([
          [ax, ay - 0.34 * r],
          [ax, ay + 0.34 * r],
        ]),
      ]),
      {
        fill: null,
        stroke: "#fff4ea",
        width: 0.13 * r,
        cap: "round",
        key: "plusSigns",
      },
    ),
    patch(
      [
        [
          [x0, y + 0.3 * tall],
          [x1, y + 0.3 * tall],
          [x1, y + 0.42 * tall],
          [x0, y + 0.42 * tall],
        ],
      ],
      "#ffffff",
      { key: "gloss", opacity: 0.35 },
    ),
  ]),
];

// ----- A balloon ------------------------------------------------------------------------------------------

/** A balloon with its middle at `at`, `r` wide each way. */
export const balloon = (key: string, [x, y]: Vec, r: number): Element[] => {
  const at = (dx: number, dy: number): Vec => [x + dx * r, y + dy * r];
  return [
    group({ key }, [
      strokes(
        [[at(0, -1.28), at(0.06, -1.5), at(-0.05, -1.75), at(0.03, -2.0)]],
        "#8a8f96",
        0.025,
        { key: "string" },
      ),
      blob(
        [
          at(0, -1.16),
          at(-0.42, -0.86),
          at(-0.78, -0.4),
          at(-0.93, 0.12),
          at(-0.8, 0.62),
          at(-0.44, 0.94),
          at(0, 1.04),
          at(0.44, 0.94),
          at(0.8, 0.62),
          at(0.93, 0.12),
          at(0.78, -0.4),
          at(0.42, -0.86),
        ],
        radial(
          at(0, 0),
          1.15 * r,
          [
            [0, "#f0a25a"],
            [0.55, "#e07f35"],
            [1, "#ad5418"],
          ],
          { focus: at(-0.34, 0.42) },
        ),
        "rubber",
      ),
      patch([[at(-0.1, -1.3), at(0.1, -1.3), at(0, -1.12)]], "#ad5418", {
        key: "knot",
      }),
      blob(
        [at(-0.56, 0.42), at(-0.44, 0.7), at(-0.2, 0.82), at(-0.32, 0.62)],
        "#ffffff",
        "shine",
        { opacity: 0.6 },
      ),
    ]),
  ];
};

// ----- The grid -------------------------------------------------------------------------------------------

/** A steel tower on its foot at `at`, `k` high, and where its wires hang. */
export const towerWires = ([x, y]: Vec, k: number): Vec[] => [
  [x - 0.24 * k, y + 0.8 * k],
  [x + 0.24 * k, y + 0.8 * k],
  [x - 0.32 * k, y + 0.62 * k],
  [x + 0.32 * k, y + 0.62 * k],
];
export const tower = (key: string, [x, y]: Vec, k: number): Element[] => {
  const at = (dx: number, dy: number): Vec => [x + dx * k, y + dy * k];
  const half = (t: number): number => lerp(0.15, 0.035, ramp(t, 0, 0.7));
  const rungs = [0, 0.16, 0.31, 0.45, 0.58, 0.7];
  return [
    group({ key }, [
      path(
        [
          ...P.polyline([at(-0.15, 0), at(-0.035, 0.62), at(0, 1)]),
          ...P.polyline([at(0.15, 0), at(0.035, 0.62), at(0, 1)]),
          ...rungs.slice(0, -1).flatMap((t, i) => {
            const u = rungs[i + 1]!;
            return [
              ...P.polyline([at(-half(t), t), at(half(u), u)]),
              ...P.polyline([at(half(t), t), at(-half(u), u)]),
            ];
          }),
          ...[
            [0.84, 0.24],
            [0.66, 0.32],
          ].flatMap(([h, w]) => [
            ...P.polyline([at(-w!, h!), at(w!, h!)]),
            ...P.polyline([at(-w!, h!), at(0, h! + 0.07), at(w!, h!)]),
          ]),
        ],
        {
          fill: null,
          stroke: "#56626e",
          width: 0.018 * k,
          cap: "round",
          join: "round",
          key: "steel",
        },
      ),
      path(
        towerWires([x, y], k).flatMap(([a, b]) =>
          P.polyline([
            [a, b + 0.04 * k],
            [a, b],
          ]),
        ),
        {
          fill: null,
          stroke: "#8d4f2b",
          width: 0.03 * k,
          cap: "round",
          key: "insulators",
        },
      ),
    ]),
  ];
};
/** A wooden street pole on its foot at `at`, `k` high, its crossarm and insulators, one wire still up to the left. */
export const streetPole = (key: string, [x, y]: Vec, k: number): Element[] => {
  const at = (dx: number, dy: number): Vec => [x + dx * k, y + dy * k];
  const knobs = [-0.3, 0.3];
  return [
    group({ key }, [
      path(P.polyline([at(-0.62, 0.9), at(-0.45, 0.875), at(-0.3, 0.9)]), {
        fill: null,
        stroke: "#3b444c",
        width: 0.028 * k,
        cap: "round",
        key: "wireUp",
      }),
      patch(
        [[at(-0.045, 0), at(0.045, 0), at(0.032, 1), at(-0.032, 1)]],
        linear(at(-0.045, 0), at(0.045, 0), ["#b58a5c", "#7a5533"]),
        { key: "wood" },
      ),
      patch(
        [[at(-0.36, 0.8), at(0.36, 0.8), at(0.36, 0.86), at(-0.36, 0.86)]],
        linear(at(0, 0.86), at(0, 0.8), ["#b58a5c", "#7a5533"]),
        { key: "crossarm" },
      ),
      dots(
        knobs.map((d) => [...at(d, 0.89), 0.032 * k] as const),
        "#5b7f93",
        { key: "insulators" },
      ),
    ]),
  ];
};
/** A wire hanging from one point to another, sagging by `sag`. */
export const hung = (a: Vec, b: Vec, sag: number, n = 12): Vec[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    return [lerp(a[0], b[0], t), lerp(a[1], b[1], t) - 4 * sag * t * (1 - t)];
  });
/** A house with a window as bright as `glow`. */
export const home = (
  key: string,
  [x, y]: Vec,
  k: number,
  glow: number,
): Element[] => {
  const at = (dx: number, dy: number): Vec => [x + dx * k, y + dy * k];
  const pane = mix("#5b6b7a", "#ffdf85", clamp(glow));
  const quad = (a: Vec, b: Vec): Vec[] => [a, [b[0], a[1]], b, [a[0], b[1]]];
  return [
    group({ key }, [
      patch(
        [quad(at(-0.5, 0), at(0.5, 0.55))],
        linear(at(-0.5, 0), at(0.5, 0), ["#f1e3c8", "#cdb78f"]),
        { key: "walls" },
      ),
      patch(
        [[at(-0.62, 0.53), at(0.62, 0.53), at(0.3, 0.98), at(-0.3, 0.98)]],
        linear(at(0, 0.98), at(0, 0.53), ["#b3765a", "#8a5138"]),
        { key: "roof" },
      ),
      patch([quad(at(0.18, 0.72), at(0.3, 1.1))], "#8a5138", {
        key: "chimney",
      }),
      patch(
        [
          quad(at(-0.36, 0.2), at(-0.1, 0.42)),
          quad(at(0.1, 0.2), at(0.36, 0.42)),
        ],
        pane,
        { key: "windows" },
      ),
      patch([quad(at(-0.05, 0), at(0.05, 0.3))], "#75553c", { key: "door" }),
    ]),
  ];
};
/** Grains of something, set down at random in a box, the same each time. */
export const scattered = (
  n: number,
  [x0, y0, x1, y1]: readonly [number, number, number, number],
  seed: number,
): Vec[] =>
  Array.from({ length: n }, (_, i): Vec => [
    lerp(x0, x1, hashed(i, seed)),
    lerp(y0, y1, hashed(i, seed + 1)),
  ]);
