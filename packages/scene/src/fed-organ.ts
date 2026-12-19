/**
 * What a clogged artery feeds, small beside it (atherosclerosis.ts): the
 * heart from the front with its coronary arteries, or the brain from the
 * left with one carotid artery coming up to it, the artery drawn large
 * ringed on it. What is past a block is drawn short of blood, or dying.
 *
 * The heart goes on beating while a part of it dies, all but that part,
 * since a heart attack is no stopping of the heart.
 */

import {
  TAU,
  darker,
  facets,
  mid,
  soft,
  spoke,
  stretch,
  strokes,
} from "./cell-geom.ts";
import { HUES as CLOT } from "./clot.ts";
import type { Element } from "./draw.ts";
import { mix } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { through } from "./plant-geom.ts";
import { along } from "./photosynthesis.ts";

export const ORGANS = ["heart", "brain"] as const;
export type Organ = (typeof ORGANS)[number];

export const HUES = {
  heart: "#c9706a",
  atrium: "#b4636b",
  aorta: "#d9534f",
  fromLungs: "#7f8fc4",
  brain: "#e3bfb6",
  cerebellum: "#cfa39c",
  stem: "#e9cfae",
  artery: CLOT.red,
  short: "#b59ab4",
  dying: "#574553",
  ring: "#23262c",
  halo: "#fffaf0",
} as const;

export interface FedBuild {
  readonly organ: Organ;
  /** The middle of it, and how tall it is. */
  readonly at: Vec;
  readonly tall: number;
  /** How far through a beat the heart is squeezed, 0 to 1. */
  readonly squeeze: number;
  /** How short of blood the part past the plaque is, and how much has died. */
  readonly short: number;
  readonly dying: number;
  /** How far a piece of clot has gone from the plaque to where it sticks. */
  readonly piece?: number | undefined;
  /** Whether blood gets past the plaque, or past the piece. */
  readonly flows: boolean;
}

export interface Fed {
  readonly organ: Element[];
  readonly arteries: Element[];
  readonly short: Element[];
  readonly dying: Element[];
  readonly piece: Element[];
  readonly ring: Element[];
  readonly anchors: {
    readonly organ: Vec;
    readonly arteries: Vec;
    readonly area: Vec;
    readonly piece: Vec;
    readonly ring: Vec;
  };
}

// ----- The heart, 2.2 tall, its tip to the right as it is on the left of the body ----------

const VENTRICLES: readonly Vec[] = [
  [-0.6, 0.12],
  [-0.62, -0.28],
  [-0.4, -0.62],
  [0, -0.88],
  [0.42, -1.06],
  [0.68, -1.06],
  [0.88, -0.8],
  [0.96, -0.32],
  [0.82, 0.14],
  [0.5, 0.36],
  [0.05, 0.4],
  [-0.35, 0.36],
];
const RIGHT_ATRIUM: readonly Vec[] = [
  [-0.42, 0.52],
  [-0.78, 0.42],
  [-0.92, 0.1],
  [-0.82, -0.26],
  [-0.56, -0.32],
  [-0.4, 0.05],
];
const LEFT_ATRIUM: readonly Vec[] = [
  [0.42, 0.5],
  [0.72, 0.5],
  [0.86, 0.3],
  [0.74, 0.14],
  [0.46, 0.24],
];
const AORTA: readonly Vec[] = [
  [-0.04, 0.3],
  [-0.12, 0.68],
  [0.02, 0.96],
  [0.3, 1.0],
  [0.5, 0.82],
  [0.54, 0.6],
];
const TO_LUNGS: readonly Vec[] = [
  [0.22, 0.28],
  [0.24, 0.52],
  [0.1, 0.72],
  [-0.22, 0.78],
];
const FROM_BODY: readonly Vec[] = [
  [-0.6, 0.3],
  [-0.56, 1.02],
];
/** Down the front between the two ventricles, the artery most often blocked. */
const DESCENDING: readonly Vec[] = [
  [0.1, 0.44],
  [0.26, 0.26],
  [0.34, 0],
  [0.38, -0.34],
  [0.48, -0.7],
  [0.62, -0.98],
];
const HEART_BRANCHES: readonly (readonly Vec[])[] = [
  [
    [0.36, -0.16],
    [0.58, -0.3],
    [0.76, -0.56],
  ],
  [
    [0.42, -0.5],
    [0.62, -0.64],
    [0.74, -0.84],
  ],
  [
    [0.37, -0.28],
    [0.2, -0.44],
    [0.12, -0.6],
  ],
  [
    [0.46, -0.62],
    [0.32, -0.76],
    [0.26, -0.88],
  ],
];
const HEART_OTHERS: readonly (readonly Vec[])[] = [
  [
    [0.2, 0.34],
    [0.48, 0.32],
    [0.7, 0.2],
    [0.82, -0.02],
  ],
  [
    [-0.1, 0.42],
    [-0.36, 0.24],
    [-0.52, -0.1],
    [-0.46, -0.46],
    [-0.14, -0.72],
  ],
  [
    [-0.5, -0.3],
    [-0.28, -0.4],
    [-0.1, -0.5],
  ],
];
const HEART_AREA: readonly Vec[] = [
  [0.34, -0.1],
  [0.6, -0.16],
  [0.82, -0.4],
  [0.86, -0.76],
  [0.68, -1.02],
  [0.42, -1.02],
  [0.16, -0.84],
  [0.08, -0.56],
  [0.2, -0.3],
];
/** Where along the artery the plaque is, 0 to 1. */
const HEART_PLAQUE = 0.36;

