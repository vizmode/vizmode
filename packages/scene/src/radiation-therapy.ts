/**
 * How radiation therapy works (notebooks/assets.md, "How radiation therapy
 * works"): why the beam comes from many sides, what it does to the DNA in a
 * cell, and why it is given in many small parts.
 *
 * The dose is worked out and not painted. Each beam is a strip through the
 * body, weaker with depth as a beam measured in water is (`FALL`), and the
 * dose at a place is the sum of the beams given so far (`doseAt`). The map's
 * bands are where that sum passes each step of the scale, and the scale's two
 * pointers read the same sum. The sums are made once, for each whole number
 * of beams; between two of them a beam is on, and the map goes straight from
 * the one to the other, as the dose does.
 */

import { lined, part } from "./cell-draw.ts";
import {
  TAU,
  add,
  closedAll,
  dots,
  facets,
  hoops,
  spoke,
  stretch,
  strokes,
} from "./cell-geom.ts";
import { BODY, boxed, colorOf, cores, packed } from "./cell-pack.ts";
import { component, z } from "./component.ts";
import { word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { eased } from "./photosynthesis.ts";
import { hashed } from "./plant-geom.ts";
import { contourLoops } from "./sessile.ts";
import { drawnKeys } from "./unseen.ts";

export const RADIATION_VIEWS = [
  "many sides",
  "one side",
  "cell",
  "days",
] as const;
export type RadiationView = (typeof RADIATION_VIEWS)[number];
/** Into how many parts one treatment's dose is split, one from each side. */
export const BEAMS = 7;
/** What has happened in the two cells at each whole count. */
export const RADIATION_AFTER: readonly string[] = [
  "two cells, the DNA whole in both",
  "the DNA is broken in both",
  "the healthy cell has mended, and the cancer cell has mended badly",
  "the cancer cell tries to divide, and its DNA won't part evenly",
  "the cancer cell has died",
];
export const AFTER_LAST = RADIATION_AFTER.length - 1;
export const DAY_LAST = 7;

export interface RadiationBuild {
  readonly shows: RadiationView;
  readonly given: number;
  readonly after: number;
  readonly day: number;
  readonly outline?: string | undefined;
}

const HUE = {
  body: "#efe4d8",
  skin: "#c9b5a3",
  tumor: "#a8506a",
  table: "#aeb7bf",
  machine: "#5b6875",
  machineFace: "#cfd6dc",
  track: "#8d98a3",
  given: "#3f4b9c",
  beam: "#93a5dd",
  said: "#4a4541",
  accent: "#5566b8",
  tissue: "#f3e3d6",
  nucleus: "#f6eee6",
  nucleusEdge: "#b79c93",
  spent: "#c9c0bd",
  broken: "#ffffff",
  box: "#aab2c4",
} as const;
/** The DNA's pieces, each a color of its own, so a wrong join shows. */
const STRANDS = ["#3f66b0", "#c07a1e", "#3d8d78", "#8653a3"] as const;

// ----- The dose ------------------------------------------------------------------------------------------

/** One centimeter of the body, as it is drawn. */
export const CENTIMETER = 0.133;
/** The body cut across: 34 cm wide and 22 deep. */
export const ACROSS: {
  readonly at: Vec;
  readonly a: number;
  readonly b: number;
} = { at: [-3.89, -0.34], a: 17 * CENTIMETER, b: 11 * CENTIMETER };
/** Where the beams cross, and what the machine goes around: the tumor's middle. */
export const AIM: Vec = [-3.6, -0.2];
export const TUMOR_CM = 4;
export const FIELD_CM = 5;
/** The edge of a beam, from full to none, for 6.4 mm from 80% to 20%. */
const EDGE_CM = 1.5;

/** A 6 MV beam 5 cm wide in water: how deep, in cm, and its share of the most it gives. */
export const FALL: readonly (readonly [number, number])[] = [
  [0, 0.4593],
  [1.7, 1],
  [5, 0.8545],
  [6.12, 0.8],
  [10, 0.6347],
  [13.95, 0.5],
  [20, 0.3499],
];
/** A beam's strength at a depth: straight between what was measured, and past it as it fell last. */
export function strengthAt(cm: number): number {
  const deepest = FALL.at(-1)!;
  if (cm >= deepest[0]) {
    const [d, s] = FALL.at(-2)!;
    const rate = libm.log(s / deepest[1]) / (deepest[0] - d);
    return deepest[1] * libm.exp(-rate * (cm - deepest[0]));
  }
  const i = Math.max(
    1,
    FALL.findIndex(([d]) => d > cm),
  );
  const [d0, s0] = FALL[i - 1]!;
  const [d1, s1] = FALL[i]!;
  return lerp(s0, s1, clamp((cm - d0) / (d1 - d0)));
}

/** The side the machine stands at for the `i`th beam, from 0, straight above first. */
export const sideOf = (shows: RadiationView, i: number): number =>
  TAU / 4 - (shows === "one side" ? 0 : (i / BEAMS) * TAU);

/** How deep in the body a place is, along a beam from side `a`, in cm; 0 outside. */
export function depthAt(p: Vec, a: number): number {
  const [ux, uy] = spoke([0, 0], 1, a);
  const { at, a: A, b: B } = ACROSS;
  const [x, y] = [(p[0] - at[0]) / A, (p[1] - at[1]) / B];
  const [dx, dy] = [ux / A, uy / B];
  // How far toward the machine the body's edge is.
  const q = dx * dx + dy * dy;
  const h = x * dx + y * dy;
  const under = h * h - q * (x * x + y * y - 1);
  return under <= 0 ? 0 : Math.max(0, (-h + Math.sqrt(under)) / q / CENTIMETER);
}
/** How much of a beam's width reaches a place: 1 within it, none past its edge. */
function widthAt(p: Vec, a: number): number {
  const [ux, uy] = spoke([0, 0], 1, a);
  const off = Math.abs((p[0] - AIM[0]) * uy - (p[1] - AIM[1]) * ux);
  const u = clamp((off / CENTIMETER - (FIELD_CM - EDGE_CM) / 2) / EDGE_CM);
  return 1 - u * u * (3 - 2 * u);
}
/** One beam's dose at a place, each beam giving the tumor's middle an equal share. */
const beamAt = (p: Vec, a: number): number =>
  (widthAt(p, a) * strengthAt(depthAt(p, a))) /
  strengthAt(depthAt(AIM, a)) /
  BEAMS;
/** The dose so far at a place in the body, as a share of what the tumor's middle gets in the whole treatment. */
export function doseAt(shows: RadiationView, given: number, p: Vec): number {
  let sum = 0;
  for (let i = 0; i < BEAMS; i++) {
    const on = onAt(given, i);
    if (on > 0) {
      sum += on * beamAt(p, sideOf(shows, i));
    }
  }
  return sum;
}
/** The first part of each count the machine moves; for the rest its beam is on. */
const MOVES = 0.4;
/** How much of the `i`th beam has been given. */
export const onAt = (given: number, i: number): number =>
  clamp((given - i - MOVES) / (1 - MOVES));
/** Where the machine is. */
export function machineAt(shows: RadiationView, given: number): number {
  const i = Math.min(BEAMS - 1, Math.floor(given));
  const here = sideOf(shows, i);
  return i === 0
    ? here
    : lerp(sideOf(shows, i - 1), here, eased(given - i, 0, MOVES));
}

/** Where the first beam is strongest, just under the skin. */
export const ENTRY: Vec = [
  AIM[0],
  AIM[1] + (depthAt(AIM, TAU / 4) - 1.7) * CENTIMETER,
];

const STEP = 0.06;
const COLS = Math.ceil((2 * ACROSS.a) / STEP) + 2;
const ROWS = Math.ceil((2 * ACROSS.b) / STEP) + 2;
const nodeAt = (i: number, j: number): Vec => [
  ACROSS.at[0] + (i - COLS / 2) * STEP,
  ACROSS.at[1] + (j - ROWS / 2) * STEP,
];
type Sums = readonly Float64Array[];
const made = new Map<string, Sums>();
/** The dose on a grid after each whole number of beams, made once. */
function sumsOf(shows: "many sides" | "one side"): Sums {
  const before = made.get(shows);
  if (before !== undefined) {
    return before;
  }
  const all: Float64Array[] = [new Float64Array((COLS + 1) * (ROWS + 1))];
  for (let k = 0; k < BEAMS; k++) {
    const next = Float64Array.from(all[k]!);
    const a = sideOf(shows, k);
    for (let j = 0; j <= ROWS; j++) {
      for (let i = 0; i <= COLS; i++) {
        next[j * (COLS + 1) + i]! += beamAt(nodeAt(i, j), a);
      }
    }
    all.push(next);
  }
  made.set(shows, all);
  return all;
}
/** How far inside the body's edge each place of the grid is, near enough at the edge. */
let within: Float64Array | undefined;
function insideBy(): Float64Array {
  if (within === undefined) {
    within = new Float64Array((COLS + 1) * (ROWS + 1));
    for (let j = 0; j <= ROWS; j++) {
      for (let i = 0; i <= COLS; i++) {
        const p = nodeAt(i, j);
        const x = (p[0] - ACROSS.at[0]) / ACROSS.a;
        const y = (p[1] - ACROSS.at[1]) / ACROSS.b;
        const r = Math.sqrt(x * x + y * y) || 1e-6;
        const slope =
          Math.sqrt(
            (x / ACROSS.a) * (x / ACROSS.a) + (y / ACROSS.b) * (y / ACROSS.b),
          ) / r || 1 / ACROSS.b;
        within[j * (COLS + 1) + i] = (1 - r) / slope;
      }
    }
  }
  return within;
}

/** The scale's steps, and the color of what is above each. */
export const STEPS: readonly (readonly [number, string])[] = [
  [0.1, "#dbe0f2"],
  [0.4, "#b0bce5"],
  [0.65, "#7888cd"],
  [0.9, "#414e9f"],
  [1.2, "#252a62"],
];
/** Where the dose is past a step of the scale, as outlines that fill as they are. */
export function bandOf(
  shows: "many sides" | "one side",
  given: number,
  step: number,
): Vec[][] {
  const sums = sumsOf(shows);
  const edge = insideBy();
  const k = Math.min(BEAMS - 1, Math.floor(given));
  const f = onAt(given, k);
  const [a, b] = [sums[k]!, sums[k + 1]!];
  return contourLoops(COLS, ROWS, (i, j) => {
    const n = j * (COLS + 1) + i;
    return Math.min(a[n]! + f * (b[n]! - a[n]!) - step, 3 * edge[n]!);
  }).map((l) => l.map(([i, j]): Vec => nodeAt(i, j)));
}

// ----- The machine and the body ----------------------------------------------------------------------------

const line = (
  l: readonly Vec[],
  color: string,
  width: number,
  key: string,
): Element =>
  path(P.polyline(l), {
    key,
    fill: null,
    stroke: color,
    width,
    cap: "round",
    join: "round",
  });
const ellipse = (at: Vec, a: number, b: number, n = 72): Vec[] =>
  Array.from({ length: n }, (_, i) => {
    const [x, y] = spoke([0, 0], 1, (i / n) * TAU);
    return [at[0] + a * x, at[1] + b * y];
  });
const FACE = 2.7;
const BACK = 3.1;
const TRACK = 2.92;
/** A place by the machine: `out` from the tumor's middle, `off` to the side. */
const byMachine = (a: number, out: number, off: number): Vec => {
  const [ux, uy] = spoke([0, 0], 1, a);
  return [AIM[0] + ux * out - uy * off, AIM[1] + uy * out + ux * off];
};
const HALF_FIELD = (FIELD_CM / 2) * CENTIMETER;
const TUMOR_R = (TUMOR_CM / 2) * CENTIMETER;
const TUMOR: readonly Vec[] = Array.from({ length: 48 }, (_, i) => {
  const a = (i / 48) * TAU;
  return spoke(
    AIM,
    TUMOR_R * (1 + 0.05 * libm.sin(3 * a + 0.6) + 0.03 * libm.sin(5 * a)),
    a,
  );
});

/** The beam as far as the body, while it is on. */
function beamDrawn(shows: RadiationView, given: number): Element[] {
  const i = Math.min(BEAMS - 1, Math.floor(given));
  const on = onAt(given, i);
  if (on <= 0 || on >= 1) {
    return [];
  }
  const a = machineAt(shows, given);
  const to = (off: number): Vec => {
    // As far as the skin on this side.
    const from = byMachine(a, 0, off);
    return byMachine(a, depthAt(from, a) * CENTIMETER, off);
  };
  const offs = [-1, -0.5, 0, 0.5, 1].map((k) => k * HALF_FIELD);
  return part("beam", [
    facets(
      [
        [
          byMachine(a, FACE, -HALF_FIELD),
          ...offs.map(to),
          byMachine(a, FACE, HALF_FIELD),
        ],
      ],
      HUE.beam,
      { key: "body" },
    ),
  ]);
}

function across(b: RadiationBuild): Element[] {
  const shows = b.shows as "many sides" | "one side";
  const a = machineAt(shows, b.given);
  const spent = Array.from({ length: BEAMS }, (_, i) => i).filter(
    (i) => onAt(b.given, i) >= 1,
  );
  const sides = shows === "one side" ? spent.slice(0, 1) : spent;
  const half = HALF_FIELD + 0.17;
  return [
    ...part("track", [
      hoops([[...AIM, TRACK]], HUE.track, 0.03, { key: "round" }),
    ]),
    ...part("table", [
      facets(
        [
          boxLoop(
            ACROSS.at[0] - 1.9,
            ACROSS.at[1] - ACROSS.b - 0.2,
            ACROSS.at[0] + 1.9,
            ACROSS.at[1] - ACROSS.b - 0.03,
          ),
        ],
        HUE.table,
        { key: "top" },
      ),
    ]),
    ...beamDrawn(shows, b.given),
    ...part("person", [
      facets([ellipse(ACROSS.at, ACROSS.a, ACROSS.b)], HUE.body, {
        key: "body",
      }),
    ]),
    ...part(
      "dose",
      STEPS.flatMap(([step, color], i) => {
        const loops = bandOf(shows, b.given, step);
        return loops.length === 0
          ? []
          : [facets(loops, color, { key: `past${i}` })];
      }),
    ),
    group({ key: "skin" }, [
      path(closedAll([ellipse(ACROSS.at, ACROSS.a, ACROSS.b)]), {
        key: "line",
        fill: null,
        stroke: HUE.skin,
        width: 0.05,
        join: "round",
      }),
    ]),
    ...part("tumor", [
      path(closedAll([TUMOR]), {
        key: "halo",
        fill: null,
        stroke: "#ffffff",
        width: 0.11,
        join: "round",
      }),
      path(closedAll([TUMOR]), {
        key: "line",
        fill: null,
        stroke: HUE.tumor,
        width: 0.055,
        join: "round",
      }),
    ]),
    ...part("sides", [
      ...(sides.length === 0
        ? []
        : [
            dots(
              sides.map(
                (i) => [...byMachine(sideOf(shows, i), TRACK, 0), 0.1] as const,
              ),
              HUE.given,
              { key: "given" },
            ),
          ]),
    ]),
    ...part("machine", [
      facets(
        [
          [
            byMachine(a, FACE + 0.08, -half),
            byMachine(a, FACE + 0.08, half),
            byMachine(a, BACK, half + 0.16),
            byMachine(a, BACK, -half - 0.16),
          ],
        ],
        HUE.machine,
        { key: "head" },
      ),
      facets(
        [
          [
            byMachine(a, FACE, -HALF_FIELD),
            byMachine(a, FACE, HALF_FIELD),
            byMachine(a, FACE + 0.1, HALF_FIELD),
            byMachine(a, FACE + 0.1, -HALF_FIELD),
          ],
        ],
        HUE.machineFace,
        { key: "face" },
      ),
    ]),
  ];
}
function boxLoop(x0: number, y0: number, x1: number, y1: number): Vec[] {
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
}

// ----- The scale --------------------------------------------------------------------------------------------

const SCALE = { x0: 1.05, x1: 1.6, y0: -3.0, y1: 1.45, top: 1.7 } as const;
/** Where a dose is on the scale. */
export const onScale = (dose: number): number =>
  lerp(SCALE.y0, SCALE.y1, clamp(dose / SCALE.top));
const percent = (dose: number): string => `${Math.round(100 * dose)}%`;

function scale(b: RadiationBuild): Element[] {
  const tumor = doseAt(b.shows, b.given, AIM);
  const entry = doseAt(b.shows, b.given, ENTRY);
  const cuts = [0, ...STEPS.map(([s]) => s), SCALE.top];
  const colors = [HUE.body, ...STEPS.map(([, c]) => c)];
  // The two said beside the scale, kept off each other.
  const apart = 1.05;
  const [yt, ye] = [onScale(tumor), onScale(entry)];
  const over = Math.max(0, apart - Math.abs(yt - ye)) / 2;
  const up = yt >= ye ? 1 : -1;
  const low = SCALE.y0 + 0.2;
  const lift = Math.max(
    0,
    low - Math.min(yt - up * -over, ye - up * over, yt + up * over),
  );
  const said = (y: number, k: number): number => y + k * over + lift;
  const pointer = (
    key: string,
    y: number,
    at: number,
    rows: readonly [string, string],
    color: string,
  ): Element[] => [
    group({ key }, [
      line(
        [
          [SCALE.x1 + 0.06, y],
          [SCALE.x1 + 0.4, y],
          [SCALE.x1 + 0.75, at],
          [SCALE.x1 + 0.95, at],
        ],
        color,
        0.05,
        "line",
      ),
      word("much", rows[0], [SCALE.x1 + 1.1, at + 0.12], 0.5, "left", color),
      word("where", rows[1], [SCALE.x1 + 1.1, at - 0.32], 0.32, "left"),
    ]),
  ];
  return [
    group({ key: "scale" }, [
      ...colors.map((c, i) =>
        facets(
          [
            boxLoop(
              SCALE.x0,
              onScale(cuts[i]!),
              SCALE.x1,
              onScale(cuts[i + 1]!),
            ),
          ],
          c,
          { key: `step${i}` },
        ),
      ),
      ...[0, 0.5, 1, 1.5].flatMap((d) => [
        line(
          [
            [SCALE.x0 - 0.16, onScale(d)],
            [SCALE.x0 - 0.04, onScale(d)],
          ],
          HUE.track,
          0.03,
          `tick${100 * d}`,
        ),
        word(
          `said${100 * d}`,
          `${100 * d}%`,
          [SCALE.x0 - 0.24, onScale(d) - 0.1],
          0.28,
          "right",
        ),
      ]),
    ]),
    word(
      "scaleSaid",
      "the dose",
      [SCALE.x0 - 0.1, SCALE.y1 + 0.98],
      0.34,
      "left",
    ),
    word(
      "scaleToo",
      "100% is the dose planned for the tumor",
      [SCALE.x0 - 0.1, SCALE.y1 + 0.6],
      0.28,
      "left",
    ),
    ...pointer(
      "tumorDose",
      yt,
      said(yt, up),
      [percent(tumor), "in the tumor"],
      HUE.tumor,
    ),
    ...pointer(
      "skinDose",
      ye,
      said(ye, -up),
      [percent(entry), "just under the skin, at the top"],
      HUE.accent,
    ),
  ];
}

// ----- In a cell ----------------------------------------------------------------------------------------------

export const CELLS = {
  healthy: [-3.8, -0.6] as Vec,
  cancer: [3.8, -0.6] as Vec,
};
const CELL_R = 2.45;
const NUCLEUS_R = 1.8;
const outlineOfCell = (c: Vec, k: number, split = 0): Vec[] =>
  Array.from({ length: 72 }, (_, i) => {
    const a = (i / 72) * TAU;
    const r =
      CELL_R * (1 + 0.014 * libm.sin(3 * a + k) + 0.012 * libm.sin(5 * a + k));
    const [x, y] = spoke([0, 0], r, a);
    // Longer, and drawn in at the waist, as it tries to divide.
    const waist = 1 - 0.34 * split * libm.exp(-(x * x) / 0.7);
    return [
      c[0] + x * (1 + 0.16 * split),
      c[1] + y * waist * (1 - 0.1 * split),
    ];
  });

/** Where across the nucleus each of the DNA's pieces stands. */
const columnOf = (k: number): number => (k - 1.5) * 0.74;
/** One of the DNA's pieces at home in the nucleus, from its top to its foot. */
const strandAt = (k: number): Vec[] =>
  Array.from({ length: 17 }, (_, i) => {
    const u = i / 16;
    const long = k === 0 || k === 3 ? 0.86 : 1.2;
    return [
      columnOf(k) + 0.09 * libm.sin(u * 5.2 + k * 1.9),
      lerp(long, -long, u),
    ];
  });
/** How far along each is broken; all four are. */
const BROKEN = [0.5, 0.42, 0.55, 0.45] as const;
export interface Piece {
  /** Which of the four it is of. */
  readonly of: number;
  readonly half: "top" | "foot";
  readonly line: readonly Vec[];
}
/**
 * How far each piece goes as the cancer cell tries to divide. They go apart
 * in the order they stand in, so none has to cross another: the two tops, one
 * to each side, with what joins them stretched between; the third's top and
 * the last to the right; and the pieces with nothing to be drawn by stay.
 */
const PULLED: readonly (readonly [Vec, Vec])[] = [
  [
    [-1.0, -0.1],
    [0.12, -0.02],
  ],
  [
    [1.36, -0.1],
    [0.12, -0.02],
  ],
  [
    [1.2, -0.1],
    [0.4, 0.02],
  ],
  [
    [1.14, 0],
    [1.14, 0],
  ],
];
/** How wide the DNA is drawn. */
export const DNA_WIDE = 0.26;
const moved = (l: readonly Vec[], by: Vec): Vec[] => l.map((p) => add(p, by));
const towardAll = (a: readonly Vec[], b: readonly Vec[], t: number): Vec[] =>
  t >= 1
    ? [...b]
    : a.map((p, i): Vec => [lerp(p[0], b[i]![0], t), lerp(p[1], b[i]![1], t)]);
const halves = (k: number): readonly [Vec[], Vec[]] => {
  const l = strandAt(k);
  return [
    resampled(stretch(l, 0, BROKEN[k]!)),
    resampled(stretch(l, BROKEN[k]!, 1)),
  ];
};
/** Every piece with as many points, so one can go to where another is. */
function resampled(all: readonly Vec[]): Vec[] {
  // Where it is cut may be all but at a point it has, too near to aim by.
  const [first, last] = [all[0]!, all.at(-1)!];
  const clear = (p: Vec, q: Vec): boolean =>
    Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) > 0.02;
  const l = [
    first,
    ...all.slice(1, -1).filter((p) => clear(p, first) && clear(p, last)),
    last,
  ];
  return Array.from({ length: 25 }, (_, i) => {
    const s = (i / 24) * (l.length - 1);
    const j = Math.min(l.length - 2, Math.floor(s));
    return [
      lerp(l[j]![0], l[j + 1]![0], s - j),
      lerp(l[j]![1], l[j + 1]![1], s - j),
    ];
  });
}
/** How high the bend is at a join. */
const BEND = 0.3;
/** Where the two wrong joins are, between the first piece's place and the second's. */
const JOINS: Readonly<Record<Piece["half"], Vec>> = {
  top: [-0.74, 0.24],
  foot: [-0.74, -0.3],
};
/** One color goes on a little under the other, so no seam shows between them. */
const UNDER = 0.03;
/** A broken half bent at its broken end, to meet its neighbor's at a join. */
function bent(k: number, l: readonly Vec[], half: Piece["half"]): Vec[] {
  const [joinX, joinY] = JOINS[half];
  const from = half === "top" ? l : l.toReversed();
  const column = columnOf(k);
  const turn = joinY + (half === "top" ? BEND : -BEND);
  const n = from.length - 1;
  const straight = Math.round(n * 0.55);
  const out = from.map(([x], i): Vec => {
    if (i <= straight) {
      // Down its own column, its waves dying away, as far as the bend.
      const u = i / straight;
      return [column + (x - column) * (1 - u), lerp(from[0]![1], turn, u)];
    }
    if (i === n) {
      return [joinX + (k === 0 ? UNDER : 0), joinY];
    }
    // Through a quarter turn, and level into the join.
    const [cx, cy] = [joinX - Math.sign(joinX - column) * 0.05, joinY];
    const [ax, ay] = spoke(
      [0, 0],
      1,
      ((i - straight) / (n - 1 - straight)) * (TAU / 4),
    );
    return [column + (cx - column) * (1 - ax), turn + (cy - turn) * ay];
  });
  return half === "top" ? out : out.toReversed();
}
/** Each piece's two halves as they are at home, and as the first two are joined, worked out once. */
const HALVES = [0, 1, 2, 3].map(halves);
const BENT = HALVES.slice(0, 2).map(
  ([top, foot], k) => [bent(k, top, "top"), bent(k, foot, "foot")] as const,
);
/** Until when the nucleus is there as the cell tries to divide, and then the pieces go. */
const OPENS = [2.05, 2.3] as const;
const PARTS = [2.32, 2.95] as const;
/**
 * The DNA's pieces in a cell, about its middle. In the healthy cell each
 * break closes on its own two ends. In the cancer cell the first two are
 * joined top to top and foot to foot, the third stays in two, and the last
 * closes.
 */
