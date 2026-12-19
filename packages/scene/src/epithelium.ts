/**
 * Epithelium: a sheet of cells that lines a surface (notebooks/assets.md,
 * "the body's cells"), cut down through: one layer of tall cells, their
 * free side up, standing on their basement membrane.
 *
 * It is no form of Cell's, which draws one cell in its outline. What a
 * sheet is lies between its cells: the junctions that seal, hold and
 * join them, in their order from the free side down, and the membrane
 * all of them stand on. So the sheet is drawn at once, border by border.
 *
 * The cells' shape is to scale; microvilli are too few, and they, the
 * junctions and the basement membrane far too large.
 */

import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { hashed } from "./plant-geom.ts";
import {
  darker,
  dots,
  facets,
  inset,
  lighter,
  ribbon,
  roundOutline,
  soft,
  strokes,
} from "./cell-geom.ts";
import { lined, part, unnamed } from "./cell-draw.ts";
import { golgi, lysosomes, mitochondria, roughER } from "./cell-organelles.ts";
import { drawnKeys } from "./unseen.ts";

const PAINTED = [
  "membrane",
  "cytoplasm",
  "nuclei",
  "nucleolus",
  "golgi",
  "mitochondria",
  "roughER",
  "lysosomes",
  "microvilli",
  "glycocalyx",
  "tightJunctions",
  "adherensJunctions",
  "desmosomes",
  "gapJunctions",
  "keratin",
  "basementMembrane",
  "connectiveTissue",
] as const;
type Colors = Readonly<Record<(typeof PAINTED)[number], string>>;

export const PALETTE: Colors = {
  membrane: "#b8704f",
  cytoplasm: "#f6dcc2",
  nuclei: "#7c62b0",
  nucleolus: "#563c8e",
  golgi: "#d08a24",
  mitochondria: "#b9472f",
  roughER: "#3f74b0",
  lysosomes: "#7f9a35",
  microvilli: "#b8704f",
  glycocalyx: "#6aa79a",
  tightJunctions: "#c22f4e",
  adherensJunctions: "#d98a1f",
  desmosomes: "#2f7d55",
  gapJunctions: "#2f6fb0",
  keratin: "#5a9c78",
  basementMembrane: "#8a5aa0",
  connectiveTissue: "#efd9cd",
};

export const CELLS_LEAST = 2;
export const CELLS_MOST = 7;
export const MICROVILLI_MOST = 14;

export interface EpitheliumBuild {
  readonly cells: number;
  /** How many microvilli each cell bears in the section. */
  readonly microvilli: number;
  readonly seed: number;
  readonly colors: Colors;
  readonly outline?: string;
}

interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

// ----- The sheet's levels ------------------------------------------------------------------

/** The cells' free side and their base, and what is above and below. */
const TOP = 0.46;
const BASE = -0.62;
const TALL = 0.15;
const LOWEST = -0.92;
/** Half the room between two cells, where nothing joins them. */
const APART = 0.0145;
const SKIN = 0.013;

/** Where each junction is, from the free side down: its middle and half its height. */
const TIGHT = { y: 0.4, h: 0.032 };
const BELT = { y: 0.3, h: 0.036 };
const SPOTS = [
  { y: 0.155, h: 0.034 },
  { y: -0.33, h: 0.034 },
];
const CHANNELS = { y: -0.09, h: 0.05 };

/** Half the room between two cells at y: closed at the tight junction, near at the gap junction. */
const apart = (y: number): number => {
  const near = (j: { y: number; h: number }): number =>
    libm.exp(-((y - j.y) * (y - j.y)) / (2 * j.h * j.h));
  return (
    APART *
    (1 - 0.97 * Math.min(1, near(TIGHT) * 1.1)) *
    (1 - 0.55 * near(CHANNELS))
  );
};

