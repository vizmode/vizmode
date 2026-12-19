/**
 * Cells packed against one another, as a tissue's are (notebooks/assets.md,
 * "how a cancer grows and spreads"). Each is the room round its own place
 * that is nearer to it than to any other, up to its full reach, so cells
 * that have room are round and cells that touch share a flat side. One
 * place parting into two draws a cell dividing.
 *
 * What is in each is small: a nucleus, a mark in it for each change its
 * genes have taken, or the two sets of chromosomes of one dividing.
 */

import {
  TAU,
  add,
  dist,
  dots,
  facets,
  mid,
  put,
  rings,
  spoke,
  strokes,
} from "./cell-geom.ts";
import type { Element } from "./draw.ts";
import { PALETTE as SHEET } from "./epithelium.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";

/** What these cells and theirs are painted, in every drawing of a cancer. */
export const BODY = {
  cell: SHEET.cytoplasm,
  membrane: SHEET.membrane,
  nucleus: SHEET.nuclei,
  chromosomes: SHEET.nucleolus,
  basementMembrane: SHEET.basementMembrane,
  tissue: SHEET.connectiveTissue,
  spindle: "#5f8f77",
  /** The cell of a cancer, with all its changes. */
  cancer: "#d58fa0",
  bone: "#e8dcc2",
} as const;
/** A mark for each change, in the order they came. */
export const CHANGES = ["#f6c945", "#7fd6df", "#ffffff", "#f58a4b"] as const;
/** A cell with `n` changes: its own color still, further from it with each. */
export const colorOf = (n: number): string =>
  [BODY.cell, "#efd0bb", "#e8bcb1", "#dfa5a8", BODY.cancer][clamp(n, 0, 4)]!;

export interface Site {
  readonly at: Vec;
  /** Half a cell's width where it has room. */
  readonly r: number;
}

/** The part of a loop on `p`'s side of the line through `m` across `n`. */
function cut(loop: readonly Vec[], m: Vec, n: Vec): Vec[] {
  const side = (v: Vec): number => (v[0] - m[0]) * n[0] + (v[1] - m[1]) * n[1];
  return loop.flatMap((v, i) => {
    const w = loop[(i + 1) % loop.length]!;
    const [a, b] = [side(v), side(w)];
    return [
      ...(a <= 0 ? [v] : []),
      ...(a < 0 !== b < 0 && a !== b ? [mid(v, w, a / (a - b))] : []),
    ];
  });
}
/** What of a loop is within a box. */
export const boxed = (
  loop: readonly Vec[],
  [x0, y0, x1, y1]: readonly [number, number, number, number],
): Vec[] =>
  cut(
    cut(cut(cut(loop, [x0, 0], [-1, 0]), [x1, 0], [1, 0]), [0, y0], [0, -1]),
    [0, y1],
    [0, 1],
  );
/** A loop with its corners cut off, twice over, by no more than `most`. */
export const rounded = (loop: readonly Vec[], most = 0.075): Vec[] => {
  let out = [...loop];
  for (let k = 0; k < 2; k++) {
    out = out.flatMap((v, i) => {
      const w = out[(i + 1) % out.length]!;
      const u = Math.min(0.22, most / (dist(v, w) || 1));
      return [mid(v, w, u), mid(v, w, 1 - u)];
    });
  }
  return out;
};

const GAP = 0.011;
/** Each cell's outline among the others, before its corners are rounded. */
export function packed(
  sites: readonly Site[],
  within: (loop: Vec[], i: number) => Vec[] = (l) => l,
): Vec[][] {
  return sites.map((s, i) => {
    let loop: Vec[] = Array.from({ length: 22 }, (_, k) =>
      spoke(
        s.at,
        s.r * (1 + 0.05 * libm.sin(3 * ((k / 22) * TAU) + 1.7 * i)),
        (k / 22) * TAU,
      ),
    );
    for (const [j, o] of sites.entries()) {
      const [dx, dy] = [o.at[0] - s.at[0], o.at[1] - s.at[1]];
      const d = Math.hypot(dx, dy);
      if (j === i || d >= s.r + o.r || d < 1e-6) {
        continue;
      }
      const reach = (d * d + s.r * s.r - o.r * o.r) / (2 * d) - GAP;
      const n: Vec = [dx / d, dy / d];
      loop = cut(loop, add(s.at, [n[0] * reach, n[1] * reach]), n);
    }
    loop = within(loop, i);
    return loop.length < 3 ? [] : loop;
  });
}

