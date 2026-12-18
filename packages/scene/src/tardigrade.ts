/**
 * Tardigrade: a water bear, from the side and seen through, as it is
 * under a microscope (notebooks/assets.md, "a water bear, and how it
 * dries"). A short soft body on four pairs of stubs, with its gut, its
 * brain and its eggs in it.
 *
 * `walk` counts steps. `dry` takes it from the water, 0, to the tun it
 * becomes as its water goes, 1, and back again, for what dries it out is
 * undone by wetting it: it shortens, its legs and the skin between its
 * segments fold in, and it stops. Everything in it is placed by how far
 * along and how far up the body it is, so all of it goes as the body goes.
 */

import { mirrored } from "./anatomy.ts";
import { lined, part } from "./cell-draw.ts";
import {
  darker,
  dots,
  facets,
  hoops,
  inside,
  lighter,
  mid,
  putAll,
  ramp,
  ribbon,
  rings,
  roundOutline,
  soft,
  strokes,
} from "./cell-geom.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, wrap } from "./kit.ts";
import * as libm from "./libm.ts";
import { hashed } from "./plant-geom.ts";
import { turning } from "./posing.ts";
import { drawnKeys } from "./unseen.ts";

// ----- What is measured ------------------------------------------------------------

/** How much shorter a tun is than the animal it was: 101 micrometers from 164. */
export const SHORTER = 1 - 101 / 164;
/** How much of a step a foot of its first three pairs is down, so that four of the six are. */
const DUTY = 2 / 3;
/** Each foot lifts a third of a step after the one behind it, and half a step after the one across. */
const LAG = 1 / 3;

// ----- What is judged --------------------------------------------------------------

/** How far it goes in a step, the body being 2 long. */
export const STRIDE = 0.36;
/** The last pair is down for less of a step than the rest. */
const DUTY_LAST = 0.5;
/** How high its middle is over the ground, standing and as a tun. */
const STANDS = 0.49;
const LIES = 0.28;
/** Where along the body, 0 its tail to 1 its nose, each pair of legs is, the first first. */
const LEGS = [0.75, 0.54, 0.33, 0.07] as const;
/** The skin between its segments, which folds in. */
const JOINTS = [0.2, 0.435, 0.645, 0.83] as const;

const PALETTE = {
  body: "#b9ad97",
  midgut: "#7f9a4a",
  pharynx: "#c9745f",
  glands: "#d8a35c",
  ovary: "#e3c9d6",
  brain: "#8f86c9",
  eye: "#241a1c",
  storageCells: "#efe6cf",
  water: "#5fa8d3",
} as const;
export type TardigradeColors = Readonly<Record<keyof typeof PALETTE, string>>;

export interface TardigradeBuild {
  readonly walk: number;
  /** Left out, it is drawn with no water round it. */
  readonly dry?: number;
  readonly facing: "right" | "left";
  readonly colors: TardigradeColors;
  readonly outline?: string;
  /** Turning to face the other way: how wide it looks, 1 to 0 to -1. */
  readonly squash: number;
}

// ----- The body ---------------------------------------------------------------------

/** Half the body's height at places along it, its tail first. */
const STANDING: readonly Vec[] = [
  [0, 0],
  [0.025, 0.125],
  [0.07, 0.2],
  [0.16, 0.265],
  [0.32, 0.31],
  [0.5, 0.315],
  [0.68, 0.295],
  [0.8, 0.25],
  [0.9, 0.185],
  [0.955, 0.137],
  [0.985, 0.095],
  [1, 0],
];

function standingAt(u: number): number {
  const i = Math.max(
    1,
    STANDING.findIndex(([x]) => x >= u),
  );
  const [x0, y0] = STANDING[i - 1]!;
  const [x1, y1] = STANDING[i]!;
  const slope = (k: number): number => {
    const [xa, ya] = STANDING[k - 1]!;
    const [xb, yb] = STANDING[k + 1]!;
    return (yb - ya) / (xb - xa);
  };
  // An end is round, so it rises as a circle does.
  const t = (u - x0) / (x1 - x0);
  if (i === 1) {
    return y1 * Math.sqrt(t * (2 - t));
  }
  if (i === STANDING.length - 1) {
    return y0 * Math.sqrt(1 - t * t);
  }
  // Between, a smooth curve through the places given.
  const w = x1 - x0;
  const s = 1 - t;
  return (
    y0 * s * s * (1 + 2 * t) +
    y1 * t * t * (3 - 2 * t) +
    w * t * s * (s * slope(i - 1) - t * slope(i))
  );
}
/** A tun is a barrel. */
const tunAt = (u: number): number =>
  0.285 * Math.sqrt(Math.max(0, 1 - libm.pow(Math.abs(2 * u - 1), 2.7)));