export function piecesAt(which: "healthy" | "cancer", after: number): Piece[] {
  const broken = eased(after, 0.35, 0.8);
  const mends = eased(after, 1.15, 1.9);
  const parts = which === "cancer" ? eased(after, ...PARTS) : 0;
  return [0, 1, 2, 3].flatMap((k): Piece[] => {
    const [top, foot] = HALVES[k]!;
    // The outer two have the nucleus's edge beside them, and less room.
    const outer = k === 0 || k === 3;
    const ajar: Vec = outer ? [0, 0.13] : [k < 2 ? -0.07 : 0.07, 0.17];
    const open = (l: readonly Vec[], s: number): Vec[] =>
      moved(l, [ajar[0] * s * broken, ajar[1] * s * broken]);
    let [t, f] = [open(top, 1), open(foot, -1)];
    if (which === "healthy" || k === 3) {
      [t, f] = [towardAll(t, top, mends), towardAll(f, foot, mends)];
    } else if (k < 2) {
      const [joinedTop, joinedFoot] = BENT[k]!;
      [t, f] = [
        towardAll(t, joinedTop, mends),
        towardAll(f, joinedFoot, mends),
      ];
    } else {
      f = moved(f, [0.05 * mends, -0.02 * mends]);
    }
    if (parts > 0) {
      const [forTop, forFoot] = PULLED[k]!;
      [t, f] = [
        moved(t, [forTop[0] * parts, forTop[1] * parts]),
        moved(f, [forFoot[0] * parts, forFoot[1] * parts]),
      ];
    }
    return [
      { of: k, half: "top", line: t },
      { of: k, half: "foot", line: f },
    ];
  });
}

