/**
 * The cells with their organelles laid round a nucleus, and the rod of a
 * bacterium (cell.ts): each cut across, the cut face toward you and the
 * half below it showing as a rim. A round cell divides by mitosis, a rod
 * by binary fission and a budding cell by a bud, `divide` counting the
 * steps and resting at each.
 */

import { INTERIOR, silhouetteOf } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, mix } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { hashed, seeded } from "./plant-geom.ts";
import {
  TAU,
  around,
  boxOf,
  boxOutline,
  darker,
  dist,
  dots,
  facets,
  inset,
  inside,
  lighter,
  lobed,
  mid,
  normals,
  put,
  putAll,
  ramp,
  ribbon,
  rings,
  rodOutline,
  roundOutline,
  soft,
  spoke,
  stretch,
  strokes,
} from "./cell-geom.ts";
import type { Layout } from "./cell-layout.ts";
import { Room, TILT, layoutOf, paired, restLoop } from "./cell-layout.ts";
import type { Hue, Place } from "./cell-organelles.ts";
import {
  centrosomes,
  chloroplasts,
  droplets,
  envelope,
  golgi,
  lysosomes,
  mitochondria,
  nucleoidLoop,
  peroxisomes,
  plasmids,
  roughER,
  sacs,
  smoothER,
  vesicles,
} from "./cell-organelles.ts";
import { drawnIn, inGap } from "./cell-osmosis.ts";
import type { CellBuild, CellColors, Drawing, Painted } from "./cell-types.ts";

const CREAM = "#fff3e2";

/** Each organelle's three tones, from its one color. */
export function hueOf(c: CellColors, k: Painted): Hue {
  const base = c[k];
  switch (k) {
    case "mitochondria":
      return {
        line: base,
        fill: mix(base, "#ffc79a", 0.5),
        core: mix(base, "#fff0d8", 0.84),
      };
    case "chloroplasts":
      return {
        line: base,
        fill: mix(base, "#e6f2a6", 0.62),
        core: darker(base, 0.05),
      };
    case "golgi":
      return {
        line: darker(base, 0.1),
        fill: mix(base, CREAM, 0.72),
        core: mix(base, CREAM, 0.1),
      };
    case "nucleus":
      return {
        line: base,
        fill: mix(base, "#ffffff", 0.62),
        core: "#f3b64a",
      };
    case "lysosomes":
      return {
        line: base,
        fill: mix(base, "#f4f7c8", 0.58),
        core: darker(base, 0.04),
      };
    case "peroxisomes":
      return {
        line: base,
        fill: mix(base, "#ffe6f2", 0.72),
        core: mix(base, "#ffffff", 0.16),
      };
    case "vesicles":
      return { line: base, fill: mix(base, CREAM, 0.72), core: base };
    case "centrosome":
      return { line: base, fill: mix(base, "#eaf7e6", 0.6), core: base };
    case "vacuole":
      return { line: base, fill: mix(base, "#ffffff", 0.58), core: base };
    case "foodVacuoles":
      return {
        line: base,
        fill: mix(base, "#fff6dc", 0.72),
        core: darker(base, 0.12),
      };
    case "lipidDroplets":
      return { line: base, fill: base, core: mix(base, "#ffffff", 0.65) };
    default:
      return {
        line: base,
        fill: mix(base, "#ffffff", 0.64),
        core: darker(base, 0.08),
      };
  }
}

/**
 * A drawing with the outline its author asked for, or as it is: a heavy
 * line round its `solid` parts as one, and the thin line inside a figure
 * on each shape keyed in `inked`. `along` draws the line round what is
 * too faint to hide one, in with the rest of the silhouette.
 */
export function lined(
  els: readonly Element[],
  color: string | undefined,
  solid: readonly string[],
  inked: readonly string[],
  along: (color: string) => readonly Element[] = () => [],
): Element[] {
  if (color === undefined) {
    return [...els];
  }
  const ink = (all: readonly Element[]): Element[] =>
    all.map((e): Element => {
      if (e.kind === "group") {
        return { ...e, children: ink(e.children) };
      }
      return e.kind === "path" &&
        e.fill !== null &&
        e.key !== undefined &&
        inked.includes(e.key)
        ? { ...e, stroke: color, width: 0, pen: INTERIOR }
        : e;
    });
  return [
    group({ key: "silhouette" }, [
      ...silhouetteOf(
        els.filter((e) => solid.includes(e.key ?? "")),
        color,
      ),
      ...along(color),
    ]),
    ...ink(els),
  ];
}

/** An organelle drawn whole, its own parts too small to name. */
export const unnamed = (els: readonly Element[]): Element[] =>
  els.map(({ key: _, ...e }): Element =>
    e.kind === "group" ? { ...e, children: unnamed(e.children) } : e,
  );

/** A keyed part, or nothing when there is none of it. */
export const part = (
  key: string,
  els: readonly Element[],
  opacity = 1,
): Element[] =>
  els.length === 0 || opacity <= 0.01
    ? []
    : [group({ key, ...(opacity >= 0.99 ? {} : { opacity }) }, els)];

/** The half of a cell under its cut face, seen below the face as a rim. */
export function under(loop: readonly Vec[], deep: number): Vec[] {
  const [, y0, , y1] = boxOf(loop);
  const ym = (y0 + y1) / 2;
  return loop.map(([x, y]) => [x, y < ym ? ym + (y - ym) * (1 + deep) : y]);
}

/**
 * A cell's plasma membrane, two pale lines of lipid heads either side of
 * its middle, over the half below the cut; and the cytoplasm within.
 */
export function skin(
  loops: readonly (readonly Vec[])[],
  c: CellColors,
  deep: number,
  thick = 0.038,
  at: (d: number) => Vec[][] = (d) => loops.map((l) => inset(l, d)),
): Element[] {
  const face = at(0);
  return [
    ...part("membrane", [
      ...(deep > 0
        ? [
            soft(
              face.map((l) => under(l, deep)),
              darker(c.membrane, 0.09),
              { key: "outside" },
            ),
          ]
        : []),
      soft(face, c.membrane, { key: "bilayer" }),
      rings(at(thick / 2), mix(c.membrane, CREAM, 0.62), thick * 0.3),
    ]),
    ...part("cytoplasm", [
      soft(at(thick), darker(c.cytoplasm, 0.035)),
      soft(at(thick + 0.055), c.cytoplasm),
    ]),
  ];
}

// ----- Chromosomes ----------------------------------------------------------------------

/** A chromosome unwound in its nucleus: a thread folded through its own ground. */
export function thread(k: number, n: number, c: Vec, r: number): Vec[] {
  const home = spoke(c, r * 0.5, (k / n) * TAU + 0.6);
  const f = 1.1 + 0.4 * hashed(k, 1);
  const g = 1.5 + 0.4 * hashed(k, 2);
  return Array.from({ length: 25 }, (_, i): Vec => {
    const u = i / 24;
    return [
      home[0] +
        r *
          (0.27 * libm.sin(TAU * f * u + k) +
            0.14 * libm.sin(TAU * (2.6 + f) * u + 3 * k)),
      home[1] +
        r *
          (0.27 * libm.sin(TAU * g * u + 2 * k + 1) +
            0.14 * libm.cos(TAU * (2.1 + g) * u + k)),
    ];
  });
}

/** The heterochromatin: clumps against the envelope, between its pores. */
function clumps(c: Vec, r: number, n: number): Vec[][] {
  return Array.from({ length: n }, (_, k) => {
    const a0 = ((k + 0.28) / n) * TAU;
    const a1 = ((k + 0.72) / n) * TAU;
    const deep = 0.014 + 0.026 * hashed(k, 4);
    const us = [0, 0.25, 0.5, 0.75, 1];
    // Flat against the envelope, its inner side swelling into the nucleus.
    return [
      ...us.map((u) => spoke(c, r, lerp(a0, a1, u))),
      ...[0.8, 0.5, 0.2].map((u) =>
        spoke(c, r - deep * (u === 0.5 ? 1 : 0.8), lerp(a0, a1, u)),
      ),
    ];
  });
}

const PORES = 14;

export interface Nucleus {
  readonly outline: readonly Vec[];
  readonly at: Vec;
  readonly r: number;
  /** How far its nucleolus is formed, 0 to 1. */
  readonly nucleolus: number;
  /** Where its nucleolus is, and its radius. */
  readonly spot: { readonly at: Vec; readonly r: number };
  /** Its chromatin unwound: drawn as threads here. */
  readonly threads: boolean;
}

