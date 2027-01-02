/**
 * The places and people of Forces (forces.ts), as they look: a yard of
 * concrete, a rink, and open space for a puck to cross; a swimmer pushing
 * off a wall and a skydiver, each in profile. All are lit from the upper
 * left, and each thing is a few shaded shapes.
 */

import { closedAll, dots, ribbon } from "./cell-geom.ts";
import { box } from "./deep-time.ts";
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
type Extra = Record<string, unknown>;
/** Loops with straight sides, as one shape, flat or shaded. */
export const plate = (
  key: string,
  loops: readonly (readonly Vec[])[],
  fill: Paint,
  extra: Extra = {},
): Element => path(closedAll(loops), { key, fill, stroke: null, ...extra });
/** Loops with smooth sides, as one shape. */
export const form = (
  key: string,
  loops: readonly (readonly Vec[])[],
  fill: Paint,
  extra: Extra = {},
): Element =>
  path(
    loops.flatMap((l) => P.smooth(l, true)),
    { key, fill, stroke: null, ...extra },
  );
const thin = (
  key: string,
  all: readonly (readonly Vec[])[],
  stroke: string,
  width: number,
  extra: Extra = {},
): Element =>
  path(
    all.flatMap((l) => P.smooth(l)),
    { key, fill: null, stroke, width, cap: "round", join: "round", ...extra },
  );
/** Light falling down a shape from `top` to `foot`. */
export const falls = (
  top: number,
  foot: number,
  ...colors: readonly string[]
): Gradient =>
  linear(
    [0, top],
    [0, foot],
    colors.map((c, i): [number, string] => [i / (colors.length - 1), c]),
  );

// ----- Places -----------------------------------------------------------------------------------------