/** The two halves of a piece, or one line where they are joined to each other, with no seam. */
function linesOf([t, f]: readonly Piece[]): (readonly Vec[])[] {
  const [end, start] = [t!.line.at(-1)!, f!.line[0]!];
  const whole =
    Math.abs(end[0] - start[0]) < 1e-9 && Math.abs(end[1] - start[1]) < 1e-9;
  return whole ? [[...t!.line, ...f!.line.slice(1)]] : [t!.line, f!.line];
}

function dna(
  which: "healthy" | "cancer",
  after: number,
  opacity: number,
): Element[] {
  const at = CELLS[which];
  const all = piecesAt(which, after);
  const parts = which === "cancer" ? eased(after, ...PARTS) : 0;
  // What is joined across, stretched between the two sides.
  const [a, z] = [0, 1].map((k) =>
    add(all.find((p) => p.of === k && p.half === "top")!.line.at(-1)!, at),
  );
  const mid: Vec = [(a![0] + z![0]) / 2, (a![1] + z![1]) / 2];
  return part(
    which === "healthy" ? "healthyDna" : "cancerDna",
    [
      ...(parts > 0.05
        ? [
            strokes([[a!, mid]], STRANDS[0], 0.09, { key: "bridge0" }),
            strokes([[mid, z!]], STRANDS[1], 0.09, { key: "bridge1" }),
          ]
        : []),
      ...STRANDS.map((color, k) =>
        path(
          linesOf(all.filter((p) => p.of === k)).flatMap((l) =>
            P.polyline(moved(l, at)),
          ),
          {
            key: `strand${k}`,
            fill: null,
            stroke: color,
            width: DNA_WIDE,
            cap: "butt",
            join: "round",
          },
        ),
      ),
    ],
    opacity,
  );
}
/** How far the cancer cell has gone to pieces, 0 to 1. */
export const diedAt = (after: number): number => eased(after, 3.1, 3.9);

