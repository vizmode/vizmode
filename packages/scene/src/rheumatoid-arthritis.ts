/**
 * What happens in rheumatoid arthritis (notebooks/assets.md, "What happens
 * in rheumatoid arthritis"): where in the hand a joint is and what attacks
 * it, a healthy joint beside one that changes step by step, where in the
 * body it is felt, and how osteoarthritis differs.
 *
 * The hand is the library's own (`hand`), its loops as that figure holds
 * them. A joint is one function of what has changed in it (`jointOf`), and
 * how much lining, fluid and cartilage there is is the area of what is
 * drawn (`amountsOf`), so the bars and the words can't differ from it.
 */

import { borrowed } from "./cycle-place.ts";
import { lined, part } from "./cell-draw.ts";
import { DEG, dots, facets, hoops, soft } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path } from "./draw.ts";
import { decodeLoop } from "./figure.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { Person } from "./person.ts";
import { eased } from "./photosynthesis.ts";
import { drawnKeys } from "./unseen.ts";

export const ARTHRITIS_VIEWS = ["place", "joint", "body", "kinds"] as const;
export type ArthritisView = (typeof ARTHRITIS_VIEWS)[number];
/** What each whole count of `course` adds. */
export const COURSE: readonly string[] = [
  "a healthy joint",
  "the lining inflamed",
  "more fluid, and swelling",
  "the lining over the cartilage",
  "cartilage and bone worn",
];
export const COURSE_LAST = COURSE.length - 1;
/** What each whole count of `felt` adds. */
export const FELT: readonly string[] = [
  "the hands and wrists",
  "the feet",
  "other joints, and more than joints",
];
export const FELT_LAST = FELT.length - 1;

export interface ArthritisBuild {
  readonly shows: ArthritisView;
  readonly attack: number;
  readonly course: number;
  readonly felt: number;
  readonly wears: number;
  readonly outline: string | undefined;
}

const HUE = {
  skin: "#dcab88",
  bone: "#ecd9a8",
  cartilage: "#eef3f8",
  fluid: "#8fc3df",
  calm: "#e8a7a2",
  sore: "#cf5161",
  capsule: "#8a776c",
  immune: "#6b4fb0",
  spur: "#d9b36a",
  gone: "#8d98a3",
  spot: "#cf5161",
} as const;

// ----- A joint ---------------------------------------------------------------------------------------

/** What has changed in a joint, each from 0. */
export interface Change {
  /** How inflamed and thick its lining is, 0 to 1. */
  readonly inflamed: number;
  /** How far more fluid swells it, 0 to 1. */
  readonly swollen: number;
  /** How far the lining has grown over the cartilage, 0 to 1. */
  readonly over: number;
  /** How far cartilage and bone are worn at the edges, 0 to 1. */
  readonly worn: number;
  /** How far osteoarthritis has worn the cartilage and grown bone at its edges, 0 to 1. */
  readonly rough: number;
}
export const HEALTHY: Change = {
  inflamed: 0,
  swollen: 0,
  over: 0,
  worn: 0,
  rough: 0,
};
/** What `course` has changed. */
export const courseAt = (course: number): Change => ({
  ...HEALTHY,
  inflamed: eased(course, 0, 1),
  swollen: eased(course, 1, 2),
  over: eased(course, 2, 3),
  worn: eased(course, 3, 4),
});

/**
 * Places in a joint are at a distance from the middle of the round upper
 * bone's end, whose radius is 1, and an angle from straight down, on the
 * right; the left is its mirror.
 */
const at = (r: number, deg: number): Vec => [
  r * libm.sin(deg * DEG),
  -r * libm.cos(deg * DEG),
];
/** A healthy cartilage's thickness, and the fluid's between the two. */
const THICK = 0.14;
const GAP = 0.07;
/** Where the upper bone's cartilage ends, where the bare bone past it ends at the capsule, and where the lower bone's cartilage ends. */
export const EDGE = 70;
export const BARE = 122;
const RIM = 50;
/** The farthest the lining grows in over the cartilage, and the deepest and widest the bone is worn. */
const OVER = 34;
const NOTCH = { from: EDGE + 1, to: 113, deep: 0.2 } as const;

const hump = (t: number): number =>
  t <= 0 || t >= 1 ? 0 : libm.sin(t * 180 * DEG);
/** How thick a cartilage is at an angle, of the two that end at `edge`. */
function cartilageAt(c: Change, deg: number, edge: number): number {
  if (deg >= edge) {
    return 0;
  }
  const side = smoothstep(clamp((deg - 0.35 * edge) / (0.6 * edge)));
  const end = Math.sqrt(clamp((edge - deg) / 7));
  const worn = 1 - c.worn * (0.3 + 0.7 * side);
  const rough =
    1 -
    c.rough * (0.86 - 0.5 * side) +
    c.rough * 0.12 * libm.sin(deg * 24 * DEG);
  return THICK * end * worn * rough;
}
/** How far out the upper bone is at an angle: round, then in to its neck, a notch worn in it and a spur grown on it. */
const boneAt = (c: Change, deg: number): number =>
  1 -
  0.05 * hump((deg - 95) / 54) -
  c.worn * NOTCH.deep * hump((deg - NOTCH.from) / (NOTCH.to - NOTCH.from)) +
  c.rough * 0.2 * smoothstep(hump((deg - EDGE + 8) / 34));
/** Where the lining turns back from the capsule over the bone, how much thicker each side of it gets by how far it is from the turn, so that the two never cross. */
const cornerOf = (c: Change): number => lerp(0.19, 0.36, c.swollen);
/** How thick the lining is over the bare bone, and over the cartilage where it has grown. */
function overAt(c: Change, deg: number): number {
  const from = EDGE - c.over * OVER;
  if (deg <= from || deg >= BARE) {
    return 0;
  }
  const calm =
    0.035 *
    Math.sqrt(clamp((deg - from) / 6)) *
    Math.sqrt(clamp((BARE - deg) / 6));
  const thick =
    clamp((deg - from) / (28 + 20 * c.over)) * clamp((BARE - deg) / 14);
  // Where the bone is worn, the lining has filled the notch.
  const lies = Math.min(
    cornerOf(c) * (BARE - deg) * DEG,
    calm + 0.13 * c.inflamed * smoothstep(thick),
  );
  return (
    lies +
    (1 - boneAt(c, deg) - 0.05 * hump((deg - 95) / 54)) * (c.worn > 0 ? 1 : 0)
  );
}
/** The surface of the upper bone's end that the fluid touches. */
const topAt = (c: Change, deg: number): number =>
  boneAt(c, deg) + cartilageAt(c, deg, EDGE) + overAt(c, deg);

export interface Joint {
  /** Each closed, on the right of the middle but for the bones, which are whole. */
  readonly upper: readonly Vec[];
  readonly lower: readonly Vec[];
  readonly upperCartilage: readonly Vec[];
  readonly lowerCartilage: readonly Vec[];
  readonly capsule: readonly Vec[];
  /** The lining inside the capsule, and over the bare bone. */
  readonly lining: readonly Vec[];
  readonly over: readonly Vec[];
  /** The fluid, whole. */
  readonly fluid: readonly Vec[];
  readonly skin: readonly Vec[];
  /** Where immune cells lie in the lining. */
  readonly cells: readonly Vec[];
}
const mirror = ([x, y]: Vec): Vec => [-x, y];
const steps = (n: number, from: number, to: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => lerp(from, to, i / n));
/** A shape on the right and its mirror, closed as one. */
const both = (right: readonly Vec[]): Vec[] => [
  ...right,
  ...right.map(mirror).reverse(),
];

