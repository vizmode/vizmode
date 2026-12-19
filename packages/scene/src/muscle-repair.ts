/**
 * MuscleRepair: why a muscle is sore a day or two after new exercise, and
 * why it grows stronger (notebooks/assets.md, "why a muscle is sore, and
 * grows"). On the left, the sarcomeres of three myofibrils along one
 * fiber, as MuscleFiber draws them; on the right, a bundle of fibers cut
 * across; below, a chart of lactate, soreness and the fibers' size.
 *
 * Lengthening while it pulls overstretches the weakest sarcomeres past
 * where their filaments overlap, and their Z discs smear. The lactate is
 * gone within the hour; the soreness comes a day or two on, as the damage
 * is inflamed. Satellite cells under each fiber's basal lamina wake,
 * divide, and fuse into the fibers as new nuclei, and with training each
 * fiber grows thicker, with more myofibrils. There are no more fibers.
 */

import { lined, part } from "./cell-draw.ts";
import {
  TAU,
  darker,
  dots,
  facets,
  hoops,
  lighter,
  soft,
  strokes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path } from "./draw.ts";
import { HUE as FEVER } from "./fever.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { PALETTE as RESPONSE } from "./immune-response.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { PALETTE as MUSCLE, RELAXED, THIN, lattice } from "./muscle.ts";
import * as P from "./path.ts";
import { eased } from "./photosynthesis.ts";
import { hashed } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

/** The places `train` rests at. */
export const TRAIN_STEPS = [
  "rested, before an exercise it is not used to",
  "the exercise: the muscle lengthening as it pulls, as walking downhill or lowering a weight, and the weakest sarcomeres overstretched",
  "an hour on: the lactate cleared, nothing sore yet, the damage there",
  "a day or two on: sore, the damage inflamed, satellite cells woken and dividing",
  "a week on: repaired, satellite cells fused into the fibers as new nuclei, the soreness gone",
  "weeks of training: each fiber thicker, with more myofibrils, and no more fibers",
] as const;
const LAST = TRAIN_STEPS.length - 1;

export interface RepairBuild {
  readonly train: number;
  readonly outline?: string | undefined;
}

// ----- The course of it --------------------------------------------------------------------

/** How far the muscle is lengthening under its load, 0 to 1. */
export const stretchAt = (t: number): number =>
  eased(t, 0.45, 0.95) * (1 - eased(t, 1.15, 1.6));
/** How damaged the overstretched sarcomeres are, until they are rebuilt. */
export const damageAt = (t: number): number =>
  eased(t, 0.75, 1) * (1 - eased(t, 3.35, 3.95));
/** Lactate in the muscle: it rises with the work and is cleared within the hour. */
export const lactateAt = (t: number): number =>
  eased(t, 0.4, 0.95) * (1 - eased(t, 1.1, 1.8));
/** The soreness: none for hours, worst a day or two on, gone within the week. */
export const sorenessAt = (t: number): number =>
  eased(t, 2.0, 2.9) * (1 - eased(t, 3.15, 3.95));
export const macrophagesAt = (t: number): number =>
  eased(t, 2.2, 2.75) * (1 - eased(t, 3.4, 3.9));
/** The satellite cells woken, and divided, then fused. */
export const wokenAt = (t: number): number => eased(t, 2.3, 2.9);
export const dividedAt = (t: number): number => eased(t, 2.75, 3.15);
export const fusedAt = (t: number): number => eased(t, 3.3, 3.9);
/** How far the fibers have grown with training, 0 to 1. */
export const grownAt = (t: number): number => eased(t, 4.15, 5);

/** A sarcomere's length, micrometers: the weak ones popped, the rest drawn out. */
export function lengthsAt(t: number): {
  readonly weak: number;
  readonly sharing: number;
  readonly others: number;
} {
  const s = stretchAt(t);
  return {
    weak: lerp(RELAXED, 5, s),
    sharing: lerp(RELAXED, 2.6, s),
    others: lerp(RELAXED, 3.8, s),
  };
}

/** How many fibers are cut across: the same at every count. */
export const FIBERS = 7;
/** A fiber's radius, in drawing units: about a quarter wider with training. */
export const radiusAt = (t: number): number => 0.185 * (1 + 0.27 * grownAt(t));

// ----- Colors: the muscle as MuscleFiber paints it -------------------------------------------

