/**
 * A collapsed lung, pneumothorax (notebooks/assets.md, "A collapsed
 * lung"): what holds a lung open and what lets it shrink, where the air
 * comes from, when it becomes an emergency, how it looks on an X-ray,
 * what is done, and the other thing people call by the same name.
 *
 * "shows" picks the picture, and "step" goes through it.
 *
 * `chestAt` is the one account of the chest: how far the breath is in,
 * how much air has leaked and how hard it presses give the spaces, the
 * lungs, the heart and the veins. The sizes written beside it are
 * measured from those shapes (`sizesOf`), so they can't differ.
 */

import { lined, part } from "./cell-draw.ts";
import { TAU, dots, facets, inside, ramp, strokes } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { through } from "./plant-geom.ts";
import { LUNG, SLANT, bareFilm, cutBy, inChest } from "./pneumonia.ts";
import { drawnKeys } from "./unseen.ts";

export const LUNG_VIEWS = [
  "leak",
  "causes",
  "tension",
  "film",
  "care",
  "other",
] as const;
export type LungView = (typeof LUNG_VIEWS)[number];
export const LAST: Readonly<Record<LungView, number>> = {
  leak: 6,
  causes: 2,
  tension: 3,
  film: 2,
  care: 2,
  other: 1,
};
export interface LungBuild {
  readonly shows: LungView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- What is measured --------------------------------------------------------------------------

/** How much of the space around a lung clears in a day with nothing drawn out, of 100 parts: 88 collapses in 57 people (Kelly 2006). */
export const CLEARS = { mean: 2.2, slow: 1.4, fast: 3 } as const;
/** The size the picture starts from, an example. */
export const STARTS = 30;
/** Of 100 people whose lung was open again within 8 weeks (Brown 2020). */
export const TRIAL = [
  { key: "watched", name: "watched first", open: 118, of: 125 },
  { key: "drained", name: "air drawn out at once", open: 129, of: 131 },
] as const;
/** Of 100 people, in how many it came back, by when: two groups that differ. */
export const AGAIN = [
  { key: "within1", n: 29, of: 13_548 },
  { key: "within5", n: 26, of: 170_929 },
] as const;
/** Of 100 people admitted to a hospital in England with one that came by itself, those with a lung disease (Hallifax 2018). */
export const WITH_DISEASE = 61;
/** Of 100 needle biopsies of a spot in the lung, those that let air in (Wiener 2011). */
export const AFTER_BIOPSY = 15;
/** How much of a chest's side is empty, of 100, by how wide the lung is on the film: the width cubed (Merck Manual). */
export const emptyAt = (width: number): number =>
  100 * (1 - width * width * width);
/** How wide the collapsed lung is on the film, of its side of the chest. */
export const FILM_WIDTH = 0.8;
/** What is left after `days`, clearing at `rate` a day. */
export const leftAt = (days: number, rate: number): number =>
  Math.max(0, STARTS - rate * days);

// ----- The chest ------------------------------------------------------------------------------------

/** When the hole opens in "leak", and when no more air comes. A count is one breath. */
export const OPENS = 2;
export const SETTLES = 4.6;
/** Where a lung hangs from its airway. */
const ROOT: Vec = [0.55, -0.1];
/** How small a lung is drawn when it has let go. */
const SHRUNK = 0.52;

/** What the chest is doing: the breath in, 0 to 1, the air leaked, 0 to 1, and how hard it presses, 0 to 1. */
export interface Now {
  readonly breath: number;
  readonly leaked: number;
  readonly pressed: number;
}
export interface Chest {
  /** The space each lung lies in, and each lung. The right lung is on the left. */
  readonly spaces: {
    readonly right: readonly Vec[];
    readonly left: readonly Vec[];
  };
  readonly lungs: {
    readonly right: readonly Vec[];
    readonly left: readonly Vec[];
  };
  /** How far the middle of the chest is pushed over. */
  readonly shift: number;
  /** How wide the big veins are, of 1. */
  readonly veins: number;
}
const grown = ([x, y]: Vec, b: number): Vec => [
  x * (1 + 0.045 * b),
  y - 0.2 * b * clamp((0.4 - y) / 2.6),
];
export function chestAt({ breath, leaked, pressed }: Now): Chest {
  const shift = 0.62 * pressed;
  // The side with the air is pushed wider, and the other gives way to it.
  const inner = (x: number): number => clamp((1.5 - x) / 1.2);
  const spaceR = LUNG.map((p): Vec => {
    const [x, y] = grown(p, breath * (1 - 0.6 * leaked) + 0.9 * pressed);
    return [
      -(x * 1.045 - 0.03 - (0.1 + shift) * inner(p[0])),
      y * 1.035 - 0.02,
    ];
  });
  const spaceL = LUNG.map((p): Vec => {
    const [x, y] = grown(p, breath);
    return [x * 1.045 - 0.03 + (shift - 0.1) * inner(p[0]), y * 1.035 - 0.02];
  });
  const r = lerp(0.985, lerp(SHRUNK, 0.36, pressed), leaked);
  const right = LUNG.map((p): Vec => {
    const [x, y] = grown(p, breath * (1 - leaked));
    return [
      -(ROOT[0] + (x - ROOT[0]) * r - shift * inner(ROOT[0]) * leaked),
      ROOT[1] + (y - ROOT[1]) * r,
    ];
  });
  const left = LUNG.map((p): Vec => {
    const [x, y] = grown(p, breath);
    return [
      ROOT[0] + (x - ROOT[0]) * 0.985 + shift * inner(p[0]),
      ROOT[1] + (y - ROOT[1]) * 0.985,
    ];
  });
  return {
    spaces: { right: spaceR, left: spaceL },
    lungs: { right, left },
    shift,
    veins: 1 - 0.72 * pressed,
  };
}
export const areaOf = (l: readonly Vec[]): number =>
  Math.abs(
    l.reduce((n, [x, y], i) => {
      const [u, v] = l[(i + 1) % l.length]!;
      return n + x * v - u * y;
    }, 0),
  ) / 2;
const USUAL = areaOf(chestAt({ breath: 0, leaked: 0, pressed: 0 }).lungs.right);
export interface Sizes {
  readonly right: number;
  readonly left: number;
  readonly around: number;
}
/** How large each lung is as drawn, and the air around the right one, of 100 for a lung at rest. */
export function sizesOf(c: Chest): Sizes {
  const of = (n: number): number => (100 * n) / USUAL;
  return {
    right: of(areaOf(c.lungs.right)),
    left: of(areaOf(c.lungs.left)),
    around: of(areaOf(c.spaces.right) - areaOf(c.lungs.right)),
  };
}
/** How far in a breath is at `t`. */
export const breathAt = (t: number): number => 0.5 - 0.5 * libm.cos(TAU * t);
/** The chest of "leak" at `t`: whole, and from `OPENS` on letting air in. */
export const leakAt = (t: number): Now => ({
  breath: breathAt(t),
  leaked: ramp(t, OPENS, SETTLES),
  pressed: 0,
});
/** The chest of "tension": let go already, and then pressed harder. */
export const pressAt = (step: number): Now => ({
  breath: 0,
  leaked: 1,
  pressed: ramp(step, 1, 3),
});

// ----- Colors and words -------------------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  plea: "#e0455a",
  card: "#f3f1ec",
  cardRim: "#d8d4ca",
  wall: "#e6c2ad",
  wallEdge: "#b58d74",
  bone: "#fbf4e0",
  boneEdge: "#a08a5c",
  lung: "#e79a92",
  lungEdge: "#b45f5b",
  sac: "#f7d5cd",
  space: "#cfe6f6",
  spaceEdge: "#5b9cc6",
  bead: "#2f7fb5",
  airway: "#c48f7d",
  heart: "#b8434c",
  vein: "#5a6fae",
  pull: "#8d3f8f",
  pullSaid: "#b465b6",
  denseSaid: "#c9586b",
  dense: "#8e3b4a",
  plug: "#b9a13c",
  usual: "#1c8f86",
  collapsed: "#d1483f",
  not: "#9aa3ad",
  watched: "#2f7fb5",
  drained: "#8a63b8",
  filmLung: "#30353d",
  mark: "#7f868f",
  edge: "#eef1f5",
  tool: "#5d6a78",
} as const;
const BEHIND = { container: false } as const;
type Side = "left" | "center" | "right";
type Box = readonly [x0: number, y0: number, x1: number, y1: number];