/** The joint, as what has changed in it leaves it. */
export function jointOf(c: Change): Joint {
  // The bones come nearer as the cartilage between them thins.
  const under = 1 + cartilageAt(c, 0, EDGE) + GAP + cartilageAt(c, 0, RIM);
  const up = 1 + 2 * THICK + GAP - under;
  const low = (x: number, y: number): Vec => [x, y + up];
  const bed = (deg: number, r = 1 + 2 * THICK + GAP): Vec => {
    const [x, y] = at(r, deg);
    return low(x, y);
  };
  const spur = c.rough * 0.16;
  const side = [
    low(1.07 + spur * 0.8, -0.93 + spur * 0.3),
    low(1.07 + spur, -1.03),
    low(1.07 + spur * 0.3, -1.16),
    low(0.98, -1.32),
    low(0.74, -1.72),
    low(0.6, -2.2),
    low(0.56, -2.75),
    low(0.56, -3.2),
  ];
  const top: Vec = at(boneAt(c, BARE), BARE);
  const foot: Vec = low(1.07, -1.08);
  // The capsule, out from the upper bone's neck and in to the lower bone's edge.
  const wide =
    0.38 +
    0.42 * c.inflamed +
    0.62 * c.swollen +
    0.16 * c.over +
    0.06 * c.worn +
    0.12 * c.rough;
  const curve = (t: number): Vec => {
    const s = 1 - t;
    const [a, b, d, e] = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t];
    return [
      a * top[0] + b * (top[0] + wide) + d * (foot[0] + wide) + e * foot[0],
      a * top[1] +
        b * (top[1] + 0.12 * wide) +
        d * (foot[1] + 0.04 * wide) +
        e * foot[1],
    ];
  };
  const T = steps(36, 0, 1);
  const outer = T.map(curve);
  const inward = (t: number, by: number): Vec => {
    const [p, q] = [curve(Math.max(0, t - 0.01)), curve(Math.min(1, t + 0.01))];
    const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
    const n = Math.hypot(dx, dy);
    const [x, y] = curve(t);
    return [x + (dy / n) * by, y - (dx / n) * by];
  };
  const liningAt = (t: number): number => {
    const ends = Math.sqrt(clamp(t / 0.12)) * Math.sqrt(clamp((1 - t) / 0.12));
    const folds = 1 + 0.22 * c.inflamed * libm.sin(t * 1500 * DEG);
    const [x, y] = curve(t);
    return Math.min(
      cornerOf(c) * Math.hypot(x - top[0], y - top[1]),
      ends *
        (0.05 + 0.17 * c.inflamed * folds + 0.05 * c.over + 0.02 * c.rough),
    );
  };
  const inner = T.map((t) => inward(t, liningAt(t)));
  const A = steps(61, 0, BARE);
  const surface = A.map((d) => at(topAt(c, d), d));
  const B = steps(25, 0, RIM);
  const lowSurface = B.map((d) =>
    bed(d, 1 + 2 * THICK + GAP - cartilageAt(c, d, RIM)),
  );
  const rightFluid = [
    ...surface,
    ...inner.slice(1),
    ...side.slice(0, 1),
    ...[...lowSurface].reverse(),
  ];
  const O = A.filter((d) => overAt(c, d) > 0);
  return {
    upper: both([
      ...steps(61, 0, BARE).map((d) => at(boneAt(c, d), d)),
      [0.7, 0.86],
      [0.62, 1.2],
      [0.58, 1.7],
      [0.6, 2.3],
    ]),
    lower: both([...B.map((d) => bed(d)), ...side]),
    upperCartilage: both([
      ...A.filter((d) => d < EDGE).map((d) =>
        at(boneAt(c, d) + cartilageAt(c, d, EDGE), d),
      ),
      ...A.filter((d) => d < EDGE)
        .reverse()
        .map((d) => at(boneAt(c, d) - 0.02, d)),
    ]),
    lowerCartilage: both([
      ...lowSurface,
      ...[...B].reverse().map((d) => bed(d, 1 + 2 * THICK + GAP + 0.02)),
    ]),
    capsule: outer,
    lining: [...outer, ...[...inner].reverse()],
    over:
      O.length < 2
        ? []
        : [
            ...O.map((d) => at(topAt(c, d), d)),
            ...O.reverse().map((d) =>
              at(boneAt(c, d) + cartilageAt(c, d, EDGE), d),
            ),
          ],
    fluid: both(rightFluid),
    skin: both([
      [0, 2.3],
      [0.7, 2.3],
      [1.02, 2.28],
      [1.06, 1.5],
      ...steps(8, 0.12, 0.88).map((t) => inward(t, -0.34)),
      [1.12, -2 + up],
      [0.98, -2.6 + up],
      [0.96, -3.18 + up],
      [0.7, -3.2 + up],
      [0, -3.2 + up],
    ]),
    cells: steps(8, 0.2, 0.9).map((t) => inward(t, 0.45 * liningAt(t))),
  };
}
const areaOf = (loop: readonly Vec[]): number =>
  Math.abs(
    loop.reduce((n, [x, y], i) => {
      const [u, v] = loop[(i + 1) % loop.length]!;
      return n + x * v - u * y;
    }, 0),
  ) / 2;
export interface Amounts {
  readonly lining: number;
  readonly fluid: number;
  readonly cartilage: number;
}
const measured = (j: Joint): Amounts => ({
  lining: 2 * (areaOf(j.lining) + areaOf(j.over)),
  fluid: areaOf(j.fluid),
  cartilage: areaOf(j.upperCartilage) + areaOf(j.lowerCartilage),
});
const AT_FIRST = measured(jointOf(HEALTHY));
/** How much there is of each, beside a healthy joint's: the areas drawn. */
export function amountsOf(j: Joint): Amounts {
  const now = measured(j);
  return {
    lining: now.lining / AT_FIRST.lining,
    fluid: now.fluid / AT_FIRST.fluid,
    cartilage: now.cartilage / AT_FIRST.cartilage,
  };
}

interface Place {
  readonly x: number;
  readonly y: number;
  readonly k: number;
}
const onto =
  (p: Place) =>
  ([x, y]: Vec): Vec => [p.x + p.k * x, p.y + p.k * y];
const edgeOf = (fill: string): string => mix(fill, "#2a2226", 0.55);
const shape = (
  loops: readonly (readonly Vec[])[],
  fill: string,
  key?: string,
): Element[] => [
  facets(loops, fill, key === undefined ? {} : { key }),
  lines(
    loops.map((l) => [...l, l[0]!]),
    0.02,
    { stroke: edgeOf(fill), opacity: 0.75 },
  ),
];
/** The immune cells come in from outside the joint as `attack` goes from 0 to 1. */
const comingIn = (j: Joint, attack: number): Vec[] =>
  j.cells.map(([x, y], i): Vec => [
    x + (1 - attack) * (0.2 + 0.03 * (i % 3)),
    y,
  ]);
/** A place in the lining between two of the cells. */
const inLining = (j: Joint): Vec => {
  const [a, b] = [j.cells[5]!, j.cells[6]!];
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
};
function joint(
  key: string,
  c: Change,
  p: Place,
  attack: number,
  seen = 1,
): Element[] {
  const j = jointOf(c);
  const to = onto(p);
  const two = (l: readonly Vec[]): Vec[][] => [
    l.map(to),
    l.map(mirror).map(to),
  ];
  const pink = mix(HUE.calm, HUE.sore, c.inflamed);
  const cells = comingIn(j, attack);
  return part(key, [
    ...part("skin", [soft([j.skin.map(to)], HUE.skin, { key: "body" })]),
    ...part("fluid", [facets([j.fluid.map(to)], HUE.fluid, { key: "body" })]),
    ...part("bone", [
      ...shape([j.upper.map(to)], HUE.bone, "body"),
      ...shape([j.lower.map(to)], HUE.bone),
    ]),
    ...part(
      "cartilage",
      shape(
        [j.upperCartilage.map(to), j.lowerCartilage.map(to)],
        HUE.cartilage,
        "body",
      ),
    ),
    ...part(
      "lining",
      shape(
        [...two(j.lining), ...(j.over.length === 0 ? [] : two(j.over))],
        pink,
        "body",
      ),
    ),
    ...part("capsule", [
      lines(two(j.capsule), 0.075 * p.k, { stroke: HUE.capsule }),
    ]),
    ...part(
      "immuneCells",
      [
        dots(
          [...cells, ...cells.map(mirror)].map(
            (q) => [...to(q), 0.065 * p.k] as const,
          ),
          HUE.immune,
          { key: "body" },
        ),
      ],
      seen,
    ),
  ]);
}

