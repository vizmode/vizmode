/**
 * How smell works: the head cut from the side, the patch of smelling
 * cells high in the nose, a lens on the patch, each cell's one kind of
 * receptor meeting its kind at one spot in the olfactory bulb, two odors
 * as two patterns, and both ways an odor comes in.
 *
 * The smelling cells lie in a lining of the roof and sides of the
 * nose. Each is bipolar: from its surface 10 to 20 hairs reach into the
 * fluid over the lining, and from its base a fiber rises through the
 * holes in the ethmoid's cribriform plate and ends in the olfactory bulb,
 * in a glomerulus, where it meets the mitral cells that carry the signal
 * on (Kenhub, "Olfactory nerve"). A smelling cell bears a single kind of
 * receptor, from one of its two copies of the gene (Chess and others,
 * Cell 78:823, 1994, in mice). People have some 350 to 400 kinds that
 * work: 339 intact genes in one count (Malnic and others, PNAS 101:2584,
 * 2004), "approximately 400" in another (Wikipedia, "Olfactory receptor",
 * after Gilad and Lancet, 2003). The cells with one kind meet at two of
 * the mouse's 1,800 glomeruli (Mombaerts and others, Cell 87:675, 1996);
 * the human bulb has over 5,500, about 16 to a kind (Maresh and others,
 * PLoS One 3:e2640, 2008). One kind answers to several odors and one
 * odor to several kinds, so an odor is told by the pattern of kinds it
 * stirs (Malnic and others, Cell 96:713, 1999, in mice). Four kinds are
 * drawn, each meeting at one spot.
 *
 * An odor comes in two ways: sniffed through the nose, when it is placed
 * outside us, and from the mouth, when it is tasted as flavor (Small and
 * others, Neuron 47:593, 2005). That we tell a trillion odors apart
 * (Bushdid and others, Science 343:1370, 2014) rests on a method two
 * papers found wrong (Meister, eLife 4:e07865, 2015; Gerkin and Castro,
 * eLife 4:e08127, 2015), and is not drawn. All read as their abstracts.
 */

import { HUE } from "./baby-teeth.ts";
import { silhouetteOf } from "./anatomy.ts";
import { lined } from "./cell-draw.ts";
import { COLORED } from "./cell-types.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { circle, edgeOf, group, line, named, path, text } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import * as P from "./path.ts";
import { SKIN } from "./person.ts";

const clamp = (v: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, v));
const smooth = (t: number): number => {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
};
const add = (a: Vec, b: Vec, k = 1): Vec => [a[0] + b[0] * k, a[1] + b[1] * k];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1]];
const len = (a: Vec): number => Math.hypot(a[0], a[1]);
const unit = (a: Vec): Vec => {
  const d = len(a);
  return d === 0 ? [1, 0] : [a[0] / d, a[1] / d];
};
const left = ([x, y]: Vec): Vec => [-y, x];
const n3 = (v: number): number => Math.round(1000 * v) / 1000;

/** The last step. */
export const LAST = 5;

// ----- Colors -----------------------------------------------------------------------------------------------

const INK = "#c9d1da";
const LEADER = "#6b7785";
const NERVE = COLORED.neuron.membrane;
const SIGNAL = COLORED.neuron.signal;
const LENS = "#fbf7f2";
const RIM = "#8f8a86";
const LENS_INK = "#3a3f47";
const BRAIN = "#efd5d0";
const AIR = "#dcecf4";
const LINING = "#e3a3a2";
const PALATE_PINK = "#d98b8f";
const BONE = "#ebe3cf";
const BONE_EDGE = "#b3a687";
const BULB = "#f2cfae";
const MUCUS = "#eef0c4";
const LAMINA = "#f3dcd6";
const EPITHELIUM = "#ecd2cb";
const RESTING = "#9aa3ad";
/** An odor's molecules, and the way it comes. */
const AROMA = "#8a6bd1";
const MORSEL = "#8a5a3a";

/** The kinds of receptor drawn, four of some 400, each its own color. */
export const KINDS = [
  { key: "kindA", color: "#d1497b" },
  { key: "kindB", color: "#3b7dd8" },
  { key: "kindC", color: "#3c9e4a" },
  { key: "kindD", color: "#9b6a3c" },
] as const;

/** The two odors, and the kinds each stirs: they share one. */
export const ODORS = [
  { key: "odor1", kinds: [0, 2], word: "odor 1, sniffed in:" },
  { key: "odor2", kinds: [2, 3], word: "odor 2, from the mouth:" },
] as const;

function words(
  key: string,
  lines: readonly string[],
  at: Vec,
  opacity = 1,
  align: "center" | "left" | "right" = "center",
): Element {
  return group(
    { key, opacity: n3(opacity) },
    lines.map((w, i) =>
      text(w, {
        key: `line${i}`,
        at: [at[0], at[1] - i * SIZE * 1.25],
        size: SIZE,
        fill: INK,
        align,
        valign: "middle",
      }),
    ),
  );
}