/** Nuclei, each with its envelope whole or coming apart, and what else is drawn within them. */
export function nuclei(
  b: CellBuild,
  all: readonly Nucleus[],
  shrink = 0,
  drift = 0,
  within: readonly Element[] = [],
): Element[] {
  if (all.length === 0) {
    return [];
  }
  const c = b.colors;
  const hue = hueOf(c, "nucleus");
  const env = envelope(
    all.map((n) => n.outline),
    PORES,
    hue,
    shrink,
    drift,
  );
  const whole = 1 - shrink;
  const spots = all.filter((n) => n.nucleolus > 0.02);
  const dark = c.nucleolus;
  const loops = all
    .filter((n) => n.threads)
    .flatMap((n) =>
      Array.from({ length: b.has.chromosomes }, (_, k) =>
        thread(k, b.has.chromosomes, n.at, n.r * 0.96),
      ),
    );
  const patches = all
    .filter((n) => n.threads)
    .flatMap((n) => clumps(n.at, n.r - 0.05, PORES));
  return part("nucleus", [
    ...(whole <= 0
      ? []
      : [
          soft(
            all.map((n) => inset(n.outline, 0.02)),
            mix(c.nucleus, "#ffffff", 0.74),
            { key: "nucleoplasm", ...(whole > 0.99 ? {} : { opacity: whole }) },
          ),
        ]),
    ...(loops.length === 0 && patches.length === 0
      ? []
      : part("chromatin", [
          soft(patches, mix(c.chromatin, "#ffffff", 0.12)),
          strokes(loops, c.chromatin, 0.0125),
        ])),
    ...(spots.length === 0
      ? []
      : part("nucleolus", [
          soft(
            spots.map((n) =>
              roundOutline(
                n.spot.r * n.nucleolus,
                n.spot.r * 0.9 * n.nucleolus,
                1.2,
                16,
              ).map((p): Vec => [p[0] + n.spot.at[0], p[1] + n.spot.at[1]]),
            ),
            dark,
          ),
          dots(
            spots.flatMap((n) =>
              Array.from({ length: 9 }, (_, i) => {
                const p = spoke(
                  n.spot.at,
                  n.spot.r * 0.62 * Math.sqrt(hashed(i, 5)) * n.nucleolus,
                  i * 2.4,
                );
                return [p[0], p[1], n.spot.r * 0.11 * n.nucleolus] as const;
              }),
            ),
            lighter(dark, 0.16),
          ),
        ])),
    ...part("nuclearEnvelope", env.envelope),
    ...part("nuclearPores", env.pores),
    ...within,
  ]);
}

const asDots = (ps: readonly Place[]): [number, number, number][] =>
  ps.map((p) => [p.at[0], p.at[1], p.size / 2]);

/** Microtubules out from the centrosome, or along a walled cell's sides, and actin under the membrane. */
function skeleton(
  b: CellBuild,
  loop: readonly Vec[],
  from: Vec | undefined,
  opacity = 1,
  sides: readonly Vec[] = [],
): Element[] {
  if (b.has.cytoskeleton === 0) {
    return [];
  }
  const c = b.colors.cytoskeleton;
  const rim = inset(loop, 0.06);
  const tubes: Vec[][] = [];
  if (from !== undefined) {
    const n = 17;
    for (let i = 0; i < n; i++) {
      const p = around(rim, n, 0.4 * hashed(i, 1))[i]!;
      const m = mid(from, p, 0.55);
      const k = (hashed(i, 2) - 0.5) * 0.24;
      tubes.push([
        from,
        [m[0] - (p[1] - from[1]) * k, m[1] + (p[0] - from[0]) * k],
        mid(from, p, 0.97),
      ]);
    }
  } else {
    // With no centrosome, along under the sides of the cell.
    const line = sides.length > 0 ? sides : rim;
    const n = 9;
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5 * hashed(i, 3)) / n;
      const pts = around(line, 60);
      const at = Math.floor(s * 60);
      tubes.push([0, 3, 6, 9].map((k) => pts[(at + k) % 60]!));
    }
  }
  const ns = normals(rim);
  const mesh: Vec[][] = [];
  // A web of short filaments crossing each other.
  rim.forEach((p, i) => {
    const n = ns[i]!;
    const a = libm.atan2(n[0], -n[1]);
    for (const s of [1, -1]) {
      const c0 = spoke(
        p,
        0.02 * (hashed(i, s + 3) - 0.6),
        libm.atan2(n[1], n[0]),
      );
      const lean = a + s * (0.3 + 0.4 * hashed(i, s + 7));
      const long = 0.03 + 0.022 * hashed(i, s + 5);
      mesh.push([spoke(c0, -long, lean), spoke(c0, long, lean)]);
    }
  });
  return part(
    "cytoskeleton",
    [
      strokes(
        mesh.filter((_, i) => from !== undefined || i % 3 === 0),
        mix(c, "#c9606a", 0.75),
        0.0052,
        { key: "microfilaments" },
      ),
      strokes(tubes, c, 0.009, { key: "microtubules" }),
    ],
    opacity,
  );
}

// ----- A round cell -------------------------------------------------------------------------

/** The size of a daughter over its mother's: half the volume. */
export const HALF = 0.794;
const GAP = 0.07;

/** A round cell whole, or at any moment of its mitosis. */
export function roundCell(b: CellBuild): Drawing {
  const L = layoutOf(b);
  const d = b.divide;
  return d <= 0 ? interphase(b, L) : mitosis(b, L, d);
}

export const nucleusOf = (L: Layout): Nucleus => ({
  outline: roundOutline(L.nucleus.r, L.nucleus.r, 0.4, 56).map(
    ([x, y]): Vec => [x + L.nucleus.at[0], y + L.nucleus.at[1]],
  ),
  at: L.nucleus.at,
  r: L.nucleus.r,
  nucleolus: 1,
  spot: L.nucleolus,
  threads: true,
});

/** The organelles' groups of a cell, in the order they lie. */
function organelles(
  b: CellBuild,
  p: {
    readonly smooth: readonly (readonly Vec[])[];
    readonly rough: readonly (readonly Vec[])[];
    readonly er?: number;
    readonly nucleus: Element[];
    readonly golgi: readonly Place[];
    readonly golgiOpacity?: number;
    readonly mitochondria: readonly Place[];
    readonly lysosomes: readonly Place[];
    readonly peroxisomes: readonly Place[];
    readonly vesicles: readonly Place[];
    readonly droplets: readonly Place[];
    readonly ribosomes: readonly Place[];
    readonly centrosome: readonly Place[];
  },
): Element[] {
  const c = b.colors;
  const rib = b.sizes.ribosomes;
  const some = <T>(xs: readonly T[], f: () => Element[]): Element[] =>
    xs.length === 0 ? [] : f();
  return [
    ...part(
      "ribosomes",
      some(p.ribosomes, () => [dots(asDots(p.ribosomes), c.ribosomes)]),
    ),
    ...part(
      "smoothER",
      some(p.smooth, () => smoothER(p.smooth, hueOf(c, "smoothER"))),
      p.er,
    ),
    ...part(
      "roughER",
      some(p.rough, () =>
        roughER(p.rough, hueOf(c, "roughER"), c.ribosomes, rib),
      ),
      p.er,
    ),
    ...p.nucleus,
    ...part(
      "golgi",
      some(p.golgi, () => golgi(p.golgi, b.has.golgi, hueOf(c, "golgi"))),
      p.golgiOpacity,
    ),
    ...part(
      "mitochondria",
      some(p.mitochondria, () =>
        mitochondria(
          p.mitochondria,
          hueOf(c, "mitochondria"),
          b.form === "budding" ? 0.24 : 0.46,
        ),
      ),
    ),
    ...part(
      "lipidDroplets",
      some(p.droplets, () => droplets(p.droplets, hueOf(c, "lipidDroplets"))),
    ),
    ...part(
      "lysosomes",
      some(p.lysosomes, () => lysosomes(p.lysosomes, hueOf(c, "lysosomes"))),
    ),
    ...part(
      "peroxisomes",
      some(p.peroxisomes, () =>
        peroxisomes(p.peroxisomes, hueOf(c, "peroxisomes")),
      ),
    ),
    ...part(
      "vesicles",
      some(p.vesicles, () => vesicles(p.vesicles, hueOf(c, "vesicles"))),
    ),
    ...part(
      "centrosome",
      some(p.centrosome, () =>
        centrosomes(p.centrosome, hueOf(c, "centrosome")),
      ),
    ),
  ];
}

export function interphase(b: CellBuild, L: Layout): Drawing {
  const loop = restLoop(b);
  return {
    els: [
      ...skin([loop], b.colors, 0.1),
      ...skeleton(b, loop, L.centrosome[0]?.at),
      ...organelles(b, {
        smooth: L.smoothER,
        rough: L.roughER,
        nucleus: L.nucleus.r > 0 ? nuclei(b, [nucleusOf(L)]) : [],
        golgi: L.golgi,
        mitochondria: L.mitochondria,
        lysosomes: L.lysosomes,
        peroxisomes: L.peroxisomes,
        vesicles: L.vesicles,
        droplets: L.droplets,
        ribosomes: L.ribosomes,
        centrosome: L.centrosome,
      }),
    ],
    anchors: {
      nucleus: L.nucleus.at,
      nucleolus: L.nucleolus.at,
    },
    reach: under(loop, 0.1),
  };
}

/** One daughter's places: the cell at half its volume, on the right, or mirrored on the left. */
const daughter =
  (side: number, x: number, k = HALF) =>
  (p: Vec): Vec => [side * (x + p[0] * k), p[1] * k];

const bring = (p: Place, side: number, x: number, k = HALF): Place => ({
  at: daughter(side, x, k)(p.at),
  turn: side > 0 ? p.turn : Math.PI - p.turn,
  size: p.size * k,
  seed: p.seed,
});

