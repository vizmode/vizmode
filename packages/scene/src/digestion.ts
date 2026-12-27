/**
 * Where food goes: the child of the sneeze (child-side.ts), now from the
 * front, and one bite followed from the fork to the toilet. "course"
 * takes it into the mouth, chewed; swallowed, with the throat close up
 * from the side, where food and air share the way for a moment and a
 * flap shuts the windpipe; squeezed down the food pipe, not dropped;
 * churned in the stomach to a thick soup; in the first stretch of the
 * small intestine, where the liver, gallbladder and pancreas add their
 * juices from the side and the food never goes through them; along the
 * small intestine, where the good parts pass into the blood; along the
 * large intestine, where the water is taken back and what is left is
 * poop; and out (notebooks/assets.md, "Where food goes").
 *
 * Where each part lies follows the library's digestive_system
 * (BodyParts3D's, from the front), drawn with a child's proportions: the
 * food pipe down the middle, the liver on the child's right, the stomach
 * on its left, the duodenum's C round the head of the pancreas, the
 * large intestine's frame, and the rectum. The shapes are drawn, not
 * traced, and the small intestine is one tube wound through its place,
 * far shorter than it is. Only the part the bite is in is lit.
 */

import { lined } from "./cell-draw.ts";
import { darker, dots, facets, ribbon, stretch, strokes } from "./cell-geom.ts";
import type { Pose } from "./child-side.ts";
import { childSide, head, HUE, shape, shown } from "./child-side.ts";
import { component, z } from "./component.ts";
import { word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { eased } from "./photosynthesis.ts";
import { oval, through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const LAST = 7;

const add = (a: Vec, b: Vec, k = 1): Vec => [a[0] + b[0] * k, a[1] + b[1] * k];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1]];
const len = (a: Vec): number => Math.hypot(a[0], a[1]);
const unit = (a: Vec): Vec => {
  const d = len(a);
  return d === 0 ? [1, 0] : [a[0] / d, a[1] / d];
};
const frac = (v: number): number => v - Math.floor(v);
/** The middle of the body, left and right: every place in the child is measured from it. */
const MID = -1.6;
const X = (dx: number, y: number): Vec => [MID + dx, y];
const at = (l: readonly (readonly [number, number])[]): Vec[] =>
  l.map(([x, y]) => X(x, y));

// ----- Colors ---------------------------------------------------------------------------------------------

const GUT = "#f0b3b0";
const GUT_EDGE = "#b8525a";
const LIVER = "#a8513f";
const GALL = "#6fa04a";
const PANCREAS = "#e2a94e";
const BILE = "#4f8f2f";
const JUICE = "#d08a1c";
const BLOOD = "#c8363c";
const WATER = "#3d8fd6";
const NUTRIENT = "#f6c21c";
const SHORTS = "#4f6386";
const FORK = "#9aa5ae";
const RIM = "#64757f";
const LEADER = "#8a95a3";
/** A part as it is when the bite is elsewhere: a pale tone of its own color, the shirt showing through. */
const quiet = (c: string): string =>
  mix(HUE.shirt, mix(c, "#ffffff", 0.3), 0.6);
const litOr = (c: string, on: number): string => mix(quiet(c), c, on);
/** A tube's edge when the bite is elsewhere: a line of the gut's pale pink. */
const edgeOr = (on: number): string =>
  mix(mix(GUT, "#ffffff", 0.1), GUT_EDGE, on);
/** A tube's inside when the bite is elsewhere: the shirt, a touch of pink in it. */
const wallOr = (on: number): string => mix(mix(HUE.shirt, GUT, 0.18), GUT, on);

// ----- What is lit at each count ----------------------------------------------------------------------------

/** How lit a part is, the parts it is lit for given by count. */
/** The part each count's bite is in, lit. */
export const LIT: readonly string[] = [
  "",
  "",
  "foodPipe",
  "stomach",
  "duodenum",
  "smallIntestine",
  "largeIntestine",
  "rectum",
];
const lit = (c: number, ...ks: number[]): number =>
  Math.max(...ks.map((k) => clamp(1.8 - 1.8 * Math.abs(c - k), 0, 1)));

// ----- The child, from the front --------------------------------------------------------------------------

/** The head's middle: a child's head, big for its body, about a sixth of its height. */
const HEAD_AT = X(0, 2.75);
const HEAD_RX = 0.88;
const HEAD_RY = 1.0;
const MOUTH = X(0, 2.3);
/** The bob and the bangs, drawn round a head 0.66 by 0.78 at y 2.95, and fitted to this one. */
const onHead = (l: readonly (readonly [number, number])[]): Vec[] =>
  at(
    l.map(([x, y]): [number, number] => [
      (x * HEAD_RX) / 0.66,
      HEAD_AT[1] + ((y - 2.95) * HEAD_RY) / 0.78,
    ]),
  );
/** Where an arm leaves the body, under the shirt's sleeve. */
const SHOULDER: Vec = [1.1, 1.22];
const SLEEVE_LONG = 0.45;
const SLEEVE_HALF = 0.25;

const SHORTS_AT = at([
  [-1.3, -2.5],
  [1.3, -2.5],
  [1.36, -3.0],
  [1.34, -3.45],
  [0.1, -3.45],
  [0, -3.22],
  [-0.1, -3.45],
  [-1.34, -3.45],
  [-1.36, -3.0],
]);
const LEGS = [
  at([
    [-1.18, -3.4],
    [-0.26, -3.4],
    [-0.28, -3.62],
    [-1.16, -3.62],
  ]),
  at([
    [0.26, -3.4],
    [1.18, -3.4],
    [1.16, -3.62],
    [0.28, -3.62],
  ]),
];
const NECK = at([
  [-0.26, 1.95],
  [0.26, 1.95],
  [0.3, 1.42],
  [-0.3, 1.42],
]);
const FACE = oval(HEAD_AT, HEAD_RX, HEAD_RY, 40);
/** A bob, as the child has from the side: round the top, down to the jaw. */
const HAIR_BACK = through(
  onHead([
    [-0.8, 2.42],
    [-0.86, 2.95],
    [-0.74, 3.5],
    [-0.36, 3.82],
    [0.12, 3.86],
    [0.56, 3.7],
    [0.82, 3.3],
    [0.86, 2.8],
    [0.8, 2.42],
    [0.6, 2.48],
    [0, 2.6],
    [-0.6, 2.48],
  ]),
  6,
  true,
);
const BANGS = through(
  onHead([
    [-0.66, 2.95],
    [-0.6, 3.36],
    [-0.3, 3.64],
    [0.18, 3.7],
    [0.55, 3.5],
    [0.68, 3.1],
    [0.62, 2.9],
    [0.42, 3.24],
    [0.05, 3.32],
    [-0.36, 3.3],
    [-0.56, 3.1],
  ]),
  6,
  true,
);

/** How far the mouth is open: ready for the bite, then chewing at 1. */
const mouthOpen = (c: number): number =>
  clamp(
    eased(c, 0.35, 0.6) *
      (1 - eased(c, 1.4, 1.75)) *
      (0.55 + 0.45 * libm.sin(c * 31)),
    0,
    1,
  );

/** An arm hanging from its shoulder to its hand, its elbow on the way, out from the body. */
const UPPER = 0.95;
const FORE = 1.15;
const armOf = (s: 1 | -1, hand: Vec): Vec[] => {
  const top = X(s * SHOULDER[0], SHOULDER[1]);
  const d = clamp(len(sub(hand, top)), 0.3, UPPER + FORE - 1e-3);
  const toward = unit(sub(hand, top));
  const bend = libm.acos(
    clamp((UPPER * UPPER + d * d - FORE * FORE) / (2 * UPPER * d), -1, 1),
  );
  const a = libm.atan2(toward[1], toward[0]) + s * bend;
  const elbow = add(top, [libm.cos(a), libm.sin(a)], UPPER);
  return [top, elbow, add(top, toward, d)];
};
const HAND_DOWN: Vec = X(1.62, -0.75);
const FORK_TOP = X(SHOULDER[0], SHOULDER[1]);
const FORK_DOWN = armOf(1, HAND_DOWN);
/** With the fork up: the elbow down and out at the side, come forward, and the hand by the mouth. */
const ELBOW_UP: Vec = X(1.4, 0.62);
const HAND_UP: Vec = X(0.62, 1.5);
/** The forearm's way, as it is seen, from the hand by the mouth down to the hand at the side: it turns out past the body, never across it. */
const FORE_UP = sub(HAND_UP, ELBOW_UP);
const FORE_DOWN = sub(FORK_DOWN[2]!, FORK_DOWN[1]!);
const TURN_UP = libm.atan2(FORE_UP[1], FORE_UP[0]);
const TURN_DOWN = libm.atan2(FORE_DOWN[1], FORE_DOWN[0]);
/** The fork's tip, by the mouth, at the start. */
const TIP_UP: Vec = X(0.26, 2.2);
const FORK_LONG = len(sub(TIP_UP, HAND_UP));
/** How far the fork hand has come down: up at 0, down by 1. */
const handDown = (c: number): number => eased(c, 0.55, 1.0);
/** The fork arm: shoulder, elbow and hand. */
const forkArm = (c: number): Vec[] => {
  const u = handDown(c);
  const elbow: Vec = [
    lerp(ELBOW_UP[0], FORK_DOWN[1]![0], u),
    lerp(ELBOW_UP[1], FORK_DOWN[1]![1], u),
  ];
  const a = lerp(TURN_UP, TURN_DOWN, u);
  const seen = lerp(len(FORE_UP), len(FORE_DOWN), u);
  return [FORK_TOP, elbow, add(elbow, [libm.cos(a), libm.sin(a)], seen)];
};
const handAt = (c: number): Vec => forkArm(c)[2]!;
const tipAt = (c: number): Vec => {
  const u = handDown(c);
  const up = libm.atan2(TIP_UP[1] - HAND_UP[1], TIP_UP[0] - HAND_UP[0]);
  const a = lerp(up, -Math.PI / 2 - 0.25, u);
  return add(handAt(c), [libm.cos(a), libm.sin(a)], FORK_LONG);
};
/** The fork, put away once the bite is in the mouth. */
const forkShown = (c: number): number => 1 - eased(c, 0.8, 1.0);

/** The shirt, with a sleeve run on from it over the top of each arm. */
const shirtOf = (arms: readonly (readonly Vec[])[]): Vec[] => {
  const sleeve = (s: 1 | -1, arm: readonly Vec[]): Vec[] => {
    const top = arm[0]!;
    const u = unit(sub(arm[1]!, top));
    const n: Vec = s < 0 ? [u[1], -u[0]] : [-u[1], u[0]];
    const end = add(top, u, SLEEVE_LONG);
    const out = [
      add(top, n, SLEEVE_HALF),
      add(end, n, SLEEVE_HALF),
      add(end, n, -SLEEVE_HALF),
      X(s * 1.08, 0.82),
    ];
    return s < 0 ? out : out.reverse();
  };
  const left = sleeve(-1, arms[0]!);
  const right = sleeve(1, arms[1]!);
  return [
    X(-0.3, 1.52),
    X(-0.78, 1.46),
    ...left,
    ...at([
      [-1.14, 0.1],
      [-1.2, -1.0],
      [-1.28, -1.8],
      [-1.3, -2.62],
      [0, -2.72],
      [1.3, -2.62],
      [1.28, -1.8],
      [1.2, -1.0],
      [1.14, 0.1],
    ]),
    ...right,
    X(0.78, 1.46),
    X(0.3, 1.52),
  ];
};