/** Words on the lens, in a dark ink that holds on its light glass in both themes. */
function lensWords(
  key: string,
  lines: readonly string[],
  at: Vec,
  opacity = 1,
  align: "center" | "left" | "right" = "center",
): Element {
  return group(
    { key, opacity: n3(opacity), trueColor: true },
    lines.map((w, i) =>
      text(w, {
        key: `line${i}`,
        at: [at[0], at[1] - i * SIZE * 1.25],
        size: SIZE,
        fill: LENS_INK,
        align,
        valign: "middle",
      }),
    ),
  );
}

/** A leader that stops short of the point it names, so the point shows. */
function pointer(key: string, from: Vec, to: Vec, opacity = 1): Element {
  const d = sub(to, from);
  return line(from, add(from, d, 1 - 0.05 / len(d)), {
    key,
    color: LEADER,
    width: 0.025,
    opacity: n3(opacity),
    trueColor: true,
  });
}

/** A filled shape and its line, drawn apart. */
function edged(
  key: string,
  d: P.Path,
  fill: string,
  stroke: string,
  width: number,
): Element[] {
  return [
    path(d, { key, fill, stroke: null }),
    path(d, { key: `${key}Line`, fill: null, stroke, width }),
  ];
}

/** What fades in from one count over a little after it. */
const seen = (c: number, from: number, over = 0.4): number =>
  smooth((c - from) / over);
const FAINT = 0.03;
const shown = (
  key: string,
  u: number,
  els: () => readonly Element[],
): Element[] =>
  u <= FAINT
    ? []
    : [group({ key, ...(u >= 1 ? {} : { opacity: n3(u) }) }, els())];

/** A smooth outline closed by a straight edge, for a cut. */
const cutLoop = (pts: readonly Vec[]): P.Path =>
  P.smooth(pts).map((s) => ({ closed: true, pts: s.pts }));

// ----- The timing -------------------------------------------------------------------------------------------

/** How far odor 1 has come, sniffed in, from 2.2 to 2.9; it is gone again from 3.3 to 3.6. */
const cameAt = (c: number, odor: number): number =>
  odor === 0 ? smooth((c - 2.2) / 0.7) : smooth((c - 3.4) / 0.6);
const thereAt = (c: number, odor: number): number =>
  odor === 0
    ? seen(c, 2.1, 0.15) * (1 - smooth((c - 3.3) / 0.3))
    : seen(c, 3.3, 0.15);
/** How strongly an odor's kinds are lit: once its molecules have come. */
const odorLitAt = (c: number, odor: number): number =>
  odor === 0
    ? smooth((c - 2.75) / 0.2) * (1 - smooth((c - 3.3) / 0.3))
    : smooth((c - 3.85) / 0.15);
/** How lit a kind is, by the odors there that fit it. */
export const kindLitAt = (c: number, kind: number): number =>
  Math.max(
    0,
    ...ODORS.map((o, i) =>
      (o.kinds as readonly number[]).includes(kind) ? odorLitAt(c, i) : 0,
    ),
  );
/** How far the signal has gone on from the bulb, at 5. */
export const onwardAt = (c: number): number => smooth((c - 4.3) / 0.6);
const kindsAt = (c: number): number => seen(c, 1.5);
const lensAt = (c: number): number => seen(c, 0.6);

// ----- The head, cut from the side --------------------------------------------------------------------------

/** The head, facing left, in its own units: drawn facing right and turned. */
const HO: Vec = [-2.4, -0.4];
const HK = 0.88;
export const inHead = ([x, y]: Vec): Vec => [HO[0] - HK * x, HO[1] + HK * y];

