/**
 * Vaccination: how a vaccine trains the body, over months and years
 * (notebooks/assets.md, "how a vaccine trains the body"). A first dose of
 * a germ's harmless pieces leaves memory cells while its antibodies fall
 * away, a booster raises that memory from where it was, and the germ
 * itself is met and gone before it can make anyone ill. The cells and
 * colors are ImmuneResponse's, which draws one response up close. Its
 * crowd is HerdImmunity's (herd-immunity.ts).
 */

import { lined, part } from "./cell-draw.ts";
import {
  TAU,
  darker,
  dots,
  facets,
  putAll,
  roundOutline,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as P from "./path.ts";
import { PALETTE as C } from "./immune-response.ts";
import { eased } from "./photosynthesis.ts";
import { hashed } from "./plant-geom.ts";
import { TIPS, whys } from "./response-draw.ts";
import { drawnKeys } from "./unseen.ts";

// ----- One person, over years ------------------------------------------------------------

/** The places `vaccinate` rests at. */
export const VACCINATE_STEPS = [
  "before any vaccine",
  "the first dose: the germ's harmless pieces, antibodies made, and memory cells left",
  "months on: the antibodies fallen, the memory cells still there",
  "a booster: more antibodies, sooner, and more memory cells",
  "years on: the antibodies low again, the memory cells many",
  "the germ itself, met at once and gone, with no illness",
] as const;
const LAST = VACCINATE_STEPS.length - 1;

export interface VaccinationBuild {
  readonly vaccinate: number;
  readonly vaccinated: boolean;
  readonly outline?: string | undefined;
}

/** When each dose comes, and the germ. */
const DOSES = [0.3, 2.3] as const;
const GERM_COMES = 4.15;

/** The antibody in the blood at a moment, 0 to 1. */
export function antibodyAt(t: number, vaccinated: boolean): number {
  if (!vaccinated) {
    // Its first response, to the germ itself, comes a week or two late.
    return 0.45 * eased(t, 4.6, 5);
  }
  return (
    0.38 * eased(t, 0.55, 1) -
    0.3 * eased(t, 1.1, 2) +
    0.6 * eased(t, 2.55, 3) -
    0.55 * eased(t, 3.1, 4) +
    0.85 * eased(t, 4.35, 4.75)
  );
}

/** The memory cells there are at a moment, 0 to 1. */
export function memoryAt(t: number, vaccinated: boolean): number {
  if (!vaccinated) {
    return 0.12 * eased(t, 4.8, 5);
  }
  return (
    0.28 * eased(t, 0.5, 0.95) -
    0.04 * eased(t, 1.2, 2.6) +
    0.32 * eased(t, 2.5, 2.95) -
    0.04 * eased(t, 3.3, 4.2) +
    0.2 * eased(t, 4.55, 4.95)
  );
}

/** How much germ there is at a moment, 0 to 1; above ILL, one is ill. */
export function germAt(t: number, vaccinated: boolean): number {
  return vaccinated
    ? 0.16 * eased(t, GERM_COMES, 4.45) * (1 - eased(t, 4.5, 4.8))
    : 0.88 * eased(t, GERM_COMES, 4.8) * (1 - 0.06 * eased(t, 4.85, 5));
}
export const ILL = 0.4;

/**
 * How many memory cells there are at a moment, whole at rest: `adds`
 * more at the first dose, at the booster and at the germ. One never
 * vaccinated makes its first only after the germ.
 */
function cellsAt(
  t: number,
  vaccinated: boolean,
  adds: readonly [number, number, number],
): number {
  if (!vaccinated) {
    return eased(t, 4.8, 5);
  }
  return (
    adds[0] * eased(t, 0.5, 0.95) +
    adds[1] * eased(t, 2.5, 2.95) +
    adds[2] * eased(t, 4.55, 4.95)
  );
}

/** The field the cells are in, above the chart. */
const FIELD = { left: -2.5, right: 2.5, low: -0.3, high: 1.5 } as const;
const CELL = 0.21;
const NAIVE_B: Vec = [-2.15, 1.05];
const NAIVE_T: Vec = [-2.15, 0.25];
/** Where memory cells stand, the first first. */
const MEMORY_B: readonly Vec[] = [
  [-1.45, 1.1],
  [-0.95, 1.2],
  [-1.2, 0.72],
  [-0.68, 0.8],
  [-1.6, 0.42],
  [-0.4, 1.22],
  [-0.92, 0.36],
  [-0.15, 0.85],
];
const MEMORY_T: readonly Vec[] = [
  [-1.4, -0.05],
  [-0.85, -0.08],
  [-0.35, 0.3],
  [-0.3, -0.12],
];
/** Where the germs come, and the vaccine's pieces. */
const GERMS: readonly Vec[] = [
  [1.55, 0.85],
  [1.95, 0.35],
  [1.15, 0.3],
  [2.15, 1.1],
  [1.6, -0.08],
  [0.75, 0.9],
  [2.25, -0.1],
  [1.05, 1.25],
];
const PIECES: readonly Vec[] = [
  [1.3, 1.05],
  [1.85, 0.7],
  [1.05, 0.4],
  [2.05, 0.05],
];
/** Where antibodies drift, clear of each other and of the germs. */
const LOOSE: readonly Vec[] = Array.from({ length: 900 }, (_, k): Vec => [
  lerp(0.3, 2.4, hashed(k, 81)),
  lerp(FIELD.low + 0.05, FIELD.high - 0.12, hashed(k, 82)),
]).reduce<Vec[]>(
  (kept, p) =>
    kept.length < 30 &&
    kept.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.24) &&
    GERMS.slice(0, 3).every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.3)
      ? [...kept, p]
      : kept,
  [],
);