function inCells(b: RadiationBuild): Element[] {
  const { after } = b;
  const split = eased(after, ...PARTS);
  const opens = eased(after, ...OPENS);
  const died = diedAt(after);
  const lit = eased(after, 0.05, 0.3) * (1 - eased(after, 0.75, 1));
  const cell = (
    which: "healthy" | "cancer",
    fill: string,
    open: number,
    opacity: number,
  ): Element[] => {
    const at = CELLS[which];
    const loop = outlineOfCell(
      at,
      which === "healthy" ? 0.4 : 2,
      which === "cancer" ? split : 0,
    );
    return part(
      which === "healthy" ? "healthyCell" : "cancerCell",
      [
        facets([loop], fill, { key: "body" }),
        path(closedAll([loop]), {
          key: "membrane",
          fill: null,
          stroke: BODY.membrane,
          width: 0.06,
          join: "round",
        }),
        ...(open >= 1
          ? []
          : [
              group(
                { key: "nucleus", ...(open > 0 ? { opacity: 1 - open } : {}) },
                [
                  dots([[...at, NUCLEUS_R]], HUE.nucleus, { key: "inside" }),
                  hoops([[...at, NUCLEUS_R]], HUE.nucleusEdge, 0.05, {
                    key: "envelope",
                  }),
                ],
              ),
            ]),
      ],
      opacity,
    );
  };
  const whole = 1 - eased(died, 0.1, 0.6);
  return [
    ...cell("healthy", BODY.cell, 0, 1),
    ...cell("cancer", BODY.cancer, opens, whole),
    ...remains(died),
    ...dna("healthy", after, 1),
    ...dna("cancer", after, whole),
    ...part(
      "rays",
      [
        facets(
          [CELLS.healthy, CELLS.cancer].flatMap((c) =>
            [-0.75, 0.05, 0.85].map((x): Vec[] => [
              [c[0] + x - 0.55, c[1] + 2.75],
              [c[0] + x - 0.45, c[1] + 2.75],
              [c[0] + x + 0.55, c[1] - 2.65],
              [c[0] + x + 0.45, c[1] - 2.65],
            ]),
          ),
          HUE.beam,
          { key: "body" },
        ),
      ],
      0.85 * lit,
    ),
    word("healthySaid", "a healthy cell", [CELLS.healthy[0], 2.4], 0.36),
    word(
      "cancerSaid",
      died > 0.5 ? "the cancer cell, in pieces" : "a cancer cell",
      [CELLS.cancer[0], 2.4],
      0.36,
    ),
  ];
}
/** What the cancer cell leaves, each piece whole within its membrane. */
function remains(died: number): Element[] {
  if (died <= 0.1) {
    return [];
  }
  const all = Array.from({ length: 8 }, (_, i) => {
    const far = i === 0 ? 0 : lerp(1, 1.28, died) * (0.96 + 0.1 * hashed(i, 4));
    const p = spoke(CELLS.cancer, far, (i / 7) * TAU + 0.3);
    return [...p, 0.4 + 0.13 * hashed(i, 9)] as const;
  });
  return part(
    "remains",
    [
      dots(all, mix(BODY.cancer, HUE.spent, 0.45), { key: "pieces" }),
      hoops(all, BODY.membrane, 0.035, { key: "membranes" }),
      dots(
        all.flatMap(([x, y, r], i) =>
          i % 3 === 2 ? [] : [[x + 0.08, y - 0.05, 0.4 * r] as const],
        ),
        BODY.chromosomes,
        { key: "dna" },
      ),
    ],
    eased(died, 0.1, 0.6),
  );
}