const titles = (title: string, line: string): Element[] => [
  word("title", title, [-7.45, 3.85], 0.42, "left"),
  word("subtitle", line, [-7.45, 3.37], 0.29, "left"),
];
/** Lines of words, one under another. */
const small = (
  key: string,
  says: readonly string[],
  [x, y]: Vec,
  align: Side = "left",
  color: string = HUE.said,
  size = 0.25,
): Element[] =>
  says.map((s, i) =>
    word(`${key}${i}`, s, [x, y - i * size * 1.38], size, align, color),
  );
const HELP =
  "Severe chest pain or trouble breathing? Call the emergency number at once.";
const getHelp = (): Element =>
  word("getHelp", HELP, [-7.45, -3.31], 0.29, "left", HUE.plea);
const saidAt = (step: number): number => Math.ceil(step - 1e-6);
/** How plain something is that comes with step `n`. */
const comes = (step: number, n: number): number =>
  n === 0 ? 1 : ramp(step, n - 0.6, n - 0.1);
/** How plain something is that is there only at step `n`. */
const turn = (step: number, n: number): number =>
  (n === 0 ? 1 : ramp(step, n - 0.6, n - 0.15)) *
  (1 - ramp(step, n + 0.05, n + 0.42));
const bar = (
  key: string,
  [x0, y0, x1, y1]: Box,
  fill: string,
  extra: Record<string, unknown> = {},
): Element => facets([box(x0, y0, x1, y1)], fill, { key, ...extra });
const paper = ([x0, y0, x1, y1]: Box): Element[] => [
  bar("paper", [x0, y0, x1, y1], HUE.card, BEHIND),
  lines([[...box(x0, y0, x1, y1), [x0, y0]]], 0.03, {
    key: "paperRim",
    stroke: HUE.cardRim,
  }),
];
/** A name and the thin line from it to what it names. */
const pointed = (
  key: string,
  s: string,
  at: Vec,
  align: Side,
  from: Vec,
  to: Vec,
  color: string = HUE.said,
): Element[] => [
  word(key, s, at, 0.25, align, color),
  lines([[from, to]], 0.02, { key: `${key}Lead`, stroke: "#64727e" }),
];
const arrow = (
  key: string,
  line: readonly Vec[],
  stroke: string,
  width = 0.07,
): Element => {
  const [a, b] = [line.at(-2)!, line.at(-1)!];
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const head = 0.1 + width * 1.3;
  const [u, v] = [((b[0] - a[0]) / d) * head, ((b[1] - a[1]) / d) * head];
  return lines(
    [
      line,
      [
        [b[0] - u - v * 0.75, b[1] - v + u * 0.75],
        b,
        [b[0] - u + v * 0.75, b[1] - v - u * 0.75],
      ],
    ],
    width,
    { key, stroke },
  );
};

// ----- The chest, drawn ------------------------------------------------------------------------------------

interface Place {
  readonly at: Vec;
  readonly k: number;
}
const on =
  ({ at, k }: Place) =>
  ([x, y]: Vec): Vec => [at[0] + x * k, at[1] + y * k];
const rim = (
  key: string,
  loop: readonly Vec[],
  stroke: string,
  width: number,
) =>
  path(P.polyline(loop, true), {
    key,
    fill: null,
    stroke,
    width,
    join: "round",
  });
const WALL: readonly Vec[] = through(
  [
    [0, 2.72],
    [0.75, 2.75],
    [1.5, 2.6],
    [2.35, 1.95],
    [2.85, 0.7],
    [3.12, -0.8],
    [3.25, -2.3],
    [3.12, -3.05],
    [1.6, -2.95],
    [0, -2.9],
    [-1.6, -2.95],
    [-3.12, -3.05],
    [-3.25, -2.3],
    [-3.12, -0.8],
    [-2.85, 0.7],
    [-2.35, 1.95],
    [-1.5, 2.6],
    [-0.75, 2.75],
  ],
  5,
  true,
);
const HEART: readonly Vec[] = through(
  [
    [-0.3, 0.45],
    [0.32, 0.5],
    [0.72, 0.05],
    [1.02, -0.8],
    [1.02, -1.5],
    [0.62, -1.82],
    [-0.12, -1.78],
    [-0.45, -1.2],
    [-0.42, -0.35],
  ],
  6,
  true,
);
/** Where air beads may lie in the space, in a loose, even scatter. */
const SCATTER: readonly Vec[] = Array.from({ length: 24 * 26 }, (_, i): Vec => {
  const [c, r] = [i % 24, Math.floor(i / 24)];
  return [
    -3.6 + c * 0.24 + (r % 2) * 0.12 + 0.045 * libm.sin(i * 2.4),
    -3.1 + r * 0.22 + 0.045 * libm.cos(i * 3.7),
  ];
});
const beadsIn = (c: Chest): Vec[] =>
  SCATTER.filter((p) => {
    const near = [
      [0.075, 0],
      [-0.075, 0],
      [0, 0.075],
      [0, -0.075],
    ] as const;
    return near.every(([u, v]) => {
      const q: Vec = [p[0] + u, p[1] + v];
      return inside(c.spaces.right, q) && !inside(c.lungs.right, q);
    });
  });