const childFront = (c: number): Element[] => {
  const open = mouthOpen(c);
  const fork = forkArm(c);
  const rest = armOf(-1, X(-1.62, -0.75));
  const tip = tipAt(c);
  const hand = handAt(c);
  const along = unit(sub(tip, hand));
  const across: Vec = [-along[1], along[0]];
  const tines = [-1, 0, 1].map((k): Vec[] => [
    add(add(tip, along, -0.12), across, 0.05 * k),
    add(add(tip, along, 0.04), across, 0.05 * k),
  ]);
  const face = (dx: number, dy: number): Vec => [
    HEAD_AT[0] + dx,
    HEAD_AT[1] + dy,
  ];
  const m = (dx: number, dy: number): Vec => [MOUTH[0] + dx, MOUTH[1] + dy];
  return [
    group({ key: "child" }, [
      facets([...LEGS], HUE.skin, { key: "legs" }),
      facets([[...SHORTS_AT]], SHORTS, { key: "shorts" }),
      facets([[...NECK]], darker(HUE.skin, 0.06), { key: "neck" }),
      strokes([rest.slice(0, 2), fork.slice(0, 2)], HUE.skin, 0.3, {
        key: "upperArms",
        cap: "round",
      }),
      shape([shirtOf([rest, fork])], HUE.shirt, { key: "shirt" }),
      strokes([rest.slice(1), fork.slice(1)], HUE.skin, 0.28, {
        key: "arms",
        cap: "round",
      }),
      ...shown("fork", forkShown(c), () => [
        strokes([[hand, add(tip, along, -0.1)]], FORK, 0.06, { key: "handle" }),
        strokes(tines, FORK, 0.03, { key: "tines" }),
      ]),
      dots(
        [
          [...rest[2]!, 0.16],
          [...hand, 0.16],
        ],
        HUE.skin,
        { key: "hands" },
      ),
      shape([[...HAIR_BACK]], HUE.hair, { key: "hairBack" }),
      shape([FACE], HUE.skin, { key: "face" }),
      shape([[...BANGS]], HUE.hair, { key: "hair" }),
      group({ key: "features" }, [
        dots(
          [
            [...face(-0.52, -0.3), 0.15],
            [...face(0.52, -0.3), 0.15],
          ],
          mix(HUE.skin, "#e8737c", 0.35),
          { key: "cheeks" },
        ),
        dots(
          [
            [...face(-0.32, 0.02), 0.095],
            [...face(0.32, 0.02), 0.095],
          ],
          HUE.eye,
          { key: "eyes" },
        ),
        dots(
          [
            [...face(-0.29, 0.06), 0.03],
            [...face(0.35, 0.06), 0.03],
          ],
          "#ffffff",
          { key: "shine" },
        ),
        strokes(
          [
            through([
              face(-0.04, -0.12),
              face(-0.07, -0.24),
              face(0.03, -0.27),
            ]),
          ],
          darker(HUE.skin, 0.16),
          0.035,
          { key: "nose" },
        ),
        group({ key: "mouth" }, [
          ...(open > 0.04
            ? [
                facets(
                  [
                    through(
                      [
                        m(-0.21, 0.04),
                        m(0, 0.03),
                        m(0.21, 0.04),
                        m(0.13, -0.08 - 0.08 * open),
                        m(0, -0.12 - 0.1 * open),
                        m(-0.13, -0.08 - 0.08 * open),
                      ],
                      6,
                      true,
                    ),
                  ],
                  darker(HUE.tongue, 0.45),
                  { key: "open" },
                ),
                dots([[...m(0, -0.07 - 0.07 * open), 0.07]], HUE.tongue, {
                  key: "tongue",
                }),
              ]
            : []),
          ...(open > 0.04
            ? []
            : [
                strokes(
                  [
                    through([
                      m(-0.24, 0.07),
                      m(-0.12, -0.02),
                      m(0, -0.04),
                      m(0.12, -0.02),
                      m(0.24, 0.07),
                    ]),
                  ],
                  HUE.ink,
                  0.045,
                  { key: "smile", cap: "round" },
                ),
              ]),
        ]),
      ]),
    ]),
  ];
};

// ----- The way the food goes ------------------------------------------------------------------------------

/** From the mouth down the throat and the food pipe to the stomach's door. */
const PIPE: readonly Vec[] = at([
  [0, 2.3],
  [0.0, 2.05],
  [0.02, 1.75],
  [0.05, 1.3],
  [0.06, 0.75],
  [0.1, 0.38],
  [0.2, 0.18],
]);
/** Through the stomach, from its door round its lower curve to its outlet. */
const STOMACH_WAY: readonly Vec[] = at([
  [0.2, 0.18],
  [0.45, 0.08],
  [0.66, -0.12],
  [0.64, -0.36],
  [0.42, -0.48],
  [0.1, -0.5],
  [-0.15, -0.46],
]);
/** The duodenum's C, round the head of the pancreas. */
const DUODENUM: readonly Vec[] = at([
  [-0.15, -0.46],
  [-0.42, -0.52],
  [-0.56, -0.74],
  [-0.48, -0.96],
  [-0.2, -1.03],
  [0.1, -0.98],
  [0.22, -0.92],
]);
/** The small intestine, wound through its place: drawn, and far shorter than it is. */
const ROWS = [-1.42, -1.67, -1.92, -2.17, -2.38];
const SPAN = 0.55;
const TURN = 0.68;
const SMALL: readonly Vec[] = at([
  [0.22, -0.92],
  [0.42, -1.05],
  [0.6, -1.28],
  ...ROWS.flatMap((y, i): [number, number][] => {
    const s = i % 2 === 0 ? 1 : -1;
    const next = ROWS[i + 1];
    return [
      [s * SPAN, y],
      [0, y + (i % 2 === 0 ? 0.015 : -0.015)],
      [-s * SPAN, y],
      ...(next === undefined
        ? ([[-0.75, y + 0.01]] as [number, number][])
        : ([[-s * TURN, (y + next) / 2]] as [number, number][])),
    ];
  }),
  [-0.86, -2.36],
]);
/** The large intestine: up the child's right, across, down its left, and the rectum. */
const LARGE: readonly Vec[] = at([
  [-0.86, -2.36],
  [-0.97, -2.2],
  [-1.0, -1.7],
  [-0.98, -1.25],
  [-0.88, -1.08],
  [-0.5, -1.2],
  [0, -1.24],
  [0.5, -1.18],
  [0.9, -1.02],
  [1.0, -1.3],
  [1.0, -1.8],
  [0.97, -2.3],
  [0.7, -2.52],
  [0.3, -2.5],
  [0.04, -2.66],
  [0, -2.92],
  [0, -3.18],
]);
/** Out, at the bottom. */
const OUT: readonly Vec[] = at([
  [0, -3.18],
  [0, -3.34],
]);

const LINES = [PIPE, STOMACH_WAY, DUODENUM, SMALL, LARGE, OUT].map((l) =>
  through(l, 6),
);
/** The whole way, one line. */
export const WAY: readonly Vec[] = LINES.flatMap((l, i) =>
  i === 0 ? l : l.slice(1),
);
const lengthOf = (l: readonly Vec[]): number =>
  l.slice(1).reduce((sum, p, i) => sum + len(sub(p, l[i]!)), 0);
const TOTAL = lengthOf(WAY);
const STARTS = LINES.reduce<number[]>(
  (acc, l) => [...acc, acc.at(-1)! + lengthOf(l)],
  [0],
);
/** A share of the whole way, where a share of one part is. */
const onPart = (part: number, u: number): number =>
  lerp(STARTS[part]!, STARTS[part + 1]!, u) / TOTAL;
export const pointAt = (s: number): Vec =>
  stretch(WAY, 0, clamp(s, 1e-6, 1)).at(-1)!;
/** Which way the way goes at a share of it. */
const headingAt = (s: number): Vec =>
  unit(sub(pointAt(Math.min(1, s + 0.003)), pointAt(Math.max(0, s - 0.003))));

// ----- The bite ----------------------------------------------------------------------------------------------

/** The bite at a count: where along the way its front is, how long a stretch it fills, how wide it is, and its color. */
interface Bite {
  readonly at: number;
  readonly long: number;
  readonly wide: number;
  readonly color: string;
}
const BITES: readonly Bite[] = [
  { at: 0, long: 0, wide: 0.34, color: "#d9853a" },
  { at: 0, long: 0, wide: 0.27, color: "#e09a52" },
  { at: onPart(0, 0.36), long: 0.016, wide: 0.25, color: "#e09a52" },
  { at: onPart(1, 0.74), long: 0.03, wide: 0.28, color: "#e0b35c" },
  { at: onPart(2, 0.72), long: 0.035, wide: 0.13, color: "#c9b648" },
  { at: onPart(3, 0.47), long: 0.06, wide: 0.09, color: "#e7d38a" },
  { at: onPart(4, 0.62), long: 0.035, wide: 0.19, color: "#8f5a2b" },
  { at: 1, long: 0.012, wide: 0.19, color: "#6e4322" },
];
/** Where the bite is at a count: eased from one count's to the next. */
export const biteAt = (c: number): Bite => {
  const i = Math.min(Math.floor(c), LAST - 1);
  const t = eased(c - i, 0.15, 0.85);
  const [a, b] = [BITES[i]!, BITES[i + 1]!];
  return {
    at: lerp(a.at, b.at, t),
    long: lerp(a.long, b.long, t),
    wide: lerp(a.wide, b.wide, t),
    color: mix(a.color, b.color, t),
  };
};
/** Before it is in the mouth it is on the fork. */
export const biteCenter = (c: number): Vec =>
  c < 1
    ? add(
        tipAt(Math.min(c, 0.55)),
        sub(MOUTH, tipAt(Math.min(c, 0.55))),
        eased(c, 0.5, 0.9),
      )
    : pointAt(biteAt(c).at);