// ----- A week of it --------------------------------------------------------------------------------------------

export const CELLS_DRAWN = 48;
/** What a treatment leaves able to divide: exp(-αd - βd²) for 2 Gy, α 0.15, α/β 10. */
export const LEFT_EACH = libm.exp(-0.15 * 2 - 0.015 * 4);
export const TREATED: readonly number[] = [0, 1, 2, 3, 4];
/** How many of the tumor's cells drawn can still divide after `n` treatments. */
export const ableAfter = (n: number): number => {
  let share = 1;
  for (let i = 0; i < n; i++) {
    share *= LEFT_EACH;
  }
  return Math.round(CELLS_DRAWN * share);
};
/** Within a day, the beam is on, and then what can mend does, by the next. */
const ON = [0.1, 0.22, 0.3] as const;
const treatmentsBy = (day: number): number =>
  TREATED.filter((d) => day >= d + ON[1]).length;

const PATCH = { w: 6.3, h: 3.75 } as const;
export const PATCHES = {
  healthy: [-3.85, 0.25] as Vec,
  tumor: [3.85, 0.25] as Vec,
};
const GRID = { cols: 8, rows: 6 } as const;
interface Tissue {
  readonly at: readonly Vec[];
  readonly loops: readonly (readonly Vec[])[];
  /** The cells in the order they are lost. */
  readonly order: readonly number[];
}
/** Each patch's cells, packed once: they keep their places as the days go. */
const TISSUE: Readonly<Record<"healthy" | "tumor", Tissue>> = (() => {
  const make = (which: "healthy" | "tumor", uneven: number): Tissue => {
    const c = PATCHES[which];
    const [dx, dy] = [PATCH.w / GRID.cols, PATCH.h / GRID.rows];
    const sites = Array.from({ length: CELLS_DRAWN }, (_, k) => {
      const [i, j] = [k % GRID.cols, Math.floor(k / GRID.cols)];
      const off = j % 2 === 0 ? -0.2 : 0.2;
      return {
        at: [
          c[0] +
            (i - (GRID.cols - 1) / 2 + off) * dx * 0.95 +
            uneven * (hashed(k, 3) - 0.5),
          c[1] + (j - (GRID.rows - 1) / 2) * dy + uneven * (hashed(k, 5) - 0.5),
        ] as Vec,
        r: 0.66,
      };
    });
    const box = [
      c[0] - PATCH.w / 2,
      c[1] - PATCH.h / 2,
      c[0] + PATCH.w / 2,
      c[1] + PATCH.h / 2,
    ] as const;
    const loops = packed(sites, (l) => boxed(l, box));
    const order = sites
      .map((_, k) => k)
      .toSorted((a, b) => hashed(a, 17) - hashed(b, 17));
    return { at: sites.map((s) => s.at), loops, order };
  };
  return { healthy: make("healthy", 0.1), tumor: make("tumor", 0.16) };
})();