/** Where the hole is on the right lung: near its top. */
export const HOLE = LUNG.reduce(
  (best, p, i) =>
    Math.hypot(p[0] - 1.95, p[1] - 1.45) <
    Math.hypot(LUNG[best]![0] - 1.95, LUNG[best]![1] - 1.45)
      ? i
      : best,
  0,
);
/** The chest from the front, cut open: the right lung on the left. */
function chest(place: Place, c: Chest, hole: boolean): Element[] {
  const to = on(place);
  const k = place.k;
  const s = c.shift;
  const all = (l: readonly Vec[]): Vec[] => l.map(to);
  const w = 0.17 * c.veins;
  const ribs = [1.35, 0.55, -0.25, -1.05, -1.85].flatMap((y, i) =>
    ([-1, 1] as const).map((d): Vec => [
      d * [2.62, 2.8, 2.92, 3.02, 3.08][i]!,
      y,
    ]),
  );
  return [
    group({ key: "chestWall" }, [
      facets([all(WALL)], HUE.wall, { key: "body" }),
      rim("edge", all(WALL), HUE.wallEdge, 0.035),
      dots(
        ribs.map((p) => [...to(p), 0.115 * k] as const),
        HUE.bone,
        { key: "ribs", ...BEHIND },
      ),
    ]),
    group({ key: "space" }, [
      facets([all(c.spaces.right), all(c.spaces.left)], HUE.space, {
        key: "room",
        ...BEHIND,
      }),
      rim("edge", all(c.spaces.right), HUE.spaceEdge, 0.022),
      rim("edgeToo", all(c.spaces.left), HUE.spaceEdge, 0.022),
    ]),
    group({ key: "bigVeins" }, [
      facets(
        [
          all(box(-0.3 + s - w, 0.2, -0.3 + s + w, 2.2)),
          all(box(-0.22 + s - w, -2.75, -0.22 + s + w, -1.2)),
        ],
        HUE.vein,
        { key: "tubes", ...BEHIND },
      ),
    ]),
    group({ key: "windpipe" }, [
      facets(
        [
          all([
            [-0.14 + s * 0.25, 3.0],
            [0.14 + s * 0.25, 3.0],
            [0.14 + s * 0.8, 1.05],
            [0.8 + s, 0.42],
            [0.68 + s, 0.16],
            [0 + s * 0.9, 0.76],
            [-0.68 + s, 0.16],
            [-0.8 + s, 0.42],
            [-0.14 + s * 0.8, 1.05],
          ] satisfies Vec[]),
        ],
        HUE.airway,
        { key: "tube", ...BEHIND },
      ),
    ]),
    ...(["left", "right"] as const).map((side) =>
      group({ key: `${side}Lung` }, [
        facets([all(c.lungs[side])], HUE.lung, { key: "body" }),
        rim("edge", all(c.lungs[side]), HUE.lungEdge, 0.03),
      ]),
    ),
    group({ key: "heart" }, [
      facets([all(HEART.map(([x, y]): Vec => [x + s, y]))], HUE.heart, {
        key: "muscle",
        ...BEHIND,
      }),
    ]),
    ...part(
      "airAround",
      hole
        ? [
            dots(
              beadsIn(c).map((p) => [...to(p), 0.045 * k] as const),
              HUE.bead,
              { key: "beads", ...BEHIND },
            ),
          ]
        : [],
    ),
    ...part(
      "hole",
      hole
        ? [
            dots([[...to(c.lungs.right[HOLE]!), 0.1 * k]], INK, {
              key: "gap",
              ...BEHIND,
            }),
          ]
        : [],
    ),
  ];
}

// ----- "leak" -----------------------------------------------------------------------------------------------

const MAIN: Place = { at: [-4.85, 0.05], k: 0.8 };
const CLOSE: Box = [-1.75, -1.35, 2.35, 1.95];
const ROWS = [
  { key: "right", name: "the right lung", hue: HUE.collapsed },
  { key: "around", name: "the space around it", hue: HUE.bead },
  { key: "left", name: "the left lung", hue: HUE.usual },
] as const;
export const ROW = { x: 3.05, per: 0.026 } as const;
/** The wall, the space and the lung, close up: the space as wide as the leak has made it. */
function closeUp(leaked: number, t: number): Element[] {
  const [x0, y0, x1, y1] = CLOSE;
  const wall = x0 + 0.95;
  const lung = wall + lerp(0.16, 2.05, leaked);
  const cells: (readonly [number, number, number])[] = [];
  const r = lerp(0.235, 0.17, leaked);
  for (let i = 0; i < 9; i++) {
    for (let j = 0; j < 12; j++) {
      const x = lung + 0.34 + i * r * 2.15 + (j % 2) * r * 1.07;
      const y = y0 + 0.28 + j * r * 1.9;
      const byHole = i === 0 && Math.abs(y - 0.3) < 0.24 && t >= OPENS;
      if (x + r < x1 - 0.04 && y + r < y1 - 0.04 && !byHole) {
        cells.push([x, y, r]);
      }
    }
  }
  const open = t >= OPENS;
  const pulls = 1 - leaked;
  return [
    group({ key: "closeUp" }, [
      bar("room", [wall, y0, x1, y1], HUE.space, BEHIND),
      bar("body", [x0, y0, wall, y1], HUE.wall),
      facets(
        [
          box(x0 + 0.24, y0 + 0.35, x0 + 0.62, y0 + 1.0),
          box(x0 + 0.24, y1 - 1.0, x0 + 0.62, y1 - 0.35),
        ],
        HUE.bone,
        { key: "ribs", ...BEHIND },
      ),
      bar("tissue", [lung, y0, x1, y1], HUE.lung, BEHIND),
      dots(cells, HUE.sac, { key: "sacs", ...BEHIND }),
      lines(
        [
          [
            [wall, y0],
            [wall, y1],
          ],
        ],
        0.06,
        { key: "outerLining", stroke: HUE.wallEdge },
      ),
      lines(
        open
          ? [
              [
                [lung, y0],
                [lung, 0.14],
              ],
              [
                [lung, 0.46],
                [lung, y1],
              ],
            ]
          : [
              [
                [lung, y0],
                [lung, y1],
              ],
            ],
        0.06,
        { key: "innerLining", stroke: HUE.lungEdge },
      ),
      ...part(
        "leaking",
        open && leaked < 0.995
          ? [
              dots(
                [0, 1, 2, 3, 4].map((i) => {
                  const u = (t * 1.7 + i / 5) % 1;
                  const x = lerp(
                    lung + 0.5,
                    Math.max(wall + 0.1, lung - 1.1),
                    u,
                  );
                  return [x, 0.3 + 0.07 * libm.sin(i * 2.1), 0.05] as const;
                }),
                HUE.bead,
                { key: "beads", ...BEHIND },
              ),
            ]
          : [],
      ),
      rim("frame", box(x0, y0, x1, y1), HUE.cardRim, 0.04),
    ]),
    ...part(
      "pulls",
      [
        arrow(
          "out",
          [
            [wall - 0.12, 0.3],
            [x0 + 0.12, 0.3],
          ],
          HUE.pull,
          0.09,
        ),
        arrow(
          "in",
          [
            [lung + 0.25, 1.05],
            [lung + 1.15, 1.05],
          ],
          HUE.pull,
          0.09,
        ),
      ],
      pulls,
    ),
  ];
}
const LEAK_SAID = [
  "A lung is stretchy and would shrink. The chest would spring out. The thin space between keeps them together.",
  "Air gets into that space through a hole in the lung, and nothing holds the lung out anymore.",
  "The lung has shrunk on its own stretch. The chest still moves, and this lung hardly follows.",
] as const;
function leak({ step: t }: LungBuild): Element[] {
  const now = leakAt(t);
  const c = chestAt(now);
  const sizes = sizesOf(c);
  const open = t >= OPENS;
  const said = !open ? 0 : now.leaked < 1 ? 1 : 2;
  return [
    ...chest(MAIN, c, open),
    word("rightName", "right lung", [-7.45, 2.75], 0.25, "left"),
    word("leftName", "left lung", [-2.2, 2.75], 0.25, "right"),
    ...closeUp(now.leaked, t),
    word("wallName", "chest wall", [-1.75, 2.12], 0.25, "left"),
    word(
      "spaceName",
      open ? "air in the space" : "thin space, a little fluid",
      [-0.6, 2.42],
      0.25,
      "left",
      open ? HUE.bead : HUE.said,
    ),
    word("lungName", "lung", [2.35, 2.12], 0.25, "right"),
    ...(open
      ? []
      : small(
          "pullsName",
          [
            "Each pulls its own way, so the pressure",
            "in the space is lower than outside.",
          ],
          [-1.75, -1.68],
          "left",
          HUE.pullSaid,
        )),
    group({ key: "sizes" }, [
      word("name", "How large, as drawn", [ROW.x, 2.12], 0.29, "left"),
      ...ROWS.flatMap((r, i) => {
        const y = 1.35 - i * 1.0;
        const n = sizes[r.key];
        return [
          word(`${r.key}Name`, r.name, [ROW.x, y + 0.34], 0.25, "left"),
          bar(r.key, [ROW.x, y - 0.2, ROW.x + n * ROW.per, y + 0.14], r.hue),
          word(
            `${r.key}N`,
            `${Math.round(n)}`,
            [ROW.x + n * ROW.per + 0.12, y - 0.08],
            0.27,
            "left",
          ),
        ];
      }),
      ...small(
        "hundred",
        [
          "100 is a lung at rest. The thin space",
          "is drawn wider than it is, and how",
          "far a lung shrinks differs.",
        ],
        [ROW.x, -1.42],
      ),
    ]),
    ...small(
      "note",
      [
        "Its name is pneumothorax. Part of a lung can also be airless with no air around it (atelectasis), often called collapsed too.",
      ],
      [-7.45, -2.87],
    ),
    ...titles("What a collapsed lung is", LEAK_SAID[said]),
    getHelp(),
  ];
}

