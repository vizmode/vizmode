/**
 * Gill: how a bony fish breathes, at four sizes. Its head cut level and
 * seen from above, the mouth and the gill covers pumping water over the
 * gills (`breathe`); one gill, a bony arch with two rows of filaments; a
 * length of one filament, with its lamellae; and the wall of one
 * lamella, where oxygen crosses from the water to the blood
 * (`exchange`). Water runs from left to right in all four, so the head
 * faces left.
 *
 * The exchange is counted, not painted. Water and blood run in equal
 * parcels, each with room for ten oxygens, along a wall that lets
 * through what its length and the difference across it allow (`WALL`).
 * Running opposite ways they come out as 8 of 10 taken, what a fish's
 * gill takes; the same way, over the same wall, as 5 of 10, since the
 * two come even and nothing more crosses. One oxygen goes over each time
 * a parcel of water has passed the place where the water holds one less.
 */

import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, polygon } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import {
  DEG,
  add,
  darker,
  dots,
  facets,
  hoops,
  lighter,
  mid,
  ramp,
  ribbon,
  soft,
  spoke,
  stretch,
  strokes,
} from "./cell-geom.ts";
import { lined, part } from "./cell-draw.ts";
import { hashed, through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const GILL_VIEWS = ["head", "arch", "filament", "lamella"] as const;
type View = (typeof GILL_VIEWS)[number];
export const GILL_FLOWS = ["opposite", "same"] as const;
type Flow = (typeof GILL_FLOWS)[number];

/** The places `breathe` rests at, before it comes round to the first. */
export const BREATHE_STEPS: readonly string[] = [
  "the mouth open and the covers shut, water drawn in",
  "the mouth shut and the covers open, water out over the gills",
];
/** The places `exchange` rests at. */
export const EXCHANGE_STEPS: readonly string[] = [
  "the marked water and the marked blood about to come to the wall",
  "side by side, halfway",
  "both past it",
];

export interface GillBuild {
  readonly view: View;
  readonly flow: Flow;
  readonly breathe: number;
  readonly exchange: number;
  readonly color: string;
  readonly outline?: string | undefined;
}

const HUES = {
  water: "#5aa9d6",
  spent: "#b9d6e4",
  oxygen: "#ffe36e",
  /** Blood with no oxygen, and with all it can hold. */
  poor: "#6d2433",
  rich: "#dd3a3a",
  filament: "#c8434a",
  bone: "#e6dcc4",
  flesh: "#d9a58c",
  cavity: "#f3e3da",
} as const;

/** Blood's color, by how much of the oxygen it can hold it has. */
const bloodOf = (share: number): string =>
  mix(HUES.poor, HUES.rich, clamp(share));

/** A line with an arrow's head at its end. */
function arrow(
  line: readonly Vec[],
  color: string,
  width: number,
  head: number,
): Element[] {
  const end = line.at(-1)!;
  const from = line.at(-2)!;
  const a = libm.atan2(end[1] - from[1], end[0] - from[0]);
  return [
    strokes([line], color, width),
    facets(
      [
        [
          spoke(end, head, a),
          spoke(end, 0.62 * head, a + 100 * DEG),
          spoke(end, 0.62 * head, a - 100 * DEG),
        ],
      ],
      color,
    ),
  ];
}

// ----- The head, cut level and seen from above --------------------------------

/** How far the mouth is open at a count, the covers as far shut. */
export const mouthAt = (breathe: number): number =>
  (1 + libm.cos(Math.PI * breathe)) / 2;

const ARCHES = 4;
/** Where each gill arch is cut, on the left side: `y` up. */
const archAt = (i: number): Vec => [-0.3 + 0.3 * i, 0.47 - 0.055 * i];
/** The way its two rows of filaments lie, out and back. */
const ROWS = [38 * DEG, 80 * DEG] as const;
const rowLong = (i: number): number => 0.36 - 0.015 * i;
/** The hinge each cover swings on, and its free edge when shut. */
const HINGE: Vec = [-0.42, 0.9];
const COVER_WIDE = 15 * DEG;

const flip = (pts: readonly Vec[], way: number): Vec[] =>
  pts.map(([x, y]) => [x, y * way]);

/** One side's cover, from its hinge to its free edge, swung `open`. */
function coverLine(open: number): Vec[] {
  const at = (x: number, y: number): Vec => {
    const [dx, dy] = [x - HINGE[0], y - HINGE[1]];
    const a = COVER_WIDE * open;
    const [c, s] = [libm.cos(a), libm.sin(a)];
    return [HINGE[0] + dx * c - dy * s, HINGE[1] + dx * s + dy * c];
  };
  return through([
    at(-0.42, 0.9),
    at(0.05, 0.99),
    at(0.6, 0.99),
    at(1.12, 0.87),
  ]);
}

/** The way water takes through gap `j` of five, on the left side. */
function waterWay(j: number): Vec[] {
  const gap = (i: number): Vec => {
    const a = archAt(clamp(i - 1, 0, ARCHES - 1));
    const b = archAt(clamp(i, 0, ARCHES - 1));
    return i === 0
      ? [b[0] - 0.12, b[1] + 0.02]
      : i === ARCHES
        ? [a[0] + 0.15, a[1] - 0.02]
        : mid(a, b);
  };
  const g = gap(j);
  const y = 0.03 + 0.07 * (ARCHES - j);
  return through([
    [-2.15, 0.5 * y],
    [-1.6, 0.5 * y],
    [-1, 1.1 * y],
    [g[0] - 0.3, lerp(y, g[1], 0.45)],
    g,
    [g[0] + 0.16, g[1] + 0.27],
    [Math.max(0.55, g[0] + 0.42), 0.84],
    [1.25, 1.02],

    [1.75, 1.1],
  ]);
}
const WAYS = Array.from({ length: ARCHES + 1 }, (_, j) => waterWay(j));
/** Where along its way a mouthful is, in the mouth at 0 and out at 1. */
const along = (u: number): number => lerp(0.3, 0.8, u);
/** Drops of one mouthful down each way, and how far apart. */
const DROPS = [-0.12, -0.08, -0.04, 0, 0.04, 0.08, 0.12];

function head(b: GillBuild): Drawing {
  const open = mouthAt(b.breathe);
  const out = 1 - open;
  const skin = b.color;
  const inner = HUES.flesh;
  const both = [1, -1] as const;
  // The jaws, parted at the mouth, and the cheeks back to the hinges.
  const lip = 0.03 + 0.15 * open;
  const cheeks = both.map((s) =>
    flip(
      [
        ...through([
          [-1.62, lip],
          [-1.6, lip + 0.16],
          [-1.1, 0.6],
          [-0.42, 0.97],
        ]),
        ...through([
          [-0.36, 0.84],
          [-0.5, 0.66],
          [-0.95, 0.38],
          [-1.35, lip + 0.1],
          [-1.62, lip],
        ]),
      ],
      s,
    ),
  );
  // The body behind the gills, with the gullet down its middle.
  const trunk = (d: number): Vec[][] =>
    both.map((s) =>
      flip(
        through([
          [1.9, 0.05 + 0.3 * d],
          [1.36, 0.05 + 0.5 * d],
          [1.05 + d, 0.12 + 0.5 * d],
          [0.98 + d, 0.36],
          [1.02 + d, 0.62 - 0.3 * d],
          [1.22 + 0.5 * d, 0.8 - d],
          [1.5, 0.87 - d],
          [1.9, 0.88 - d],
        ]),
        s,
      ),
    );
  const side: Vec[] = [
    [-1.6, lip],
    [-0.9, 0.46],
    [-0.35, 0.88],
    [0.3, 0.94],
    [1.0, 0.82],
    [1.2, 0.3],
    [1.9, 0.07],
  ];
  const floor = [...through(side), ...flip(through(side), -1).reverse()];
  const arches = both.flatMap((s) =>
    Array.from({ length: ARCHES }, (_, i) => ({ s, i, at: archAt(i) })),
  );
  const rows = (k: number): Vec[][] =>
    arches.map(({ s, i, at }) => {
      const a = ROWS[k]!;
      const l = rowLong(i);
      return flip(
        ribbon([at, spoke(at, 0.5 * l, a), spoke(at, l, a)], (u) =>
          lerp(0.036, 0.016, u),
        ),
        s,
      );
    });
  // The lamellae of each, too fine to tell apart here: its teeth.
  const teeth = arches.flatMap(({ s, i, at }) =>
    ROWS.flatMap((a) =>
      Array.from({ length: 9 }, (_, k): Vec[] => {
        const c = spoke(at, rowLong(i) * lerp(0.18, 0.96, k / 8), a);
        return flip(
          [spoke(c, 0.05, a + 90 * DEG), spoke(c, 0.05, a - 90 * DEG)],
          s,
        );
      }),
    ),
  );
  const rakers = arches.flatMap(({ s, at }) =>
    [205, 245].map((a) =>
      flip([spoke(at, 0.04, a * DEG), spoke(at, 0.13, a * DEG)], s),
    ),
  );
  const covers = both.map((s) =>
    flip(
      ribbon(coverLine(out), (u) => lerp(0.06, 0.022, u)),
      s,
    ),
  );
  // Each mouthful, from before the lips to behind the covers.
  const fresh: [number, number, number][] = [];
  const spent: [number, number, number][] = [];
  const turn = b.breathe - 2 * Math.floor(b.breathe / 2);
  for (const u of [turn, turn - 2]) {
    for (const [j, way] of WAYS.entries()) {
      for (const [n, d] of DROPS.entries()) {
        const at = along(u) + d + 0.04 * (hashed(n, j + 3) - 0.5);
        const r = 0.032 * ramp(at, 0, 0.1) * (1 - ramp(at, 0.9, 1));
        if (r > 0.002) {
          const p = stretch(way, 0, clamp(at)).at(-1)!;
          const past = p[1] > 0.62;
          for (const s of both) {
            (past ? spent : fresh).push([p[0], p[1] * s, r]);
          }
        }
      }
    }
  }
  // Which way it is being moved: in at the mouth, or out by the covers.
  const inward = ramp(open, 0.55, 1);
  const outward = ramp(out, 0.55, 1);
  return {
    els: [
      ...part("cavity", [facets([floor], HUES.cavity)]),
      ...part("body", [
        facets(trunk(0), skin, { key: "skin" }),
        facets(trunk(0.07), inner),
      ]),
      ...part("mouth", [soft(cheeks, skin, { key: "jaws" })]),
      ...part("gillRakers", [strokes(rakers, darker(HUES.bone, 0.12), 0.02)]),
      ...part("gillFilaments", [
        strokes(teeth, darker(HUES.filament, 0.02), 0.02),
        facets([...rows(0), ...rows(1)], HUES.filament),
      ]),
      ...part("gillArches", [
        dots(
          arches.map(({ s, at }) => [at[0], at[1] * s, 0.062]),
          HUES.bone,
        ),
        hoops(
          arches.map(({ s, at }) => [at[0], at[1] * s, 0.062]),
          darker(HUES.bone, 0.3),
          0.014,
        ),
      ]),
      ...part("gillCover", [soft(covers, darker(skin, 0.06), { key: "lids" })]),
      ...part("water", [
        ...(fresh.length === 0
          ? []
          : [dots(fresh, darker(HUES.water, 0.08), { key: "fresh" })]),
        ...(spent.length === 0
          ? []
          : [dots(spent, mix(HUES.water, HUES.spent, 0.6), { key: "spent" })]),
        ...part(
          "in",
          arrow(
            [
              [-2.2, 0],
              [-1.9, 0],
              [-1.72, 0],
            ],
            HUES.water,
            0.04,
            0.11,
          ),
          inward,
        ),
        ...part(
          "out",
          both.flatMap((s) =>
            arrow(
              flip(
                [
                  [1.28, 1.0],
                  [1.5, 1.06],
                  [1.72, 1.1],
                ],
                s,
              ),
              HUES.water,
              0.04,
              0.11,
            ),
          ),
          outward,
        ),
      ]),
    ],
    anchors: {
      mouth: [-1.56, lip + 0.07],
      gillCover: coverLine(out).at(-6)!,
      gillFilaments: spoke(archAt(1), 0.25, ROWS[1]),
      gillArches: archAt(1),
    },
  };
}

// ----- One gill -----------------------------------------------------------------

const BOW = { at: [-1.05, 0] as Vec, r: 1.3, half: 64 * DEG } as const;

function arch(): Drawing {
  const on = (r: number, u: number): Vec =>
    spoke(BOW.at, r, lerp(-BOW.half, BOW.half, u));
  const line = (r: number): Vec[] =>
    Array.from({ length: 17 }, (_, i) => on(r, i / 16));
  const n = 44;
  // Longest at the middle of the arch, and swept a little to its ends.
  const row = (shift: number, short: number): Vec[][] =>
    Array.from({ length: n }, (_, i) => {
      const u = lerp(0.03, 0.97, (i + shift) / n);
      const v = 2 * u - 1;
      const l = short * (1.04 - 0.5 * v * v);
      const a = lerp(-BOW.half, BOW.half, u) * 0.82;
      const p = on(BOW.r + 0.02, u);
      return ribbon(
        [p, spoke(p, 0.55 * l, a), spoke(p, l, a - 0.05 * v)],
        (t) => lerp(0.021, 0.011, t),
      );
    });
  const rakers = Array.from({ length: 20 }, (_, i): Vec[] => {
    const u = lerp(0.06, 0.94, i / 19);
    const a = lerp(-BOW.half, BOW.half, u);
    const p = on(BOW.r - 0.1, u);
    const l = 0.26 - 0.14 * Math.abs(2 * u - 1);
    return [p, spoke(p, l, a + Math.PI + 0.18)];
  });
  return {
    els: [
      ...part("gillRakers", [
        strokes(rakers, darker(HUES.bone, 0.2), 0.05),
        strokes(rakers, lighter(HUES.bone, 0.02), 0.03),
      ]),
      ...part("gillFilaments", [
        facets(row(0.5, 0.98), darker(HUES.filament, 0.16), { key: "far" }),
        facets(row(0, 1.04), HUES.filament, { key: "near" }),
      ]),
      ...part("gillArches", [
        soft([ribbon(line(BOW.r - 0.05), () => 0.12)], HUES.bone, {
          key: "bar",
        }),
      ]),
      ...part("bloodToGill", [strokes([line(BOW.r + 0.02)], HUES.poor, 0.05)]),
      ...part("bloodFromGill", [
        strokes([line(BOW.r - 0.06)], HUES.rich, 0.05),
      ]),
    ],
    anchors: {
      gillArches: on(BOW.r - 0.13, 0.5),
      gillFilaments: on(BOW.r + 0.6, 0.62),
      bloodToGill: on(BOW.r + 0.02, 0.3),
      bloodFromGill: on(BOW.r - 0.06, 0.42),
    },
  };
}

// ----- A length of one filament --------------------------------------------------

const PLATES = 5;
const APART = 0.56;
/** Half a lamella's length, the way the water runs, and how it stands out. */
const HALF = 1;
const OUT: Vec = [-0.2, -0.42];

function filament(): Drawing {
  const base = (i: number): number => (i - (PLATES - 1) / 2) * APART + 0.16;
  // How far a lamella stands off the filament along it: a low, round leaf.
  const leaf = (u: number): number =>
    libm.pow(Math.max(0, 1 - (2 * u - 1) * (2 * u - 1)), 0.42);
  const on = (i: number, u: number, v: number, down = 0): Vec => [
    lerp(-HALF, HALF, u) + OUT[0] * v * leaf(u),
    base(i) + OUT[1] * v * leaf(u) - down,
  ];
  const us = Array.from({ length: 25 }, (_, k) => k / 24);
  const order = Array.from({ length: PLATES }, (_, i) => i);
  const SLICES = 12;
  const plate = (i: number): Element[] => [
    facets(
      [
        [
          ...us.map((u) => on(i, u, 1)),
          ...us.map((u) => on(i, u, 1, 0.06)).reverse(),
        ],
      ],
      mix(HUES.filament, HUES.poor, 0.55),
    ),
    // The blood in it, from dark where it enters to bright where it leaves.
    ...Array.from({ length: SLICES }, (_, k) => {
      const [a, c] = [k / SLICES, (k + 1.12) / SLICES];
      const part = Array.from({ length: 5 }, (_g, n) =>
        Math.min(1, lerp(a, c, n / 4)),
      );
      return facets(
        [
          [
            ...part.map((u) => on(i, u, 1)),
            ...part.map((u) => on(i, u, 0)).reverse(),
          ],
        ],
        bloodOf(1 - (k + 0.5) / SLICES),
      );
    }),
  ];
  const pillars = order.flatMap((i) =>
    Array.from({ length: 22 }, (_, k): [number, number, number] => {
      const [x, y] = on(
        i,
        lerp(0.09, 0.91, (k + (k % 2) * 0.5) / 22),
        k % 2 === 0 ? 0.34 : 0.7,
      );
      return [x, y, 0.017];
    }),
  );
  const tall = (PLATES * APART) / 2 + 0.2;
  const slab: Vec[] = [
    [-HALF - 0.1, -tall],
    [HALF + 0.1, -tall],
    [HALF + 0.1, tall],
    [-HALF - 0.1, tall],
  ];
  const vessel = (x: number): Vec[] => [
    [x, -tall - 0.02],
    [x, 0],
    [x, tall + 0.02],
  ];
  const stream = (i: number): Vec[] =>
    [-0.4, -0.1, 0.5, 1.1, 1.36].map((u): Vec => [
      lerp(-HALF, HALF, u) + OUT[0] * 0.6,
      base(i) + APART * 0.5 + OUT[1] * 0.62,
    ]);
  const blood = (i: number): Vec[] =>
    [0.8, 0.5, 0.26].map((u) => on(i, u, 0.52));
  return {
    els: [
      ...part("gillFilaments", [
        facets([slab], mix(HUES.filament, HUES.bone, 0.45), { key: "slab" }),
      ]),
      ...part("bloodToGill", [
        strokes([vessel(HALF + 0.12)], darker(HUES.poor, 0.06), 0.2),
        strokes([vessel(HALF + 0.12)], HUES.poor, 0.15),
      ]),
      ...part("bloodFromGill", [
        strokes([vessel(-HALF - 0.12)], darker(HUES.rich, 0.12), 0.2),
        strokes([vessel(-HALF - 0.12)], HUES.rich, 0.15),
      ]),
      // Seen from a little above, each hides the back of the one under it.
      ...part("lamellae", order.flatMap(plate)),
      ...part("pillarCells", [dots(pillars, mix(HUES.bone, HUES.rich, 0.25))]),
      ...part(
        "blood",
        order.flatMap((i) => arrow(blood(i), "#fbeee6", 0.035, 0.1)),
      ),
      ...part(
        "water",
        order.flatMap((i) => arrow(stream(i), HUES.water, 0.06, 0.15)),
      ),
    ],
    anchors: {
      lamellae: on(2, 0.5, 0.92),
      gillFilaments: [HALF * 0.2, tall - 0.06],
      water: stream(3)[0]!,
      blood: blood(2)[1]!,
      bloodToGill: [HALF + 0.12, tall - 0.1],
      bloodFromGill: [-HALF - 0.12, tall - 0.1],
    },
  };
}

// ----- The wall of one lamella ----------------------------------------------------

/** What a parcel can hold. */
export const ROOM = 10;
/**
 * How much the wall lets through, by its length and the flow past it:
 * for equal flows, opposite ways take WALL / (1 + WALL) of the oxygen,
 * and the same way half of 1 - exp(-2 * WALL).
 */
export const WALL = 4;

/** The oxygen in the water a share `x` along the wall from where it enters. */
export const waterHolds = (flow: Flow, x: number): number =>
  flow === "opposite"
    ? 1 - (WALL / (1 + WALL)) * clamp(x)
    : (1 + libm.exp(-2 * WALL * clamp(x))) / 2;

/** Where each oxygen goes over: where the water holds a half less than it. */
export const overAt = (flow: Flow): readonly number[] => {
  const all: number[] = [];
  for (let k = 0; k < ROOM; k++) {
    const left = 1 - (k + 0.5) / ROOM;
    if (flow === "opposite") {
      const x = ((1 - left) * (1 + WALL)) / WALL;
      if (x < 1) {
        all.push(x);
      }
    } else if (2 * left - 1 > libm.exp(-2 * WALL)) {
      all.push(-libm.log(2 * left - 1) / (2 * WALL));
    }
  }
  return all;
};

/** Between one parcel and the next, so each oxygen goes as two meet. */
const SPACING = 0.25;
/** How far along a parcel goes in one count, and where the marked two meet. */
const SPEED = 0.75;
const MEET = 0.5625;
/** How long an oxygen takes to go over, in counts. */
const OVER = 0.09;

/** The wall's length drawn, and the lanes' half height and places. */
const LONG = 3.5;
const LANE = { water: 0.42, blood: -0.42, half: 0.36 } as const;
const PARCEL = { half: 0.375, tall: 0.25 } as const;
/** What is drawn of each lane: some way past the wall at either end. */
const ENDS = [-0.36, 1.48] as const;
const onWall = (x: number): number => (x - 0.5) * LONG;

export interface Parcel {
  /** Which it is, 0 the marked one. */
  readonly i: number;
  /** Where along the wall. */
  readonly x: number;
  /** The oxygens it holds, each once it has gone over. */
  readonly holds: number;
}
export interface Crossing {
  readonly water: number;
  readonly blood: number;
  readonly place: number;
  /** How far over it is, 0 in the water to 1 in the blood. */
  readonly over: number;
  /** Which of its blood parcel's it is, in the order they came. */
  readonly nth: number;
}

const waterX = (i: number, t: number): number =>
  MEET + (t - 1) * SPEED + i * SPACING;
const bloodX = (flow: Flow, j: number, t: number): number =>
  flow === "same" ? waterX(j, t) : MEET - (t - 1) * SPEED + j * SPACING;

const PARCELS = Array.from({ length: 25 }, (_, k) => k - 12);

/** Every parcel of water and of blood at a count, and each oxygen's place. */
export function exchangeAt(
  flow: Flow,
  t: number,
): { water: Parcel[]; blood: Parcel[]; oxygens: Crossing[] } {
  const places = overAt(flow);
  const oxygens = PARCELS.flatMap((i) =>
    places.map((x, k): Crossing => {
      const when = 1 + (x - MEET - i * SPACING) / SPEED;
      return {
        water: i,
        // Whichever is across the wall from it then.
        blood:
          flow === "same"
            ? i
            : Math.round((x - MEET + (when - 1) * SPEED) / SPACING),
        place: k,
        over: ramp(t, when - OVER / 2, when + OVER / 2),
        nth: flow === "same" ? k : places.length - 1 - k,
      };
    }),
  );
  const held = (over: readonly Crossing[]): number =>
    over.filter((o) => o.over > 0.5).length;
  return {
    water: PARCELS.map((i) => ({
      i,
      x: waterX(i, t),
      holds: ROOM - held(oxygens.filter((o) => o.water === i)),
    })),
    blood: PARCELS.map((i) => ({
      i,
      x: bloodX(flow, i, t),
      holds: held(oxygens.filter((o) => o.blood === i)),
    })),
    oxygens,
  };
}

/** The place of one of the ten in its parcel, from the wall outward. */
const seat = (n: number, way: number): Vec => [
  ((n % 5) - 2) * 0.135,
  way * (Math.floor(n / 5) - 0.5) * 0.2,
];

/** A parcel's outline about a point: a round-ended box. */
const parcelLoop = (c: Vec, k = 1): Vec[] =>
  Array.from({ length: 40 }, (_, n): Vec => {
    const a = ((n + 0.5) / 40) * 2 * Math.PI;
    const [co, si] = [libm.cos(a), libm.sin(a)];
    const r = libm.pow(
      libm.pow(Math.abs(co), 4) + libm.pow(Math.abs(si), 4),
      -0.25,
    );
    return [
      c[0] + co * r * PARCEL.half * k,
      c[1] + si * r * PARCEL.tall * (k === 1 ? 1 : 1.12),
    ];
  });

function lamella(b: GillBuild): Drawing {
  const { water, blood, oxygens } = exchangeAt(b.flow, b.exchange);
  const seen = (p: Parcel): boolean =>
    p.x > ENDS[0] - 0.2 && p.x < ENDS[1] + 0.2;
  const at = (x: number, lane: "water" | "blood"): Vec => [
    onWall(x),
    LANE[lane],
  ];
  const lane = (name: "water" | "blood"): Vec[] => {
    const y = LANE[name];
    const [x0, x1] = [onWall(ENDS[0]), onWall(ENDS[1])];
    return [
      [x0, y - LANE.half],
      [x1, y - LANE.half],
      [x1, y + LANE.half],
      [x0, y + LANE.half],
    ];
  };
  const inLane = (p: Parcel): boolean => {
    const x = onWall(p.x);
    return (
      x - PARCEL.half > onWall(ENDS[0]) && x + PARCEL.half < onWall(ENDS[1])
    );
  };
  const places = overAt(b.flow);
  const o2: [number, number, number][] = [];
  for (const p of water.filter((w) => seen(w) && inLane(w))) {
    const c = at(p.x, "water");
    // The last in their parcel never go over; the rest go from the wall up.
    for (let n = places.length; n < ROOM; n++) {
      const [x, y] = add(c, seat(n, 1));
      o2.push([x, y, 0.046]);
    }
  }
  for (const o of oxygens) {
    const w = water[o.water + 12];
    const c = blood[o.blood + 12];
    if (w === undefined || c === undefined) {
      continue;
    }
    if (!inLane(o.over < 0.5 ? w : c)) {
      continue;
    }
    const from = add(at(w.x, "water"), seat(o.place, 1));
    const to = add(at(c.x, "blood"), seat(o.nth, -1));
    // Halfway over is in the wall, wherever in its parcel it sat.
    o2.push([
      lerp(from[0], to[0], o.over),
      o.over < 0.5
        ? lerp(from[1], 0, 2 * o.over)
        : lerp(0, to[1], 2 * o.over - 1),
      0.046,
    ]);
  }
  const marked = (all: readonly Parcel[]): Parcel => all[12]!;
  const [wm, bm] = [marked(water), marked(blood)];
  const wall = (y: number): Vec[] => [
    [onWall(0), y],
    [onWall(0.5), y],
    [onWall(1), y],
  ];
  const way = b.flow === "same" ? 1 : -1;
  return {
    els: [
      ...part("water", [
        facets([lane("water")], mix(HUES.spent, "#ffffff", 0.45), {
          key: "stream",
        }),
        ...water
          .filter(inLane)
          .map((p) =>
            soft(
              [parcelLoop(at(p.x, "water"))],
              mix(HUES.spent, HUES.water, p.holds / ROOM),
              { key: `parcel${p.i + 12}` },
            ),
          ),
        ...arrow(
          [
            [-0.8, LANE.water + LANE.half + 0.16],
            [0, LANE.water + LANE.half + 0.16],
            [0.75, LANE.water + LANE.half + 0.16],
          ],
          HUES.water,
          0.06,
          0.16,
        ),
      ]),
      ...part("blood", [
        facets([lane("blood")], mix(HUES.rich, "#fff4ee", 0.78), {
          key: "stream",
        }),
        ...blood.filter(inLane).map((p) =>
          soft([parcelLoop(at(p.x, "blood"))], bloodOf(p.holds / ROOM), {
            key: `parcel${p.i + 12}`,
          }),
        ),
        ...arrow(
          [
            [-0.8 * way, LANE.blood - LANE.half - 0.16],
            [0, LANE.blood - LANE.half - 0.16],
            [0.75 * way, LANE.blood - LANE.half - 0.16],
          ],
          HUES.rich,
          0.06,
          0.16,
        ),
      ]),
      // Shut off from each other but where the wall is thin.
      ...part("lamellaWall", [
        strokes([wall(0)], darker(HUES.filament, 0.08), 0.1),
        strokes([wall(0)], lighter(HUES.filament, 0.12), 0.04),
      ]),
      ...part("oxygen", [
        dots(
          o2.map(([x, y]) => [x, y, 0.058]),
          "#8a6a12",
          { key: "rims" },
        ),
        dots(o2, HUES.oxygen, { key: "fills" }),
      ]),
      ...part("markedWater", [
        path1(parcelLoop(at(wm.x, "water"), 1.08), "#1f5f8a"),
      ]),
      ...part("markedBlood", [
        path1(parcelLoop(at(bm.x, "blood"), 1.08), "#3a0d16"),
      ]),
    ],
    anchors: {
      markedWater: add(at(wm.x, "water"), [0, PARCEL.tall * 1.12]),
      markedBlood: add(at(bm.x, "blood"), [0, -PARCEL.tall * 1.12]),
      lamellaWall: [onWall(0.78), 0],
    },
  };
}

const path1 = (loop: readonly Vec[], color: string): Element =>
  polygon(loop, { fill: null, color, width: 0.045, join: "round" });

// ----- The component --------------------------------------------------------------

interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

const draw = (b: GillBuild): Drawing =>
  b.view === "head"
    ? head(b)
    : b.view === "arch"
      ? arch()
      : b.view === "filament"
        ? filament()
        : lamella(b);

/** What an outline the author asks for runs round, and the shapes inside it. */
const SOLID = ["mouth", "body", "gillCover", "gillArches", "gillFilaments"];
const INKED = ["skin", "jaws", "lids", "bar", "near", "slab", "stream"];

export function drawGill(b: GillBuild): Element[] {
  return [
    group(
      { key: "gill", trueColor: true, scaleWidth: true },
      lined(
        draw(b).els,
        b.outline,
        b.view === "lamella" ? ["water", "blood"] : SOLID,
        INKED,
      ),
    ),
  ];
}

const REACH: Readonly<Record<View, readonly [number, number, number, number]>> =
  {
    head: [-2.3, -1.4, 1.95, 1.4],
    arch: [-0.75, -1.6, 1.4, 1.6],
    filament: [-1.98, -1.75, 1.75, 1.65],
    lamella: [onWall(ENDS[0]) - 0.02, -1.08, onWall(ENDS[1]) + 0.02, 1.08],
  };

/** The layout box: the view's, the same at every count. */
export const gillBounds = (
  b: GillBuild,
): readonly [number, number, number, number] => REACH[b.view];

/** Every part some view draws, in words. */
const NAMES: Readonly<Record<string, string>> = {
  mouth: "a mouth",
  gillCover: "a gill cover",
  gillArches: "a gill arch",
  gillRakers: "gill rakers",
  gillFilaments: "gill filaments",
  lamellae: "lamellae",
  pillarCells: "pillar cells",
  bloodToGill: "the vessel that brings blood",
  bloodFromGill: "the vessel that takes blood away",
  water: "water",
  blood: "blood",
  oxygen: "oxygen",
  lamellaWall: "a lamella's wall",
  markedWater: "the marked water",
  markedBlood: "the marked blood",
};

function absentOf(b: GillBuild): Record<string, string> {
  const here = drawnKeys(draw(b).els);
  const out: Record<string, string> = {};
  for (const key of Object.keys(NAMES)) {
    if (!here.has(key)) {
      const where = GILL_VIEWS.filter((view) =>
        drawnKeys(draw({ ...b, view }).els).has(key),
      );
      out[key] = `${NAMES[key]} is not drawn at this size: "view" ${where
        .map((v) => `"${v}"`)
        .join(" or ")} draws it`;
    }
  }
  return out;
}

const props = z.object({
  /** A gill by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** The head, or the lamella where `exchange` or `flow` is given. */
  view: z.enum(GILL_VIEWS).optional(),
  /** Which way the blood runs past the water; in no fish the same way. */
  flow: z.enum(GILL_FLOWS).optional(),
  /** Breaths, from 0; BREATHE_STEPS has the stops. */
  breathe: z.number().optional(),
  /** One parcel of water and one of blood past the wall, 0 to 2. */
  exchange: z.number().optional(),
  /** The fish's skin. */
  color: z.string().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): GillBuild {
  const seen =
    p.view ??
    (p.exchange === undefined && p.flow === undefined ? "head" : "lamella");

  const only = (prop: "flow" | "breathe" | "exchange", view: View): void => {
    if (p[prop] !== undefined && seen !== view) {
      throw new RenderError(
        `"${prop}" is seen only in "view": "${view}", not "${seen}": give that view, or leave it out`,
        prop,
      );
    }
  };
  only("breathe", "head");
  only("flow", "lamella");
  only("exchange", "lamella");
  if (p.breathe !== undefined && p.breathe < 0) {
    throw new RenderError(
      `"breathe" counts from 0, not ${p.breathe}`,
      "breathe",
    );
  }
  if (p.exchange !== undefined && (p.exchange < 0 || p.exchange > 2)) {
    throw new RenderError(
      `"exchange" runs from 0 to 2, not ${p.exchange}`,
      "exchange",
    );
  }
  return {
    view: seen,

    flow: p.flow ?? "opposite",
    breathe: p.breathe ?? 0,
    exchange: p.exchange ?? 1,
    color: p.color === undefined ? "#8d9a94" : named(p.color, {}),
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

/** The build a gill's props make, for its tests. */
export const gillBuild = (given: Record<string, unknown>): GillBuild =>
  buildOf(props.parse(given));

export const Gill = component({
  describe:
    "A bony fish's gill, and how it takes oxygen from water, at four sizes: view is head (cut level, from above), arch (one gill, with its filaments), filament (its lamellae) or lamella (one's wall). breathe pumps water through the head: 0 the mouth open, 1 the gill covers open. exchange takes water and blood past the wall, 0 to 2, each oxygen counted as it goes over; flow is opposite, as in a fish, or same, to compare.",
  props,
  presets: "asset",
  render: (p: Props) => drawGill(buildOf(p)),
  anchors: (p: Props) => draw(buildOf(p)).anchors,
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: (p: Props) => gillBounds(buildOf(p)),
});
