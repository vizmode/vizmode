/**
 * A newt's life, and an axolotl's leg growing back: what Salamander's
 * `stage` and `regrow` draw (notebooks/assets.md, "A newt's life" and
 * "An axolotl regrows a leg").
 *
 * `stage` runs from an egg folded in a leaf (0) through the gilled larva
 * (1) and the eft on land (2) to the breeding adult (3). Between them
 * the plan draws the change by degrees: a larva's forelegs grow before
 * its hind legs, then its gills and its fins shrink away; and a male
 * back in the water raises its crest. Hatching, at 1, is a cut. Every
 * stage is drawn at one size.
 *
 * `regrow` takes one foreleg from cut, 0, to whole, 1, by the stages a
 * study of the axolotl's forelimb gives in days.
 */

import { toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { circle, ellipse, group, mix, path, polygon } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { capsule, profile } from "./tube.ts";

// ----- The life -------------------------------------------------------------

export const SALAMANDER_STAGES = ["egg", "larva", "eft", "adult"] as const;
export const SALAMANDER_ADULT = SALAMANDER_STAGES.length - 1;

/** What a species' young look like. */
export interface SalamanderYoung {
  readonly egg: string;
  readonly larva: string;
  /** The larva's two stripes as it hatches. */
  readonly stripes: string;
  readonly eft: string;
}

/** What has grown and what has gone at a stage, each 0 to 1. */
export interface Life {
  readonly stage: number;
  readonly gills: number;
  /** The larva's fin, then, past the eft, the adult's own. */
  readonly fin: number;
  readonly fore: number;
  readonly hind: number;
  /** The two short rods a hatchling clings by. */
  readonly balancers: number;
  readonly stripes: number;
  /** The adult's markings, and its colors. */
  readonly marks: number;
  readonly eft: number;
  readonly adult: number;
}

export function lifeAt(stage: number): Life {
  const over = (a: number, z: number): number =>
    smoothstep((stage - a) / (z - a));
  return {
    stage,
    gills: stage < 1 ? 0 : 1 - over(1.7, 1.95),
    fin: stage < 2 ? 1 - over(1.7, 1.95) : over(2.5, 3),
    fore: over(1.02, 1.35),
    hind: over(1.25, 1.6),
    balancers: 1 - over(1.04, 1.16),
    stripes: 1 - over(1.15, 1.5),
    marks: over(1.4, 2),
    eft: over(1.6, 2),
    adult: over(2.2, 3),
  };
}

/** An egg in the leaf it was folded into, its embryo growing, at `at`, in a box `r` round. */
export function drawEgg(
  at: Vec,
  r: number,
  stage: number,
  color: string,
): Element[] {
  const leaf = "#5f9448";
  const R = 0.62 * r;
  const e = clamp(stage);
  const yolk = 0.5 * R;
  const embryo: Element[] = [];
  if (e < 0.35) {
    embryo.push(circle(yolk, { key: "yolk", fill: color, stroke: null }));
  } else {
    // The ball lengthens and curls, a tail bud at one end, its eye dark.
    const t = smoothstep((e - 0.35) / 0.65);
    const curl = lerp(0.12, 1.45, libm.pow(t, 1.4)) * Math.PI;
    const long = yolk * lerp(1.2, 3.7, t);
    const rr = long / curl;
    // The arc about its own middle, so the embryo stays in the egg's.
    const middle = libm.sin(curl / 2) / (curl / 2);
    const pts: Vec[] = Array.from({ length: 13 }, (_, i) => {
      const a = curl * (i / 12 - 0.5);
      return [rr * libm.sin(a), rr * (middle - libm.cos(a))];
    });
    for (let i = 0; i < 12; i++) {
      const w = (j: number): number =>
        yolk * lerp(0.92, 0.36, t) * (1 - 0.8 * t * libm.pow(j / 12, 1.3));
      embryo.push(
        capsule(pts[i]!, pts[i + 1]!, w(i), w(i + 1), `s${i}`, color),
      );
    }
    if (e > 0.7) {
      embryo.push(
        circle(yolk * 0.09, {
          key: "eye",
          at: [pts[0]![0] + yolk * 0.06, pts[0]![1] + yolk * 0.12],
          fill: "#17120f",
          stroke: null,
        }),
      );
    }
  }
  const blade = (key: string, up: 1 | -1, fill: string): Element =>
    polygon(
      P.simplifiedLoop(
        Array.from({ length: 41 }, (_, i) => {
          const u = i / 40;
          const x = lerp(-1.9, 1.5, u) * r;
          const bulge =
            libm.pow(libm.sin(Math.PI * libm.pow(u, 0.85)), 0.7) * 0.92 * r;
          return [x, up * bulge] as Vec;
        }).concat([
          [1.5 * r, 0],
          [-1.9 * r, 0],
        ]),
        r / 400,
      ),
      { key, fill, stroke: null },
    );
  return [
    group({ key: "eggInLeaf", at }, [
      // The leaf behind, then the egg, then the near half folded over it.
      group({ key: "leaf" }, [
        path(
          P.polyline([
            [-2.5 * r, -0.12 * r],
            [-1.85 * r, 0],
          ]),
          {
            key: "stalk",
            color: toned(leaf, -0.1),
            width: 0.1 * r,
            cap: "round",
          },
        ),
        blade("back", 1, toned(leaf, -0.12)),
        blade("under", -1, leaf),
      ]),
      group({ key: "egg" }, [
        circle(R, { key: "jelly", fill: "#dfe8df", stroke: null }),
        circle(0.74 * R, { key: "capsule", fill: "#c9d8cf", stroke: null }),
        group({ key: "embryo" }, embryo),
      ]),
      group({ key: "fold" }, [
        polygon(
          P.simplifiedLoop(
            Array.from({ length: 41 }, (_, i) => {
              const u = i / 40;
              const x = lerp(-1.9, 1.5, u) * r;
              const lip =
                -0.34 * r * libm.pow(libm.sin(Math.PI * u), 0.6) - 0.06 * r;
              return [x, lip] as Vec;
            }).concat(
              Array.from({ length: 41 }, (_, i) => {
                const u = 1 - i / 40;
                const x = lerp(-1.9, 1.5, u) * r;
                const bulge =
                  libm.pow(libm.sin(Math.PI * libm.pow(u, 0.85)), 0.7) *
                  0.92 *
                  r;
                return [x, Math.min(-0.06 * r, -bulge)] as Vec;
              }),
            ),
            r / 400,
          ),
          { key: "near", fill: toned(leaf, 0.06), stroke: null },
        ),
      ]),
    ]),
  ];
}

// ----- The leg --------------------------------------------------------------

/** The day of the study `regrow` stands at, to its last, the 28th. */
const DAYS = 35;
/** When the cut has closed over, the first bud shows, and fingers do. */
export const REGROW = { closed: 1 / DAYS, bud: 10 / DAYS, digits: 28 / DAYS };
/** How far down the upper arm the cut is. */
const CUT = 0.55;

/** The leg's joints on the page: its root, elbow and wrist, and its fingers' tips. */
export interface LegOnPage {
  readonly root: Vec;
  readonly joint: Vec;
  readonly foot: Vec;
  readonly toes: readonly Vec[];
  readonly r: number;
}

const mid = (a: Vec, b: Vec, t: number): Vec => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
];