const biteEl = (c: number): Element[] => {
  const b = biteAt(c);
  if (c < 1) {
    const o = biteCenter(c);
    const r = lerp(0.2, 0.14, eased(c, 0.5, 0.9));
    const lump = Array.from({ length: 9 }, (_, i): Vec => {
      const a = (i / 9) * 2 * Math.PI + 0.3;
      const k = 1 + 0.14 * libm.sin(3 * a + 1);
      return [o[0] + r * k * libm.cos(a), o[1] + r * 0.85 * k * libm.sin(a)];
    });
    return [
      group({ key: "bite" }, [
        shape([lump], b.color, { key: "body" }),
        dots(
          [[o[0] - 0.05, o[1] + 0.05, r * 0.3]],
          mix(b.color, "#ffffff", 0.45),
          {
            key: "shine",
          },
        ),
      ]),
    ];
  }
  const front = pointAt(b.at);
  const run =
    b.long < 1e-4
      ? [front, add(front, [0, 0.001])]
      : stretch(WAY, Math.max(1e-6, b.at - b.long), b.at);
  const soup = soupOf(c);
  return [
    group(
      {
        key: "bite",
        ...(soup > 0
          ? { opacity: Math.round(1000 * (1 - 0.8 * soup)) / 1000 }
          : {}),
      },
      [
        strokes([run], darker(b.color, 0.3), b.wide + 0.06, {
          key: "edge",
          cap: "round",
        }),
        strokes([run], b.color, b.wide, { key: "body", cap: "round" }),
      ],
    ),
  ];
};

// ----- The gut, quiet but where the bite is -----------------------------------------------------------------

const tube = (
  key: string,
  l: readonly Vec[],
  width: number,
  on: number,
): Element =>
  group({ key }, [
    strokes([l], edgeOr(on), width + 0.05, {
      key: "edge",
      cap: "round",
    }),
    strokes([l], wallOr(on), width, { key: "wall", cap: "round" }),
  ]);

/** How far behind the bite the food pipe is squeezed. */
export const SQUEEZE_BEHIND = 0.32;
/** The food pipe's half width at a height: narrowed just behind the bite as it goes down, wide round it. */
export const pipeHalfAt = (c: number, y: number): number => {
  if (!(c > 1.6 && c < 2.95)) {
    return 0.085;
  }
  const dy = y - pointAt(biteAt(c).at)[1];
  const back = dy - SQUEEZE_BEHIND;
  return (
    0.085 +
    0.06 * libm.exp(-(dy * dy) / 0.018) -
    0.05 * libm.exp(-(back * back) / 0.008)
  );
};
/** Where the food pipe is drawn from: the throat, below the jaw. */
const PIPE_FROM = (() => {
  const l = LINES[0]!;
  const all = lengthOf(l);
  let run = 0;
  for (let i = 1; i < l.length; i += 1) {
    run += len(sub(l[i]!, l[i - 1]!));
    if (l[i]![1] <= 1.62) {
      return run / all;
    }
  }
  return 0;
})();
/** The food pipe, from the neck down. */
const pipeEl = (c: number): Element => {
  const l = stretch(LINES[0]!, PIPE_FROM, 1);
  const on = lit(c, 2);
  const half = (u: number): number =>
    pipeHalfAt(c, l[Math.round(u * (l.length - 1))]![1]);
  return group({ key: "foodPipe" }, [
    shape([ribbon(l, (u) => half(u) + 0.025)], edgeOr(on), {
      key: "edge",
    }),
    shape([ribbon(l, half)], wallOr(on), { key: "wall" }),
  ]);
};
/** Where the food pipe is squeezed, just behind the bite, as it goes down. */
const squeezeAt = (c: number): Vec => {
  const y = pointAt(biteAt(c).at)[1] + SQUEEZE_BEHIND;
  const x = LINES[0]!.reduce((best, p) =>
    Math.abs(p[1] - y) < Math.abs(best[1] - y) ? p : best,
  )[0];
  return [x, y];
};
const squeezeEl = (c: number): Element[] => {
  const u = eased(c, 1.6, 1.8) * (1 - eased(c, 2.75, 2.95));
  const [x, y] = squeezeAt(c);
  const chevron = (s: 1 | -1): Vec[] => [
    [x + s * 0.34, y + 0.09],
    [x + s * 0.2, y],
    [x + s * 0.34, y - 0.09],
  ];
  return shown("squeeze", u, () => [
    strokes([chevron(1), chevron(-1)], GUT_EDGE, 0.045, { key: "marks" }),
  ]);
};

export const STOMACH: readonly Vec[] = through(
  at([
    [0.06, 0.32],
    [0.45, 0.36],
    [0.8, 0.12],
    [0.9, -0.22],
    [0.72, -0.56],
    [0.25, -0.66],
    [-0.12, -0.62],
    [-0.28, -0.48],
    [-0.12, -0.34],
    [0.2, -0.36],
    [0.38, -0.2],
    [0.3, 0.04],
    [0.08, 0.12],
  ]),
  6,
  true,
);
const STOMACH_IN: readonly Vec[] = through(
  at([
    [0.1, 0.26],
    [0.44, 0.29],
    [0.73, 0.1],
    [0.82, -0.21],
    [0.67, -0.5],
    [0.25, -0.59],
    [-0.1, -0.56],
    [-0.2, -0.48],
    [-0.08, -0.41],
    [0.22, -0.43],
    [0.45, -0.22],
    [0.36, 0.08],
    [0.12, 0.18],
  ]),
  6,
  true,
);
export const LIVER_AT: readonly Vec[] = through(
  at([
    [-0.94, 0.44],
    [-0.55, 0.52],
    [-0.15, 0.46],
    [-0.06, 0.3],
    [-0.3, 0.0],
    [-0.58, -0.25],
    [-0.86, -0.34],
    [-0.98, -0.15],
    [-1.0, 0.15],
  ]),
  6,
  true,
);
export const GALL_AT: readonly Vec[] = oval(
  X(-0.62, -0.3),
  0.16,
  0.085,
  16,
  -0.55,
);
export const PANCREAS_AT: readonly Vec[] = through(
  at([
    [-0.42, -0.78],
    [-0.3, -0.66],
    [0.2, -0.66],
    [0.78, -0.6],
    [0.96, -0.6],
    [0.98, -0.7],
    [0.84, -0.75],
    [0.3, -0.8],
    [-0.18, -0.88],
  ]),
  6,
  true,
);
/** Where the juices come into the duodenum, and the ducts that bring them. */
export const PAPILLA: Vec = X(-0.5, -0.8);
export const BILE_DUCT: readonly Vec[] = through([
  X(-0.58, -0.36),
  X(-0.66, -0.52),
  X(-0.62, -0.7),
  PAPILLA,
]);
export const PANCREAS_DUCT: readonly Vec[] = through([
  X(0.74, -0.64),
  X(0.2, -0.73),
  X(-0.2, -0.78),
  PAPILLA,
]);
/** The blood that takes up what the small intestine lets through: a branch between each pair of loops, joined in the vein that goes up to the liver. */
const TRUNK_X = 0.3;
const BRANCHES: readonly (readonly Vec[])[] = ROWS.slice(0, -1).map((y, i) =>
  at([
    [-0.5, (y + ROWS[i + 1]!) / 2],
    [TRUNK_X, (y + ROWS[i + 1]!) / 2],
  ]),
);
const VEIN: readonly Vec[] = through(
  at([
    [TRUNK_X, -2.27],
    [TRUNK_X, -1.5],
    [TRUNK_X - 0.02, -1.1],
    [0.0, -0.6],
    [-0.3, -0.1],
  ]),
);

const juiceEl = (c: number): Element[] => {
  const on = lit(c, 4);
  const flow = (key: string, l: readonly Vec[], color: string): Element =>
    dots(
      Array.from({ length: 4 }, (_, k): [number, number, number] => {
        const p = stretch(l, 0, Math.max(1e-6, frac(k / 4 + c * 2))).at(-1)!;
        return [p[0], p[1], 0.045];
      }),
      color,
      { key },
    );
  return shown("juices", on, () => [
    flow("bile", BILE_DUCT, darker(BILE, 0.1)),
    flow("pancreatic", PANCREAS_DUCT, darker(JUICE, 0.1)),
  ]);
};

const helpersEl = (c: number): Element[] => {
  const on = lit(c, 4);
  return [
    group({ key: "liver" }, [
      shape([[...LIVER_AT]], litOr(LIVER, on), { key: "body" }),
    ]),
    group({ key: "pancreas" }, [
      shape([[...PANCREAS_AT]], litOr(PANCREAS, on), { key: "body" }),
    ]),
    group({ key: "ducts" }, [
      strokes([BILE_DUCT], litOr(BILE, on), 0.05, { key: "bile" }),
      strokes([PANCREAS_DUCT], litOr(JUICE, on), 0.05, { key: "juice" }),
    ]),
    group({ key: "gallbladder" }, [
      facets([[...GALL_AT]], litOr(GALL, on), { key: "body" }),
    ]),
  ];
};

/** How much the bite is soup in the stomach. */
const soupOf = (c: number): number =>
  eased(c, 2.45, 2.85) * (1 - eased(c, 3.3, 3.75));
/** The stomach's churning: its soup, and the way it is turned. */
const soupEl = (c: number): Element[] => {
  const u = soupOf(c);
  const b = biteAt(c);
  const level = 0.12;
  const turn = c * 2.2;
  const swirl = Array.from({ length: 12 }, (_, i): Vec => {
    const a = turn + (i / 12) * 1.5 * Math.PI;
    return [MID + 0.55 + 0.17 * libm.cos(a), -0.28 + 0.12 * libm.sin(a)];
  });
  const end = swirl.at(-1)!;
  const dir = unit(sub(end, swirl.at(-2)!));
  const side: Vec = [-dir[1], dir[0]];
  return shown("soup", u, () => [
    group(
      {
        key: "fill",
        clip: at([
          [-0.4, level],
          [1.0, level],
          [1.0, -0.8],
          [-0.4, -0.8],
        ]),
      },
      [facets([[...STOMACH_IN]], b.color, { key: "body" })],
    ),
    strokes([swirl], darker(b.color, 0.35), 0.04, { key: "churn" }),
    facets(
      [[add(end, dir, 0.08), add(end, side, 0.055), add(end, side, -0.055)]],
      darker(b.color, 0.35),
      { key: "head" },
    ),
  ]);
};

const gutEl = (c: number): Element[] => {
  const stomachOn = lit(c, 3);
  return [
    ...helpersEl(c),
    tube("largeIntestine", stretch(LINES[4]!, 0, 0.84), 0.26, lit(c, 6)),
    tube("rectum", stretch(LINES[4]!, 0.83, 1), 0.24, lit(c, 6, 7)),
    group({ key: "blood" }, [
      strokes([...BRANCHES, VEIN], litOr(BLOOD, lit(c, 5)), 0.055, {
        key: "veins",
      }),
    ]),
    tube("smallIntestine", LINES[3]!, 0.13, lit(c, 5)),
    tube("duodenum", LINES[2]!, 0.15, lit(c, 4)),
    group({ key: "stomach" }, [
      shape([[...STOMACH]], edgeOr(stomachOn), { key: "edge" }),
      shape([[...STOMACH_IN]], wallOr(stomachOn), { key: "wall" }),
    ]),
    pipeEl(c),
    ...juiceEl(c),
  ];
};

