/**
 * What the placenta does: a mother late in pregnancy, seen from her left,
 * the placenta on the womb's wall and the cord from it to the baby
 * (pregnancy.ts, at 36 weeks); a lens on one villus, enlarged; the
 * mother's blood loose in a pool round it and the baby's in its own
 * vessels inside it; and what crosses the thin layer between them.
 *
 * The mother's blood enters the space round the villi from the spiral
 * arteries of the womb's wall, flows round them, and drains back through
 * its veins: drawn as two lanes from an artery to a vein, one round
 * under the villus, up its right side and in beside the stalk to the
 * plate, then down outside, the other straight under it, and cells at
 * rest. What crosses goes in on the villus's right, where the near lane
 * passes, and out on its left; in life everything crosses all along the
 * villus, and the picture sets them apart to be read. A cell is red with
 * oxygen and loses or gains it only where oxygen crosses: hers in the
 * near lane there, the baby's in its vessel beside it. Her plasma and the
 * baby's are told apart by their ground, as by where they lie.
 *
 * The baby's blood comes through the cord's two arteries into the vessels
 * of the villi and goes back to the baby through the cord's one vein,
 * which so carries the blood rich in oxygen (McNanley and Woods,
 * "Placental physiology", GLOWM, 2008; Stanford Medicine Children's
 * Health, "Blood circulation in the fetus and newborn"; Cleveland Clinic,
 * "Single umbilical artery"). Oxygen and glucose go from her blood to the
 * baby's, and carbon dioxide and urea from the baby's to hers (Gest,
 * "Placenta", Texas Tech University Health Sciences Center El Paso,
 * 2015; Cleveland Clinic, "Placenta"). The two bloods flow on either side
 * of a layer of cells and do not run together, though some of the baby's
 * red cells reach her blood (Gest), which is why Rh matters
 * (rh-pregnancy.ts).
 *
 * The villus is not drawn to the mother's scale: the lens says it is
 * enlarged. Its shape, its one loop of vessel, the lanes of her blood and
 * the paths of what crosses are judged.
 */

import { silhouetteOf } from "./anatomy.ts";
import { lined } from "./cell-draw.ts";
import { darker, dots, facets, hoops, tubes } from "./cell-geom.ts";
import { arrows } from "./child-side.ts";
import { PALETTE } from "./color.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { circle, group, line, mix, named, path, text } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import { HUES as GAS } from "./gas-exchange.ts";
import type { Vec } from "./geometry.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import type { PregnancyBuild } from "./pregnancy.ts";
import { drawPregnancy, pregnancyBuild, pregnancyPlaces } from "./pregnancy.ts";

const clamp = (v: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, v));
const smooth = (t: number): number => {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
};
const add = (a: Vec, b: Vec, k = 1): Vec => [a[0] + b[0] * k, a[1] + b[1] * k];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1]];
const len = (a: Vec): number => Math.hypot(a[0], a[1]);
const unit = (a: Vec): Vec => {
  const d = len(a);
  return d === 0 ? [1, 0] : [a[0] / d, a[1] / d];
};
const left = ([x, y]: Vec): Vec => [-y, x];
const n3 = (v: number): number => Math.round(1000 * v) / 1000;
const frac = (v: number): number => v - Math.floor(v);

/** The places `course` rests at. */
export const COURSE_STEPS = [
  "the placenta on the womb's wall, and the cord from it to the baby",
  "one villus enlarged: her blood loose in a pool round it, the baby's in its own vessels, a thin layer between",
  "in: oxygen and sugar cross from her blood to the baby's, which the cord's vein takes to the baby",
  "out: carbon dioxide and urea, which the cord's two arteries bring, cross to her blood, which takes them away",
  "both at once, all the time",
] as const;
export const LAST = COURSE_STEPS.length - 1;

/** The week the mother is drawn at. */
export const WEEK = 36;

// ----- Colors -----------------------------------------------------------------------------------------------

const INK = "#c9d1da";
const LEADER = "#6b7785";
const LENS = "#fbf7f2";
const RIM = "#8f8a86";
const LENS_INK = "#3a3f47";
const RICH = GAS.rich;
const SPENT = GAS.poor;
const BETWEEN = GAS.between;
/** Her plasma, the ground her cells lie loose in, and the baby's, inside its vessel: told apart by how light they are. */
const POOL = "#efd08a";
const BABYS_PLASMA = "#fff8ef";
/** The baby's side: the chorionic plate and the villus, the placenta's own tissue. */
const TISSUE = "#e2a3b0";
const PLATE = "#d58fa0";
/** The layer of cells over the villus, between the bloods. */
const LAYER = "#a8506a";
const WALL = PALETTE["pink-light"]!;
const VESSEL = "#7a3045";
const OXYGEN = GAS.oxygen;
const OXYGEN_RIM = GAS.oxygenRim;
const DIOXIDE = GAS.dioxide;
const SUGAR = "#e39b2d";
/** Brown, so it is no spent cell's purple. */
const UREA = "#8b5a2b";