// ----- The hand, as the library has it ---------------------------------------------------------------

interface Drawn {
  readonly key: string;
  readonly d: readonly string[];
  readonly shadow: readonly string[];
  readonly light: readonly string[];
}
/** BodyParts3D's `hand`: its loops, in its own pixels. */
export const HAND: readonly Drawn[] = [
  {
    key: "hamate",
    d: [
      "wtAsUFCnA{D^kDCcAO_@s@NcACo@SW[?b@SN{ARoBb@o@?Cv@fAf@f@z@Fb@j@^vAzCJBb@G",
    ],
    shadow: [
      "cxA{UBSGSg@{@[[C[FK^GNKj@{AV[JW?cA^KzANf@??[O_@s@NcACo@SW[?b@SN{ARoBb@o@?Cv@fAf@f@z@Fb@j@^BN",
    ],
    light: ["wtAsUFCJg@f@oA?[KOCgAGOSOc@?c@ZKV?f@^~@BnB"],
  },
  {
    key: "capitate",
    d: [
      "ckAgPv@Sr@s@b@o@r@_C?_A_@GOK?w@GWBoBROWw@OKCOSK?GWBkEKc@O?KG?Kf@WBN^BbA_@jDOZCr@s@vACZj@FjAf@NZCb@KRNBBFbAV",
    ],
    shadow: [
      "_rAsTVs@Z[ZKn@{@b@sAf@w@^_Bn@_@Z_@VGBWKCGOWBkEKc@O?KG?Kf@WBN^BbA[vCSn@Cr@KJk@zA?Jj@F",
    ],
    light: ["ojAoPb@KfAoA?SSs@SFGRgAnACZFB", "shAsXJGBO?cBSF[j@?b@"],
  },
  {
    key: "trapezoid",
    d: ["wbAoYf@g@~@gCNK^o@r@c@O_@w@[kB?sAV[GBz@g@ZCnBFV?v@NJfAV"],
    shadow: [
      "geAcZFW?SGK?w@Bc@JW^Sz@OvAKV?JJ?Gr@c@O_@w@[kB?sAV[GBz@g@ZCnBFV?v@NJ",
    ],
    light: ["wbAoY^[Rg@O?[Z"],
  },
  {
    key: "trapezium",
    d: [
      "{_A_OrEcAn@[f@KrAoARc@?k@W[_Bo@s@c@w@Ws@o@ScA?c@NKN[r@k@kAZk@f@G??Fo@r@gArCcA~@CJ?Vz@rBCv@Nn@VZ",
    ],
    shadow: [
      "cbAwQVk@NsARg@^_@f@Sb@GfDNr@CNG?Ko@SOOsB{@_@g@O{@?c@NKN[b@c@F??GcAZk@f@G??Fo@r@gArCcA~@Cb@z@rB",
    ],
    light: ["o_AcOfE_An@[f@KrAoARc@CKo@SoD?{AF_@Jk@jAWjAJz@FR"],
  },
  {
    key: "pisiform",
    d: ["gaBoSjA_@j@o@V{@?kBKg@OWWOsBg@s@C[VGZGrD^zAr@n@"],
    shadow: ["sbBwSJ_@?_B^sAr@_Aj@K?GNKc@ScB_@s@C[VGZGrD^zA"],
    light: ["o_BgTRGRS?GVSJ[CSg@c@K?OZGn@"],
  },
  {
    key: "triquetral",
    d: [
      "{`BgRbC[^S^_@Bo@Ng@Co@GCCOs@o@Ks@k@cA_Ac@_@Fk@VnB^f@VR^F^BbACf@Sr@o@v@gA^g@?w@w@Bf@b@r@",
    ],
    shadow: [
      "cbBkRBc@K?w@w@Fn@JFRb@",
      "kzAcWFKCo@GCCOs@o@Ks@k@cA_Ac@kAZnBb@b@RVb@Fz@ZNNj@VZF?",
    ],
    light: ["o}A_S^GVO?Gg@k@OGCK[^?JVZ"],
  },
  {
    key: "lunate",
    d: [
      "wxA_KvBS~@WvAsDBc@O[kAg@k@GB[KVO?w@Ok@FO_@KBo@f@CV_@^g@Rk@j@?Fw@r@Sb@?NR^r@b@nCb@",
    ],
    shadow: [
      "__BoLNs@n@_@VKf@Nb@GV[Vs@f@c@N[b@_@J?JKJBBk@KVgAOk@FS_@k@^OR?N_@^g@RkBrBKf@R^",
    ],
    light: ["wuAoKvA[Zw@?_ARC?FF?^kAWBSRSf@{@V[Zk@zA?J"],
  },
  {
    key: "scaphoid",
    d: [
      "wkA_IjBOnCc@f@c@f@S~@GbAc@b@c@Fc@KGoBf@g@OW[Oo@Bw@g@gAWcASNg@vASNc@v@s@r@s@R{A?s@O[SKB{@zB?NZr@ZZZJv@R",
    ],
    shadow: [
      "wpAkJFSb@_@zB_ABGfA_@jBkAR?FRf@^Z?ZSKg@Bw@{@sB?WWNg@vASNc@v@s@r@s@R{A?s@O[SKB{@zB?NZr@",
    ],
    light: ["_jAgIbEk@^WCW[[gAS_@B{ArAGN?Z", "c~@kMZKVWWWCOkARFZ"],
  },
  {
    key: "distal_phalanx_of_little_finger",
    d: ["cnBocCv@OZ?v@o@?SSWg@W_@s@G_BJSB[K_@g@c@w@C[JS^CnARjA?bAg@vA^V"],
    shadow: ["oqBsdCb@cA?{AGKCjAg@rA", "cqBckCV[J{@ROr@OFKGO_AGg@VKr@"],
    light: ["smBscCf@KZ?j@c@GKg@Ow@gABSNK?{B_@?WRNbBN^Cj@Sv@Bj@BF"],
  },
  {
    key: "middle_phalanx_of_little_finger",
    d: [
      "slBsqBbBSb@Sn@cANs@_@_@Sk@GC_AoDKwAJKF[GGKo@KCON[?s@NkBWKFGnAZ^Nr@JfJjA~@",
    ],
    shadow: ["_oBorBFCFk@?w@OSg@K?bB"],
    light: [
      "cjBcrBv@WRWGOc@FWNKZ",
      "gjBcwBRWBw@N_@?[Ss@K?GOCoAGBGSG?O[SO_AC_@FGBBNn@RNRBr@RbABbAVZJBNz@",
    ],
  },
  {
    key: "proximal_phalanx_of_little_finger",
    d: [
      "{fB{tAjB[j@SNSF?Vs@?gAKk@oAsDsAsJGkCWoAGCSf@o@^_BRk@?WSC^FbANZNfAVjH?jCSzBKZ?~@^n@b@Zf@F",
    ],
    shadow: ["wkBguANg@Bc@OOK[?o@VgBB{@_@sC?k@K[?{@[{@RrF?jCSzBKZ?~@^n@"],
    light: [
      "{fB{tA~AWv@WZWN[?SOG_@?c@b@cAj@O?GG[?OFSRGZ",
      "_eBc_BVW?[KWCk@WgAg@{A?_Ag@{A?OOKWRoACCZZnAj@rAfAzAVv@n@r@",
      "ciBonB?Wk@s@g@OCGWBCr@JJrA^",
    ],
  },
  {
    key: "distal_phalanx_of_ring_finger",
    d: ["_tAwrCnCc@BOBcAg@SO_@CWJGBk@Sc@[GS?kAZGfBgAbAN^ZZ"],
    shadow: ["wvAgtC^c@^ONWB[Sg@?O^_@r@[J?BGJ??Go@GkAZGfBgAbA"],
    light: ["crAgsCnASg@w@_@[K?KJOf@B^", "gqAwxCNK?Oo@?KJJN"],
  },
  {
    key: "middle_phalanx_of_ring_finger",
    d: [
      "gtAc_CfAKr@[^c@JCJWWoC?{AOsACgBG[?SRg@VK?_AK_@Gz@kCb@kA_@[[?GG?G^Br@FJGnB[vBW~C_@fABv@b@r@ZRf@F",
    ],
    shadow: ["gyAo`C^cA?wBG[?o@Jg@FoAOz@W~C_@fABv@", "{wA{lCR_@Js@?k@KSGbB"],
    light: [
      "osAg_Cn@GVKBGVG^c@F??G_@OoAJ?KNWv@_AJc@RO?cBOsAKcDg@B_AKOb@Fz@?vESnDJzABJ",
      "{sAcrCFWSBo@W?NJRRFZG",
      "koAorCNG?WS??K_@BZR",
    ],
  },
  {
    key: "proximal_phalanx_of_ring_finger",
    d: [
      "_sA{{Av@Gf@OBORWBwBKg@CcA[oBG{BFgKNgBNc@FC?oAOk@SRs@ZcAJsA?g@GWSGF[zHC~EOjEw@vEFzBFR^b@ZF",
    ],
    shadow: [
      "{zAg|ANg@Fo@Zo@CcEOk@OO?K{@bFFzBFR",
      "kzAwiBJWRgBGoCGO",
      "{yAguBJKVkAGgDVw@?SOKGFGn@",
    ],
    light: [
      "_sA{{Av@Gf@OBORWGSg@Bs@^[Cc@W{@Jo@?WNKV?V",
      "kqA_eBFCC{AVo@G{A?kDF{EN{Bo@Bc@K[_@Sk@kA?GVG?KRCZJZ?bAVNFN?zDZzA?^cAzCG~@FJb@GzA{AN?BZGjA",
      "woAo|BNS?cACFg@BSN?Vb@ZJ?",
    ],
  },
  {
    key: "distal_phalanx_of_middle_finger",
    d: [
      "cy@gzCbAGRSj@K^WGo@k@_B?k@b@{@Cc@K[o@w@cANc@Z[bA?vASb@c@Vc@j@?n@F?z@z@n@R",
    ],
    shadow: [
      "s|@_|CFC?KVg@^[N_@Fw@Oc@[bAc@Vc@j@?n@F?",
      "kz@_dD~@o@fAWNO[_@cANk@f@Oj@",
    ],
    light: ["ov@_{Cn@O^WGo@k@_B?k@b@{@Gg@CN_@?[NBn@Sj@WRK^N~AZVBJF?"],
  },
  {
    key: "middle_phalanx_of_middle_finger",
    d: [
      "wz@_eCb@Cr@SZ[VKFSBo@S_AC{AFgEJcBJWZWBg@Kk@g@JSR{AFo@S{@{@K?Oj@FnAc@rD_BbGGzAJb@r@b@zAZ",
    ],
    shadow: ["waA_gCRWZ_AC{ANsACg@cA~DCfA", "_~@wyCb@oAKOK?Oj@"],
    light: [
      "wz@_eCb@Cr@SZ[VK?WsA_@[bAk@b@CN",
      "cz@_iCVCVc@~@c@CgDRwE_BF_@z@G~Cc@nAJr@?rAFJ",
    ],
  },
  {
    key: "proximal_phalanx_of_middle_finger",
    d: [
      "o}@{_BVCBGVGVk@VoA?cASw@Cc@GgE~@oMZsA^W?cBKc@w@R_BBsB_@k@[Gv@_@z@KrCgA~LoAvEg@~@OzABj@Nb@b@f@JB~AZ",
    ],
    shadow: [
      "khAsaBNc@F{@^o@B_Bj@_CFkCJ[FcARcABkE_AjKoAvE_@n@Kb@KfABj@Nb@VR",
      "{bA{aCZWN_AZ_@BS_@SKv@_@z@",
    ],
    light: [
      "o}@{_BVCBGVGN[COSO?GSK[F_@VwC?k@J?VFC?FRNfBB?GNKZC^JBFFC",
      "{|@kgBFCFW?{AFWZWC_BNsC~@_K{ACo@SOOCOVWB[S_@SG_Af@Cb@NNC~@z@bAJV?VGN_@Vo@fAWfAOVCb@JV?Zc@nAOjABJNFrCk@VJGzAJZ?ZSfAJJ",
      "sw@oaCB_AK?SJ?NZZ",
    ],
  },
  {
    key: "distal_phalanx_of_index_finger",
    d: [
      "kZcqCbB[RS?g@c@wBR{@JKRCR[SsAOO_A[[Bs@VWjABv@Or@Wb@s@VWRCj@j@v@r@b@^BFF",
    ],
    shadow: [
      "k_@ctCJONCVWb@OZWJW?g@KK?KGBCZWf@kAf@Gf@",
      "k[o|Cr@c@^Fb@CNWo@ScARONGZ",
    ],
    light: ["{XoqCr@ORS?g@WwAGGC_@WSWCORCZ?fCVj@"],
  },
  {
    key: "middle_phalanx_of_index_finger",
    d: [
      "g`@gaCfB[Z_@J[FkC^kCb@oAZOJ[?c@cAR_@?GGS?[K_Aw@Oc@W^CZFNWfAoAnB[r@k@b@[fAFz@^j@jBjA",
    ],
    shadow: [
      "we@ceCR[^kAb@k@Z{@Z_@ZGNOf@oABc@[k@Fs@GCCOW^CZFNWfAoAnB[r@o@j@W~@Fz@",
    ],
    light: ["{_@kaCzAWb@o@JwC^kCRg@GOc@Bw@r@c@r@s@jBCz@N~@Wb@?j@"],
  },
  {
    key: "proximal_phalanx_of_index_finger",
    d: [
      "_h@saBz@Sb@o@JkABcFRwAjA_Ir@{BFKN?NSJ{@?c@_ARs@S[W_Ac@o@{@C_@_@j@CRc@~@SbBgDzLkArCo@z@o@~ACZBn@n@r@NF~A^v@^",
    ],
    shadow: [
      "sr@kdBFW?o@Ns@n@_ARg@Rw@j@oAVsAb@kAv@gDRsA^_A?o@GOBSRSZkARWF?BKGg@_@j@CRc@~@SbBgDzLkArCo@z@o@~ACbA",
    ],
    light: [
      "_h@saB~@WC[KOg@Gc@NO^?Z",
      "of@ggBVON_@RSB{BFc@vAsJj@cBGO_@Kg@BSRg@jA?r@S~@c@zD?jA[jASrA?VRr@FJ",
    ],
  },
  {
    key: "distal_phalanx_of_thumb",
    d: [
      "wRsnAv@Cz@SVOJWJs@VkF~AwDZwAKoAKO[Ok@B{AzAWvAoAnC_AbAo@Z[b@Cj@Nb@RbBn@jAVR",
    ],
    shadow: [
      "wRsnAFCB[r@{AJcCVgAj@oAfAcAr@oCNSVKK{@c@Wk@B{AzAWvAoAnC_AbAo@Z[b@Cj@Nb@RbBn@jAVR",
    ],
    light: ["wP{nA~@WScAOF[j@"],
  },
  {
    key: "proximal_phalanx_of_thumb",
    d: [
      "oXsu@VGRWF?n@_BVgDFGbCkKbAwB?OGGWR{@RgABKG{@wAWkBK?g@nA?n@JR?f@Cn@KZGBK^ONc@bAOJwCjEcAbAG?KZ?zAJ^NNb@Jr@~@nAj@f@^VJ",
    ],
    shadow: [
      "{]cx@F_@^k@jBkFnAkAR[j@{Aj@w@RoAj@cA?K{@Bc@c@c@{@WkBK?g@nA?n@JR?f@Cn@KZGBK^ONc@bAOJwCjEcAbAG?KZ?zAJ^NNb@Jb@n@",
    ],
    light: [
      "oXsu@VGb@g@?OKS?g@J[GBKb@WN_AbACV",
      "{Tg~@FC?O~AgGCWK?KNSz@KfASZ[bACv@",
    ],
  },
  {
    key: "metacarpal_5",
    d: [
      "w~A{a@rBc@nAOVKFG?cBCgBwAcDOw@O[c@oBc@gDW{Gg@kGSwANs@?c@_AwCs@VgBZsB?c@GGr@Fn@Jj@f@vAjAzHZvCf@fGV~GZvEj@nBz@z@",
    ],
    shadow: [
      "saB_c@FS?oAVk@B_ASkACw@c@kAWoEs@kD_@cF[oANwBgAsBk@[?ZnA~Hj@bGbAnRj@nB",
      "{jB_pAN_@Fk@Vc@ROF[{@?c@GGv@",
    ],
    light: [
      "s_Bky@JG?c@[_BJw@Cc@o@{BOgAFgEJk@FKRGNs@?c@OF_@G_A?_@KgA?c@ROn@Cj@FNz@v@Rb@b@VRZFv@VfAFjEFN^ZZrB",
    ],
  },
  {
    key: "metacarpal_4",
    d: [
      "ksAsc@nASv@oDWkBFwBw@kDWkCB_Gf@oKJkFR_BK[OOCo@cAN_F?k@SGj@FvBFB?VNVNbBf@bJZnIBvHCj@g@vCj@rABfDVZb@N",
    ],
    shadow: [
      "owAce@BWRSBSFCJ_@NOb@cABs@KO[GK_@CoBGc@FkFGc@?cEGc@?cDGg@BcBOoA?g@Kk@c@kAGCCOk@c@fAjSJvFCjFg@vCj@rA?fB",
      "{zAgvAR[Bw@Nk@ROnAGZ[gC?k@SGz@Fb@?bAFB",
    ],
    light: [
      "ksAsc@ZKKCGO_@BGV",
      "_tAc|@JGFSCkBZ_AG{CJ_BSoB?{@R_AJgAVg@^[BSCGwAO_A[_@?s@f@Sf@v@rAZVJZBjBJn@CnBNfACnCJj@?fC",
    ],
  },
  {
    key: "metacarpal_3",
    d: [
      "_gAgd@BKGWNg@b@{@No@b@w@NKVs@GkNV_FfAoIr@sDJkA^_AJkACs@WgBgFKkB_@OSOb@Gv@Wf@FnBGfYcAfIOf@gA~A_@~A?j@VjBg@fCBJb@NvEJJCBSF?",
    ],
    shadow: [
      "_nAsd@N[VOb@GRSRw@J_B?_@[w@?s@^oB?oARcC?gAb@{EFcCRoA?oAJwACcEc@kAGs@FsCFSb@[zAFZW?Ks@?kB_@KSGBK^Gv@Wf@FnBGfYcAfIOf@gA~A_@~A?j@VjBg@fCBJb@N",
    ],
    light: [
      "cdAwr@Bk@KoACcEZkAFk@j@wJ^cBf@kDb@w@NGJBZ_A?g@c@?{@V_D?c@BGF?RJVj@z@?ZKzA?vAOfA?fASzBCrBSrBFnDSvBVZj@V",
    ],
  },
  {
    key: "metacarpal_2",
    d: [
      "_|@gb@vCw@?KNW?cCS_ABgDfA_IbEgTJS~@gENc@j@Gn@w@ZkB?w@Ko@SWCOwBGw@_@oBg@_@g@[Jc@rAg@j@On@BjBWrCOnEwAnNgAvFkCjHc@~ASf@OJc@v@On@s@bBFf@v@^bBWjB?n@ZJ?",
    ],
    shadow: [
      "keAgc@r@cDbA_AZKjAGNWG_@SSOCCONg@F_AfAgEFs@zAsFj@wCVsDnAkICgBOw@?_ARsARs@^_@ZGn@?j@S?KcBc@_@g@[Jc@rAg@j@On@BjBWrCOnEwAnNgAvFkCjHc@~ASf@OJc@v@On@s@bBFf@",
      "ki@k`BJC?OGCCOc@CFV",
    ],
    light: [
      "wz@wb@nBg@?KNW?g@g@Wc@k@w@BkAR{Av@CJVRrB^ZR?N",
      "gw@_z@n@o@^CBFvDkSv@sC?WSCOS?w@GKW?o@^k@FSRKZk@~DCrCWjA?fAs@nCObAC~C",
      "wj@_xARK^k@Fs@w@VONCb@FZ",
      "{q@{yANOFg@Rc@?SKG{@NWb@Jf@JBNV",
    ],
  },
  {
    key: "metacarpal_1",
    d: [
      "{r@oW^C~A_AnAcCbAcAF?Z_@F?V[F?V[F?V[F?j@g@?Gb@_@?Gf@c@?G~DoEfB_Af@g@FO?w@KgASF_@?o@Og@_@oAk@s@_Ac@KOOCSc@Jo@v@BbAFBFf@_@zAs@rA_@^_@n@wDzDG?k@j@wCjAoCj@g@Rc@b@?F_@^?b@ZnAj@b@v@Vr@b@~An@JN",
    ],
    shadow: [
      "_{@c\\JSj@Sf@o@FSz@s@zAs@vAc@BGvB_AFKRGFKRG~B_B~A{AZCZ^Z?j@gANw@Ck@Wk@Bo@Z_@b@Sf@GNSoAk@s@_Ac@KOOCSc@Jo@v@BbAFBFf@_@zAs@rA_@^_@n@wDzDG?k@j@wCjA{Bb@{@ZcAjA?b@Nz@",
    ],
    light: [
      "ko@kYNGnAcCfBcBF?V[F?V[F?V[f@[rBcCS?g@VkB~AgAj@{AnAWJc@f@[~@c@b@oAZCb@JJz@BBF",
      "_^cl@z@_AfB_Af@g@?OSWOg@k@_@{AC[JOR?JVf@CfA[rABf@",
    ],
  },
  {
    key: "ulna",
    d: ["_wA?JKZkBCkBOcA_@Wo@SkAJs@C_@k@Kk@o@WW[G_@JW[C[VkC~GGzE"],
    shadow: [
      "_aB?VgBb@gAZc@f@OnABj@Oj@Cf@OFKK_@{@_@c@Cs@Js@C_@k@CSKJk@?k@KGG?_@V[Cg@JOGKS?[VcCjGGRGrC?fA",
    ],
    light: ["sxA??_@o@w@GSOO[FWb@FnA"],
  },
  {
    key: "radius",
    d: [
      "sw@?J_@JwBj@cCBgAKgAWk@WSCK[G[B{CvAk@B_AKg@Rg@b@_Ej@oAF{@KsA_@W[[FSJS^Gr@B^o@^Oj@Bn@Zv@NjA",
    ],
    shadow: [
      "ksA??wBRW~Bs@fCBfAKvB?vDWVOBSnAoAb@WfAoAb@GJOWSCK[G[B{CvAk@B_AKg@Rg@b@oCb@gBNsAKw@S[KW[k@NWb@Gr@B^o@^Oj@Bn@Zv@NjA",
    ],
    light: [
      "sw@?J_@COSGW[S?OJc@?sEs@oACoBWgB?cBn@KNBNv@j@JZ",
      "sw@kHRW?[KK[F_@b@?N",
    ],
  },
];