// ----- "causes" -----------------------------------------------------------------------------------------------

const CARD = { x: -7.45, w: 4.8, apart: 5.05, y0: -2.95, y1: 2.85 } as const;
const cardAt = (i: number): Box => [
  CARD.x + i * CARD.apart,
  CARD.y0,
  CARD.x + i * CARD.apart + CARD.w,
  CARD.y1,
];
const CARDS = [
  {
    key: "blister",
    name: "A blister on the lung breaks",
    says: [
      "A small air blister breaks, most",
      "often near the top, as in some tall,",
      "thin young people with no lung",
      "disease. Smoking and lung disease",
      `raise the odds: ${WITH_DISEASE} of 100 people in`,
      "the hospital with a collapse that",
      "came by itself had a lung disease",
      "(England, Hallifax 2018).",
    ],
  },
  {
    key: "wound",
    name: "An injury",
    says: [
      "A broken rib can tear the lung, and",
      "a stab or a shot can let air in from",
      "outside. It can happen with the skin",
      "unbroken too.",
    ],
  },
  {
    key: "procedure",
    name: "A medical procedure",
    says: [
      "A needle near the lung can do it, or",
      "a breathing machine that pushes air",
      `in. It followed ${AFTER_BIOPSY} of 100 needle`,
      "samples of a spot in the lung (US",
      "adults in four states in 2006,",
      "Wiener 2011).",
    ],
  },
] as const;
/** The edge of a lung under the chest wall, with what lets the air in. */
function cardArt(i: number, [x0, , x1, y1]: Box): Element[] {
  const [a, b] = [x0 + 0.25, x1 - 0.25];
  const [top, wallY, low] = [y1 - 0.75, y1 - 1.35, y1 - 2.75];
  const mid = (a + b) / 2;
  const dip = i === 0 ? 0.2 : 0.42;
  const edge = Array.from({ length: 41 }, (_, j): Vec => {
    const x = lerp(a, b, j / 40);
    const u = clamp(1 - Math.abs(x - mid) / 1.7);
    return [x, wallY - 0.12 - dip * u * u * (3 - 2 * u)];
  });
  const at = (x: number): number =>
    edge.reduce((n, p) => (Math.abs(p[0] - x) < Math.abs(n[0] - x) ? p : n))[1];
  const drops = (n: number, x: number, y: number, wide: number): Element =>
    dots(
      Array.from(
        { length: n },
        (_, j) =>
          [
            x + wide * libm.sin(j * 2.4) * (0.35 + (0.65 * ((j * 7) % n)) / n),
            y + 0.06 * libm.cos(j * 1.9),
            0.042,
          ] as const,
      ),
      HUE.bead,
      { key: "air", ...BEHIND },
    );
  return [
    bar("space", [a, low, b, wallY], HUE.space, BEHIND),
    facets([[...edge, [b, low], [a, low]]], HUE.lung, {
      key: "tissue",
      ...BEHIND,
    }),
    lines([edge], 0.04, { key: "lining", stroke: HUE.lungEdge }),
    bar("skin", [a, wallY, b, top], HUE.wall, BEHIND),
    ...(i === 0
      ? [
          dots(
            [
              [mid, at(mid) + 0.02, 0.2],
              [mid - 0.42, at(mid - 0.42) - 0.02, 0.12],
              [mid + 0.4, at(mid + 0.4) - 0.02, 0.14],
            ],
            HUE.sac,
            { key: "blisters", ...BEHIND },
          ),
          lines(
            [
              [
                [mid - 0.2, at(mid) + 0.04],
                [mid - 0.13, at(mid) + 0.18],
              ],
              [
                [mid + 0.13, at(mid) + 0.18],
                [mid + 0.2, at(mid) + 0.04],
              ],
            ],
            0.045,
            { key: "torn", stroke: HUE.lungEdge },
          ),
          drops(7, mid, wallY - 0.1, 0.75),
        ]
      : i === 1
        ? [
            facets(
              [
                [
                  [a + 0.1, wallY + 0.2],
                  [mid - 0.1, wallY + 0.2],
                  [mid + 0.24, wallY - 0.62],
                  [mid + 0.02, wallY - 0.5],
                  [mid - 0.3, wallY + 0.42],
                  [a + 0.1, wallY + 0.42],
                ],
                box(mid + 0.35, wallY + 0.2, b - 0.1, wallY + 0.42),
              ],
              HUE.bone,
              { key: "rib", ...BEHIND },
            ),
            drops(9, mid + 0.1, wallY - 0.2, 0.95),
          ]
        : [
            facets(
              [
                [
                  [mid - 0.035, top + 0.1],
                  [mid + 0.035, top + 0.1],
                  [mid + 0.035, wallY - 0.75],
                  [mid, wallY - 0.88],
                  [mid - 0.035, wallY - 0.75],
                ],
                box(mid - 0.16, top - 0.06, mid + 0.16, top + 0.18),
              ],
              HUE.tool,
              { key: "needle", ...BEHIND },
            ),
            drops(9, mid, wallY - 0.2, 0.95),
          ]),
  ];
}
function causes({ step }: LungBuild): Element[] {
  return [
    ...CARDS.map((c, i) => {
      const at = cardAt(i);
      return group({ key: c.key }, [
        ...paper(at),
        word("name", c.name, [at[0] + 0.25, at[3] - 0.42], 0.31, "left", INK),
        // The words never wait for a step: only the picture does.
        ...part("art", cardArt(i, at), lerp(0.3, 1, clamp(step - i + 1))),
        ...small("says", c.says, [at[0] + 0.25, -0.3], "left", INK),
      ]);
    }),
    ...titles(
      "Where the air comes from",
      "From the lung, or from outside. The two counts here are of different people, and can't be compared.",
    ),
    getHelp(),
  ];
}