interface Pose {
  /** How far shrunk, and how far the legs are in, 0 to 1. */
  readonly shrunk: number;
  readonly folded: number;
  readonly half: number;
  readonly middle: number;
  readonly ground: number;
}

/** The ground is always at one height, and the body comes down to it. */
const GROUND = -0.56;

function poseOf(b: TardigradeBuild): Pose {
  const d = b.dry ?? 0;
  const shrunk = ramp(d, 0.1, 1);
  const folded = ramp(d, 0.1, 0.85);
  return {
    shrunk,
    folded,
    half: 1 - SHORTER * shrunk,
    middle: GROUND + lerp(STANDS, LIES, folded),
    ground: GROUND,
  };
}

/** Half its height at `u`, its skin drawn in between its segments. */
function tall(p: Pose, u: number): number {
  const plain = lerp(standingAt(u), tunAt(u), p.shrunk);
  const deep = lerp(0.016, 0.05, p.shrunk);
  const wide = lerp(0.03, 0.02, p.shrunk);
  let y = plain;
  for (const j of JOINTS) {
    const k = (u - j) / wide;
    y -= deep * libm.exp(-k * k);
  }
  return Math.max(0, y);
}

/** A place in the body: `u` along it from the tail, `v` up it, -1 its belly and 1 its back. */
const placeIn = (p: Pose, u: number, v: number): Vec => [
  p.half * (2 * u - 1),
  p.middle + v * tall(p, u),
];

const N = 72;
/** Places along the body, closer together toward its ends, which are round. */
const ALONG = Array.from(
  { length: N + 1 },
  (_, i) => (1 - libm.cos((Math.PI * i) / N)) / 2,
);
const bodyLoop = (p: Pose): Vec[] => [
  ...ALONG.map((u) => placeIn(p, u, -1)),
  ...ALONG.slice(1, -1)
    .reverse()
    .map((u) => placeIn(p, u, 1)),
];

// ----- The legs ---------------------------------------------------------------------

interface Leg {
  readonly loop: Vec[];
  readonly claws: Vec[][];
  readonly foot: Vec;
  readonly knee: Vec;
}

/** Where a foot is in its step: how far ahead of its middle, and how high. */
function stepOf(
  walk: number,
  pair: number,
  far: boolean,
): { along: number; up: number } {
  const last = pair === 3;
  const duty = last ? DUTY_LAST : DUTY;
  const ph = wrap(wrap(walk) + LAG * (pair - 2) + (far ? 0.5 : 0));
  const reach = (STRIDE * duty) / 2;
  if (ph <= duty) {
    return { along: reach * (1 - (2 * ph) / duty), up: 0 };
  }
  const q = (ph - duty) / (1 - duty);
  return { along: reach * (2 * q - 1), up: 0.085 * libm.sin(Math.PI * q) };
}

/** Where a planted foot of a pair is, along the ground, for a test to follow. */
export const footAt = (
  walk: number,
  pair: number,
  far = false,
): { along: number; up: number } => stepOf(walk, pair, far);

