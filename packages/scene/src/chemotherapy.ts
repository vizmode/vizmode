/**
 * Chemotherapy: what a drug against dividing cells does (notebooks/
 * assets.md, "how a cancer grows and spreads"). One cell dividing is
 * drawn large, as Cell draws it, with five tissues beside it: a tumor, the
 * root of a hair, the lining of the gut, the marrow that makes blood, and
 * muscle, whose cells hardly ever divide.
 *
 * `treat` counts it: the drug come by the blood to all of them; the cells
 * caught dividing unable to finish, and dying; what that leaves of each;
 * and, weeks after, the hair, the gut and the marrow grown back. The drug
 * is the same everywhere. What differs is how many cells are dividing.
 */

import { cellBuild, drawCell } from "./cell.ts";
import { lined, part } from "./cell-draw.ts";
import {
  TAU,
  add,
  darker,
  dots,
  facets,
  mid,
  rings,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import type { Core } from "./cell-pack.ts";
import { BODY, colorOf, cores, packed, rounded } from "./cell-pack.ts";
import { HUES as CLOT } from "./clot.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { HUE as FEVER } from "./fever.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import { eased } from "./photosynthesis.ts";
import { hashed, through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

/** The places `treat` rests at. */
export const TREAT_STEPS = [
  "before it: cells dividing in the tumor, and in the hair's root, the gut and the marrow",
  "the drug, come by the blood to all of them, and held on the fibers that draw chromosomes apart",
  "the cells that were dividing, unable to finish, dying; those that weren't, whole",
  "the tumor smaller; the hair shed, the gut's lining thin, few new blood cells; the muscle as it was",
  "weeks after: the hair, the gut and the marrow growing back, and what is left of the tumor",
] as const;
const LAST = TREAT_STEPS.length - 1;

export interface TreatBuild {
  readonly treat: number;
  readonly outline?: string | undefined;
}

const HUE = {
  ...BODY,
  drug: "#2f6fb5",
  skin: FEVER.skin,
  hair: "#7a5238",
  follicle: "#d99a84",
  papilla: "#e9b7a6",
  marrow: "#f0cdbd",
  fat: "#fbefc8",
  redCell: CLOT.red,
  young: "#d98c8c",
  whiteCell: FEVER.whiteCell,
  muscle: "#d98d82",
  lumen: "#fbf4e8",
} as const;

// ----- The course of it -------------------------------------------------------------------------

/** How much of the drug there is, 0 to 1. */
export const drugAt = (t: number): number =>
  eased(t, 0.2, 1) * (1 - eased(t, 2.5, 3));
/** How far a dividing cell has died, 0 to 1, the `k`th a little after. */
export const deadAt = (t: number, k = 0): number =>
  eased(t, 1.35 + 0.02 * (k % 8), 2 + 0.02 * (k % 8));
/** How far the tissues that renew themselves have grown back, 0 to 1. */
export const backAt = (t: number): number => eased(t, 3.15, 3.95);

// ----- Where things are ---------------------------------------------------------------------------

const W = 3.02;
const H = 2.36;
const GAP = 0.17;
const COLS = [-(W + GAP), 0, W + GAP] as const;
const ROWS = [(H + GAP) / 2, -(H + GAP) / 2] as const;
const PLACES = {
  cell: [COLS[0], ROWS[0]],
  tumor: [COLS[1], ROWS[0]],
  hair: [COLS[2], ROWS[0]],
  gut: [COLS[0], ROWS[1]],
  marrow: [COLS[1], ROWS[1]],
  muscle: [COLS[2], ROWS[1]],
} as const;
type Place = keyof typeof PLACES;
const panel = (k: Place): Vec[] => {
  const [x, y] = PLACES[k];
  return [
    [x - W / 2, y - H / 2],
    [x + W / 2, y - H / 2],
    [x + W / 2, y + H / 2],
    [x - W / 2, y + H / 2],
  ];
};
const to = (k: Place, p: Vec): Vec => [
  PLACES[k][0] + p[0],
  PLACES[k][1] + p[1],
];

// ----- Cells, dividing and not -----------------------------------------------------------------------

/** One cell of a tissue, in its own panel's place. */
interface Unit {
  readonly loop: readonly Vec[];
  readonly at: Vec;
  readonly r: number;
  readonly fill: string;
  readonly divides: boolean;
  readonly tall?: number;
  readonly turn?: number;
  /** 0 whole, 1 gone to pieces. */
  readonly dead: number;
  readonly k: number;
}

/** What a tissue's cells are drawn as, the dead as what they leave. */
function tissue(all: readonly Unit[]): {
  readonly bodies: Element[];
  readonly cores: readonly Core[];
  readonly dying: readonly Unit[];
} {
  const whole = all.filter((u) => u.dead < 0.35 && u.loop.length > 2);
  const fills = [...new Set(whole.map((u) => u.fill))];
  return {
    bodies: fills.flatMap((fill, i) => {
      const loops = whole
        .filter((u) => u.fill === fill)
        .map((u) => rounded(u.loop, 0.06));
      return [
        facets(loops, fill, { key: `body${i}` }),
        rings(loops, HUE.membrane, 0.018, { key: `membrane${i}` }),
      ];
    }),
    cores: whole.map((u) => ({
      at: u.at,
      r: u.r,
      changes: 0,
      splits: u.divides ? 0.5 : 0,
      ...(u.tall === undefined || u.divides ? {} : { tall: u.tall }),
      turn: u.turn ?? 0,
    })),
    dying: all.filter((u) => u.dead >= 0.35 && u.dead < 1.35),
  };
}

/** The pieces a cell dies to: each whole within its membrane. */
function pieces(all: readonly Unit[], gone: number): Element[] {
  if (all.length === 0 || gone >= 1) {
    return [];
  }
  const at = all.flatMap((u) =>
    Array.from({ length: 5 }, (_, i) => {
      const a = (i / 5) * TAU + u.k;
      const far = u.r * lerp(0.5, 1.15, clamp((u.dead - 0.35) / 0.65));
      const r = u.r * (0.5 + 0.16 * hashed(i, u.k + 3)) * (1 - 0.7 * gone);
      return { p: spoke(u.at, far, a), r, fill: u.fill };
    }),
  );
  return [
    ...[...new Set(at.map((x) => x.fill))].map((fill, i) =>
      dots(
        at.filter((x) => x.fill === fill).map(({ p, r }) => [...p, r] as const),
        fill,
        { key: `pieces${i}` },
      ),
    ),
    rings(
      at.map(({ p, r }) =>
        Array.from({ length: 10 }, (_, k) => spoke(p, r, (k / 10) * TAU)),
      ),
      HUE.membrane,
      0.014,
      { key: "membranes" },
    ),
    dots(
      at
        .filter((_, i) => i % 5 < 3)
        .map(({ p, r }) => [...p, 0.55 * r] as const),
      HUE.chromosomes,
      { key: "chromatin" },
    ),
  ];
}

// ----- The tumor ----------------------------------------------------------------------------------------

const TUMOR: readonly Vec[] = Array.from({ length: 7 }, (_, j) => j - 3)
  .flatMap((j) =>
    Array.from({ length: 9 }, (_, i): Vec => [
      (i - 4 + (Math.abs(j) % 2) * 0.5) * 0.34 +
        0.06 * (hashed(9 * (j + 3) + i, 3) - 0.5),
      j * 0.3 + 0.05 * (hashed(9 * (j + 3) + i, 5) - 0.5),
    ]),
  )
  .filter(([x, y]) => (x / 1.16) * (x / 1.16) + (y / 0.95) * (y / 0.95) <= 1);
/** Which of the tumor's cells are dividing as the drug comes. */
const DIVIDES = (k: number): boolean => hashed(k, 12) < 0.4;
function tumorAt(t: number): Unit[] {
  const drawn = eased(t, 2.2, 3);
  const sites = TUMOR.map((p, k) => {
    const dead = DIVIDES(k) ? deadAt(t, k) : 0;
    return {
      k,
      dead,
      site: {
        at: to("tumor", [
          p[0] * lerp(0.96, 0.78, drawn),
          p[1] * lerp(0.96, 0.78, drawn),
        ]),
        r: 0.225 * (1 - clamp((dead - 0.35) / 0.65)),
      },
    };
  });
  const there = sites.filter((s) => s.site.r > 0.02);
  const loops = packed(there.map((s) => s.site));
  return sites.map((s): Unit => {
    const i = there.indexOf(s);
    return {
      k: s.k,
      at: s.site.at,
      r: 0.095,
      loop: i < 0 ? [] : loops[i]!,
      fill: colorOf(4),
      // Of those left, some divide again once the drug has gone.
      divides: DIVIDES(s.k) || (s.k % 9 === 4 && t > 3.5),
      turn: 2.4 * hashed(s.k, 13),
      dead: s.dead,
    };
  });
}
/** How many cells of the tumor are whole. */
export const tumorSize = (b: TreatBuild): number =>
  tumorAt(b.treat).filter((u) => u.dead < 0.35).length;

/** A cell of a tissue that grows back: dead with the drug, and there again. */
const renewed = (t: number, k: number): number =>
  deadAt(t, k) * (1 - eased(t, 3.15 + 0.03 * (k % 8), 3.5 + 0.03 * (k % 8)));

// ----- The hair's root ------------------------------------------------------------------------------------

const SURFACE = 0.52;
const BULB: Vec = [0, -0.72];
const MATRIX: readonly { readonly p: Vec; readonly divides: boolean }[] = [
  { n: 5, r: 0.27, from: 8 },
  { n: 7, r: 0.5, from: 14 },
].flatMap(({ n, r, from }, row) =>
  Array.from({ length: n }, (_, i) => ({
    p: spoke(BULB, r, (lerp(from, 180 - from, i / (n - 1)) * Math.PI) / 180),
    divides: row === 0 || i % 2 === 1,
  })),
);
function matrixAt(t: number): Unit[] {
  const sites = MATRIX.map((m, k) => ({
    ...m,
    k,
    dead: m.divides ? renewed(t, k) : 0,
  }));
  const loops = packed(
    sites.map((s) => ({
      at: to("hair", s.p),
      r: 0.155 * (1 - 0.6 * clamp((s.dead - 0.35) / 0.65)),
    })),
  );
  return sites.map((s, i): Unit => ({
    k: s.k,
    at: to("hair", s.p),
    r: 0.068,
    loop: loops[i]!,
    fill: BODY.cell,
    divides: s.divides,
    turn: 1.2 * i,
    dead: s.dead,
  }));
}
/** How far the old hair has gone out of its root, 0 to 1, and how long the new one is. */
export const shedAt = (t: number): number => eased(t, 2.15, 2.95);
export const newHairAt = (t: number): number => eased(t, 3.35, 4);

// ----- The gut's lining --------------------------------------------------------------------------------------

/** The lining's line: down a fold, round the pit between, and up the next. */
function liningLine(t: number): Vec[] {
  const high = lerp(0.82, 0.4, eased(t, 2.2, 3) * (1 - backAt(t)));
  return through(
    [
      [-1.62, high - 0.12],
      [-1.2, high],
      [-0.86, high - 0.22],
      [-0.66, 0.02],
      [-0.5, -0.52],
      [-0.22, -0.86],
      [0.22, -0.86],
      [0.5, -0.52],
      [0.66, 0.02],
      [0.86, high - 0.22],
      [1.2, high],
      [1.62, high - 0.12],
    ],
    10,
  );
}
const GUT = 24;
const DEEP = 0.27;
/** The cells in the pit divide; the rest are carried up from it, and shed. */
const inPit = (i: number): boolean => i >= 8 && i <= 15;
const gutDivides = (i: number): boolean => inPit(i) && i % 3 !== 2;
function gutAt(t: number): Unit[] {
  const line = liningLine(t);
  const at = (u: number): { p: Vec; n: Vec } => {
    const s = clamp(u) * (line.length - 1);
    const i = Math.min(Math.floor(s), line.length - 2);
    const [a, b] = [line[i]!, line[i + 1]!];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return {
      p: mid(a, b, s - i),
      n: [-(b[1] - a[1]) / d, (b[0] - a[0]) / d],
    };
  };
  const off = (u: number, d: number): Vec => {
    const { p, n } = at(u);
    return to("gut", [p[0] + n[0] * d, p[1] + n[1] * d]);
  };
  return Array.from({ length: GUT }, (_, i): Unit => {
    const [a, z] = [(i + 0.04) / GUT, (i + 0.96) / GUT];
    const middle = (a + z) / 2;
    // Those up the folds are shed as ever, and fewer come to replace them.
    const lost = !inPit(i) && i % 4 === 1 ? 0.2 : 0;
    const dead = gutDivides(i) ? renewed(t, i) : 0;
    const gone = lost === 0 ? 0 : eased(t, 2.3, 2.9) * (1 - eased(t, 3.3, 3.8));
    return {
      k: i,
      at: off(middle, DEEP * (inPit(i) ? 0.5 : 0.36)),
      r: 0.06,
      tall: 1.2,
      loop:
        gone > 0.5
          ? []
          : [
              off(a, 0.012),
              off(middle, 0.012),
              off(z, 0.012),
              off(z, DEEP),
              off(middle, DEEP + 0.015),
              off(a, DEEP),
            ],
      fill: BODY.cell,
      divides: gutDivides(i),
      turn: i,
      dead,
    };
  });
}

// ----- The marrow ------------------------------------------------------------------------------------------------

const MARROW: readonly Vec[] = Array.from({ length: 5 }, (_, j) => j)
  .flatMap((j) =>
    Array.from({ length: 8 }, (_, i): Vec => [
      (i - 3.5 + (j % 2) * 0.5 - 0.25) * 0.365 +
        0.1 * (hashed(8 * j + i, 21) - 0.5),
      -0.88 + j * 0.335 + 0.08 * (hashed(8 * j + i, 22) - 0.5),
    ]),
  )
  .filter((_, k) => ![3, 10, 21, 30, 36].includes(k));
const FAT: readonly Vec[] = [
  [-0.28, -0.86],
  [-0.62, -0.5],
  [0.66, -0.2],
  [0.95, 0.14],
  [0.12, 0.42],
];
const KINDS = ["young", "whiteCell", "young", "redCell"] as const;
function marrowAt(t: number): Unit[] {
  return MARROW.map((p, k): Unit => {
    const kind = KINDS[Math.floor(4 * hashed(k, 24))]!;
    const divides = kind !== "redCell" && hashed(k, 23) < 0.62;
    // The grown ones go out into the blood, and few come after them.
    const out =
      kind === "redCell" ? eased(t, 2.1, 2.8) * (1 - eased(t, 3.3, 3.8)) : 0;
    const dead = divides ? renewed(t, k) : 0;
    const at = to("marrow", p);
    const r =
      (kind === "redCell" ? 0.105 : 0.15) *
      (1 - 0.6 * clamp((dead - 0.35) / 0.65));
    return {
      k,
      at,
      r: kind === "redCell" ? 0 : 0.075,
      loop:
        out > 0.5
          ? []
          : Array.from({ length: 14 }, (_, i) => spoke(at, r, (i / 14) * TAU)),
      fill: HUE[kind],
      divides,
      turn: 2 * hashed(k, 25),
      dead,
    };
  });
}
/** How many cells the marrow has that will be blood. */
export const marrowSize = (b: TreatBuild): number =>
  marrowAt(b.treat).filter((u) => u.dead < 0.35 && u.loop.length > 0).length;

// ----- Drawn ----------------------------------------------------------------------------------------------------

interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

/** A molecule of the drug: a small diamond. */
const drugs = (all: readonly Vec[], r: number): Element[] => {
  const loops = all.map((p) =>
    [0, 1, 2, 3].map((k) =>
      spoke(p, r * (k % 2 === 0 ? 1.3 : 0.85), (k / 4) * TAU),
    ),
  );
  return all.length === 0 || r < 0.004
    ? []
    : [facets(loops, HUE.drug, { key: "molecules" })];
};

/** The cell drawn large: at 3 of Cell's mitosis, its chromosomes in line. */
const CLOSE = { at: to("cell", [0, 0]), k: 1.02 } as const;
const large = (divide: number): Element[] =>
  drawCell(
    cellBuild({
      form: "round",
      width: 1,
      divide,
      organelles: {
        roughER: 0,
        smoothER: 0,
        ribosomes: 0,
        golgi: 0,
        lysosomes: 0,
        peroxisomes: 0,
        vesicles: 0,
        mitochondria: 4,
      },
      colors: { cytoplasm: BODY.cell, membrane: BODY.membrane },
    }),
  );

function drawing(b: TreatBuild): Drawing {
  const t = b.treat;
  const dose = drugAt(t);

  // ----- The cell drawn large, caught, dying, and later another that isn't.
  const dead = deadAt(t);
  const next = eased(t, 3.2, 3.5);
  const stop = t < 3 ? 3 : 3 + eased(t, 3.5, 4);
  const size = t < 3 ? lerp(1, 0.86, dead) : lerp(0.6, 1, next);
  const shown = t < 3 ? 1 - eased(t, 1.9, 2.3) : next;
  const burst = Array.from({ length: 9 }, (_, i) => {
    const a = (i / 9) * TAU + 0.3;
    const far = lerp(0.78, 0.66, eased(t, 2, 2.7));
    return {
      p: add(CLOSE.at, i === 8 ? [0, 0] : spoke([0, 0], far, a)),
      r:
        (i === 8 ? 0.34 : 0.2 + 0.06 * hashed(i, 43)) *
        eased(t, i === 8 ? 1.9 : 1.45, 2.1) *
        (1 - 0.45 * eased(t, 2.5, 3)) *
        (1 - eased(t, 3, 3.3)),
    };
  }).filter(({ r }) => r > 0.01);

  // ----- The tissues.
  const all = {
    tumor: tissue(tumorAt(t)),
    hair: tissue(matrixAt(t)),
    gut: tissue(gutAt(t)),
    marrow: tissue(marrowAt(t)),
  };
  const inside = (k: Place, p: Vec): boolean =>
    Math.abs(p[0] - PLACES[k][0]) < W / 2 - 0.06 &&
    Math.abs(p[1] - PLACES[k][1]) < H / 2 - 0.06;
  const everyCore = (["tumor", "hair", "gut", "marrow"] as const).flatMap((k) =>
    all[k].cores.filter((c) => inside(k, c.at)),
  );
  const gone = eased(t, 2.3, 2.9);
  // None once their pieces are cleared, though new cells are coming.
  const dying =
    gone >= 1 ? [] : Object.values(all).flatMap((x) => [...x.dying]);

  // ----- The hair.
  const shed = shedAt(t);
  const grown = newHairAt(t);
  const shaft = (from: number, upTo: number, rise: number): Vec[] =>
    [0, 0.25, 0.5, 0.75, 1].map((u): Vec => {
      const y = lerp(from, upTo, u);
      const over = Math.max(0, y - SURFACE);
      return to("hair", [0.02 + 0.5 * over * over + 0.1 * rise, y + rise]);
    });
  const hairs = [
    ...(shed >= 1 ? [] : [shaft(-0.1, 1.12, 1.35 * shed)]),
    ...(grown < 0.05 ? [] : [shaft(-0.1, lerp(-0.05, 0.78, grown), 0)]),
  ];
  const sheath: Vec[] = through(
    [
      [-0.16, SURFACE + 0.02],
      [-0.17, 0.1],
      [-0.22, -0.12],
      [-0.6, -0.4],
      [-0.68, -0.75],
      [-0.42, -1.02],
      [0.42, -1.02],
      [0.68, -0.75],
      [0.6, -0.4],
      [0.22, -0.12],
      [0.17, 0.1],
      [0.16, SURFACE + 0.02],
    ],
    5,
  ).map((p) => to("hair", p));
  const papilla: Vec[] = (
    [
      [-0.13, -1.1],
      [-0.15, -0.8],
      [0, -0.56],
      [0.15, -0.8],
      [0.13, -1.1],
    ] as const
  ).map((p) => to("hair", p));

  // ----- The gut, under its lining.
  const line = liningLine(t).map((p) => to("gut", p));
  const under: Vec[] = [
    ...line,
    to("gut", [W / 2 + 0.2, -H / 2]),
    to("gut", [-W / 2 - 0.2, -H / 2]),
  ];

  // ----- The muscle, whose nuclei lie at the edge of its fibers.
  const fibers = [-0.78, 0, 0.78];
  const bands = fibers.flatMap((y) =>
    Array.from({ length: 21 }, (_, i): Vec[] => [
      to("muscle", [-1.5 + 0.15 * i, y - 0.3]),
      to("muscle", [-1.5 + 0.15 * i, y + 0.3]),
    ]),
  );
  const muscleCores: Core[] = fibers.flatMap((y, j) =>
    [-0.95, 0.05, 1.0].map((x, i) => ({
      at: to("muscle", [x + 0.3 * (j - 1), y + (i % 2 === 0 ? 0.25 : -0.25)]),
      r: 0.1,
      tall: 0.55,
      changes: 0,
    })),
  );

  // ----- The drug: as much of it in each, whatever its cells do.
  const molecules = (Object.keys(PLACES) as Place[]).flatMap((k, j) =>
    k === "cell"
      ? []
      : Array.from({ length: 11 }, (_, i): Vec => {
          const n = 11 * j + i;
          const x = -1.36 + 2.72 * ((n * 0.7549) % 1);
          const y = -1.02 + (k === "hair" ? 1.4 : 1.95) * ((n * 0.5698) % 1);
          // In with the blood, from under each.
          return to(k, [x, lerp(-H / 2 - 0.1, y, eased(t, 0.2, 1))]);
        }),
  );
  const held: Vec[] = Array.from({ length: 14 }, (_, i) => {
    const s = i % 2 === 0 ? 1 : -1;
    const u = 0.14 + 0.5 * ((i * 0.618) % 1);
    const v = (0.5 - Math.abs(u - 0.4)) * 1.1 * (((i * 0.7549) % 1) - 0.5);
    const there = add(CLOSE.at, [s * u, v]);
    const a = (i / 14) * TAU;
    return mid(add(CLOSE.at, spoke([0, 0], 1.5, a)), there, eased(t, 0.25, 1));
  });

  const clipped = (k: Place, key: string, els: readonly Element[]): Element =>
    group({ key, clip: panel(k) }, els);
  const skinTop = panel("hair").map(([x, y]): Vec => [
    x,
    Math.min(y, PLACES.hair[1] + SURFACE),
  ]);
  const firstOf = (
    key: string,
    us: readonly { readonly at: Vec }[],
    pick = 0,
  ): Record<string, Vec> => {
    const u = us[Math.min(pick, us.length - 1)];
    return u === undefined ? {} : { [key]: u.at };
  };
  const dividing = everyCore.filter((c) => (c.splits ?? 0) > 0);
  const deep = (y: number): Vec => to("hair", [0.02, y]);
  return {
    els: [
      ...part("tissue", [
        facets([panel("tumor")], HUE.tissue, { key: "round" }),
      ]),
      ...part("skin", [
        facets([skinTop], HUE.tissue, { key: "deep" }),
        facets(
          [
            skinTop.map(([x, y]): Vec => [
              x,
              Math.max(y, PLACES.hair[1] + SURFACE - 0.2),
            ]),
          ],
          HUE.skin,
          { key: "outer" },
        ),
      ]),
      ...part("marrow", [
        facets([panel("marrow")], HUE.marrow, { key: "ground" }),
        dots(
          FAT.map((p, i) => {
            const thin = eased(t, 2.2, 3) * (1 - backAt(t));
            return [
              ...to("marrow", p),
              0.14 + 0.02 * (i % 3) + 0.07 * thin,
            ] as const;
          }),
          HUE.fat,
          { key: "fat" },
        ),
        clipped("marrow", "cells", all.marrow.bodies),
      ]),
      ...part("bone", [
        clipped("marrow", "beam", [
          soft(
            [
              (
                [
                  [-1.7, 1.3],
                  [1.7, 1.3],
                  [1.7, 0.78],
                  [0.9, 0.82],
                  [0.1, 0.72],
                  [-0.8, 0.84],
                  [-1.7, 0.74],
                ] as const
              ).map((p) => to("marrow", p)),
            ],
            HUE.bone,
            { key: "bone" },
          ),
        ]),
      ]),
      ...part("gutLining", [
        clipped("gut", "within", [
          facets([panel("gut")], HUE.lumen, { key: "space" }),
          facets([under], HUE.tissue, { key: "under" }),
          strokes([line], HUE.basementMembrane, 0.05, { key: "membrane" }),
          ...all.gut.bodies,
        ]),
      ]),
      ...part("muscle", [
        clipped("muscle", "fibers", [
          facets([panel("muscle")], HUE.tissue, { key: "between" }),
          facets(
            fibers.map((y) =>
              [
                [-W / 2, y - 0.33],
                [W / 2, y - 0.33],
                [W / 2, y + 0.33],
                [-W / 2, y + 0.33],
              ].map(([x, v]) => to("muscle", [x!, v!])),
            ),
            HUE.muscle,
            { key: "fibers" },
          ),
          strokes(bands, darker(HUE.muscle, 0.08), 0.045, { key: "bands" }),
          ...cores(muscleCores),
        ]),
      ]),
      ...part("hairRoot", [
        soft([sheath], HUE.follicle, { key: "sheath" }),
        soft([papilla], HUE.papilla, { key: "papilla" }),
        ...all.hair.bodies,
      ]),
      ...(hairs.length === 0
        ? []
        : part("hair", [
            clipped("hair", "shafts", [
              strokes(hairs, HUE.hair, 0.13, { key: "shaft" }),
            ]),
          ])),
      ...part("tumor", [clipped("tumor", "cells", all.tumor.bodies)]),
      ...part("nuclei", cores(everyCore.filter((c) => (c.splits ?? 0) === 0))),
      ...(dividing.length === 0 ? [] : part("dividing", cores(dividing))),
      ...(dying.length + burst.length === 0
        ? []
        : part("dyingCells", [
            ...(burst.length === 0
              ? []
              : [
                  dots(
                    burst.map(({ p, r }) => [...p, r] as const),
                    HUE.cell,
                    { key: "large" },
                  ),
                  rings(
                    burst.map(({ p, r }) =>
                      Array.from({ length: 16 }, (_, n) =>
                        spoke(p, r, (n / 16) * TAU),
                      ),
                    ),
                    HUE.membrane,
                    0.03,
                    { key: "largeMembranes" },
                  ),
                  dots(
                    burst.map(({ p, r }) => [...p, 0.5 * r] as const),
                    HUE.chromosomes,
                    { key: "largeChromatin" },
                  ),
                ]),
            group({ key: "small" }, pieces(dying, gone)),
          ])),
      ...(shown < 0.02
        ? []
        : part("dividingCell", [
            group(
              {
                key: "large",
                at: CLOSE.at,
                scale: CLOSE.k * size,
                ...(shown >= 0.99 ? {} : { opacity: shown }),
              },
              large(stop),
            ),
          ])),
      ...(dose < 0.03
        ? []
        : part("drug", [
            clipped("cell", "held", drugs(t < 2.2 ? held : [], 0.052 * dose)),
            ...(["tumor", "hair", "gut", "marrow", "muscle"] as const).map(
              (k) =>
                clipped(
                  k,
                  `to_${k}`,
                  drugs(
                    molecules.filter((p) => inside(k, p)),
                    0.043 * dose,
                  ),
                ),
            ),
          ])),
    ],
    anchors: {
      tissue: to("tumor", [-1.3, 1]),
      tumor: all.tumor.cores.find((c) => (c.splits ?? 0) === 0)!.at,
      skin: to("hair", [1.1, SURFACE - 0.1]),
      hairRoot: to("hair", [0.56, -0.6]),
      marrow: to("marrow", [1.3, -1.05]),
      bone: to("marrow", [0.9, 0.98]),
      gutLining: to("gut", [
        1.15,
        liningLine(t).reduce((m, p) => Math.max(m, p[1]), -9) + 0.1,
      ]),
      muscle: to("muscle", [0.5, 0.04]),
      nuclei: muscleCores[0]!.at,
      ...(hairs.length === 0
        ? {}
        : {
            hair:
              grown >= 0.05 ? deep(0.2) : to("hair", [0.02, 0.2 + 1.2 * shed]),
          }),
      ...(shown < 0.02
        ? {}
        : {
            dividingCell: add(CLOSE.at, [0, 0.72 * size]),
            spindle: add(CLOSE.at, [0.3 * size, 0.24 * size]),
          }),
      ...firstOf("dividing", dividing, 2),
      ...(burst.length > 0
        ? { dyingCells: burst[1]!.p }
        : firstOf("dyingCells", dying)),
      ...(dose < 0.03 ? {} : { drug: t < 2.2 ? held[3]! : molecules[2]! }),
    },
  };
}

// ----- The component -----------------------------------------------------------------------------------------------

const props = z.object({
  /** A treatment by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 1 the drug come, 2 the dividing cells dying, 3 what that leaves, 4 weeks after. */
  treat: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): TreatBuild {
  if (p.treat < 0 || p.treat > LAST) {
    throw new RenderError(
      `"treat" counts the steps from before the drug to weeks after it, from 0 to ${LAST}, not ${p.treat}`,
      "treat",
    );
  }
  return {
    treat: p.treat,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
/** The build its props make, for its tests. */
export const treatBuild = (given: Record<string, unknown>): TreatBuild =>
  buildOf(props.parse(given));
export const drawTreat = (b: TreatBuild): Element[] => drawing(b).els;
export const treatAnchors = (b: TreatBuild): Readonly<Record<string, Vec>> =>
  drawing(b).anchors;

function absentOf(b: TreatBuild): Record<string, string> {
  const here = drawnKeys(drawing(b).els);
  const why: Readonly<Record<string, string>> = {
    drug: `there is none now: it is there from "treat" 0.3 to 2.9`,
    dyingCells: `none is dying now: the dividing ones do at "treat" 2`,
    dividing: `none is dividing at this count`,
    dividingCell: `it has died: another divides from "treat" 3.2`,
    spindle: `the cell has died: another divides from "treat" 3.2`,
    hair: `the hair has been shed, and a new one grows from "treat" 3.4`,
  };
  return Object.fromEntries(Object.entries(why).filter(([k]) => !here.has(k)));
}

export const Chemotherapy = component({
  describe:
    "What chemotherapy does: a drug that stops cells dividing, on one cell large and in five tissues: a tumor, a hair's root, the gut's lining and the marrow, whose dividing cells die, and muscle, whose cells don't divide.",
  props,
  presets: "asset",
  render: (p: Props): Element[] => {
    const b = buildOf(p);
    return [
      group(
        { key: "chemotherapy", trueColor: true, scaleWidth: true },
        lined(
          drawTreat(b),
          b.outline,
          ["tissue", "skin", "marrow", "gutLining", "muscle"],
          ["round", "ground", "fibers"],
        ),
      ),
    ];
  },
  anchors: (p: Props) => treatAnchors(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () =>
    [
      COLS[0] - W / 2 - 0.02,
      ROWS[1] - H / 2 - 0.02,
      COLS[2] + W / 2 + 0.02,
      ROWS[0] + H / 2 + 0.02,
    ] as const,
});
