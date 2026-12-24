/**
 * Pregnancy: a baby growing in the womb, week by week, and what an
 * ultrasound shows of it (notebooks/anatomy.md, "a baby growing in the
 * womb"). The mother is seen from her left, cut down the middle, and
 * everything in her is at one scale, so the baby at 12 weeks and at 40
 * are drawn as far apart in size as they are.
 *
 * From week 14 the baby's head, belly, thighbone and upper arm are the
 * World Health Organization's medians for the week; how long its trunk
 * is, how it lies and its size before then, to its measured length, are
 * judged.
 */

import { lined, part } from "./cell-draw.ts";
import {
  TAU,
  add,
  darker,
  dist,
  dots,
  facets,
  lighter,
  mid,
  put,
  putAll,
  ribbon,
  rings,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import { PALETTE } from "./color.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, named, path, text } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { PALETTE as RESPONSE } from "./immune-response.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { through } from "./menstrual-cycle.ts";
import * as P from "./path.ts";
import { eased } from "./photosynthesis.ts";
import { hashed } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

/** The weeks drawn, counted as a doctor does, from the last period's first day. */
export const WEEKS = [8, 40] as const;

// ----- Sizes, in centimeters -----------------------------------------------------------------

/** The head round, and across from side to side; the belly round; the thighbone and upper arm. */
export const SIZES = {
  headRound: through([
    [8, 2.4],
    [10, 4.6],
    [12, 7.2],
    [14, 10],
    [16, 12.3],
    [20, 17.3],
    [24, 22.2],
    [28, 26.4],
    [32, 29.6],
    [36, 32.1],
    [40, 34.2],
  ]),
  headAcross: through([
    [8, 0.65],
    [10, 1.25],
    [12, 1.95],
    [14, 2.7],
    [16, 3.3],
    [20, 4.7],
    [24, 6],
    [28, 7.2],
    [32, 8.1],
    [36, 8.9],
    [40, 9.6],
  ]),
  bellyRound: through([
    [8, 1.5],
    [10, 3],
    [12, 5.3],
    [14, 8.1],
    [16, 10.3],
    [20, 15],
    [24, 19.7],
    [28, 24],
    [32, 27.9],
    [36, 31.7],
    [40, 36.3],
  ]),
  thighbone: through([
    [8, 0.2],
    [10, 0.4],
    [12, 0.8],
    [14, 1.3],
    [16, 1.9],
    [20, 3.2],
    [24, 4.3],
    [28, 5.2],
    [32, 6.1],
    [36, 6.9],
    [40, 7.3],
  ]),
  upperArm: through([
    [8, 0.22],
    [10, 0.45],
    [12, 0.85],
    [14, 1.4],
    [16, 1.9],
    [20, 3.1],
    [24, 4.1],
    [28, 4.8],
    [32, 5.4],
    [36, 6.1],
    [40, 6.4],
  ]),
} as const;

/** Crown to rump at a week (cm), solving the dating formula a scan uses for its days. */
export function crownRump(week: number): number {
  const [a, b, c] = [0.348956, 3.24585, 40.9 - 7 * week];
  const root = (Math.sqrt(b * b - 4 * a * c) - b) / (2 * a);
  return (root * root) / 10;
}

/** The trunk's length to the belly round: judged, so crown to rump comes to the dating formula's at 14 and 16 weeks. */
const trunkTo = through([
  [8, 0.5],
  [14, 0.5],
  [16, 0.56],
  [20, 0.62],
  [40, 0.62],
]);

/** The top of the womb over the pubic bone: level with it at 12 to 14 weeks, the navel at 20 to 22, the breastbone's tip at 36, then lower as the head settles. */
const NAVEL = 16;
const BREASTBONE = 33;
const top = through([
  [8, -0.5],
  [13, 1.5],
  [16, 8],
  [21, NAVEL],
  [28, 24],
  [36, BREASTBONE],
  [40, 32],
]);
const topX = through([
  [8, -2],
  [13, -3.5],
  [21, -4.5],
  [40, -8],
]);
const bow = through([
  [8, 0],
  [13, 0],
  [21, -1.5],
  [36, -5.2],
  [40, -4.6],
]);
/** How deep it is, front to back: judged, and from 34 weeks as deep as holds the waters as they are measured (WATERS). */
const deep = through([
  [8, 2.6],
  [13, 4],
  [16, 5],
  [21, 6.8],
  [28, 9],
  [30, 9.7],
  [34, 11.15],
  [36, 11],
  [38, 12.8],
  [40, 13.5],
]);
const muscle = through([
  [8, 1.3],
  [13, 1.1],
  [20, 0.9],
  [40, 0.7],
]);
const CERVIX: Vec = [4.5, -6];
/**
 * The waters round the baby (mL): 25 at 10 weeks, 400 at 20 and 800 by
 * 28 (Wikipedia, "Amniotic fluid"), most at 34 weeks, 800, and 600 at
 * 40 (MedlinePlus, "Amniotic fluid"). The womb is drawn deep enough
 * that the waters seen round the baby from 34 weeks fall as these do,
 * the area of a cut going as the two-thirds power of a volume.
 */
export const WATERS = through([
  [10, 25],
  [20, 400],
  [28, 800],
  [34, 800],
  [40, 600],
]);
/** The placenta across and thick: 22 cm and 2 to 2.5 at the end. */
const placentaAcross = through([
  [8, 3],
  [12, 6],
  [20, 13],
  [40, 22],
]);
const placentaThick = through([
  [8, 0.7],
  [12, 1.1],
  [20, 1.7],
  [40, 2.3],
]);

const HUES = {
  mother: "#f3dccb",
  motherEdge: "#d6ab93",
  bone: PALETTE["gold-light"]!,
  uterus: PALETTE["pink-light"]!,
  cervix: PALETTE["pink-dark"]!,
  fluid: "#9fc9e3",
  placenta: "#b5566b",
  baby: "#e7b49c",
  cord: "#e6dfe4",
  vein: PALETTE.red!,
  artery: PALETTE.blue!,
  // What an ultrasound paints: fluid black, soft tissue gray, bone white.
  echoFluid: "#0c0e11",
  echoTissue: "#4a4d51",
  echoBaby: "#7d8185",
  echoPlacenta: "#93979a",
  echoBone: "#f4f3ee",
  caliper: "#f3d44a",
  measure: RESPONSE.axis,
} as const;

// ----- The baby, in its own frame: centimeters, upright, facing left ----------------------------

const HEAD: readonly Vec[] = [
  [-0.47, 0.08],
  [-0.42, 0.26],
  [-0.26, 0.4],
  [0, 0.45],
  [0.28, 0.38],
  [0.46, 0.18],
  [0.5, -0.04],
  [0.42, -0.24],
  [0.26, -0.38],
  [0.08, -0.46],
  [-0.1, -0.54],
  [-0.24, -0.62],
  [-0.34, -0.61],
  [-0.38, -0.54],
  [-0.37, -0.47],
  [-0.42, -0.43],
  [-0.41, -0.35],
  [-0.43, -0.31],
  [-0.51, -0.24],
  [-0.48, -0.16],
  [-0.42, -0.08],
];
/** Its chin is on its chest. */
const NOD = 0.45;
/** Points of its head, from the head's own frame to the baby's. */
const onHeadOf = (b: Baby, pts: readonly Vec[]): Vec[] =>
  putAll(
    pts.map(([x, y]): Vec => [(b.head.seen ?? 1) * x, y]),
    b.head.at,
    NOD + (b.head.bent ?? 0),
    b.head.long,
  );

interface Baby {
  readonly long: number;
  /** Its head: how much of its length front to back is seen, less when it is turned to the side, and how much less its nod is. */
  readonly head: {
    readonly at: Vec;
    readonly long: number;
    readonly seen?: number;
    readonly bent?: number;
  };
  readonly trunk: readonly Vec[];
  readonly axis: readonly Vec[];
  readonly depth: number;
  readonly navel: Vec;
  readonly crown: Vec;
  readonly rump: Vec;
  readonly limbs: Record<"arm" | "farArm" | "leg" | "farLeg", Limb>;
}
interface Limb {
  /** The thigh and shin, or the upper arm and forearm, and how thick each is. */
  readonly upper: readonly [Vec, Vec];
  readonly lower: readonly [Vec, Vec];
  readonly thick: readonly [number, number];
  readonly bone: readonly [Vec, Vec];
  readonly end: { readonly at: Vec; readonly r: number; readonly turn: number };
}

export function babyAt(week: number): Baby {
  const b = built(week, 1);
  return week >= 14 ? b : built(week, crownRump(week) / dist(b.crown, b.rump));
}

/** A baby of a week's sizes, or of them all at `k` times. */
function built(week: number, k: number): Baby {
  const s = Object.fromEntries(
    Object.entries(SIZES).map(([key, f]) => [key, k * f(week)]),
  ) as Record<keyof typeof SIZES, number>;
  // A head measured round is an oval, as long as it has to be for how wide it is.
  const long = (2 * s.headRound) / Math.PI - s.headAcross;
  const body = trunkTo(week) * s.bellyRound;
  const depth = s.bellyRound / Math.PI;
  const axis = Array.from({ length: 25 }, (_, i): Vec => {
    const u = i / 24;
    return [0.17 * body * libm.sin(Math.PI * u) - 0.1 * body * u, body * u];
  });
  const on = (u: number): Vec => axis[Math.round(u * 24)]!;
  const girth = through([
    [0, 0.62],
    [0.3, 0.98],
    [0.5, 1],
    [0.8, 0.82],
    [1, 0.42],
  ]);
  const head: Vec = add(on(1), [-0.1 * long, 0.4 * long]);
  const plump = eased(week, 14, 38);
  const limb = (
    from: Vec,
    bone: number,
    a: number,
    b: number,
    thick: number,
    foot: boolean,
  ): Limb => {
    const joint = spoke(from, 1.2 * bone, a);
    const end = spoke(joint, (foot ? 1.1 : 1) * bone, b);
    const w = 2 * bone * thick * lerp(0.78, 1.1, plump);
    return {
      upper: [from, joint],
      lower: [joint, end],
      thick: [w, 0.72 * w],
      bone: [mid(from, joint, 0.06), mid(from, joint, 0.06 + 1 / 1.2)],
      end: { at: end, r: 0.26 * bone, turn: foot ? b + 1.9 : b },
    };
  };
  const D = Math.PI / 180;
  const hip = add(on(0.1), [-0.12 * depth, 0]);
  const shoulder = add(on(0.82), [-0.14 * depth, 0]);
  const { thighbone: F, upperArm: H } = s;
  return {
    long: body + long,
    head: { at: head, long },
    trunk: ribbon(axis, (u) => (depth / 2) * girth(u)),
    axis,
    depth,
    navel: add(on(0.4), [-0.48 * depth, 0]),
    crown: put([0.1 * long, 0.45 * long], head, NOD),
    rump: add(on(0), [0, -0.3 * depth]),
    limbs: {
      leg: limb(hip, F, 138 * D, 286 * D, 0.27, true),
      farLeg: limb(hip, F, 152 * D, 302 * D, 0.27, true),
      arm: limb(shoulder, H, 238 * D, 104 * D, 0.21, false),
      farArm: limb(shoulder, H, 224 * D, 88 * D, 0.21, false),
    },
  };
}

/** Where the baby lies: a turn and a shift of its own frame. */
type Lay = (p: Vec) => Vec;

function foot(l: Limb): Vec[] {
  const { at, r, turn } = l.end;
  return putAll(
    [
      [-0.7, 0.5],
      [0.4, 0.62],
      [1.6, 0.42],
      [2.05, 0],
      [1.5, -0.42],
      [-0.6, -0.55],
    ],
    at,
    turn,
    r,
  );
}

function drawBaby(b: Baby, lay: Lay, u: number): Element[] {
  const all = (pts: readonly Vec[]): Vec[] => pts.map(lay);
  const edge = darker(HUES.baby, 0.16);
  // Flat, as every figure is unless an outline is asked for: the far
  // limbs a step darker than the body, the near ones a step lighter, so
  // that each reads over the trunk.
  const far = darker(HUES.baby, 0.07);
  const near = lighter(HUES.baby, 0.05);
  const face = { width: 0.02 + 0.012 * u } as const;
  const per = dist(lay([0, 0]), lay([1, 0]));
  // A limb's two lengths and its hand, drawn in one color, are one
  // shape, bent at a round joint.
  const limbOf = (key: string, l: Limb, fill: string, isFoot: boolean) =>
    group({ key }, [
      ...(isFoot ? [soft([all(foot(l))], fill, { key: "foot" })] : []),
      ...[l.upper, l.lower].map((run, i) =>
        strokes([all(run)], fill, l.thick[i]! * per, { key: `skin ${i}` }),
      ),
      ...(isFoot
        ? []
        : [
            dots([[...lay(l.end.at), 1.3 * l.end.r * per]], fill, {
              key: "hand",
            }),
          ]),
    ]);
  const onHead = (pts: readonly Vec[]): Vec[] => all(onHeadOf(b, pts));
  return [
    limbOf("farArm", b.limbs.farArm, far, false),
    limbOf("farLeg", b.limbs.farLeg, far, true),
    soft([all(b.trunk)], HUES.baby, { key: "trunk" }),
    group({ key: "head" }, [
      soft([onHead(HEAD)], HUES.baby, { key: "skull" }),
      strokes(
        [
          onHead([
            [-0.4, -0.17],
            [-0.35, -0.2],
            [-0.29, -0.18],
          ]),
          onHead([
            [-0.38, -0.46],
            [-0.32, -0.46],
          ]),
          onHead([
            [0.12, -0.02],
            [0.19, -0.09],
            [0.17, -0.22],
            [0.09, -0.26],
            [0.07, -0.15],
            [0.12, -0.12],
          ]),
        ],
        edge,
        face.width,
        { key: "face" },
      ),
    ]),
    limbOf("leg", b.limbs.leg, near, true),
    limbOf("arm", b.limbs.arm, near, false),
  ];
}

// ----- The mother, from her left: centimeters from the top of the pubic bone ----------------------

const CM = 0.13;
const MOTHER: Vec = [-2.55, -1.35];
/** How much of her is drawn, from the thighs up. */
const SHOWN = [-12, 40] as const;
/** The scale bar, beside her. */
const SCALE: Vec = [-0.35, -2.55];
const M = ([x, y]: Vec): Vec => [MOTHER[0] + CM * x, MOTHER[1] + CM * y];

const FRONT = through([
  [-14, -5.5],
  [-9, -6.5],
  [-3, -8.6],
  [2, -9],
  [NAVEL, -8.6],
  [26, -8.4],
  [BREASTBONE, -9],
  [42, -10.5],
]);
const BACK = through([
  [-14, 12],
  [-6, 14.5],
  [2, 13.2],
  [16, 9.4],
  [28, 10.6],
  [42, 12.6],
]);

/** The larger of two numbers, rounded where they meet. */
const over = (a: number, b: number, soften = 1.2): number =>
  (a + b + Math.sqrt((a - b) * (a - b) + soften * soften)) / 2;

/** How far forward there is room behind the pubic bone, and over it: centimeters from its top. */
const brim = (y: number, give = 0): number =>
  -2.9 - (2.4 + give) * over(0, y - 0.8);
/** How far back there is room in front of her spine. */
const spineFront = (y: number): number => BACK(y) - 6.7;

/** The womb at an angle round it: 0 at the cervix, half a turn at its top, its back first. It gives way to the bones either side. */
export function wombAt(week: number, by: number): (a: number) => Vec {
  const end: Vec = [topX(week), top(week)];
  const c = add(mid(CERVIX, end), [2.5 * bow(week), -1.7 * bow(week)]);
  const long = dist(CERVIX, end) + 1;
  const trim = by / long;
  return (a) => {
    const t = trim + (1 - 2 * trim) * ((1 - libm.cos(a)) / 2);
    const v = 1 - t;
    const on: Vec = [
      v * v * CERVIX[0] + 2 * v * t * c[0] + t * t * end[0],
      v * v * CERVIX[1] + 2 * v * t * c[1] + t * t * end[1],
    ];
    const along: Vec = [
      2 * v * (c[0] - CERVIX[0]) + 2 * t * (end[0] - c[0]),
      2 * v * (c[1] - CERVIX[1]) + 2 * t * (end[1] - c[1]),
    ];
    const size = Math.hypot(...along);
    // Once the head has dropped, the womb's lower part is as round as
    // the head in it, and its wall there thin.
    const drop = droppedAt(week);
    const low = drop * Math.sqrt(drop) * (1 - t) * (1 - t);
    const s = libm.sin(a);
    const w =
      (deep(week) - by * (1 - THIN * low)) *
      lerp(s, Math.sign(s) * Math.sqrt(Math.abs(s)), 0.4 * low) *
      (0.86 + 0.24 * t);
    const [x, y]: Vec = [
      on[0] + (w * along[1]) / size,
      on[1] - (w * along[0]) / size,
    ];
    const wall = by * (1 - THIN * low);
    const back = -over(-x, wall - spineFront(y));
    return [over(back, brim(y, GIVE * drop) + wall), y];
  };
}
const round = (at: (a: number) => Vec, n = 72): Vec[] =>
  Array.from({ length: n }, (_, i) => at((i / n) * TAU));

function mother(week: number): { els: Element[]; navel: Vec } {
  const womb = round(wombAt(week, 0), 120);
  // The belly's wall, two centimeters over the womb, drawn smooth over it.
  const reach = (y: number): number => {
    let x = FRONT(y);
    for (const [wx, wy] of womb) {
      const off = Math.abs(wy - y);
      if (off < 16 && wy > 4) {
        x = Math.min(x, wx - 2 + 0.035 * off * off);
      }
    }
    return x;
  };
  const ys = Array.from({ length: 27 }, (_, i) => lerp(...SHOWN, i / 26));
  const skin: Vec[] = [
    ...ys.map((y): Vec => [reach(y), y]),
    ...ys.toReversed().map((y): Vec => [BACK(y), y]),
  ];
  const front = ys.map((y): Vec => M([reach(y), y]));
  const back = ys.map((y): Vec => M([BACK(y), y]));
  const spine = Array.from({ length: 11 }, (_, i) => {
    const y = -3 + 4 * i;
    const x = BACK(y) - 4.6;
    const lean = (BACK(y + 1) - BACK(y - 1)) / 2;
    return putAll(
      [
        [-1.6, -1.5],
        [1.6, -1.5],
        [1.6, 1.5],
        [-1.6, 1.5],
      ],
      M([x, y]),
      -lean,
      CM,
    );
  });
  return {
    navel: [reach(NAVEL), NAVEL],
    els: [
      facets([skin.map(M)], HUES.mother, { key: "body" }),
      strokes([front, back], HUES.motherEdge, 0.04, { key: "skin" }),
      facets(spine, HUES.bone, { key: "spine" }),
    ],
  };
}

/** The pubic bone, round its middle, five centimeters in front. */
const PUBIC: readonly Vec[] = [
  [-1.2, -4.4],
  [0.9, -4],
  [1.5, -1.4],
  [0.6, 0],
  [-1.2, -0.4],
  [-1.9, -2.4],
];
const pubicBone = (): Element[] =>
  part("pubicBone", [soft([putAll(PUBIC, M([-5, 0]), 0, CM)], HUES.bone)]);

// ----- The ultrasound ------------------------------------------------------------------------------

const FAN = {
  at: [4.15, 3.55] as Vec,
  near: 0.55,
  far: 5.9,
  half: 0.6,
} as const;

function fan(): Vec[] {
  const arc = (r: number, from: number, to: number): Vec[] =>
    Array.from({ length: 25 }, (_, i) =>
      spoke(FAN.at, r, -Math.PI / 2 + lerp(from, to, i / 24)),
    );
  return [
    ...arc(FAN.near, -FAN.half, FAN.half),
    ...arc(FAN.far, FAN.half, -FAN.half),
  ];
}

export const SCANS = ["side", "head"] as const;

function scan(week: number, plane: (typeof SCANS)[number], b: Baby): Element[] {
  const head = plane === "head";
  const across = SIZES.headAcross(week);
  // As deep as it must see, as a sonographer sets it, to what fits.
  const depth = head
    ? Math.max(4, 1.9 * across)
    : clamp(1.15 * b.long + 1.5, 4, 21);
  const k = (FAN.far - FAN.near) / depth;
  const at = (r: number, s: number): Vec => [
    FAN.at[0] + s,
    FAN.at[1] - FAN.near - r,
  ];
  const speckle = (n: number, seed: number) =>
    Array.from({ length: n }, (_, i): readonly [number, number, number] => {
      const r = Math.sqrt(
        lerp(FAN.near * FAN.near, FAN.far * FAN.far, hashed(i, seed)),
      );
      const [x, y] = spoke(
        FAN.at,
        r,
        -Math.PI / 2 + FAN.half * (2 * hashed(i, seed + 1) - 1),
      );
      return [x, y, 0.012 + 0.018 * hashed(i, seed + 2)];
    });
  const cross = (p: Vec): Vec[][] => [
    [add(p, [-0.1, 0]), add(p, [0.1, 0])],
    [add(p, [0, -0.1]), add(p, [0, 0.1])],
  ];
  const measured = (from: Vec, to: Vec, label: string): Element[] =>
    part("calipers", [
      path(P.polyline([from, to]), {
        key: "line",
        fill: null,
        stroke: HUES.caliper,
        width: 0.025,
        dash: [0.05, 0.07],
      }),
      strokes([...cross(from), ...cross(to)], HUES.caliper, 0.04, {
        key: "marks",
      }),
      text(label, {
        key: "reading",
        at: at(FAN.far - FAN.near - 0.4, 0),
        size: 0.29,
        fill: HUES.caliper,
        align: "center",
      }),
    ]);

  let shown: Element[];
  let calipers: Element[];
  if (head) {
    const c = at(0.48 * (FAN.far - FAN.near), 0);
    const [rx, ry] = [(b.head.long / 2) * k, (across / 2) * k];
    const oval = (f: number): Vec[] =>
      Array.from({ length: 40 }, (_, i): Vec => {
        const a = (i / 40) * TAU;
        return [c[0] + f * rx * libm.cos(a), c[1] + f * ry * libm.sin(a)];
      });
    shown = [
      ...part("babyEcho", [
        soft([oval(1)], HUES.echoBaby, { key: "brain", opacity: 0.55 }),
        soft(
          [1, -1].map((s) =>
            Array.from({ length: 16 }, (_, i): Vec => {
              const a = (i / 16) * TAU;
              return [
                c[0] + 0.02 * rx + 0.2 * rx * libm.cos(a),
                c[1] + s * 0.17 * ry + 0.14 * ry * libm.sin(a),
              ];
            }),
          ),
          HUES.echoFluid,
          { key: "deepGray", opacity: 0.6 },
        ),
      ]),
      ...part("boneEcho", [
        rings([oval(1)], HUES.echoBone, 0.1),
        strokes(
          [
            [
              [c[0] - 0.86 * rx, c[1]],
              [c[0] - 0.4 * rx, c[1]],
            ],
            [
              [c[0] + 0.36 * rx, c[1]],
              [c[0] + 0.86 * rx, c[1]],
            ],
          ],
          HUES.echoBone,
          0.04,
          { key: "midline" },
        ),
      ]),
    ];
    calipers = measured(
      [c[0], c[1] + ry + 0.05],
      [c[0], c[1] - ry + 0.05],
      `across the head ${Math.round(10 * across)} mm`,
    );
  } else {
    // It lies on its back, its head to the right, all of it while it fits.
    const whole = mid(b.rump, b.crown);
    const part_ = eased(b.long, 14, 22);
    const look = mid(whole, add(b.head.at, [0, -0.3 * b.head.long]), part_);
    const c = at(0.5 * (FAN.far - FAN.near), 0);
    const lay: Lay = (p) =>
      put([p[0] - look[0], p[1] - look[1]], c, -Math.PI / 2, k);
    const all = (pts: readonly Vec[]): Vec[] => pts.map(lay);
    const onHead = (pts: readonly Vec[]): Vec[] =>
      all(putAll(pts, b.head.at, NOD, b.head.long));
    const w = 0.075;
    const limbs = Object.values(b.limbs);
    const [rx, ry] = [
      0.62 * b.long * k,
      (0.5 * b.depth + 0.75 * SIZES.thighbone(week) + 0.6) * k,
    ];
    const lies = lay(mid(whole, [-0.2 * b.depth, whole[1]]));
    shown = [
      ...part("fluidEcho", [
        soft(
          [
            Array.from({ length: 24 }, (_, i): Vec => {
              const a = (i / 24) * TAU;
              return [
                lies[0] + rx * libm.cos(a),
                lies[1] + ry * 1.12 * libm.sin(a),
              ];
            }),
          ],
          HUES.echoFluid,
        ),
      ]),
      ...part("babyEcho", [
        soft([all(b.trunk), onHead(HEAD)], HUES.echoBaby, { key: "body" }),
        ...limbs.flatMap((l, n) =>
          [l.upper, l.lower].map((run, i) =>
            strokes([all(run)], HUES.echoBaby, l.thick[i]! * k, {
              key: `limb ${n} ${i}`,
            }),
          ),
        ),
      ]),
      ...part("boneEcho", [
        strokes(
          [onHead([...HEAD.slice(0, 8), [0.3, -0.36]])],
          HUES.echoBone,
          w,
          {
            key: "skull",
          },
        ),
        strokes([onHead(HEAD.slice(12))], HUES.echoBone, 0.6 * w, {
          key: "face",
        }),
        dots(
          b.axis.slice(1).map((p, i) => {
            const u = (i + 1) / 24;
            const [x, y] = lay(add(p, [0.3 * b.depth * (1 - 0.4 * u), 0]));
            return [x, y, 0.5 * w] as const;
          }),
          HUES.echoBone,
          { key: "spine" },
        ),
        strokes(
          limbs.map((l) => all(l.bone)),
          HUES.echoBone,
          w,
          { key: "limbBones" },
        ),
      ]),
    ];
    calipers =
      week <= 14
        ? measured(
            lay(b.crown),
            lay(b.rump),
            `crown to rump ${Math.round(10 * dist(b.crown, b.rump))} mm`,
          )
        : [];
  }
  return part("ultrasound", [
    group({ key: "picture", clip: fan() }, [
      facets([fan()], HUES.echoTissue, { key: "tissue" }),
      ...shown,
      dots(speckle(420, 3), "#ffffff", { key: "speckle", opacity: 0.16 }),
      dots(speckle(420, 11), "#000000", { key: "grain", opacity: 0.22 }),
    ]),
    ...calipers,
  ]);
}

// ----- The drawing ---------------------------------------------------------------------------------

export interface PregnancyBuild {
  readonly week: number;
  readonly scan: (typeof SCANS)[number] | undefined;
  readonly outline?: string | undefined;
}

/** How far it is turned, its head up, or any way it likes, while there is room, and head down after. */
const TURN = through([
  [8, 0.5],
  [14.5, 0.5],
  [18.5, Math.PI + 0.4],
  [40, Math.PI + 0.4],
]);

/** How far back and up of the womb's middle its own middle is, and how much shorter it is seen, its back turned a little to the side. */
const BACKWARD = through([
  [14, 0],
  [20, 0.2],
  [24, 0.7],
  [36, 0.6],
  [40, 0.9],
]);
const UPWARD = through([
  [18, 0],
  [24, 0.5],
  [32, 0.4],
  [36, 0],
  [40, -0.4],
]);
/**
 * How far the head has dropped into her pelvis, engaged, which is what
 * "the baby dropping" means (Wikipedia, "Cephalic presentation"): by 36
 * weeks in a first pregnancy, though later in some, or only in labor
 * (MedlinePlus, "Your baby in the birth canal"), and two to four weeks
 * before birth (Wikipedia, "Fundal height"). It is drawn dropping
 * between 36 and 38 weeks.
 *
 * Dropped, the baby lies along the womb, its whole length seen (LONG),
 * turned a little more to point its head at the cervix (TILT, radians),
 * both judged.
 */
export const DROP = [36, 38] as const;
export const droppedAt = (week: number): number => eased(week, ...DROP);
const LONG = 0.95;
const TILT = 0.05;
/** The waters in front of the dropped head, and the womb's thin wall, between it and the cervix: judged (cm). */
export const FOREWATERS = 0.5;
/** How much thinner the womb's lower wall is round the dropped head: judged. */
const THIN = 0.75;
/** How much further forward over the pubic bone the womb goes once the head has dropped, its belly lower: judged. */
const GIVE = 1.5;
const ASIDE = through([
  [18, 1],
  [26, 0.95],
  [40, 0.9],
]);

export interface Lying {
  readonly baby: Baby;
  /** From the baby's own frame to her centimeters. */
  readonly lay: Lay;
  /** The space it has, its wall taken off, and the womb round that. */
  readonly cavity: (a: number) => Vec;
  readonly room: Vec;
}

/** How the baby lies in the womb in a week. */
export function lyingAt(week: number): Lying {
  const drop = droppedAt(week);
  const grown = babyAt(week);
  // Dropped, its head is turned to her side, as a head enters the
  // pelvis (Wikipedia, "Presentation (obstetrics)"), so her middle cuts
  // it across its width, and its nod is seen end on. It turns, then
  // drops.
  const b: Baby = {
    ...grown,
    head: {
      ...grown.head,
      seen: lerp(1, SIZES.headAcross(week) / grown.head.long, Math.sqrt(drop)),
      bent: -NOD * drop,
    },
  };
  const cavity = wombAt(week, muscle(week));
  const turn = TURN(week) + TILT * drop;
  const middle = mid(b.rump, b.crown);
  const room = mid(cavity(Math.PI / 2), cavity((3 * Math.PI) / 2));
  const high = add(room, [BACKWARD(week), UPWARD(week)]);
  const short = lerp(
    ASIDE(week) *
      (1 - 0.55 * eased(week, 14, 16.5) * Math.abs(libm.sin(TURN(week)))),
    LONG,
    drop,
  );
  const frame: Lay = (q) =>
    put([q[0] - middle[0], short * (q[1] - middle[1])], [0, 0], turn);
  // Dropped, the head's lowest point is FOREWATERS above the cervix,
  // along the line from the womb's middle to it, and its middle is
  // midway between the womb's walls there.
  const os = cavity(0);
  const d = dist(os, room);
  const [dx, dy]: Vec = [(os[0] - room[0]) / d, (os[1] - room[1]) / d];
  const alongOf = ([x, y]: Vec): number => x * dx + y * dy;
  const acrossOf = ([x, y]: Vec): number => y * dx - x * dy;
  const head = onHeadOf(b, HEAD).map(frame);
  const reach = Math.max(...head.map(alongOf));
  const c = frame(b.head.at);
  const down = lerp(alongOf(high), alongOf(os) - FOREWATERS - reach, drop);
  const level = alongOf(c) + down;
  const walls = round(cavity, 180)
    .filter((q) => Math.abs(alongOf(q) - level) < 1)
    .map(acrossOf);
  const middleAcross =
    (Math.min(...walls) + Math.max(...walls)) / 2 - acrossOf(c);
  const side = lerp(acrossOf(high), middleAcross, drop);
  const lies: Vec = [down * dx - side * dy, down * dy + side * dx];
  return {
    baby: b,
    cavity,
    room,
    lay: (q) => add(frame(q), lies),
  };
}

/** Its outline, the head and trunk, and each limb's two lengths with how thick they are (cm). */
export function outlineOf({ baby: b, lay }: Lying): {
  body: Vec[];
  limbs: (readonly [Vec, Vec, number])[];
} {
  return {
    body: [...b.trunk, ...onHeadOf(b, HEAD)].map(lay),
    limbs: Object.values(b.limbs).flatMap((l) => [
      [lay(l.upper[0]), lay(l.upper[1]), l.thick[0]] as const,
      [lay(l.lower[0]), lay(l.lower[1]), l.thick[1]] as const,
      [lay(l.end.at), lay(l.end.at), 2.6 * l.end.r] as const,
    ]),
  };
}
/** The pubic bone, and the front of her spine at a height (cm). */
export const PUBIC_BONE = PUBIC.map((q): Vec => add(q, [-5, 0]));
export const spineAt = (y: number): number => BACK(y) - 6.2;

function drawing(p: PregnancyBuild): {
  els: Element[];
  anchors: Record<string, Vec>;
  places: PregnancyPlaces;
} {
  const { week } = p;
  const lying = lyingAt(week);
  const { baby: b, cavity, room, lay: inHer } = lying;
  const lay: Lay = (q) => M(inHer(q));
  const her = mother(week);

  // The placenta, on the back wall toward the top.
  const wide = placentaAcross(week);
  const at = 2.1;
  let half = 0.05;
  const lengthOf = (h: number): number => {
    const pts = Array.from({ length: 21 }, (_, i) =>
      cavity(at + h * (i / 10 - 1)),
    );
    return pts.slice(1).reduce((s, q, i) => s + dist(pts[i]!, q), 0);
  };
  while (half < 0.95 && lengthOf(half) < wide) {
    half += 0.01;
  }
  const bed = Array.from({ length: 25 }, (_, i) =>
    cavity(at + half * (i / 12 - 1)),
  );
  const inner = bed.map((q, i): Vec => {
    const u = i / 12 - 1;
    const t =
      placentaThick(week) *
      Math.sqrt(Math.max(0, 1 - u * u * u * u)) *
      (1 + 0.06 * libm.cos(i * 2.4));
    const d = dist(q, room);
    return mid(q, room, Math.min(0.8, t / d));
  });
  const leaves = inner[12]!;

  // The cord: 55 to 60 cm at the end, coiled, so drawn with its slack.
  const navel = inHer(b.navel);
  const turn = TURN(week);
  const ahead = put([-1, 0], [0, 0], turn);
  const slack = 0.3 * b.depth + 0.4;
  const aside = put([0, 1], [0, 0], turn);
  const from = (f: number, s: number): Vec =>
    add(navel, [
      slack * (f * ahead[0] + s * aside[0]),
      slack * (f * ahead[1] + s * aside[1]),
    ]);
  const near = mid(
    leaves,
    room,
    Math.min(0.5, (0.8 * slack) / dist(leaves, room)),
  );
  const cord = P.smooth([navel, from(1, 0.1), from(1.5, -0.5), near, leaves]);
  const thick = lerp(0.35, 1.5, eased(week, 8, 34));
  const along = Array.from({ length: 90 }, (_, i) => P.pointAt(cord, i / 89)!);
  const twist = (phase: number): Vec[] =>
    along.map((q, i) => {
      const a = along[Math.max(0, i - 1)]!;
      const c = along[Math.min(89, i + 1)]!;
      const d = dist(a, c) || 1;
      const s = 0.27 * thick * libm.sin((i / 89) * 5 * TAU + phase);
      return M([
        q[0] - ((c[1] - a[1]) / d) * s,
        q[1] + ((c[0] - a[0]) / d) * s,
      ]);
    });
  const size = CM * thick;

  return {
    els: [
      ...part("mother", her.els),
      ...part("uterus", [
        soft([round(wombAt(week, 0)).map(M)], HUES.uterus, { key: "muscle" }),
      ]),
      ...part("cervix", [
        facets(
          [ribbon([M([2.9, -4.2]), M([4.6, -6.2]), M([5.6, -8])], () => 0.2)],
          HUES.cervix,
        ),
      ]),
      ...part("amnioticFluid", [soft([round(cavity).map(M)], HUES.fluid)]),
      ...part("placenta", [
        facets([[...bed, ...inner.toReversed()].map(M)], HUES.placenta, {
          key: "body",
        }),
        strokes([inner.map(M)], lighter(HUES.placenta, 0.14), 0.035, {
          key: "face",
        }),
      ]),
      ...pubicBone(),
      ...part("baby", drawBaby(b, lay, eased(week, 10, 30))),
      ...part("umbilicalCord", [
        strokes([along.map(M)], HUES.cord, size, { key: "sheath" }),
        strokes([twist(0)], HUES.vein, 0.34 * size, { key: "vein" }),
        strokes([twist(2.4), twist(3.9)], HUES.artery, 0.17 * size, {
          key: "arteries",
        }),
      ]),
      ...part("scaleBar", [
        strokes(
          [
            [
              [SCALE[0], SCALE[1]],
              [SCALE[0] + 10 * CM, SCALE[1]],
            ],
          ],
          HUES.measure,
          0.04,
          { key: "bar" },
        ),
        text("10 cm", {
          key: "label",
          at: [SCALE[0] + 5 * CM, SCALE[1] - 0.22],
          size: 0.26,
          fill: HUES.measure,
          align: "center",
        }),
      ]),
      ...(p.scan === undefined ? [] : scan(week, p.scan, babyAt(week))),
    ],
    anchors: {
      navelPoint: M(her.navel),
      babysHead: lay(b.head.at),
      wombTop: M([topX(week), top(week)]),
    },
    places: {
      placenta: M(mid(bed[12]!, leaves, 0.5)),
      placentaFace: M(leaves),
      cord: M(P.pointAt(cord, 0.55)!),
      baby: lay(b.head.at),
    },
  };
}

/** Where a drawing that shows a pregnancy points into it. */
export interface PregnancyPlaces {
  /** The placenta's middle, halfway through it. */
  readonly placenta: Vec;
  /** Where the cord leaves the placenta's face. */
  readonly placentaFace: Vec;
  /** A point along the cord. */
  readonly cord: Vec;
  /** The middle of the baby's head. */
  readonly baby: Vec;
}
export const pregnancyPlaces = (b: PregnancyBuild): PregnancyPlaces =>
  drawing(b).places;

export const drawPregnancy = (b: PregnancyBuild): Element[] => [
  group(
    { key: "pregnancy", trueColor: true, scaleWidth: true },
    lined(
      drawing(b).els,
      b.outline,
      ["mother"],
      ["muscle", "trunk", "skull", "body"],
    ),
  ),
];

/** The whole, to fit a view over its captions. */
export const PREGNANCY_BOUNDS: readonly [number, number, number, number] = [
  -5.7, -2.95, 7.5, 3.9,
];

// ----- The component -------------------------------------------------------------------------------

const props = z.object({
  /** A pregnancy by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** The week, 8 to 40, counted from the last period's first day. */
  week: z.number().default(20),
  /** What the ultrasound is pointed at: the baby from the "side", its "head" across, or nothing with false. */
  scan: z.union([z.enum(SCANS), z.literal(false)]).default("side"),
  /** A cartoon line round the figure and thin inside, in this color; none by default. */
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): PregnancyBuild {
  const [from, to] = WEEKS;
  if (p.week < from || p.week > to) {
    throw new RenderError(
      `"week" is drawn from ${from} to ${to}, counted from the last period's first day, not ${p.week}`,
      "week",
    );
  }
  return {
    week: p.week,
    scan: p.scan === false ? undefined : p.scan,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const pregnancyBuild = (
  given: Record<string, unknown>,
): PregnancyBuild => buildOf(props.parse(given));

export const Pregnancy = component({
  describe:
    "A baby growing in the womb, week 8 to 40, at one scale in its mother seen from her left. The baby, the uterus, the amniotic fluid, the placenta and the umbilical cord; and beside it what an ultrasound shows, fluid black and bone white, with the baby's length or its head measured.",
  props,
  presets: "asset",
  render: (p: Props) => drawPregnancy(buildOf(p)),
  anchors: (p: Props) => drawing(buildOf(p)).anchors,
  absent: (p: Props): Record<string, string> => {
    const drawn = drawnKeys(drawing(buildOf(p)).els);
    const off = p.scan === false;
    const none = `the ultrasound is left out: give "scan": "side" or "head"`;
    const why: Record<string, string> = {
      ultrasound: none,
      babyEcho: none,
      boneEcho: none,
      fluidEcho: off
        ? none
        : `the scan is across the head, which fills it: give "scan": "side"`,
      calipers: off
        ? none
        : `a baby is measured from its side to week 14: give "week" up to 14, or "scan": "head"`,
    };
    return Object.fromEntries(
      Object.entries(why).filter(([k]) => !drawn.has(k)),
    );
  },
  bounds: () => PREGNANCY_BOUNDS,
});
