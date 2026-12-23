/**
 * How Dolly the sheep was cloned: one experiment, at the Roslin
 * Institute, in 1996.
 *
 * Three ewes each gave one thing (Wilmut, Schnieke, McWhir, Kind and
 * Campbell, Nature 385:810, 1997, read in full; the Roslin Institute,
 * "The life of Dolly"). A six-year-old Finn Dorset ewe, in the last
 * trimester of pregnancy, gave cells of her mammary gland, her udder;
 * they were kept short of food, the serum in their medium cut from 10 to
 * 0.5% for five days, so that they stopped dividing and rested, in G0.
 * Scottish Blackface ewes gave the eggs, each enucleated, its own
 * nucleus taken out, at metaphase II. One udder cell was joined to each
 * empty egg by electric pulses, and the same pulses started the egg
 * developing. The embryos were grown for six days, most of them in the
 * tied-off oviduct of a ewe, and those that reached a morula or a
 * blastocyst, an early embryo, were put into the womb of another
 * Blackface ewe. Of 277 eggs joined to udder cells, 29 reached an early
 * embryo; put into 13 ewes, they made one pregnancy, and one lamb,
 * 6LL3, born after 148 days at 6.6 kg (Table 1, Table 2): Dolly, born
 * on July 5, 1996. Her DNA matched the cells' at four microsatellite
 * loci, and her white face was the first sign she was a clone: had she
 * been the Blackface ewe's that carried her, her face would have been
 * black (Roslin). All Blackfaces are horned, with black faces and legs
 * (the Blackface Sheep Breeders' Association).
 *
 * Her nucleus came from the udder cell, and her mitochondria from the
 * egg: the mitochondrial DNA of Dolly and of nine other sheep cloned so
 * was the eggs' alone, none of it found from the donor cells (Evans and
 * others, Nature Genetics 23:90, 1999, read as its abstract). So she
 * was a near copy and not a perfect one. Born as any lamb is (FDA,
 * "Myths about cloning"), she was a twin of the Finn Dorset ewe born
 * years later, as identical twins are clones that nature makes.
 *
 * The three ewes are the library's sheep (rigs/specs/sheep.json), a
 * Scottish Blackface. Both sexes of it are horned (Rare Breeds Survival
 * Trust), and a ewe's horns are drawn as the lighter, open curve the
 * build has, not the full curl of the library's ram, which is judged, as
 * no source read gives a ewe's horns. The Finn Dorset is drawn with a
 * white face, ears and legs and no horns, also judged. The cells are a sketch, drawn far larger than
 * the sheep: the udder cell's own mitochondria are not drawn, as none of
 * theirs were found in her. How the cells divide to an early embryo is
 * drawn in four halvings, to sixteen cells. Each lens is drawn half as
 * large again as the picture's other parts, so that the egg's own
 * nucleus can be seen coming out. The colors are judged.
 */

import { silhouetteOf } from "./anatomy.ts";
import { lined } from "./cell-draw.ts";
import { BACKGROUND } from "./color.ts";
import { component, z } from "./component.ts";
import { borrowed } from "./cycle-place.ts";
import type { Element } from "./draw.ts";
import { circle, ellipse, group, line, named, path, text } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { Quadruped } from "./quadruped.ts";

const clamp = (v: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (t: number): number => {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
};
const lerpV = (a: Vec, b: Vec, t: number): Vec => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
];

/** The last step. */
export const LAST = 7;
/** Of the udder cells, as the paper counts them (Table 1). */
export const JOINED = 277;
export const EMBRYOS = 29;
export const EWES = 13;

// ----- Colors -----------------------------------------------------------------------------------------------

const INK = "#c9d1da";
const EDGE = "#5d6976";
const ARROW = "#c2622d";
const LENS = BACKGROUND;
/**
 * What each ewe gave, in the same colors in either theme: the Finn
 * Dorset's DNA gold, the egg's mitochondria teal, and the egg's own
 * chromosomes, the one thing taken out of it, violet, unlike either.
 */
const GOLD = "#e0a83a";
const TEAL = "#3c9bb0";
const EGG_DNA = "#8a3fb8";
const EGG = "#f1ddd3";
const ZONA = "#b99683";
const UDDER = "#e9b9ad";
const UDDER_EDGE = "#b98a80";
const GLASS = "#9fc4d6";
const SPARK = "#ffd94d";
const COUNT_DOT = "#8a96a3";

// ----- The library's sheep ----------------------------------------------------------------------------------

