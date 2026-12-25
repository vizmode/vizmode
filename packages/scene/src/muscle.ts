/**
 * MuscleFiber: how a skeletal muscle shortens (notebooks/assets.md, "the
 * body's cells"), at two scales. A `fiber` is one muscle cell, its
 * membrane cut back from the myofibrils that fill it; a `sarcomere` is
 * one unit of a myofibril, its filaments side by side.
 *
 * Neither is Cell's. What a cell is drawn from there, an outline with
 * organelles placed within it, is the least of a muscle fiber, whose
 * form is a lattice repeated along its length; and the same lattice, the
 * lengths of its filaments and how far they overlap, draws both scales.
 *
 * `contract` is counted, at rest on whole numbers: 0 relaxed, 1 its
 * calcium let out, 2 shortened, 3 relaxed again. The filaments slide and
 * keep their lengths, so only the bands they leave uncovered narrow.
 *
 * Along the fiber the drawing is to scale, in the lengths a source
 * gives; across it nothing is.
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
  TAU,
  boxOf,
  darker,
  dots,
  facets,
  lighter,
  mid,
  ramp,
  ribbon,
  rings,
  roundOutline,
  soft,
  strokes,
} from "./cell-geom.ts";
import { lined, part, unnamed } from "./cell-draw.ts";
import { mitochondria } from "./cell-organelles.ts";
import { drawnKeys } from "./unseen.ts";

// ----- The lattice ---------------------------------------------------------------------

/**
 * Lengths in micrometers, of a human forearm's muscle (Lieber, Loren and
 * Friden 1994): its thick filaments, and its thin ones from the Z disc;
 * and the sarcomere between its Z discs, relaxed and shortened, within
 * the 2.44 to 3.33 it works over.
 */
export const THICK = 1.66;
export const THIN = 1.3;
export const RELAXED = 3.2;
export const SHORTENED = 2.6;
/** Half the middle of a thick filament that bears no heads: judged. */
const BARE = 0.09;

/** The places `contract` rests at, the last before it comes round to the first. */
export const CONTRACT_STEPS: readonly string[] = [
  "relaxed",
  "calcium let out",
  "shortened",
];

const FORMS = ["fiber", "sarcomere"] as const;
type Form = (typeof FORMS)[number];

const PAINTED = [
  "sarcolemma",
  "sarcoplasm",
  "nuclei",
  "thickFilaments",
  "thinFilaments",
  "regulators",
  "titin",
  "zDiscs",
  "mLine",
  "aBand",
  "iBand",
  "hZone",
  "sarcoplasmicReticulum",
  "tTubules",
  "mitochondria",
  "calcium",
  "signal",
] as const;
type Colors = Readonly<Record<(typeof PAINTED)[number], string>>;

export const PALETTE: Colors = {
  sarcolemma: "#c4705a",
  sarcoplasm: "#8e3b34",
  nuclei: "#7c62b0",
  thickFilaments: "#9c2f45",
  thinFilaments: "#3f74b0",
  regulators: "#d9a12c",
  titin: "#2f8f6f",
  zDiscs: "#4a3b5e",
  mLine: "#54366b",
  aBand: "#c9604f",
  iBand: "#f3cdb6",
  hZone: "#dd8d78",
  sarcoplasmicReticulum: "#4f9fb5",
  tTubules: "#e0b23c",
  mitochondria: "#b9472f",
  calcium: "#2c9a5b",
  signal: "#f08a00",
};

export interface MuscleBuild {
  readonly form: Form;
  readonly contract: number;
  readonly colors: Colors;
  readonly outline?: string;
}

/** What the fiber is doing at a count: each from 0 to 1. */
export interface Pull {
  readonly c: number;
  /** A sarcomere's length, micrometers. */
  readonly long: number;
  /** How far the calcium is out, and how far the heads have hold. */
  readonly calcium: number;
  readonly held: number;
}

export function pullAt(contract: number): Pull {
  const n = CONTRACT_STEPS.length;
  const c = contract - Math.floor(contract / n) * n;
  const short = ramp(c, 1.05, 2) * (1 - ramp(c, 2.3, 3));
  return {
    c,
    long: lerp(RELAXED, SHORTENED, short),
    calcium: ramp(c, 0.45, 0.95) * (1 - ramp(c, 2.05, 2.6)),
    held: ramp(c, 0.8, 1) * (1 - ramp(c, 2.1, 2.4)),
  };
}