// ----- The timing -------------------------------------------------------------------------------------------

const seen = (c: number, from: number, over = 0.4): number =>
  smooth((c - from) / over);
const FAINT = 0.03;
const shown = (
  key: string,
  u: number,
  els: () => readonly Element[],
): Element[] =>
  u <= FAINT
    ? []
    : [group({ key, ...(u >= 1 ? {} : { opacity: n3(u) }) }, els())];

const lensAt = (c: number): number => seen(c, 0.5);
/** What goes in to the baby: shown at 2, gone by 3, back at 4. */
export const inAt = (c: number): number =>
  Math.max(seen(c, 1.5, 0.45) * (1 - seen(c, 2.55, 0.4)), seen(c, 3.55, 0.4));
/** What comes out to the mother: shown from 3. */
export const outAt = (c: number): number => seen(c, 2.5, 0.45);

// ----- The mother, from pregnancy.ts -------------------------------------------------------------------------

const BUILD: PregnancyBuild = pregnancyBuild({ week: WEEK, scan: false });
const buildFor = (outline: string | undefined): PregnancyBuild =>
  outline === undefined
    ? BUILD
    : pregnancyBuild({ week: WEEK, scan: false, outline });
/** Where the mother is set in the picture, at her own scale. */
const FIG: Vec = [0.35, 0];
const inFig = (q: Vec): Vec => add(q, FIG);
const PLACES = pregnancyPlaces(BUILD);
export const PLACENTA_AT: Vec = inFig(PLACES.placenta);

/** The mother, without the scale bar, which the enlarged villus does not keep. */
function motherEl(outline: string | undefined): Element[] {
  const drop = (els: readonly Element[]): Element[] =>
    els
      .filter((e) => e.key !== "scaleBar")
      .map((e) =>
        e.kind === "group" ? { ...e, children: drop(e.children) } : e,
      );
  return [
    group({ key: "figure", at: FIG }, drop(drawPregnancy(buildFor(outline)))),
  ];
}

// ----- The lens: one villus, enlarged -------------------------------------------------------------------------

interface Lens {
  readonly at: Vec;
  readonly r: number;
}
export const LENS_AT: Lens = { at: [3.85, 0.55], r: 2.95 };
/** The ring on the placenta round what the lens enlarges. */
export const RING: Lens = { at: PLACENTA_AT, r: 0.42 };

/** The chorionic plate, on the baby's side, from here up. */
export const PLATE_Y = 1.75;
/** The womb's wall, on the mother's side, from here down. */
export const WALL_Y = -2.0;
/** The villus: a stalk from the plate and a rounded end, where the vessel runs close under its skin. */
const STALK = 0.5;
export const KNOB: Vec = [0, -0.4];
export const KNOB_R = 0.92;
/** The baby's vessel: down the stalk, round the end and up again. */
export const LIMB_X = 0.25;
const COIL = 0.62;
const LUMEN = 0.34;
const VESSEL_WALL = 0.045;
export const CELL_R = 0.12;
const DEG = Math.PI / 180;
const onKnob = (r: number, a: number): Vec => [
  KNOB[0] + r * libm.cos(a),
  KNOB[1] + r * libm.sin(a),
];

/** The villus's outline, closed, from the plate's edge round its end. */
export const VILLUS: readonly Vec[] = (() => {
  const from = libm.acos(-STALK / KNOB_R);
  const to = 2 * Math.PI + libm.acos(STALK / KNOB_R);
  const n = 40;
  return [
    [-STALK - 0.06, PLATE_Y + 0.05],
    [-STALK - 0.02, PLATE_Y - 0.3],
    [-STALK, 0.75],
    ...Array.from({ length: n + 1 }, (_, i) =>
      onKnob(KNOB_R, from + (i / n) * (to - from)),
    ),
    [STALK, 0.75],
    [STALK + 0.02, PLATE_Y - 0.3],
    [STALK + 0.06, PLATE_Y + 0.05],
  ];
})();

/** The baby's vessel, from where the cord's arteries bring it, down, round and up to its vein. */
export const LOOP: readonly Vec[] = (() => {
  const from = libm.acos(-LIMB_X / COIL);
  const to = 2 * Math.PI + libm.acos(LIMB_X / COIL);
  const n = 36;
  return [
    [-LIMB_X, 3.2],
    [-LIMB_X, PLATE_Y],
    [-LIMB_X, 0.6],
    ...Array.from({ length: n + 1 }, (_, i) =>
      onKnob(COIL, from + (i / n) * (to - from)),
    ),
    [LIMB_X, 0.6],
    [LIMB_X, PLATE_Y],
    [LIMB_X, 3.2],
  ];
})();
const LOOP_PATH = P.polyline(LOOP);

/** The layer over the villus, unbroken from where it leaves the plate, round its end, and back to the plate. */
export const LAYER_LINE: readonly Vec[] = (() => {
  const atPlate = (a: Vec, b: Vec): Vec => {
    const t = (a[1] - PLATE_Y) / (a[1] - b[1]);
    return [a[0] + (b[0] - a[0]) * t, PLATE_Y];
  };
  const n = VILLUS.length;
  return [
    atPlate(VILLUS[0]!, VILLUS[1]!),
    ...VILLUS.slice(1, -1),
    atPlate(VILLUS[n - 1]!, VILLUS[n - 2]!),
  ];
})();