/** Where drops leave the gut beside the bite, each from its wall outward as far as `far`. */
const leaving = (c: number, far: number): [number, number, number][] => {
  const b = biteAt(c);
  return Array.from({ length: 8 }, (_, k): [number, number, number] => {
    const t = frac(k / 8 + c * 1.7);
    const s = b.at - (Math.floor(k / 2) / 4) * b.long;
    const p = pointAt(s);
    const d = headingAt(s);
    const side = k % 2 === 0 ? 1 : -1;
    const n: Vec = [-d[1] * side, d[0] * side];
    return [...add(p, n, lerp(0.07, far, t)), t] as [number, number, number];
  });
};
const NUTRIENT_FAR = 0.13;
/** The good parts on their way into the blood: out of the gut beside the bite, and up the vein to the liver. */
export const nutrientsAt = (c: number): Vec[] => [
  ...leaving(c, NUTRIENT_FAR).map(([x, y]): Vec => [x, y]),
  ...Array.from({ length: 5 }, (_, k): Vec =>
    stretch(VEIN, 0, Math.max(1e-6, frac(k / 5 + c * 0.9))).at(-1)!,
  ),
];
/** What leaves the gut: the good parts into the blood at 5; the water, at 6, the close-up of the wall tells. */
const leavingEl = (c: number): Element[] => {
  const into = eased(c, 4.6, 4.9) * (1 - eased(c, 5.3, 5.6));
  return [
    ...shown("nutrients", into, () => {
      const all = nutrientsAt(c).map(([x, y]): [number, number, number] => [
        x,
        y,
        0.05,
      ]);
      return [
        dots(
          all.map(([x, y, r]): [number, number, number] => [x, y, r + 0.018]),
          darker(NUTRIENT, 0.35),
          { key: "rims" },
        ),
        dots(all, NUTRIENT, { key: "dots" }),
      ];
    }),
  ];
};

// ----- The throat, close up, from the side --------------------------------------------------------------------

const REST: Pose = { air: 0, chest: 0, throat: 0.7, jaw: 0, tip: 0, shut: 0 };
const LENS: Vec = [-5.15, 1.75];
const LENS_R = 1.5;
const ZOOM = 1.55;
/** The middle of what the lens shows, in the side drawing. */
const THROAT_SIDE: Vec = head(REST)([-0.25, -1.5]);
const inLens = (p: Vec): Vec => add(LENS, sub(p, THROAT_SIDE), ZOOM);
/** The food pipe, behind the windpipe, in the side drawing's own units. */
const GULLET_SIDE: readonly Vec[] = through([
  [-0.38, -1.2],
  [-0.58, -1.52],
  [-0.65, -1.9],
  [-0.73, -2.4],
  [-0.93, -3.0],
]);
/** The way a mouthful goes: over the tongue, down the throat, past the flap and into the food pipe. */
const SWALLOW_SIDE: readonly Vec[] = through([
  [0.95, -0.4],
  [0.45, -0.34],
  [0.12, -0.6],
  [-0.18, -0.86],
  [-0.3, -1.08],
  [-0.46, -1.33],
  [-0.6, -1.6],
  [-0.65, -1.95],
  [-0.71, -2.35],
]);
/** The flap over the windpipe, the epiglottis: up to breathe, down over it as food goes by. */
/** How far along its way in the close-up the mouthful has gone. */
export const swallowAt = (c: number): number => eased(c, 1.2, 2.3);
/** Where along that way the mouthful passes the flap, from the throat into the food pipe. */
export const PAST_FLAP: readonly [number, number] = [0.5, 0.75];
export const flapAt = (c: number): number =>
  eased(c, 1.45, 1.75) * (1 - eased(c, 2.3, 2.6));
const throatIn = (c: number): number =>
  eased(c, 1.05, 1.35) * (1 - eased(c, 2.4, 2.75));
/** Where the food pipe's name ends, outside the round. */
const FOOD_SAID: Vec = add(LENS, [-1.05, -1.2]);
/** Lines from the round to the neck, where it is. */
const pointing = (to: Vec, r: number): Element => {
  const [dx, dy] = sub(LENS, to);
  const d = Math.hypot(dx, dy);
  const turn = libm.atan2(dy, dx);
  const lean = libm.acos((LENS_R - r) / d);
  const ends = ([1, -1] as const).map((s): Vec[] => {
    const a = turn + s * (Math.PI - lean);
    const u: Vec = [-libm.cos(a), -libm.sin(a)];
    return [add(to, u, r), add(LENS, u, LENS_R)];
  });
  return strokes(
    [[...oval(to, r, r, 28), oval(to, r, r, 28)[0]!], ...ends],
    RIM,
    0.03,
    {
      key: "lines",
    },
  );
};
const throatEl = (c: number): Element[] => {
  const h = head(REST);
  const down = flapAt(c);
  const base: Vec = [0.02, -1.45];
  const tip: Vec = [lerp(-0.06, -0.3, down), lerp(-1.05, -1.52, down)];
  const leaf = through([
    base,
    [lerp(0.04, -0.12, down), lerp(-1.25, -1.44, down)],
    tip,
  ]);
  const p = stretch(SWALLOW_SIDE, 0, Math.max(1e-6, swallowAt(c))).at(-1)!;
  const ring = oval(LENS, LENS_R, LENS_R, 72);
  return shown("throatClose", throatIn(c), () => [
    pointing(X(0, 1.68), 0.2),
    facets([ring], "#f7f1ea", { key: "glass" }),
    group({ key: "view", clip: P.circle(LENS[0], LENS[1], LENS_R - 0.02) }, [
      group(
        {
          at: sub(LENS, [THROAT_SIDE[0] * ZOOM, THROAT_SIDE[1] * ZOOM]),
          scale: ZOOM,
        },
        [
          ...childSide(REST, 0),
          group({ key: "gullet" }, [
            strokes([GULLET_SIDE.map(h)], HUE.lining, 0.2, {
              key: "wall",
              cap: "round",
            }),
            strokes([GULLET_SIDE.map(h)], GUT, 0.13, {
              key: "inside",
              cap: "round",
            }),
          ]),
          group({ key: "flap" }, [
            strokes([leaf.map(h)], HUE.fold, 0.085, {
              key: "body",
              cap: "round",
            }),
          ]),
          group({ key: "mouthful" }, [
            dots([[...h(p), 0.1]], darker("#e09a52", 0.3), { key: "edge" }),
            dots([[...h(p), 0.075]], "#e09a52", { key: "body" }),
          ]),
        ],
      ),
    ]),
    strokes([[...ring, ring[0]!]], RIM, 0.05, { key: "rim" }),
    word("airSaid", "air", inLens(h([-0.24, -2.2])), 0.24, "center", HUE.ink),
    strokes([[FOOD_SAID, inLens(h([-0.72, -2.3]))]], LEADER, 0.025, {
      key: "foodLeader",
    }),
    word("foodSaid", "food", add(FOOD_SAID, [-0.08, -0.09]), 0.24, "right"),
    ...shown("flapSaid", down, () => [
      strokes(
        [[inLens(h([0.42, -1.65])), inLens(h([0.03, -1.44]))]],
        HUE.ink,
        0.02,
        {
          key: "flapLeader",
        },
      ),
      word(
        "flapName",
        "flap",
        inLens(h([0.62, -1.72])),
        0.24,
        "center",
        HUE.ink,
      ),
    ]),
    word(
      "throatSaid",
      "your throat, from the side",
      [LENS[0], LENS[1] - LENS_R - 0.34],
      0.26,
    ),
    ...shown("coughSaid", eased(c, 1.5, 1.8), () =>
      ["food that goes the", "wrong way makes", "you cough"].map((l, i) =>
        word(
          `wrongWay${i}`,
          l,
          [LENS[0], LENS[1] - LENS_R - 0.72 - 0.3 * i],
          0.24,
        ),
      ),
    ),
  ]);
};

// ----- The gut's wall, close up: what leaves it ---------------------------------------------------------------

/** When the small intestine's wall is close up, at 5, and the large intestine's, at 6. */
const nutrientsIn = (c: number): number =>
  eased(c, 4.5, 4.8) * (1 - eased(c, 5.35, 5.6));
const waterIn = (c: number): number =>
  eased(c, 5.6, 5.9) * (1 - eased(c, 6.35, 6.6));
/** A place in the round, from its middle. */
const inRound = (x: number, y: number): Vec => [LENS[0] + x, LENS[1] + y];
/** The fingers of the small intestine's wall, the villi, where they stand. */
const VILLI = [-1.2, -0.6, 0, 0.6, 1.2];
const WALL_TOP = 0.22;
const WALL_BOTTOM = -0.35;
const VESSEL_TOP = -0.55;
const VESSEL_BOTTOM = -0.95;
/** Where a piece that leaves is, `t` of its way: down through the wall into the blood, then off along it. */
const throughWall = (x: number, t: number): Vec =>
  t < 0.55
    ? inRound(x, lerp(0.95, -0.75, t / 0.55))
    : inRound(x + ((t - 0.55) / 0.45) * 1.8, -0.75);
export const LEAVING_X = [-1.2, -0.6, 0, 0.6, 1.2, -0.9, 0.3];
/** Where the words name what leaves: on the first piece, in the blood, at the count its close-up is drawn at. */
export const NAMED_AT = inRound(-0.6, -0.75);
/** How far along its way the first piece is when its round is named. */
const NAMED_T = 0.7;
/** Where what leaves the gut is in the round drawn at count `k`. */
export const throughWallAt = (c: number, k: number): Vec[] =>
  LEAVING_X.map((x, i) =>
    throughWall(x, frac(i / LEAVING_X.length + (c - k) * 0.9 + NAMED_T)),
  );