/** The head and neck, judged, cut straight across the neck. */
const PROFILE: readonly Vec[] = [
  [1.05, -3.55],
  [1.15, -2.75],
  [1.55, -2.5],
  [2.05, -2.35],
  [2.22, -2.05],
  [2.2, -1.62],
  [2.08, -1.42],
  [2.27, -1.22],
  [2.18, -0.9],
  [2.5, -0.72],
  [2.82, -0.5],
  [2.62, -0.05],
  [2.4, 0.55],
  [2.08, 0.95],
  [2.22, 1.45],
  [2.12, 2.4],
  [1.6, 3.3],
  [0.6, 3.92],
  [-0.7, 3.92],
  [-1.8, 3.4],
  [-2.45, 2.3],
  [-2.55, 1.0],
  [-2.25, -0.2],
  [-1.7, -1.0],
  [-1.35, -1.7],
  [-1.3, -3.55],
];
const BRAIN_LOOP: readonly Vec[] = [
  [1.75, 1.45],
  [1.85, 2.35],
  [1.35, 3.2],
  [0.4, 3.62],
  [-0.8, 3.62],
  [-1.75, 3.12],
  [-2.2, 2.2],
  [-2.2, 1.05],
  [-1.7, 0.45],
  [-1.0, 0.35],
  [-0.45, 0.7],
  [0.0, 1.25],
  [0.4, 1.43],
];
const NOSE_AIR: readonly Vec[] = [
  [2.62, -0.52],
  [2.38, 0.1],
  [1.95, 0.75],
  [1.45, 1.03],
  [0.45, 1.03],
  [-0.1, 0.72],
  [-0.42, 0.25],
  [-0.5, -0.35],
  [-0.3, -0.62],
  [0.4, -0.62],
  [1.4, -0.6],
  [2.25, -0.62],
];
/** The throat, from the neck's cut up behind the nose and down again to the cut, closed straight along it. */
export const THROAT_AIR: readonly Vec[] = [
  [-0.12, -3.55],
  [-0.08, -2.4],
  [-0.05, -1.5],
  [-0.15, -0.9],
  [-0.2, -0.55],
  [-0.5, -0.3],
  [-0.62, -1.3],
  [-0.6, -2.4],
  [-0.55, -3.55],
];
const MOUTH_AIR: readonly Vec[] = [
  [2.02, -1.32],
  [1.4, -0.92],
  [0.5, -0.86],
  [-0.1, -0.95],
  [-0.15, -1.5],
  [0.0, -2.0],
  [0.6, -2.05],
  [1.5, -1.9],
  [1.98, -1.5],
];
/** The palate, between mouth and nose, hanging soft at the back. */
export const PALATE: readonly Vec[] = [
  [2.0, -0.74],
  [0.6, -0.74],
  [0.05, -0.8],
  [-0.25, -1.1],
];
const TONGUE: readonly Vec[] = [
  [1.9, -1.42],
  [1.3, -1.05],
  [0.5, -0.98],
  [0.0, -1.2],
  [-0.1, -1.7],
  [0.0, -2.05],
  [0.7, -2.1],
  [1.5, -1.95],
];
/** The shelves of the nose's side wall, top to bottom. */
const SHELVES: readonly (readonly Vec[])[] = [
  [
    [0.2, 0.62],
    [0.7, 0.78],
    [1.05, 0.66],
    [0.6, 0.53],
  ],
  [
    [-0.15, 0.2],
    [0.6, 0.42],
    [1.5, 0.36],
    [1.15, 0.2],
    [0.4, 0.09],
  ],
  [
    [-0.25, -0.3],
    [0.6, -0.06],
    [1.85, -0.14],
    [1.45, -0.36],
    [0.4, -0.43],
  ],
];
/** The smelling patch, in the nose's roof. */
export const PATCH: readonly Vec[] = [
  [0.48, 0.99],
  [1.0, 1.01],
  [1.45, 0.98],
];
const PLATE: readonly Vec[] = [
  [0.35, 1.12],
  [1.6, 1.12],
];
export const BULB_AT: Vec = [1.0, 1.25];
const TRACT: readonly Vec[] = [
  [0.62, 1.27],
  [0.15, 1.32],
  [-0.3, 1.18],
];
const MORSEL_AT: Vec = [0.95, -0.92];
/** An odor sniffed in: from before the nostrils up to the patch. */
export const SNIFFED: readonly Vec[] = [
  [3.35, -1.25],
  [2.7, -0.62],
  [2.25, 0.1],
  [1.8, 0.66],
  [1.2, 0.9],
];
/** An odor from the mouth: back over the tongue, round behind the soft palate and up to the patch. */
export const FROM_MOUTH: readonly Vec[] = [
  [0.85, -0.9],
  [0.3, -0.95],
  [-0.15, -1.3],
  [-0.46, -1.05],
  [-0.45, -0.3],
  [-0.22, 0.38],
  [0.35, 0.84],
  [0.85, 0.93],
];
const SNIFFED_PATH = P.smooth(SNIFFED.map(inHead));
const FROM_MOUTH_PATH = P.smooth(FROM_MOUTH.map(inHead));
const TRACT_PATH = P.smooth(TRACT.map(inHead));

function wayEl(key: string, d: P.Path, u: number, there: number): Element[] {
  return shown(key, Math.min(1, u * 4) * there, () => [
    path(P.trimPath(d, Math.max(0.02, u)), {
      key: "way",
      stroke: AROMA,
      width: 0.12,
      fill: null,
      cap: "round",
      opacity: 0.55,
    }),
    ...[0.2, 0.45, 0.7, 0.95]
      .filter((f) => f <= u)
      .map((f, i) =>
        circle(0.05, {
          key: `odor${i}`,
          at: P.pointAt(d, f)!,
          fill: AROMA,
          stroke: null,
        }),
      ),
  ]);
}