export interface DayCell {
  /** 0 the DNA whole, 1 broken. */
  readonly broken: number;
  /** Whether it can divide again. */
  readonly able: boolean;
  /** 0 there, 1 gone. */
  readonly gone: number;
}
/** What each cell of a patch is on a day. */
export function cellsOn(which: "healthy" | "tumor", day: number): DayCell[] {
  const n = treatmentsBy(day);
  const { order } = TISSUE[which];
  const last = Math.max(-1, ...TREATED.filter((d) => day >= d + ON[0]));
  const since = day - last;
  const fresh =
    last < 0 ? 0 : eased(since, ON[0], ON[1]) * (1 - eased(since, 0.4, 0.95));
  const out: DayCell[] = Array.from({ length: CELLS_DRAWN });
  order.forEach((k, place) => {
    if (which === "healthy") {
      // One is lost in the week, and the one beside it divides to fill its place.
      const lost = place === 0;
      out[k] = {
        broken: lost && day >= 1 + ON[1] && day < 5.2 ? 1 : fresh,
        able: !lost || day < 1 + ON[1] || day >= 5.2,
        gone: lost ? eased(day, 4, 4.8) * (1 - eased(day, 5.3, 6)) : 0,
      };
      return;
    }
    // The last in the order are the first to be past mending.
    const hit = TREATED.findIndex(
      (_, i) => CELLS_DRAWN - 1 - place < CELLS_DRAWN - ableAfter(i + 1),
    );
    const able = hit < 0 || hit >= n;
    const from = hit < 0 ? 99 : TREATED[hit]! + 4.4 + 5 * hashed(k, 23);
    out[k] = {
      broken: able ? fresh : 1,
      able,
      gone: eased(day, from, from + 0.6),
    };
  });
  return out;
}
export const ableOn = (day: number): number =>
  cellsOn("tumor", day).filter((c) => c.able).length;

