/**
 * How the stomach makes acid, and why it doesn't digest itself
 * (notebooks/assets.md, "How the stomach makes acid"): from the stomach to
 * one parietal cell in a gland of its wall, what that cell does with water,
 * carbon dioxide and salt, what turns it up and down, and the layer that
 * keeps the acid off the wall.
 *
 * The stomach is the library's own (BodyParts3D, `stomach`), its loops as
 * that figure holds them. What crosses the cell's membranes is counted from
 * where each ion is (`ionsAt`): the charge on each side stays level at every
 * whole step, and at the end the cell holds what it began with. The pumps are
 * one set, in the cell's vesicles or at its surface (`PUMPS`), and none is
 * made or lost as it is turned up and down.
 */

import { lined, part } from "./cell-draw.ts";
import {
  TAU,
  add,
  dots,
  facets,
  hoops,
  ribbon,
  rings,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import { smoothly } from "./cell-motile.ts";
import { PALETTE } from "./color.ts";
import { component, z } from "./component.ts";
import { box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path, text } from "./draw.ts";
import { decodeLoop } from "./figure.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as P from "./path.ts";
import { eased } from "./photosynthesis.ts";
import { drawnKeys } from "./unseen.ts";

export const ACID_VIEWS = ["place", "cell", "control", "lining"] as const;
export type AcidView = (typeof ACID_VIEWS)[number];
/** How near it is at each whole count. */
export const NEAR: readonly string[] = [
  "the stomach",
  "its wall",
  "one gland of the wall",
  "one parietal cell of the gland",
];
export const NEAR_LAST = NEAR.length - 1;
/** What the cell has done at each whole count. */
export const ACID_COURSE: readonly string[] = [
  "at rest",
  "water and carbon dioxide made into hydrogen ions and bicarbonate",
  "potassium and chloride out by their channels",
  "hydrogen ions pumped out, each for a potassium in",
  "bicarbonate out to the blood, each for a chloride in",
];
export const COURSE_LAST = ACID_COURSE.length - 1;
/** What has reached the cell at each whole count. */
export const SIGNALS: readonly string[] = [
  "between meals",
  "the vagus nerve",
  "gastrin and histamine too",
  "somatostatin, let go because of the acid",
];
export const SIGNALS_LAST = SIGNALS.length - 1;

export interface AcidBuild {
  readonly shows: AcidView;
  readonly near: number;
  readonly course: number;
  readonly signals: number;
  readonly meets: number;
  readonly outline?: string | undefined;
}

const HUE = {
  gut: PALETTE["pink-light"]!,
  acid: "#e2b93b",
  acidPale: "#f3e3ad",
  mucus: "#9cc4d8",
  mucusPale: "#c9e0ea",
  lining: "#e3a39a",
  liningPale: "#f4d6cf",
  under: "#f3dfc9",
  muscle: "#c9766c",
  blood: "#c8443c",
  bloodPale: "#efc3bb",
  parietal: "#e58f86",
  parietalIn: "#f6d5cd",
  chief: "#8f7cc0",
  chiefIn: "#d9d0ee",
  mucous: "#6fa8c4",
  mucousIn: "#d3e6ef",
  nucleus: "#7a5a9a",
  mito: "#b9694a",
  mitoIn: "#e7b497",
  vesicle: "#a9685f",
  pump: "#a3246b",
  chlorideWay: "#3f8f4f",
  potassiumWay: "#7350b8",
  exchanger: "#2f6fa8",
  enzyme: "#c9b08a",
  hydrogen: "#d9482b",
  potassium: "#7350b8",
  chloride: "#3f8f4f",
  bicarbonate: "#2f6fa8",
  carbon: "#5d6670",
  water: "#4a9fc0",
  atp: "#f08a00",
  nerve: "#b98a1e",
  gastrin: "#2f7f86",
  histamine: "#c22f78",
  somatostatin: "#4a5fa8",
  muted: "#8d98a3",
  lead: "#6f6a75",
} as const;

// ----- The stomach, as the library has it -------------------------------------------------

interface Drawn {
  readonly key: string;
  readonly d: readonly string[];
  readonly shadow: readonly string[];
  readonly light: readonly string[];
}
/** BodyParts3D's `stomach`, from the front: its loops, in its own pixels. */
export const FIGURE: readonly Drawn[] = [
  {
    key: "esophagus",
    d: ["_n@?BWGoAw@sJWoBw@_DKKs@kBg@o@Cr@w@rBg@^g@OCGW?cArAr@~Av@vG^vG"],
    shadow: ["wv@?BSSsC[sA[gCc@cB_@c@n@rF^vG"],
    light: [
      "oo@?BcBc@_FK_CO_AcAgDgA_BWKCO[z@_@ZOBc@WW?GN~@vBNJZ?FFFjA^jAZvBRRZCFNVvG",
    ],
  },
  {
    key: "stomach",
    d: [
      "gtAwF~CWjB_@NKzA_@bCsAfA_AF?vBoB?GRO?GRO?GROj@{@V?BFf@Nf@_@v@sBB{@oAkAk@_A_@_@_EoGnA_Gv@_BVKJOjA[bECvBSfBo@fBcAbBZv@Cj@Of@g@F?JK?KVSBc@NWCSJs@Co@GCSs@SWFCCOGCJGCG[KG?BFOB[OwA?{@oA_BoAgAg@kD_AcFs@kCO_CCgBVcCJ_D^oIbB{ErAsAb@_B~@cA~@G?cCjCcCbE_BnEcAvGB~BRfDn@zDr@zBbB~CRNbAzAjAjAVJ~@v@bCbArAVFFjD^",
    ],
    shadow: [
      "scB_JBGGOk@c@O_@WWSw@S[O_AO[?k@V_@?_@[w@GcCb@k@VKn@o@Rg@J{@Nc@~BcDVkAJgBZk@v@WJ{@f@_AZ_Bf@k@jAW^[Bg@KW?c@N[jA_AZo@^[^KbA?RGr@s@j@WrB{Av@[fA?zIz@n@?vBOr@c@^KbANVO^CjDbAFOs@{@sBsAkBo@_B_@cFs@kCO_CCgBVcCJ_D^oIbB_Dz@oCz@oAr@sAjAG?gAfA?FgAjAkB~CkBbFcAvGB~BRfDn@zDr@zBvAnCrA~ANZjAjAVJ~@v@",
      "gv@{[NG_@WkAsAKWgAsAO_@KGWk@KGWk@{@oAOb@?v@VrABn@Vf@b@n@^^NB?Oo@oA?K^FvBnBF?r@z@",
      "w_@scAJO[g@FCCOGCJGCG[KG?BFOB[OwA?GOKCJn@n@r@z@Z",
    ],
    light: [
      "clAwKbCSrBcANOf@Sb@c@r@kAF_@CoARcAK_@_AkAk@oAWcAC{@N_CbB{Ff@oCNO^KJJb@gAf@?^KFc@b@WbACrAFb@FNF?FVFfB_@b@Wj@OJOb@Sz@gA?c@Wc@s@SkB?g@RcARcBJkA^kAFkBCkAVkA^oCjBw@ZsAN[JWVSb@Gz@OZk@BSGk@?c@Zc@rAc@r@Oz@s@bB?f@VfA~@~AJb@KVWJKNW~Bk@fA?~AJb@Bz@JJZFj@~@j@Vb@f@NFr@Bj@V",
      "sx@oUb@[j@sACSw@C[VOn@",
      "{b@kz@f@SbAgABc@JO?[w@?{@Oc@?{@r@KVBn@f@VRBZV?J",
    ],
  },
  {
    key: "duodenum",
    d: [
      "sc@wy@vAGnEB~@GvAWrBw@n@_@rAgArAoBfBsFZ_BJsD?kF[cEW_BcAcEk@wAcAoAG?sAkAsAo@cAWkBG{CJcEKgCJcB^gDzA_CzBc@v@kBbFs@vDK?[g@S?_Ef@{@N[NBZv@bCb@v@j@j@fAf@f@FvC?fASn@WNONCf@g@bAgBbAwCj@w@^w@NSb@Ov@g@f@OzFw@bBCjAJnAbAJV^^FV?fHRrE?fAKfBSr@c@n@wAfA{ANg@CgCc@kAFnABZNNCCGF?ZJBFKFFBBNGBRVJb@NRBb@K~@BROVCb@WR?J{@r@k@Nk@B",
    ],
    shadow: [
      "wUwbAbBK^O^c@Bs@N{@k@k@KWBcASk@KoBOs@G_ENgA?c@O{AOg@c@s@o@o@c@S?Nj@n@FVCvDVjKKfBSr@c@n@gA~@sAV_ACgCc@k@?_@JnA?ZNNCCGVBNJKFJNGJRVNj@JGf@?nCR",
      "kaA{tA?o@[oBOc@B_@r@_@n@OBGb@GZB^RBf@JVFBNb@f@f@NF^?NGb@c@Rc@B[OW?g@NgAf@_Cz@{BJg@Rc@z@gAvAo@~@OfA_@~Ec@r@SnA?bDRbEJr@R^Z~@b@jAfAFGCS[k@c@_@?GcA{@G?SW_Bw@cAWkBG{CJcEKgCJcB^gDzA_CzBc@v@kBbFs@vDK?[g@S?_Ef@{@N[NBZv@bCb@v@",
    ],
    light: [
      "o`@{z@nBSbB?nANbACfBo@n@_@z@s@BOJBN[GGS?ONkBN_A?sBScA?c@RkBCKBBROVCb@WR?Jc@ZJN",
      "sv@ssArAk@f@g@n@cABkANw@Vk@b@[JFJGjAsBrBcAbEg@~@[j@GJBn@Wf@C^FrA?RJj@Bf@NzA~Cr@j@r@BVSJg@Co@cAwA_@S_@GWW_@oAk@_@gAKsA_@cA?sBVwB~@K?wDvAONgBv@c@^?FgAfAoAnEoAvA[n@k@j@?V",
    ],
  },
];

const PLACE = { x: -5.62, y: 0.12, k: 0.00365 } as const;
/** Where a place in the figure is here. */
export const fromFigure = ([x, y]: Vec): Vec => [
  PLACE.x + (x - 500) * PLACE.k,
  PLACE.y - (y - 500) * PLACE.k,
];
const loopsOf = (all: readonly string[]): Vec[][] =>
  all.map((s) => decodeLoop(s).map(fromFigure));
const ORGANS = FIGURE.map((p) => ({
  key: p.key,
  d: loopsOf(p.d),
  shadow: loopsOf(p.shadow),
  light: loopsOf(p.light),
}));

const straight = (loops: readonly (readonly Vec[])[]): P.Path =>
  loops.flatMap((l) => P.polyline(l, true));

function wholeStomach(): Element[] {
  return ORGANS.map((o) =>
    group({ key: o.key }, [
      path(straight(o.d), { key: "body", fill: HUE.gut, stroke: null }),
      path(straight(o.shadow), {
        fill: mix(HUE.gut, "#7a2f3a", 0.28),
        stroke: null,
      }),
      path(straight(o.light), {
        fill: mix(HUE.gut, "#ffffff", 0.3),
        stroke: null,
      }),
    ]),
  );
}

// ----- A parietal cell -------------------------------------------------------------------------

/** Pumps in a vesicle, and vesicles in a cell. */
const EACH = 3;
const VESICLES = 9;
export const PUMPS = EACH * VESICLES;
/** The order the vesicles join the surface in: from the channel's foot, up both sides. */
const ORDER = [4, 3, 5, 2, 6, 1, 7, 0, 8] as const;
/** How many vesicles have joined it at each whole count of `signals`. */
const JOINED = [1, 4, 8, 2] as const;

const along = (line: readonly Vec[], u: number): { at: Vec; out: Vec } => {
  const far = [0];
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    far.push(far[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const want = clamp(u) * far.at(-1)!;
  let i = 1;
  while (i < line.length - 1 && far[i]! < want) {
    i++;
  }
  const [a, b] = [line[i - 1]!, line[i]!];
  const d = far[i]! - far[i - 1]! || 1;
  const t = (want - far[i - 1]!) / d;
  return {
    at: [lerp(a[0], b[0], t), lerp(a[1], b[1], t)],
    // Away from the channel, into the cell.
    out: [(b[1] - a[1]) / d, -(b[0] - a[0]) / d],
  };
};

/** Smooth through a few points, open, sampled closely. */
const through = (pts: readonly Vec[]): Vec[] => {
  const at = (i: number): Vec => pts[clamp(i, 0, pts.length - 1)]!;
  return [
    ...pts.slice(1).flatMap((_, i) =>
      Array.from({ length: 6 }, (_, j): Vec => {
        const t = j / 6;
        const on = (d: 0 | 1): number => {
          const [a, b, c, e] = [
            at(i - 1)[d],
            at(i)[d],
            at(i + 1)[d],
            at(i + 2)[d],
          ];
          return (
            b +
            0.5 *
              t *
              (c -
                a +
                t * (2 * a - 5 * b + 4 * c - e + t * (3 * b - a - 3 * c + e)))
          );
        };
        return [on(0), on(1)];
      }),
    ),
    pts.at(-1)!,
  ];
};

/** The channel let into the cell, down one side and up the other, `e` how far it has opened. */
const channelOf = (e: number): Vec[] => {
  const w = lerp(0.13, 0.36, e);
  const deep = lerp(0.22, -0.2, e);
  return through([
    [-w - 0.05, 1.0],
    [-w, 0.86],
    [-w * 1.02, lerp(1, deep, 0.45)],
    [-w * 0.92, lerp(1, deep, 0.82)],
    [0, deep],
    [w * 0.92, lerp(1, deep, 0.82)],
    [w * 1.02, lerp(1, deep, 0.45)],
    [w, 0.86],
    [w + 0.05, 1.0],
  ]);
};
/** The cell's other sides, from the right of the channel round to its left. */
const SIDES: readonly Vec[] = through([
  [0.5, 1.0],
  [0.8, 0.86],
  [1.0, 0.35],
  [0.98, -0.3],
  [0.74, -0.84],
  [0.3, -1.02],
  [0, -1.04],
  [-0.3, -1.02],
  [-0.74, -0.84],
  [-0.98, -0.3],
  [-1.0, 0.35],
  [-0.8, 0.86],
  [-0.5, 1.0],
]);
const MITOS: readonly (readonly [number, number, number])[] = [
  [-0.77, 0.3, 1.4],
  [0.77, 0.24, 1.7],
  [-0.78, -0.24, 1.8],
  [0.78, -0.28, 1.4],
  [-0.5, -0.7, 0.6],
  [0.5, -0.72, 2.5],
];

interface Cell {
  readonly outline: Vec[];
  readonly channel: Vec[];
  readonly vesicles: { at: Vec; r: number; joined: number }[];
  readonly pumps: Vec[];
}
/** How far vesicle `j` has joined the surface, at a count of `signals`. */
function joinedAt(j: number, signals: number): number {
  const i = Math.min(SIGNALS_LAST - 1, Math.floor(signals));
  const rank = ORDER.indexOf(j as (typeof ORDER)[number]);
  const [from, to] = [JOINED[i]!, JOINED[i + 1]!];
  const [was, will] = [rank < from ? 1 : 0, rank < to ? 1 : 0];
  const wait = 0.04 * (to > from ? rank - from : from - 1 - rank);
  return lerp(was, will, eased(signals - i, 0.45 + wait, 0.75 + wait));
}
const joinedAll = (signals: number): number[] =>
  Array.from({ length: VESICLES }, (_, j) => joinedAt(j, signals));

function cellAt(c: Vec, k: number, joined: readonly number[]): Cell {
  const e = clamp(joined.reduce((a, b) => a + b, 0) / JOINED[2]);
  const line = channelOf(e);
  const to = ([x, y]: Vec): Vec => [c[0] + x * k, c[1] + y * k];
  const pumps: Vec[] = [];
  const vesicles = joined.map((f, j) => {
    const mine = along(line, 0.13 + (0.74 * (j + 0.5)) / VESICLES);
    const off = (j % 2 === 0 ? 0.2 : 0.34) * (1 - f);
    const at: Vec = [
      mine.at[0] + mine.out[0] * off,
      mine.at[1] + mine.out[1] * off,
    ];
    for (let i = 0; i < EACH; i++) {
      const ring = spoke(at, 0.066, (i / EACH) * TAU + 0.5);
      const site = along(
        line,
        0.13 + (0.74 * (j + (i + 0.5) / EACH)) / VESICLES,
      ).at;
      pumps.push(to([lerp(ring[0], site[0], f), lerp(ring[1], site[1], f)]));
    }
    return { at: to(at), r: 0.066 * k * (1 - f), joined: f };
  });
  return {
    outline: [...SIDES, ...line].map(to),
    channel: line.map(to),
    vesicles,
    pumps,
  };
}
/** How many pumps are at the surface: those of the vesicles that have joined it. */
export const atSurface = (signals: number): number =>
  EACH * joinedAll(signals).filter((f) => f > 0.98).length;

function drawCell(c: Vec, k: number, joined: readonly number[]): Element[] {
  const cell = cellAt(c, k, joined);
  const inside = cell.vesicles.filter((v) => v.r > 0.003);
  const oval = (x: number, y: number, a: number, b: number, t: number): Vec[] =>
    Array.from({ length: 16 }, (_, i): Vec => {
      const p = spoke([0, 0], 1, (i / 16) * TAU);
      const q = spoke([0, 0], 1, t);
      return [
        c[0] + (x + a * p[0] * q[0] - b * p[1] * q[1]) * k,
        c[1] + (y + a * p[0] * q[1] + b * p[1] * q[0]) * k,
      ];
    });
  return [
    ...part("channel", [facets([cell.channel], HUE.acidPale, { key: "body" })]),
    ...part("parietalCell", [
      facets([cell.outline], HUE.parietalIn, { key: "body" }),
      path(P.polyline(cell.outline, true), {
        fill: null,
        stroke: HUE.parietal,
        width: 0.035 * k,
        join: "round",
      }),
      soft(
        MITOS.map(([x, y, t]) => oval(x, y, 0.13, 0.06, t)),
        HUE.mitoIn,
      ),
      rings(
        MITOS.map(([x, y, t]) => oval(x, y, 0.13, 0.06, t)),
        HUE.mito,
        0.018 * k,
      ),
      soft([oval(0, -0.66, 0.24, 0.17, 0)], HUE.nucleus, { opacity: 0.75 }),
    ]),
    ...part(
      "vesicles",
      inside.length === 0
        ? []
        : [
            dots(
              inside.map((v): [number, number, number] => [...v.at, v.r]),
              mix(HUE.parietalIn, "#ffffff", 0.55),
            ),
            hoops(
              inside.map((v): [number, number, number] => [...v.at, v.r]),
              HUE.vesicle,
              0.016 * k,
            ),
          ],
    ),
    ...part("pumps", [
      dots(
        cell.pumps.map(([x, y]): [number, number, number] => [x, y, 0.033 * k]),
        HUE.pump,
      ),
    ]),
  ];
}

// ----- From the stomach to the cell ----------------------------------------------------

const PANEL = { y0: -2.2, y1: 2.55 } as const;
const WALL = { x0: -3.35, x1: -0.55 } as const;
const GLAND = { x0: 0.35, x1: 3.05 } as const;
const CELL_AT: Vec = [5.6, 0.15];
const CELL_K = 1.62;
const TURN = joinedAll(2);
const MARK = 0.2;
/** On the stomach's body, by its long side: where the wall is looked into. */
const LOOK: Vec = fromFigure([742, 470]);

const zoom = (from: Vec, [sx, sy]: Vec, x: number, y0: number, y1: number) => [
  lines(
    [
      [
        [from[0] + sx, from[1] + sy],
        [x, y1],
      ],
      [
        [from[0] + sx, from[1] - sy],
        [x, y0],
      ],
    ],
    0.02,
    { stroke: HUE.muted, opacity: 0.8 },
  ),
  path(
    P.polyline(
      box(from[0] - sx, from[1] - sy, from[0] + sx, from[1] + sy),
      true,
    ),
    {
      fill: null,
      stroke: HUE.lead,
      width: 0.045,
    },
  ),
];

/** The glands seen in the wall, and the one looked into. */
const PITS = Array.from({ length: 8 }, (_, i) => WALL.x0 + 0.175 + i * 0.35);
const ONE = 5;
const SURFACE = 1.45;
function wall(): Element[] {
  const { x0, x1 } = WALL;
  const tube = (x: number): Vec[] =>
    ribbon(
      [
        [x, SURFACE + 0.02],
        [x, SURFACE - 0.3],
        [x + 0.012, SURFACE - 0.9],
        [x - 0.008, SURFACE - 1.6],
      ],
      (u) => (u < 0.1 ? 0.085 : 0.05),
    );
  return [
    facets([box(x0, SURFACE, x1, PANEL.y1)], HUE.acidPale, { key: "acidIn" }),
    facets([box(x0, -0.55, x1, SURFACE)], HUE.lining, { key: "body" }),
    soft(PITS.map(tube), HUE.liningPale),
    facets([box(x0, SURFACE, x1, SURFACE + 0.13)], HUE.mucus),
    facets([box(x0, -1.1, x1, -0.55)], HUE.under),
    dots(
      [-3.0, -2.25, -1.5, -0.85].map((x): [number, number, number] => [
        x,
        -0.83,
        0.1,
      ]),
      HUE.blood,
    ),
    facets([box(x0, PANEL.y0, x1, -1.1)], HUE.muscle),
    lines(
      [-1.35, -1.6, -1.85, -2.05].map((y): Vec[] => [
        [x0 + 0.1, y],
        [x1 - 0.1, y],
      ]),
      0.025,
      { stroke: mix(HUE.muscle, "#ffffff", 0.4) },
    ),
  ];
}

type Kind = "mucous" | "parietal" | "chief";
/** A gland's cells down one side, from its mouth to its foot. */
const DOWN: readonly Kind[] = [
  "mucous",
  "mucous",
  "mucous",
  "parietal",
  "mucous",
  "parietal",
  "parietal",
  "chief",
  "parietal",
  "chief",
  "chief",
];
const GLAND_X = (GLAND.x0 + GLAND.x1) / 2;
const TALL = 0.385;
const HALF_WAY = 0.13;
/** The side a cell is on, where it is down it, and what it is. */
const GLAND_CELLS = [-1, 1].flatMap((side) =>
  DOWN.map((kind, i) => ({
    side,
    // One side's parietal cells are not level with the other's.
    kind: side === 1 && i >= 3 && i < 10 ? DOWN[i === 9 ? 3 : i + 1]! : kind,
    y: 2.3 - (i + 0.5) * TALL,
  })),
);
const CHOSEN = GLAND_CELLS.find((g) => g.side === 1 && g.kind === "parietal")!;
const cellLoop = (g: (typeof GLAND_CELLS)[number]): Vec[] => {
  const wide = g.kind === "parietal" ? 0.68 : 0.52;
  const [a, b] = [HALF_WAY, HALF_WAY + wide];
  const h = TALL / 2 - 0.012;
  const over = g.kind === "parietal" ? 0.02 : 0;
  return smoothly(
    (
      [
        [a, -h + 0.04],
        [a + 0.05, -h],
        [(a + b) / 2, -h - over],
        [b - 0.09, -h + 0.02],
        [b, 0],
        [b - 0.09, h - 0.02],
        [(a + b) / 2, h + over],
        [a + 0.05, h],
        [a, h - 0.04],
      ] as Vec[]
    ).map(([x, y]): Vec => [GLAND_X + g.side * x, g.y + y]),
  );
};
function gland(): Element[] {
  const of = (kind: Kind): Vec[][] =>
    GLAND_CELLS.filter((g) => g.kind === kind).map(cellLoop);
  const both = (kind: Kind, fill: string, edge: string): Element[] => [
    facets(of(kind), fill),
    path(straight(of(kind)), { fill: null, stroke: edge, width: 0.03 }),
  ];
  const foot = 2.3 - DOWN.length * TALL;
  return [
    facets([box(GLAND.x0, PANEL.y0, GLAND.x1, PANEL.y1)], HUE.under, {
      key: "body",
    }),
    facets(
      [
        [
          [GLAND.x0, PANEL.y1],
          [GLAND.x0, 2.36],
          [GLAND_X - 0.3, 2.36],
          [GLAND_X - HALF_WAY, 2.2],
          [GLAND_X - HALF_WAY, foot + 0.02],
          [GLAND_X, foot - 0.06],
          [GLAND_X + HALF_WAY, foot + 0.02],
          [GLAND_X + HALF_WAY, 2.2],
          [GLAND_X + 0.3, 2.36],
          [GLAND.x1, 2.36],
          [GLAND.x1, PANEL.y1],
        ],
      ],
      HUE.acidPale,
    ),
    ...both("mucous", HUE.mucousIn, HUE.mucous),
    ...both("chief", HUE.chiefIn, HUE.chief),
    ...both("parietal", HUE.parietalIn, HUE.parietal),
    dots(
      GLAND_CELLS.map((g): [number, number, number] => [
        GLAND_X + g.side * (HALF_WAY + (g.kind === "parietal" ? 0.42 : 0.35)),
        g.y,
        0.07,
      ]),
      HUE.nucleus,
      { opacity: 0.75 },
    ),
  ];
}

const shown = (
  key: string,
  near: number,
  at: number,
  els: readonly Element[],
) => part(key, els, eased(near, at - 0.6, at - 0.1));

function place(b: AcidBuild): Element[] {
  const { near } = b;
  const from: Vec = [PITS[ONE]!, 0.6];
  const chosen: Vec = [GLAND_X + CHOSEN.side * (HALF_WAY + 0.34), CHOSEN.y];
  return [
    ...wholeStomach(),
    ...shown(
      "toWall",
      near,
      1,
      zoom(LOOK, [MARK, MARK], WALL.x0, PANEL.y0, PANEL.y1),
    ),
    ...shown("wall", near, 1, wall()),
    ...shown(
      "toGland",
      near,
      2,
      zoom(from, [0.17, 0.95], GLAND.x0, PANEL.y0, PANEL.y1),
    ),
    ...shown("gland", near, 2, gland()),
    ...shown(
      "toCell",
      near,
      3,
      zoom(
        chosen,
        [0.42, 0.23],
        CELL_AT[0] - CELL_K,
        CELL_AT[1] - 1.2,
        CELL_AT[1] + 1.2,
      ),
    ),
    ...(near <= 2.4
      ? []
      : drawCell(CELL_AT, CELL_K, TURN).map((e) => ({
          ...e,
          opacity: eased(near, 2.4, 2.9),
        }))),
    word("stomachSaid", "the stomach", [PLACE.x, -2.62], 0.32),
    ...[
      ["wallSaid", 1, (WALL.x0 + WALL.x1) / 2, "its wall", "full of glands"],
      ["glandSaid", 2, GLAND_X, "one gland", "it opens into the stomach"],
      ["cellSaid", 3, CELL_AT[0], "one parietal cell", "it pumps the acid out"],
    ].flatMap(([key, at, x, one, two]) =>
      near < (at as number) - 0.35
        ? []
        : [
            word(key as string, one as string, [x as number, -2.62], 0.32),
            word(
              `${key as string}Too`,
              two as string,
              [x as number, -3.02],
              0.26,
            ),
          ],
    ),
  ];
}

// ----- What the cell does -----------------------------------------------------------------

export type IonKind =
  | "hydrogen"
  | "potassium"
  | "chloride"
  | "bicarbonate"
  | "carbonDioxide"
  | "water";
export interface Ion {
  readonly kind: IonKind;
  readonly at: Vec;
  readonly seen: number;
}
/** The two membranes, and the drawing's sides. */
export const TOP = 1.2;
export const FOOT = -1.55;
const BOX = { x0: -7.4, x1: 3.35, up: 2.85, down: -3.0 } as const;
/** How many of each are followed. */
export const EACH_ION = 3;
const TURNS = [0, 1, 2] as const;
export const WAYS = {
  chloride: -6.65,
  potassium: -4.55,
  pumps: [-2.65, -0.75, 1.15],
  exchanger: -4.5,
} as const;

/** A way through a list of places, reached at the counts given. */
function going(
  course: number,
  stops: readonly (readonly [number, Vec])[],
): Vec {
  let at = stops[0]![1];
  for (let i = 1; i < stops.length; i++) {
    const [t0] = stops[i - 1]!;
    const [t1, to] = stops[i]!;
    const v = eased(course, t0, t1);
    if (v > 0) {
      const from = stops[i - 1]![1];
      at = [lerp(from[0], to[0], v), lerp(from[1], to[1], v)];
    }
  }
  return at;
}

/** Where every ion and molecule followed is. */
export function ionsAt(course: number): Ion[] {
  return TURNS.flatMap((i): Ion[] => {
    const px = WAYS.pumps[i];
    const wait = 0.24 * i;
    const turn = 0.3 * i;
    const late = 0.24 * (2 - i);
    // The first out goes farthest, so none passes another.
    const clOut: Vec = [WAYS.pumps[2 - i]! - 0.86, 1.92];
    const site: Vec = [px, -0.35];
    const joined = eased(course, 0.6, 0.7);
    const { chloride: cx, potassium: kx, exchanger: ex } = WAYS;
    const clHome: Vec = [-7.05 + 0.42 * i, 0.25 - 0.42 * (i % 2)];
    const kHome: Vec = [-5.05 + 0.45 * i, 0.3 - 0.42 * (i % 2)];
    const above: Vec = [px + 0.36, 1.92];
    return [
      {
        kind: "carbonDioxide",
        seen: 1 - joined,
        at: going(course, [
          [0, [px - 0.3, -2.15]],
          [0.05, [px - 0.3, -2.15]],
          [0.6, [px - 0.17, site[1]]],
        ]),
      },
      {
        kind: "water",
        seen: 1 - joined,
        at: going(course, [
          [0, [px + 0.62, -0.95]],
          [0.15, [px + 0.62, -0.95]],
          [0.6, [px + 0.2, site[1]]],
        ]),
      },
      {
        kind: "hydrogen",
        seen: joined,
        at: going(course, [
          [0.65, [px + 0.12, site[1] + 0.22]],
          [1, [px - 0.05, 0.42]],
          [2.15, [px - 0.05, 0.42]],
          [2.5, [px - 0.09, TOP + 0.04]],
          [2.75, [px - 0.42, 1.92]],
        ]),
      },
      {
        kind: "bicarbonate",
        seen: joined,
        at: going(course, [
          [0.65, [px - 0.2, site[1] - 0.34]],
          [1, [px - 0.55, -1.06]],
          [3.02 + turn, [px - 0.55, -1.06]],
          [3.11 + turn, [ex + 0.1, -1.06]],
          [3.19 + turn, [ex + 0.1, -2.15]],
          [3.3 + turn, [ex + 1.05 + 0.88 * (2 - i), -2.15]],
        ]),
      },
      {
        kind: "potassium",
        seen: 1,
        at: going(course, [
          [1.02 + late, kHome],
          [1.12 + late, [kx, 0.72]],
          [1.24 + late, [kx, TOP + 0.72]],
          [1.48 + late, above],
          [2.5, above],
          [2.75, [px + 0.09, TOP - 0.04]],
          [2.95, [px + 0.36, 0.42]],
          [3.1, [px + 0.36, 0.42]],
          [3.7, kHome],
        ]),
      },
      {
        kind: "chloride",
        seen: 1,
        at: going(course, [
          [1.02 + wait, clHome],
          [1.12 + wait, [cx, 0.72]],
          [1.24 + wait, [cx, TOP + 0.72]],
          [1.48 + wait, clOut],
        ]),
      },
      // The next to go out, in from the blood.
      {
        kind: "chloride",
        seen: 1,
        at: going(course, [
          [0, [ex - 0.7 - 0.55 * i, -2.15]],
          [3.21 + turn, [ex - 0.7 - 0.55 * i, -2.15]],
          [3.27 + turn, [ex - 0.12, -2.15]],
          [3.33 + turn, [ex - 0.12, -0.98]],
          [3.4 + turn, clHome],
        ]),
      },
    ];
  });
}
export type Side = "stomach" | "cell" | "blood";
export const sideOf = ([, y]: Vec): Side =>
  y > TOP ? "stomach" : y > FOOT ? "cell" : "blood";
/** What has crossed so far, counted from where each ion is. */
export function crossed(course: number): {
  hydrogen: number;
  potassium: number;
  chloride: number;
  bicarbonate: number;
} {
  const now = ionsAt(course).filter((i) => i.seen > 0.5);
  const on = (kind: IonKind, side: Side): number =>
    now.filter((i) => i.kind === kind && sideOf(i.at) === side).length;
  return {
    hydrogen: on("hydrogen", "stomach"),
    // Back in: none is until they have been out.
    potassium: course < 2 ? 0 : on("potassium", "cell"),
    chloride: on("chloride", "stomach"),
    bicarbonate: on("bicarbonate", "blood"),
  };
}

/** What ions pass over: each one's symbol sits on the ion, not on this. */
const BEHIND = { container: false } as const;
const SIZE = 0.24;
const ION: Readonly<
  Record<
    "hydrogen" | "potassium" | "chloride" | "bicarbonate",
    { fill: string; say: string; r: number }
  >
> = {
  hydrogen: { fill: HUE.hydrogen, say: "H⁺", r: SIZE },
  potassium: { fill: HUE.potassium, say: "K⁺", r: SIZE },
  chloride: { fill: HUE.chloride, say: "Cl⁻", r: SIZE },
  bicarbonate: { fill: HUE.bicarbonate, say: "HCO₃⁻", r: 0.42 },
};
type Charged = keyof typeof ION;

const badge = (kind: Charged, at: Vec, key: string, seen = 1): Element =>
  group({ key, at, ...(seen > 0.99 ? {} : { opacity: seen }) }, [
    dots([[0, 0, ION[kind].r]], ION[kind].fill, { key: "ion" }),
    ...(seen > 0.99
      ? [
          text(ION[kind].say, {
            key: "said",
            at: [0, -0.075],
            size: 0.24,
            fill: "#ffffff",
            align: "center",
          }),
        ]
      : []),
  ]);
/** Carbon dioxide, a carbon between two oxygens; water, an oxygen and two hydrogens. */
const carbonDioxide = ([x, y]: Vec): Element[] => [
  dots(
    [
      [x - 0.15, y, 0.09],
      [x + 0.15, y, 0.09],
    ],
    HUE.hydrogen,
  ),
  dots([[x, y, 0.105]], HUE.carbon),
];
const water = ([x, y]: Vec): Element[] => [
  dots(
    [
      [x - 0.1, y - 0.08, 0.065],
      [x + 0.1, y - 0.08, 0.065],
    ],
    mix(HUE.water, "#ffffff", 0.55),
  ),
  dots([[x, y, 0.105]], HUE.water),
];

/** A membrane along y, open where something is let into it. */
const sheet = (
  y: number,
  gaps: readonly (readonly [number, number])[],
): Vec[][] => {
  const all: Vec[][] = [];
  let x: number = BOX.x0;
  for (const [c, half] of [...gaps].toSorted((a, b) => a[0] - b[0])) {
    all.push(box(x, y - 0.09, c - half, y + 0.09));
    x = c + half;
  }
  all.push(box(x, y - 0.09, BOX.x1, y + 0.09));
  return all;
};
const gate = (x: number, y: number, tall: number, half = 0.31): Vec[][] =>
  [-1, 1].map((q) =>
    ribbon(
      [
        [x + q * half, y + tall],
        [x + q * (half - 0.04), y],
        [x + q * half, y - tall],
      ],
      () => 0.085,
    ),
  );

/** A row of what has crossed: as many filled as have, of those followed. */
function tally(b: AcidBuild): Element[] {
  const n = crossed(b.course);
  const rows: readonly (readonly [Charged, string, string])[] = [
    ["hydrogen", "to the stomach", "hydrogen ions"],
    ["chloride", "to the stomach", "chloride"],
    ["potassium", "back into the cell", "potassium"],
    ["bicarbonate", "to the blood", "bicarbonate"],
  ];
  return [
    word("tallySaid", "What has crossed", [3.85, 2.5], 0.32, "left"),
    ...part(
      "tally",
      rows.flatMap(([kind, where, name], i) => {
        const y = 1.85 - 1.08 * i;
        const at = TURNS.map((j): [number, number, number] => [
          4.05 + 0.45 * j,
          y,
          0.16,
        ]);
        return [
          hoops(at, ION[kind].fill, 0.03, { key: `${kind}Room` }),
          ...(n[kind] === 0
            ? []
            : [
                dots(at.slice(0, n[kind]), ION[kind].fill, {
                  key: `${kind}Crossed`,
                }),
              ]),
          word(
            `${kind}Said`,
            `${n[kind]} ${name}`,
            [5.35, y + 0.1],
            0.27,
            "left",
            ION[kind].fill,
          ),
          word(`${kind}Where`, where, [5.35, y - 0.24], 0.24, "left"),
        ];
      }),
    ),
  ];
}

function atWork(b: AcidBuild): Element[] {
  const { course } = b;
  const spent = eased(course, 2.35, 2.5);
  const swap = Math.min(eased(course, 2.2, 2.4), 1 - eased(course, 2.85, 2.98));
  const now = ionsAt(course);
  const seen = (kind: IonKind): Ion[] =>
    now.filter((i) => i.kind === kind && i.seen > 0.03);
  const badges = (kind: Charged): Element[] =>
    seen(kind).map((i, j) => badge(kind, i.at, `${kind}${j}`, i.seen));
  const { chloride, potassium, exchanger, pumps } = WAYS;
  return [
    ...part("channel", [
      facets([box(BOX.x0, TOP - 0.05, BOX.x1, BOX.up)], HUE.acidPale, {
        key: "body",
        ...BEHIND,
      }),
    ]),
    ...part("parietalCell", [
      facets([box(BOX.x0, FOOT - 0.05, BOX.x1, TOP)], HUE.parietalIn, {
        key: "body",
      }),
      facets(
        [
          ...sheet(TOP, [
            [chloride, 0.35],
            [potassium, 0.35],
            ...pumps.map((x) => [x, 0.42] as const),
          ]),
          ...sheet(FOOT, [[exchanger, 0.5]]),
        ],
        HUE.parietal,
        { key: "membranes" },
      ),
    ]),
    ...part("blood", [
      facets([box(BOX.x0, BOX.down, BOX.x1, FOOT)], HUE.bloodPale, {
        key: "body",
      }),
    ]),
    ...part("enzyme", [
      soft(
        pumps.map((x) =>
          Array.from({ length: 9 }, (_, i) =>
            spoke([x, -0.38], i % 2 === 0 ? 0.48 : 0.42, (i / 9) * TAU),
          ),
        ),
        HUE.enzyme,
        BEHIND,
      ),
    ]),
    ...part("chlorideChannel", [
      soft(gate(chloride, TOP, 0.26), HUE.chlorideWay),
    ]),
    ...part("potassiumChannel", [
      soft(gate(potassium, TOP, 0.26), HUE.potassiumWay),
    ]),
    ...part("pumps", [
      soft(
        pumps.flatMap((x) =>
          [-1, 1].map((q) =>
            ribbon(
              [
                [x + q * lerp(0.2, 0.36, swap), TOP + 0.3],
                [x + q * lerp(0.31, 0.3, swap), TOP],
                [x + q * lerp(0.36, 0.22, swap), TOP - 0.36],
              ],
              () => 0.12,
            ),
          ),
        ),
        HUE.pump,
      ),
    ]),
    ...part("exchanger", [
      soft(gate(exchanger, FOOT, 0.24, 0.46), HUE.exchanger),
    ]),
    ...part(
      "atp",
      pumps.flatMap((x, i): Element[] => [
        dots([[x + 0.74, 0.72, 0.3]], mix(HUE.atp, HUE.muted, spent), {
          key: `fuel${i}`,
        }),
        word(
          `fuelSaid${i}`,
          spent < 0.5 ? "ATP" : "ADP",
          [x + 0.74, 0.65],
          0.24,
          "center",
          "#ffffff",
        ),
      ]),
    ),
    ...part(
      "carbonDioxide",
      seen("carbonDioxide").map((i) =>
        group({ opacity: i.seen }, carbonDioxide(i.at)),
      ),
    ),
    ...part(
      "water",
      seen("water").map((i) => group({ opacity: i.seen }, water(i.at))),
    ),
    ...part("hydrogen", badges("hydrogen")),
    ...part("bicarbonate", badges("bicarbonate")),
    ...part("potassium", badges("potassium")),
    ...part("chloride", badges("chloride")),
    word(
      "channelSaid",
      "the way to the stomach",
      [BOX.x0 + 0.15, 2.48],
      0.27,
      "left",
      "#6b5410",
    ),
    word("pumpsSaid", "proton pumps", [-0.75, 2.48], 0.27, "center", HUE.pump),
    word(
      "cellSaid",
      "inside the cell",
      [BOX.x0 + 0.15, -1.2],
      0.27,
      "left",
      "#7a3a33",
    ),
    word(
      "channelsSaid",
      "channels",
      [(chloride + potassium) / 2, 1.42],
      0.24,
      "center",
      "#6b5410",
    ),
    word(
      "exchangerSaid",
      "exchanger",
      [exchanger, -2.75],
      0.24,
      "center",
      HUE.exchanger,
    ),
    word(
      "enzymeSaid",
      "an enzyme",
      [pumps[2] + 0.6, -0.45],
      0.24,
      "left",
      "#6f5a35",
    ),
    ...seen("water")
      .slice(-1)
      .flatMap((i) =>
        course > 0.2
          ? []
          : [
              word(
                "waterSaid",
                "water",
                add(i.at, [0.25, -0.08]),
                0.24,
                "left",
                "#2c6f8a",
              ),
            ],
      ),
    ...seen("carbonDioxide")
      .slice(-1)
      .flatMap((i) =>
        course > 0.1
          ? []
          : [
              word(
                "carbonDioxideSaid",
                "carbon dioxide",
                add(i.at, [0.35, -0.08]),
                0.24,
                "left",
                "#7a2a24",
              ),
            ],
      ),
    word(
      "bloodSaid",
      "the blood",
      [BOX.x0 + 0.15, -2.75],
      0.27,
      "left",
      "#7a2a24",
    ),
    ...tally(b),
  ];
}

// ----- What turns it up and down --------------------------------------------------------

const MIDDLE: Vec = [1.1, -0.5];
const K = 2.3;
const G_CELL: Vec = [-6.4, -0.75];
const ECL_CELL: Vec = [-3.7, -0.75];
const D_CELL: Vec = [6.55, -0.75];
const NERVE: readonly Vec[] = through([
  [-7.4, 2.1],
  [-5.6, 2.2],
  [-4.1, 2.0],
  [-3.0, 1.5],
  [-2.4, 1.0],
]);
type Dot = [number, number, number];
/** Dots on their way from one place to another, `v` how far. */
const sent = (
  from: Vec,
  to: Vec,
  v: number,
  n: number,
  spread: number,
): Dot[] =>
  v <= 0
    ? []
    : Array.from({ length: n }, (_, i): Dot => {
        const u = clamp(v * 1.5 - (0.5 * i) / n);
        const w = (((i * 5) % n) / (n - 1) - 0.5) * 2 * spread;
        const d = Math.hypot(to[0] - from[0], to[1] - from[1]);
        const side: Vec = [-(to[1] - from[1]) / d, (to[0] - from[0]) / d];
        const x = lerp(from[0], to[0], u * (1 - (0.88 * i) / n));
        const y = lerp(from[1], to[1], u * (1 - (0.88 * i) / n));
        return [x + side[0] * w, y + side[1] * w, 0.06];
      });
const smallCell = (c: Vec, fill: string, edge: string): Element[] => {
  const loop = Array.from({ length: 12 }, (_, i) =>
    spoke(c, i % 2 === 0 ? 0.52 : 0.48, (i / 12) * TAU),
  );
  return [
    soft([loop], fill, { key: "body" }),
    rings([loop], edge, 0.05),
    dots([[c[0], c[1] - 0.12, 0.17]], HUE.nucleus, { opacity: 0.75 }),
  ];
};
const pale = (c: string): string => mix(c, "#ffffff", 0.72);

function control(b: AcidBuild): Element[] {
  const s = b.signals;
  const joined = joinedAll(s);
  const nerve = Math.min(eased(s, 0.05, 0.45), 1 - eased(s, 2.5, 2.9));
  const gastrin = Math.min(eased(s, 1.05, 1.3), 1);
  const histamine = eased(s, 1.25, 1.5);
  const less = eased(s, 2.4, 2.7);
  const acid = eased(s, 2.05, 2.3);
  const somatostatin = eased(s, 2.2, 2.45);
  const n = atSurface(s);
  const some = (key: string, all: Dot[], fill: string, o = 1): Element[] =>
    part(key, all.length === 0 ? [] : [dots(all, fill)], o);
  const top: Vec = [MIDDLE[0], MIDDLE[1] + K];
  const acidWay = through([
    [top[0] + 0.1, top[1] + 0.12],
    [3.2, 2.35],
    [5.2, 1.6],
    [D_CELL[0], D_CELL[1] + 0.62],
  ]);
  return [
    ...drawCell(MIDDLE, K, joined),
    ...part("nerve", [
      strokes([NERVE], HUE.nerve, 0.13, { key: "line" }),
      dots([[...NERVE.at(-1)!, 0.17]], HUE.nerve, { key: "end" }),
    ]),
    ...part("gCell", smallCell(G_CELL, pale(HUE.gastrin), HUE.gastrin)),
    ...part("eclCell", smallCell(ECL_CELL, pale(HUE.histamine), HUE.histamine)),
    ...part(
      "dCell",
      smallCell(D_CELL, pale(HUE.somatostatin), HUE.somatostatin),
    ),
    ...some(
      "acetylcholine",
      sent(add(NERVE.at(-1)!, [0.12, -0.1]), [-1.16, 0.3], nerve, 6, 0.1),
      HUE.nerve,
      nerve,
    ),
    ...some(
      "gastrin",
      sent(
        [G_CELL[0] + 0.6, G_CELL[1]],
        [ECL_CELL[0] - 0.6, ECL_CELL[1]],
        gastrin,
        8,
        0.16,
      ),
      HUE.gastrin,
      gastrin * (1 - 0.7 * less),
    ),
    ...some(
      "histamine",
      sent(
        [ECL_CELL[0] + 0.6, ECL_CELL[1]],
        [MIDDLE[0] - K - 0.1, ECL_CELL[1]],
        histamine,
        8,
        0.16,
      ),
      HUE.histamine,
      histamine * (1 - 0.7 * less),
    ),
    ...some(
      "somatostatin",
      sent(
        [D_CELL[0] - 0.6, D_CELL[1]],
        [MIDDLE[0] + K + 0.1, D_CELL[1]],
        somatostatin,
        8,
        0.16,
      ),
      HUE.somatostatin,
      somatostatin,
    ),
    ...part(
      "acid",
      acid <= 0
        ? []
        : [
            strokes([acidWay], HUE.acid, 0.05, {
              dash: [0.16, 0.12],
              cap: "butt",
            }),
            dots([[...acidWay.at(-1)!, 0.09]], HUE.acid),
          ],
      acid,
    ),
    word("nerveSaid", "the vagus nerve", [-7.4, 2.6], 0.3, "left", HUE.nerve),
    word("nerveToo", "lets go of acetylcholine", [-7.4, 1.7], 0.25, "left"),
    word(
      "gastrinSaid",
      "gastrin",
      [(G_CELL[0] + ECL_CELL[0]) / 2, -0.3],
      0.28,
      "center",
      HUE.gastrin,
    ),
    word("gCellSaid", "a G cell", [G_CELL[0], -1.55], 0.27),
    word("eclCellSaid", "an ECL cell", [ECL_CELL[0], -1.55], 0.27),
    word(
      "histamineSaid",
      "histamine",
      [(ECL_CELL[0] + MIDDLE[0] - K) / 2 + 0.1, -0.3],
      0.28,
      "center",
      HUE.histamine,
    ),
    word(
      "somatostatinSaid",
      "somatostatin",
      [(D_CELL[0] + MIDDLE[0] + K) / 2 + 0.05, -0.3],
      0.28,
      "center",
      HUE.somatostatin,
    ),
    word("dCellSaid", "a D cell", [D_CELL[0], -1.55], 0.27),
    ...(acid > 0.5
      ? [
          word(
            "acidSaid",
            "acid sets it off",
            [5.1, 2.45],
            0.27,
            "left",
            "#a8841c",
          ),
        ]
      : []),
    word(
      "count",
      `${n} of ${PUMPS} pumps at the surface`,
      [-7.4, -2.55],
      0.36,
      "left",
      HUE.pump,
    ),
    word(
      "countToo",
      "The rest wait inside. The numbers are an example.",
      [-7.4, -3.0],
      0.25,
      "left",
    ),
  ];
}

// ----- What keeps it off the wall --------------------------------------------------------

/** The layer's top and foot, and how acid it is at each. */
export const LAYER = { y0: -0.75, y1: 1.45, x0: -7.4, x1: 2.75 } as const;
export const PH = { stomach: 2, wall: 7 } as const;
/** The pH at a height in the layer. */
export const phAt = (y: number): number =>
  lerp(
    PH.wall,
    PH.stomach,
    eased((y - LAYER.y0) / (LAYER.y1 - LAYER.y0), 0.08, 0.95),
  );
const acidHue = (ph: number): string =>
  mix(HUE.mucus, HUE.acid, clamp((PH.wall - ph) / (PH.wall - PH.stomach)));
export const MET = 6;
const LINING_CELLS = 2 * MET;
const FLOOR = -2.05;
const VESSEL = { y0: -2.95, y1: -2.35 } as const;
const CHART = { x0: 4.1, x1: 6.9 } as const;
const chartX = (ph: number): number => lerp(CHART.x0, CHART.x1, (ph - 1) / 7);
export const onPhChart = (ph: number, y: number): Vec => [chartX(ph), y];

/** Where each pair is: apart, together at the middle, and then water and carbon dioxide. */
export function pairsAt(
  meets: number,
): { acid: Vec; base: Vec; joined: number }[] {
  const wide = (LAYER.x1 - LAYER.x0) / MET;
  return Array.from({ length: MET }, (_, i) => {
    const x = LAYER.x0 + (i + 0.5) * wide;
    const wait = 0.04 * ((i * 5) % MET);
    const v = eased(meets, 0.05 + wait, 0.6 + wait);
    const meetAt = 0.3 + 0.12 * ((i % 3) - 1);
    return {
      acid: [x - 0.29, lerp(1.85 + 0.18 * (i % 2), meetAt, v)],
      base: [x + lerp(wide / 4, 0.29, v), lerp(-1.3, meetAt, v)],
      joined: eased(meets, 0.62 + wait, 0.72 + wait),
    };
  });
}

function lining(b: AcidBuild): Element[] {
  const { x0, x1, y0, y1 } = LAYER;
  const bands = 11;
  const wide = (x1 - x0) / LINING_CELLS;
  const pairs = pairsAt(b.meets);
  const apart = pairs.filter((p) => p.joined < 0.97);
  const made = pairs.filter((p) => p.joined > 0.03);
  const cells = Array.from({ length: LINING_CELLS }, (_, i) =>
    smoothly([
      [x0 + i * wide + 0.03, FLOOR],
      [x0 + (i + 0.5) * wide, FLOOR - 0.03],
      [x0 + (i + 1) * wide - 0.03, FLOOR],
      [x0 + (i + 1) * wide - 0.035, (FLOOR + y0) / 2],
      [x0 + (i + 1) * wide - 0.06, y0 - 0.05],
      [x0 + (i + 0.5) * wide, y0 + 0.02],
      [x0 + i * wide + 0.06, y0 - 0.05],
      [x0 + i * wide + 0.035, (FLOOR + y0) / 2],
    ]),
  );
  const curve = Array.from({ length: 41 }, (_, i): Vec => {
    const y = lerp(2.6, FLOOR, i / 40);
    return onPhChart(phAt(y), y);
  });
  return [
    ...part("acid", [
      facets([box(x0, y1, x1, 2.85)], mix(HUE.acid, "#ffffff", 0.25), {
        key: "body",
      }),
    ]),
    ...part("mucus", [
      facets([box(x0, y0 - 0.1, x1, y1)], HUE.mucus, {
        key: "body",
        ...BEHIND,
        fill: {
          gradient: "linear",
          from: [0, y0],
          to: [0, y1],
          stops: Array.from({ length: bands }, (_, i) =>
            mix(acidHue(phAt(lerp(y0, y1, i / (bands - 1)))), "#ffffff", 0.35),
          ),
        },
      }),
    ]),
    ...part("liningCells", [
      facets([box(x0, FLOOR - 0.3, x1, FLOOR + 0.05)], HUE.under),
      facets([box(x0, FLOOR, x1, y0 - 0.1)], HUE.mucous, BEHIND),
      facets(cells, HUE.mucousIn, { key: "body", ...BEHIND }),
      path(straight(cells), { fill: null, stroke: HUE.mucous, width: 0.035 }),
      dots(
        cells.map((_, i): Dot => [
          x0 + (i + 0.5) * wide - 0.12,
          FLOOR + 0.22,
          0.12,
        ]),
        HUE.nucleus,
        { opacity: 0.75 },
      ),
    ]),
    ...part("blood", [
      facets([box(x0, VESSEL.y0, x1, VESSEL.y1)], HUE.bloodPale, {
        key: "body",
      }),
    ]),
    ...part(
      "hydrogen",
      apart.map((p, i) =>
        badge("hydrogen", p.acid, `hydrogen${i}`, 1 - p.joined),
      ),
    ),
    ...part(
      "bicarbonate",
      apart.map((p, i) =>
        badge("bicarbonate", p.base, `bicarbonate${i}`, 1 - p.joined),
      ),
    ),
    ...part(
      "water",
      made.flatMap((p) => [group({ opacity: p.joined }, water(p.acid))]),
    ),
    ...part(
      "carbonDioxide",
      made.flatMap((p) => [
        group({ opacity: p.joined }, carbonDioxide(p.base)),
      ]),
    ),
    ...(b.meets > 0.95
      ? [
          word(
            "madeSaid",
            "water and carbon dioxide",
            [(x0 + x1) / 2, -0.22],
            0.25,
            "center",
            "#24506b",
          ),
        ]
      : []),
    word(
      "acidSaid",
      "the stomach's acid",
      [x0 + 0.15, 2.55],
      0.27,
      "left",
      "#5c470c",
    ),
    word("mucusSaid", "mucus", [x1 + 0.15, 0.27], 0.27, "left"),
    word(
      "bloodSaid",
      "the blood brings bicarbonate",
      [x0 + 0.15, -2.65],
      0.25,
      "left",
      "#7a2a24",
    ),
    ...part("scale", [
      lines(
        [
          [
            [CHART.x0, 2.6],
            [CHART.x0, FLOOR],
          ],
          [
            [CHART.x0, FLOOR],
            [CHART.x1, FLOOR],
          ],
        ],
        0.03,
      ),
      lines(
        [y0, y1].map((y): Vec[] => [
          [CHART.x0, y],
          [CHART.x1, y],
        ]),
        0.02,
        { dash: [0.1, 0.09], cap: "butt", opacity: 0.8 },
      ),
      path(P.polyline(curve), {
        key: "curve",
        fill: null,
        stroke: HUE.pump,
        width: 0.07,
        cap: "round",
        join: "round",
      }),
    ]),
    word(
      "phStomach",
      `pH about ${PH.stomach}`,
      [chartX(PH.stomach) + 0.2, 2.1],
      0.29,
      "left",
      "#a8841c",
    ),
    word(
      "phStomachToo",
      "in the stomach",
      [chartX(PH.stomach) + 0.2, 1.72],
      0.24,
      "left",
    ),
    word(
      "phWall",
      `pH about ${PH.wall}`,
      [chartX(PH.wall) - 0.2, -1.15],
      0.29,
      "right",
      HUE.bicarbonate,
    ),
    word(
      "phWallToo",
      "at the wall",
      [chartX(PH.wall) - 0.2, -1.53],
      0.24,
      "right",
    ),
    word("scaleSaid", "more acid", [CHART.x0, FLOOR - 0.3], 0.24, "left"),
    word("scaleToo", "less", [CHART.x1, FLOOR - 0.3], 0.24, "right"),
  ];
}

// ----- The words -------------------------------------------------------------------------------

function said(b: AcidBuild): readonly [string, string] {
  if (b.shows === "place") {
    return [
      "Cells in the stomach's wall pump acid out",
      "And the stomach is built to keep that acid off itself.",
    ];
  }
  if (b.shows === "cell") {
    return (
      [
        [
          "Inside a parietal cell",
          "It makes acid from what it always has: water, carbon dioxide and chloride.",
        ],
        [
          "Water and carbon dioxide are joined and split",
          "An enzyme does it. Each pair gives a hydrogen ion, H⁺, and bicarbonate, HCO₃⁻.",
        ],
        [
          "Potassium and chloride go out",
          "Each has a channel of its own. The pumps need potassium on the far side.",
        ],
        [
          "The pumps swap hydrogen for potassium",
          "For each ATP spent, one hydrogen ion goes out and one potassium comes in.",
        ],
        [
          "Acid on one side, bicarbonate on the other",
          "Hydrogen and chloride make hydrochloric acid. The cell has as many ions as before.",
        ],
      ] as const
    )[Math.min(COURSE_LAST, Math.floor(b.course + 0.7))]!;
  }
  if (b.shows === "control") {
    return (
      [
        [
          "Between meals, most pumps wait inside",
          "They sit in small sacs, where they pump nothing out.",
        ],
        [
          "A meal: the vagus nerve starts it",
          "The thought, smell and taste of food are enough.",
        ],
        [
          "Gastrin and histamine turn it up",
          "Sacs join the surface, and their pumps start to work.",
        ],
        [
          "The acid turns itself down",
          "It makes D cells let go of somatostatin, and the pumps are taken back in.",
        ],
      ] as const
    )[Math.min(SIGNALS_LAST, Math.floor(b.signals + 0.7))]!;
  }
  return [
    "Why the stomach doesn't digest itself",
    "Bicarbonate in a layer of mucus meets the acid before it reaches the wall.",
  ];
}
const words = (b: AcidBuild): Element[] => {
  const [one, two] = said(b);
  return [
    word("title", one, [-7.45, 3.85], 0.44, "left"),
    word("titleToo", two, [-7.45, 3.35], 0.32, "left"),
  ];
};

const VIEW: Readonly<Record<AcidView, (b: AcidBuild) => Element[]>> = {
  place,
  cell: atWork,
  control,
  lining,
};
export const drawStomachAcid = (b: AcidBuild): Element[] => [
  group(
    { key: "stomachAcid", trueColor: true, scaleWidth: true },
    lined(
      [...VIEW[b.shows](b), ...words(b)],
      b.outline,
      [
        "esophagus",
        "stomach",
        "duodenum",
        "parietalCell",
        "gCell",
        "eclCell",
        "dCell",
        "wall",
        "gland",
        "channel",
        "blood",
        "mucus",
        "acid",
        "liningCells",
      ],
      ["body"],
    ),
  ),
];
export const STOMACH_ACID_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.4, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function stomachAcidAnchors(b: AcidBuild): Record<string, Vec> {
  const here = drawnKeys(drawStomachAcid({ ...b, outline: undefined }));
  const first = (kind: IonKind): Record<string, Vec> => {
    const at = ionsAt(b.course).find(
      (i) => i.kind === kind && i.seen > 0.5,
    )?.at;
    return at === undefined ? {} : { [kind]: at };
  };
  const cell = (c: Vec, k: number, joined: readonly number[]) => {
    const { pumps, vesicles } = cellAt(c, k, joined);
    const [v] = vesicles.filter((q) => q.r > 0.01);
    return {
      parietalCell: add(c, [0.62 * k, -0.62 * k]),
      channel: add(c, [0, 0.6 * k]),
      pumps: pumps[13]!,
      ...(v === undefined ? {} : { vesicles: v.at }),
    };
  };
  const all: Record<AcidView, Record<string, Vec>> = {
    place: {
      stomach: LOOK,
      wall: [(WALL.x0 + WALL.x1) / 2, -0.3],
      gland: [GLAND.x0 + 0.1, 0],
      ...cell(CELL_AT, CELL_K, TURN),
    },
    cell: {
      channel: [2.6, 2.4],
      parietalCell: [2.9, -1.2],
      blood: [2.6, -2.7],
      enzyme: [WAYS.pumps[2], -0.75],
      chlorideChannel: [WAYS.chloride - 0.29, TOP],
      potassiumChannel: [WAYS.potassium - 0.29, TOP],
      pumps: [WAYS.pumps[0] - 0.31, TOP],
      exchanger: [WAYS.exchanger - 0.43, FOOT],
      atp: [WAYS.pumps[0] + 0.7, 0.72],
      tally: [4.05 - 0.16, 1.85],
      ...first("hydrogen"),
      ...first("bicarbonate"),
      ...first("potassium"),
      ...first("chloride"),
      ...first("carbonDioxide"),
      ...first("water"),
    },
    control: {
      ...cell(MIDDLE, K, joinedAll(b.signals)),
      nerve: NERVE[8]!,
      gCell: add(G_CELL, [0, 0.3]),
      eclCell: add(ECL_CELL, [0, 0.3]),
      dCell: add(D_CELL, [0, 0.3]),
    },
    lining: {
      acid: [LAYER.x1 - 0.2, 2.7],
      mucus: [LAYER.x1 - 0.2, 0.9],
      liningCells: [LAYER.x1 - 0.6, -1.2],
      blood: [LAYER.x1 - 0.2, -2.8],
      scale: onPhChart(phAt(0.35), 0.35),
    },
  };
  return Object.fromEntries(
    Object.entries(all[b.shows]).filter(([k]) => here.has(k)),
  );
}

const IN = (shows: AcidView, when = ""): string =>
  `is drawn with "shows": "${shows}"${when}`;
const DRAWN: Readonly<Record<string, string>> = {
  esophagus: IN("place"),
  stomach: IN("place"),
  duodenum: IN("place"),
  wall: IN("place", ', from "near" 1'),
  gland: IN("place", ', from "near" 2'),
  parietalCell: `${IN("cell")} or "control", and with "place" at "near" 3`,
  pumps: `${IN("cell")} or "control", and with "place" at "near" 3`,
  vesicles: IN("control"),
  channel: `${IN("cell")} or "control", and with "place" at "near" 3`,
  enzyme: IN("cell"),
  chlorideChannel: IN("cell"),
  potassiumChannel: IN("cell"),
  exchanger: IN("cell"),
  atp: IN("cell"),
  tally: IN("cell"),
  potassium: IN("cell"),
  chloride: IN("cell"),
  hydrogen: `${IN("cell")} from "course" 1`,
  bicarbonate: `${IN("cell")} from "course" 1`,
  carbonDioxide: `${IN("cell")} at "course" 0`,
  water: `${IN("cell")} at "course" 0`,
  nerve: IN("control"),
  gCell: IN("control"),
  eclCell: IN("control"),
  dCell: IN("control"),
  acetylcholine: IN("control", ', at "signals" 1'),
  gastrin: IN("control", ', at "signals" 2'),
  histamine: IN("control", ', at "signals" 2'),
  somatostatin: IN("control", ', at "signals" 3'),
  acid: IN("lining"),
  mucus: IN("lining"),
  liningCells: IN("lining"),
  scale: IN("lining"),
  blood: `${IN("cell")} or "lining"`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "place" from the stomach to one cell of its wall; "cell" what that cell does; "control" what turns it up and down; "lining" what keeps the acid off the wall. */
  shows: z.enum(ACID_VIEWS).default("place"),
  /** "place": 0 the stomach, 1 its wall, 2 one gland, 3 one parietal cell. */
  near: z.number().default(NEAR_LAST),
  /** "cell": 0 at rest, 1 hydrogen ions and bicarbonate made, 2 potassium and chloride out, 3 hydrogen pumped out for potassium, 4 bicarbonate to the blood. */
  course: z.number().default(COURSE_LAST),
  /** "control": 0 between meals, 1 the vagus nerve, 2 gastrin and histamine too, 3 turned down by the acid itself. */
  signals: z.number().default(2),
  /** "lining": 0 acid above and bicarbonate below, 1 met in the mucus. */
  meets: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): AcidBuild {
  const ranges = [
    ["near", NEAR_LAST, NEAR],
    ["course", COURSE_LAST, ACID_COURSE],
    ["signals", SIGNALS_LAST, SIGNALS],
    ["meets", 1, ["acid and bicarbonate apart", "met in the mucus"]],
  ] as const;
  for (const [key, last, names] of ranges) {
    if (p[key] < 0 || p[key] > last) {
      throw new RenderError(
        `"${key}" goes from 0, ${names[0]}, to ${last}, ${names[last]}, and not ${p[key]}`,
        key,
      );
    }
  }
  return {
    shows: p.shows,
    near: p.near,
    course: p.course,
    signals: p.signals,
    meets: p.meets,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

export const StomachAcid = component({
  describe:
    "How the stomach makes acid and keeps it off itself: from the stomach to one parietal cell, the ions that cell moves, what turns its pumps up and down, and the mucus that guards the wall.",
  props,
  presets: "asset",
  render: (p: Props) => drawStomachAcid(buildOf(p)),
  anchors: (p: Props) => stomachAcidAnchors(buildOf(p)),
  bounds: () => STOMACH_ACID_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawStomachAcid({ ...p, outline: undefined }));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