/** The chart of the years under the cells. */
const CHART = { x0: -2.4, x1: 2.45, y0: -1.95, y1: -0.75 } as const;
const xOf = (t: number): number => lerp(CHART.x0, CHART.x1, t / LAST);
const yOf = (v: number): number => lerp(CHART.y0, CHART.y1, v);

const cells = (
  at: readonly Vec[],
  sizes: readonly number[],
  fill: string,
  nucleus: string,
): Element[] => {
  const shown = at.flatMap((p, k) =>
    (sizes[k] ?? 0) > 0.02 ? [{ p, s: sizes[k]! }] : [],
  );
  return shown.length === 0
    ? []
    : [
        soft(
          shown.map(({ p, s }, k) =>
            putAll(roundOutline(CELL, CELL * 0.94, 0.05, 32), p, k * 1.3, s),
          ),
          fill,
          { key: "body" },
        ),
        dots(
          shown.map(({ p, s }) => [p[0], p[1], CELL * 0.66 * s] as const),
          nucleus,
        ),
      ];
};

/** How far each of n things has come, for a count of them that grows. */
const grown = (count: number, n: number): number[] =>
  Array.from({ length: n }, (_, k) => clamp(count - k));

interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

function drawing(b: VaccinationBuild): Drawing {
  const t = b.vaccinate;
  const pen = { cap: "round", join: "round" } as const;
  const level = antibodyAt(t, b.vaccinated);
  const germ = germAt(t, b.vaccinated);

  // Whole cells at rest: three at the first dose, three more at the
  // booster, two more at the germ.
  const memoryB = grown(cellsAt(t, b.vaccinated, [3, 3, 2]), MEMORY_B.length);
  const memoryT = grown(cellsAt(t, b.vaccinated, [2, 1, 1]), MEMORY_T.length);
  const germs = grown(germ * 9, GERMS.length);

  // ----- The vaccine's pieces: a germ's antigens alone, which can't multiply.
  const pieces = b.vaccinated
    ? DOSES.flatMap((from) => {
        const s =
          eased(t, from, from + 0.15) * (1 - eased(t, from + 1, from + 1.3));
        return s < 0.02
          ? []
          : PIECES.map((p, k) => ({
              at: spoke(p, 0.25 * (1 - eased(t, from, from + 0.4)), k),
              s,
            }));
      })
    : [];
  const piece = (at: Vec, s: number, k: number): Vec[][] =>
    Array.from({ length: 5 }, (_, i) => {
      const a = (i / 5) * TAU + 0.2 + k;
      return putAll(
        TIPS[0]!,
        spoke(at, 0.09 * s, a),
        a - Math.PI / 2,
        0.09 * s,
      );
    });

  // ----- The germ itself, its antigens standing in it.
  const germBodies = GERMS.flatMap((p, k) =>
    germs[k]! > 0.02
      ? [putAll(roundOutline(0.16, 0.15, 0.08, 24), p, 0, germs[k])]
      : [],
  );
  const germSpikes = GERMS.flatMap((p, k) =>
    germs[k]! > 0.02
      ? Array.from({ length: 9 }, (_, i) => {
          const a = (i / 9) * TAU + 0.2;
          return putAll(
            TIPS[0]!,
            spoke(p, 0.144 * germs[k]!, a),
            a - Math.PI / 2,
            0.075 * germs[k]!,
          );
        })
      : [],
  );

  // ----- Antibodies, as many as the blood has.
  const free = LOOSE.slice(0, Math.round(LOOSE.length * level)).map((p, k) => ({
    at: [p[0] + 0.03 * hashed(k, 84), p[1]] as Vec,
    turn: TAU * hashed(k, 83) + 0.3 * t,
  }));

  // ----- The chart: antibodies and memory by the month, and the germ.
  const ahead = (f: (u: number) => number, from: number, to: number): Vec[] =>
    Array.from({ length: 121 }, (_, i) => from + ((to - from) * i) / 120).map(
      (u): Vec => [xOf(u), yOf(f(u))],
    );
  const upTo = (f: (u: number) => number, from = 0): Vec[] =>
    t <= from ? [] : ahead(f, from, t);
  const A = (u: number): number => antibodyAt(u, b.vaccinated);
  const M = (u: number): number => memoryAt(u, b.vaccinated);
  const G = (u: number): number => germAt(u, b.vaccinated);
  const curve = (
    key: string,
    f: (u: number) => number,
    color: string,
    from = 0,
  ): Element[] => {
    const done = upTo(f, from);
    return part(key, [
      path(P.polyline(ahead(f, from, LAST)), {
        fill: null,
        stroke: C.axis,
        width: 0.016,
        opacity: 0.5,
        dash: [0.05, 0.05],
        ...pen,
      }),
      ...(done.length < 2
        ? []
        : [
            path(P.polyline(done), {
              fill: null,
              stroke: color,
              width: 0.045,
              ...pen,
            }),
            dots([[...done.at(-1)!, 0.055] as const], color),
          ]),
    ]);
  };
  const ticks = [...(b.vaccinated ? DOSES : []), GERM_COMES].map((u) =>
    P.polyline([
      [xOf(u + 0.05), CHART.y0],
      [xOf(u + 0.05), CHART.y0 - 0.08],
    ]),
  );
  // Months, then years, pass between the doses: the line is broken there.
  const breaks = [1.6, 3.6].flatMap((u) =>
    [-0.05, 0.05].map((d) =>
      P.polyline([
        [xOf(u) + d - 0.04, CHART.y0 - 0.07],
        [xOf(u) + d + 0.04, CHART.y0 + 0.07],
      ]),
    ),
  );
  const axis = [
    path(
      [
        P.polyline([
          [CHART.x0, CHART.y1],
          [CHART.x0, CHART.y0],
          [CHART.x1, CHART.y0],
        ]),
        ...ticks,
        ...breaks,
      ].flat(),
      { fill: null, stroke: C.axis, width: 0.02, ...pen },
    ),
  ];
  const illLine = path(
    P.polyline([
      [xOf(GERM_COMES - 0.3), yOf(ILL)],
      [CHART.x1, yOf(ILL)],
    ]),
    {
      fill: null,
      stroke: C.antigens,
      width: 0.022,
      dash: [0.08, 0.06],
      ...pen,
    },
  );

  const memoryLine = darker(C.memoryCells, 0.22);
  const memoryTFill = mix(C.helperTCell, C.memoryCells, 0.45);
  const els = [
    ...part("bCell", cells([NAIVE_B], [1], C.bCells, C.bNuclei)),
    ...part("tCell", cells([NAIVE_T], [1], C.helperTCell, C.tNucleus)),
    ...part("memoryCells", cells(MEMORY_B, memoryB, C.memoryCells, C.bNuclei)),
    ...part("memoryTCells", cells(MEMORY_T, memoryT, memoryTFill, C.tNucleus)),
    ...part(
      "vaccine",
      pieces.length === 0
        ? []
        : [
            facets(
              pieces.flatMap(({ at, s }, k) => piece(at, s, k)),
              C.antigens,
            ),
          ],
    ),
    ...part(
      "germs",
      germBodies.length === 0
        ? []
        : [soft(germBodies, C.pathogen), facets(germSpikes, C.antigens)],
    ),
    ...part(
      "antibodies",
      free.length === 0
        ? []
        : [strokes(whys(free, 0.2), C.antibodies, 0.04, pen)],
    ),
    ...part("timeline", axis),
    ...part("illness", [illLine]),
    ...curve("antibodyLevel", A, C.curve),
    ...curve("memoryLevel", M, memoryLine),
    ...curve("germLevel", G, C.pathogen, GERM_COMES),
  ];

  const firstOf = (at: readonly Vec[], sizes: readonly number[]) =>
    at.find((_, k) => (sizes[k] ?? 0) > 0.5);
  const anchorOf = (key: string, p: Vec | undefined): Record<string, Vec> =>
    p === undefined ? {} : { [key]: p };
  return {
    els,
    anchors: {
      bCell: NAIVE_B,
      tCell: NAIVE_T,
      ...anchorOf("memoryCells", firstOf(MEMORY_B, memoryB)),
      ...anchorOf("memoryTCells", firstOf(MEMORY_T, memoryT)),
      ...anchorOf("germs", firstOf(GERMS, germs)),
      ...anchorOf("vaccine", pieces[0]?.at),
      ...anchorOf("antibodies", free[0]?.at),
      ...(b.vaccinated
        ? {
            firstDose: [xOf(DOSES[0] + 0.05), CHART.y0 - 0.1] as Vec,
            booster: [xOf(DOSES[1] + 0.05), CHART.y0 - 0.1] as Vec,
          }
        : {}),
      germMet: [xOf(GERM_COMES + 0.05), CHART.y0 - 0.1],
      illness: [xOf(LAST - 0.1), yOf(ILL)],
      antibodyLevel: [xOf(t), yOf(A(t))],
      memoryLevel: [xOf(t), yOf(M(t))],
    },
  };
}