/**
 * A sarcomere's filaments and bands about its middle, micrometers: where
 * each begins and ends. The filaments only move: what changes length is
 * the room between them.
 */
export function lattice(
  long: number,
  thick = THICK,
  thin = THIN,
): {
  readonly thick: readonly [number, number];
  readonly thin: readonly (readonly [number, number])[];
  readonly aBand: readonly [number, number];
  readonly hZone: readonly [number, number];
  /** Half the I band on its side of the Z disc. */
  readonly iBand: number;
} {
  const z0 = long / 2;
  const clear = Math.max(0, z0 - thin);
  return {
    thick: [-thick / 2, thick / 2],
    thin: [
      [-z0, thin - z0],
      [z0 - thin, z0],
    ],
    aBand: [-thick / 2, thick / 2],
    hZone: [-clear, clear],
    iBand: z0 - thick / 2,
  };
}

interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

const some = <T>(xs: readonly T[], f: () => Element[]): Element[] =>
  xs.length === 0 ? [] : f();

// ----- A sarcomere --------------------------------------------------------------------------

/** Drawing units to a micrometer along it: 2 long, relaxed, Z disc to Z disc. */
const U = 2 / RELAXED;
/** How much of each sarcomere beyond the Z discs is drawn. */
const MORE = 0.15;
const THICK_ROWS = [-0.36, 0, 0.36];
const THIN_ROWS = [-0.54, -0.18, 0.18, 0.54];
const HIGH = 0.64;
/** Half how thick each filament is drawn. */
const MYOSIN = 0.034;
const ACTIN = 0.024;

const box = (x0: number, x1: number, high: number): Vec[] => [
  [x0, -high],
  [x1, -high],
  [x1, high],
  [x0, high],
];

/** One sarcomere's filaments, side by side, as many as it is given rows for. */
export interface Filaments {
  readonly colors: Colors;
  /** Its length, and its filaments', in micrometers. */
  readonly long: number;
  readonly thick: number;
  readonly thin: number;
  readonly thickRows: readonly number[];
  readonly thinRows: readonly number[];
  /** Half its height, drawn. */
  readonly high: number;
  readonly calcium: number;
  /** How far head `k` has hold, counted along each row in turn. */
  readonly held: (k: number) => number;
  /** Where in `contract` its heads are, as they bind and let go; without it they hold still. */
  readonly count?: number;
  /** The color of a head that has hold, where they are told apart. */
  readonly holding?: string;
}
/** The heads along one thick filament. */
export const HEADS = 28;

const sarcomere = (b: MuscleBuild): Drawing => {
  const p = pullAt(b.contract);
  return filaments({
    colors: b.colors,
    long: p.long,
    thick: THICK,
    thin: THIN,
    thickRows: THICK_ROWS,
    thinRows: THIN_ROWS,
    high: HIGH,
    calcium: p.calcium,
    held: () => p.held,
    count: p.c,
  });
};