function legOf(b: TardigradeBuild, p: Pose, pair: number, far: boolean): Leg {
  const u = LEGS[pair]!;
  const last = pair === 3;
  const { along, up } = stepOf(b.walk, pair, far);
  const out = 1 - p.folded;
  const shift = far ? 0.09 : 0;
  const hip = placeIn(p, u + (last ? 0.03 : 0), last ? -0.4 : -0.66);
  const root: Vec = [hip[0] + shift, hip[1]];
  // The last pair holds on behind it; the rest are under it.
  const stands: Vec = [
    root[0] + (last ? -0.2 : 0.02) + along,
    p.ground + 0.035 + up,
  ];
  const foot: Vec = [
    lerp(root[0], stands[0], out),
    lerp(root[1], stands[1], out),
  ];
  const bow = last ? -0.05 : 0.035;
  const knee: Vec = [
    lerp(root[0], foot[0], 0.55) + bow * out,
    lerp(root[1], foot[1], 0.55),
  ];
  const size = lerp(1, 0.5, p.folded);
  const widths = [0.1, 0.096, 0.07].map((w) => w * size * (last ? 0.92 : 1));
  const line = [root, knee, foot];
  const loop = ribbon(line, (t) => widths[Math.round(2 * t)]!);
  const a = libm.atan2(foot[1] - knee[1], foot[0] - knee[0]);
  // Claws in two pairs at the end of each leg, a long one and a short.
  const claws = (
    [
      [0.052, 1],
      [0.02, 0.72],
      [-0.02, 0.72],
      [-0.052, 1],
    ] as const
  ).map(([side, long]) =>
    putAll(
      [
        [0.03, side * 0.8],
        [0.03 + 0.05 * long, side * 1.15],
        [0.03 + 0.075 * long, side * 0.6],
      ],
      foot,
      a,
      size,
    ),
  );
  return { loop, claws, foot, knee };
}

// ----- What is in it ----------------------------------------------------------------

/** A bag through the body, its sides by how far up it they are. */
function bag(
  p: Pose,
  at: readonly (readonly [number, number, number])[],
): Vec[] {
  return [
    ...at.map(([u, low]) => placeIn(p, u, low)),
    ...[...at].reverse().map(([u, , high]) => placeIn(p, u, high)),
  ];
}

const GUT = [
  [0.15, -0.5, -0.36],
  [0.19, -0.66, 0],
  [0.27, -0.72, 0.16],
  [0.33, -0.66, 0.14],
  [0.41, -0.72, 0.2],
  [0.48, -0.66, 0.16],
  [0.56, -0.7, 0.22],
  [0.63, -0.6, 0.16],
  [0.69, -0.5, 0.14],
  [0.725, -0.28, -0.02],
] as const;
const OVARY = [
  [0.22, 0.26, 0.42],
  [0.28, 0.3, 0.72],
  [0.4, 0.34, 0.82],
  [0.52, 0.36, 0.78],
  [0.6, 0.42, 0.56],
] as const;
/** Eggs on their way, the ripest the largest: where, and how large. */
const EGGS = [
  [0.31, 0.53, 0.062],
  [0.385, 0.57, 0.054],
  [0.455, 0.58, 0.043],
  [0.515, 0.57, 0.034],
] as const;
/** Its cord's knots, one for each pair of legs and one under its throat. */
const KNOTS = [0.12, 0.34, 0.545, 0.735, 0.86] as const;

export interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