// ----- "tension" --------------------------------------------------------------------------------------------------

const PRESSED: Place = { at: [-4.75, 0.05], k: 0.8 };
const FLAPS = { x: -1.6, w: 3.5, y: [1.05, -1.35] } as const;
const TENSION_SAID = [
  "Most often a little air gets in, and then no more: the hole closes, or the pressures even out.",
  "Sometimes the tear works like a flap. Air comes in with each breath and can't get out again.",
  "With every breath the pressure climbs, and it pushes on everything in the chest.",
  "The heart and the big veins are pressed, and less blood gets back to the heart. This is an emergency.",
] as const;
/** The lung's edge with a flap in it: open as air is drawn in, shut as it would leave. */
function flap(key: string, y: number, opens: boolean): Element {
  const { x, w } = FLAPS;
  const edge = y + 0.55;
  const mid = x + w * 0.5;
  return group({ key }, [
    bar("room", [x, edge, x + w, y + 1.35], HUE.space, BEHIND),
    bar("body", [x, y - 0.35, x + w, edge], HUE.lung),
    lines(
      [
        [
          [x, edge],
          [mid - 0.3, edge],
        ],
        [
          [mid + 0.3, edge],
          [x + w, edge],
        ],
        opens
          ? [
              [mid - 0.3, edge],
              [mid + 0.02, edge + 0.42],
            ]
          : [
              [mid - 0.3, edge],
              [mid + 0.3, edge],
            ],
      ],
      0.07,
      { key: "lining", stroke: HUE.lungEdge },
    ),
    arrow(
      "air",
      opens
        ? [
            [mid + 0.12, y - 0.15],
            [mid + 0.18, y + 1.12],
          ]
        : [
            [mid + 0.05, y + 1.2],
            [mid + 0.05, edge + 0.14],
          ],
      HUE.bead,
      0.08,
    ),
  ]);
}
export const METERS = [
  { key: "pressure", name: "pressure in the space", hue: HUE.bead },
  { key: "veinWidth", name: "width of the big veins", hue: HUE.vein },
  { key: "bloodBack", name: "blood back to the heart", hue: HUE.heart },
] as const;
/** The meters of "tension", 0 to 1: the veins' as wide as they are drawn. */
export const metersAt = (step: number): Readonly<Record<string, number>> => {
  const now = pressAt(step);
  const { veins } = chestAt(now);
  return {
    pressure: lerp(0.2, 1, now.pressed),
    veinWidth: veins,
    bloodBack: lerp(1, 0.25, now.pressed),
  };
};
function tension({ step }: LungBuild): Element[] {
  const c = chestAt(pressAt(step));
  const meters = metersAt(step);
  const to = on(PRESSED);
  const p = pressAt(step).pressed;
  return [
    ...chest(PRESSED, c, true),
    ...part(
      "pushes",
      [
        arrow("one", [to([-1.55, 0.95]), to([-0.95, 0.75])], HUE.pull, 0.09),
        arrow("two", [to([-1.55, -1.35]), to([-0.95, -1.2])], HUE.pull, 0.09),
      ],
      p,
    ),
    ...part(
      "flaps",
      [
        flap("breathIn", FLAPS.y[0], true),
        ...small("inSaid", ["breathing in: the flap opens"], [FLAPS.x, 2.62]),
        flap("breathOut", FLAPS.y[1], false),
        ...small("outSaid", ["breathing out: it shuts"], [FLAPS.x, 0.2]),
      ],
      comes(step, 1),
    ),
    group({ key: "meters" }, [
      ...METERS.flatMap((m, i) => {
        const y = 1.95 - i * 1.0;
        const n = meters[m.key]!;
        return [
          word(`${m.key}Name`, m.name, [2.75, y + 0.34], 0.25, "left"),
          bar(
            `${m.key}Whole`,
            [2.75, y - 0.2, 6.75, y + 0.14],
            "#d7dce2",
            BEHIND,
          ),
          bar(m.key, [2.75, y - 0.2, 2.75 + 4 * n, y + 0.14], m.hue),
        ];
      }),
      ...small(
        "example",
        ["How much is an example, not measured."],
        [2.75, -0.62],
      ),
    ]),
    ...part(
      "tensionSaid",
      small(
        "said",
        [
          "Blood pressure can then fall dangerously",
          "low (shock), in minutes. Doctors let the",
          "air out at once, without waiting for an",
          "X-ray. It happens most to people on a",
          "breathing machine or with a chest injury.",
        ],
        [2.75, -1.12],
      ),
      comes(step, 3),
    ),
    ...small(
      "note",
      [
        "Tension pneumothorax (Merck Manual; National Heart, Lung, and Blood Institute). Usually the air stops before this.",
      ],
      [-7.45, -2.87],
    ),
    ...titles("When it becomes an emergency", TENSION_SAID[saidAt(step)]!),
    getHelp(),
  ];
}

// ----- "film" ------------------------------------------------------------------------------------------------------------