/** The luminance of a color, for which ink reads on it. */
const luminance = (hex: string): number => {
  const ch = [1, 3, 5].map((i) => {
    const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : libm.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0]! + 0.7152 * ch[1]! + 0.0722 * ch[2]!;
};
/** The words' ink on a ground: the dark ink or white, whichever reads the better on it. */
export const inkOn = (ground: string): string => {
  const l = luminance(ground);
  return (l + 0.05) / (luminance(HUE.ink) + 0.05) >= 1.05 / (l + 0.05)
    ? HUE.ink
    : "#ffffff";
};
const wallLens = (
  key: string,
  u: number,
  c: number,
  k: number,
  inside: string,
  villi: boolean,
  what: string,
  color: string,
): Element[] =>
  shown(key, u, () => {
    const wall: Vec[] = [
      inRound(-1.6, WALL_BOTTOM),
      inRound(-1.6, WALL_TOP),
      ...(villi
        ? VILLI.flatMap((x): Vec[] => [
            inRound(x - 0.17, WALL_TOP),
            inRound(x - 0.13, 0.6),
            inRound(x, 0.72),
            inRound(x + 0.13, 0.6),
            inRound(x + 0.17, WALL_TOP),
          ])
        : [inRound(-0.8, WALL_TOP + 0.06), inRound(0.8, WALL_TOP - 0.06)]),
      inRound(1.6, WALL_TOP),
      inRound(1.6, WALL_BOTTOM),
    ];
    const ring = oval(LENS, LENS_R, LENS_R, 72);
    const rect = (y0: number, y1: number): Vec[] => [
      inRound(-1.6, y0),
      inRound(1.6, y0),
      inRound(1.6, y1),
      inRound(-1.6, y1),
    ];
    const cells = Array.from(
      { length: 6 },
      (_, k): [number, number, number] => {
        const p = inRound(-1.6 + 3.2 * frac(k / 6 + c * 0.6), -0.75);
        return [p[0], p[1] + (k % 2 === 0 ? 0.06 : -0.06), 0.075];
      },
    );
    const pieces = throughWallAt(c, k).map(
      ([x, y]): [number, number, number] => [x, y, 0.075],
    );
    const said = inRound(-0.3, -1.72);
    return [
      pointing(biteCenter(c), 0.24),
      facets([ring], "#f7f1ea", { key: "glass" }),
      group({ key: "view", clip: P.circle(LENS[0], LENS[1], LENS_R - 0.02) }, [
        facets([rect(WALL_TOP - 0.1, 1.6)], inside, { key: "inside" }),
        shape([wall], GUT, { key: "wall" }),
        facets([rect(VESSEL_BOTTOM, VESSEL_TOP)], mix(BLOOD, "#ffffff", 0.6), {
          key: "vessel",
        }),
        strokes(
          [
            [inRound(-1.6, VESSEL_TOP), inRound(1.6, VESSEL_TOP)],
            [inRound(-1.6, VESSEL_BOTTOM), inRound(1.6, VESSEL_BOTTOM)],
          ],
          BLOOD,
          0.05,
          { key: "vesselWall" },
        ),
        dots(cells, BLOOD, { key: "cells" }),
        dots(
          pieces.map(([x, y, r]): [number, number, number] => [x, y, r + 0.02]),
          darker(color, 0.35),
          { key: "rims" },
        ),
        group({ key: what === "water" ? "water" : "pieces" }, [
          dots(pieces, color, { key: "dots" }),
        ]),
      ]),
      strokes([[...ring, ring[0]!]], RIM, 0.05, { key: "rim" }),
      word(
        "insideSaid",
        "inside the gut",
        inRound(0, 1.05),
        0.24,
        "center",
        inkOn(inside),
      ),
      word("wallSaid", "wall", inRound(-0.9, -0.12), 0.24, "center", HUE.ink),
      word("bloodSaid", "blood", inRound(0, -1.22), 0.24, "center", HUE.ink),
      strokes([[said, NAMED_AT]], LEADER, 0.025, {
        key: "whatLeader",
      }),
      word("whatSaid", what, add(said, [0, -0.2]), 0.24),
      word(
        "roundSaid",
        "its wall, close up",
        [LENS[0], LENS[1] + LENS_R + 0.22],
        0.26,
      ),
    ];
  });
const leavingCloseEl = (c: number): Element[] => [
  ...wallLens(
    "nutrientsClose",
    nutrientsIn(c),
    c,
    5,
    mix(BITES[5]!.color, "#ffffff", 0.25),
    true,
    "nutrients",
    NUTRIENT,
  ),
  ...wallLens(
    "waterClose",
    waterIn(c),
    c,
    6,
    BITES[6]!.color,
    false,
    "water",
    WATER,
  ),
];

// ----- The words ---------------------------------------------------------------------------------------------

/** For each count: what happens, in a word, the part's name, and a few words on it. */
const SAID: readonly (readonly [string, string, readonly string[]])[] = [
  [
    "one bite",
    "",
    ["Where does food go after", "you eat it? Let's follow", "one bite."],
  ],
  ["chew", "mouth", ["Teeth crush it, and spit", "makes it soft and wet."]],
  [
    "swallow",
    "food pipe",
    [
      "A flap shuts the windpipe.",
      "The food pipe squeezes it",
      "down in about 10 seconds.",
    ],
  ],
  [
    "churn",
    "stomach",
    ["Your tummy, the stomach,", "churns it with juices", "into a thick soup."],
  ],
  [
    "help from the side",
    "small intestine",
    [
      "The liver and pancreas",
      "pour in juices. Food never",
      "goes through them.",
    ],
  ],
  [
    "soak up",
    "small intestine",
    [
      "The good parts pass into",
      "your blood. This tube is",
      "about 7 meters long in a",
      "grown-up!",
    ],
  ],
  [
    "dry out",
    "large intestine",
    ["Water goes back into your", "blood. What's left is poop."],
  ],
  [
    "out",
    "bottom",
    ["Poop comes out of your", "bottom when you go to", "the toilet."],
  ],
];
const PANEL_X = 2.7;
/** How much of a count's words show: whole near it, gone halfway to the next. */
const sayOf = (c: number, k: number): number =>
  clamp((0.5 - Math.abs(c - k)) / 0.2, 0, 1);
/** What is said at a count when the food is drawn up close: for a student, the place and what works there, the part named under the child, and the enzymes by name. */
const ENZYMES_SAID: Readonly<
  Record<number, readonly [string, string, readonly string[]]>
> = {
  0: [
    "one bite",
    "",
    [
      "The starch, protein and fat in food are too big to",
      "pass into the blood. Enzymes cut them up. Each fits",
      "its own kind, and none is used up.",
    ],
  ],
  1: [
    "mouth: amylase",
    "mouth",
    [
      "Amylase in spit cuts starch: it cuts a bond, lets",
      "go, and cuts again. The enzyme is not used up.",
    ],
  ],
  2: [
    "food pipe: amylase goes on",
    "food pipe",
    ["Amylase goes on cutting starch on the way down."],
  ],
  3: [
    "stomach: pepsin",
    "stomach",
    [
      "The stomach's acid stops amylase. Pepsin, made in",
      "the stomach's wall, needs that acid: it cuts protein.",
    ],
  ],
  4: [
    "small intestine: the pancreas's enzymes",
    "small intestine",
    [
      "The pancreas sends amylase, trypsin and lipase. Bile",
      "is not an enzyme: it breaks fat into small drops, so",
      "lipase can reach it and cut its tails off.",
    ],
  ],
  5: [
    "the wall: the last cuts",
    "small intestine",
    [
      "Enzymes on the wall, maltase and peptidase, make the",
      "last cuts. Single sugars and amino acids pass into the",
      "blood; fatty acids go into the wall.",
    ],
  ],
  6: [
    "large intestine: water",
    "large intestine",
    [
      "Water goes back into the blood. What is left is",
      "stool, which leaves the body.",
    ],
  ],
};
const said = (c: number, enzymes: boolean): Element[] => {
  const k = clamp(Math.round(c), 0, LAST);
  const [what, part, told] = SAID[k]!;
  if (enzymes) {
    const [heading, place, lines] = ENZYMES_SAID[k] ?? [what, part, told];
    return shown(`said${k}`, sayOf(c, k), () => [
      word("what", heading, [UP_X, 3.6], 0.42, "left"),
      ...lines.map((l, i) =>
        word(`line${i}`, l, [UP_X, 3.08 - 0.36 * i], 0.27, "left"),
      ),
      ...(place === ""
        ? []
        : [word("part", place, [SMALL_MID, -2.95], 0.27, "center")]),
    ]);
  }
  const lines = told;
  const o = biteCenter(c);
  return shown(`said${k}`, sayOf(c, k), () => [
    word("what", what, [PANEL_X, 3.35], 0.42, "left"),
    ...lines.map((l, i) =>
      word(`line${i}`, l, [PANEL_X, 2.8 - 0.38 * i], 0.28, "left"),
    ),
    ...(part === "" || k === 4
      ? []
      : [
          strokes([[add(o, [0.2, 0]), [0.47, o[1]]]], LEADER, 0.025, {
            key: "leader",
          }),
          word("part", part, [0.55, o[1] - 0.09], 0.27, "left"),
        ]),
  ]);
};

/** The parts that help from the side, named while they do. */
const helperWords = (c: number): Element[] =>
  shown("helpersSaid", sayOf(c, 4), () => {
    const named4: readonly [string, string, number, Vec][] = [
      ["liverName", "liver", 0.55, X(-1.0, 0.1)],
      ["gallName", "gallbladder", 0.05, X(-0.72, -0.3)],
      ["pancreasName", "pancreas", -0.45, X(-0.25, -0.74)],
      ["duodenumName", "small intestine", -0.95, X(-0.5, -0.92)],
    ];
    const x = MID - 2.15;
    return named4.flatMap(([key, s, y, to]) => [
      strokes([[[x + 0.08, y + 0.09], to]], LEADER, 0.025, {
        key: `${key}Leader`,
      }),
      word(key, s, [x, y], 0.25, "right"),
    ]);
  });

/** How long each part takes, as a bar per part: dark to the shortest time measured, pale on to the longest. */
const HOURS: readonly (readonly [string, string, number, number, number])[] = [
  ["stomachHours", "tummy: 40 minutes to 4 hours", 0.67, 4, 3],
  ["smallHours", "small intestine: 3 to 7 hours", 3.3, 7, 5],
  ["largeHours", "large intestine: 16 to 29 hours", 15.9, 28.9, 6],
];
const TIME_X = 2.7;
const BAR_TOP = -0.95;
const PER_HOUR = 3.6 / 28.9;
const timeEl = (c: number): Element[] => {
  const rows = HOURS.flatMap(([key, s, lo, hi, k], i) => {
    const u = eased(c, k - 0.45, k - 0.1);
    const y = BAR_TOP - 0.85 * i;
    const bar = (a: number, b: number): Vec[] => [
      [TIME_X + a * PER_HOUR * u, y - 0.26],
      [TIME_X + b * PER_HOUR * u, y - 0.26],
      [TIME_X + b * PER_HOUR * u, y - 0.08],
      [TIME_X + a * PER_HOUR * u, y - 0.08],
    ];
    return shown(key, u, () => [
      word("said", s, [TIME_X, y], 0.25, "left"),
      facets([bar(0, lo)], "#b06a3b", { key: "least" }),
      facets([bar(lo, hi)], "#e7b88f", { key: "most" }),
    ]);
  });
  return [
    ...shown("hoursSaid", eased(c, 2.55, 2.9), () => [
      word(
        "hours",
        "how long each part takes",
        [TIME_X, BAR_TOP + 0.5],
        0.28,
        "left",
      ),
    ]),
    ...rows,
    ...shown("tripSaid", eased(c, 6.55, 6.9), () => [
      word(
        "trip",
        "the whole trip: 1 to 1½ days",
        [TIME_X, BAR_TOP - 0.85 * 3],
        0.25,
        "left",
      ),
    ]),
  ];
};

// ----- The food up close, and the enzymes that cut it (digestive_enzymes) --------------------------------------

/** With "enzymes" the child is drawn small and quiet at the left, its middle at SMALL_MID, and the food up close beside it. */
const SMALL_S = 0.55;
const SMALL_MID = -5.7;
const SMALL_AT: Vec = [SMALL_MID - SMALL_S * MID, -0.3];
/** A point of the child as it is drawn small. */
const small = (p: Vec): Vec => [
  SMALL_AT[0] + SMALL_S * p[0],
  SMALL_AT[1] + SMALL_S * p[1],
];
/** Where the words and the rows' names begin, and the first piece of each chain. */
const UP_X = -3.3;
const CHAIN_X = -1.75;
const ROW_Y = { starch: 1.1, protein: -0.45, fat: -2.0 } as const;
/** The small intestine's wall, drawn at 5, and the blood beyond it. */
const UP_WALL_X = 4.75;
const UP_WALL_W = 0.85;
const UP_BLOOD_X0 = UP_WALL_X + UP_WALL_W + 0.08;
const UP_BLOOD_X1 = 6.75;
const UP_WALL_TOP = 1.75;
const UP_WALL_BOTTOM = -2.7;
/** Twelve pieces to a chain, PITCH apart, and GAP more where a bond is cut. */
const BEADS = 12;
const PITCH = 0.4;
const GAP = 0.2;
const STARCH = "#d9a93c";
const AMINO = ["#c0504d", "#4f81bd", "#7aa63a", "#8064a2"];
const FAT = "#e9c23a";
const GLYCEROL = "#b8862f";
const BILE_DOT = "#5f9e3a";
const ENZYME = "#5b9bd5";
const STOPPED = "#a3acb4";
/** An enzyme's size, and how far above the piece it holds its middle is. */
const ENZYME_R = 0.39;
const SEAT = 0.27;

/** A bond cut, and when the cut is made. */
interface Cut {
  readonly bond: number;
  readonly at: number;
}
/** An enzyme's visit to a chain: what it is, while it is drawn, and the bonds it cuts, one after another. */
interface Visit {
  readonly name: string;
  readonly said: string;
  readonly from: number;
  readonly to: number;
  readonly cuts: readonly Cut[];
  readonly fits: "ring" | "bead" | "tail";
  readonly stopped?: boolean;
  /** Where it waits, as a bond, when it cuts none. */
  readonly over?: number;
}
/** Starch: amylase in spit cuts it, and goes on as it is swallowed; acid stops it; the pancreas's amylase cuts it into pairs. */
const STARCH_VISITS: readonly Visit[] = [
  {
    name: "amylase",
    said: "amylase, in spit",
    from: 0.55,
    to: 1.45,
    fits: "ring",
    cuts: [
      { bond: 3, at: 0.72 },
      { bond: 7, at: 0.95 },
    ],
  },
  {
    name: "amylase",
    said: "amylase, swallowed",
    from: 1.55,
    to: 2.45,
    fits: "ring",
    cuts: [{ bond: 9, at: 1.92 }],
  },
  {
    name: "amylase",
    said: "amylase, stopped by acid",
    from: 2.55,
    to: 3.45,
    fits: "ring",
    cuts: [],
    over: 9,
    stopped: true,
  },
  {
    name: "amylase",
    said: "amylase, from the pancreas",
    from: 3.55,
    to: 4.45,
    fits: "ring",
    cuts: [
      { bond: 1, at: 3.72 },
      { bond: 5, at: 3.95 },
    ],
  },
];
/** Protein: pepsin cuts it in the stomach's acid, and the pancreas's trypsin into pairs. */
const PROTEIN_VISITS: readonly Visit[] = [
  {
    name: "pepsin",
    said: "pepsin, works in acid",
    from: 2.55,
    to: 3.45,
    fits: "bead",
    cuts: [
      { bond: 3, at: 2.72 },
      { bond: 7, at: 2.95 },
    ],
  },
  {
    name: "trypsin",
    said: "trypsin, from the pancreas",
    from: 3.55,
    to: 4.45,
    fits: "bead",
    cuts: [
      { bond: 1, at: 3.68 },
      { bond: 5, at: 3.83 },
      { bond: 9, at: 3.97 },
    ],
  },
];
/** The wall's enzymes, at 5: each cuts the pair at the wall, and its two pieces pass in. */
const AT_WALL = { cut: 4.88, pass: [4.88, 4.95], on: [4.93, 5.0] } as const;
/** Where the last piece rests, under the wall's enzyme, which sits on the wall's face. */
const AT_FACE = UP_WALL_X - ENZYME_R - 0.04;
const SHIFT = AT_FACE - (CHAIN_X + (BEADS - 1) * PITCH + 5 * GAP);
/** After the last two pass, the rest come on, the next pair's second where the last was. */
const ON = 2 * PITCH + GAP;
const shiftOf = (c: number): number =>
  SHIFT * eased(c, 4.55, 4.85) + ON * eased(c, AT_WALL.on[0], AT_WALL.on[1]);
const wallIn = (c: number): number => eased(c, 4.5, 4.75);

/** How far a cut has opened. */
const opened = (c: number, k: Cut): number =>
  eased(c, k.at - 0.08, k.at + 0.02);
/** Where a chain's piece is along its row. */
const pieceX = (visits: readonly Visit[], c: number, i: number): number => {
  let x = CHAIN_X + i * PITCH + shiftOf(c);
  for (const v of visits) {
    for (const k of v.cuts) {
      if (k.bond < i) {
        x += GAP * opened(c, k);
      }
    }
  }
  const pass = eased(c, AT_WALL.pass[0], AT_WALL.pass[1]);
  // The two that pass don't come on with the rest.
  const on = ON * eased(c, AT_WALL.on[0], AT_WALL.on[1]);
  if (i === BEADS - 1) {
    x = lerp(x - on, UP_BLOOD_X0 + 0.35, pass);
  } else if (i === BEADS - 2) {
    x = lerp(x - on, UP_WALL_X + UP_WALL_W / 2, pass);
  }
  return x;
};
/** Whether a chain's bond holds, as a weight from 1 to 0. */
const bondOf = (visits: readonly Visit[], c: number, i: number): number => {
  const cut = visits
    .flatMap((v) => v.cuts)
    .concat(i === BEADS - 2 ? [{ bond: i, at: AT_WALL.cut }] : [])
    .find((k) => k.bond === i);
  return cut === undefined ? 1 : 1 - eased(c, cut.at - 0.08, cut.at - 0.03);
};

/** Where an enzyme holds its food: the piece its notch closes over, and whether it comes down onto it (1) or up to it (-1). It cuts the bond beside that piece. */
type CutAt = (bond: number) => readonly [Vec, 1 | -1];
/** The notch's edge, above the piece held, as it would be facing down: the upper half of a ring, a square socket for an amino acid, a channel for a fat's tail. */
const NOTCH: Readonly<Record<Visit["fits"], readonly Vec[]>> = {
  ring: [
    [-0.21, 0],
    [-0.105, 0.182],
    [0.105, 0.182],
    [0.21, 0],
  ],
  bead: [
    [-0.2, 0],
    [-0.2, 0.2],
    [0.2, 0.2],
    [0.2, 0],
  ],
  tail: [
    [-0.24, 0],
    [-0.24, 0.1],
    [0.24, 0.1],
    [0.24, 0],
  ],
};
/** An enzyme: a round with a notch shaped to the one food it fits, facing down onto it, or up. */
const enzymeShape = (o: Vec, fits: Visit["fits"], up: 1 | -1 = 1): Vec[] => {
  const notch = NOTCH[fits];
  const w = notch[notch.length - 1]![0];
  // The round, from the notch's right edge round the top to its left.
  const a0 = libm.atan2(-Math.sqrt(ENZYME_R * ENZYME_R - w * w), w);
  const a1 = Math.PI - a0;
  const arc = Array.from({ length: 29 }, (_, j): Vec => {
    const a = a0 + (j / 28) * (a1 - a0);
    return [ENZYME_R * libm.cos(a), ENZYME_R * libm.sin(a)];
  });
  const edge = arc[0]![1];
  const into = notch.map(([x, y]): Vec => [x, Math.max(-SEAT + y, edge)]);
  return [...arc, ...into].map(([x, y]): Vec => [o[0] + up * x, o[1] + up * y]);
};
/** An enzyme drawn: a darker rim round its body. */
const enzymeEl = (
  key: string,
  o: Vec,
  fits: Visit["fits"],
  up: 1 | -1,
  color: string,
): Element =>
  group({ key }, [
    facets([enzymeShape(o, fits, up)], darker(color, 0.25), { key: "rim" }),
    facets(
      [
        enzymeShape(o, fits, up).map(([x, y]): Vec => [
          o[0] + (x - o[0]) * 0.86,
          o[1] + (y - o[1]) * 0.86 + 0.012 * up,
        ]),
      ],
      color,
      { key: "body" },
    ),
  ]);
/** Where an enzyme is on its visit, and which way it faces: on each bond as it cuts it, let go and over to the next, and off after the last. */
const enzymeAt = (v: Visit, c: number, at: CutAt): readonly [Vec, 1 | -1] => {
  const place = (bond: number, lift: number): readonly [Vec, 1 | -1] => {
    const [p, up] = at(bond);
    return [[p[0], p[1] + up * (SEAT + lift)], up];
  };
  if (v.cuts.length === 0) {
    return place(v.over ?? 0, 0.25);
  }
  const first = v.cuts[0]!;
  if (c < first.at - 0.1) {
    const u = eased(c, v.from, first.at - 0.1);
    const [o, up] = place(first.bond, 0);
    return [[o[0] - 0.6 * (1 - u), o[1] + up * 0.6 * (1 - u)], up];
  }
  for (let j = 0; j < v.cuts.length; j += 1) {
    const k = v.cuts[j]!;
    const next = v.cuts[j + 1];
    if (c <= k.at) {
      return place(k.bond, 0);
    }
    if (next === undefined) {
      return place(k.bond, 0);
    }
    if (c < next.at - 0.1) {
      const u = eased(c, k.at, next.at - 0.1);
      const [a, up] = place(k.bond, 0);
      const [b, upNext] = place(next.bond, 0);
      const lift = libm.sin(Math.PI * u) * 0.2;
      return [
        [
          lerp(a[0], b[0], u),
          lerp(a[1], b[1], u) + (up === upNext ? up * lift : 0),
        ],
        u < 0.5 ? up : upNext,
      ];
    }
  }
  return place(v.cuts.at(-1)!.bond, 0);
};
/** How much of a visit is drawn: quickly in, and quickly out. */
const visitShown = (v: Visit, c: number): number =>
  clamp(Math.min(c - v.from, v.to - c) / 0.08, 0, 1);

/** A visit drawn: the enzyme, its name, and, after more than one cut from above, the way it went from bond to bond. */
const visitEl = (key: string, v: Visit, c: number, at: CutAt): Element[] =>
  shown(key, visitShown(v, c), () => {
    const [o, up] = enzymeAt(v, c, at);
    const color = v.stopped === true ? STOPPED : ENZYME;
    const done = v.cuts.filter((k) => c > k.at + 0.02);
    const hops = done.slice(1).flatMap((k, j): Vec[][] => {
      const [a, upA] = at(done[j]!.bond);
      const [b, upB] = at(k.bond);
      return upA === 1 && upB === 1
        ? [
            through([
              [a[0], a[1] + SEAT + ENZYME_R + 0.08],
              [(a[0] + b[0]) / 2, a[1] + SEAT + ENZYME_R + 0.34],
              [b[0] - ENZYME_R - 0.04, b[1] + SEAT + ENZYME_R * 0.6],
            ]),
          ]
        : [];
    });
    return [
      enzymeEl(v.name, o, v.fits, up, color),
      ...(hops.length === 0
        ? []
        : [strokes(hops, LEADER, 0.025, { key: "again" })]),
      word(
        "name",
        v.said,
        up === 1
          ? [o[0] + ENZYME_R + 0.08, o[1] + 0.04]
          : [o[0] + ENZYME_R + 0.08, o[1] - 0.3],
        0.24,
        "left",
      ),
    ];
  });

/** Where a chain's enzyme holds it: on the piece after the bond it cuts. */
const heldOn =
  (visits: readonly Visit[], row: "starch" | "protein", c: number): CutAt =>
  (b) => [[pieceX(visits, c, b + 1), ROW_Y[row]], 1];
/** A ring of starch, a glucose. */
const hexagon = (o: Vec, r: number): Vec[] =>
  Array.from({ length: 6 }, (_, j): Vec => [
    o[0] + r * libm.cos((j * Math.PI) / 3),
    o[1] + r * libm.sin((j * Math.PI) / 3),
  ]);
/** An amino acid: four kinds, four shapes. */
const bead = (o: Vec, i: number, r: number): Vec[] => {
  const kind = i % 4;
  const n = kind === 0 ? 20 : kind === 1 ? 4 : kind === 2 ? 3 : 4;
  const turn = kind === 1 ? Math.PI / 4 : kind === 2 ? Math.PI / 2 : 0;
  const size = kind === 0 ? r : kind === 2 ? r * 1.25 : r * 1.2;
  return Array.from({ length: n }, (_, j): Vec => [
    o[0] + size * libm.cos(turn + (j * 2 * Math.PI) / n),
    o[1] + size * libm.sin(turn + (j * 2 * Math.PI) / n),
  ]);
};
/** The bond between amino acids, of none of their colors. */
const BOND = "#9b8f86";
/** A chain: its bonds, then its pieces over them. */
const chainEl = (
  key: "starch" | "protein",
  visits: readonly Visit[],
  c: number,
): Element[] => {
  const y = ROW_Y[key];
  const xs = Array.from({ length: BEADS }, (_, i) => pieceX(visits, c, i));
  const bonds = xs.slice(0, -1).flatMap((x, i): Vec[][] =>
    bondOf(visits, c, i) > 0.05
      ? [
          [
            [x, y],
            [xs[i + 1]!, y],
          ],
        ]
      : [],
  );
  const shapeOf = (i: number, r: number): Vec[] =>
    key === "starch" ? hexagon([xs[i]!, y], r) : bead([xs[i]!, y], i, r);
  return [
    group({ key }, [
      // A mid tone, which reads on either theme: the chain must show as one.
      strokes(bonds, key === "starch" ? darker(STARCH, 0.3) : BOND, 0.06, {
        key: "bonds",
      }),
      ...(key === "starch"
        ? [
            facets(
              xs.map((_, i) => shapeOf(i, 0.18)),
              darker(STARCH, 0.3),
              {
                key: "rims",
              },
            ),
            facets(
              xs.map((_, i) => shapeOf(i, 0.145)),
              STARCH,
              {
                key: "rings",
              },
            ),
          ]
        : AMINO.map((color, k) =>
            facets(
              xs.flatMap((_, i) => (i % 4 === k ? [shapeOf(i, 0.14)] : [])),
              color,
              { key: `kind${k}` },
            ),
          )),
    ]),
  ];
};

/** Fat: its fats, each a backbone with three tails, in one drop; bile breaks it into small drops, and lipase cuts tails off. */
const FAT_DROP: Vec = [CHAIN_X + 1.9, ROW_Y.fat];
const SMALL_DROPS: readonly Vec[] = [
  [CHAIN_X + 1.1, ROW_Y.fat],
  [CHAIN_X + 2.4, ROW_Y.fat],
  [CHAIN_X + 3.6, ROW_Y.fat],
];
const LIPASE: Visit = {
  name: "lipase",
  said: "lipase, from the pancreas",
  from: 3.55,
  to: 4.45,
  fits: "tail",
  cuts: [
    { bond: 0, at: 3.86 },
    { bond: 2, at: 3.98 },
  ],
};
/** The fat lipase cuts, out of the first small drop, and where it cuts its top tail, from above, and its bottom one, from below. */
const CUT_FAT: Vec = [SMALL_DROPS[0]![0] - 0.45, ROW_Y.fat];
const lipaseAt =
  (c: number): CutAt =>
  (k) => {
    const cut = LIPASE.cuts.find((x) => x.bond === k);
    const [dx, dy] = cut === undefined ? [0, 0] : freeOf(k, opened(c, cut));
    return [
      [CUT_FAT[0] + 0.85 * 0.38 + dx, CUT_FAT[1] + 0.85 * TAIL_Y[k]! + dy],
      k === 0 ? 1 : -1,
    ];
  };
/** How far a tail lipase has cut is from where it was. */
const freeOf = (k: number, u: number): Vec => [
  0.35 * u,
  (k === 0 ? 0.18 : -0.18) * u,
];
/** The tails, from the top, of a fat whose backbone is at o. */
const TAIL_Y = [0.22, 0, -0.22];
const tailOf = (o: Vec, k: number, s: number): Vec[] =>
  Array.from({ length: 7 }, (_, j): Vec => [
    o[0] + s * (0.08 + 0.13 * j),
    o[1] + s * (TAIL_Y[k]! + (j % 2 === 0 ? 0.035 : -0.035)),
  ]);
const fatGlyph = (
  key: string,
  o: Vec,
  s: number,
  freed: (k: number) => Vec,
): Element[] => [
  group({ key }, [
    strokes(
      [
        [
          [o[0], o[1] - 0.3 * s],
          [o[0], o[1] + 0.3 * s],
        ],
      ],
      GLYCEROL,
      0.1 * s,
      {
        key: "backbone",
        cap: "round",
      },
    ),
    strokes(
      [0, 1, 2].map((k) => tailOf(add(o, freed(k)), k, s)),
      darker(FAT, 0.2),
      0.05 * s,
      { key: "tails", cap: "round" },
    ),
  ]),
];
const fatEl = (c: number): Element[] => {
  const y = ROW_Y.fat;
  const bile = eased(c, 3.5, 3.65) * (1 - eased(c, 4.4, 4.5));
  const split = eased(c, 3.6, 3.8);
  const reached = eased(c, 3.7, 3.8);
  const cutO = CUT_FAT;
  const freedOf =
    (pass: number) =>
    (k: number): Vec => {
      const cut = LIPASE.cuts.find((x) => x.bond === k);
      if (cut === undefined) {
        return [0, 0];
      }
      const u = opened(c, cut);
      const into: Vec = [UP_WALL_X + 0.08 - cutO[0], k === 0 ? 0.25 : -0.25];
      const free = freeOf(k, u);
      return [lerp(free[0], into[0], pass), lerp(free[1], into[1], pass)];
    };
  const pass = eased(c, AT_WALL.pass[0], AT_WALL.pass[1]);
  return [
    group({ key: "fat" }, [
      ...shown("drop", 1 - split, () => [
        facets([oval(FAT_DROP, 1.55, 0.5, 40)], mix(FAT, "#ffffff", 0.45), {
          key: "body",
        }),
        ...[-0.9, 0, 0.9].flatMap((dx, j) =>
          fatGlyph(`fat${j}`, [FAT_DROP[0] + dx - 0.3, y], 0.6, () => [0, 0]),
        ),
      ]),
      ...shown("drops", split, () =>
        SMALL_DROPS.flatMap((o, j) => [
          ...(j === 0
            ? shown("opened", 1 - reached, () => [
                facets([oval(o, 0.55, 0.38, 28)], mix(FAT, "#ffffff", 0.45), {
                  key: "small0",
                }),
              ])
            : [
                facets([oval(o, 0.55, 0.38, 28)], mix(FAT, "#ffffff", 0.45), {
                  key: `small${j}`,
                }),
              ]),
          ...(j === 0
            ? fatGlyph(
                "cutFat",
                [lerp(o[0] - 0.3, cutO[0], reached), y],
                lerp(0.5, 0.85, reached),
                freedOf(pass),
              )
            : fatGlyph(`smallFat${j}`, [o[0] - 0.25, y], 0.5, () => [0, 0])),
        ]),
      ),
      ...shown("bileClose", bile, () => [
        dots(
          Array.from({ length: 10 }, (_, j): [number, number, number] => {
            const a = (j / 10) * 2 * Math.PI;
            const o = split < 0.5 ? FAT_DROP : SMALL_DROPS[1 + (j % 2)]!;
            const rx = split < 0.5 ? 1.7 : 0.65;
            return [o[0] + rx * libm.cos(a), o[1] + 0.5 * libm.sin(a), 0.055];
          }),
          BILE_DOT,
          { key: "salts" },
        ),
        word(
          "bileSaid",
          "bile: not an enzyme",
          [SMALL_DROPS[2]![0] + 0.8, y - 0.08],
          0.24,
          "left",
        ),
      ]),
    ]),
    ...visitEl("lipaseVisit", LIPASE, c, lipaseAt(c)),
  ];
};

/** The rows' names, and at the end what each became. */
const FOODS: readonly (readonly ["starch" | "protein" | "fat", string])[] = [
  ["starch", "sugars"],
  ["protein", "amino acids"],
  ["fat", "fatty acids"],
];
/** The wall at 5: its enzymes on its face, and the blood beyond it. */
const wallEl = (c: number): Element[] =>
  shown("wall", wallIn(c), () => {
    const finish: readonly (readonly [
      "starch" | "protein",
      string,
      Visit["fits"],
    ])[] = [
      ["starch", "maltase, on the wall", "ring"],
      ["protein", "peptidase, on the wall", "bead"],
    ];
    const down = eased(c, AT_WALL.cut - 0.12, AT_WALL.cut - 0.02);
    // Off the pair that passes, and down onto the next as it comes on.
    const lift =
      eased(c, AT_WALL.cut, AT_WALL.cut + 0.03) *
      (1 - eased(c, AT_WALL.on[1] - 0.03, AT_WALL.on[1]));
    return [
      facets(
        [
          [
            [UP_BLOOD_X0, UP_WALL_BOTTOM],
            [UP_BLOOD_X1, UP_WALL_BOTTOM],
            [UP_BLOOD_X1, UP_WALL_TOP],
            [UP_BLOOD_X0, UP_WALL_TOP],
          ],
        ],
        mix(BLOOD, "#ffffff", 0.6),
        { key: "blood" },
      ),
      facets(
        [
          [
            [UP_WALL_X, UP_WALL_BOTTOM],
            [UP_WALL_X + UP_WALL_W, UP_WALL_BOTTOM],
            [UP_WALL_X + UP_WALL_W, UP_WALL_TOP],
            [UP_WALL_X, UP_WALL_TOP],
          ],
        ],
        mix(GUT_EDGE, "#ffffff", 0.3),
        { key: "cells" },
      ),
      ...finish.flatMap(([row, name, fits]) => {
        const y = ROW_Y[row];
        const o: Vec = [AT_FACE, y + lerp(SEAT + 0.3, SEAT, down) + 0.2 * lift];
        return [
          enzymeEl(name.split(",")[0]!, o, fits, 1, ENZYME),
          word(
            `${row}Finish`,
            name,
            [o[0] - ENZYME_R - 0.08, o[1] + 0.04],
            0.24,
            "right",
          ),
        ];
      }),
      word(
        "wallSaid",
        "wall",
        [UP_WALL_X + UP_WALL_W / 2, UP_WALL_BOTTOM - 0.32],
        0.24,
        "center",
      ),
      word(
        "bloodSaid",
        "blood",
        [(UP_BLOOD_X0 + UP_BLOOD_X1) / 2, UP_WALL_BOTTOM - 0.32],
        0.24,
        "center",
      ),
    ];
  });
const closeEl = (c: number): Element[] =>
  shown("closeUp", 1 - eased(c, 5.55, 5.9), () => [
    ...wallEl(c),
    ...FOODS.flatMap(([key, ends]) => [
      word(`${key}Said`, key, [UP_X, ROW_Y[key] - 0.1], 0.3, "left"),
      ...shown(`${key}Ends`, eased(c, 4.6, 4.9), () => [
        word("said", `into ${ends}`, [UP_X, ROW_Y[key] - 0.5], 0.24, "left"),
      ]),
    ]),
    ...chainEl("starch", STARCH_VISITS, c),
    ...chainEl("protein", PROTEIN_VISITS, c),
    ...fatEl(c),
    ...STARCH_VISITS.flatMap((v, j) =>
      visitEl(`starchVisit${j}`, v, c, heldOn(STARCH_VISITS, "starch", c)),
    ),
    ...PROTEIN_VISITS.flatMap((v, j) =>
      visitEl(`proteinVisit${j}`, v, c, heldOn(PROTEIN_VISITS, "protein", c)),
    ),
  ]);

// ----- The picture ---------------------------------------------------------------------------------------------

export interface DigestionBuild {
  readonly course: number;
  /** The food up close, and the juices that cut it, in place of the times. */
  readonly enzymes: boolean;
  readonly outline?: string | undefined;
}

/** The child and what goes on in it. */
const body = (c: number, enzymes: boolean): Element[] => [
  ...childFront(c),
  group({ key: "gut" }, gutEl(c)),
  ...soupEl(c),
  ...squeezeEl(c),
  ...leavingEl(c),
  ...biteEl(c),
  ...(enzymes ? [] : [...throatEl(c), ...leavingCloseEl(c)]),
];

const SOLID = ["child"];
const INKED = ["body", "edge"];
const drawing = (b: DigestionBuild): Element[] =>
  b.enzymes
    ? [
        group(
          { key: "small", at: SMALL_AT, scale: SMALL_S },
          lined(body(b.course, true), b.outline, SOLID, INKED),
        ),
        ...said(b.course, true),
        ...closeEl(b.course),
      ]
    : [
        ...lined(body(b.course, false), b.outline, SOLID, INKED),
        ...said(b.course, false),
        ...helperWords(b.course),
        ...timeEl(b.course),
      ];

/** How far the whole is raised, to leave the captions their room. */
export const RAISED = 0.3;
export const drawDigestion = (b: DigestionBuild): Element[] => [
  group(
    { key: "digestion", at: [0, RAISED], trueColor: true, scaleWidth: true },
    drawing(b),
  ),
];
export const DIGESTION_BOUNDS: readonly [number, number, number, number] = [
  -7,
  -3.75 + RAISED,
  7,
  4.05 + RAISED,
];

export function digestionAnchors(b: DigestionBuild): Record<string, Vec> {
  const c = b.course;
  const here = drawnKeys(drawDigestion(b));
  const inBody: Record<string, Vec> = {
    child: X(-1.1, 1.2),
    mouth: X(-0.19, 2.32),
    foodPipe: X(0.05, 1.2),
    stomach: X(0.87, -0.22),
    liver: X(-0.8, 0.1),
    gallbladder: X(-0.62, -0.3),
    pancreas: X(0.9, -0.66),
    duodenum: X(-0.3, -0.49),
    smallIntestine: X(-0.3, -1.42),
    largeIntestine: X(-1.0, -1.7),
    rectum: X(0, -2.85),
    blood: X(-0.5, (ROWS[0]! + ROWS[1]!) / 2),
    ducts: X(0.62, -0.66),
    juices: BILE_DUCT[0]!,
    bite: biteCenter(c),
    nutrients: nutrientsAt(c).at(-1)!,
    soup: X(0.55, -0.3),
    squeeze: add(squeezeAt(c), [0.27, 0.045]),
  };
  const every: Record<string, Vec> = b.enzymes
    ? {
        ...Object.fromEntries(
          Object.entries(inBody).map(([k, p]) => [k, small(p)]),
        ),
        ...closeAnchors(c),
      }
    : {
        ...inBody,
        // On the piece the words name, off the end of their leader.
        water: add(throughWallAt(c, 6)[0]!, [-0.045, 0.03]),
        throatClose: add(LENS, [LENS_R * 0.7, LENS_R * 0.7]),
        nutrientsClose: add(LENS, [LENS_R * 0.7, LENS_R * 0.7]),
        waterClose: add(LENS, [LENS_R * 0.7, LENS_R * 0.7]),
        flap: inLens(
          head(REST)([
            lerp(0.04, -0.12, flapAt(c)),
            lerp(-1.25, -1.44, flapAt(c)),
          ]),
        ),
      };
  return Object.fromEntries(
    Object.entries(every)
      .filter(([k]) => here.has(k))
      .map(([k, [x, y]]) => [k, [x, y + RAISED]]),
  );
}

/** Where each food and each enzyme named is, up close. */
const closeAnchors = (c: number): Record<string, Vec> => {
  const out: Record<string, Vec> = {
    closeUp: [pieceX(STARCH_VISITS, c, 0), ROW_Y.starch],
    starch: [pieceX(STARCH_VISITS, c, 0), ROW_Y.starch],
    protein: [pieceX(PROTEIN_VISITS, c, 0), ROW_Y.protein],
    fat:
      c < 3.7
        ? [FAT_DROP[0] + 1.2, ROW_Y.fat]
        : [SMALL_DROPS[2]![0] + 0.25, ROW_Y.fat],
    bileClose: [SMALL_DROPS[1]![0] + 0.65, ROW_Y.fat],
  };
  const visits: readonly (readonly [Visit, CutAt])[] = [
    ...STARCH_VISITS.map((v): readonly [Visit, CutAt] => [
      v,
      heldOn(STARCH_VISITS, "starch", c),
    ]),
    ...PROTEIN_VISITS.map((v): readonly [Visit, CutAt] => [
      v,
      heldOn(PROTEIN_VISITS, "protein", c),
    ]),
    [LIPASE, lipaseAt(c)],
  ];
  for (const [v, at] of visits) {
    if (visitShown(v, c) > 0.5) {
      const [o, up] = enzymeAt(v, c, at);
      out[v.name] = [o[0], o[1] + up * 0.12];
    }
  }
  return out;
};

/** When each part that comes and goes is drawn. */
const WHEN: Readonly<Record<string, string>> = {
  throatClose: 'is drawn at "course" 2, the swallow',
  flap: 'is drawn at "course" 2, in the close-up of the throat',
  squeeze: 'is drawn at "course" 2, as the food pipe squeezes the bite down',
  soup: 'is drawn at "course" 3, in the stomach',
  juices: 'is drawn at "course" 4, as the juices come in',
  nutrients: 'is drawn at "course" 5, in the small intestine',
  water:
    'is drawn at "course" 6, in the close-up of the large intestine\'s wall',
  nutrientsClose: 'is drawn at "course" 5, in the small intestine',
  waterClose: 'is drawn at "course" 6, in the large intestine',
};
/** The same, for what is drawn up close, with "enzymes". */
const WHEN_CLOSE: Readonly<Record<string, string>> = {
  closeUp: 'is drawn from "course" 0 to 5',
  starch: 'is drawn from "course" 0 to 5, until it passes into the blood',
  protein: 'is drawn from "course" 0 to 5, until it passes into the blood',
  fat: 'is drawn from "course" 0 to 5, until it goes into the wall',
  amylase:
    'is drawn at "course" 1, in spit, 2, swallowed, 3, stopped by acid, and 4, from the pancreas',
  pepsin: 'is drawn at "course" 3, in the stomach',
  lipase: 'is drawn at "course" 4, from the pancreas',
  bileClose: 'is drawn at "course" 4, breaking fat into drops',
};
/** What only one of the two builds draws. */
const LENSES = ["throatClose", "flap", "nutrientsClose", "water", "waterClose"];

const props = z.object({
  /** Where food goes, by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 0 a bite on the fork; 1 chewed; 2 swallowed, the throat close up, and squeezed down the food pipe; 3 churned in the stomach; 4 juices from the side; 5 into the blood in the small intestine; 6 dried in the large intestine; 7 out. */
  course: z.number().default(0),
  /** A cartoon line round the child. */
  outline: z.string().optional(),
  /** For a student: the child small, and beside it the food up close, starch, protein and fat, cut from 0 to 5 by the enzymes that fit each, named: amylase, pepsin, trypsin, lipase and the wall's; and bile, which is none. */
  enzymes: z.boolean().default(false),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): DigestionBuild {
  if (!(p.course >= 0 && p.course <= LAST)) {
    throw new RenderError(
      `"course" counts from 0, a bite on the fork, to ${LAST}, out as poop, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    enzymes: p.enzymes,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const Digestion = component({
  describe:
    "Where food goes, in a child from the front: one bite chewed, squeezed down the food pipe, churned in the stomach, taken into the blood in the small intestine, dried in the large intestine, and out.",
  props,
  presets: "asset",
  render: (p: Props) => drawDigestion(buildOf(p)),
  anchors: (p: Props) => digestionAnchors(buildOf(p)),
  bounds: () => DIGESTION_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawDigestion(buildOf(p)));
    const when = p.enzymes
      ? {
          ...WHEN,
          ...WHEN_CLOSE,
          ...Object.fromEntries(
            LENSES.map((k) => [
              k,
              'is drawn without "enzymes", as digestion draws it',
            ]),
          ),
        }
      : {
          ...WHEN,
          ...Object.fromEntries(
            Object.keys(WHEN_CLOSE).map((k) => [
              k,
              'is drawn with "enzymes": true, the food up close',
            ]),
          ),
        };
    return Object.fromEntries(
      Object.entries(when).filter(([k]) => !here.has(k)),
    );
  },
});