export function drawTardigrade(b: TardigradeBuild): Drawing {
  const p = poseOf(b);
  const c = b.colors;
  const d = b.dry ?? 0;
  // Dry, its skin is thick with folds, and what is in it hard to see.
  const skin = mix(c.body, "#a0713f", 0.45 * p.shrunk);
  const size = lerp(1, 0.78, p.shrunk);
  const body = bodyLoop(p);
  const near = LEGS.map((_, i) => legOf(b, p, i, false));
  const far = LEGS.map((_, i) => legOf(b, p, i, true));
  const legsShow = clamp((1 - p.folded) * 5);
  const at = (u: number, v: number): Vec => placeIn(p, u, v);
  const line = (pts: readonly (readonly [number, number])[]): Vec[] =>
    pts.map(([u, v]) => at(u, v));

  const cells: [number, number, number][] = [];
  for (let i = 0; i < 18; i++) {
    const u = lerp(0.1, 0.78, (i + 0.5) / 18);
    const v = i % 3 === 0 ? 0.26 : 0.87;
    const [x, y] = at(u, v + 0.05 * (hashed(i, 3) - 0.5));
    cells.push([x, y, (0.019 + 0.007 * hashed(i, 5)) * size]);
  }
  const food: [number, number, number][] = [];
  const gut = bag(p, GUT);
  for (let i = 0; i < 40; i++) {
    const [x, y] = at(
      lerp(0.19, 0.69, hashed(i, 11)),
      lerp(-0.6, 0.08, hashed(i, 12)),
    );
    if (inside(gut, [x, y])) {
      food.push([x, y, 0.02 * size]);
    }
  }
  const throat = at(0.83, -0.12);
  const eye = at(0.893, 0.52);

  const drop = b.dry === undefined ? 0 : 1 - ramp(d, 0, 0.8);
  const dropLoop: Vec[] = Array.from({ length: 41 }, (_, i): Vec => {
    const a = (Math.PI * i) / 40;
    const wide = lerp(1, 1.42, drop);
    return [
      wide * libm.cos(a),
      p.ground + 1.14 * drop * libm.pow(libm.sin(a), 0.75),
    ];
  });

  const inner: Element[] = [
    ...part("nerveCord", [
      strokes(
        [
          line([
            [0.1, -0.8],
            [0.34, -0.83],
            [0.6, -0.83],
            [0.8, -0.72],
            [0.9, -0.5],
          ]),
        ],
        c.brain,
        0.018 * size,
      ),
      dots(
        KNOTS.map((u, i) => {
          const [x, y] = at(u, i === 4 ? -0.6 : -0.82);
          return [x, y, 0.027 * size];
        }),
        c.brain,
      ),
    ]),
    ...part("storageCells", [
      dots(cells, c.storageCells),
      // Dots this small need an edge on the pale body.
      hoops(cells, darker(c.storageCells, 0.22), 0.007),
    ]),
    ...part("midgut", [
      strokes(
        [
          line([
            [0.16, -0.42],
            [0.09, -0.5],
            [0.035, -0.62],
          ]),
        ],
        darker(c.midgut, 0.04),
        0.045 * size,
      ),
      soft([gut], c.midgut),
      dots(food, darker(c.midgut, 0.13)),
    ]),
    ...part("ovary", [
      soft([bag(p, OVARY)], c.ovary),
      dots(
        EGGS.map(
          ([u, v, r]) => [...at(u, v), r * size] as [number, number, number],
        ),
        darker(c.ovary, 0.13),
      ),
      dots(
        EGGS.map(
          ([u, v, r]) =>
            [...at(u, v), r * size * 0.4] as [number, number, number],
        ),
        darker(c.ovary, 0.34),
      ),
    ]),
    ...part("glands", [
      soft(
        [
          bag(p, [
            [0.85, 0.1, 0.18],
            [0.89, 0.08, 0.32],
            [0.94, 0.08, 0.24],
            [0.955, 0.06, 0.1],
          ]),
          bag(p, [
            [0.85, -0.46, -0.4],
            [0.89, -0.62, -0.32],
            [0.94, -0.54, -0.3],
            [0.955, -0.34, -0.3],
          ]),
        ],
        c.glands,
      ),
    ]),
    ...part("brain", [
      soft(
        [
          bag(p, [
            [0.79, 0.4, 0.52],
            [0.82, 0.34, 0.76],
            [0.86, 0.36, 0.8],
            [0.9, 0.34, 0.74],
            [0.935, 0.34, 0.5],
          ]),
        ],
        c.brain,
      ),
    ]),
    ...part("pharynx", [
      strokes(
        [
          line([
            [0.83, -0.12],
            [0.72, -0.15],
          ]),
        ],
        darker(c.pharynx, 0.04),
        0.03 * size,
      ),
      strokes(
        [
          line([
            [0.86, -0.12],
            [0.995, -0.14],
          ]),
        ],
        darker(c.pharynx, 0.12),
        0.04 * size,
      ),
      strokes(
        [
          line([
            [0.86, -0.12],
            [0.995, -0.14],
          ]),
        ],
        lighter(c.pharynx, 0.18),
        0.018 * size,
      ),
      soft(
        [
          roundOutline(0.075 * size, 0.07 * size, 0, 24).map(([x, y]): Vec => [
            throat[0] + x,
            throat[1] + y,
          ]),
        ],
        c.pharynx,
      ),
      dots([[throat[0], throat[1], 0.02 * size]], darker(c.pharynx, 0.24)),
    ]),
    ...part("stylets", [
      strokes(
        [
          line([
            [0.875, 0.06],
            [0.93, 0.1],
            [0.985, -0.06],
          ]),
          line([
            [0.875, -0.3],
            [0.93, -0.36],
            [0.985, -0.22],
          ]),
        ],
        "#f7f3ea",
        0.017 * size,
      ),
    ]),
    ...part("eye", [dots([[...eye, 0.028 * size]], c.eye)]),
  ];

  const creases = JOINTS.map((j) =>
    line([
      [j, 0.97],
      [j + 0.012, 0.45],
      [j + 0.012, -0.45],
      [j, -0.97],
    ]),
  );
  // Where each leg has gone in.
  const puckers = near.map((_, i) => {
    const [x, y] = at(clamp(LEGS[i]!, 0.1, 0.9), i === 3 ? -0.25 : -0.55);
    return [
      [x - 0.055, y + 0.02],
      [x, y - 0.012],
      [x + 0.055, y + 0.02],
    ] as Vec[];
  });
  const legsIn = (legs: readonly Leg[], fill: string): Element[] => [
    soft(
      legs.map((l) => l.loop),
      fill,
      { key: "limb" },
    ),
    rings(
      legs.map((l) => l.loop),
      darker(fill, 0.16),
      0.014,
    ),
  ];
  const clawsOf = (legs: readonly Leg[]): Element =>
    strokes(
      legs.flatMap((l) => l.claws),
      darker(skin, 0.3),
      0.015,
    );

  const els: Element[] = [
    ...(b.dry === undefined
      ? []
      : [
          ...part(
            "water",
            [
              facets([dropLoop], c.water, { opacity: 0.28 }),
              strokes([dropLoop], c.water, 0.02),
            ],
            clamp(drop * 8),
          ),
          strokes(
            [
              [
                [-1.5, p.ground],
                [0, p.ground],
                [1.5, p.ground],
              ],
            ],
            mix(c.body, "#6f6a60", 0.7),
            0.022,
            { key: "ground" },
          ),
        ]),
    ...part(
      "legsFar",
      [clawsOf(far), ...legsIn(far, darker(skin, 0.13))],
      legsShow,
    ),
    ...part("body", [
      soft([body], skin, { key: "skin" }),
      rings([body], darker(skin, 0.2), 0.02),
    ]),
    group({ key: "inside", opacity: lerp(1, 0.4, p.shrunk) }, inner),
    ...part("claws", [clawsOf(near)], legsShow),
    ...part("legs", legsIn(near, lighter(skin, 0.03)), legsShow),
    ...part(
      "folds",
      [
        strokes(creases, darker(skin, 0.22), lerp(0.008, 0.03, p.shrunk)),
        ...(p.folded > 0.5
          ? [
              strokes(puckers, darker(skin, 0.22), 0.028, {
                opacity: ramp(p.folded, 0.5, 1),
              }),
            ]
          : []),
      ],
      lerp(0.35, 1, p.shrunk),
    ),
  ];

  const tip = (l: Leg): Vec => l.claws[0]![1]!;
  return {
    els,
    anchors: {
      mouth: at(1, -0.14),
      head: at(0.9, 0.85),
      back: at(0.5, 1),
      tail: at(0, 0),
      body: at(0.72, 0.93),
      legs: mid(near[1]!.knee, near[1]!.foot),
      claws: tip(near[0]!),
      legsFar: far[1]!.foot,
      midgut: at(0.4, -0.3),
      ovary: at(0.34, 0.6),
      brain: at(0.85, 0.6),
      eye,
      pharynx: throat,
      stylets: at(0.935, 0.08),
      glands: at(0.9, -0.5),
      // Between two legs, where neither covers it at any step.
      nerveCord: at(0.23, -0.82),
      storageCells: [cells[0]![0], cells[0]![1]],
      folds: at(JOINTS[0], 0.96),
      foot: near[0]!.foot,
      ...(drop > 0.2 ? { water: [-1.18, p.ground + 0.28 * drop] as Vec } : {}),
    },
  };
}