function headEl(c: number): Element[] {
  const skin = SKIN.medium!;
  const lit = Math.max(odorLitAt(c, 0), odorLitAt(c, 1));
  const on = onwardAt(c);
  return [
    group({ key: "head", trueColor: true }, [
      ...edged("face", cutLoop(PROFILE.map(inHead)), skin, edgeOf(skin), 0.04),
      ...edged(
        "brain",
        P.smooth(BRAIN_LOOP.map(inHead), true),
        BRAIN,
        edgeOf(BRAIN),
        0.025,
      ),
      group({ key: "nose" }, [
        path(P.smooth(NOSE_AIR.map(inHead), true), {
          key: "air",
          fill: AIR,
          stroke: null,
        }),
        ...SHELVES.map((s, i) =>
          path(P.smooth(s.map(inHead), true), {
            key: `shelf${i}`,
            fill: LINING,
            stroke: null,
          }),
        ),
      ]),
      path(cutLoop(THROAT_AIR.map(inHead)), {
        key: "throat",
        fill: AIR,
        stroke: null,
      }),
      path(P.smooth(MOUTH_AIR.map(inHead), true), {
        key: "mouth",
        fill: HUE.mouth,
        stroke: null,
      }),
      path(P.smooth(TONGUE.map(inHead), true), {
        key: "tongue",
        fill: HUE.tongue,
        stroke: null,
      }),
      path(P.smooth(PALATE.map(inHead)), {
        key: "palate",
        stroke: PALATE_PINK,
        width: 0.18 * HK,
        fill: null,
        cap: "round",
      }),
      path(P.polyline(PLATE.map(inHead)), {
        key: "plate",
        stroke: BONE_EDGE,
        width: 0.07 * HK,
        fill: null,
        cap: "round",
      }),
      path(P.smooth(TRACT.map(inHead)), {
        key: "tract",
        stroke: BULB,
        width: 0.09 * HK,
        fill: null,
        cap: "round",
      }),
      ...edged(
        "bulb",
        P.ellipse(...inHead(BULB_AT), 0.4 * HK, 0.1 * HK),
        BULB,
        edgeOf(BULB),
        0.02,
      ),
      path(P.smooth(PATCH.map(inHead)), {
        key: "patch",
        stroke: lit > 0.5 ? SIGNAL : NERVE,
        width: 0.08 * HK,
        fill: null,
        cap: "round",
      }),
      circle(0.075, {
        key: "morsel",
        at: inHead(MORSEL_AT),
        fill: MORSEL,
        stroke: null,
      }),
      ...(on > FAINT
        ? [
            path(P.trimPath(TRACT_PATH, Math.max(0.02, on)), {
              key: "onward",
              stroke: SIGNAL,
              width: 0.045 * HK,
              fill: null,
              cap: "round",
            }),
          ]
        : []),
      ...wayEl("sniffed", SNIFFED_PATH, cameAt(c, 0), thereAt(c, 0)),
      ...wayEl("fromMouth", FROM_MOUTH_PATH, cameAt(c, 1), thereAt(c, 1)),
    ]),
  ];
}

// ----- The lens on the patch --------------------------------------------------------------------------------

interface Lens {
  readonly at: Vec;
  readonly r: number;
}
export const LENS_AT: Lens = { at: [3.95, 0.5], r: 2.8 };

/** The layers in the lens, bottom up: air, mucus, the lining, the bone, the bulb. */
export const MUCUS_LOW = -1.55;
export const SURFACE = -1.05;
const BODY_Y = -0.15;
const LINING_TOP = 0.4;
export const BONE_Y = [0.75, 1.05] as const;
const GLOM_Y = 1.7;
export const GLOM_R = 0.25;
const MITRAL_Y = 2.14;

/** The smelling cells, and the kind each bears: the two of a kind apart. */
export const CELL_KINDS = [0, 2, 1, 3, 0, 2, 3, 1] as const;
export const cellX = (i: number): number => -1.05 + 0.45 * i;
/** The holes in the bone, and where each kind's spot in the bulb is. */
export const HOLE_X = [-0.7, 0.5, 1.6] as const;
export const HOLE_W = 0.26;
export const GLOM_X = [-1.2, -0.45, 0.3, 1.05] as const;
const holeOf = (i: number): number => (i <= 2 ? 0 : i <= 5 ? 1 : 2);

/** A cell's fiber: up from its body, through its hole, to its kind's spot. */
export function fiberOf(i: number): readonly Vec[] {
  const x = cellX(i);
  const h = HOLE_X[holeOf(i)]!;
  const off = (x - h) * 0.12;
  const g = GLOM_X[CELL_KINDS[i]!];
  return [
    [x, BODY_Y + 0.16],
    [x, LINING_TOP - 0.05],
    [h + off, BONE_Y[0] - 0.04],
    [h + off, BONE_Y[1] + 0.04],
    [g + off * 0.6, GLOM_Y - GLOM_R + 0.02],
  ];
}

