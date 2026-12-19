/**
 * RhPregnancy: why Rh matters in a second pregnancy and not the first
 * (notebooks/assets.md, "blood types, and giving blood"). An Rh negative
 * mother's blood, above, and her Rh positive baby's, below, with the
 * placenta between them, over two pregnancies; under them, the anti-D in
 * her blood along the same course. ABO is left out.
 *
 * Unlike anti-A and anti-B, anti-D is made only after RhD has been met,
 * as an allergy is, and what she meets is the first baby's red cells at
 * the birth, when that baby is out of reach.
 */

import type { Disk, Placing } from "./blood-group.ts";
import { HUES, disks, iggs, rhD } from "./blood-group.ts";
import { lined, part } from "./cell-draw.ts";
import {
  TAU,
  darker,
  dots,
  facets,
  mid,
  putAll,
  roundOutline,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path, text } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { PALETTE as RESPONSE } from "./immune-response.ts";
import * as P from "./path.ts";
import { eased } from "./photosynthesis.ts";
import { hashed } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

/** The places `course` rests at. */
export const COURSE_STEPS = [
  "the first pregnancy: the two bloods apart, and no anti-D",
  "the birth: some of the baby's red cells get into the mother's blood",
  "weeks after: she has made anti-D, and memory cells that stay",
  "a second pregnancy: the memory cells make much more anti-D, sooner",
  "the anti-D crosses the placenta and holds to the baby's red cells",
  "the baby's red cells are broken up",
] as const;
const LAST = COURSE_STEPS.length - 1;

export interface RhBuild {
  readonly course: number;
  readonly injection: boolean;
  readonly outline?: string | undefined;
}

// ----- Where things are ------------------------------------------------------------------

const HALF = 4.1;
const ROOF = 2.5;
const MID = 0.34;
const FLOOR = -2.25;
const CHART = {
  x0: -3.55,
  x1: 3.95,
  y0: -4.15,
  y1: -3.15,
  span: -2.82,
} as const;
const R = 0.4;
const IGG = 0.42;

const HERS: readonly Vec[] = [
  [-3.5, 1.95],
  [-2.55, 0.95],
  [-0.15, 2.0],
  [0.75, 0.9],
  [2.55, 1.95],
  [3.55, 0.95],
];
const BABYS: readonly Vec[] = [
  [-3.45, -0.95],
  [-2.2, -1.65],
  [-0.95, -0.95],
  [0.45, -1.65],
  [1.85, -0.95],
  [3.2, -1.6],
];
/** Where the baby's cells that get across come to rest, and through where. */
const CROSSED: readonly Vec[] = [
  [-1.35, 1.95],
  [1.75, 0.95],
  [1.45, 2.0],
];
const OPENING = 1.2;
const B_CELL: Vec = [-1.45, 0.98];
const MEMORY: readonly Vec[] = [
  [-1.75, 1.0],
  [-0.75, 1.0],
];

// ----- What happens, and when ----------------------------------------------------------------

/** How far the placenta has come away after a birth, and the next has grown. */
const between = (t: number): number =>
  eased(t, 1.2, 1.65) * (1 - eased(t, 2.25, 2.7));
/** How open the placenta is to the baby's cells: only at the birth. */
const opened = (t: number): number =>
  eased(t, 0.25, 0.6) * (1 - eased(t, 1.5, 1.6));
/**
 * The anti-D she has made herself, from 0 to 1: none before the birth,
 * and none at all where the injection kept her from meeting RhD.
 */
export const antiDAt = (b: RhBuild, t = b.course): number =>
  b.injection
    ? 0
    : Math.max(
        0.34 * eased(t, 1.35, 1.95) * (1 - 0.4 * eased(t, 2.05, 2.4)),
        0.95 * eased(t, 2.5, 3),
      );