/** Where the arrows saying which way the baby's blood goes stand, beside its vessel in the plate. */
export const BABYS_WAY_X = LIMB_X + LUMEN / 2 + VESSEL_WALL + 0.12;

/** Where her blood comes in, from a spiral artery under the villus's left, and where it drains, to a vein on the right. */
export const ARTERY_X = -1.15;
export const VEIN_X = 1.55;

/** A point at an angle round the villus's end, on an oval of these radii. */
const onOval = (rx: number, ry: number, a: number): Vec => [
  KNOB[0] + rx * libm.cos(a),
  KNOB[1] + ry * libm.sin(a),
];
/** The lane of her blood that runs close round the villus, and gives up what crosses. */
const NEAR = { rx: 1.25, ry: 1.12 } as const;
const arc = (
  o: { rx: number; ry: number },
  from: number,
  to: number,
  n: number,
): Vec[] =>
  Array.from({ length: n + 1 }, (_, i) =>
    onOval(o.rx, o.ry, (from + ((to - from) * i) / n) * DEG),
  );

/**
 * Her blood's two lanes, from the artery's mouth in the womb's wall to
 * the vein's. The near lane runs round under the villus, up its right side
 * out past where what goes in to the baby starts, in beside the stalk to
 * the plate, and back down outside to the vein; the far lane runs straight
 * under the villus. Neither crosses the other, and neither runs through
 * the room between the villus and the near lane, which is left to what
 * crosses.
 */
export const LANES: readonly (readonly Vec[])[] = [
  [
    [ARTERY_X, WALL_Y - 0.05],
    [-1.0, -1.75],
    ...arc(NEAR, 245, 300, 8),
    [1.25, -1.45],
    [1.75, -1.32],
    [2.12, -1.05],
    [2.33, -0.6],
    [2.35, 0.0],
    [2.25, 0.5],
    [1.9, 0.72],
    [1.4, 0.88],
    [0.95, 1.1],
    [0.88, 1.38],
    [1.1, 1.55],
    [1.65, 1.57],
    [2.15, 1.42],
    [2.48, 1.02],
    [2.64, 0.4],
    [2.67, -0.3],
    [2.55, -0.9],
    [2.3, -1.4],
    [1.95, -1.78],
    [VEIN_X + 0.07, WALL_Y - 0.05],
  ],
  [
    [ARTERY_X, WALL_Y - 0.05],
    [-0.75, -1.85],
    [0, -1.83],
    [0.85, -1.86],
    [VEIN_X - 0.07, WALL_Y - 0.05],
  ],
];
const LANE_PATHS = LANES.map((l) => P.smooth(l));

/** Her cells resting in the pool, out of the lanes and of what crosses, drifting a little. */
const STILL: readonly Vec[] = [
  [-2.6, 0.6],
  [-2.45, -0.2],
  [-2.0, -0.55],
  [-2.4, -0.65],
  [-2.4, -1.1],
  [-1.45, -1.88],
  [1.6, 1.2],
  [1.95, 1.02],
];

/**
 * The heights at which each thing crosses: in on the villus's right, where
 * the near lane passes, and out on its left, into the pool her blood
 * passes first from the artery. In life everything crosses all along the
 * villus; the picture sets them apart to be read.
 */
const ACROSS = {
  oxygen: 0.05,
  sugar: -0.7,
  carbonDioxide: -0.2,
  urea: -0.9,
} as const;
/** Where the marks start or end out in her blood, either side. */
const POOL_END = 2.02;
/** Where at a height on the villus's right a circle round its end runs. */
const aroundAt = (r: number, y: number): number =>
  Math.sqrt(r * r - (y - KNOB[1]) * (y - KNOB[1]));
const coilX = (y: number): number => aroundAt(COIL, y);
const wallX = (y: number): number =>
  aroundAt(COIL + LUMEN / 2 + VESSEL_WALL, y);

/** The ways across, from the blood each thing is in to the other's: in from her blood to the middle of the baby's vessel, and out the other way. */
export const CROSSINGS = {
  oxygen: {
    from: [POOL_END, ACROSS.oxygen],
    to: [coilX(ACROSS.oxygen), ACROSS.oxygen],
  },
  sugar: {
    from: [POOL_END, ACROSS.sugar],
    to: [coilX(ACROSS.sugar), ACROSS.sugar],
  },
  carbonDioxide: {
    from: [-coilX(ACROSS.carbonDioxide), ACROSS.carbonDioxide],
    to: [-POOL_END, ACROSS.carbonDioxide],
  },
  urea: {
    from: [-coilX(ACROSS.urea), ACROSS.urea],
    to: [-POOL_END, ACROSS.urea],
  },
} as const satisfies Record<string, { from: Vec; to: Vec }>;
type Crossing = keyof typeof CROSSINGS;
const goesIn = (kind: Crossing): boolean =>
  kind === "oxygen" || kind === "sugar";