/** A mitral cell's fiber, on from its spot: the same short way for each, all of it inside the lens. */
export const onwardOf = (x: number): Vec[] => [
  [x, MITRAL_Y + 0.1],
  [x + 0.12, MITRAL_Y + 0.16],
  [x + 0.32, MITRAL_Y + 0.18],
];

/** Where an odor's molecule rests: on the hairs of a cell of a kind it fits. */
export function boundAt(odor: number, i: number): Vec {
  return [cellX(i) + (odor === 0 ? -0.08 : 0.08), MUCUS_LOW + 0.06];
}

const cellsOf = (odor: number): number[] =>
  CELL_KINDS.flatMap((k, i) =>
    (ODORS[odor]!.kinds as readonly number[]).includes(k) ? [i] : [],
  );

function molecule(key: string, odor: number, at: Vec): Element {
  const s = 0.065;
  return odor === 0
    ? circle(0.06, { key, at, fill: AROMA, stroke: null })
    : path(
        P.polyline(
          [
            [at[0], at[1] + s],
            [at[0] + s, at[1]],
            [at[0], at[1] - s],
            [at[0] - s, at[1]],
          ],
          true,
        ),
        { key, fill: "#5d43a8", stroke: null },
      );
}

function patchEl(c: number): Element[] {
  const W = 3.2;
  const k = kindsAt(c);
  const on = onwardAt(c);
  const band = (key: string, y0: number, y1: number, fill: string) =>
    path(P.rect(-W, y0, 2 * W, y1 - y0), { key, fill, stroke: null });
  const kindColor = (kind: number) => KINDS[kind]!.color;
  return [
    band("air", -W, MUCUS_LOW, AIR),
    band("mucus", MUCUS_LOW, SURFACE, MUCUS),
    band("lining", SURFACE, LINING_TOP, EPITHELIUM),
    band("under", LINING_TOP, BONE_Y[0], LAMINA),
    band("bulb", BONE_Y[1], W, BULB),
    group(
      { key: "bone" },
      [-W, ...HOLE_X.flatMap((h) => [h - HOLE_W / 2, h + HOLE_W / 2]), W]
        .flatMap((x, j, xs) => (j % 2 === 0 ? [[x, xs[j + 1]!] as const] : []))
        .flatMap(([x0, x1], j) =>
          edged(
            `piece${j}`,
            P.rect(x0, BONE_Y[0], x1 - x0, BONE_Y[1] - BONE_Y[0]),
            BONE,
            BONE_EDGE,
            0.02,
          ),
        ),
    ),
    path(
      P.polyline([
        [-W, SURFACE],
        [W, SURFACE],
      ]),
      {
        key: "surface",
        stroke: edgeOf(EPITHELIUM),
        width: 0.02,
        fill: null,
      },
    ),
    group(
      { key: "fibers" },
      CELL_KINDS.map((kind, i) => {
        const lit = kindLitAt(c, kind);
        return path(P.smooth(fiberOf(i)), {
          key: `fiber${i}`,
          stroke: lit > 0.5 ? SIGNAL : k > 0.5 ? kindColor(kind) : NERVE,
          width: 0.035,
          fill: null,
          cap: "round",
        });
      }),
    ),
    group(
      { key: "hairs" },
      CELL_KINDS.map((_, i) => {
        const x = cellX(i);
        return path(
          [-0.2, 0, 0.2].flatMap((dx) =>
            P.smooth([
              [x, SURFACE - 0.02],
              [x + dx * 0.4, SURFACE - 0.22],
              [x + dx, MUCUS_LOW + 0.08],
            ]),
          ),
          {
            key: `hair${i}`,
            stroke: LENS_INK,
            width: 0.014,
            fill: null,
            cap: "round",
          },
        );
      }),
    ),
    group(
      { key: "cells" },
      CELL_KINDS.map((kind, i) => {
        const x = cellX(i);
        const lit = kindLitAt(c, kind);
        const fill = k > 0.5 ? kindColor(kind) : RESTING;
        return group(
          { key: `cell${i}`, opacity: n3(k > 0.5 ? 0.6 + 0.4 * lit : 1) },
          [
            path(
              P.polyline([
                [x, BODY_Y - 0.15],
                [x, SURFACE],
              ]),
              { key: "reach", stroke: fill, width: 0.04, fill: null },
            ),
            circle(0.05, {
              key: "knob",
              at: [x, SURFACE - 0.01],
              fill,
              stroke: null,
            }),
            ...edged(
              "body",
              P.ellipse(x, BODY_Y, 0.1, 0.17),
              fill,
              edgeOf(fill),
              0.015,
            ),
          ],
        );
      }),
    ),
    group(
      { key: "glomeruli" },
      GLOM_X.flatMap((x, kind) => {
        const lit = kindLitAt(c, kind);
        const fill = k > 0.5 ? kindColor(kind) : RESTING;
        return [
          group({ key: `spot${kind}` }, [
            circle(GLOM_R, {
              key: "spot",
              at: [x, GLOM_Y],
              fill,
              stroke: null,
              opacity: n3(0.35 + 0.4 * lit),
            }),
            circle(GLOM_R, {
              key: "spotLine",
              at: [x, GLOM_Y],
              fill: null,
              stroke: lit > 0.5 ? SIGNAL : edgeOf(fill),
              width: lit > 0.5 ? 0.05 : 0.02,
            }),
          ]),
        ];
      }),
    ),
    group(
      { key: "mitral" },
      GLOM_X.flatMap((x, kind) => {
        const lit = kindLitAt(c, kind) > 0.5 && on > 0.5;
        const s = 0.1;
        return [
          path(P.smooth([...onwardOf(x)]), {
            key: `onward${kind}`,
            stroke: lit ? SIGNAL : NERVE,
            width: 0.03,
            fill: null,
          }),
          path(
            P.polyline(
              [
                [x - s, MITRAL_Y - s * 0.6],
                [x + s, MITRAL_Y - s * 0.6],
                [x, MITRAL_Y + s],
              ],
              true,
            ),
            { key: `relay${kind}`, fill: lit ? SIGNAL : NERVE, stroke: null },
          ),
          path(
            P.polyline([
              [x, MITRAL_Y - s * 0.6],
              [x, GLOM_Y + GLOM_R - 0.02],
            ]),
            {
              key: `reach${kind}`,
              stroke: lit ? SIGNAL : NERVE,
              width: 0.025,
              fill: null,
            },
          ),
        ];
      }),
    ),
    group(
      { key: "odors" },
      ODORS.flatMap((o, odor) => {
        const there = thereAt(c, odor);
        const u = cameAt(c, odor);
        if (there <= FAINT) {
          return [];
        }
        return [
          group(
            { key: o.key, opacity: n3(there) },
            cellsOf(odor).map((i, j) => {
              const end = boundAt(odor, i);
              const start: Vec = [
                end[0] + (odor === 0 ? 0.3 : -0.3),
                -1.98 + 0.08 * (j % 2),
              ];
              return molecule(
                `molecule${j}`,
                odor,
                add(start, sub(end, start), u),
              );
            }),
          ),
        ];
      }),
    ),
  ];
}