export function filaments(p: Filaments): Drawing {
  const c = p.colors;
  const L = lattice(p.long, p.thick, p.thin);
  const zx = (p.long / 2) * U;
  const end = zx + MORE;
  const [a0, a1] = [L.aBand[0] * U, L.aBand[1] * U];
  const [h0, h1] = [L.hZone[0] * U, L.hZone[1] * U];

  // ----- Thin filaments: beads of actin, with what covers their sites.
  const beads: [number, number, number][] = [];
  const guards: Vec[][] = [];
  const troponin: [number, number, number][] = [];
  const sites: Vec[] = [];
  const open = p.calcium;
  for (const y of p.thinRows) {
    for (const side of [-1, 1] as const) {
      const long = p.thin * U;
      const bead = 0.0258;
      for (let i = 0; i * bead < long - 0.01; i++) {
        beads.push([
          side * (zx - i * bead - 0.013),
          y + (i % 2 === 0 ? 0.0085 : -0.0085),
          0.0152,
        ]);
      }
      // On into the next sarcomere, cut where the drawing ends.
      for (let i = 0; i * bead < MORE - 0.014; i++) {
        beads.push([
          side * (zx + i * bead + 0.013),
          y + (i % 2 === 0 ? 0.0085 : -0.0085),
          0.0152,
        ]);
      }
      const off = 0.003 + 0.013 * open;
      guards.push([
        [side * (zx - 0.02), y + off],
        [side * (zx - long / 2), y + off],
        [side * (zx - long + 0.012), y + off],
      ]);
      // None by the free end, where two thin filaments can meet.
      for (let k = 0; 0.11 + (k + 0.45) * 0.125 < long; k++) {
        const x = side * (zx - 0.11 - k * 0.125);
        troponin.push([x, y + off + 0.004, 0.0135]);
        sites.push([x, y + off + 0.028]);
      }
    }
  }

  // ----- Thick filaments, and their heads.
  const necks: Vec[][] = [];
  const heads: Vec[][] = [];
  const holding: Vec[][] = [];
  const first = BARE * U + 0.03;
  const reach = 0.18 - MYOSIN - ACTIN;
  const last = (p.thick / 2) * U - 0.02;
  const n = HEADS / 4;
  let k = 0;
  p.thickRows.forEach((y, row) => {
    for (const way of [-1, 1] as const) {
      for (const up of [-1, 1] as const) {
        for (let i = 0; i < n; i++) {
          const x = lerp(first, last, (i + (up > 0 ? 0 : 0.5)) / (n - 0.5));
          // Each head binds, swings the thin filament inward, lets go
          // and binds on, all of them at their own moments.
          const at = p.count ?? 1;
          const own =
            hashed(i + 10 * row, up + 2 * way + 5) *
            ramp(at, 1, 1.12) *
            (1 - ramp(at, 1.88, 2));
          const turn = 3 * ramp(at, 1.02, 2) + own;
          const held = p.held(k++);
          const t = turn >= 3 ? 0.5 : turn - Math.floor(turn);
          const on = t <= 0.5 ? 1 : 1 - libm.sin((t - 0.5) * TAU) * 0.55;
          const swing = t <= 0.5 ? lerp(1, -1, t * 2) : lerp(-1, 1, t * 2 - 1);
          const out = lerp(0.036, (reach - 0.014) * on, held);
          const lean = lerp(0.052, 0.03 * swing, held);
          const root: Vec = [way * x, y + up * MYOSIN * 0.7];
          const head: Vec = [root[0] + way * lean, y + up * (MYOSIN + out)];
          necks.push([
            root,
            [root[0] + way * lean * 0.4, y + up * (MYOSIN + out * 0.45)],
            head,
          ]);
          const tilt = way * lerp(0.9, 0.55 * swing, held);
          (p.holding !== undefined && held > 0.5 ? holding : heads).push(
            Array.from({ length: 10 }, (_, k): Vec => {
              const q = (k / 10) * TAU;
              const [ex, ey] = [0.0125 * libm.cos(q), 0.021 * libm.sin(q)];
              const [co, si] = [libm.cos(tilt * up), libm.sin(tilt * up)];
              return [head[0] + ex * co + ey * si, head[1] + ey * co - ex * si];
            }),
          );
        }
      }
    }
  });
  const rods = p.thickRows.map((y) =>
    ribbon(
      [
        [a0 + 0.02, y],
        [a0 / 2, y],
        [0, y],
        [a1 / 2, y],
        [a1 - 0.02, y],
      ],
      (u) => (u === 0 || u === 1 ? 0.018 : MYOSIN),
    ),
  );
  const grain = p.thickRows.flatMap((y) =>
    [-0.4, 0.4].map((k): Vec[] => [
      [a0 + 0.05, y + k * MYOSIN],
      [0, y + k * MYOSIN],
      [a1 - 0.05, y + k * MYOSIN],
    ]),
  );

  // ----- Titin, a spring from each end of a thick filament to the Z disc.
  const springs = p.thickRows.flatMap((y) =>
    ([-1, 1] as const).flatMap((side) => {
      const coil = (x0: number, x1: number, turns: number): Vec[] =>
        Array.from({ length: turns * 2 + 1 }, (_, i): Vec => [
          side * lerp(x0, x1, i / (turns * 2)),
          y + (i === 0 || i === turns * 2 ? 0 : i % 2 === 0 ? -0.02 : 0.02),
        ]);
      return [coil(a1 - 0.005, zx, 7), coil(zx, end, 3)];
    }),
  );

  // ----- Calcium, in from the store round the myofibril and back to it.
  const ions = sites.map((s, i): readonly [number, number, number] => {
    const from: Vec = [
      s[0] + (hashed(i, 2) - 0.5) * 0.16,
      (s[1] > 0 ? 1 : -1) * (p.high - 0.03),
    ];
    const q = mid(from, s, p.calcium);
    return [q[0], q[1], 0.0125];
  });
  const zig = (x: number): Vec[] =>
    Array.from({ length: 15 }, (_, i): Vec => [
      x + (i % 2 === 0 ? -0.016 : 0.016),
      lerp(-p.high + 0.02, p.high - 0.02, i / 14),
    ]);
  const cross = ([x0, y0]: Vec, [x1, y1]: Vec): Vec[] => [
    [x0, y0],
    [(x0 + x1) / 2, (y0 + y1) / 2],
    [x1, y1],
  ];
  return {
    els: [
      ...part("iBand", [
        facets([box(-end, end, p.high)], c.iBand),
        strokes(
          [-1, 1].map((s) => cross([-end, s * p.high], [end, s * p.high])),
          darker(c.iBand, 0.1),
          0.012,
        ),
      ]),
      ...part("aBand", [
        facets([box(a0, a1, p.high)], mix(c.aBand, "#ffffff", 0.52)),
      ]),
      ...part(
        "hZone",
        h1 - h0 < 0.02
          ? []
          : [facets([box(h0, h1, p.high)], mix(c.hZone, "#ffffff", 0.62))],
      ),
      ...part("titin", [strokes(springs, c.titin, 0.013)]),
      ...part("zDiscs", [strokes([zig(-zx), zig(zx)], c.zDiscs, 0.034)]),
      ...part("thinFilaments", [
        dots(beads, c.thinFilaments, { key: "actin" }),
        strokes(guards, c.regulators, 0.009, { key: "tropomyosin" }),
        dots(troponin, darker(c.regulators, 0.12), { key: "troponin" }),
      ]),
      ...part("thickFilaments", [
        ...part("myosinHeads", [
          strokes(necks, darker(c.thickFilaments, 0.03), 0.011),
          soft(heads, lighter(c.thickFilaments, 0.1)),
          ...(p.holding === undefined || holding.length === 0
            ? []
            : [soft(holding, p.holding, { key: "holding" })]),
        ]),
        ...part("myosin", [
          soft(rods, c.thickFilaments, { key: "rods" }),
          strokes(grain, lighter(c.thickFilaments, 0.1), 0.007),
        ]),
      ]),
      // It holds the thick filaments side by side, so it crosses them.
      ...part("mLine", [
        strokes(
          [-0.018, 0, 0.018].map((x) =>
            cross([x, -p.high + 0.04], [x, p.high - 0.04]),
          ),
          c.mLine,
          0.009,
        ),
      ]),
      ...part(
        "calcium",
        p.calcium <= 0.02 ? [] : [dots(ions, c.calcium)],
        Math.min(1, p.calcium * 3),
      ),
    ],
    anchors: {
      mLine: [0, 0],
      zDisc: [zx, 0],
      zDiscLeft: [-zx, 0],
      tip: [L.thin[1]![0] * U, p.thinRows.find((y) => y > 0)!],
    },
  };
}