const HAND_SIZE = [1000, 1430] as const;
const HAND_LOOPS = HAND.map((p) => ({
  d: p.d.map(decodeLoop),
  shadow: p.shadow.map(decodeLoop),
  light: p.light.map(decodeLoop),
}));
const straight = (loops: readonly (readonly Vec[])[]): P.Path =>
  loops.flatMap((l) => P.polyline(l, true));
/** Where a place in the hand is here; a left hand is its mirror. */
const onHand =
  (p: Place, left = false) =>
  ([x, y]: Vec): Vec => [
    p.x + (left ? -1 : 1) * (x - HAND_SIZE[0] / 2) * p.k,
    p.y - (y - HAND_SIZE[1] / 2) * p.k,
  ];
function hand(key: string, to: (p: Vec) => Vec): Element[] {
  const all = (pick: "d" | "shadow" | "light"): Vec[][] =>
    HAND_LOOPS.flatMap((o) => o[pick].map((l) => l.map(to)));
  return part(key, [
    path(straight(all("d")), { key: "body", fill: HUE.bone, stroke: null }),
    path(straight(all("shadow")), {
      fill: mix(HUE.bone, "#3a2030", 0.2),
      stroke: null,
    }),
    path(straight(all("light")), {
      fill: mix(HUE.bone, "#ffffff", 0.3),
      stroke: null,
    }),
    lines(
      all("d").map((l) => [...l, l[0]!]),
      0.016,
      { stroke: edgeOf(HUE.bone), opacity: 0.8 },
    ),
  ]);
}
/** The hand's joints it is mostly felt in, in the figure's pixels: the knuckles, the middle joints of the fingers, and the wrist. */
export const HAND_JOINTS: readonly {
  readonly between: readonly [string, string];
  readonly at: Vec;
}[] = [
  { between: ["metacarpal_1", "proximal_phalanx_of_thumb"], at: [242, 460] },
  {
    between: ["metacarpal_2", "proximal_phalanx_of_index_finger"],
    at: [383, 802],
  },
  {
    between: ["metacarpal_3", "proximal_phalanx_of_middle_finger"],
    at: [556, 783],
  },
  {
    between: ["metacarpal_4", "proximal_phalanx_of_ring_finger"],
    at: [699, 746],
  },
  {
    between: ["metacarpal_5", "proximal_phalanx_of_little_finger"],
    at: [833, 692],
  },
  {
    between: [
      "proximal_phalanx_of_index_finger",
      "middle_phalanx_of_index_finger",
    ],
    at: [293, 1062],
  },
  {
    between: [
      "proximal_phalanx_of_middle_finger",
      "middle_phalanx_of_middle_finger",
    ],
    at: [489, 1079],
  },
  {
    between: [
      "proximal_phalanx_of_ring_finger",
      "middle_phalanx_of_ring_finger",
    ],
    at: [685, 1032],
  },
  {
    between: [
      "proximal_phalanx_of_little_finger",
      "middle_phalanx_of_little_finger",
    ],
    at: [865, 924],
  },
];
export const KNUCKLE: Vec = HAND_JOINTS[1]!.at;
export const WRIST: Vec = [640, 140];