export const FILM_X = { usual: -5.15, collapsed: -0.35 } as const;
/** A lung's vessels, seen as fine pale lines that fork out from its root. */
const MARKINGS: readonly (readonly Vec[])[] = [
  [1.15, 1.75, 2.0],
  [1.75, 1.35, 1.35],
  [2.0, 0.55, 0.65],
  [2.2, -0.35, -0.15],
  [2.3, -1.2, -0.75],
  [2.1, -1.95, -1.35],
  [1.2, -1.55, -1.1],
].flatMap(([x, y, m]) => {
  const end: Vec = [x!, y!];
  const half: Vec = [lerp(ROOT[0], x!, 0.52), lerp(ROOT[1], m!, 0.5)];
  return [
    [ROOT, half, end],
    [half, [lerp(half[0], x!, 0.75) + 0.1, lerp(half[1], y!, 0.55) + 0.26]],
  ] as Vec[][];
});
const toRoot =
  (r: number) =>
  ([x, y]: Vec): Vec => [
    ROOT[0] + (x - ROOT[0]) * r,
    ROOT[1] + (y - ROOT[1]) * r,
  ];
function filmOf(key: string, cx: number, width: number): Element {
  const { under, over } = bareFilm(cx);
  const right = (l: readonly Vec[]): Vec[] => l.map(inChest(cx, -1));
  const left = (l: readonly Vec[]): Vec[] => l.map(inChest(cx, 1));
  const small_ = LUNG.map(toRoot(width));
  return group({ key }, [
    ...under,
    facets([right(LUNG), left(LUNG)], "#14171b", {
      key: "airInChest",
      ...BEHIND,
    }),
    facets([right(small_), left(LUNG)], HUE.filmLung, {
      key: "lungsOnFilm",
      ...BEHIND,
    }),
    strokes(
      [
        ...MARKINGS.map((l) => right(l.map(toRoot(width)))),
        ...MARKINGS.map(left),
      ],
      HUE.mark,
      0.03,
      { key: "markings" },
    ),
    ...(width < 1 ? [rim("pleuralLine", right(small_), HUE.edge, 0.035)] : []),
    ...over,
  ]);
}
const FILM_SAID = [
  "Air looks dark on an X-ray. In a whole chest, fine pale lines, the lung's vessels, reach nearly to the ribs.",
  "With a collapsed lung there is a thin pale edge, and past it only dark: no lung lines at all.",
  "A gap that looks narrow is a lot of room, since a chest is deep as well as wide.",
] as const;
function film({ step }: LungBuild): Element[] {
  const cx = FILM_X.collapsed;
  const to = inChest(cx, -1);
  const level = ROOT[1];
  const outer = Math.max(
    ...LUNG.map((p, i): number => {
      const q = LUNG[(i + 1) % LUNG.length]!;
      return p[1] <= level !== q[1] <= level
        ? lerp(p[0], q[0], (level - p[1]) / (q[1] - p[1]))
        : -9;
    }),
  );
  const lungAt = ROOT[0] + (outer - ROOT[0]) * FILM_WIDTH;
  const [a, b, c] = [
    to([ROOT[0], level]),
    to([lungAt, level]),
    to([outer, level]),
  ];
  return [
    filmOf("usualFilm", FILM_X.usual, 1),
    ...small("usualName", ["whole"], [FILM_X.usual, 2.98], "center"),
    ...part(
      "collapsedFilm",
      [
        filmOf("picture", cx, FILM_WIDTH),
        ...small(
          "name",
          ["the right lung collapsed"],
          [cx, 2.98],
          "center",
          HUE.collapsed,
        ),
      ],
      comes(step, 1),
    ),
    ...part(
      "signs",
      [
        ...pointed(
          "edgeName",
          "the lung's edge",
          [2.35, 2.2],
          "left",
          [2.28, 2.2],
          to(toRoot(FILM_WIDTH)([1.15, 2.32])),
        ),
        ...pointed(
          "emptyName",
          "no lung lines past it",
          [2.35, 1.72],
          "left",
          [2.28, 1.72],
          to([1.72, 1.72]),
        ),
        ...small(
          "sides",
          [
            "A film is seen as if facing",
            "the person, so their right",
            "lung is on the left.",
          ],
          [2.35, 1.12],
        ),
      ],
      comes(step, 1),
    ),
    ...part(
      "widths",
      [
        lines(
          [
            [
              [a[0], a[1]],
              [b[0], b[1]],
            ],
          ],
          0.07,
          { key: "lungWide", stroke: HUE.usual },
        ),
        lines(
          [
            [
              [b[0], b[1]],
              [c[0], c[1]],
            ],
          ],
          0.07,
          { key: "gapWide", stroke: HUE.collapsed },
        ),
        ...small(
          "sum",
          [
            `The lung is ${Math.round(10 * FILM_WIDTH)} parts wide of 10,`,
            `and about ${Math.round(emptyAt(FILM_WIDTH))} of 100 parts of`,
            "that side are empty: a rule",
            "that cubes the width",
            "(Merck Manual). It is rough.",
          ],
          [2.35, -0.2],
          "left",
          HUE.collapsed,
        ),
      ],
      comes(step, 2),
    ),
    ...small(
      "note",
      [
        "Drawn, and not anyone's X-ray. Reading a real one takes someone trained to.",
      ],
      [-7.45, -2.3],
    ),
    ...titles("What it looks like on an X-ray", FILM_SAID[saidAt(step)]!),
    getHelp(),
  ];
}

// ----- "care" --------------------------------------------------------------------------------------------------------------