/** Its room: the same whatever it does, and the drop's too where one is drawn. */
export function tardigradeBounds(
  b: Pick<TardigradeBuild, "dry" | "facing">,
): readonly [number, number, number, number] {
  const box: [number, number, number, number] =
    b.dry === undefined ? [-1.36, -0.66, 1.06, 0.3] : [-1.52, -0.66, 1.52, 0.6];
  return b.facing === "left" ? mirrored(box) : box;
}

const middleOf = (b: Pick<TardigradeBuild, "dry" | "facing">): number => {
  const [x0, , x1] = tardigradeBounds(b);
  return (x0 + x1) / 2;
};

/** A place in the drawing facing right, where it is as it faces or turns. */
function turned(b: TardigradeBuild, [x, y]: Vec): Vec {
  const way = b.facing === "left" ? -1 : 1;
  // Turning, it narrows about its own middle.
  const about = middleOf({ ...b, facing: "right" });
  return [middleOf(b) + way * b.squash * (x - about), y];
}

function figure(b: TardigradeBuild): Element[] {
  const { els } = drawTardigrade(b);
  const way = b.facing === "left" ? -1 : 1;
  return [
    group(
      {
        key: "scene",
        trueColor: true,
        scaleWidth: true,
        ...(way * b.squash === 1
          ? {}
          : {
              at: [turned(b, [0, 0])[0], 0] as Vec,
              scale: [way * b.squash, 1] as Vec,
            }),
      },
      lined(els, b.outline, ["body", "legs", "legsFar"], ["skin", "limb"]),
    ),
  ];
}