const label = (
  key: string,
  text: string,
  from: Vec,
  to: Vec,
  color?: string,
  too?: string,
): Element[] => [
  word(key, text, from, 0.3, "left", color),
  ...(too === undefined
    ? []
    : [word(`${key}Too`, too, [from[0], from[1] - 0.37], 0.235, "left")]),
  lines([[[from[0] - 0.12, from[1]], to]], 0.022, { opacity: 0.9 }),
];

// ----- Where a joint is, and what attacks it -----------------------------------------------------------

const PLACE_HAND: Place = { x: -5.35, y: -0.25, k: 0.0041 };
const PLACE_JOINT: Place = { x: 0.55, y: 0.1, k: 1.05 };
function place(b: ArthritisBuild): Element[] {
  const h = onHand(PLACE_HAND);
  const c = courseAt(b.attack);
  const j = jointOf(c);
  const to = onto(PLACE_JOINT);
  const [x, y] = h(KNUCKLE);
  const r = 0.42;
  const [x0, y0, y1] = [
    PLACE_JOINT.x - 2.15,
    PLACE_JOINT.y - 3.3,
    PLACE_JOINT.y + 2.45,
  ];
  return [
    ...hand("hand", h),
    ...part("whichJoint", [
      lines(
        [
          [
            [x - r, y - r],
            [x + r, y - r],
            [x + r, y + r],
            [x - r, y + r],
            [x - r, y - r],
          ],
        ],
        0.035,
        { stroke: HUE.gone },
      ),
      lines(
        [
          [
            [x + r, y + r],
            [x0, y1 - 0.1],
          ],
          [
            [x + r, y - r],
            [x0, y0 + 0.2],
          ],
        ],
        0.022,
        { stroke: HUE.gone, opacity: 0.8 },
      ),
    ]),
    ...joint("closer", c, PLACE_JOINT, b.attack),
    ...label(
      "sayCapsule",
      "the capsule",
      [3.2, 1.75],
      to(j.capsule[9]!),
      undefined,
      "holds the joint together",
    ),
    ...label(
      "sayCells",
      "immune cells",
      [3.2, 0.85],
      to(comingIn(j, b.attack)[3]!),
      HUE.immune,
      b.attack < 0.5 ? "on their way in" : "attack the lining by mistake",
    ),
    ...label(
      "sayLining",
      "the lining",
      [3.2, -0.05],
      to(inLining(j)),
      HUE.sore,
      "called the synovium",
    ),
    ...label(
      "sayFluid",
      "fluid",
      [3.2, -0.95],
      to(at(1.17, 58)),
      "#3d86ad",
      "lets the joint slide",
    ),
    ...label(
      "sayCartilage",
      "cartilage",
      [3.2, -1.85],
      to(at(1.27, 34)),
      undefined,
      "smooth, on the ends of the bones",
    ),
    ...label("sayBone", "bone", [3.2, -2.75], to([0.3, -2.4])),
    word("handSaid", "a knuckle", [PLACE_HAND.x - 1.9, -3.2], 0.26, "left"),
  ];
}