const vaccinationProps = z.object({
  /** A vaccination by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 1 the first dose, 2 months on, 3 a booster, 4 years on, 5 the germ met. */
  vaccinate: z.number().default(0),
  /** False for one never vaccinated: the germ is its first meeting. */
  vaccinated: z.boolean().default(true),
  outline: z.string().optional(),
});
type VaccinationProps = z.infer<typeof vaccinationProps>;

function vaccinationOf(p: VaccinationProps): VaccinationBuild {
  if (p.vaccinate < 0 || p.vaccinate > LAST) {
    throw new RenderError(
      `"vaccinate" counts the years from before the first dose to the germ met, from 0 to ${LAST}, not ${p.vaccinate}`,
      "vaccinate",
    );
  }
  return {
    vaccinate: p.vaccinate,
    vaccinated: p.vaccinated,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
/** The build its props make, for its tests. */
export const vaccinationBuild = (
  given: Record<string, unknown>,
): VaccinationBuild => vaccinationOf(vaccinationProps.parse(given));
export const drawVaccination = (b: VaccinationBuild): Element[] =>
  drawing(b).els;
export const vaccinationAnchors = (
  b: VaccinationBuild,
): Readonly<Record<string, Vec>> => drawing(b).anchors;

function vaccinationAbsent(b: VaccinationBuild): Record<string, string> {
  const here = drawnKeys(drawing(b).els);
  const never = `with "vaccinated": false there is no vaccine`;
  const why: Readonly<Record<string, string>> = {
    vaccine: b.vaccinated
      ? `it is given at "vaccinate" 1 and again at 3, and gone soon after`
      : never,
    memoryCells: b.vaccinated
      ? `none is made before the first dose: they are drawn from "vaccinate" 1`
      : `with "vaccinated": false the first are made only after the germ, at the end of "vaccinate" 5`,
    memoryTCells: b.vaccinated
      ? `none is made before the first dose: they are drawn from "vaccinate" 1`
      : `with "vaccinated": false the first are made only after the germ, at the end of "vaccinate" 5`,
    germs: b.vaccinated
      ? `the germ isn't there at this count: it comes after "vaccinate" 4 and is gone by 5`
      : `the germ isn't there at this count: it comes after "vaccinate" 4`,
    antibodies: `there are none in the blood at this count`,
    antibodyLevel: `the line starts at "vaccinate" 0 and is drawn from just after it`,
    memoryLevel: `the line starts at "vaccinate" 0 and is drawn from just after it`,
    germLevel: `the germ's line is drawn from just before it comes, after "vaccinate" 3.8`,
  };
  return Object.fromEntries(Object.entries(why).filter(([k]) => !here.has(k)));
}

export const Vaccination = component({
  describe:
    "How a vaccine trains the body over months and years: a first dose of a germ's harmless pieces, the memory cells it leaves as the antibodies fall, a booster that raises the memory, and the germ met and gone with no illness; or one never vaccinated.",
  props: vaccinationProps,
  presets: "asset",
  render: (p: VaccinationProps): Element[] => {
    const b = vaccinationOf(p);
    return [
      group(
        { key: "vaccination", trueColor: true, scaleWidth: true },
        lined(
          drawVaccination(b),
          b.outline,
          ["bCell", "tCell", "memoryCells", "memoryTCells"],
          ["body"],
        ),
      ),
    ];
  },
  anchors: (p: VaccinationProps) => vaccinationAnchors(vaccinationOf(p)),
  absent: (p: VaccinationProps) => vaccinationAbsent(vaccinationOf(p)),
  bounds: () =>
    [
      FIELD.left - 0.1,
      CHART.y0 - 0.2,
      FIELD.right + 0.1,
      FIELD.high + 0.1,
    ] as const,
});