/** A border between two cells, level by level: never quite straight. */
const lean = (b: EpitheliumBuild, i: number, y: number): number => {
  const w = 2 / b.cells;
  const x = -1 + i * w;
  return i === 0 || i === b.cells
    ? x
    : x +
        0.05 *
          w *
          libm.sin(4.2 * y + 6 * hashed(i, b.seed + 2)) *
          (y > 0.2 ? 0.5 : 1);
};

function cellLoop(b: EpitheliumBuild, i: number): Vec[] {
  const n = 44;
  const side = (k: number, sign: 1 | -1): Vec[] =>
    Array.from({ length: n + 1 }, (_, j): Vec => {
      const y = lerp(BASE, TOP, j / n);
      const end = k === 0 || k === b.cells;
      // Its corners are rounded.
      const low = Math.max(0, 1 - (y - BASE) / 0.05);
      const high = end ? Math.max(0, 1 - (TOP - y) / 0.05) : 0;
      return [
        lean(b, k, y) -
          sign * (end ? APART : apart(y)) -
          sign * 0.03 * (low * low + high * high),
        y,
      ];
    });
  return [...side(i + 1, 1), ...side(i, -1).toReversed()];
}

export function drawSheet(b: EpitheliumBuild): Drawing {
  const c = b.colors;
  const n = b.cells;
  const w = 2 / n;
  const each = Array.from({ length: n }, (_, i) => i);
  const borders = Array.from({ length: n - 1 }, (_, i) => i + 1);
  const loops = each.map((i) => cellLoop(b, i));
  const middle = (i: number, y: number): number =>
    (lean(b, i, y) + lean(b, i + 1, y)) / 2;
  /** Organelles are drawn to the breadth of the cell. */
  const k = Math.min(1, w / 0.4);

  // ----- The free side.
  const actin = mix(c.adherensJunctions, "#7a3b1e", 0.35);
  const fingers = each.flatMap((i) =>
    Array.from({ length: b.microvilli }, (_, j) => {
      const u = (j + 0.5) / b.microvilli;
      const x = lerp(lean(b, i, TOP) + 0.03, lean(b, i + 1, TOP) - 0.03, u);
      return { x, tip: TOP + TALL * (0.96 + 0.07 * hashed(j, i + 4)) };
    }),
  );
  const thick = Math.min(
    0.0125,
    (0.32 * (w - 0.06)) / Math.max(1, b.microvilli),
  );
  const finger = (f: { x: number; tip: number }, d: number): Vec[] =>
    ribbon(
      [
        [f.x, TOP - 0.02],
        [f.x, lerp(TOP, f.tip, 0.5)],
        [f.x, f.tip - thick],
      ],
      () => thick - d,
    );
  const fuzz = fingers.flatMap((f, j) =>
    [-0.9, -0.3, 0.3, 0.9].map((t, q): Vec[] => {
      const a = Math.PI / 2 - t;
      const from: Vec = [
        f.x + thick * libm.cos(a),
        f.tip - thick + thick * libm.sin(a),
      ];
      const far = 0.026 + 0.014 * hashed(q, j);
      return [
        from,
        [
          from[0] + far * 0.5 * libm.cos(a) + 0.003,
          from[1] + far * 0.5 * libm.sin(a),
        ],
        [from[0] + far * libm.cos(a * 0.8 + 0.3), from[1] + far * libm.sin(a)],
      ];
    }),
  );

  // ----- What is inside each cell.
  const nucleus = (i: number): { at: Vec; rx: number; ry: number } => {
    const y = -0.4 + 0.03 * (hashed(i, b.seed + 6) - 0.5);
    return { at: [middle(i, y), y], rx: 0.1 * k, ry: 0.15 };
  };
  const nuclei = (d: number): Vec[][] =>
    each.map((i) => {
      const q = nucleus(i);
      return roundOutline(q.rx - d, q.ry - d, 0.5, 28).map((p): Vec => [
        p[0] + q.at[0],
        p[1] + q.at[1],
      ]);
    });
  const spot = (i: number, dx: number, y: number): Vec => [
    middle(i, y) + dx * k,
    y,
  ];
  const engines = each.flatMap((i) =>
    (
      [
        [-0.085, 0.19, 1.5],
        [0.1, 0.035, 1.75],
        [-0.1, -0.135, 1.35],
      ] as const
    ).map(([dx, y, turn], j) => ({
      at: spot(i, dx, y + 0.03 * (hashed(i, j + 3) - 0.5)),
      turn: turn + 0.3 * (hashed(i, j + 8) - 0.5),
      size: 0.14 * Math.max(0.8, k),
      seed: 3 * i + j + 1,
    })),
  );
  const stacks = each.map((i) => ({
    at: spot(i, 0.012, -0.06 + 0.02 * hashed(i, 9)),
    turn: 0,
    size: 0.12 * k,
    seed: i + 2,
  }));
  const bags = each.map((i) => ({
    at: spot(i, 0.075, 0.2 + 0.04 * hashed(i, 11)),
    turn: 0,
    size: 0.05,
    seed: i + 1,
  }));
  const sheets = each.flatMap((i) =>
    [0, 1].map((j): Vec[] =>
      [-0.07, -0.035, 0, 0.035, 0.07].map((dx): Vec => {
        const p = spot(i, dx, -0.15 - 0.036 * j);
        return [p[0], p[1] - 4 * dx * dx];
      }),
    ),
  );

  // ----- The junctions, the same on every border.
  const at = (i: number, dx: number, y: number): Vec => [lean(b, i, y) + dx, y];
  const tight = borders.flatMap((i) =>
    [-1, -0.33, 0.33, 1].map((q): [number, number, number] => {
      const p = at(i, 0, TIGHT.y + q * TIGHT.h * 0.85);
      return [p[0], p[1], 0.0125];
    }),
  );
  const plaques = (
    j: { y: number; h: number },
    off: number,
    half: number,
  ): Vec[][] =>
    borders.flatMap((i) =>
      [-1, 1].map((s) =>
        ribbon(
          [-1, -0.5, 0, 0.5, 1].map((q) => at(i, s * off, j.y + q * j.h)),
          () => half,
        ),
      ),
    );
  const across = (
    j: { y: number; h: number },
    m: number,
    reach: number,
  ): Vec[][] =>
    borders.flatMap((i) =>
      Array.from({ length: m }, (_, q): Vec[] => {
        const y = j.y + lerp(-0.85, 0.85, q / (m - 1)) * j.h;
        return [at(i, -reach, y), at(i, 0, y), at(i, reach, y)];
      }),
    );
  const belts = borders.flatMap((i) =>
    [-1, 1].flatMap((s) =>
      [-0.6, 0, 0.6].map((q): Vec[] => {
        const y = BELT.y + q * BELT.h;
        return [
          at(i, s * 0.03, y),
          at(i, s * 0.058, y + 0.004),
          at(i, s * 0.085, y - 0.003),
        ];
      }),
    ),
  );
  /** Hairpins of keratin, hooked through a plaque and back into the cell. */
  const tuft = (from: Vec, way: number, long: number): Vec[][] =>
    [-0.75, 0, 0.75].map((q): Vec[] =>
      [0, 0.35, 0.7, 1].map((t): Vec => {
        const a = way + q * 0.75 * t;
        return [
          from[0] + long * t * libm.cos(a) + q * 0.018 * -libm.sin(way),
          from[1] + long * t * libm.sin(a) + q * 0.018 * libm.cos(way),
        ];
      }),
    );
  const spots = SPOTS.flatMap((j) =>
    borders.flatMap((i) => [
      ...tuft(at(i, 0.034, j.y), 0, 0.05),
      ...tuft(at(i, -0.034, j.y), Math.PI, 0.05),
    ]),
  );
  const connexons = borders.flatMap((i) =>
    [-0.75, -0.25, 0.25, 0.75].flatMap((q) => {
      const y = CHANNELS.y + q * CHANNELS.h;
      return [-0.0052, 0.0052].map((d): Vec[] => [
        at(i, -0.0245, y + d),
        at(i, 0, y + d * 0.75),
        at(i, 0.0245, y + d),
      ]);
    }),
  );
  const feet = each.flatMap((i) =>
    [-0.24, 0.24].map((q): Vec => [middle(i, BASE) + q * w, BASE]),
  );

  // ----- What they stand on.
  const layer = (y0: number, y1: number): Vec[] => [
    [-1, y1],
    [1, y1],
    [1, y0],
    [-1, y0],
  ];
  const lucid = BASE - 0.026;
  const dense = BASE - 0.06;
  const net = BASE - 0.1;
  const wave = (y: number, a: number, p: number): Vec[] =>
    Array.from({ length: 21 }, (_, i): Vec => {
      const x = lerp(-0.995, 0.995, i / 20);
      return [
        x,
        y + a * libm.sin(5 * x + p) + a * 0.4 * libm.sin(13 * x + 2 * p),
      ];
    });
  const hue = {
    line: c.mitochondria,
    fill: mix(c.mitochondria, "#ffc79a", 0.5),
    core: mix(c.mitochondria, "#fff0d8", 0.84),
  };
  return {
    els: [
      ...part("connectiveTissue", [
        facets([layer(LOWEST, net)], c.connectiveTissue),
        strokes(
          [
            wave(-0.775, 0.012, 1),
            wave(-0.825, 0.014, 2.6),
            wave(-0.875, 0.012, 4),
          ],
          darker(c.connectiveTissue, 0.12),
          0.013,
          { key: "collagen" },
        ),
      ]),
      ...part("basementMembrane", [
        facets(
          [layer(net, BASE + 0.01)],
          mix(c.basementMembrane, "#ffffff", 0.78),
        ),
        ...part("basalLamina", [
          facets(
            [layer(dense, lucid)],
            mix(c.basementMembrane, "#ffffff", 0.12),
          ),
        ]),
        ...part("reticularLamina", [
          facets([layer(net, dense)], mix(c.basementMembrane, "#ffffff", 0.55)),
          strokes(
            [
              wave((net + dense) / 2, 0.009, 0.4),
              wave((net + dense) / 2, 0.009, 3.4),
            ],
            c.basementMembrane,
            0.006,
          ),
        ]),
      ]),
      ...part(
        "microvilli",
        fingers.length === 0
          ? []
          : [
              soft(
                fingers.map((f) => finger(f, 0)),
                c.microvilli,
              ),
              soft(
                fingers.map((f) => finger(f, Math.min(0.0055, thick * 0.45))),
                lighter(c.cytoplasm, 0.02),
              ),
              // The core of each, of actin, run down into the terminal web.
              strokes(
                fingers.map((f): Vec[] => [
                  [f.x, f.tip - thick * 1.6],
                  [f.x, (f.tip + TOP) / 2],
                  [f.x, TOP],
                ]),
                actin,
                0.0055,
              ),
            ],
      ),
      ...part(
        "glycocalyx",
        fingers.length === 0 ? [] : [strokes(fuzz, c.glycocalyx, 0.0048)],
      ),
      ...part("membrane", [soft(loops, c.membrane, { key: "outside" })]),
      ...part("cytoplasm", [
        soft(
          loops.map((l) => inset(l, SKIN)),
          c.cytoplasm,
        ),
      ]),
      ...part(
        "terminalWeb",
        fingers.length === 0
          ? []
          : [
              // The roots of the microvilli in a net of actin.
              strokes(
                [
                  ...fingers.map((f): Vec[] => [
                    [f.x, TOP + 0.004],
                    [f.x, TOP - 0.024],
                    [f.x, TOP - 0.05],
                  ]),
                  ...each.flatMap((i) =>
                    [0.034, 0.05].map((d): Vec[] => [
                      [lean(b, i, TOP - d) + 0.034, TOP - d],
                      [middle(i, TOP - d), TOP - d - 0.004],
                      [lean(b, i + 1, TOP - d) - 0.034, TOP - d],
                    ]),
                  ),
                ],
                actin,
                0.0055,
              ),
            ],
      ),
      ...part(
        "roughER",
        roughER(
          sheets,
          {
            line: c.roughER,
            fill: mix(c.roughER, "#ffffff", 0.64),
            core: c.roughER,
          },
          "#33415f",
          0.0058,
        ).map((e) =>
          e.kind === "path" ? { ...e, width: (e.width ?? 0) * 0.5 } : e,
        ),
      ),
      ...part("nuclei", [
        soft(nuclei(0), c.nuclei),
        soft(nuclei(0.014), mix(c.nuclei, "#ffffff", 0.62)),
        dots(
          each.flatMap((i) => {
            const q = nucleus(i);
            return Array.from({ length: 12 }, (_, j) => {
              const a = j * 2.4 + i;
              const r = Math.sqrt(0.25 + 0.75 * hashed(j, i + 2));
              return [
                q.at[0] + (q.rx - 0.034) * r * libm.cos(a),
                q.at[1] + (q.ry - 0.034) * r * libm.sin(a),
                0.008 + 0.008 * hashed(j, i + 5),
              ] as const;
            });
          }),
          mix(c.nuclei, "#ffffff", 0.18),
          { key: "chromatin" },
        ),
        ...part("nucleolus", [
          dots(
            each.map((i) => {
              const q = nucleus(i);
              return [q.at[0] + 0.02, q.at[1] + 0.03, 0.03] as const;
            }),
            c.nucleolus,
          ),
        ]),
      ]),
      ...part(
        "golgi",
        golgi(stacks, 4, {
          line: darker(c.golgi, 0.1),
          fill: mix(c.golgi, "#fff3e2", 0.72),
          core: mix(c.golgi, "#fff3e2", 0.1),
        }),
      ),
      ...part("mitochondria", unnamed(mitochondria(engines, hue, 0.46))),
      ...part(
        "lysosomes",
        lysosomes(bags, {
          line: c.lysosomes,
          fill: mix(c.lysosomes, "#f4f7c8", 0.58),
          core: darker(c.lysosomes, 0.04),
        }),
      ),
      ...part("tightJunctions", [
        strokes(
          borders.map((i) => [
            at(i, 0, TIGHT.y - TIGHT.h),
            at(i, 0, TIGHT.y),
            at(i, 0, TIGHT.y + TIGHT.h),
          ]),
          darker(c.tightJunctions, 0.04),
          0.03,
        ),
        dots(tight, lighter(c.tightJunctions, 0.22)),
      ]),
      ...part("adherensJunctions", [
        strokes(belts, mix(c.adherensJunctions, "#ffffff", 0.15), 0.006, {
          key: "actin",
        }),
        strokes(
          across(BELT, 5, 0.02),
          lighter(c.adherensJunctions, 0.08),
          0.007,
        ),
        soft(plaques(BELT, 0.026, 0.009), c.adherensJunctions),
      ]),
      ...part("keratin", [
        strokes(
          [
            ...spots,
            ...feet.flatMap((f) =>
              tuft([f[0], f[1] + 0.034], Math.PI / 2, 0.055),
            ),
          ],
          c.keratin,
          0.0062,
        ),
      ]),
      ...part("desmosomes", [
        strokes(
          SPOTS.flatMap((j) => across(j, 4, 0.02)),
          lighter(c.desmosomes, 0.2),
          0.008,
        ),
        soft(
          SPOTS.flatMap((j) => plaques(j, 0.027, 0.0125)),
          c.desmosomes,
        ),
      ]),
      ...part("gapJunctions", [strokes(connexons, c.gapJunctions, 0.0075)]),
      ...part("hemidesmosomes", [
        strokes(
          feet.flatMap((f) =>
            [-0.5, 0, 0.5].map((q): Vec[] => [
              [f[0] + q * 0.04, f[1] + 0.008],
              [f[0] + q * 0.04, f[1] - 0.01],
              [f[0] + q * 0.04, f[1] - 0.032],
            ]),
          ),
          lighter(c.desmosomes, 0.2),
          0.007,
        ),
        soft(
          feet.map((f) =>
            ribbon(
              [
                [f[0] - 0.03, f[1] + 0.02],
                [f[0], f[1] + 0.02],
                [f[0] + 0.03, f[1] + 0.02],
              ],
              () => 0.0125,
            ),
          ),
          c.desmosomes,
        ),
      ]),
    ],
    anchors: {
      surface: [0, TOP + (b.microvilli > 0 ? TALL : 0)],
      base: [0, BASE],
      border: at(Math.ceil((n - 1) / 2), 0, 0.02),
    },
  };
}