// ----- A healthy joint beside one that changes ---------------------------------------------------------

const HEALTHY_AT: Place = { x: -5.35, y: 0.1, k: 0.96 };
const CHANGED_AT: Place = { x: -0.95, y: 0.1, k: 0.96 };
export const BARS = { x: 2.6, k: 0.56, tall: 0.26 } as const;
export const saidOf = (n: number): string =>
  n.toFixed(1) === "1.0"
    ? "as much as before"
    : n < 1
      ? `${n.toFixed(1)} of what it was`
      : `${n.toFixed(1)} times as much`;
function changes(b: ArthritisBuild): Element[] {
  const c = courseAt(b.course);
  const much = amountsOf(jointOf(c));
  const rows = [
    ["lining", "lining", much.lining, HUE.sore, 1.75],
    ["fluid", "fluid", much.fluid, "#3d86ad", 0.45],
    ["cartilage", "cartilage", much.cartilage, "#7f97ad", -0.85],
  ] as const;
  return [
    ...joint("healthy", HEALTHY, HEALTHY_AT, 0, 0),
    ...joint(
      "changed",
      c,
      CHANGED_AT,
      eased(b.course, 0.3, 0.95),
      eased(b.course, 0, 0.3),
    ),
    word("healthySaid", "healthy", [HEALTHY_AT.x, -3.3], 0.28, "center"),
    word(
      "changedSaid",
      b.course < 0.05 ? "the same, so far" : "affected",
      [CHANGED_AT.x, -3.3],
      0.28,
      "center",
    ),
    ...part(
      "amounts",
      rows.flatMap(([, , n, hue, y]) => [
        facets([box(BARS.x, y - BARS.tall, BARS.x + BARS.k * n, y)], hue),
        lines(
          [
            [
              [BARS.x + BARS.k, y + 0.08],
              [BARS.x + BARS.k, y - BARS.tall - 0.08],
            ],
          ],
          0.03,
          { stroke: HUE.gone, dash: [0.07, 0.05] },
        ),
      ]),
    ),
    ...rows.map(([key, name, n, hue, y]) =>
      word(
        `${key}Said`,
        `${name}: ${saidOf(n)}`,
        [BARS.x, y + 0.3],
        0.29,
        "left",
        hue,
      ),
    ),
    word(
      "dashSaid",
      "dashed: in the healthy joint",
      [BARS.x, -1.5],
      0.235,
      "left",
    ),
    word(
      "exampleSaid",
      "The amounts are an example.",
      [BARS.x, -1.95],
      0.235,
      "left",
    ),
    ...(b.course > 3.5
      ? [
          word(
            "whereSaid",
            "The bone is worn beside the cartilage,",
            [BARS.x, -2.4],
            0.235,
            "left",
          ),
          word(
            "whereToo",
            "where nothing covers it but the lining.",
            [BARS.x, -2.72],
            0.235,
            "left",
          ),
        ]
      : []),
  ];
}