/** A wound chromatid, half its length and half its width; each pair's is shorter than the last's. */
export const CHROMATID = { long: 0.118, less: 0.02, half: 0.0215 } as const;

/** The two colors a chromosome is, by which parent it is from. */
export function parentColors(c: CellColors): { one: string; two: string } {
  const one = c.chromatin;
  return { one: darker(one, 0.1), two: mix("#d0457a", one, 0.08) };
}

/**
 * The chromosomes as their sister chromatids, condensing from threads
 * (`c` 0 to 1), each placed by its centromere.
 */
function chromatids(
  b: CellBuild,
  sisters: readonly {
    readonly k: number;
    /** +1 the sister going right, -1 left. */
    readonly side: number;
    readonly loose: readonly Vec[];
    readonly at: Vec;
    /** The way its arms lie, radians from upright. */
    readonly lean: number;
    /** How its arms bend: out from its sister (+) or trailing it (-). */
    readonly bend: number;
    readonly c: number;
  }[],
): Element[] {
  const n = b.has.chromosomes;
  const unwound = b.colors.chromatin;
  const { one, two } = parentColors(b.colors);
  const f = b.sizes.chromosomes;
  const bodies: Record<"a" | "b", Vec[][]> = { a: [], b: [] };
  const kin: [number, number, number][] = [];
  for (const s of sisters) {
    const pair = Math.floor(s.k / 2);
    const len = (CHROMATID.long - CHROMATID.less * pair) * f;
    const w = lerp(b.unwound?.half ?? 0.0075, CHROMATID.half * f, s.c);
    const line = s.loose.map((p, i): Vec => {
      const u = i / 12 - 1;
      const x =
        s.side * f * (0.0235 + s.bend * 0.085 * Math.abs(u) * Math.abs(u));
      const y = u * len * (s.bend < 0 ? 0.82 : 1);
      const q = put([x, y], s.at, s.lean);
      return mid(p, q, s.c);
    });
    const body = ribbon(line, (u) => {
      const v = (2 * u - 1) / 0.16;
      return w * (1 - 0.34 * s.c * libm.exp(-v * v));
    });
    (s.k % 2 === 0 ? bodies.a : bodies.b).push(body);
    if (s.c > 0.9) {
      const q = line[12]!;
      kin.push([q[0] + s.side * 0.008 * f, q[1], 0.0115 * f]);
    }
  }
  const c = sisters[0]?.c ?? 0;
  // Shown one by one, they are their own colors unwound too.
  const tone = b.unwound === undefined ? c : 1;
  return n === 0
    ? []
    : part(c > 0.35 ? "chromosomes" : "chromatin", [
        soft(bodies.a, mix(unwound, one, tone), { key: "pairOne" }),
        soft(bodies.b, mix(unwound, two, tone), { key: "pairTwo" }),
        ...(kin.length === 0
          ? []
          : [dots(kin, "#f3c04a", { key: "kinetochores" })]),
      ]);
}

/** Where a spindle stands: its poles, and how far it is made. */
export function spindle(
  b: CellBuild,
  poles: readonly [Vec, Vec],
  kin: readonly { readonly at: Vec; readonly side: number }[],
  made: number,
  asters: number,
): Element[] {
  const c = darker(b.colors.cytoskeleton, 0.1);
  const hold = kin.flatMap(({ at, side }) => {
    const p = side > 0 ? poles[1] : poles[0];
    return [-1, 0, 1].map((k): Vec[] => {
      const m = mid(p, at, 0.5);
      return [
        p,
        [m[0], m[1] + (at[1] - p[1]) * 0.1 + k * 0.012],
        [at[0], at[1] + k * 0.005],
      ];
    });
  });
  const span = poles[1][0] - poles[0][0];
  const cross: Vec[][] = [];
  for (const k of [-3, -2, -1, 1, 2, 3]) {
    for (const s of [0, 1] as const) {
      const p = poles[s];
      const q = poles[1 - s]!;
      const over = k % 2 === 0 ? 0.58 : 0.66;
      const y = k * 0.115 * Math.min(1, span / 1.2);
      cross.push([
        p,
        [lerp(p[0], q[0], 0.25), p[1] + y * 0.92],
        [lerp(p[0], q[0], over), mid(p, q)[1] + y * 1.12],
      ]);
    }
  }
  const aster: Vec[][] = poles.flatMap((p, s) =>
    Array.from({ length: 11 }, (_, i) => {
      const a = (s === 0 ? Math.PI : 0) + (i / 10 - 0.5) * 1.5 * Math.PI;
      const r = 0.11 + 0.09 * hashed(i, s + 1);
      return [spoke(p, 0.035, a), spoke(p, r, a + 0.06)];
    }),
  );
  const grown = (ls: readonly (readonly Vec[])[]): Vec[][] =>
    made >= 0.99
      ? ls.map((l) => [...l])
      : ls.map((l) => stretch(l, 0, Math.max(0.02, made)));
  return part("spindle", [
    ...(asters <= 0.02
      ? []
      : [
          strokes(aster, c, 0.0075, {
            key: "asters",
            ...(asters > 0.99 ? {} : { opacity: asters }),
          }),
        ]),
    ...(made <= 0.02
      ? []
      : [
          strokes(grown(cross), lighter(c, 0.1), 0.0075, {
            key: "polarFibers",
          }),
          ...(hold.length === 0
            ? []
            : [strokes(grown(hold), c, 0.008, { key: "kinetochoreFibers" })]),
        ]),
  ]);
}

const SHARED = [
  "mitochondria",
  "lysosomes",
  "peroxisomes",
  "droplets",
  "vesicles",
] as const;
type Shared = (typeof SHARED)[number];

/** Where each small organelle of a kind goes as its cell divides. */
interface Going {
  readonly from: readonly Place[];
  /** The places clear of the spindle, and which of them each takes. */
  readonly way: readonly Place[];
  readonly pairs: ReadonlyMap<number, number>;
  /** The places in both daughters, and which each way leads to. */
  readonly homes: readonly { readonly p: Place; readonly side: number }[];
  readonly ends: ReadonlyMap<number, number>;
}

const GOINGS = new WeakMap<Layout, Readonly<Record<Shared, Going>>>();

/** Every organelle's way through the division, found once for a cell. */
function goings(
  b: CellBuild,
  L: Layout,
  D: Layout,
): Readonly<Record<Shared, Going>> {
  const hit = GOINGS.get(L);
  if (hit !== undefined) {
    return hit;
  }
  const R0 = Math.sqrt(b.width);
  const ring = new Room(roundOutline(R0 - 0.06, R0 - 0.06, 0, 60), b.seed + 5);
  for (const u of [-0.7, -0.45, -0.2, 0, 0.2, 0.45, 0.7]) {
    ring.bar([u, 0], lerp(0.56, 0.16, Math.abs(u) * Math.abs(u) * 2));
  }
  const X = HALF + GAP / 2;
  const made = Object.fromEntries(
    SHARED.map((k): [Shared, Going] => {
      const from = L[k];
      const size = Math.max(0, ...from.map((p) => p.size));
      const way = ring.place(
        from.length,
        size,
        k === "mitochondria" ? 0.46 : 1,
      );
      const homes = [-1, 1].flatMap((side) => D[k].map((p) => ({ p, side })));
      return [
        k,
        {
          from,
          way,
          pairs: paired(
            from.map((p) => p.at),
            way.map((p) => p.at),
          ),
          homes,
          ends: paired(
            way.map((p): Vec => [p.at[0] * 2, p.at[1]]),
            homes.map(({ p, side }) => bring(p, side, X).at),
          ),
        },
      ];
    }),
  ) as Record<Shared, Going>;
  GOINGS.set(L, made);
  return made;
}

/** How a round cell stands at `d` of its mitosis: its two halves' middles, and its outline. */
export function stanceOf(b: CellBuild, d: number) {
  const R0 = Math.sqrt(b.width);
  const R1 = R0 * HALF;
  const a1 = HALF;
  const b1 = b.width * HALF;
  const round = ramp(d, 0.3, 2);
  const apart = ramp(d, 3.1, 5.35);
  const pinch = ramp(d, 4.15, 5.8);
  const part2 = ramp(d, 5.55, 6);
  // The middles of the two halves, and their radius.
  const X = a1 + GAP / 2;
  const x = lerp(0, lerp(R1, X, part2), apart);
  const R = lerp(R0, R1, apart);
  const neck = lerp(R, 0, pinch);
  const split = x >= R - 1e-6 && neck < 0.03;
  // The daughters as they stand now, at rest only once they are apart.
  const kNow = HALF * lerp(0.93, 1, part2);
  let loops: Vec[][];
  if (d <= 3) {
    loops = [
      roundOutline(lerp(1, R0, round), lerp(b.width, R0, round), 1 - round),
    ];
  } else if (split) {
    const one = roundOutline(lerp(R1, a1, part2), lerp(R1, b1, part2), part2);
    loops = [
      one.map(([px, py]): Vec => [-(x + px), py]).reverse(),
      one.map(([px, py]): Vec => [x + px, py]),
    ];
  } else {
    loops = lobed({ x: -x, r: R }, { x, r: R }, neck, -1);
  }
  return { R0, round, pinch, x, R, neck, kNow, loops };
}