function patchOf(which: "healthy" | "tumor", day: number): Element[] {
  const t = TISSUE[which];
  const cells = cellsOn(which, day);
  const c = PATCHES[which];
  const fill = which === "healthy" ? colorOf(0) : colorOf(4);
  const there = cells.flatMap((s, k) =>
    s.gone >= 0.98 ? [] : [{ ...s, k, loop: t.loops[k]!, at: t.at[k]! }],
  );
  const shrunk = (l: readonly Vec[], at: Vec, gone: number): Vec[] =>
    gone <= 0
      ? [...l]
      : l.map((p): Vec => [
          lerp(p[0], at[0], 0.85 * gone),
          lerp(p[1], at[1], 0.85 * gone),
        ]);
  const bodiesOf = (able: boolean, color: string, key: string): Element[] => {
    const loops = there
      .filter((s) => s.able === able)
      .map((s) => shrunk(s.loop, s.at, s.gone));
    return loops.length === 0
      ? []
      : [
          facets(loops, color, { key }),
          path(closedAll(loops), {
            key: `${key}Membranes`,
            fill: null,
            stroke: BODY.membrane,
            width: 0.03,
            join: "round",
          }),
        ];
  };
  const r = 0.165;
  const hurt = there.filter((s) => s.broken > 0.02 && s.gone < 0.5);
  return [
    ...part(which === "healthy" ? "healthyTissue" : "tumorCells", [
      facets(
        [
          boxLoop(
            c[0] - PATCH.w / 2,
            c[1] - PATCH.h / 2,
            c[0] + PATCH.w / 2,
            c[1] + PATCH.h / 2,
          ),
        ],
        HUE.tissue,
        { key: "ground" },
      ),
      ...bodiesOf(true, fill, "able"),
      ...bodiesOf(false, HUE.spent, "spent"),
      ...cores(
        there
          .filter((s) => s.gone < 0.9)
          .map((s) => ({ at: s.at, r: r * (1 - 0.8 * s.gone), changes: 0 })),
      ),
    ]),
    ...part(which === "healthy" ? "healthyBreaks" : "tumorBreaks", [
      ...(hurt.length === 0
        ? []
        : [
            path(
              hurt.flatMap((s) => {
                const w = 0.95 * r * s.broken;
                return P.polyline([
                  add(s.at, [-0.5 * w, w]),
                  add(s.at, [0.3 * w, 0.25 * w]),
                  add(s.at, [-0.3 * w, -0.25 * w]),
                  add(s.at, [0.5 * w, -w]),
                ]);
              }),
              {
                key: "cracks",
                fill: null,
                stroke: HUE.broken,
                width: 0.055,
                cap: "round",
                join: "round",
              },
            ),
          ]),
    ]),
  ];
}
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const WEEK = { y0: -3.1, y1: -2.55, w: 1.5 } as const;
const dayX = (day: number): number => (day - 3.5) * WEEK.w;
function week(day: number): Element[] {
  return [
    group({ key: "week" }, [
      facets(
        DAYS.map((_, i) =>
          boxLoop(dayX(i) + 0.05, WEEK.y0, dayX(i + 1) - 0.05, WEEK.y1),
        ),
        HUE.tissue,
        { key: "days" },
      ),
      ...(day <= 0
        ? []
        : [
            facets(
              DAYS.flatMap((_, i) => {
                const u = clamp(day - i);
                return u <= 0
                  ? []
                  : [
                      boxLoop(
                        dayX(i) + 0.05,
                        WEEK.y0 - 0.14,
                        lerp(dayX(i) + 0.05, dayX(i + 1) - 0.05, u),
                        WEEK.y0 - 0.04,
                      ),
                    ];
              }),
              HUE.beam,
              { key: "gone" },
            ),
          ]),
      dots(
        TREATED.map(
          (d) => [dayX(d) + 0.3, (WEEK.y0 + WEEK.y1) / 2, 0.11] as const,
        ),
        HUE.given,
        { key: "treatments" },
      ),
      ...DAYS.map((d, i) =>
        word(
          `day${i}`,
          d,
          [dayX(i) + (i < 5 ? 0.88 : 0.75), (WEEK.y0 + WEEK.y1) / 2 - 0.11],
          0.3,
          "center",
          HUE.said,
        ),
      ),
    ]),
    word("weekSaid", "a dot is", [dayX(7) + 0.1, WEEK.y0 + 0.32], 0.26, "left"),
    word(
      "weekToo",
      "a treatment",
      [dayX(7) + 0.1, WEEK.y0 + 0.02],
      0.26,
      "left",
    ),
  ];
}
function overDays(b: RadiationBuild): Element[] {
  const { day } = b;
  const last = TREATED.findLast((d) => day >= d + ON[0]);
  const u = last === undefined ? 1 : day - last;
  const lit = eased(u, ON[0], 0.16) * (1 - eased(u, ON[1], ON[2]));
  return [
    ...patchOf("healthy", day),
    ...patchOf("tumor", day),
    ...part(
      "beam",
      [
        facets(
          [PATCHES.healthy, PATCHES.tumor].map((c) =>
            boxLoop(
              c[0] - PATCH.w / 2,
              c[1] - PATCH.h / 2,
              c[0] + PATCH.w / 2,
              c[1] + PATCH.h / 2,
            ),
          ),
          HUE.beam,
          { key: "body" },
        ),
      ],
      0.38 * lit,
    ),
    word(
      "healthySaid",
      "healthy cells beside it",
      [PATCHES.healthy[0], 2.4],
      0.36,
    ),
    word("cancerSaid", "cancer cells", [PATCHES.tumor[0], 2.4], 0.36),
    word(
      "healthyLeft",
      "nearly all mend by the next day",
      [PATCHES.healthy[0], -2.05],
      0.32,
    ),
    word(
      "cancerLeft",
      `can still divide: ${ableOn(day)} of ${CELLS_DRAWN}`,
      [PATCHES.tumor[0], -2.05],
      0.32,
      "center",
      HUE.tumor,
    ),
    ...week(day),
  ];
}

// ----- The words ------------------------------------------------------------------------------------------------

function said(b: RadiationBuild): readonly [string, string] {
  if (b.shows === "many sides") {
    return [
      "A little from each side",
      "Each beam gives some of its dose on the way through. Where they all cross, it adds up.",
    ];
  }
  if (b.shows === "one side") {
    return [
      "The same dose, all from one side",
      "A beam weakens as it goes in, so what it goes through first gets more than the tumor does.",
    ];
  }
  if (b.shows === "days") {
    return b.day < 5
      ? [
          "A small part each weekday",
          "Healthy cells mostly mend before the next one. The cancer falls behind.",
        ]
      : [
          "Then the weekend, and often more weeks",
          "Some cancer cells can still divide, so it goes on. How many weeks differs.",
        ];
  }
  return (
    [
      [
        "Two cells, and the DNA in them",
        "It is drawn as four pieces, so that each can be followed.",
      ],
      [
        "The radiation breaks the DNA in both",
        "Nothing is felt while it is given.",
      ],
      [
        "The healthy cell mends its DNA",
        "The cancer cell mends badly: ends joined to the wrong ends, or not at all.",
      ],
      [
        "The cancer cell tries to divide",
        "Its DNA is wrongly joined, and won't part evenly.",
      ],
      [
        "The cancer cell dies",
        "This takes days or weeks, so a tumor doesn't vanish on the day.",
      ],
    ] as const
  )[Math.min(AFTER_LAST, Math.floor(b.after + 0.7))]!;
}
const words = (b: RadiationBuild): Element[] => {
  const [one, two] = said(b);
  return [
    word("title", one, [-7.45, 3.85], 0.44, "left"),
    word("titleToo", two, [-7.45, 3.35], 0.34, "left"),
    ...(b.shows === "many sides" || b.shows === "one side"
      ? [
          word("personSaid", "a person,", [-7.45, 2.62], 0.28, "left"),
          word("personToo", "cut across", [-7.45, 2.28], 0.28, "left"),
          word("machineSaid", "the machine", [-7.45, -2.85], 0.28, "left"),
          word(
            "machineToo",
            b.shows === "one side" ? "stays at the top" : "goes around",
            [-7.45, -3.19],
            0.28,
            "left",
          ),
        ]
      : []),
  ];
};