function lensEl(
  key: string,
  { at, r }: Lens,
  inside: readonly Element[],
): Element {
  return group({ key, trueColor: true }, [
    circle(r, { key: "glass", at, fill: LENS, stroke: null }),
    group({ key: "view", clip: P.circle(at[0], at[1], r - 0.02) }, [
      group({ at }, inside),
    ]),
    circle(r, { key: "rim", at, fill: null, stroke: RIM, width: 0.035 }),
  ]);
}

/** The ring on the head round what the lens enlarges: the patch, the bone and the bulb. */
export const RING: Lens = { at: inHead([0.97, 1.13]), r: 0.5 };

function zoomLines(
  key: string,
  from: Vec,
  r0: number,
  to: Lens,
  u: number,
): Element[] {
  const d = unit(sub(to.at, from));
  const n = left(d);
  return shown(key, u, () => [
    circle(r0, {
      key: "ring",
      at: from,
      fill: null,
      stroke: LEADER,
      width: 0.025,
      trueColor: true,
    }),
    line(add(from, n, r0), add(to.at, n, to.r), {
      key: "a",
      color: LEADER,
      width: 0.02,
      trueColor: true,
    }),
    line(add(from, n, -r0), add(to.at, n, -to.r), {
      key: "b",
      color: LEADER,
      width: 0.02,
      trueColor: true,
    }),
  ]);
}

// ----- The words --------------------------------------------------------------------------------------------

/** The words' size: the legible least, at the picture's fit. */
const SIZE = 0.25;
/** Where the words before the face end, on the right. */
const BEFORE = -5.15;
/** The key under the lens: a row per odor, a column per kind. */
const KEY_Y = -2.62;
const KEY_STEP = 0.4;
const chipX = (kind: number): number => 4.25 + 0.4 * kind;

function chip(kind: number, y: number, full: boolean): Element {
  const color = KINDS[kind]!.color;
  const d = P.rect(chipX(kind) - 0.12, y - 0.12, 0.24, 0.24);
  return group({ key: KINDS[kind]!.key, trueColor: true }, [
    path(
      d,
      full
        ? { key: "chip", fill: color, stroke: null }
        : { key: "chip", fill: null, stroke: color, width: 0.03 },
    ),
  ]);
}

