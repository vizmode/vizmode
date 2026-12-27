/**
 * How taste works: the tongue's bumps, a taste bud in the side of one,
 * the five tastes, the whole tongue tasting all five, and smell joining
 * in from behind the palate.
 *
 * The tongue from above has four kinds of bump. The filiform, the most
 * numerous, cover most of its upper surface and hold no taste buds; the
 * fungiform, mushroom-shaped, are scattered over it with a few buds on
 * top; the foliate are leaf-like folds at the back of its sides, with
 * many; the vallate, usually 8 to 12, stand in a V before the terminal
 * groove (Kenhub, "Structure of the tongue"). Six tongues had 171 to 253
 * fungiform papillae (Cheng and Robinson, Archives of Oral Biology
 * 36:583, 1991, read as its abstract); fewer are drawn.
 *
 * A taste bud is a cluster of 50 to 100 cells (Witt, Handbook of Clinical
 * Neurology 164:147, 2019, read as its abstract), opening by a pore
 * (Wikipedia, "Taste bud"). Distinct cells are tuned each to one of the
 * five tastes (Chandrashekar and others, Nature 444:288, 2006, read as its
 * abstract). Sweet, savory and bitter are sensed by receptors, salty and
 * sour through channels (Wikipedia, "Taste receptor"): salty by cells with
 * the sodium channel ENaC (Chandrashekar and others, Nature 464:297,
 * 2010), sour by the proton channel Otop1 in type III cells (Teng and
 * others, Current Biology 29:3647, 2019), both in mice and read as their
 * abstracts. A bud's cells live about ten days, measured in rats, and are
 * replaced (Beidler and Smallman, Journal of Cell Biology 27:263, 1965;
 * Hamamichi and others, Neuroscience 141:2129, 2006); that is not drawn.
 *
 * Every part of the tongue with buds tastes all five: the "tongue map"
 * misread the small differences in threshold Hänig measured in 1901
 * (Wikipedia, "Tongue map"). The map is not drawn. Food's odor rises from
 * the back of the mouth to the nose as we swallow and breathe out (Spence,
 * Senses and Society 12:209, 2017), and smell plays the dominant part in
 * flavor; no share of it is given, as the usual figures have no evidence
 * behind them (Spence, Flavour 4:30, 2015). Both read as their abstracts.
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
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { SKIN } from "./person.ts";

const clamp = (v: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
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
export const LAST = 6;

// ----- Colors -----------------------------------------------------------------------------------------------

const INK = "#c9d1da";
const LEADER = "#6b7785";
/** The library's tongue (baby-teeth.ts). */
const TONGUE = HUE.tongue;
const ROOT = "#bd6069";
const FILIFORM = "#f2cfcb";
const FUNGIFORM = "#a8304a";
const VALLATE = "#e8a0a5";
const GROOVE = "#93404c";
const TISSUE = "#f3d6d1";
const EPITHELIUM = "#e4a3a6";
const SALIVA = "#d6e9f2";
const BUD = "#f6e4cf";
const BUD_EDGE = "#a88a6c";
const SUPPORT = "#d3cacc";
const NERVE = COLORED.neuron.membrane;
const SIGNAL = COLORED.neuron.signal;
const LENS = "#fbf7f2";
const RIM = "#8f8a86";
const LENS_INK = "#3a3f47";
/** The way food's odor rises to the nose. */
const AROMA = "#8a6bd1";
const MORSEL = "#8a5a3a";

/** The five tastes, each its own color, and how a cell senses it. */
export const TASTES = [
  { key: "sweet", word: "sweet", color: "#e0559a", by: "receptor" },
  { key: "salty", word: "salty", color: "#3f86d6", by: "channel" },
  { key: "sour", word: "sour", color: "#d9b21f", by: "channel" },
  { key: "bitter", word: "bitter", color: "#3c9e4a", by: "receptor" },
  { key: "savory", word: "savory", color: "#b0703a", by: "receptor" },
] as const;
export type TasteKey = (typeof TASTES)[number]["key"];
const tasteOf = (k: TasteKey) => TASTES.find((t) => t.key === k)!;

function words(
  key: string,
  lines: readonly string[],
  at: Vec,
  opacity = 1,
  align: "center" | "left" | "right" = "center",
  size = 0.18,
): Element {
  return group(
    { key, opacity: n3(opacity) },
    lines.map((w, i) =>
      text(w, {
        key: `line${i}`,
        at: [at[0], at[1] - i * size * 1.25],
        size,
        fill: INK,
        align,
        valign: "middle",
      }),
    ),
  );
}

/** Words on a lens, in a dark ink that holds on its light glass in both themes. */
function lensWords(
  key: string,
  lines: readonly string[],
  at: Vec,
  opacity = 1,
  align: "center" | "left" | "right" = "center",
  size = 0.16,
): Element {
  return group(
    { key, opacity: n3(opacity), trueColor: true },
    lines.map((w, i) =>
      text(w, {
        key: `line${i}`,
        at: [at[0], at[1] - i * size * 1.25],
        size,
        fill: LENS_INK,
        align,
        valign: "middle",
      }),
    ),
  );
}