function mitosis(b: CellBuild, L: Layout, d: number): Drawing {
  const D = layoutOf(b, 0.5);
  const { R0, round, pinch, x, R, neck, kNow, loops } = stanceOf(b, d);
  // Where a place kept through the division lies as the cell changes shape.
  const warp = ([px, py]: Vec): Vec => {
    // Out of the furrow's way as it closes.
    const u = px / R0;
    const reach = x + R;
    const nx =
      Math.sign(u) *
      lerp(Math.abs(u), Math.sqrt(Math.abs(u)) * 0.96, pinch * 0.8) *
      reach;
    const h = Math.max(
      neck,
      Math.abs(nx) >= x
        ? Math.sqrt(
            Math.max(0, R * R - (Math.abs(nx) - x) * (Math.abs(nx) - x)),
          )
        : 0,
      Math.sqrt(Math.max(0, R * R - (x - Math.abs(nx)) * (x - Math.abs(nx)))),
    );
    const k = Math.min(1, h / Math.sqrt(Math.max(0.02, R0 * R0 - px * px)));
    const most = Math.max(0.02, h - 0.13);
    return [nx, lerp(py * k, clamp(py * k, -most, most), pinch)];
  };
  const nx = (s: number): Vec => {
    const home = daughter(s, x, kNow)(D.nucleus.at);
    return [
      lerp(s * lerp(0.62, x + 0.1, ramp(d, 4.5, 5.2)), home[0], ramp(d, 5, 6)),
      lerp(0, home[1], ramp(d, 5, 6)),
    ];
  };
  const small = lerp(0.62, HALF, ramp(d, 4.8, 6));
  const past = (p: Vec, reach: number): Vec => {
    const s = p[0] < 0 ? -1 : 1;
    const c0 = nx(s);
    const far = dist(p, c0);
    const need = L.nucleus.r * small + reach + 0.015;
    return d <= 5 || d >= 5.95 || far >= need || far < 1e-6
      ? p
      : mid(c0, p, need / far);
  };
  // Small organelles go out of the spindle's way, then to a daughter.
  const share = (k: Shared): Place[] => {
    const { from, way, pairs, homes, ends } = goings(b, L, D)[k];
    const t0 = ramp(d, 1, 2);
    const t1 = ramp(d, 5, 5.95);
    return from.flatMap((p, i): Place[] => {
      const j = pairs.get(i);
      const w = j === undefined ? p : way[j]!;
      const to = j === undefined ? undefined : homes[ends.get(j) ?? -1];
      const out = {
        at: mid(p.at, warp(w.at), t0),
        turn: p.turn,
        size: p.size,
        seed: p.seed,
      };
      if (to === undefined) {
        // One more than the daughters draw: gone as they form.
        return t1 >= 1 ? [] : [{ ...out, size: p.size * (1 - t1) }];
      }
      const home = bring(to.p, to.side, x, kNow);
      const about = Math.round((p.turn - home.turn) / Math.PI) * Math.PI;
      return [
        {
          // Round the new nuclei, not over them.
          at: past(mid(out.at, home.at, t1), p.size * 0.42),
          turn: lerp(p.turn, home.turn + about, t1),
          size: lerp(p.size, home.size, t1),
          seed: p.seed,
        },
      ];
    });
  };
  const mito = share("mitochondria");
  const lyso = share("lysosomes");
  const perox = share("peroxisomes");
  const drops = share("droplets");
  const ves = share("vesicles");
  // Ribosomes are everywhere, carried as the cell changes shape.
  const late = ramp(d, 5.2, 6);
  const ribs = [
    ...(late >= 1
      ? []
      : L.ribosomes.map((p) => ({
          ...p,
          at: warp([
            p.at[0] * lerp(1, R0, round),
            p.at[1] * lerp(1, R0 / b.width, round) * 0.98,
          ]),
          size: p.size * (1 - late),
        }))),
    ...(late <= 0
      ? []
      : [-1, 1].flatMap((s) =>
          D.ribosomes.map((p) => {
            const q = bring(p, s, x, kNow);
            return { ...q, size: q.size * late };
          }),
        )),
  ];
  // The nucleus: whole, then its envelope in pieces, then one a daughter.
  const gone = ramp(d, 1.05, 1.95);
  const back = ramp(d, 4.55, 5.6);
  const N = nucleusOf(L);
  const mother: Nucleus = {
    ...N,
    nucleolus: 1 - ramp(d, 0.3, 0.95),
    threads: false,
  };
  const unwind = ramp(d, 4.9, 5.95);
  const daughters = [-1, 1].map((s): Nucleus => {
    const at = nx(s);
    const r = L.nucleus.r * small;
    const outline = roundOutline(
      r * lerp(0.62, 1, ramp(d, 4.8, 5.8)),
      r,
      0.4,
      56,
    ).map(([px, py]): Vec => [s * px + at[0], py + at[1]]);
    return {
      outline: s < 0 ? outline.reverse() : outline,
      at,
      r,
      nucleolus: ramp(d, 5.3, 5.95),
      spot: {
        at: [
          at[0] + s * (D.nucleolus.at[0] - D.nucleus.at[0]) * HALF,
          at[1] + (D.nucleolus.at[1] - D.nucleus.at[1]) * HALF,
        ],
        r: D.nucleolus.r * HALF,
      },
      threads: d >= 6,
    };
  });
  const hasNucleus = L.nucleus.r > 0;
  const membranes = !hasNucleus
    ? []
    : d < 2
      ? nuclei(b, [mother], gone, gone * 0.12)
      : d > 4.55
        ? nuclei(b, daughters, 1 - back, (1 - back) * 0.06)
        : [];
  // The chromosomes.
  const n = hasNucleus ? b.has.chromosomes : 0;
  const tight = ramp(d, 0.1, 1) * (1 - unwind);
  const free = ramp(d, 1.05, 2);
  const plate = ramp(d, 2.05, 2.95);
  const part1 = ramp(d, 3.08, 3.4);
  const haul = ramp(d, 3.1, 4.6);
  const order = [4, 1, 0, 3, 2, 5].filter((k) => k < n);
  const sisters = Array.from({ length: n }, (_, k) => k).flatMap((k) =>
    ([-1, 1] as const).map((side) => {
      const y =
        ((order.indexOf(k) - (n - 1) / 2) * 1.04 * b.sizes.chromosomes) /
        Math.max(3, n);
      const inNucleus = spoke(
        L.nucleus.at,
        L.nucleus.r * 0.52,
        (k / n) * TAU + 0.6,
      );
      const loose0: Vec = [
        (hashed(k, 1) - 0.5) * 0.46,
        y * 0.84 + (hashed(k, 2) - 0.5) * 0.12,
      ];
      const gather = ramp(d, 4.4, 5.2);
      const center = nx(side);
      let at = mid(inNucleus, loose0, free);
      at = mid(at, [0, y], plate);
      at = [
        lerp(at[0], lerp(side * 0.62, center[0], ramp(d, 4.5, 5.2)), haul),
        lerp(at[1], lerp(y * 0.6, center[1] + y * 0.5, gather), haul),
      ];
      const tilt = (hashed(k, 3) - 0.5) * 2.4;
      return {
        k,
        side,
        loose:
          b.unwound !== undefined
            ? d < 4
              ? b.unwound.line(k, side, L.nucleus.at, L.nucleus.r, true)
              : b.unwound.line(k, side, center, L.nucleus.r * small, false)
            : d < 4
              ? thread(k, n, L.nucleus.at, L.nucleus.r * 0.96)
              : thread(k, n, [0, 0], L.nucleus.r * small * 0.96).map(
                  (p): Vec => [center[0] + p[0], center[1] + p[1]],
                ),
        at,
        lean: tilt * (1 - plate),
        bend: lerp(0.55, -1, part1),
        c: tight,
      };
    }),
  );
  // Before they can be told apart, one thread stands for both sisters.
  const shown =
    d < 0.12 && b.unwound === undefined
      ? sisters.filter((s) => s.side > 0)
      : sisters;
  const chromosomes = n === 0 || d >= 6 ? [] : chromatids(b, shown);
  // The centrosome doubles and its two go to opposite poles.
  const c0 = L.centrosome[0];
  const away = ramp(d, 0.35, 2);
  const px = lerp(0.66, x + 0.36, ramp(d, 3.2, 5));
  const poles = [-1, 1].map((s): Place => {
    const from = c0?.at ?? [0.2, 0.4];
    const turn = lerp(
      libm.atan2(from[1] - L.nucleus.at[1], from[0] - L.nucleus.at[0]),
      s > 0 ? 0 : Math.PI,
      away,
    );
    const rr = lerp(dist(from, L.nucleus.at), 0.66, away);
    const way = spoke(mid(L.nucleus.at, [0, 0], away), rr, turn);
    const at: Vec = mid(way, [s * px, 0], ramp(d, 1.6, 2.1));
    const home = D.centrosome[0];
    const size = (c0?.size ?? 0.17) * lerp(1, 0.86, away);
    if (home === undefined) {
      return { at, turn: 0.5, size, seed: 1 };
    }
    const h = bring(home, s, x, kNow);
    const t = ramp(d, 4.9, 6);
    return {
      at: mid(at, h.at, t),
      turn: lerp(0.5, h.turn, t),
      size: lerp(size, h.size, t),
      seed: 1,
    };
  });
  const made = ramp(d, 1.1, 2) * (1 - ramp(d, 4.95, 5.5));
  const asters = ramp(d, 0.45, 1.4) * (1 - ramp(d, 4.6, 5.4));
  const kin =
    d > 1.9 && d < 4.75 ? sisters.map((s) => ({ at: s.at, side: s.side })) : [];
  const middle: [Vec, Vec] = [poles[0]!.at, poles[1]!.at];
  // The ER and the Golgi come apart, and form again in each daughter.
  const lost = 1 - ramp(d, 1, 1.6);
  const formed = ramp(d, 5.15, 6);
  const bits =
    d > 0.7 && d < 5.95
      ? pieces(b, L, d, warp, ramp(d, 0.7, 1.7) * (1 - ramp(d, 5.1, 5.9)))
      : [];
  const both = (ls: readonly (readonly Vec[])[]): Vec[][] =>
    [-1, 1].flatMap((s) => ls.map((l) => l.map(daughter(s, x, kNow))));
  const big = d < 3;
  const deep = 0.1;
  const furrow = ramp(d, 4.02, 4.3) * (1 - ramp(d, 5.5, 5.8));
  const hue = b.colors;
  return {
    els: [
      ...skin(loops, hue, deep),
      ...(big
        ? skeleton(b, loops[0]!, c0?.at, 1 - ramp(d, 0.2, 1))
        : formed <= 0
          ? []
          : twoSkeletons(b, loops, poles, formed)),
      ...bits,
      ...organelles(b, {
        ribosomes: ribs,
        smooth: big
          ? lost <= 0
            ? []
            : L.smoothER
          : formed <= 0
            ? []
            : both(D.smoothER),
        rough: big
          ? lost <= 0
            ? []
            : L.roughER
          : formed <= 0
            ? []
            : both(D.roughER),
        er: big ? lost : formed,
        nucleus: membranes,
        golgi: big
          ? lost <= 0
            ? []
            : L.golgi
          : formed <= 0
            ? []
            : [-1, 1].flatMap((s) =>
                D.golgi.map((g) => bringGolgi(g, s, x, kNow)),
              ),
        golgiOpacity: big ? lost : formed,
        mitochondria: mito,
        lysosomes: lyso,
        peroxisomes: perox,
        vesicles: ves,
        droplets: drops,
        centrosome: [],
      }),
      ...(made > 0.01 || asters > 0.01
        ? spindle(b, middle, kin, made, asters)
        : []),
      ...chromosomes,
      ...(c0 === undefined
        ? []
        : part("centrosome", centrosomes(poles, hueOf(hue, "centrosome")))),
      ...(furrow <= 0.02
        ? []
        : part(
            "contractileRing",
            [
              strokes(
                [1, -1].map((s) => {
                  const y = s * (Math.max(neck, 0.02) - 0.05);
                  return [
                    [-0.085, y + s * 0.012],
                    [0, y - s * 0.012],
                    [0.085, y + s * 0.012],
                  ];
                }),
                mix("#c0405a", hue.membrane, 0.15),
                0.03,
              ),
            ],
            furrow,
          )),
    ],
    anchors: {
      ...(d < 2 && hasNucleus ? { nucleus: L.nucleus.at } : {}),
      ...(d > 5.2 && hasNucleus ? { nucleus: daughters[1]!.at } : {}),
      left: [-x, 0],
      right: [x, 0],
    },
    reach: loops.flatMap((l) => under(l, deep)),
  };
}