/** Where each thing's marks run: from her blood to the vessel's wall, or from the wall out. */
function stretchOf(kind: Crossing): { a: Vec; b: Vec; wall: Vec } {
  const y = ACROSS[kind];
  const side = goesIn(kind) ? 1 : -1;
  const wall: Vec = [side * wallX(y), y];
  const pool: Vec = [side * POOL_END, y];
  return goesIn(kind) ? { a: pool, b: wall, wall } : { a: wall, b: pool, wall };
}

/** How many of each are drawn along its way. */
const ALONG = 3;
/** How large each mark is drawn, out in her blood. */
const MARK = 1.25;
/** Over how much of its way near the vessel a mark shrinks to nothing, passing through the layer. */
const SHRINK = 0.35;

/** Each thing's own mark, so they are told apart by shape as well as color. */
function glyph(kind: Crossing, at: Vec, s: number): Element[] {
  const r = 0.085 * s;
  switch (kind) {
    case "oxygen":
      return [
        dots(
          [
            [at[0] - 0.6 * r, at[1], r],
            [at[0] + 0.6 * r, at[1], r],
          ],
          OXYGEN,
          { key: "body" },
        ),
        hoops(
          [
            [at[0] - 0.6 * r, at[1], r],
            [at[0] + 0.6 * r, at[1], r],
          ],
          OXYGEN_RIM,
          0.018,
          { key: "rim" },
        ),
      ];
    case "carbonDioxide":
      return [
        dots(
          [
            [at[0] - 1.05 * r, at[1], 0.7 * r],
            [at[0], at[1], 0.9 * r],
            [at[0] + 1.05 * r, at[1], 0.7 * r],
          ],
          DIOXIDE,
          { key: "body" },
        ),
      ];
    case "sugar":
      return [
        facets(
          [
            Array.from({ length: 6 }, (_, i): Vec => {
              const a = (i / 6) * 2 * Math.PI + Math.PI / 6;
              return [
                at[0] + 1.25 * r * libm.cos(a),
                at[1] + 1.25 * r * libm.sin(a),
              ];
            }),
          ],
          SUGAR,
          { key: "body" },
        ),
      ];
    case "urea":
      return [
        facets(
          [
            [
              [at[0], at[1] + 1.35 * r],
              [at[0] + 1.1 * r, at[1]],
              [at[0], at[1] - 1.35 * r],
              [at[0] - 1.1 * r, at[1]],
            ],
          ],
          UREA,
          { key: "body" },
        ),
      ];
  }
}

/**
 * Where each of a thing's marks is along its way, how much of it shows,
 * and how large it is: full size out in her blood, fading in or out at
 * the pool's end, and shrinking to nothing as it passes the layer to the
 * vessel's wall.
 */
export function crossingAt(
  kind: Crossing,
  c: number,
): { at: Vec; u: number; s: number }[] {
  const { a, b, wall } = stretchOf(kind);
  return Array.from({ length: ALONG }, (_, k) => {
    const t = frac(k / ALONG + 1 / (2 * ALONG) + c);
    const at: Vec = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const g = clamp(len(sub(at, wall)) / SHRINK, 0, 1);
    const fromPool = goesIn(kind) ? t : 1 - t;
    return { at, u: Math.min(g, fromPool / 0.15), s: MARK * g };
  });
}

function crossingEl(kind: Crossing, c: number, there: number): Element[] {
  const { from, to } = CROSSINGS[kind];
  const { wall } = stretchOf(kind);
  const d = unit(sub(to, from));
  const shaft = goesIn(kind)
    ? [add(from, d, -0.05), wall]
    : [wall, add(to, d, 0.12)];
  return shown(kind, there, () => [
    group(
      { key: "way", opacity: 0.55 },
      arrows([shaft], darker(LAYER, 0.1), 0.025),
    ),
    ...crossingAt(kind, c).flatMap(({ at, u, s }, k) =>
      u <= FAINT
        ? []
        : [group({ key: `m${k}`, opacity: n3(u) }, glyph(kind, at, s))],
    ),
  ]);
}

/** A red cell, its color by how much oxygen it holds: 0 spent, 1 rich. */
const cellColor = (o: number): string =>
  o < 0.5 ? mix(SPENT, BETWEEN, o * 2) : mix(BETWEEN, RICH, (o - 0.5) * 2);

/** Cells drawn one by one, each in its own color. */
function cellsEl(key: string, cells: readonly Cell[]): Element[] {
  return cells.length === 0
    ? []
    : [
        group(
          { key },
          cells.map(({ id, at, o }) =>
            group({ key: id }, [
              dots([[at[0], at[1], CELL_R]], cellColor(o), { key: "body" }),
              hoops(
                [[at[0], at[1], CELL_R - 0.01]],
                darker(cellColor(o), 0.17),
                0.02,
                { key: "edge" },
              ),
              dots(
                [[at[0], at[1], 0.42 * CELL_R]],
                darker(cellColor(o), 0.07),
                { key: "dip" },
              ),
            ]),
          ),
        ),
      ];
}