const HUE = {
  ...MUSCLE,
  fiber: mix(MUSCLE.sarcoplasm, "#ffffff", 0.35),
  myofibril: lighter(MUSCLE.aBand, 0.05),
  perimysium: "#f4e2d6",
  lamina: "#b98a6c",
  satellite: mix(MUSCLE.titin, "#ffffff", 0.6),
  damage: "#f08a00",
  whiteCell: FEVER.whiteCell,
  whiteCellRim: FEVER.whiteCellRim,
  whiteNucleus: FEVER.whiteNucleus,
  lactate: "#c9a227",
  soreness: "#d9483b",
  size: MUSCLE.thinFilaments,
  axis: RESPONSE.axis,
} as const;

// ----- Where things are -------------------------------------------------------------------

/** The sarcomeres: drawing units to a micrometer, and where the rows are. */
const K = 0.15;
const ALONG = -1.05;
const ROWS = [1.2, 0.84, 0.48] as const;
const ROW = 0.15;
/** The row whose weakest sarcomeres give, and which of its four they are. */
const WEAK_ROW = 1;
const WEAK = [1, 2] as const;

const FASCICLE: Vec = [1.3, 0.62];
const SATELLITES = [1, 3, 5] as const;
const NUCLEI = [0.4, 2.6] as const;

const CHART = { x0: -2.4, x1: 2.45, y0: -1.32, y1: -0.42 } as const;
const xOf = (t: number): number => lerp(CHART.x0, CHART.x1, t / LAST);
const yOf = (v: number): number => lerp(CHART.y0, CHART.y1, v);

const FIELD = { left: -2.5, right: 2.5, low: -1.42, high: 1.45 } as const;

interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

const box = (x0: number, x1: number, y: number, h: number): Vec[] => [
  [x0, y - h],
  [x1, y - h],
  [x1, y + h],
  [x0, y + h],
];

/** A row's Z discs, left to right, for its four sarcomeres' lengths. */
function discsOf(lengths: readonly number[]): number[] {
  const total = lengths.reduce((a, b) => a + b, 0) * K;
  const out = [ALONG - total / 2];
  for (const l of lengths) {
    out.push(out.at(-1)! + l * K);
  }
  return out;
}

/** The center of each fiber: one, and six round it. */
function centers(t: number): Vec[] {
  const r = radiusAt(t);
  const d = 2 * r + 0.05;
  return [
    FASCICLE,
    ...Array.from({ length: FIBERS - 1 }, (_, k): Vec => {
      const a = (k / (FIBERS - 1)) * TAU + TAU / 12;
      return [FASCICLE[0] + d * libm.cos(a), FASCICLE[1] + d * libm.sin(a)];
    }),
  ];
}

/** Where a fiber's satellite cell sits: between its membrane and lamina, facing out. */
function satelliteAt(k: number, t: number): { at: Vec; a: number } {
  const c = centers(t)[k]!;
  const a = libm.atan2(c[1] - FASCICLE[1], c[0] - FASCICLE[0]) + 0.5;
  const r = radiusAt(t) + 0.024;
  return { at: [c[0] + r * libm.cos(a), c[1] + r * libm.sin(a)], a };
}

/** The myofibrils cut across in one fiber, packed as closely at any size. */
function myofibrilsIn(c: Vec, r: number): Vec[] {
  const s = 0.055;
  const out: Vec[] = [];
  for (let j = -7; j <= 7; j++) {
    for (let i = -7; i <= 7; i++) {
      const x = (i + (j % 2 === 0 ? 0 : 0.5)) * s;
      const y = j * s * 0.866;
      if (x * x + y * y < (r - 0.035) * (r - 0.035)) {
        out.push([c[0] + x, c[1] + y]);
      }
    }
  }
  return out;
}

/** A blob round a point, of a radius, made irregular by its seed. */
function blob(
  c: Vec,
  r: number,
  seed: number,
  squash = 0.85,
  wobble = 0.18,
): Vec[] {
  return Array.from({ length: 12 }, (_, i): Vec => {
    const a = (i / 12) * TAU;
    const w = r * (1 + wobble * libm.sin(3 * a + seed));
    return [c[0] + w * libm.cos(a), c[1] + w * squash * libm.sin(a)];
  });
}