export interface Place {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
}
/** Where the far side of a floor is, as a share of the place's height. */
const FAR_SIDE = 0.7;
/** A line on a floor, from the near side to the far one, drawn in toward the middle as it goes back. */
const back = (p: Place, x: number): Vec[] => {
  const mid = (p.x0 + p.x1) / 2;
  return [
    [x, p.y0],
    [mid + (x - mid) * 0.9, lerp(p.y0, p.y1, FAR_SIDE)],
  ];
};
/** A yard of poured concrete with a wall behind it. */
export const yard = (p: Place): Element[] => {
  const far = lerp(p.y0, p.y1, FAR_SIDE);
  const grains = (from: number, n: number, seed: number, r: number) =>
    Array.from({ length: n }, (_, i) => {
      const u = hashed(i, seed);
      return [
        lerp(p.x0 + 0.05, p.x1 - 0.05, hashed(i, seed + 1)),
        lerp(p.y0 + 0.04, far - 0.04, u * u * 0.5 + u * 0.5),
        r * (0.6 + 0.8 * hashed(i, seed + 2)) * (1.15 - 0.6 * u),
      ] as const;
    }).slice(from);
  const joints = [-5.3, -1.9, 1.5, 4.9].map((x) => back(p, x));
  return [
    plate(
      "wallBehind",
      [box(p.x0, far, p.x1, p.y1)],
      falls(p.y1, far, "#b98e76", "#a3765f"),
    ),
    thin(
      "courses",
      [0.33, 0.66].map((k): Vec[] => [
        [p.x0, lerp(far, p.y1, k)],
        [p.x1, lerp(far, p.y1, k)],
      ]),
      "#c9a18b",
      0.018,
    ),
    plate(
      "concrete",
      [box(p.x0, p.y0, p.x1, far)],
      falls(far, p.y0, "#a9a59c", "#bdb9b0", "#cbc7bd"),
    ),
    plate(
      "wallFoot",
      [box(p.x0, far - 0.07, p.x1, far)],
      falls(far, far - 0.07, "#7f7468", "#a9a59c"),
    ),
    dots(grains(0, 150, 211, 0.014), "#8f8a80", { key: "grains" }),
    dots(grains(0, 90, 231, 0.012), "#e6e3db", { key: "paleGrains" }),
    thin("joints", joints, "#8c877d", 0.035, { cap: "butt" }),
    thin(
      "jointsLit",
      joints.map((l) => l.map(([x, y]): Vec => [x + 0.025, y])),
      "#dedbd3",
      0.012,
      { cap: "butt" },
    ),
    thin(
      "crack",
      [
        [
          [2.9, p.y0 + 0.02],
          [3.05, p.y0 + 0.2],
          [2.95, p.y0 + 0.34],
          [3.2, p.y0 + 0.52],
          [3.16, p.y0 + 0.66],
        ],
      ],
      "#7f7a70",
      0.016,
    ),
  ];
};
/** A rink: smooth ice, shining, with its boards behind. */
export const rink = (p: Place): Element[] => {
  const far = lerp(p.y0, p.y1, FAR_SIDE);
  const shine = (key: string, x: number, w: number, a: string): Element =>
    plate(
      key,
      [
        [
          [x - w, p.y0],
          [x + w, p.y0],
          [x + 0.72 * w, far],
          [x - 0.72 * w, far],
        ],
      ],
      linear(
        [x - w, 0],
        [x + w, 0],
        [
          [0, "#ffffff00"],
          [0.5, `#ffffff${a}`],
          [1, "#ffffff00"],
        ],
      ),
    );
  return [
    plate(
      "boards",
      [box(p.x0, far, p.x1, p.y1)],
      falls(p.y1, far, "#e9eef3", "#cfd9e2"),
    ),
    plate("rail", [box(p.x0, p.y1 - 0.07, p.x1, p.y1)], "#2f62a3"),
    plate("kick", [box(p.x0, far, p.x1, far + 0.09)], "#e2b53e"),
    thin(
      "panelJoints",
      [-6.1, -3.7, -1.3, 1.1, 3.5, 5.9].map((x): Vec[] => [
        [x, far + 0.09],
        [x, p.y1 - 0.07],
      ]),
      "#a9b8c6",
      0.016,
    ),
    plate(
      "ice",
      [box(p.x0, p.y0, p.x1, far)],
      falls(far, p.y0, "#a9cde2", "#c3deec", "#d9ecf5"),
    ),
    plate(
      "boardsMirrored",
      [box(p.x0, far - 0.3, p.x1, far)],
      falls(far, far - 0.3, "#8fb4cc", "#b4d4e500"),
    ),
    plate(
      "redLine",
      [[...back(p, 4.2), ...back(p, 4.33).reverse()]],
      "#cc5560",
      { opacity: 0.8 },
    ),
    shine("shineWide", -3.2, 1.9, "b8"),
    shine("shineNarrow", 0.9, 0.55, "c8"),
    shine("shineFar", 6.1, 0.8, "90"),
    thin(
      "skateMarks",
      Array.from({ length: 13 }, (_, i): Vec[] => {
        const x = lerp(p.x0 + 0.4, p.x1 - 1.5, hashed(i, 301));
        const y = lerp(p.y0 + 0.08, far - 0.1, hashed(i, 302));
        const w = 0.5 + 0.9 * hashed(i, 303);
        const h = 0.16 * (hashed(i, 304) - 0.5);
        return [
          [x, y],
          [x + w / 2, y + h],
          [x + w, y + 0.03],
        ];
      }),
      "#ffffff",
      0.014,
      { opacity: 0.85 },
    ),
  ];
};
/** Open space: near and far stars, and the glow of our galaxy across it. */
export const openSpace = (p: Place, ground: string): Element[] => {
  const mid = (p.y0 + p.y1) / 2;
  const many = (n: number, seed: number, r: number) =>
    Array.from({ length: n }, (_, i) => {
      // More of them along the galaxy.
      const x = lerp(p.x0 + 0.06, p.x1 - 0.06, hashed(i, seed));
      const t = hashed(i, seed + 1) - 0.5;
      const along = mid - 0.28 + 0.045 * (x - p.x0);
      const y = i % 2 === 0 ? along + 0.55 * t : mid + 0.95 * (p.y1 - p.y0) * t;
      return [
        x,
        clamp(y, p.y0 + 0.05, p.y1 - 0.05),
        r * (0.6 + 0.8 * hashed(i, seed + 2)),
      ] as const;
    }).filter(
      // None behind the words along its top.
      ([x, y]) => y < p.y1 - 0.42 || (x > p.x0 + 2 && x < p.x1 - 6),
    );
  const band = (key: string, half: number, color: string): Element => {
    const edge = (side: 1 | -1): Vec[] =>
      Array.from({ length: 31 }, (_, i): Vec => {
        const x = lerp(p.x0, p.x1, i / 30);
        const wave = 0.05 * libm.sin(i * 0.8 + side) + 0.03 * libm.sin(i * 1.9);
        return [
          x,
          clamp(
            mid - 0.28 + 0.045 * (x - p.x0) + side * half + wave,
            p.y0,
            p.y1,
          ),
        ];
      });
    return plate(key, [[...edge(1), ...edge(-1).reverse()]], color, {
      container: false,
    });
  };
  return [
    plate("space", [box(p.x0, p.y0, p.x1, p.y1)], ground),
    band("galaxyWide", 0.34, "#223351"),
    band("galaxyMiddle", 0.22, "#293b5c"),
    band("galaxy", 0.11, "#324669"),
    dots(many(190, 401, 0.011), "#a9b8d4", { key: "farStars" }),
    dots(many(60, 421, 0.019), "#e8ecf4", { key: "nearStars" }),
    dots(many(9, 441, 0.032), "#ffe9c4", { key: "warmStars" }),
  ];
};
/** A hockey puck, its flat top toward us, its middle at a place, tipped by some degrees. */
export const hockeyPuck = (
  key: string,
  [x, y]: Vec,
  shadow: string | undefined,
  tipped = 0,
): Element => {
  const [r, flat, tall] = [0.33, 0.115, 0.17];
  const rim = (dy: number, from: number, to: number): Vec[] =>
    Array.from({ length: 17 }, (_, i): Vec => {
      const a = lerp(from, to, i / 16);
      return [r * libm.cos(a), dy + flat * libm.sin(a)];
    });
  const top = tall / 2;
  return group({ key, at: [x, y], rotate: tipped }, [
    ...(shadow === undefined
      ? []
      : [
          path(P.ellipse(0.05, -top - 0.03, 1.12 * r, 0.95 * flat), {
            key: "shadow",
            fill: shadow,
            stroke: null,
            opacity: 0.45,
          }),
        ]),
    plate(
      "side",
      [[...rim(top, Math.PI, 2 * Math.PI), ...rim(-top, 2 * Math.PI, Math.PI)]],
      linear(
        [-r, 0],
        [r, 0],
        [
          [0, "#4b535f"],
          [0.28, "#7d8796"],
          [0.6, "#48505b"],
          [1, "#3b424c"],
        ],
      ),
    ),
    // The ribs around its edge.
    path(
      Array.from({ length: 15 }, (_, i) => {
        const a = Math.PI + ((i + 0.5) / 15) * Math.PI;
        const [u, v] = [r * libm.cos(a), flat * libm.sin(a)];
        return P.polyline([
          [u, v + 0.045],
          [u, v - 0.045],
        ]);
      }).flat(),
      { key: "ribs", fill: null, stroke: "#98a2b0", width: 0.011 },
    ),
    path(P.ellipse(0, top, r, flat), {
      key: "top",
      fill: linear(
        [-r, top + flat],
        [r, top - flat],
        [
          [0, "#8d97a6"],
          [0.5, "#626c79"],
          [1, "#525b67"],
        ],
      ),
      stroke: null,
    }),
    path(P.ellipse(0, top, 0.6 * r, 0.6 * flat), {
      key: "badge",
      fill: null,
      stroke: "#a9b3c0",
      width: 0.016,
    }),
  ]);
};
/** A pool seen from its side: water lit from above, its tiled wall at the left. */
export const pool = (p: Place, wall: number): Element[] => [
  plate(
    "water",
    [box(wall, p.y0, p.x1, p.y1)],
    falls(p.y1, p.y0, "#a9dbea", "#6fb6d3", "#3f8fb8"),
  ),
  plate(
    "lightThrough",
    Array.from({ length: 7 }, (_, i): Vec[] => {
      const x = lerp(wall + 1.2, p.x1 - 0.5, (i + hashed(i, 501) * 0.6) / 7);
      const w = 0.16 + 0.22 * hashed(i, 502);
      const foot = lerp(p.y0, p.y1, 0.12 + 0.3 * hashed(i, 503));
      return [
        [x, p.y1 - 0.08],
        [x + w, p.y1 - 0.08],
        [x + 1.9 * w - 0.8, foot],
        [x - 0.8, foot],
      ];
    }),
    falls(p.y1, p.y0 + 0.5, "#eafaff66", "#eafaff24", "#eafaff00"),
  ),
  form(
    "surface",
    [
      [
        ...Array.from({ length: 25 }, (_, i): Vec => [
          lerp(wall, p.x1, i / 24),
          p.y1 - 0.02 + 0.035 * libm.sin(i * 1.7),
        ]),
        [p.x1, p.y1 - 0.11],
        ...Array.from({ length: 13 }, (_, i): Vec => [
          lerp(p.x1, wall, i / 12),
          p.y1 - 0.11 + 0.025 * libm.sin(i * 2.3),
        ]),
      ],
    ],
    "#e6f7fb",
  ),
  plate(
    "wall",
    [box(p.x0, p.y0, wall, p.y1 + 0.12)],
    linear(
      [p.x0, 0],
      [wall, 0],
      [
        [0, "#cfd8dc"],
        [1, "#e9eff1"],
      ],
    ),
  ),
  thin(
    "tileLines",
    [
      ...Array.from(
        { length: Math.floor((p.y1 - p.y0) / 0.42) + 1 },
        (_, i): Vec[] => [
          [p.x0, p.y0 + 0.42 * i],
          [wall, p.y0 + 0.42 * i],
        ],
      ),
      ...Array.from(
        { length: Math.floor((wall - p.x0) / 0.42) + 1 },
        (_, i): Vec[] => [
          [wall - 0.42 * i, p.y0],
          [wall - 0.42 * i, p.y1 + 0.12],
        ],
      ),
    ],
    "#a9bac2",
    0.02,
  ),
];