/** A red cell: which it is, where, and how much oxygen it holds, 0 spent and 1 rich. */
export interface Cell {
  readonly id: string;
  readonly at: Vec;
  readonly o: number;
}

/** How long a path is, near enough. */
function lengthOf(path: P.Path): number {
  let sum = 0;
  let last = P.pointAt(path, 0)!;
  for (let i = 1; i <= 400; i++) {
    const q = P.pointAt(path, i / 400)!;
    sum += len(sub(q, last));
    last = q;
  }
  return sum;
}

/** Where along a path a point is nearest, as a share of its length. */
function shareAt(path: P.Path, q: Vec): number {
  let best = 0;
  let near = Infinity;
  for (let i = 0; i <= 400; i++) {
    const d = len(sub(P.pointAt(path, i / 400)!, q));
    if (d < near) {
      near = d;
      best = i / 400;
    }
  }
  return best;
}

/** How far either side of where oxygen crosses a cell takes it up or gives it, in scene units along its way. */
const BAND = 0.12;
/** The stretch of the baby's vessel beside where oxygen crosses: its cells turn red there, and only there. */
export const TAKES_UP = (() => {
  const at = shareAt(LOOP_PATH, CROSSINGS.oxygen.to);
  const d = BAND / lengthOf(LOOP_PATH);
  return [at - d, at + d] as const;
})();
/** The stretch of her near lane beside where oxygen crosses: her cells lose their red there, and only there. */
export const GIVES_UP = (() => {
  const near = LANE_PATHS[0]!;
  const at = shareAt(near, CROSSINGS.oxygen.from);
  const d = BAND / lengthOf(near);
  return [at - d, at + d] as const;
})();
const across = (s: number, [a, b]: readonly [number, number]): number =>
  smooth((s - a) / (b - a));

/** The baby's cells along its vessel: spent coming down and round, rich once past where oxygen comes in. */
export function babysCells(c: number): Cell[] {
  const n = 14;
  return Array.from({ length: n }, (_, k) => {
    const s = frac((k + c) / n);
    return {
      id: `b${k}`,
      at: P.pointAt(LOOP_PATH, s)!,
      o: across(s, TAKES_UP),
    };
  }).filter(({ at }) => at[1] < 2.75);
}

/** How many of her cells each lane carries. */
const IN_LANE = [40, 9] as const;

/**
 * Her cells, coming in rich from the artery along both lanes; those of
 * the near lane give up their oxygen where it crosses, and leave with
 * less; and a few resting in the pool on the villus's left.
 */
export function mothersCells(c: number): Cell[] {
  const flowing = LANE_PATHS.flatMap((path, lane) => {
    const n = IN_LANE[lane]!;
    return Array.from({ length: n }, (_, k) => {
      const s = frac((k + c) / n);
      return {
        id: `l${lane}c${k}`,
        at: P.pointAt(path, s)!,
        o: lane === 0 ? 1 - 0.55 * across(s, GIVES_UP) : 1,
      };
    });
  }).filter(({ at }) => at[1] > WALL_Y + 0.04);
  const still = STILL.map((p, k) => ({
    id: `s${k}`,
    at: add(p, [
      0.05 * libm.sin(c * 2 * Math.PI + k),
      0.04 * libm.cos(c * 2 * Math.PI + 2 * k),
    ]),
    o: 1,
  }));
  return [...flowing, ...still];
}