const DAYS = 24;
const LEFT = { x0: -6.55, x1: 0.9, y: -1.55, tall: 3.5, most: 40 } as const;
export const onDays = (d: number, n: number): Vec => [
  lerp(LEFT.x0, LEFT.x1, d / DAYS),
  LEFT.y + (n / LEFT.most) * LEFT.tall,
];
const CARE_SAID = [
  "A small one with few symptoms is often watched, as the body takes the air back up.",
  "A larger one can have its air drawn out, by needle or thin tube. How many were open again in 8 weeks:",
  "It can come back. These two groups differ, so their numbers can't be compared.",
] as const;
function care({ step }: LungBuild): Element[] {
  const run = (rate: number): Vec[] => {
    const end = STARTS / rate;
    return [onDays(0, STARTS), onDays(end, 0)];
  };
  const mean = STARTS / CLEARS.mean;
  return [
    ...part(
      "watching",
      [
        facets(
          [
            [
              onDays(0, STARTS),
              onDays(STARTS / CLEARS.slow, 0),
              onDays(STARTS / CLEARS.fast, 0),
            ],
          ],
          "#bcd9ec",
          { key: "body" },
        ),
        lines([run(CLEARS.mean)], 0.07, { key: "line", stroke: HUE.watched }),
        lines(
          [
            [onDays(0, LEFT.most), onDays(0, 0), onDays(DAYS, 0)],
            ...[0, 10, 20, 30].map((n): Vec[] => [
              onDays(0, n),
              [LEFT.x0 - 0.09, onDays(0, n)[1]],
            ]),
            ...[0, 7, 14, 21].map((d): Vec[] => [
              onDays(d, 0),
              [onDays(d, 0)[0], LEFT.y - 0.09],
            ]),
          ],
          0.025,
          { key: "axes" },
        ),
        ...[0, 10, 20, 30].map((n) =>
          word(
            `n${n}`,
            `${n}`,
            [LEFT.x0 - 0.18, onDays(0, n)[1] - 0.08],
            0.25,
            "right",
          ),
        ),
        ...[0, 7, 14, 21].map((d) =>
          word(`d${d}`, `${d}`, [onDays(d, 0)[0], LEFT.y - 0.36], 0.25),
        ),
        word("days", "days", [(LEFT.x0 + LEFT.x1) / 2, LEFT.y - 0.72], 0.25),
        word(
          "share",
          "of 100 parts of that side, how many are air outside the lung",
          [LEFT.x0 + 0.12, onDays(0, 38.6)[1]],
          0.25,
          "left",
        ),
        word(
          "end",
          `about ${Math.round(mean)} days`,
          [onDays(mean, 0)[0] - 0.9, onDays(0, 16.5)[1]],
          0.29,
          "left",
          HUE.watched,
        ),
        ...small(
          "whom",
          [
            "An example: 30 parts of 100, clearing",
            `at ${CLEARS.mean} parts a day. That was the`,
            "average of 88 collapses in 57 people",
            "in whom no air was drawn out",
            "(Kelly 2006). The band is how sure",
            "the average is. Single ones differed far",
            "more, and some even grew, so people",
            "are checked again.",
          ],
          [2.05, 1.75],
        ),
      ],
      turn(step, 0),
    ),
    ...part(
      "trial",
      [
        ...TRIAL.flatMap((g, i) => {
          const y = 1.75 - i * 1.3;
          const n = (100 * g.open) / g.of;
          const hue = i === 0 ? HUE.watched : HUE.drained;
          return [
            word(`${g.key}Name`, g.name, [-7.3, y + 0.42], 0.29, "left", hue),
            bar(
              `${g.key}Whole`,
              [-7.3, y - 0.25, -0.3, y + 0.2],
              "#d7dce2",
              BEHIND,
            ),
            bar(g.key, [-7.3, y - 0.25, -7.3 + 0.07 * n, y + 0.2], hue),
            word(
              `${g.key}N`,
              `${Math.round(n)} of 100`,
              [-0.15, y - 0.12],
              0.29,
              "left",
              hue,
            ),
          ];
        }),
        ...small(
          "whom",
          [
            "316 people aged 14 to 50 with their first one, moderate to large, on one side",
            "(Brown 2020). None of this is about people with a lung disease or an injury.",
          ],
          [-7.3, -0.55],
        ),
        ...small(
          "doubt",
          [
            "Of 162 watched, 25 had the air drawn out after all. Those watched had fewer serious problems, and it came",
            "back less often. Some results were missing: counting those as still collapsed gives 82.5 and 93.5 of",
            "100, so the trial calls its evidence modest.",
          ],
          [-7.3, -1.5],
        ),
        ...small(
          "tube",
          [
            "Drawing out the air:",
            "through a needle at once,",
            "or a tube left in for days.",
            "An operation can close the",
            "leak if it goes on, or if it",
            "comes back.",
          ],
          [3.35, 2.1],
        ),
      ],
      turn(step, 1),
    ),
    ...part(
      "again",
      [
        ...AGAIN.map((g, i) => {
          const x = -7.2 + i * 7.55;
          return group({ key: g.key }, [
            dots(
              Array.from(
                { length: g.n },
                (_, j) =>
                  [
                    x + 0.12 + (j % 20) * 0.27,
                    1.55 - Math.floor(j / 20) * 0.27,
                    0.1,
                  ] as const,
              ),
              HUE.collapsed,
              { key: "body" },
            ),
            dots(
              Array.from({ length: 100 - g.n }, (_, q) => {
                const j = q + g.n;
                return [
                  x + 0.12 + (j % 20) * 0.27,
                  1.55 - Math.floor(j / 20) * 0.27,
                  0.1,
                ] as const;
              }),
              HUE.not,
              { key: "not", ...BEHIND },
            ),
            word(
              "n",
              `${g.n} of 100 ${i === 0 ? "within a year" : "within 5 years"}`,
              [x, 2.1],
              0.31,
              "left",
              HUE.collapsed,
            ),
            ...small(
              "whom",
              i === 0
                ? [
                    "Adults whose lung collapsed by itself with no",
                    "lung disease: 29 studies together, 13,548",
                    "people (Walker 2018). The studies disagreed",
                    "a good deal.",
                  ]
                : [
                    "Everyone 15 and over admitted to a hospital",
                    "in England, 1968 to 2016 (Hallifax 2018). Most",
                    "had a lung disease, and only those admitted",
                    "again were counted.",
                  ],
              [x, -0.05],
            ),
          ]);
        }),
        ...small(
          "less",
          [
            "In the studies together, people who stopped smoking had about a quarter of the odds of another.",
            "None of these is one person's own chance.",
          ],
          [-7.2, -1.85],
        ),
      ],
      turn(step, 2),
    ),
    ...titles("What is done, and how it goes", CARE_SAID[saidAt(step)]!),
    getHelp(),
  ];
}

// ----- "other" --------------------------------------------------------------------------------------------------------------------

const PAIR = {
  around: { at: [-5.05, 0.0], k: 0.72 },
  within: { at: [2.45, 0.0], k: 0.72 },
} as const satisfies Record<string, Place>;
const LOBE = cutBy(LUNG, ...SLANT);
const OTHER_SAID = [
  "In pneumothorax, the subject of these pictures, air lies around the lung, and the lung shrinks from the wall.",
  "In atelectasis, part of the lung itself is airless, with no air around it. People call both a collapsed lung.",
] as const;
function other({ step }: LungBuild): Element[] {
  const to = on(PAIR.within);
  const plain = chestAt({ breath: 0, leaked: 0, pressed: 0 });
  const lobe = LOBE.map((p): Vec => {
    const [x, y] = toRoot(0.62)(p);
    return to([-(x + 0.1), y - 0.35]);
  });
  return [
    group(
      { key: "airOutside" },
      chest(PAIR.around, chestAt({ breath: 0, leaked: 1, pressed: 0 }), true),
    ),
    ...small(
      "aroundName",
      ["Pneumothorax"],
      [-2.55, 2.2],
      "left",
      HUE.bead,
      0.31,
    ),
    ...small(
      "aroundSaid",
      [
        "Air has gotten between",
        "the lung and the",
        "chest wall.",
        "A leak lets it in.",
      ],
      [-2.55, 1.7],
    ),
    ...part(
      "atelectasis",
      [
        ...chest(PAIR.within, plain, false),
        group({ key: "airless" }, [
          facets([lobe], HUE.dense, { key: "patch", ...BEHIND }),
        ]),
        group({ key: "plug" }, [
          dots([[...to([-0.74, 0.28]), 0.12]], HUE.plug, {
            key: "mucus",
            ...BEHIND,
          }),
        ]),
        ...small(
          "withinName",
          ["Atelectasis"],
          [4.95, 2.2],
          "left",
          HUE.denseSaid,
          0.31,
        ),
        ...small(
          "withinSaid",
          [
            "The dark part has",
            "no air left in it.",
            "Often an airway is",
            "blocked, as by",
            "mucus, or breaths",
            "are shallow after",
            "an operation.",
          ],
          [4.95, 1.7],
        ),
      ],
      comes(step, 1),
    ),
    ...small(
      "note",
      [
        "They have different causes and are treated differently (MedlinePlus). One can come with the other.",
      ],
      [-7.45, -2.87],
    ),
    ...titles("Two things called a collapsed lung", OTHER_SAID[saidAt(step)]!),
    getHelp(),
  ];
}