// ----- People, in profile -----------------------------------------------------------------------------

/** A limb along a line of points, so wide at each, shaded from its upper side to its lower. */
const limb = (
  key: string,
  line: readonly Vec[],
  wide: readonly number[],
  light: string,
  dark: string,
): Element => {
  // Walked finely, so that its sides are smooth.
  const fine: Vec[] = [];
  const [curve] = P.smooth(line);
  const pts = curve!.pts;
  fine.push([pts[0]!, pts[1]!]);
  for (let i = 0; i + 7 < pts.length; i += 6) {
    for (let k = 1; k <= 6; k++) {
      const t = k / 6;
      const s = 1 - t;
      const on = (d: 0 | 1): number =>
        s * s * s * pts[i + d]! +
        3 * s * s * t * pts[i + 2 + d]! +
        3 * s * t * t * pts[i + 4 + d]! +
        t * t * t * pts[i + 6 + d]!;
      fine.push([on(0), on(1)]);
    }
  }
  const half = (u: number): number => {
    const s = u * (wide.length - 1);
    const i = Math.min(wide.length - 2, Math.floor(s));
    const t = s - i;
    return lerp(wide[i]!, wide[i + 1]!, t * t * (3 - 2 * t));
  };
  const ys = fine.map(([, y]) => y);
  const most = Math.max(...wide);
  return plate(
    key,
    [ribbon(fine, half)],
    falls(
      Math.max(...ys) + most,
      Math.min(...ys) - most,
      light,
      mix(light, dark, 0.45),
      dark,
    ),
  );
};
const SKIN = { light: "#e0ab84", dark: "#a86d48" } as const;
const FAR_SKIN = { light: "#b98059", dark: "#8d5a3a" } as const;