// ----- The drawing -----------------------------------------------------------------------------------------------

const picture = (b: RadiationBuild): Element[] =>
  b.shows === "cell"
    ? inCells(b)
    : b.shows === "days"
      ? overDays(b)
      : [...across(b), ...scale(b)];
export const drawRadiationTherapy = (b: RadiationBuild): Element[] => [
  group(
    { key: "radiationTherapy", trueColor: true, scaleWidth: true },
    lined(
      [...picture(b), ...words(b)],
      b.outline,
      [
        "person",
        "machine",
        "healthyCell",
        "cancerCell",
        "healthyTissue",
        "tumorCells",
      ],
      ["body", "head", "ground"],
    ),
  ),
];
export const RADIATION_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.4, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function radiationAnchors(b: RadiationBuild): Record<string, Vec> {
  const here = drawnKeys(drawRadiationTherapy({ ...b, outline: undefined }));
  const a = machineAt(b.shows, b.given);
  const first = cellOf("tumor", b.day);
  const all: Record<string, Vec> =
    b.shows === "cell"
      ? {
          healthyCell: add(CELLS.healthy, [-2.3, 0]),
          cancerCell: add(CELLS.cancer, [-2.3, 0]),
          healthyDna: add(CELLS.healthy, strandAt(3)[4]!),
          cancerDna: add(
            CELLS.cancer,
            piecesAt("cancer", b.after).find((p) => p.of === 3)!.line[3]!,
          ),
          rays: add(CELLS.healthy, [0.05, 0]),
          remains: add(CELLS.cancer, [0.3, -0.25]),
        }
      : b.shows === "days"
        ? {
            healthyTissue: [
              PATCHES.healthy[0] - PATCH.w / 2 + 0.3,
              PATCHES.healthy[1],
            ],
            tumorCells: first,
            week: [dayX(6) + 0.2, WEEK.y1 - 0.1],
            beam: add(PATCHES.tumor, [0.4, 0.3]),
          }
        : {
            person: [ACROSS.at[0] - ACROSS.a + 0.12, ACROSS.at[1]],
            tumor: TUMOR[6]!,
            machine: byMachine(a, (FACE + BACK) / 2 + 0.1, 0),
            beam: byMachine(a, FACE - 0.12, 0),
            table: [ACROSS.at[0] - 1.2, ACROSS.at[1] - ACROSS.b - 0.12],
            // The first beam's dose shows under the skin before it does in the tumor.
            dose:
              doseAt(b.shows, b.given, AIM) > STEPS[0]![0] + 0.02 ? AIM : ENTRY,
            scale: [(SCALE.x0 + SCALE.x1) / 2, onScale(0.6)],
            sides: byMachine(sideOf(b.shows, 0), TRACK, 0),
            track: byMachine(a + 0.5 * (TAU / BEAMS), TRACK, 0),
          };
  return Object.fromEntries(Object.entries(all).filter(([k]) => here.has(k)));
}
/** A cell of a patch that is there all week, in from its edge. */
function cellOf(which: "healthy" | "tumor", _day: number): Vec {
  const { at, order } = TISSUE[which];
  return add(at[order[0]!]!, [0.3, 0]);
}

const DRAWN: Readonly<Record<string, string>> = {
  person: 'is drawn with "shows": "many sides" or "one side"',
  tumor: 'is drawn with "shows": "many sides" or "one side"',
  machine: 'is drawn with "shows": "many sides" or "one side"',
  table: 'is drawn with "shows": "many sides" or "one side"',
  scale: 'is drawn with "shows": "many sides" or "one side"',
  dose: 'is drawn with "shows": "many sides", once a beam has been given, as at "given" 7',
  sides:
    'is drawn with "shows": "many sides", once a beam has been given, as at "given" 7',
  beam: 'is drawn with "shows": "many sides" while a beam is on, as at "given" 0.7',
  healthyCell: 'is drawn with "shows": "cell"',
  cancerCell: 'is drawn with "shows": "cell", until it dies, as at "after" 2',
  healthyDna: 'is drawn with "shows": "cell"',
  cancerDna: 'is drawn with "shows": "cell", until it dies, as at "after" 2',
  rays: 'is drawn with "shows": "cell" as the DNA is broken, as at "after" 0.5',
  remains: 'is drawn with "shows": "cell" at "after" 4',
  healthyTissue: 'is drawn with "shows": "days"',
  tumorCells: 'is drawn with "shows": "days"',
  week: 'is drawn with "shows": "days"',
};
const props = z.object({
  asset: z.string().optional(),
  /** "many sides" and "one side" the same dose across a person; "cell" what it does to DNA; "days" a week of treatments. */
  shows: z.enum(RADIATION_VIEWS).default("many sides"),
  /** How many of the 7 parts of one treatment have been given, 0 to 7. */
  given: z.number().default(BEAMS),
  /** In the cells: 0 the DNA whole, 1 broken, 2 mended or not, 3 the cancer cell dividing, 4 dead. */
  after: z.number().default(2),
  /** How many days of the week have gone, 0 to 7. */
  day: z.number().default(DAY_LAST),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): RadiationBuild {
  for (const [prop, last, first, end] of [
    ["given", BEAMS, "nothing given", "the whole treatment"],
    ["after", AFTER_LAST, "the DNA whole", "the cancer cell dead"],
    ["day", DAY_LAST, "before the first treatment", "a week gone"],
  ] as const) {
    if (p[prop] < 0 || p[prop] > last) {
      throw new RenderError(
        `"${prop}" goes from 0, ${first}, to ${last}, ${end}, and not ${p[prop]}`,
        prop,
      );
    }
  }
  return {
    shows: p.shows,
    given: p.given,
    after: p.after,
    day: p.day,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const RadiationTherapy = component({
  describe:
    "How radiation therapy works: beams from many sides that add up where they cross, on a map of the dose; what they do to the DNA of a healthy cell and a cancer cell; and a week of small treatments.",
  props,
  presets: "asset",
  render: (p: Props) => drawRadiationTherapy(buildOf(p)),
  anchors: (p: Props) => radiationAnchors(buildOf(p)),
  bounds: () => RADIATION_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawRadiationTherapy({ ...p, outline: undefined }));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