/** The library's sheep (rigs/specs/sheep.json), a Scottish Blackface. */
export const SHEEP = {
  legs: "long",
  head: "round",
  ears: "pointy",
  tail: "stub",
  feet: "cloven",
  horns: "spiral",
  modeled: true,
  muzzleEnd: "soft",
  fleece: "#ece4d2",
  faceColor: "#2f2a29",
  iris: "#b98a3c",
  pupil: "bar",
  gape: 26,
  proportions: {
    height: 1.02,
    length: 1.0,
    girth: 1.2,
    neck: 0.9,
    neckWidth: 1.25,
    head: 0.92,
    snout: 1.1,
    jaw: 1,
    muzzle: 0.85,
    tail: 1.0,
    limbs: 0.85,
    taper: 1,
    profile: 0.8,
    belly: 0.02,
    arch: 0.1,
    ears: 0.8,
    tilt: 24,
    rise: 58,
  },
  color: "#2f2a29",
  skin: "#4a3f3c",
  accent: "#ece4d2",
  walks: { lag: 0.26, down: 0.66 },
} as const;

/** The Finn Dorset: the same sheep with its own white face, ears and legs, and no horns. */
const WHITE = "#ece4d6";
export const FINN_DORSET = {
  ...SHEEP,
  faceColor: WHITE,
  earColor: WHITE,
  legColor: WHITE,
  horns: "none",
} as const;

/**
 * A Blackface ewe: the same sheep, horned as every Blackface is, with the
 * lighter, open curve of a ewe's horns, not the full curl of the ram the
 * library draws.
 */
export const BLACKFACE_EWE = { ...SHEEP, horns: "curved" } as const;

const BUILDS = {
  finnDorset: { ...FINN_DORSET, facing: "right" },
  blackface: { ...BLACKFACE_EWE, facing: "right" },
  lamb: { ...FINN_DORSET, age: "young", facing: "left" },
} as const;

/**
 * A sheep as the library draws it. Given an outline, it has the library's
 * thin line inside, and the heavy line round it is the figure's own, as
 * round each lens, so it is left out of the sheep.
 */
function drawn(
  kind: keyof typeof BUILDS,
  outline?: string | undefined,
): readonly Element[] {
  if (outline === undefined) {
    return borrowed(`cloning-${kind}`, Quadruped, BUILDS[kind]);
  }
  return borrowed(`cloning-${kind}-${outline}`, Quadruped, {
    ...BUILDS[kind],
    outline,
  }).map((root): Element =>
    root.kind === "group"
      ? { ...root, children: root.children.slice(1) }
      : root,
  );
}

/** Where a sheep's feet are, under its middle, at a size of 1; and a lamb's. */
const FEET = -0.97;
const LAMB_FEET = -0.66;
const EWE_SIZE = 0.82;
const GROUND = 1.75;

const EGG_EWE: Vec = [-5.7, GROUND - FEET * EWE_SIZE];
const CELL_EWE: Vec = [-2.8, GROUND - FEET * EWE_SIZE];
const WOMB_EWE: Vec = [2.6, GROUND - FEET * EWE_SIZE];
const LAMB_AT: Vec = [5.6, GROUND - LAMB_FEET * EWE_SIZE];

/** A point on a sheep, from its middle, at its size. */
const onSheep = (at: Vec, [x, y]: Vec): Vec => [
  at[0] + EWE_SIZE * x,
  at[1] + EWE_SIZE * y,
];

function sheep(key: string, at: Vec, drawn: readonly Element[], opacity = 1) {
  const half = 1.2 * EWE_SIZE;
  return group({ key, opacity }, [
    group({ key: "body", at, scale: EWE_SIZE }, [...drawn]),
    line([at[0] - half, GROUND], [at[0] + half, GROUND], {
      key: "ground",
      color: EDGE,
      width: 0.03,
      cap: "round",
    }),
  ]);
}

function words(
  key: string,
  lines: readonly string[],
  at: Vec,
  opacity = 1,
  align: "center" | "left" = "center",
  size = 0.22,
): Element {
  return group(
    { key, opacity },
    lines.map((w, i) =>
      text(w, {
        key: `line${i}`,
        at: [at[0], at[1] - i * size * 1.25],
        size,
        fill: INK,
        align,
        valign: "middle",
      }),
    ),
  );
}

// ----- The lenses -------------------------------------------------------------------------------------------

interface Lens {
  readonly at: Vec;
  readonly r: number;
}
/** What is in a lens is drawn in a disc of radius 0.72, then enlarged by this. */
const ZOOM = 1.5;
const ROW = 0.2;
const R = 0.72 * ZOOM;
const P1: Lens = { at: [-5.6, ROW], r: R };
const P2: Lens = { at: [-2.8, ROW], r: R };
const P3: Lens = { at: [0, ROW], r: R };
const P4: Lens = { at: [2.8, ROW], r: R };
const inLens = ({ at }: Lens, [x, y]: Vec): Vec => [
  at[0] + ZOOM * x,
  at[1] + ZOOM * y,
];

function lensEl(key: string, { at, r }: Lens, inside: readonly Element[]) {
  return group({ key }, [
    circle(r, { key: "glass", at, fill: LENS, stroke: null }),
    group({ key: "view", clip: P.circle(at[0], at[1], r - 0.02) }, [
      group({ at, scale: ZOOM, scaleWidth: true, trueColor: true }, inside),
    ]),
    circle(r, { key: "rim", at, fill: null, stroke: EDGE, width: 0.03 }),
  ]);
}

