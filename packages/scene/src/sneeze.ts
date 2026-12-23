/**
 * Why we sneeze: a child's head and chest from the side, with the nose,
 * throat, brainstem and lungs showing in them. "course" takes dust on
 * the nose's lining, the nerve's signal to the brainstem, the deep
 * breath, the throat shut while the chest squeezes, the burst out
 * through nose and mouth, and the nose cleared (notebooks/assets.md,
 * "Why we sneeze").
 *
 * Where the parts lie is taken from the library's own head cut down the
 * middle (throat_inside, brain_inside, nose_inside), drawn with a child's
 * proportions. How far each part moves is judged.
 */

import { lined } from "./cell-draw.ts";
import {
  around,
  dist,
  dots,
  facets,
  inset,
  put,
  putAll,
  ramp,
  ribbon,
  stretch,
  strokes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { AXIS, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { eased } from "./photosynthesis.ts";
import { hashed, lined as curve, oval, through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const LAST = 5;

// ----- What happens at each count -------------------------------------------------------------------

/** A value for each count, eased from one to the next. */
const steps =
  (at: readonly number[]) =>
  (c: number): number => {
    const i = Math.min(Math.floor(c), at.length - 2);
    return lerp(at[i]!, at[i + 1]!, eased(c - i, 0, 1));
  };
/** How full of air the lungs are: 0 at rest, 1 after the deep breath. Squeezed at 3, no air has left them. */
export const airIn = steps([0, 0, 1, 1, -0.35, 0]);
/** How large the chest is, on the same scale: at 3 it is squeezed round the same air. */
export const chestAt = steps([0, 0, 1, 0.2, -0.35, 0]);
/** How far the throat is open at the vocal folds: 1 wide, 0 shut. */
export const throatAt = (c: number): number =>
  c <= 3
    ? steps([0.7, 0.7, 1, 0])(Math.min(c, 2.999))
    : c < 4
      ? eased(c, 3.02, 3.3)
      : lerp(1, 0.7, eased(c, 4, 5));
/** How far the mouth is open. */
const jawAt = (c: number): number =>
  c <= 3
    ? steps([0, 0, 0.55, 0.3])(Math.min(c, 2.999))
    : c < 4
      ? lerp(0.3, 1, eased(c, 3.02, 3.4))
      : 1 - eased(c, 4, 4.7);
/** How far the head is tipped, in radians: back with the breath, forward with the burst. */
const tipAt = steps([0, 0, 0.15, 0.17, -0.13, 0]);
/** How far the eye is shut. */
const shutAt = steps([0, 0, 0.45, 1, 1, 0]);
/** How far the burst has gone, and how much of it is still to be seen. */
export const burstAt = (c: number): number => clamp((c - 3.1) / 0.9);
const burstSeen = (c: number): number =>
  eased(c, 3.06, 3.2) * (1 - eased(c, 4.15, 4.8));

// ----- Colors ------------------------------------------------------------------------------------------

export const HUE = {
  skin: "#e9b48c",
  hair: "#5a3a24",
  shirt: "#7fb3a6",
  air: "#e6f2fa",
  lining: "#d9777c",
  fold: "#c96a70",
  palate: "#ecdcb8",
  tongue: "#cf6470",
  tooth: "#fbf8ef",
  brain: "#efc0c6",
  crease: "#d795a0",
  stem: "#f29a3f",
  nerve: "#f5c21b",
  nerveLine: "#a97a00",
  lung: "#eb9d9d",
  tube: "#e6f2fa",
  muscle: "#b5413f",
  gas: "#2f7fc4",
  dust: "#7a5a35",
  mucus: "#cfe3d2",
  drop: "#7fb8e0",
  ink: "#5b3324",
  eye: "#2e2320",
} as const;

const n3 = (v: number): number => Math.round(1000 * v) / 1000;
const FAINT = 0.03;
const shown = (
  key: string,
  u: number,
  els: () => readonly Element[],
): Element[] =>
  u <= FAINT
    ? []
    : [group({ key, ...(u >= 1 ? {} : { opacity: n3(u) }) }, els())];

/** A loop the way round that has its inside on the left. */
const leftward = (l: readonly Vec[]): Vec[] => {
  const area = l.reduce((sum, [x, y], i) => {
    const [a, b] = l[(i + 1) % l.length]!;
    return sum + x * b - a * y;
  }, 0);
  return area < 0 ? l.toReversed() : [...l];
};
/** One smooth shape, or several of one color, each drawn whole where they overlap. */
const shape = (
  loops: readonly (readonly Vec[])[],
  fill: string,
  extra: Record<string, unknown>,
): Element =>
  path(
    loops.flatMap((l) => [...curve(leftward(l), true)]),
    { fill, stroke: null, ...extra },
  );
/** Small round marks, all of one size. */
const specks = (
  at: readonly Vec[],
  fill: string,
  r: number,
  extra: Record<string, unknown>,
): Element =>
  dots(
    at.map(([x, y]): [number, number, number] => [x, y, r]),
    fill,
    extra,
  );

// ----- The head and the chest, facing right, in their own units ------------------------------------------

/** Scene units to one of these, and where their middle is. */
const K = 0.82;
const AT: Vec = [-2.35, 1.14];
/** The jaw's hinge, and the root of the neck, which the head tips about. */
const HINGE: Vec = [-0.35, 0.05];
const ROOT: Vec = [-0.6, -2.3];

/** A point of the head put on the page: the neck bends, and the head tips on it. */
const head =
  (c: number) =>
  ([x, y]: Vec): Vec => {
    const t = tipAt(c) * ramp(y, -2.3, -1.2);
    const [co, si] = [libm.cos(t), libm.sin(t)];
    const [dx, dy] = [x - ROOT[0], y - ROOT[1]];
    return put(
      [ROOT[0] + dx * co - dy * si, ROOT[1] + dx * si + dy * co],
      AT,
      0,
      K,
    );
  };
/** A point of the lower jaw: dropped as the mouth opens, then as the head. */
const jaw =
  (c: number) =>
  (p: Vec): Vec => {
    const t = -0.3 * jawAt(c);
    const [co, si] = [libm.cos(t), libm.sin(t)];
    const [dx, dy] = [p[0] - HINGE[0], p[1] - HINGE[1]];
    return head(c)([
      HINGE[0] + dx * co - dy * si,
      HINGE[1] + dx * si + dy * co,
    ]);
  };
/** A point of the chest: its front goes out as it fills. */
const chest =
  (c: number) =>
  ([x, y]: Vec): Vec =>
    put(
      [x + 0.3 * chestAt(c) * ramp(x, -1.4, 0.8) * ramp(-y, 2.3, 3.4), y],
      AT,
      0,
      K,
    );

// The face from the brow round the back of the head to the nape, and
// from the nose down: the parts the jaw moves are given apart.
const SKULL: readonly Vec[] = [
  [1.42, 0.55],
  [1.38, 0.78],
  [1.5, 1.1],
  [1.6, 1.55],
  [1.42, 2.05],
  [0.95, 2.45],
  [0.2, 2.66],
  [-0.65, 2.6],
  [-1.42, 2.15],
  [-1.88, 1.35],
  [-1.85, 0.5],
  [-1.5, -0.2],
  [-1.22, -0.8],
  [-1.16, -1.4],
  [-1.3, -2.05],
  [-1.75, -2.55],
];
const NOSE: readonly Vec[] = [
  [1.47, -0.6],
  [1.57, -0.48],
  [1.47, -0.32],
  [1.53, -0.2],
  [1.76, -0.17],
  [1.88, -0.02],
  [1.78, 0.16],
  [1.56, 0.34],
];
const CHIN: readonly Vec[] = [
  [0.42, -1.46],
  [0.9, -1.4],
  [1.22, -1.24],
  [1.33, -1.05],
  [1.33, -0.9],
  [1.52, -0.76],
  [1.45, -0.63],
];
const THROAT: readonly Vec[] = [
  [0.5, -2.62],
  [0.3, -2.2],
  [0.27, -1.8],
];
const faceOf = (c: number): Vec[] =>
  through(
    [
      ...THROAT.map(head(c)),
      ...CHIN.map(jaw(c)),
      ...NOSE.map(head(c)),
      ...SKULL.map(head(c)),
    ],
    6,
    true,
  );
const HAIR: readonly Vec[] = [
  [1.66, 1.5],
  [1.56, 2.05],
  [1.05, 2.58],
  [0.25, 2.84],
  [-0.7, 2.79],
  [-1.6, 2.3],
  [-2.1, 1.42],
  [-2.05, 0.45],
  [-1.78, -0.25],
  [-1.5, -0.62],
  [-1.32, -0.6],
  [-1.38, -0.2],
  [-1.62, 0.5],
  [-1.68, 1.3],
  [-1.25, 1.95],
  [-0.5, 2.34],
  [0.4, 2.38],
  [1.02, 2.14],
  [1.36, 1.75],
];
const BODY: readonly Vec[] = [
  [0.42, -2.42],
  [0.78, -2.72],
  [1.08, -3.3],
  [1.2, -4.2],
  [1.24, -4.95],
  [0.98, -5.3],
  [-0.65, -5.4],
  [-2.28, -5.3],
  [-2.62, -4.95],
  [-2.62, -4.4],
  [-2.5, -3.4],
  [-2.1, -2.75],
  [-1.5, -2.32],
  [-1.0, -2.5],
  [-0.2, -2.64],
];

// The brain, over the nose, and what is under it at the back.
const BRAIN: readonly Vec[] = [
  [1.28, 1.2],
  [1.34, 1.62],
  [1.0, 2.05],
  [0.3, 2.32],
  [-0.5, 2.28],
  [-1.2, 1.9],
  [-1.58, 1.3],
  [-1.5, 0.95],
  [-0.9, 0.92],
  [-0.2, 0.98],
  [0.5, 1.02],
  [0.95, 1.02],
];
const CREASES: readonly (readonly Vec[])[] = [
  [
    [0.95, 1.95],
    [0.72, 1.62],
    [0.9, 1.35],
  ],
  [
    [0.35, 2.2],
    [0.22, 1.85],
    [0.42, 1.6],
    [0.28, 1.32],
  ],
  [
    [-0.4, 2.2],
    [-0.28, 1.85],
    [-0.5, 1.58],
    [-0.32, 1.3],
  ],
  [
    [-1.08, 1.85],
    [-0.86, 1.6],
    [-1.05, 1.34],
  ],
];
const STEM: readonly Vec[] = through([
  [-0.3, 0.98],
  [-0.42, 0.55],
  [-0.62, 0.05],
  [-0.78, -0.45],
]);
const stemOf = (more: number): Vec[] =>
  through(
    around(
      ribbon(STEM, (u) => lerp(0.21, 0.13, u) + more),
      22,
    ),
    6,
    true,
  );
/** Where the nose's nerve comes to the brainstem. */
const ARRIVES: Vec = [-0.42, 0.42];
const CORD: readonly Vec[] = through([
  [-0.76, -0.4],
  [-0.84, -1.0],
  [-0.9, -1.7],
  [-1.15, -2.5],
  [-1.75, -3.3],
  [-2.2, -4.2],
  [-2.18, -5.2],
]);

// The way of the air: the nose, the mouth and the throat behind both.
const NOSE_IN: readonly Vec[] = [
  [1.62, -0.13],
  [1.66, 0.02],
  [1.5, 0.24],
  [1.26, 0.48],
  [0.85, 0.66],
  [0.35, 0.6],
  [-0.05, 0.42],
  [-0.3, 0.12],
  [-0.05, -0.12],
  [0.4, -0.08],
  [1.0, -0.08],
  [1.42, -0.06],
];
const THROAT_IN: readonly Vec[] = through([
  [-0.08, 0.28],
  [-0.2, -0.1],
  [-0.22, -0.6],
  [-0.2, -1.1],
  [-0.14, -1.5],
]);
const PIPE: readonly Vec[] = [
  [-0.14, -1.5],
  [-0.17, -1.85],
  [-0.28, -2.4],
  [-0.5, -3.0],
  [-0.62, -3.35],
];
const MOUTH_ROOF: readonly Vec[] = [
  [-0.24, -0.62],
  [0.1, -0.5],
  [0.42, -0.3],
  [0.9, -0.28],
  [1.22, -0.42],
  [1.36, -0.62],
];
const MOUTH_FLOOR: readonly Vec[] = [
  [1.35, -0.68],
  [1.2, -0.95],
  [0.85, -1.12],
  [0.3, -1.25],
];
const TONGUE: readonly Vec[] = [
  [1.12, -0.72],
  [0.92, -0.46],
  [0.55, -0.38],
  [0.2, -0.56],
  [0.02, -0.9],
  [0.02, -1.24],
  [0.4, -1.32],
  [0.95, -1.12],
];
const PALATE: readonly Vec[] = through([
  [1.34, -0.2],
  [0.9, -0.17],
  [0.42, -0.18],
]);
const SOFT: readonly Vec[] = through([
  [0.42, -0.18],
  [0.18, -0.26],
  [0.03, -0.46],
  [0.0, -0.66],
]);
/** The folds of the nose's side wall. */
const SHELVES: readonly (readonly Vec[])[] = [
  through([
    [1.3, 0.1],
    [0.95, 0.14],
    [0.5, 0.08],
    [0.28, 0.06],
  ]),
  through([
    [1.12, 0.38],
    [0.8, 0.41],
    [0.42, 0.34],
  ]),
];
/** Where dust has come to lie on the lining. */
const DUST: readonly Vec[] = [
  [1.34, 0.17],
  [1.18, 0.22],
  [1.02, 0.25],
  [1.24, 0.31],
  [1.44, 0.06],
];
const NERVE: readonly Vec[] = through([
  [1.12, 0.3],
  [0.78, 0.54],
  [0.35, 0.76],
  [-0.05, 0.66],
  ARRIVES,
]);
const TWIGS: readonly (readonly Vec[])[] = [
  [
    [1.42, 0.14],
    [1.12, 0.3],
  ],
  [
    [0.78, 0.18],
    [0.78, 0.54],
  ],
];
/** From the brainstem down to the muscle under the lungs. */
const orderOf = (c: number): Vec[] =>
  through([
    [-0.72, -0.3],
    [-0.84, -1.0],
    [-0.86, -1.6],
    [-0.78, -2.3],
    [-1.1, -3.0],
    [-1.25, -3.9],
    [-0.98, floorAt(c)],
  ]);

/** How far down the middle of the muscle under the lungs lies. */
const floorAt = (c: number): number => -4.55 - 0.42 * chestAt(c);
const domeOf = (c: number): Vec[] =>
  through(
    [
      [-2.12, -5.12],
      [-1.75, lerp(floorAt(c), -5.12, 0.35)],
      [-0.75, floorAt(c)],
      [0.35, lerp(floorAt(c), -5.12, 0.3)],
      [0.86, -5.12],
    ],
    8,
  );
const lungOf = (c: number): Vec[] => {
  const up = domeOf(c).map(([x, y]): Vec => [lerp(x, -0.65, 0.07), y + 0.05]);
  return through(
    [
      ...up.filter((_, i) => i % 6 === 0),
      [0.8, -4.3],
      [0.62, -3.6],
      [0.22, -3.05],
      [-0.42, -2.8],
      [-1.15, -2.92],
      [-1.75, -3.45],
      [-1.98, -4.2],
    ],
    6,
    true,
  );
};
const BRANCHES: readonly (readonly Vec[])[] = [
  [
    [-0.62, -3.3],
    [-1.05, -3.65],
    [-1.4, -4.1],
  ],
  [
    [-0.62, -3.3],
    [-0.2, -3.65],
    [0.2, -4.05],
  ],
  [
    [-1.05, -3.65],
    [-1.5, -3.6],
  ],
  [
    [-0.2, -3.65],
    [0.25, -3.5],
  ],
  [
    [-1.05, -3.65],
    [-0.8, -4.15],
  ],
];

// ----- The air ---------------------------------------------------------------------------------------------

const GAS = 26;
/** Where each of the lung's dots of air lies, as shares of the lung. */
const SEATS: readonly Vec[] = Array.from({ length: GAS }, (_, i): Vec => {
  // Seated so that the first few are spread through the whole lung.
  const k = (i * 7) % GAS;
  const row = k % 5;
  return [
    (Math.floor(k / 5) + 0.5 + 0.55 * (hashed(i, 3) - 0.5)) / 5.4,
    (row + 0.5 + 0.55 * (hashed(i, 7) - 0.5)) / 5,
  ];
});
/** How many of them are there without the deep breath. */
const RESTING = 9;
const seat = (c: number, [u, v]: Vec): Vec => {
  const low = floorAt(c) + 0.35;
  const y = lerp(low, -3.15, v);
  const wide = Math.sqrt(
    clamp(1 - (((v - 0.2) / 1.05) * (v - 0.2) * 0.9) / 1.05),
  );
  return chest(c)([lerp(-0.62 - 1.2 * wide, -0.62 + 1.22 * wide, u), y]);
};
/** The way in, from before the nose to the lungs. */
const wayIn = (c: number): Vec[] =>
  through([
    ...(
      [
        [2.9, -0.75],
        [2.2, -0.5],
        [1.68, -0.08],
        [1.2, 0.02],
        [0.3, 0.2],
        [-0.12, 0.05],
        [-0.22, -0.6],
        [-0.18, -1.3],
      ] as Vec[]
    ).map(head(c)),
    ...PIPE.slice(1).map(chest(c)),
  ]);

/** The burst: out of the mouth, forward and a little down, and out of the nose, more down. */
const JETS = [
  { from: "mouth", way: -0.22, wide: 0.3, long: 6.3, many: 34 },
  { from: "nose", way: -0.72, wide: 0.17, long: 3.3, many: 14 },
] as const;
const sourceOf = (c: number, from: "mouth" | "nose"): Vec =>
  from === "mouth"
    ? (([a, b]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as Vec)([
        head(c)([1.5, -0.6]),
        jaw(c)([1.46, -0.7]),
      ] as [Vec, Vec])
    : head(c)([1.72, -0.17]);

// ----- The drawing --------------------------------------------------------------------------------------------

const drawing = (c: number): Element[] => {
  const [h, j, b] = [head(c), jaw(c), chest(c)];
  const open = throatAt(c);
  /** The way of the air, or, wider by `more`, its lining. */
  const airOf = (more: number): Vec[][] => {
    const wide = (l: readonly Vec[]): Vec[] => inset(leftward(l), -more);
    return [
      wide(through(NOSE_IN, 6, true)).map(h),
      ribbon(THROAT_IN, () => 0.19 + more).map(h),
      wide(through([...MOUTH_ROOF.map(h), ...MOUTH_FLOOR.map(j)], 6, true)),
      ribbon(through(PIPE.slice(0, 4)), (u) => 0.19 - 0.05 * u + more).map(h),
    ];
  };
  const wall = 0.05;
  const lung = lungOf(c).map(b);
  const dome = domeOf(c).map(b);
  const squeeze = eased(c, 2.3, 2.9) * (1 - eased(c, 3.05, 3.4));
  const signal = eased(c, 0.05, 0.3) * (1 - eased(c, 2.2, 2.7));
  const order = eased(c, 1.15, 1.5) * (1 - eased(c, 3.2, 3.6));
  const dustIn = 1 - eased(c, 3.1, 3.3);
  const lit = eased(c, 0.6, 0.95) * (1 - eased(c, 3.3, 3.8));
  const fill = clamp(airIn(c), 0, 1);
  return [
    group({ key: "body" }, [
      shape([through(BODY, 8, true).map(b)], HUE.shirt, { key: "shirt" }),
    ]),
    group({ key: "head" }, [
      shape([faceOf(c)], HUE.skin, { key: "face" }),
      shape([through(HAIR, 8, true).map(h)], HUE.hair, { key: "hair" }),
    ]),
    group({ key: "brain" }, [
      facets([oval([-1.12, 0.52], 0.44, 0.36, 24, -0.3).map(h)], HUE.crease, {
        key: "cerebellum",
      }),
      shape([through(BRAIN, 8, true).map(h)], HUE.brain, { key: "cerebrum" }),
      strokes(
        CREASES.map((l) => through(l).map(h)),
        HUE.crease,
        0.05,
        { key: "creases" },
      ),
    ]),
    strokes([CORD.map((p) => (p[1] < -2.3 ? b(p) : h(p)))], HUE.stem, 0.13, {
      key: "spinalCord",
    }),
    group({ key: "brainstem" }, [
      ...shown("lit", lit, () => [
        shape([stemOf(0.13).map(h)], "#ffe08a", {
          key: "glow",
        }),
      ]),
      shape([stemOf(0).map(h)], HUE.stem, {
        key: "stem",
      }),
    ]),
    group({ key: "lining" }, [shape(airOf(wall), HUE.lining, { key: "wall" })]),
    group({ key: "airway" }, [shape(airOf(0), HUE.air, { key: "air" })]),
    group({ key: "nose" }, [
      strokes(
        SHELVES.map((l) => l.map(h)),
        HUE.lining,
        0.13,
        { key: "shelves" },
      ),
    ]),
    group({ key: "mouth" }, [
      shape([through(TONGUE, 8, true).map(j)], HUE.tongue, { key: "tongue" }),
      facets(
        [
          (
            [
              [1.21, -0.32],
              [1.32, -0.34],
              [1.32, -0.6],
              [1.24, -0.6],
            ] as Vec[]
          ).map(h),
          (
            [
              [1.17, -0.97],
              [1.28, -0.95],
              [1.29, -0.7],
              [1.21, -0.7],
            ] as Vec[]
          ).map(j),
        ],
        HUE.tooth,
        { key: "teeth" },
      ),
      strokes([PALATE.map(h)], HUE.palate, 0.11, { key: "hardPalate" }),
      strokes([SOFT.map(h)], HUE.lining, 0.13, { key: "softPalate" }),
    ]),
    eye(c),
    group({ key: "lungs" }, [
      shape([lung], HUE.lung, { key: "lung" }),
      strokes([...BRANCHES.map((l) => through(l).map(b))], HUE.tube, 0.1, {
        key: "tubes",
      }),
      strokes(
        [through([[-0.3, -2.5], ...PIPE.slice(3)]).map(b)],
        HUE.tube,
        0.22,
        { key: "windpipe" },
      ),
      specks(
        SEATS.slice(0, RESTING).map((s) => seat(c, s)),
        HUE.gas,
        0.055,
        { key: "air" },
      ),
      ...shown("breath", fill, () => [
        specks(
          SEATS.slice(RESTING).map((s) => seat(c, s)),
          HUE.gas,
          0.055,
          { key: "air" },
        ),
      ]),
    ]),
    strokes([dome], HUE.muscle, 0.13, { key: "diaphragm" }),
    group({ key: "vocalFolds" }, foldsOf(c, open)),
    ...shown("dust", dustIn, () => [
      specks(DUST.map(h), HUE.dust, 0.052, { key: "specks" }),
    ]),
    ...shown("nerve", signal, () => {
      const to = ramp(c, 0.1, 0.9);
      return [
        strokes(
          [...TWIGS, NERVE].map((l) => l.map(h)),
          HUE.nerveLine,
          0.085,
          {
            key: "sheath",
          },
        ),
        strokes(
          [...TWIGS, NERVE].map((l) => l.map(h)),
          HUE.nerve,
          0.05,
          {
            key: "wire",
          },
        ),
        specks(
          [stretch(NERVE, 0, Math.max(0.02, to)).at(-1)!].map(h),
          "#ffffff",
          0.1,
          {
            key: "signal",
          },
        ),
      ];
    }),
    ...shown("breathNerve", order, () => {
      const line = orderOf(c).map((p) => (p[1] < -2.3 ? b(p) : h(p)));
      return [
        strokes([line], HUE.nerveLine, 0.085, { key: "sheath" }),
        strokes([line], HUE.nerve, 0.05, { key: "wire" }),
      ];
    }),
    ...shown("squeeze", squeeze, () => arrows(squeezeOf(c), HUE.muscle, 0.075)),
    ...shown("breathIn", eased(c, 1.2, 1.6) * (1 - eased(c, 2.1, 2.5)), () => {
      const way = wayIn(c);
      return arrows(
        [stretch(way, 0, 0.17), stretch(way, 0.62, 0.86)],
        HUE.gas,
        0.075,
      );
    }),
    ...close(c),
    ...burst(c),
    ...written(c),
  ];
};

/** The two folds across the windpipe's top: apart to breathe, together to hold the air in. */
const FOLD: Vec = [-0.155, -1.72];
const foldsOf = (c: number, open: number): Element[] => {
  const h = head(c);
  const gap = 0.17 * open;
  const one = (s: 1 | -1): Vec[] =>
    (
      [
        [s * 0.31, 0.17],
        [s * (gap + 0.03), 0.055],
        [s * gap, 0],
        [s * (gap + 0.03), -0.055],
        [s * 0.31, -0.17],
      ] as Vec[]
    ).map((p) => h(put(p, FOLD, 0)));
  return [
    shape(
      [one(1), one(-1)].map((l) => through(l, 5, true)),
      HUE.muscle,
      { key: "folds" },
    ),
  ];
};

/** How high the upper lid is over the eye's middle. */
const lidAt = (c: number): number => 0.19 - 0.25 * shutAt(c);
const eye = (c: number): Element => {
  const h = head(c);
  const shut = shutAt(c);
  const at: Vec = [1.1, 0.84];
  return group({ key: "eye" }, [
    ...(shut < 0.95
      ? [
          facets([oval(at, 0.15, 0.17 * (1 - shut), 20).map(h)], "#ffffff", {
            key: "white",
          }),
          facets(
            [oval([at[0] + 0.05, at[1]], 0.085, 0.135 * (1 - shut), 16).map(h)],
            HUE.eye,
            { key: "iris" },
          ),
        ]
      : []),
    strokes(
      [
        through(
          (
            [
              [-0.18, 0.13 * (1 - shut) - 0.01],
              [0, lidAt(c)],
              [0.18, 0.12 * (1 - shut)],
            ] as Vec[]
          ).map((p) => put(p, at, 0)),
        ).map(h),
      ],
      HUE.eye,
      0.045,
      { key: "lid" },
    ),
  ]);
};

const lengthOf = (l: readonly Vec[]): number =>
  l.reduce((sum, p, i) => sum + (i === 0 ? 0 : dist(l[i - 1]!, p)), 0);
/** Arrows along lines, a head at each one's end. */
const arrows = (
  lines: readonly (readonly Vec[])[],
  color: string,
  w: number,
): Element[] => [
  strokes(
    lines.map((l) => stretch(l, 0, 1 - 0.2 / lengthOf(l))),
    color,
    w,
    { key: "shafts" },
  ),
  facets(
    lines.map((l): Vec[] => {
      const [end, before] = [l.at(-1)!, stretch(l, 0, 0.9).at(-1)!];
      return putAll(
        [
          [0, 0],
          [-0.26, 0.15],
          [-0.26, -0.15],
        ],
        end,
        libm.atan2(end[1] - before[1], end[0] - before[0]),
      );
    }),
    color,
    { key: "heads" },
  ),
];
/** What squeezes the chest: the muscles of the belly and the ribs. */
const squeezeOf = (c: number): Vec[][] => {
  const b = chest(c);
  const f = floorAt(c);
  return (
    [
      [
        [-1.35, -5.32],
        [-1.35, f - 0.12],
      ],
      [
        [-0.3, -5.32],
        [-0.3, f - 0.12],
      ],
      [
        [1.62, -4.3],
        [1.0, -4.3],
      ],
      [
        [-3.0, -4.3],
        [-2.38, -4.3],
      ],
    ] as Vec[][]
  ).map((l) => l.map(b));
};

const burst = (c: number): Element[] =>
  shown("burst", burstSeen(c), () => {
    const go = burstAt(c);
    const on = c > 4 ? 1 + 0.12 * (c - 4) : 1;
    return JETS.flatMap((jet, k) => {
      const from = sourceOf(c, jet.from);
      const turn = jet.way + 0.6 * tipAt(c) + 0.08;
      const reach = jet.long * (0.12 + 0.88 * go) * on;
      /** A cloud with a soft, billowed front, `w` to each side. */
      const cone = (w: number, r: number): Vec[] => {
        const at = (out: number, a: number): Vec => [
          out * libm.cos(a * w),
          out * libm.sin(a * w),
        ];
        const front = Array.from({ length: 23 }, (_, i): Vec => {
          const a = -1 + (2 * i) / 22;
          const billow =
            0.03 * (1 - a * a) * libm.cos(a * w * 11 * Math.PI + k);
          return at(r * (0.97 - 0.2 * a * a * a * a + billow), a);
        });
        const side = (s: 1 | -1): Vec[] => [
          [0, 0.05 * s],
          at(0.04 * r + 0.1, 0.8 * s),
          at(0.25 * r, 0.86 * s),
          at(0.5 * r, 0.95 * s),
        ];
        return putAll(
          through([...side(-1), ...front, ...side(1).toReversed()], 5, true),
          from,
          turn,
        );
      };
      const spot = (i: number): Vec => {
        // Spread by the golden ratio, so that none lie in a heap.
        const far = 0.1 + 0.76 * Math.sqrt(((i + 0.5) * 0.7549 + 0.21 * k) % 1);
        const a = jet.wide * 1.66 * ((((i + 0.5) * 0.5698) % 1) - 0.5);
        return put(
          [far * reach * libm.cos(a), far * reach * libm.sin(a)],
          from,
          turn,
        );
      };
      return [
        group({ key: jet.from === "mouth" ? "fromMouth" : "fromNose" }, [
          group({ key: "puff", opacity: 0.32 }, [
            shape([cone(jet.wide, reach)], HUE.drop, { key: "wide" }),
          ]),
          group({ key: "core", opacity: 0.5 }, [
            shape([cone(jet.wide * 0.5, reach * 0.62)], HUE.drop, {
              key: "narrow",
            }),
          ]),
          specks(
            Array.from({ length: jet.many }, (_, i) => spot(i)),
            HUE.gas,
            0.05,
            { key: "droplets" },
          ),
          specks(
            Array.from({ length: jet.from === "nose" ? 4 : 1 }, (_, i) =>
              spot(i + 60),
            ),
            HUE.dust,
            0.06,
            { key: "dustOut" },
          ),
        ]),
      ];
    });
  });

// ----- Close up ------------------------------------------------------------------------------------------------

/** The round close-up beside the head: first the nose's lining, then the vocal folds from above. */
const LENS: Vec = [3.75, -0.35];
const WIDE = 2.05;
const ROUND = oval(LENS, WIDE, WIDE, 72);
const RIM = "#64757f";
/** How far the lining is in it, and how far the folds. */
const liningIn = (c: number): number =>
  c < 3 ? 1 - eased(c, 1.25, 1.5) : eased(c, 4.6, 4.95);
const foldsIn = (c: number): number =>
  eased(c, 1.5, 1.75) * (1 - eased(c, 3.02, 3.12));

const CELLS = 7;
const TOP = -0.1;
const DEPTH = 1.15;
const cellX = (i: number): number => -2.3 + (4.6 * i) / CELLS;
/** Dust on the lining, close up: where each grain lies, how large, how turned. */
const GRAINS: readonly (readonly [number, number, number, number])[] = [
  [-0.95, 0.42, 0.21, 0.3],
  [0.02, 0.3, 0.26, 1.1],
  [0.92, 0.45, 0.19, 2.2],
  [-1.5, 0.3, 0.13, 0.9],
  [1.45, 0.27, 0.12, 0.2],
];
/** The nerve under the lining, and its endings up between the cells. */
const FIBER: readonly Vec[] = through([
  [2.2, -1.3],
  [0.9, -1.44],
  [-0.5, -1.38],
  [-2.2, -1.5],
]);
const ENDINGS: readonly (readonly Vec[])[] = [
  through([
    [0.7, -1.42],
    [0.44, -1.18],
    [cellX(4), -0.8],
    [cellX(4), TOP - 0.02],
  ]),
  through([
    [-0.2, -1.39],
    [-0.42, -1.16],
    [cellX(3), -0.8],
    [cellX(3), TOP - 0.02],
  ]),
];
const liningClose = (c: number): Element[] => {
  const at = (p: Vec): Vec => put(p, LENS, 0);
  const clean = c > 4;
  const pulse = eased(c, 0.05, 0.3) * (1 - eased(c, 1.2, 1.4));
  const go = ramp(c, 0.1, 0.95);
  const path0 = [
    ...ENDINGS[0]!.toReversed(),
    ...FIBER.filter(([x]) => x < 0.6),
  ];
  return [
    facets([ROUND], HUE.air, { key: "airOver" }),
    facets(
      [
        (
          [
            [-2.3, 0.5],
            [2.3, 0.5],
            [2.3, TOP],
            [-2.3, TOP],
          ] as Vec[]
        ).map(at),
      ],
      HUE.mucus,
      { key: "mucus" },
    ),
    facets(
      [
        (
          [
            [-2.3, TOP - DEPTH],
            [2.3, TOP - DEPTH],
            [2.3, -2.3],
            [-2.3, -2.3],
          ] as Vec[]
        ).map(at),
      ],
      "#efb3ac",
      { key: "under" },
    ),
    strokes(
      Array.from({ length: CELLS * 7 }, (_, i): Vec[] => {
        const x = -2.27 + (4.6 * i) / (CELLS * 7);
        return [at([x, TOP - 0.02]), at([x + 0.05, TOP + 0.2])];
      }),
      HUE.fold,
      0.028,
      { key: "cilia" },
    ),
    facets(
      Array.from({ length: CELLS }, (_, i): Vec[] =>
        (
          [
            [cellX(i) + 0.03, TOP],
            [cellX(i + 1) - 0.03, TOP],
            [cellX(i + 1) - 0.03, TOP - DEPTH + 0.02],
            [cellX(i) + 0.03, TOP - DEPTH + 0.02],
          ] as Vec[]
        ).map(at),
      ),
      "#e58f8d",
      { key: "cells" },
    ),
    facets(
      Array.from({ length: CELLS }, (_, i): Vec[] =>
        oval(at([cellX(i + 0.5), TOP - 0.74]), 0.15, 0.2, 18),
      ),
      "#b9525d",
      { key: "nuclei" },
    ),
    strokes(
      [FIBER, ...ENDINGS].map((l) => l.map(at)),
      HUE.nerveLine,
      0.13,
      {
        key: "nerveSheath",
      },
    ),
    strokes(
      [FIBER, ...ENDINGS].map((l) => l.map(at)),
      HUE.nerve,
      0.08,
      {
        key: "nerveWire",
      },
    ),
    ...shown("signal", pulse, () => [
      specks(
        [0, 0.24, 0.48].map((k) =>
          at(stretch(path0, 0, clamp(go - k, 0.01, 1)).at(-1)!),
        ),
        "#ffffff",
        0.095,
        { key: "pulses" },
      ),
    ]),
    ...(clean
      ? []
      : [
          group({ key: "grains" }, [
            facets(
              GRAINS.map(([x, y, r, a], k) =>
                putAll(
                  Array.from({ length: 7 }, (_, i): Vec => {
                    const t = (i / 7) * 2 * Math.PI;
                    const q = r * (0.78 + 0.4 * hashed(i, 31 + k));
                    return [q * libm.cos(t), q * libm.sin(t)];
                  }),
                  at([x, y]),
                  a,
                ),
              ),
              HUE.dust,
              { key: "grain" },
            ),
          ]),
          word("dustName", "dust", at([0, 0.94]), 0.28, "center", HUE.ink),
        ]),
    word("nerveName", "nerve", at([0, -1.78]), 0.28, "center", HUE.ink),
  ];
};

/** The vocal folds as a doctor sees them from above, the front of the neck at the top. */
const foldsClose = (c: number): Element[] => {
  const at = (p: Vec): Vec => put(p, LENS, 0);
  const wide = 0.04 + 0.62 * throatAt(c);
  const side = (s: 1 | -1, out: number): Vec[] =>
    through([
      [s * 0.03, 1.12],
      [s * (0.42 * wide + 0.4 * out), 0.2],
      [s * (wide + 0.5 * out), -0.86],
      [s * (0.62 * wide + 0.34 * out), -1.16],
    ]);
  const gap = [...side(1, 0), ...side(-1, 0).toReversed()];
  const band = (s: 1 | -1): Vec[] => [
    ...side(s, 0),
    ...side(s, 1).toReversed(),
  ];
  return [
    facets([ROUND], "#d9777c", { key: "around" }),
    facets([oval(at([0, -0.05]), 1.45, 1.5, 48)], "#c25f66", { key: "rim" }),
    facets([gap.map(at)], "#4a1f28", { key: "opening" }),
    facets([band(1).map(at), band(-1).map(at)], "#f6dcd2", { key: "bands" }),
    facets(
      [
        oval(at([0.34 + 0.55 * wide, -1.13]), 0.34, 0.24, 24, 0.35),
        oval(at([-0.34 - 0.55 * wide, -1.13]), 0.34, 0.24, 24, -0.35),
      ],
      "#e79a97",
      { key: "backs" },
    ),
    facets(
      [
        through(
          [
            [-1.15, 1.32],
            [-0.6, 1.72],
            [0, 1.82],
            [0.6, 1.72],
            [1.15, 1.32],
            [0.5, 1.2],
            [0, 1.12],
            [-0.5, 1.2],
          ],
          6,
          true,
        ).map(at),
      ],
      "#eba9a2",
      { key: "lid" },
    ),
  ];
};
/** Lines from a ring round a place in the head to the close-up's sides. */
const pointed = (at: Vec, r: number): Element[] => {
  const [dx, dy] = [LENS[0] - at[0], LENS[1] - at[1]];
  const d = Math.hypot(dx, dy);
  const turn = libm.atan2(dy, dx);
  const lean = libm.acos((WIDE - r) / d);
  const ends = ([1, -1] as const).map((s): Vec[] => {
    const a = turn + s * (Math.PI - lean);
    const [co, si] = [-libm.cos(a), -libm.sin(a)];
    return [
      [at[0] - r * co * -1, at[1] - r * si * -1],
      [LENS[0] + WIDE * co, LENS[1] + WIDE * si],
    ];
  });
  return [
    strokes(
      [[...oval(at, r, r, 28), oval(at, r, r, 28)[0]!], ...ends],
      RIM,
      0.03,
      {
        key: "lines",
      },
    ),
  ];
};
const close = (c: number): Element[] => {
  const h = head(c);
  const circle = [...ROUND, ROUND[0]!];
  const one = (
    key: string,
    u: number,
    at: Vec,
    r: number,
    els: () => Element[],
    said: string,
  ): Element[] =>
    shown(key, u, () => [
      ...pointed(at, r),
      group({ key: "inside", clip: curve(ROUND, true) }, els()),
      strokes([circle], RIM, 0.07, { key: "round" }),
      word("said", said, [LENS[0], LENS[1] - WIDE - 0.42], 0.28),
    ]);
  return [
    ...one(
      "closeLining",
      liningIn(c),
      h([1.2, 0.2]),
      0.2,
      () => liningClose(c),
      "the nose's lining, close up",
    ),
    ...one(
      "closeFolds",
      foldsIn(c),
      h(FOLD),
      0.3,
      () => foldsClose(c),
      "the vocal folds, seen from above",
    ),
  ];
};

// ----- The words ----------------------------------------------------------------------------------------------

const SAID: readonly (readonly [string, string])[] = [
  ["dust tickles", "the lining of the nose"],
  ["a nerve carries the tickle", "to the brainstem"],
  ["the brainstem answers:", "a deep breath in"],
  ["the throat shuts, the chest squeezes,", "and pressure builds"],
  ["the throat opens, and air bursts out", "through the nose and mouth"],
  ["the dust is out,", "and breathing goes on"],
];

const written = (c: number): Element[] => {
  // The burst starts soon after 3, and is said as soon as it is seen.
  const said = SAID[c > 3.06 && c < 4 ? 4 : Math.floor(c + 0.5)]!;
  const [h, b] = [head(c), chest(c)];
  const left = -4.95;
  const name = (
    key: string,
    text: readonly string[],
    y: number,
    to: Vec,
    side: 1 | -1 = -1,
    x = side < 0 ? left : 0.35,
  ): Element =>
    group({ key }, [
      strokes([[[x - 0.08 * side, y + 0.08], to]], AXIS, 0.03, {
        key: "leader",
      }),
      ...text.map((t, i) =>
        word(
          `line${i}`,
          t,
          [x, y - 0.32 * i],
          0.28,
          side < 0 ? "right" : "left",
        ),
      ),
    ]);
  return [
    word("title", said[0], [0.35, 3.5], 0.36, "left"),
    word("titleToo", said[1], [0.35, 3.06], 0.36, "left"),
    name("stemSaid", ["brainstem"], 1.75, h([-0.58, 0.3])),
    name("throatSaid", ["vocal folds"], -0.2, h([-0.36, -1.72])),
    name("lungSaid", ["lung"], -1.9, b([-1.72, -3.86])),
    name("domeSaid", ["diaphragm"], -3.18, b(domeOf(c)[4]!)),
    ...shown(
      "speedSaid",
      eased(c, 3.75, 3.95) * (1 - eased(c, 4.1, 4.4)),
      () => [
        word(
          "speed",
          "air measured at up to about 16 meters",
          [0.35, -2.82],
          0.28,
          "left",
        ),
        word(
          "speedToo",
          "a second, or 36 miles an hour",
          [0.35, -3.14],
          0.28,
          "left",
        ),
      ],
    ),
  ];
};

export interface SneezeBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}

const SOLID = ["body", "head"];
const INKED = ["cerebrum", "stem", "lung", "tongue"];
export const drawSneeze = (b: SneezeBuild): Element[] => [
  group(
    { key: "sneeze", trueColor: true, scaleWidth: true },
    lined(drawing(b.course), b.outline, SOLID, INKED),
  ),
];
export const SNEEZE_BOUNDS: readonly [number, number, number, number] = [
  -7, -3.38, 7, 3.95,
];

/** Where a label for each part ends. */
export function sneezeAnchors(b: SneezeBuild): Record<string, Vec> {
  const c = b.course;
  const here = drawnKeys(drawSneeze(b));
  const [h, j, w] = [head(c), jaw(c), chest(c)];
  const every: Record<string, Vec> = {
    nose: h([0.6, 0.095]),
    lining: h([0.86, 0.69]),
    dust: h(DUST[4]!),
    nerve: h([0.56, 0.665]),
    brainstem: h([-0.36, 0.76]),
    brain: h([0, 1.6]),
    mouth: j([0.6, -0.8]),
    softPalate: h([0.05, -0.42]),
    vocalFolds: h([-0.4, -1.66]),
    airway: h([-0.22, -0.6]),
    breathNerve: w([-1.2, -3.6]),
    lungs: w([-1.5, -3.8]),
    diaphragm: w([-0.75, floorAt(c)]),
    eye: h([1.1, 0.84 + lidAt(c)]),
  };
  return Object.fromEntries(Object.entries(every).filter(([k]) => here.has(k)));
}

/** When each part that comes and goes is drawn. */
const WHEN: Readonly<Record<string, string>> = {
  dust: 'is on the lining to "course" 3, before the burst',
  nerve: 'is drawn at "course" 1 and 2, as it carries the signal',
  breathNerve: 'is drawn at "course" 2 and 3, the breath and the squeeze',
  breathIn: 'is drawn at "course" 2, the deep breath',
  squeeze: 'is drawn at "course" 3, the throat shut',
  burst: 'is drawn at "course" 4',
  closeLining: 'is drawn at "course" 0, 1 and 5',
  closeFolds: 'is drawn at "course" 2 and 3',
};
const props = z.object({
  asset: z.string().optional(),
  course: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): SneezeBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, dust on the nose's lining, to ${LAST}, the nose cleared, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const Sneeze = component({
  describe:
    "Why we sneeze, in a child's head and chest from the side: dust on the lining of the nose, the nerve's signal to the brainstem, a deep breath, the throat shut, and the burst out through nose and mouth.",
  props,
  presets: "asset",
  render: (p: Props) => drawSneeze(buildOf(p)),
  anchors: (p: Props) => sneezeAnchors(buildOf(p)),
  bounds: () => SNEEZE_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawSneeze({ course: p.course }));
    return Object.fromEntries(
      Object.entries(WHEN).filter(([k]) => !here.has(k)),
    );
  },
});