/** What the line round it goes round. */
const SOLID = [
  "microvilli",
  "membrane",
  "basementMembrane",
  "connectiveTissue",
];

/** What an epithelium may be asked for and lacks here, in words. */
const NAMES: Readonly<Record<string, string>> = {
  microvilli: "microvilli",
  glycocalyx: "glycocalyx",
  terminalWeb: "terminal web",
};

const props = z.object({
  /** An epithelium by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  cells: z.number().default(5),
  microvilli: z.number().default(10),
  colors: z
    .strictObject(
      Object.fromEntries(
        PAINTED.map((k) => [k, z.string().optional()]),
      ) as Record<keyof Colors, z.ZodOptional<z.ZodString>>,
    )
    .prefault({}),
  seed: z.number().int().default(1),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): EpitheliumBuild {
  if (
    !Number.isInteger(p.cells) ||
    p.cells < CELLS_LEAST ||
    p.cells > CELLS_MOST
  ) {
    throw new RenderError(
      `"cells" counts the cells side by side, from ${CELLS_LEAST}, which share a border, to ${CELLS_MOST}, not ${p.cells}`,
      "cells",
    );
  }
  if (
    !Number.isInteger(p.microvilli) ||
    p.microvilli < 0 ||
    p.microvilli > MICROVILLI_MOST
  ) {
    throw new RenderError(
      `"microvilli" counts those each cell bears, from 0 to ${MICROVILLI_MOST}, not ${p.microvilli}`,
      "microvilli",
    );
  }
  return {
    cells: p.cells,
    microvilli: p.microvilli,
    seed: p.seed,
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    colors: {
      ...PALETTE,
      ...Object.fromEntries(
        Object.entries(p.colors).flatMap(([k, v]) =>
          v === undefined ? [] : [[k, named(v, {})]],
        ),
      ),
    },
  };
}

/** The build an epithelium's props make, for its tests. */
export const epitheliumBuild = (
  given: Record<string, unknown>,
): EpitheliumBuild => buildOf(props.parse(given));

export const Epithelium = component({
  describe: "A sheet of cells that lines a surface.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  render: (p: Props) => {
    const b = buildOf(p);
    return [
      group(
        { key: "sheet", trueColor: true, scaleWidth: true },
        lined(drawSheet(b).els, b.outline, SOLID, ["outside"]),
      ),
    ];
  },
  anchors: (p: Props) => drawSheet(buildOf(p)).anchors,
  absent: (p: Props) => {
    const here = drawnKeys(drawSheet(buildOf(p)).els);
    return Object.fromEntries(
      Object.keys(NAMES)
        .filter((k) => !here.has(k))
        .map((k) => [
          k,
          `these cells are drawn with no microvilli, so with no ${NAMES[k]}: give "microvilli": 10`,
        ]),
    );
  },
  bounds: (p: Props): readonly [number, number, number, number] => [
    -1.02,
    LOWEST - 0.02,
    1.02,
    TOP + (p.microvilli > 0 ? TALL + 0.07 : 0.02),
  ],
});
