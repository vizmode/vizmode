/**
 * Water up a plant, and why it wilts (plant.ts, `water`, `stomata` and
 * `organ` "stoma"). Water is pulled up from its top: it evaporates from
 * the walls of a leaf's cells and leaves as vapor through the stomata,
 * and the water left behind, whose molecules hold to one another, is
 * drawn up after it in an unbroken column from the root hairs through
 * the xylem, which is dead and open. The plant spends nothing on it.
 *
 * Each stretch is far too small to see in a plant drawn whole, so three
 * are drawn again in lenses: a root hair in the soil, the xylem in the
 * stem, and a stoma with the leaf above it. `water` counts the column on
 * by whole numbers, the picture the same at each. A pore let shut stops
 * it, and stops the carbon dioxide that comes in by the same way.
 *
 * Every cell, molecule and grain is drawn larger than life, and few of
 * them.
 */

import { toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import {
  band,
  DEG,
  hashed,
  lengthOf,
  lined,
  oval,
  TAU,
  through,
} from "./plant-geom.ts";
import { filled, stroked } from "./plant-organs.ts";
import { cell, CHLOROPLAST, WALL, XYLEM } from "./plant-sections.ts";

/** Liquid water, the pale of a body of it, and its vapor. */
const WATER = "#2374bb";
const WET = "#b5dcf3";
const VAPOR = "#4f9fd6";
/** Carbon dioxide's carbon and its two oxygens, in the colors models give them. */
const CARBON = "#4b4b4b";
const OXYGEN = "#cf4436";
/** The air in a leaf and under it: light enough for every molecule to read on. */
const AIR = "#eef4f3";
const MESOPHYLL = "#b3d188";
const GUARD = "#86b552";
const ROOT_CELL = "#efe6cd";
const GRAIN = "#8d6d4c";
const DUST = "#dccbac";
const POTASSIUM = "#8a4fa3";
/** A lens's rim, its ring and their lines: a gray that reads on light and dark. */
const RIM = "#8c8c8c";

/** How water stands in a plant. */
export interface Climb {
  /** How far the column has gone, each whole number the same picture. */
  readonly count: number;
  /** How far the stomata stand open, 0 to 1. */
  readonly open: number;
  /** How wet the soil is, 0 to 1. */
  readonly wet: number;
  /** How far its cells have lost their pressure, 0 firm to 1 limp. */
  readonly limp: number;
}

/**
 * What a wilt does, in its order: the soil dries, the stomata shut, and
 * the cells go limp as they lose water that does not come back
 * (notebooks/assets.md). How far along each is at a wilt is judged.
 */
export function climbOf(
  count: number,
  wilt: number,
  dark: number,
  stomata: number | undefined,
): Climb {
  return {
    count,
    open:
      stomata === undefined
        ? (1 - smoothstep(clamp((wilt - 0.1) / 0.35))) * (1 - dark)
        : clamp(stomata),
    wet: 1 - smoothstep(clamp(wilt / 0.4)),
    limp: smoothstep(clamp((wilt - 0.3) / 0.7)),
  };
}

interface Drawing {
  readonly els: Element[];
  readonly anchors: Record<string, Vec>;
}

/** Where the column goes on the whole plant: up a root, the stem and into a leaf. */
export interface Way {
  readonly root: readonly Vec[];
  readonly stem: readonly Vec[];
  readonly leaf: readonly Vec[];
}

/** The point `d` along a line from its start, and which way it runs there. */
function at(line: readonly Vec[], d: number): { p: Vec; a: number } {
  let left = d;
  for (let i = 1; i < line.length; i++) {
    const [p, q] = [line[i - 1]!, line[i]!];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (left <= len || i === line.length - 1) {
      const f = len === 0 ? 0 : left / len;
      return {
        p: [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f],
        a: libm.atan2(q[1] - p[1], q[0] - p[0]),
      };
    }
    left -= len;
  }
  return { p: line[0]!, a: 0 };
}

const part = (x: number): number => x - Math.floor(x);

/** Dots as one path, each a round. */
const dots = (pts: readonly Vec[], r: number, fill: string): Element =>
  path(
    pts.flatMap((p) => P.circle(p[0], p[1], r)),
    { fill, stroke: null },
  );

/**
 * A row of water's molecules along a line, each held to the next, moved
 * on by the count: whole numbers put one where another was.
 */
function column(
  line: readonly Vec[],
  gap: number,
  r: number,
  count: number,
  steps: number,
): Element[] {
  const long = lengthOf(line);
  const n = Math.max(2, Math.round(long / gap));
  const g = long / n;
  const run: Vec[] = [];
  for (let i = 0; i < n; i++) {
    run.push(at(line, (i + part(count * steps)) * g).p);
  }
  return [
    path(lined(run), {
      fill: null,
      stroke: WATER,
      width: r * 0.62,
      cap: "round",
      join: "round",
    }),
    dots(run, r, WATER),
  ];
}

/** A molecule on its way along a line, where it is at a count. */
function drifting(
  tracks: readonly (readonly Vec[])[],
  each: number,
  count: number,
  crossing: number,
  near: number,
  open: number,
): { p: Vec; shown: number }[] {
  return tracks.flatMap((line, j) => {
    const long = lengthOf(line);
    return Array.from({ length: each }, (_, i) => {
      const u = part((i + 0.5 + j * 0.37) / each + part(count));
      const { p } = at(line, u * long);
      // Come in and gone at the ends of its way; past the pore, only
      // while the pore is open.
      const ends = smoothstep(clamp(Math.min(u, 1 - u) / 0.07));
      const before =
        Math.sign(line[0]![1] - crossing) * (p[1] - crossing) > near;
      return { p, shown: ends * (before ? 1 : open) };
    });
  });
}

/** Carbon dioxide, a carbon between two oxygens. */
const CO2 = (p: Vec, r: number, turn: number, opacity: number): Element =>
  group({ at: p, rotate: turn, opacity }, [
    dots(
      [
        [-r * 1.75, 0],
        [r * 1.75, 0],
      ],
      r,
      OXYGEN,
    ),
    dots([[0, 0]], r, CARBON),
  ]);

/** A soft cell: round while it is full, its sides fallen in as it goes limp. */
function soft(
  c: Vec,
  rx: number,
  ry: number,
  limp: number,
  seed: number,
): Vec[] {
  return Array.from({ length: 28 }, (_, i): Vec => {
    const a = (i / 28) * TAU;
    const k = 1 - limp * (0.12 + 0.1 * libm.cos(3 * a + hashed(seed, 5) * TAU));
    return [c[0] + rx * k * libm.cos(a), c[1] + ry * k * libm.sin(a)];
  });
}

/** The leaf's cells in its lens, over one stoma: where each lies, and how large. */
const CELLS: readonly (readonly [number, number, number, number])[] = [
  [-0.7, -0.06, 0.24, 0.17],
  [0.7, -0.05, 0.24, 0.17],
  [-0.52, 0.31, 0.22, 0.17],
  [0.52, 0.22, 0.2, 0.15],
  [0.0, 0.56, 0.24, 0.17],
  [-0.92, 0.32, 0.16, 0.17],
  [-0.46, 0.72, 0.22, 0.2],
  [0.44, 0.84, 0.24, 0.14],
];

/** A stoma across: its two guard cells either side of the pore, and where each half's outer edge is. */
function acrossStoma(open: number): {
  readonly half: number;
  readonly wide: number;
  readonly tall: number;
  readonly edge: number;
} {
  // Full, a guard cell is round and bows away from the pore; slack, it
  // is thinner and lies against the other.
  const wide = lerp(0.082, 0.1, open);
  const half = lerp(0, 0.125, open);
  return { half, wide, tall: lerp(0.098, 0.128, open), edge: half + wide * 2 };
}

const SKIN = { top: -0.28, foot: -0.5 };

/** The leaf in its lens: cells round an air space, the end of a vein, and a stoma under them. */
function leafLens(R: number, c: Climb): Drawing {
  const s = ([x, y]: Vec): Vec => [x * R, y * R];
  const ss = (pts: readonly Vec[]): Vec[] => pts.map(s);
  const els: Element[] = [];
  // The lower epidermis: a row of clear cells, its cuticle beneath.
  const pore = acrossStoma(c.open);
  const skin: Vec[][] = [];
  for (const side of [1, -1]) {
    const marks = [pore.edge - 0.02, 0.5, 0.82, 1.1];
    for (let i = 1; i < marks.length; i++) {
      const [x0, x1] = [marks[i - 1]! + 0.008, marks[i]! - 0.008];
      skin.push(
        cell(
          side > 0 ? x0 : -x1,
          SKIN.foot,
          x1 - x0,
          SKIN.top - SKIN.foot,
          0.05,
        ),
      );
    }
  }
  els.push(
    group({ key: "lowerEpidermis" }, [
      path(
        skin.flatMap((o) => lined(ss(o), true)),
        {
          fill: toned(WALL, -0.04),
          stroke: toned(WALL, -0.35),
          width: 0.012 * R,
          join: "round",
        },
      ),
      ...[1, -1].map((side) =>
        stroked(
          [
            s([side * (pore.edge - 0.02), SKIN.foot - 0.012]),
            s([side * 1.1, SKIN.foot - 0.012]),
          ],
          "#c9b26a",
          0.026 * R,
        ),
      ),
    ]),
  );
  // The soft cells of the leaf, each full of water, its chloroplasts
  // lining its wall.
  const cells = CELLS.map(([x, y, rx, ry], i) =>
    soft([x, y], rx, ry, c.limp, i),
  );
  const green: Vec[] = [];
  CELLS.forEach(([x, y, rx, ry], i) => {
    for (let j = 0; j < 9; j++) {
      const a = (j / 9) * TAU + i;
      const k =
        0.84 - c.limp * (0.12 + 0.1 * libm.cos(3 * a + hashed(i, 5) * TAU));
      green.push([x + rx * k * libm.cos(a), y + ry * k * libm.sin(a)]);
    }
  });
  els.push(
    group({ key: "mesophyll" }, [
      path(
        cells.flatMap((o) => lined(ss(o), true)),
        {
          fill: MESOPHYLL,
          stroke: toned(MESOPHYLL, -0.4),
          width: 0.018 * R,
          join: "round",
        },
      ),
      group({ key: "cellWater" }, [
        path(
          CELLS.flatMap(([x, y, rx, ry], i) =>
            lined(
              ss(
                soft(
                  [x, y],
                  rx * lerp(0.68, 0.5, c.limp),
                  ry * lerp(0.68, 0.42, c.limp),
                  c.limp,
                  i,
                ),
              ),
              true,
            ),
          ),
          { fill: WET, stroke: null },
        ),
      ]),
      group({ key: "chloroplasts" }, [
        path(
          green.flatMap((p) => lined(ss(oval(p, 0.026, 0.021, 8)), true)),
          { fill: CHLOROPLAST, stroke: null },
        ),
      ]),
    ]),
  );
  // The end of a vein, its water let out over the walls of the cells.
  const vein: Vec[] = [
    [1.06, 0.58],
    [0.7, 0.56],
    [0.34, 0.45],
  ];
  const tube = ss(band(through(vein, 6), 0.2, 0.15));
  els.push(
    group({ key: "xylem" }, [
      filled(tube, WET),
      path(lined(tube, true), {
        fill: null,
        stroke: XYLEM,
        width: 0.035 * R,
        join: "round",
      }),
    ]),
  );
  const films: Vec[][] = [
    // Under the middle cell and round the one on the left.
    [
      ...vein,
      [0.22, 0.41],
      [0.06, 0.365],
      [-0.1, 0.375],
      [-0.2, 0.4],
      [-0.27, 0.27],
      [-0.36, 0.15],
    ],
    // And down the near side of the one on the right.
    [
      [0.34, 0.45],
      [0.3, 0.32],
      [0.3, 0.18],
      [0.38, 0.07],
    ],
  ];
  els.push(
    group(
      { key: "water" },
      films.flatMap((f) =>
        column(ss(through(f, 5)), 0.105 * R, 0.026 * R, c.count, 2),
      ),
    ),
  );
  // The stoma.
  const guards = [1, -1].map((side) =>
    oval(
      [side * (pore.half + pore.wide), (SKIN.top + SKIN.foot) / 2],
      pore.wide,
      pore.tall,
      22,
    ),
  );
  els.push(
    group({ key: "stomata" }, [
      group({ key: "guardCells" }, [
        path(
          guards.flatMap((o) => lined(ss(o), true)),
          {
            fill: GUARD,
            stroke: toned(GUARD, -0.45),
            width: 0.02 * R,
            join: "round",
          },
        ),
        path(
          [1, -1].flatMap((side) =>
            lined(
              ss(
                oval(
                  [
                    side * (pore.half + pore.wide * 1.05),
                    (SKIN.top + SKIN.foot) / 2,
                  ],
                  pore.wide * lerp(0.36, 0.6, c.open),
                  pore.tall * lerp(0.42, 0.62, c.open),
                  14,
                ),
              ),
              true,
            ),
          ),
          { fill: WET, stroke: null },
        ),
      ]),
    ]),
  );
  // Vapor off the wet walls, out through the pore; carbon dioxide in by
  // the same way, and out under a pore that is shut.
  const mid = (SKIN.top + SKIN.foot) / 2;
  const vapor: Vec[][] = [
    [
      [0.04, 0.33],
      [0.05, 0.0],
      [0.02, mid],
      [0.1, -0.68],
      [0.24, -0.93],
    ],
    [
      [-0.3, 0.2],
      [-0.12, -0.06],
      [-0.02, mid],
      [-0.14, -0.7],
      [-0.33, -0.9],
    ],
    [
      [0.33, 0.07],
      [0.14, -0.12],
      [0.0, mid],
      [0.0, -0.75],
      [-0.04, -0.98],
    ],
  ];
  const out = drifting(
    vapor.map((v) => ss(through(v, 6))),
    4,
    c.count,
    mid * R,
    0.17 * R,
    c.open,
  );
  els.push(
    group(
      { key: "vapor" },
      out
        .filter((m) => m.shown > 0.01)
        .map((m) =>
          path(P.circle(m.p[0], m.p[1], 0.03 * R), {
            fill: VAPOR,
            stroke: null,
            opacity: m.shown,
          }),
        ),
    ),
  );
  const gas: Vec[][] = [
    [
      [-0.72, -0.64],
      [-0.28, -0.68],
      [-0.07, mid],
      [-0.2, -0.12],
      [-0.42, -0.04],
    ],
    [
      [0.7, -0.66],
      [0.3, -0.66],
      [0.07, mid],
      [0.2, -0.14],
      [0.42, 0.0],
    ],
  ];
  const inward = drifting(
    gas.map((v) => ss(through(v, 6))),
    3,
    c.count,
    mid * R,
    0.17 * R,
    c.open,
  );
  els.push(
    group(
      { key: "carbonDioxide" },
      inward
        .map((m, i) => ({ m, i }))
        .filter(({ m }) => m.shown > 0.01)
        .map(({ m, i }) => CO2(m.p, 0.026 * R, 25 + i * 47, m.shown)),
    ),
  );
  return {
    els: [filled(oval([0, 0], R, R, 48), AIR), ...els],
    anchors: {
      mesophyll: s([-0.7, 0.04]),
      cellWater: s([0.7, -0.05]),
      guardCells: s([pore.half + pore.wide, mid]),
      stomata: s([0, mid]),
      vapor: s([0.1, -0.7]),
      carbonDioxide: s([-0.6, -0.66]),
      lowerEpidermis: s([-0.66, mid]),
    },
  };
}

/** The stem in its lens: its xylem down its length, the column unbroken in it. */
function stemLens(R: number, c: Climb): Drawing {
  const s = ([x, y]: Vec): Vec => [x * R, y * R];
  const ss = (pts: readonly Vec[]): Vec[] => pts.map(s);
  const els: Element[] = [];
  const beside: Vec[][] = [];
  for (const [x0, x1] of [
    [-1.02, -0.8],
    [-0.8, -0.62],
    [0.78, 1.02],
  ] as const) {
    for (let y = -1.1 - hashed(Math.round(x0 * 50)) * 0.2; y < 1; y += 0.42) {
      beside.push(cell(x0 + 0.01, y, x1 - x0 - 0.02, 0.4, 0.05));
    }
  }
  els.push(
    path(
      beside.flatMap((o) => lined(ss(o), true)),
      {
        fill: "#dfe8bd",
        stroke: toned("#dfe8bd", -0.3),
        width: 0.012 * R,
        join: "round",
      },
    ),
  );
  const vessels = [
    { x: -0.4, w: 0.19, rows: 2 },
    { x: 0.13, w: 0.29, rows: 3 },
    { x: 0.61, w: 0.145, rows: 1 },
  ];
  els.push(
    group(
      { key: "xylem" },
      vessels.flatMap(({ x, w }) => {
        const tube = ss([
          [x - w, -1.02],
          [x + w, -1.02],
          [x + w, 1.02],
          [x - w, 1.02],
        ]);
        // A wall thickened in rings, which keep it from being sucked shut.
        const rings: P.Subpath[] = [];
        for (let y = -0.96; y < 1; y += 0.16) {
          rings.push(
            ...P.polyline(
              ss([
                [x - w, y],
                [x - w * 0.5, y - 0.035],
                [x + w * 0.5, y - 0.035],
                [x + w, y],
              ]),
            ),
          );
        }
        return [
          filled(tube, WET),
          path(rings, {
            fill: null,
            stroke: mix(XYLEM, WET, 0.55),
            width: 0.022 * R,
          }),
          ...[x - w, x + w].map((e) =>
            stroked([s([e, -1.02]), s([e, 1.02])], XYLEM, 0.045 * R),
          ),
        ];
      }),
    ),
  );
  els.push(
    group(
      { key: "water" },
      vessels.flatMap(({ x, w, rows }) => {
        const gap = 0.17;
        const off = part(c.count * 2) * gap;
        const at = (r: number, i: number): Vec => [
          x + (r - (rows - 1) / 2) * gap,
          -1.02 - gap + (i + (r % 2) * 0.5) * gap + off,
        ];
        const n = 15;
        const links: P.Subpath[] = [];
        const all: Vec[] = [];
        for (let r = 0; r < rows; r++) {
          for (let i = 0; i < n; i++) {
            all.push(at(r, i));
            links.push(...P.polyline(ss([at(r, i), at(r, i + 1)])));
            if (r + 1 < rows) {
              links.push(...P.polyline(ss([at(r, i), at(r + 1, i)])));
            }
          }
        }
        return [
          path(links, {
            fill: null,
            stroke: mix(WATER, WET, 0.35),
            width: 0.018 * R,
          }),
          dots(ss(all), 0.042 * R, WATER),
        ];
      }),
    ),
  );
  return {
    els: [filled(oval([0, 0], R, R, 48), "#dfe8bd"), ...els],
    anchors: {
      xylem: s([vessels[0]!.x - vessels[0]!.w, 0.3]),
      water: s([vessels[1]!.x, 0.02]),
    },
  };
}

/** Grains of soil round the root hair: where each lies, and how large. */
const GRAINS: readonly (readonly [number, number, number])[] = [
  [0.2, 0.66, 0.2],
  [0.58, 0.64, 0.17],
  [0.86, 0.4, 0.14],
  [0.36, 0.0, 0.2],
  [0.78, 0.04, 0.18],
  [0.08, -0.22, 0.08],
  [0.2, -0.78, 0.18],
  [0.56, -0.74, 0.15],
  [0.84, -0.36, 0.15],
  [0.02, 0.92, 0.11],
  [0.62, -0.22, 0.1],
  [0.4, 0.9, 0.1],
  [0.02, -0.94, 0.08],
];

const grain = (i: number, grow: number): Vec[] => {
  const [x, y, r] = GRAINS[i]!;
  return through(
    Array.from({ length: 8 }, (_, j): Vec => {
      const a = (j / 8) * TAU + hashed(i, 2);
      const k = (r + grow) * (0.86 + 0.28 * hashed(i * 8 + j, 4));
      return [x + k * libm.cos(a), y + k * libm.sin(a) * 0.92];
    }),
    3,
    true,
  );
};

/** The root in its lens: a root hair out among the grains of soil, and the way in to the xylem. */
function rootLens(R: number, c: Climb): Drawing {
  const s = ([x, y]: Vec): Vec => [x * R, y * R];
  const ss = (pts: readonly Vec[]): Vec[] => pts.map(s);
  const els: Element[] = [filled(oval([0, 0], R, R, 48), DUST)];
  // The water that holds to the grains, gone as the soil dries.
  if (c.wet > 0.01) {
    els.push(
      group({ key: "soilWater", opacity: c.wet }, [
        path(
          GRAINS.flatMap((_, i) => lined(ss(grain(i, 0.06 * c.wet)), true)),
          { fill: "#7db9e2", stroke: null },
        ),
      ]),
    );
  }
  els.push(
    group({ key: "soilGrains" }, [
      path(
        GRAINS.flatMap((_, i) => lined(ss(grain(i, 0)), true)),
        {
          fill: GRAIN,
          stroke: toned(GRAIN, -0.35),
          width: 0.012 * R,
          join: "round",
        },
      ),
    ]),
  );
  // The root's tissues, from the soil in.
  const files = (
    x0: number,
    x1: number,
    tall: number,
    from: number,
  ): Vec[][] => {
    const out: Vec[][] = [];
    for (let y = from; y < 1.05; y += tall) {
      out.push(
        cell(x0 + 0.008, y + 0.008, x1 - x0 - 0.016, tall - 0.016, 0.05),
      );
    }
    return out;
  };
  const cells = (shapes: readonly Vec[][], fill: string, key: string) =>
    path(
      shapes.flatMap((o) => lined(ss(o), true)),
      {
        key,
        fill,
        stroke: toned(fill, -0.32),
        width: 0.014 * R,
        join: "round",
      },
    );
  els.push(
    filled(
      ss([
        [-1.02, -1.02],
        [-0.02, -1.02],
        [-0.02, 1.02],
        [-1.02, 1.02],
      ]),
      toned(ROOT_CELL, -0.12),
    ),
    cells(
      [...files(-0.6, -0.41, 0.31, -1.17), ...files(-0.41, -0.22, 0.33, -1.3)],
      ROOT_CELL,
      "cortex",
    ),
    cells(files(-0.22, -0.02, 0.45, -1.3), "#f6efd9", "epidermis"),
  );
  // Two hairs, each one cell of the epidermis drawn out.
  const hair = (y: number, long: number, bow: number): Vec[] => [
    [-0.22, y + 0.2],
    [-0.02, y + 0.2],
    ...through(
      [
        [-0.02, y + 0.1],
        [0.05, y + 0.07],
        [long * 0.5, y + 0.062 + bow],
        [long * 0.94, y + 0.055],
        [long, y],
        [long * 0.94, y - 0.055],
        [long * 0.5, y - 0.062 + bow],
        [0.05, y - 0.07],
        [-0.02, y - 0.1],
      ],
      4,
    ),
    [-0.02, y - 0.22],
    [-0.22, y - 0.22],
  ];
  const HAIR = 0.29;
  els.push(
    cells(
      [hair(HAIR, 0.72, 0.03), hair(-0.5, 0.66, -0.02)],
      "#f6efd9",
      "rootHairs",
    ),
  );
  // The xylem, the root's own end of the column.
  const tube = ss([
    [-1.02, -1.02],
    [-0.62, -1.02],
    [-0.62, 1.02],
    [-1.02, 1.02],
  ]);
  els.push(
    group({ key: "xylem" }, [
      filled(tube, WET),
      stroked([s([-0.62, -1.02]), s([-0.62, 1.02])], XYLEM, 0.045 * R),
      stroked([s([-0.88, -1.02]), s([-0.88, 1.02])], XYLEM, 0.045 * R),
    ]),
  );
  const inside: Vec[] = [
    [0.64, HAIR],
    [0.36, HAIR + 0.03],
    [-0.1, HAIR],
    [-0.5, HAIR - 0.02],
    [-0.64, HAIR + 0.02],
    [-0.74, HAIR + 0.13],
    [-0.75, 1.0],
  ];
  els.push(
    group({ key: "water" }, [
      ...column(ss(through(inside, 6)), 0.125 * R, 0.033 * R, c.count, 2),
      // From the films on the grains in to the hair.
      ...(c.wet > 0.01
        ? [
            group(
              { opacity: c.wet },
              (
                [
                  [
                    [0.98, 0.2],
                    [0.84, 0.24],
                    [0.66, HAIR],
                  ],
                  [
                    [0.62, -0.02],
                    [0.58, 0.12],
                    [0.5, HAIR],
                  ],
                  [
                    [0.38, 0.52],
                    [0.36, 0.42],
                    [0.28, HAIR],
                  ],
                ] as Vec[][]
              ).flatMap((f) => column(ss(f), 0.11 * R, 0.028 * R, c.count, 1)),
            ),
          ]
        : []),
    ]),
  );
  return {
    els,
    anchors: {
      rootHairs: s([0.5, -0.5]),
      soilWater: s([0.585, 0.06]),
      soilGrains: s([0.2, -0.78]),
      rootWater: s([-0.3, HAIR]),
    },
  };
}

/** A lens on the page, a ring round what it shows and the two lines that touch both. */
function lens(
  key: string,
  of: Vec,
  ring: number,
  c: Vec,
  r: number,
  d: Drawing,
) {
  const far = Math.hypot(c[0] - of[0], c[1] - of[1]);
  const a = libm.atan2(c[1] - of[1], c[0] - of[0]);
  const b = libm.acos(clamp((ring - r) / far, -1, 1));
  const lines = [1, -1].map((side) => {
    const u: Vec = [libm.cos(a + side * b), libm.sin(a + side * b)];
    return stroked(
      [
        [of[0] + u[0] * ring, of[1] + u[1] * ring],
        [c[0] + u[0] * r, c[1] + u[1] * r],
      ],
      RIM,
      0.018,
    );
  });
  return {
    under: [
      ...lines,
      path(P.circle(of[0], of[1], ring), {
        fill: null,
        stroke: RIM,
        width: 0.026,
      }),
    ],
    over: [
      group({ at: c, key }, [
        group({ clip: P.circle(0, 0, r) }, d.els),
        path(P.circle(0, 0, r), { fill: null, stroke: RIM, width: 0.045 }),
      ]),
    ],
    anchors: Object.fromEntries(
      Object.entries(d.anchors).map(([name, [x, y]]) => [
        name,
        [c[0] + x, c[1] + y] as Vec,
      ]),
    ),
  };
}

type Box = readonly [number, number, number, number];

/** Where the lenses stand about a plant whose box is `box`: the leaf's and the root's on its right, the stem's on its left. */
function places(box: Box) {
  const tall = box[3] - box[1];
  const [leaf, stem, root] = [tall * 0.275, tall * 0.21, tall * 0.205];
  const gap = tall * 0.045;
  return {
    leaf: { r: leaf, at: [box[2] + gap + leaf, box[3] - leaf] as Vec },
    root: { r: root, at: [box[2] + gap + leaf, box[1] + root] as Vec },
    stem: {
      r: stem,
      at: [box[0] - gap - stem, box[1] + tall * 0.6] as Vec,
    },
  };
}

/** The box of a plant and its lenses. */
export function waterBox(box: Box): [number, number, number, number] {
  const p = places(box);
  const edge = 0.04;
  return [
    p.stem.at[0] - p.stem.r - edge,
    box[1] - edge,
    p.leaf.at[0] + p.leaf.r + edge,
    box[3] + edge,
  ];
}

/** The column drawn up the whole plant, and the three lenses on it. */
export function drawWater(
  way: Way,
  box: Box,
  c: Climb,
): { els: Element[]; anchors: Record<string, Vec> } {
  const p = places(box);
  const whole = [...way.root, ...way.stem, ...way.leaf];
  // Its arrowheads stand where the column runs, while it does.
  const heads: P.Subpath[] = [];
  const size = 0.085;
  const from = lengthOf(way.root);
  const up = lengthOf(way.stem);
  // A stem too short for two has one.
  for (const d of [
    from * 0.6,
    ...(up > 1.2 ? [from + up * 0.28, from + up * 0.78] : [from + up * 0.6]),
  ]) {
    const q = at(whole, d);
    const [cx, cy] = [libm.cos(q.a), libm.sin(q.a)];
    heads.push(
      ...lined(
        [
          [q.p[0] + cx * size, q.p[1] + cy * size],
          [q.p[0] - cx * size - cy * size, q.p[1] - cy * size + cx * size],
          [q.p[0] - cx * size + cy * size, q.p[1] - cy * size - cx * size],
        ],
        true,
      ),
    );
  }
  const ring = (box[3] - box[1]) * 0.02;
  const stem = at(way.stem, lengthOf(way.stem) * 0.5).p;
  const shown = [
    lens(
      "leafClose",
      way.leaf.at(-1)!,
      ring,
      p.leaf.at,
      p.leaf.r,
      leafLens(p.leaf.r, c),
    ),
    lens("stemClose", stem, ring, p.stem.at, p.stem.r, stemLens(p.stem.r, c)),
    lens(
      "rootClose",
      way.root[0]!,
      ring,
      p.root.at,
      p.root.r,
      rootLens(p.root.r, c),
    ),
  ];
  return {
    els: [
      group({ key: "water" }, [
        // A pale edge, so that it reads on soil, wood and leaf alike.
        stroked(whole, "#e8f4fc", 0.075),
        stroked(whole, WATER, 0.042),
        ...(c.open > 0.01
          ? [
              path(heads, {
                fill: WATER,
                stroke: "#e8f4fc",
                width: 0.016,
                join: "round",
                opacity: c.open,
              }),
            ]
          : []),
      ]),
      ...shown.flatMap((l) => l.under),
      ...shown.flatMap((l) => l.over),
    ],
    anchors: Object.assign({}, ...shown.map((l) => l.anchors)) as Record<
      string,
      Vec
    >,
  };
}

// ----- A stoma, face on -------------------------------------------------------------------

/** Half the length of a stoma's two guard cells drawn close, in units. */
const LONG = 1.25;
/** The window round it, half across. */
const WINDOW: Vec = [2.3, 1.9];

/**
 * A stoma seen from under the leaf: its two guard cells, held together
 * at their ends, and the pore between them. Full of water they bow
 * apart; slack, they lie together. Potassium goes in before the water
 * and out before it.
 */
export function drawStoma(
  color: string,
  open: number,
): { els: Element[]; pts: Vec[]; anchors: Record<string, Vec> } {
  const o = clamp(open);
  const skin = mix(color, WALL, 0.62);
  const edge = toned(skin, -0.34);
  const els: Element[] = [];
  const [W, H] = WINDOW;
  const frame: Vec[] = [
    [-W, -H],
    [W, -H],
    [W, H],
    [-W, H],
  ];
  // The epidermis, its cells fitted together like the pieces of a puzzle.
  const wavy = (from: Vec, to: Vec, seed: number): Vec[] => {
    const n = 7;
    const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
    const len = Math.hypot(dx, dy);
    return through(
      Array.from({ length: n + 1 }, (_, i): Vec => {
        const u = i / n;
        const sway =
          i === 0 || i === n
            ? 0
            : (i % 2 === 0 ? 1 : -1) * (0.13 + 0.07 * hashed(i, seed));
        return [
          from[0] + dx * u - (dy / len) * sway,
          from[1] + dy * u + (dx / len) * sway,
        ];
      }),
      5,
    );
  };
  const seams: Vec[][] = [
    wavy([0, 1.1], [0.35, 2.2], 1),
    wavy([0, -1.1], [-0.4, -2.2], 2),
    wavy([0.12, 0.35], [2.6, 1.0], 3),
    wavy([0.12, -0.5], [2.6, -0.9], 4),
    wavy([-0.12, 0.5], [-2.6, 0.75], 5),
    wavy([-0.12, -0.4], [-2.6, -1.15], 6),
  ];
  els.push(
    group({ key: "epidermis", clip: [-W, -H, W, H] }, [
      filled(frame, skin),
      path(
        seams.flatMap((l) => lined(l)),
        { fill: null, stroke: edge, width: 0.05, join: "round" },
      ),
    ]),
  );
  // Each guard cell about a line from end to end, bowed as it fills.
  const thick = lerp(0.36, 0.46, o);
  const gap = lerp(0.01, 0.3, o);
  const spine = (side: number, n = 24): Vec[] =>
    Array.from({ length: n + 1 }, (_, i): Vec => {
      const a = -90 + (i / n) * 180;
      const y = LONG * 0.9 * libm.sin(a * DEG);
      const k = libm.cos(a * DEG);
      return [side * (0.05 + (thick / 2 + gap - 0.05) * libm.pow(k, 0.8)), y];
    });
  const guard = (side: number, share = 1): Vec[] => {
    const line = spine(side);
    const n = line.length - 1;
    const left: Vec[] = [];
    const right: Vec[] = [];
    line.forEach((p, i) => {
      const [q, r] = [line[Math.max(0, i - 1)]!, line[Math.min(n, i + 1)]!];
      const l = Math.hypot(r[0] - q[0], r[1] - q[1]);
      const nx = -(r[1] - q[1]) / l;
      const ny = (r[0] - q[0]) / l;
      const u = i / n;
      const h =
        (thick / 2) *
        share *
        Math.sqrt(Math.max(0, 1 - libm.pow(2 * u - 1, 6)));
      left.push([p[0] + nx * h, p[1] + ny * h]);
      right.push([p[0] - nx * h, p[1] - ny * h]);
    });
    return [...left, ...right.reverse()];
  };
  // Dark through the pore: the air space inside the leaf.
  const lips = [...spine(1), ...spine(-1).reverse()];
  const inner: Element[] = [];
  if (gap > 0.02) {
    inner.push(filled(lips, "#2b3a22", { key: "pore" }));
  }
  const water: Vec[][] = [];
  const green: Vec[][] = [];
  for (const side of [1, -1]) {
    water.push(guard(side, lerp(0.34, 0.6, o)));
    const line = spine(side, 10);
    for (let i = 1; i <= 9; i++) {
      const p = line[i]!;
      const out = (i % 2 === 0 ? 1 : -1) * thick * 0.33;
      green.push(oval([p[0] + out, p[1]], 0.062, 0.05, 10, i));
    }
  }
  inner.push(
    group({ key: "guardCells" }, [
      path(
        [1, -1].flatMap((side) => lined(guard(side), true)),
        {
          fill: mix(color, "#a9cf74", 0.55),
          stroke: toned(color, -0.24),
          width: 0.035,
          join: "round",
        },
      ),
      path(
        water.flatMap((w) => lined(w, true)),
        { key: "cellWater", fill: WET, stroke: null },
      ),
      path(
        green.flatMap((g) => lined(g, true)),
        { key: "chloroplasts", fill: CHLOROPLAST, stroke: null },
      ),
    ]),
  );
  // The thicker wall on the side of the pore.
  inner.push(
    path(
      [1, -1].flatMap((side) => {
        const g = guard(side);
        const n = g.length / 2;
        return lined(
          (side > 0 ? g.slice(0, n) : g.slice(n).reverse()).slice(5, n - 5),
        );
      }),
      {
        fill: null,
        stroke: toned(color, -0.24),
        width: 0.075,
        cap: "round",
        join: "round",
      },
    ),
  );
  els.push(group({ key: "stomata" }, inner));
  // Potassium, in the cells beside while the pore is shut, in the guard
  // cells while it is open.
  const ions: Vec[] = [];
  for (const side of [1, -1]) {
    const line = spine(side, 12);
    for (let i = 0; i < 6; i++) {
      const home: Vec = [
        side * (0.95 + 0.5 * hashed(i, 7)),
        -0.85 + i * 0.34 + 0.1 * hashed(i, 8),
      ];
      const full = line[2 + Math.round(i * 1.6)]!;
      const to: Vec = [full[0] + side * 0.02, full[1]];
      ions.push([lerp(home[0], to[0], o), lerp(home[1], to[1], o)]);
    }
  }
  els.push(
    path(
      ions.flatMap((p) => P.circle(p[0], p[1], 0.05)),
      { key: "potassium", fill: POTASSIUM, stroke: "#ffffff", width: 0.014 },
    ),
  );
  return {
    els,
    pts: frame,
    anchors: {
      stomata: [0, LONG * 0.82],
      pore: [0, 0],
      guardCells: [spine(1)[7]![0] + thick * 0.3, spine(1)[7]![1]],
      epidermis: [-1.5, 0.05],
      potassium: ions[3]!,
    },
  };
}