/**
 * A foreleg cut through the upper arm and growing back, at `g`, 0 to 1:
 * the open cut; skin closed over it; a bud, a cone, a flattened paddle;
 * four fingers parting in the paddle; and then the small new arm, its
 * elbow bending, growing to its full size.
 */
export function drawRegrowth(
  leg: LegOnPage,
  g: number,
  skin: string,
  outline: string | undefined,
): Element[] {
  const { root, joint, foot, toes, r } = leg;
  const cut = mid(root, joint, CUT);
  const rCut = r * lerp(1, 0.8, CUT);
  const long = Math.hypot(joint[0] - root[0], joint[1] - root[1]) || 1;
  const d: Vec = [(joint[0] - root[0]) / long, (joint[1] - root[1]) / long];
  const turn = (libm.atan2(d[1], d[0]) * 180) / Math.PI;
  const stump = capsule(root, cut, r, rCut, "upper", skin, outline);
  const pale = mix(skin, "#f3d9cc", 0.55);
  if (g < REGROW.bud) {
    // Nothing grows out yet. The cut closes over within hours.
    const open = g < REGROW.closed;
    return [
      stump,
      group({ key: open ? "wound" : "woundEpidermis" }, [
        ellipse(rCut * 0.42, rCut * 0.98, {
          key: "face",
          at: [cut[0] + d[0] * rCut * 0.5, cut[1] + d[1] * rCut * 0.5],
          rotate: turn,
          fill: open ? "#b3313a" : pale,
          stroke: null,
        }),
        ...(open
          ? [
              circle(rCut * 0.26, {
                key: "bone",
                at: [cut[0] + d[0] * rCut * 0.55, cut[1] + d[1] * rCut * 0.55],
                fill: "#efe6d4",
                stroke: null,
              }),
            ]
          : []),
      ]),
    ];
  }
  // How much of the missing length has grown: a third by the 28th day.
  const s = profile([
    [REGROW.bud, 0.06],
    [0.5, 0.27],
    [0.66, 0.34],
    [REGROW.digits, 0.42],
    [1, 1],
  ])(g);
  // A dome, then a cone, then widening again to the hand's paddle.
  const taper = profile([
    [REGROW.bud, 0.92],
    [0.5, 0.5],
    [0.7, 0.72],
    [1, 0.75],
  ])(g);
  const palm =
    smoothstep((g - 0.55) / 0.19) * (1 - smoothstep((g - 0.84) / 0.16));
  const finger = profile([
    [0.76, 0],
    [REGROW.digits, 0.3],
    [1, 1],
  ])(g);
  const bend = smoothstep((g - REGROW.digits) / 0.14);
  const color = mix(pale, skin, smoothstep((g - 0.82) / 0.18));
  const upper = Math.hypot(joint[0] - cut[0], joint[1] - cut[1]) * s;
  const fore = Math.hypot(foot[0] - joint[0], foot[1] - joint[1]);
  const elbow: Vec = [cut[0] + d[0] * upper, cut[1] + d[1] * upper];
  const lower: Vec = [(foot[0] - joint[0]) / fore, (foot[1] - joint[1]) / fore];
  const aim = mid(d, lower, bend);
  const al = Math.hypot(aim[0], aim[1]) || 1;
  const way: Vec = [aim[0] / al, aim[1] / al];
  const wrist: Vec = [
    elbow[0] + way[0] * fore * s,
    elbow[1] + way[1] * fore * s,
  ];
  const size = lerp(1, 0.8, smoothstep((g - 0.5) / 0.3));
  const r1 = rCut * size * lerp(1, taper, 0.4);
  const r2 = lerp(rCut * taper, r * 0.6, smoothstep((g - 0.8) / 0.2));
  const els: Element[] = [];
  if (finger > 0) {
    // A finger parts from the paddle's edge before it lengthens.
    const n = toes.length;
    els.push(
      path(
        toes.flatMap((tip, i) => {
          const own: Vec = [tip[0] - foot[0], tip[1] - foot[1]];
          const l = Math.hypot(own[0], own[1]);
          const a = libm.atan2(way[1], way[0]) + (1 - (2 * i) / (n - 1)) * 0.75;
          const fan: Vec = [libm.cos(a) * l, libm.sin(a) * l];
          const to = mid(fan, own, bend);
          const k = lerp(finger, 1, bend * 0.2);
          const base = palm * rCut * 0.9;
          return P.polyline([
            wrist,
            [
              wrist[0] + to[0] * k + (to[0] / l) * base,
              wrist[1] + to[1] * k + (to[1] / l) * base,
            ],
          ]);
        }),
        { key: "toes", color, width: r * 0.5, cap: "round" },
      ),
    );
  }
  els.push(
    capsule(cut, elbow, rCut, r1, "elbow", color, outline),
    capsule(elbow, wrist, r1, r2, "lower", color, outline),
  );
  if (palm > 0.02) {
    els.push(
      ellipse(rCut * lerp(0.7, 1, palm), rCut * lerp(0.6, 1.3, palm), {
        key: "paddle",
        at: wrist,
        rotate: (libm.atan2(way[1], way[0]) * 180) / Math.PI,
        fill: color,
        stroke: null,
      }),
    );
  }
  return [
    // The new growth first, so the old arm's end lies over its root.
    group({ key: g < REGROW.digits ? "blastema" : "newArm" }, els),
    stump,
  ];
}