function hashed(i: number, j: number): number {
  const s = libm.sin(i * 12.9898 + j * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/** The egg's mitochondria, as points in a disc of radius 1, and their turns. */
const MITOCHONDRIA: readonly (readonly [Vec, number])[] = Array.from(
  { length: 16 },
  (_, i) => {
    const a = 2 * Math.PI * hashed(i, 1);
    const d = 0.25 + 0.65 * Math.sqrt(hashed(i, 2));
    return [[d * libm.cos(a), d * libm.sin(a)], 180 * hashed(i, 3)] as const;
  },
);

function mitochondria(key: string, r: number, opacity = 1): Element {
  return group(
    { key, opacity },
    MITOCHONDRIA.map(([[x, y], turn], i) =>
      ellipse(0.045, 0.022, {
        key: `m${i}`,
        at: [x * r, y * r],
        rotate: turn,
        fill: TEAL,
        stroke: null,
      }),
    ),
  );
}

/** An egg: its coat, the zona, round it, and the cell in it. */
function egg(
  key: string,
  at: Vec,
  r: number,
  inner: readonly Element[],
): Element {
  return group({ key, at }, [
    circle(r * 1.12, {
      key: "zona",
      fill: null,
      stroke: ZONA,
      width: 0.035,
    }),
    circle(r, { key: "cytoplasm", fill: EGG, stroke: null }),
    mitochondria("mitochondria", r * 0.92),
    ...inner,
  ]);
}

/** The egg's own nucleus, at metaphase: its chromosomes in a clear halo, darker than its mitochondria. */
function eggNucleus(at: Vec, opacity = 1): Element {
  return group({ key: "eggNucleus", at, opacity }, [
    circle(0.085, { key: "halo", fill: "#fbf3ee", stroke: null }),
    ...[-0.045, -0.015, 0.015, 0.045].map((x, i) =>
      line(
        [x - 0.012, -0.045 + 0.012 * (i % 2)],
        [x + 0.012, 0.045 - 0.012 * (i % 2)],
        { key: `c${i}`, color: EGG_DNA, width: 0.028, cap: "round" },
      ),
    ),
  ]);
}

/** An udder cell: a smaller cell, its large nucleus gold. */
function udderCell(key: string, at: Vec, r: number, opacity = 1): Element {
  const shape = P.smooth(
    Array.from({ length: 9 }, (_, i): Vec => {
      const a = (2 * Math.PI * i) / 9;
      const d = r * (0.9 + 0.12 * hashed(i, 5));
      return [d * libm.cos(a), d * libm.sin(a)];
    }),
    true,
  );
  return group({ key, at, opacity }, [
    path(shape, { key: "cell", fill: UDDER, stroke: null }),
    path(shape, {
      key: "membrane",
      fill: null,
      stroke: UDDER_EDGE,
      width: 0.02,
    }),
    circle(r * 0.48, { key: "nucleus", fill: GOLD, stroke: null }),
  ]);
}

/** The way the pipette points, from its tip back up to the right. */
const DIR: Vec = [0.92, 0.39];
const NORMAL: Vec = [-DIR[1], DIR[0]];

/** A glass pipette, coming in from the upper right to its tip, open toward it. */
function pipette(tip: Vec, holding: number): Element {
  const along = (d: number, w: number): Vec => [
    tip[0] + DIR[0] * d + NORMAL[0] * w,
    tip[1] + DIR[1] * d + NORMAL[1] * w,
  ];
  return group({ key: "pipette" }, [
    path(
      P.polyline(
        [
          along(0, 0.06),
          along(0.2, 0.075),
          along(1.4, 0.085),
          along(1.4, -0.085),
          along(0.2, -0.075),
          along(0, -0.06),
        ],
        true,
      ),
      { key: "glass", fill: GLASS, stroke: null, opacity: 0.45 },
    ),
    line(along(0, 0.06), along(1.4, 0.085), {
      key: "upper",
      color: GLASS,
      width: 0.02,
    }),
    line(along(0, -0.06), along(1.4, -0.085), {
      key: "lower",
      color: GLASS,
      width: 0.02,
    }),
    ...(holding > 0 ? [eggNucleus(along(0.16, 0), holding)] : []),
  ]);
}

const EGG_R = 0.42;
/** Where the egg is in the first lens, its coat inside the lens, and where its own nucleus is in it. */
const EGG_AT: Vec = [-0.1, -0.06];
const NUCLEUS_IN: Vec = [0.14, 0.12];
/** Where the pipette rests once it has drawn the nucleus out, and where it comes in from. */
const PIPETTE_OUT: Vec = [0.26, 0.28];
const PIPETTE_FROM: Vec = [0.8, 0.5];

/** The first lens: an egg, and from 1 to 2 its nucleus drawn out. */
function firstView(c: number): Element[] {
  const u = clamp(c - 1, 0, 1);
  // In to the nucleus over the first half, and out with it over the second.
  // The tip goes to just short of the nucleus, which it then holds.
  const reach: Vec = [
    NUCLEUS_IN[0] - DIR[0] * 0.16,
    NUCLEUS_IN[1] - DIR[1] * 0.16,
  ];
  const tip =
    u < 0.5
      ? lerpV(PIPETTE_FROM, reach, smooth(u / 0.5))
      : lerpV(reach, PIPETTE_OUT, smooth((u - 0.5) / 0.5));
  const taken = u >= 0.5;
  const out: Element[] = [
    egg(
      "egg",
      EGG_AT,
      EGG_R,
      taken
        ? []
        : [eggNucleus([NUCLEUS_IN[0] - EGG_AT[0], NUCLEUS_IN[1] - EGG_AT[1]])],
    ),
  ];
  if (c > 1) {
    out.push(pipette(tip, taken ? 1 : 0));
  }
  return out;
}

/** Where, in the second and third lenses, the empty egg and the udder cell beside it lie. */
const PAIR_EGG: Vec = [0, 0];
const PAIR_R = 0.33;
const BESIDE: Vec = [0.47, 0];
const CELL_R = 0.13;
/** The udder cells in their dish, kept short of food; the first is the one taken. */
const DISH: readonly Vec[] = [
  [-0.08, 0.05],
  [0.22, -0.2],
  [-0.3, -0.25],
  [0.25, 0.25],
];

/** The second lens: udder cells resting, and from 2 to 3 one put beside the empty egg. */
function secondView(c: number): Element[] {
  const u = smooth(c - 2);
  const out: Element[] = [];
  if (u > 0) {
    out.push(egg("emptyEgg", PAIR_EGG, PAIR_R, []));
  }
  DISH.forEach((at, i) => {
    if (i === 0) {
      out.push(udderCell("udderCell", lerpV(at, BESIDE, u), CELL_R));
    } else if (u < 1) {
      out.push(udderCell(`rest${i}`, at, CELL_R, 1 - u));
    }
  });
  return out;
}

/** A small bolt, an electric pulse's sign. */
function bolt(key: string, at: Vec, s: number, opacity: number): Element {
  const shape: readonly Vec[] = [
    [0.02, 0.2],
    [-0.08, 0.0],
    [0.01, 0.0],
    [-0.04, -0.2],
    [0.09, 0.04],
    [0.0, 0.04],
  ];
  const pts = shape.map(([x, y]): Vec => [at[0] + s * x, at[1] + s * y]);
  return path(P.polyline(pts, true), {
    key,
    fill: SPARK,
    stroke: null,
    opacity,
  });
}

/** The third lens: the pair between two electrodes; from 3 to 4 the pulse joins them. */
function thirdView(c: number): Element[] {
  const u = clamp(c - 3, 0, 1);
  const flash = u < 0.35 ? 0 : u < 0.65 ? 1 - Math.abs(u - 0.5) / 0.15 : 0;
  const merge = smooth((u - 0.55) / 0.45);
  // Either side of the egg, as far from it each way.
  const electrodes = [-0.64, 0.64].map((x, i) =>
    line([x, -0.18], [x, 0.18], {
      key: `electrode${i}`,
      color: "#9aa6b2",
      width: 0.05,
      cap: "round",
    }),
  );
  // The udder cell's nucleus goes into the egg as their membranes join.
  const nucleusAt = lerpV(BESIDE, [PAIR_EGG[0] + 0.05, 0.02], merge);
  const out: Element[] = [
    ...electrodes,
    egg("joinedEgg", PAIR_EGG, PAIR_R, [
      ...(merge > 0
        ? [
            circle(CELL_R * 0.55, {
              key: "joinedNucleus",
              at: [nucleusAt[0] - PAIR_EGG[0], nucleusAt[1]],
              fill: GOLD,
              stroke: null,
              opacity: merge,
            }),
          ]
        : []),
    ]),
  ];
  if (merge < 1) {
    out.push(
      udderCell(
        "udderCell",
        lerpV(BESIDE, [PAIR_EGG[0] + 0.05, 0], merge),
        CELL_R * (1 - 0.6 * merge),
        1 - merge,
      ),
    );
  }
  out.push(bolt("pulse", [0, 0.52], 0.7, Math.max(flash, c >= 4 ? 1 : 0)));
  if (flash > 0) {
    out.push(
      path(
        P.polyline([
          [-0.6, 0.05],
          [-0.36, -0.06],
          [-0.14, 0.08],
          [0.12, -0.08],
          [0.36, 0.06],
          [0.6, -0.04],
        ]),
        {
          key: "spark",
          color: SPARK,
          width: 0.035,
          fill: null,
          opacity: flash,
        },
      ),
    );
  }
  return out;
}

/** The embryo's cells at each halving: their middles and radius, in a disc of radius 1. */
const CLEAVED: readonly (readonly [readonly Vec[], number])[] = [
  [[[0, 0]], 0.92],
  [
    [
      [-0.46, 0],
      [0.46, 0],
    ],
    0.5,
  ],
  [
    [
      [-0.4, 0.4],
      [0.4, 0.4],
      [-0.4, -0.4],
      [0.4, -0.4],
    ],
    0.42,
  ],
  [
    [
      [0, 0],
      ...Array.from({ length: 7 }, (_, i): Vec => {
        const a = (2 * Math.PI * i) / 7;
        return [0.6 * libm.cos(a), 0.6 * libm.sin(a)];
      }),
    ],
    0.34,
  ],
  [
    [
      ...Array.from({ length: 11 }, (_, i): Vec => {
        const a = (2 * Math.PI * i) / 11 + 0.2;
        return [0.7 * libm.cos(a), 0.7 * libm.sin(a)];
      }),
      ...Array.from({ length: 5 }, (_, i): Vec => {
        const a = (2 * Math.PI * i) / 5;
        return [0.3 * libm.cos(a), 0.3 * libm.sin(a)];
      }),
    ],
    0.26,
  ],
];

/** The fourth lens: from 4 to 5 the joined egg halves, four times, to an early embryo. */
function fourthView(c: number): Element[] {
  const u = clamp((c - 4.3) / 0.7, 0, 1) * (CLEAVED.length - 1);
  const k = Math.min(CLEAVED.length - 1, Math.floor(u));
  const r = 0.42;
  const cells = (n: number, opacity: number): Element => {
    const [middles, cr] = CLEAVED[n]!;
    return group(
      {
        key: n === CLEAVED.length - 1 ? "embryoCells" : `cleaved${n}`,
        opacity,
      },
      middles.flatMap(([x, y], i) => [
        circle(cr * r, {
          key: `cell${i}`,
          at: [x * r, y * r],
          fill: EGG,
          stroke: null,
        }),
        circle(cr * r, {
          key: `membrane${i}`,
          at: [x * r, y * r],
          fill: null,
          stroke: ZONA,
          width: 0.015,
        }),
        circle(Math.max(0.025, cr * r * 0.3), {
          key: `nucleus${i}`,
          at: [x * r, y * r],
          fill: GOLD,
          stroke: null,
        }),
      ]),
    );
  };
  return [
    group({ key: "embryo" }, [
      circle(r * 1.1, { key: "zona", fill: null, stroke: ZONA, width: 0.035 }),
      cells(k, 1),
      mitochondria("mitochondria", r * 0.8, 0.8),
    ]),
  ];
}

// ----- Arrows -----------------------------------------------------------------------------------------------

const HEAD_LONG = 0.17;
const HEAD_HALF = 0.085;

function arrowEl(key: string, from: Vec, to: Vec, opacity: number): Element {
  const d = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const u: Vec = [(to[0] - from[0]) / d, (to[1] - from[1]) / d];
  const n: Vec = [-u[1], u[0]];
  const base: Vec = [to[0] - u[0] * HEAD_LONG, to[1] - u[1] * HEAD_LONG];
  return group({ key, opacity }, [
    line(from, base, { key: "shaft", color: ARROW, width: 0.04, cap: "butt" }),
    path(
      P.polyline(
        [
          to,
          [base[0] + n[0] * HEAD_HALF, base[1] + n[1] * HEAD_HALF],
          [base[0] - n[0] * HEAD_HALF, base[1] - n[1] * HEAD_HALF],
        ],
        true,
      ),
      { key: "point", fill: ARROW, stroke: null },
    ),
  ]);
}

/** Between neighboring lenses, rim to rim. */
const between = (a: Lens, b: Lens): [Vec, Vec] => [
  [a.at[0] + a.r + 0.08, a.at[1]],
  [b.at[0] - b.r - 0.08, b.at[1]],
];

/** A thin line from a ewe to the lens it gave to. */
function tie(key: string, from: Vec, to: Vec, opacity: number): Element {
  return line(from, to, { key, color: EDGE, width: 0.025, opacity });
}

const EGG_FROM = onSheep(EGG_EWE, [-0.2, -0.45]);
const CELL_FROM = onSheep(CELL_EWE, [-0.55, -0.45]);
/** The early embryo goes up into the third ewe's womb. */
const INTO: [Vec, Vec] = [
  [P4.at[0] - 0.15, P4.at[1] + P4.r + 0.1],
  onSheep(WOMB_EWE, [-0.05, -0.3]),
];

// ----- The count ---------------------------------------------------------------------------------------------

const COLS = 35;
const STEP = 0.13;
const GRID_AT: Vec = [-6.9, -2.72];
const dotAt = (i: number): Vec => [
  GRID_AT[0] + (i % COLS) * STEP,
  GRID_AT[1] - Math.floor(i / COLS) * STEP,
];
/** Which of the 277 grew into early embryos, spread by chance, and which of those was Dolly. */
export const GREW: ReadonlySet<number> = (() => {
  const order = Array.from({ length: JOINED }, (_, i) => i).sort(
    (a, b) => hashed(a, 11) - hashed(b, 11),
  );
  return new Set(order.slice(0, EMBRYOS));
})();
export const DOLLY = [...GREW].sort((a, b) => a - b)[17]!;

const COUNT_WORDS: readonly (readonly [number, string])[] = [
  [4, `${JOINED} eggs joined to udder cells`],
  [5, `${EMBRYOS} grew into early embryos`],
  [6, `put into ${EWES} ewes: 1 pregnancy`],
  [7, "1 lamb: Dolly"],
];
const COUNT_X = -1.75;
const COUNT_Y = -2.64;

function countEl(c: number): Element {
  const shown = smooth((c - 3.5) / 0.5);
  const thinned = smooth(c - 4);
  const last = smooth(c - 6);
  const dots = Array.from({ length: JOINED }, (_, i) => {
    const grew = GREW.has(i);
    const dolly = i === DOLLY;
    const opacity = grew ? (dolly ? 1 : 1 - 0.75 * last) : 1 - 0.75 * thinned;
    return circle(dolly ? lerp(0.05, 0.075, last) : 0.05, {
      key: `dot${i}`,
      at: dotAt(i),
      fill: grew ? lerpColor(thinned) : COUNT_DOT,
      stroke: null,
      opacity,
    });
  });
  const lines = COUNT_WORDS.filter(([from]) => c >= from - 0.5).map(
    ([from, w], i) =>
      text(w, {
        key: `words${i}`,
        at: [COUNT_X, COUNT_Y - i * 0.28],
        size: 0.22,
        fill: INK,
        align: "left",
        valign: "middle",
        opacity: smooth((c - from + 0.5) / 0.5),
      }),
  );
  return group({ key: "count", opacity: shown }, [
    text("each dot, one egg joined to an udder cell", {
      key: "title",
      at: [GRID_AT[0] - 0.05, GRID_AT[1] + 0.3],
      size: 0.22,
      fill: INK,
      align: "left",
      valign: "middle",
    }),
    group({ key: "dots" }, dots),
    ...(c >= 6.5
      ? [
          circle(0.13, {
            key: "dollyRing",
            at: dotAt(DOLLY),
            fill: null,
            stroke: ARROW,
            width: 0.025,
            opacity: smooth((c - 6.5) / 0.5),
          }),
        ]
      : []),
    ...lines,
  ]);
}

/** A dot's color as it is picked out: gray to the arrows' orange. */
const lerpColor = (t: number): string => (t < 0.5 ? COUNT_DOT : ARROW);

// ----- Her DNA -----------------------------------------------------------------------------------------------

const DNA_AT: Vec = [2.55, -3.02];

function dnaEl(opacity: number): Element {
  return group({ key: "dna", opacity }, [
    group({ key: "dnaCell", at: DNA_AT, trueColor: true }, [
      circle(0.34, { key: "cytoplasm", fill: EGG, stroke: null }),
      mitochondria("mitochondria", 0.3),
      circle(0.12, { key: "nucleus", fill: GOLD, stroke: null }),
    ]),
    words(
      "dnaWords",
      [
        "her nucleus: the udder cell's",
        "her mitochondria: the egg's",
        "a near copy, not a perfect one:",
        "the Finn Dorset's twin, born later",
      ],
      [DNA_AT[0] + 0.5, DNA_AT[1] + 0.38],
      1,
      "left",
    ),
  ]);
}

// ----- The picture ------------------------------------------------------------------------------------------

export interface CloningBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}

/** What each lens says, from the course it is drawn at. */
function lensWords(c: number): Element[] {
  const below = (l: Lens): Vec => [l.at[0], l.at[1] - l.r - 0.22];
  const out: Element[] = [];
  if (c >= 1) {
    out.push(
      words(
        "eggWords",
        c >= 1.5
          ? ["an egg, its own", "nucleus taken out"]
          : ["an egg, with", "its own nucleus"],
        below(P1),
      ),
      words(
        "cellWords",
        [
          "udder cells, kept",
          "short of food so they",
          ...(c >= 2.5
            ? ["stopped dividing;", "one put beside the egg"]
            : ["stopped dividing"]),
        ],
        below(P2),
      ),
    );
  }
  if (c >= 3) {
    out.push(
      words(
        "pulseWords",
        ["an electric pulse", "joins them and starts", "it dividing"],
        below(P3),
        smooth((c - 3) / 0.5),
      ),
    );
  }
  if (c >= 4) {
    out.push(
      words(
        "embryoWords",
        ["six days on:", "an early embryo"],
        below(P4),
        smooth((c - 4) / 0.5),
      ),
    );
  }
  return out;
}

function laidOut(b: CloningBuild): Element[] {
  const c = b.course;
  const at = (n: number): number => smooth((c - n) / 0.5);
  const above = (s: Vec): Vec => [s[0] + 0.1, s[1] + 1.38];
  const out: Element[] = [
    sheep("eggDonor", EGG_EWE, drawn("blackface", b.outline)),
    words(
      "eggDonorWords",
      ["a Scottish Blackface", "ewe: an egg"],
      above(EGG_EWE),
    ),
    sheep("cellDonor", CELL_EWE, drawn("finnDorset", b.outline)),
    words(
      "cellDonorWords",
      ["a Finn Dorset ewe,", "white-faced: an udder cell"],
      above(CELL_EWE),
    ),
    sheep("surrogate", WOMB_EWE, drawn("blackface", b.outline)),
    words(
      "surrogateWords",
      ["another Blackface ewe:", "the womb that carried her"],
      above(WOMB_EWE),
    ),
  ];
  if (c > 0.5) {
    out.push(
      tie("eggTie", EGG_FROM, [P1.at[0], P1.at[1] + P1.r], at(0.5)),
      tie("cellTie", CELL_FROM, [P2.at[0] + 0.05, P2.at[1] + P2.r], at(0.5)),
      group({ key: "first", opacity: at(0.5) }, [
        lensEl("eggLens", P1, firstView(c)),
      ]),
      group({ key: "second", opacity: at(0.5) }, [
        lensEl("cellLens", P2, secondView(c)),
      ]),
    );
  }
  if (c > 2) {
    const [f1, t1] = between(P1, P2);
    out.push(arrowEl("toBeside", f1, t1, at(2)));
  }
  if (c > 3) {
    const [f, t] = between(P2, P3);
    out.push(
      arrowEl("toPulse", f, t, at(3)),
      group({ key: "third", opacity: at(3) }, [
        lensEl("pulseLens", P3, thirdView(c)),
      ]),
    );
  }
  if (c > 4) {
    const [f, t] = between(P3, P4);
    out.push(
      arrowEl("toEmbryo", f, t, at(4)),
      group({ key: "fourth", opacity: at(4) }, [
        lensEl("embryoLens", P4, fourthView(c)),
      ]),
    );
  }
  if (c > 5) {
    out.push(
      arrowEl("womb", INTO[0], INTO[1], at(5)),
      words(
        "wombWords",
        ["into the womb", "of a third ewe"],
        [INTO[0][0] - 1.2, 1.5],
        at(5),
      ),
    );
  }
  if (c > 6) {
    out.push(
      group({ key: "lamb", opacity: at(6) }, [
        group({ key: "body", at: LAMB_AT, scale: EWE_SIZE }, [
          ...drawn("lamb", b.outline),
        ]),
        // She stands on the ground, as each ewe does.
        line(
          [LAMB_AT[0] - 0.85 * EWE_SIZE, GROUND],
          [LAMB_AT[0] + 0.85 * EWE_SIZE, GROUND],
          { key: "ground", color: EDGE, width: 0.03, cap: "round" },
        ),
      ]),
      words(
        "lambWords",
        ["Dolly, born July 5, 1996:", "a Finn Dorset's white face"],
        [LAMB_AT[0] - 0.1, GROUND - 0.35],
        at(6),
      ),
    );
  }
  out.push(...lensWords(c));
  if (c > 3.5) {
    out.push(countEl(c));
  }
  if (c > 6.5) {
    out.push(dnaEl(at(6.5)));
  }
  out.push(
    text(
      "one experiment, in sheep, in 1996; the cells are drawn far larger than the sheep",
      {
        key: "drawn",
        at: [0, -3.92],
        size: 0.22,
        fill: INK,
        align: "center",
        valign: "middle",
      },
    ),
  );
  return out;
}

/** The picture as it is laid out. */
const LAID = [-7.35, -4.05, 7.35, 4.05] as const;
const FIT = 0.92;
const LIFT = 0.47 - (FIT * (LAID[1] + LAID[3])) / 2;
const placed = ([x, y]: Vec): Vec => [FIT * x, FIT * y + LIFT];

export const CLONING_BOUNDS = [
  ...placed([LAID[0], LAID[1]]),
  ...placed([LAID[2], LAID[3]]),
] as unknown as readonly [number, number, number, number];

/** What an outline draws a thin line round inside: the lenses' glass. */
const INKED = ["glass"];

/** What an outline goes round: each sheep drawn whole, and the lenses drawn at a count, solid. */
function framesOf(b: CloningBuild): Element[] {
  const sheepAt = (key: string, at: Vec, kind: keyof typeof BUILDS): Element =>
    group({ key, at, scale: EWE_SIZE }, [...drawn(kind)]);
  const ewes = [
    sheepAt("eggDonorFrame", EGG_EWE, "blackface"),
    sheepAt("cellDonorFrame", CELL_EWE, "finnDorset"),
    sheepAt("surrogateFrame", WOMB_EWE, "blackface"),
    ...(b.course >= 6.5 ? [sheepAt("lambFrame", LAMB_AT, "lamb")] : []),
  ];
  const lenses: Lens[] = [];
  if (b.course > 0.5) {
    lenses.push(P1, P2);
  }
  if (b.course > 3) {
    lenses.push(P3);
  }
  if (b.course > 4) {
    lenses.push(P4);
  }
  return [
    ...ewes,
    ...lenses.map(({ at, r }, i) =>
      circle(r, { key: `lensFrame${i}`, at, fill: "#000000", stroke: null }),
    ),
  ];
}

export function drawCloning(b: CloningBuild): Element[] {
  return [
    group(
      { key: "cloning", at: [0, LIFT], scale: FIT, scaleWidth: true },
      lined(laidOut(b), b.outline, [], INKED, (color) =>
        silhouetteOf(framesOf(b), color),
      ),
    ),
  ];
}

/** Each part drawn only from a step, and what it is. */
const LATER: readonly (readonly [number, string, readonly string[]])[] = [
  [1, "the egg and the udder cell", ["egg", "eggNucleus", "udderCell"]],
  [2, "the pipette that takes out the egg's nucleus", ["pipette"]],
  [4, "the pulse that joins them", ["pulse"]],
  [5, "the early embryo", ["embryo"]],
  [6, "the womb it goes into", ["womb"]],
  [7, "Dolly", ["lamb", "dna"]],
  [4, "the count of eggs joined", ["count"]],
];

function anchorsOf(b: CloningBuild): Record<string, Vec> {
  const c = b.course;
  const laid: Record<string, Vec> = {
    eggDonor: onSheep(EGG_EWE, [-0.1, 0.15]),
    cellDonor: onSheep(CELL_EWE, [-0.1, 0.15]),
    surrogate: onSheep(WOMB_EWE, [-0.1, 0.15]),
  };
  if (c >= 1) {
    laid.egg = inLens(P1, [EGG_AT[0] - EGG_R * 0.6, EGG_AT[1] - EGG_R * 0.3]);
    laid.eggNucleus =
      c < 1.5
        ? inLens(P1, NUCLEUS_IN)
        : inLens(P1, [
            PIPETTE_OUT[0] + DIR[0] * 0.16,
            PIPETTE_OUT[1] + DIR[1] * 0.16,
          ]);
    laid.udderCell =
      c >= 3
        ? inLens(P2, BESIDE)
        : inLens(P2, lerpV(DISH[0]!, BESIDE, smooth(c - 2)));
  }
  if (c >= 2) {
    laid.pipette = inLens(P1, [
      PIPETTE_OUT[0] + DIR[0] * 0.38,
      PIPETTE_OUT[1] + DIR[1] * 0.38,
    ]);
  }
  if (c >= 4) {
    laid.pulse = inLens(P3, [-0.014, 0.555]);
    laid.count = dotAt(0);
  }
  if (c >= 5) {
    // On an inner cell of the sixteen.
    laid.embryo = inLens(P4, [0.3 * 0.42, 0]);
  }
  if (c >= 6) {
    // On the arrow's head, a little back from its tip in her belly.
    const [from, to] = INTO;
    const d = Math.hypot(to[0] - from[0], to[1] - from[1]);
    laid.womb = [
      to[0] - ((to[0] - from[0]) / d) * 0.08,
      to[1] - ((to[1] - from[1]) / d) * 0.08,
    ];
  }
  if (c >= 7) {
    laid.lamb = [LAMB_AT[0], LAMB_AT[1] + 0.1];
    laid.dna = DNA_AT;
  }
  return Object.fromEntries(
    Object.entries(laid).map(([k, v]) => [k, placed(v)]),
  );
}

function absentOf(b: CloningBuild): Record<string, string> {
  const here = new Set(Object.keys(anchorsOf(b)));
  return Object.fromEntries(
    LATER.flatMap(([course, what, parts]) =>
      parts
        .filter((k) => !here.has(k))
        .map((k): [string, string] => [
          k,
          `${what} is drawn from "course" ${course}`,
        ]),
    ),
  );
}

// ----- The component ----------------------------------------------------------------------------------------

const props = z.object({
  /** Dolly's cloning by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 0 the three ewes; 1 an egg and an udder cell kept short of food; 2 the egg's nucleus taken out; 3 the cell put beside it; 4 a pulse joins them; 5 an early embryo; 6 into a third ewe's womb; 7 Dolly. */
  course: z.number().default(0),
  /** A cartoon line round the lenses. */
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): CloningBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, the three ewes, to ${LAST}, Dolly born, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

export const Cloning = component({
  describe:
    "How Dolly the sheep was cloned: an udder cell joined to an egg with no nucleus by an electric pulse, an early embryo in a third ewe's womb, and one lamb from 277 joined eggs.",
  props,
  presets: "asset",
  render: (p: Props) => drawCloning(buildOf(p)),
  anchors: (p: Props) => anchorsOf(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => CLONING_BOUNDS,
});