// ----- Where it is felt --------------------------------------------------------------------------------

/** The person's own drawing with the brows thin, so the face at rest reads calm rather than stern. */
const softBrows = (els: readonly Element[]): Element[] =>
  els.map((e): Element =>
    e.kind === "group"
      ? { ...e, children: softBrows(e.children) }
      : e.kind === "path" && (e.key === "browL" || e.key === "browR")
        ? { ...e, width: 0.022 }
        : e,
  );
const PERSON = {
  pose: "stand",
  facing: "front",
  joints: { armL: 14, armR: 14 },
  mood: "calm",
  face: { smile: 0.6, eyes: 0.8 },
  skin: "brown",
  hair: "long",
  hairColor: "black",
  color: "#7f9fb8",
  pants: "#5d6b7a",
};
const PERSON_AT: Place = { x: 0, y: -0.45, k: 1.72 };
const onPerson = onto(PERSON_AT);
const NAMED = Person.anchors!(Person.props.parse(PERSON), undefined as never);
const bodyAt = (name: string): Vec => onPerson(NAMED[name]!);
const sides = (name: string): Vec[] => [bodyAt(`${name}L`), bodyAt(`${name}R`)];
const HANDS_AT: Place = { x: 4.35, y: -0.3, k: 0.0036 };
const RIGHT_HAND = onHand({ ...HANDS_AT, x: -HANDS_AT.x });
const LEFT_HAND = onHand(HANDS_AT, true);
const ring = (all: readonly Vec[], r: number): Element[] => [
  dots(
    all.map((p) => [...p, r] as const),
    HUE.spot,
    { opacity: 0.4 },
  ),
  hoops(
    all.map((p) => [...p, r] as const),
    HUE.spot,
    0.03,
  ),
];
function body(b: ArthritisBuild): Element[] {
  const feet = eased(b.felt, 0.1, 0.9);
  const more = eased(b.felt, 1.1, 1.9);
  const inHand = HAND_JOINTS.map((j) => j.at);
  return [
    ...part("person", [
      group(
        { at: [PERSON_AT.x, PERSON_AT.y], scale: PERSON_AT.k },
        borrowed("arthritis person", Person, PERSON, softBrows),
      ),
    ]),
    ...hand("rightHand", RIGHT_HAND),
    ...hand("leftHand", LEFT_HAND),
    ...part("handJoints", [
      ...ring([...inHand.map(RIGHT_HAND), ...inHand.map(LEFT_HAND)], 0.17),
      ...ring([RIGHT_HAND(WRIST), LEFT_HAND(WRIST)], 0.42),
      ...ring(sides("hand"), 0.2),
    ]),
    ...part(
      "footJoints",
      ring(
        sides("foot").map(([x, y]): Vec => [x, y - 0.02]),
        0.2,
      ),
      feet,
    ),
    ...part(
      "otherJoints",
      ring([...sides("shoulder"), ...sides("elbow"), ...sides("knee")], 0.15),
      more,
    ),
    word("rightSaid", "the right hand", [-HANDS_AT.x, -3.25], 0.26, "center"),
    word("leftSaid", "the left hand", [HANDS_AT.x, -3.25], 0.26, "center"),
  ];
}

// ----- How osteoarthritis differs ------------------------------------------------------------------------

const RA_AT: Place = { x: -5.3, y: 0, k: 0.88 };
const OA_AT: Place = { x: 2.35, y: 0, k: 0.88 };
/** The two kinds, all the way: rheumatoid arthritis at the course's end, and osteoarthritis. */
const RA_LINES = [
  "The immune system",
  "attacks the lining.",
  "",
  "The lining swells and",
  "grows over the cartilage.",
  "",
  "Bone and cartilage are",
  "worn from the edges.",
] as const;
const HEALTHY_LINES = ["A healthy joint,", "to begin with."] as const;
const OA_LINES = [
  "It isn't an attack by",
  "the immune system.",
  "",
  "The cartilage breaks",
  "down and gets rough.",
  "",
  "Bony bumps can grow",
  "at the edges.",
] as const;
function kinds(b: ArthritisBuild): Element[] {
  const w = b.wears;
  // The cells are there, or not: the words change as they do.
  const seen = w < 0.02 ? 0 : eased(w, -0.02, 0.06);
  // Each two lines are said once what they say is drawn.
  const say = (
    key: string,
    all: readonly string[],
    x: number,
    from: readonly number[],
  ): Element[] =>
    all.flatMap((t, i) =>
      t === "" || w < from[Math.floor(i / 3)]!
        ? []
        : [word(`${key}${i}`, t, [x, 1.35 - 0.36 * i], 0.25, "left")],
    );
  return [
    ...joint(
      "rheumatoid",
      courseAt(COURSE_LAST * w),
      RA_AT,
      eased(w, 0.06, 0.24),
      seen,
    ),
    ...joint("osteoarthritis", { ...HEALTHY, rough: w }, OA_AT, 0, 0),
    word("raSaid", "Rheumatoid", [-2.85, 2.25], 0.34, "left", HUE.sore),
    word("raToo", "arthritis", [-2.85, 1.85], 0.34, "left", HUE.sore),
    word("oaSaid", "Osteoarthritis", [4.65, 2.05], 0.34, "left", "#3d86ad"),
    // Healthy only until the first cell is there; then on their way, until they are in the lining.
    ...(seen === 0
      ? say("ra", HEALTHY_LINES, -2.85, [0])
      : w < 0.2
        ? say("ra", ["Immune cells are", "on their way in."], -2.85, [0])
        : say("ra", RA_LINES, -2.85, [0, 0.7, 0.92])),
    ...(seen === 0
      ? say("oa", HEALTHY_LINES, 4.65, [0])
      : say("oa", OA_LINES, 4.65, [0, 0.3, 0.5])),
  ];
}