// ----- Props -------------------------------------------------------------------------

const props = z.object({
  /** A species by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** In water and about, or dried: "dry" wins over it. */
  mood: z.enum(["active", "tun"]).default("active"),
  walk: z.number().default(0),
  dry: z.number().optional(),
  facing: z.enum(["right", "left"]).default("right"),
  colors: z
    .strictObject(
      Object.fromEntries(
        Object.keys(PALETTE).map((k) => [k, z.string().optional()]),
      ) as Record<keyof typeof PALETTE, z.ZodOptional<z.ZodString>>,
    )
    .prefault({}),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): TardigradeBuild {
  const dry = p.dry ?? (p.mood === "tun" ? 1 : undefined);
  if (p.dry !== undefined && (p.dry < 0 || p.dry > 1)) {
    throw new RenderError(
      `"dry" goes from an animal in water, 0, to the dried tun it becomes, 1, not ${p.dry}`,
      "dry",
    );
  }
  return {
    walk: p.walk,
    ...(dry === undefined ? {} : { dry }),
    facing: p.facing,
    colors: {
      ...PALETTE,
      ...Object.fromEntries(
        Object.entries(p.colors).flatMap(([k, v]) =>
          v === undefined ? [] : [[k, named(v, {})]],
        ),
      ),
    },
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    squash: 1,
  };
}

/** The build a water bear's props make, for its tests. */
export const tardigradeBuild = (
  given: Record<string, unknown>,
): TardigradeBuild => buildOf(props.parse(given));

function buildIn(p: Props, ctx: RenderContext | undefined): TardigradeBuild {
  const was = ctx?.between;
  if (was === undefined) {
    return buildOf(p);
  }
  const { facing, squash } = turning(
    (was.from as Props).facing,
    p.facing,
    was.t,
  );
  return { ...buildOf({ ...p, facing }), squash };
}

/** What isn't drawn now, and the moment that draws it. */
function absentOf(b: TardigradeBuild): Record<string, string> {
  const here = drawnKeys(drawTardigrade(b).els);
  const out: Record<string, string> = {};
  for (const k of ["legs", "legsFar", "claws"]) {
    if (!here.has(k)) {
      out[k] =
        `a tun's legs are drawn into it, claws and all: give "dry" below 0.7`;
    }
  }
  if (!here.has("water")) {
    out["water"] =
      b.dry === undefined
        ? `the water round it is drawn while it dries: give "dry" from 0`
        : `it has dried up by now: give "dry" below 0.6`;
  }
  if (!here.has("ground")) {
    out["ground"] = `it is drawn while the animal dries: give "dry" from 0`;
  }
  return out;
}

export const Tardigrade = component({
  describe:
    "A water bear walks, dries into a tun and comes back, seen from the side and through.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["facing"],
  render: (p: Props, ctx): Element[] => figure(buildIn(p, ctx)),
  anchors: (p: Props, ctx) => {
    const b = buildIn(p, ctx);
    return Object.fromEntries(
      Object.entries(drawTardigrade(b).anchors).map(([k, v]) => [
        k,
        turned(b, v),
      ]),
    );
  },
  absent: (p: Props, ctx) => absentOf(buildIn(p, ctx)),
  bounds: (p: Props) => tardigradeBounds(buildOf(p)),
});