function insideEl(c: number): Element[] {
  const spiral = Array.from({ length: 25 }, (_, i): Vec => {
    const y = -3.2 + (i / 24) * (WALL_Y + 3.2);
    return [ARTERY_X + 0.08 * libm.sin((i / 24) * 3 * 2 * Math.PI), y];
  });
  const vein: Vec[] = [
    [VEIN_X, WALL_Y],
    [VEIN_X, -3.2],
  ];
  const plateTubes = (key: string, l: readonly Vec[], lumen: string) =>
    group(
      { key },
      tubes([l], LUMEN + 2 * VESSEL_WALL, VESSEL_WALL, {
        membrane: VESSEL,
        lumen,
      }),
    );
  return [
    group({ key: "mothersBlood" }, [
      path(P.rect(-3.2, WALL_Y - 0.02, 6.4, PLATE_Y - WALL_Y + 0.04), {
        key: "pool",
        fill: POOL,
        stroke: null,
      }),
    ]),
    group({ key: "wombWall" }, [
      path(P.rect(-3.2, -3.2, 6.4, WALL_Y + 3.2), {
        key: "body",
        fill: WALL,
        stroke: null,
      }),
    ]),
    group(
      { key: "spiralArtery" },
      tubes([spiral], 0.32, 0.05, {
        membrane: darker(WALL, 0.25),
        lumen: mix(POOL, RICH, 0.55),
      }),
    ),
    group(
      { key: "mothersVein" },
      tubes([vein], 0.32, 0.05, {
        membrane: darker(WALL, 0.25),
        lumen: mix(POOL, BETWEEN, 0.55),
      }),
    ),
    group(
      { key: "poolWay", opacity: 0.6 },
      arrows(
        [
          [
            [ARTERY_X - 0.3, WALL_Y - 0.5],
            [ARTERY_X - 0.3, WALL_Y - 0.06],
          ],
          [
            [VEIN_X - 0.3, WALL_Y - 0.06],
            [VEIN_X - 0.3, WALL_Y - 0.5],
          ],
        ],
        darker(WALL, 0.35),
        0.03,
      ),
    ),
    group({ key: "chorionicPlate" }, [
      path(P.rect(-3.2, PLATE_Y, 6.4, 3.2 - PLATE_Y), {
        key: "body",
        fill: PLATE,
        stroke: null,
      }),
    ]),
    group({ key: "villus" }, [facets([VILLUS], TISSUE, { key: "body" })]),
    group({ key: "layer" }, [
      path(P.polyline(LAYER_LINE), {
        key: "line",
        fill: null,
        stroke: LAYER,
        width: 0.07,
        cap: "butt",
        join: "round",
      }),
    ]),
    group({ key: "babysBlood" }, [plateTubes("vessel", LOOP, BABYS_PLASMA)]),
    ...cellsEl("babysCells", babysCells(c)),
    group(
      { key: "babysWay", opacity: 0.7 },
      arrows(
        [
          [
            [-BABYS_WAY_X, 2.7],
            [-BABYS_WAY_X, 2.05],
          ],
          [
            [BABYS_WAY_X, 2.05],
            [BABYS_WAY_X, 2.7],
          ],
        ],
        VESSEL,
        0.03,
      ),
    ),
    ...cellsEl("mothersCells", mothersCells(c)),
    ...crossingEl("oxygen", c, inAt(c)),
    ...crossingEl("sugar", c, inAt(c)),
    ...crossingEl("carbonDioxide", c, outAt(c)),
    ...crossingEl("urea", c, outAt(c)),
  ];
}

function lensEl(
  key: string,
  { at, r }: Lens,
  inside: readonly Element[],
): Element {
  return group({ key, trueColor: true }, [
    circle(r, { key: "glass", at, fill: LENS, stroke: null }),
    group({ key: "view", clip: P.circle(at[0], at[1], r - 0.02) }, [
      group({ at }, inside),
    ]),
    circle(r, { key: "rim", at, fill: null, stroke: RIM, width: 0.035 }),
  ]);
}

function zoomLines(key: string, from: Lens, to: Lens, u: number): Element[] {
  const d = unit(sub(to.at, from.at));
  const n = left(d);
  return shown(key, u, () => [
    circle(from.r, {
      key: "ring",
      at: from.at,
      fill: null,
      stroke: LEADER,
      width: 0.025,
      trueColor: true,
    }),
    line(add(from.at, n, from.r), add(to.at, n, to.r), {
      key: "a",
      color: LEADER,
      width: 0.02,
      trueColor: true,
    }),
    line(add(from.at, n, -from.r), add(to.at, n, -to.r), {
      key: "b",
      color: LEADER,
      width: 0.02,
      trueColor: true,
    }),
  ]);
}

// ----- The words --------------------------------------------------------------------------------------------

const SIZE = 0.22;
/** Where the words before the mother end, on the right. */
const BEFORE = -5.25;

function wordsOf(
  key: string,
  lines: readonly string[],
  at: Vec,
  opacity: number,
  align: "center" | "left" | "right",
  fill: string,
  trueColor: boolean,
): Element {
  return group(
    { key, opacity: n3(opacity), ...(trueColor ? { trueColor } : {}) },
    lines.map((w, i) =>
      text(w, {
        key: `line${i}`,
        at: [at[0], at[1] - i * SIZE * 1.25],
        size: SIZE,
        fill,
        align,
        valign: "middle",
      }),
    ),
  );
}
const words = (
  key: string,
  lines: readonly string[],
  at: Vec,
  opacity = 1,
  align: "center" | "left" | "right" = "center",
) => wordsOf(key, lines, at, opacity, align, INK, false);
const lensWords = (
  key: string,
  lines: readonly string[],
  at: Vec,
  opacity = 1,
  align: "center" | "left" | "right" = "center",
) => wordsOf(key, lines, at, opacity, align, LENS_INK, true);

function pointer(
  key: string,
  from: Vec,
  to: Vec,
  opacity = 1,
  color = LEADER,
): Element {
  const d = sub(to, from);
  return line(from, add(from, d, 1 - 0.05 / len(d)), {
    key,
    color,
    width: 0.025,
    opacity: n3(opacity),
    trueColor: true,
  });
}

/** The key under the lens: the cord's vessels, which way each goes. */
const KEY_Y = -2.7;
const KEY_STEP = 0.38;
const KEY_X = 0.95;