// ----- The brain, 2.2 tall with the neck's artery, seen from the left --------------------------

const CEREBRUM: readonly Vec[] = [
  [-1.02, 0.16],
  [-0.94, 0.62],
  [-0.56, 0.96],
  [0, 1.08],
  [0.54, 0.98],
  [0.94, 0.66],
  [1.08, 0.22],
  [0.94, -0.12],
  [0.5, -0.2],
  [0.14, -0.32],
  [-0.3, -0.36],
  [-0.56, -0.22],
  [-0.62, -0.04],
  [-0.9, -0.06],
];
const CEREBELLUM: readonly Vec[] = [
  [0.36, -0.2],
  [0.78, -0.16],
  [0.96, -0.3],
  [0.8, -0.56],
  [0.46, -0.6],
  [0.28, -0.42],
];
const STEM: readonly Vec[] = [
  [0.08, -0.26],
  [0.36, -0.22],
  [0.4, -0.6],
  [0.44, -1.08],
  [0.24, -1.08],
  [0.16, -0.6],
];
const FOLDS: readonly (readonly Vec[])[] = [
  [
    [-0.56, -0.02],
    [-0.2, 0.12],
    [0.2, 0.26],
    [0.5, 0.36],
  ],
  [
    [0.02, 1.02],
    [-0.02, 0.72],
    [-0.14, 0.42],
  ],
  [
    [-0.5, 0.9],
    [-0.46, 0.62],
    [-0.62, 0.4],
  ],
  [
    [0.44, 0.96],
    [0.36, 0.72],
    [0.52, 0.52],
  ],
  [
    [0.9, 0.62],
    [0.72, 0.44],
    [0.76, 0.2],
  ],
  [
    [-0.3, -0.14],
    [0.08, -0.06],
    [0.46, 0.04],
  ],
];
/** Up the neck and into the groove between the lobes. */
const CAROTID: readonly Vec[] = [
  [-0.12, -1.12],
  [-0.14, -0.8],
  [-0.06, -0.52],
  [-0.22, -0.28],
  [-0.4, -0.06],
  [-0.14, 0.12],
  [0.12, 0.24],
];
const BRAIN_BRANCHES: readonly (readonly Vec[])[] = [
  [
    [0.12, 0.24],
    [0.26, 0.5],
    [0.2, 0.8],
  ],
  [
    [0.12, 0.24],
    [0.44, 0.44],
    [0.62, 0.72],
  ],
  [
    [0.12, 0.24],
    [0.46, 0.26],
    [0.8, 0.36],
  ],
];
const BRAIN_OTHERS: readonly (readonly Vec[])[] = [
  [
    [-0.4, -0.06],
    [-0.66, 0.2],
    [-0.72, 0.5],
  ],
  [
    [-0.26, 0.04],
    [-0.36, 0.36],
    [-0.24, 0.72],
  ],
  [
    [-0.28, -0.2],
    [-0.02, -0.16],
    [0.3, -0.08],
  ],
];
const BRAIN_AREA: readonly Vec[] = [
  [0.08, 0.28],
  [0.08, 0.66],
  [0.2, 0.92],
  [0.52, 0.86],
  [0.82, 0.64],
  [0.94, 0.36],
  [0.74, 0.2],
  [0.4, 0.18],
];
const BRAIN_PLAQUE = 0.1;