/** A daughter's Golgi: mirrored, its cis face still toward its nucleus. */
const bringGolgi = (g: Place, side: number, x: number, k: number): Place => ({
  ...bring(g, side, x, k),
  // Its stack is upright in its own frame, so it is turned, not mirrored.
  turn: side > 0 ? g.turn : -g.turn,
});

function twoSkeletons(
  b: CellBuild,
  loops: readonly (readonly Vec[])[],
  poles: readonly Place[],
  opacity: number,
): Element[] {
  if (loops.length < 2 || b.has.cytoskeleton === 0) {
    return [];
  }
  const one = [0, 1].map((i) => skeleton(b, loops[i]!, poles[i]!.at)[0]!);
  return part(
    "cytoskeleton",
    one.map((e, i) => ({ ...e, key: i === 0 ? "left" : "right" })),
    opacity,
  );
}

/** The vesicles the ER and the Golgi come apart into while the cell divides. */
function pieces(
  b: CellBuild,
  L: Layout,
  d: number,
  warp: (p: Vec) => Vec,
  shown: number,
): Element[] {
  const out = ramp(d, 0.7, 2);
  const from = [
    ...L.roughER.flatMap((l) => stretchAll(l, 22)),
    ...L.smoothER.map((l) => l[1]!),
  ];
  const at = from.map((p, i): [number, number, number] => {
    const a = (i * 0.618034 * TAU) % TAU;
    const far = spoke([0, 0], 0.7 + 0.16 * hashed(i, 9), a);
    const q = mid(p, warp(far), out);
    return [q[0], q[1], 0.017 * shown];
  });
  const c = b.colors.roughER;
  return at.length === 0 || shown <= 0.02
    ? []
    : part("endoplasmicVesicles", [
        dots(at, c),
        dots(
          at.map(([px, py, r]) => [px, py, r * 0.56]),
          mix(c, "#ffffff", 0.64),
        ),
      ]);
}

const stretchAll = (l: readonly Vec[], n: number): Vec[] =>
  Array.from({ length: n }, (_, i) => stretch(l, i / n, (i + 0.5) / n).at(-1)!);

// ----- A walled cell -----------------------------------------------------------------------------

export function walledCell(b: CellBuild): Drawing {
  const c = b.colors;
  const loop = restLoop(b);
  const w = b.envelope.wall * 2;
  // The box's sides, below and to the right of its cut face.
  const go: Vec = [0.085, -0.115];
  const fine = boxOutline(1, b.width, 360);
  const ns = normals(fine);
  /** The side swept back from the run of the outline facing a way. */
  const face = (test: (n: Vec) => boolean): Vec[] => {
    const seen = ns.map(test);
    const first = seen.findIndex(
      (s, i) => s && !seen[(i + fine.length - 1) % fine.length]!,
    );
    const run: Vec[] = [];
    for (let i = first; seen[i % fine.length]!; i++) {
      run.push(fine[i % fine.length]!);
    }
    return [
      ...run,
      ...run.map(([x, y]): Vec => [x + go[0], y + go[1]]).reverse(),
    ];
  };
  const shown = (n: Vec): boolean => n[0] * go[0] + n[1] * go[1] > -0.02;
  const innerLoop = inset(loop, w);
  // What lives within the wall, drawn in from it as it loses water.
  const live = drawnIn(b.osmosis, innerLoop, b.width, layoutOf(b));
  const L = live.layout;
  const left = ramp(-b.osmosis, 0, 1);
  const pits = around(loop, Math.max(1, b.has.plasmodesmata), 0.35);
  const at = pits.map((p) => {
    // The nearest point of the outline, for its normal.
    let best = 0;
    fine.forEach((q, i) => {
      if (dist(p, q) < dist(p, fine[best]!)) {
        best = i;
      }
    });
    return { p, n: ns[best]! };
  });
  const channel = (a: number, z: number): Vec[][] =>
    at.map(({ p, n }) => [
      [p[0] - n[0] * a, p[1] - n[1] * a],
      [p[0] - n[0] * z, p[1] - n[1] * z],
    ]);
  const has = b.has.plasmodesmata > 0;
  const sides =
    b.osmosis === 0 ? inset(loop, w + 0.06) : inset(live.loop, 0.06);
  // Where each channel's membrane still holds on to the cell's.
  const threads = (b.osmosis === 0 ? [] : at).flatMap(({ p, n }): Vec[][] => {
    const from: Vec = [p[0] - n[0] * w, p[1] - n[1] * w];
    const to = live.loop.reduce((a, q) =>
      dist(q, from) < dist(a, from) ? q : a,
    );
    return dist(from, to) > 0.02 ? [[from, mid(from, to, 0.5), to]] : [];
  });
  const solutes: [number, number, number][] = [];
  for (let i = 0; b.osmosis < 0 && i < 420; i++) {
    const p: Vec = [2 * hashed(i, 51) - 1, (2 * hashed(i, 52) - 1) * b.width];
    const r = 0.011 * ramp(inGap(innerLoop, live.loop, p), 0.012, 0.03);
    if (r > 0.004 && solutes.every((q) => dist(p, [q[0], q[1]]) > 0.04)) {
      solutes.push([p[0], p[1], r]);
    }
  }
  return {
    els: [
      ...part("wall", [
        facets([face(shown)], darker(c.wall, 0.15)),
        facets([face((n) => shown(n) && n[0] > 0.62)], darker(c.wall, 0.08)),
        soft([loop], c.wall),
        rings([inset(loop, w * 0.12)], mix(c.wall, "#6b4a1e", 0.45), w * 0.2, {
          key: "middleLamella",
        }),
        rings([inset(loop, w * 0.62)], mix(c.wall, "#ffffff", 0.42), w * 0.12, {
          key: "fibrils",
        }),
      ]),
      ...(b.osmosis === 0
        ? []
        : part("gap", [
            soft([innerLoop], mix(c.vacuole, "#ffffff", 0.82)),
            ...(solutes.length === 0
              ? []
              : [dots(solutes, darker(c.vacuole, 0.3), { key: "solutes" })]),
          ])),
      ...(threads.length === 0
        ? []
        : part("threads", [strokes(threads, c.membrane, 0.009)])),
      ...skin([live.loop], c, 0, 0.03),
      ...(has
        ? part("plasmodesmata", [
            strokes(
              channel(-0.004, w + 0.026 * (1 - left)),
              c.membrane,
              0.034,
              {
                cap: "butt",
              },
            ),
            strokes(
              channel(-0.004, w + 0.034 * (1 - left)),
              c.cytoplasm,
              0.02,
              {
                cap: "butt",
              },
            ),
            strokes(
              channel(-0.004, w + 0.045 * (1 - left)),
              c.smoothER,
              0.0065,
              {
                cap: "butt",
                key: "desmotubules",
              },
            ),
          ])
        : []),
      ...skeleton(b, inset(live.loop, 0), undefined, 1, sides),
      ...(L.vacuole === undefined
        ? []
        : part("vacuole", [
            ...sacs([L.vacuole], hueOf(c, "vacuole"), 0.018),
            soft([inset(L.vacuole, 0.075)], mix(c.vacuole, "#ffffff", 0.67)),
          ])),
      ...organelles(b, {
        ribosomes: L.ribosomes,
        smooth: L.smoothER,
        rough: L.roughER,
        nucleus: L.nucleus.r > 0 ? nuclei(b, [nucleusOf(L)]) : [],
        golgi: L.golgi,
        mitochondria: L.mitochondria,
        lysosomes: [],
        peroxisomes: L.peroxisomes,
        vesicles: L.vesicles,
        droplets: L.droplets,
        centrosome: [],
      }),
      ...(L.chloroplasts.length === 0
        ? []
        : part(
            "chloroplasts",
            chloroplasts(L.chloroplasts, hueOf(c, "chloroplasts")),
          )),
    ],
    anchors: { nucleus: L.nucleus.at, nucleolus: L.nucleolus.at },
    reach: [...loop, ...loop.map(([x, y]): Vec => [x + go[0], y + go[1]])],
  };
}