function cordKey(a: number): Element[] {
  const chip = (key: string, y: number, colors: readonly string[]): Element =>
    group(
      { key, trueColor: true },
      colors.flatMap((color, i) => {
        const yy = y + (i - (colors.length - 1) / 2) * 0.13;
        return tubes(
          [
            [
              [KEY_X - 0.55, yy],
              [KEY_X - 0.08, yy],
            ],
          ],
          0.12,
          0.022,
          { membrane: darker(color, 0.3), lumen: color },
        );
      }),
    );
  return shown("cordKey", a, () => [
    chip("veinChip", KEY_Y, [RICH]),
    words(
      "veinWords",
      ["the cord's vein takes blood rich in oxygen to the baby"],
      [KEY_X + 0.1, KEY_Y],
      1,
      "left",
    ),
    chip("arteriesChip", KEY_Y - KEY_STEP, [SPENT, SPENT]),
    words(
      "arteriesWords",
      ["and its two arteries bring the spent blood back"],
      [KEY_X + 0.1, KEY_Y - KEY_STEP],
      1,
      "left",
    ),
  ]);
}

/** Each thing that crosses, named above its marks out in her blood, shown when it is. */
function crossingWords(c: number): Element[] {
  return (Object.keys(CROSSINGS) as Crossing[]).flatMap((kind) => {
    const y = ACROSS[kind] + NAME_ABOVE;
    const x = NAME_X[kind];
    return shown(`${kind}Words`, goesIn(kind) ? inAt(c) : outAt(c), () => [
      lensWords("words", [NAMES[kind]], add(LENS_AT.at, [x, y])),
    ]);
  });
}
const NAMES: Record<Crossing, string> = {
  oxygen: "oxygen",
  sugar: "sugar",
  carbonDioxide: "carbon dioxide",
  urea: "urea",
};
/** Where a thing's name stands over its marks: above them, over the middle of their run in her blood. */
const NAME_ABOVE = 0.27;
const NAME_X: Record<Crossing, number> = {
  oxygen: 1.45,
  sugar: 1.45,
  carbonDioxide: -1.7,
  urea: -1.4,
};

function labelsOf(c: number): Element[] {
  const L = (q: Vec): Vec => add(LENS_AT.at, q);
  const out: Element[] = [
    words(
      "placentaWords",
      ["the placenta,", "on the womb's wall"],
      [BEFORE, 3.25],
      1,
      "right",
    ),
    pointer(
      "placentaLeader",
      [BEFORE + 0.06, 3.1],
      add(PLACENTA_AT, [-0.1, 0.25]),
    ),
    words(
      "cordWords",
      ["the cord,", "to the baby"],
      [BEFORE, 1.55],
      1,
      "right",
    ),
    pointer("cordLeader", [BEFORE + 0.06, 1.45], inFig(PLACES.cord)),
  ];
  const a = lensAt(c);
  if (a > FAINT) {
    out.push(
      words(
        "lensWords",
        ["one villus, enlarged"],
        add(LENS_AT.at, [0, LENS_AT.r + 0.24]),
        a,
      ),
      lensWords("plateWords", ["the baby's", "side"], L([1.25, 2.3]), a),
      lensWords(
        "poolWords",
        ["her blood, loose", "in a pool"],
        L([-1.55, 1.45]),
        a,
      ),
      lensWords(
        "vesselWords",
        ["the baby's blood,", "in its vessels"],
        L([-1.55, 0.75]),
        a,
      ),
      pointer("vesselLeader", L([-0.56, 0.74]), L([-LIMB_X - 0.06, 0.98]), a),
      lensWords("layerWords", ["a thin layer", "between"], L([-1.9, -1.3]), a),
      pointer(
        "layerLeader",
        L([-1.2, -1.28]),
        L(onKnob(KNOB_R + 0.03, 226 * DEG)),
        a,
      ),
      lensWords(
        "herArteryWords",
        ["her artery"],
        L([ARTERY_X + 0.25, -2.5]),
        a,
        "left",
      ),
      lensWords(
        "herVeinWords",
        ["her vein"],
        L([VEIN_X - 0.43, -2.5]),
        a,
        "right",
      ),
      lensWords("wallWords", ["the womb's wall"], L([0.2, -2.2]), a),
    );
    out.push(...cordKey(a), ...crossingWords(c));
  }
  return out;
}

// ----- The picture ------------------------------------------------------------------------------------------

export interface PlacentaBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}

function laidOut(b: PlacentaBuild): Element[] {
  const c = b.course;
  const a = lensAt(c);
  return [
    ...motherEl(b.outline),
    ...zoomLines("toVillus", RING, LENS_AT, a),
    ...shown("enlarged", a, () => [lensEl("lens", LENS_AT, insideEl(c))]),
    ...labelsOf(c),
  ];
}

const LAID = [-7.35, -4.05, 7.35, 4.05] as const;
const FIT = 0.92;
const placed = ([x, y]: Vec): Vec => [FIT * x, FIT * y];

export const PLACENTA_BOUNDS = [
  ...placed([LAID[0], LAID[1]]),
  ...placed([LAID[2], LAID[3]]),
] as unknown as readonly [number, number, number, number];