// ----- The component --------------------------------------------------------------------------------------------------------------

const VIEW: Readonly<Record<LungView, (b: LungBuild) => readonly Element[]>> = {
  leak,
  causes,
  tension,
  film,
  care,
  other,
};
/** Under an outline, what is solid, and the fills inked inside it. */
const SOLID: Readonly<Record<LungView, readonly string[]>> = {
  leak: ["chestWall", "closeUp"],
  causes: CARDS.map((c) => c.key),
  tension: ["chestWall"],
  film: ["usualFilm", "collapsedFilm"],
  care: ["watching", "trial", "again"],
  other: ["airOutside", "atelectasis"],
};
const INKED = ["body", "paper", "ground", "watched", "drained"] as const;
export const drawCollapsedLung = (b: LungBuild): Element[] => [
  group(
    { key: "collapsedDrawn", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SOLID[b.shows], INKED),
  ),
];
export const COLLAPSED_BOUNDS: readonly [number, number, number, number] = [
  -7.65, -3.65, 7.65, 4.25,
];

/** Where a label for each part ends. */
export function collapsedAnchors(b: LungBuild): Record<string, Vec> {
  const t = b.step;
  const inIt = (place: Place, c: Chest): Record<string, Vec> => {
    const to = on(place);
    return {
      chestWall: to([-3.05, -1.4]),
      rightLung: to([-(ROOT[0] + 0.45) + c.shift, ROOT[1]]),
      leftLung: to([1.8, 0.4]),
      space: to([-2.4, -1.6]),
      airAround: to([-2.3, -1.2]),
      hole: to(c.lungs.right[HOLE]!),
      heart: to([0.35 + c.shift, -0.9]),
      bigVeins: to([-0.3 + c.shift, 1.6]),
      windpipe: to([0, 2.8]),
    };
  };
  const all: Readonly<Record<LungView, Record<string, Vec>>> = {
    leak: {
      ...inIt(MAIN, chestAt(leakAt(t))),
      closeUp: [CLOSE[0], CLOSE[3]],
      sizes: [ROW.x, 1.4],
    },
    causes: Object.fromEntries(
      CARDS.map((c, i): [string, Vec] => {
        const [x0, , x1, y1] = cardAt(i);
        return [c.key, [(x0 + x1) / 2, y1]];
      }),
    ),
    tension: {
      ...inIt(PRESSED, chestAt(pressAt(t))),
      flaps: [FLAPS.x + 1.75, 1.6],
      meters: [2.75, 1.95],
    },
    film: {
      usualFilm: [FILM_X.usual, 2.78],
      collapsedFilm: [FILM_X.collapsed, 2.78],
      signs: [2.35, 2.2],
      widths: inChest(FILM_X.collapsed, -1)([1.4, ROOT[1]]),
    },
    care: {
      watching: onDays(7, 14),
      trial: [-7.3, 1.75],
      again: [-7.1, 1.55],
    },
    other: {
      airOutside: on(PAIR.around)([-2.3, -1.2]),
      atelectasis: on(PAIR.within)([-1.2, -1.0]),
      airless: on(PAIR.within)([-1.2, -1.0]),
      plug: on(PAIR.within)([-0.74, 0.28]),
    },
  };
  const here = drawnKeys(drawCollapsedLung({ ...b, outline: undefined }));
  return Object.fromEntries(
    Object.entries(all[b.shows]).filter(([key]) => here.has(key)),
  );
}

const IN = (view: LungView): string => `is drawn with "shows": "${view}"`;
const LEAKS = `${IN("leak")}, the default`;
const DRAWN: Readonly<Record<string, string>> = {
  chestWall: LEAKS,
  rightLung: LEAKS,
  leftLung: LEAKS,
  space: LEAKS,
  heart: LEAKS,
  bigVeins: LEAKS,
  windpipe: LEAKS,
  airAround: `${LEAKS}, from step 3`,
  hole: `${LEAKS}, from step ${OPENS}`,
  closeUp: LEAKS,
  sizes: LEAKS,
  blister: IN("causes"),
  wound: IN("causes"),
  procedure: IN("causes"),
  flaps: `${IN("tension")} from step 1`,
  meters: IN("tension"),
  usualFilm: IN("film"),
  collapsedFilm: `${IN("film")} from step 1`,
  signs: `${IN("film")} from step 1`,
  widths: `${IN("film")} at step 2`,
  watching: `${IN("care")} at step 0`,
  trial: `${IN("care")} at step 1`,
  again: `${IN("care")} at step 2`,
  airOutside: IN("other"),
  atelectasis: `${IN("other")} at step 1`,
  airless: `${IN("other")} at step 1`,
  plug: `${IN("other")} at step 1`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "leak" what holds a lung open and how air lets it shrink; "causes" where the air comes from; "tension" when it becomes an emergency; "film" what an X-ray shows; "care" what is done, how long it takes and how often it comes back; "other" atelectasis beside it, which people call a collapsed lung too. */
  shows: z.enum(LUNG_VIEWS).default("leak"),
  /** "leak": the clock, 0 to 6, a count being one breath, the hole opening at 2; animate it evenly. "causes": 0 a blister, 1 an injury, 2 a procedure. "tension": 0 an ordinary leak, 1 a flap, 2 the pressure climbing, 3 the heart and veins pressed. "film": 0 whole, 1 collapsed, 2 how much is empty. "care": 0 watched, 1 the air drawn out, 2 coming back. "other": 0 air around the lung, 1 part of a lung airless. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): LungBuild {
  const last = LAST[p.shows];
  const step = p.step ?? last;
  if (step < 0 || step > last) {
    throw new RenderError(
      `with "shows": "${p.shows}", "step" goes from 0 to ${last}, and not ${step}`,
      "step",
    );
  }
  return {
    shows: p.shows,
    step,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

export const CollapsedLung = component({
  describe:
    "A collapsed lung (pneumothorax): how air around a lung lets it shrink, where the air comes from, when it is an emergency, how it looks on an X-ray, and what is done.",
  props,
  presets: "asset",
  render: (p: Props) => drawCollapsedLung(buildOf(p)),
  anchors: (p: Props) => collapsedAnchors(buildOf(p)),
  bounds: () => COLLAPSED_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(
      drawCollapsedLung(buildOf({ ...p, outline: undefined })),
    );
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