function drawing(b: RepairBuild): Drawing {
  const t = b.train;
  const pen = { cap: "round", join: "round" } as const;
  const stretch = stretchAt(t);
  const damage = damageAt(t);
  const L = lengthsAt(t);

  // ----- The sarcomeres, along three myofibrils.
  const rows = ROWS.map((_, r) =>
    discsOf(
      Array.from({ length: 4 }, (_, k) =>
        r !== WEAK_ROW
          ? L.others
          : (WEAK as readonly number[]).includes(k)
            ? L.weak
            : L.sharing,
      ),
    ),
  );
  const isWeak = (r: number, k: number): boolean =>
    r === WEAK_ROW && (WEAK as readonly number[]).includes(k);
  const left = Math.min(...rows.map((z) => z[0]!));
  const right = Math.max(...rows.map((z) => z.at(-1)!));
  const aBands: Vec[][] = [];
  const thick: Vec[][] = [];
  const thin: Vec[][] = [];
  const springs: Vec[][] = [];
  const discs: Vec[][] = [];
  const smeared: Vec[][] = [];
  const torn: Vec[][] = [];
  rows.forEach((z, r) => {
    const y = ROWS[r]!;
    for (let k = 0; k < 4; k++) {
      const [z0, z1] = [z[k]!, z[k + 1]!];
      const m = (z0 + z1) / 2;
      const lat = lattice((z1 - z0) / K);
      const [a0, a1] = [m + lat.thick[0] * K, m + lat.thick[1] * K];
      const hurt = isWeak(r, k) ? damage : 0;
      aBands.push(box(a0, a1, y, ROW));
      for (const dy of [-0.05, 0.05]) {
        thick.push([
          [a0 + 0.01, y + dy],
          [a1 - 0.01, y + dy],
        ]);
      }
      for (const [dy, n] of [
        [-0.09, 0],
        [0, 1],
        [0.09, 2],
      ] as const) {
        for (const side of [-1, 1] as const) {
          const from = side < 0 ? z0 : z1;
          const to = from - side * THIN * K;
          // Torn loose, its filaments lie askew.
          const skew = hurt * 0.05 * (hashed(n + 3 * k, r + side + 4) - 0.5);
          (hurt > 0.05 ? torn : thin).push([
            [from, y + dy],
            [to, y + dy + skew],
          ]);
        }
      }
      for (const side of [-1, 1] as const) {
        const from = side < 0 ? a0 : a1;
        const to = side < 0 ? z0 : z1;
        springs.push(
          Array.from({ length: 7 }, (_, i): Vec => [
            lerp(from, to, i / 6),
            y + 0.115 + (i % 2 === 0 ? 0 : 0.012),
          ]),
        );
      }
    }
    z.forEach((x, k) => {
      // A disc beside a popped sarcomere smears.
      const hurt =
        (k > 0 && isWeak(r, k - 1)) || (k < 4 && isWeak(r, k)) ? damage : 0;
      const zig = Array.from({ length: 9 }, (_, i): Vec => [
        x +
          (i % 2 === 0 ? -0.012 : 0.012) +
          hurt * 0.06 * (hashed(i + 9 * k, r + 7) - 0.5),
        lerp(y - ROW + 0.01, y + ROW - 0.01, i / 8),
      ]);
      (hurt > 0.05 ? smeared : discs).push(zig);
    });
  });
  const strip = (r: number) =>
    box(rows[r]![0]!, rows[r]!.at(-1)!, ROWS[r]!, ROW);
  const arrows = ([-1, 1] as const).map((side): Vec[] => {
    const x = side < 0 ? left - 0.04 : right + 0.04;
    return [
      [x, ROWS[1]],
      [x + side * 0.15, ROWS[1]],
    ];
  });
  const heads = ([-1, 1] as const).map((side): Vec[] => {
    const x = (side < 0 ? left - 0.04 : right + 0.04) + side * 0.2;
    return [
      [x, ROWS[1]],
      [x - side * 0.065, ROWS[1] + 0.05],
      [x - side * 0.065, ROWS[1] - 0.05],
    ];
  });
  const sarcomeres = group({ key: "sarcomeres" }, [
    // The bands are drawn as MuscleFiber colors them, and not offered as
    // parts: what this drawing shows is the filaments' overlap and the Z discs.
    facets(
      ROWS.map((_, r) => strip(r)),
      mix(HUE.iBand, "#ffffff", 0.2),
      { key: "body" },
    ),
    facets(aBands, mix(HUE.aBand, "#ffffff", 0.45), { key: "bands" }),
    ...part("titin", [strokes(springs, HUE.titin, 0.008, pen)]),
    ...part("thinFilaments", [strokes(thin, HUE.thinFilaments, 0.014, pen)]),
    ...part("thickFilaments", [strokes(thick, HUE.thickFilaments, 0.03, pen)]),
    ...part("zDiscs", [strokes(discs, HUE.zDiscs, 0.022, pen)]),
    ...part(
      "damage",
      [
        strokes(torn, HUE.thinFilaments, 0.014, pen),
        strokes(smeared, HUE.damage, 0.03, pen),
      ],
      Math.min(1, damage * 1.5),
    ),
    ...part(
      "lengthening",
      [strokes(arrows, HUE.axis, 0.03, pen), facets(heads, HUE.axis)],
      stretch,
    ),
  ]);

  // ----- The bundle of fibers, cut across.
  const r = radiusAt(t);
  const cs = centers(t);
  const woken = wokenAt(t);
  const divided = dividedAt(t);
  const fused = fusedAt(t);
  const spread = 2 * r + 0.05 + r + 0.07;
  const sat = SATELLITES.map((k) => satelliteAt(k, t));
  // Each woken cell divides; one of the two fuses into the fiber, one rests again.
  const satCells = sat.flatMap(({ at, a }) => {
    const round = woken * (1 - fused);
    const thick = lerp(0.026, 0.045, round);
    const long = lerp(0.085, 0.055, round);
    const cell = (shift: number): Vec[] => {
      const along: Vec = [-libm.sin(a), libm.cos(a)];
      const c: Vec = [at[0] + along[0] * shift, at[1] + along[1] * shift];
      return Array.from({ length: 12 }, (_, i): Vec => {
        const q = (i / 12) * TAU;
        const u = long * libm.cos(q);
        const v = thick * libm.sin(q);
        return [
          c[0] + u * along[0] + v * libm.cos(a),
          c[1] + u * along[1] + v * libm.sin(a),
        ];
      });
    };
    const apart = 0.06 * divided * (1 - fused);
    return divided > 0.05 && fused < 0.95
      ? [cell(-apart), cell(apart)]
      : [cell(0)];
  });
  const satNuclei: [number, number, number][] = sat.flatMap(({ at, a }) => {
    const along: Vec = [-libm.sin(a), libm.cos(a)];
    const apart = 0.06 * divided * (1 - fused);
    const rad = lerp(0.013, 0.02, woken * (1 - fused));
    return divided > 0.05 && fused < 0.95
      ? [
          [at[0] - along[0] * apart, at[1] - along[1] * apart, rad],
          [at[0] + along[0] * apart, at[1] + along[1] * apart, rad],
        ]
      : [[at[0], at[1], rad]];
  });
  const nucleiAt: [number, number, number][] = cs.flatMap((c) =>
    NUCLEI.map((a): [number, number, number] => [
      c[0] + (r - 0.03) * libm.cos(a),
      c[1] + (r - 0.03) * libm.sin(a),
      0.022,
    ]),
  );
  // The nuclei the satellite cells gave, inside the fiber beside where they were.
  const given: [number, number, number][] =
    fused <= 0.02
      ? []
      : SATELLITES.map((k, i): [number, number, number] => {
          const c = cs[k]!;
          const a = sat[i]!.a + 0.35;
          const d = lerp(r + 0.024, r - 0.03, fused);
          return [c[0] + d * libm.cos(a), c[1] + d * libm.sin(a), 0.022];
        });
  const hurtFiber = cs[0]!;
  const fibrils = cs.flatMap((c, k) =>
    myofibrilsIn(c, r).map((p, i): [number, number, number] => {
      // In the damaged fiber, those in its hurt part are knocked askew.
      const inPatch = k === 0 && p[1] > c[1] - 0.02;
      const j = inPatch ? damage * 0.018 : 0;
      return [
        p[0] + j * (hashed(i, 31) - 0.5) * 2,
        p[1] + j * (hashed(i, 37) - 0.5) * 2,
        0.019,
      ];
    }),
  );
  const macros = [
    [hurtFiber[0] + 0.02, hurtFiber[1] + 0.09],
    [hurtFiber[0] + r + 0.03, hurtFiber[1] + r * 0.35],
    [hurtFiber[0] - r - 0.02, hurtFiber[1] + r * 0.5],
  ] as const;
  const fascicle = group({ key: "fascicle" }, [
    ...part("perimysium", [
      soft([blob(FASCICLE, spread, 1.3, 1, 0.04)], HUE.perimysium, {
        key: "body",
      }),
    ]),
    ...part("basalLamina", [
      hoops(
        cs.map((c): [number, number, number] => [c[0], c[1], r + 0.052]),
        HUE.lamina,
        0.008,
      ),
    ]),
    ...part("fibers", [
      dots(
        cs.map((c): [number, number, number] => [c[0], c[1], r]),
        HUE.fiber,
      ),
    ]),
    ...part("myofibrils", [dots(fibrils, HUE.myofibril)]),
    ...part(
      "damage",
      [
        soft(
          [blob([hurtFiber[0], hurtFiber[1] + r * 0.45], r * 0.5, 2.1, 0.7)],
          HUE.damage,
          { opacity: 0.45 },
        ),
      ],
      Math.min(1, damage * 1.5),
    ),
    ...part("sarcolemma", [
      hoops(
        cs.map((c): [number, number, number] => [c[0], c[1], r]),
        darker(HUE.sarcolemma, 0.05),
        0.012,
      ),
    ]),
    ...part("nuclei", [dots([...nucleiAt, ...given], HUE.nuclei)]),
    ...part("satelliteCells", [
      soft(satCells, HUE.satellite, { key: "body" }),
      dots(satNuclei, darker(HUE.nuclei, 0.08), { key: "nuclei" }),
    ]),
    ...part(
      "macrophages",
      [
        soft(
          macros.map((c, k) => blob(c, 0.07, k)),
          mix(HUE.whiteCell, HUE.whiteCellRim, 0.25),
          { key: "body" },
        ),
        dots(
          macros.map(([x, y]) => [x + 0.01, y, 0.02] as const),
          HUE.whiteNucleus,
          { key: "nuclei" },
        ),
      ],
      macrophagesAt(t),
    ),
  ]);

  // ----- The chart.
  const course = (
    f: (u: number) => number,
    scale: number,
    from: number,
    to: number,
  ) =>
    Array.from({ length: 121 }, (_, i) => from + ((to - from) * i) / 120).map(
      (u): Vec => [xOf(u), yOf(scale * f(u))],
    );
  const sizeOf = (u: number): number => 0.45 + 0.4 * grownAt(u);
  const line = (key: string, f: (u: number) => number, color: string) => {
    const done = t <= 0 ? [] : course(f, 1, 0, t);
    return part(key, [
      path(P.polyline(course(f, 1, 0, LAST)), {
        fill: null,
        stroke: HUE.axis,
        width: 0.012,
        opacity: 0.4,
        dash: [0.04, 0.05],
        ...pen,
      }),
      ...(done.length < 2
        ? [dots([[xOf(0), yOf(f(0)), 0.045] as const], color)]
        : [
            path(P.polyline(done), {
              fill: null,
              stroke: color,
              width: 0.038,
              ...pen,
            }),
            dots([[...done.at(-1)!, 0.045] as const], color),
          ]),
    ]);
  };
  const ticks = Array.from({ length: LAST + 1 }, (_, i) =>
    P.polyline([
      [xOf(i), CHART.y0],
      [xOf(i), CHART.y0 - 0.06],
    ]),
  );
  const chart = [
    ...part("timeline", [
      path(
        [
          P.polyline([
            [CHART.x0, CHART.y1 + 0.04],
            [CHART.x0, CHART.y0],
            [CHART.x1, CHART.y0],
          ]),
          ...ticks,
        ].flat(),
        { fill: null, stroke: HUE.axis, width: 0.02, ...pen },
      ),
    ]),
    ...line("fiberSize", sizeOf, HUE.size),
    ...line("lactate", (u) => 0.9 * lactateAt(u), HUE.lactate),
    ...line("soreness", (u) => 0.9 * sorenessAt(u), HUE.soreness),
  ];

  const weakDisc = rows[WEAK_ROW]![WEAK[1]]!;
  return {
    els: [sarcomeres, fascicle, ...chart],
    anchors: {
      sarcomeres: [rows[0]![1]!, ROWS[0] + ROW],
      thinFilaments: [rows[0]![3]! - 0.06, ROWS[0] + 0.09],
      thickFilaments: [(rows[0]![0]! + rows[0]![1]!) / 2, ROWS[0] - 0.05],
      titin: [rows[0]![0]! + 0.04, ROWS[0] + 0.115],
      zDiscs: [rows[2]![4]!, ROWS[2] - 0.08],
      ...(damage > 0.3
        ? { damage: [weakDisc, ROWS[WEAK_ROW] + 0.08] as Vec }
        : {}),
      ...(stretch > 0.5 ? { lengthening: [right + 0.15, ROWS[1]] as Vec } : {}),
      perimysium: [FASCICLE[0], FASCICLE[1] - spread + 0.03],
      fibers: [cs[4]![0], cs[4]![1] - r * 0.5],
      myofibrils: [cs[2]![0], cs[2]![1]],
      sarcolemma: [cs[6]![0] + r, cs[6]![1]],
      basalLamina: [cs[3]![0] - r - 0.052, cs[3]![1]],
      nuclei: [
        cs[6]![0] + (r - 0.03) * libm.cos(NUCLEI[0]),
        cs[6]![1] + (r - 0.03) * libm.sin(NUCLEI[0]),
      ],
      satelliteCells: sat[0]!.at,
      ...(macrophagesAt(t) > 0.5 ? { macrophages: macros[1] } : {}),
      timeline: [lerp(CHART.x0, CHART.x1, 0.5), CHART.y0],
      lactate: [xOf(1), yOf(0.9 * lactateAt(1))],
      soreness: [xOf(3), yOf(0.9 * sorenessAt(3))],
      fiberSize: [xOf(LAST), yOf(sizeOf(LAST))],
    },
  };
}