// ----- The words -----------------------------------------------------------------------------------------

function said(b: ArthritisBuild): readonly [string, string] {
  if (b.shows === "place") {
    return [
      "The immune system attacks the lining of the joints",
      "In rheumatoid arthritis it does so by mistake: it should fight germs. Why it starts isn't fully known.",
    ];
  }
  if (b.shows === "joint") {
    return (
      [
        [
          "Two joints, the same to begin with",
          "Rheumatoid arthritis will change the one on the right.",
        ],
        [
          "The lining is inflamed, and thickens",
          "Immune cells have gathered in it.",
        ],
        [
          "More fluid collects, and the joint swells",
          "It can be stiff and painful, often most of all in the morning.",
        ],
        ["The lining grows over the cartilage", "It comes in from the edge."],
        [
          "Over time, cartilage and bone can be worn",
          "Most of the damage is at the edges, where the lining is.",
        ],
      ] as const
    )[Math.min(COURSE_LAST, Math.floor(b.course + 0.5))]!;
  }
  if (b.shows === "body") {
    return (
      [
        [
          "Mostly the small joints",
          "The knuckles, the middle joints of the fingers and the wrists, usually on both sides.",
        ],
        [
          "Mostly the small joints",
          "The hands, the wrists and the feet, usually the same ones on both sides.",
        ],
        [
          "Other joints too, and more than joints",
          "It can make a person tired, and can affect the eyes, the lungs or the heart.",
        ],
      ] as const
    )[Math.min(FELT_LAST, Math.floor(b.felt + 0.5))]!;
  }
  return [
    "Two kinds of arthritis that are often mixed up",
    "Both can make joints painful, stiff and swollen, for different reasons.",
  ];
}
const words = (b: ArthritisBuild): Element[] => {
  const [one, two] = said(b);
  return [
    word("title", one, [-7.45, 3.85], 0.44, "left"),
    word("titleToo", two, [-7.45, 3.35], 0.31, "left"),
  ];
};

const VIEW: Readonly<Record<ArthritisView, (b: ArthritisBuild) => Element[]>> =
  { place, joint: changes, body, kinds };
export const drawArthritis = (b: ArthritisBuild): Element[] => [
  group(
    { key: "arthritis", trueColor: true, scaleWidth: true },
    lined(
      [...VIEW[b.shows](b), ...words(b)],
      b.outline,
      [
        "hand",
        "closer",
        "healthy",
        "changed",
        "rightHand",
        "leftHand",
        "rheumatoid",
        "osteoarthritis",
      ],
      ["body"],
    ),
  ),
];
export const ARTHRITIS_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function arthritisAnchors(b: ArthritisBuild): Record<string, Vec> {
  const here = drawnKeys(drawArthritis({ ...b, outline: undefined }));
  const inJoint = (
    p: Place,
    c: Change,
    attack: number,
  ): Record<string, Vec> => {
    const j = jointOf(c);
    const to = onto(p);
    return {
      skin: to([0.85, 2]),
      bone: to([0, 0.3]),
      cartilage: to(at(1.05, 0)),
      lining: to(inLining(j)),
      fluid: to(at(1.17, 58)),
      capsule: to(j.capsule[9]!),
      immuneCells: to(comingIn(j, attack)[3]!),
    };
  };
  const all: Record<ArthritisView, Record<string, Vec>> = {
    place: {
      ...inJoint(PLACE_JOINT, courseAt(b.attack), b.attack),
      hand: onHand(PLACE_HAND)([550, 500]),
      closer: onto(PLACE_JOINT)([0, 1.6]),
    },
    joint: {
      ...inJoint(CHANGED_AT, courseAt(b.course), eased(b.course, 0.3, 0.95)),
      healthy: onto(HEALTHY_AT)([0, 1.6]),
      changed: onto(CHANGED_AT)([0, 1.6]),
      amounts: [BARS.x + 0.1, 1.6],
    },
    body: {
      person: onPerson([0, 0.3]),
      rightHand: RIGHT_HAND([550, 500]),
      leftHand: LEFT_HAND([550, 500]),
      handJoints: RIGHT_HAND(KNUCKLE),
      footJoints: bodyAt("footL"),
      otherJoints: bodyAt("kneeL"),
    },
    kinds: {
      rheumatoid: onto(RA_AT)([0, 1.6]),
      osteoarthritis: onto(OA_AT)([0, 1.6]),
    },
  };
  return Object.fromEntries(
    Object.entries(all[b.shows]).filter(([k]) => here.has(k)),
  );
}

const IN = (shows: ArthritisView, when = ""): string =>
  `is drawn with "shows": "${shows}"${when}`;
const A_JOINT = `${IN("place")}, "joint" or "kinds"`;
const DRAWN: Readonly<Record<string, string>> = {
  hand: IN("place"),
  whichJoint: IN("place"),
  closer: IN("place"),
  bone: A_JOINT,
  cartilage: A_JOINT,
  lining: A_JOINT,
  fluid: A_JOINT,
  capsule: A_JOINT,
  skin: A_JOINT,
  immuneCells: `${IN("place")}, "joint" from "course" 1, or "kinds"`,
  healthy: IN("joint"),
  changed: IN("joint"),
  amounts: IN("joint"),
  person: IN("body"),
  rightHand: IN("body"),
  leftHand: IN("body"),
  handJoints: IN("body"),
  footJoints: IN("body", ', from "felt" 1'),
  otherJoints: IN("body", ', at "felt" 2'),
  rheumatoid: IN("kinds"),
  osteoarthritis: IN("kinds"),
};

const props = z.object({
  asset: z.string().optional(),
  /** "place" a joint in the hand and what attacks it; "joint" a healthy joint beside one that changes; "body" where it is felt; "kinds" osteoarthritis beside it. */
  shows: z.enum(ARTHRITIS_VIEWS).default("place"),
  /** "place": how far the immune cells have come in, 0 to 1. */
  attack: z.number().default(1),
  /** "joint": 0 healthy, 1 the lining inflamed, 2 more fluid and swelling, 3 the lining over the cartilage, 4 cartilage and bone worn. */
  course: z.number().default(COURSE_LAST),
  /** "body": 0 the hands and wrists, 1 the feet too, 2 other joints, and more than joints. */
  felt: z.number().default(FELT_LAST),
  /** "kinds": how far each has gone, 0 two healthy joints to 1. */
  wears: z.number().default(1),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): ArthritisBuild {
  const ranges = [
    ["attack", 1, "before it", "in the lining"],
    ["course", COURSE_LAST, COURSE[0], COURSE.at(-1)],
    ["felt", FELT_LAST, FELT[0], FELT.at(-1)],
    ["wears", 1, "healthy", "worn"],
  ] as const;
  for (const [key, last, from, to] of ranges) {
    if (p[key] < 0 || p[key] > last) {
      throw new RenderError(
        `"${key}" goes from 0, ${from}, to ${last}, ${to}, and not ${p[key]}`,
        key,
      );
    }
  }
  return {
    shows: p.shows,
    attack: p.attack,
    course: p.course,
    felt: p.felt,
    wears: p.wears,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

export const RheumatoidArthritis = component({
  describe:
    "What happens in rheumatoid arthritis: the immune system attacks a joint's lining, a healthy joint beside one that changes, where in the body it is felt, and how osteoarthritis differs.",
  props,
  presets: "asset",
  render: (p: Props) => drawArthritis(buildOf(p)),
  anchors: (p: Props) => arthritisAnchors(buildOf(p)),
  bounds: () => ARTHRITIS_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawArthritis({ ...p, outline: undefined }));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