// ----- A fiber ------------------------------------------------------------------------------------

/** Where its membrane is cut back to, and where its inner net is, at rest. */
const CUT = -0.3;
const NET = 0.3;
const R = 0.43;
/** How wide the round of a section looks, over its height. */
const ROUND = 0.26;
/** A sarcomere's length in the drawing, at rest: far larger than life. */
const UNIT = 0.33;

/** A myofibril: its middle's height, its half breadth, and how far it reaches. */
interface Fibril {
  readonly y: number;
  readonly r: number;
  readonly to: number;
}
/** Back to front, as they lie in the bundle. */
const FIBRILS: readonly Fibril[] = [
  { y: 0.275, r: 0.125, to: 0.82 },
  { y: -0.275, r: 0.125, to: 0.9 },
  { y: 0, r: 0.125, to: 0.98 },
  { y: 0.145, r: 0.13, to: 0.56 },
  { y: -0.145, r: 0.13, to: 0.7 },
];

/** The near half of a section across it at x, top to bottom, bowed back. */
const rim = (x: number, y: number, r: number, n = 16): Vec[] =>
  Array.from({ length: n + 1 }, (_, i): Vec => {
    const a = Math.PI / 2 + (i / n) * Math.PI;
    return [x + ROUND * r * libm.cos(a), y + r * libm.sin(a)];
  });