export function drawFed(b: FedBuild): Fed {
  const heart = b.organ === "heart";
  const k = b.tall / 2.2;
  const area = heart ? HEART_AREA : BRAIN_AREA;
  const middle = area.reduce<Vec>(
    (s, p) => [s[0] + p[0] / area.length, s[1] + p[1] / area.length],
    [0, 0],
  );
  // A beat draws the walls in, but for what has died, which lies still.
  const to = ([x, y]: Vec): Vec => {
    const near = Math.max(
      0,
      1 - Math.hypot(x - middle[0], y - middle[1]) / 0.75,
    );
    const still = 1 - b.dying * near;
    const pull = heart && y < 0.5 ? 0.07 * b.squeeze * still : 0;
    return [
      b.at[0] + k * (x + pull * (0.1 - x)),
      b.at[1] + k * (y + pull * (0.35 - y)),
    ];
  };
  const all = (pts: readonly Vec[]): Vec[] => pts.map(to);
  const line = (pts: readonly Vec[]): Vec[] => through(all(pts), 6);
  const trunk = heart ? DESCENDING : CAROTID;
  const plaque = heart ? HEART_PLAQUE : BRAIN_PLAQUE;
  const past = stretch(trunk, plaque, 1);
  const site = along(trunk, plaque);
  const branches = heart ? HEART_BRANCHES : BRAIN_BRANCHES;
  const others = heart ? HEART_OTHERS : BRAIN_OTHERS;
  const starved = b.flows ? 0 : 1;
  const empty = mix(HUES.artery, HUES.dying, 0.62);
  const wide = (w: number): number => w * k;
  // The neck's artery is open past the plaque: the piece blocks a branch.
  const after = heart && starved === 1 ? empty : HUES.artery;
  const tips = starved === 1 ? empty : HUES.artery;
  const went = b.piece ?? 0;
  const pieceAt = to(along(past, went));
  const round = Array.from({ length: 33 }, (_, i) =>
    spoke(to(site), 0.12 * k, (i / 32) * TAU),
  );
  return {
    organ: heart
      ? [
          strokes([line(FROM_BODY)], HUES.fromLungs, wide(0.2), {
            key: "vein",
          }),
          strokes([line(TO_LUNGS)], HUES.fromLungs, wide(0.24), {
            key: "toLungs",
          }),
          soft([all(RIGHT_ATRIUM)], HUES.atrium, { key: "rightAtrium" }),
          soft([all(LEFT_ATRIUM)], HUES.atrium, { key: "leftAtrium" }),
          soft([all(VENTRICLES)], HUES.heart, { key: "body" }),
          strokes([line(AORTA)], HUES.aorta, wide(0.24), { key: "aorta" }),
        ]
      : [
          facets([all(STEM)], HUES.stem, { key: "stem" }),
          soft([all(CEREBELLUM)], HUES.cerebellum, { key: "cerebellum" }),
          soft([all(CEREBRUM)], HUES.brain, { key: "body" }),
          strokes(FOLDS.map(line), darker(HUES.brain, 0.1), wide(0.028), {
            key: "folds",
          }),
        ],
    short:
      b.short < 0.02
        ? []
        : [
            soft([all(area)], mix(HUES.heart, HUES.short, b.short), {
              key: "area",
            }),
          ],
    dying:
      b.dying < 0.02
        ? []
        : [
            soft(
              [all(area.map((p) => mid(middle, p, 0.35 + 0.65 * b.dying)))],
              mix(
                heart ? HUES.heart : HUES.brain,
                HUES.dying,
                0.35 + 0.5 * b.dying,
              ),
              { key: "area" },
            ),
          ],
    arteries: [
      strokes(others.map(line), HUES.artery, wide(0.04), { key: "others" }),
      strokes(branches.map(line), tips, wide(0.036), { key: "branches" }),
      strokes([line(past)], after, wide(0.062), { key: "past" }),
      strokes([line(stretch(trunk, 0, plaque))], HUES.artery, wide(0.066), {
        key: "before",
      }),
    ],
    piece:
      b.piece === undefined
        ? []
        : [
            soft(
              [
                Array.from({ length: 8 }, (_, i) =>
                  spoke(
                    pieceAt,
                    (i % 2 === 0 ? 0.085 : 0.062) * k,
                    (i / 8) * TAU,
                  ),
                ),
              ],
              CLOT.platelet,
              { key: "clot" },
            ),
          ],
    // Light under dark, so that it shows on either background.
    ring: [
      strokes([round], HUES.halo, wide(0.07), { key: "halo" }),
      strokes([round], HUES.ring, wide(0.028), { key: "here" }),
    ],
    anchors: {
      organ: to(heart ? [-0.25, -0.35] : [-0.6, 0.62]),
      arteries: to(heart ? [-0.52, -0.1] : along(CAROTID, 0.3)),
      area: to(middle),
      piece: pieceAt,
      ring: to(site),
    },
  };
}