/** The leg up close: the flank it grows from, and its joints, on the page. */
const CLOSE: LegOnPage = {
  root: [-0.95, 0.2],
  joint: [0.1, 0.38],
  foot: [0.92, -0.16],
  r: 0.27,
  toes: [
    [1.16, 0.34],
    [1.52, 0.16],
    [1.56, -0.28],
    [1.2, -0.6],
  ],
};
/** The box the close-up keeps, whatever has grown. */
export const CLOSE_BOX = [-1.75, -1.05, 1.75, 1.05] as const;
/** Where the stump's end and the hand are, up close. */
export const CLOSE_AT: Readonly<Record<"foreleg" | "foot", Vec>> = {
  foreleg: mid(CLOSE.root, CLOSE.joint, 0.4),
  foot: CLOSE.foot,
};

/** One foreleg up close as it regrows, the flank behind it. */
export function drawCloseLeg(
  g: number,
  skin: string,
  outline: string | undefined,
): Element[] {
  const { root, joint, foot, toes, r } = CLOSE;
  const flank = polygon(
    P.simplifiedLoop(
      [
        [-1.7, 1],
        ...Array.from({ length: 25 }, (_, i): Vec => {
          const u = i / 24;
          return [-1.12 + 0.34 * libm.sin(Math.PI * u), lerp(1, -1, u)];
        }),
        [-1.7, -1],
      ],
      0.002,
    ),
    { key: "body", fill: toned(skin, -0.05), stroke: null },
  );
  return [
    flank,
    group(
      { key: "foreleg" },
      g < 1
        ? drawRegrowth(CLOSE, g, skin, outline)
        : [
            path(
              toes.flatMap((t) => P.polyline([foot, t])),
              { key: "toes", color: skin, width: r * 0.5, cap: "round" },
            ),
            capsule(joint, foot, r * 0.8, r * 0.6, "lower", skin, outline),
            capsule(root, joint, r, r * 0.8, "upper", skin, outline),
          ],
    ),
  ];
}