// ----- A rod -----------------------------------------------------------------------------------------

/** A flagellum: its hook at the wall and a helix seen from the side. */
function flagellum(
  base: Vec,
  n: Vec,
  length: number,
  swim: number,
  k: number,
  run: number,
): Vec[] {
  // It leaves the wall straight out and bends back along the cell,
  // toward its rear, the more as the cell swims.
  const back = Math.PI;
  const a0 = libm.atan2(n[1], n[0]);
  const way = a0 >= 0 ? back - a0 : -back - a0;
  const turn = way * lerp(0.8, 1, run);
  const pts: Vec[] = [base];
  const m = 40;
  let p = base;
  let a = a0;
  for (let i = 1; i <= m; i++) {
    const u = i / m;
    a = a0 + turn * clamp(u * 3.2) * (2 - clamp(u * 3.2));
    p = spoke(p, length / m, a);
    const w = 0.055 * clamp(u * 6);
    const s = w * libm.sin(TAU * (u * 4.2 - swim * 3) + k * 1.7);
    pts.push([p[0] - libm.sin(a) * s, p[1] + libm.cos(a) * s]);
  }
  return pts;
}

/** A rod-shaped bacterium, whole or dividing in two. */
export function rodCell(b: CellBuild): Drawing {
  const c = b.colors;
  const d = b.divide;
  const r = b.width;
  const grow = ramp(d, 0.2, 2);
  const pinch = ramp(d, 2.35, 3.75);
  const e = b.envelope;
  const cap = e.capsule * 2;
  // Two cells at last, clear of each other, capsules and all.
  const gap = (0.12 + 2 * cap) * ramp(d, 3.6, 4);
  const deep = 0.24;
  const a = lerp(1, 2, grow);
  const loops = rodOutline(a, r, pinch, gap);
  const layer = (d: number): Vec[][] => rodOutline(a, r, pinch, gap, d);
  const outer = e.outerMembrane ? 0.022 : 0;
  const wall = e.wall * 2;
  const cut = outer + wall + (outer > 0 ? 0.014 : 0);
  const shiftOf = (x: number): number =>
    gap === 0 ? x : x + (x > 0 ? gap / 2 : -gap / 2);
  /** Where something on the surface at x stands, clear of the pinch. */
  const aside = (x: number): number => {
    const near = clamp(1 - Math.abs(x) / r);
    return shiftOf(x + (x >= 0 ? 1 : -1) * near * r * pinch);
  };
  // The surface at share s of one side, and its way out. What stands on
  // the lower half stands on the half below the cut.
  const low = ([x, y]: Vec): Vec => [x, y < 0 ? y * (1 + deep) : y];
  const whole = rodOutline(a, r, 0)[0]!;
  const spots = (n: number, seed: number): { p: Vec; n: Vec; s: number }[] => {
    const at = around(whole, n, 0.37);
    const ns = normals(at);
    const rnd = seeded(seed);
    return at.map((p, i) => {
      return { p: low([aside(p[0]), p[1]]), n: ns[i]!, s: rnd() };
    });
  };
  const hairs = spots(b.has.pili, 4).map(({ p, n, s }) => {
    const len = 0.1 + 0.07 * s;
    const ang = libm.atan2(n[1], n[0]) + (s - 0.5) * 0.7;
    return [
      [p[0] - n[0] * 0.02, p[1] - n[1] * 0.02] as Vec,
      spoke(p, len * 0.55, ang),
      spoke(p, len, ang + (s - 0.5) * 0.5),
    ];
  });
  const run = clamp(b.swim * 4);
  const tails = flagellaBases(b.has.flagella, r).map(({ p, n }, k) => {
    const base = low([aside(p[0] * a), p[1]]);
    return flagellum(base, n, b.sizes.flagella * 2, b.swim, k, run * 0.6);
  });
  // Its chromosome, copied from its origin both ways round.
  const copied = ramp(d, 0.05, 1);
  const parted = ramp(d, 1, 2);
  const half = { x: 0.62 * lerp(1, 0.92, parted), y: r * 0.56 };
  const one = nucleoidLoop(half.x, half.y, b.seed);
  const nx = lerp(0, 1, parted) * (a / 2) + (gap / 2) * parted;
  const sep = lerp(0, 0.035, copied);
  const first = one.map(([x, y]): Vec => [x - nx, y + sep]);
  const second = one.map(([x, y]): Vec => [x + nx, y - sep]);
  const k = Math.round((copied * one.length) / 2);
  const copy =
    copied >= 1
      ? [...second, second[0]!]
      : k < 2
        ? []
        : Array.from(
            { length: 2 * k + 1 },
            (_, i) => second[(i - k + second.length * 2) % second.length]!,
          );
  const blue = hueOf(c, "nucleoid");
  const other = mix(c.nucleoid, "#4aa0a0", 0.6);
  const region = (cx: number): Vec[] =>
    roundOutline(half.x * 1.14, half.y * 1.2, 1.4, 22).map(([x, y]): Vec => [
      x + cx,
      y,
    ]);
  const regions = parted <= 0 ? [region(0)] : [region(-nx), region(nx)];
  const origins: [number, number, number][] =
    d <= 0
      ? []
      : [
          [first[0]![0], first[0]![1], 0.024],
          [second[0]![0], second[0]![1], 0.024],
        ];
  // Ribosomes through the cytosol, more of them as it grows.
  const ribs: [number, number, number][] = [];
  const rnd = seeded(b.seed + 9);
  const rr = b.sizes.ribosomes;
  const total = b.has.ribosomes * 2;
  const seen: Vec[] = [];
  for (let i = 0, tries = 0; i < total && tries < total * 14; tries++) {
    const u = (rnd() * 2 - 1) * 0.975;
    const v = (rnd() * 2 - 1) * 0.97;
    if (
      seen.some(
        (q) =>
          Math.abs(q[0] - u) * 1.6 < rr * 2 &&
          Math.abs(q[1] - v) * r < rr * 2.3,
      )
    ) {
      continue;
    }
    seen.push([u, v]);
    const size = i < b.has.ribosomes ? 1 : grow;
    i++;
    if (size <= 0) {
      continue;
    }
    const x = u * (a - cut);
    const inner = heightAt(loops, shiftOf(x)) - cut - rr * 1.6;
    if (inner > 0.02) {
      const y = v * Math.min(inner, r);
      if (Math.abs(y) <= inner) {
        ribs.push([shiftOf(x), y, rr * size]);
      }
    }
  }
  const rings2 = Array.from({ length: b.has.plasmids }, (_, i): Place[] => {
    // Each stays by its end of the cell, and its copy goes to the middle.
    const end = i % 2 === 0 ? 1 : -1;
    const px = end * (a - 0.23 - 0.02 * i) + (end * gap) / 2;
    const py = (hashed(i, 2) - 0.5) * r * 0.5;
    const place = (x: number, y: number, size: number): Place => ({
      at: [x, y],
      turn: 0,
      size,
      seed: i,
    });
    const twin = ramp(d, 0.2, 0.9);
    if (twin <= 0) {
      return [place(px, py, 0.15)];
    }
    const off = ramp(d, 1, 2);
    const there = end * (0.23 + 0.02 * i + gap / 2);
    return [
      place(px, py + 0.1 * twin * (1 - off), 0.15),
      place(lerp(px, there, off), py - lerp(0.1 * twin, 0, off), 0.15),
    ];
  }).flat();
  const z = ramp(d, 1.5, 2.1) * (1 - ramp(d, 3.1, 3.5));
  const hAt = heightAt(loops, 0) - cut;
  const septum = ramp(d, 2.3, 3) * (1 - ramp(d, 3.6, 3.85));
  const mem = outer > 0 ? mix(c.membrane, "#8a4fa0", 0.45) : c.membrane;
  return {
    els: [
      ...part("flagella", [
        ...(tails.length === 0
          ? []
          : [
              strokes(tails, c.surface, 0.02, { key: "filaments" }),
              dots(
                tails.map((t) => [t[0]![0], t[0]![1], 0.027]),
                darker(c.surface, 0.12),
                { key: "motors" },
              ),
            ]),
      ]),
      ...(hairs.length === 0
        ? []
        : part("pili", [
            strokes(hairs, mix(c.surface, c.membrane, 0.5), 0.011),
          ])),
      ...(cap > 0
        ? part("capsule", [
            soft(
              layer(-cap).map((l) => under(l, deep)),
              c.capsule,
              { opacity: 0.55 },
            ),
            soft(
              layer(-cap * 0.55).map((l) => under(l, deep)),
              mix(c.capsule, "#ffffff", 0.2),
              { opacity: 0.6 },
            ),
          ])
        : []),
      ...(outer > 0
        ? part("outerMembrane", [
            soft(
              loops.map((l) => under(l, deep)),
              darker(mem, 0.1),
            ),
            soft(loops, mem),
          ])
        : []),
      ...(wall > 0
        ? part("wall", [
            ...(outer > 0
              ? []
              : [
                  soft(
                    loops.map((l) => under(l, deep)),
                    darker(c.wall, 0.1),
                  ),
                ]),
            soft(layer(outer), mix(c.wall, "#ffffff", 0.45), {
              key: "periplasm",
            }),
            rings(layer(outer + 0.007 + wall / 2), c.wall, wall * 0.8, {
              key: "peptidoglycan",
            }),
          ])
        : []),
      ...skin([], c, 0, 0.026, (d) => layer(cut + d)),
      ...(ribs.length === 0
        ? []
        : part("ribosomes", [dots(ribs, c.ribosomes)])),
      ...(b.has.nucleoid === 0
        ? []
        : part("nucleoid", [
            soft(regions, mix(c.nucleoid, "#ffffff", 0.76), {
              key: "region",
            }),
            ...(copy.length < 3
              ? []
              : [
                  strokes([thin(copy)], other, 0.024, { key: "copy" }),
                  strokes([thin(copy)], mix(other, "#ffffff", 0.6), 0.007),
                ]),
            rings([first], blue.line, 0.024, { key: "chromosome" }),
            rings([first], blue.fill, 0.007),
            ...(origins.length === 0
              ? []
              : [dots(origins, "#f0b03a", { key: "origins" })]),
          ])),
      ...(rings2.length === 0
        ? []
        : part("plasmids", plasmids(rings2, hueOf(c, "plasmids")))),
      ...(septum <= 0.02 || hAt <= 0.01
        ? []
        : part(
            "septum",
            [
              strokes(
                [1, -1].map((s) => [
                  [0, s * (hAt + cut * 0.6)],
                  [0, s * lerp(hAt, hAt * 0.35, ramp(d, 2.5, 3.5))],
                ]),
                c.wall,
                0.03,
              ),
            ],
            septum,
          )),
      ...(z <= 0.02
        ? []
        : part(
            "zRing",
            [
              // Round under the membrane, its far side seen through the cell.
              strokes(
                [
                  Array.from({ length: 13 }, (_, i): Vec => {
                    const t = (i / 12) * Math.PI - Math.PI / 2;
                    const h = Math.max(0.03, hAt - 0.02);
                    return [-0.05 * libm.cos(t), h * libm.sin(t)];
                  }),
                ],
                mix("#2f9a72", c.cytoplasm, 0.55),
                0.018,
                { key: "far" },
              ),
              strokes(
                [
                  Array.from({ length: 13 }, (_, i): Vec => {
                    const t = (i / 12) * Math.PI - Math.PI / 2;
                    const h = Math.max(0.03, hAt - 0.02);
                    return [0.05 * libm.cos(t), h * libm.sin(t)];
                  }),
                ],
                "#2f9a72",
                0.026,
                { key: "near" },
              ),
            ],
            z,
          )),
    ],
    anchors: {
      ...(d < 1.4 ? { nucleoid: [0, 0] as Vec } : { nucleoid: [nx, 0] as Vec }),
    },
    reach: [
      ...layer(-cap).flatMap((l) => under(l, deep)),
      ...hairs.flat(),
      ...tails.flat(),
    ],
  };
}