/** How far each of the baby's cells has been broken up. */
export const brokenAt = (b: RhBuild, k: number): number =>
  b.injection || k % 3 === 2
    ? 0
    : eased(b.course, 4.1 + 0.1 * k, 4.5 + 0.1 * k);

/** The baby's cells in her blood, until they are cleared from it. */
export function crossed(b: RhBuild): { at: Vec; size: number }[] {
  return CROSSED.map((end, k) => {
    const from = 0.35 + 0.1 * k;
    const u = eased(b.course, from, from + 0.4);
    const start: Vec = [OPENING + 0.1 * (k - 1), -0.75 - 0.25 * k];
    const gate: Vec = [OPENING, 0.3];
    return {
      at: mid(mid(start, gate, u), mid(gate, end, u), u),
      size:
        eased(b.course, from, from + 0.06) *
        (1 - eased(b.course, 1.5 + 0.08 * k, 1.8 + 0.08 * k)),
    };
  }).filter((c) => c.size > 0.02);
}

const LOOSE: readonly Vec[] = [
  [-0.99, 1.57],
  [3.79, 2.08],
  [-3.78, 0.68],
  [1.53, 0.62],
  [-2.71, 2.19],
  [0.68, 2.18],
  [0.09, 0.68],
  [2.91, 0.62],
  [1.87, 1.84],
  [-1.93, 1.6],
  [-3.15, 1.36],
  [3.1, 1.5],
];
/** The Y on each D of a baby's cell that one comes to hold, its tips inward. */
const onCell = (at: Vec, a: number): Placing => ({
  at: spoke(at, R + 0.5 * IGG, a),
  turn: a + Math.PI / 2,
});
const D_TURN = (k: number): number => ((2 * k + 1) / 10) * TAU;

/** Her anti-D: loose in her blood, and, from 4, on the baby's cells. */
export function antiDs(b: RhBuild): { loose: Placing[]; held: Placing[] } {
  const t = b.course;
  const n = Math.round(LOOSE.length * antiDAt(b));
  const loose = LOOSE.slice(0, n).map((at, k) => ({
    at,
    turn: TAU * hashed(k, 121) + 0.25 * t,
  }));
  if (b.injection) {
    return { loose, held: [] };
  }
  const held = BABYS.flatMap((c, i) =>
    (c[1] > -1.3 ? (i === 0 ? [0, 4] : [2, 0]) : [1, 0]).flatMap(
      (d, j): Placing[] => {
        const k = 2 * i + j;
        const from = 3.1 + 0.03 * k;
        if (t <= from || brokenAt(b, i) > 0.5) {
          return [];
        }
        const to = onCell(c, D_TURN(d));
        const u = eased(t, from, from + 0.5);
        const start: Vec = [c[0] + 0.3 * (hashed(k, 122) - 0.5), 0.95];
        return [{ at: mid(start, to.at, u), turn: lerp(0.3, to.turn, u) }];
      },
    ),
  );
  return { loose, held };
}
/** Which of a cell's RhD each injected one holds, clear of what is beside it. */
const SHOTS = [
  [0, 2],
  [0, 4],
  [2, 3],
] as const;
/** The anti-D of the injection, on the baby's cells in her blood. */
export const injected = (b: RhBuild): Placing[] =>
  b.injection
    ? crossed(b).flatMap((c, i) =>
        b.course < 0.8
          ? []
          : SHOTS[i % SHOTS.length]!.map((d) => {
              const to = onCell(c.at, D_TURN(d));
              const u = eased(b.course, 0.8, 1);
              return {
                at: mid([to.at[0], ROOF - 0.1], to.at, u),
                turn: to.turn,
              };
            }),
      )
    : [];

// ----- Drawn --------------------------------------------------------------------------------

interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}
const PEN = { fill: null, cap: "round", join: "round" } as const;
const PLACENTA = "#d58fa0";
const slab = (x0: number, x1: number, y0: number, y1: number): Vec[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
const xOf = (u: number): number => lerp(CHART.x0, CHART.x1, u / LAST);
const yOf = (v: number): number => lerp(CHART.y0, CHART.y1, v);
/** The stretch of the course each pregnancy takes. */
const PREGNANCIES = [
  [0, 1],
  [2.45, 5],
] as const;

/** The placenta's edges wave, and it opens at the birth. */
function barrier(open: number): Vec[][] {
  const edge = (x0: number, x1: number): Vec[] => {
    const n = 64;
    const up = Array.from({ length: n + 1 }, (_, i): Vec => {
      const x = lerp(x0, x1, i / n);
      return [x, MID - 0.06 + 0.05 * libm.sin(5 * x)];
    });
    const down = Array.from({ length: n + 1 }, (_, i): Vec => {
      const x = lerp(x1, x0, i / n);
      return [x, -MID + 0.06 + 0.05 * libm.sin(5 * x + 1)];
    });
    return [...up, ...down];
  };
  return open < 0.02
    ? [edge(-HALF, HALF)]
    : [edge(-HALF, OPENING - 0.55 * open), edge(OPENING + 0.55 * open, HALF)];
}

function drawing(b: RhBuild): Drawing {
  const t = b.course;
  const away = between(t);
  const open = opened(t);
  const there = 1 - away;
  const disk = (at: Vec, size = 1): Disk => ({ at, r: R * size });
  const hers = HERS.map((p) => disk(p));
  const strays = crossed(b).map((c) => disk(c.at, c.size));
  const babys = BABYS.flatMap((p, k) =>
    brokenAt(b, k) > 0.5 ? [] : [disk(p)],
  );
  const broken = BABYS.flatMap((p, k) =>
    brokenAt(b, k) > 0.5 ? [{ p, k, u: (brokenAt(b, k) - 0.5) * 2 }] : [],
  );
  const lost = broken.length / BABYS.length;
  const { loose, held } = antiDs(b);
  const shots = injected(b);
  const split = b.injection ? 0 : eased(t, 1.1, 1.5);
  const memory = b.injection ? 0 : eased(t, 1.25, 1.6);
  const cells =
    split < 0.02 ? [B_CELL] : MEMORY.map((m) => mid(B_CELL, m, split));
  const ahead = (from: number, to: number): Vec[] =>
    Array.from({ length: 101 }, (_, i) => lerp(from, to, i / 100)).map(
      (u): Vec => [xOf(u), yOf(antiDAt(b, u))],
    );
  const anchorOf = (key: string, p: Vec | undefined): Record<string, Vec> =>
    p === undefined ? {} : { [key]: p };
  return {
    els: [
      ...(away < 0.02
        ? []
        : part("womb", [
            facets([slab(-HALF, HALF, FLOOR, 0)], "#f0d3cd", { key: "body" }),
          ])),
      ...part("mothersBlood", [
        facets([slab(-HALF, HALF, -0.03, ROOF)], HUES.plasma, {
          key: "body",
        }),
      ]),
      ...part(
        "babysBlood",
        [
          facets(
            [slab(-HALF, HALF, FLOOR, 0)],
            mix(HUES.plasma, HUES.cell, 0.06 + 0.12 * lost),
            { key: "body" },
          ),
        ],
        there,
      ),
      ...part(
        "placenta",
        [
          facets(barrier(open), PLACENTA, { key: "body" }),
          dots(
            Array.from({ length: 12 }, (_, i): [number, number, number] => [
              -3.75 + (7.5 * i) / 11,
              0.03 * (i % 2 === 0 ? 1 : -1),
              0.085,
            ]).filter(([x]) => Math.abs(x - OPENING) > 0.55 * open + 0.1),
            darker(PLACENTA, 0.16),
            { key: "nuclei" },
          ),
        ],
        there,
      ),
      ...part("mothersCells", disks(hers)),
      ...part("babysCells", babys.length === 0 ? [] : disks(babys), there),
      ...(broken.length === 0
        ? []
        : part("brokenCells", [
            strokes(
              broken.flatMap(({ p, k, u }) =>
                Array.from({ length: 4 }, (_, i) => {
                  const from = TAU * (i / 4 + hashed(k, 123));
                  const c = spoke(p, 0.2 * u, from + 0.5);
                  return Array.from({ length: 6 }, (_, j) =>
                    spoke(c, R * lerp(1, 0.72, u), from + (j / 5) * 1.05),
                  );
                }),
              ),
              HUES.cell,
              0.055,
              { key: "skin" },
            ),
            dots(
              broken.flatMap(({ p, k, u }) =>
                Array.from({ length: 16 }, (_, i): [number, number, number] => [
                  ...spoke(
                    p,
                    R * lerp(0.6, 1.35, u) * Math.sqrt(hashed(i, 124 + k)),
                    TAU * hashed(i, 131 + k),
                  ),
                  0.03,
                ]),
              ),
              mix(HUES.cell, "#7a1020", 0.25),
              { key: "out" },
            ),
          ])),
      ...(strays.length === 0 ? [] : part("crossedCells", disks(strays))),
      ...part(
        "rhD",
        [
          group({ key: "onBaby", opacity: there }, rhD(babys)),
          group({ key: "crossed" }, rhD(strays)),
        ].filter((g) => g.kind === "group" && g.children.length > 0),
      ),
      ...part(memory > 0.5 ? "memoryCells" : "bCell", [
        soft(
          cells.map((p, k) => putAll(roundOutline(0.36, 0.34, 0.05, 28), p, k)),
          mix(RESPONSE.bCells, RESPONSE.memoryCells, memory),
          { key: "body" },
        ),
        dots(
          cells.map((p) => [...p, 0.22] as const),
          RESPONSE.bNuclei,
          { key: "nucleus" },
        ),
      ]),
      ...part("antibodies", [
        ...iggs([...loose, ...held], {
          reach: IGG,
          stem: HUES.antibody,
        }),
      ]),
      ...part(
        "injectedAntibodies",
        iggs(shots, { reach: IGG, stem: HUES.given }),
      ),
      ...part("timeline", [
        path(
          [
            ...P.polyline([
              [CHART.x0, CHART.y1 + 0.1],
              [CHART.x0, CHART.y0],
              [CHART.x1, CHART.y0],
            ]),
            ...P.polyline([
              [xOf(t), CHART.y0 - 0.08],
              [xOf(t), CHART.y0 + 0.08],
            ]),
          ],
          { ...PEN, stroke: RESPONSE.axis, width: 0.025, key: "axis" },
        ),
        facets(
          PREGNANCIES.map(([u, v]) =>
            slab(xOf(u), xOf(v), CHART.span, CHART.span + 0.42),
          ),
          PLACENTA,
          { key: "spans" },
        ),
        ...PREGNANCIES.map(([u, v], k) =>
          text(`${k + 1}`, {
            at: [(xOf(u) + xOf(v)) / 2, CHART.span + 0.075],
            size: 0.38,
            fill: "#3a1620",
            align: "center",
            key: `number${k + 1}`,
          }),
        ),
      ]),
      ...part("antibodyLevel", [
        path(P.polyline(ahead(0, LAST)), {
          ...PEN,
          stroke: RESPONSE.axis,
          width: 0.022,
          opacity: 0.5,
          dash: [0.12, 0.12],
          key: "ahead",
        }),
        ...(t < 0.01
          ? []
          : [
              path(P.polyline(ahead(0, t)), {
                ...PEN,
                stroke: HUES.D,
                width: 0.055,
                key: "done",
              }),
            ]),
        dots([[xOf(t), yOf(antiDAt(b)), 0.075]], HUES.D, { key: "now" }),
      ]),
    ],
    anchors: {
      mothersBlood: [-3.85, 2.3],
      mothersCells: HERS[0]!,
      timeline: [xOf(0.2), CHART.span + 0.2],
      antibodyLevel: [xOf(t), yOf(antiDAt(b))],
      second: [xOf(3.3), CHART.span + 0.2],
      ...anchorOf(memory > 0.5 ? "memoryCells" : "bCell", cells[0]),
      ...(there < 0.5
        ? {}
        : {
            placenta: [-1.6, 0.02] as Vec,
            babysBlood: [-3.85, -2] as Vec,
            ...anchorOf("babysCells", babys[0]?.at),
          }),
      ...anchorOf("crossedCells", strays.find((s) => s.r > 0.5 * R)?.at),
      ...anchorOf("brokenCells", broken[0]?.p),
      ...anchorOf("antibodies", (t > 3.5 ? held[0] : loose[0])?.at),
      ...anchorOf("injectedAntibodies", shots[0]?.at),
      ...anchorOf(
        "rhD",
        (() => {
          const c = there > 0.5 ? babys[0] : strays[0];
          return c === undefined ? undefined : spoke(c.at, c.r, D_TURN(0));
        })(),
      ),
    },
  };
}

// ----- The component ----------------------------------------------------------------------------

const props = z.object({
  /** An Rh pregnancy by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 1 the birth, 2 weeks after, 3 a second pregnancy, 4 anti-D across, 5 the baby's cells broken. */
  course: z.number().default(0),
  /** True gives her the anti-D injection, so that she never makes her own. */
  injection: z.boolean().default(false),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): RhBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from the first pregnancy to the end of the second, from 0 to ${LAST}, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    injection: p.injection,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
/** The build its props make, for its tests. */
export const rhBuild = (given: Record<string, unknown>): RhBuild =>
  buildOf(props.parse(given));
export const drawRh = (b: RhBuild): Element[] => drawing(b).els;
export const rhAnchors = (b: RhBuild): Readonly<Record<string, Vec>> =>
  drawing(b).anchors;

function absentOf(b: RhBuild): Record<string, string> {
  const here = drawnKeys(drawing(b).els);
  const born = `the first baby is born and the second not begun at this count: it is drawn up to "course" 1 and from 3`;
  const never = `with "injection": true she makes none of her own, and nothing happens to the second baby's cells`;
  const why: Readonly<Record<string, string>> = {
    womb: `the baby's blood is drawn in front of it at this count: it is drawn at "course" 2`,
    placenta: born,
    babysBlood: born,
    babysCells: born,
    rhD: born,
    bCell: `it has become memory cells at this count: it is drawn up to "course" 1`,
    memoryCells: b.injection
      ? never
      : `they are made after the birth: from "course" 2`,
    crossedCells: `the baby's cells are in her blood at "course" 1, the birth`,
    antibodies: b.injection
      ? never
      : `she has made none at this count: they are drawn from "course" 2`,
    injectedAntibodies: b.injection
      ? `they are drawn at "course" 1, on the baby's cells in her blood`
      : `it is given with "injection": true`,
    brokenCells: b.injection ? never : `they are broken up at "course" 5`,
  };
  return Object.fromEntries(Object.entries(why).filter(([k]) => !here.has(k)));
}

export const RhPregnancy = component({
  describe:
    "An Rh negative mother and her Rh positive babies: why the second pregnancy is the one at risk.",
  props,
  presets: "asset",
  render: (p: Props): Element[] => {
    const b = buildOf(p);
    return [
      group(
        { key: "rhPregnancy", trueColor: true, scaleWidth: true },
        lined(
          drawRh(b),
          b.outline,
          ["womb", "mothersBlood", "babysBlood"],
          ["body"],
        ),
      ),
    ];
  },
  anchors: (p: Props) => rhAnchors(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => [-HALF, CHART.y0 - 0.14, HALF, ROOF] as const,
});