/**
 * A swimmer pushing off a wall at the left, face down: the feet on the
 * wall at the origin, the knees bent under, and the head between two
 * arms stretched ahead. Some 3.6 long.
 */
export const swimmerOff = (key: string, at: Vec, scale: number): Element =>
  group({ key, at: [...at], scale }, [
    group({ key: "farSide" }, [
      limb(
        "farArm",
        [
          [1.95, 0.0],
          [2.5, 0.0],
          [3.2, 0.05],
        ],
        [0.1, 0.075, 0.045],
        FAR_SKIN.light,
        FAR_SKIN.dark,
      ),
      limb(
        "farThigh",
        [
          [0.72, 0.0],
          [0.45, -0.24],
          [0.5, -0.5],
        ],
        [0.17, 0.14, 0.095],
        FAR_SKIN.light,
        FAR_SKIN.dark,
      ),
      limb(
        "farShin",
        [
          [0.5, -0.5],
          [0.28, -0.42],
          [0.07, -0.2],
        ],
        [0.095, 0.1, 0.055],
        FAR_SKIN.light,
        FAR_SKIN.dark,
      ),
      limb(
        "farFoot",
        [
          [0.07, -0.32],
          [0.05, -0.16],
          [0.045, 0.02],
        ],
        [0.05, 0.055, 0.035],
        FAR_SKIN.light,
        FAR_SKIN.dark,
      ),
    ]),
    // The neck and the head, looking down at the floor of the pool.
    limb(
      "neck",
      [
        [1.84, -0.01],
        [2.14, -0.06],
      ],
      [0.135, 0.12],
      SKIN.light,
      SKIN.dark,
    ),
    form(
      "face",
      [
        [
          [2.1, -0.06],
          [2.1, -0.24],
          [2.17, -0.35],
          [2.24, -0.345],
          [2.27, -0.41],
          [2.325, -0.35],
          [2.42, -0.31],
          [2.5, -0.14],
          [2.42, 0.0],
        ],
      ],
      falls(0.0, -0.41, SKIN.light, "#c58c66"),
    ),
    form(
      "cap",
      [
        [
          [2.07, -0.1],
          [2.08, 0.08],
          [2.22, 0.19],
          [2.4, 0.16],
          [2.53, 0.01],
          [2.53, -0.15],
          [2.46, -0.27],
          [2.37, -0.2],
          [2.22, -0.13],
        ],
      ],
      falls(0.19, -0.27, "#e06a55", "#b33f38"),
    ),
    thin(
      "strap",
      [
        [
          [2.17, 0.14],
          [2.25, -0.05],
          [2.37, -0.27],
        ],
      ],
      "#2b3a4a",
      0.035,
    ),
    form(
      "goggles",
      [
        [
          [2.33, -0.24],
          [2.37, -0.345],
          [2.45, -0.32],
          [2.44, -0.22],
        ],
      ],
      "#2b3a4a",
    ),
    limb(
      "torso",
      [
        [0.62, 0.0],
        [0.95, 0.045],
        [1.35, 0.03],
        [1.72, 0.03],
        [1.98, 0.0],
      ],
      [0.2, 0.185, 0.165, 0.215, 0.14],
      SKIN.light,
      SKIN.dark,
    ),
    form(
      "suit",
      [
        [
          [0.44, 0.06],
          [0.6, 0.2],
          [0.84, 0.235],
          [1.02, 0.225],
          [1.04, 0.02],
          [1.0, -0.135],
          [0.84, -0.15],
          [0.62, -0.26],
          [0.42, -0.19],
        ],
      ],
      falls(0.23, -0.25, "#3f74b5", "#234a7d"),
    ),
    limb(
      "thigh",
      [
        [0.7, -0.02],
        [0.52, -0.34],
        [0.64, -0.62],
      ],
      [0.19, 0.16, 0.105],
      SKIN.light,
      SKIN.dark,
    ),
    form(
      "leg",
      [
        [
          [0.47, 0.02],
          [0.7, 0.2],
          [0.9, 0.08],
          [0.84, -0.2],
          [0.71, -0.4],
          [0.52, -0.44],
          [0.38, -0.33],
          [0.39, -0.14],
        ],
      ],
      falls(0.2, -0.44, "#3f74b5", "#234a7d"),
    ),
    limb(
      "shin",
      [
        [0.64, -0.62],
        [0.38, -0.5],
        [0.09, -0.26],
      ],
      [0.105, 0.115, 0.06],
      SKIN.light,
      SKIN.dark,
    ),
    limb(
      "foot",
      [
        [0.08, -0.4],
        [0.06, -0.22],
        [0.05, 0.0],
      ],
      [0.055, 0.062, 0.04],
      SKIN.light,
      SKIN.dark,
    ),
    // The near arm, by the ear, its hand over the other.
    limb(
      "arm",
      [
        [1.84, 0.09],
        [2.2, 0.13],
        [2.62, 0.08],
        [3.0, 0.05],
        [3.36, 0.04],
      ],
      [0.125, 0.085, 0.075, 0.052, 0.028],
      SKIN.light,
      SKIN.dark,
    ),
  ]);