/** Every third point of a long line, for a smooth curve through them. */
const thin = (l: readonly Vec[]): Vec[] => [...l];

/** How tall the outline stands over its axis at x. */
function heightAt(loops: readonly (readonly Vec[])[], x: number): number {
  for (const l of loops) {
    for (let i = 1; i < l.length; i++) {
      const p = l[i - 1]!;
      const q = l[i]!;
      if (p[1] <= 0 && q[1] <= 0 && p[0] <= x && q[0] >= x && q[0] > p[0]) {
        return -lerp(p[1], q[1], (x - p[0]) / (q[0] - p[0]));
      }
    }
  }
  return 0;
}

/** Where a rod's flagella leave it: all over, as a peritrichous cell's. */
function flagellaBases(n: number, r: number): { p: Vec; n: Vec }[] {
  return Array.from({ length: n }, (_, k) => {
    const top = k % 2 === 0;
    const m = Math.ceil(n / 2);
    const x = -0.82 + ((k - (k % 2)) / 2 + (top ? 0.25 : 0.6)) * (1.5 / m);
    return {
      p: [x, (top ? 1 : -1) * r * 0.985] as Vec,
      n: [0, top ? 1 : -1] as Vec,
    };
  });
}

// ----- A budding cell -------------------------------------------------------------------------------------