/** A band round it from x0 to x1. */
const band = (x0: number, x1: number, y: number, r: number): Vec[] => [
  ...rim(x0, y, r),
  ...rim(x1, y, r).toReversed(),
];

const face = (x: number, y: number, r: number): Vec[] =>
  Array.from({ length: 24 }, (_, i): Vec => {
    const a = (i / 24) * TAU;
    return [x + ROUND * r * libm.cos(a), y + r * libm.sin(a)];
  });

function fiber(b: MuscleBuild): Drawing {
  const c = b.colors;
  const p = pullAt(b.contract);
  const k = p.long / RELAXED;
  // Its volume holds, so it thickens as it shortens.
  const g = 1 / Math.sqrt(k);
  const L = lattice(p.long);
  const u = UNIT / RELAXED;
  const s = p.long * u;
  const X = (x: number): number => x * k;
  const left = X(-1);
  const cut = X(CUT);
  const r0 = R * g;
  // The middles of its sarcomeres, in register across all its myofibrils.
  const middles = Array.from({ length: 13 }, (_, i) => (i - 6) * s);
  const half = (THICK / 2) * u;
  const clear = L.hZone[1] * u;

  // ----- The myofibrils, each banded, its end cut across.
  const fibrils = FIBRILS.map((f, i) => {
    const y = f.y * g;
    const r = f.r * g;
    const to = X(f.to);
    const from = cut - 0.02;
    const within = (x0: number, x1: number): Vec[][] =>
      x1 <= from || x0 >= to
        ? []
        : [band(Math.max(from, x0), Math.min(to, x1), y, r)];
    const lines = (x: number): Vec[][] =>
      x <= from + 0.01 || x >= to - 0.01 ? [] : [rim(x, y, r)];
    const z = middles.map((m) => m + s / 2);
    const ends: [number, number, number][] = [];
    const fine: [number, number, number][] = [];
    for (let q = -3; q <= 3; q++) {
      for (let w = -3; w <= 3; w++) {
        const px = (q + w / 2) * 0.3;
        const py = w * 0.26;
        if (px * px + py * py < 0.72) {
          ends.push([to + ROUND * r * px, y + r * py, r * 0.062]);
        }
        const [fx, fy] = [px + 0.15, py + 0.09];
        if (fx * fx + fy * fy < 0.74) {
          fine.push([to + ROUND * r * fx, y + r * fy, r * 0.032]);
        }
      }
    }
    return group({ key: `myofibril${i}` }, [
      ...part("iBand", [
        facets([band(from, to, y, r)], c.iBand, { key: "bar" }),
      ]),
      ...part(
        "aBand",
        some(
          middles.flatMap((m) => within(m - half, m + half)),
          () => [
            facets(
              middles.flatMap((m) => within(m - half, m + half)),
              c.aBand,
            ),
          ],
        ),
      ),
      ...part(
        "hZone",
        clear < 0.008
          ? []
          : some(
              middles.flatMap((m) => within(m - clear, m + clear)),
              () => [
                facets(
                  middles.flatMap((m) => within(m - clear, m + clear)),
                  c.hZone,
                ),
              ],
            ),
      ),
      ...part("zDiscs", [strokes(z.flatMap(lines), c.zDiscs, 0.011)]),
      // Its under side, away from the light.
      facets(
        [
          [
            ...rim(from, y, r).slice(11),
            ...rim(to, y, r).slice(11).toReversed(),
          ],
        ],
        "#3a1420",
        { opacity: 0.18 },
      ),
      soft([face(to, y, r)], darker(c.iBand, 0.02)),
      dots(ends, c.thickFilaments),
      dots(fine, c.thinFilaments),
      rings([face(to, y, r)], darker(c.aBand, 0.08), 0.008),
    ]);
  });

  // ----- The tubules and the net round the myofibrils nearest the cut.
  // Two to a sarcomere, where its A band meets its I bands; the same
  // ones however far it has shortened.
  const tubes = middles
    .flatMap((m) => [m - half, m + half])
    .filter((_, i) => {
      const rest =
        (Math.floor(i / 2) - 6) * UNIT + (i % 2 === 0 ? -half : half);
      return rest > CUT + 0.045 && rest < NET;
    });
  const gap = 0.022;
  const front = FIBRILS.slice(3).map((f) => ({
    y: f.y * g,
    r: f.r * g + 0.006,
  }));
  const tubules = front.flatMap((f) => tubes.map((x) => rim(x, f.y, f.r)));
  const cisternae = front.flatMap((f) =>
    tubes.flatMap((x) => [
      rim(x - gap, f.y, f.r * 0.97),
      rim(x + gap, f.y, f.r * 0.97),
    ]),
  );
  const net = front.flatMap((f, j) =>
    tubes.slice(1).flatMap((x1, i) => {
      const x0 = tubes[i]! + gap;
      return [0.14, 0.32, 0.5, 0.68, 0.86].map((t, q): Vec[] => {
        const bow = (q % 2 === 0 ? 1 : -1) * 0.05;
        const on = (x: number, v: number): Vec => {
          const a = Math.PI / 2 + v * Math.PI;
          return [x + ROUND * f.r * libm.cos(a), f.y + f.r * libm.sin(a)];
        };
        return [0, 0.25, 0.5, 0.75, 1].map((w) =>
          on(
            lerp(x0, x1 - gap, w),
            t + bow * libm.sin(w * TAU + (i + j) * Math.PI),
          ),
        );
      });
    }),
  );
  const hue = {
    line: c.mitochondria,
    fill: mix(c.mitochondria, "#ffc79a", 0.5),
    core: mix(c.mitochondria, "#fff0d8", 0.84),
  };
  const engines = [
    { at: [X(0.4), 0.02 * g] as Vec, size: 0.17, turn: 0.04, seed: 1 },
    { at: [X(0.74), 0.138 * g] as Vec, size: 0.16, turn: -0.05, seed: 2 },
    { at: [X(0.83), -0.138 * g] as Vec, size: 0.15, turn: 0.03, seed: 5 },
  ];

  // ----- Its membrane, its nuclei beneath it.
  const tube = [...rim(left, 0, r0, 32), ...rim(cut, 0, r0, 32).toReversed()];
  const nuclei = (
    [
      [-0.74, 0.2],
      [-0.5, -0.17],
    ] as const
  ).map(([x, y]) => {
    const at: Vec = [
      X(x) - ROUND * r0 * Math.sqrt(1 - (y / R) * (y / R)) * 0.9,
      y * g,
    ];
    return roundOutline(0.11, 0.048, 0.5, 20).map((q): Vec => [
      q[0] + at[0],
      q[1] + at[1],
    ]);
  });
  const striped = middles.flatMap((m) =>
    m - half > left + 0.02 && m + half < cut - 0.01
      ? [band(m - half, m + half, 0, r0 - 0.026)]
      : [],
  );
  const pores = middles.flatMap((m) =>
    [m - half, m + half]
      .filter((x) => x > left + 0.03 && x < cut - 0.02)
      .flatMap((x) =>
        [0.2, 0.4, 0.6, 0.8].map((t): [number, number, number] => {
          const a = Math.PI / 2 + t * Math.PI;
          return [
            x + ROUND * r0 * libm.cos(a),
            r0 * libm.sin(a) * 0.96,
            0.0095,
          ];
        }),
      ),
  );

  // ----- The signal: along its membrane, then down the tubules.
  const sweep = ramp(p.c, 0.02, 0.6);
  const on = ramp(p.c, 0.02, 0.1) * (1 - ramp(p.c, 0.5, 0.68));
  const down = ramp(p.c, 0.42, 0.75) * (1 - ramp(p.c, 1.1, 1.6));
  const at = lerp(left, cut, sweep);
  const glow: Element[] = [
    ...(on <= 0.02
      ? []
      : [
          strokes([rim(at, 0, r0)], c.signal, 0.12, {
            opacity: 0.25 * on,
            spill: true,
          }),
          strokes([rim(at, 0, r0)], c.signal, 0.034, { opacity: on }),
        ]),
  ];

  // ----- Calcium, out of the net's ends and over the myofibrils.
  const ions = front.flatMap((f, j) =>
    tubes.flatMap((x, i) =>
      Array.from({ length: 7 }, (_, q): readonly [number, number, number] => {
        const way = q % 2 === 0 ? 1 : -1;
        const a = Math.PI / 2 + (0.1 + (0.8 * (q + 0.5)) / 7) * Math.PI;
        const far = (0.015 + 0.06 * hashed(q, i + 7 * j)) * p.calcium;
        return [
          x + way * (gap + far) + ROUND * f.r * libm.cos(a),
          f.y + f.r * libm.sin(a),
          0.0088,
        ];
      }),
    ),
  );
  return {
    els: [
      ...part("sarcoplasm", [soft([face(cut - 0.006, 0, r0)], c.sarcoplasm)]),
      ...part("myofibrils", fibrils),
      ...part("sarcoplasmicReticulum", [
        strokes(net, darker(c.sarcoplasmicReticulum, 0.1), 0.019),
        strokes(net, lighter(c.sarcoplasmicReticulum, 0.1), 0.0095),
        // Each tubule between two ends of the net: a triad.
        ...part("triads", [
          ...part("terminalCisternae", [
            strokes(cisternae, darker(c.sarcoplasmicReticulum, 0.1), 0.026),
            strokes(cisternae, lighter(c.sarcoplasmicReticulum, 0.1), 0.015),
          ]),
          // Its light lies round each tubule, whose own color it lifts.
          ...part(
            "signal",
            down <= 0.02
              ? []
              : [strokes(tubules, c.signal, 0.03, { opacity: down })],
          ),
          ...part("tTubules", [
            strokes(tubules, mix(c.tTubules, "#fff0b8", down), 0.014),
          ]),
        ]),
      ]),
      ...part("mitochondria", unnamed(mitochondria(engines, hue, 0.4))),
      ...part("sarcolemma", [
        facets([tube], darker(c.sarcolemma, 0.1), { key: "tube" }),
        facets(
          [band(left + 0.012, cut - 0.02, 0, r0 - 0.014)],
          lighter(c.sarcolemma, 0.05),
        ),
        ...some(striped, () => [
          facets(striped, darker(c.sarcolemma, 0.02), { key: "striations" }),
        ]),
        facets(
          [
            [
              ...rim(left, 0, r0, 32).slice(21),
              ...rim(cut, 0, r0, 32).slice(21).toReversed(),
            ],
          ],
          "#3a1420",
          { opacity: 0.16 },
        ),
      ]),
      ...part("tubuleMouths", [dots(pores, darker(c.tTubules, 0.14))]),
      ...part("nuclei", [
        soft(nuclei, c.nuclei),
        soft(
          nuclei.map((n) => {
            const [x0, y0, x1, y1] = boxOf(n);
            const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2];
            return n.map(([x, y]): Vec => [
              mx + (x - mx) * 0.84,
              my + (y - my) * 0.68,
            ]);
          }),
          mix(c.nuclei, "#ffffff", 0.45),
        ),
      ]),
      ...part(
        "calcium",
        p.calcium <= 0.02 ? [] : [dots(ions, c.calcium)],
        Math.min(1, p.calcium * 3),
      ),
      ...part("signal", glow),
    ],
    anchors: {
      nucleus: [X(-0.74) - ROUND * r0 * 0.8, 0.2 * g],
      cut: [cut, 0],
      end: [X(0.98), 0],
      ...(on > 0.02 ? { signal: [at - ROUND * r0, 0] as Vec } : {}),
    },
  };
}

