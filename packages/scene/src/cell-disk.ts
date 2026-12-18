/**
 * A red blood cell (cell.ts): a disk hollowed on both faces, with no
 * nucleus and no organelle, only hemoglobin within a membrane held in
 * its shape by a net of protein. It is seen tilted, whole, or with its
 * near half cut away so the hollows show in the cut.
 */

import type { Element } from "./draw.ts";
import { mix } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { hashed } from "./plant-geom.ts";
import {
  TAU,
  around,
  darker,
  dots,
  inset,
  inside,
  lighter,
  rings,
  soft,
  strokes,
} from "./cell-geom.ts";
import { part } from "./cell-draw.ts";
import type { CellBuild, Drawing } from "./cell-types.ts";

/** How far it leans toward the viewer: 0 edge on, 90 degrees face on. */
const LEAN = 0.62;

/**
 * Half its thickness at `r` from its middle, over the half breadth: thin
 * in the middle, thickest two thirds of the way out, and round at the
 * rim. `thick` is its greatest thickness over its breadth, and its
 * middle is 0.9 / 2.4 of that.
 */
export const halfThick = (r: number, thick: number): number => {
  const q = Math.min(1, r * r);
  return (Math.sqrt(1 - q) * (0.9 + 6.8 * q - 3.7 * q * q) * thick) / 2.39;
};

/** The outline round some points: their hull, counter-clockwise. */
function hull(pts: readonly Vec[]): Vec[] {
  const s = pts.toSorted((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (all: readonly Vec[]): Vec[] => {
    const out: Vec[] = [];
    for (const p of all) {
      while (out.length > 1) {
        const a = out.at(-2)!;
        const b = out.at(-1)!;
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) {
          break;
        }
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(s), ...half(s.toReversed())];
}

export function disk(b: CellBuild): Drawing {
  const c = b.colors;
  const T = b.width;
  const up = libm.cos(LEAN);
  const back = libm.sin(LEAN);
  /** A point of its surface, `r` out along `a`, on its top face or its bottom. */
  const at = (r: number, a: number, side: 1 | -1 | 0): Vec => [
    r * libm.cos(a),
    r * libm.sin(a) * back + side * halfThick(r, T) * up,
  ];
  const a1 = b.whole ? TAU : Math.PI;
  const surface: Vec[] = [];
  for (let i = 0; i <= 72; i++) {
    for (const r of [0.6, 0.75, 0.87, 0.95, 0.99, 1]) {
      const a = (i / 72) * a1;
      surface.push(at(r, a, 1), at(r, a, -1));
    }
  }
  const round = around(hull(surface), 72);
  // What of it faces up: past its rim its under face shows.
  const upper = around(hull(surface.filter((_, i) => i % 2 === 0)), 72);
  // The cut face: its section, the hollows above and below.
  const xs = Array.from(
    { length: 41 },
    (_, i) => -libm.cos((i / 40) * Math.PI),
  );
  const section: Vec[] = [
    ...xs.map((x): Vec => [x, -halfThick(Math.abs(x), T) * up]),
    ...xs
      .slice(1, -1)
      .map((x): Vec => [x, halfThick(Math.abs(x), T) * up])
      .toReversed(),
  ];
  const outline = b.whole
    ? round
    : [
        ...xs.map((x): Vec => [x, -halfThick(Math.abs(x), T) * up]),
        ...round.filter((p) => p[1] > 0.004 && Math.abs(p[0]) < 0.999),
      ];
  /** A ring of its top face at `r`, or the far half of it. */
  const ring = (r: number): Vec[] =>
    Array.from({ length: 41 }, (_, i) =>
      at(r, (i / (b.whole ? 41 : 40)) * a1, 1),
    );
  const top = lighter(c.membrane, 0.02);
  const shades: Element[] = [0.6, 0.5, 0.4, 0.3].map((r, i) =>
    soft(
      [b.whole ? ring(r) : [...ring(r), ...floor(r, T, up)]],
      mix(top, darker(c.membrane, 0.09), (i + 1) / 4),
    ),
  );
  const gleam = Array.from({ length: 15 }, (_, i) =>
    at(0.74, lerp(0.9, 0.64, i / 14) * Math.PI, 1),
  );
  const within = inset(section, 0.03);
  const net = inset(section, 0.05);
  const heme: [number, number, number][] = [];
  if (!b.whole) {
    const inner = inset(section, 0.075);
    for (let i = 0; heme.length < b.has.hemoglobin && i < 6000; i++) {
      const p: Vec = [
        hashed(i, b.seed + 1) * 2 - 1,
        (hashed(i, b.seed + 2) - 0.5) * 2 * T,
      ];
      if (
        inside(inner, p) &&
        heme.every(([x, y]) => Math.hypot(x - p[0], y - p[1]) > 0.034)
      ) {
        heme.push([p[0], p[1], 0.0135]);
      }
    }
  }
  return {
    els: [
      ...part("membrane", [
        soft([outline], darker(c.membrane, 0.08), { key: "outside" }),
        soft([inset(b.whole ? upper : outline, 0.018)], top),
        strokes([gleam], lighter(c.membrane, 0.14), 0.04, { opacity: 0.7 }),
      ]),
      ...part("dimple", shades),
      ...(b.whole
        ? []
        : [
            soft([section], darker(c.membrane, 0.1), { key: "cutRim" }),
            ...part("cytoplasm", [soft([within], c.cytoplasm)]),
            ...part(
              "hemoglobin",
              heme.length === 0 ? [] : [dots(heme, c.hemoglobin)],
            ),
            ...part(
              "cytoskeleton",
              b.has.cytoskeleton === 0
                ? []
                : [rings([net], c.cytoskeleton, 0.011)],
            ),
          ]),
    ],
    anchors: {
      front: at(1, 0, 0),
      back: at(1, Math.PI, 0),
      dimple: at(0, 0, 1),
    },
    reach: outline,
  };
}

/** The near edge of a ring cut across: along the top of the section. */
const floor = (r: number, thick: number, up: number): Vec[] =>
  Array.from({ length: 9 }, (_, i): Vec => {
    const x = lerp(-r, r, (i + 1) / 10);
    return [x, halfThick(Math.abs(x), thick) * up];
  });