/** What an outline goes round: the lens; the mother has her own. */
function framesOf(b: PlacentaBuild): Element[] {
  const { at, r } = LENS_AT;
  return lensAt(b.course) > FAINT
    ? [
        path(P.circle(at[0], at[1], r), {
          key: "lensFrame",
          fill: "#000000",
          stroke: null,
        }),
      ]
    : [];
}

export function drawPlacenta(b: PlacentaBuild): Element[] {
  return [
    group(
      { key: "placentaExchange", scale: FIT, scaleWidth: true },
      lined(laidOut(b), b.outline, [], [], (color) =>
        silhouetteOf(framesOf(b), color),
      ),
    ),
  ];
}

/** From which count each later part is named, and what it is. */
const LATER: readonly (readonly [
  number,
  string,
  readonly string[],
  (c: number) => boolean,
])[] = [
  [
    1,
    "the villus enlarged",
    [
      "villus",
      "layer",
      "mothersBlood",
      "babysBlood",
      "mothersCells",
      "babysCells",
      "wombWall",
      "chorionicPlate",
      "spiralArtery",
      "mothersVein",
      "cordKey",
    ],
    (c) => lensAt(c) > 0.5,
  ],
  [2, "what goes in to the baby", ["oxygen", "sugar"], (c) => inAt(c) > 0.5],
  [
    3,
    "what comes out to the mother",
    ["carbonDioxide", "urea"],
    (c) => outAt(c) > 0.5,
  ],
];

function anchorsOf(b: PlacentaBuild): Record<string, Vec> {
  const c = b.course;
  const L = (q: Vec): Vec => add(LENS_AT.at, q);
  const laid: Record<string, Vec> = {
    mother: inFig([-3.2, -2.6]),
    placenta: PLACENTA_AT,
    umbilicalCord: inFig(PLACES.cord),
    baby: inFig(PLACES.baby),
  };
  if (LATER[0]![3](c)) {
    Object.assign(laid, {
      villus: L([0, -0.4]),
      layer: L(onKnob(KNOB_R, 220 * DEG)),
      mothersBlood: L([-1.1, -1.05]),
      babysBlood: L([LIMB_X + LUMEN / 2 + VESSEL_WALL / 2, 1.2]),
      mothersCells: L(STILL[0]!),
      babysCells: L(
        babysCells(c).find(({ at }) => at[1] > 0.3 && at[1] < PLATE_Y)!.at,
      ),
      wombWall: L([1.05, -2.15]),
      chorionicPlate: L([-1.2, 2.2]),
      spiralArtery: L([ARTERY_X, -2.3]),
      mothersVein: L([VEIN_X, -2.25]),
      cordKey: [KEY_X - 0.3, KEY_Y],
    });
  }
  // Each is named at its mark out in her blood: where it comes from, or goes.
  const inPool = (kind: Crossing): Vec => {
    const end =
      CROSSINGS[kind][kind === "oxygen" || kind === "sugar" ? "from" : "to"];
    return crossingAt(kind, c)
      .filter((m) => m.u > 0.9)
      .sort((a, b) => len(sub(a.at, end)) - len(sub(b.at, end)))[0]!.at;
  };
  if (LATER[1]![3](c)) {
    laid.oxygen = L(inPool("oxygen"));
    laid.sugar = L(inPool("sugar"));
  }
  if (LATER[2]![3](c)) {
    laid.carbonDioxide = L(inPool("carbonDioxide"));
    laid.urea = L(inPool("urea"));
  }
  return Object.fromEntries(
    Object.entries(laid).map(([k, v]) => [k, placed(v)]),
  );
}

function absentOf(b: PlacentaBuild): Record<string, string> {
  const here = new Set(Object.keys(anchorsOf(b)));
  return Object.fromEntries(
    LATER.flatMap(([course, what, parts]) =>
      parts
        .filter((k) => !here.has(k))
        .map((k): [string, string] => [
          k,
          course === 2
            ? `${what} is drawn at "course" 2 and 4`
            : `${what} is drawn from "course" ${course}`,
        ]),
    ),
  );
}

// ----- The component ----------------------------------------------------------------------------------------

const props = z.object({
  /** What the placenta does, by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 0 the placenta on the womb's wall and the cord to the baby; 1 one villus enlarged, her blood loose round it, the baby's in its vessels; 2 oxygen and sugar cross to the baby; 3 carbon dioxide and urea cross to her; 4 both at once. */
  course: z.number().default(0),
  /** A cartoon line round the lens. */
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): PlacentaBuild {
  if (!(p.course >= 0 && p.course <= LAST)) {
    throw new RenderError(
      `"course" counts from 0, the placenta in the womb, to ${LAST}, both ways at once, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

export const Placenta = component({
  describe:
    "What the placenta does: the mother's blood loose round a villus, the baby's in its vessels, a thin layer between; what crosses it each way; and the cord's vein to the baby.",
  props,
  presets: "asset",
  render: (p: Props) => drawPlacenta(buildOf(p)),
  anchors: (p: Props) => anchorsOf(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => PLACENTA_BOUNDS,
});