function labelsOf(c: number): Element[] {
  const L = (q: Vec): Vec => add(LENS_AT.at, q);
  const out: Element[] = [
    words(
      "bulbWords",
      ["olfactory bulb,", "under the brain"],
      [BEFORE, 2.45],
      1,
      "right",
    ),
    pointer("bulbLeader", [BEFORE + 0.06, 2.3], inHead([1.25, 1.27])),
    words(
      "patchWords",
      ["smelling patch,", "high in the nose"],
      [BEFORE, 1.15],
      1,
      "right",
    ),
    pointer("patchLeader", [BEFORE + 0.06, 1.0], inHead([1.3, 0.99])),
  ];
  const a = lensAt(c);
  if (a > FAINT) {
    out.push(
      words(
        "lensWords",
        ["the patch enlarged"],
        add(LENS_AT.at, [0, LENS_AT.r + 0.24]),
        a,
      ),
      lensWords(
        "mucusWords",
        ["mucus"],
        L([-1.85, (MUCUS_LOW + SURFACE) / 2]),
        a,
      ),
      lensWords("hairsWords", ["hairs"], L([-1.85, SURFACE + 0.3]), a),
      pointer(
        "hairsLeader",
        L([-1.6, SURFACE + 0.22]),
        L([cellX(0) - 0.08, SURFACE - 0.22]),
        a,
      ),
      lensWords("airWords", ["air"], L([0, -2.25]), a),
      lensWords("cellsWords", ["smelling", "cells"], L([-1.95, 0.0]), a),
      lensWords(
        "boneWords",
        ["the bone"],
        L([-1.75, (BONE_Y[0] + BONE_Y[1]) / 2]),
        a,
      ),
      lensWords("glomeruliWords", ["bulb"], L([-1.82, GLOM_Y]), a),
    );
  }
  const k = kindsAt(c);
  if (k > FAINT) {
    out.push(
      group({ key: "kindsKey", opacity: n3(k) }, [
        words(
          "kindsWords",
          ["each cell, one kind of receptor:"],
          [chipX(0) - 0.3, KEY_Y],
          1,
          "right",
        ),
        ...KINDS.map((_, kind) => chip(kind, KEY_Y, true)),
        words("manyWords", ["of some 400"], [chipX(3) + 0.3, KEY_Y], 1, "left"),
      ]),
    );
  }
  ODORS.forEach((o, odor) => {
    const u = seen(c, odor === 0 ? 2.6 : 3.6, 0.3);
    if (u > FAINT) {
      const y = KEY_Y - KEY_STEP * (odor + 1);
      out.push(
        group({ key: `${o.key}Key`, opacity: n3(u) }, [
          words("word", [o.word], [chipX(0) - 0.3, y], 1, "right"),
          ...KINDS.map((_, kind) =>
            chip(kind, y, (o.kinds as readonly number[]).includes(kind)),
          ),
        ]),
      );
    }
  });
  const s = seen(c, 2.6, 0.3) * (1 - seen(c, 3.3, 0.3));
  if (s > FAINT) {
    out.push(
      words(
        "sniffedWords",
        ["sniffed in"],
        add(inHead(SNIFFED[0]!), [-0.15, -0.25]),
        s,
        "right",
      ),
    );
  }
  const m = seen(c, 3.7, 0.3);
  if (m > FAINT) {
    out.push(
      words(
        "mouthWords",
        ["or from the mouth,", "behind the palate"],
        [BEFORE, -2.05],
        m,
        "right",
      ),
      pointer("mouthLeader", [BEFORE + 0.06, -2.05], inHead(MORSEL_AT), m),
    );
  }
  const p = seen(c, 4.5, 0.4);
  if (p > FAINT) {
    out.push(
      words(
        "patternWords",
        ["one odor fits several kinds,", "so an odor is a pattern"],
        [-5.4, -3.0],
        p,
      ),
      group({ key: "shared", opacity: n3(p) }, [
        path(
          P.rect(
            chipX(2) - 0.19,
            KEY_Y - KEY_STEP * 2 - 0.19,
            0.38,
            KEY_STEP + 0.38,
            0.06,
          ),
          { key: "column", fill: null, stroke: INK, width: 0.025 },
        ),
        words(
          "sharedWords",
          ["shared"],
          [chipX(3) + 0.3, KEY_Y - KEY_STEP * 1.5],
          1,
          "left",
        ),
      ]),
    );
  }
  return out;
}

// ----- The picture ------------------------------------------------------------------------------------------

export interface SmellBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}

function laidOut(b: SmellBuild): Element[] {
  const c = b.course;
  const a = lensAt(c);
  return [
    ...headEl(c),
    ...zoomLines("toPatch", RING.at, RING.r, LENS_AT, a),
    ...shown("enlarged", a, () => [lensEl("lens", LENS_AT, patchEl(c))]),
    ...labelsOf(c),
  ];
}

/** The picture as it is laid out. */
const LAID = [-7.35, -4.05, 7.35, 4.05] as const;
const FIT = 0.92;
const placed = ([x, y]: Vec): Vec => [FIT * x, FIT * y];

