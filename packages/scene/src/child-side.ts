/**
 * A child's head and chest from the side, facing right, with the way of
 * the air, the brain, the lungs and the diaphragm showing in them, drawn
 * from a pose; the squeeze of the chest and a burst of air out of it; and
 * the close-ups of the vocal folds and of the airway's lining. What the
 * child does is drawn with them: a sneeze (sneeze.ts), a hiccup
 * (hiccup.ts).
 *
 * Where the parts lie is taken from the library's own head cut down the
 * middle (throat_inside, brain_inside, nose_inside), drawn with a child's
 * proportions. How far each part moves is judged.
 */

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
import { AXIS, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { eased } from "./photosynthesis.ts";
import { hashed, lined as curve, oval, through } from "./plant-geom.ts";

/** How the body is held: each but the head's tip counts from 0. */
export interface Pose {
  /** How full of air the lungs are: 0 at rest, 1 after a deep breath. */
  readonly air: number;
  /** How large the chest is, on the same scale, so less than "air" is a squeeze. */
  readonly chest: number;
  /** How far the throat is open at the vocal folds: 1 wide, 0 shut. */
  readonly throat: number;
  /** How far the mouth is open. */
  readonly jaw: number;
  /** How far the head is tipped, in radians: back is more than 0. */
  readonly tip: number;
  /** How far the eye is shut. */
  readonly shut: number;
}

/** A value for each count, eased from one to the next. */
export const steps =
  (at: readonly number[]) =>
  (c: number): number => {
    const i = Math.min(Math.floor(c), at.length - 2);
    return lerp(at[i]!, at[i + 1]!, eased(c - i, 0, 1));
  };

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
export const shown = (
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
export const shape = (
  loops: readonly (readonly Vec[])[],
  fill: string,
  extra: Record<string, unknown>,
): Element =>
  path(
    loops.flatMap((l) => [...curve(leftward(l), true)]),
    { fill, stroke: null, ...extra },
  );
/** Small round marks, all of one size. */
export const specks = (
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
export const head =
  (pose: Pose) =>
  ([x, y]: Vec): Vec => {
    const t = pose.tip * ramp(y, -2.3, -1.2);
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
export const jaw =
  (pose: Pose) =>
  (p: Vec): Vec => {
    const t = -0.3 * pose.jaw;
    const [co, si] = [libm.cos(t), libm.sin(t)];
    const [dx, dy] = [p[0] - HINGE[0], p[1] - HINGE[1]];
    return head(pose)([
      HINGE[0] + dx * co - dy * si,
      HINGE[1] + dx * si + dy * co,
    ]);
  };
/** A point of the chest: its front goes out as it fills. */
export const chest =
  (pose: Pose) =>
  ([x, y]: Vec): Vec =>
    put(
      [x + 0.3 * pose.chest * ramp(x, -1.4, 0.8) * ramp(-y, 2.3, 3.4), y],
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
const faceOf = (pose: Pose): Vec[] =>
  through(
    [
      ...THROAT.map(head(pose)),
      ...CHIN.map(jaw(pose)),
      ...NOSE.map(head(pose)),
      ...SKULL.map(head(pose)),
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
export const ARRIVES: Vec = [-0.42, 0.42];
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
/** From the brainstem down to the muscle under the lungs. */
export const orderOf = (pose: Pose): Vec[] =>
  through([
    [-0.72, -0.3],
    [-0.84, -1.0],
    [-0.86, -1.6],
    [-0.78, -2.3],
    [-1.1, -3.0],
    [-1.25, -3.9],
    [-0.98, floorAt(pose)],
  ]);

/** The nerve that carries an order from the brainstem to the diaphragm. */
export const breathNerve = (pose: Pose): Element[] => {
  const [h, b] = [head(pose), chest(pose)];
  const line = orderOf(pose).map((p) => (p[1] < -2.3 ? b(p) : h(p)));
  return [
    strokes([line], HUE.nerveLine, 0.085, { key: "sheath" }),
    strokes([line], HUE.nerve, 0.05, { key: "wire" }),
  ];
};

/** How far down the middle of the muscle under the lungs lies. */
export const floorAt = (pose: Pose): number => -4.55 - 0.42 * pose.chest;
export const domeOf = (pose: Pose): Vec[] =>
  through(
    [
      [-2.12, -5.12],
      [-1.75, lerp(floorAt(pose), -5.12, 0.35)],
      [-0.75, floorAt(pose)],
      [0.35, lerp(floorAt(pose), -5.12, 0.3)],
      [0.86, -5.12],
    ],
    8,
  );
/** The lung's outline, its floor on the muscle under it. */
export const lungOf = (pose: Pose): Vec[] => {
  const up = domeOf(pose).map(([x, y]): Vec => [
    lerp(x, -0.65, 0.07),
    y + 0.05,
  ]);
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
const seat = (pose: Pose, [u, v]: Vec): Vec => {
  const low = floorAt(pose) + 0.35;
  const y = lerp(low, -3.15, v);
  const wide = Math.sqrt(
    clamp(1 - (((v - 0.2) / 1.05) * (v - 0.2) * 0.9) / 1.05),
  );
  return chest(pose)([lerp(-0.62 - 1.2 * wide, -0.62 + 1.22 * wide, u), y]);
};
/** The way in, from before the nose to the lungs. */
export const wayIn = (pose: Pose): Vec[] =>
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
    ).map(head(pose)),
    ...PIPE.slice(1).map(chest(pose)),
  ]);

// ----- The drawing --------------------------------------------------------------------------------------------

/** The brain, the spinal cord and the brainstem. */
const thinking = (pose: Pose, lit: number): Element[] => {
  const [h, b] = [head(pose), chest(pose)];
  return [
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
  ];
};

/**
 * The head and the chest, from the shirt to the vocal folds. "lit" is how
 * brightly the brainstem shines as it answers. "plain" leaves out the
 * brain and its nerves and the vocal folds, for a drawing that is about
 * the chest, and the diaphragm and the lungs' air, which it draws itself.
 */
export const childSide = (
  pose: Pose,
  lit: number,
  plain = false,
): Element[] => {
  const [h, j, b] = [head(pose), jaw(pose), chest(pose)];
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
  const lung = lungOf(pose).map(b);
  const dome = domeOf(pose).map(b);
  const fill = clamp(pose.air, 0, 1);
  return [
    group({ key: "body" }, [
      shape([through(BODY, 8, true).map(b)], HUE.shirt, { key: "shirt" }),
    ]),
    group({ key: "head" }, [
      shape([faceOf(pose)], HUE.skin, { key: "face" }),
      shape([through(HAIR, 8, true).map(h)], HUE.hair, { key: "hair" }),
    ]),
    ...(plain ? [] : thinking(pose, lit)),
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
    eye(pose),
    group({ key: "lungs" }, [
      shape([lung], HUE.lung, { key: "lung" }),
      strokes([...BRANCHES.map((l) => through(l).map(b))], HUE.tube, 0.1, {
        key: "tubes",
      }),
      strokes(
        [through([[-0.3, -2.5], ...PIPE.slice(3)]).map(b)],
        HUE.tube,
        0.22,
        {
          key: "windpipe",
        },
      ),
      ...(plain
        ? []
        : [
            specks(
              SEATS.slice(0, RESTING).map((s) => seat(pose, s)),
              HUE.gas,
              0.055,
              { key: "air" },
            ),
          ]),
      ...shown("breath", plain ? 0 : fill, () => [
        specks(
          SEATS.slice(RESTING).map((s) => seat(pose, s)),
          HUE.gas,
          0.055,
          { key: "air" },
        ),
      ]),
    ]),
    ...(plain
      ? []
      : [
          strokes([dome], HUE.muscle, 0.13, { key: "diaphragm" }),
          group({ key: "vocalFolds" }, foldsOf(pose)),
        ]),
  ];
};

/** The two folds across the windpipe's top: apart to breathe, together to hold the air in. */
export const FOLD: Vec = [-0.155, -1.72];
const foldsOf = (pose: Pose): Element[] => {
  const h = head(pose);
  const gap = 0.17 * pose.throat;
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
export const lidAt = (pose: Pose): number => 0.19 - 0.25 * pose.shut;
const eye = (pose: Pose): Element => {
  const h = head(pose);
  const shut = pose.shut;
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
            {
              key: "iris",
            },
          ),
        ]
      : []),
    strokes(
      [
        through(
          (
            [
              [-0.18, 0.13 * (1 - shut) - 0.01],
              [0, lidAt(pose)],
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

// ----- What the chest does, and what comes of it ---------------------------------------------------------------

const lengthOf = (l: readonly Vec[]): number =>
  l.reduce((sum, p, i) => sum + (i === 0 ? 0 : dist(l[i - 1]!, p)), 0);
/** Arrows along lines, a head at each one's end. */
export const arrows = (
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
export const squeezeOf = (pose: Pose): Vec[][] => {
  const b = chest(pose);
  const f = floorAt(pose);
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

/** Air that bursts out of the mouth or the nose. */
export interface Jet {
  readonly from: "mouth" | "nose";
  /** Which way it goes, in radians, and how far to each side it spreads. */
  readonly way: number;
  readonly wide: number;
  /** How many droplets are in it. */
  readonly many: number;
  /** What sets its billows and its droplets' seats apart from another jet's. */
  readonly seed: number;
}
/** Where a jet leaves the face. */
export const sourceOf = (pose: Pose, from: Jet["from"]): Vec => {
  if (from === "nose") {
    return head(pose)([1.72, -0.17]);
  }
  const [a, b] = [head(pose)([1.5, -0.6]), jaw(pose)([1.46, -0.7])];
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
};

/**
 * A burst, gone as far as `reach`: a cloud, its core and its droplets.
 * "carried" draws what else goes with it, each thing at a seat of its own.
 */
export const jetOut = (
  pose: Pose,
  jet: Jet,
  reach: number,
  carried: (seat: (i: number) => Vec) => Element[],
): Element => {
  const from = sourceOf(pose, jet.from);
  const turn = jet.way + 0.6 * pose.tip + 0.08;
  /** A cloud with a soft, billowed front, `w` to each side. */
  const cone = (w: number, r: number): Vec[] => {
    const at = (out: number, a: number): Vec => [
      out * libm.cos(a * w),
      out * libm.sin(a * w),
    ];
    const front = Array.from({ length: 23 }, (_, i): Vec => {
      const a = -1 + (2 * i) / 22;
      const billow =
        0.03 * (1 - a * a) * libm.cos(a * w * 11 * Math.PI + jet.seed);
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
    const far =
      0.1 + 0.76 * Math.sqrt(((i + 0.5) * 0.7549 + 0.21 * jet.seed) % 1);
    const a = jet.wide * 1.66 * ((((i + 0.5) * 0.5698) % 1) - 0.5);
    return put(
      [far * reach * libm.cos(a), far * reach * libm.sin(a)],
      from,
      turn,
    );
  };
  return group({ key: jet.from === "mouth" ? "fromMouth" : "fromNose" }, [
    group({ key: "puff", opacity: 0.32 }, [
      shape([cone(jet.wide, reach)], HUE.drop, { key: "wide" }),
    ]),
    group({ key: "core", opacity: 0.5 }, [
      shape([cone(jet.wide * 0.5, reach * 0.62)], HUE.drop, { key: "narrow" }),
    ]),
    specks(
      Array.from({ length: jet.many }, (_, i) => spot(i)),
      HUE.gas,
      0.05,
      { key: "droplets" },
    ),
    ...carried(spot),
  ]);
};

// ----- Close up ------------------------------------------------------------------------------------------------

/** The round close-up beside the head. */
const LENS: Vec = [3.75, -0.35];
const WIDE = 2.05;
const ROUND = oval(LENS, WIDE, WIDE, 72);
const RIM = "#64757f";

/** The vocal folds as a doctor sees them from above, the front of the neck at the top. */
export const foldsClose = (pose: Pose): Element[] => {
  const at = (p: Vec): Vec => put(p, LENS, 0);
  const wide = 0.04 + 0.62 * pose.throat;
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
const CELLS = 7;
const TOP = -0.1;
const DEPTH = 1.15;
const cellX = (i: number): number => -2.3 + (4.6 * i) / CELLS;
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
/**
 * The airway's lining close up: mucus on cilia, the cells that carry them
 * and a nerve's endings between. "pulse" is how much of the signal is
 * seen and "go" how far it has gone; "over" is what lies on the lining,
 * at places in the close-up's own units.
 */
export const liningClose = (
  pulse: number,
  go: number,
  over: (at: (p: Vec) => Vec) => Element[],
): Element[] => {
  const at = (p: Vec): Vec => put(p, LENS, 0);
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
    ...over(at),
    word("nerveName", "nerve", at([0, -1.78]), 0.28, "center", HUE.ink),
  ];
};

/** A small rough grain, turned by "turn"; "seed" sets its shape. */
export const pebble = (at: Vec, r: number, turn: number, seed: number): Vec[] =>
  putAll(
    Array.from({ length: 7 }, (_, i): Vec => {
      const t = (i / 7) * 2 * Math.PI;
      const q = r * (0.78 + 0.4 * hashed(i, seed));
      return [q * libm.cos(t), q * libm.sin(t)];
    }),
    at,
    turn,
  );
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
/** A place in the head seen close up, in the round beside it, and what it is. */
export const closeUp = (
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
    strokes([[...ROUND, ROUND[0]!]], RIM, 0.07, { key: "round" }),
    word("said", said, [LENS[0], LENS[1] - WIDE - 0.42], 0.28),
  ]);

// ----- The words ----------------------------------------------------------------------------------------------

/** What happens, in two lines over the close-up. */
export const titled = (said: readonly [string, string]): Element[] => [
  word("title", said[0], [0.35, 3.5], 0.36, "left"),
  word("titleToo", said[1], [0.35, 3.06], 0.36, "left"),
];
const LEFT = -4.95;
/** A part's name, left of the head, with a line to the part. */
export const partSaid = (
  key: string,
  text: string,
  y: number,
  to: Vec,
): Element =>
  group({ key }, [
    strokes([[[LEFT + 0.08, y + 0.08], to]], AXIS, 0.03, { key: "leader" }),
    word("line0", text, [LEFT, y], 0.28, "right"),
  ]);
/** The names of the parts that every one of these drawings names. */
export const partsSaid = (pose: Pose): Element[] => {
  const [h, b] = [head(pose), chest(pose)];
  return [
    partSaid("stemSaid", "brainstem", 1.75, h([-0.58, 0.3])),
    partSaid("throatSaid", "vocal folds", -0.2, h([-0.36, -1.72])),
    partSaid("lungSaid", "lung", -1.9, b([-1.72, -3.86])),
    partSaid("domeSaid", "diaphragm", -3.18, b(domeOf(pose)[4]!)),
  ];
};
