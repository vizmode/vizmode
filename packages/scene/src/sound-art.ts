/**
 * The things Sound is drawn with (sound-waves.ts), as they look: air as dots, a
 * loudspeaker cut open, a violin and a flute, an ambulance, a cliff, a storm
 * and a rocket. Each is lit from the upper left, in a few shaded shapes.
 */

import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import type { Gradient } from "./element.ts";
import type { Vec } from "./geometry.ts";
import { linear, radial } from "./gradient.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { hashed } from "./plant-geom.ts";

type Paint = string | Gradient;
type Box4 = readonly [x0: number, y0: number, x1: number, y1: number];
const TAU = 2 * Math.PI;

export const TINT = {
  /** Air as it usually is, squeezed, and stretched. */
  still: "#bfd5e6",
  squeezed: "#5d97c6",
  stretched: "#dfeaf2",
  dot: "#1f4f7a",
  /** The one bit that is followed. */
  one: "#d9622b",
  ink: "#2f2a26",
  water: "#3f86b5",
  steel: "#9aa5b0",
  wood: "#b0652f",
} as const;

// ----- Shapes -----------------------------------------------------------------------------------------------------

export const boxed = ([x0, y0, x1, y1]: Box4): Vec[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
/** Loops filled as one shape, flat or shaded. */
export const patch = (
  key: string,
  loops: readonly (readonly Vec[])[],
  fill: Paint,
  extra: Record<string, unknown> = {},
): Element =>
  path(
    loops.flatMap((l) => P.polyline(l, true)),
    { fill, stroke: null, container: false, key, ...extra },
  );
const blob = (key: string, pts: readonly Vec[], fill: Paint): Element =>
  path(P.smooth(pts, true), { fill, stroke: null, container: false, key });
export const pens = (
  key: string,
  lines: readonly (readonly Vec[])[],
  stroke: string,
  width: number,
  extra: Record<string, unknown> = {},
): Element =>
  path(
    lines.flatMap((l) => P.polyline(l)),
    { fill: null, stroke, width, cap: "round", join: "round", key, ...extra },
  );
const discs = (
  key: string,
  at: readonly (readonly [number, number, number])[],
  fill: Paint,
): Element =>
  path(
    at.flatMap(([x, y, r]) => P.circle(x, y, r)),
    { fill, stroke: null, container: false, key },
  );
/** Shading across a thing from its top to its foot. */
const down = (top: number, low: number, stops: readonly string[]): Gradient =>
  linear([0, top], [0, low], stops);
/** What of some lines lies in a box, in as many pieces as it takes. */
export const within = (
  lines: readonly (readonly Vec[])[],
  [x0, y0, x1, y1]: Box4,
): Vec[][] =>
  lines.flatMap((line) => {
    const out: Vec[][] = [];
    let now: Vec[] = [];
    for (const p of line) {
      if (p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1) {
        now.push(p);
      } else if (now.length > 0) {
        out.push(now);
        now = [];
      }
    }
    return [...out, now].filter((l) => l.length > 1);
  });

// ----- Air --------------------------------------------------------------------------------------------------------

/** What a stretch of air is colored by how squeezed it is, from -1 to 1. */
export const airHue = (squeezed: number): string =>
  squeezed >= 0
    ? mix(TINT.still, TINT.squeezed, clamp(squeezed))
    : mix(TINT.still, TINT.stretched, clamp(-squeezed));
/** Air in a box as dots, each moved from its place, over the color of how squeezed it is. */
export const air = (
  key: string,
  box: Box4,
  moved: (x: number) => number,
  squeezed: (x: number) => number,
  seed: number,
  each = 0.17,
  size = 0.03,
): Element[] => {
  const [x0, y0, x1, y1] = box;
  const wide = x1 - x0;
  const [n, m] = [Math.round(wide / each), Math.round((y1 - y0) / each)];
  const at: [number, number, number][] = [];
  for (let i = -2; i < n + 2; i++) {
    for (let j = 0; j < m; j++) {
      const k = (i + 2) * m + j;
      const x = x0 + ((i + 0.5 + 0.8 * (hashed(k, seed) - 0.5)) / n) * wide;
      const y =
        y0 + ((j + 0.5 + 0.8 * (hashed(k, seed + 1) - 0.5)) / m) * (y1 - y0);
      const q = x + moved(x);
      if (q > x0 + size && q < x1 - size) {
        at.push([q, y, size]);
      }
    }
  }
  const stops = Array.from({ length: 73 }, (_, i): [number, string] => [
    i / 72,
    airHue(squeezed(lerp(x0, x1, i / 72))),
  ]);
  return [
    group({ key }, [
      patch("airBody", [boxed(box)], linear([x0, 0], [x1, 0], stops)),
      discs("airDots", at, TINT.dot),
    ]),
  ];
};

// ----- A loudspeaker ----------------------------------------------------------------------------------------------

/** A loudspeaker cut open, its rim at `x`, its cone pushed out by `push`. */
export const speaker = (
  key: string,
  [x, y]: Vec,
  half: number,
  push: number,
): Element[] => {
  const back = x - 1.25;
  const wall = 0.13;
  const cone = (u: number): Vec[] => [
    [x - 0.06, y + 0.8 * half],
    [x - 0.5 + push, y + 0.24 * half],
    [x - 0.5 + push, y - 0.24 * half],
    [x - 0.06, y - 0.8 * half],
    [x - 0.06, y - (0.8 - u) * half],
    [x - 0.42 + push, y - 0.18 * half],
    [x - 0.42 + push, y + 0.18 * half],
    [x - 0.06, y + (0.8 - u) * half],
  ];
  return [
    group({ key }, [
      patch(
        "speakerInside",
        [boxed([back, y - half, x, y + half])],
        down(y + half, y - half, ["#4b525b", "#343a42"]),
      ),
      patch(
        "speakerCase",
        [
          [
            [x, y + half],
            [back, y + half],
            [back, y - half],
            [x, y - half],
            [x, y - 0.84 * half],
            [x - wall, y - 0.84 * half],
            [x - wall, y - half + wall],
            [back + wall, y - half + wall],
            [back + wall, y + half - wall],
            [x - wall, y + half - wall],
            [x - wall, y + 0.84 * half],
            [x, y + 0.84 * half],
          ],
        ],
        down(y + half, y - half, ["#b77a48", "#7c4a26"]),
      ),
      patch(
        "speakerMagnet",
        [boxed([x - 1.0, y - 0.3 * half, x - 0.62, y + 0.3 * half])],
        down(y + 0.3 * half, y - 0.3 * half, ["#c5ccd3", "#eef1f4", "#7b8590"]),
      ),
      patch(
        "speakerCoil",
        [boxed([x - 0.68, y - 0.12 * half, x - 0.46 + push, y + 0.12 * half])],
        "#c47a45",
      ),
      patch(
        "speakerCone",
        [cone(0.07)],
        down(y + 0.8 * half, y - 0.8 * half, ["#f3efe6", "#a9a294"]),
      ),
      blob(
        "speakerDome",
        [
          [x - 0.45 + push, y + 0.2 * half],
          [x - 0.3 + push, y + 0.12 * half],
          [x - 0.26 + push, y],
          [x - 0.3 + push, y - 0.12 * half],
          [x - 0.45 + push, y - 0.2 * half],
        ],
        "#5b636d",
      ),
    ]),
  ];
};

// ----- A violin and a flute ---------------------------------------------------------------------------------------

/** A violin on its side, its scroll to the right, `long` from end to end. */
export const violin = (key: string, [x, y]: Vec, long: number): Element[] => {
  const k = long;
  const half = (
    [
      [0, 0.06],
      [0.012, 0.115],
      [0.06, 0.155],
      [0.13, 0.168],
      [0.2, 0.14],
      [0.245, 0.103],
      [0.29, 0.088],
      [0.34, 0.1],
      [0.375, 0.128],
      [0.43, 0.134],
      [0.5, 0.11],
      [0.545, 0.066],
      [0.56, 0.02],
    ] as const
  ).map(([u, v]): Vec => [u, v]);
  const loop = (s: number): Vec[] =>
    [...half, ...half.toReversed().map(([u, v]): Vec => [u, -v])].map(
      ([u, v]): Vec => [x + k * (0.28 + (u - 0.28) * s), y + k * v * s],
    );
  const hole = (side: 1 | -1): Vec[] =>
    (
      [
        [0.235, 0.05],
        [0.25, 0.062],
        [0.285, 0.056],
        [0.33, 0.062],
        [0.345, 0.05],
      ] as const
    ).map(([u, v]): Vec => [x + k * u, y + side * k * v]);
  const neck = (a: number, b: number, h: number, g = h): Vec[] => [
    [x + k * a, y + k * h],
    [x + k * b, y + k * g],
    [x + k * b, y - k * g],
    [x + k * a, y - k * h],
  ];
  return [
    group({ key }, [
      blob(
        "violinSide",
        loop(1.025).map(([u, v]): Vec => [u + 0.008 * k, v - 0.014 * k]),
        "#6d3313",
      ),
      blob(
        "violinTop",
        loop(1),
        radial([x + 0.2 * k, y + 0.07 * k], 0.42 * k, [
          [0, "#e39a4f"],
          [0.5, "#c8742f"],
          [1, "#8f4417"],
        ]),
      ),
      pens("violinHoles", [hole(1), hole(-1)], "#3a1a0a", 0.011 * k),
      patch(
        "violinNeck",
        [neck(0.54, 0.93, 0.022, 0.018)],
        down(y + 0.02 * k, y - 0.02 * k, ["#c98245", "#87471d"]),
      ),
      patch(
        "violinBoard",
        [neck(0.38, 0.87, 0.026, 0.016)],
        down(y + 0.026 * k, y - 0.026 * k, ["#4b4540", "#221e1b"]),
      ),
      patch("violinTail", [neck(0.02, 0.19, 0.014, 0.026)], "#2b2622"),
      pens(
        "violinPegs",
        [0.895, 0.915, 0.935, 0.955].map((u, i): Vec[] => [
          [x + k * u, y + (i % 2 === 0 ? 1 : -1) * 0.012 * k],
          [x + k * u, y + (i % 2 === 0 ? 1 : -1) * 0.046 * k],
        ]),
        "#2b2622",
        0.01 * k,
      ),
      blob(
        "violinScroll",
        [
          [x + 0.92 * k, y + 0.02 * k],
          [x + 0.97 * k, y + 0.024 * k],
          [x + k, y + 0.01 * k],
          [x + k, y - 0.014 * k],
          [x + 0.96 * k, y - 0.022 * k],
          [x + 0.92 * k, y - 0.018 * k],
        ],
        "#8f4a1f",
      ),
      pens(
        "violinStrings",
        [-1.5, -0.5, 0.5, 1.5].map((i): Vec[] => [
          [x + 0.18 * k, y + i * 0.012 * k],
          [x + 0.89 * k, y + i * 0.007 * k],
        ]),
        "#e9e4d8",
        0.0035 * k,
      ),
      pens(
        "violinBridge",
        [
          [
            [x + 0.292 * k, y + 0.032 * k],
            [x + 0.292 * k, y - 0.032 * k],
          ],
        ],
        "#f0d9ab",
        0.011 * k,
      ),
    ]),
  ];
};
/** A flute, `long` from end to end. */
export const flute = (key: string, [x, y]: Vec, long: number): Element[] => {
  const h = 0.0175 * long;
  const silver = (top: number, low: number): Gradient =>
    down(top, low, ["#aeb8c2", "#f4f7f9", "#bcc6cf", "#77828d"]);
  const tube = (a: number, b: number, g: number): Vec[] =>
    boxed([x + a * long, y - g, x + b * long, y + g]);
  const keys = Array.from({ length: 13 }, (_, i) => 0.4 + i * 0.042).filter(
    (_, i) => i !== 5,
  );
  return [
    group({ key }, [
      patch("fluteTube", [tube(0, 1, h)], silver(y + h, y - h)),
      patch(
        "fluteJoints",
        [
          tube(0, 0.018, 1.25 * h),
          tube(0.31, 0.345, 1.3 * h),
          tube(0.9, 0.925, 1.3 * h),
        ],
        silver(y + 1.3 * h, y - 1.3 * h),
      ),
      path(P.ellipse(x + 0.16 * long, y + 0.85 * h, 0.033 * long, 1.1 * h), {
        fill: down(y + 2 * h, y - 0.4 * h, ["#f4f7f9", "#9aa5b0"]),
        stroke: null,
        container: false,
        key: "fluteLip",
      }),
      path(P.ellipse(x + 0.16 * long, y + 1.05 * h, 0.01 * long, 0.42 * h), {
        fill: "#39424c",
        stroke: null,
        container: false,
        key: "fluteHole",
      }),
      discs(
        "fluteKeyRims",
        keys.map((u) => [x + u * long, y + 0.55 * h, 1.25 * h] as const),
        "#6e7984",
      ),
      discs(
        "fluteKeys",
        keys.map((u) => [x + u * long, y + 0.65 * h, 1.02 * h] as const),
        "#e6ebef",
      ),
      pens(
        "fluteRod",
        [
          [
            [x + 0.39 * long, y - 1.25 * h],
            [x + 0.89 * long, y - 1.25 * h],
          ],
        ],
        "#87929d",
        0.45 * h,
      ),
    ]),
  ];
};

// ----- People and things outdoors ---------------------------------------------------------------------------------

/** Someone standing, `tall` high, their feet at `at`, in a coat of a color. */
export const person = (
  key: string,
  [x, y]: Vec,
  tall: number,
  coat: string,
): Element[] => {
  const k = tall;
  return [
    group({ key }, [
      patch(
        "legs",
        [
          [
            [x - 0.1 * k, y],
            [x - 0.02 * k, y],
            [x, y + 0.4 * k],
            [x + 0.02 * k, y],
            [x + 0.1 * k, y],
            [x + 0.1 * k, y + 0.5 * k],
            [x - 0.1 * k, y + 0.5 * k],
          ],
        ],
        "#3d4654",
      ),
      blob(
        "coat",
        [
          [x - 0.13 * k, y + 0.42 * k],
          [x - 0.15 * k, y + 0.66 * k],
          [x - 0.1 * k, y + 0.8 * k],
          [x + 0.1 * k, y + 0.8 * k],
          [x + 0.15 * k, y + 0.66 * k],
          [x + 0.13 * k, y + 0.42 * k],
        ],
        down(y + 0.8 * k, y + 0.4 * k, [
          mix(coat, "#ffffff", 0.2),
          mix(coat, "#000000", 0.2),
        ]),
      ),
      discs("face", [[x, y + 0.9 * k, 0.095 * k]], "#c68b67"),
      patch(
        "hair",
        [
          Array.from({ length: 13 }, (_, i): Vec => {
            const a = Math.PI * (0.02 + (0.96 * i) / 12);
            return [
              x + 0.1 * k * libm.cos(a),
              y + 0.9 * k + 0.1 * k * libm.sin(a),
            ];
          }),
        ],
        "#4a3323",
      ),
    ]),
  ];
};
/** An ambulance going right, `long` from end to end, its wheels on `at`. */
export const ambulance = (
  key: string,
  [x, y]: Vec,
  long: number,
): Element[] => {
  const k = long;
  const at = (u: number, v: number): Vec => [x + (u - 0.5) * k, y + v * k];
  return [
    group({ key }, [
      patch(
        "vanBody",
        [
          [
            at(0, 0.07),
            at(0, 0.46),
            at(0.02, 0.48),
            at(0.7, 0.48),
            at(0.72, 0.42),
            at(0.84, 0.27),
            at(0.97, 0.23),
            at(1, 0.19),
            at(1, 0.07),
          ],
        ],
        down(y + 0.48 * k, y + 0.07 * k, ["#fbfaf5", "#cfd4d8"]),
      ),
      patch(
        "vanStripe",
        [
          [
            at(0, 0.18),
            at(0, 0.245),
            at(0.9, 0.245),
            at(0.995, 0.205),
            at(0.997, 0.18),
          ],
        ],
        "#cf3f35",
      ),
      patch(
        "vanGlass",
        [[at(0.66, 0.28), at(0.66, 0.42), at(0.7, 0.42), at(0.81, 0.28)]],
        down(y + 0.42 * k, y + 0.28 * k, ["#9cc3da", "#54798f"]),
      ),
      patch(
        "vanSide",
        [[at(0.2, 0.31), at(0.2, 0.41), at(0.42, 0.41), at(0.42, 0.31)]],
        down(y + 0.41 * k, y + 0.31 * k, ["#9cc3da", "#54798f"]),
      ),
      patch(
        "vanLight",
        [[at(0.5, 0.48), at(0.51, 0.525), at(0.6, 0.525), at(0.61, 0.48)]],
        "#3b6fc0",
      ),
      discs(
        "tires",
        [
          [...at(0.2, 0.075), 0.078 * k],
          [...at(0.8, 0.075), 0.078 * k],
        ],
        "#2c3138",
      ),
      discs(
        "hubs",
        [
          [...at(0.2, 0.075), 0.036 * k],
          [...at(0.8, 0.075), 0.036 * k],
        ],
        "#c3cad1",
      ),
    ]),
  ];
};
/** A cliff of layered rock from `x` to the right side of its box, lit from the left. */
export const cliff = (
  key: string,
  [, y0, x1, y1]: Box4,
  x: number,
): Element[] => {
  const n = 22;
  const edge = Array.from({ length: n + 1 }, (_, i): Vec => [
    x + 0.05 * hashed(i, 11) + (i / n) * 0.1,
    lerp(y0, y1, i / n),
  ]);
  const top = Array.from({ length: 9 }, (_, i): Vec => [
    lerp(x + 0.1, x1, i / 8),
    Math.min(y1 + 0.06 * hashed(i, 13), y1),
  ]);
  return [
    group({ key }, [
      patch(
        "rock",
        [[...edge, ...top, [x1, y0]]],
        linear(
          [x, 0],
          [x1, 0],
          [
            [0, "#dcb78d"],
            [0.18, "#c5976a"],
            [1, "#94694a"],
          ],
        ),
      ),
      ...Array.from({ length: 7 }, (_, i): Element => {
        const y = lerp(y0, y1, (i + 0.7 + 0.3 * hashed(i, 15)) / 7.6);
        return pens(
          `layer${i}`,
          [
            Array.from({ length: 14 }, (__, j): Vec => [
              lerp(x + 0.14, x1, j / 13),
              y + 0.035 * hashed(j + 20 * i, 17),
            ]),
          ],
          i % 2 === 0 ? "#8b6041" : "#e6c79e",
          0.03,
          { opacity: 0.6 },
        );
      }),
    ]),
  ];
};
/** A dark storm sky with one bolt of lightning, held still. */
export const storm = (key: string, box: Box4, bolt: Vec): Element[] => {
  const [x0, y0, x1, y1] = box;
  const tall = y1 - bolt[1];
  const line = Array.from({ length: 12 }, (_, i): Vec => [
    bolt[0] +
      (i === 0 || i === 11 ? 0 : 0.26 * (hashed(i, 42) - 0.5) * 2) +
      0.35 * (1 - i / 11),
    lerp(y1 - 0.2 * tall, bolt[1], i / 11),
  ]);
  const side = (from: number, dx: number, seed: number): Vec[] =>
    Array.from({ length: 5 }, (_, i): Vec => [
      line[from]![0] + dx * (i / 4) + 0.1 * (hashed(i, seed) - 0.5),
      line[from]![1] - 0.62 * (i / 4),
    ]);
  const mid: Vec = [bolt[0] + 0.15, lerp(bolt[1], y1, 0.45)];
  return [
    group({ key }, [
      patch(
        "stormSky",
        [boxed(box)],
        down(y1, y0, ["#3c4858", "#57687a", "#8a9ba8"]),
      ),
      patch(
        "boltGlow",
        [
          boxed([
            Math.max(x0, mid[0] - 2.6),
            y0,
            Math.min(x1, mid[0] + 2.6),
            y1,
          ]),
        ],
        radial(mid, 2.6, [
          [0, "#dfe8ffa8"],
          [0.3, "#c5d5f760"],
          [0.65, "#b4c8ef1c"],
          [1, "#b4c8ef00"],
        ]),
      ),
      ...Array.from({ length: 9 }, (_, i): Element => {
        const c: Vec = [
          lerp(x0 + 0.5, x1 - 0.5, (i + 0.5 * hashed(i, 31)) / 8.5),
          y1 - 0.12 - 0.3 * hashed(i, 32),
        ];
        const r = 0.75 + 0.5 * hashed(i, 33);
        return patch(
          `stormCloud${i}`,
          [
            Array.from({ length: 60 }, (__, j): Vec => {
              const a = (j / 60) * TAU;
              // Rolls along its foot.
              const q =
                0.93 + 0.07 * Math.abs(libm.sin(3.5 * a + 5 * hashed(i, 34)));
              return [
                clamp(c[0] + 1.3 * r * q * libm.cos(a), x0, x1),
                Math.min(y1, c[1] + 0.56 * r * q * libm.sin(a)),
              ];
            }),
          ],
          down(y1, c[1] - 0.5 * r, ["#4b5969", "#333e4b"]),
        );
      }),
      pens(
        "boltSides",
        [side(4, -0.6, 51), side(7, 0.5, 52)],
        "#e9efff",
        0.025,
      ),
      pens("boltHalo", [line], "#cfdcff", 0.11, { opacity: 0.55 }),
      pens("boltCore", [line], "#ffffff", 0.05),
    ]),
  ];
};
/** A small house, its ground line at `y`. */
export const house = (key: string, [x, y]: Vec, k: number): Element[] => [
  group({ key }, [
    patch(
      "houseWall",
      [boxed([x - 0.5 * k, y, x + 0.5 * k, y + 0.5 * k])],
      linear([x - 0.5 * k, 0], [x + 0.5 * k, 0], ["#f0e3c8", "#c9b48e"]),
    ),
    patch(
      "houseRoof",
      [
        [
          [x - 0.62 * k, y + 0.48 * k],
          [x - 0.3 * k, y + 0.86 * k],
          [x + 0.3 * k, y + 0.86 * k],
          [x + 0.62 * k, y + 0.48 * k],
        ],
      ],
      down(y + 0.86 * k, y + 0.48 * k, ["#b2694a", "#87452e"]),
    ),
    patch(
      "houseDoor",
      [boxed([x - 0.07 * k, y, x + 0.09 * k, y + 0.3 * k])],
      "#6b4a34",
    ),
    patch(
      "houseWindows",
      [
        boxed([x - 0.38 * k, y + 0.18 * k, x - 0.18 * k, y + 0.34 * k]),
        boxed([x + 0.2 * k, y + 0.18 * k, x + 0.4 * k, y + 0.34 * k]),
      ],
      "#ffdf8a",
    ),
  ]),
];
/** A black sky with stars, the Earth's edge below, and a rocket whose engine burns. */
export const space = (key: string, box: Box4): Element[] => {
  const [x0, y0, x1, y1] = box;
  const middle: Vec = [(x0 + x1) / 2 - 1, y0 - 15.2];
  const limb = (r: number): Vec[] => [
    ...Array.from({ length: 41 }, (_, i): Vec => {
      const x = lerp(x0, x1, i / 40);
      const d = x - middle[0];
      return [x, clamp(middle[1] + Math.sqrt(r * r - d * d), y0, y1)];
    }),
    [x1, y0],
    [x0, y0],
  ];
  const [cx, cy] = [(x0 + x1) / 2 + 1.2, y0 + 0.66 * (y1 - y0)];
  const d: Vec = [libm.cos(0.16), libm.sin(0.16)];
  const at = (u: number, v: number): Vec => [
    cx + u * d[0] - v * d[1],
    cy + u * d[1] + v * d[0],
  ];
  return [
    // Black in both themes: it lies inside a pale panel, and can't be lost.
    group({ key, held: false }, [
      patch("blackSky", [boxed(box)], "#05070b"),
      discs(
        "stars",
        Array.from(
          { length: 100 },
          (_, i) =>
            [
              lerp(x0 + 0.1, x1 - 0.1, hashed(i, 61)),
              lerp(y0 + 0.9, y1 - 0.1, hashed(i, 62)),
              0.008 + 0.016 * hashed(i, 63),
            ] as const,
        ).filter(([x, y]) => x > x0 + 2.9 || y < y1 - 0.6),
        "#e9edf5",
      ),
      patch(
        "airGlow",
        [limb(16.15)],
        down(y0 + 1.0, y0 + 0.5, ["#4f8fd000", "#6fb1ea90"]),
      ),
      patch(
        "earthLimb",
        [limb(15.95)],
        down(y0 + 0.8, y0, ["#4f93c9", "#1f5688"]),
      ),
      patch(
        "flame",
        [
          [
            at(-1.0, 0.2),
            at(-1.9, 0.3),
            at(-3.1, 0),
            at(-1.9, -0.3),
            at(-1.0, -0.2),
          ],
        ],
        linear(at(-1, 0), at(-3.1, 0), [
          [0, "#fff6d8"],
          [0.25, "#ffc65a"],
          [0.6, "#f0702c90"],
          [1, "#e0502000"],
        ]),
      ),
      blob(
        "rocketBody",
        [
          at(-0.95, 0.26),
          at(0.5, 0.28),
          at(1.05, 0.2),
          at(1.5, 0),
          at(1.05, -0.2),
          at(0.5, -0.28),
          at(-0.95, -0.26),
        ],
        linear(at(0, 0.28), at(0, -0.28), ["#ffffff", "#dfe5ea", "#8f9aa6"]),
      ),
      patch(
        "rocketFins",
        [
          [at(-0.95, 0.22), at(-1.15, 0.62), at(-0.8, 0.6), at(-0.35, 0.26)],
          [
            at(-0.95, -0.22),
            at(-1.15, -0.62),
            at(-0.8, -0.6),
            at(-0.35, -0.26),
          ],
        ],
        "#c9503c",
      ),
      patch(
        "rocketEngine",
        [
          [
            at(-0.92, 0.16),
            at(-1.14, 0.23),
            at(-1.14, -0.23),
            at(-0.92, -0.16),
          ],
        ],
        "#6b7682",
      ),
      discs("rocketWindow", [[...at(0.62, 0.03), 0.1]], "#4f93c9"),
    ]),
  ];
};
/** A swing on its frame, `tall` high, hanging at an angle, with someone on it. */
export const swing = (
  key: string,
  [x, y]: Vec,
  tall: number,
  angle: number,
): Element[] => {
  const top: Vec = [x, y + tall];
  const long = 0.78 * tall;
  const seat: Vec = [
    x + long * libm.sin(angle),
    y + tall - long * libm.cos(angle),
  ];
  const across: Vec = [libm.cos(angle), libm.sin(angle)];
  const up: Vec = [-across[1], across[0]];
  const on = (u: number, v: number): Vec => [
    seat[0] + tall * (u * across[0] + v * up[0]),
    seat[1] + tall * (u * across[1] + v * up[1]),
  ];
  return [
    group({ key }, [
      pens(
        "swingFrame",
        [[[x - 0.42 * tall, y], top, [x + 0.42 * tall, y]]],
        "#8b5a35",
        0.045 * tall,
      ),
      pens("swingRopes", [[top, seat]], "#4d4a46", 0.016 * tall),
      patch(
        "swingSeat",
        [[on(-0.1, 0), on(0.1, 0), on(0.1, 0.03), on(-0.1, 0.03)]],
        "#6b4427",
      ),
      pens(
        "riderLegs",
        [[on(-0.02, 0.06), on(0.12, 0.06), on(0.17, -0.06)]],
        "#3d4654",
        0.055 * tall,
      ),
      pens(
        "riderBody",
        [[on(-0.02, 0.08), on(-0.01, 0.24)]],
        "#3f8a7a",
        0.1 * tall,
      ),
      discs("riderHead", [[...on(0.01, 0.35), 0.062 * tall]], "#c68b67"),
    ]),
  ];
};
/** A float on the water, upright, its middle at `at`. */
export const float = (key: string, [x, y]: Vec): Element[] => [
  group({ key }, [
    pens(
      "floatPole",
      [
        [
          [x, y + 0.1],
          [x, y + 0.5],
        ],
      ],
      "#4d4a46",
      0.035,
    ),
    discs("floatLow", [[x, y, 0.19]], "#f6f3ea"),
    patch(
      "floatTop",
      [
        [
          ...Array.from({ length: 17 }, (_, i): Vec => {
            const a = (i / 16) * Math.PI;
            return [x + 0.19 * libm.cos(a), y + 0.19 * libm.sin(a)];
          }),
        ],
      ],
      "#cf3f35",
    ),
  ]),
];
/** A bell tower on its ground line, its bell hanging at `bell`, `k` wide. */
export const tower = (
  key: string,
  [x, y]: Vec,
  ground: number,
  k: number,
): Element[] => {
  const at = (u: number, v: number): Vec => [x + u * k, y + v * k];
  const arch = (half: number, foot: number, up: number): Vec[] => [
    at(-half, foot),
    ...Array.from({ length: 15 }, (_, i): Vec => {
      const a = Math.PI * (1 - i / 14);
      return at(half * libm.cos(a), up + half * libm.sin(a));
    }),
    at(half, foot),
  ];
  return [
    group({ key }, [
      patch(
        "towerWall",
        [
          [
            [x - 0.56 * k, ground - 0.03],
            at(-0.5, 0.95),
            at(0.5, 0.95),
            [x + 0.56 * k, ground - 0.03],
          ],
        ],
        linear(
          [x - 0.55 * k, 0],
          [x + 0.55 * k, 0],
          [
            [0, "#8d7f76"],
            [0.55, "#cdb89f"],
            [1, "#ecd3ae"],
          ],
        ),
      ),
      patch(
        "towerBands",
        [
          boxed([x - 0.58 * k, y - 0.62 * k, x + 0.58 * k, y - 0.54 * k]),
          boxed([x - 0.57 * k, y + 0.92 * k, x + 0.57 * k, y + 1.0 * k]),
        ],
        linear([x - 0.55 * k, 0], [x + 0.55 * k, 0], ["#9c8c80", "#f3dfbf"]),
      ),
      patch(
        "towerRoof",
        [[at(-0.62, 1.0), at(0, 1.85), at(0.62, 1.0)]],
        linear(
          [x - 0.6 * k, 0],
          [x + 0.6 * k, 0],
          ["#6e3b33", "#a95a42", "#c97a52"],
        ),
      ),
      patch(
        "towerArch",
        [arch(0.36, -0.5, 0.42)],
        down(y + 0.8 * k, y - 0.5 * k, ["#39424f", "#566273"]),
      ),
      pens(
        "bellBeam",
        [[at(-0.36, 0.52), at(0.36, 0.52)]],
        "#5a3a28",
        0.07 * k,
      ),
      blob(
        "bellBody",
        [
          at(-0.08, 0.46),
          at(-0.14, 0.34),
          at(-0.17, 0.08),
          at(-0.22, -0.12),
          at(-0.29, -0.24),
          at(0, -0.27),
          at(0.29, -0.24),
          at(0.22, -0.12),
          at(0.17, 0.08),
          at(0.14, 0.34),
          at(0.08, 0.46),
        ],
        linear(
          [x - 0.29 * k, 0],
          [x + 0.29 * k, 0],
          [
            [0, "#6b4a1f"],
            [0.55, "#c08b38"],
            [0.75, "#f2cf7d"],
            [1, "#a8762c"],
          ],
        ),
      ),
      discs("bellClapper", [[...at(0, -0.3), 0.055 * k]], "#3f2d16"),
      pens(
        "bellRing",
        [[at(-0.2, -0.07), at(0.2, -0.07)]],
        "#8a6226",
        0.025 * k,
      ),
      patch(
        "towerDoor",
        [
          [
            [x - 0.14 * k, ground - 0.03],
            [x - 0.14 * k, ground + 0.34 * k],
            [x, ground + 0.44 * k],
            [x + 0.14 * k, ground + 0.34 * k],
            [x + 0.14 * k, ground - 0.03],
          ],
        ],
        "#5a4032",
      ),
    ]),
  ];
};
/**
 * Air all around something that trembles, as dots over whatever is behind
 * them: each moved out and back along its own line from the middle, and
 * the air darker where they crowd.
 */
export const airAround = (
  key: string,
  box: Box4,
  middle: Vec,
  long: number,
  swing: number,
  turns: number,
): Element[] => {
  const [x0, y0, x1, y1] = box;
  const far = Math.hypot(
    Math.max(x1 - middle[0], middle[0] - x0),
    Math.max(y1 - middle[1], middle[1] - y0),
  );
  /** It thins as it spreads, and begins a little outside the middle. */
  const left = (r: number): number =>
    clamp((r - 0.7) / 0.5) / (1 + 0.16 * Math.max(0, r - 1));
  const each = 0.165;
  const [n, m] = [Math.round((x1 - x0) / each), Math.round((y1 - y0) / each)];
  const at: [number, number, number][] = [];
  for (let k = 0; k < n * m; k++) {
    const x =
      x0 + (((k % n) + 0.5 + 0.8 * (hashed(k, 71) - 0.5)) / n) * (x1 - x0);
    const y =
      y0 +
      ((Math.floor(k / n) + 0.5 + 0.8 * (hashed(k, 72) - 0.5)) / m) * (y1 - y0);
    const r = Math.hypot(x - middle[0], y - middle[1]);
    if (r < 0.85) {
      continue;
    }
    const d = swing * left(r) * libm.sin(TAU * (turns - r / long));
    const q: Vec = [
      x + ((x - middle[0]) / r) * d,
      y + ((y - middle[1]) / r) * d,
    ];
    if (
      q[0] > x0 + 0.04 &&
      q[0] < x1 - 0.04 &&
      q[1] > y0 + 0.03 &&
      q[1] < y1 - 0.04
    ) {
      at.push([q[0], q[1], 0.026]);
    }
  }
  const stops = Array.from({ length: 97 }, (_, i): [number, string] => {
    const r = (i / 96) * far;
    const s = left(r) * libm.cos(TAU * (turns - r / long));
    const a = Math.round(255 * (s > 0 ? 0.5 * s : -0.42 * s))
      .toString(16)
      .padStart(2, "0");
    return [i / 96, `${s > 0 ? "#2c5f93" : "#ffffff"}${a}`];
  });
  return [
    group({ key }, [
      patch("ringShade", [boxed(box)], radial(middle, far, stops)),
      discs("ringDots", at, TINT.dot),
    ]),
  ];
};