export const SMELL_BOUNDS = [
  ...placed([LAID[0], LAID[1]]),
  ...placed([LAID[2], LAID[3]]),
] as unknown as readonly [number, number, number, number];

/** What an outline draws a thin line round inside: the brain, the bulb and the tongue. */
const INKED = ["brain", "bulb", "tongue"];

/** What an outline goes round: the head and the lens. */
function framesOf(b: SmellBuild): Element[] {
  const { at, r } = LENS_AT;
  return [
    path(cutLoop(PROFILE.map(inHead)), {
      key: "headFrame",
      fill: "#000000",
      stroke: null,
    }),
    ...(lensAt(b.course) > FAINT
      ? [
          path(P.circle(at[0], at[1], r), {
            key: "lensFrame",
            fill: "#000000",
            stroke: null,
          }),
        ]
      : []),
  ];
}

export function drawSmell(b: SmellBuild): Element[] {
  return [
    group(
      { key: "smell", scale: FIT, scaleWidth: true },
      lined(laidOut(b), b.outline, [], INKED, (color) =>
        silhouetteOf(framesOf(b), color),
      ),
    ),
  ];
}

/** From which count each later part is named, and what it is. */
const LATER: readonly (readonly [number, string, readonly string[]])[] = [
  [
    1,
    "the patch enlarged",
    ["mucus", "hairs", "cells", "fibers", "bone", "glomeruli", "mitral"],
  ],
  [3, "the odor sniffed in", ["sniffed"]],
  [4, "the odor from the mouth", ["fromMouth"]],
  [5, "the signal going on to the brain", ["onward"]],
];

function anchorsOf(b: SmellBuild): Record<string, Vec> {
  const c = b.course;
  const L = (q: Vec): Vec => add(LENS_AT.at, q);
  const laid: Record<string, Vec> = {
    head: inHead([-1.5, -1.0]),
    brain: inHead([-0.9, 2.4]),
    nose: inHead([1.6, 0.6]),
    patch: inHead(PATCH[1]!),
    bulb: inHead(BULB_AT),
    tract: inHead(add(TRACT[1]!, [0, 0.035])),
    palate: inHead(PALATE[1]!),
    tongue: inHead([0.8, -1.5]),
  };
  if (c >= 1) {
    laid.mucus = L([0.5, (MUCUS_LOW + SURFACE) / 2 - 0.1]);
    laid.hairs = L([cellX(3), SURFACE - 0.22]);
    laid.cells = L([cellX(3), BODY_Y]);
    laid.fibers = L(fiberOf(3)[1]!);
    laid.bone = L([(HOLE_X[1] + HOLE_X[2]) / 2, (BONE_Y[0] + BONE_Y[1]) / 2]);
    laid.glomeruli = L([GLOM_X[1], GLOM_Y]);
    laid.mitral = L([GLOM_X[1], MITRAL_Y]);
  }
  if (c >= 3) {
    laid.sniffed = P.pointAt(SNIFFED_PATH, 0.5)!;
  }
  if (c >= 4) {
    laid.fromMouth = P.pointAt(FROM_MOUTH_PATH, 0.5)!;
  }
  if (c >= 5) {
    laid.onward = P.pointAt(TRACT_PATH, 0.5)!;
  }
  return Object.fromEntries(
    Object.entries(laid).map(([k, v]) => [k, placed(v)]),
  );
}

function absentOf(b: SmellBuild): Record<string, string> {
  const here = new Set(Object.keys(anchorsOf(b)));
  return Object.fromEntries(
    LATER.flatMap(([course, what, parts]) =>
      parts
        .filter((k) => !here.has(k))
        .map((k): [string, string] => [
          k,
          `${what} is drawn from "course" ${course}`,
        ]),
    ),
  );
}

// ----- The component ----------------------------------------------------------------------------------------

const props = z.object({
  /** How smell works, by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 0 the head cut from the side, the smelling patch high in the nose; 1 the patch enlarged: its cells, their hairs in the mucus, their fibers through the bone to the bulb; 2 each cell one kind of receptor, each kind meeting at one spot; 3 an odor sniffed in stirs two kinds; 4 another, from the mouth, stirs two, one shared; 5 an odor is a pattern, and the signal goes on to the brain. */
  course: z.number().default(0),
  /** A cartoon line round the head and the lens. */
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): SmellBuild {
  if (!(p.course >= 0 && p.course <= LAST)) {
    throw new RenderError(
      `"course" counts from 0, the head and the smelling patch, to ${LAST}, an odor as a pattern, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

export const Smell = component({
  describe:
    "How smell works: the head cut from the side, the smelling patch high in the nose, its cells each with one kind of receptor meeting at one spot in the bulb, and two odors as two patterns.",
  props,
  presets: "asset",
  render: (p: Props) => drawSmell(buildOf(p)),
  anchors: (p: Props) => anchorsOf(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => SMELL_BOUNDS,
});