// ----- The component ----------------------------------------------------------------------

const repairProps = z.object({
  /** A drawing by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 0 rested, 1 the exercise, 2 an hour on, 3 sore, 4 repaired, 5 weeks of training. */
  train: z.number().default(0),
  outline: z.string().optional(),
});
type RepairProps = z.infer<typeof repairProps>;

function repairOf(p: RepairProps): RepairBuild {
  if (p.train < 0 || p.train > LAST) {
    throw new RenderError(
      `"train" counts the steps from a rested muscle to weeks of training, from 0 to ${LAST}, not ${p.train}`,
      "train",
    );
  }
  return {
    train: p.train,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

/** The build its props make, for its tests. */
export const repairBuild = (given: Record<string, unknown>): RepairBuild =>
  repairOf(repairProps.parse(given));
export const drawRepair = (b: RepairBuild): Element[] => drawing(b).els;
export const repairAnchors = (b: RepairBuild): Readonly<Record<string, Vec>> =>
  drawing(b).anchors;

function repairAbsent(b: RepairBuild): Record<string, string> {
  const here = drawnKeys(drawing(b).els);
  const why: Readonly<Record<string, string>> = {
    damage: `the overstretched sarcomeres are damaged from "train" 0.8 until they are rebuilt, by 3.9`,
    lengthening: `the muscle lengthens under its load from "train" 0.5 to 1.5`,
    macrophages: `white cells come to the damage from "train" 2.3 and are gone by 3.9`,
  };
  return Object.fromEntries(Object.entries(why).filter(([k]) => !here.has(k)));
}

export const MuscleRepair = component({
  describe:
    "Why a muscle is sore a day or two after new exercise, and how it grows: sarcomeres overstretched as it lengthens under load, satellite cells fusing into the fibers, which grow thicker and no more numerous, and a chart of lactate, soreness and the fibers' size.",
  props: repairProps,
  presets: "asset",
  render: (p: RepairProps): Element[] => {
    const b = repairOf(p);
    return [
      group(
        { key: "repair", trueColor: true, scaleWidth: true },
        lined(drawRepair(b), b.outline, ["sarcomeres", "fascicle"], ["body"]),
      ),
    ];
  },
  anchors: (p: RepairProps) => repairAnchors(repairOf(p)),
  absent: (p: RepairProps) => repairAbsent(repairOf(p)),
  bounds: () =>
    [
      FIELD.left - 0.1,
      FIELD.low - 0.1,
      FIELD.right + 0.1,
      FIELD.high + 0.1,
    ] as const,
});