/** Cells' bodies, the loops given with how many changes each has. */
export function bodies(
  all: readonly { readonly loop: readonly Vec[]; readonly changes: number }[],
  width = 0.02,
): Element[] {
  const real = all.filter((c) => c.loop.length > 2);
  return [0, 1, 2, 3, 4].flatMap((n) => {
    const loops = real
      .filter((c) => c.changes === n)
      .map((c) => rounded(c.loop));
    return loops.length === 0
      ? []
      : [
          facets(loops, colorOf(n), { key: `body${n}` }),
          rings(loops, BODY.membrane, width, { key: `membrane${n}` }),
        ];
  });
}

export interface Core {
  readonly at: Vec;
  readonly r: number;
  readonly changes: number;
  /** Taller than wide by this, as a tall cell's nucleus is. */
  readonly tall?: number;
  /** 0 a nucleus; from there to 1, its chromosomes lined up and drawn apart. */
  readonly splits?: number;
  /** The way they are drawn apart, radians. */
  readonly turn?: number;
}

/** Nuclei, and the chromosomes of cells dividing. */
export function cores(all: readonly Core[]): Element[] {
  const whole = all.filter((c) => c.r > 0.004 && !(c.splits ?? 0));
  const parting = all.filter((c) => c.r > 0.004 && (c.splits ?? 0) > 0);
  const oval = (c: Core): Vec[] =>
    Array.from({ length: 16 }, (_, k) => {
      const a = (k / 16) * TAU;
      return add(c.at, [c.r * libm.cos(a), c.r * (c.tall ?? 1) * libm.sin(a)]);
    });
  /** Half the way between the two sets, and the line each is in. */
  const sets = (c: Core): Vec[][] =>
    [-1, 1].map((s) =>
      [-1, -0.35, 0.35, 1].map((u) =>
        put(
          [
            s * c.r * (0.2 + 0.75 * c.splits!) - s * 0.16 * c.r * u * u,
            0.85 * c.r * u,
          ],
          c.at,
          c.turn ?? 0,
        ),
      ),
    );
  return [
    ...(whole.length === 0
      ? []
      : [facets(whole.map(oval), BODY.nucleus, { key: "nuclei" })]),
    ...(parting.length === 0
      ? []
      : [
          strokes(
            parting.flatMap((c) =>
              [-0.6, 0, 0.6].map((u) =>
                [-1.5, 0, 1.5].map((x) =>
                  put(
                    [x * c.r, u * c.r * (x === 0 ? 1 : 0.15)],
                    c.at,
                    c.turn ?? 0,
                  ),
                ),
              ),
            ),
            BODY.spindle,
            0.012,
            { key: "spindles" },
          ),
          strokes(
            parting.flatMap(sets),
            BODY.chromosomes,
            0.36 * parting[0]!.r,
            { key: "chromosomes" },
          ),
        ]),
  ];
}

/** Where a cell's marks are in its nucleus: the same place for the same change. */
const MARKED: readonly Vec[] = [
  [-0.38, 0.36],
  [0.4, 0.34],
  [-0.36, -0.4],
  [0.4, -0.38],
];
/** Where a cell's mark for its `n`th change is, from 0. */
export const markAt = (c: Core, n: number): Vec => [
  c.at[0] + MARKED[n]![0] * c.r,
  c.at[1] + MARKED[n]![1] * c.r * lerp(1, c.tall ?? 1, 0.8),
];
/** A mark in each nucleus for each change its genes have taken. */
export const marks = (all: readonly Core[], size = 0.3): Element[] =>
  CHANGES.flatMap((color, n) => {
    const at = all.flatMap((c) => {
      const there = clamp(c.changes - n);
      return there < 0.05 || c.r < 0.01 || (c.splits ?? 0) > 0
        ? []
        : [[...markAt(c, n), size * c.r * there] as const];
    });
    return at.length === 0 ? [] : [dots(at, color, { key: `change${n + 1}` })];
  });