/** A budding yeast, its bud growing until it is a cell of its own. */
export function buddingCell(b: CellBuild): Drawing {
  const L = layoutOf(b);
  const c = b.colors;
  const d = b.divide;
  const flat = b.width;
  const wall = b.envelope.wall * 2;
  const size = [0, 0.3, 0.6, 0.72, 0.8];
  const i = Math.min(3, Math.floor(d));
  const rb = lerp(size[i]!, size[i + 1]!, d - i);
  const gap = 0.08 * ramp(d, 3.6, 4);
  // Along the axis from mother to bud, the two lobes and their neck.
  const xb = 1 + rb * lerp(0.72, 1, ramp(d, 1, 3.6)) + gap;
  const neck = lerp(Math.min(0.2, rb * 0.8), 0, ramp(d, 3.05, 3.7));
  const raw =
    rb <= 0.02
      ? [roundOutline(1, 1, 0, 72)]
      : lobed({ x: 0, r: 1 }, { x: xb, r: rb }, neck, 0.02);
  const set = (p: Vec): Vec => {
    const q = put(p, [0, 0], TILT);
    return [q[0], q[1] * flat];
  };
  const loops = raw.map((l) => l.map(set));
  const bud = set([xb, 0]);
  const cap = wall + 0.012;
  // The nucleus goes to the neck and through it, its envelope whole.
  const to = ramp(d, 1.05, 2);
  const pass = ramp(d, 2, 2.95);
  const tail = ramp(d, 3, 4);
  const r = L.nucleus.r;
  const rest = L.nucleus.at;
  const neckAt = set([0.74, 0]);
  const inBud = (p: Vec): Vec => [bud[0] + p[0] * rb, bud[1] + p[1] * rb];
  const at0 = mid(rest, neckAt, to);
  const mother = mid(at0, rest, pass * 0.8 + 0.2 * tail);
  const young = mid(at0, inBud(L.nucleus.at), pass);
  const gapN = dist(mother, young) / 2;
  const each = r * lerp(1, HALF, pass);
  const turn =
    pass <= 0.01
      ? TILT
      : libm.atan2(young[1] - mother[1], young[0] - mother[0]);
  const waist = lerp(each, 0, ramp(d, 2.1, 2.9));
  const cell = mid(mother, young);
  const outlines =
    pass <= 0.001
      ? [nucleusOf({ ...L, nucleus: { at: at0, r } }).outline]
      : lobed(
          { x: -gapN, r: each },
          { x: gapN, r: each },
          Math.max(waist, d < 2.85 ? 0.045 : 0),
          0.04,
        ).map((l) => putAll(l, cell, turn));
  const one = outlines.length === 1;
  const spotOf = (at: Vec): { at: Vec; r: number } => ({
    at: [at[0] - each * 0.42, at[1] - each * 0.34],
    r: L.nucleolus.r,
  });
  const nucs: Nucleus[] =
    r <= 0
      ? []
      : outlines.map((o, k): Nucleus => {
          const at = one
            ? pass > 0.4
              ? mother
              : at0
            : k === 0
              ? mother
              : young;
          return {
            outline: o,
            at,
            r: each,
            nucleolus: 1,
            spot: spotOf(at),
            threads: pass <= 0.001 || !one,
          };
        });
  // Its spindle forms inside the envelope, pole bodies set in it.
  const way = spoke([0, 0], 1, turn);
  const ends: Vec[] =
    pass <= 0.001
      ? [spoke(at0, r - 0.02, TILT)]
      : [
          [
            mother[0] - way[0] * (each - 0.02),
            mother[1] - way[1] * (each - 0.02),
          ],
          [
            young[0] + way[0] * (each - 0.02),
            young[1] + way[1] * (each - 0.02),
          ],
        ];
  const spin = ramp(d, 1.7, 2.1) * (1 - ramp(d, 2.75, 2.98));
  const poles: [Vec, Vec] =
    ends.length === 2
      ? [ends[0]!, ends[1]!]
      : [spoke(at0, r - 0.02, TILT + Math.PI), ends[0]!];
  const bodies = spin > 0.01 || ends.length === 2 ? [...poles] : ends;
  const threads =
    r > 0 && one && pass > 0.001
      ? [
          strokes(
            [-1, 1].flatMap((s) =>
              Array.from({ length: b.has.chromosomes }, (_, k) =>
                thread(
                  k,
                  b.has.chromosomes,
                  s < 0 ? mother : young,
                  each * 0.92,
                ).map((p) => mid(p, cell, 0.16 * (1 - pass))),
              ),
            ),
            c.chromatin,
            0.014,
          ),
        ]
      : [];
  // What the bud is given goes in through the neck before the nucleus
  // does, each to its place in the daughter.
  const D = layoutOf(b, 0.5);
  const clear = inset(loops.at(-1)!, cap + 0.06);
  const given = (ps: readonly Place[]): Place[] =>
    ps.flatMap((p, k): Place[] => {
      const t = ramp(d, 1.05 + 0.08 * (k % 5), 1.6 + 0.08 * (k % 5));
      return t <= 0
        ? []
        : [
            {
              at: mid(set([0.95, 0]), inBud(p.at), t),
              turn: p.turn,
              size: p.size * rb * (0.4 + 0.6 * t),
              seed: p.seed + 20,
            },
          ];
    });
  const V = L.vacuole;
  const swell = ramp(d, 1.5, 3.4);
  const sac = [
    ...(V === undefined ? [] : [V]),
    ...(D.vacuole === undefined || swell <= 0.05
      ? []
      : [
          D.vacuole.map(([x, y]): Vec =>
            // About its middle, where it stands in the daughter.
            inBud([-0.4 + (x + 0.4) * swell, -0.08 + (y + 0.08) * swell]),
          ),
        ]),
  ];
  // Its ER hangs on its nucleus: behind it on the way to the neck.
  const trail = 0.52 * Math.PI * to * (1 - pass);
  const held = pass <= 0.001 ? at0 : mother;
  const kept = L.roughER.map((l) =>
    l.map(([x, y]): Vec =>
      put(
        [((x - rest[0]) * each) / (r || 1), ((y - rest[1]) * each) / (r || 1)],
        held,
        trail,
      ),
    ),
  );
  const fresh = ramp(d, 3, 3.9);
  const scars = Array.from({ length: b.has.budScars }, (_, k) => {
    const a = Math.PI * (0.8 + 0.28 * k);
    const p = spoke([0, 0], 1 - wall * 0.45, a);
    return { at: [p[0], p[1] * flat] as Vec, turn: a + Math.PI / 2 };
  });
  const budWall = rb > 0.02 ? newWall(loops.at(-1)!, set([0, 0]), bud, rb) : [];
  const els: Element[] = [
    ...part("wall", [
      soft(
        loops.map((l) => under(l, 0.1)),
        darker(c.wall, 0.1),
        { key: "outside" },
      ),
      soft(loops, c.wall),
      rings(
        loops.map((l) => inset(l, wall * 0.66)),
        mix(c.wall, "#ffffff", 0.42),
        wall * 0.22,
        { key: "chitin" },
      ),
    ]),
    ...skin(
      loops.map((l) => inset(l, cap)),
      c,
      0,
      0.028,
    ),
    ...(scars.length === 0
      ? []
      : part("budScars", [
          soft(
            scars.map((s) =>
              ribbon(
                [
                  put([-0.085, 0], s.at, s.turn),
                  s.at,
                  put([0.085, 0], s.at, s.turn),
                ],
                () => 0.034,
              ),
            ),
            darker(c.wall, 0.14),
          ),
          soft(
            scars.map((s) =>
              ribbon(
                [
                  put([-0.055, -0.004], s.at, s.turn),
                  s.at,
                  put([0.055, -0.004], s.at, s.turn),
                ],
                () => 0.014,
              ),
            ),
            mix(c.wall, "#ffffff", 0.5),
          ),
        ])),
    ...(sac.length === 0
      ? []
      : part("vacuole", [
          ...sacs(sac, hueOf(c, "vacuole"), 0.016),
          dots(
            sac.flatMap((s, k) => {
              const [x0, y0, x1, y1] = boxOf(s);
              const q = (x1 - x0) / 2;
              return [
                [
                  (x0 + x1) / 2 - q * 0.34,
                  (y0 + y1) / 2 + q * 0.36,
                  q * (k === 0 ? 0.16 : 0.18),
                ],
              ] as [number, number, number][];
            }),
            mix(c.vacuole, "#ffffff", 0.8),
          ),
        ])),
    ...organelles(b, {
      ribosomes: [
        ...L.ribosomes,
        ...D.ribosomes
          .slice(0, Math.round(D.ribosomes.length * ramp(d, 0.1, 2)))
          .map((p) => ({ ...p, at: inBud(p.at) }))
          .filter((p) => inside(clear, p.at)),
      ],
      smooth: [],
      rough: [
        ...kept,
        ...(fresh <= 0.05
          ? []
          : D.roughER.map((l) => stretch(l.map(inBud), 0, fresh))),
      ],
      // Its mitosis is closed: the spindle forms within the nucleus.
      nucleus: nuclei(b, nucs, 0, 0, [
        ...part("chromatin", threads),
        ...(spin <= 0.02 || b.has.centrosome === 0
          ? []
          : part(
              "spindle",
              [
                strokes(
                  [-1, 0, 1].map((k) => {
                    const m = mid(poles[0], poles[1]);
                    const o = k * lerp(0.07, 0.016, pass);
                    return [
                      poles[0],
                      [m[0] - way[1] * o, m[1] + way[0] * o],
                      poles[1],
                    ];
                  }),
                  darker(c.cytoskeleton, 0.1),
                  0.0095,
                ),
              ],
              spin,
            )),
      ]),
      golgi: [...L.golgi, ...given(D.golgi)],
      mitochondria: [...L.mitochondria, ...given(D.mitochondria)],
      lysosomes: [],
      peroxisomes: [...L.peroxisomes, ...given(D.peroxisomes)],
      vesicles: [...L.vesicles, ...given(D.vesicles)],
      droplets: [...L.droplets, ...given(D.droplets)],
      centrosome: [],
    }),
  ];
  return {
    els: [
      ...els,
      ...(b.has.centrosome === 0 || r <= 0
        ? []
        : part("spindlePoleBody", [
            strokes(
              bodies.map((p) => {
                const t: Vec = [-way[1] * 0.034, way[0] * 0.034];
                return [
                  [p[0] - t[0], p[1] - t[1]],
                  [p[0] + t[0], p[1] + t[1]],
                ];
              }),
              c.centrosome,
              0.034,
            ),
          ])),
      ...(rb <= 0.02
        ? []
        : part("bud", [
            // The bud's own wall, new-made.
            strokes([budWall], mix(c.wall, "#ffffff", 0.35), wall * 0.5),
          ])),
    ],
    anchors: {
      ...(r > 0 ? { nucleus: nucs[0]!.at, nucleolus: nucs[0]!.spot.at } : {}),
      ...(rb > 0.02 ? { bud: budWall[Math.floor(budWall.length / 2)]! } : {}),
    },
    reach: loops.flatMap((l) => under(l, 0.1)),
  };
}

/** The bud's wall: the run of the outline on its far side from its mother. */
function newWall(loop: readonly Vec[], mother: Vec, at: Vec, r: number): Vec[] {
  const d = dist(mother, at) || 1;
  const far = (p: Vec): boolean =>
    ((p[0] - at[0]) * (at[0] - mother[0]) +
      (p[1] - at[1]) * (at[1] - mother[1])) /
      d >
    -0.12 * r;
  const n = loop.length;
  const first = loop.findIndex(
    (p, i) => far(p) && !far(loop[(i + n - 1) % n]!),
  );
  const out: Vec[] = [];
  for (let i = first; i < first + n && far(loop[i % n]!); i++) {
    out.push(loop[i % n]!);
  }
  return inset(out, 0).map(([x, y]): Vec => [
    x - (x - at[0]) * 0.07,
    y - (y - at[1]) * 0.07,
  ]);
}