/**
 * A skydiver falling belly down, seen from the side: the back arched, the
 * arms spread and bent at the elbow, the legs apart with the shins up.
 * The origin is the middle of the body, which is some 2.3 long.
 */
export const skydiver = (key: string, at: Vec, scale: number): Element => {
  const suit = ["#4fa3b5", "#286474"] as const;
  const farSuit = ["#3a7f8f", "#22525f"] as const;
  return group({ key, at: [...at], scale }, [
    group({ key: "farSide" }, [
      limb(
        "farUpperArm",
        [
          [0.5, 0.06],
          [0.72, 0.14],
          [0.88, 0.26],
        ],
        [0.1, 0.09, 0.075],
        ...farSuit,
      ),
      limb(
        "farForearm",
        [
          [0.88, 0.26],
          [1.06, 0.36],
          [1.24, 0.5],
        ],
        [0.075, 0.065, 0.05],
        ...farSuit,
      ),
      limb(
        "farHand",
        [
          [1.24, 0.5],
          [1.34, 0.58],
        ],
        [0.05, 0.035],
        FAR_SKIN.light,
        FAR_SKIN.dark,
      ),
      limb(
        "farThigh",
        [
          [-0.42, -0.08],
          [-0.72, 0.03],
          [-0.98, 0.14],
        ],
        [0.14, 0.125, 0.09],
        ...farSuit,
      ),
      limb(
        "farShin",
        [
          [-0.98, 0.14],
          [-1.16, 0.34],
          [-1.3, 0.58],
        ],
        [0.09, 0.08, 0.055],
        ...farSuit,
      ),
      limb(
        "farShoe",
        [
          [-1.29, 0.55],
          [-1.38, 0.68],
          [-1.5, 0.74],
        ],
        [0.06, 0.065, 0.045],
        "#59636f",
        "#3c444e",
      ),
    ]),
    limb(
      "neck",
      [
        [0.6, 0.08],
        [0.8, 0.16],
      ],
      [0.1, 0.09],
      SKIN.light,
      SKIN.dark,
    ),
    // The head up, looking ahead and down.
    form(
      "face",
      [
        [
          [0.78, 0.07],
          [0.94, 0.02],
          [1.03, 0.07],
          [1.05, 0.13],
          [1.105, 0.155],
          [1.06, 0.2],
          [1.06, 0.3],
          [0.92, 0.36],
          [0.78, 0.26],
        ],
      ],
      falls(0.36, 0.02, SKIN.light, "#c58c66"),
    ),
    form(
      "helmet",
      [
        [
          [0.72, 0.08],
          [0.68, 0.26],
          [0.78, 0.43],
          [0.95, 0.46],
          [1.07, 0.36],
          [1.07, 0.29],
          [0.96, 0.28],
          [0.88, 0.2],
          [0.84, 0.06],
        ],
      ],
      falls(0.46, 0.06, "#e8934a", "#b5602a"),
    ),
    form(
      "goggles",
      [
        [
          [0.95, 0.19],
          [0.94, 0.28],
          [1.07, 0.29],
          [1.08, 0.205],
        ],
      ],
      "#33475b",
    ),
    limb(
      "torso",
      [
        [-0.5, -0.03],
        [-0.2, -0.13],
        [0.15, -0.11],
        [0.45, 0.0],
        [0.64, 0.09],
      ],
      [0.17, 0.18, 0.19, 0.2, 0.14],
      ...suit,
    ),
    // The pack with the parachute in it.
    form(
      "pack",
      [
        [
          [-0.28, 0.04],
          [-0.3, 0.19],
          [-0.12, 0.25],
          [0.2, 0.28],
          [0.45, 0.33],
          [0.52, 0.22],
          [0.44, 0.14],
          [0.1, 0.05],
        ],
      ],
      falls(0.33, 0.04, "#6d7a8c", "#465060"),
    ),
    thin(
      "packStrap",
      [
        [
          [0.47, 0.22],
          [0.5, 0.02],
          [0.36, -0.16],
        ],
        [
          [-0.24, 0.08],
          [-0.26, -0.08],
          [-0.2, -0.27],
        ],
      ],
      "#39424f",
      0.04,
    ),
    limb(
      "thigh",
      [
        [-0.42, -0.06],
        [-0.74, -0.12],
        [-1.03, -0.1],
      ],
      [0.165, 0.145, 0.1],
      ...suit,
    ),
    limb(
      "shin",
      [
        [-1.03, -0.1],
        [-1.24, 0.08],
        [-1.42, 0.31],
      ],
      [0.1, 0.09, 0.06],
      ...suit,
    ),
    limb(
      "shoe",
      [
        [-1.41, 0.28],
        [-1.51, 0.41],
        [-1.64, 0.47],
      ],
      [0.065, 0.07, 0.048],
      "#6d7885",
      "#48515c",
    ),
    limb(
      "upperArm",
      [
        [0.5, 0.02],
        [0.6, -0.16],
        [0.78, -0.26],
      ],
      [0.115, 0.1, 0.082],
      ...suit,
    ),
    limb(
      "forearm",
      [
        [0.78, -0.26],
        [1.03, -0.2],
        [1.27, -0.06],
      ],
      [0.082, 0.072, 0.055],
      ...suit,
    ),
    limb(
      "hand",
      [
        [1.27, -0.06],
        [1.38, 0.01],
      ],
      [0.055, 0.038],
      SKIN.light,
      SKIN.dark,
    ),
  ]);
};
/** A soft round light, for the sky a skydiver falls through. */
export const daylight = (p: Place): Element[] => [
  plate(
    "sky",
    [box(p.x0, p.y0, p.x1, p.y1)],
    falls(p.y1, p.y0, "#8db2d1", "#b4cddf", "#dfe8ea"),
  ),
  path(P.circle(p.x0 + 1.1, p.y1 - 0.9, 0.8), {
    key: "sunGlow",
    fill: radial([p.x0 + 1.1, p.y1 - 0.9], 0.8, [
      [0, "#fff6d6ff"],
      [0.25, "#fff3cfaa"],
      [1, "#fff3cf00"],
    ]),
    stroke: null,
  }),
];