// ----- The component ----------------------------------------------------------------------------

const DRAW: Readonly<Record<Form, (b: MuscleBuild) => Drawing>> = {
  fiber,
  sarcomere,
};

/** What the line round each goes round, and what has a line within it. */
const SOLID: Readonly<Record<Form, readonly string[]>> = {
  fiber: ["sarcolemma", "myofibrils"],
  sarcomere: ["iBand"],
};
const INKED = ["tube", "bar", "rods"];

export function drawMuscle(b: MuscleBuild): Element[] {
  return [
    group(
      { key: b.form, trueColor: true, scaleWidth: true },
      lined(DRAW[b.form](b).els, b.outline, SOLID[b.form], INKED),
    ),
  ];
}

/** The layout box, held still however far it has shortened and thickened. */
export function muscleBounds(
  b: MuscleBuild,
): readonly [number, number, number, number] {
  const pad = 0.03;
  if (b.form === "sarcomere") {
    const x = 1 + MORE + pad;
    return [-x, -HIGH - pad, x, HIGH + pad];
  }
  const high = R / Math.sqrt(SHORTENED / RELAXED) + pad;
  return [-1 - ROUND * R - pad, -high, 1.03 + pad, high];
}

/** What a form never draws, in words, where the other does or may. */
const NAMES: Readonly<Record<string, string>> = {
  sarcolemma: "its membrane",
  sarcoplasm: "its cytoplasm",
  nuclei: "nuclei",
  myofibrils: "whole myofibrils",
  mitochondria: "mitochondria",
  sarcoplasmicReticulum: "its sarcoplasmic reticulum",
  terminalCisternae: "terminal cisternae",
  triads: "triads",
  tTubules: "T tubules",
  signal: "a signal",
  calcium: "calcium ions",
  thickFilaments: "thick filaments apart",
  thinFilaments: "thin filaments apart",
  myosin: "myosin",
  myosinHeads: "myosin heads",
  actin: "actin",
  tropomyosin: "tropomyosin",
  troponin: "troponin",
  titin: "titin",
  mLine: "an M line",
  hZone: "an H zone",
  aBand: "an A band",
  iBand: "I bands",
  zDiscs: "Z discs",
};

