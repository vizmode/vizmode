/**
 * Skies and land as they look, for Light (light.ts): a clear sky by day and
 * at dusk, a rainbow over wet fields, and a desert, the Moon and the sea.
 *
 * The colors of every sky and bow are worked out in light-optics.ts, and a
 * gradient only carries them from one height to the next. The land is made
 * up, and is lit from where the Sun of the picture is.
 */

import type { Element } from "./draw.ts";
import { mix, path } from "./draw.ts";
import type { Gradient } from "./element.ts";
import type { Vec } from "./geometry.ts";
import { linear, radial } from "./gradient.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as O from "./light-optics.ts";
import * as P from "./path.ts";
import { hashed } from "./plant-geom.ts";

type Paint = string | Gradient;
type Box4 = readonly [x0: number, y0: number, x1: number, y1: number];

const boxed = ([x0, y0, x1, y1]: Box4): Vec[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
/** Loops filled as one shape, flat or shaded. */
const patch = (
  key: string,
  loops: readonly (readonly Vec[])[],
  fill: Paint,
  extra: Record<string, unknown> = {},
): Element =>
  path(
    loops.flatMap((l) => P.polyline(l, true)),
    { fill, stroke: null, container: false, key, ...extra },
  );
/** An opacity from 0 to 1 as two hex digits. */
const hex = (a: number): string =>
  Math.round(255 * clamp(a))
    .toString(16)
    .padStart(2, "0");
const down = (top: number, low: number, stops: readonly string[]): Gradient =>
  linear([0, top], [0, low], stops);

// ----- Skies ------------------------------------------------------------------------------------------------------

/** How bright a light looks to the eye. */
const brightOf = (light: O.Light): number => {
  const [l, m] = O.conesOf(light);
  return 0.69 * l + 0.348 * m;
};
/** Heights in the sky whose colors are worked out, closer together near the horizon. */
const HEIGHTS = [
  0, 0.5, 1, 2, 3, 4.5, 6.5, 9, 12, 16, 21, 27, 34, 42, 52, 66, 90,
];
const shades = (
  at: (up: number) => O.Light,
  to: number,
  dims: number,
): (readonly [number, string])[] => {
  const all = HEIGHTS.filter((up) => up <= to).map((up) => {
    const light = at(up);
    return { up, light, bright: brightOf(light) };
  });
  const most = Math.max(...all.map((a) => a.bright));
  return all.map(({ up, light, bright }) => [
    up / to,
    O.colorOf(light, libm.pow(bright / most, dims)),
  ]);
};
let day: (readonly [number, string])[] | undefined;
let dusk: (readonly [number, string])[] | undefined;
/** The colors of a clear sky from the horizon up, each at its share of the way, to 66 degrees by day and 42 at dusk. */
export const dayShades = (): readonly (readonly [number, string])[] =>
  (day ??= shades((up) => O.dayAt(up), 66, 0.13));
export const duskShades = (): readonly (readonly [number, string])[] =>
  (dusk ??= shades(O.duskAt, 42, 0.3));
/** A clear sky, the horizon at the foot of its box. */
export const clearSky = (
  key: string,
  at: Box4,
  stops: readonly (readonly [number, string])[],
): Element => patch(key, [boxed(at)], linear([0, at[1]], [0, at[3]], stops));
/** A Sun in a sky, and the glow of the air around it, which ends with its picture; none where there is no air. */
export const sunIn = (
  key: string,
  sky: Box4,
  at: Vec,
  r: number,
  color: string,
  glow: string,
  wide: number,
): Element[] => [
  ...(wide > 0
    ? [
        patch(
          `${key}Glow`,
          [
            boxed([
              Math.max(sky[0], at[0] - wide),
              Math.max(sky[1], at[1] - wide),
              Math.min(sky[2], at[0] + wide),
              Math.min(sky[3], at[1] + wide),
            ]),
          ],
          radial(at, wide, [
            [0, `${glow}d0`],
            [0.16, `${glow}9c`],
            [0.4, `${glow}48`],
            [0.7, `${glow}14`],
            [1, `${glow}00`],
          ]),
        ),
      ]
    : []),
  path(P.circle(at[0], at[1], r), {
    fill: color,
    stroke: null,
    container: false,
    key,
  }),
];

// ----- A bow ------------------------------------------------------------------------------------------------------

/** Where a bow's light is worked out for a picture, in degrees, closest where its colors are. */
const AT = [
  0,
  15,
  26,
  33,
  37,
  39,
  ...Array.from({ length: 30 }, (_, i) => 39.6 + i * 0.1),
  42.8,
  44,
  49.6,
  ...Array.from({ length: 18 }, (_, i) => 50.2 + i * 0.25),
  55.5,
  57.5,
  59.5,
];
/** How strongly a bow is lit, against a sky: 1 for the first bow's red at its brightest. */
const LIT = 560;
/**
 * The light of both bows as a color and how much it hides of the sky behind
 * it, by degrees from the point opposite the Sun.
 */
export const bowShades = (() => {
  let made: (readonly [at: number, color: string, much: number])[] | undefined;
  return (): readonly (readonly [number, string, number])[] =>
    (made ??= AT.map((a) => {
      const all = O.bowLight();
      const k = a / O.BOW_EACH;
      const i = Math.min(Math.floor(k), all.length - 2);
      const c = [0, 1, 2].map((n) =>
        Math.max(0, lerp(all[i]![n]!, all[i + 1]![n]!, k - i)),
      );
      const most = Math.max(...c, 1e-9);
      return [
        a,
        O.hueOf([c[0]! / most, c[1]! / most, c[2]! / most]),
        clamp(libm.pow(most * LIT, 0.66)),
      ] as const;
    }));
})();
/**
 * Trees in a clump along the ground, lit from the side their Sun is on:
 * round crowns of a dozen leafy masses each, the far side in shade.
 */
const trees = (
  key: string,
  from: number,
  to: number,
  y: number,
  high: number,
  seed: number,
  tones: readonly [low: string, mid: string, lit: string],
  lit: Vec,
): Element[] => {
  const n = Math.max(1, Math.round((to - from) / (0.5 * high)));
  const crowns = Array.from({ length: n }, (_, i) => {
    const tall = high * (0.72 + 0.34 * hashed(i, seed));
    const wide = 0.36 * tall * (0.9 + 0.3 * hashed(i, seed + 1));
    const x =
      n === 1
        ? (from + to) / 2
        : lerp(from + wide, to - wide, i / (n - 1)) +
          0.1 * high * (hashed(i, seed + 2) - 0.5);
    return { x, tall, wide, c: y + 0.6 * tall };
  });
  /** Masses over a crown, from its shaded side to its lit one. */
  const masses = (low: number, size: number, shift: number): P.Path =>
    crowns.flatMap(({ x, tall, wide, c }, i) =>
      Array.from({ length: 13 }, (_, k) => {
        const a = k * 2.4 + 6 * hashed(i, seed + 4);
        const r = Math.sqrt((k + 0.5) / 13) * 0.82;
        const [u, v] = [r * libm.cos(a), r * libm.sin(a)];
        return { u, v, k };
      })
        .filter(({ u, v }) => u * lit[0] + v * lit[1] > low)
        .flatMap(({ u, v, k }) => {
          const q = size * wide * (0.34 + 0.16 * hashed(13 * i + k, seed + 5));
          const at: Vec = [
            x + u * wide + shift * lit[0] * wide,
            c + v * 0.42 * tall + shift * lit[1] * wide,
          ];
          return P.smooth(
            Array.from({ length: 9 }, (__, j): Vec => {
              const b = (j / 9) * 2 * Math.PI;
              const w = q * (0.84 + 0.3 * hashed(13 * i + 7 * k + j, seed + 6));
              return [at[0] + w * libm.cos(b), at[1] + w * libm.sin(b)];
            }),
            true,
          );
        }),
    );
  const layer = (name: string, d: P.Path, hue: string): Element =>
    path(d, {
      fill: hue,
      stroke: null,
      container: false,
      key: `${key}${name}`,
    });
  return [
    path(
      crowns.flatMap(({ x, tall }) =>
        P.polyline([
          [x, y - 0.02],
          [x, y + 0.45 * tall],
        ]),
      ),
      {
        fill: null,
        stroke: tones[0],
        width: 0.07 * high,
        key: `${key}Trunks`,
      },
    ),
    layer(
      "Dark",
      [
        ...crowns.flatMap(({ x, c, tall, wide }) =>
          P.ellipse(x, c, 0.86 * wide, 0.36 * tall),
        ),
        ...masses(-9, 1, 0),
      ],
      tones[0],
    ),
    layer("Mid", masses(-0.18, 0.86, 0.1), tones[1]),
    layer("Lit", masses(0.2, 0.56, 0.22), tones[2]),
  ];
};
/** A line of hills from side to side, as high as it is told and a little uneven. */
const hills = (
  key: string,
  [x0, , x1]: Box4,
  foot: number,
  high: number,
  seed: number,
  paint: Paint,
): Element => {
  const n = 36;
  const top = Array.from({ length: n + 1 }, (_, i): Vec => {
    const u = i / n;
    return [
      lerp(x0, x1, u),
      foot +
        high *
          (0.55 +
            0.28 * libm.sin(seed + 7.1 * u) +
            0.14 * libm.sin(2.3 * seed + 17 * u) +
            0.05 * hashed(i, seed)),
    ];
  });
  return patch(key, [[[x0, foot - 0.02], ...top, [x1, foot - 0.02]]], paint);
};
/** Between the bows, in degrees, where no drop sends any light. */
const BETWEEN = 46;
/** Where a bow's picture is: its ground line, the point opposite the Sun, and how long a degree is. */
export interface BowView {
  readonly box: Box4;
  readonly ground: number;
  readonly middle: Vec;
  readonly degree: number;
}
/**
 * Both bows over wet fields with the Sun behind you: a rain-dark sky, the
 * bows' own light on it, rain, far hills, and ground in full sun.
 */
export function bowLand(
  { box, ground, middle, degree }: BowView,
  /** Where words are, and no rain is drawn. */
  clear: readonly Box4[] = [],
): {
  sky: Element[];
  first: Element;
  second: Element;
  land: Element[];
} {
  const [x0, y0, x1, y1] = box;
  const far = AT[AT.length - 1]! * degree;
  /** What of a circle around the point opposite the Sun is over the ground. */
  const over = (r: number): Vec[] => {
    const from = libm.asin((ground - middle[1]) / r);
    return Array.from({ length: 73 }, (_, i): Vec => {
      const a = lerp(from, Math.PI - from, i / 72);
      return [
        clamp(middle[0] + r * libm.cos(a), x0, x1),
        clamp(middle[1] + r * libm.sin(a), ground, y1),
      ];
    });
  };
  const between = BETWEEN * degree;
  const stops = bowShades().map(([a, color, much]): [number, string] => [
    (a * degree) / far,
    `${color}${hex(much)}`,
  ]);
  const wide = x1 - x0;
  const at = (u: number): number => x0 + u * wide;
  const k = (y1 - y0) / 4.25;
  const SUNWARD: Vec = [-0.5, 0.62];
  return {
    sky: [
      patch(
        "rainSky",
        [boxed([x0, ground, x1, y1])],
        linear(
          [0, y1],
          [0, ground],
          [
            [0, "#3c4a5b"],
            [0.45, "#54677a"],
            [0.8, "#7e92a2"],
            [1, "#a3b2ba"],
          ],
        ),
      ),
      // Heavier cloud toward the top, in soft dark masses.
      ...Array.from({ length: 7 }, (_, i): Element => {
        const c: Vec = [
          at(0.02 + 0.16 * i + 0.05 * hashed(i, 61)),
          y1 + k * (0.1 - 0.5 * hashed(i, 62)),
        ];
        const r = k * (1.2 + 0.7 * hashed(i, 63));
        return patch(
          `cloud${i}`,
          [
            boxed([
              Math.max(x0, c[0] - r),
              Math.max(ground, c[1] - r),
              Math.min(x1, c[0] + r),
              y1,
            ]),
          ],
          radial(c, r, [
            [0, "#2a3645a0"],
            [0.5, "#2f3c4c60"],
            [1, "#34425200"],
          ]),
        );
      }),
    ],
    first: patch("firstLight", [over(between)], radial(middle, far, stops)),
    second: patch(
      "secondLight",
      [[...over(far), ...over(between).toReversed()]],
      radial(middle, far, stops),
    ),
    land: [
      // Rain between you and the hills, and the bow fading into it.
      patch(
        "rainVeil",
        [boxed([x0, ground, x1, Math.min(y1, ground + 1.5 * k)])],
        linear(
          [0, ground],
          [0, ground + 1.5 * k],
          [
            [0, "#aebbc2c4"],
            [0.3, "#a3b1ba70"],
            [1, "#98a8b300"],
          ],
        ),
      ),
      path(
        Array.from({ length: 90 }, (_, i) => {
          const x = at(0.01 + 0.97 * hashed(i, 71));
          const y = lerp(ground + 0.3 * k, y1 - 0.25 * k, hashed(i, 72));
          const l = k * (0.16 + 0.16 * hashed(i, 73));
          if (
            clear.some(
              ([a, b, c, d]) => x > a && x - 0.1 < c && y > b && y - l < d,
            )
          ) {
            return [];
          }
          return P.polyline([
            [x, y],
            [Math.max(x0, x - 0.16 * l), y - l],
          ]);
        }).flat(),
        {
          fill: null,
          stroke: "#dfe8ee",
          width: 0.011,
          opacity: 0.35,
          cap: "round",
          key: "rainStreaks",
        },
      ),
      hills("farHills", box, ground, 0.42 * k, 1.3, "#7c919b"),
      hills("nearHills", box, ground, 0.24 * k, 4.1, "#7f9a78"),
      patch(
        "litField",
        [boxed([x0, y0, x1, ground])],
        linear(
          [0, ground],
          [0, y0],
          [
            [0, "#c9c26a"],
            [0.35, "#b5bd5c"],
            [1, "#7d9a45"],
          ],
        ),
      ),
      // The ripe field, and the rows in it, which run away from you.
      patch(
        "ripeField",
        [
          [
            [at(0), ground - 0.3 * (ground - y0)],
            [at(0.2), ground - 0.02 * k],
            [at(0.72), ground - 0.02 * k],
            [at(1), ground - 0.42 * (ground - y0)],
            [at(1), ground - 0.62 * (ground - y0)],
            [at(0), ground - 0.62 * (ground - y0)],
          ],
        ],
        linear(
          [0, ground],
          [0, y0],
          [
            [0, "#ecd27e"],
            [1, "#cfa84b"],
          ],
        ),
      ),
      ...trees(
        "leftTrees",
        at(0.02),
        at(0.12),
        ground - 0.1 * k,
        0.8 * k,
        21,
        ["#4d6a34", "#7d9a42", "#c3c763"],
        SUNWARD,
      ),
      ...trees(
        "rightTrees",
        at(0.87),
        at(0.98),
        ground - 0.16 * k,
        0.92 * k,
        22,
        ["#4d6a34", "#7d9a42", "#c3c763"],
        SUNWARD,
      ),
      ...trees(
        "hedge",
        at(0.55),
        at(0.65),
        ground - 0.05 * k,
        0.3 * k,
        23,
        ["#56733a", "#83a048", "#bcc463"],
        SUNWARD,
      ),
    ],
  };
}

// ----- Land under other skies -------------------------------------------------------------------------------------

/** Green country by day: far hills, a field, a few trees. */
export const country = (at: Box4, ground: number): Element[] => {
  const [x0, y0, x1] = at;
  const w = x1 - x0;
  return [
    hills("farHills", at, ground, 0.34, 2.2, "#8fa8b0"),
    hills("nearHills", at, ground, 0.17, 5.2, "#84a072"),
    patch(
      "field",
      [boxed([x0, y0, x1, ground])],
      down(ground, y0, ["#a3b866", "#6f8f45"]),
    ),
    ...trees(
      "trees",
      x0 + 0.72 * w,
      x0 + 0.9 * w,
      ground - 0.06,
      0.5,
      31,
      ["#3f5f33", "#5f8440", "#96ad55"],
      [-0.6, 0.6],
    ),
  ];
};
/** The same country at dusk, dark against its sky. */
export const duskLand = (at: Box4, ground: number): Element[] => {
  const [x0, y0, x1] = at;
  const w = x1 - x0;
  return [
    hills("farHills", at, ground, 0.34, 2.2, "#8a5a4c"),
    hills("nearHills", at, ground, 0.17, 5.2, "#5c4244"),
    patch(
      "field",
      [boxed([x0, y0, x1, ground])],
      down(ground, y0, ["#56423f", "#33302f"]),
    ),
    ...trees(
      "trees",
      x0 + 0.72 * w,
      x0 + 0.9 * w,
      ground - 0.06,
      0.5,
      31,
      ["#3a3132", "#3f3535", "#4b3c39"],
      [-0.6, 0.1],
    ),
  ];
};
/** Fields in the last light of a clear evening. */
export const eveningLand = (at: Box4, ground: number): Element[] => {
  const [x0, y0, x1] = at;
  const w = x1 - x0;
  return [
    hills("farHills", at, ground, 0.36, 2.2, "#9a8796"),
    hills("nearHills", at, ground, 0.18, 5.2, "#7d8468"),
    patch(
      "field",
      [boxed([x0, y0, x1, ground])],
      down(ground, y0, ["#b9a95a", "#6c7a3e"]),
    ),
    ...trees(
      "trees",
      x0 + 0.78 * w,
      x0 + 0.9 * w,
      ground - 0.08,
      0.62,
      31,
      ["#4a5a33", "#73803f", "#c0a852"],
      [0.6, 0.3],
    ),
  ];
};
/** Dark fields under a storm. */
export const stormLand = (at: Box4, ground: number): Element[] => {
  const [x0, y0, x1] = at;
  return [
    hills("farHills", at, ground, 0.3, 2.9, "#56656f"),
    patch(
      "field",
      [boxed([x0, y0, x1, ground])],
      down(ground, y0, ["#55664a", "#37452f"]),
    ),
  ];
};
/** Dunes, each with a side in the Sun and a side in its own shade. */
export const dunes = (at: Box4, ground: number): Element[] => {
  const [x0, y0, x1] = at;
  const w = x1 - x0;
  const dune = (
    key: string,
    a: number,
    top: number,
    b: number,
    foot: number,
    high: number,
    lit: readonly string[],
    shade: string,
  ): Element[] => {
    const X = (u: number): number => clamp(x0 + u * w, x0, x1);
    const rise = Array.from({ length: 17 }, (_, i): Vec => {
      const t = i / 16;
      const e = t * t * (3 - 2 * t);
      return [X(lerp(a, top, t)), foot + high * e];
    });
    const fall = Array.from({ length: 17 }, (_, i): Vec => {
      const t = i / 16;
      return [X(lerp(top, b, t)), foot + high * (1 - t) * (1 - t * 0.55)];
    });
    // The crest runs down toward you in a bend.
    const crest = Array.from({ length: 13 }, (_, i): Vec => {
      const t = i / 12;
      return [
        X(top + (b - top) * (0.2 * libm.sin(Math.PI * t) - 0.12 * t)),
        lerp(foot + high, y0, t),
      ];
    });
    return [
      patch(
        `${key}Lit`,
        [[...rise, ...fall, [X(b), y0], [X(a), y0]]],
        down(foot + high, y0, lit),
      ),
      patch(
        `${key}Shade`,
        [[...crest, [X(b), y0], ...fall.toReversed()]],
        shade,
      ),
    ];
  };
  return [
    ...dune(
      "far",
      -0.25,
      0.3,
      1.05,
      ground,
      0.34,
      ["#edd6a6", "#dcb97f"],
      "#c79f68",
    ),
    ...dune(
      "mid",
      0.25,
      0.84,
      1.7,
      ground - 0.22,
      0.34,
      ["#efd29a", "#d9ad6b"],
      "#b98a52",
    ),
    ...dune(
      "near",
      -0.6,
      0.1,
      0.9,
      ground - 0.5,
      0.36,
      ["#f0cf92", "#d3a260"],
      "#a97945",
    ),
  ];
};
/** The Moon's gray ground in hard light: craters, each with one side in black shade, and stones. */
export const moonGround = (at: Box4, ground: number): Element[] => {
  const [x0, y0, x1] = at;
  const w = x1 - x0;
  const oval = ([x, y]: Vec, rx: number, ry: number): Vec[] =>
    Array.from({ length: 28 }, (_, i): Vec => {
      const a = (i / 28) * 2 * Math.PI;
      return [
        clamp(x + rx * libm.cos(a), x0, x1),
        Math.max(y0, y + ry * libm.sin(a)),
      ];
    });
  const pits = (
    [
      [0.24, 0.3, 0.5],
      [0.66, 0.48, 0.72],
      [0.87, 0.2, 0.3],
      [0.46, 0.74, 0.42],
      [0.1, 0.72, 0.5],
    ] as const
  ).map(([u, v, r]) => ({
    c: [x0 + u * w, lerp(ground, y0, v)] as Vec,
    r,
  }));
  return [
    hills("farRidge", at, ground, 0.42, 3.4, "#77767a"),
    patch(
      "dust",
      [boxed([x0, y0, x1, ground])],
      down(ground, y0, ["#a7a6a6", "#8b8a8b"]),
    ),
    patch(
      "pitRims",
      pits.map(({ c, r }) => oval(c, 1.12 * r, 0.25 * r)),
      "#c9c8c6",
    ),
    patch(
      "pits",
      pits.map(({ c, r }) =>
        oval([c[0] + 0.03 * r, c[1] - 0.02 * r], r, 0.2 * r),
      ),
      "#8d8c8e",
    ),
    patch(
      "pitShade",
      pits.map(({ c, r }) => {
        const edge = oval([c[0] + 0.03 * r, c[1] - 0.02 * r], r, 0.2 * r);
        // The side nearer the Sun is in its own rim's shade.
        return edge.map(([x, y]): Vec => [
          x > c[0] - 0.1 * r ? c[0] - 0.1 * r - 0.45 * (x - c[0] + 0.1 * r) : x,
          y,
        ]);
      }),
      "#3b3a3f",
    ),
    ...Array.from({ length: 9 }, (_, i): Element => {
      const x = x0 + w * (0.05 + 0.9 * hashed(i, 81));
      const y = lerp(ground, y0 + 0.06, 0.1 + 0.85 * hashed(i, 82));
      const r = 0.03 + 0.05 * hashed(i, 83);
      return patch(
        `stone${i}`,
        [
          [
            [x - r, y],
            [x - 0.5 * r, y + 0.9 * r],
            [x + 0.5 * r, y + 0.8 * r],
            [x + r, y],
          ],
        ],
        "#d6d5d2",
      );
    }),
    path(
      Array.from({ length: 9 }, (_, i) => {
        const x = x0 + w * (0.05 + 0.9 * hashed(i, 81));
        const y = lerp(ground, y0 + 0.06, 0.1 + 0.85 * hashed(i, 82));
        const r = 0.03 + 0.05 * hashed(i, 83);
        return P.polyline([
          [x + 0.8 * r, y],
          [Math.min(x1, x + 2.4 * r), y - 0.1 * r],
        ]);
      }).flat(),
      { fill: null, stroke: "#5a595d", width: 0.03, key: "stoneShade" },
    ),
  ];
};
/** Open sea to the horizon, with the Sun's glitter on it. */
export const openSea = (at: Box4, ground: number, sunX: number): Element[] => {
  const [x0, y0, x1] = at;
  const swell = (n: number, salt: number, wide: number): P.Path =>
    Array.from({ length: n }, (_, i) => {
      const v = (i + 0.5 + 0.5 * hashed(i, salt)) / n;
      const y = lerp(ground - 0.03, y0 + 0.04, v * v * 0.7 + v * 0.3);
      const l = wide * (0.25 + v) * (0.6 + 0.8 * hashed(i, salt + 1));
      const x = lerp(x0 + l, x1 - l, hashed(i, salt + 2));
      const h = 0.012 + 0.03 * v;
      return P.smooth(
        [
          [x - l, y],
          [x - 0.3 * l, y + h],
          [x + 0.4 * l, y + 0.7 * h],
          [x + l, y],
          [x, y - 0.35 * h],
        ],
        true,
      );
    }).flat();
  return [
    patch(
      "water",
      [boxed([x0, y0, x1, ground])],
      linear(
        [0, ground],
        [0, y0],
        [
          [0, "#7fb0c9"],
          [0.12, "#3f83ab"],
          [0.5, "#1f628f"],
          [1, "#134a70"],
        ],
      ),
    ),
    path(swell(34, 91, 0.55), {
      fill: "#0f4163",
      stroke: null,
      opacity: 0.45,
      key: "troughs",
    }),
    path(swell(26, 95, 0.4), {
      fill: "#a9d3e3",
      stroke: null,
      opacity: 0.55,
      key: "crests",
    }),
    path(
      Array.from({ length: 26 }, (_, i) => {
        const v = (i + 0.5) / 26;
        const y = lerp(ground - 0.02, y0 + 0.05, v);
        const spread = 0.1 + 0.5 * v;
        const x = clamp(
          sunX + spread * (2 * hashed(i, 97) - 1),
          x0 + 0.1,
          x1 - 0.1,
        );
        const l = 0.04 + 0.09 * hashed(i, 98);
        return P.smooth(
          [
            [x - l, y],
            [x, y + 0.016],
            [x + l, y],
            [x, y - 0.016],
          ],
          true,
        );
      }).flat(),
      { fill: "#fff6dc", stroke: null, opacity: 0.85, key: "glitter" },
    ),
  ];
};
/** A round thing of one color, lit from one side: as bright there as its color, and darker away from it. */
export const lit = (
  key: string,
  loop: readonly Vec[],
  from: Vec,
  wide: number,
  color: string,
  shine = false,
): Element =>
  path(P.smooth(loop.slice(0, shine ? -1 : undefined), true), {
    fill: radial(
      from,
      wide,
      shine
        ? [
            [0, `${color}b0`],
            [0.5, `${color}40`],
            [1, `${color}00`],
          ]
        : [
            [0, color],
            [0.45, color],
            [1, mix(color, "#05070b", 0.62)],
          ],
    ),
    stroke: null,
    container: false,
    key,
  });