function leader(key: string, from: Vec, to: Vec, opacity = 1): Element {
  return line(from, to, {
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

/** A number from 0 to 1 fixed by two others, the same at every draw. */
function hashed(i: number, j: number): number {
  const s = libm.sin(i * 12.9898 + j * 78.233) * 43758.5453;
  return s - Math.floor(s);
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

// ----- The tongue, from above -------------------------------------------------------------------------------

/** Where the tongue is, its tip down, and its size: in tongue units, half-width about 2. */
const TX = -5.45;
const TY = 0.0;
const TK = 0.85;
const onTongue = ([x, y]: Vec): Vec => [TX + TK * x, TY + TK * y];

/** Its right side, from the tip round to the middle of its back, judged. */
const SIDE: readonly Vec[] = [
  [0, -3.55],
  [0.75, -3.4],
  [1.4, -2.85],
  [1.8, -2.0],
  [2.0, -0.9],
  [2.05, 0.3],
  [1.95, 1.5],
  [1.75, 2.5],
  [1.35, 3.2],
  [0.7, 3.55],
  [0, 3.62],
];

/** Half the tongue's width at a height, in tongue units. */
export function halfWidth(y: number): number {
  for (let i = 1; i < SIDE.length; i++) {
    const [x0, y0] = SIDE[i - 1]!;
    const [x1, y1] = SIDE[i]!;
    if (y <= y1) {
      return y < y0 ? 0 : lerp(x0, x1, (y - y0) / (y1 - y0));
    }
  }
  return 0;
}

/** The tongue's outline, in tongue units. */
function tongueLoop(): Vec[] {
  return [
    ...SIDE,
    ...SIDE.slice(1, -1)
      .reverse()
      .map(([x, y]): Vec => [-x, y]),
  ];
}
const TONGUE_PATH = P.smooth(tongueLoop(), true);

/** The terminal groove: a V, its point at the back. */
const SULCUS_APEX: Vec = [0, 2.9];
const SULCUS_EDGE = 2.2;
const sulcusAt = (x: number): number =>
  lerp(SULCUS_APEX[1], SULCUS_EDGE, Math.min(1, Math.abs(x) / 1.7));

/** The root behind the groove: the outline's points above it, closed at the groove's point. */
const ROOT_LOOP: readonly Vec[] = (() => {
  const run = Array.from({ length: 240 }, (_, i) =>
    P.pointAt(TONGUE_PATH, i / 240)!,
  ).filter(([x, y]) => y > sulcusAt(x));
  // The run starts on the right side and goes over the back to the left; it may start mid-back.
  const firstRight = run.findIndex(
    ([x], i) => x > 0 && (run[i - 1]?.[0] ?? -1) <= 0,
  );
  const ordered =
    firstRight > 0
      ? [...run.slice(firstRight), ...run.slice(0, firstRight)]
      : run;
  return [...ordered, SULCUS_APEX];
})();

/** The nine vallate papillae, in a V just before the groove. */
export const VALLATE_AT: readonly Vec[] = [0, 1, 2, 3, 4].flatMap((i) => {
  const t = i / 4;
  const x = 1.3 * t;
  const y = lerp(2.5, 1.95, t);
  return i === 0 ? [[0, y] as Vec] : [[x, y] as Vec, [-x, y] as Vec];
});

/** The foliate folds, on each side just before the groove. */
const FOLIATE_Y = [1.15, 1.37, 1.59, 1.81, 2.03];

/** The fungiform papillae, more toward the tip and the sides. */
const FUNGIFORM_AT: readonly Vec[] = (() => {
  const out: Vec[] = [];
  for (let i = 0; out.length < 60 && i < 3000; i++) {
    const y = lerp(-3.3, 1.5, hashed(i, 1));
    const hw = halfWidth(y) - 0.18;
    if (hw <= 0) {
      continue;
    }
    const x = lerp(-hw, hw, hashed(i, 2));
    const tip = clamp((-y - 1.2) / 2, 0, 1);
    const edge = clamp((Math.abs(x) / hw - 0.55) / 0.45, 0, 1);
    if (hashed(i, 3) > 0.12 + 0.88 * Math.max(tip, edge)) {
      continue;
    }
    if (out.some((q) => len(sub(q, [x, y])) < 0.32)) {
      continue;
    }
    if (VALLATE_AT.some((q) => len(sub(q, [x, y])) < 0.5)) {
      continue;
    }
    out.push([x, y]);
  }
  return out;
})();

/** The filiform papillae, everywhere else before the groove. */
const FILIFORM_AT: readonly Vec[] = (() => {
  const out: Vec[] = [];
  const step = 0.2;
  for (let row = 0; row < 36; row++) {
    for (let col = -12; col <= 12; col++) {
      const x =
        col * step + (row % 2) * step * 0.5 + (hashed(row, col) - 0.5) * 0.08;
      const y = -3.4 + row * step * 0.87 + (hashed(col, row) - 0.5) * 0.08;
      if (y > sulcusAt(x) - 0.2 || Math.abs(x) > halfWidth(y) - 0.12) {
        continue;
      }
      if (FUNGIFORM_AT.some((q) => len(sub(q, [x, y])) < 0.14)) {
        continue;
      }
      if (VALLATE_AT.some((q) => len(sub(q, [x, y])) < 0.3)) {
        continue;
      }
      if (
        Math.abs(Math.abs(x) - halfWidth(y)) < 0.45 &&
        y > FOLIATE_Y[0]! - 0.12 &&
        y < FOLIATE_Y[4]! + 0.12
      ) {
        continue;
      }
      out.push([x, y]);
    }
  }
  return out;
})();

/** The filiform papilla nearest a point. */
const nearestFiliform = (p: Vec): Vec =>
  FILIFORM_AT.reduce((a, q) => (len(sub(q, p)) < len(sub(a, p)) ? q : a));
const FILIFORM_NAMED = nearestFiliform([0.75, -2.75]);
/** The fungiform papilla the words point to. */
const FUNGIFORM_NAMED = FUNGIFORM_AT.reduce((a, q) =>
  len(sub(q, [1.3, -1.45])) < len(sub(a, [1.3, -1.45])) ? q : a,
);

const dots = (pts: readonly Vec[], r: number): P.Path =>
  pts.flatMap(([x, y]) => P.circle(x, y, r));

/** A fold of the foliate papillae, as a line from the edge inward. */
function fold(side: number, y: number): [Vec, Vec] {
  const x = side * (halfWidth(y) - 0.05);
  return [
    [x, y],
    [x - side * 0.32, y + 0.04],
  ];
}

/** Where all five are shown tasted at 5: the tip, a side, a fold and the V's arm, on the left, where no leader runs. */
export const TASTED_AT: readonly Vec[] = [
  [-0.25, -2.75],
  [-1.35, -0.95],
  [-1.5, 1.45],
  [-0.7, 1.72],
];

/** How much of the five, at a place, the whole tongue shows tasted. */
export const allFiveAt = (c: number): number => seen(c, 4.4, 0.6);

function tongueEl(c: number): Element {
  const all = allFiveAt(c);
  return group(
    {
      key: "tongueDrawn",
      at: [TX, TY],
      scale: TK,
      scaleWidth: true,
      trueColor: true,
    },
    [
      group({ key: "tongue" }, [
        ...edged("body", TONGUE_PATH, TONGUE, edgeOf(TONGUE), 0.045),
        path(P.polyline(ROOT_LOOP, true), {
          key: "root",
          fill: ROOT,
          stroke: null,
        }),
        path(P.polyline([ROOT_LOOP.at(-2)!, SULCUS_APEX, ROOT_LOOP[0]!]), {
          key: "sulcus",
          fill: null,
          stroke: GROOVE,
          width: 0.04,
        }),
        line([0, -2.9], [0, 1.4], {
          key: "midline",
          color: GROOVE,
          width: 0.035,
        }),
      ]),
      group({ key: "filiform" }, [
        path(dots(FILIFORM_AT, 0.035), {
          key: "points",
          fill: FILIFORM,
          stroke: null,
        }),
      ]),
      group({ key: "fungiform" }, [
        path(dots(FUNGIFORM_AT, 0.085), {
          key: "points",
          fill: FUNGIFORM,
          stroke: null,
        }),
      ]),
      group(
        { key: "foliate" },
        [1, -1].flatMap((side) =>
          FOLIATE_Y.map((y, i) => {
            const [a, b] = fold(side, y);
            return line(a, b, {
              key: `fold${side > 0 ? "R" : "L"}${i}`,
              color: GROOVE,
              width: 0.06,
              cap: "round",
            });
          }),
        ),
      ),
      group(
        { key: "vallate" },
        VALLATE_AT.flatMap((q, i) => [
          circle(0.2, { key: `trench${i}`, at: q, fill: GROOVE, stroke: null }),
          circle(0.13, { key: `top${i}`, at: q, fill: VALLATE, stroke: null }),
        ]),
      ),
      ...shown("everywhere", all, () =>
        TASTED_AT.map((q, i) =>
          group({ key: `place${i}` }, [
            circle(0.34, {
              key: "ground",
              at: q,
              fill: LENS,
              stroke: null,
              opacity: 0.85,
            }),
            ...TASTES.map((t, k) => {
              const a = (2 * Math.PI * k) / 5 + Math.PI / 2;
              return circle(0.085, {
                key: t.key,
                at: add(q, [0.2 * libm.cos(a), 0.2 * libm.sin(a)]),
                fill: t.color,
                stroke: null,
              });
            }),
          ]),
        ),
      ),
    ],
  );
}

// ----- One vallate papilla, cut open ------------------------------------------------------------------------

interface Lens {
  readonly at: Vec;
  readonly r: number;
}
/** The first lens: one vallate papilla cut across. */
export const LENS_A: Lens = { at: [-1.15, 2.05], r: 1.55 };
/** The surface in the first lens, left to right: down into the trench, up over the papilla, and out. */
export const SURFACE: readonly Vec[] = [
  [-1.7, 0.55],
  [-1.12, 0.55],
  [-1.0, 0.4],
  [-0.94, -0.5],
  [-0.82, -0.66],
  [-0.7, -0.5],
  [-0.64, 0.28],
  [-0.5, 0.42],
  [0.5, 0.42],
  [0.64, 0.28],
  [0.7, -0.5],
  [0.82, -0.66],
  [0.94, -0.5],
  [1.0, 0.4],
  [1.12, 0.55],
  [1.7, 0.55],
];
/** The buds in the papilla's sides, facing the trench. */
export const BUDS_A: readonly Vec[] = [
  [-0.6, 0.06],
  [-0.62, -0.22],
  [-0.64, -0.48],
  [0.6, 0.06],
  [0.62, -0.22],
  [0.64, -0.48],
];
/** The bud the second lens enlarges. */
const PICKED = 3;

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

/** A bud's nerve fiber in the first lens, from below up to the bud. */
const fiberA = (b: Vec): P.Path =>
  P.smooth([
    [b[0] * 0.3, -1.6],
    [b[0] * 0.75, -0.95],
    add(b, [-Math.sign(b[0]) * 0.08, -0.03]),
  ]);

function papillaEl(c: number): Element[] {
  const lit = seen(c, 2.6, 0.4);
  return [
    path(P.polyline([[-1.8, 1.8], ...SURFACE, [1.8, 1.8]], true), {
      key: "saliva",
      fill: SALIVA,
      stroke: null,
    }),
    path(P.polyline([...SURFACE, [1.8, -1.8], [-1.8, -1.8]], true), {
      key: "tissue",
      fill: TISSUE,
      stroke: null,
    }),
    path(P.polyline(SURFACE), {
      key: "lining",
      fill: null,
      stroke: EPITHELIUM,
      width: 0.16,
      join: "round",
    }),
    group(
      { key: "toBuds" },
      BUDS_A.map((b, i) =>
        path(fiberA(b), {
          key: `fiber${i}`,
          stroke: i === PICKED && lit > 0.5 ? SIGNAL : NERVE,
          width: 0.035,
          fill: null,
          cap: "round",
        }),
      ),
    ),
    group(
      { key: "buds" },
      BUDS_A.flatMap((b, i) =>
        edged(
          `bud${i}`,
          P.ellipse(b[0], b[1], 0.075, 0.11),
          BUD,
          i === PICKED && c >= 1.5 ? SIGNAL : BUD_EDGE,
          0.022,
        ),
      ),
    ),
  ];
}

// ----- One taste bud, enlarged ------------------------------------------------------------------------------

export const LENS_B: Lens = { at: [4.35, 1.5], r: 2.0 };
/** In the second lens: where the surface is, with saliva above and the lining below. */
export const SURFACE_B = 1.0;
const BUD_SIDE: readonly Vec[] = [
  [0.2, SURFACE_B],
  [0.55, 0.72],
  [0.82, 0.08],
  [0.8, -0.6],
  [0.55, -1.1],
  [0, -1.24],
];
const BUD_LOOP: readonly Vec[] = [
  ...BUD_SIDE,
  ...BUD_SIDE.slice(0, -1)
    .reverse()
    .map(([x, y]): Vec => [-x, y]),
];

/** The bud's tall cells, left to right: the taste each is tuned to, or a supporting cell. */
export const CELLS: readonly (TasteKey | "support")[] = [
  "support",
  "sweet",
  "sour",
  "bitter",
  "salty",
  "savory",
  "support",
];

/** A tall cell from its foot to its tip at the pore. */
function cellAxis(i: number): { foot: Vec; tip: Vec } {
  const s = (i - (CELLS.length - 1) / 2) / ((CELLS.length - 1) / 2);
  return { foot: [0.56 * s, -1.03], tip: [0.09 * s, SURFACE_B - 0.12] };
}

function spindle(foot: Vec, tip: Vec, half: number): Vec[] {
  const d = unit(sub(tip, foot));
  const n = left(d);
  const L = len(sub(tip, foot));
  const side = (sign: number): Vec[] =>
    Array.from({ length: 13 }, (_, i) => {
      const f = i / 12;
      const w =
        half * Math.max(0.25, libm.sin(Math.PI * Math.min(0.96, 0.08 + f)));
      return add(add(foot, d, L * f), n, sign * w);
    });
  return [...side(1), ...side(-1).reverse()];
}

/** A cell's nerve fiber, from below the bud to the cell's foot. */
function fiberB(i: number): P.Path {
  const { foot } = cellAxis(i);
  return P.smooth([
    [foot[0] * 0.35, -2.25],
    [foot[0] * 0.8, -1.6],
    add(foot, [0, -0.05]),
  ]);
}

/** How far a taste's molecule has gone, from the saliva to its cell: sweet from 2, the rest from 3. */
export function arrivedAt(c: number, k: TasteKey): number {
  return k === "sweet" ? smooth(c - 2) : smooth(c - 3);
}

/** Where a taste's molecule comes to rest: at the end of its own cell's hair, in an arc over the pore, in the cells' order. */
export function restingAt(k: TasteKey): Vec {
  const j = CELLS.filter((x) => x !== "support").indexOf(k);
  const x = -0.36 + 0.18 * j;
  return [x, SURFACE_B + 0.12 + 0.1 * (x / 0.36) * (x / 0.36)];
}

/** Where a taste's molecule is: in the saliva, then down to the pore and onto its cell's hair. */
function moleculeAt(k: TasteKey, t: number): Vec {
  const i = TASTES.findIndex((x) => x.key === k);
  const start: Vec = [-1.0 + 0.5 * i, SURFACE_B + 0.3 + 0.12 * (i % 2)];
  const end = restingAt(k);
  const mouth: Vec = [end[0] * 0.5, SURFACE_B + 0.3];
  return t < 0.5
    ? add(start, sub(mouth, start), smooth(t * 2))
    : add(mouth, sub(end, mouth), smooth(t * 2 - 1));
}

/** How lit a taste's cell and fiber are: once its molecule has come. */
export const litAt = (c: number, k: TasteKey): number =>
  smooth((c - (k === "sweet" ? 2.75 : 3.75)) / 0.25);

function budEl(c: number): Element[] {
  return [
    path(P.rect(-2.3, SURFACE_B, 4.6, 1.4), {
      key: "saliva",
      fill: SALIVA,
      stroke: null,
    }),
    path(P.rect(-2.3, -1.45, 4.6, 1.45 + SURFACE_B), {
      key: "lining",
      fill: EPITHELIUM,
      stroke: null,
    }),
    path(
      [0.6, 0.2, -0.2, -0.6, -1.0].flatMap((y, r) =>
        P.polyline(
          Array.from({ length: 13 }, (_, i): Vec => [
            -2.3 + 0.4 * i,
            y + 0.05 * libm.sin(i * 1.7 + r),
          ]),
        ),
      ),
      { key: "rows", stroke: edgeOf(EPITHELIUM), width: 0.015, fill: null },
    ),
    path(P.rect(-2.3, -2.4, 4.6, 0.95), {
      key: "tissue",
      fill: TISSUE,
      stroke: null,
    }),
    ...edged("bud", P.smooth(BUD_LOOP, true), BUD, BUD_EDGE, 0.025),
    group(
      { key: "fibers" },
      CELLS.flatMap((k, i) => {
        if (k === "support") {
          return [];
        }
        const d = fiberB(i);
        const lit = litAt(c, k);
        return [
          path(d, {
            key: `fiber${i}`,
            stroke: NERVE,
            width: 0.05,
            fill: null,
            cap: "round",
          }),
          ...(lit > FAINT
            ? [
                path(P.trimPath(P.reversePath(d), lit), {
                  key: `signal${i}`,
                  stroke: SIGNAL,
                  width: 0.024,
                  fill: null,
                  cap: "round",
                }),
              ]
            : []),
        ];
      }),
    ),
    group(
      { key: "cells" },
      CELLS.flatMap((k, i) => {
        const { foot, tip } = cellAxis(i);
        const shape = P.smooth(spindle(foot, tip, 0.085), true);
        if (k === "support") {
          return edged(`support${i}`, shape, SUPPORT, edgeOf(SUPPORT), 0.015);
        }
        const t = tasteOf(k);
        const lit = litAt(c, k);
        return [
          group(
            { key: k, ...(lit >= 1 ? {} : { opacity: n3(0.6 + 0.4 * lit) }) },
            edged("cell", shape, t.color, edgeOf(t.color), 0.015),
          ),
        ];
      }),
    ),
    group({ key: "basal" }, [
      circle(0.07, {
        key: "b0",
        at: [-0.27, -1.1],
        fill: SUPPORT,
        stroke: null,
      }),
      circle(0.07, {
        key: "b1",
        at: [0.29, -1.1],
        fill: SUPPORT,
        stroke: null,
      }),
    ]),
    group(
      { key: "hairs" },
      CELLS.map((k, i) => {
        const { tip } = cellAxis(i);
        return k === "support"
          ? path(P.polyline([tip, add(tip, [tip[0] * 0.5, 0.1])]), {
              key: `hair${i}`,
              stroke: BUD_EDGE,
              width: 0.015,
              fill: null,
            })
          : path(P.polyline([tip, restingAt(k)]), {
              key: `hair${i}`,
              stroke: edgeOf(tasteOf(k).color),
              width: 0.02,
              fill: null,
            });
      }),
    ),
    group({ key: "pore" }, [
      ...edged(
        "opening",
        P.ellipse(0, SURFACE_B, 0.17, 0.045),
        SALIVA,
        BUD_EDGE,
        0.02,
      ),
    ]),
    group(
      { key: "food" },
      TASTES.flatMap((t) => {
        const u = t.key === "sweet" ? 1 : seen(c, 2.75, 0.25);
        const at = moleculeAt(t.key, arrivedAt(c, t.key));
        return u <= FAINT
          ? []
          : [
              group({ key: t.key, ...(u >= 1 ? {} : { opacity: n3(u) }) }, [
                ...edged(
                  "molecule",
                  P.circle(at[0], at[1], 0.075),
                  t.color,
                  edgeOf(t.color),
                  0.02,
                ),
              ]),
            ];
      }),
    ),
  ];
}

// ----- A head, in outline: smell joining in -----------------------------------------------------------------

const HEAD_AT: Vec = [0.4, -1.9];
const HEAD_K = 1.0;
const inHead = ([x, y]: Vec): Vec => [
  HEAD_AT[0] + HEAD_K * x,
  HEAD_AT[1] + HEAD_K * y,
];
/** A plain head, facing left, judged. */
const PROFILE: readonly Vec[] = [
  [-0.35, -1.62],
  [-0.48, -1.05],
  [-0.9, -0.88],
  [-1.03, -0.64],
  [-1.08, -0.44],
  [-1.04, -0.3],
  [-0.98, -0.18],
  [-1.24, 0.08],
  [-0.99, 0.33],
  [-0.94, 0.6],
  [-1.04, 0.95],
  [-0.94, 1.3],
  [-0.55, 1.64],
  [0, 1.78],
  [0.6, 1.64],
  [1.0, 1.2],
  [1.1, 0.6],
  [0.95, 0.0],
  [0.65, -0.45],
  [0.6, -1.62],
];
const NOSE_SPACE: readonly Vec[] = [
  [-0.9, 0.1],
  [-0.82, 0.48],
  [-0.2, 0.62],
  [0.2, 0.42],
  [0.28, 0.08],
];
const MOUTH_SPACE: readonly Vec[] = [
  [-0.88, -0.32],
  [-0.4, -0.12],
  [0.1, -0.12],
  [0.3, -0.3],
  [0.34, -0.75],
  [0.1, -0.78],
  [-0.4, -0.62],
  [-0.86, -0.46],
];
const TONGUE_IN_HEAD: readonly Vec[] = [
  [-0.75, -0.42],
  [-0.4, -0.26],
  [0.0, -0.25],
  [0.22, -0.4],
  [0.24, -0.72],
  [-0.4, -0.6],
];
/** The palate, between mouth and nose, ending soft at the back. */
export const PALATE: readonly Vec[] = [
  [-0.9, -0.02],
  [-0.1, -0.02],
  [0.12, -0.1],
  [0.2, -0.2],
];
/** Where the nose smells: the patch in its roof. */
export const SMELLING: Vec = [-0.38, 0.57];
/** Food's odor, from the mouth back round the end of the palate and up into the nose. */
export const RISING: readonly Vec[] = [
  [-0.4, -0.15],
  [0.05, -0.16],
  [0.36, -0.02],
  [0.38, 0.3],
  [0.08, 0.5],
  [-0.3, 0.52],
];
const RISING_PATH = P.smooth(RISING.map(inHead));

/** How far the odor has risen, from 5.4 to 6. */
export const risenAt = (c: number): number => smooth((c - 5.4) / 0.6);

function headEl(c: number): Element[] {
  const up = risenAt(c);
  const skin = SKIN.medium!;
  return [
    group({ key: "head", trueColor: true }, [
      ...edged(
        "face",
        P.smooth(PROFILE.map(inHead), true),
        skin,
        edgeOf(skin),
        0.04,
      ),
      path(P.smooth(NOSE_SPACE.map(inHead), true), {
        key: "nose",
        fill: "#f4dccd",
        stroke: null,
      }),
      path(P.smooth(MOUTH_SPACE.map(inHead), true), {
        key: "mouth",
        fill: HUE.mouth,
        stroke: null,
      }),
      path(P.smooth(TONGUE_IN_HEAD.map(inHead), true), {
        key: "tongueInHead",
        fill: TONGUE,
        stroke: null,
      }),
      path(P.smooth(PALATE.map(inHead)), {
        key: "palate",
        fill: null,
        stroke: edgeOf(skin),
        width: 0.05,
        cap: "round",
      }),
      circle(0.09, {
        key: "smelling",
        at: inHead(SMELLING),
        fill: NERVE,
        stroke: null,
      }),
      circle(0.075, {
        key: "morsel",
        at: inHead([-0.4, -0.2]),
        fill: MORSEL,
        stroke: null,
      }),
    ]),
    ...shown("rising", Math.min(1, up * 4), () => [
      group({ trueColor: true }, [
        path(P.trimPath(RISING_PATH, Math.max(0.02, up)), {
          key: "way",
          stroke: AROMA,
          width: 0.12,
          fill: null,
          cap: "round",
          opacity: 0.55,
        }),
        ...[0.25, 0.5, 0.75]
          .filter((f) => f <= up)
          .map((f, i) =>
            circle(0.045, {
              key: `odor${i}`,
              at: P.pointAt(RISING_PATH, f)!,
              fill: AROMA,
              stroke: null,
            }),
          ),
        ...(up >= 0.98
          ? [
              circle(0.17, {
                key: "smelled",
                at: inHead(SMELLING),
                fill: SIGNAL,
                stroke: null,
                opacity: 0.6,
              }),
            ]
          : []),
      ]),
    ]),
  ];
}

// ----- The labels -------------------------------------------------------------------------------------------

/** The left edge of the words beside the tongue. */
const BESIDE = -3.35;
/** The words' size: the legible least, at the picture's fit. */
const SIZE = 0.25;

/** A leader that stops short of the point it names, so the point shows. */
function pointer(key: string, from: Vec, to: Vec, opacity = 1): Element {
  const d = sub(to, from);
  return leader(key, from, add(from, d, 1 - 0.05 / len(d)), opacity);
}

/** The key's rows: what senses each taste. */
const KEY_ROWS = [
  {
    key: "receptors",
    word: "receptors:",
    tastes: ["sweet", "bitter", "savory"],
  },
  { key: "channels", word: "channels:", tastes: ["salty", "sour"] },
] as const;
const KEY_AT: Vec = [2.0, -0.85];

function labelsOf(c: number): Element[] {
  const T = (q: Vec): Vec => onTongue(q);
  const out: Element[] = [
    words(
      "vallateWords",
      ["vallate, in a V: many buds"],
      add(T([0, 3.62]), [0, 0.32]),
      1,
      "center",
      SIZE,
    ),
    words(
      "foliateWords",
      ["foliate folds:", "many buds"],
      [BESIDE, 0.35],
      1,
      "left",
      SIZE,
    ),
    pointer(
      "foliateLeader",
      [BESIDE - 0.06, 0.35],
      T(fold(1, FOLIATE_Y[0]!)[0]),
    ),
    words(
      "fungiformWords",
      ["fungiform:", "a few buds on top"],
      [BESIDE, -1.2],
      1,
      "left",
      SIZE,
    ),
    pointer("fungiformLeader", [BESIDE - 0.06, -1.2], T(FUNGIFORM_NAMED)),
    words(
      "filiformWords",
      ["filiform, the most:", "they feel, no buds"],
      [BESIDE, -2.55],
      1,
      "left",
      SIZE,
    ),
    pointer("filiformLeader", [BESIDE - 0.06, -2.55], T(FILIFORM_NAMED)),
  ];
  const a = seen(c, 0.6);
  if (a > FAINT) {
    out.push(
      words(
        "papillaWords",
        ["one cut open: buds in its sides"],
        add(LENS_A.at, [0, LENS_A.r + 0.24]),
        a,
        "center",
        SIZE,
      ),
    );
  }
  const b = seen(c, 1.6);
  if (b > FAINT) {
    const at = LENS_B.at;
    const fiber = add(at, [cellAxis(1).foot[0] * 0.8, -1.6]);
    out.push(
      words(
        "budWords",
        ["one taste bud: 50 to 100 cells"],
        add(at, [0, LENS_B.r + 0.24]),
        b,
        "center",
        SIZE,
      ),
      lensWords(
        "poreWords",
        ["its pore"],
        add(at, [0.84, SURFACE_B - 0.2]),
        b,
        "left",
        SIZE,
      ),
      pointer(
        "poreLeader",
        add(at, [0.79, SURFACE_B - 0.2]),
        add(at, [0.16, SURFACE_B - 0.01]),
        b,
      ),
      words(
        "nerveWords",
        ["nerve fibers,", "to the brain"],
        NERVE_WORDS,
        b,
        "right",
        SIZE,
      ),
      pointer("nerveLeader", add(NERVE_WORDS, [0.06, -0.14]), fiber, b),
    );
  }
  const f = seen(c, 2.1);
  if (f > FAINT) {
    out.push(
      lensWords(
        "foodWords",
        ["dissolved food"],
        add(LENS_B.at, [0, SURFACE_B + 0.66]),
        f,
        "center",
        SIZE,
      ),
    );
  }
  const k = seen(c, 3.3);
  if (k > FAINT) {
    KEY_ROWS.forEach((row, r) => {
      const y = KEY_AT[1] - 0.42 * r;
      out.push(
        group({ key: row.key, opacity: n3(k) }, [
          text(row.word, {
            key: "word",
            at: [KEY_AT[0], y],
            size: SIZE,
            fill: INK,
            align: "left",
            valign: "middle",
          }),
          ...row.tastes.map((key, i) => {
            const t = tasteOf(key);
            const x = KEY_AT[0] + 1.35 + 1.2 * i;
            return group({ key: `${key}Key` }, [
              circle(0.09, {
                key: "chip",
                at: [x, y],
                fill: t.color,
                stroke: null,
                trueColor: true,
              }),
              text(t.word, {
                key: "word",
                at: [x + 0.16, y],
                size: SIZE,
                fill: INK,
                align: "left",
                valign: "middle",
              }),
            ]);
          }),
        ]),
      );
    });
    out.push(
      words(
        "budAllWords",
        ["a bud answers to all five;", "each cell mostly to one"],
        [4.45, -1.8],
        k,
        "center",
        SIZE,
      ),
    );
  }
  const w = seen(c, 4.4, 0.6);
  if (w > FAINT) {
    out.push(
      words(
        "everywhereWords",
        ["every part with buds tastes", "all five: no \u201ctongue map\u201d"],
        [4.45, -2.5],
        w,
        "center",
        SIZE,
      ),
    );
  }
  const s = seen(c, 5.2);
  if (s > FAINT) {
    out.push(
      words(
        "smellWords",
        ["food's odor rises behind the", "palate: smell leads in flavor"],
        [4.45, -3.2],
        s,
        "center",
        SIZE,
      ),
    );
  }
  return out;
}

/** Where the nerve's words are, outside the bud's lens, at its lower left. */
const NERVE_WORDS: Vec = [2.75, -0.05];

// ----- The picture ------------------------------------------------------------------------------------------

export interface TasteBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}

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

/** The papilla cut open at 1, the bud at 2, the head at 6. */
const lensAAt = (c: number): number => seen(c, 0.6);
const lensBAt = (c: number): number => seen(c, 1.6);
const headAt = (c: number): number => seen(c, 5.0, 0.4);

function laidOut(b: TasteBuild): Element[] {
  const c = b.course;
  const a = lensAAt(c);
  const bb = lensBAt(c);
  return [
    tongueEl(c),
    ...zoomLines("toPapilla", onTongue(VALLATE_AT[0]!), 0.2, LENS_A, a),
    ...shown("papilla", a, () => [lensEl("lens", LENS_A, papillaEl(c))]),
    ...zoomLines("toBud", add(LENS_A.at, BUDS_A[PICKED]!), 0.1, LENS_B, bb),
    ...shown("tasteBud", bb, () => [lensEl("lens", LENS_B, budEl(c))]),
    ...shown("smell", headAt(c), () => headEl(c)),
    ...labelsOf(c),
  ];
}

/** The picture as it is laid out. */
const LAID = [-7.35, -4.05, 7.35, 4.05] as const;
const FIT = 0.92;
const placed = ([x, y]: Vec): Vec => [FIT * x, FIT * y];

export const TASTE_BOUNDS = [
  ...placed([LAID[0], LAID[1]]),
  ...placed([LAID[2], LAID[3]]),
] as unknown as readonly [number, number, number, number];

/** What an outline draws a thin line round inside: the tongue's root, the bud, and the nose and mouth in the head. */
const INKED = ["root", "bud", "nose", "mouth"];

/** What an outline goes round: the tongue, the lenses and the head. */
function framesOf(b: TasteBuild): Element[] {
  const c = b.course;
  const disc = (key: string, { at, r }: Lens) =>
    path(P.circle(at[0], at[1], r), { key, fill: "#000000", stroke: null });
  return [
    path(P.smooth(tongueLoop().map(onTongue), true), {
      key: "tongueFrame",
      fill: "#000000",
      stroke: null,
    }),
    ...(lensAAt(c) > FAINT ? [disc("papillaFrame", LENS_A)] : []),
    ...(lensBAt(c) > FAINT ? [disc("budFrame", LENS_B)] : []),
    ...(headAt(c) > FAINT
      ? [
          path(P.smooth(PROFILE.map(inHead), true), {
            key: "headFrame",
            fill: "#000000",
            stroke: null,
          }),
        ]
      : []),
  ];
}

export function drawTaste(b: TasteBuild): Element[] {
  return [
    group(
      { key: "taste", scale: FIT, scaleWidth: true },
      lined(laidOut(b), b.outline, [], INKED, (color) =>
        silhouetteOf(framesOf(b), color),
      ),
    ),
  ];
}

/** From which count each later part is named, and what it is. */
const LATER: readonly (readonly [number, string, readonly string[]])[] = [
  [1, "the papilla cut open", ["papilla", "buds"]],
  [2, "the taste bud enlarged", ["bud", "pore", "cells", "fibers", "food"]],
  [5, "the whole tongue tasting all five", ["everywhere"]],
  [6, "the head", ["head", "rising"]],
];

function anchorsOf(b: TasteBuild): Record<string, Vec> {
  const c = b.course;
  const laid: Record<string, Vec> = {
    tongue: onTongue([1.0, -1.75]),
    filiform: onTongue(FILIFORM_NAMED),
    fungiform: onTongue(FUNGIFORM_NAMED),
    foliate: onTongue(lerpV(...fold(-1, FOLIATE_Y[2]!), 0.5)),
    vallate: onTongue(VALLATE_AT[0]!),
  };
  if (c >= 1) {
    laid.papilla = add(LENS_A.at, [0, 0.05]);
    laid.buds = add(LENS_A.at, BUDS_A[0]!);
  }
  if (c >= 2) {
    const at = LENS_B.at;
    laid.bud = add(at, [0.66, -0.35]);
    laid.pore = add(at, [0.155, SURFACE_B]);
    laid.cells = add(at, lerpV(cellAxis(1).foot, cellAxis(1).tip, 0.35));
    laid.fibers = add(at, [cellAxis(1).foot[0] * 0.8, -1.6]);
    laid.food = add(at, moleculeAt("sweet", arrivedAt(c, "sweet")));
  }
  if (c >= 5) {
    laid.everywhere = onTongue(add(TASTED_AT[1]!, [0, 0.2]));
  }
  if (c >= 6) {
    laid.head = inHead([0.5, 1.1]);
    laid.rising = P.pointAt(RISING_PATH, 0.45)!;
  }
  return Object.fromEntries(
    Object.entries(laid).map(([k, v]) => [k, placed(v)]),
  );
}

function lerpV(a: Vec, b: Vec, t: number): Vec {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
}

function absentOf(b: TasteBuild): Record<string, string> {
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
  /** How taste works, by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 0 the tongue from above, its four kinds of bump; 1 a vallate papilla cut open, buds in its sides; 2 one taste bud, its cells, pore and nerve; 3 a sweet molecule reaches its cell; 4 all five tastes, by receptors and channels; 5 every part with buds tastes all five; 6 food's odor rises behind the palate to the nose. */
  course: z.number().default(0),
  /** A cartoon line round the tongue, the lenses and the head. */
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): TasteBuild {
  if (!(p.course >= 0 && p.course <= LAST)) {
    throw new RenderError(
      `"course" counts from 0, the tongue and its bumps, to ${LAST}, smell joining in, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

export const Taste = component({
  describe:
    "How taste works: the tongue's bumps, a taste bud in one's side with its cells and pore, the five tastes, the whole tongue tasting all five, and food's odor rising to the nose.",
  props,
  presets: "asset",
  render: (p: Props) => drawTaste(buildOf(p)),
  anchors: (p: Props) => anchorsOf(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => TASTE_BOUNDS,
});