function absentOf(b: MuscleBuild): Record<string, string> {
  const here = drawnKeys(DRAW[b.form](b).els);
  const out: Record<string, string> = {};
  for (const key of Object.keys(NAMES)) {
    if (!here.has(key)) {
      Object.defineProperty(out, key, {
        enumerable: true,
        configurable: true,
        get: () => whyAbsent(b, key),
      });
    }
  }
  return out;
}

function whyAbsent(b: MuscleBuild, key: string): string {
  const at = [0, 0.5, 1, 1.5, 2, 2.5].filter((contract) =>
    drawnKeys(DRAW[b.form]({ ...b, contract }).els).has(key),
  );
  if (at.length > 0) {
    return `it is drawn at "contract" ${at.join(", ")}, and "contract" is ${Math.round(b.contract * 100) / 100} here`;
  }
  const other: Form = b.form === "fiber" ? "sarcomere" : "fiber";
  const there = [0, 0.5, 1].some((contract) =>
    drawnKeys(DRAW[other]({ ...b, contract }).els).has(key),
  );
  return there
    ? `a ${b.form} is not drawn with ${NAMES[key]}: "form": "${other}" draws them`
    : `a ${b.form} has no part drawn as ${NAMES[key]}`;
}

const props = z.object({
  /** A muscle fiber by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  form: z.enum(FORMS).default("fiber"),
  colors: z
    .strictObject(
      Object.fromEntries(
        PAINTED.map((k) => [k, z.string().optional()]),
      ) as Record<keyof Colors, z.ZodOptional<z.ZodString>>,
    )
    .prefault({}),
  outline: z.string().optional(),
  contract: z.number().default(0),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): MuscleBuild {
  if (p.contract < 0) {
    throw new RenderError(
      `"contract" counts from 0, not ${p.contract}`,
      "contract",
    );
  }
  return {
    form: p.form,
    contract: p.contract,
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

/** The build a fiber's props make, for its tests. */
export const muscleBuild = (given: Record<string, unknown>): MuscleBuild =>
  buildOf(props.parse(given));

export const muscleAnchors = (b: MuscleBuild): Readonly<Record<string, Vec>> =>
  DRAW[b.form](b).anchors;

export const MuscleFiber = component({
  describe: "A skeletal muscle fiber, or one sarcomere of it.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  render: (p: Props) => drawMuscle(buildOf(p)),
  anchors: (p: Props) => muscleAnchors(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: (p: Props) => muscleBounds(buildOf(p)),
});
